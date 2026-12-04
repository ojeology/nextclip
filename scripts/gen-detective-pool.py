#!/usr/bin/env python3
"""Generate content/play/detective-pool.json - a large clue-puzzle pool.

WHY
---
The shipped daily challenge rotates through 55 hand-written puzzles. That is
five and a half weeks of dailies, after which a regular player starts meeting
puzzles they have already solved - which is exactly the "recycled daily" problem
the brief forbids.

WHAT THIS DOES, AND WHAT IT DOES NOT DO
---------------------------------------
It does NOT invent clues from a template. A clue like "it is a noun with five
letters" is not a clue, and the brief is explicit that clues must not be
obscure or ambiguous. Every sentence produced here is derived from a real
dictionary fact about the word:

  clue 1  the actual definition, lightly rewritten into second person
  clue 2  a real synonym (only when WordNet offers a clean, single-word one),
          or a short usage frame built from a real example, or omitted
  clue 3  the structural clue: how many letters, and what it starts with

A word is only included if it produces at least TWO usable clues, of which
clue 1 is always the definition. Words whose synonyms are obviously misleading
("pragmatic" -> "pragmatic sanction") are dropped rather than shipped.

QUALITY GATES (all enforced, counts printed):
  - 4-12 letters, letters only
  - must have a definition of 25-120 characters
  - must not be a proper noun
  - must not already be a hand-written puzzle answer (those always win)
  - synonym, when used, must be a different word, 2+ chars, not a multiword
    phrase, and not a near-identical spelling of the answer
  - clue text must not contain the answer or an obvious inflection of it

Run: python3 scripts/gen-detective-pool.py [--check]
"""
from __future__ import annotations

import argparse
import json
import pathlib
import re
import sys

from nltk.corpus import wordnet as wn
from wordfreq import zipf_frequency

ROOT = pathlib.Path(__file__).resolve().parents[1]
CONTENT = ROOT / "content" / "play"
OUT = CONTENT / "detective-pool.json"

MIN_LEN, MAX_LEN = 4, 12
TARGET = 480          # aim for 480 puzzles: over a year of one-a-day


def load():
    defs = json.loads((CONTENT / "definitions.json").read_text(encoding="utf-8"))
    hand = json.loads((CONTENT / "detective.json").read_text(encoding="utf-8"))
    proper = set(w.lower() for w in
                 (CONTENT / "proper-nouns.txt").read_text().split())
    words = (CONTENT / "words.txt").read_text().split()
    return defs, hand, proper, words


def clean_def(d: str) -> str:
    """The shipped gloss, tidied into a sentence that can stand as a clue."""
    d = d.strip()
    d = re.sub(r"\s+", " ", d)
    d = d.rstrip(".")
    return d


def usable_synonym(answer: str, gloss: str) -> str | None:
    """A clean single-word synonym, or None.

    Deliberately strict. A synonym that is itself the answer's plural, or a
    technical phrase, or a word the player will not know either, makes the clue
    worse than no clue.
    """
    best = None
    for syn in wn.synsets(answer):
        # Same sense family as the gloss, so we do not pull a synonym of a
        # completely different meaning of the word.
        gw = set(re.findall(r"[a-z]+", gloss.lower()))
        dw = set(re.findall(r"[a-z]+", syn.definition().lower()))
        if not gw or not dw or len(gw & dw) / len(gw) < 0.4:
            continue
        for lem in syn.lemmas():
            name = lem.name().replace("_", " ").lower()
            if name == answer or " " in name:
                continue
            if len(name) < 4 or len(name) > 14:
                continue
            # A synonym contained in the answer (ahem/"hem", hush/"sh") is a
            # fragment of the word, not another word for it.
            if name in answer or answer in name:
                continue
            if name.startswith(answer) or answer.startswith(name):
                continue        # "pragmatic"/"pragmatic sanction" style trap
            if name in ("thing", "something", "someone", "person", "object"):
                continue
            # A SYNONYM THE PLAYER HAS NEVER SEEN IS NOT A CLUE.
            #
            # "Another word for it is \u201cledgeman\u201d" is not a hint, it is a
            # second puzzle - the player must now work out what the synonym
            # means before they can use it. WordNet contains a great deal of
            # this: obscure dialect ("drogue" for a sea anchor), technical
            # compounds ("rosin" for resin), and words that are simply not in
            # circulation. The floor is the same familiarity test the answers
            # themselves have to pass.
            if zipf_frequency(name, "en") < 3.0:
                continue
            if not name.isalpha():
                continue
            if best is None or len(name) < len(best):
                best = name
    return best


def example_clue(answer: str, gloss: str) -> str | None:
    """A usage clue built from a real example sentence with the word blanked."""
    for syn in wn.synsets(answer):
        gw = set(re.findall(r"[a-z]+", gloss.lower()))
        dw = set(re.findall(r"[a-z]+", syn.definition().lower()))
        if not gw or not dw or len(gw & dw) / len(gw) < 0.4:
            continue
        for ex in syn.examples():
            ex = ex.strip().replace("_", " ")
            if len(ex.split()) < 4:
                continue
            m = re.search(r"\b" + re.escape(answer) + r"(s|es|ed|ing)?\b",
                          ex, re.I)
            if not m:
                continue
            blanked = ex[:m.start()] + "______" + ex[m.end():]
            blanked = blanked[0].upper() + blanked[1:]
            if not blanked.endswith((".", "!", "?")):
                blanked += "."
            if len(blanked) > 110:
                continue
            return "Fill the gap: " + blanked
    return None


def build(answer: str, gloss: str):
    gloss_clean = clean_def(gloss)
    if not (25 <= len(gloss_clean) <= 120):
        return None

    clues = [gloss_clean[0].upper() + gloss_clean[1:] + "."]

    syn = usable_synonym(answer, gloss)
    if syn:
        clues.append("Another word for it is \u201c" + syn + "\u201d.")

    ex = example_clue(answer, gloss)
    if ex:
        clues.append(ex)

    # Structural clue last, and ALWAYS: it is the one that rescues a stuck
    # player, and giving it last means the earlier clues still do the
    # reasoning. It is appended after the optional middle clue, so it can never
    # be squeezed out by one.
    clues.append("It has " + str(len(answer)) + " letters and begins with "
                 + answer[0].upper() + ".")

    if len(clues) < 3:
        return None
    # Keep exactly three: definition, best middle clue, structural. The middle
    # clue prefers a synonym because it is the most useful kind, and falls back
    # to a fill-the-gap sentence.
    if len(clues) > 3:
        mid = clues[1]
        clues = [clues[0], mid, clues[-1]]

    return {
        "answer": answer,
        "clues": clues[:3],
        "meaning": gloss_clean[0].upper() + gloss_clean[1:] + ".",
        "synonym": syn or "",
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()

    defs, hand, proper, words = load()
    taken = set(p["answer"].lower() for p in hand)
    # THE DAILY MUST NOT ANSWER A CAMPAIGN LEVEL.
    #
    # The pool used to exclude only the 55 hand-written daily answers, so 27 of
    # its puzzles repeated an answer the player had already been quizzed on in
    # the Detective campaign - either as the clue target of a level or as the
    # synonym shown in one. Both leak: a puzzle you have already been told the
    # answer to is not a puzzle. Levels always win, so they are excluded here
    # and the daily draws the remainder.
    campaign = json.loads((CONTENT / "detective-levels.json")
                          .read_text(encoding="utf-8"))
    campaign_words = set()
    for lv in campaign:
        for key in ("answer", "synonym"):
            v = str(lv.get(key) or "").strip().lower()
            if v:
                campaign_words.add(v)
    taken |= campaign_words
    # The hand-written daily file is the one thing this script does not write,
    # so it is checked rather than trusted: any of its answers that duplicates a
    # campaign answer is reported as an error and must be retired by hand.
    hand_answers = set(p["answer"].lower() for p in hand)
    clash = sorted(hand_answers & campaign_words)
    if clash:
        print("ERROR: hand-written daily answers collide with campaign:",
              ", ".join(clash), file=sys.stderr)
        return 1

    pool = []
    skipped = {"short": 0, "proper": 0, "hand": 0, "no-def": 0, "thin": 0}
    for w in words:
        lw = w.lower()
        if lw in taken:
            skipped["hand"] += 1
            continue
        if lw in proper:
            skipped["proper"] += 1
            continue
        if not (MIN_LEN <= len(lw) <= MAX_LEN) or not lw.isalpha():
            skipped["short"] += 1
            continue
        # Inflections make poor puzzles: "acts", "acts", "amended". The base
        # form is the interesting word, and it will be in the pool on its own.
        if len(lw) > 5 and lw.endswith(("ing", "ed", "ly", "ies")):
            skipped["short"] += 1
            continue
        # A plural whose singular is also a real word is a bad answer: the
        # player reasons toward "act" and the structural clue says four letters.
        if lw.endswith("s") and not lw.endswith("ss"):
            sing = lw[:-1]
            if sing in set(w.lower() for w in words):
                skipped["short"] += 1
                continue
        # Interjections and onomatopoeia ("ahem", "hmm", "tsk") have no
        # teachable meaning and their synonyms are nonsense.
        if wn.synsets(lw) and wn.synsets(lw)[0].pos() not in ("n", "v", "a", "s", "r"):
            skipped["short"] += 1
            continue
        gloss = defs.get(lw)
        if not gloss:
            skipped["no-def"] += 1
            continue
        p = build(lw, gloss)
        if not p:
            skipped["thin"] += 1
            continue
        # Final guard: no clue may contain the answer itself.
        if any(re.search(r"\b" + re.escape(lw) + r"\b", c, re.I) for c in p["clues"]):
            skipped["thin"] += 1
            continue
        pool.append(p)

    # Prefer words that carry a synonym clue: they are the most solvable, so
    # the top of the pool is the best material and the tail is the fallback.
    # Richness first: a puzzle with a synonym AND a fill-the-gap clue is the
    # most solvable. Then longer answers, which are more interesting than
    # four-letter ones. Sorting by length first buried the pool in 4-letter
    # words and made the daily feel like it was getting easier over time.
    def richness(p):
        has_syn = 1 if p["synonym"] else 0
        has_gap = 1 if any(c.startswith("Fill the gap") for c in p["clues"]) else 0
        return (-(has_syn + has_gap), -len(p["answer"]), p["answer"])

    pool.sort(key=richness)

    # SPREAD THE ALPHABET. Sorted by richness the pool was 340 "A" words in a
    # row, so a month of dailies was all A-words - which players notice, and
    # which also makes the structural clue ("begins with A") useless. Deal the
    # pool out by first letter, round-robin, so consecutive days change letter.
    by_letter = {}
    for p in pool:
        by_letter.setdefault(p["answer"][0], []).append(p)
    ordered = []
    while len(ordered) < len(pool):
        for letter in sorted(by_letter):
            bucket = by_letter[letter]
            if bucket and len(ordered) < len(pool):
                ordered.append(bucket.pop(0))
    pool = ordered
    pool = pool[:TARGET]

    body = json.dumps(pool, ensure_ascii=False, indent=1) + "\n"
    if args.check:
        existing = OUT.read_text(encoding="utf-8") if OUT.exists() else ""
        if existing != body:
            print("detective-pool.json is stale", file=sys.stderr)
            return 1
        print(f"detective-pool.json up to date ({len(pool)} puzzles)")
        return 0

    OUT.write_text(body, encoding="utf-8")
    with_syn = sum(1 for p in pool if p["synonym"])
    print(f"wrote {OUT.relative_to(ROOT)}: {len(pool)} puzzles "
          f"({with_syn} with a synonym clue, {len(pool)-with_syn} without)")
    print(f"  skipped: {skipped}")
    print(f"  days of unique dailies: {len(pool)} (plus {len(hand)} hand-written)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
