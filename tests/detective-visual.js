/* A regression test for what the eye caught and the assertions did not.
 *
 * Every fault this guards against was invisible to the existing suite: the
 * page had the right h1, the right gate, the right ad markup and no console
 * errors - and looked broken. These are the four things a person sees. */
const { chromium } = require('playwright');
const BASE = process.env.PLAY_BASE || 'http://127.0.0.1:8899';
let pass = 0, fail = 0;
const ok = (n, c, d) => { c ? (pass++, console.log('  ok   ' + n)) : (fail++, console.log('  FAIL ' + n + ' :: ' + JSON.stringify(d))); };

(async () => {
  const b = await chromium.launch();
  for (const vw of [360, 390, 768, 1280]) {
    const p = await (await b.newContext({ viewport: { width: vw, height: 840 } })).newPage();
    await p.goto(BASE + '/play/detective/', { waitUntil: 'networkidle' });
    await p.waitForTimeout(1200);
    const s = await p.evaluate(() => ({
      cast: document.querySelectorAll('[data-cast]').length,
      intro: (() => { const e = document.querySelector('.dt-noscript-intro');
                      return e ? getComputedStyle(e).display : 'absent'; })(),
      // anything painted, fixed, and empty is a smudge on the page
      emptyPainted: [...document.querySelectorAll('.dt-toast,.pl-toast')].filter(e => {
        const cs = getComputedStyle(e);
        return cs.visibility !== 'hidden' && cs.opacity !== '0' && !e.textContent.trim();
      }).length,
      // a band with no creative must not hold space open
      deadAdH: (() => {
        const a = document.querySelector('[data-adband]');
        if (!a) return 0;
        const slot = a.querySelector('.adband-slot');
        const dead = slot && (slot.hasAttribute('data-ad-empty') || !slot.querySelector('iframe'));
        return dead ? Math.round(a.getBoundingClientRect().height) : 0;
      })(),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      // the empty shell must not reserve a screen between hero paint and fetch
      shellH: (() => { const r = document.querySelector('#dt-root');
                       return r ? Math.round(r.getBoundingClientRect().height) : 0; })(),
      /* THE PORTRAITS. Two separate faults, both seen in screenshots and
       * neither visible to an assertion about text: a portrait that fails to
       * decode (folded section, wrong path) and a portrait painted over the
       * name beside it because the grid track was left at the size of the old
       * initial it replaced. */
      /* THE OVERLAY IS OUTSIDE #dt-root, AND IT WAS THE ONE THAT BROKE.
       *
       * The gate is a full-screen overlay; measuring only the shell missed it
       * entirely. Every element wider than the viewport is an offender whether
       * or not an ancestor is clipping it - clipping is what HID the fault, so
       * it cannot also be what excuses it. */
      wide: [...document.querySelectorAll('body *')].filter(e => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.right > document.documentElement.clientWidth + 1;
      }).map(e => ((e.className.baseVal ?? e.className) || e.tagName) +
                  ' ' + Math.round(e.getBoundingClientRect().width)),
      faces: [...document.querySelectorAll('[data-cast]')].map(c => {
        const f = c.querySelector('.dt-face'), n = c.querySelector('.dt-cast-name');
        return {
          ok: !!f && (!f.src || (f.complete && f.naturalWidth > 0)),
          overlaps: !!(f && n && f.getBoundingClientRect().right > n.getBoundingClientRect().left + 0.5),
        };
      }),
    }));
    ok(vw + ': five suspects are on the landing', s.cast === 5, s.cast);
    ok(vw + ': the crawler paragraph is not shown to a player', s.intro === 'none', s.intro);
    ok(vw + ': no empty painted toast', s.emptyPainted === 0, s.emptyPainted);
    ok(vw + ': a dead ad band holds no space', s.deadAdH === 0, s.deadAdH);
    ok(vw + ': no sideways scroll', s.overflow === 0, s.overflow);
    ok(vw + ': nothing is painted past the right edge', s.wide.length === 0, s.wide.slice(0, 4));
    ok(vw + ': every portrait decodes', s.faces.length === 5 && s.faces.every(f => f.ok),
       s.faces.filter(f => !f.ok).length + ' failed');
    ok(vw + ': no portrait is painted over its name', s.faces.every(f => !f.overlaps),
       s.faces.filter(f => f.overlaps).length + ' overlapping');
    await p.close();
  }
  console.log(`\nvisual: ${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})();
