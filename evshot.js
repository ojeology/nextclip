const { chromium } = require('playwright');
const BASE='http://127.0.0.1:8899';
(async () => {
  const bank = await (await fetch(BASE+'/play/detective/vocab-bank.json')).json();
  const sets = await (await fetch(BASE+'/play/detective/connect-sets.json')).json();
  const b = await chromium.launch();
  const p = await (await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2})).newPage();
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
      const q=new Map(bank.map(x=>[x.prompt,x])).get('') ||
        bank.find(x=>opts.every(o=>x.options.includes(o.trim())));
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
  await interview('wife'); await interview('butler'); await interview('sarah');
  await p.locator('[data-step=evidence]').click(); await p.waitForTimeout(600);
  await p.screenshot({path:'/home/user/tour/19-evidence-top.png'});
  // wide
  const w = await (await b.newContext({viewport:{width:1280,height:900},deviceScaleFactor:1.5})).newPage();
  await w.goto(BASE+'/play/detective/#/evidence',{waitUntil:'networkidle'});
  await w.waitForTimeout(1200);
  await w.screenshot({path:'/home/user/tour/20-evidence-1280.png', fullPage:false});
  await b.close();
})();
