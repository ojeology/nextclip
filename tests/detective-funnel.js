/* The funnel is promised by Step 14 of the rebuild brief: consent-gated, and
 * measured on stages the player actually reached.
 *
 * What can go wrong here is invisible in a build: an event that stops firing
 * (renamed screen, a module bypassing the shell) looks exactly like nobody
 * playing. So this asserts the events against the real page, through the real
 * dataLayer, and asserts the two properties that make the numbers mean
 * something:
 *
 *   1. A refused screen does not count. The guard runs before the tracker, so
 *      asking for the accusation from the landing records nothing.
 *   2. A stage counts once. Re-entering the suspects, or reloading that screen,
 *      does not add a second step.
 *
 * Run: PLAY_BASE=http://127.0.0.1:8899 node tests/detective-funnel.js
 */
const { chromium } = require('playwright');

/* ENTERING THE CASE IS TWO SCENES NOW.
 *
 * The landing's Enter leads to Otto Blackwood - the prologue, three beats with
 * a stamp that lands on his face - and his last control opens the household.
 * After the five have been met the case is open and the suspect board is up.
 * Every test needs this walk, so it lives here rather than in five places that
 * would drift.
 *
 * It is written against the real controls a player presses; nothing here pokes
 * at state.
 */
async function enterCase(page) {
  await page.locator('[data-dt=enter]').first().click();
  await page.waitForTimeout(700);

  // The prologue: three beats, then the household.
  let ottoTurns = 0;
  while (ottoTurns < 3) {
    const n = page.locator('[data-otto-next]');
    if (!(await n.count())) break;
    await n.first().click();
    await page.waitForTimeout(420);
    ottoTurns++;
  }
  await page.waitForTimeout(600);

  // The household: five people, then the case opens.
  let met = 0;
  while (met < 5) {
    const n = page.locator('[data-meet-next]');
    if (!(await n.count())) break;
    await n.first().click();
    await page.waitForTimeout(300);
    met++;
  }
  await page.waitForTimeout(800);
  return { ottoTurns, met };
}

const BASE = process.env.PLAY_BASE || 'http://127.0.0.1:8899';
const URL = BASE + '/play/detective/';

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + ' :: ' + JSON.stringify(detail)); }
}
const events = (pg) => pg.evaluate(() =>
  (window.dataLayer || []).filter(a => a && a[0] === 'event').map(a => a[1]));

(async () => {
  const browser = await chromium.launch();
  const pg = await browser.newPage({ viewport: { width: 360, height: 780 } });
  const errs = [];
  pg.on('pageerror', e => errs.push(e.message));

  await pg.goto(URL, { waitUntil: 'networkidle' });
  await pg.waitForTimeout(900);
  await pg.evaluate(() => localStorage.clear());
  await pg.reload({ waitUntil: 'networkidle' });
  await pg.waitForTimeout(1200);

  ok('nothing is recorded before the player starts', (await events(pg)).length === 0,
     await events(pg));

  /* THE GUARD RUNS BEFORE THE TRACKER.
   * From the landing, the accusation and the lab are both locked. Asking for
   * them must bounce, and a bounce is not a funnel step. */
  await pg.evaluate(() => { window.BRYMEDetective.show('accuse'); });
  await pg.waitForTimeout(300);
  await pg.evaluate(() => { window.BRYMEDetective.show('lab'); });
  await pg.waitForTimeout(300);
  const afterIllegal = await events(pg);
  ok('a refused screen is not counted as a step',
     !afterIllegal.includes('detective_accuse') && !afterIllegal.includes('detective_lab'),
     afterIllegal);

  /* THE REAL PATH BEGINS AT THE TAP, AND NOW IT LEADS THROUGH THE HOUSEHOLD.
   *
   * This test used to walk the old briefing's Skip-then-Start. The household
   * scene replaced it as the entrance, so the funnel has to record the step the
   * player actually takes. What is asserted is unchanged in spirit: the first
   * screen after the tap is counted, the suspects screen is counted once, and
   * a screen the guard refused is never counted. */
  await pg.locator('[data-dt=enter]').first().click();
  await pg.waitForTimeout(1400);
  ok('the prologue is recorded on the tap',
     (await events(pg)).includes('detective_otto'), await events(pg));

  /* Walk the prologue and then the household - the real controls, in order. */
  for (let i = 0; i < 3; i++) {
    const n = pg.locator('[data-otto-next]');
    if (!(await n.count())) break;
    await n.first().click();
    await pg.waitForTimeout(420);
  }
  await pg.waitForTimeout(400);
  ok('meeting the household is recorded when it opens',
     (await events(pg)).includes('detective_meet'), await events(pg));
  for (let i = 0; i < 5; i++) {
    const next = pg.locator('[data-meet-next]');
    if (!(await next.count())) break;
    await next.first().click();
    await pg.waitForTimeout(500);
  }
  await pg.waitForTimeout(800);
  ok('the suspects screen is recorded once the player reaches it',
     (await events(pg)).includes('detective_suspects'), await events(pg));

  // Re-showing the same screen must not add a second step.
  await pg.evaluate(() => { window.BRYMEDetective.show('suspects'); });
  await pg.waitForTimeout(400);
  const twice = (await events(pg)).filter(e => e === 'detective_suspects').length;
  ok('a stage is counted exactly once', twice === 1, twice);

  ok('the funnel raises no page errors', errs.length === 0, errs);
  console.log(`\nfunnel: ${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
