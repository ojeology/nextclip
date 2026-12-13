from playwright.sync_api import sync_playwright
import sys

import os
# THE CASE ENGINE'S ENTRANCE, NOT THE FRONT DOOR.
#
# Everything below is about the case engine's entrance sequence - sound gate,
# rotation invitation, ENTER THE AGENCY. The bare URL is now the investigation's
# front door, so this suite opens the case engine explicitly with ?classic=1,
# which is a real mode rather than a test hook.
BASE = os.environ.get("PLAY_BASE", "http://127.0.0.1:8899") + "/play/_engine-harness/word-detective/?classic=1"
errs = []
ok = True


def check(label, cond, extra=""):
    global ok
    if not cond:
        ok = False
    print(("  PASS  " if cond else "  FAIL  ") + label + ((" :: " + str(extra)) if extra else ""))


with sync_playwright() as pw:
    b = pw.chromium.launch()
    pg = b.new_page(viewport={"width": 390, "height": 844})
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(BASE)
    pg.wait_for_timeout(1800)

    print("ROTATION CONTROL")
    # Phase Two: a cleared browser meets the sound gate first. It must NOT be
    # covered by the rotation invitation - the whole point of the earlier fix
    # was that the first thing a player sees is not a demand to rotate.
    check("the first screen is the sound gate", pg.locator(".cd-welcome").count() == 1)
    check("the sound gate is NOT covered by the rotation invitation",
          pg.locator("#cd-rotate").count() == 0)
    pg.get_by_role("button", name="CONTINUE WITHOUT SOUND").click()
    pg.wait_for_timeout(900)
    check("the entrance is NOT covered by the invitation",
          pg.locator("#cd-rotate").count() == 0)
    check("the entrance is readable on first paint",
          "ENTER THE AGENCY" in pg.locator("#cd-app").inner_text())

    # enter the agency - the invitation belongs here, not before it
    ent = pg.get_by_role("button", name="Enter the agency")
    if ent.count():
        ent.first.click()
    pg.wait_for_timeout(1100)
    check("lobby is up", pg.locator(".cd-lobby").count() == 1)
    check("invite is offered once the player is in the agency",
          pg.locator("#cd-rotate").count() == 1)

    btn = pg.get_by_role("button", name="Continue in portrait")
    btn.first.click()
    pg.wait_for_timeout(400)
    check("dismissed -> veil gone", pg.locator("#cd-rotate").count() == 0)
    check("dismissal remembered",
          pg.evaluate("localStorage.getItem('bryme.case.landscape.dismissed')") == "1")

    disp = pg.get_by_role("button", name="Display")
    check("Display control exists in the lobby", disp.count() > 0)
    disp.first.click()
    pg.wait_for_timeout(500)
    check("settings dialog opens", pg.locator("#cd-display").count() == 1)
    check("dialog is labelled",
          pg.locator("#cd-display").get_attribute("aria-label") == "Display settings")

    reopen = pg.get_by_role("button", name="Show the rotation prompt again")
    check("reopen control present", reopen.count() == 1)
    reopen.first.click()
    pg.wait_for_timeout(700)
    check("dismissal flag cleared",
          pg.evaluate("localStorage.getItem('bryme.case.landscape.dismissed')") is None)
    check("invitation returns", pg.locator("#cd-rotate").count() == 1)

    # Escape must close a dialog, not strand the player behind a veil
    pg.keyboard.press("Escape")
    pg.wait_for_timeout(400)

    # portrait must still be fully playable
    check("no horizontal overflow in portrait",
          pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 2"),
          pg.evaluate("document.documentElement.scrollWidth"))

    # persistence: reload keeps the preference honest
    pg.get_by_role("button", name="Continue in portrait").first.click()
    pg.wait_for_timeout(300)
    pg.reload()
    pg.wait_for_timeout(1800)
    check("after reload the dismissal holds again (no nag loop)",
          pg.locator("#cd-rotate").count() == 0)

    print("\nLANDSCAPE / PORTRAIT FALLBACK")
    pg.set_viewport_size({"width": 844, "height": 390})
    pg.wait_for_timeout(600)
    check("landscape: no rotation veil", pg.locator("#cd-rotate").count() == 0)
    check("landscape: no horizontal overflow",
          pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 2"),
          pg.evaluate("document.documentElement.scrollWidth"))

    print("\nERRORS:", errs)
    if errs:
        ok = False
    b.close()

print("\nRESULT:", "PASS" if ok else "FAIL")
sys.exit(0 if ok else 1)
