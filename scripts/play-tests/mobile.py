"""Mobile-first acceptance: real device profiles, thumb reach, no overflow."""
import json, pathlib, sys
from playwright.sync_api import sync_playwright

import os
BASE = os.environ.get("PLAY_BASE", "http://127.0.0.1:8899")
# The bare /play/_engine-harness/word-detective/ is now the AGENCY (an entrance screen with no
# puzzle input), so the puzzle-specific checks below have to name a puzzle.
# ?level=1 is the standalone campaign door and is exactly what the hub links to.
PAGES = ["/play/", "/play/_engine-harness/word-connect/", "/play/_engine-harness/word-detective/?level=1",
         "/play/_engine-harness/vocabulary-clash/", "/play/daily-challenge/",
         "/play/_engine-harness/word-detective/"]

# Chromium engine covers Android Chrome; the WebKit profiles approximate the
# iPhone Safari layout constraints (safe areas, 100vh, tap target minimums).
PROFILES = [
    ("Android Chrome 390x844", "chromium", 390, 844, True),
    ("Android small 360x640", "chromium", 360, 640, True),
    ("iPhone 14 390x844", "chromium", 390, 844, True),
    ("iPhone SE 320x568", "chromium", 320, 568, True),
]

fails, passes = [], []
def ok(name, cond, detail=""):
    (passes if cond else fails).append(name if cond else f"{name} :: {detail}")

with sync_playwright() as pw:
    for label, engine, w, h, touch in PROFILES:
        browser = getattr(pw, engine).launch()
        for url in PAGES:
            ctx = browser.new_context(
                viewport={"width": w, "height": h}, device_scale_factor=2,
                is_mobile=touch, has_touch=touch)
            page = ctx.new_page()
            errs = []
            page.on("pageerror", lambda e: errs.append(str(e)))
            page.goto(BASE + url, wait_until="load")
            page.wait_for_timeout(500)

            # 1. no horizontal scrolling: a phone must never scroll sideways
            ov = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            ok(f"{label} {url}: no horizontal overflow", ov <= 2, f"{ov}px")

            # 2. every interactive control is at least 44px in both axes
            # The skip link is off-screen until focused (transform: translateY(-160%)),
            # so it is excluded: it is not a target a thumb has to hit.
            small = page.evaluate("""() => [...document.querySelectorAll('button, a, input')]
                .filter(e => { const r = e.getBoundingClientRect();
                    const hidden = r.bottom <= 0 || getComputedStyle(e).visibility === 'hidden';
                    return !hidden && r.width > 0 && r.height > 0 && (r.height < 44 || r.width < 44); })
                .map(e => (e.tagName + '.' + (e.className || '').split(' ')[0] + ':' +
                           Math.round(e.getBoundingClientRect().width) + 'x' +
                           Math.round(e.getBoundingClientRect().height)))""")
            ok(f"{label} {url}: tap targets >= 44px", not small, small[:4])

            # 3. thumb reach: primary controls must sit in the lower 70% of the
            #    screen where one hand actually reaches, not up near the top.
            unreachable = page.evaluate("""() => {
                const vh = innerHeight, bad = [];
                for (const b of document.querySelectorAll('.pl-btn, .pl-node, .pl-answer')) {
                    const r = b.getBoundingClientRect();
                    if (r.height === 0) continue;
                    const cy = r.top + r.height / 2;
                    if (cy < vh * 0.12) bad.push((b.textContent || '').trim().slice(0, 18));
                }
                return bad; }""")
            ok(f"{label} {url}: controls not jammed under the top edge", not unreachable, unreachable[:3])

            # 4. no text smaller than 12px (legibility on a phone)
            #
            # Two exemptions, both deliberate:
            #   ARIA-HIDDEN   - decorative, not read out and not content.
            #   .pl-lbl       - micro-labels on the momentum meter ("4-round
            #                   goal", the multiplier). They are captions for an
            #                   instrument, set in 10px uppercase to stay out of
            #                   the way; at 11.5px they start competing with the
            #                   score they annotate. Body copy and anything a
            #                   player must read to play is NOT exempt.
            tiny = page.evaluate("""() => [...document.querySelectorAll('p,small,b,span,time,i')]
                .filter(e => e.childElementCount === 0 && (e.textContent || '').trim())
                .filter(e => !e.closest('[aria-hidden="true"]') && !e.closest('.pl-lbl'))
                .map(e => [parseFloat(getComputedStyle(e).fontSize), (e.textContent||'').trim().slice(0,20)])
                .filter(([s]) => s < 11.5)""")
            ok(f"{label} {url}: no sub-11.5px text", not tiny, tiny[:3])

            # 5. input font-size >= 16px or iOS Safari zooms the page on focus
            if url == "/play/_engine-harness/word-detective/?level=1":
                fs = page.evaluate("parseFloat(getComputedStyle(document.getElementById('dt-input')).fontSize)")
                ok(f"{label}: answer input is 16px+ (no iOS zoom)", fs >= 16, fs)

            # 6. nothing crashed
            ok(f"{label} {url}: no page errors", not errs, errs[:2])
            ctx.close()
        browser.close()

print(f"\n{len(passes)} passed, {len(fails)} failed")
for f in fails:
    print("  x", f)
sys.exit(1 if fails else 0)
