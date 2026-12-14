/* Regression: a three-person contradiction must unlock repeat interviews,
 * even for an existing save with no laboratory pass or shortlist. */
const { chromium } = require('playwright');
const assert = require('assert');
const CASE = require('../../assets/detective/data/cases/case-001.json');
(async () => {
  const browser = await chromium.launch({headless:true, args:['--no-sandbox']});
  const page = await browser.newPage({reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror', e=>errors.push(e.message));
  const statements={};
  for (const sus of CASE.suspects) for (const q of sus.interviews.first)
    statements[q.id]={id:q.id,witness:sus.id,question:q.q,answer:q.a,round:1,source:'first'};
  const seed={caseId:'case-001', introSeen:true, stage:'suspects', suspectsActive:CASE.suspects.map(s=>s.id), statements, comparisons:[], contradictions:[], shortlist:[], labPassed:{}, trial:{passed:true,score:9}};
  await page.addInitScript(s=>{ if (!localStorage.getItem('bryme-detective-case-001')) localStorage.setItem('bryme-detective-case-001',JSON.stringify(s)); },seed);
  await page.goto('http://127.0.0.1:8801/play/detective/#/suspects');
  await page.locator('[data-step="compare"]').waitFor({timeout:20000});
  await page.locator('[data-step="compare"]').click();
  for (const id of ['wife-1a','butler-1a','sarah-1a']) await page.locator(`[data-stmt="${id}"]`).click();
  await page.locator('[data-class="contradiction"]').click();
  await page.locator('[data-question-again]').click();
  for (const id of ['wife','butler','sarah']) {
    const card=page.locator(`[data-suspect="${id}"]`);
    assert(await card.isEnabled(),`${id} should be available`);
    assert((await card.innerText()).includes('Ready to question again'));
  }
  assert(await page.locator('[data-suspect="son"]').isDisabled());
  // Stub only the mini-game result; the real unlock, router, room and saving run.
  await page.evaluate(()=>{window.BRYMEGate.mount=()=>Promise.resolve({passed:true});});
  await page.locator('[data-suspect="wife"]').click();
  await page.locator('[data-room="wife"]').waitFor();
  assert.equal(await page.locator('.dt-ask').count(),2,'both follow-up questions, including formerly circular one, are offered');
  await page.locator('[data-q="wife-2a"]').click();
  await page.waitForFunction(()=>!!window.BRYMEDetectiveState.state().statements['wife-2a']);
  assert((await page.evaluate(()=>Object.keys(window.BRYMEDetectiveState.state().statements))).includes('wife-1a'));
  // The state is stored, not just painted.
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('bryme-detective-case-001')));
  assert(saved.statements['wife-2a'] && saved.statements['wife-1a']);
  await page.reload();
  await page.waitForFunction(()=>window.BRYMEDetectiveState && window.BRYMEDetectiveState.state());
  assert(await page.evaluate(()=>!!window.BRYMEDetectiveState.state().statements['wife-2a']), 'follow-up survives reload');
  assert.deepEqual(errors,[]);
  console.log('PASS: existing save → trial-complete comparison → three-person contradiction → repeat interview → saved follow-up');
  await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
