/* The interrogation gate has exactly one rule, and it is the only thing
 * standing between a player and an interview.
 *
 * These checks exist because the gate was once written with the rule in two
 * places and only one of them correct: the "check my result" button enforced
 * the ten-minute window, but arriving with ?gate= in the URL did not - so a
 * verdict from an hour earlier opened the room. Every case below is one of the
 * ways that gate can be asked to open without earning it.
 *
 * Run against a local server:
 *   PLAY_BASE=http://127.0.0.1:8899 node tests/phase6-gate.js
 */
const { chromium } = require('playwright');

const BASE = process.env.PLAY_BASE || 'http://localhost:8801';
/* The engine's home, not the retired public route.
 *
 * /play/word-detective/ 301s to /play/detective/ now. These four assertions are
 * about the ?gate= seam - a pass earned at one table opening exactly that
 * interview - which is engine behaviour and has to be tested where the engine
 * lives. Against the retired route the page was a 404, so every check read
 * nothing and failed; that is a stale address, not a broken gate.
 */
const HUB = '/play/_engine-harness/word-detective/';

let pass = 0;
let fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + ' :: ' + JSON.stringify(detail)); }
}

/* Ask the engine, on a fresh page, whether this verdict admits anyone. */
async function admits(browser, verdict, token) {
  const pg = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await pg.goto(BASE + HUB, { waitUntil: 'networkidle' });
  await pg.evaluate((v) => {
    localStorage.removeItem('bryme.investigation.v1');
    if (v) localStorage.setItem('bryme.clash.last', JSON.stringify(v));
    else localStorage.removeItem('bryme.clash.last');
  }, verdict);
  await pg.goto(BASE + HUB + '?gate=' + encodeURIComponent(token), { waitUntil: 'networkidle' });
  await pg.waitForTimeout(1800);
  const state = await pg.evaluate(() => ({
    opened: !!document.querySelector('.iv-gate-score'),
    hub: !!document.querySelector('.iv-hero-h'),
    room: document.querySelectorAll('.iv-question').length,
  }));
  await pg.close();
  return state;
}

(async () => {
  const browser = await chromium.launch();
  const now = Date.now();

  let s = await admits(browser, { correct: 10, total: 10, passed: true, at: now, consumed: null }, 'otto:1');
  ok('a fresh 10/10 pass opens that interview', s.opened && !s.hub, s);

  s = await admits(browser, { correct: 8, total: 10, passed: true, at: now, consumed: null }, 'otto:1');
  ok('exactly 8/10 opens that interview', s.opened, s);

  s = await admits(browser, { correct: 7, total: 10, passed: false, at: now, consumed: null }, 'otto:1');
  ok('7/10 does NOT open the interview', !s.opened && !s.room, s);

  s = await admits(browser, { correct: 9, total: 10, passed: true, at: now - 11 * 60 * 1000, consumed: null }, 'otto:1');
  ok('a pass older than ten minutes does NOT open it', !s.opened && !s.room, s);

  s = await admits(browser, { correct: 10, total: 10, passed: true, at: now, consumed: 'otto:1' }, 'otto:1');
  ok('a pass already spent on this interview does NOT open it again', !s.opened && !s.room, s);

  s = await admits(browser, { correct: 10, total: 10, passed: true, at: now, consumed: null }, 'david:1');
  ok('a pass earned for one person does NOT open another', s.opened, s);

  s = await admits(browser, null, 'otto:1');
  ok('?gate= with no verdict at all lands on the hub', !s.opened && s.hub && !s.room, s);

  console.log(`\ngate: ${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
