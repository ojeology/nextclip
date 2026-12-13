const { chromium } = require('playwright');
const BASE='http://127.0.0.1:8899';
(async () => {
  const bank = await (await fetch(BASE+'/play/detective/vocab-bank.json')).json();
  const byPrompt=new Map(bank.map(q=>[q.prompt,q]));
  const b = await chromium.launch();
  const p = await (await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2})).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,150)));
  await p.goto(BASE+'/play/detective/',{waitUntil:'networkidle'});
  await p.waitForTimeout(600); await p.evaluate(()=>localStorage.clear()); await p.reload({waitUntil:'networkidle'});
  await p.waitForTimeout(1100);
  await p.locator('[data-dt=enter]').first().click(); await p.waitForTimeout(1200);
  await p.locator('[data-dt=skip]').first().click(); await p.waitForTimeout(300);
  await p.locator('[data-dt=start]').first().click(); await p.waitForTimeout(600);
  // fresh board: nothing collected
  console.log('fresh steps:', await p.evaluate(()=>[...document.querySelectorAll('.dt-step')].map(s=>
    s.getAttribute('data-step')+'='+(s.classList.contains('is-ready')?'ready':'locked'))));
  await p.screenshot({path:'/home/user/tour/13-board-fresh.png', fullPage:true});

  // do one interview
  await p.locator('[data-suspect=wife]').first().click(); await p.waitForTimeout(600);
  let n=0;
  while(n<10){ if(!(await p.locator('.dt-option').count()))break;
    const opts=await p.locator('.dt-option').allInnerTexts();
    const q=[...byPrompt.values()].find(x=>opts.every(o=>x.options.includes(o.trim())));
    const want=q?q.options[q.correct].trim():opts[0].trim();
    const i=opts.findIndex(o=>o.trim()===want);
    await p.locator('.dt-option').nth(i>=0?i:0).click(); await p.waitForTimeout(60); n++;
    const nx=p.locator('.dt-feedback .dt-btn'); if(await nx.count()){await nx.first().click();await p.waitForTimeout(70);}
  }
  await p.waitForTimeout(500);
  for(let i=0;i<4;i++){const q=p.locator('.dt-ask').first(); if(!(await q.count()))break;
    await q.click(); await p.waitForTimeout(1200);}
  const back=p.locator('button',{hasText:/Back to the suspects/i});
  if(await back.count()){await back.first().click(); await p.waitForTimeout(700);}
  console.log('after 1 interview:', await p.evaluate(()=>[...document.querySelectorAll('.dt-step')].map(s=>
    s.getAttribute('data-step')+'='+(s.classList.contains('is-ready')?'ready':'locked'))));
  await p.screenshot({path:'/home/user/tour/14-board-after.png', fullPage:true});
  // can we reach the laboratory?
  const lab=p.locator('[data-step=lab]');
  if (await lab.count() && await lab.isEnabled()) { await lab.click(); await p.waitForTimeout(1200);
    console.log('lab opened:', await p.evaluate(()=>(document.getElementById('dt-root')?.innerText||'').replace(/\s+/g,' ').slice(0,120)));
    await p.screenshot({path:'/home/user/tour/15-lab.png', fullPage:true});
  } else console.log('lab NOT reachable');
  console.log('errors:', errs.slice(0,2));
  await b.close();
})();
