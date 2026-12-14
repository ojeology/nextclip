/* THE ENDGAME, AS RULES.
 *
 * This file guards the flow the player redesigned:
 *
 *   all statements taken
 *     -> "Well done, Detective" reading trial (synonyms/antonyms), 8 of 10 passes
 *     -> the contradictions name the people who have to be questioned again
 *     -> reinvestigate until two remain
 *     -> name one; a wrong name sends you straight back to choose again
 *     -> Otto is freed, narrated, and episode 2 is offered
 *
 * Every one of those is an invariant that a later refactor can quietly break
 * without any single screen looking wrong, so each is asserted here against the
 * real engine files - no browser, no server, so it runs in the ordinary suite.
 *
 * USAGE: node tests/detective-endgame.js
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

const Trial = require(path.join(ROOT, 'assets/detective/engine/trial.js'));
const Ending = require(path.join(ROOT, 'assets/detective/engine/ending.js'));

/* ------------------------------------------------------------- the trial --- */

ok('trial: the bank is on the case file', Array.isArray(CASE.trial.items) &&
   CASE.trial.items.length >= 10, String((CASE.trial.items || []).length));
ok('trial: eight of ten passes', CASE.trial.passMark === 8 && CASE.trial.total === 10,
   CASE.trial.passMark + '/' + CASE.trial.total);
ok('trial: the bucket is always two', CASE.config.bucketSize === 2,
   String(CASE.config.bucketSize));

/* A full paper built from a complete save: ten questions, both kinds, drawn only
 * from statements the player holds. */
const fullSave = { statements: {} };
CASE.suspects.forEach(sus => {
  ['first', 'second'].forEach(rk => {
    (sus.interviews[rk] || []).forEach(q => { fullSave.statements[q.id] = { id: q.id }; });
  });
});
const paper = Trial.buildPaper(CASE, fullSave, 10);
ok('trial: a full paper is ten questions', paper.length === 10, String(paper.length));
ok('trial: the paper is not all one kind',
   paper.some(q => q.ask === 'same') && paper.some(q => q.ask === 'opposite'),
   paper.map(q => q.ask).join(','));
ok('trial: every question comes from a held statement',
   paper.every(q => !!fullSave.statements[q.from]));

/* PROVENANCE. The trial is only a reading test if the sentence is one the
 * witness actually said; a paper that quotes nothing is the vocabulary-quiz
 * defect again in a new costume. */
{
  const index = {};
  CASE.suspects.forEach(sus => {
    ['first', 'second'].forEach(rk => {
      (sus.interviews[rk] || []).forEach(q => { index[q.id] = { q: q, sus: sus }; });
    });
  });
  let missing = 0, notInText = 0;
  CASE.trial.items.forEach(it => {
    const hit = index[it.from];
    if (!hit) { missing++; return; }
    /* The word the question is about must be in the sentence it quotes. */
    if (!new RegExp('\\b' + it.word.toLowerCase() + '\\b').test(hit.q.a.toLowerCase())) notInText++;
  });
  ok('trial: every item quotes a real statement', missing === 0, String(missing));
  ok('trial: every question word is in the sentence it shows', notInText === 0, String(notInText));
}

/* THE ANSWER IS NOT IN THE OFFER. Same rule as the vocabulary gate: no option
 * may repeat the question, and the correct index must point at the answer. */
{
  let leaked = 0, badIndex = 0, dupe = 0;
  CASE.trial.items.forEach(it => {
    const opts = it.options.map(o => String(o).toLowerCase());
    if (new Set(opts).size !== opts.length) dupe++;
    if (opts.indexOf(String(it.word).toLowerCase()) !== -1) leaked++;
    if (!(it.correct >= 0 && it.correct < opts.length)) badIndex++;
  });
  ok('trial: no item offers its own word', leaked === 0, String(leaked));
  ok('trial: no item repeats an option', dupe === 0, String(dupe));
  ok('trial: every item has a valid correct index', badIndex === 0, String(badIndex));
}

/* Shuffling must carry the answer with it. This is the classic way a quiz
 * screen breaks: the options are mixed and the correct index is not remapped. */
{
  let bad = 0;
  for (let seed = 1; seed <= 40; seed++) {
    CASE.trial.items.forEach(it => {
      const shown = Trial.present(it, seed);
      const answer = it.options[it.correct];
      if (shown.options[shown.correct] !== answer) bad++;
    });
  }
  ok('trial: shuffling keeps the right answer attached to its option', bad === 0, String(bad));
}

/* A PAPER CANNOT BE SET FROM NOTHING. If the player holds no statements the
 * screen must refuse rather than invent questions. */
ok('trial: an empty save builds no paper',
   Trial.buildPaper(CASE, { statements: {} }, 10).length === 0);

/* ---------------------------------------------------------- the narrowing --- */

/* The contradictions must decide who comes back. Every statement a rule
 * compares has to belong to somebody, so the reveal can always draw a face. */
{
  const owners = {};
  CASE.suspects.forEach(sus => {
    ['first', 'second'].forEach(rk => {
      (sus.interviews[rk] || []).forEach(q => { owners[q.id] = sus.id; });
    });
  });
  let orphan = 0;
  (CASE.conflictRules || []).forEach(rule => {
    (rule.compare || []).forEach(id => { if (!owners[id]) orphan++; });
  });
  ok('narrow: every compared statement belongs to a suspect', orphan === 0, String(orphan));

  /* The pantry contradiction - the one the solution calls the key - must name
   * exactly two people. That is what makes "until it remains two" possible. */
  const key = (CASE.conflictRules || []).find(r => r.id === CASE.solution.keyContradiction);
  ok('narrow: the key contradiction exists', !!key, CASE.solution.keyContradiction);
  if (key) {
    const people = {};
    key.compare.forEach(id => { people[owners[id]] = 1; });
    ok('narrow: the key contradiction names exactly two people',
       Object.keys(people).length === 2, Object.keys(people).join(','));
    ok('narrow: one of them is the culprit',
       !!people[CASE.solution.culprit], Object.keys(people).join(','));
  }
}

/* --------------------------------------------------------- the final two --- */

ok('final: the case shortlists two', CASE.config.shortlistSize === 2,
   String(CASE.config.shortlistSize));
ok('final: the culprit is a real suspect',
   CASE.suspects.some(s => s.id === CASE.solution.culprit), CASE.solution.culprit);

/* ----------------------------------------------------------- the ending --- */

{
  const script = Ending.buildScript(CASE, { statements: {} }, 'The butler', 1);
  ok('ending: the script is an array of lines', Array.isArray(script) && script.length >= 6,
     String(script.length));
  ok('ending: every line is a whole sentence, not a character',
     script.every(l => typeof l === 'string' && l.length > 20),
     String(Math.min.apply(null, script.map(l => l.length))));
  ok('ending: Otto is freed in the narration',
     script.some(l => /free|walked out|released/i.test(l)), script.join(' | ').slice(0, 90));
  ok('ending: the culprit is named mid-sentence correctly',
     !/It was The /.test(Ending.buildScript(CASE, {}, 'The butler', 1).join(' ')));
  ok('ending: a first-time verdict is not told it took two tries',
     !Ending.buildScript(CASE, {}, 'The butler', 1).join(' ').includes('named the wrong person'));
  ok('ending: a second try is acknowledged',
     Ending.buildScript(CASE, {}, 'The butler', 2).join(' ').includes('named the wrong person'));
}

/* --------------------------------------------------------- state / guards --- */

const State = require(path.join(ROOT, 'assets/detective/engine/state.js'));

/* canEnter is the anti-bypass guard. The endgame must not be reachable by a
 * typed hash: the trial needs the evidence, the comparison needs the trial, and
 * the ending needs a correct verdict. */
{
  function withState(mut) {
    const st = State.blank('case-001');
    st.introSeen = true;
    if (mut) mut(st);
    State.load('case-001');
    /* load() memoises, so drive the guard through a fresh module instance. The
     * simplest honest way is to reset and re-apply. */
    Object.keys(State.state()).forEach(() => {});
    const s = State.state();
    Object.keys(st).forEach(k => { s[k] = st[k]; });
    return s;
  }

  State.setCase(CASE);
  const empty = withState();
  State.reset('case-001');
  State.setCase(CASE);
  const sEmpty = State.state();
  sEmpty.introSeen = true;
  ok('guard: the trial needs the statements', State.canEnter('trial') === false);
  ok('guard: the comparison needs the trial', State.canEnter('compare', { round: 1 }) === false);
  ok('guard: the ending needs a verdict', State.canEnter('ending') === false);

  /* Now hand it the evidence and check the doors open in the right order. */
  CASE.suspects.forEach(sus => {
    (sus.interviews.first || []).forEach(q => { State.state().statements[q.id] = { id: q.id, witness: sus.id, round: 1, answer: q.a }; });
  });
  ok('guard: with every statement taken the trial opens', State.canEnter('trial') === true);
  ok('guard: the comparison is still shut until the trial is passed',
     State.canEnter('compare', { round: 1 }) === false);
  State.state().trial = { passed: true, score: 9, of: 10 };
  State.state().labPassed = { r1: true, r2: true };
  State.state().comparisons = [{ ruleId: 'pantry' }];
  ok('guard: passing the trial opens the comparison', State.canEnter('compare', { round: 1 }) === true);
  ok('guard: the ending is still shut without a verdict', State.canEnter('ending') === false);
  State.state().accusation = { suspectId: 'butler', correct: true, attempts: 1 };
  ok('guard: a correct verdict opens the ending', State.canEnter('ending') === true);
  State.state().accusation = { suspectId: 'son', correct: false, attempts: 1 };
  ok('guard: a wrong verdict does not open the ending', State.canEnter('ending') === false);
}

/* The trial row must not be mistakable for the old "pick three yourself"
 * shortlist: the narrowing comes from the rules, and the rules are in the file. */
ok('narrow: contradictions, not the player, choose who returns',
   (CASE.config && CASE.config.comparisonsToNarrow) >= 1 &&
   (CASE.conflictRules || []).length > 0);

console.log('\nendgame: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
