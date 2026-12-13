const { chromium } = require('playwright');
(async()=>{
  const b=await chromium.launch();
  let pass=0, fail=0;
  const ok=(n,c,d)=>{c?(pass++,console.log('  ok   '+n)):(fail++,console.log('  FAIL '+n+' :: '+JSON.stringify(d)));};
  for (const vw of [360,390,768]) {
    const p=await (await b.newContext({viewport:{width:vw,height:844}})).newPage();
    await p.goto('http://127.0.0.1:8899/play/detective/',{waitUntil:'networkidle'});
    await p.waitForTimeout(600); await p.evaluate(()=>localStorage.clear()); await p.reload({waitUntil:'networkidle'});
    await p.waitForTimeout(1000);
    await p.locator('[data-dt=enter]').first().click(); await p.waitForTimeout(800);
    await p.locator('[data-dt=skip]').first().click(); await p.waitForTimeout(250);
    await p.locator('[data-dt=start]').first().click(); await p.waitForTimeout(500);
    await p.locator('[data-suspect=wife]').first().click(); await p.waitForTimeout(700);
    const r=await p.evaluate(()=>{
      const vw=document.documentElement.clientWidth;
      const wide=[...document.querySelectorAll('body *')].filter(e=>{
        const b=e.getBoundingClientRect(); return b.width>0 && b.right>vw+1;});
      const close=document.querySelector('.dt-overlay-head button, button');
      return {wide:wide.length, closeVisible: (()=>{const c=[...document.querySelectorAll('button')].find(x=>/close/i.test(x.innerText)); if(!c) return 'none';
        const b=c.getBoundingClientRect(); return b.right<=vw+1;})(),
        progress: (()=>{const e=document.querySelector('.dt-gate-progress'); if(!e) return 'none';
          return e.getBoundingClientRect().right<=vw+1;})()};
    });
    ok(vw+': the gate has nothing past the right edge', r.wide===0, r.wide);
    ok(vw+': CLOSE is reachable', r.closeVisible===true, r.closeVisible);
    ok(vw+': the pass counter is reachable', r.progress===true||r.progress==='none', r.progress);
    await p.close();
  }
  console.log(`\ngate-layout: ${pass} passed, ${fail} failed`);
  await b.close(); process.exit(fail?1:0);
})();
