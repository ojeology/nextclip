"""The deduction layer: board, evidence sheet, comparison, accusation.

The brief asks for three things the game could not previously do at all:

  §7  every evidence card openable, the suspects revisitable from the board,
      and statements comparable against the evidence
  §8  all five portraits on the accusation screen, with a way back

Those were absent, not merely untested --- the board rendered inert <div>s and
the verdict rendered text-only buttons. A structural check would have passed on
the broken build, because the screens existed and the copy was right. So these
tests assert the INTERACTIONS: a card is a control you can activate, activating
it reaches the sheet, the sheet reaches the comparison, and the comparison
actually renders the suspect's own words beside the recovered cards.

They also guard the thing most likely to break silently later: that none of
these surfaces leaks evidence the player has not earned, and that the
comparison never tells the player which statement conflicts with which card.

Run: python3 scripts/play-tests/deduction.py
     PLAY_BASE=http://127.0.0.1:8090 python3 scripts/play-tests/deduction.py
"""
import json
import os
import sys

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BASE = os.environ.get("PLAY_BASE", "http://127.0.0.1:8090")
CASES = os.path.join(ROOT, "content", "play", "cases.json")
LEVELS = os.path.join(ROOT, "content", "play", "detective-levels.json")

fails, passes = [], []


def ok(name, cond, detail=""):
    (passes if cond else fails).append(name if cond else f"{name} :: {detail}")


def load_data():
    raw = json.load(open(CASES, encoding="utf-8"))
    lv = json.load(open(LEVELS, encoding="utf-8"))
    levels = lv if isinstance(lv, list) else lv.get("levels", [])
    answers = {l["id"]: l["answer"] for l in levels}
    return raw["cases"], answers


def screen(page):
    return page.evaluate("() => document.getElementById('cd-app').getAttribute('data-screen')")


def click_text(page, pattern):
    """Click the first button whose text matches. DOM click, not a pointer
    click, because the stamp veil intercepts pointers in Playwright."""
    return page.evaluate(
        """(pat) => {
             const re = new RegExp(pat, 'i');
             const b = [...document.querySelectorAll('button')].find(x => re.test(x.innerText));
             if (!b) return false;
             b.click(); return true;
           }""",
        pattern,
    )


def enter_case(page, wait=2600):
    page.get_by_role("button", name="CONTINUE WITHOUT SOUND").click()
    page.wait_for_timeout(650)
    page.get_by_role("button", name="ENTER THE AGENCY").click()
    page.wait_for_timeout(1000)
    for nm in ("Not now", "Continue in portrait"):
        if page.get_by_role("button", name=nm).count():
            page.get_by_role("button", name=nm).first.click()
            page.wait_for_timeout(400)
            break
    page.locator(".cd-folder").first.click()
    page.wait_for_timeout(1600)
    if page.get_by_role("button", name="MEET THE SUSPECTS").count():
        page.get_by_role("button", name="MEET THE SUSPECTS").click()
        page.wait_for_timeout(900)
        # The cast screen must count its own cast. It read "Five people. One of
        # them is lying." over a four-suspect case: the heading was written for
        # Case 001 and hardcoded. Checked here because this is the only moment
        # the screen is live - the case moves on immediately after.
        if page.locator(".cd-suspectspage .cd-doc-h").count():
            hd = page.evaluate(
                "() => document.querySelector('.cd-suspectspage .cd-doc-h').innerText")
            n_cast = page.locator(".cd-scard").count()
            words = {1: "One person", 2: "Two people", 3: "Three people",
                     4: "Four people", 5: "Five people", 6: "Six people",
                     7: "Seven people", 8: "Eight people", 9: "Nine people",
                     10: "Ten people"}
            ok("the cast screen counts its own suspects correctly",
               hd.startswith(words.get(n_cast, str(n_cast))),
               f"{hd!r} with {n_cast} cards")
            ok("the cast screen keeps the singular claim",
               hd.endswith("One of them is lying."), hd)
    if page.get_by_role("button", name="BEGIN THE INVESTIGATION").count():
        page.get_by_role("button", name="BEGIN THE INVESTIGATION").click()
        page.wait_for_timeout(2200)
    page.wait_for_timeout(wait // 4)


def solve(page, word):
    page.evaluate(
        """(w) => {
             const i = document.getElementById('dt-input');
             if (!i) return;
             i.value = w; i.disabled = false;
             i.dispatchEvent(new Event('input', { bubbles: true }));
             document.getElementById('dt-submit').click();
           }""",
        word,
    )
    page.wait_for_timeout(2000)
    page.evaluate("() => { const b = document.querySelector('.cd-stamp button'); if (b) b.click(); }")
    page.wait_for_timeout(1400)


def to_board(page):
    click_text(page, r"Leave this puzzle")
    page.wait_for_timeout(1300)
    click_text(page, r"Board")
    page.wait_for_timeout(1500)


def main():
    cases, answers = load_data()
    case = cases[0]
    first = answers[case["puzzles"][0]]

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page(viewport={"width": 390, "height": 844})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

        # THE CASE ENGINE HAS ITS OWN ENTRANCE.
        #
        # The investigation layer is now the front door of /play/_engine-harness/word-detective/,
        # so this suite - which tests the case engine's board, suspect strip and
        # evidence sheet - opens the engine explicitly instead of scrolling past
        # the investigation to reach it. ?classic=1 is that door, and it is a
        # real mode with real state, not a test hook.
        page.goto(BASE + "/play/_engine-harness/word-detective/?classic=1", wait_until="domcontentloaded")
        page.wait_for_timeout(2400)
        enter_case(page)

        # ---- solve one puzzle so the board has exactly one card -----------
        solve(page, first)
        to_board(page)

        ok("the board is reachable after a solve", screen(page) == "board", screen(page))

        # ---- §7a an evidence card is a control, not a div -----------------
        ok("a recovered card is rendered as a button",
           page.locator(".cd-evcard-open").count() == 1,
           page.locator(".cd-evcard-open").count())
        ok("an unrecovered card is NOT openable",
           page.locator(".cd-evcard-open").count() < page.locator(".cd-evcard").count(),
           "all cards openable")

        # ---- §7b the suspect strip is on the board ------------------------
        ok("the board carries a suspect strip",
           page.locator(".cd-stripitem").count() == len(case["suspects"]),
           page.locator(".cd-stripitem").count())
        tips = page.evaluate(
            "() => [...document.querySelectorAll('.cd-stripitem')].every(b => b.tagName === 'BUTTON')")
        ok("every suspect in the strip is a control", tips)

        # ---- §7c the strip reaches the profile and back -------------------
        page.evaluate("() => document.querySelectorAll('.cd-stripitem')[3].click()")
        page.wait_for_timeout(1200)
        ok("a suspect on the board opens their profile", screen(page) == "profile", screen(page))
        said = page.locator(".cd-profile-say").inner_text().strip()
        ok("the profile shows the suspect's own statement", len(said) > 40, said[:40])
        expected = [s for s in case["suspects"] if s["id"] == "david"][0]["statement"]
        ok("the statement shown is the one in the data", expected[:30] in said)
        click_text(page, r"^BACK$")
        page.wait_for_timeout(1000)
        ok("BACK from a board-opened profile returns to the BOARD",
           screen(page) == "board", screen(page))

        # ---- §7d the card opens in full ----------------------------------
        page.evaluate("() => document.querySelector('.cd-evcard-open').click()")
        page.wait_for_timeout(1200)
        ok("activating a card opens the evidence sheet", screen(page) == "evidence", screen(page))
        body = page.locator(".cd-evsheet").inner_text()
        ok("the sheet shows the label", case["evidence"][case["puzzles"][0]]["label"].lower()
           in body.lower())
        ok("the sheet shows the full detail and its weight",
           case["evidence"][case["puzzles"][0]]["weight"][:40].lower() in body.lower())

        # ---- §7e the sheet reaches the comparison -------------------------
        click_text(page, r"COMPARE WITH THE SUSPECTS")
        page.wait_for_timeout(1300)
        ok("the sheet reaches the comparison", screen(page) == "compare", screen(page))

        ok("the comparison offers every suspect",
           page.locator(".cd-cmp-tab").count() == len(case["suspects"]),
           page.locator(".cd-cmp-tab").count())
        ok("the comparison shows only the recovered cards",
           page.locator(".cd-cmp-card").count() == 1,
           page.locator(".cd-cmp-card").count())

        said = page.locator(".cd-cmp-said").inner_text()
        ok("the comparison prints the suspect's account", len(said) > 80, len(said))
        ok("the comparison prints the recovered evidence",
           page.locator(".cd-cmp-cards").inner_text().strip() != "")

        # ---- §7f the comparison does not do the thinking for you ---------
        # It must not name the culprit, and it must not assert that a
        # particular statement contradicts a particular card.
        blob = page.locator(".cd-comparepage").inner_text().lower()
        culprit = [s for s in case["suspects"] if s["id"] == case["solution"]["culprit"]][0]
        ok("the comparison never names the culprit as such",
           "guilty" not in blob and "culprit" not in blob and "responsible" not in blob)
        ok("the comparison never states a contradiction outright",
           "contradict" not in blob and "conflict" not in blob and "lie" not in blob)

        # Switching suspect swaps the account. Compare against a DIFFERENT tab
        # than the one currently selected - an earlier version of this test
        # clicked the tab that was already active and then complained that
        # nothing changed, which was the test being wrong, not the screen.
        active = page.evaluate(
            "() => [...document.querySelectorAll('.cd-cmp-tab')].findIndex(t => t.classList.contains('is-on'))")
        other = 1 if active != 1 else 0
        before = page.locator(".cd-cmp-said").inner_text()
        page.evaluate(
            "(i) => document.querySelectorAll('.cd-cmp-tab')[i].click()", other)
        page.wait_for_timeout(1000)
        after = page.locator(".cd-cmp-said").inner_text()
        now_on = page.evaluate(
            "() => [...document.querySelectorAll('.cd-cmp-tab')].findIndex(t => t.classList.contains('is-on'))")
        ok("choosing another suspect changes the account shown",
           after != before and now_on == other, f"on={now_on} wanted={other}")
        ok("the comparison prints the newly chosen suspect's words",
           case["suspects"][other]["statement"][:28] in after)

        # ---- §8 the accusation shows every face --------------------------
        click_text(page, r"BACK TO THE BOARD")
        page.wait_for_timeout(1300)
        click_text(page, r"VERDICT")
        page.wait_for_timeout(1600)
        # not all five recovered yet, so go solve the rest
        remaining = case["puzzles"][1:]
        for pid in remaining:
            click_text(page, r"CONTINUE THE CASE")
            page.wait_for_timeout(1800)
            solve(page, answers[pid])
            if page.locator(".cd-stamp button").count():
                pass
            click_text(page, r"Leave this puzzle")
            page.wait_for_timeout(1200)
            click_text(page, r"Board")
            page.wait_for_timeout(1400)
        click_text(page, r"VERDICT")
        page.wait_for_timeout(1800)
        ok("the verdict is reached", screen(page) == "verdict", screen(page))
        ok("all five suspects are offered for accusation",
           page.locator(".cd-pick").count() == len(case["suspects"]),
           page.locator(".cd-pick").count())
        shots = page.evaluate(
            "() => [...document.querySelectorAll('.cd-pick-photo img')].filter(i => i.naturalWidth > 0).length")
        ok("all five portraits are on the accusation screen",
           shots == len(case["suspects"]), f"{shots} loaded")

        # ---- §8b the accusation is not a one-way door --------------------
        ok("the verdict offers a way back to the board",
           page.locator(".cd-verdict-tools .cd-text-btn").count() >= 1,
           page.locator(".cd-verdict-tools .cd-text-btn").count())
        click_text(page, r"Check the board again")
        page.wait_for_timeout(1400)
        ok("that way back actually reaches the board", screen(page) == "board", screen(page))
        click_text(page, r"VERDICT")
        page.wait_for_timeout(1500)

        # ---- the wrong verdict explains itself without solving it --------
        wrong_idx = [i for i, s in enumerate(case["suspects"])
                     if s["id"] != case["solution"]["culprit"]][0]
        page.evaluate(
            """(i) => { const p = document.querySelectorAll('.cd-pick'); if (p[i]) p[i].click(); }""",
            wrong_idx)
        page.wait_for_timeout(400)
        # The wrong verdict is now a screen of its own rather than a veil, and
        # submitting goes through a confirmation first. Both are covered in
        # full by wrongverdict.py; this section only guards the part that
        # belongs to the deduction pass: it must explain itself and must not
        # solve the case.
        click_text(page, r"SUBMIT THE VERDICT")
        page.wait_for_timeout(700)
        if page.locator(".cd-confirm").count():
            page.evaluate("() => document.getElementById('cd-confirm-yes').click()")
            page.wait_for_timeout(2200)
        shot = page.locator(".cd-wrongpage").inner_text()
        ok("a wrong verdict says the accusation was rejected",
           "ACCUSATION REJECTED" in shot.upper())
        ok("a wrong verdict sends the player back to the investigation",
           "RETURN TO INVESTIGATION" in shot.upper())
        culprit_name = [s for s in case["suspects"] if s["id"] == case["solution"]["culprit"]][0]["name"]
        ok("a wrong verdict does not name the culprit", culprit_name not in shot)

        ok("no console or page errors during the whole pass", not errors, errors[:3])
        browser.close()

    print(f"\ndeduction: {len(passes)} passed, {len(fails)} failed")
    for f in fails:
        print("  FAIL  " + f)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
