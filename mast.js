const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  for (const [label, url] of [['deployed','http://127.0.0.1:8904/play/detective/'],['dev','http://127.0.0.1:8899/play/detective/']]) {
    const p = await (await b.newContext({viewport:{width:390,height:844}})).newPage();
    await p.goto(url,{waitUntil:'networkidle'});
    await p.waitForTimeout(1300);
    console.log(label, await p.evaluate(()=>{
      const m=document.querySelector('.mast-top, .site-head, header');
      const mr=m?m.getBoundingClientRect():null;
      const s=document.querySelector('.pl-sound');
      const sr=s?s.getBoundingClientRect():null;
      return {
        mastW: mr?Math.round(mr.width):null, mastH: mr?Math.round(mr.height):null,
        soundW: sr?Math.round(sr.width):null, soundH: sr?Math.round(sr.height):null,
        vw: window.innerWidth,
        wrapPad: getComputedStyle(document.querySelector('.pl-wrap')).padding
      };
    }));
    await p.close();
  }
  await b.close();
})();
