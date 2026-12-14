/* Smoke test the public hub, guide and real case boot, with and without JS. */
const { chromium } = require('playwright');
const assert = require('assert');
(async () => {
  const browser = await chromium.launch({ headless: true });
  const base = process.env.BRYME_TEST_URL || 'http://127.0.0.1:4173';
  try {
    for (const width of [390, 1440]) {
      const context = await browser.newContext({viewport: {width, height: 900}});
      await context.route('**/*', route => {
        const url = new URL(route.request().url());
        return ['127.0.0.1', 'localhost'].includes(url.hostname) ? route.continue() : route.abort();
      });
      const page = await context.newPage();
      for (const path of ['/play/', '/play/daily-challenge/', '/play/detective/']) {
        const response = await page.goto(base + path, { waitUntil: 'domcontentloaded' });
        assert.strictEqual(response.status(), 200, path);
        await page.locator('.pl-explainer').waitFor({state:'visible'});
        assert((await page.locator('.pl-explainer').innerText()).length > 1200, path);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert(overflow <= 2, `${path} at ${width}: overflow ${overflow}`);
        if (path !== '/play/detective/') {
          const text = await page.locator('main').innerText();
          assert(!/resets daily|three word challenges every day|levels across 3 games/i.test(text));
        }
      }
      await page.locator('[data-dt="enter"]').waitFor({state:'visible', timeout:15000});
      await page.locator('[data-dt="enter"]').click();
      await page.waitForFunction(() => !document.querySelector('[data-dt="enter"]'));
      assert(await page.locator('.pl-explainer').isVisible(), 'case guide remains available after entering');
      await context.close();
      console.log('PASS public play guides, case boot and entry at', width);
    }
    const nojs = await browser.newContext({javaScriptEnabled:false});
    const page = await nojs.newPage();
    await page.goto(base + '/play/detective/', {waitUntil:'domcontentloaded'});
    assert(await page.locator('.pl-explainer').isVisible());
    assert((await page.locator('noscript').count()) > 0);
    await nojs.close();
    console.log('PASS case instructions available without JavaScript');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
