#!/usr/bin/env node
/* THE READING GATE, AS A RULE RATHER THAN A SPOT CHECK.
 *
 * A player reported: "the vocabulary clash answers are in the question". The
 * defect was real and it had three separate causes, all of which shipped:
 *
 *   1. the prompt NAMED the word it was asking for, then printed its
 *      definition beside it;
 *   2. the definition was written as a free-standing vocabulary item, with the
 *      word absent from the statement it was attributed to, so 58 of 75
 *      questions could not be solved from the evidence at all;
 *   3. once (1) and (2) were fixed, a distractor could still be printed in the
 *      quotation above the options, filling the same gap the answer fills.
 *
 * This file asserts the invariants that make the mechanic mean something, over
 * EVERY question the gate can generate - not a sample. It needs no browser and
 * no server: it reads the built bank and the built case file from disk, so it
 * can run in the ordinary unit suite where a regression is cheap to catch.
 *
 * USAGE: node tests/detective-vocab.js
 */
'use strict';

const fs = require('fs');
const path = require('path');

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) pass++;
  else { fail++; console.log('  FAIL  ' + name + (detail ? '  —  ' + detail : '')); }
}

const ROOT = path.join(__dirname, '..');
const CASE = JSON.parse(fs.readFileSync(
  path.join(ROOT, 'assets/detective/data/cases/case-001.json'), 'utf8'));

/* The gate engine is written for the browser but exports itself under CommonJS
 * for exactly this purpose. */
const Gate = require(path.join(ROOT, 'assets/detective/engine/gate.js'));
ok('engine: buildCaseBank is exported for testing', typeof Gate.buildCaseBank === 'function');

/* ------------------------------------------------------------------ data -- */
/* Every clue must describe a word its own statement actually says. This is the
 * root cause of the reported bug, and it is enforced in the build validator
 * too - here it is enforced against the source the browser reads. */
let clues = 0;
CASE.suspects.forEach(sus => {
  ['first', 'second'].forEach(round => {
    (sus.interviews[round] || []).forEach(q => {
      (q.labClues || []).forEach(c => {
        clues++;
        const inText = new RegExp('\\b' + String(c.word).toLowerCase() + '\\b')
          .test(String(q.a).toLowerCase());
        ok('data: the statement says "' + c.word + '"',
           inText, q.id + ': ' + String(q.a).slice(0, 70));
      });
    });
  });
});
ok('data: the case carries a full clue set', clues >= 75, String(clues));

/* ---------------------------------------------------------------- questions -- */
/* Generate every question the gate can serve and hold all of them to the rule.
 * A leak that survives in one of a hundred and fifty questions is still a leak
 * the player will hit, so the loop is exhaustive rather than sampled. */
const questions = [];
CASE.suspects.forEach(sus => {
  [1, 2].forEach(round => {
    (Gate.buildCaseBank(sus, round) || []).forEach(q => {
      questions.push(Object.assign({ suspect: sus.id, round: round }, q));
    });
  });
});
ok('bank: every suspect yields questions in both rounds',
   questions.length >= 100, String(questions.length));

let leaked = 0, inLine = 0, badCount = 0, selfDefined = 0, noQuote = 0;
const examples = [];

questions.forEach(q => {
  const ask = String(q.prompt || '').toLowerCase();
  const line = String(q.fromLine || '').toLowerCase();
  const answer = String(q.word || '').toLowerCase();
  const opts = (q.options || []).map(o => String(o).toLowerCase());

  if (q.options.length !== 4) {
    badCount++;
    if (examples.length < 8) examples.push('count ' + q.suspect + '/' + q.word + '=' + q.options.length);
  }
  if (!q.fromLine) noQuote++;

  /* The answer is never named in the question. */
  if (ask.indexOf(answer) !== -1) {
    leaked++;
    if (examples.length < 8) examples.push('named ' + q.suspect + '/' + q.word);
  }

  opts.forEach(o => {
    const bare = o.replace(/[.!?]+$/, '');
    if (!bare) return;
    /* No option is textually present in the question... */
    if (ask.indexOf(bare) !== -1) {
      leaked++;
      if (examples.length < 8) examples.push('option-in-question ' + bare);
    }
    /* ...and no WRONG option is printed in the quotation, where it would read
     * as the missing word. The answer itself is masked out, so it may not
     * appear either - that is what masking is for. */
    if (o !== answer && new RegExp('\\b' + bare.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(line)) {
      inLine++;
      if (examples.length < 8) examples.push('option-in-quote ' + bare + ' <- ' + q.fromLine.slice(0, 40));
    }
  });

  /* A clue that contains its own answer gives it away by definition. */
  if (ask.indexOf(answer) !== -1) selfDefined++;
});

ok('gate: every question offers exactly four options', badCount === 0, String(badCount));
ok('gate: every question quotes the evidence it comes from', noQuote === 0, String(noQuote));
ok('gate: no option is textually present in its question', leaked === 0,
   leaked + ' of ' + questions.length + (examples.length ? ' — ' + examples.join('; ') : ''));
ok('gate: no wrong option is printed in the quotation', inLine === 0, String(inLine));

/* The masking is the mechanism that keeps the answer out of the quotation. If
 * it silently stopped working - a renamed field, a regex bug - every question
 * above would leak at once, so it is checked directly. */
{
  const q = questions.find(x => x.fromLine && x.word);
  ok('gate: the answer is blanked out of the quoted statement', !!q &&
     !new RegExp('\\b' + String(q.word).toLowerCase() + '\\b').test(String(q.fromLine).toLowerCase()),
     q ? q.word + ' in "' + String(q.fromLine).slice(0, 60) + '"' : 'no question');
}

/* The ask is one constant instruction, so a player learns the mechanic once. */
{
  const asks = new Set(questions.map(q => String(q.prompt || '').split('\n')[0]));
  ok('gate: the instruction is the same sentence on every question',
     asks.size === 1, Array.from(asks).join(' | '));
}

console.log('\nvocab: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
