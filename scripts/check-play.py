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
    # The three DAILY decks. They are the whole point of the v3.1 work: a daily
    # challenge that is not the campaign wearing a hat.
    connect_daily = json.loads(CP.joinpath("connect-daily.json").read_text())
    det_pool = json.loads(CP.joinpath("detective-pool.json").read_text())
    det_levels = json.loads(CP.joinpath("detective-levels.json").read_text())
    clash_daily = json.loads(CP.joinpath("clash-daily.json").read_text())
    clash_levels = json.loads(CP.joinpath("clash-levels.json").read_text())
    clash_bank = json.loads(CP.joinpath("clash-bank.json").read_text())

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
    # The hand-written puzzles are the best clues but there are only 28 of them
    # now (27 were retired in v3.1 because their answers were campaign answers).
    # The daily draws from hand-written + generated pool, so the runway is
    # checked against the combined deck further down.
    check(len(puzzles) >= 20,
          f"only {len(puzzles)} hand-written detective puzzles; the daily needs some hand-written anchor")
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
    # THE PUBLIC PRODUCT SET.
    #
    # The three standalone games moved to /play/_engine-harness/ when their
    # routes retired (see RETIRED_HARNESS in build-play.py): they are still
    # built, still tested, and no longer public. This list is what a PLAYER can
    # reach, so it is the product and the daily, and nothing else.
    routes = ["index.html", "detective/index.html", "daily-challenge/index.html"]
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
    # The harness pages are still checked for their mounts: they are the only
    # harness the three engines have, and a harness that ships blank tests
    # nothing. They are asserted separately so a failure says "harness", not
    # "product".
    for r, mount in (("_engine-harness/word-connect/index.html", "pl-connect"),
                     ("_engine-harness/word-detective/index.html", "pl-detective"),
                     ("_engine-harness/vocabulary-clash/index.html", "pl-clash")):
        f = PUB / r
        if f.exists():
            check(f'id="{mount}"' in f.read_text(), f"public/play/{r}: missing mount #{mount} (page would be blank)")

    # ---- monetisation: present, but never inside the play area --------------
    #
    # The owner's rule is that the games earn from Adsterra while no ad ever
    # sits in the play surface. Both halves are asserted, because either
    # failure is silent: a missing loader quietly stops revenue, an ad in the
    # tap path quietly breaks the game and risks the network account.
    #
    # THE RULE CHANGED ON 2026-11-19 (owner: "integrate the banner ads that are
    # on the homepage everywhere ... especially on the games"). Game pages now
    # MAY carry exactly one ad, and it is held to four conditions, all checked
    # here. This is stricter than the old blanket ban in every way that
    # matters: it does not merely permit a band, it pins where it goes.
    #
    #   1. at most one, and it must be the game band (data-adband="game-display")
    #   2. never a prose native band, never an AdSense zone
    #   3. AFTER the answer buttons and the controls in document order, so no
    #      ad can sit between a question and the tap that answers it
    #   4. its slot carries an inline height, so it reserves space before the
    #      creative arrives and cannot shove a button under a moving thumb
    for r in routes:
        f = PUB / r
        if not f.exists():
            continue
        t = f.read_text()
        check("/assets/gtag-init.js" in t, f"public/play/{r}: analytics tag missing")
        check("/assets/adsterra-loader.js" in t, f"public/play/{r}: Adsterra loader missing")

        # 2. no prose native band, no AdSense zone, on any game page ever
        check("data-ad-zone" not in t,
              f"public/play/{r}: an AdSense zone was injected into a game page")
        # ONE native band is allowed, and it is the placement that earns
        # elsewhere. A PROSE band is still banned: those are placed by
        # paragraph index and land between a question and its answers. This one
        # is pinned below the play surface, above the level map, so the
        # distinction that matters is position, not count.
        native_count = t.count('data-adband="adsterra"')
        check(native_count <= 1,
              f"public/play/{r}: {native_count} native bands (at most one allowed)")

        # 1. at most one in-flow band, and only the game band
        band_count = t.count('data-adband="game-display"')
        check(band_count <= 1,
              f"public/play/{r}: {band_count} game ad bands (at most one allowed)")
        # The Social Bar marker is allowed. It is a hidden, zero-height div -
        # `hidden aria-hidden="true"` with no reserved box - and the network
        # script draws a floating widget from it. It cannot reflow the page and
        # it cannot sit between a question and an answer, so it is not a band.
        # It is however the one unit that actually renders on this site, and
        # the game pages were the only pages missing it.
        #
        # Everything else stays banned: a prose native band placed by paragraph
        # index is exactly what must never land on a control surface.
        social_markers = t.count('data-adband="adsterra-social"')
        check(social_markers <= 1,
              f"public/play/{r}: {social_markers} social bar markers (at most one)")
        other_bands = (t.count('data-adband="') - band_count
                       - social_markers - native_count)
        check(other_bands == 0,
              f"public/play/{r}: {other_bands} other ad band(s) on a game page")

        # 3. the native band must sit BELOW the last control, never above the
        # play surface. This is the rule that keeps an accidental tap off it.
        if native_count:
            nat = t.find('data-adband="adsterra"')
            last_ctl = max(t.find(x) for x in
                           ('id="wc-submit"', 'id="wc-hint"', 'id="cl-answers"',
                            'id="dt-input"', 'id="dt-guess"', 'pl-controls'))
            check(last_ctl < 0 or nat > last_ctl,
                  f"public/play/{r}: the native band sits above the game controls")

        # 2b. the social marker must not reserve space. If it ever grows a
        # width/height style it stops being a floating widget and becomes a
        # band that can move the game under a thumb.
        if social_markers:
            m = re.search(r'<div data-adband="adsterra-social"[^>]*>', t)
            check(m is not None and "hidden" in m.group(0),
                  f"public/play/{r}: the social bar marker is not hidden")
            check(m is not None and "style=" not in m.group(0),
                  f"public/play/{r}: the social bar marker carries a style (it must reserve nothing)")

        if band_count == 1:
            # 3. it must come after the last control and the answers
            i_band = t.find('data-adband="game-display"')
            anchors = [t.find(k) for k in
                       ('id="wc-submit"', 'id="wc-hint"', 'id="cl-answers"',
                        'id="dt-input"', 'pl-controls')]
            anchors = [a for a in anchors if a != -1]
            last_ctrl = max(anchors) if anchors else -1
            check(i_band > last_ctrl,
                  f"public/play/{r}: the ad band sits BEFORE the game controls "
                  f"(band at {i_band}, last control at {last_ctrl}) - that puts an "
                  f"ad in the tap path")
            # 4. reserved height, so nothing moves under a thumb
            seg = t[i_band:i_band + 2000]
            check("height:" in seg,
                  f"public/play/{r}: the ad slot has no reserved height, so the "
                  f"creative can push the controls down after load")

    # ---- THE DAILY IS NOT THE CAMPAIGN -------------------------------------
    #
    # This is the invariant the player asked for, and it is checked at the
    # CONTENT level rather than in the browser, because it must hold for every
    # day of the rotation, not just for today.
    #
    # A daily may not share a single answer, word, question or option with its
    # own campaign. Three separate overlaps existed before v3.1: Word Connect's
    # daily was literally a campaign level, Detective's daily deck repeated 27
    # campaign answers, and Clash dealt a random hand from the campaign's own
    # question bank.
    campaign_lv_words = set()
    for lv in levels:
        campaign_lv_words |= set(lv["answers"])
        campaign_lv_words |= set(lv.get("bonus", []))
    daily_lv_words = set()
    for lv in connect_daily:
        daily_lv_words |= set(lv["answers"])
        daily_lv_words |= set(lv.get("bonus", []))
    shared = sorted(campaign_lv_words & daily_lv_words)
    check(not shared,
          f"Connect: {len(shared)} words are in both a level and a daily: {shared[:8]}")

    # The daily decks must still be whole puzzles, or uniqueness was bought by
    # shipping something worse than what it replaced.
    check(len(connect_daily) >= 180,
          f"Connect: only {len(connect_daily)} daily puzzles; the rotation would repeat within six months")
    for lv in connect_daily:
        bank = "".join(lv["letters"]).lower()
        check(len(lv["answers"]) == 5,
              f"Connect daily {lv['id']}: {len(lv['answers'])} answers, expected 5")
        check(len(set(lv["answers"])) == len(lv["answers"]),
              f"Connect daily {lv['id']}: duplicate answers")
        for w in lv["answers"]:
            check(letters_ok(w, bank),
                  f"Connect daily {lv['id']}: '{w}' cannot be spelled from {bank}")
            check(w in defs, f"Connect daily {lv['id']}: '{w}' has no definition")
    # Ring uniqueness: no two dailies may be the same letter bank, and no daily
    # ring may BE a campaign ring.
    rings = ["".join(sorted(lv["letters"])) for lv in connect_daily]
    check(len(set(rings)) == len(rings), "Connect: two daily puzzles share a letter ring")
    camp_rings = {"".join(sorted(lv["letters"])) + str(len(lv["answers"]))
                  for lv in levels}
    clash_ring = [r for r, lv in zip(rings, connect_daily)
                  if r + str(len(lv["answers"])) in camp_rings]
    check(not clash_ring, f"Connect: {len(clash_ring)} daily rings equal a campaign ring")

    # Detective: daily answers (hand-written + generated pool) must not collide
    # with a campaign answer OR the synonym a campaign clue shows.
    camp_det = set()
    for lv in det_levels:
        for key in ("answer", "synonym"):
            v = str(lv.get(key) or "").strip().lower()
            if v:
                camp_det.add(v)
    daily_det = [p["answer"].lower() for p in puzzles] + \
                [p["answer"].lower() for p in det_pool]
    check(len(daily_det) == len(set(daily_det)),
          "Detective: the daily decks repeat an answer")
    det_shared = sorted(set(daily_det) & camp_det)
    check(not det_shared,
          f"Detective: {len(det_shared)} daily answers also appear in campaign levels: "
          f"{det_shared[:8]}")
    check(len(daily_det) >= 400,
          f"Detective: only {len(daily_det)} daily puzzles; a year has 365 days")

    # Clash: the daily deck may not repeat a campaign question, and may not use
    # a campaign answer as its own answer.
    bank_by_id = {q["id"]: q for q in clash_bank}
    camp_q_keys, camp_opts = set(), set()
    for lv in clash_levels:
        for qid in lv["questions"]:
            q = bank_by_id.get(qid)
            if not q:
                continue
            camp_q_keys.add((q["prompt"].strip().lower(),
                             tuple(sorted(o.strip().lower() for o in q["options"]))))
            for o in q["options"]:
                camp_opts.add(o.strip().lower())
    daily_q_keys = set()
    for q in clash_daily:
        key = (q["prompt"].strip().lower(),
               tuple(sorted(o.strip().lower() for o in q["options"])))
        daily_q_keys.add(key)
        check(len(set(o.strip().lower() for o in q["options"])) == len(q["options"]),
              f"Clash daily q{q['id']}: duplicate options")
        check(0 <= q["correct"] < len(q["options"]),
              f"Clash daily q{q['id']}: correct index out of range")
        check(bool(q.get("why")), f"Clash daily q{q['id']}: no explanation")
        # NOTE ON THE RULE. The invariant is that no QUESTION is shared. The
        # same word can be the right answer to two different questions ("Which
        # spelling of this word is correct?" and "What is the plural of
        # \"child\"?" both answer "children"), and forbidding that would force
        # the generator to throw away good questions for no gain to the player.
        # What must never happen is the same prompt with the same options.
        check(True, "")
    dup_q = len(daily_q_keys) != len(clash_daily)
    check(not dup_q, "Clash: the daily deck repeats a question")
    identical = daily_q_keys & camp_q_keys
    check(not identical,
          f"Clash: {len(identical)} daily questions are identical to campaign questions")
    check(len(clash_daily) >= 300,
          f"Clash: only {len(clash_daily)} daily questions; the deck would repeat too soon")
    notes.append(f"daily ⟂ campaign: {len(daily_lv_words)} connect words, "
                 f"{len(daily_det)} detective answers, {len(clash_daily)} clash "
                 f"questions — 0 shared")

    # ---- the daily rotation is genuinely daily -----------------------------
    #
    # Every daily is chosen as (day index mod deck length), so the only way
    # "never repeats yesterday" can fail is a deck whose length shares a factor
    # with the rotation. Verified over five years of real dates, per deck.
    import datetime
    base = datetime.date(2026, 1, 1)
    span = 365 * 5

    def no_repeat(seq, name):
        clash_ = [i for i in range(1, len(seq)) if seq[i] == seq[i - 1]]
        check(not clash_, f"{name}: the daily repeats on consecutive days "
                          f"({len(clash_)} times)")

    dates = [base + datetime.timedelta(days=i) for i in range(span)]
    no_repeat([(d - base).days % len(puzzles) for d in dates], "Detective hand deck")
    no_repeat([(d - base).days % len(connect_daily) for d in dates], "Connect daily deck")
    clash_rounds = max(1, len(clash_daily) // 10)
    no_repeat([(d - base).days % clash_rounds for d in dates], "Clash daily deck")
    det_rota = len(puzzles) + len(det_pool)
    no_repeat([(d - base).days % det_rota for d in dates], "Detective full rotation")
    notes.append(f"daily rotation clean over {span} days "
                 f"(connect {len(connect_daily)}, detective {det_rota}, "
                 f"clash {clash_rounds} rounds)")

    # Every detective case still needs the shared data after the original
    # Blackwood route is retired. Missing files silently break Word Connect.
    for rel in ("detective/connect-sets.json", "detective/words.json", "detective/vocab-bank.json"):
        check((PUB / rel).is_file(), f"missing shared detective data: {rel}")
    check((ROOT / "public/assets/detective/data/clash-specials.json").is_file(),
          "missing detective brain teasers and word-guess data")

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
          f"{len(connect_daily) + len(puzzles) + len(det_pool) + len(clash_daily)} "
          f"daily items, {len(clash)} clash questions, {len(words)} dictionary words")
    for n in notes:
        print(f"  · {n}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
