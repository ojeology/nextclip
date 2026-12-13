const { chromium } = require('playwright');
const BASE='http://127.0.0.1:8899';
(async () => {
  const caseData = await (await fetch(BASE+'/play/detective/case-001.json')).json();
  const b = await chromium.launch();
  const p = await (await b.newContext({viewport:{width:420,height:2600}})).newPage();
  await p.goto(BASE+'/play/detective/',{waitUntil:'networkidle'});
  await p.waitForTimeout(1200);
  console.log(await p.evaluate(()=>{
    const S=window.BRYMEDetectiveState, C=window.BRYMECompare;
    const CASE = window.__CASE || null;
    return {cfg: (CASE&&CASE.config)||'no window.__CASE',
            comps: S.state().comparisons.length, sl: S.state().shortlist.length};
  }));
  await b.close();
})();
