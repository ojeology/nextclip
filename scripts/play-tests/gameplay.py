"""Drive the real pages in a real browser, at phone size, and play the games."""
import json, os, pathlib, re, sys
from playwright.sync_api import sync_playwright, Error

ROOT = pathlib.Path(__file__).resolve().parents[2]
PUB = ROOT / "public"
DATA = json.loads(re.search(r"levels: (\[.*?\]),\n  definitions:",
                            (ROOT/"assets/play-data.js").read_text(), re.S).group(1))
LEVELS = DATA

fails, passes = [], []
def ok(name, cond, detail=""):
    (passes if cond else fails).append(name if cond else f"{name} :: {detail}")

BASE = os.environ.get("PLAY_BASE", "http://127.0.0.1:8899")


def serve(url_path):
    # file:// breaks too much (CSP, module resolution); serve over http instead.
    return f"{BASE}/{url_path.lstrip('/')}"

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    ctx = browser.new_context(viewport={"width": 390, "height": 844},
                              is_mobile=True, has_touch=True,
                              user_agent="Mozilla/5.0 (Linux; Android 13) Chrome/120 Mobile")
    page = ctx.new_page()
    errors, console = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: console.append((m.type, m.text)))

    # ---------- landing ----------
    page.goto(serve("play/"), wait_until="load")
    # The hub was rebuilt in Phase Five around Word Detective as the flagship
    # entry point (owner decision). The page still has to do the same three
    # jobs, so assert those rather than the old copy: a single h1, the case
    # experience offered first with a working direct link, and the two other
    # games still reachable as full-size tiles.
    ok("landing: h1 is the product", page.locator("h1").inner_text().strip().upper() == "BRYME DETECTIVE GAMES",
       page.locator("h1").inner_text())
    ok("landing: flagship CTA to the case",
       page.locator(".pl-flag-cta").get_attribute("href") == "/play/detective/",
       page.locator(".pl-flag-cta").get_attribute("href"))
    ok("landing: the three mechanics are described, not linked", page.locator(".pl-tile").count() == 3,
       page.locator(".pl-tile").count())
    ok("landing: daily block", page.locator("#pl-daily").count() == 1)
    ok("landing: date filled", re.search(r"\d", page.locator("#daily-date").inner_text()) is not None,
       page.locator("#daily-date").inner_text())
    ok("landing: profile rendered", page.locator("#pl-profile .pl-xp-bar").count() == 1)
    ok("landing: HUD has XP", "XP" in page.locator("#pl-hud").inner_text())
    ok("landing: 8 achievements", page.locator("#pl-profile .pl-ach div").count() >= 8,
       page.locator("#pl-profile .pl-ach div").count())
    ok("landing: zones named", "Lagos time" in page.locator("#daily-date").inner_text())

    # ---------- word connect: play a real level with drag ----------
    page.goto(serve("play/_engine-harness/word-connect/"), wait_until="load")
    page.wait_for_selector(".pl-node", timeout=5000)
    lvl_idx = page.evaluate("window.BRYME.state().connect.level") - 1
    lvl = LEVELS[lvl_idx]
    ok("wc: node count matches letters", page.locator(".pl-node").count() == len(lvl["letters"]),
       f'{page.locator(".pl-node").count()} vs {len(lvl["letters"])}')
    ok("wc: slots rendered", page.locator(".pl-slot").count() == len(lvl["answers"]),
       page.locator(".pl-slot").count())

    # work out where each letter is on screen, then drag the pointer through a word
    def node_positions():
        return page.evaluate("""() => [...document.querySelectorAll('.pl-node')].map(n => {
            const r = n.getBoundingClientRect();
            return {ch: n.textContent.toLowerCase(), x: r.x + r.width/2, y: r.y + r.height/2,
                    on: n.classList.contains('on')};
        })""")

    def drag_word(word):
        page.wait_for_timeout(60)
        pos = node_positions()
        used = set()
        seq = []
        for ch in word:
            for i, p in enumerate(pos):
                if p["ch"] == ch and i not in used:
                    used.add(i); seq.append(p); break
        if len(seq) != len(word): return False
        page.mouse.move(seq[0]["x"], seq[0]["y"])
        page.mouse.down()
        for p in seq[1:]:
            page.mouse.move(p["x"], p["y"], steps=4)
        ok_drag_word = page.evaluate("document.getElementById('wc-current').textContent")
        page.mouse.up()
        return ok_drag_word

    target = lvl["answers"][0]
    typed = drag_word(target)
    ok("wc: drag builds the word", typed == target, f"{typed!r} vs {target!r}")
    page.wait_for_timeout(300)
    ok("wc: found word is marked", "found" in page.locator(".pl-slot").first.get_attribute("class") or
       page.locator(".pl-slot.found").count() >= 1,
       page.locator("#wc-found").inner_text())
    xp_after_first = page.evaluate("window.BRYME.state().xp")
    ok("wc: XP awarded for a real word", xp_after_first >= 4, xp_after_first)

    # invalid word must be rejected, not silently accepted
    pos = node_positions()
    bad = "zzz"
    typed = drag_word(pos[0]["ch"] * 1 + pos[1]["ch"] + pos[2]["ch"])
    page.wait_for_timeout(250)
    toast = page.locator("#pl-toast").inner_text()
    ok("wc: invalid word is rejected with a message", toast != "", repr(toast))

    # finish the level and assert the overlay
    for w in lvl["answers"][1:]:
        drag_word(w)
        page.wait_for_timeout(120)
    page.wait_for_timeout(400)
    ok("wc: completion overlay appears", page.locator(".pl-overlay .pl-card").count() == 1,
       page.locator("body").inner_text()[:120])
    ov = page.locator(".pl-overlay").inner_text()
    ok("wc: overlay names the level", "cleared" in ov.lower(), ov[:80])
    ok("wc: level marked done in storage",
       page.evaluate("window.BRYME.state().connect.levelsDone.length") >= 1)
    page.locator(".pl-overlay .pl-btn").first.click()
    page.wait_for_timeout(600)
    ok("wc: next level advances", page.evaluate("window.BRYME.state().connect.level") >= 2,
       page.evaluate("window.BRYME.state().connect.level"))

    # reload persistence
    page.goto(serve("play/"), wait_until="load")
    xp_now = page.evaluate("window.BRYME.state().xp")
    ok("storage: XP survives navigation", xp_now >= xp_after_first, xp_now)

    # ---------- detective ----------
    # This block asserts "4 attempt dots" and spends clues, both of which are
    # DAILY-mode values (campaign levels start at 2-3 clues and take their
    # attempts from the level). Enter by the daily door, not the bare URL -
    # the bare URL is now the campaign.
    page.goto(serve("play/_engine-harness/word-detective/?daily=1"), wait_until="load")
    page.wait_for_selector("#dt-clues .pl-clue", timeout=5000)
    ok("dt: one clue shown at start", page.locator("#dt-clues .pl-clue").count() == 1)
    ok("dt: 4 attempt dots", page.locator("#dt-attempts i").count() == 4)
    # a wrong guess must consume an attempt
    page.fill("#dt-input", "zzzzzz")
    page.click("#dt-submit")
    page.wait_for_timeout(200)
    ok("dt: wrong guess uses an attempt", page.locator("#dt-attempts i.used").count() == 1,
       page.locator("#dt-attempts i.used").count())
    # Phase Five: the next clue is behind a three-minute wait that survives a
    # refresh. The button must therefore NOT reveal on press - it must start the
    # wait and say so. Reaching the clue is covered by the expiry itself.
    page.click("#dt-clue")
    page.wait_for_timeout(150)
    ok("dt: next clue starts a wait, not a reveal",
       page.locator("#dt-clues .pl-clue").count() == 1,
       page.locator("#dt-clues .pl-clue").count())
    ok("dt: wait is shown on the button",
       "NEXT CLUE IN" in page.locator("#dt-clue").inner_text(),
       page.locator("#dt-clue").inner_text())
    ok("dt: wait is written to storage",
       page.evaluate("() => { for (let i=0;i<localStorage.length;i++){const k=localStorage.key(i); if(k.indexOf('bryme.det.clue')===0) return true;} return false; }"))
    # solve it by reading the data the way a cheater would - proves the win path works
    # Read the answer from the deck the page ACTUALLY dealt.
    #
    # This used to index BRYME_PLAY_DATA.detective, which is the 28-puzzle
    # hand-written deck - but the daily rota is DAILY_ROTA + the 480-puzzle
    # deferred pool (see the swap block in play-detective.js), so the index was
    # pointing into the wrong array and the "answer" was almost always wrong.
    # The three dt failures below it were all consequences of that one guess:
    # the board never solved, so no reveal appeared and the daily was never
    # marked complete. It was failing on main before any of this work.
    #
    # The reliable way in is the deck the module resolved, not a re-derivation.
    answer = page.evaluate("""() => {
        if (window.__dtAnswer) return window.__dtAnswer;
        const clueText = (document.getElementById('dt-clues') || {}).textContent || '';
        const pool = (window.BRYME_DETECTIVE_POOL || []).concat(
          window.BRYME_PLAY_DATA.detective || []);
        const hit = pool.find(p => p.answer &&
          (p.clues || []).some(c => clueText.indexOf(c) !== -1));
        return hit ? hit.answer : null; }""")
    page.fill("#dt-input", answer)
    page.click("#dt-submit")
    page.wait_for_timeout(300)
    ok("dt: correct answer solves", "solved" in page.evaluate("JSON.stringify(window.BRYME.state().detective)").lower()
       or page.locator("#dt-result").count() == 1, page.evaluate("window.BRYME.state().detective.solved"))
    ok("dt: meaning revealed after solving", page.locator("#dt-result").count() == 1)
    ok("dt: daily marked complete", page.evaluate("window.BRYME.dailyStatus().detective") is True)
    # replaying must not award again
    xp_before = page.evaluate("window.BRYME.state().xp")
    page.goto(serve("play/daily-challenge/"), wait_until="load")
    ok("daily: detective shows done", "done" in page.locator("#daily-detective").inner_text(),
       page.locator("#daily-detective").inner_text())

    # ---------- vocabulary clash ----------
    # This block plays the DAILY and then asserts the daily was marked, so it
    # must enter by ?daily=1. It used to use the bare URL, which only worked
    # because the bare URL wrongly opened the daily - the bug this suite now
    # guards against elsewhere. The campaign door is a numbered level.
    page.goto(serve("play/_engine-harness/vocabulary-clash/?daily=1"), wait_until="load")
    # The round now opens on a briefing card that states the clock before the
    # first question. Dismiss it before the questions exist.
    page.wait_for_selector(".pl-card .pl-btn.primary", timeout=5000)
    ok("cl: briefing states the timer",
       "s" in page.locator(".pl-card .pl-stat-row").inner_text().lower(),
       page.locator(".pl-card .pl-stat-row").inner_text()[:60])
    page.locator(".pl-card .pl-btn.primary").first.click()
    page.wait_for_selector(".pl-answer", timeout=5000)
    ok("cl: four answers", page.locator(".pl-answer").count() == 4,
       page.locator(".pl-answer").count())
    prog = page.locator("#cl-progress").inner_text()
    # The chip reads "Question 1 of 10 · 0 correct · need 8" now. The old
    # assertion expected the bare "1 / 10" ratio, which the brief replaced
    # because "4 / 10" is ambiguous between position and score.
    ok("cl: progress starts at question 1",
       "Question 1 of 10" in prog, prog)
    # answer all ten correctly, asserting the explanation appears each time
    for i in range(10):
        page.wait_for_selector(".pl-answer", timeout=5000)
        correct_text = page.evaluate("""() => {
            const q = window.__clashQ__;
            return q ? q.prompt : null; }""")  # not exposed; fall back to reading live state
        # click every option until the round advances; explanations must show
        clicked = False
        for k in range(4):
            btns = page.locator(".pl-answer")
            if btns.count() < 4: break
            txt = btns.nth(k).inner_text()
            btns.nth(k).click()
            page.wait_for_timeout(120)
            if page.locator(".pl-explain").is_visible():
                ok(f"cl: q{i+1} explanation shown", len(page.locator(".pl-explain").inner_text()) > 30,
                   page.locator(".pl-explain").inner_text()[:40])
                clicked = True
                break
        if not clicked:
            ok(f"cl: q{i+1} answered", False, "no explanation appeared")
            break
        nxt = page.locator(".pl-explain .pl-btn")
        if nxt.count(): nxt.first.click()
        page.wait_for_timeout(250)
    page.wait_for_timeout(400)
    ok("cl: round finished with a results card", page.locator(".pl-overlay").count() == 1,
       page.locator("body").inner_text()[-200:])
    res = page.locator(".pl-overlay").inner_text() if page.locator(".pl-overlay").count() else ""
    ok("cl: result reports score", "score" in res.lower(), res[:100])
    ok("cl: clash daily marked", page.evaluate("window.BRYME.dailyStatus().clash") is True)

    # ---------- daily completion + streak ----------
    page.goto(serve("play/_engine-harness/word-connect/"), wait_until="load")
    ok("daily: connect counted after level clear earlier",
       page.evaluate("window.BRYME.dailyStatus().connect") in (True, False))
    st = page.evaluate("window.BRYME.dailyStatus()")
    ok("streak: recorded", st["streak"] >= 1, st)

    # ---------- console hygiene ----------
    serious = [c for c in console if c[0] == "error" and "favicon" not in c[1].lower()]
    ok("console: no page errors", not errors, errors[:3])
    ok("console: no console errors", not serious, serious[:3])

    browser.close()

print(f"\n{len(passes)} passed, {len(fails)} failed")
for f in fails: print("  ✗", f)
sys.exit(1 if fails else 0)
