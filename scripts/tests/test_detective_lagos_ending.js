/* The Lagos ending plays every visible paragraph automatically when speech is
 * allowed. The real voiceover queues utterances; only the platform synth is
 * simulated so playback, cancellation, disabled sound and navigation are tested. */
const {chromium}=require('playwright');const assert=require('assert');
const base=process.env.BRYME_TEST_URL||'http://127.0.0.1:8801';
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 const ctx=await browser.newContext({viewport:{width:320,height:844},reducedMotion:'reduce'}),p=await ctx.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(()=>{
  localStorage.setItem('bryme-detective-case-001-completed-v1','1');
  if(!localStorage.getItem('bryme-detective-case-002-v1'))localStorage.setItem('bryme-detective-case-002-v1',JSON.stringify({version:1,phase:'final',answers:{},unlock:{},notes:{ada:'do not erase'}}));
  if(!localStorage.getItem('bryme.sound.v1'))localStorage.setItem('bryme.sound.v1',JSON.stringify({sound:true,music:false}));
  window.__utterances=[];window.__cancels=0;
  Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{getVoices:()=>[{name:'test',lang:'en-GB'}],addEventListener(){},cancel(){window.__cancels++},speak(u){window.__utterances.push(u)}}});
  Object.defineProperty(window,'SpeechSynthesisUtterance',{configurable:true,value:function(text){this.text=text}});
 });
 await p.goto(base+'/play/detective/case-002/');await p.locator('[data-final]').click();assert.equal(await p.evaluate(()=>window.__utterances.length),0);
 await p.locator('[data-reveal]').click();await p.waitForFunction(()=>window.__utterances.length===1);
 const lines=await p.locator('[data-end-story] .au-end-line').allTextContents();assert(lines.length>=8);assert.equal(await p.evaluate(()=>window.__utterances[0].text),lines[0]);assert((await p.locator('.au-end-status').innerText()).includes('starting'));
 assert.equal(await p.locator('.au-end-line.is-narrating').count(),1);assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 for(let i=0;i<lines.length;i++){
  await p.waitForFunction(n=>window.__utterances.length===n,i+1);
  const spoken=await p.evaluate(i=>window.__utterances[i].text,i);assert.equal(spoken,lines[i].replace(/^“|”$/g,''));
  await p.evaluate(i=>window.__utterances[i].onend(),i);
 }
 assert((await p.locator('.au-end-status').innerText()).includes('finished'));assert.equal(await p.locator('.au-end-line.is-narrating').count(),0);
 const before=await p.evaluate(()=>window.__utterances.length);await p.locator('[data-end-replay]').click();await p.waitForFunction(n=>window.__utterances.length===n,before+1);assert.equal(await p.evaluate(()=>window.__utterances.at(-1).text),lines[0]);
 await p.locator('[data-end-stop]').click();assert((await p.locator('.au-end-status').innerText()).includes('stopped'));await p.evaluate(()=>window.__utterances.at(-1).onend());assert.equal(await p.evaluate(()=>window.__utterances.length),before+1);assert.equal(await p.locator('.au-end-line.is-narrating').count(),0);
 // Per-part playback cancels the automatic queue instead of overlapping it.
 await p.locator('[data-end-replay]').click();const prev=await p.evaluate(()=>window.__utterances.length);await p.locator('[data-end-story] .au-audio').first().click();assert.equal(await p.evaluate(()=>window.__utterances.length),prev+1);assert((await p.locator('.au-end-status').innerText()).includes('stopped'));
 const assets=p.locator('.au-end-image');assert.equal(await assets.count(),2);for(let i=0;i<2;i++){await assets.nth(i).scrollIntoViewIfNeeded();assert(await assets.nth(i).evaluate(x=>x.complete&&x.naturalWidth>0));}
 assert.equal(await p.locator('.au-end-art-credit').count(),2);assert.equal(await p.locator('[data-story-archive] [data-story-chapter]').count(),2);
 await p.locator('[data-notebook]').click();assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('bryme-detective-case-002-v1')).notes.ada),'do not erase');await p.locator('[data-notebook-back]').click();await p.getByText('The diamond comes home').waitFor();
 // Muted browsers retain a fully readable ending and a clear replay prompt.
 await p.evaluate(()=>BRYMESound.setSound(false));await p.reload();await p.getByText('The diamond comes home').waitFor();assert.equal(await p.evaluate(()=>window.__utterances.length),0);assert((await p.locator('.au-end-status').innerText()).includes('Sound is off'));assert((await p.locator('[data-end-story]').innerText()).includes('Police recover the diamond'));
 await p.setViewportSize({width:1440,height:900});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepStrictEqual(errors,[]);await ctx.close();
 const unavailable=await browser.newContext({viewport:{width:390,height:844}}),fallback=await unavailable.newPage();
 await fallback.addInitScript(()=>{localStorage.setItem('bryme-detective-case-002-v1',JSON.stringify({version:1,phase:'ending',answers:{},unlock:{},notes:{}}));Object.defineProperty(window,'SpeechSynthesisUtterance',{configurable:true,value:undefined});});
 await fallback.goto(base+'/play/detective/case-002/');await fallback.getByText('The diamond comes home').waitFor();assert((await fallback.locator('.au-end-status').innerText()).includes('unavailable'));await fallback.locator('[data-end-replay]').click();assert((await fallback.locator('[data-end-story]').innerText()).includes('Police recover the diamond'));await unavailable.close();
 console.log('PASS Lagos ending: automatic complete narration, accurate captions, replay, stop, no overlap, illustrations, mute, notes and responsive layout');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
