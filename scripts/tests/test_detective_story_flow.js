/* Browser regression for the real guided case: old save, 8/10 lab, 3 real
 * follow-up gates, 2 final accounts, automatic reveal and saved ending. */
const {chromium}=require('playwright');
const assert=require('assert');
const CASE=require('../../assets/detective/data/cases/case-001.json');
const GENERAL=require('../../assets/detective/data/general-vocab.json');
const base=process.env.BRYME_TEST_URL||'http://127.0.0.1:8801';
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'}), page=await ctx.newPage();
 const errors=[]; page.on('pageerror',e=>errors.push(e.message));
 const statements={};for(const sus of CASE.suspects)for(const q of sus.interviews.first)statements[q.id]={id:q.id,witness:sus.id,question:q.q,answer:q.a,round:1,source:'first'};
 const seed={caseId:'case-001',introSeen:true,stage:'suspects',suspectsActive:CASE.suspects.map(x=>x.id),statements,comparisons:[],contradictions:[],shortlist:[],labPassed:{}};
 await page.addInitScript(s=>{if(!localStorage.getItem('bryme-detective-case-001'))localStorage.setItem('bryme-detective-case-001',JSON.stringify(s));},seed);
 await page.goto(base+'/play/detective/legacy/#/suspects');
 await page.locator('[data-step="trial"]').click({timeout:20000});
 assert((await page.locator('[data-story-chapter="first"]').innerText()).includes('did not attack'));assert.equal(await page.locator('[data-story-chapter="second"]').count(),0);
 const paper=await page.evaluate(c=>window.BRYMETrial.buildPaper(c,window.BRYMEDetectiveState.state(),10).map((x,i)=>window.BRYMETrial.present(x,71+i*13)),CASE);
 assert.equal(paper.length,10);
 for(let i=0;i<10;i++){const q=paper[i]; const idx=i<8?q.correct:(q.correct+1)%q.options.length;await page.locator(`[data-trial-option="${idx}"]`).click();await page.locator('[data-trial-next]').click();}
 assert((await page.locator('.dt-trial-score').textContent()).includes('8 of 10'));
 assert(await page.evaluate(()=>window.BRYMEDetectiveState.state().trial.passed));
 await page.locator('[data-trial-pass]').click();
 async function compare(round){
   for(const [i,q] of CASE.storyFlow.evidenceGames[String(round)].entries()){
     if(i===0){await page.locator(`[data-evidence-option="${(q.correct+1)%q.options.length}"]`).click();assert.equal(await page.locator('[data-evidence-next]').count(),0);}
     await page.locator(`[data-evidence-option="${q.correct}"]`).click();await page.locator('[data-evidence-next]').click();
   }
   await page.locator('[data-evidence-finish]').click();
 }
 assert.equal(await page.evaluate(()=>window.BRYMEDetectiveState.storyPhase()),1.5);
 await compare(1);
 for(const id of ['wife','daughter']) {const card=page.locator(`[data-suspect="${id}"]`);assert(await card.isDisabled());assert(await card.locator('.dt-cleared-mark').isVisible());}
 for(const id of ['butler','sarah','son']) assert(await page.locator(`[data-suspect="${id}"]`).isEnabled());
 // Notes persist across reload without changing testimony. The board's Back
 // target stays correct even when an older save still says 'interview'.
 await page.evaluate(()=>{const st=window.BRYMEDetectiveState;st.state().stage='interview';st.save();});
 await page.locator('[data-step="notebook"]').click();
 await page.getByRole('button',{name:'Back',exact:true}).click();
 await page.locator('[data-step="notebook"]').click();
 const note=page.locator('.dt-nb-note').first();await note.fill('Check the time of the tray.');await page.reload();
 await page.waitForSelector('[data-step="notebook"]');await page.locator('[data-step="notebook"]').click();
 assert.equal(await page.locator('.dt-nb-note').first().inputValue(),'Check the time of the tray.');
 await page.getByRole('button',{name:'Back',exact:true}).click();
 async function vocab(id){
   const sus=CASE.suspects.find(s=>s.id===id);const bank=await page.evaluate(s=>window.BRYMEGate.buildCaseBank(s,2),sus); bank.push(...GENERAL);
   const label=await page.locator('.dt-gate-inner .dt-briefing-label').first().textContent();const count=Number(label.match(/Question 1 of (\d+)/i)[1]);
   for(let i=0;i<count;i++){const prompt=await (await page.locator('.dt-gate-inner .dt-gate-prompt').count()?page.locator('.dt-gate-inner .dt-gate-prompt'):page.locator('.dt-gate-inner .dt-gate-ask')).textContent();const q=bank.find(x=>(x.prompt.split('\n\n')[1]||x.prompt)===prompt);assert(q,prompt);const opts=page.locator('.dt-gate-inner .dt-option'),texts=await opts.allTextContents(),idx=texts.indexOf(q.options[q.correct]);assert(idx>=0);await opts.nth(idx).click();await page.locator('.dt-feedback button').click();}
 }
 for(const id of ['butler','sarah','son']){
   const person=CASE.suspects.find(x=>x.id===id);
   if(person.gate2==='connect') await page.evaluate(()=>{const f=window.BRYMEData.pickConnectLevel;window.BRYMEData.pickConnectLevel=function(){return f.apply(this,arguments).then(x=>(window.__level=x,x));};});
   await page.locator(`[data-suspect="${id}"]`).click();
   if(person.gate2==='vocab') await vocab(id); else {await page.locator('input[aria-label="Or type a word from these letters"]').waitFor();const answers=await page.evaluate(()=>window.__level.answers);for(const w of answers){const f=page.locator('input[aria-label="Or type a word from these letters"]');await f.fill(w);await f.press('Enter');}}
   await page.locator(`[data-room="${id}"]`).waitFor();
   // Observe the narration invocation; speech output itself is device-dependent.
   await page.evaluate(()=>{window.__spoken=[];window.BRYMEVoiceover.available=()=>true;window.BRYMEVoiceover.speakOnce=(text)=>{window.__spoken.push(text);return {stop(){}};};});
   for(const q of person.interviews.second){await page.locator(`[data-q="${q.id}"]`).click();await page.waitForFunction(id=>!!window.BRYMEDetectiveState.state().statements[id],q.id);assert((await page.evaluate(()=>window.__spoken)).includes(q.a));}
   if(id==='son'){await page.getByRole('button',{name:'Compare the evidence',exact:true}).click();assert((await page.locator('[data-story-chapter="second"]').innerText()).includes('visitor survived'));await compare(2);}
   else await page.getByRole('button',{name:'Back to the case',exact:true}).click();
 }
 assert.equal(await page.locator('.dt-suspect.is-cleared').count(),3);
 for(const id of ['wife','daughter','sarah'])assert(await page.locator(`[data-suspect="${id}"]`).isDisabled());
 await page.locator('[data-step="accuse"]').click();assert.equal(await page.locator('[data-final-person]').count(),2);assert.equal(await page.locator('[data-accuse]').count(),0);
 await page.locator('[data-final-reveal]').click();assert((await page.locator('[data-final-result]').innerText()).includes('apprehended'));
 await page.locator('[data-final-ending]').click();await page.locator('[data-end-skip]').click();
 assert((await page.locator('.dt-end-next').innerText()).includes('case map'));assert.equal(await page.locator('.dt-end-next a[href="/play/detective/map/"]').count(),1);assert.equal(await page.evaluate(()=>localStorage.getItem('bryme-detective-case-001-completed-v1')),'1');
 assert((await page.locator('[data-end-confession]').innerText()).includes('accounts'));
 assert.equal(await page.locator('[data-story-archive] [data-story-chapter]').count(),2);
 const reconstruction=await page.locator('[data-end-reconstruction]').innerText();for(const x of ['Marcus','ledger','survived','six years','conviction was overturned','sent to prison'])assert(reconstruction.includes(x),x);
 for(const img of ['[data-end-confession] img','[data-end-family] img']) { await page.locator(img).scrollIntoViewIfNeeded(); await page.waitForFunction(sel=>{const x=document.querySelector(sel);return x&&x.complete&&x.naturalWidth>0;},img); }
 const narration=await page.evaluate(c=>window.BRYMEEnding.buildScript(c,window.BRYMEDetectiveState.state(),'The butler',1).join(' '),CASE);
 for(const phrase of ['sent to prison','Thank you, Detective','Lagos Star']) assert(narration.includes(phrase));
 await page.getByRole('button',{name:'Read the notebook'}).click();
 await page.getByRole('button',{name:'Back',exact:true}).click();
 await page.locator('[data-end-skip]').waitFor();
 assert(await page.evaluate(()=>window.BRYMEDetectiveState.state().accusation.correct));
 await page.reload();await page.waitForSelector('[data-end-skip]');assert.deepStrictEqual(errors,[]);
 console.log('PASS guided story: 8/10 → compare → two cleared → three real follow-ups → compare → final two → revealed culprit → ending + saved notes');
 await ctx.close();
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
