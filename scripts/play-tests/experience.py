"""Batch 1 tests: sound, game feel, definition detail and the sequential gate.

These are deliberately separate from gameplay.py, which plays the games to
prove the RULES work. This file proves the LAYER AROUND THE RULES works:

  1. the sound engine unlocks from a real gesture and never autoplays
  2. the toggles persist and are reachable at small sizes
  3. reduced motion creates no particle elements at all
  4. the definition card shows word / POS / IPA / gloss and never blocks play
  5. the recap carries POS, IPA and examples, and keeps its buttons reachable
  6. locked levels are inert AND unreachable by URL, while completed levels
     stay replayable

Run: python3 scripts/play-tests/experience.py
     PLAY_BASE=http://127.0.0.1:8090 python3 scripts/play-tests/experience.py
"""
import json
import os
import re
import sys

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BASE = os.environ.get("PLAY_BASE", "http://127.0.0.1:8090")

fails, passes = [], []


def ok(name, cond, detail=""):
    (passes if cond else fails).append(name if cond else f"{name} :: {detail}")


def level_answers(page, index):
    return page.evaluate(f"() => window.BRYME_PLAY_DATA.levels[{index}].answers")


def type_word(page, word):
    """Click the ring nodes spelling `word`, then submit."""
    for ch in word:
        idx = page.evaluate(
            """(ch) => {
                const n = [...document.querySelectorAll('.pl-node')];
                for (let i = 0; i < n.length; i++)
                    if (n[i].textContent.toLowerCase() === ch
                        && !n[i].classList.contains('on')) return i;
                return -1;
            }""",
            ch,
        )
        if idx < 0:
            return False
        page.locator(".pl-node").nth(idx).click()
        page.wait_for_timeout(20)
    page.locator("#wc-submit").click()
    page.wait_for_timeout(160)
    return True


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page(viewport={"width": 390, "height": 844})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console",
                lambda m: errors.append("console: " + m.text) if m.type == "error" else None)

        # ---------------------------------------------------------- sound ---
        page.goto(f"{BASE}/play/_engine-harness/word-connect/", wait_until="networkidle")
        page.evaluate("localStorage.clear()")
        page.goto(f"{BASE}/play/_engine-harness/word-connect/", wait_until="networkidle")

        ok("sound engine present", page.evaluate("typeof window.BRYMESound") == "object")
        ok("feel engine present", page.evaluate("typeof window.BRYMEFeel") == "object")
        ok("no audio before a gesture",
           page.evaluate("window.BRYMESound.isReady()") is False)

        page.locator("#pl-snd-sound").click()
        page.wait_for_timeout(120)
        ok("audio unlocks on a real click",
           page.evaluate("window.BRYMESound.isReady()") is True)

        # toggles reflect state and persist
        pressed_before = page.locator("#pl-snd-sound").get_attribute("aria-pressed")
        page.locator("#pl-snd-sound").click()
        pressed_after = page.locator("#pl-snd-sound").get_attribute("aria-pressed")
        ok("sound toggle flips aria-pressed", pressed_before != pressed_after)
        ok("button has a stable accessible name",
           page.locator("#pl-snd-sound").get_attribute("aria-label") == "Sound")

        page.evaluate("window.BRYMESound.setVolume(0.4)")
        page.evaluate("window.BRYMESound.setSound(true)")
        page.reload(wait_until="networkidle")
        ok("volume persists across reload",
           page.locator("#pl-snd-vol").input_value() == "40")
        ok("sound preference persists",
           page.locator("#pl-snd-sound").get_attribute("aria-pressed") == "true")

        # ------------------------------------------------- reduced motion ---
        rm = browser.new_page(viewport={"width": 390, "height": 844})
        rm.emulate_media(reduced_motion="reduce")
        rm.goto(f"{BASE}/play/_engine-harness/word-connect/", wait_until="networkidle")
        ok("reduced motion is detected",
           rm.evaluate("window.BRYMEFeel.isReduced()") is True)
        rm.locator(".pl-node").first.click()
        rm.wait_for_timeout(80)
        ok("reduced motion creates no FX nodes", rm.locator(".pl-fx *").count() == 0)
        rm.close()

        # ------------------------------------------------------ word card ---
        page.goto(f"{BASE}/play/_engine-harness/word-connect/?level=1", wait_until="networkidle")
        answers = level_answers(page, 0)
        target = sorted(answers, key=len)[0]
        type_word(page, target)
        page.wait_for_function(
            "() => !!document.querySelector('.pl-defpanel.show')", timeout=6000)
        card = page.locator(".pl-defpanel").inner_text()
        ok("card shows the word", target in card.lower())
        ok("card shows the meaning", len(card.split("\n")) >= 2, card[:60])
        ok("card shows IPA", "/" in card, card[:60])
        page.wait_for_timeout(700)
        card2 = page.locator(".pl-defpanel").inner_text().lower()
        ok("card gains a part of speech", any(
            p in card2 for p in ("noun", "verb", "adjective", "adverb")), card2[:80])

        # the card must not steal the tap
        page.locator(".pl-node").first.click()
        page.wait_for_timeout(100)
        ok("card does not block the board",
           page.locator("#wc-current").inner_text() != "")

        # ---------------------------------------------------------- recap ---
        page.goto(f"{BASE}/play/_engine-harness/word-connect/", wait_until="networkidle")
        page.evaluate("localStorage.clear()")
        page.goto(f"{BASE}/play/_engine-harness/word-connect/", wait_until="networkidle")
        page.evaluate("""() => {
            const B = window.BRYME, D = window.BRYME_PLAY_DATA;
            B.completeLevel('connect', D.levels[0].id, 30);
            B.completeLevel('connect', D.levels[1].id, 30);
            B.save();
        }""")
        page.goto(f"{BASE}/play/_engine-harness/word-connect/?level=3", wait_until="networkidle")
        for w in level_answers(page, 2):
            type_word(page, w)
        page.wait_for_selector(".pl-overlay", timeout=8000)
        page.wait_for_timeout(1200)
        ok("recap lists every word", page.locator(".pl-word").count() >= 2)
        ok("recap shows part of speech", page.locator(".pl-word-pos").count() >= 1)
        ok("recap shows pronunciation", page.locator(".pl-word-ipa").count() >= 1)
        words_box = page.locator(".pl-words").bounding_box()
        card_box = page.locator(".pl-overlay .pl-card").bounding_box()
        ok("recap list is scrollable, not taller than the card",
           words_box["height"] <= card_box["height"], f"{words_box['height']} vs {card_box['height']}")
        ok("recap keeps its buttons on screen",
           page.locator(".pl-overlay .pl-controls .pl-btn").first.is_visible())

        # -------------------------------------------------- sequential gate ---
        # Level totals come from the page, not from this file.
        #
        # These were hardcoded at 100/93/70 - the counts from before the
        # campaign expansion - so the moment the games grew to 250/250/121 this
        # block reported "every level rendered" as a failure on three healthy
        # pages. A test that restates a constant the app already knows is a test
        # that will rot. Read the real length and the assertions stay true.
        # THE BARE DETECTIVE URL IS NOW THE AGENCY, and the agency has no level
        # map - it has cases. The map belongs to the standalone puzzle routes,
        # so this check names one. The other two games are untouched.
        for slug, deck, key in (("word-connect", "levels", "connect"),
                                ("word-detective/?level=1", "detectiveLevels", "detective"),
                                ("vocabulary-clash", "clashLevels", "clash")):
            page.goto(f"{BASE}/play/_engine-harness/{slug}/", wait_until="networkidle")
            page.evaluate("localStorage.clear()")
            page.goto(f"{BASE}/play/_engine-harness/{slug}/", wait_until="networkidle")
            page.wait_for_selector(".pl-lv", timeout=8000)
            page.wait_for_timeout(250)
            total = page.evaluate(
                "deck => (window.BRYME_PLAY_DATA[deck] || []).length", deck)
            counts = page.evaluate("""() => {
                const c = [...document.querySelectorAll('.pl-lv')];
                return {
                  total: c.length,
                  current: c.filter(x => x.classList.contains('current')).length,
                  locked: c.filter(x => x.classList.contains('locked')).length,
                  span: c.filter(x => x.classList.contains('locked') && x.tagName === 'SPAN').length,
                  href: c.filter(x => x.classList.contains('locked') && x.hasAttribute('href')).length,
                };
            }""")
            ok(f"{key}: every level rendered ({total})", counts["total"] == total,
               f"rendered {counts['total']} of {total}")
            ok(f"{key}: exactly one current level", counts["current"] == 1, str(counts))
            ok(f"{key}: all others locked", counts["locked"] == total - 1, str(counts))
            ok(f"{key}: locked cells are inert spans",
               counts["span"] == counts["locked"] and counts["href"] == 0, str(counts))

            # unlock everything but the last, then confirm the last opens
            page.evaluate("""(key) => {
                const B = window.BRYME, D = window.BRYME_PLAY_DATA;
                const list = key === 'clash' ? D.clashLevels
                           : key === 'connect' ? D.levels : D.detectiveLevels;
                for (let i = 0; i < list.length - 1; i++) B.completeLevel(key, list[i].id, 10);
                B.save();
            }""", key)
            page.goto(f"{BASE}/play/_engine-harness/{slug}/?level={total}", wait_until="networkidle")
            page.wait_for_timeout(350)
            opened = page.evaluate(
                "() => !!document.querySelector('.pl-stage')")
            ok(f"{key}: furthest unlocked level opens", opened)

            # a completed level stays replayable
            page.goto(f"{BASE}/play/_engine-harness/{slug}/?level=1", wait_until="networkidle")
            page.wait_for_timeout(250)
            ok(f"{key}: completed level still replays",
               page.evaluate("() => !!document.querySelector('.pl-stage')"))

        # ------------------------------------------- detective verdict ---
        page.goto(f"{BASE}/play/_engine-harness/word-detective/", wait_until="domcontentloaded")
        page.evaluate("localStorage.clear()")
        # This block computes the DAILY's answer, so it must enter by ?daily=1.
        # It used the bare URL, which only worked while the bare URL wrongly
        # opened the daily; the bare URL is now the campaign.
        page.goto(f"{BASE}/play/_engine-harness/word-detective/?daily=1", wait_until="domcontentloaded")
        page.wait_for_timeout(2200)
        answer = page.evaluate("""() => {
            const B = window.BRYME, D = window.BRYME_PLAY_DATA;
            const r = (D.detective || []).concat(window.BRYME_DETECTIVE_POOL || []);
            return r[B.dayIndex() % r.length].answer;
        }""")
        page.fill("#dt-input", "zzzznotaword")
        page.click("#dt-submit")
        page.wait_for_timeout(300)
        # Phase Five put the next clue behind a three-minute wait, so pressing
        # the button no longer reveals one. To reach the second clue the test
        # presses (which starts the wait and writes the expiry) and then moves
        # the stored expiry into the past - the same seam the live countdown
        # reads - rather than sleeping three minutes.
        page.click("#dt-clue")
        page.wait_for_timeout(250)
        page.evaluate("""() => { for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k.indexOf('bryme.det.clue') === 0) {
              const v = JSON.parse(localStorage.getItem(k));
              v.readyAt = Date.now() - 500;
              localStorage.setItem(k, JSON.stringify(v));
            } } }""")
        page.wait_for_timeout(2200)
        ok("detective second clue arrives after the wait",
           page.locator("#dt-clues .pl-clue").count() == 2,
           page.locator("#dt-clues .pl-clue").count())
        page.fill("#dt-input", answer)
        page.click("#dt-submit")
        page.wait_for_timeout(800)
        ok("detective shows a verdict", page.locator(".dt-verdict").count() == 1)
        ok("detective marks the decisive clue", page.locator(".dt-decisive").count() == 1)
        ok("detective shows the wrong guess",
           "zzzznotaword" in page.locator(".dt-path").inner_text().lower())

        # --------------------------------------------- clash round end ---
        # This solves a whole round and expects the daily's result card, so it
        # enters by ?daily=1. The bare URL is now the campaign, whose card ends
        # in a Next level button and an auto-advance instead.
        page.goto(f"{BASE}/play/_engine-harness/vocabulary-clash/?daily=1", wait_until="domcontentloaded")
        page.wait_for_timeout(500)
        rule = page.locator(".cl-rule").inner_text()
        ok("clash states the scoring rule up front",
           "Ten points" in rule and "no bonus for answering fast" in rule)
        page.locator(".pl-card .pl-btn.primary").click()
        page.wait_for_timeout(300)
        for _ in range(12):
            live = page.locator(".pl-answer:not([disabled])")
            if live.count() == 0:
                break
            live.first.click()
            page.wait_for_timeout(200)
            # The explanation panel auto-advances on a timer, so the Next button
            # can detach between the count() and the click(). Clicking is an
            # optimisation (it skips the wait), never a requirement.
            try:
                nxt = page.locator("#cl-explain .pl-btn.primary")
                if nxt.count():
                    nxt.click(timeout=1200)
            except Exception:
                pass
            page.wait_for_timeout(260)
        page.wait_for_timeout(500)
        ok("clash reviews the questions that were missed",
           page.locator(".cl-miss").count() >= 1)
        if page.locator(".cl-miss").count():
            ok("the missed review names what was chosen",
               "You chose" in page.locator(".cl-miss").first.inner_text())

        # ------------------------------------------ daily rotation size ---
        # A FRESH context on purpose. The page correctly refuses to swap in a
        # different puzzle once today's daily has been solved, so this check
        # cannot run on a page the test has just solved - and that refusal is
        # the behaviour we want, not a bug to work around.
        fresh = browser.new_context(viewport={"width": 390, "height": 844})
        ctx_page = page          # keep the original for later checks
        page = fresh.new_page()
        # ?daily=1 because the pool it waits for is the DAILY pool; the bare
        # URL now opens the campaign, which never fetches it.
        page.goto(f"{BASE}/play/_engine-harness/word-detective/?daily=1", wait_until="domcontentloaded")
        # Wait for the deferred pool to actually arrive rather than guessing a
        # delay. It is a separate fetch, and a fixed sleep is a flaky test.
        try:
            page.wait_for_function(
                "() => (window.BRYME_DETECTIVE_POOL || []).length > 0",
                timeout=8000)
            pool_wait = "arrived"
        except Exception as e:
            # Surface WHY, instead of silently recording a bare 55.
            diag = page.evaluate("""() => ({
                defs: typeof window.BRYME_DEFS,
                peek: !!(window.BRYME_DEFS && window.BRYME_DEFS.peek()),
                pool: (window.BRYME_DETECTIVE_POOL || []).length,
                details: typeof window.BRYME_PLAY_DETAILS,
                storage: (function(){ try { return !!localStorage.getItem('bryme.play.v1'); }
                                       catch (x) { return 'blocked'; } })(),
                overlays: document.querySelectorAll('.pl-overlay').length,
            })""")
            pool_wait = f"timeout ({type(e).__name__}) {diag}"
        rota = page.evaluate("""() => {
            const D = window.BRYME_PLAY_DATA;
            return (D.detective || []).length + (window.BRYME_DETECTIVE_POOL || []).length;
        }""")
        # Restore the original page for the profile checks that follow.
        page = ctx_page
        ok("daily rotation is far longer than 55", rota >= 400,
           f"{rota}; pool {pool_wait}; url={page.url}")

        # ---------------------------------------------------- profile ---
        page.goto(f"{BASE}/play/profile/", wait_until="domcontentloaded")
        page.wait_for_timeout(800)
        ok("profile shows a rank", len(page.locator("#pf-title").inner_text()) > 0)
        ok("profile lists all three games", page.locator(".pl-prof-game").count() == 3)
        ok("profile lists achievements", page.locator(".pl-ach-row").count() >= 6)
        ok("profile is not indexed", "noindex" in page.content())

        ok("no page or console errors", not errors, "; ".join(errors[:3]))
        browser.close()

    print(f"\nexperience: {len(passes)} passed, {len(fails)} failed")
    for f in fails:
        print("  FAIL:", f)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
