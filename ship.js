const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2})).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,140)));
  const bad=[]; p.on('response',r=>{ if(r.status()>=400) bad.push(r.status()+' '+r.url()); });
  await p.goto('http://127.0.0.1:8904/play/detective/',{waitUntil:'networkidle'});
  await p.waitForTimeout(1500);
  console.log('title:', await p.title());
  console.log('modules:', await p.evaluate(()=>({
    caseSound: !!window.BRYMECaseSound, evidence: !!window.BRYMEEvidence,
    lab: !!window.BRYMELab, compare: !!window.BRYMECompare,
    accuse: !!window.BRYMEAccuse, sound: !!window.BRYMESound,
    theme: window.BRYMESound ? window.BRYMESound.prefs().theme : null
  })));
  console.log('h1:', await p.evaluate(()=>document.querySelector('h1')?.innerText));
  console.log('failed requests:', bad.slice(0,4));
  console.log('errors:', errs.slice(0,2));
  await p.screenshot({path:'/home/user/tour/41-deployed.png'});
  await b.close();
})();
