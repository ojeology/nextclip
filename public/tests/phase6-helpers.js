/* Shared Playwright helpers for the Phase Six journey tests.
 *
 * Kept in one file because the same three things are needed by every test:
 * playing a real Clash round, clearing storage, and reading the investigation's
 * own progress record.
 */
const BASE = 'http://localhost:8801';

/* ANSWER A CLASH QUESTION BY OPTION SET, NOT BY STEM.
 *
 * Matching the stem failed intermittently: the same question can render with a
 * different stem wrapper after a re-render, and several bank entries share a
 * generic stem ("Which spelling is correct?"). The option set is unique to a
 * question, so it is what gets matched - and if nothing matches, the helper
 * throws rather than quietly clicking option 0, which is how an earlier version
 * of this harness reported a 0/10 score and looked like a product bug.
 */
async function clickCorrectAnswer(pg) {
  const k = await pg.evaluate(() => {
    const bank = window.BRYME_CLASH_BANK || [];
    const opts = [...document.querySelectorAll('.pl-answer:not([disabled])')];
    if (!opts.length) return -1;
    const seen = opts.map(o => o.textContent.trim()).sort().join('\u0001');
    const hit = bank.find(q =>
      (q.options || []).slice().sort().join('\u0001') === seen);
    if (!hit) return -2;
    const want = hit.options[hit.correct];
    return opts.findIndex(o => o.textContent.trim() === want);
  });
  if (k === -2) throw new Error('no bank entry matched the visible options');
  return k;
}

/* Play a full round on the Clash page. Returns the stored verdict. */
async function playClashRound(pg, { correct = true } = {}) {
  const start = pg.locator('.pl-btn.primary').first();
  if (await start.count() && await start.isEnabled()) {
    await start.click();
    await pg.waitForTimeout(400);
  }
  for (let i = 0; i < 240; i++) {
    const live = pg.locator('.pl-answer:not([disabled])');
    if (await live.count() > 0) {
      let k = 0;
      if (correct) k = await clickCorrectAnswer(pg);
      await live.nth(Math.max(0, k)).click();
      await pg.waitForTimeout(140);
      continue;
    }
    const nx = pg.getByRole('button', { name: /^(Next question|See results)$/i });
    if (await nx.count() > 0 && await nx.first().isEnabled()) {
      const t = (await nx.first().textContent()).trim();
      await nx.first().click();
      await pg.waitForTimeout(180);
      if (/See results/i.test(t)) {
        await pg.waitForTimeout(900);
        return pg.evaluate(() => {
          const raw = localStorage.getItem('bryme.clash.last');
          return raw ? JSON.parse(raw) : null;
        });
      }
      continue;
    }
    await pg.waitForTimeout(160);
  }
  throw new Error('clash round did not finish');
}

/* Clear everything this feature writes, so a test starts from zero. */
async function resetAll(pg) {
  await pg.evaluate(() => {
    localStorage.removeItem('bryme.investigation.v1');
    localStorage.removeItem('bryme.clash.last');
  });
}

module.exports = { BASE, playClashRound, resetAll, clickCorrectAnswer };
