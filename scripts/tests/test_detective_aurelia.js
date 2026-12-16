/* Complete the genuine Case 002 experience, with failure, retry, reload and
 * browser-local save isolation. No game engines or verdicts are stubbed. */
const {chromium}=require('playwright');const assert=require('assert');
const base=process.env.BRYME_TEST_URL||'http://127.0.0.1:8801';
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 const ctx=await browser.newContext({reducedMotion:'reduce',viewport:{width:390,height:844}}),page=await ctx.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const sentinel=JSON.stringify({caseId:'case-001',introSeen:true,accusation:{correct:true},notes:{important:'Do not erase'}});
 await page.addInitScript(x=>{if(!localStorage.getItem('bryme-detective-case-001'))localStorage.setItem('bryme-detective-case-001',x);localStorage.setItem('bryme.sound.v1',JSON.stringify({sound:false,music:false}));},sentinel);
 await page.goto(base+'/play/detective/case-002/');await page.locator('[data-start]').waitFor();
 const image=page.locator('.au-cover');await image.waitFor();assert(await image.evaluate(x=>x.complete&&x.naturalWidth>0));
 assert((await page.locator('.au-story').first().innerText()).includes('Lagos Star'));
 assert(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth<=2));
 await page.locator('[data-start]').click();
 for(let i=0;i<5;i++)await page.locator('[data-intro-next]').click();
 const bank=await page.evaluate(async()=>[...(await fetch('/assets/detective/data/general-vocab.json?v=3f4d3ac4ddf7').then(r=>r.json())).filter(q=>q.kind!=='case'),...BRYMEAurelia.caseQuestions,...await fetch('/assets/detective/data/clash-specials.json').then(r=>r.json())]);
 async function paper(correctCount){
  for(let i=0;i<5;i++){
   const text=await page.locator('.au-quiz .dt-gate-ask').textContent(),q=bank.find(x=>x.prompt===text);assert(q,'Unrecognised question: '+text);
   if(q.kind==='guess'){await page.getByLabel('Type your word guess').fill(i<correctCount?q.answer:'wrongword');await page.getByRole('button',{name:'Submit guess'}).click();}
   else{const choices=page.locator('.au-quiz .dt-option'),texts=await choices.allTextContents(),good=q.options[q.correct];let ix=texts.findIndex(x=>i<correctCount?x===good:x!==good);assert(ix>=0,text);await choices.nth(ix).click();}
   await page.locator('.au-quiz .dt-feedback button').click();
  }
 }
 const people=await page.evaluate(()=>BRYMEAurelia.people);
 async function interview(id,round){
  await page.locator(`[data-person="${id}"] [data-question-person]`).click();
  assert.equal(await page.evaluate(()=>document.documentElement.getAttribute("data-ad-hold")),"on");
  if((id==='emeka'&&round==='round1')||(id==='zainab'&&round==='round2')){
    await page.locator('.dt-node').first().waitFor();
    const level=await page.evaluate(async()=>{const s=JSON.parse(localStorage.getItem('bryme-detective-case-002-v1'));return (await fetch('/play/detective/connect-sets.json').then(r=>r.json())).find(x=>x.id===s.connectRecent.at(-1));});
    assert(level && level.answers.length);await page.getByRole('button',{name:'Hint',exact:true}).click();assert((await page.locator('.dt-gate-feedback').innerText()).includes('Hint:'));
    for(const word of level.answers){const input=page.getByLabel('Or type a word from these letters');await input.fill(word);await input.press('Enter');}
  }else if(id==='ada'&&round==='round1'){
    await paper(3);assert((await page.locator('.dt-refusal').innerText()).includes('I prefer not to speak'));
    await page.getByRole('button',{name:'Try a new set'}).click();await paper(4);
  }else await paper(5);
  await page.locator('.au-turn').first().waitFor();
  await page.evaluate(()=>{window.__caseSpeech=[];window.BRYMEVoiceover.available=()=>true;window.BRYMESound.prefs=()=>({sound:true});window.BRYMEVoiceover.speakOnce=t=>{window.__caseSpeech.push(t);return {stop(){}};};});
  for(const q of people.find(p=>p.id===id)[round]) {await page.locator(`[data-qid="${q[0]}"]`).click();assert((await page.evaluate(()=>window.__caseSpeech)).includes(q[2]));}
  assert((await page.locator('.au-audio').count())>0);
  await page.locator('[data-back-file]').click();
 }
 for(const id of ['ada','emeka','zainab','femi','teni'])await interview(id,'round1');
 const chapter1=await page.locator('[data-story-chapter="first"]').innerText();assert(chapter1.includes('medical bills')&&chapter1.includes('not evidence of theft'));assert.equal(await page.locator('[data-story-chapter="second"]').count(),0);
 await page.locator('[data-story-chapter="first"] .au-audio').click();assert((await page.evaluate(()=>window.__caseSpeech.at(-1))).includes('medical bills'));
 await page.locator('[data-lab]').click();await paper(4);await page.locator('[data-compare]').waitFor();
 async function comparison(phase){await page.locator('[data-compare]').click();for(const q of await page.evaluate(p=>BRYMEAurelia.comparisons[p],phase)){
  await page.locator(`[data-choice="${(q.correct+1)%q.opts.length}"]`).click();assert.equal(await page.locator('[data-compare-next]').count(),0);
  await page.locator(`[data-choice="${q.correct}"]`).click();await page.locator('[data-compare-next]').click();}}
 await comparison('compare1');assert.equal(await page.locator('.au-card.is-cleared').count(),2);
 await page.locator('[data-notebook]').click();await page.locator('.au-notes').first().fill('Check the badge and the wax.');await page.locator('[data-notebook-back]').click();await page.reload();
 await page.locator('[data-notebook]').click();assert.equal(await page.locator('.au-notes').first().inputValue(),'Check the badge and the wax.');await page.locator('[data-notebook-back]').click();
 for(const id of ['emeka','zainab','femi'])await interview(id,'round2');const chapter2=await page.locator('[data-story-chapter="second"]').innerText();assert(chapter2.includes('badge')&&chapter2.includes('independent evidence'));await comparison('compare2');assert.equal(await page.locator('.au-card.is-cleared').count(),3);
 await page.locator('[data-final]').click();assert((await page.locator('.au-story').first().innerText()).includes('badge'));
 await page.locator('[data-reveal]').click();assert((await page.locator('[data-end-story]').innerText()).includes('Zainab’s confession'));assert((await page.locator('[data-end-story]').innerText()).includes('Police recover the diamond'));
 assert.equal(await page.locator('[data-story-archive] [data-story-chapter]').count(),2);
 const conclusion=await page.locator('[data-end-story]').innerText();for(const fact of ['8:12','8:22','8:24','red seal','uncut recording','convicted','Emeka returns to work'])assert(conclusion.includes(fact),fact);
 assert.equal(await page.evaluate(()=>localStorage.getItem('bryme-detective-case-001')),sentinel);await page.reload();await page.getByText('The diamond comes home').waitFor();assert.equal(await page.evaluate(()=>localStorage.getItem('bryme-detective-case-001')),sentinel);
 assert.deepStrictEqual(errors,[]);console.log('PASS Case 002: real 3/5 failure, 4/5 retry, all interviews, lab, comparisons, final explanation, notes, reload and Blackwood save isolation');await ctx.close();
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
