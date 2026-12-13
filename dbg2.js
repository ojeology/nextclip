const { chromium } = require('playwright');
const BASE='http://127.0.0.1:8899';
(async () => {
  const bank = await (await fetch(BASE+'/play/detective/vocab-bank.json')).json();
  const sets = await (await fetch(BASE+'/play/detective/connect-sets.json')).json();
  const caseData = await (await fetch(BASE+'/play/detective/case-001.json')).json();
  const b = await chromium.launch();
  const p = await (await b.newContext({viewport:{width:390,height:2400},deviceScaleFactor:1})).newPage();
  await p.goto(BASE+'/play/detective/',{waitUntil:'networkidle'});
  await p.waitForTimeout(500); await p.evaluate(()=>localStorage.clear());
  await p.reload({waitUntil:'networkidle'}); await p.waitForTimeout(1000);
  await p.locator('[data-dt=enter]').first().click(); await p.waitForTimeout(900);
  await p.locator('[data-dt=skip]').first().click(); await p.waitForTimeout(250);
  await p.locator('[data-dt=start]').first().click(); await p.waitForTimeout(400);
  const key=r=>r.split('').sort().join('');
  async function interview(id){
    await p.locator(`[data-suspect=${id}]`).first().click(); await p.waitForTimeout(450);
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
  }
  for (const id of ['wife','butler','sarah','son','daughter']) await interview(id);

  await p.locator('[data-step=lab]').click(); await p.waitForTimeout(600);
  for (let i=0;i<5;i++){
    const opt=p.locator('.dt-find-opt[data-right="1"]');
    if (!(await opt.count())) break;
    await opt.first().click(); await p.waitForTimeout(180);
    const nx=p.locator('.dt-find-next'); if(await nx.count()){ await nx.first().click(); await p.waitForTimeout(300); }
  }
  const goCmp=p.locator('button',{hasText:/Weigh the statements/i});
  if (await goCmp.count()) await goCmp.first().click();
  await p.waitForTimeout(800);

  console.log('conflictRules:', JSON.stringify((caseData.conflictRules||[]).map(r=>({id:r.id,compare:r.compare}))));
  console.log('cards on screen:', await p.evaluate(()=>[...document.querySelectorAll('.dt-cmp-card')].map(c=>c.getAttribute('data-stmt')).join(',')));

  const rule = (caseData.conflictRules||[])[0];
  console.log('trying rule', rule.id, rule.compare);
  for (const id of rule.compare) {
    const c = p.locator(`.dt-cmp-card[data-stmt="${id}"]`);
    console.log('  card', id, 'exists:', await c.count());
    if (await c.count()) { await c.first().click(); await p.waitForTimeout(150); }
  }
  console.log('selected now:', await p.evaluate(()=>document.querySelector('.dt-cmp-count')?.innerText));
  console.log('chip disabled:', await p.evaluate(()=>document.querySelector('.dt-cmp-class[data-class=contradiction]')?.disabled));
  await p.locator('.dt-cmp-class[data-class=contradiction]').click({force:true});
  await p.waitForTimeout(500);
  console.log('RESULT:', await p.evaluate(()=>document.querySelector('.dt-cmp-result')?.innerText.replace(/\s+/g,' ').slice(0,300)));
  console.log('is-find box:', await p.locator('.dt-hook.is-find').count());
  await p.screenshot({path:'/home/user/tour/34-compare-found.png', fullPage:true});
  await b.close();
})();
