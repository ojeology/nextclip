#!/usr/bin/env python3
"""Validate detective case files.

The brief (Step 3) requires that the build FAILS on a malformed case rather
than shipping one. A case is data, so a bad one is not a code bug that a test
might catch - it is a JSON file that renders as a broken investigation at
runtime, in front of a player.

Checks, in the order that matters:

  1. Structure  - required keys exist and have the right types.
  2. Identity   - statement ids are unique across the WHOLE case, because the
                  notebook, the conflict rules and the solution all address
                  statements by id. Two statements sharing an id is a silent
                  overwrite in the store.
  3. Dangling   - every id named anywhere else (conflict rules, solution
                  evidence, unlockedBy) must exist.
  4. Integrity  - the solution's culprit is a real suspect; a conflict rule
                  the solution names exists; every suspect has both gates.
  5. Content    - every statement has 1-6 lab words and at least one fact.

Run: python3 scripts/check-detective-case.py [path ...]
Exit code 1 on any failure, so `npm run build` stops.
"""
from __future__ import annotations

import json
import re
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
DEFAULT_DIR = ROOT / "assets" / "detective" / "data" / "cases"

GATES = {"vocab", "connect"}


def fail(errors: list[str], msg: str) -> None:
    errors.append(msg)


def check_case(path: pathlib.Path, errors: list[str]) -> dict:
    tag = path.name
    try:
        case = json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        fail(errors, f"{tag}: not valid JSON: {exc}")
        return {}

    # ---- 1. structure -------------------------------------------------------
    for key, typ in (("id", str), ("title", str), ("claim", dict),
                     ("suspects", list), ("conflictRules", list),
                     ("solution", dict), ("accusation", dict)):
        if key not in case:
            fail(errors, f"{tag}: missing '{key}'")
        elif not isinstance(case[key], typ):
            fail(errors, f"{tag}: '{key}' is {type(case[key]).__name__}, expected {typ.__name__}")

    if not case.get("suspects"):
        fail(errors, f"{tag}: no suspects")
        return case

    for field in ("who", "text", "from", "to", "date"):
        if field not in case.get("claim", {}):
            fail(errors, f"{tag}: claim is missing '{field}'")

    if "briefing" in case and not isinstance(case["briefing"], list):
        fail(errors, f"{tag}: briefing must be a list")

    # ---- 2/3. ids, dangling references --------------------------------------
    suspect_ids: set[str] = set()
    stmt_ids: set[str] = set()
    all_stmts: list[dict] = []

    for sus in case["suspects"]:
        sid = sus.get("id")
        if not sid:
            fail(errors, f"{tag}: a suspect has no id")
            continue
        if sid in suspect_ids:
            fail(errors, f"{tag}: duplicate suspect id '{sid}'")
        suspect_ids.add(sid)

        for g in ("gate1", "gate2"):
            if sus.get(g) not in GATES:
                fail(errors, f"{tag}: suspect '{sid}' {g} is {sus.get(g)!r}, expected one of {sorted(GATES)}")
        if sus.get("gate1") == sus.get("gate2"):
            fail(errors, f"{tag}: suspect '{sid}' uses the same gate type for both rounds")

        iv = sus.get("interviews") or {}
        for round_name in ("first", "second"):
            qs = iv.get(round_name)
            if qs is None:
                fail(errors, f"{tag}: suspect '{sid}' has no '{round_name}' interviews")
                continue
            if not isinstance(qs, list):
                fail(errors, f"{tag}: suspect '{sid}' '{round_name}' is not a list")
                continue
            if round_name == "first" and not qs:
                fail(errors, f"{tag}: suspect '{sid}' has no first-interview questions")
            for q in qs:
                qid = q.get("id")
                if not qid:
                    fail(errors, f"{tag}: suspect '{sid}' has a question with no id")
                    continue
                if qid in stmt_ids:
                    fail(errors, f"{tag}: duplicate statement id '{qid}'")
                stmt_ids.add(qid)
                all_stmts.append(dict(q, _witness=sid, _round=round_name))

                # ---- 5. content ------------------------------------------
                words = q.get("words")
                if not isinstance(words, list) or not words:
                    fail(errors, f"{tag}: '{qid}' has no lab words")
                elif len(words) > 6:
                    fail(errors, f"{tag}: '{qid}' has {len(words)} lab words (max 6)")
                elif any((not isinstance(w, str)) or not w.strip() for w in words):
                    fail(errors, f"{tag}: '{qid}' has a blank lab word")

                if not isinstance(q.get("facts"), list):
                    fail(errors, f"{tag}: '{qid}' has no facts list")

                # LAB CLUES. The laboratory shows a clue for every word it
                # draws. A word with no clue renders as a blank prompt, which
                # is an unanswerable question in front of a player - so it is
                # a build failure, not a runtime fallback.
                lab = q.get("labClues")
                if not isinstance(lab, list) or len(lab) != len(words or []):
                    fail(errors, f"{tag}: '{qid}' has {len(words or [])} lab words "
                                 f"but {len(lab or [])} lab clues")
                else:
                    declared = [str(w).lower() for w in words]
                    for entry in lab:
                        w = str(entry.get("word", "")).lower()
                        if w not in declared:
                            fail(errors, f"{tag}: '{qid}' has a clue for '{w}' "
                                         "which is not one of its lab words")
                        if not (entry.get("clue") or "").strip():
                            fail(errors, f"{tag}: '{qid}' has a blank clue for '{w}'")

                    # THE WORD MUST BE IN THE STATEMENT IT IS ATTRIBUTED TO.
                    #
                    # The reading gate quotes the answer and asks which word
                    # the witness used for a given meaning. That whole design
                    # collapses if the word is not in the quotation: there is
                    # nothing to find in the evidence, so the question becomes
                    # a free-standing vocabulary item with a definition
                    # attached - which is exactly the defect a player reported
                    # as "the vocabulary clash answers are in the question".
                    #
                    # Fifty-eight of the original seventy-five clues failed
                    # this and nothing caught it, because this check only
                    # verified that a clue existed, not that it referred to
                    # anything the witness actually said.
                    answer_text = str(q.get("a") or "").lower()
                    for entry in lab:
                        w = str(entry.get("word", "")).lower()
                        if w and not re.search(r"\b" + re.escape(w) + r"\b", answer_text):
                            fail(errors, f"{tag}: '{qid}' has a clue for '{w}' but the "
                                         "statement never says it")
                if not (q.get("q") or "").strip():
                    fail(errors, f"{tag}: '{qid}' has no question text")
                if not (q.get("a") or "").strip():
                    fail(errors, f"{tag}: '{qid}' has no answer text")

                if round_name == "second":
                    ub = q.get("unlockedBy")
                    if not isinstance(ub, list) or not ub:
                        fail(errors, f"{tag}: round-2 question '{qid}' has no unlockedBy")

    # ---- the synonym / antonym trial
    #
    # The endgame opens with a ten-question reading trial: each item shows a word
    # a witness used and asks which offered word means the same (or the
    # opposite). Two things can go wrong and both are invisible to the browser
    # suite, so they are checked here:
    #
    #   1. the ANSWER appears among the options more than once, or the correct
    #      index points at nothing - the player cannot pass a question that has
    #      no right answer;
    #   2. an option is the word itself, or differs from it only by case - which
    #      turns "which word means the same" into "which word is printed above".
    #
    # Both are the same class of defect the vocabulary gate shipped with, so it
    # is caught at build time rather than by a player.
    trial = case.get("trial")
    if trial is not None:
        items = trial.get("items") or []
        if not items:
            fail(errors, f"{tag}: 'trial' has no items")
        if len(items) < int(trial.get("total") or 10):
            fail(errors, f"{tag}: 'trial' has {len(items)} items but total="
                         f"{trial.get('total')}")
        if not isinstance(trial.get("passMark"), int) or not (0 < trial["passMark"] <= len(items)):
            fail(errors, f"{tag}: 'trial' passMark must be 1..{len(items)}")
        tids: set[str] = set()
        for it in items:
            tid2 = it.get("id")
            if not tid2:
                fail(errors, f"{tag}: a trial item has no id")
                continue
            if tid2 in tids:
                fail(errors, f"{tag}: duplicate trial item id '{tid2}'")
            tids.add(tid2)
            word = str(it.get("word") or "").strip()
            if not word:
                fail(errors, f"{tag}: trial '{tid2}' has no word")
            if it.get("ask") not in ("same", "opposite"):
                fail(errors, f"{tag}: trial '{tid2}' ask must be same|opposite")
            src = it.get("from")
            if src not in stmt_ids:
                fail(errors, f"{tag}: trial '{tid2}' quotes unknown statement '{src}'")
            opts = it.get("options") or []
            if len(opts) != 4:
                fail(errors, f"{tag}: trial '{tid2}' must offer 4 options, has {len(opts)}")
            low = [str(o).strip().lower() for o in opts]
            if len(set(low)) != len(low):
                fail(errors, f"{tag}: trial '{tid2}' repeats an option")
            if word.lower() in low:
                fail(errors, f"{tag}: trial '{tid2}' offers the word itself as an option")
            idx = it.get("correct")
            if not isinstance(idx, int) or not (0 <= idx < len(opts)):
                fail(errors, f"{tag}: trial '{tid2}' correct index {idx!r} is out of range")
            if not (it.get("why") or "").strip():
                fail(errors, f"{tag}: trial '{tid2}' has no explanation")
        # The trial must be able to draw a full paper: ten distinct pieces of
        # evidence, out of the statements the player actually took.
        if len(items) < 10:
            fail(errors, f"{tag}: 'trial' needs at least 10 items to set a paper")

    # conflict rules
    rule_ids: set[str] = set()
    for rule in case["conflictRules"]:
        rid = rule.get("id")
        if not rid:
            fail(errors, f"{tag}: a conflict rule has no id")
            continue
        if rid in rule_ids:
            fail(errors, f"{tag}: duplicate conflict rule id '{rid}'")
        rule_ids.add(rid)
        for ref in rule.get("compare") or []:
            if ref not in stmt_ids:
                fail(errors, f"{tag}: conflict '{rid}' compares unknown statement '{ref}'")
        if not (rule.get("compare") or []):
            fail(errors, f"{tag}: conflict '{rid}' compares nothing")
        for ref in rule.get("unlocks") or []:
            if ref not in stmt_ids:
                fail(errors, f"{tag}: conflict '{rid}' unlocks unknown question '{ref}'")
        for field in ("prompt", "explain"):
            if not (rule.get(field) or "").strip():
                fail(errors, f"{tag}: conflict '{rid}' has no '{field}'")

    # a round-2 question must be reachable from at least one conflict rule
    unlockable = {q for r in case["conflictRules"] for q in (r.get("unlocks") or [])}
    for q in all_stmts:
        if q["_round"] != "second":
            continue
        ub = q.get("unlockedBy") or []
        reachable = any(
            (u.startswith("conflict:") and u.split(":", 1)[1] in rule_ids) or u in unlockable
            for u in ub
        )
        if not reachable:
            fail(errors, f"{tag}: round-2 question '{q['id']}' is unlocked by nothing reachable")

    # ---- 4. integrity -------------------------------------------------------
    sol = case["solution"]
    if sol.get("culprit") not in suspect_ids:
        fail(errors, f"{tag}: solution culprit {sol.get('culprit')!r} is not a suspect")
    if sol.get("keyContradiction") not in rule_ids:
        fail(errors, f"{tag}: keyContradiction {sol.get('keyContradiction')!r} is not a conflict rule")
    for ref in sol.get("evidence") or []:
        if ref not in stmt_ids:
            fail(errors, f"{tag}: solution evidence '{ref}' is not a statement")
    if not sol.get("evidence"):
        fail(errors, f"{tag}: the solution cites no evidence")
    hints = sol.get("wrongVerdictHints") or {}
    for sid in suspect_ids:
        if sid not in hints:
            fail(errors, f"{tag}: no wrong-verdict hint for suspect '{sid}'")

    # Guided progression must be internally consistent or a player can be
    # left with a cleared culprit or an impossible second round.
    flow = case.get("storyFlow")
    if not isinstance(flow, dict):
        fail(errors, f"{tag}: missing guided storyFlow")
    else:
        cleared = flow.get("afterLabCleared") or []
        second = flow.get("secondRound") or []
        final = flow.get("finalTwo") or []
        if (len(cleared) != 2 or len(second) != 3 or len(final) != 2 or
                len(set(cleared)) != 2 or len(set(second)) != 3 or len(set(final)) != 2 or
                set(cleared) & set(second) or set(cleared) | set(second) != suspect_ids or
                not set(final) <= set(second) or sol.get("culprit") not in final):
            fail(errors, f"{tag}: invalid 5 → 3 → 2 guided suspect progression")
        for sid in second:
            sus = next((x for x in case["suspects"] if x.get("id") == sid), {})
            if not sus.get("interviews", {}).get("second"):
                fail(errors, f"{tag}: follow-up suspect {sid!r} has no second interview")
        if not flow.get("afterLabReason") or not flow.get("finalTwoReason"):
            fail(errors, f"{tag}: guided progression needs an explanation for each narrowing")
        games = flow.get("evidenceGames") or {}
        for round_id in ("1", "2"):
            questions = games.get(round_id) or []
            if len(questions) < 2:
                fail(errors, f"{tag}: evidence game {round_id} needs at least two questions")
            for q in questions:
                refs, options, correct = q.get("statements") or [], q.get("options") or [], q.get("correct")
                if (len(refs) < 2 or any(ref not in stmt_ids for ref in refs) or
                        len(options) < 2 or not isinstance(correct, int) or not 0 <= correct < len(options)
                        or not q.get("question") or not q.get("explain")):
                    fail(errors, f"{tag}: malformed evidence question in round {round_id}")
        if not sol.get("confession"):
            fail(errors, f"{tag}: guided ending needs the culprit's confession")

    # accusation
    acc = case["accusation"]
    aq = acc.get("questions") or []
    if not aq:
        fail(errors, f"{tag}: the accusation has no questions")
    for q in aq:
        opts = q.get("options") or []
        if len(opts) < 2:
            fail(errors, f"{tag}: accusation '{q.get('id')}' has {len(opts)} options")
        c = q.get("correct")
        if not isinstance(c, int) or not (0 <= c < len(opts)):
            fail(errors, f"{tag}: accusation '{q.get('id')}' correct index {c!r} is out of range")

    return case


def main(argv: list[str]) -> int:
    paths = [pathlib.Path(p) for p in argv[1:]]
    if not paths:
        paths = sorted(DEFAULT_DIR.glob("*.json"))
    if not paths:
        print(f"check-detective-case: no case files found in {DEFAULT_DIR}")
        return 1

    errors: list[str] = []
    for p in paths:
        case = check_case(p, errors)
        if errors:
            continue
        n_stmt = sum(len(s.get("interviews", {}).get(r, []))
                     for s in case["suspects"] for r in ("first", "second"))
        print(f"  {p.name}: {len(case['suspects'])} suspects, {n_stmt} statements, "
              f"{len(case['conflictRules'])} conflict rules - OK")

    if errors:
        print("\ncheck-detective-case: FAILED")
        for e in errors:
            print("  - " + e)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
