const { chromium } = require('playwright');
const BASE='http://127.0.0.1:8899';
(async () => {
  const bank = await (await fetch(BASE+'/play/detective/vocab-bank.json')).json();
  const sets = await (await fetch(BASE+'/play/detective/connect-sets.json')).json();
  const b = await chromium.launch();
  for (const vw of [360, 390]) {
    const p = await (await b.newContext({viewport:{width:vw,height:844},deviceScaleFactor:2})).newPage();
    await p.goto(BASE+'/play/detective/',{waitUntil:'networkidle'});
    await p.waitForTimeout(500); await p.evaluate(()=>localStorage.clear());
    await p.reload({waitUntil:'networkidle'}); await p.waitForTimeout(1000);
    await p.locator('[data-dt=enter]').first().click(); await p.waitForTimeout(900);
    await p.locator('[data-dt=skip]').first().click(); await p.waitForTimeout(250);
    await p.locator('[data-dt=start]').first().click(); await p.waitForTimeout(500);
    const key=r=>r.split('').sort().join('');
    await p.locator('[data-suspect=wife]').first().click(); await p.waitForTimeout(450);
    let n=0;
    while(n<10){ if(!(await p.locator('.dt-option').count()))break;
      const opts=await p.locator('.dt-option').allInnerTexts();
      const q=bank.find(x=>opts.every(o=>x.options.includes(o.trim())));
      const want=q?q.options[q.correct].trim():opts[0].trim();
      const i=opts.findIndex(o=>o.trim()===want);
      await p.locator('.dt-option').nth(i>=0?i:0).click(); await p.waitForTimeout(45); n++;
      const nx=p.locator('.dt-feedback .dt-btn'); if(await nx.count()){await nx.first().click();await p.waitForTimeout(50);}
    }
    await p.waitForTimeout(500);
    for(let i=0;i<3;i++){const q=p.locator('.dt-ask').first(); if(!(await q.count()))break;
      await q.click(); await p.waitForTimeout(1200);}
    await p.locator('.dt-room-pad button',{hasText:/leave/i}).first().click(); await p.waitForTimeout(600);
    await p.locator('[data-step=evidence]').click(); await p.waitForTimeout(700);
    const ov = await p.evaluate(()=>({
      wide: [...document.querySelectorAll('body *')].filter(e=>{
        const r=e.getBoundingClientRect(); return r.width>0 && r.right > document.documentElement.clientWidth+1;
      }).length,
      scroll: document.documentElement.scrollWidth > document.documentElement.clientWidth+1,
      ev: document.querySelectorAll('.dt-ev').length
    }));
    console.log(vw+':', JSON.stringify(ov));
    await p.screenshot({path:`/home/user/tour/40-phone-${vw}.png`});
    await p.close();
  }
  await b.close();
})();
