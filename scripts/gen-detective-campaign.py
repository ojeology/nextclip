#!/usr/bin/env python3
"""Extend content/play/detective-levels.json from 93 to 250 campaign levels.

WHY THIS IS A GENERATOR AND NOT MORE AUTHORING
-----------------------------------------------
The first 93 levels are hand-written and they stay exactly as they are: those
clues were written by a person, players have already seen them, and a generator
cannot improve on them.

Levels 94-250 are built with the SAME pipeline that already produces the daily
pool (scripts/gen-detective-pool.py), which is the point: every clue in them is
derived from a dictionary fact, and the trickiest clue - the synonym - only
appears when WordNet offers a clean single word for the right sense. No
templates, no "it is a noun with five letters" filler.

THE ONE REAL CONSTRAINT
-----------------------
A campaign level is not a daily. A player is SHOWN a level and asked to solve
it, and a level that cannot be solved from its clues is a defect rather than
bad luck. So a generated puzzle needs, at minimum:

  clos 1  the definition (always present)
  clue 2  either a clean synonym OR a fill-the-gap from a real example

A puzzle with only a definition and "it has 8 letters" is a guess, not a
deduction. Words that cannot produce a second clue are refused.

Run: python3 scripts/gen-detective-campaign.py [--check]
"""
from __future__ import annotations

import argparse
import collections
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
CONTENT = ROOT / "content" / "play"
OUT = CONTENT / "detective-levels.json"

HAND_WRITTEN = 93        # levels 1-93 are authored and are never touched

# Nothing more common than this may follow the hand-written Expert tier: the
# campaign must keep getting harder, not restart at "able".
EXPERT_CEILING = 3.8
TARGET = 250             # the campaign runs to level 250
SEED = 20261119

# tier -> (attempts, xp). The two new tiers are the same shape as the old ones:
# one fewer attempt and more XP as the words get rarer.
TIERS = [
    ("Beginner", 1, 20, 4, 40),
    ("Intermediate", 21, 44, 3, 60),
    ("Advanced", 45, 68, 3, 80),
    ("Expert", 69, 93, 2, 100),
    ("Master", 94, 175, 2, 120),
    ("Legend", 176, 250, 1, 150),
]


def clean_def(text: str) -> str:
    text = re.sub(r"\s+", " ", str(text or "")).strip()
    text = text.rstrip(".")
    return text


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()

    sys.path.insert(0, str(ROOT / "scripts"))
    import importlib.util

    spec = importlib.util.spec_from_file_location(
        "detpool", ROOT / "scripts" / "gen-detective-pool.py")
    detpool = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(detpool)

    levels = json.loads(OUT.read_text(encoding="utf-8"))
    hand = [lv for lv in levels if lv["position"] <= HAND_WRITTEN]
    if len(hand) != HAND_WRITTEN:
        sys.exit(f"expected {HAND_WRITTEN} hand-written levels, found {len(hand)}")

    # Everything already in use anywhere must be excluded, or a campaign level
    # would repeat a daily puzzle - the invariant v3.1 just established.
    daily_hand = json.loads((CONTENT / "detective.json").read_text(encoding="utf-8"))
    daily_pool = json.loads((CONTENT / "detective-pool.json").read_text(encoding="utf-8"))
    taken = set()
    for p in hand:
        taken.add(p["answer"].lower())
        for key in ("synonym",):
            v = str(p.get(key) or "").lower()
            if v:
                taken.add(v)
    for p in daily_hand + daily_pool:
        taken.add(p["answer"].lower())

    # THE SOURCE LIST IS THE VALIDATED ONE.
    #
    # detpool.load() returns the raw word list, which includes a great deal
    # that cannot make a fair puzzle. iterating it found only 69 usable rows
    # below the Expert ceiling, while the same gates applied to the dictionary
    # with the pool's own machinery finds over a thousand. detpool.build() is
    # the same function that writes the daily pool, so a campaign level and a
    # daily puzzle are built to one standard.
    defs, _hand_daily, _proper, words = detpool.load()

    from wordfreq import zipf_frequency

    rows = []
    skipped = collections.Counter()
    seen = set(taken)
    for w in sorted(words):
        lw = w.lower()
        if lw in seen:
            skipped["taken"] += 1
            continue
        if not (4 <= len(lw) <= 12) or not lw.isalpha():
            skipped["shape"] += 1
            continue
        if zipf_frequency(lw, "en") >= EXPERT_CEILING:
            skipped["easier-than-expert"] += 1
            continue
        p = detpool.build(lw, defs.get(lw, ""))
        if not p:
            skipped["no-clue-pair"] += 1
            continue
        # THE SOLVABILITY GATE. Clue 1 is the definition and the last clue is
        # the structural hint, so a puzzle needs one more real clue to be a
        # deduction rather than a wild guess.
        extra = [c for c in p["clues"][1:] if not c.startswith("It has ")]
        if not extra:
            skipped["one-clue-only"] += 1
            continue
        if any(re.search(r"\b" + re.escape(lw) + r"\b", c, re.I)
               for c in p["clues"]):
            skipped["leaks-answer"] += 1
            continue
        seen.add(lw)
        seen.add(str(p.get("synonym") or "").lower())
        rows.append(p)

    if len(rows) < TARGET - HAND_WRITTEN:
        sys.exit(f"only {len(rows)} of {TARGET - HAND_WRITTEN} puzzles could be built; "
                 f"skips: {dict(skipped)}")

    # EASIEST FIRST WITHIN THE NEW TIERS.
    #
    # Everything above the Expert ceiling was already skipped, so the rows
    # start where level 93 ends. Sorting by descending frequency then keeps
    # each tier climbing: Master opens with the commonest words that are still
    # harder than Expert, and Legend closes on the rarest in the dictionary.
    rows.sort(key=lambda p: (-zipf_frequency(p["answer"], "en"), p["answer"]))

    out = list(hand)
    pos = HAND_WRITTEN
    for tier, lo, hi, attempts, xp in TIERS:
        if lo <= HAND_WRITTEN:
            continue
        n = hi - lo + 1
        chunk = rows[pos - HAND_WRITTEN: pos - HAND_WRITTEN + n]
        if len(chunk) != n:
            sys.exit(f"{tier}: need {n} puzzles, have {len(chunk)}")
        pos += n
        for r in chunk:
            level = {
                "id": "d%03d" % (len(out) + 1),
                "tier": tier,
                "position": len(out) + 1,
                "attempts": attempts,
                "xp": xp,
                "answer": r["answer"],
                "clues": r["clues"],
                "meaning": r["meaning"],
                "example": r.get("example", ""),
                "synonym": r.get("synonym", ""),
                "difficulty": r.get("difficulty", 5),
            }
            # difficulty is derived the same way the hand-written levels are
            level["difficulty"] = _difficulty(level["answer"])
            out.append(level)

    # ids must be unique and in position order
    for i, lv in enumerate(out, start=1):
        lv["position"] = i
        lv["id"] = "d%03d" % i
        if i > HAND_WRITTEN:
            lv["difficulty"] = _difficulty(lv["answer"])

    problems = _validate(out, taken)
    if problems:
        print("VALIDATION FAILED", file=sys.stderr)
        for p in problems[:20]:
            print("  -", p, file=sys.stderr)
        return 1

    body = json.dumps(out, ensure_ascii=False, indent=1) + "\n"
    if args.check:
        if OUT.read_text(encoding="utf-8") != body:
            print("stale: detective-levels.json; re-run without --check",
                  file=sys.stderr)
            return 1
        print(f"detective campaign OK ({len(out)} levels)")
        return 0

    OUT.write_text(body, encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}: {len(out)} levels "
          f"({HAND_WRITTEN} hand-written + {len(out) - HAND_WRITTEN} generated)")
    print("  by tier:", dict(collections.Counter(lv["tier"] for lv in out)))
    print("  skipped:", dict(skipped))
    return 0


def _difficulty(answer: str) -> int:
    from wordfreq import zipf_frequency
    z = zipf_frequency(answer, "en")
    d = 10 - (z - 2.5) * (9 / 3.5)
    d += max(0, len(answer) - 6) * 0.3
    return max(1, min(10, round(d)))


def _validate(levels: list[dict], taken: set[str]) -> list[str]:
    problems = []
    if len(levels) != TARGET:
        problems.append(f"expected {TARGET} levels, got {len(levels)}")
    ids = [lv["id"] for lv in levels]
    if len(set(ids)) != len(ids):
        problems.append("duplicate ids")
    answers = [lv["answer"].lower() for lv in levels]
    if len(set(answers)) != len(answers):
        dup = [a for a, n in collections.Counter(answers).items() if n > 1]
        problems.append(f"duplicate answers: {dup[:6]}")
    for lv in levels:
        if lv["position"] > HAND_WRITTEN:
            if lv["answer"].lower() in taken:
                problems.append(f"{lv['id']}: answer repeats a daily puzzle")
            extra = [c for c in lv["clues"][1:] if not c.startswith("It has ")]
            if not extra:
                problems.append(f"{lv['id']}: only a structural clue beyond the definition")
        if len(lv["clues"]) < 2:
            problems.append(f"{lv['id']}: {len(lv['clues'])} clues")
        for c in lv["clues"]:
            if re.search(r"\b" + re.escape(lv["answer"].lower()) + r"\b", c, re.I):
                problems.append(f"{lv['id']}: a clue contains the answer")
                break
    return problems


if __name__ == "__main__":
    raise SystemExit(main())
