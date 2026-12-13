/* One route, four modes, ONE entrance each.
 *
 * This exists because the page once had two: the case engine mounted its own
 * welcome, sound gate and lobby underneath the investigation hub - 2,649px of
 * one product followed by a second product with a different front door. Every
 * check below is a way that can come back, or a mode that a future change could
 * quietly kill while fixing something else.
 *
 *   (nothing)     the investigation      one entrance, the hub
 *   ?classic=1    the case engine        one entrance, its own welcome
 *   ?level=N      one campaign puzzle    no entrance at all, just the puzzle
 *   ?daily=1      the daily puzzle       no entrance at all, just the puzzle
 *
 * Run against a local server:
 *   PLAY_BASE=http://127.0.0.1:8899 node tests/phase7-entrances.js
 */
const { chromium } = require('playwright');

const BASE = process.env.PLAY_BASE || 'http://localhost:8801';
/* THE ROUTE MOVED, THE CONTRACT DID NOT.
 *
 * /play/word-detective/ was retired - it now 301s to /play/detective/ - and the
 * engine that served it lives on at the harness. The four modes below are
 * properties of the ENGINE, not of the public route, so this keeps testing them
 * where the engine actually is. Pointing it at the retired route made every
 * assertion read a blank 404 and fail with all-false state; that is the test
 * being correctly unhappy about a stale address, not a regression.
 */
const ROUTE = '/play/_engine-harness/word-detective/';

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + ' :: ' + JSON.stringify(detail)); }
}

async function look(browser, suffix) {
  const pg = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errs = [];
  pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(BASE + ROUTE + suffix, { waitUntil: 'networkidle' });
  await pg.waitForTimeout(1800);
  const st = await pg.evaluate(() => ({
    hub: !!document.querySelector('.iv-hero-h'),
    caseApp: !!document.getElementById('cd-app'),
    // The case engine's own entrance furniture.
    soundGate: !!document.querySelector('.cd-btn'),
    screen: document.querySelector('[data-screen]') && document.querySelector('[data-screen]').dataset.screen,
    puzzle: !!document.querySelector('#pl-detective:not([hidden])'),
    clues: document.querySelectorAll('#dt-clues > *').length,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }));
  await pg.close();
  st.errs = errs;
  return st;
}

(async () => {
  const browser = await chromium.launch();

  let s = await look(browser, '');
  ok('the investigation is the front door', s.hub, s);
  ok('the case engine does NOT also mount there', !s.caseApp && !s.soundGate, s);
  ok('the investigation page raises no console errors', s.errs.length === 0, s.errs);
  ok('the investigation page does not scroll sideways', s.overflow === 0, s.overflow);

  s = await look(browser, '?classic=1');
  ok('?classic=1 opens the case engine', s.caseApp && s.soundGate, s);
  ok('?classic=1 does NOT show the investigation hub', !s.hub, s);
  ok('?classic=1 raises no console errors', s.errs.length === 0, s.errs);

  s = await look(browser, '?level=12');
  ok('?level=12 still plays a campaign puzzle', s.puzzle && s.clues > 0, s);
  ok('?level=12 shows no entrance of either kind', !s.hub && !s.caseApp, s);

  s = await look(browser, '?daily=1');
  ok('?daily=1 still plays the daily puzzle', s.puzzle && s.clues > 0, s);
  ok('?daily=1 shows no entrance of either kind', !s.hub && !s.caseApp, s);

  console.log(`\nentrances: ${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
