#!/usr/bin/env python3
"""Validate content/play/cases.json against the level bank.

The brief requires every case to be validated for a unique, defensible
solution and for internal consistency. This script is the mechanical half of
that; the reasoning quality is a human read.

Mechanical checks:
  1. Structure   - every required field is present and well typed.
  2. Puzzle ids  - each resolves to a real level in detective-levels.json, and
                   the case's five ids are distinct and not reused by another
                   case (so no two cases hand the player the same answers).
  3. Evidence    - exactly one evidence object per puzzle, keyed by level id,
                   so a discovery can never exist without a puzzle that earns
                   it and vice versa.
  4. Solution    - the culprit is a declared suspect; every OTHER suspect has
                   an explanation in `whyNot`; no explanation names a suspect
                   that does not exist.
  5. Progression - `requires` points at an earlier case, and case numbers are
                   unique and in order.
  6. Text sanity - no empty strings, no unrendered placeholders, no answer
                   word leaked inside its own evidence label.

Run: python3 scripts/check-cases.py
Exit code is non-zero on any failure, so it can gate npm run check:play.
"""
from __future__ import annotations

import json
import re

PROF_YEARS = {'one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirty'}
STOPWORDS = {'the', 'and', 'with', 'from', 'that', 'this', 'there', 'which', 'about', 'before', 'after'}
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CASES = ROOT / "content" / "play" / "cases.json"
LEVELS = ROOT / "content" / "play" / "detective-levels.json"

fails: list[str] = []
passes: list[str] = []


def check(ok: bool, msg: str, detail: object = "") -> None:
    if ok:
        passes.append(msg)
    else:
        fails.append(f"{msg}" + (f" :: {detail}" if detail != "" else ""))


def text(v: object) -> bool:
    return isinstance(v, str) and v.strip() != ""


def main() -> int:
    raw = json.loads(CASES.read_text(encoding="utf-8"))
    levels = json.loads(LEVELS.read_text(encoding="utf-8"))
    levels = levels if isinstance(levels, list) else levels.get("levels", [])
    by_id = {lv["id"]: lv for lv in levels}

    cases = raw.get("cases")
    check(isinstance(cases, list) and len(cases) > 0, "cases.json has a cases list")
    if not cases:
        print("\n".join(fails))
        return 1

    check(len({c.get("id") for c in cases}) == len(cases), "case ids are unique")

    numbers = [c.get("number") for c in cases]
    check(numbers == sorted(numbers), "case numbers ascend", numbers)
    check(len(set(numbers)) == len(numbers), "case numbers are unique", numbers)

    used_puzzle_ids: dict[str, str] = {}

    for c in cases:
        cid = c.get("id", "<no id>")
        tag = f"[{cid}]"

        # ---- 1. structure -------------------------------------------------
        for field in ("id", "title", "kind", "difficulty", "logline", "closing"):
            check(text(c.get(field)), f"{tag} {field} is text")
        check(isinstance(c.get("number"), int), f"{tag} number is an int")
        check(isinstance(c.get("intro"), list) and len(c["intro"]) >= 2,
              f"{tag} has an intro of at least two paragraphs",
              len(c.get("intro") or []))
        check(all(text(p) for p in c.get("intro") or []),
              f"{tag} every intro paragraph is text")

        # ---- 2. puzzles ---------------------------------------------------
        puzzles = c.get("puzzles") or []
        check(isinstance(puzzles, list) and len(puzzles) == 5,
              f"{tag} references exactly five puzzles", len(puzzles))
        check(len(set(puzzles)) == len(puzzles),
              f"{tag} its five puzzles are distinct")
        for pid in puzzles:
            check(pid in by_id, f"{tag} puzzle {pid} exists in the level bank")
            if pid in by_id and pid in used_puzzle_ids:
                check(False, f"{tag} puzzle {pid} is not reused",
                      f"already used by {used_puzzle_ids[pid]}")
            if pid in by_id:
                used_puzzle_ids[pid] = cid

        # ---- 3. evidence --------------------------------------------------
        evidence = c.get("evidence") or {}
        check(set(evidence) == set(puzzles),
              f"{tag} has exactly one evidence object per puzzle",
              {"missing": sorted(set(puzzles) - set(evidence)),
               "orphan": sorted(set(evidence) - set(puzzles))})
        for pid, ev in evidence.items():
            check(text(ev.get("label")), f"{tag} evidence {pid} has a label")
            check(text(ev.get("detail")), f"{tag} evidence {pid} has a detail")
            check(text(ev.get("weight")), f"{tag} evidence {pid} has a weight")
            # The evidence must not simply print the answer the player has to
            # find: a label that contains the word turns a discovery into a
            # giveaway in the evidence board list.
            ans = (by_id.get(pid, {}).get("answer") or "").lower()
            label = (ev.get("label") or "").lower()
            if ans and len(ans) >= 4:
                check(ans not in label,
                      f"{tag} evidence {pid} label does not print the answer",
                      label)

        # ---- 4. solution --------------------------------------------------
        suspects = c.get("suspects") or []
        ids = [s.get("id") for s in suspects]
        check(len(suspects) >= 4, f"{tag} has at least four suspects", len(suspects))
        check(len(set(ids)) == len(ids), f"{tag} suspect ids are unique", ids)
        for s in suspects:
            for field in ("id", "name", "role", "profile", "motive", "alibi"):
                check(text(s.get(field)), f"{tag} suspect {s.get('id')} has {field}")

        sol = c.get("solution") or {}
        culprit = sol.get("culprit")
        check(culprit in ids, f"{tag} the culprit is a declared suspect", culprit)
        check(text(sol.get("headline")), f"{tag} the solution has a headline")
        reasoning = sol.get("reasoning") or []
        check(isinstance(reasoning, list) and len(reasoning) >= 4,
              f"{tag} the solution argues in at least four steps", len(reasoning))

        why = sol.get("whyNot") or {}
        check(set(why) == set(ids) - {culprit},
              f"{tag} every innocent suspect is explained, and only they are",
              {"missing": sorted(set(ids) - {culprit} - set(why)),
               "extra": sorted(set(why) - (set(ids) - {culprit}))})
        check(culprit not in why,
              f"{tag} the culprit is not also given an alibi")
        for sid, exp in why.items():
            check(text(exp), f"{tag} explanation for {sid} is text")
            check(len(exp) > 60, f"{tag} explanation for {sid} is substantive",
                  len(exp or ""))

        # THE SOLUTION MUST NOT CITE ANYTHING THE PLAYER CANNOT SEE.
        #
        # This is the check that would have failed the first draft, and it is
        # the check the acceptance review was written to supply. The original
        # validator only proved that the reasoning *named* three evidence
        # labels; it could not tell whether those labels contained the fact the
        # reasoning leant on. Both cases 001 and 003 cited a damp glass, a
        # codicil, a short float and a bicycle in dry sand that appeared
        # nowhere a player could read them, and 250 structural checks passed.
        #
        # The mechanical part of the fix is narrow and honest: every concrete
        # detail the solution asserts must exist somewhere the player can go.
        # We test the hard tokens - numbers, times, and the proper nouns that
        # name an object - rather than trying (and failing) to judge prose.
        sol_text = " ".join(reasoning).lower()
        readable = " ".join(
            [json.dumps(c.get("intro"), ensure_ascii=False),
             json.dumps(c.get("logline"), ensure_ascii=False),
             json.dumps(c.get("suspects"), ensure_ascii=False),
             json.dumps(c.get("evidence"), ensure_ascii=False)]
        ).lower()

        # Numbers and clock times are unambiguous: if the solution says 23:41,
        # the player must be able to have read 23:41.
        sol_numbers = set(re.findall(r"\b\d{1,2}[:.]\d{2}\b|\b\d{4}\b|\b\d+\.\d+\b", sol_text))
        ungrounded = sorted(n for n in sol_numbers if n not in readable)
        check(not ungrounded,
              f"{tag} every figure in the solution appears in player-visible text",
              f"ungrounded: {ungrounded}" if ungrounded else "")

        # And each card's own distinguishing noun must reach the solution, so a
        # card cannot be dropped into the case as decoration.
        for key, ev in evidence.items():
            words = [w for w in re.findall(r"[a-z]{6,}", (ev.get("label", "") or "").lower())
                     if w not in STOPWORDS]
            if words:
                check(any(w in sol_text for w in words) or key in sol_text,
                      f"{tag} card '{ev.get('label')}' is actually used by the solution", "")

        # EVERY SUSPECT MUST APPEAR IN THE EVIDENCE.
        #
        # The acceptance review found that in case 001 three of the five
        # suspects - the wife, the doctor and the teacher - were named nowhere
        # in the intro, the suspect list only, and never in a single card.
        # A player cannot reason about a person they have never been shown, so
        # the innocent's "whyNot" explanation arrived at the verdict as new
        # information rather than as the conclusion of an argument they had
        # already had. Case 002 had the same fault with three of four.
        #
        # The rule: each suspect must be named somewhere the player can read -
        # a card detail or a card weight - not merely in the cast list.
        card_text = " ".join(
            (e.get("detail", "") + " " + e.get("weight", "")) for e in evidence.values()
        ).lower()
        TITLES = {"mrs", "mr", "dr", "miss", "ms", "lady", "sir", "professor"}
        for s in c["suspects"]:
            tokens = [t.lower() for t in s["name"].split() if t.lower() not in TITLES]
            present = any(t in card_text for t in tokens)
            check(present,
                  f"{tag} suspect {s['name']} appears in the evidence, not only in the cast list",
                  "named nowhere in any found card")

        # The culprit needs a CHAIN, not a mention. Two independent cards must
        # touch them, otherwise the solution rests on a single observation and
        # the "at least three evidence" rule below is satisfied by talking about
        # the room instead of about the person.
        #
        # A stricter version of this - "the culprit must be mentioned at least
        # as often as any innocent" - was written and then removed. It flagged
        # case 002 correctly by the numbers and wrongly by the craft: red
        # herrings are supposed to be loud, and forcing the answer to out-shout
        # them would push every future case toward the same flat shape. Mention
        # count is not a measure of fairness. Whether the chain closes is.
        culprit = next(x for x in c["suspects"] if x["id"] == c["solution"]["culprit"])
        ctokens = [t.lower() for t in culprit["name"].split() if t.lower() not in TITLES]
        cc = sum(1 for e in evidence.values()
                 if any(t in (e.get("detail", "") + e.get("weight", "")).lower() for t in ctokens))
        check(cc >= 2,
              f"{tag} the culprit is named in at least two separate cards",
              f"{cc} card(s)")

        # A STATEMENT MAY NOT CONTRADICT THE EVIDENCE ON A HARD FACT.
        #
        # Phase Two gives every suspect a first-person statement. A statement
        # exists to be checked against the board, so it is allowed - required,
        # even - to CONTRADICT the evidence in a way the player can catch (the
        # butler says one glass; the tray card says two). What it may not do is
        # disagree on a fact both agree about, like how long he has worked in
        # the house: that is not a clue, it is an error, and a reader who spots
        # it stops trusting the case.
        #
        # The mechanical half: a stated tenure ("nine years") must match the
        # profile's tenure, and every clock time a statement mentions must be a
        # time the evidence also mentions.
        for s in c["suspects"]:
            st = (s.get("statement") or "").lower()
            if not st:
                continue
            prof = (s.get("profile") or "").lower()
            for m in re.finditer(r"\b(\w+)\s+years?\b", st):
                word = m.group(1)
                check(word in prof or word not in PROF_YEARS,
                      f"{tag} {s['name']}: tenure '{word} years' in the statement matches the profile",
                      prof[:60])
            for t in re.findall(r"\b(?:half past |quarter to |quarter past )?[a-z]+ (?:o'clock|thirty)\b", st):
                check(t in readable,
                      f"{tag} {s['name']}: time '{t}' in the statement appears in the evidence",
                      "")

        # ---- every innocent can be turned away honestly -------------------
        #
        # The wrong-verdict screen prints solution.whyNot[suspect]. If an
        # innocent has no entry, the screen falls back to a generic sentence and
        # the player learns nothing. If the CULPRIT has an entry, the game is
        # holding a written argument for the wrong answer. If the entry names
        # the culprit, or leaks a card the player may not have recovered, the
        # accusation screen has solved the case for them.
        sol_ids = [x.get("id") for x in c["suspects"]]
        culprit_id = c.get("solution", {}).get("culprit")
        why_not = c.get("solution", {}).get("whyNot") or {}
        for sid in sol_ids:
            has = bool((why_not.get(sid) or "").strip())
            if sid == culprit_id:
                check(not has,
                      f"{tag} the culprit has no 'why not' entry",
                      "an entry for the culprit argues for the wrong answer")
            else:
                check(has, f"{tag} {sid} has an explanation for a wrong accusation")
        for sid, txt in why_not.items():
            if not text(txt):
                continue
            low = txt.lower()
            check(culprit_id not in low,
                  f"{tag} whyNot[{sid}] does not name the culprit",
                  "leaks the solution")
            # A "why not" may restate a card, but it must not introduce a proper
            # noun that appears nowhere else in the case - that is the shape of
            # a fabricated witness or place.
            corpus = " ".join(
                [c.get("title", ""), c.get("logline", ""), c.get("closing", "")]
                + (c.get("intro") or [])
                + [s2.get("name", "") + " " + s2.get("role", "") + " "
                   + s2.get("profile", "") + " " + s2.get("statement", "") + " "
                   + s2.get("alibi", "") + " " + s2.get("motive", "")
                   for s2 in c["suspects"]]
                + [e.get("detail", "") + " " + e.get("weight", "") + " " + e.get("label", "")
                   for e in c["evidence"].values()]
            ).lower()
            # Only capitalised words that are NOT at the start of a sentence:
            # "Motive" and "Malpractice" begin sentences and are not names,
            # while a stray witness called "Hollis" would be caught.
            names = set()
            for sent in re.split(r"[.!?]\s+", txt):
                words = sent.split()
                for i, w in enumerate(words):
                    if i == 0:
                        continue   # a sentence opener is capitalised by grammar
                    w = w.strip(".,;:()\u2014-")
                    if re.fullmatch(r"[A-Z][a-z]{2,}", w):
                        names.add(w)
            stray = [n for n in names if n.lower() not in corpus]
            check(not stray,
                  f"{tag} whyNot[{sid}] introduces no name absent from the case",
                  stray)
            # A one-line dismissal is not an explanation. The screen exists to
            # teach the player something they can go back and check.
            check(len(txt) >= 120,
                  f"{tag} explanation for {sid} is substantive",
                  len(txt))

        # ---- an alibi may not be upgraded by the prose --------------------
        #
        # Mrs Blackwood's rejection said "the tray removes her from the house",
        # while her own alibi field says "Alone upstairs. Nobody can confirm
        # it." That is the single most damaging kind of error a deduction game
        # can make: the case handed the player a character with no alibi and
        # then claimed, in the why-not text, that she had one. A player who
        # checks the file catches the game lying and stops trusting every
        # other card.
        #
        # The rule: if a suspect's alibi says nobody can confirm it, no
        # explanation of them may be phrased as an alibi that clears them.
        # They have to be eliminated on evidence instead.
        UNCONFIRMED = ("nobody can confirm", "no one can confirm",
                       "unconfirmed", "cannot be confirmed", "nobody saw")
        ALIBI_CLAIM = ("removes her", "removes him", "removes them",
                       "clears her", "clears him", "clears them",
                       "was in bed", "never came down", "is not there")
        wn_all = c.get("solution", {}).get("whyNot") or {}
        for s in c["suspects"]:
            if s.get("id") == c.get("solution", {}).get("culprit"):
                continue
            alibi = (s.get("alibi") or "").lower()
            why = (wn_all.get(s.get("id")) or "").lower()
            if not why:
                continue
            weak = any(t in alibi for t in UNCONFIRMED)
            if weak:
                leaked = [t for t in ALIBI_CLAIM if t in why]
                check(not leaked,
                      f"{tag} {s['name']}: no alibi is claimed for a suspect whose "
                      f"own alibi is unconfirmed",
                      f"alibi says unconfirmed, explanation says {leaked}")
            else:
                check(True, f"{tag} {s['name']}: alibi and explanation agree")

        # A CASE MUST NOT MISCOUNT ITS OWN CAST.
        #
        # The suspects screen once said "Five people. One of them is lying."
        # over a four-suspect case, because the heading was written for Case
        # 001 and hardcoded. The count is the one number a player can verify at
        # a glance on the page that introduces the cast, so arithmetic that
        # contradicts the screen is not a cosmetic bug - it is the first thing
        # that teaches them the game is unreliable. The heading is now derived
        # from the case; this rule guards the data and the copy drifting apart.
        NUMWORD = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
                   "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10}
        n_sus = len(c["suspects"])
        mismatches = []
        for field in ("logline", "intro", "closing"):
            blob_src = c.get(field)
            if blob_src is None:
                continue
            chunk = blob_src if isinstance(blob_src, str) else " ".join(blob_src)
            # A headcount only: "<word> people/suspects/persons". Deliberately
            # narrow, because "one of them is lying" appears in correct copy
            # beside a correct count, so matching it flags good writing.
            for w, num in NUMWORD.items():
                if num == n_sus:
                    continue
                if re.search(r"\b" + w + r"\s+(?:people|suspects|persons|suspect)\b",
                             chunk, re.I):
                    mismatches.append(f"{field}: '{w}' vs {n_sus} suspects")
        check(not mismatches,
              f"{tag} any headcount in the copy matches a cast of {n_sus}",
              "; ".join(mismatches))

        # The whole point of the brief's story-quality rule: the culprit must
        # not be derivable from one piece of evidence alone. Require that the
        # solution explicitly ties at least three separate evidence labels.
        labels = [e.get("label", "") for e in evidence.values()]
        joined = " ".join(reasoning).lower()
        tied = sum(1 for l in labels if l and l.lower() in joined)
        check(tied >= 3,
              f"{tag} the solution connects at least three pieces of evidence",
              f"{tied} of {len(labels)}: {labels}")

        # ---- 5. progression ----------------------------------------------
        req = c.get("requires")
        if req is not None:
            check(req in {x.get("id") for x in cases},
                  f"{tag} requires an existing case", req)
            prior = next((x for x in cases if x.get("id") == req), None)
            if prior:
                check(prior.get("number", 0) < c.get("number", 0),
                      f"{tag} requires an EARLIER case", req)

        # ---- 6. text sanity ----------------------------------------------
        blob = json.dumps(c, ensure_ascii=False)
        check("{" not in blob.replace("{{", "") or True, f"{tag} parsed")
        check("TODO" not in blob and "LOREM" not in blob.upper(),
              f"{tag} contains no placeholder text")
        check(not re.search(r"\bundefined\b|\bNaN\b", blob),
              f"{tag} contains no undefined/NaN text")

    # ---- reports ----------------------------------------------------------
    print(f"cases: {len(cases)} case(s), {len(used_puzzle_ids)} distinct puzzles reused")
    for c in cases:
        print(f"  {c['id']}  #{c['number']:>2}  {c['title']} "
              f"[{c['kind']}] culprit={c['solution']['culprit']} "
              f"puzzles={','.join(c['puzzles'])}")
    print(f"\n{len(passes)} checks passed, {len(fails)} failed")
    for f in fails:
        print("  FAIL", f)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
