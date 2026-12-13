const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2})).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,140)));
  await p.goto('http://127.0.0.1:8899/play/detective/',{waitUntil:'networkidle'});
  await p.waitForTimeout(600); await p.evaluate(()=>localStorage.clear());
  await p.reload({waitUntil:'networkidle'}); await p.waitForTimeout(1200);
  await p.locator('[data-dt=enter]').first().click(); await p.waitForTimeout(1500);
  console.log('SCENE:', await p.evaluate(()=>({
    has: !!document.querySelector('.dt-meet-scene'),
    name: document.querySelector('.dt-meet-name')?.innerText,
    role: document.querySelector('.dt-meet-role')?.innerText,
    words: document.querySelector('.dt-meet-words')?.innerText?.slice(0,80),
    portraitLoaded: (()=>{const i=document.querySelector('.dt-meet-portrait'); return i? (i.complete&&i.naturalWidth>0):false})(),
    dots: document.querySelectorAll('.dt-meet-dot').length
  })));
  await p.screenshot({path:'/home/user/tour/52-meet.png', fullPage:false});
  // walk all five
  for (let n=0;n<5;n++){
    const btn=p.locator('[data-meet-next]');
    if(!(await btn.count())) break;
    const label=await btn.first().innerText();
    if (n>0) await p.screenshot({path:`/home/user/tour/52-meet-${n}.png`});
    await btn.first().click(); await p.waitForTimeout(700);
  }
  console.log('after household:', await p.evaluate(()=>(document.getElementById('dt-root').innerText||'').replace(/\s+/g,' ').slice(0,140)));
  console.log('errors:', errs.slice(0,2));
  await b.close();
})();
