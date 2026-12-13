const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  for (const [label,url] of [['built','http://127.0.0.1:8904/play/detective/'],['dev','http://127.0.0.1:8899/play/detective/']]) {
    const p = await (await b.newContext({viewport:{width:390,height:844}})).newPage();
    await p.goto(url,{waitUntil:'networkidle'}); await p.waitForTimeout(1400);
    console.log(label, await p.evaluate(()=>{
      const row=document.querySelector('.pl-sound');
      const mast=document.querySelector('.pl-mast');
      const brand=document.querySelector('.pl-brand');
      const host=document.querySelector('.pl-sound-host');
      const bb=brand?brand.getBoundingClientRect():null;
      return {
        soundKids: row?[...row.children].map(c=>String(c.className).split(' ')[0]):null,
        soundW: row?Math.round(row.getBoundingClientRect().width):null,
        hostW: host?Math.round(host.getBoundingClientRect().width):null,
        brandW: bb?Math.round(bb.width):null,
        brandText: brand?brand.innerText.replace(/\s+/g,' '):null,
        mastDisp: mast?getComputedStyle(mast).display:null,
        mastFlexWrap: mast?getComputedStyle(mast).flexWrap:null,
      };
    }));
    await p.close();
  }
  await b.close();
})();
