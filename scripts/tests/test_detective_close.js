/* Closing a real interview gate returns to the board without losing progress. */
const {chromium}=require('playwright');
const assert=require('assert');
const base=process.env.BRYME_TEST_URL||'http://127.0.0.1:8801';
(async()=>{const b=await chromium.launch({headless:true,args:['--no-sandbox']});try{
for(const width of [320,390,1440]){const c=await b.newContext({viewport:{width,height:700},reducedMotion:'reduce'});const p=await c.newPage();
await p.addInitScript(()=>localStorage.setItem('bryme-detective-case-001',JSON.stringify({caseId:'case-001',introSeen:true,stage:'suspects',suspectsActive:['wife','butler','sarah','son','daughter'],statements:{},comparisons:[],contradictions:[],shortlist:[],labPassed:{}})));
await p.goto(base+'/play/detective/legacy/#/suspects'); await p.locator('[data-suspect="wife"]').click();
const dialog=p.locator('.dt-overlay'); await dialog.waitFor(); const close=dialog.locator('[data-dt="gate-close"]');
await dialog.evaluate(el=>{el.scrollTop=el.scrollHeight;}); await p.waitForTimeout(100);
assert(await close.evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=0 && r.bottom<=innerHeight;}),'Close must stay visible while scrolling');
await close.click({timeout:5000}); await dialog.waitFor({state:'detached'});assert(await p.locator('[data-suspect="wife"]').isVisible());
assert(await p.evaluate(()=>JSON.parse(localStorage.getItem('bryme-detective-case-001')).introSeen));console.log('PASS close at '+width);await c.close();}
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1});
