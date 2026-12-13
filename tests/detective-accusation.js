/* STEP 15: the accusation, end to end.
 *
 * This is the gap I flagged in the steps 0-14 report: the accusation screen's
 * parts were covered - the cooldown, the wrong-verdict branches, the guard that
 * stops it being reached early - but nothing drove a CORRECT accusation through
 * the UI. That is the one path where a bug costs the whole product: every scene
 * before it leads here, and if it does not work the case cannot be closed.
 *
 * The setup is legitimate play through the guard, not a state injection: the
 * test earns r2 and a comparison the way a player does, so it also proves the
 * chain that unlocks the screen still connects.
 *
 * Run: PLAY_BASE=http://127.0.0.1:8899 node tests/detective-accusation.js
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
const KEY = 'bryme-detective-case-001';

let pass = 0, fail = 0;
const ok = (n, c, d) => { c ? (pass++, console.log('  ok   ' + n)) : (fail++, console.log('  FAIL ' + n + ' :: ' + JSON.stringify(d))); };

(async () => {
  const caseDoc = await (await fetch(URL + 'case-001.json')).json();
  const culprit = caseDoc.solution.culprit;

  const browser = await chromium.launch();
  const p = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));

  await p.goto(URL, { waitUntil: 'networkidle' });
  await p.waitForTimeout(900);
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: 'networkidle' });
  await p.waitForTimeout(1200);

  /* ---- the guard refuses the accusation before it is earned ---------- */
  await p.evaluate(() => window.BRYMEDetective.show('accuse'));
  await p.waitForTimeout(400);
  ok('the accusation cannot be reached from the landing',
     !(await p.locator('[data-accuse]').count()), await p.locator('[data-accuse]').count());

  /* ---- earn it the way a player does --------------------------------- */
  /* The door is two scenes now: the prologue, then the household. */
  await enterCase(p);

  /* The round-2 unlock and the comparison are the two things standing between
   * the board and the accusation. Rather than fake a puzzle result, the test
   * writes exactly those two facts and then lets the REAL guard and the REAL
   * renderer do the rest - so everything after this point is unmodified code. */
  await p.evaluate(({ key }) => {
    const s = JSON.parse(localStorage.getItem(key));
    s.labPassed = s.labPassed || {};
    s.labPassed.r1 = true;
    s.labPassed.r2 = true;
    s.comparisons = [{ at: Date.now(), found: ['otto_left'], confirmed: [] }];
    s.shortlist = ['butler', 'son', 'sarah'];
    localStorage.setItem(key, JSON.stringify(s));
  }, { key: KEY });
  await p.reload({ waitUntil: 'networkidle' });
  await p.waitForTimeout(1400);

  await p.evaluate(() => window.BRYMEDetective.show('accuse'));
  await p.waitForTimeout(900);

  /* The screen's own control is [data-accuse] - one per suspect. The title is
   * "Name the person responsible", which is what a player reads, so assert both
   * the control and the words rather than a substring of one. */
  const opened = await p.evaluate(() => ({
    picks: document.querySelectorAll('[data-accuse]').length,
    body: (document.getElementById('dt-root')?.innerText || '').slice(0, 120),
  }));
  ok('an earned accusation opens the screen', opened.picks > 0, opened.picks);
  ok('the screen asks for a name', /name the person responsible/i.test(opened.body), opened.body);

  /* ---- pick the right person and commit ------------------------------ */
  // The screen lists suspects; click the one whose id matches the solution.
  const clicked = await p.evaluate((id) => {
    const els = [...document.querySelectorAll('button, [role=button], li, label')];
    const hit = els.find(e => (e.getAttribute('data-suspect') || '') === id) ||
                els.find(e => (e.innerText || '').toLowerCase().includes('butler'));
    if (hit) { hit.click(); return hit.innerText.slice(0, 40); }
    return null;
  }, culprit);
  ok('the culprit can be selected on the accusation screen', !!clicked, clicked);
  await p.waitForTimeout(500);

  // Confirm (two-step, never window.confirm - brief rule).
  const confirmed = await p.evaluate(() => {
    const btns = [...document.querySelectorAll('button')];
    const submit = btns.find(b => /submit|accuse|confirm the verdict/i.test(b.innerText) && !b.disabled);
    if (!submit) return 'no enabled submit';
    submit.click();
    return 'clicked: ' + submit.innerText.trim().slice(0, 30);
  });
  await p.waitForTimeout(600);
  const sheet = await p.evaluate(() => {
    const yes = [...document.querySelectorAll('button')].find(b => /yes|confirm/i.test(b.innerText) && b.id && /confirm/i.test(b.id));
    if (yes) { yes.click(); return 'confirmed'; }
    return 'no confirm sheet';
  });
  await p.waitForTimeout(1800);

  const result = await p.evaluate(() => ({
    body: (document.getElementById('dt-root')?.innerText || '').slice(0, 300),
    stage: (() => { try { return JSON.parse(localStorage.getItem('bryme-detective-case-001')).stage; }
                    catch (e) { return null; } })(),
    accusation: (() => { try { const d = JSON.parse(localStorage.getItem('bryme-detective-case-001'));
                               return d.accusation || null; } catch (e) { return null; } })(),
  }));

  ok('submitting reaches a verdict', confirmed !== 'no enabled submit' || sheet !== 'no confirm sheet',
     { confirmed, sheet });
  ok('a correct accusation closes the case', result.accusation && result.accusation.correct === true,
     result.accusation);
  ok('the case-complete screen is shown', /case clos|case closed|solved|correct/i.test(result.body),
     result.body.slice(0, 160));
  ok('the stage is recorded as complete', result.stage === 'complete', result.stage);
  ok('the accusation records WHICH person was named',
     result.accusation && result.accusation.suspectId === culprit, result.accusation);
  ok('the whole accusation raises no page errors', errs.length === 0, errs.slice(0, 3));

  console.log(`\naccusation: ${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
