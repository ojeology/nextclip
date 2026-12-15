/* Drive a real follow-up challenge, including a failed attempt and successful
 * retry. Nothing is stubbed: the quiz, router and saved room are
 * the production engines. Run against a built site on BRYME_TEST_URL. */
const { chromium } = require('playwright');
const assert = require('assert');
const CASE = require('../../assets/detective/data/cases/case-001.json');
const GENERAL = require('../../assets/detective/data/general-vocab.json');
const base = process.env.BRYME_TEST_URL || 'http://127.0.0.1:8801';
(async () => {
  const browser = await chromium.launch({headless:true, args:['--no-sandbox']});
  try {
    const context = await browser.newContext({reducedMotion:'reduce', viewport:{width:390,height:844}});
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const statements={};
    for (const sus of CASE.suspects) for (const q of sus.interviews.first)
      statements[q.id]={id:q.id,witness:sus.id,question:q.q,answer:q.a,round:1,source:'first'};
    const seed={caseId:'case-001',introSeen:true,stage:'suspects',suspectsActive:CASE.suspects.map(s=>s.id),statements,comparisons:[],contradictions:[],shortlist:[],labPassed:{},trial:{passed:true,score:9}};
    await page.addInitScript(s=>{if(!localStorage.getItem('bryme-detective-case-001')) localStorage.setItem('bryme-detective-case-001',JSON.stringify(s));},seed);
    await page.goto(base+'/play/detective/legacy/#/suspects', {waitUntil:'domcontentloaded'});
    const card=page.locator('[data-suspect="butler"]');
    assert((await card.innerText()).includes('Ready to question again'));
    await card.click();
    const bank = await page.evaluate(s => window.BRYMEGate.buildCaseBank(s,2), CASE.suspects.find(s=>s.id==='butler')); bank.push(...GENERAL);
    async function playAttempt(correctCount) {
      const label = await page.locator('.dt-gate-inner .dt-briefing-label').first().textContent();
      const match=label.match(/Question\s+1\s+of\s+(\d+)/); assert(match, 'Unexpected quiz label: '+JSON.stringify(label)); const count=Number(match[1]);
      for(let i=0;i<count;i++) {
        const prompt=await (await page.locator('.dt-gate-inner .dt-gate-prompt').count()?page.locator('.dt-gate-inner .dt-gate-prompt'):page.locator('.dt-gate-inner .dt-gate-ask')).textContent();
        const q=bank.find(x=>(x.prompt.split('\n\n')[1]||x.prompt)===prompt);
        assert(q,`Question not in case bank: ${prompt}`);
        const answer=q.options[q.correct];
        const options=page.locator('.dt-gate-inner .dt-option');
        const texts=await options.allTextContents();
        const index=texts.findIndex(x=>i<correctCount ? x===answer : x!==answer);
        assert(index>=0,`Could not find ${i<correctCount?'right':'wrong'} option`);
        await options.nth(index).click();
        await page.locator('.dt-feedback button').click();
      }
    }
    await playAttempt(0);
    assert((await page.locator('.dt-refusal').innerText()).includes('I prefer not to speak'));
    await page.getByRole('button',{name:'Try a new set'}).click();
    await playAttempt(8);
    await page.locator('[data-room="butler"]').waitFor({timeout:8000});
    await page.locator('[data-q="butler-2a"]').click();
    await page.waitForFunction(()=>!!window.BRYMEDetectiveState.state().statements['butler-2a'],null,{timeout:10000});
    await page.reload();
    await page.waitForFunction(()=>window.BRYMEDetectiveState && window.BRYMEDetectiveState.state());
    assert(await page.evaluate(()=>!!window.BRYMEDetectiveState.state().statements['butler-2a']));
    assert.deepStrictEqual(errors,[]);
    console.log('PASS: real failed quiz → retry → pass → second interview → saved statement after reload');
    await context.close();

    // A different real follow-up gate uses Word Connect. Observe the randomly
    // chosen level only to supply answers; never replace the mechanic or verdict.
    const c2=await browser.newContext({reducedMotion:'reduce',viewport:{width:390,height:844}});
    const p2=await c2.newPage();
    await p2.addInitScript(s=>localStorage.setItem('bryme-detective-case-001',JSON.stringify(s)),seed);
    await p2.goto(base+'/play/detective/legacy/#/suspects',{waitUntil:'domcontentloaded'});
    await p2.evaluate(()=>{const original=window.BRYMEData.pickConnectLevel;window.BRYMEData.pickConnectLevel=function(){return original.apply(this,arguments).then(x=>(window.__level=x,x));};});
    await p2.locator('[data-suspect="sarah"]').click();
    await p2.locator('input[aria-label="Or type a word from these letters"]').waitFor();
    const answers=await p2.evaluate(()=>window.__level.answers);
    for(const word of answers) {
      const field=p2.locator('input[aria-label="Or type a word from these letters"]');
      await field.fill(word);
      await field.press('Enter');
    }
    await p2.locator('[data-room="sarah"]').waitFor({timeout:10000});
    await p2.locator('[data-q="sarah-2a"]').click();
    await p2.waitForFunction(()=>!!window.BRYMEDetectiveState.state().statements['sarah-2a'],null,{timeout:10000});
    console.log('PASS: real Word Connect follow-up → interview → saved statement');
    await c2.close();
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
