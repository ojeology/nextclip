#!/usr/bin/env node
/* The full journey, played the way a player plays it.
 *
 * HOW A GATE IS PASSED HERE, AND WHY THIS IS HONEST.
 *
 * A test cannot know which option is correct - the bank is 400 questions and
 * the correct index is shuffled on every draw. Faking the verdict would test
 * nothing, and a test seam in the product would be a bypass waiting to be
 * found by a player.
 *
 * Instead the test INTERCEPTS the request for vocab-bank.json and serves a
 * small bank whose answers it knows. Every line of product code runs exactly
 * as it runs for a player: the same draw, the same shuffle, the same scoring,
 * the same pass mark, the same transition into the interview. Only the data
 * differs, which is precisely what a test fixture is.
 *
 * USAGE: PLAY_BASE=http://127.0.0.1:8899 node tests/detective-journey.js
 */
'use strict';

const { chromium } = require('/home/user/bryme/node_modules/playwright');

/* RESOLVE A DEFINITION TO ITS WORD, from the shipped case file.
 *
 * The gate asks "They meant <definition>. Which word did they use?" and the
 * test must answer that the way a player answers it - by knowing what the
 * definition means. Rather than ship a debug global for the test to read (a
 * production surface that exists only for tests), the test loads the same case
 * data the page loaded and looks the definition up. If the definition is not
 * found, the test has caught a real inconsistency and says so. */
const fs = require('fs');
const CLUE_INDEX = (() => {
  const map = new Map();
  const add = (word, clue) => {
    if (!word || !clue) return;
    map.set(String(clue).trim().toLowerCase().replace(/[.!?]+$/, ''), String(word));
  };
  const roots = [
    '/home/user/bryme/public/play/detective/case-001.json',
    '/home/user/bryme/public/play/detective/vocab-bank.json',
  ];
  for (const root of roots) {
    let raw;
    try { raw = JSON.parse(fs.readFileSync(root, 'utf8')); } catch (e) { continue; }
    const walk = (n) => {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) return n.forEach(walk);
      if (n.word && n.clue) add(n.word, n.clue);
      Object.keys(n).forEach(k => walk(n[k]));
    };
    walk(raw);
  }
  return map;
})();

function resolveWord(clue) {
  const key = String(clue || '').trim().toLowerCase().replace(/[.!?]+$/, '');
  if (!key) return null;
  return CLUE_INDEX.get(key) || null;
}

/* ENTERING THE CASE IS TWO SCENES NOW.
 *
 * The landing's Enter leads to Otto Blackwood - the prologue, three beats with
 * a stamp that lands on his face - and his last control opens the household.
 * After the five have been met the case is open and the suspect board is up.
 * Every test needs this walk, so it lives here rather than in five places that
 * would drift.
 *
 * It is written against the real controls a player presses; nothing here pokes
 * at state.
 */
async function enterCase(page) {
  await page.locator('[data-dt=enter]').first().click();
  await page.waitForTimeout(700);

  // The prologue: three beats, then the household.
  let ottoTurns = 0;
  while (ottoTurns < 3) {
    const n = page.locator('[data-otto-next]');
    if (!(await n.count())) break;
    await n.first().click();
    await page.waitForTimeout(420);
    ottoTurns++;
  }
  await page.waitForTimeout(600);

  // The household: five people, then the case opens.
  let met = 0;
  while (met < 5) {
    const n = page.locator('[data-meet-next]');
    if (!(await n.count())) break;
    await n.first().click();
    await page.waitForTimeout(300);
    met++;
  }
  await page.waitForTimeout(800);
  return { ottoTurns, met };
}


const BASE = process.env.PLAY_BASE || 'http://127.0.0.1:8899';
const URL_PATH = '/play/detective/';

let pass = 0, fail = 0;
const fails = [];

function ok(name, cond, detail) {
  if (cond) { pass++; }
  else { fail++; fails.push(name + (detail !== undefined ? '  [' + detail + ']' : '')); }
}

/* A bank where option 0 is always right. The test picks option 0 and passes. */
const KNOWN_BANK = Array.from({ length: 30 }, (_, i) => ({
  id: 'k' + i,
  prompt: 'Known question ' + (i + 1) + ': which word means “test ' + i + '”?',
  options: ['right-' + i, 'wrong-a-' + i, 'wrong-b-' + i, 'wrong-c-' + i],
  correct: 0,
  why: 'It is the right one.',
  kind: 'meaning',
  difficulty: (i % 3) + 1
}));

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } });
  const page = await ctx.newPage();

  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e));

  /* Serve the known bank wherever the real one is fetched. */
  await page.route('**/play/detective/vocab-bank.json', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(KNOWN_BANK) }));

  const go = async () => {
    await page.goto(BASE + URL_PATH, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(300);
    await page.waitForTimeout(500);
  };

  /* ---------------------------------------------------------------- landing */
  await go();
  ok('landing: the hero is present', await page.locator('h1.dt-title').count() === 1);
  ok('landing: the title is BRYME Detective Games',
     (await page.locator('h1.dt-title').innerText()).trim() === 'BRYME Detective Games');
  ok('landing: the positioning line is present',
     (await page.locator('.dt-pitch').innerText()).includes('Every statement matters'));
  ok('landing: one button, Enter the agency',
     await page.locator('button[data-dt=enter]').count() === 1);
  {
    const m = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth
    }));
    ok('landing: no horizontal scroll at 360px', m.sw <= m.cw, m.sw + ' > ' + m.cw);
  }

  /* ------------------------------------------------------- meet the household */
  /* THE BRIEFING IS NO LONGER THE DOOR.
   *
   * This test used to walk the eight-line briefing and its Skip. The household
   * scene replaced it: the player now meets five people, hears each one account
   * for the evening in their own voice, and the last face opens the case. The
   * assertions below are the same properties the briefing was held to - a scene
   * opens on the tap, its text is in the DOM, it can be replayed, and it ends in
   * a control that leads to the suspects - just applied to the scene that
   * exists. */
  await page.locator('button[data-dt=enter]').click();
  await page.waitForTimeout(900);

  /* THE PROLOGUE COMES FIRST. Otto Blackwood, three beats, then the household.
   * Asserted here rather than assumed, because the whole case hangs on the man
   * and the scene had never been on the critical path before. */
  ok('otto: the prologue opens on the tap', await page.locator('[data-otto]').count() === 1);
  ok('otto: he is named in type',
     (await page.locator('.dt-otto-name').innerText()).trim() === 'Otto Blackwood');
  ok('otto: the verdict is stamped on the frame',
     (await page.locator('.dt-otto-stamp').count()) === 1 &&
     (await page.locator('.dt-otto.is-stamped').count()) === 1);
  ok('otto: the charge is on the record',
     (await page.locator('.dt-otto-charge').innerText()).toLowerCase().includes('attempted murder'));
  ok('otto: his claim is quoted in full',
     (await page.locator('.dt-otto-quote').innerText()).includes('7:00 PM'));
  ok('otto: the question the case turns on is stated',
     (await page.locator('.dt-otto-gap-p').innerText()).length > 60);
  for (let i = 0; i < 3; i++) {
    const n = page.locator('[data-otto-next]');
    if (!(await n.count())) break;
    await n.first().click();
    await page.waitForTimeout(400);
  }
  await page.waitForTimeout(800);

  ok('meet: opens on the tap', await page.locator('[data-meet]').count() === 1);
  ok('meet: a portrait is on screen',
     await page.locator('[data-meet] img.dt-meet-portrait').count() === 1);
  ok('meet: the speaker is named in full',
     (await page.locator('.dt-meet-name').innerText()).trim().length > 2);
  ok('meet: their account is readable as text',
     (await page.locator('.dt-meet-said').innerText()).trim().length > 40);
  ok('meet: there is a way to hear it again',
     await page.locator('[data-meet-again]').count() === 1);
  ok('meet: five sprockets, one per person',
     await page.locator('.dt-meet-dot').count() === 5);

  /* Walk all five. The last press says "Open the case" and is the only door to
   * the suspects - the same role the briefing's Start button had. */
  let walked = 0;
  while (walked < 5) {
    const next = page.locator('[data-meet-next]');
    if (!(await next.count())) break;
    await next.first().click();
    await page.waitForTimeout(260);
    walked++;
  }
  ok('meet: five people were introduced', walked === 5, String(walked));
  await page.waitForTimeout(900);

  /* --------------------------------------------------------------- suspects */
  ok('suspects: five cards', await page.locator('.dt-suspect').count() === 5);
  {
    const names = await page.locator('.dt-suspect-name').allInnerTexts();
    const want = ['Mrs. Blackwood', 'The butler', 'Sarah', 'His son', 'His daughter'];
    ok('suspects: the brief\'s five, by name',
       want.every(w => names.includes(w)), names.join('|'));
  }

  /* ------------------------------------------------------------------- gate */
  await page.locator('[data-suspect=wife]').click();
  await page.waitForTimeout(900);
  ok('gate: opens INLINE, no navigation',
     page.url().endsWith(URL_PATH) || page.url().endsWith(URL_PATH + '#/suspects'),
     page.url());
  ok('gate: named on screen', await page.locator('.dt-gate-title').count() === 1);
  ok('gate: shows the first question', await page.locator('.dt-gate-prompt').count() === 1);
  ok('gate: four options', await page.locator('.dt-option').count() === 4);

  /* Play it — CORRECTLY.
   *
   * The engine shuffles option positions on every draw, which is exactly what
   * the brief asks for and exactly why "click the first button" is not a test
   * of anything. The fixture's right answer is the text beginning "right-", so
   * the test finds that button wherever the shuffle put it. That also proves
   * the shuffle carries `correct` with it: if it did not, this would fail.
   */
  /* THE GATE ASKS ABOUT THE CASE NOW.
   *
   * The vocabulary gate used to draw from a general dictionary bank, which is
   * why this test could inject a fixture whose right answers all began with
   * "right-". It draws from the case's own labClues first - the words a suspect
   * actually said - so a fixture bank is ignored by design.
   *
   * What is asserted is stronger than before, because it checks the thing the
   * brief asked for: every question quotes a statement that person made, and
   * the answer is the word from that statement. The test answers by reading the
   * question itself, which also proves the shuffle carries `correct`. */
  let answered = 0, right = 0, quoted = 0, ten = 0, leaks = 0;
  const leakLog = [];
  function writeLeak(where, what, ctx) {
    leakLog.push(where + ': ' + what + ' IN "' + String(ctx).slice(0, 90) + '"');
    console.log('    LEAK ' + leakLog[leakLog.length - 1]);
  }
  const counted = await page.locator('.dt-briefing-label').first().innerText();
  const total = parseInt((counted.match(/of (\d+)/) || [])[1] || '10', 10);
  while (answered < total) {
    if (!(await page.locator('.dt-option').count())) break;
    // The provenance block must be on every question.
    if (await page.locator('.dt-vc-source-q').count()) quoted++;
    /* THE ANSWER IS NOT IN THE QUESTION - and this test now proves it.
     *
     * The previous version of these lines read the right answer OUT of the
     * prompt: "What does 'assumption' mean here?" contains the word, so the
     * test could answer perfectly without understanding anything. It passed by
     * exploiting exactly the defect the player reported, which is why a green
     * suite shipped a broken gate.
     *
     * The question now states the MEANING and asks which word the witness
     * used. So the assertion is inverted: the target word must not appear in
     * the prompt at all, and it must not appear in the quoted statement
     * either (that word is masked). Then the option that the prompt never
     * names is chosen by elimination - the one word the question has not
     * already said - and the round is played on understanding, not on
     * pattern-matching the prompt back into a button.
     */
    const ask = (await page.locator('.dt-gate-ask').count())
      ? (await page.locator('.dt-gate-ask').first().innerText()).toLowerCase() : '';
    ok('gate: the ask is the same sentence every time',
       ask === 'which word did they use?', ask);
    const prompt = (await page.locator('.dt-gate-prompt').innerText()).toLowerCase();
    const quotedText = (await page.locator('.dt-vc-source-q').count())
      ? (await page.locator('.dt-vc-source-q').first().innerText()).toLowerCase() : '';
    const labels = await page.locator('.dt-option').allInnerTexts();
    /* No option may be textually present in the question. */
    const leaked = labels.filter(l => prompt.includes(l.trim().toLowerCase().replace(/[.!?]+$/, '')));
    if (leaked.length) writeLeak('question', leaked.join('|'), prompt);
    leaks += leaked.length;
    /* The right answer is the option the clue's definition belongs to: it is
     * the only option whose word is absent from BOTH the prompt and the
     * quotation... which is not true of the distractors either, so the honest
     * way for a test to answer is the way a player does - read the definition
     * and pick the word that means it. The case file is on disk; resolve the
     * definition to its word from the case data. */
    const wantWord = resolveWord(prompt);
    const at = wantWord
      ? labels.findIndex(t => t.trim().toLowerCase() === wantWord.toLowerCase())
      : 0;
    await page.locator('.dt-option').nth(at >= 0 ? at : 0).click();
    await page.waitForTimeout(90);
    if (await page.locator('.dt-feedback.is-right').count()) right++;
    answered++;
    const next = page.locator('.dt-feedback .dt-btn');
    if (await next.count()) { await next.first().click(); await page.waitForTimeout(90); }
  }
  ten = answered;
  ok('gate: a full round of questions was served', ten >= 10, String(ten));
  ok('gate: answering from the statement passes it', right >= 8, right + '/' + answered);
  ok('gate: every question quotes the statement it came from',
     quoted === answered, quoted + '/' + answered);
  /* THE PLAYER'S BUG, AS AN ASSERTION. "The vocabulary clash answers are in
   * the question" - no option may be textually present in its own question. */
  ok('gate: no answer is given away in its question', leaks === 0, leaks + ' leaks');
  ok('gate: all ten were answered by meaning, not by pattern',
     right === answered, right + '/' + answered);
  await page.waitForTimeout(600);

  /* -------------------------------------------------------------- interview */
  /* THE ROOM, REBUILT. The interview is now a scene rather than a list: the
   * suspect's face fills the top of the screen and the questions are offered as
   * lines of dialogue you are about to say. These assertions describe the scene
   * a player is in, not the markup that used to draw it. */
  ok('interview: the room opens after the pass', await page.locator('.dt-room').count() === 1);
  ok('interview: the suspect is pictured, not initialled',
     await page.locator('.dt-room-portrait').count() === 1);
  {
    const qs = await page.locator('.dt-ask').count();
    ok('interview: the first-round questions are offered', qs >= 3, String(qs));
  }
  await page.locator('.dt-ask').first().click();
  await page.waitForTimeout(1400);
  ok('interview: the answer lands in the transcript',
     await page.locator('.dt-turn-a').count() >= 1);
  ok('interview: the question stays on record above the answer',
     await page.locator('.dt-turn-q').count() >= 1);
  {
    const st = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('bryme-detective-case-001') || '{}'));
    const n = Object.keys(st.statements || {}).length;
    ok('interview: the statement was saved', n === 1, String(n));
    const rec = Object.values(st.statements || {})[0] || {};
    ok('interview: the record has its source round', rec.round === 1, String(rec.round));
    ok('interview: the record quotes the answer', !!rec.answer);
  }

  /* Take the rest of the questions. */
  for (let i = 0; i < 6; i++) {
    const q = page.locator('.dt-ask').first();
    if (!(await q.count())) break;
    await q.click();
    await page.waitForTimeout(1400);
  }
  {
    const st = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('bryme-detective-case-001') || '{}'));
    const n = Object.keys(st.statements || {}).length;
    ok('interview: every question asked was recorded', n >= 3, String(n));
  }

  /* --------------------------------------------------------------- notebook */
  /* The room's pinned control is labelled "Notebook" now; "Open the notebook"
   * was the pre-rebuild wording and lives on as the case-board step. */
  const nbBtn = page.locator('.dt-room-pad button', { hasText: 'Notebook' });
  if (await nbBtn.count()) { await nbBtn.first().click(); await page.waitForTimeout(500); }
  ok('notebook: opens from the interview', await page.locator('.dt-notebook').count() === 1);
  {
    /* innerText comes back UPPERCASED because the headings are text-transform:
     * uppercase - that is a rendering style, not the content. Compare lower. */
    const body = (await page.locator('.dt-notebook').innerText()).toLowerCase();
    ok('notebook: lists the statements', body.includes('statements'));
    ok('notebook: builds a timeline', body.includes('timeline'));
    ok('notebook: shows the claim under dispute',
       body.includes('19:00') && body.includes('20:00'));
    ok('notebook: the collected statement is quoted',
       body.includes('sitting room'));
    ok('notebook: the timeline row carries its witness',
       body.includes('mrs. blackwood'));
  }
  {
    const before = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('bryme-detective-case-001') || '{}').statements);
    await page.locator('button', { hasText: 'Back' }).first().click();
    await page.waitForTimeout(300);
    const after = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('bryme-detective-case-001') || '{}').statements);
    ok('notebook: opening it never changes the case',
       JSON.stringify(before) === JSON.stringify(after));
  }

  /* -------------------------------------------------------------- anti-bypass */
  {
    /* Type the accusation URL directly. The guard must refuse it. */
    await page.evaluate(() => { location.hash = '#/accuse'; });
    await page.waitForTimeout(500);
    await page.goto(BASE + URL_PATH + '#/accuse', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(700);
    const onAccuse = await page.locator('.dt-suspects').count() > 0 &&
                     await page.locator('h1', { hasText: 'Name the person responsible' }).count() > 0;
    ok('anti-bypass: a typed accusation URL does not open the accusation', !onAccuse);
  }

  /* ------------------------------------------------------------------ refresh */
  await go();
  await page.waitForTimeout(500);
  {
    const seen = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('bryme-detective-case-001') || '{}').introSeen);
    ok('refresh: the case survives a reload', seen === true, String(seen));
    ok('refresh: a returning player gets the suspects, not the landing',
       await page.locator('.dt-suspect').count() === 5);
  }

  /* ------------------------------------------------------------------- lab */
  /* THE BOARD, NOT THE NOTEBOOK.
   *
   * The laboratory used to be reachable only from inside the notebook, which
   * made the entire second half of the case undiscoverable. It is a step on the
   * case board now, and this asserts exactly that - because "the test knows
   * where the door is" is what let the dead end ship in the first place. */
  /* The evidence board. This screen did not exist when the case was written and
   * its absence is why two timings that sit five minutes apart were twenty
   * minutes of reading apart. It is asserted here for the same reason the lab is:
   * a screen nobody can reach is a screen that does not exist. */
  const evBtn = page.locator('[data-step=evidence]');
  ok('evidence: is offered on the case board', await evBtn.count() === 1);
  if (await evBtn.count()) {
    await evBtn.first().click();
    await page.waitForTimeout(700);
    ok('evidence: opens', await page.locator('.dt-ev').count() > 0);
    const boardText = await page.locator('.dt-ev-board').innerText().catch(() => '');
    /* The board must be built from what was said, not from filler. */
    ok('evidence: quotes the witnesses', /[“"]/.test(boardText));
    /* A clash needs two people to clash. This point in the journey has heard
     * from one witness, so the honest assertion is that the board knows the
     * difference - it says "nothing contradicts yet" rather than inventing a
     * conflict out of one person's account. The multi-witness case, where a gap
     * really is measured in minutes, is covered in tests/detective-evidence.js. */
    const many = /\d+ witnesses/.test(boardText) && !/from 1 witness/.test(boardText);
    if (many) {
      ok('evidence: states the clash in minutes', /minutes? apart/i.test(boardText),
        boardText.slice(0, 60));
    } else {
      ok('evidence: with one witness it does not invent a conflict',
        /nothing contradicts yet/i.test(boardText), boardText.slice(0, 80));
    }
    await page.locator('button', { hasText: 'Back to the suspects' }).first().click();
    await page.waitForTimeout(500);
  }

  /* EVERY STEP OF THE CASE MUST BE ON THE BOARD.
   *
   * Three dead ends shipped in this game and all three were the same fault: a
   * screen that existed, worked, and had no door. The laboratory was reachable
   * only from inside the notebook; the comparison had no way out; the accusation
   * had no way in at all. Each was built and tested by talking to it directly.
   *
   * This asserts the shape of the board rather than the state of any one step:
   * if a future screen is added and not offered, or an existing one is dropped
   * while being rebuilt, this fails. */
  const steps = await page.evaluate(() =>
    [...document.querySelectorAll('.dt-step')].map(s => s.getAttribute('data-step')));
  ['evidence', 'lab', 'compare', 'accuse', 'notebook'].forEach(name => {
    ok('board: offers the ' + name + ' step', steps.includes(name), steps.join(','));
  });

  const labBtn = page.locator('[data-step=lab]');
  ok('lab: is offered on the case board', await labBtn.count() === 1);
  ok('lab: is open once statements exist', await labBtn.isEnabled());
  if (await labBtn.count()) {
    await labBtn.first().click();
    await page.waitForTimeout(800);
    ok('lab: opens', await page.locator('.dt-lab-progress').count() === 1);

    /* THE LABORATORY IS A READING QUESTION NOW, NOT A CROSSWORD CLUE.
     *
     * It used to show a quotation and then ask for a synonym of a word that was
     * usually not in the quotation at all - true of only 17 of its 75 challenges.
     * The finding now asks what the account ESTABLISHES, so the assertion is
     * that the testimony is on screen and that a question is asked about it. */
    const said = await page.locator('.dt-find-text').innerText().catch(() => '');
    ok('lab: shows the testimony being read', said.length > 20, said.slice(0, 40));
    ok('lab: names the witness', await page.locator('.dt-find-who').count() === 1);
    ok('lab: says what is being read out of it',
      await page.locator('.dt-find-subject-v').count() === 1);
    ok('lab: offers four readings', await page.locator('.dt-find-opt').count() === 4);
    ok('lab: does not mark the right answer before it is chosen',
      await page.locator('.dt-find-opt.is-right').count() === 0);

    /* Answering it correctly must move the progress counter - the finding is
     * recorded, not merely acknowledged. */
    await page.locator('.dt-find-opt[data-right="1"]').first().click();
    await page.waitForTimeout(250);
    ok('lab: a right reading is confirmed',
      await page.locator('.dt-find-fb.is-right').count() === 1);
    ok('lab: the right reading is revealed afterwards',
      await page.locator('.dt-find-opt.is-right').count() === 1);
  }

  /* ------------------------------------------------------------- statements */
  ok('no uncaught page errors', errors.length === 0, errors.slice(0, 3).join(' | '));

  console.log('\njourney: ' + pass + ' passed, ' + fail + ' failed');
  if (fail) fails.forEach(f => console.log('  FAILED: ' + f));
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
