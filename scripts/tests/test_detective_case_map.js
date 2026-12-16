/* Case ordering, legacy migration, intentional replay and browser speech fallback. */
const {chromium}=require('playwright');const assert=require('assert');
const base=process.env.BRYME_TEST_URL||'http://127.0.0.1:8801';
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'}),p=await ctx.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto(base+'/play/detective/map/');assert((await p.locator('[data-case="2"]').innerText()).toLowerCase().includes('finish case 001'));assert.equal(await p.locator('[data-case="2"] a').count(),0);assert.equal(await p.locator('[data-case="3"] a').count(),0);assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 await p.goto(base+'/play/detective/case-002/');await p.getByText('The next case awaits').waitFor();assert.equal(await p.locator('[data-start]').count(),0);
 // Existing Blackwood-complete save migrates before any replay; the other case survives intact.
 await p.evaluate(()=>localStorage.setItem('bryme-detective-case-001',JSON.stringify({caseId:'case-001',introSeen:true,accusation:{correct:true},notes:{test:'old notes'}})));
 await p.goto(base+'/play/detective/map/');assert((await p.locator('[data-case="2"]').innerText()).toLowerCase().includes('unlocked'));assert.equal(await p.evaluate(()=>localStorage.getItem('bryme-detective-case-001-completed-v1')),'1');
 const original=await p.evaluate(()=>localStorage.getItem('bryme-detective-case-001'));assert.equal(await p.locator('[data-case="1"] a').first().getAttribute('href'),'/play/detective/');assert.equal(await p.getByRole('button',{name:'Play Case 001 again'}).count(),0);assert.equal(await p.evaluate(()=>localStorage.getItem('bryme-detective-case-001')),original);
 // Completing the new saga unlocks case 002 even without an old save.
 await p.evaluate(()=>{localStorage.clear();localStorage.setItem('bryme-blackwood-saga-v1',JSON.stringify({version:1,level:5,phase:'ending',completed:{1:true,2:true,3:true,4:true,5:true},answers:{},notes:{}}));});await p.goto(base+'/play/detective/map/');assert((await p.locator('[data-case="2"]').innerText()).toLowerCase().includes('unlocked'));assert.equal(await p.evaluate(()=>localStorage.getItem('bryme-detective-case-001-completed-v1')),'1');
 await p.goto(base+'/play/detective/case-002/');await p.locator('[data-start]').waitFor();await p.locator('[data-start]').click();await p.reload();await p.locator('[data-intro-person="ada"]').waitFor();for(let i=0;i<5;i++)await p.locator('[data-intro-next]').click();await p.getByText('The gallery file').waitFor();
 // Muting applies even to the shared voiceover. Captions remain available on devices without speech.
 const speech=await p.evaluate(async()=>{let spoke=0;window.BRYMESound.prefs=()=>({sound:false});Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{cancel(){},speak(){spoke++},getVoices(){return []}}});window.SpeechSynthesisUtterance=function(){};let caption='';await new Promise(resolve=>BRYMEVoiceover.speak(['caption'],{onLine:(_,s)=>caption=s,onDone:resolve}));return {spoke,caption};});assert.deepStrictEqual(speech,{spoke:0,caption:'caption'});
 // Legacy completed Case 002 is independently accepted, even without a Blackwood save.
 await p.evaluate(()=>{localStorage.clear();localStorage.setItem('bryme-detective-case-002-v1',JSON.stringify({version:1,phase:'ending',answers:{},unlock:{},notes:{keep:'case two'}}));});
 await p.goto(base+'/play/detective/map/');assert((await p.locator('[data-case="2"]').innerText()).toLowerCase().includes('completed'));assert.equal(await p.evaluate(()=>localStorage.getItem('bryme-detective-case-002-completed-v1')),'1');
 p.once('dialog',d=>d.accept());await p.getByRole('button',{name:'Play Case 002 again'}).click();await p.waitForURL('**/case-002/');await p.locator('[data-start]').waitFor();await p.reload();await p.locator('[data-start]').waitFor();
 await p.goto(base+'/play/detective/map/');assert((await p.locator('[data-case="2"]').innerText()).toLowerCase().includes('completed'));
 // Legacy in-progress Case 002 retains its notes and access.
 await p.evaluate(()=>{localStorage.clear();localStorage.setItem('bryme-detective-case-002-v1',JSON.stringify({version:1,phase:'first',answers:{},unlock:{},notes:{ada:'keep me'}}));});
 await p.goto(base+'/play/detective/case-002/');await p.getByText('The gallery file').waitFor();assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('bryme-detective-case-002-v1')).notes.ada),'keep me');
 await p.setViewportSize({width:1440,height:900});await p.goto(base+'/play/detective/map/');assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepStrictEqual(errs,[]);await ctx.close();console.log('PASS map: lock/direct link, old saves, two independent completion migrations, replay confirmation and persistence, mute fallback, mobile/desktop');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
