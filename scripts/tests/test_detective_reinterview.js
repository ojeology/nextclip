/* Existing saves keep their statements and enter the new guided second round. */
const {chromium}=require('playwright');
const assert=require('assert');
const CASE=require('../../assets/detective/data/cases/case-001.json');
const base=process.env.BRYME_TEST_URL||'http://127.0.0.1:8801';
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 const page=await browser.newPage({reducedMotion:'reduce'});const statements={};
 for(const sus of CASE.suspects)for(const q of sus.interviews.first)statements[q.id]={id:q.id,witness:sus.id,question:q.q,answer:q.a,round:1,source:'first'};
 const seed={caseId:'case-001',introSeen:true,stage:'suspects',suspectsActive:CASE.suspects.map(s=>s.id),statements,comparisons:[{ruleId:'otto_left'}],contradictions:['otto_left'],shortlist:['wife','butler'],labPassed:{},trial:{passed:true,score:9}};
 await page.addInitScript(s=>{if(!localStorage.getItem('bryme-detective-case-001'))localStorage.setItem('bryme-detective-case-001',JSON.stringify(s));},seed);
 await page.goto(base+'/play/detective/legacy/#/suspects');await page.locator('[data-suspect="butler"]').waitFor();
 for(const id of ['wife','daughter'])assert(await page.locator(`[data-suspect="${id}"]`).isDisabled());
 for(const id of ['butler','sarah','son'])assert(await page.locator(`[data-suspect="${id}"]`).isEnabled());
 assert(await page.evaluate(()=>!!window.BRYMEDetectiveState.state().statements['wife-1a']));
 assert.equal(await page.evaluate(()=>window.BRYMEDetectiveState.canEnter('gate',{suspectId:'wife'})),false);
 await page.reload();await page.locator('[data-suspect="butler"]').waitFor();assert(await page.evaluate(()=>!!window.BRYMEDetectiveState.state().statements['wife-1a']));
 // A pre-update case that already finished all follow-ups must not regress.
 const doneStatements={...statements};for(const sus of CASE.suspects.filter(x=>['butler','sarah','son'].includes(x.id)))for(const q of sus.interviews.second)doneStatements[q.id]={id:q.id,witness:sus.id,question:q.q,answer:q.a,round:2,source:'second'};
 const oldFinal={...seed,statements:doneStatements};const finalPage=await browser.newPage({reducedMotion:'reduce'});await finalPage.addInitScript(s=>localStorage.setItem('bryme-detective-case-001',JSON.stringify(s)),oldFinal);await finalPage.goto(base+'/play/detective/legacy/#/suspects');await finalPage.locator('[data-step="accuse"]').waitFor();assert.equal(await finalPage.evaluate(()=>window.BRYMEDetectiveState.storyPhase()),3);await finalPage.close();
 // Completed old saves still reopen on the enhanced ending with no data loss.
 const oldComplete={...oldFinal,stage:'ending',accusation:{correct:true,suspectId:'butler'}};const end=await browser.newPage({reducedMotion:'reduce'});await end.addInitScript(s=>localStorage.setItem('bryme-detective-case-001',JSON.stringify(s)),oldComplete);await end.goto(base+'/play/detective/legacy/');await end.locator('[data-end-confession]').waitFor();assert(await end.locator('[data-end-family]').count());assert(await end.evaluate(()=>!!window.BRYMEDetectiveState.state().statements['wife-1a']));await end.close();
 console.log('PASS old-save migration: in-progress, final-two and completed cases retain their progress');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
