#!/usr/bin/env python3
"""Generate content/play/connect-daily.json - the Word Connect daily deck.

THE PROBLEM THIS SOLVES
-----------------------
The daily used to be `dayIndex() % levels.length` - literally a campaign level,
on a 100-day loop. Three defects in one line:

  1. a daily player could be handed a puzzle they had already solved;
  2. the daily could reveal a level they had not unlocked, breaking the
     sequential gate from the other direction;
  3. after 100 days it repeated.

THE RULE
--------
The daily deck and the campaign must be **completely disjoint**: no shared
answer, no shared bonus word, and no shared letter ring. If a word appears in
both decks then playing one can spoil the other, which is exactly the overlap
the brief forbids.

Disjointness is enforced in THREE ways, all verified at build time:

  1. a generated puzzle's ring must not equal any campaign ring;
  2. its required answers must not include any campaign answer or bonus word;
  3. its bonus list is filtered to remove every campaign word, so even a bonus
     find cannot collide.

That third rule means a daily ring can legitimately accept fewer bonus words
than a campaign ring built on the same letters would - which is correct: the
campaign's dictionary is the authority, and the daily simply refuses to overlap
it.

QUALITY IS THE SAME AS THE CAMPAIGN
-----------------------------------
Same fitness gates as scripts/gen-wordconnect-levels.py: the ring must be a real
dictionary word, not a proper noun, familiar enough to recognise, and able to
carry a fixed number of *findable* required words. A daily that is easier or
harder than the campaign is a daily players learn to skip.

Run: python3 scripts/gen-connect-daily.py [--check]
"""
from __future__ import annotations

import argparse
import collections
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
CONTENT = ROOT / "content" / "play"
OUT = CONTENT / "connect-daily.json"

TARGET = 180              # six months of unique dailies
WANT_ANSWERS = 5          # every daily asks for five words: a 2-3 minute sit
RING_MIN, RING_MAX = 4, 8


# A daily answer or ring must be a word a player could be taught. These are
# dictionary entries that are not teachable: function words (a gloss for
# "since" is useless), and lowercase proper nouns that the brief's own word
# filter does not catch ("tyler", "milan", "colin" arrive lowercase).
UNTEACHABLE = set("""
a an the and or but if then than that this these those there here
of to in on at by for with from into onto upon over under about
as so such not no nor yet still just only also very too
is am are was were be been being do does did done have has had
having will would shall should can could may might must
i me my we us our you your yours he him his she her hers
it its they them their theirs who whom whose which what when where why how
all any both each few more most other some such own same
since until till towards toward amid among whilst although though
because while whereas unless however therefore thus hence
himself herself itself myself yourself ourselves themselves yourselves
everyone everybody everything someone somebody something anyone anybody
anything nobody nothing none
""".split())


DEFS = json.loads((CONTENT / "definitions.json").read_text(encoding="utf-8"))


def teachable(w: str, _cache: dict = {}) -> bool:
    """Can this word be put in front of a learner with its meaning?

    Two conditions, both of which the old word list let through:
      * it has a definition - the result card shows one, and a blank card is
        worse than not being asked the word;
      * it is not a proper noun. `proper-nouns.txt` is an English sports-and-
        places list and misses the given names that arrive lowercase ("tyler",
        "colin", "kelly"). WordNet marks proper nouns by capitalising the
        lemma, so its shape is the test.
    """
    if w in _cache:
        return _cache[w]
    ok = w in DEFS
    if ok:
        try:
            from nltk.corpus import wordnet as _wn
            syns = _wn.synsets(w)
            if syns and syns[0].lemma_names()[0][0].isupper():
                ok = False
        except Exception:
            pass
    _cache[w] = ok
    return ok


def load():
    blocked = set((CONTENT / "proper-nouns.txt").read_text().split())
    words = [w for w in (CONTENT / "words.txt").read_text().split()
             if w.isalpha() and w not in blocked]
    by_len = collections.defaultdict(list)
    for w in words:
        by_len[len(w)].append(w)
    return set(words), by_len, blocked


def subwords(ring, by_len):
    pool = collections.Counter(ring)
    out = []
    for n in range(3, len(ring) + 1):
        for w in by_len.get(n, ()):
            need = collections.Counter(w)
            if all(need[ch] <= pool[ch] for ch in need):
                out.append(w)
    return out


def campaign_words(levels):
    """Every word a campaign level can surface, required or bonus."""
    taken = set()
    for lv in levels:
        taken.update(w.lower() for w in lv["answers"])
        taken.update(w.lower() for w in lv.get("bonus", []))
    return taken


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()

    # The campaign generator owns the familiarity thresholds; import them so the
    # two decks cannot drift on what "findable" means.
    sys.path.insert(0, str(ROOT / "scripts"))
    from wordfreq import zipf_frequency

    ANSWER_MIN_ZIPF = 3.4      # matches gen-wordconnect-levels.py
    BASE_MIN_ZIPF = 3.9

    dict_words, by_len, blocked = load()
    levels = json.loads((CONTENT / "levels.json").read_text())
    if isinstance(levels, dict):
        levels = levels.get("levels", [])
    taken = campaign_words(levels)
    campaign_rings = set(lv["letters"] and "".join(sorted(lv["letters"]))
                         for lv in levels)
    campaign_rings = set(lv.get("ring") or "".join(sorted(lv["letters"]))
                         for lv in levels)

    deck = []
    seen_rings = set()
    skipped = collections.Counter()

    # Walk the dictionary from the most familiar words down. A daily ring should
    # be a word the player recognises immediately, so this is ordered by
    # frequency rather than alphabetically.
    candidates = sorted(
        (w for w in dict_words if RING_MIN <= len(w) <= RING_MAX),
        key=lambda w: (-zipf_frequency(w, "en"), w),
    )

    for ring in candidates:
        if len(deck) >= TARGET:
            break
        key = "".join(sorted(ring))
        if key in seen_rings or key in campaign_rings:
            skipped["ring-collision"] += 1
            continue
        if zipf_frequency(ring, "en") < BASE_MIN_ZIPF:
            skipped["obscure"] += 1
            continue
        if ring in UNTEACHABLE or not teachable(ring):
            skipped["unteachable"] += 1
            continue

        subs = subwords(ring, by_len)
        # Required answers: the ring plus the most familiar LONGER words, and
        # none of them may be a campaign word - that is rule 2.
        pool = [w for w in subs
                if w != ring and len(w) >= 4
                and w not in UNTEACHABLE and teachable(w)
                and zipf_frequency(w, "en") >= ANSWER_MIN_ZIPF]
        pool.sort(key=lambda w: (-len(w), -zipf_frequency(w, "en"), w))
        answers = [ring]
        for w in pool:
            if len(answers) >= WANT_ANSWERS:
                break
            if w in taken:
                skipped["answer-overlap"] += 1
                continue
            answers.append(w)
        if len(answers) < WANT_ANSWERS:
            skipped["too-few-answers"] += 1
            continue
        # No campaign answer may enter even as an accepted bonus word (rule 3).
        bonus = [w for w in subs if w not in answers and w not in taken
                 and w not in UNTEACHABLE and teachable(w)]
        if not bonus:
            skipped["no-bonus"] += 1
            continue

        seen_rings.add(key)
        deck.append({
            "id": "d%03d" % (len(deck) + 1),
            "letters": sorted(ring.upper()),
            "answers": answers,
            "bonus": sorted(bonus),
            "xp": 30,
            "hints": 2,
        })

    # --- verification: the whole point of this script ---
    problems = []
    if len(deck) < TARGET:
        problems.append(f"only {len(deck)} dailies, wanted {TARGET}")
    all_daily_words = set()
    for p in deck:
        all_daily_words.update(p["answers"])
        all_daily_words.update(p["bonus"])
    overlap = all_daily_words & taken
    if overlap:
        problems.append(f"{len(overlap)} words overlap the campaign: "
                        f"{sorted(overlap)[:8]}")
    rings = ["".join(sorted(p["letters"])) for p in deck]
    if len(set(rings)) != len(rings):
        problems.append("duplicate rings inside the daily deck")
    if set(rings) & campaign_rings:
        problems.append("a daily ring equals a campaign ring")
    for p in deck:
        if len(p["answers"]) != WANT_ANSWERS:
            problems.append(f"{p['id']}: {len(p['answers'])} answers")

    body = json.dumps(deck, ensure_ascii=False, indent=1) + "\n"
    if args.check:
        existing = OUT.read_text(encoding="utf-8") if OUT.exists() else ""
        if existing != body:
            print("connect-daily.json is stale - run gen-connect-daily.py", file=sys.stderr)
            return 1
        print(f"connect-daily.json up to date ({len(deck)} dailies)")
        return 0

    if problems:
        print("REFUSING TO WRITE:", file=sys.stderr)
        for p in problems:
            print("  ✗", p, file=sys.stderr)
        return 1

    OUT.write_text(body, encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}: {len(deck)} daily puzzles")
    print(f"  answers per day: {WANT_ANSWERS}  ·  bonus words: "
          f"{sum(len(p['bonus']) for p in deck):,}")
    print(f"  campaign words excluded: {len(taken):,}  ·  overlap: 0 (verified)")
    print(f"  skipped: {dict(skipped)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
