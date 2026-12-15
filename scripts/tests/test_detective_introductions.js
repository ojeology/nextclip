/* All characters receive context and a matching opening statement before play.
 * Review is read-only, introductions resume, audio is optional. */
const {chromium}=require('playwright');const assert=require('assert');
const base=process.env.BRYME_TEST_URL||'http://127.0.0.1:8801';
const CASE=require('../../assets/detective/data/cases/case-001.json');
(async()=>{let b=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 let c=await b.newContext({viewport:{width:320,height:844},reducedMotion:'reduce'}),p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(base+'/play/detective/legacy/');await p.locator('[data-dt="enter"]').click();
 for(let i=0;i<2;i++)await p.locator('[data-otto-next]').click();
 await p.evaluate(()=>{window.__speech=[];BRYMESound.prefs=()=>({sound:true});BRYMEVoiceover.available=()=>true;BRYMEVoiceover.speakOnce=(text,opt)=>{window.__speech.push({text,options:opt});return {stop(){}}};});
 await p.locator('[data-otto-final]').click();
 for(const [i,person] of CASE.suspects.entries()){
  const profile=p.locator(`[data-meet-profile="${person.id}"]`);await profile.waitFor();const text=await profile.innerText();assert(text.length>180,person.id);assert((await p.locator('.dt-meet-words').innerText()).includes(person.interviews.first[0].a));
  assert(await p.evaluate(()=>{const a=document.querySelector('.dt-meet-profile'),b=document.querySelector('.dt-meet-scene');return !!(a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING)}));
  const spoken=await p.evaluate(()=>window.__speech.at(-1));assert.equal(spoken.text,text); // narrator comes first
  await p.evaluate(()=>{const call=window.__speech.at(-1);if(call.options.onDone)call.options.onDone();});
  assert.equal(await p.evaluate(()=>window.__speech.at(-1).text),person.interviews.first[0].a);
  assert(await p.locator('[data-meet-profile-audio]').isVisible());assert(await p.locator('[data-meet-again]').isVisible());assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  await p.locator('[data-meet-next]').click();
 }
 await p.locator('[data-suspect="wife"]').waitFor();
 // Returning to the profiles must not issue another interview unlock or reset notes.
 await p.evaluate(()=>{BRYMEDetectiveState.state().notes={wife:'keep this note'};BRYMEDetectiveState.state().unlockedInterview=null;BRYMEDetectiveState.save();});
 await p.locator('[data-review-household]').click();await p.locator('[data-meet-profile="wife"]').waitFor();await p.locator('[data-meet-back]').click();await p.locator('[data-suspect="wife"]').waitFor();
 assert.equal(await p.evaluate(()=>BRYMEDetectiveState.state().notes.wife),'keep this note');assert.equal(await p.evaluate(()=>BRYMEDetectiveState.state().unlockedInterview),null);
 await c.close();
 c=await b.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(()=>localStorage.setItem('bryme-detective-case-001-completed-v1','1'));
 await p.goto(base+'/play/detective/case-002/');await p.locator('[data-start]').click();
 const people=await p.evaluate(()=>BRYMEAurelia.people);
 for(let i=0;i<people.length;i++){
  const person=people[i],card=p.locator(`[data-intro-person="${person.id}"]`);await card.waitFor();assert((await card.locator('[data-intro-background]').innerText()).length>180);assert((await card.locator('[data-intro-statement]').innerText()).includes(person.introduction[2]));
  assert(await p.evaluate(()=>{let a=document.querySelector('[data-intro-background]'),b=document.querySelector('[data-intro-statement]');return !!(a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING)}));assert.equal(await card.locator('.au-audio').count(),2);assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  if(i===2){await p.reload();await p.locator(`[data-intro-person="${person.id}"]`).waitFor();await p.locator('[data-intro-prev]').click();await p.locator('[data-intro-person="emeka"]').waitFor();await p.locator('[data-intro-next]').click();}
  await p.locator('[data-intro-next]').click();
 }
 await p.getByText('The gallery file').waitFor();await p.evaluate(()=>{let s=JSON.parse(localStorage.getItem('bryme-detective-case-002-v1'));s.notes.ada='preserve';localStorage.setItem('bryme-detective-case-002-v1',JSON.stringify(s));});await p.reload();
 await p.locator('[data-review-witnesses]').click();await p.locator('[data-intro-person="ada"]').waitFor();await p.locator('[data-intro-back]').click();await p.getByText('The gallery file').waitFor();assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('bryme-detective-case-002-v1')).notes.ada),'preserve');
 await p.setViewportSize({width:1440,height:900});await p.locator('[data-review-witnesses]').click();assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 // Completed players can review without starting over or losing their case notes.
 await p.evaluate(()=>{let s=JSON.parse(localStorage.getItem('bryme-detective-case-002-v1'));s.phase='ending';localStorage.setItem('bryme-detective-case-002-v1',JSON.stringify(s));});await p.reload();await p.locator('[data-review-witnesses]').click();await p.locator('[data-intro-person="ada"]').waitFor();await p.locator('[data-intro-back]').click();await p.getByText('The diamond comes home').waitFor();assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('bryme-detective-case-002-v1')).notes.ada),'preserve');
 await p.goto(base+'/play/detective/legacy/');await p.evaluate(()=>{let s=JSON.parse(localStorage.getItem('bryme-detective-case-001')||'{}');s.caseId='case-001';s.introSeen=true;s.accusation={correct:true};s.stage='ending';s.notes={wife:'completed note'};localStorage.setItem('bryme-detective-case-001',JSON.stringify(s));});await p.reload();await p.locator('[data-end-skip]').click();await p.locator('[data-end-review-household]').click();await p.locator('[data-meet-profile="wife"]').waitFor();await p.locator('[data-meet-back]').click();await p.locator('[data-end-skip]').waitFor();assert.equal(await p.evaluate(()=>BRYMEDetectiveState.state().notes.wife),'completed note');
 assert.deepStrictEqual(errors,[]);await c.close();console.log('PASS introductions: all ten profiles, statement ordering, speech, resume, replay without save changes, mobile/desktop');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
