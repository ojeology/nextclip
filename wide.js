const { chromium } = require('playwright');
(async()=>{
  const b=await chromium.launch();
  const p=await (await b.newContext({viewport:{width:1280,height:900}})).newPage();
  await p.goto('http://127.0.0.1:8899/play/detective/',{waitUntil:'networkidle'});
  await p.waitForTimeout(1200);
  console.log(await p.evaluate(()=>{
    const shell=document.querySelector('.dt-shell');
    const r=shell?shell.getBoundingClientRect():null;
    return {
      shellWidth: r?Math.round(r.width):null,
      shellLeft: r?Math.round(r.x):null,
      viewport: window.innerWidth,
      rootWidth: Math.round(document.getElementById('dt-root').getBoundingClientRect().width),
      maxW: shell?getComputedStyle(shell).maxWidth:null
    };
  }));
  await b.close();
})();
