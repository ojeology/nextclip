const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2})).newPage();
  const bad=[]; p.on('response',r=>{if(r.status()>=400) bad.push(r.status()+' '+r.url())});
  const errs=[]; const bad2 = bad;
  p.on('pageerror',e=>errs.push(String(e).slice(0,120)));
  await p.goto('http://127.0.0.1:8905/play/detective/',{waitUntil:'networkidle'});
  await p.waitForTimeout(1400);
  const s = await p.evaluate(()=>{
    const brand=document.querySelector('.pl-brand');
    const row=document.querySelector('.pl-sound');
    return {
      brandW: Math.round(brand.getBoundingClientRect().width),
      brandH: Math.round(brand.getBoundingClientRect().height),
      soundH: Math.round(row.getBoundingClientRect().height),
      soundKids: [...row.children].map(c=>String(c.className).split(' ')[0]),
      scripts: [...document.querySelectorAll('script[src]')].length,
    };
  });
  console.log(JSON.stringify(s));
  console.log('failed requests:', bad2.slice(0,3), 'errors:', errs.slice(0,2));
  await p.screenshot({path:'/home/user/tour/42-final-phone.png'});
  await b.close();
})();
