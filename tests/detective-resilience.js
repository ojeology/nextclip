/* STEP 15: the conditions a real player turns up in.
 *
 * Every one of these is a way the game is played by someone who is not holding
 * a flagship phone on a good connection:
 *
 *   no speech synthesis   - the briefing must become captions, not silence
 *   speech muted          - pressing Mute must not stop the briefing advancing
 *   no localStorage       - the case must still be playable, just not saved
 *   a refresh mid-case    - progress must come back, not restart
 *   a slow/failed fetch   - an honest message, never a blank page
 *
 * The point is not that these are rare. iOS Safari and an ad blocker make
 * "no speech" and "no storage" ordinary, and a case that cannot be played at
 * all in those conditions is a case most of one country cannot play.
 *
 * Run: PLAY_BASE=http://127.0.0.1:8899 node tests/detective-resilience.js
 */
const { chromium } = require('playwright');
const BASE = process.env.PLAY_BASE || 'http://127.0.0.1:8899';
const URL = BASE + '/play/detective/';

let pass = 0, fail = 0;
const ok = (n, c, d) => { c ? (pass++, console.log('  ok   ' + n)) : (fail++, console.log('  FAIL ' + n + ' :: ' + JSON.stringify(d))); };

async function board(browser, init) {
  const p = await (await browser.newContext({ viewport: { width: 360, height: 780 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  if (init) await p.addInitScript(init);
  await p.goto(URL, { waitUntil: 'networkidle' });
  await p.waitForTimeout(1200);
  return { p, errs };
}

(async () => {
  const browser = await chromium.launch();

  /* ---- 1. no speech synthesis at all -------------------------------- */
  {
    const { p, errs } = await board(browser, () => {
      delete window.speechSynthesis;
      Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true });
    });
    await p.locator('[data-dt=enter]').first().click();
    await p.waitForTimeout(1500);
    /* WITHOUT SPEECH SYNTHESIS THE SCENE MUST STILL TELL THE STORY.
     *
     * The household is what plays on the tap now, and every line it speaks is
     * ALSO set in type - that is the whole reason the account is a blockquote
     * and not only a voice. So with speechSynthesis deleted the test asserts the
     * thing a deaf player needs: the account is readable, the controls exist,
     * and the player can walk all five people without a voice ever firing.
     *
     * This replaced an assertion about the eight-line briefing, which is no
     * longer the entrance. */
    const st = await p.evaluate(() => ({
      faces: document.querySelectorAll('[data-meet]').length,
      name: (document.querySelector('.dt-meet-name')?.textContent || ''),
      said: (document.querySelector('.dt-meet-said')?.textContent || ''),
      hasNext: !!document.querySelector('[data-meet-next]'),
      hasAgain: !!document.querySelector('[data-meet-again]'),
    }));
    ok('no speech: the scene still shows the person', st.faces === 1, st.faces);
    ok('no speech: the speaker is named in type', st.name.trim().length > 2, st.name);
    ok('no speech: their account is readable as text', st.said.trim().length > 40, st.said.length);
    ok('no speech: the player is not trapped (Next is present)',
       st.hasNext && st.hasAgain, st);

    // And the five can be walked to the end without a voice.
    let walkedNoVoice = 0;
    while (walkedNoVoice < 5) {
      const n = p.locator('[data-meet-next]');
      if (!(await n.count())) break;
      await n.first().click();
      await p.waitForTimeout(240);
      walkedNoVoice++;
    }
    ok('no speech: all five can be met without a voice', walkedNoVoice === 5, walkedNoVoice);
    ok('no speech: no page errors', errs.length === 0, errs);
    await p.close();
  }

  /* ---- 2. storage refused ------------------------------------------- */
  {
    const { p, errs } = await board(browser, () => {
      // Every write throws, the way Safari does in private browsing.
      const boom = () => { throw new Error('QuotaExceededError'); };
      try { Object.defineProperty(window, 'localStorage',
        { get() { return { getItem: () => null, setItem: boom, removeItem: boom, clear: boom, key: () => null, length: 0 }; },
          configurable: true }); } catch (e) {}
    });
    await p.waitForTimeout(800);
    const st = await p.evaluate(() => ({
      hero: !!document.querySelector('.dt-title'),
      cast: document.querySelectorAll('[data-cast]').length,
      body: (document.body.innerText || '').slice(0, 50),
    }));
    ok('no storage: the landing still renders', st.hero === true, st.body);
    ok('no storage: the cast is still there', st.cast === 5, st.cast);
    // and the game must still be playable through at least the first gate
    const playable = await p.evaluate(() => {
      try { return typeof window.BRYMEDetective.show === 'function'; } catch (e) { return false; }
    });
    ok('no storage: the shell still exposes its API', playable === true, playable);
    ok('no storage: no page errors', errs.length === 0, errs.slice(0, 3));
    await p.close();
  }

  /* ---- 3. a refresh mid-case restores progress ---------------------- */
  {
    const { p } = await board(browser);
    // Walk to the suspects screen the legitimate way.
    await p.locator('[data-dt=enter]').first().click();
    await p.waitForTimeout(900);
    for (let i = 0; i < 5; i++) {
      const n = p.locator('[data-meet-next]');
      if (!(await n.count())) break;
      await n.first().click();
      await p.waitForTimeout(260);
    }
    await p.waitForTimeout(700);
    const before = await p.evaluate(() => ({
      screen: document.querySelector('.dt-screen-title')?.textContent || '',
      introSeen: (() => { try { return !!JSON.parse(localStorage.getItem('bryme-detective-case-001')).introSeen; }
                          catch (e) { return false; } })(),
    }));
    ok('refresh: reaching the suspects screen is recorded', before.introSeen === true, before);
    await p.reload({ waitUntil: 'networkidle' });
    await p.waitForTimeout(1500);
    /* A returning player resumes where they were.
     *
     * The app does this by going STRAIGHT to the suspects board - it does not
     * even show the landing - which is better than the "Go to the suspects"
     * button I first asserted on. So the check is the outcome a player cares
     * about: am I back in the case, and are all five still here, with their
     * progress? Not which of two screens was used to get me there. */
    const after = await p.evaluate(() => ({
      suspects: document.querySelectorAll('[data-suspect]').length,
      onLanding: !!document.querySelector('[data-dt=enter]'),
      body: (document.body.innerText || '').slice(0, 60),
    }));
    ok('refresh: the player comes back into the case, not to the start',
       after.suspects === 5 && after.onLanding === false, after);
    ok('refresh: the five suspects are all still on the board',
       after.suspects === 5, after.suspects);
    await p.close();
  }

  /* ---- 4. the case file will not load ------------------------------- */
  {
    const p = await (await browser.newContext({ viewport: { width: 360, height: 780 } })).newPage();
    await p.route('**/case-001.json', r => r.abort());
    await p.goto(URL, { waitUntil: 'domcontentloaded' });
    await p.waitForTimeout(2500);
    const st = await p.evaluate(() => ({
      body: (document.body.innerText || ''),
      root: document.querySelector('#dt-root')?.children.length,
    }));
    ok('fetch failure: an honest message, not a blank page',
       /did not load|connection|reload/i.test(st.body), st.body.slice(0, 140));
    ok('fetch failure: something is actually rendered', st.root > 0, st.root);
    await p.close();
  }

  console.log(`\nresilience: ${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
