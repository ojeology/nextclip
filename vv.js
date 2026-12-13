const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({viewport:{width:390,height:844}})).newPage();
  // Record what the voiceover layer is asked to speak.
  await p.addInitScript(() => {
    window.__spoken = [];
    const Orig = window.SpeechSynthesisUtterance;
    /* Read the settings at SPEAK time, not at construction - the engine sets
     * pitch and rate after building the utterance, which is correct and is
     * exactly what a constructor-time spy misses. */
    window.SpeechSynthesisUtterance = function(t){ const u = new Orig(t); u.__text=String(t).slice(0,34); return u; };
    const speak = speechSynthesis.speak.bind(speechSynthesis);
    speechSynthesis.speak = function(u){ window.__spoken.push({t:u.__text, pitch:u.pitch, rate:u.rate}); return speak(u); };
    window.SpeechSynthesisUtterance.prototype = Orig.prototype;
  });
  await p.goto('http://127.0.0.1:8899/play/detective/',{waitUntil:'networkidle'});
  await p.waitForTimeout(600); await p.evaluate(()=>localStorage.clear());
  await p.reload({waitUntil:'networkidle'}); await p.waitForTimeout(1200);
  await p.locator('[data-dt=enter]').first().click(); await p.waitForTimeout(1200);
  console.log('voice available:', await p.evaluate(()=>window.BRYMEVoiceover.available()));
  for (let n=0;n<5;n++){
    const nx=p.locator('[data-meet-next]');
    if(!(await nx.count())) break;
    await nx.first().click(); await p.waitForTimeout(700);
  }
  console.log('utterances:', await p.evaluate(()=>window.__spoken.map(s=>s.t)));
  console.log('pitches:', await p.evaluate(()=>window.__spoken.map(s=>s.pitch)));
  await b.close();
})();
