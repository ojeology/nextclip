const { chromium } = require('playwright');
const BASE = 'http://127.0.0.1:8899';
const shot = (p, n, full) => p.screenshot({ path: `/home/user/tour/${n}.png`, fullPage: !!full });

(async () => {
  const bank = await (await fetch(BASE + '/play/detective/vocab-bank.json')).json();
  const byPrompt = new Map(bank.map(q => [q.prompt, q]));

  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(String(e).slice(0, 120)));
  await p.goto(BASE + '/play/detective/', { waitUntil: 'networkidle' });
  await p.waitForTimeout(700); await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(1200);

  await p.locator('[data-dt=enter]').first().click(); await p.waitForTimeout(1500);
  await p.locator('[data-dt=skip]').first().click(); await p.waitForTimeout(300);
  await p.locator('[data-dt=start]').first().click(); await p.waitForTimeout(700);
  await shot(p, '03-suspects');

  await p.locator('[data-suspect=wife]').first().click(); await p.waitForTimeout(600);

  // Answer the clash perfectly, using the served bank as the key.
  let asked = 0, right = 0;
  while (asked < 10) {
    if (!(await p.locator('.dt-option').count())) break;
    const prompt = await p.locator('.dt-gate-prompt, .dt-question-prompt, h2, h3').first().innerText().catch(() => '');
    const opts = await p.locator('.dt-option').allInnerTexts();
    const q = byPrompt.get(prompt.trim()) ||
              [...byPrompt.values()].find(x => opts.every(o => x.options.includes(o.trim())));
    const want = q ? q.options[q.correct].trim() : opts[0].trim();
    const idx = opts.findIndex(o => o.trim() === want);
    await p.locator('.dt-option').nth(idx >= 0 ? idx : 0).click();
    await p.waitForTimeout(80);
    if (await p.locator('.dt-feedback.is-right').count()) right++;
    asked++;
    const nx = p.locator('.dt-feedback .dt-btn');
    if (await nx.count()) { await nx.first().click(); await p.waitForTimeout(90); }
  }
  console.log(`clash: ${right}/${asked}`);
  await p.waitForTimeout(800);
  await shot(p, '05-interview');

  for (let i = 0; i < 8; i++) {
    const q = p.locator('.dt-question:not([disabled])').first();
    if (!(await q.count())) break;
    await q.click(); await p.waitForTimeout(1300);
    if (i === 0) await shot(p, '06-answer');
  }
  await p.waitForTimeout(400);
  await shot(p, '07-interview-end', true);
  console.log('now:', await p.evaluate(() => (document.getElementById('dt-root')?.innerText || '').replace(/\s+/g, ' ').slice(0, 160)));
  const nb = p.locator('[data-dt=notebook]');
  if (await nb.count()) { await nb.first().click(); await p.waitForTimeout(900); await shot(p, '08-notebook', true); }
  console.log('errors:', errs.slice(0, 2));
  await b.close();
})();
