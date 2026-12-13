const { chromium } = require('playwright');
const BASE='http://127.0.0.1:8899';
(async () => {
  const bank = await (await fetch(BASE+'/play/detective/vocab-bank.json')).json();
  const b = await chromium.launch();
  const p = await (await b.newContext({viewport:{width:390,height:844}})).newPage();
  await p.goto(BASE+'/play/detective/',{waitUntil:'networkidle'});
  await p.waitForTimeout(1500);
  console.log(await p.evaluate(()=>{
    const bar=document.querySelector('.dt-cmp-bar');
    if(!bar) return 'no bar (not on compare screen)';
    const r=bar.getBoundingClientRect();
    return {barTop:Math.round(r.top), barH:Math.round(r.height), vh:window.innerHeight,
            sticky:getComputedStyle(bar).position, z:getComputedStyle(bar).zIndex};
  }));
  await b.close();
})();
