#!/usr/bin/env python3
"""Generate content/play/definitions.json from WordNet.

WHY
---
The brief asks for definitions "where available" on the completion screen, and
the shipped file only covered 140 of the 8,129 words. A found word with no
definition is a dead end - the player learns the word is valid and nothing else.
WordNet gives a real definition for almost every ordinary English word, so we
generate rather than hand-write.

RULES
-----
  - Hand-written definitions always win. They were written for this game, in
    this voice; a database gloss cannot beat them.
  - Pick the most concrete sense: a noun gloss beats a verb gloss for a word
    that is both, because "a large building..." teaches more than "to ...".
  - Strip WordNet's parenthetical qualifiers, which read like a dictionary
    rather than a game.
  - Keep glosses short enough to sit in a result card without wrapping.

Run: python3 scripts/gen-definitions.py [--check]
"""
from __future__ import annotations

import argparse
import json
import pathlib
import re
import sys

from nltk.corpus import wordnet as wn

ROOT = pathlib.Path(__file__).resolve().parents[1]
CONTENT = ROOT / "content" / "play"

MAX_LEN = 110          # a longer gloss stops being readable on a phone
POS_PREF = ["n", "a", "s", "v", "r"]   # nouns first: they teach most


def clean_gloss(text: str) -> str:
    """WordNet glosses carry dictionary furniture: '; "quoted example"' tails
    and parenthetical qualifiers."""
    text = text.split(";")[0]
    text = re.sub(r"\s*\([^)]*\)", "", text)
    text = text.strip().rstrip(".")
    return text


def gloss_for(word: str) -> str | None:
    synsets = wn.synsets(word)
    if not synsets:
        return None

    # WordNet orders synsets by how COMMONLY each sense is used, so the first
    # sensible gloss is the meaning a player is most likely reaching for.
    # (Picking the shortest gloss instead produced "chair -> the position of
    # professor" and "martial -> Roman poet": correct, and useless.)
    best = None
    for syn in synsets:
        # a capitalised lemma is a name that leaked into the word list
        if any(l.name()[0].isupper() for l in syn.lemmas() if l.name() == word.capitalize()):
            continue
        g = clean_gloss(syn.definition())
        if not g or len(g) < 6:
            continue
        best = g
        break
    if best and len(best) > MAX_LEN:
        best = best[:MAX_LEN].rsplit(" ", 1)[0] + "..."
    return best


def build() -> dict:
    path = CONTENT / "definitions.json"
    existing = json.loads(path.read_text()) if path.exists() else {}

    words = [w for w in (CONTENT / "words.txt").read_text().split() if w.isalpha()]
    out = dict(existing)
    added = 0
    for w in words:
        if w in out and out[w]:
            continue            # hand-written wins
        g = gloss_for(w)
        if g:
            out[w] = g
            added += 1
    return out, added


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()

    defs, added = build()
    text = json.dumps(dict(sorted(defs.items())), ensure_ascii=False, indent=1) + "\n"
    out = CONTENT / "definitions.json"

    if args.check:
        if not out.exists() or out.read_text() != text:
            print("definitions.json is stale; re-run without --check", file=sys.stderr)
            return 1
        print(f"definitions.json OK ({len(defs)} entries)")
        return 0

    out.write_text(text, encoding="utf-8")
    print(f"wrote {out.relative_to(ROOT)}: {len(defs)} definitions (+{added} from WordNet)")

    sample = [(w, defs[w]) for w in ("castle", "monster", "treasure", "sprig", "mite") if w in defs]
    for w, g in sample:
        print(f"  {w:10} {g}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
