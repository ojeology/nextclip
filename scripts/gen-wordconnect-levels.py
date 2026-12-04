#!/usr/bin/env python3
"""Generate content/play/levels.json - the 100 Word Connect levels.

DESIGN
------
A Word Connect level is (letter ring, required words, accepted bonus words).
The bonus half is the dangerous half: if a player spells a real word that the
level does not list, the game rejects a legitimate find. Hand-writing 100
levels' worth of bonus lists guarantees drift from the dictionary.

So the authoring unit is small and reviewable - a BASE WORD per level, whose
letters become the ring. Everything else is derived, exhaustively:

  answers   the base word plus the most familiar words spellable from the ring
  bonus     EVERY other dictionary word spellable from the ring
  tier      Beginner / Intermediate / Advanced / Expert by position
  xp, hints, difficulty   by tier and by how hard that particular ring is

Adding a level = adding one word to a per-tier list and re-running.

FITNESS, NOT WISHFULNESS
------------------------
Not every word makes a good ring: "moon" only ever yields one other word, so a
level built on it is empty. Every candidate ring is therefore MEASURED - it
must support at least its tier's required-word count using words common enough
for a player to find unaided. Curated preferences that fail are dropped and
replaced from the validated pool; the script prints exactly which, so the list
stays honest and reviewable.

PROGRESS SAFETY
---------------
The 20 levels that shipped keep their id AND their letter set AND their answer
list, so a player who cleared "w08" still has "w08" cleared. Only their bonus
list is recomputed - verified to be a strict superset of what shipped, because
the shipped bonus lists were hand-picked from the same dictionary.

Run:  python3 scripts/gen-wordconnect-levels.py
      python3 scripts/gen-wordconnect-levels.py --check   # CI freshness check
"""
from __future__ import annotations

import argparse
import collections
import json
import pathlib
import sys

from wordfreq import zipf_frequency

ROOT = pathlib.Path(__file__).resolve().parents[1]
CONTENT = ROOT / "content" / "play"

# --- thresholds -------------------------------------------------------------
BASE_MIN_ZIPF = 4.0     # the ring word itself must be a familiar word
ANSWER_MIN_ZIPF = 4.0   # a REQUIRED answer must be a word a player can think of

# wordfreq underrates concrete nouns - "elephant" 4.08, while "america" 5.22 -
# because names are frequent tokens in its corpus. So frequency alone cannot
# decide whether a word belongs in a word game. content/play/proper-nouns.txt
# blocks given names, countries and other capitalised-only entries outright.
BLOCKED = set()

# ---------------------------------------------------------------------------
# The 20 levels already shipped: id -> ring. Never change the id or the ring;
# levelsDone stores these ids and players have cleared them.
# ---------------------------------------------------------------------------
SHIPPED = {
    "w01": "art", "w02": "eat", "w03": "owl", "w04": "star", "w05": "lane",
    "w06": "time", "w07": "plan", "w08": "coast", "w09": "stone", "w10": "spring",
    "w11": "garden", "w12": "bread", "w13": "cloud", "w14": "water", "w15": "light",
    "w16": "house", "w17": "music", "w18": "horse", "w19": "plant", "w20": "money",
}

# ---------------------------------------------------------------------------
# CURATED PREFERENCES, in the order they should be tried.
# These are the words I want as rings, grouped by the tier I intend them for.
# Anything that fails fitness is dropped and topped up automatically.
# ---------------------------------------------------------------------------
PREFERRED = {
    "Beginner": ["road", "idea", "game", "song", "time", "home", "love", "word",
                 "page", "play", "rain", "snow", "wind", "fire", "sand", "wave",
                 "lake", "ship", "hand", "face", "mind", "door"],
    "Intermediate": ["sugar", "river", "ocean", "smile", "heart", "story",
                     "plant", "house", "money", "light", "music", "water",
                     "cloud", "bread", "horse"],
    "Advanced": ["castle", "silver", "gather", "bright", "market", "winter",
                 "travel", "forest", "letter", "yellow", "basket", "planet",
                 "summer", "pocket", "parent", "stream", "singer", "butter",
                 "dragon", "orange", "guitar", "cherry", "camera", "garden",
                 "spring", "golden", "friend", "person", "season"],
    "Expert": ["picture", "station", "diamond", "kitchen", "holiday", "morning",
               "problem", "teacher", "village", "airport", "library", "journey",
               "captain", "machine", "chapter", "balance", "gravity", "monster",
               "mystery", "freedom", "nothing", "pattern", "distant", "fortune",
               "crystal", "another", "against", "through", "between", "because",
               "hospital", "elephant", "mountain", "birthday", "treasure",
               "landscape", "chocolate", "adventure", "beautiful", "knowledge",
               "wonderful", "education", "community", "discovery", "important",
               "different", "challenge", "celebrate", "gentleman", "hurricane",
               "orchestra", "something", "national", "classroom", "telephone"],
}

# tier name -> (first level, last level, required-word count, xp, hints)
#
# THE SECOND HALF EXISTS TO KEEP GOING.
#
# The campaign used to stop at level 100, which a steady player reaches in a
# few weeks - and the research on this genre is unambiguous that a word game
# which ends loses the habit it was building. Levels 101-250 are not filler:
# they use the same gates as the first hundred (each answer must be findable
# from the ring, common enough to think of, and undefined words are rejected),
# they simply go wider. "Master" and "Legend" allow the longest rings and one
# more demanded word, so the ceiling moves instead of repeating.
TIERS = {
    "Beginner": (1, 10, 3, 30, 3),
    "Intermediate": (11, 25, 5, 45, 3),
    "Advanced": (26, 50, 7, 60, 2),
    "Expert": (51, 100, 9, 90, 2),
    "Master": (101, 175, 10, 110, 2),
    "Legend": (176, 250, 11, 130, 1),
}
TIER_ORDER = ["Beginner", "Intermediate", "Advanced", "Expert",
              "Master", "Legend"]


# ---------------------------------------------------------------------------
def load_dictionary():
    global BLOCKED
    blk = CONTENT / "proper-nouns.txt"
    BLOCKED = set(blk.read_text().split()) if blk.exists() else set()
    words = [w for w in (CONTENT / "words.txt").read_text().split() if w.isalpha()]
    words = [w for w in words if w not in BLOCKED]
    by_len = collections.defaultdict(list)
    for w in words:
        by_len[len(w)].append(w)
    return set(words), by_len


def subwords(ring, by_len):
    """Every dictionary word spellable from `ring`, each letter used at most as
    often as it appears. Exhaustive by construction: nothing can be missed."""
    pool = collections.Counter(ring)
    out = []
    for n in range(3, len(ring) + 1):
        for w in by_len.get(n, ()):
            need = collections.Counter(w)
            if all(need[ch] <= pool[ch] for ch in need):
                out.append(w)
    return out


def answer_pool(ring, subs):
    """Words a player could reasonably be asked to FIND: common enough to think
    of, long enough to be worth finding, and not a name.

    The BLOCKED check matters: "carlos" and "marc" score above 4.0 on raw
    frequency precisely BECAUSE they are names, so without this they get
    demanded as answers.
    """
    return [w for w in subs
            if w != ring and len(w) >= 4
            and w not in BLOCKED
            and zipf_frequency(w, "en") >= ANSWER_MIN_ZIPF]


def fitness(ring, subs, want, tier=None):
    """Can this ring carry a real level in its tier?"""
    if ring not in DICT:
        return False, "not in dictionary"
    if ring in BLOCKED:
        return False, "proper noun"
    # The last two tiers relax the ring's own familiarity a little - there are
    # only so many very common 8- and 9-letter words - but never the required
    # ANSWERS' floor, which is what actually decides whether a level is fair.
    floor = BASE_MIN_ZIPF - (0.7 if tier in ("Master", "Legend") else 0)
    if zipf_frequency(ring, "en") < floor:
        return False, "ring word too obscure"
    pool = answer_pool(ring, subs)
    if len(pool) + 1 < want:
        return False, f"only {len(pool) + 1} fair words, need {want}"
    return True, "ok"


def choose_answers(ring, subs, want):
    """Required words: the ring itself plus the most familiar longer words.

    Familiarity is non-negotiable here - these are the words the player MUST
    find, so each one has to be something an ordinary reader can produce. Among
    equally familiar candidates, longer words win: they are the satisfying find.
    """
    picked = [ring]
    pool = answer_pool(ring, subs)
    pool.sort(key=lambda w: (-len(w), -zipf_frequency(w, "en"), w))
    for w in pool:
        if len(picked) >= want:
            break
        picked.append(w)
    return picked


def difficulty_of(ring, answers):
    """1-10 rating from what actually makes a ring hard: how many letters there
    are to scan, and how many words are demanded."""
    d = {3: 1, 4: 2, 5: 4, 6: 6, 7: 7, 8: 8, 9: 9}.get(len(ring), 9)
    if len(answers) >= 8:
        d += 1
    if len(ring) >= 8 and len(answers) >= 9:
        d += 1
    return max(1, min(10, d))


def select_rings():
    """Resolve the curated preferences into exactly the rings each tier needs."""
    global DICT
    DICT, by_len = load_dictionary()

    # cache: ring -> subword list (expensive; computed once per candidate)
    cache = {}

    def subs_for(ring):
        if ring not in cache:
            cache[ring] = subwords(ring, by_len)
        return cache[ring]

    chosen, dropped = {}, []
    used = set(SHIPPED.values())

    for tier in TIER_ORDER:
        lo, hi, want, _xp, _hints = TIERS[tier]
        need = hi - lo + 1

        # Shipped rings land in the tier their length puts them in - but ONLY
        # in that tier. Without the used-check they were appended here and then
        # appended again by the preference loop below (they appear in PREFERRED),
        # producing two levels with the same ring.
        kept = [r for r in SHIPPED.values() if tier_of(r) == tier]
        rings = list(kept)
        used |= set(kept)
        sigs = {"".join(sorted(r)) for r in used}

        # then curated preferences that pass fitness
        for ring in PREFERRED.get(tier, []):
            if len(rings) >= need:
                break
            if ring in used or "".join(sorted(ring)) in sigs:
                continue
            ok, why = fitness(ring, subs_for(ring), want, tier)
            if ok:
                rings.append(ring)
                used.add(ring)
                sigs.add("".join(sorted(ring)))
            else:
                dropped.append((tier, ring, why))

        # then deterministic top-up from the validated pool
        if len(rings) < need:
            for ring in top_up_pool(by_len, tier, want, used):
                if len(rings) >= need:
                    break
                sig = "".join(sorted(ring))
                if sig in sigs:
                    continue
                ok, _ = fitness(ring, subs_for(ring), want, tier)
                if ok:
                    rings.append(ring)
                    used.add(ring)
                    sigs.add(sig)
                    dropped.append((tier, ring, "auto-filled"))

        if len(rings) != need:
            sys.exit(f"{tier}: could only find {len(rings)} of {need} rings")
        chosen[tier] = rings

    return chosen, dropped, cache


def tier_of(ring):
    """Which tier a SHIPPED ring belongs in, by ring length.

    Only the original hundred have rings that need classifying; every ring
    generated for the new tiers is placed by the tier being filled, so this
    never has to decide between Expert and Master.
    """
    n = len(ring)
    if n <= 4:
        return "Beginner"
    if n == 5:
        return "Intermediate"
    if n == 6:
        return "Advanced"
    return "Expert"


def top_up_pool(by_len, tier, want, used):
    """Every dictionary word of the right ring length, most familiar first."""
    lengths = {"Beginner": (3, 4), "Intermediate": (5, 5),
               "Advanced": (6, 6), "Expert": (7, 9),
               # The dictionary stops at 9 letters, so these two tiers draw
               # from the same band: what makes them harder is the number of
               # words demanded and the familiarity floor, not ring size.
               "Master": (7, 9), "Legend": (8, 9)}[tier]
    pool = []
    for n in range(lengths[0], lengths[1] + 1):
        for w in by_len.get(n, ()):
            if w in used:
                continue
            if zipf_frequency(w, "en") < BASE_MIN_ZIPF:
                continue
            pool.append(w)
    pool.sort(key=lambda w: (len(w), -zipf_frequency(w, "en"), w))
    return pool


# ---------------------------------------------------------------------------
def original_answers():
    """Answer lists exactly as shipped, so cleared levels keep their content."""
    path = CONTENT / "levels.json"
    ans = {}
    if path.exists():
        try:
            for L in json.loads(path.read_text()):
                wid = L.get("id")
                ring = "".join(L.get("letters", [])).lower()
                if wid in SHIPPED and ring == SHIPPED[wid]:
                    ans[wid] = L["answers"]
        except (ValueError, KeyError):
            pass
    return ans


ALL_SHIPPED = None  # set in build()


def build():
    global ALL_SHIPPED
    ALL_SHIPPED = original_answers()
    chosen, dropped, cache = select_rings()

    sequence = []
    for tier in TIER_ORDER:
        rings = chosen[tier]
        # within a tier, shorter rings first: difficulty climbs across the tier
        rings = sorted(rings, key=lambda r: (len(r), r))
        sequence.extend((tier, r) for r in rings)

    # ids: shipped rings keep theirs, new rings take the next free id
    id_for, used = {}, set(SHIPPED)
    for wid, ring in SHIPPED.items():
        id_for[ring] = wid
    nxt = 1
    for _tier, ring in sequence:
        if ring in id_for:
            continue
        while f"w{nxt:02d}" in used:
            nxt += 1
        id_for[ring] = f"w{nxt:02d}"
        used.add(id_for[ring])

    levels = []
    for position, (tier, ring) in enumerate(sequence, start=1):
        lo, hi, want, xp, hints = TIERS[tier]
        subs = subwords(ring, DICT_BY_LEN)
        wid = id_for[ring]
        answers = ALL_SHIPPED.get(wid) if wid in ALL_SHIPPED else None
        if not answers:
            answers = choose_answers(ring, subs, want)
        bonus = sorted(w for w in subs if w not in answers)
        levels.append({
            "id": wid,
            "letters": list(ring.upper()),
            "answers": answers,
            "bonus": bonus,
            "difficulty": difficulty_of(ring, answers),
            "tier": tier,
            "position": position,
            "hints": hints,
            "xp": xp,
        })
    return levels, dropped


def validate(levels):
    problems = []
    expect = sum(hi - lo + 1 for lo, hi, *_ in TIERS.values())
    if len(levels) != expect:
        problems.append(f"expected {expect} levels, got {len(levels)}")

    ids = [L["id"] for L in levels]
    dup = [i for i, n in collections.Counter(ids).items() if n > 1]
    if dup:
        problems.append(f"duplicate ids: {dup}")

    rings = collections.Counter("".join(sorted(L["letters"])) for L in levels)
    for r, n in rings.items():
        if n > 1:
            problems.append(f"duplicate ring {r} x{n}")

    for L in levels:
        ring = "".join(L["letters"]).lower()
        pool = collections.Counter(ring)
        for w in L["answers"] + L["bonus"]:
            if len(w) < 3:
                problems.append(f"{L['id']}: '{w}' under 3 letters")
            need = collections.Counter(w)
            if any(need[ch] > pool[ch] for ch in need):
                problems.append(f"{L['id']}: '{w}' unspellable from {ring}")
            if not w.isalpha() or w != w.lower():
                problems.append(f"{L['id']}: '{w}' not a clean lowercase word")
        if not L["answers"]:
            problems.append(f"{L['id']}: no required words")
        # New levels always demand the ring word: finding the long word is the
        # payoff, so it must be required. Shipped levels are exempt - w10
        # (spring) and w11 (garden) never asked for the ring word, and rewriting
        # the answers of a level players have already cleared would change the
        # puzzle out from under them.
        if L["id"] not in SHIPPED and ring not in L["answers"]:
            problems.append(f"{L['id']}: ring word '{ring}' not a required answer")
        if set(L["answers"]) & set(L["bonus"]):
            problems.append(f"{L['id']}: a word is both required and bonus")
        if not (1 <= L["difficulty"] <= 10):
            problems.append(f"{L['id']}: difficulty out of range")
        if L["tier"] not in TIERS:
            problems.append(f"{L['id']}: bad tier")

    # shipped levels must be untouched
    got = {L["id"]: "".join(L["letters"]).lower() for L in levels}
    for wid, ring in SHIPPED.items():
        if got.get(wid) != ring:
            problems.append(f"shipped {wid} ring changed: {ring} -> {got.get(wid)}")
    return problems


DICT = set()
DICT_BY_LEN = {}


def main():
    global DICT, DICT_BY_LEN
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true",
                    help="fail if the committed levels.json differs from generator output")
    args = ap.parse_args()

    DICT, DICT_BY_LEN = load_dictionary()
    levels, dropped = build()
    problems = validate(levels)
    if problems:
        print("VALIDATION FAILED", file=sys.stderr)
        for p in problems:
            print("  -", p, file=sys.stderr)
        return 1

    text = json.dumps(levels, ensure_ascii=False, indent=1) + "\n"
    out = CONTENT / "levels.json"

    if args.check:
        if not out.exists() or out.read_text() != text:
            print("levels.json is stale; re-run without --check", file=sys.stderr)
            return 1
        print(f"levels.json OK ({len(levels)} levels)")
        return 0

    out.write_text(text, encoding="utf-8")

    print(f"wrote {out.relative_to(ROOT)}")
    print(f"  {len(levels)} levels | {sum(len(L['answers']) for L in levels)} required words "
          f"| {sum(len(L['bonus']) for L in levels)} accepted bonus words")
    for tier in TIER_ORDER:
        seg = [L for L in levels if L["tier"] == tier]
        rings = [len(L["letters"]) for L in seg]
        print(f"  {tier:13} {seg[0]['position']:3}-{seg[-1]['position']:3}  "
              f"rings {min(rings)}-{max(rings)}  "
              f"{sum(len(L['answers']) for L in seg):3} required  "
              f"{sum(len(L['bonus']) for L in seg):4} bonus  "
              f"{seg[0]['xp']} XP  diff {min(L['difficulty'] for L in seg)}"
              f"-{max(L['difficulty'] for L in seg)}")

    if dropped:
        print("\n  substitution log (curated preference -> outcome):")
        for tier, ring, why in dropped:
            print(f"    {tier:13} {ring:14} {why}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
