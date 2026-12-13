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

  // lab, all three words
  await p.locator('[data-step=lab]').click(); await p.waitForTimeout(800);
  const labAns = await p.evaluate(()=>{
    // read the wanted words from state impossible; solve by trying obvious synonyms from data
    return null;
  });
  console.log('LAB:', await p.evaluate(()=>document.getElementById('dt-root').innerText.replace(/\s+/g,' ').slice(0,200)));
  await p.screenshot({path:'/home/user/tour/21-lab-fresh.png'});

  // now compare screen
  await p.locator('button',{hasText:/Back to the suspects/i}).first().click().catch(()=>{});
  await p.waitForTimeout(400);
  const cb = p.locator('[data-step=compare]');
  if (await cb.count() && await cb.isEnabled()) {
    await cb.click(); await p.waitForTimeout(800);
    await p.screenshot({path:'/home/user/tour/22-compare.png', fullPage:true});
    console.log('COMPARE:', await p.evaluate(()=>document.getElementById('dt-root').innerText.replace(/\s+/g,' ').slice(0,260)));
  } else console.log('compare locked');
  await b.close();
})();
