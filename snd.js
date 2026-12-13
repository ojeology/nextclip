const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({args:['--autoplay-policy=no-user-gesture-required']});
  const p = await (await b.newContext({viewport:{width:390,height:844}})).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,160)));
  await p.goto('http://127.0.0.1:8899/play/detective/',{waitUntil:'networkidle'});
  await p.waitForTimeout(1200);
  console.log(await p.evaluate(()=>{
    const S = window.BRYMESound;
    const C = window.BRYMECaseSound;
    return {
      soundEngine: !!S,
      caseSound: !!C,
      cues: C ? Object.keys(C) : null,
      prefs: S ? S.prefs() : null
    };
  }));
  // Spying: wrap BRYMESound.play to record calls, then trigger a finding cue.
  await p.evaluate(()=>{
    window.__calls = [];
    const S = window.BRYMESound;
    const orig = S.play;
    S.play = function(n,a){ window.__calls.push(n); return orig.call(S,n,a); };
  });
  await p.locator('[data-dt=enter]').first().click().catch(()=>{});
  await p.waitForTimeout(400);
  await p.evaluate(()=>{
    const C = window.BRYMECaseSound;
    C.paper(); C.finding(); C.contradiction(); C.miss(); C.door(); C.gateOpened(); C.accusation(); C.press();
  });
  await p.waitForTimeout(300);
  console.log('cues fired through the engine:', await p.evaluate(()=>window.__calls));
  console.log('audio context state:', await p.evaluate(()=>{
    // the engine keeps its context private; infer readiness from isReady
    return window.BRYMESound.isReady ? window.BRYMESound.isReady() : 'unknown';
  }));
  console.log('errors:', errs.slice(0,2));
  await b.close();
})();
