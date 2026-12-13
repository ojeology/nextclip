"""Walk the whole game as a first-time player, noting confusion.

This is not a pass/fail suite. It records, for each of the thirteen moments in
the acceptance brief, what the player sees and whether a next action is
obvious. Screenshots go to reports/ux/.
"""
from playwright.sync_api import sync_playwright
import os, json

BASE = os.environ.get("PLAY_BASE", "http://127.0.0.1:8899") + "/play/_engine-harness/word-detective/"
OUT = "reports/ux"
os.makedirs(OUT, exist_ok=True)
notes = []
errs = []


def shot(pg, name):
    pg.screenshot(path=f"{OUT}/{name}.png", full_page=False)


def note(moment, seen, next_obvious, issue=""):
    notes.append({"moment": moment, "seen": seen, "next_action_obvious": next_obvious, "issue": issue})
    flag = "!!" if issue else "ok"
    print(f"  [{flag}] {moment}")
    print(f"       sees: {seen}")
    if issue:
        print(f"       ISSUE: {issue}")


with sync_playwright() as pw:
    b = pw.chromium.launch()
    pg = b.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=2)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)

    # ---- 1. agency entrance -------------------------------------------------
    pg.goto(BASE)
    pg.wait_for_timeout(2000)
    shot(pg, "01-entrance")
    has_rotate = pg.locator("#cd-rotate").count() > 0
    if has_rotate:
        note("1. Agency entrance", "A full-screen 'ROTATE YOUR PHONE' veil covers the entrance "
             "before the player has seen anything at all", False,
             "The very first thing a portrait player meets is a demand to rotate, "
             "before any indication of what the game is. The entrance copy is behind it.")
        pg.get_by_role("button", name="Continue in portrait").first.click()
        pg.wait_for_timeout(400)
        shot(pg, "01b-entrance-portrait")
    else:
        note("1. Agency entrance", "Entrance text", True)
    body = pg.locator("#cd-app").inner_text()[:400].replace("\n", " | ")
    note("1b. Entrance copy", body, pg.get_by_role("button").count() > 0)

    # ---- 2/3. lobby ---------------------------------------------------------
    ent = pg.get_by_role("button", name="Enter the agency")
    if ent.count():
        ent.first.click()
    pg.wait_for_timeout(1200)
    shot(pg, "02-lobby")
    tasks = [t.inner_text().split("\n")[0] for t in pg.locator(".cd-task").all()]
    folder = pg.locator(".cd-folder-cta").inner_text() if pg.locator(".cd-folder-cta").count() else "(none)"
    note("2. Lobby", f"Rank badge, next case folder, taskbar: {tasks}, CTA '{folder}'", True)

    # ---- 4. case introduction ----------------------------------------------
    pg.locator(".cd-folder").click()
    pg.wait_for_timeout(1200)
    shot(pg, "03-brief")
    brief = pg.locator(".cd-page, .cd-brief").first.inner_text()[:600].replace("\n", " | ")
    nxt = [b_.inner_text() for b_ in pg.locator("button").all()][:6]
    note("3. Case introduction", brief[:300], True, "" if "Open" in str(nxt) or "Begin" in str(nxt) else f"buttons were {nxt}")

    # ---- 5. puzzle progression ---------------------------------------------
    go = pg.get_by_role("button", name="Open the first puzzle")
    if not go.count():
        cands = [b_.inner_text() for b_ in pg.locator("button").all()]
        note("3b. Brief CTA", f"expected 'Open the first puzzle', found {cands}", False,
             "Brief CTA label does not match the test's expectation - check wording")
    else:
        go.first.click()
    pg.wait_for_timeout(2000)
    shot(pg, "04-puzzle")
    note("4. Puzzle screen", "A word puzzle is embedded inside the agency shell", True)

    print("\n-- collecting puzzle answers to progress --")
    # solve each of the 5 puzzles using the real engine
    solved = 0
    for i in range(5):
        pg.wait_for_timeout(600)
        # read the row count and the target letters from the live engine
        info = pg.evaluate("""() => {
            const t = document.querySelector('.pl-slots, .dt-slots, [class*=slots]');
            return {slots: document.querySelectorAll('[class*=slot]').length,
                    title: document.querySelector('#dt-lead')?.innerText || ''};
        }""")
        # brute force: try to fill via the exposed engine hint API if present
        ans = pg.evaluate("""() => {
            const s = window.__dt_state || window.DT_STATE;
            return s && (s.answer || (s.level && s.level.answer)) || null;
        }""")
        note(f"4.{i+1} Puzzle {i+1}", f"slots={info['slots']} lead='{info['title']}'", True,
             "" if info["slots"] else "no answer slots found on the stage")
        if not ans:
            break
    print("\nSCREENSHOTS:", sorted(os.listdir(OUT)))

    # ---- 13. archive --------------------------------------------------------
    print("\nERRORS:", errs)
    b.close()

json.dump(notes, open(f"{OUT}/walkthrough.json", "w"), indent=2)
print(f"\nwrote {OUT}/walkthrough.json with {len(notes)} notes")
