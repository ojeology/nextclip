const { chromium } = require('playwright');
const { BASE } = require('./tests/phase6-helpers');
const { seedRoundOne } = require('./tests/seed');
(async () => {
  const b = await chromium.launch();
  const pg = await b.newPage({ viewport:{width:390,height:844} });
  const errs=[]; pg.on('pageerror',e=>errs.push(e.message));
  await pg.goto(BASE+'/play/word-detective/',{waitUntil:'networkidle'});
  await pg.waitForTimeout(1200);
  await seedRoundOne(pg);
  await pg.locator('.iv-deskcard').nth(2).click(); await pg.waitForTimeout(500);

  for (let i=0;i<6;i++) {
    const block = pg.locator('.iv-contra').first();
    if (await block.count()===0) break;
    const w = await block.evaluate(el => {
      const claims = [...el.querySelectorAll('.iv-mini-claim')].map(e=>e.textContent.trim());
      const doc = window.BRYME_INVESTIGATIONS.cases[0];
      const st = {};
      doc.cast.forEach(m=>(m.rounds||[]).forEach(r=>r.questions.forEach(q=>{
        if(q.statement) st[q.statement.id]=q.statement.claim;
      })));
      const con = doc.contradictions.find(c => c.statements.every(sid => claims.includes(st[sid])));
      return con ? con.weight : 'unknown';
    });
    const choice = w === 'consistent' ? 0 : 1;
    await block.locator('.iv-choice').nth(choice).click();
    await pg.waitForTimeout(500);
    const outB = await pg.locator('.iv-contra-out b').first().textContent().catch(()=>null);
    const outP = await pg.locator('.iv-contra-out p').first().textContent().catch(()=>null);
    console.log(`[${w}] -> "${outB}" :: ${(outP||'').slice(0,80)}`);
    // move to next unresolved pair
    if (await pg.locator('.iv-contra').count() <= 1) break;
    await pg.getByRole('button',{name:/^← Back$/}).click(); await pg.waitForTimeout(400);
    await pg.locator('.iv-deskcard').nth(2).click(); await pg.waitForTimeout(400);
    const next = pg.locator('.iv-contra').first();
    if (!(await next.count())) break;
    // if the first pair is now answered, the count shrank and this loop continues
    if (await pg.locator('.iv-contra-pair').count() === 1 && await pg.locator('.iv-choice').count() === 0) break;
  }
  const found = await pg.evaluate(()=>{
    const r=JSON.parse(localStorage.getItem('bryme.investigation.v1'));
    return r.cases['case-001'].found;
  });
  console.log('found:', JSON.stringify(found));
  console.log('ERR:', errs.length?errs.slice(0,3):'none');
  await b.close();
})();
