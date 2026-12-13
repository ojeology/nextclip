const { chromium } = require('playwright');
const BASE='http://127.0.0.1:8899';
(async () => {
  const bank = await (await fetch(BASE+'/play/detective/vocab-bank.json')).json();
  const sets = await (await fetch(BASE+'/play/detective/connect-sets.json')).json();
  const caseData = await (await fetch(BASE+'/play/detective/case-001.json')).json();
  const b = await chromium.launch();
  const p = await (await b.newContext({viewport:{width:420,height:2600},deviceScaleFactor:1.5})).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,140)));
  await p.goto(BASE+'/play/detective/',{waitUntil:'networkidle'});
  await p.waitForTimeout(500); await p.evaluate(()=>localStorage.clear());
  await p.reload({waitUntil:'networkidle'}); await p.waitForTimeout(1000);
  await p.locator('[data-dt=enter]').first().click(); await p.waitForTimeout(900);
  await p.locator('[data-dt=skip]').first().click(); await p.waitForTimeout(250);
  await p.locator('[data-dt=start]').first().click(); await p.waitForTimeout(400);
  const key=r=>r.split('').sort().join('');
  async function interview(id){
    if (!(await p.locator(`[data-suspect=${id}]`).count())) return;
    await p.locator(`[data-suspect=${id}]`).first().click(); await p.waitForTimeout(430);
    if (await p.locator('.dt-tiles').count()){
      const tray=(await p.locator('.dt-tiles .dt-tile').allInnerTexts()).map(t=>t.trim().toLowerCase());
      const set=sets.find(s=>key(s.letters.join('').toLowerCase())===tray.sort().join(''));
      for(const w of (set?set.answers:[])){ await p.locator('.dt-input').fill(w); await p.locator('.dt-input').press('Enter'); await p.waitForTimeout(130); }
      const go=p.locator('.dt-overlay button',{hasText:/Continue/i}); if(await go.count()) await go.first().click();
      await p.waitForTimeout(400);
    }
    let n=0;
    while(n<10){ if(!(await p.locator('.dt-option').count()))break;
      const opts=await p.locator('.dt-option').allInnerTexts();
      const q=bank.find(x=>opts.every(o=>x.options.includes(o.trim())));
      const want=q?q.options[q.correct].trim():opts[0].trim();
      const i=opts.findIndex(o=>o.trim()===want);
      await p.locator('.dt-option').nth(i>=0?i:0).click(); await p.waitForTimeout(45); n++;
      const nx=p.locator('.dt-feedback .dt-btn'); if(await nx.count()){await nx.first().click();await p.waitForTimeout(50);}
    }
    await p.waitForTimeout(400);
    for(let i=0;i<8;i++){const q=p.locator('.dt-ask').first(); if(!(await q.count()))break;
      await q.click(); await p.waitForTimeout(1150);}
    const leave=p.locator('.dt-room-pad button',{hasText:/leave/i});
    if(await leave.count()) await leave.first().click(); await p.waitForTimeout(550);
  }
  const back=async()=>{const x=p.locator('button',{hasText:/Back to the suspects|Back to the case/i});
    if(await x.count()){await x.first().click(); await p.waitForTimeout(550);}};

  for (const id of ['wife','butler','sarah','son','daughter']) await interview(id);
  await p.locator('[data-step=lab]').click(); await p.waitForTimeout(600);
  for (let i=0;i<5;i++){ const o=p.locator('.dt-find-opt[data-right="1"]');
    if(!(await o.count()))break; await o.first().click(); await p.waitForTimeout(170);
    const nx=p.locator('.dt-find-next'); if(await nx.count()){await nx.first().click(); await p.waitForTimeout(280);} }
  const gc=p.locator('button',{hasText:/Weigh the statements/i});
  if(await gc.count()) await gc.first().click(); else {await back(); await p.locator('[data-step=compare]').click();}
  await p.waitForTimeout(650);
  for (const rule of (caseData.conflictRules||[])) {
    for(let g=0;g<20;g++){ const pk=await p.locator('.dt-cmp-card.is-picked').count(); if(!pk)break;
      await p.locator('.dt-cmp-card.is-picked').first().click(); await p.waitForTimeout(55); }
    let ok=true;
    for(const id of rule.compare){ const c=p.locator(`.dt-cmp-card[data-stmt="${id}"]`);
      if(!(await c.count())){ok=false;break;} await c.first().click(); await p.waitForTimeout(65); }
    if(!ok) continue;
    const chip=p.locator('.dt-cmp-class[data-class=contradiction]');
    if(await chip.count() && await chip.first().isEnabled()){ await chip.click(); await p.waitForTimeout(380); }
  }
  const chipsN=p.locator('.dt-cmp-narrow .dt-chip');
  if(await chipsN.count()>=3){ for(let i=0;i<3;i++){await chipsN.nth(i).click(); await p.waitForTimeout(70);} 
    const goN=p.locator('.dt-cmp-narrow button',{hasText:/These three/i});
    if(await goN.count() && await goN.first().isEnabled()){await goN.first().click(); await p.waitForTimeout(700);} }
  for (const id of ['wife','butler','sarah']) await interview(id);
  await p.locator('[data-step=lab]').click(); await p.waitForTimeout(600);
  for (let i=0;i<5;i++){ const o=p.locator('.dt-find-opt[data-right="1"]');
    if(!(await o.count()))break; await o.first().click(); await p.waitForTimeout(170);
    const nx=p.locator('.dt-find-next'); if(await nx.count()){await nx.first().click(); await p.waitForTimeout(280);} }
  const gc2=p.locator('button',{hasText:/Weigh the statements/i});
  if(await gc2.count()) await gc2.first().click(); else {await back(); await p.locator('[data-step=compare]').click();}
  await p.waitForTimeout(650);
  const r2=(caseData.conflictRules||[]).find(r=>r.compare.some(id=>/-2[ab]$/.test(id)));
  if(r2){ for(const id of r2.compare){const c=p.locator(`.dt-cmp-card[data-stmt="${id}"]`);
      if(await c.count()){await c.first().click(); await p.waitForTimeout(70);} }
    const chip2=p.locator('.dt-cmp-class[data-class=contradiction]');
    if(await chip2.count() && await chip2.first().isEnabled()){await chip2.click(); await p.waitForTimeout(380);} }
  await back();

  // THE ACCUSATION
  await p.locator('[data-step=accuse]').click(); await p.waitForTimeout(700);
  await p.screenshot({path:'/home/user/tour/38-accuse-faces.png', fullPage:false});
  console.log('portraits on accuse:', await p.evaluate(()=>
    [...document.querySelectorAll('[data-accuse] img')].filter(i=>i.complete&&i.naturalWidth>0).length));
  await p.locator('[data-accuse]').nth(1).click(); await p.waitForTimeout(500);
  console.log('after pick:', await p.evaluate(()=>(document.getElementById('dt-root').innerText||'').replace(/\s+/g,' ').slice(0,160)));
  // commit the accusation
  const go=p.locator('[data-accuse-go], button',{hasText:/ACCUSE THE/i}).first();
  if (await go.count()) { await go.click(); await p.waitForTimeout(1200); }
  const fin = await p.evaluate(()=>(document.getElementById('dt-root').innerText||'').replace(/\s+/g,' '));
  console.log('ENDING:', fin.slice(0,420));
  await p.screenshot({path:'/home/user/tour/39-ending.png', fullPage:true});
  const st = await p.evaluate(()=>{
    const S=window.BRYMEDetectiveState;
    return S ? {stage:S.state().stage, accusation:S.state().accusation} : 'no state';
  });
  console.log('state:', JSON.stringify(st));
  console.log('errors:', errs.slice(0,2));
  await b.close();
})();
