const { chromium } = require('playwright');
const BASE='http://127.0.0.1:8899';
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({viewport:{width:390,height:844}})).newPage();
  await p.goto(BASE+'/play/detective/',{waitUntil:'networkidle'});
  await p.waitForTimeout(1600);
  // Inject a compare screen directly by faking enough state is hard; instead read the module.
  console.log(await p.evaluate(()=>{
    const C = window.BRYMECompare;
    return {hasCompare: !!C, keys: C?Object.keys(C):null};
  }));
  await b.close();
})();
