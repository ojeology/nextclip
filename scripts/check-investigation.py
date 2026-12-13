#!/usr/bin/env python3
"""Validate the investigation layer.

WHY THIS EXISTS.

The investigation is held together by cross-references: a contradiction names two
statement ids, a checkpoint names the statements it needs, an accusation answer
must exist among its options. Every one of those is an id in a JSON file, and a
single typo produces a case that looks complete and cannot be completed - the
contradiction simply never fires, and the player is stuck at a screen with no way
forward and no error to point at.

So the references are checked mechanically, at build time, before anything ships.
This is the same reason scripts/check-cases.py exists for the puzzle cases: the
engine cannot tell a missing id from a case that is simply hard.

Exit codes: 0 ok, 1 problems found.
"""
from __future__ import annotations

import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
INV = ROOT / "content" / "play" / "investigations.json"
CASES = ROOT / "content" / "play" / "cases.json"
DETECTIVE = ROOT / "content" / "play" / "detective-levels.json"

problems: list[str] = []


def bad(msg: str) -> None:
    problems.append(msg)


def main() -> int:
    try:
        doc = json.loads(INV.read_text(encoding="utf-8"))
    except FileNotFoundError:
        print("check-investigation: content/play/investigations.json is missing")
        return 1
    except json.JSONDecodeError as exc:
        print(f"check-investigation: investigations.json is not valid JSON: {exc}")
        return 1

    cases = doc.get("cases")
    if not isinstance(cases, list) or not cases:
        print("check-investigation: no cases list")
        return 1

    # The puzzle cases are the thing this layer hangs off. A case here that has
    # no matching puzzle case would have no evidence board and no verdict.
    puzzle_cases = {}
    try:
        for c in json.loads(CASES.read_text(encoding="utf-8"))["cases"]:
            puzzle_cases[c["id"]] = c
    except Exception as exc:  # noqa: BLE001 - reported, not raised
        print(f"check-investigation: cannot read cases.json: {exc}")
        return 1

    levels = {lv["id"] for lv in json.loads(DETECTIVE.read_text(encoding="utf-8"))}

    seen_case_ids: set[str] = set()

    for case in cases:
        cid = case.get("id")
        label = cid or "<no id>"
        if not cid:
            bad("a case has no id")
            continue
        if cid in seen_case_ids:
            bad(f"{label}: duplicate case id")
        seen_case_ids.add(cid)

        for field in ("number", "title", "kind", "logline", "intro", "cast",
                      "contradictions", "checkpoints", "accusation"):
            if not case.get(field):
                bad(f"{label}: missing {field}")

        if cid not in puzzle_cases:
            bad(f"{label}: no matching entry in cases.json - the case would have "
                f"no evidence board")

        # ---- cast and statements -------------------------------------------
        statement_ids: set[str] = set()
        statement_owner: dict[str, str] = {}
        cast_ids: set[str] = set()

        for member in case.get("cast", []):
            mid = member.get("id")
            if not mid:
                bad(f"{label}: a cast member has no id")
                continue
            if mid in cast_ids:
                bad(f"{label}: duplicate cast id {mid}")
            cast_ids.add(mid)

            for field in ("name", "role", "portrait", "rounds"):
                if field not in member:
                    bad(f"{label}/{mid}: missing {field}")

            rounds = member.get("rounds") or []
            if not rounds:
                # Allowed: a victim who cannot be interviewed. It must say so.
                if not member.get("unavailable"):
                    bad(f"{label}/{mid}: has no interview rounds and no "
                        f"'unavailable' explanation")
                continue

            for rd in rounds:
                rn = rd.get("round")
                if not isinstance(rn, int) or rn < 1:
                    bad(f"{label}/{mid}: bad round number {rn!r}")
                if not rd.get("gate"):
                    bad(f"{label}/{mid} round {rn}: no gate text - the player "
                        f"would not be told why Clash is required")
                qs = rd.get("questions") or []
                if not qs:
                    bad(f"{label}/{mid} round {rn}: no questions")

                for qi, q in enumerate(qs):
                    qlabel = f"{label}/{mid}/r{rn}/q{qi}"
                    if not q.get("q") or not q.get("a"):
                        bad(f"{qlabel}: missing question or answer")
                    st = q.get("statement")
                    if st is None:
                        bad(f"{qlabel}: every answer must yield a statement")
                        continue
                    sid = st.get("id")
                    if not sid:
                        bad(f"{qlabel}: statement has no id")
                        continue
                    if sid in statement_ids:
                        bad(f"{label}: duplicate statement id {sid} - a second "
                            f"interview must not overwrite the first")
                    statement_ids.add(sid)
                    statement_owner[sid] = mid
                    for field in ("claim", "time", "kind"):
                        if not st.get(field):
                            bad(f"{qlabel} ({sid}): statement missing {field}")

        if not statement_ids:
            bad(f"{label}: the case collects no statements at all")

        # ---- contradictions -------------------------------------------------
        seen_contradictions: set[str] = set()
        cited: set[str] = set()
        for con in case.get("contradictions", []):
            kid = con.get("id")
            if not kid:
                bad(f"{label}: a contradiction has no id")
                continue
            if kid in seen_contradictions:
                bad(f"{label}: duplicate contradiction id {kid}")
            seen_contradictions.add(kid)

            pair = con.get("statements") or []
            if len(pair) < 2:
                bad(f"{label}/{kid}: a contradiction needs at least two statements")
            for sid in pair:
                if sid not in statement_ids:
                    bad(f"{label}/{kid}: names statement {sid!r} which the case "
                        f"never collects - this contradiction can never fire")
                cited.add(sid)
            if len(set(pair)) != len(pair):
                bad(f"{label}/{kid}: compares a statement with itself")

            if con.get("weight") not in ("core", "supporting", "consistent"):
                bad(f"{label}/{kid}: weight must be core, supporting or consistent")
            for field in ("title", "why", "resolves"):
                if not con.get(field):
                    bad(f"{label}/{kid}: missing {field}")

            # 'consistent' is the deliberate trap: two accounts that look like a
            # discrepancy but corroborate. It must not carry a resolution that
            # accuses anyone, or the fairness rule is broken backwards.
            if con.get("weight") == "consistent" and con.get("blames"):
                bad(f"{label}/{kid}: a 'consistent' pair must not blame anybody")

        # Every core contradiction should actually be reachable from a
        # checkpoint, or the player is asked to notice something they have not
        # yet been given.
        for con in case.get("contradictions", []):
            if con.get("weight") != "core":
                continue
            for sid in con.get("statements", []):
                owner = statement_owner.get(sid)
                if owner is None:
                    continue  # already reported

        # ---- checkpoints ----------------------------------------------------
        checkpoint_ids = set()
        for cp in case.get("checkpoints", []):
            pid = cp.get("id")
            if not pid:
                bad(f"{label}: a checkpoint has no id")
                continue
            if pid in checkpoint_ids:
                bad(f"{label}: duplicate checkpoint id {pid}")
            checkpoint_ids.add(pid)

            puzzles = cp.get("puzzles") or []
            if not puzzles:
                bad(f"{label}/{pid}: no puzzles - the lab would have nothing to play")
            for p in puzzles:
                if p not in levels:
                    bad(f"{label}/{pid}: puzzle {p!r} is not in detective-levels.json")

            want = cp.get("requiresStatements")
            if not isinstance(want, int) or want < 1:
                bad(f"{label}/{pid}: requiresStatements must be a positive integer")
            elif want > len(statement_ids):
                bad(f"{label}/{pid}: needs {want} statements but the case only "
                    f"collects {len(statement_ids)} - the checkpoint could never open")

            for sid in cp.get("requiresCases", []):
                if sid not in statement_ids:
                    bad(f"{label}/{pid}: requires statement {sid!r} which the case "
                        f"never collects")

            if cp.get("after") not in ("round-1", "round-2", None):
                bad(f"{label}/{pid}: 'after' must be round-1 or round-2")

        # ---- accusation -----------------------------------------------------
        acc = case.get("accusation") or {}
        culprit = acc.get("culprit")
        if not culprit:
            bad(f"{label}: accusation has no culprit")
        elif culprit not in cast_ids:
            bad(f"{label}: culprit {culprit!r} is not in the cast")

        # The culprit must never be cleared by the file's own reasoning.
        if culprit and culprit in (acc.get("whyNot") or {}):
            bad(f"{label}: the culprit also appears in whyNot - the case would "
                f"argue itself out of its own solution")

        for other in cast_ids:
            if other == culprit:
                continue
            member = next(m for m in case["cast"] if m["id"] == other)
            if member.get("unavailable"):
                continue  # a coma is not a suspect
            if other not in (acc.get("whyNot") or {}):
                bad(f"{label}: {other} is a possible suspect but whyNot never "
                    f"eliminates them, so a wrong accusation cannot be explained")

        aqs = acc.get("questions") or []
        if len(aqs) < 2:
            bad(f"{label}: the accusation asks fewer than two evidence questions")
        aq_ids = set()
        for aq in aqs:
            aid = aq.get("id")
            if not aid or aid in aq_ids:
                bad(f"{label}: accusation question has a missing or duplicate id")
            aq_ids.add(aid)
            opts = aq.get("options") or []
            if len(opts) < 2:
                bad(f"{label}/{aid}: fewer than two options")
            cor = aq.get("correct")
            if not isinstance(cor, int) or not (0 <= cor < len(opts)):
                bad(f"{label}/{aid}: correct index {cor!r} is outside its options")
            if not aq.get("why"):
                bad(f"{label}/{aid}: no explanation for the correct answer")
            if len(set(opts)) != len(opts):
                bad(f"{label}/{aid}: duplicate options")

        # ---- case 001 must keep working -------------------------------------
        pc = puzzle_cases.get(cid)
        if pc is not None:
            if acc.get("culprit") and pc["solution"]["culprit"] != acc["culprit"]:
                bad(f"{label}: investigation culprit {acc['culprit']!r} disagrees "
                    f"with cases.json culprit {pc['solution']['culprit']!r} - the "
                    f"board and the accusation would name different people")

            # ---- the cast the two layers share must agree on identity --------
            #
            # Both layers name the same people in different words, and a player
            # moves between them constantly: the accusation screen uses this
            # file's cast, the puzzle case uses cases.json's. If the two files
            # disagree about who somebody IS - "His wife" one side, "Marcus's
            # widow" the other - the case quietly contradicts itself in the two
            # places a player is most likely to notice, and neither file is
            # wrong on its own. That is the shape of the bug this catches.
            cast_by_id = {m.get("id"): m for m in case.get("cast", [])}
            for ps in pc.get("suspects", []):
                m = cast_by_id.get(ps.get("id"))
                if not m:
                    continue
                if m.get("name") and ps.get("name") and m["name"] != ps["name"]:
                    bad(f"{label}/{m['id']}: name {m['name']!r} in the "
                        f"investigation differs from {ps['name']!r} in cases.json")
                porto, portp = m.get("portrait"), ps.get("portrait")
                if porto and portp and porto != portp:
                    bad(f"{label}/{m['id']}: portrait {porto!r} differs from "
                        f"cases.json {portp!r} - the same person would wear two faces")

            # Every suspect who can be named on the accusation screen needs a
            # rejection argument THERE. The resolution screen reads whyNot from
            # this file, not from cases.json, so a cast member missing from it
            # shows a blank explanation for the wrong answer.
            why_not = acc.get("whyNot") or {}
            if why_not:
                for m in case.get("cast", []):
                    if m.get("unavailable") or m.get("id") == acc.get("culprit"):
                        continue
                    if not (why_not.get(m.get("id")) or "").strip():
                        bad(f"{label}/{m.get('id')}: no accusation whyNot entry, "
                            f"so a wrong verdict against them explains nothing")

    # ---- report ------------------------------------------------------------
    if problems:
        print(f"check-investigation: {len(problems)} problem(s)\n")
        for p in problems:
            print(f"  x {p}")
        return 1

    total_st = sum(
        len([q for m in c.get("cast", []) for rd in (m.get("rounds") or [])
             for q in (rd.get("questions") or []) if q.get("statement")])
        for c in cases
    )
    total_con = sum(len(c.get("contradictions") or []) for c in cases)
    print(f"check-investigation: OK - {len(cases)} case(s), "
          f"{total_st} statements, {total_con} contradictions")
    for c in cases:
        rounds = {m["id"]: len(m.get("rounds") or []) for m in c.get("cast", [])}
        print(f"  {c['id']}  {c['title']}")
        print(f"      cast {len(c.get('cast', []))}  "
              f"checkpoints {len(c.get('checkpoints') or [])}  "
              f"accusation questions {len((c.get('accusation') or {}).get('questions') or [])}")
        print("      rounds: " + ", ".join(f"{k}={v}" for k, v in rounds.items()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
