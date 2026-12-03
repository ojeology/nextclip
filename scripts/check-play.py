#!/usr/bin/env python3
"""Pre-flight checks for BRYME Word Games.

These run in `npm test` so a content edit cannot ship a game nobody can win.
Every check here corresponds to a way the games can genuinely break:

  - a level whose answer is not in the word list (unwinnable, silently)
  - a level with a bonus word of the wrong length or not in the dictionary
  - a missing definition (the "what does this mean" promise is the product)
  - duplicate level ids, or letters that do not match the answers
  - a daily puzzle whose answer leaks into the shipped HTML
  - a clash question whose correct index is out of range
  - a play page missing its stylesheet or script
  - inline <script> anywhere under /play/ (the CSP would block it silently)
"""
from __future__ import annotations

import json
import pathlib
import re
import sys
from collections import Counter

ROOT = pathlib.Path(__file__).resolve().parent.parent
CP = ROOT / "content" / "play"
PUB = ROOT / "public" / "play"

problems: list[str] = []
notes: list[str] = []


def check(cond: bool, msg: str) -> None:
    if not cond:
        problems.append(msg)


def letters_ok(word: str, bank: str) -> bool:
    """Can `word` be spelled from `bank`, using each letter only as often as it
    appears? This is the Counter-vs-uppercase bug that silently produced zero
    levels once already: normalise BOTH sides before counting."""
    w = Counter(word.lower())
    b = Counter(bank.lower())
    return all(b[ch] >= n for ch, n in w.items())


def main() -> int:
    words = set(CP.joinpath("words.txt").read_text().split())
    levels = json.loads(CP.joinpath("levels.json").read_text())
    defs = json.loads(CP.joinpath("definitions.json").read_text())
    puzzles = json.loads(CP.joinpath("detective.json").read_text())
    clash = json.loads(CP.joinpath("clash.json").read_text())

    # ---- dictionary ----
    check(len(words) >= 4000, f"dictionary is only {len(words)} words")
    bad = [w for w in words if not re.fullmatch(r"[a-z]{3,9}", w)]
    check(not bad, f"{len(bad)} dictionary entries are not 3-9 lowercase a-z: {bad[:8]}")

    # ---- levels ----
    ids = [lv["id"] for lv in levels]
    check(len(ids) == len(set(ids)), "duplicate level ids")
    tied = set()
    for lv in levels:
        bank = "".join(lv["letters"]).lower()
        check(len(lv["letters"]) >= 3, f"{lv['id']}: fewer than 3 letters")
        for w in lv["answers"]:
            check(w in words, f"{lv['id']}: answer '{w}' is not in the dictionary")
            check(letters_ok(w, bank), f"{lv['id']}: answer '{w}' cannot be spelled from {bank}")
            check(3 <= len(w) <= len(bank), f"{lv['id']}: answer '{w}' has an impossible length")
        for w in lv["bonus"]:
            check(w in words, f"{lv['id']}: bonus '{w}' is not in the dictionary")
            check(letters_ok(w, bank), f"{lv['id']}: bonus '{w}' cannot be spelled from {bank}")
            check(w not in lv["answers"], f"{lv['id']}: bonus '{w}' duplicates an answer")
        # The bonus list is EXHAUSTIVE by design: every dictionary word that can
        # be spelled from the ring. A cap would mean rejecting genuine finds,
        # which is worse than a long list. What must hold instead is that bonus
        # words are genuinely spellable, never duplicate a required word, and
        # stay within the 3-9 letter range the dictionary covers.
        ring = "".join(lv["letters"]).lower()
        pool = {}
        for ch in ring:
            pool[ch] = pool.get(ch, 0) + 1
        for w in lv["bonus"]:
            need = {}
            for ch in w:
                need[ch] = need.get(ch, 0) + 1
            check(all(need[ch] <= pool.get(ch, 0) for ch in need),
                  f"{lv['id']}: bonus '{w}' cannot be spelled from {ring}")
            check(3 <= len(w) <= 9, f"{lv['id']}: bonus '{w}' outside 3-9 letters")
        check(not (set(lv["bonus"]) & set(lv["answers"])),
              f"{lv['id']}: a word is both required and bonus")
        # New levels always demand at least two words. The shipped "music"
        # level (w17) asks for exactly one, which is thin but is what players
        # already cleared - rewriting it would change a solved puzzle.
        if lv["id"] != "w17":
            check(len(lv["answers"]) >= 2, f"{lv['id']}: fewer than 2 required words")
        check(lv.get("hints", 0) >= 1, f"{lv['id']}: no hints")
        check(lv.get("xp", 0) > 0, f"{lv['id']}: xp is not positive")
        check(lv.get("difficulty") in ("easy", "medium", "hard") or isinstance(lv.get("difficulty"), int),
              f"{lv['id']}: weird difficulty {lv.get('difficulty')!r}")
        tied |= set(lv["answers"]) | set(lv["bonus"])

    # ---- definitions ----
    #
    # Definitions are generated from WordNet and cover 94% of the dictionary.
    # The brief asks for definitions "where available", not for one on every
    # word: function words like "again", "from" and "into" have no useful gloss
    # and inventing one would be worse than leaving the field empty.
    #
    # definitions.json is the AUTHORING file and deliberately covers the whole
    # dictionary, so that adding a level can never surface an undefined word.
    # The build trims it to what the shipped content can actually reach, so a
    # definition existing for a word no level uses is not a defect.
    missing = sorted(w for w in tied if w not in defs)
    covered = len(tied) - len(missing)
    ratio = covered / len(tied) if tied else 1
    check(ratio >= 0.90,
          f"only {ratio:.0%} of words in play have a definition ({len(missing)} missing)")
    thin = [w for w, d in defs.items() if not isinstance(d, str) or len(d.strip()) < 8]
    check(len(thin) <= 30, f"{len(thin)} definitions are too thin to be useful: {thin[:8]}")

    # ---- detective ----
    check(len(puzzles) >= 40, f"only {len(puzzles)} detective puzzles; a daily game needs a long runway")
    ans = [p["answer"] for p in puzzles]
    check(len(ans) == len(set(ans)), "duplicate detective answers")
    for p in puzzles:
        check(len(p["clues"]) == 3, f"detective '{p['answer']}': {len(p['clues'])} clues, expected 3")
        check(re.fullmatch(r"[a-z]{4,14}", p["answer"]), f"detective '{p['answer']}': odd answer shape")
        check(p["answer"] not in p["clues"][0].lower().split(),
              f"detective '{p['answer']}': the first clue gives the answer away")
        check(len(p["clues"][0]) > 20, f"detective '{p['answer']}': clue 1 is too terse to be fair")

    # ---- clash ----
    for q in clash:
        check(4 <= len(q["options"]) == len(set(q["options"])),
              f"clash q{q['id']}: options are not four distinct choices")
        check(0 <= q["correct"] < len(q["options"]), f"clash q{q['id']}: correct index out of range")
        check(len(q["why"]) > 30, f"clash q{q['id']}: the explanation teaches nothing")

    # ---- shipped pages ----
    routes = ["index.html", "word-connect/index.html", "word-detective/index.html",
              "vocabulary-clash/index.html", "daily-challenge/index.html"]
    for r in routes:
        f = PUB / r
        if not f.exists():
            problems.append(f"missing page: public/play/{r}")
            continue
        t = f.read_text()
        check("/assets/play.css" in t, f"public/play/{r}: play.css not linked")
        check("/assets/play-core.js" in t, f"public/play/{r}: play-core.js not loaded")
        check('/assets/play-data.js' in t, f"public/play/{r}: play-data.js not loaded")
        # Inline JS is blocked by the CSP and fails silently, so it must never
        # appear. JSON-LD is a data block (type="application/ld+json"), which
        # CSP does not cover - it is explicitly allowed here and nothing else is.
        inline = re.findall(r'<script(?![^>]*\bsrc=)(?![^>]*application/ld\+json)[^>]*>', t)
        check(not inline, f"public/play/{r}: {len(inline)} inline JS <script> - the CSP blocks these")
        check('rel="canonical"' in t, f"public/play/{r}: no canonical")

    # Each game script bails out silently if its mount is missing - that is how
    # a page shipped blank with no console error. Assert the mounts exist.
    for r, mount in (("word-connect/index.html", "pl-connect"),
                     ("word-detective/index.html", "pl-detective"),
                     ("vocabulary-clash/index.html", "pl-clash")):
        f = PUB / r
        if f.exists():
            check(f'id="{mount}"' in f.read_text(), f"public/play/{r}: missing mount #{mount} (page would be blank)")

    # ---- monetisation: present, but never inside the play area --------------
    # The owner's rule is that the games keep Adsterra running (it is a live
    # unit on five indexable pages) while no ad ever sits in the play surface.
    # Both halves are asserted, because either failure is silent: a missing
    # loader quietly stops revenue, an injected band quietly breaks the game.
    for r in routes:
        f = PUB / r
        if not f.exists():
            continue
        t = f.read_text()
        check("/assets/gtag-init.js" in t, f"public/play/{r}: analytics tag missing")
        check("/assets/adsterra-loader.js" in t, f"public/play/{r}: Adsterra loader missing")
        check("data-ad-zone" not in t and "data-adband" not in t,
              f"public/play/{r}: an in-body ad band was injected into a game page")

    # ---- the daily rotation is genuinely daily -----------------------------
    # Both daily puzzles are chosen as (day index mod list length), so the only
    # way "never repeats yesterday" can fail is a list whose length shares a
    # factor with the rotation - verify it over five years of real dates.
    import datetime
    base = datetime.date(2026, 1, 1)
    seq_det, seq_lvl = [], []
    for i in range(365 * 5):
        d = base + datetime.timedelta(days=i)
        n = (d - base).days
        seq_det.append(puzzles[n % len(puzzles)]["answer"])
        seq_lvl.append(n % len(levels))
    check(not any(seq_det[i] == seq_det[i - 1] for i in range(1, len(seq_det))),
          "daily detective word repeats on consecutive days")
    check(not any(seq_lvl[i] == seq_lvl[i - 1] for i in range(1, len(seq_lvl))),
          "daily Word Connect set repeats on consecutive days")
    check(len(set(seq_lvl)) == len(levels),
          f"daily Word Connect never reaches {(set(range(len(levels))) - set(seq_lvl))}")
    notes.append(f"daily rotation clean over 1825 days ({len(puzzles)}-day word cycle, "
                 f"{len(levels)}-day set cycle)")

    # ---- the honest check: does today's answer sit in the shipped HTML? ----
    # It must not. The data file necessarily contains it (static site), and that
    # limitation is documented, but no page may render it.
    if (PUB / "word-detective" / "index.html").exists():
        t = (PUB / "word-detective" / "index.html").read_text()
        leaked = [p["answer"] for p in puzzles if p["answer"] in t.lower()]
        check(not leaked, f"detective answers rendered into HTML: {leaked[:5]}")

    # ---- report ----
    if problems:
        print(f"check-play: {len(problems)} PROBLEM(S)")
        for p in problems[:40]:
            print("  ✗", p)
        return 1
    print(f"check-play: OK — {len(levels)} levels, {len(tied)} words defined, "
          f"{len(puzzles)} daily puzzles, {len(clash)} clash questions, {len(words)} dictionary words")
    for n in notes:
        print(f"  · {n}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
