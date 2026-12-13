/* A real playthrough, on a phone, with the voice on, capturing every screen
 * so the thing can be JUDGED rather than asserted. */
const { chromium } = require('playwright');
const BASE = process.env.PLAY_BASE || 'http://127.0.0.1:8899';

const solveGate = async (p) => {
  for (let i = 0; i < 10; i++) {
    if (!(await p.locator('.dt-option').count())) break;
    const labels = await p.locator('.dt-option').allInnerTexts();
    const at = labels.findIndex(t => t.trim().startsWith('right-'));
    await p.locator('.dt-option').nth(at >= 0 ? at : 0).click();
    await p.waitForTimeout(120);
    const next = p.locator('.dt-feedback .dt-btn');
    if (await next.count()) { await next.first().click(); await p.waitForTimeout(120); }
  }
  await p.waitForTimeout(700);
};

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  const shots = [];
  const shot = async (name, full) => {
    await p.screenshot({ path: `/home/user/tour/${name}.png`, fullPage: !!full });
    shots.push(name);
  };
  await p.goto(BASE + '/play/detective/', { waitUntil: 'networkidle' });
  await p.waitForTimeout(900);
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: 'networkidle' });
  await p.waitForTimeout(1400);
  await shot('01-landing');

  await p.locator('[data-dt=enter]').first().click();
  await p.waitForTimeout(2500);
  await shot('02-briefing');

  await p.locator('[data-dt=skip]').first().click();
  await p.waitForTimeout(500);
  await p.locator('[data-dt=start]').first().click();
  await p.waitForTimeout(900);
  await shot('03-suspects');

  await p.locator('[data-suspect=wife]').first().click();
  await p.waitForTimeout(900);
  await shot('04-gate');
  await solveGate(p);
  await p.waitForTimeout(600);
  await shot('05-interview');

  // Ask every question
  for (let i = 0; i < 8; i++) {
    const q = p.locator('.dt-question:not([disabled])').first();
    if (!(await q.count())) break;
    await q.click(); await p.waitForTimeout(1400);
    if (i === 0) await shot('06-answer');
  }
  await p.waitForTimeout(400);
  await shot('07-interview-done', true);

  const nb = p.locator('button', { hasText: 'Open the notebook' });
  if (await nb.count()) { await nb.first().click(); await p.waitForTimeout(900); await shot('08-notebook', true); }

  console.log('survived to:', await p.evaluate(() => (document.getElementById('dt-root')?.innerText || '').slice(0, 80)));
  console.log('shots:', shots.join(', '));
  await b.close();
})();
