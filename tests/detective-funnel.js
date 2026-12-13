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

  // The real path begins at the tap.
  await pg.locator('[data-dt=enter]').first().click();
  await pg.waitForTimeout(1600);
  ok('the briefing is recorded on the tap', (await events(pg)).includes('detective_briefing_start'),
     await events(pg));

  /* The briefing's Start button is the only door to the suspects, and it is
   * disabled until the eight-line script has finished - by design. So skip the
   * briefing (a real button a real player uses) and then press Start. */
  const skip = pg.locator('[data-dt=skip]');
  if (await skip.count()) { await skip.first().click(); await pg.waitForTimeout(600); }
  const start = pg.locator('[data-dt=start]');
  ok('the briefing ends in a Start control', (await start.count()) > 0);
  await start.first().click();
  await pg.waitForTimeout(700);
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
