const { chromium } = require('playwright');
const BASE='http://127.0.0.1:8899';
(async () => {
  const bank = await (await fetch(BASE+'/play/detective/vocab-bank.json')).json();
  const sets = await (await fetch(BASE+'/play/detective/connect-sets.json')).json();
  const caseData = await (await fetch(BASE+'/play/detective/case-001.json')).json();
  const b = await chromium.launch();
  // TALL viewport so nothing hides under the sticky bar
  const p = await (await b.newContext({viewport:{width:420,height:2600}})).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,140)));
  const step=s=>console.log('· '+s);
  await p.goto(BASE+'/play/detective/',{waitUntil:'networkidle'});
  await p.waitForTimeout(500); await p.evaluate(()=>localStorage.clear());
  await p.reload({waitUntil:'networkidle'}); await p.waitForTimeout(1000);
  await p.locator('[data-dt=enter]').first().click(); await p.waitForTimeout(900);
  await p.locator('[data-dt=skip]').first().click(); await p.waitForTimeout(250);
  await p.locator('[data-dt=start]').first().click(); await p.waitForTimeout(400);
  const key=r=>r.split('').sort().join('');

  async function interview(id){
    const card=p.locator(`[data-suspect=${id}]`);
    if (!(await card.count())) return false;
    await card.first().click(); await p.waitForTimeout(450);
    if (await p.locator('.dt-tiles').count()){
      const tray=(await p.locator('.dt-tiles .dt-tile').allInnerTexts()).map(t=>t.trim().toLowerCase());
      const set=sets.find(s=>key(s.letters.join('').toLowerCase())===tray.sort().join(''));
      for(const w of (set?set.answers:[])){ await p.locator('.dt-input').fill(w); await p.locator('.dt-input').press('Enter'); await p.waitForTimeout(140); }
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
      await q.click(); await p.waitForTimeout(1200);}
    const leave=p.locator('.dt-room-pad button',{hasText:/leave/i});
    if(await leave.count()) await leave.first().click(); await p.waitForTimeout(600);
    return true;
  }
  const back=async()=>{ const x=p.locator('button',{hasText:/Back to the suspects|Back to the case/i});
    if(await x.count()) { await x.first().click(); await p.waitForTimeout(600); } };

  for (const id of ['wife','butler','sarah','son','daughter']) await interview(id);
  step('five interviews');

  await p.locator('[data-step=lab]').click(); await p.waitForTimeout(600);
  for (let i=0;i<5;i++){
    const opt=p.locator('.dt-find-opt[data-right="1"]');
    if (!(await opt.count())) break;
    await opt.first().click(); await p.waitForTimeout(180);
    const nx=p.locator('.dt-find-next'); if(await nx.count()){ await nx.first().click(); await p.waitForTimeout(300); }
  }
  step('lab round 1');

  const goCmp=p.locator('button',{hasText:/Weigh the statements/i});
  if (await goCmp.count()) await goCmp.first().click(); else { await back(); await p.locator('[data-step=compare]').click(); }
  await p.waitForTimeout(700);

  // find all six contradictions
  let foundN=0;
  for (const rule of (caseData.conflictRules||[])) {
    for (let guard=0; guard<20; guard++){
      const picked=await p.locator('.dt-cmp-card.is-picked').count();
      if(!picked) break;
      await p.locator('.dt-cmp-card.is-picked').first().click(); await p.waitForTimeout(60);
    }
    let ok=true;
    for (const id of rule.compare) {
      const c=p.locator(`.dt-cmp-card[data-stmt="${id}"]`);
      if (!(await c.count())) { ok=false; break; }
      await c.first().click(); await p.waitForTimeout(70);
    }
    if(!ok) continue;
    const chip=p.locator('.dt-cmp-class[data-class=contradiction]');
    if (await chip.count() && await chip.first().isEnabled()) {
      await chip.click(); await p.waitForTimeout(400);
      const res=await p.evaluate(()=>document.querySelector('.dt-cmp-result')?.innerText||'');
      if (/A CONTRADICTION/i.test(res)) foundN++;
    }
  }
  step('contradictions found: '+foundN);
  step('narrow slot: '+await p.evaluate(()=>{
    const n=document.querySelector('.dt-cmp-narrow');
    return n ? n.innerText.replace(/\s+/g,' ').slice(0,160) : 'absent';
  }));
  step('state: '+await p.evaluate(()=>{
    const S=window.BRYMEDetectiveState;
    return 'comparisons='+S.state().comparisons.length+' shortlist='+S.state().shortlist.length;
  }));

  /* Narrow to three, then walk the second round. */
  const chipsN=p.locator('.dt-cmp-narrow .dt-chip');
  if (await chipsN.count() >= 3) {
    for (let i=0;i<3;i++){ await chipsN.nth(i).click(); await p.waitForTimeout(80); }
    const goN=p.locator('.dt-cmp-narrow button',{hasText:/These three/i});
    console.log('  these-three enabled:', await goN.first().isEnabled());
    if (await goN.count() && await goN.first().isEnabled()) { await goN.first().click(); await p.waitForTimeout(800); }
    step('after shortlist: '+await p.evaluate(()=>(document.getElementById('dt-root').innerText||'').replace(/\s+/g,' ').slice(0,180)));
    step('board steps: '+await p.evaluate(()=>[...document.querySelectorAll('.dt-step')].map(s=>s.getAttribute('data-step')+'='+(s.classList.contains('is-ready')?'ready':'locked')).join(' ')));
    await p.screenshot({path:'/home/user/tour/36-second-round.png', fullPage:true});

    /* THE SECOND ROUND, through to the accusation. */
    for (const id of ['wife','butler','sarah']) {
      if (!(await p.locator(`[data-suspect=${id}]`).count())) { step('no card for '+id); continue; }
      await interview(id);
    }
    step('second interviews: '+await p.evaluate(()=>{
      const S=window.BRYMEDetectiveState;
      return 'statements='+S.allStatements().length;
    }));

    await p.locator('[data-step=lab]').click(); await p.waitForTimeout(600);
    for (let i=0;i<5;i++){
      const opt=p.locator('.dt-find-opt[data-right="1"]');
      if (!(await opt.count())) break;
      await opt.first().click(); await p.waitForTimeout(180);
      const nx=p.locator('.dt-find-next'); if(await nx.count()){ await nx.first().click(); await p.waitForTimeout(280); }
    }
    step('lab round 2: '+await p.evaluate(()=>document.querySelector('.dt-lab-progress')?.innerText||'?'));

    // do one more comparison in round 2, which is what accuse waits for
    const goCmp2=p.locator('button',{hasText:/Weigh the statements/i});
    if (await goCmp2.count()) await goCmp2.first().click();
    else { await back(); await p.locator('[data-step=compare]').click(); }
    await p.waitForTimeout(700);
    const rule2=(caseData.conflictRules||[]).find(r=>r.compare.some(id=>/-2[ab]$/.test(id)));
    if (rule2) {
      for (const id of rule2.compare) {
        const c=p.locator(`.dt-cmp-card[data-stmt="${id}"]`);
        if (await c.count()) { await c.first().click(); await p.waitForTimeout(80); }
      }
      const chip2=p.locator('.dt-cmp-class[data-class=contradiction]');
      if (await chip2.count() && await chip2.first().isEnabled()) { await chip2.click(); await p.waitForTimeout(400); }
      step('round2 comparison done: '+await p.evaluate(()=>window.BRYMEDetectiveState.state().comparisons.length));
    }
    await back();
    step('board after round 2: '+await p.evaluate(()=>[...document.querySelectorAll('.dt-step')].map(s=>s.getAttribute('data-step')+'='+(s.classList.contains('is-ready')?'ready':'locked')).join(' ')));

    const accBtn=p.locator('[data-step=accuse]');
    step('accuse enabled: '+(await accBtn.count() ? await accBtn.first().isEnabled() : 'no button'));
    if (await accBtn.count() && await accBtn.first().isEnabled()) {
      await accBtn.first().click(); await p.waitForTimeout(800);
      await p.screenshot({path:'/home/user/tour/37-accuse.png', fullPage:true});
      step('accuse screen: '+await p.evaluate(()=>(document.getElementById('dt-root').innerText||'').replace(/\s+/g,' ').slice(0,240)));
    }
    const acc=p.locator('button',{hasText:/accuse|Accuse/i});
    step('accuse buttons: '+await acc.count());
    step('final screen: '+await p.evaluate(()=>(document.getElementById('dt-root').innerText||'').replace(/\s+/g,' ').slice(0,220)));
  }
  await p.screenshot({path:'/home/user/tour/35-shortlist.png', fullPage:true});
  step('screen now: '+await p.evaluate(()=>(document.getElementById('dt-root').innerText||'').replace(/\s+/g,' ').slice(0,200)));
  console.log('errors:', errs.slice(0,3));
  await b.close();
})();
