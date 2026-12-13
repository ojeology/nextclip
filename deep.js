const { chromium } = require('playwright');
const BASE='http://127.0.0.1:8899';

async function solveClash(p, bank){
  const byPrompt=new Map(bank.map(q=>[q.prompt,q]));
  let n=0;
  while(n<10){ if(!(await p.locator('.dt-option').count()))break;
    const opts=await p.locator('.dt-option').allInnerTexts();
    const q=[...byPrompt.values()].find(x=>opts.every(o=>x.options.includes(o.trim())));
    const want=q?q.options[q.correct].trim():opts[0].trim();
    const i=opts.findIndex(o=>o.trim()===want);
    await p.locator('.dt-option').nth(i>=0?i:0).click(); await p.waitForTimeout(60); n++;
    const nx=p.locator('.dt-feedback .dt-btn'); if(await nx.count()){await nx.first().click();await p.waitForTimeout(70);}
  }
  await p.waitForTimeout(600);
}
async function solveConnect(p){
  // Word connect: click letters in order using the data on the page if present.
  const nodes = await p.locator('.dt-node, .pl-node, .dt-letter').count();
  return nodes;
}

(async () => {
  const bank = await (await fetch(BASE+'/play/detective/vocab-bank.json')).json();
  const b = await chromium.launch();
  const p = await (await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2})).newPage();
  await p.goto(BASE+'/play/detective/',{waitUntil:'networkidle'});
  await p.waitForTimeout(600); await p.evaluate(()=>localStorage.clear()); await p.reload({waitUntil:'networkidle'});
  await p.waitForTimeout(1100);
  await p.locator('[data-dt=enter]').first().click(); await p.waitForTimeout(1200);
  await p.locator('[data-dt=skip]').first().click(); await p.waitForTimeout(300);
  await p.locator('[data-dt=start]').first().click(); await p.waitForTimeout(600);

  const sus = ['wife','sarah','daughter'];  // all vocab first round
  for (const id of sus) {
    await p.locator(`[data-suspect=${id}]`).first().click(); await p.waitForTimeout(600);
    await solveClash(p, bank);
    for (let i=0;i<8;i++){ const q=p.locator('.dt-ask').first(); if(!(await q.count()))break;
      await q.click(); await p.waitForTimeout(1300); }
    const back = p.locator('button', { hasText: /Back to the suspects|Back to the case/i });
    if (await back.count()) { await back.first().click(); await p.waitForTimeout(600); }
  }
  console.log('after 3 interviews:', await p.evaluate(()=>(document.getElementById('dt-root')?.innerText||'').replace(/\s+/g,' ').slice(0,120)));

  // where is the lab / compare entry?
  console.log('buttons:', await p.evaluate(()=>[...document.querySelectorAll('button')].map(b=>b.innerText.trim().split('\n')[0]).slice(0,14)));
  await p.screenshot({path:'/home/user/tour/12-suspects-progress.png', fullPage:true});
  await b.close();
})();
