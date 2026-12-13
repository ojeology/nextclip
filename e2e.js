const { chromium } = require('playwright');
const BASE='http://127.0.0.1:8899';
(async () => {
  const bank = await (await fetch(BASE+'/play/detective/vocab-bank.json')).json();
  const sets = await (await fetch(BASE+'/play/detective/connect-sets.json')).json();
  const b = await chromium.launch();
  const p = await (await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2})).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,140)));
  const log=[];
  await p.goto(BASE+'/play/detective/',{waitUntil:'networkidle'});
  await p.waitForTimeout(500); await p.evaluate(()=>localStorage.clear());
  await p.reload({waitUntil:'networkidle'}); await p.waitForTimeout(1000);
  await p.locator('[data-dt=enter]').first().click(); await p.waitForTimeout(900);
  await p.locator('[data-dt=skip]').first().click(); await p.waitForTimeout(250);
  await p.locator('[data-dt=start]').first().click(); await p.waitForTimeout(400);
  const key=r=>r.split('').sort().join('');
  async function interview(id, rnd){
    const sel = rnd===2 ? `[data-suspect=${id}]` : `[data-suspect=${id}]`;
    await p.locator(sel).first().click(); await p.waitForTimeout(450);
    if (await p.locator('.dt-tiles').count()){
      const tray=(await p.locator('.dt-tiles .dt-tile').allInnerTexts()).map(t=>t.trim().toLowerCase());
      const set=sets.find(s=>key(s.letters.join('').toLowerCase())===tray.sort().join(''));
      for(const w of (set?set.answers:[])){ await p.locator('.dt-input').fill(w); await p.locator('.dt-input').press('Enter'); await p.waitForTimeout(140); }
      const go=p.locator('.dt-overlay button',{hasText:/Continue/i}); if(await go.count()) await go.first().click();
      await p.waitForTimeout(400);
    }
    let n=0;
    while(n<10){ if(!(await p.locator('.dt-option').count()))break;
      const opts=await p.locator('.dt-option').allInnerTexts();
      const q=bank.find(x=>opts.every(o=>x.options.includes(o.trim())));
      const want=q?q.options[q.correct].trim():opts[0].trim();
      const i=opts.findIndex(o=>o.trim()===want);
      await p.locator('.dt-option').nth(i>=0?i:0).click(); await p.waitForTimeout(45); n++;
      const nx=p.locator('.dt-feedback .dt-btn'); if(await nx.count()){await nx.first().click();await p.waitForTimeout(50);}
    }
    await p.waitForTimeout(400);
    for(let i=0;i<8;i++){const q=p.locator('.dt-ask').first(); if(!(await q.count()))break;
      await q.click(); await p.waitForTimeout(1250);}
    const leave=p.locator('.dt-room-pad button',{hasText:/leave/i});
    if(await leave.count()) await leave.first().click(); await p.waitForTimeout(650);
  }
  for (const id of ['wife','butler','sarah','son','daughter']) await interview(id);
  log.push('interviews done');

  // lab round 1
  await p.locator('[data-step=lab]').click(); await p.waitForTimeout(600);
  for (let i=0;i<5;i++){
    const opt=p.locator('.dt-find-opt[data-right="1"]');
    if (!(await opt.count())) break;
    await opt.first().click(); await p.waitForTimeout(180);
    const nx=p.locator('.dt-find-next'); if(await nx.count()){ await nx.first().click(); await p.waitForTimeout(300); }
  }
  log.push('lab: ' + await p.evaluate(()=>document.querySelector('.dt-lab-progress')?.innerText||'?'));

  // compare: find the real contradiction pair
  const goCmp=p.locator('button',{hasText:/Weigh the statements/i});
  if (await goCmp.count()) await goCmp.first().click();
  else { await p.locator('button',{hasText:/Back to the suspects/i}).first().click(); await p.waitForTimeout(500);
         await p.locator('[data-step=compare]').click(); }
  await p.waitForTimeout(700);
  /* Give the page a scroll margin equal to the bar so centre-scrolling always
   * clears it - the app fixes this for players, this makes the harness behave. */
  await p.evaluate(()=>{
    document.querySelectorAll('.dt-cmp-card').forEach(c=>{ c.style.scrollMarginBottom='200px'; c.style.scrollMarginTop='100px'; });
  });
  // load the conflict rules to know which pair
  const caseData = await (await fetch(BASE+'/play/detective/case-001.json')).json();
  let found=0;
  for (const rule of (caseData.conflictRules||[])) {
    const ids=rule.compare||[];
    if (!ids.length) continue;
    /* Clear by CLICKING each picked card via its real handler; a DOM-only
     * class removal would leave the module's `selected` map out of sync (the
     * module is the source of truth, not the class). */
    for (let guard = 0; guard < 20; guard++) {
      const picked = await p.locator('.dt-cmp-card.is-picked').count();
      if (!picked) break;
      /* CENTRE IT FIRST. The decision bar is sticky at the bottom of the
       * viewport, so Playwright's "scroll into view" parks a card underneath it
       * and the click lands on the bar. A person scrolls; a harness must too. */
      const first = p.locator('.dt-cmp-card.is-picked').first();
      await first.evaluate(el => el.scrollIntoView({ block: 'center' }));
      await p.waitForTimeout(80);
      await first.click();
      await p.waitForTimeout(80);
    }
    await p.waitForTimeout(100);
    for (const id of ids) {
      const c=p.locator(`.dt-cmp-card[data-stmt="${id}"]`);
      if (await c.count()) {
        await c.first().evaluate(el => el.scrollIntoView({ block: 'center' }));
        await p.waitForTimeout(70);
        await c.first().click({force:true});
      }
      await p.waitForTimeout(70);
    }
    console.log('  picked:', await p.locator('.dt-cmp-card.is-picked').count(),
                'count text:', await p.evaluate(()=>document.querySelector('.dt-cmp-count')?.innerText),
                '| cardUnderBar:', await p.evaluate(()=>{
                  const bar=document.querySelector('.dt-cmp-bar');
                  if(!bar) return 'no bar';
                  const br=bar.getBoundingClientRect();
                  const hit=document.elementsFromPoint(195, br.top-6).slice(0,3)
                    .map(e=>String(e.className).split(' ')[0]).join('>');
                  return hit;
                }));
    const chip=p.locator('.dt-cmp-class[data-class=contradiction]');
    if (await chip.count() && await chip.first().isEnabled()) { await chip.click(); await p.waitForTimeout(400); }
    else console.log('  chip disabled');
    const res=await p.evaluate(()=>document.querySelector('.dt-cmp-result')?.innerText||'');
    if (/agreed/i.test(res)) { found++; log.push('contradiction found: '+rule.id); break; }
  }
  if (!found) log.push('NO CONTRADICTION FOUND');

  await p.screenshot({path:'/home/user/tour/34-compare-found.png', fullPage:true});

  // where does it go next?
  log.push('after compare: ' + await p.evaluate(()=>{
    const t=document.getElementById('dt-root').innerText.replace(/\s+/g,' ');
    return t.slice(0,150);
  }));
  console.log(log.join('\n'));
  console.log('errors:', errs.slice(0,3));
  await b.close();
})();
