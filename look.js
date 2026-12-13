const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2})).newPage();
  await p.goto('http://127.0.0.1:8899/play/detective/',{waitUntil:'networkidle'});
  await p.waitForTimeout(1400);
  console.log(await p.evaluate(()=>{
    const body=getComputedStyle(document.body);
    const shell=document.querySelector('.dt-shell');
    const cs=shell?getComputedStyle(shell):null;
    return {bodyBg: body.backgroundColor, shellBg: cs?cs.backgroundColor:null, ink:cs?cs.color:null};
  }));
  await p.screenshot({path:'/home/user/tour/50-palette.png'});
  await b.close();
})();
