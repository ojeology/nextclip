const { chromium } = require('playwright');
const BASE='http://127.0.0.1:8899';
(async () => {
  const bank = await (await fetch(BASE+'/play/detective/vocab-bank.json')).json();
  const sets = await (await fetch(BASE+'/play/detective/connect-sets.json')).json();
  const b = await chromium.launch();
  const p = await (await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2})).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,160)));
  await p.goto(BASE+'/play/detective/',{waitUntil:'networkidle'});
  await p.waitForTimeout(500); await p.evaluate(()=>localStorage.clear());
  await p.reload({waitUntil:'networkidle'}); await p.waitForTimeout(1000);
  await p.locator('[data-dt=enter]').first().click(); await p.waitForTimeout(1000);
  await p.locator('[data-dt=skip]').first().click(); await p.waitForTimeout(250);
  await p.locator('[data-dt=start]').first().click(); await p.waitForTimeout(400);
  const key=r=>r.split('').sort().join('');
  async function interview(id){
    await p.locator(`[data-suspect=${id}]`).first().click(); await p.waitForTimeout(450);
    if (await p.locator('.dt-tiles').count()){
      const tray=(await p.locator('.dt-tiles .dt-tile').allInnerTexts()).map(t=>t.trim().toLowerCase());
      const set=sets.find(s=>key(s.letters.join('').toLowerCase())===tray.sort().join(''));
      for(const w of (set?set.answers:[])){ await p.locator('.dt-input').fill(w); await p.locator('.dt-input').press('Enter'); await p.waitForTimeout(150); }
      const go=p.locator('.dt-overlay button',{hasText:/Continue/i}); if(await go.count()) await go.first().click();
      await p.waitForTimeout(400);
    }
    let n=0;
    while(n<10){ if(!(await p.locator('.dt-option').count()))break;
      const opts=await p.locator('.dt-option').allInnerTexts();
      const q=bank.find(x=>opts.every(o=>x.options.includes(o.trim())));
      const want=q?q.options[q.correct].trim():opts[0].trim();
      const i=opts.findIndex(o=>o.trim()===want);
      await p.locator('.dt-option').nth(i>=0?i:0).click(); await p.waitForTimeout(50); n++;
      const nx=p.locator('.dt-feedback .dt-btn'); if(await nx.count()){await nx.first().click();await p.waitForTimeout(55);}
    }
    await p.waitForTimeout(450);
    for(let i=0;i<8;i++){const q=p.locator('.dt-ask').first(); if(!(await q.count()))break;
      await q.click(); await p.waitForTimeout(1300);}
    const leave=p.locator('.dt-room-pad button',{hasText:/leave/i});
    if(await leave.count()) await leave.first().click(); await p.waitForTimeout(700);
  }
  for (const id of ['wife','butler','sarah','son','daughter']) await interview(id);

  await p.locator('[data-step=lab]').click(); await p.waitForTimeout(700);
  for (let i=0;i<5;i++){
    const opt=p.locator('.dt-find-opt[data-right="1"]');
    if (!(await opt.count())) break;
    await opt.first().click(); await p.waitForTimeout(200);
    const nx=p.locator('.dt-find-next'); if(await nx.count()){ await nx.first().click(); await p.waitForTimeout(320); }
  }
  await p.waitForTimeout(500);
  const goCmp = p.locator('button',{hasText:/Weigh the statements/i});
  if (await goCmp.count()) { await goCmp.first().click(); await p.waitForTimeout(800); }
  else { await p.locator('button',{hasText:/Back to the suspects/i}).first().click(); await p.waitForTimeout(500);
         await p.locator('[data-step=compare]').click(); await p.waitForTimeout(800); }
  console.log('COMPARE:', await p.evaluate(()=>document.getElementById('dt-root').innerText.replace(/\s+/g,' ').slice(0,400)));
  await p.screenshot({path:'/home/user/tour/26-compare.png', fullPage:true});
  // try one classification
  const cards = p.locator('.dt-cmp-card');
  console.log('cards:', await cards.count());
  if (await cards.count() >= 2) {
    await cards.nth(0).click(); await cards.nth(1).click(); await p.waitForTimeout(250);
    const chip = p.locator('.dt-cmp-class[data-class=contradiction]');
    if (await chip.count()) { await chip.click(); await p.waitForTimeout(500); }
    console.log('RESULT:', await p.evaluate(()=>document.querySelector('.dt-cmp-result')?.innerText.replace(/\s+/g,' ').slice(0,220)||'none'));
    await p.screenshot({path:'/home/user/tour/27-compare-result.png', fullPage:true});
  }
  console.log('errors:', errs.slice(0,2));
  await b.close();
})();
