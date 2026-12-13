const { chromium } = require('playwright');
const BASE='http://127.0.0.1:8899';
(async () => {
  const bank = await (await fetch(BASE+'/play/detective/vocab-bank.json')).json();
  const byPrompt=new Map(bank.map(q=>[q.prompt,q]));
  const b = await chromium.launch();
  const ctx = await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2});
  const p = await ctx.newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,200)));
  await p.goto(BASE+'/play/detective/',{waitUntil:'networkidle'});
  await p.waitForTimeout(600); await p.evaluate(()=>localStorage.clear());
  await p.reload({waitUntil:'networkidle'}); await p.waitForTimeout(1100);
  await p.locator('[data-dt=enter]').first().click(); await p.waitForTimeout(1200);
  await p.locator('[data-dt=skip]').first().click(); await p.waitForTimeout(300);
  await p.locator('[data-dt=start]').first().click(); await p.waitForTimeout(500);

  const sets = await (await fetch(BASE+'/play/detective/connect-sets.json')).json();
  async function solveConnect(){
    const tray = (await p.locator('.dt-tiles .dt-tile').allInnerTexts()).map(t=>t.trim().toLowerCase());
    const key = r=>r.split('').sort().join('');
    const want = tray.sort().join('');
    const set = sets.find(s => key(s.letters.join('').toLowerCase()) === want);
    const words = set ? set.answers.slice() : [];
    for (const w of words){
      if (!(await p.locator('.dt-input').count())) break;
      await p.locator('.dt-input').fill(w);
      await p.locator('.dt-input').press('Enter'); await p.waitForTimeout(160);
    }
    return words.length;
  }
  async function interview(id){
    await p.locator(`[data-suspect=${id}]`).first().click(); await p.waitForTimeout(500);
    if (await p.locator('.dt-tiles').count()) { const w = await solveConnect(); console.log('  connect', id, w);
      const go = p.locator('.dt-overlay button', {hasText:/Continue/i});
      if (await go.count()) { await go.first().click(); } await p.waitForTimeout(500); }
    let n=0;
    while(n<10){ if(!(await p.locator('.dt-option').count()))break;
      const opts=await p.locator('.dt-option').allInnerTexts();
      const q=[...byPrompt.values()].find(x=>opts.every(o=>x.options.includes(o.trim())));
      const want=q?q.options[q.correct].trim():opts[0].trim();
      const i=opts.findIndex(o=>o.trim()===want);
      await p.locator('.dt-option').nth(i>=0?i:0).click(); await p.waitForTimeout(55); n++;
      const nx=p.locator('.dt-feedback .dt-btn'); if(await nx.count()){await nx.first().click();await p.waitForTimeout(60);}
    }
    await p.waitForTimeout(500);
    /* Answer every question the room offers. The pad's Leave control is the only
     * reliable exit - "Back to the suspects" belongs to the failed-gate screen. */
    for(let i=0;i<8;i++){
      const q=p.locator('.dt-ask').first();
      if(!(await q.count())) break;
      await q.click(); await p.waitForTimeout(1400);
    }
    const leave = p.locator('.dt-room-pad button', {hasText:/leave/i});
    if (await leave.count()) { await leave.first().click(); }
    else { const back=p.locator('button',{hasText:/Back to the suspects/i});
           if(await back.count()) await back.first().click(); }
    await p.waitForTimeout(800);
  }
  for (const id of ['wife','butler','sarah','son','daughter']) await interview(id);

  await p.locator('[data-step=evidence]').click(); await p.waitForTimeout(700);
  const txt = await p.evaluate(()=>(document.getElementById('dt-root')||{}).innerText||'');
  console.log('--- evidence board ---');
  console.log(txt.replace(/\n{2,}/g,'\n').slice(0,900));
  console.log('\nerrors:', errs.slice(0,2));
  await p.screenshot({path:'/home/user/tour/17-evidence.png', fullPage:true});
  await b.close();
})();
