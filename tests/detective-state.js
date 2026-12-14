#!/usr/bin/env node
/* The anti-bypass guard, tested by trying to bypass it.
 *
 * The brief (Step 4) asks for a unit test that attempts every illegal jump.
 * Each one below is a thing a player can actually do: type the URL, edit the
 * hash, press back, reload mid-case, or hand-edit localStorage. The guard is
 * the only thing standing between the case and a player who has solved nothing
 * and walked into the accusation screen.
 */
'use strict';

const path = require('path');

let pass = 0, fail = 0;
const fails = [];

function ok(name, cond, detail) {
  if (cond) { pass++; }
  else { fail++; fails.push(name + (detail !== undefined ? '  [' + detail + ']' : '')); }
}

/* Fresh module per test: the store keeps state in module scope, so one test
 * leaving an unlock behind would silently satisfy the next one. */
function fresh() {
  const p = path.join(__dirname, '..', 'assets', 'detective', 'engine', 'state.js');
  delete require.cache[require.resolve(p)];
  const S = require(p);
  S.load('case-001');
  return S;
}

/* A player who has done exactly what the case asks, in order. */
function advanced(S) {
  S.state().introSeen = true;
  S.state().suspectsActive = ['wife', 'butler', 'sarah', 'son', 'daughter'];
}

console.log('\n== the guard: every illegal jump is refused ==');

/* ---- 1. A cold visitor cannot reach anything but the landing ------------- */
{
  const S = fresh();
  ok('cold: landing allowed', S.canEnter('landing'));
  ok('cold: suspects refused before the briefing', !S.canEnter('suspects'));
  ok('cold: notebook refused before the briefing', !S.canEnter('notebook'));
  ok('cold: lab refused', !S.canEnter('lab', { round: 1 }));
  ok('cold: compare refused', !S.canEnter('compare', { round: 1 }));
  ok('cold: accuse refused', !S.canEnter('accuse'));
  ok('cold: interview refused', !S.canEnter('interview', { suspectId: 'wife', round: 1 }));
  ok('cold: unknown screen refused', !S.canEnter('cheat'));
}

/* ---- 2. Suspects are open after the briefing, gates are not ------------- */
{
  const S = fresh();
  advanced(S);
  ok('briefed: suspects allowed', S.canEnter('suspects'));
  ok('briefed: still no interview', !S.canEnter('interview', { suspectId: 'wife', round: 1 }));
  ok('briefed: gate needs a target', !S.canEnter('gate', {}));
  ok('briefed: gate for a real suspect allowed',
     S.canEnter('gate', { suspectId: 'wife' }));
  ok('briefed: gate for a made-up suspect refused',
     !S.canEnter('gate', { suspectId: 'stranger' }));
}

/* ---- 3. THE KEY ATTACK: passing someone else's gate --------------------- */
{
  const S = fresh();
  advanced(S);
  S.grantUnlock('wife', 1);
  ok('wrong suspect: wife unlock does not open butler',
     !S.canEnter('interview', { suspectId: 'butler', round: 1 }));
  ok('wrong suspect: wife unlock does open wife',
     S.canEnter('interview', { suspectId: 'wife', round: 1 }));
  ok('wrong round: wife round-1 unlock does not open round 2',
     !S.canEnter('interview', { suspectId: 'wife', round: 2 }));
}

/* ---- 4. Consuming the unlock ------------------------------------------- */
{
  const S = fresh();
  advanced(S);
  S.grantUnlock('wife', 1);
  S.consumeUnlock();
  ok('consumed: re-entry refused without a new gate',
     !S.canEnter('interview', { suspectId: 'wife', round: 1 }));
  ok('consumed: the unlock is cleared from state',
     S.state().unlockedInterview === null);
}

/* ---- 5. The lab cannot be reached with no statements -------------------- */
{
  const S = fresh();
  advanced(S);
  ok('lab before any interview refused', !S.canEnter('lab', { round: 1 }));
  S.saveStatement({ id: 'wife-1a', witness: 'wife', question: 'q', answer: 'a', round: 1 });
  ok('lab allowed once a statement exists', S.canEnter('lab', { round: 1 }));
  ok('round-2 lab still refused before any interview',
     !S.canEnter('lab', { round: 2 }));
}

/* ---- 6. Comparison requires the lab AND the trial ----------------------
 *
 * THE RULE CHANGED ON PURPOSE. This used to assert that the laboratory alone
 * opened the comparison. The endgame now opens with a reading trial - ten
 * synonym/antonym questions taken from the player's own statements, eight to
 * pass - and the comparison is hidden behind it. So the lab is a necessary
 * condition and no longer a sufficient one, and the test says exactly that.
 */
{
  const S = fresh();
  advanced(S);
  S.saveStatement({ id: 'wife-1a', witness: 'wife', question: 'q', answer: 'a', round: 1 });
  S.saveStatement({ id: 'butler-1a', witness: 'butler', question: 'q', answer: 'a', round: 1 });
  ok('compare refused before the lab passes', !S.canEnter('compare', { round: 1 }));
  S.state().labPassed.r1 = true;
  ok('compare still refused after the lab, before the trial',
     !S.canEnter('compare', { round: 1 }));
  S.state().trial = { passed: false, score: 5, of: 10 };
  ok('a failed trial does not open the comparison',
     !S.canEnter('compare', { round: 1 }));
  S.state().trial = { passed: true, score: 8, of: 10 };
  ok('compare allowed after the lab and the trial pass',
     S.canEnter('compare', { round: 1 }));
}

/* ---- 7. Second round and accusation need the full chain ----------------- */
{
  const S = fresh();
  advanced(S);
  S.saveStatement({ id: 'a', witness: 'wife', question: 'q', answer: 'a', round: 1 });
  S.saveStatement({ id: 'b', witness: 'butler', question: 'q', answer: 'a', round: 1 });
  ok('second round refused before comparison', !S.canEnter('second'));
  S.state().comparisons.push({ round: 1 });
  ok('second round refused before a shortlist', !S.canEnter('second'));
  S.state().shortlist = ['wife', 'butler'];
  ok('second round allowed after comparison + shortlist', S.canEnter('second'));

  ok('accuse refused without the round-2 lab', !S.canEnter('accuse'));
  S.state().labPassed.r2 = true;
  ok('accuse allowed after round-2 lab + comparison', S.canEnter('accuse'));
}

/* ---- 8. Statements are append-only ------------------------------------- */
{
  const S = fresh();
  advanced(S);
  const first = { id: 'wife-1a', witness: 'wife', question: 'Q1', answer: 'A1', round: 1 };
  ok('first save succeeds', S.saveStatement(first) === true);
  const second = { id: 'wife-1a', witness: 'wife', question: 'Q1', answer: 'TAMPERED', round: 1 };
  ok('re-saving the same id is REFUSED', S.saveStatement(second) === false);
  ok('the original answer is intact',
     S.state().statements['wife-1a'].answer === 'A1');
  S.saveStatement({ id: 'wife-2a', witness: 'wife', question: 'Q2', answer: 'A2', round: 2, source: 'second' });
  ok('a round-2 record is a separate record',
     S.statementsFor('wife', 1).length === 1 && S.statementsFor('wife', 2).length === 1);
  ok('round-1 record untouched by round 2',
     S.state().statements['wife-1a'].source === 'first');
}

/* ---- 9. Storage failure does not break the case ------------------------ */
{
  const p = path.join(__dirname, '..', 'assets', 'detective', 'engine', 'state.js');
  delete require.cache[require.resolve(p)];
  const S = require(p);
  global.localStorage = {
    getItem() { throw new Error('SecurityError'); },
    setItem() { throw new Error('QuotaExceeded'); },
    removeItem() { throw new Error('SecurityError'); }
  };
  S.load('case-001');
  ok('unavailable storage: load still returns a usable state', !!S.state());
  ok('unavailable storage: saving a statement still records it in memory',
     S.saveStatement({ id: 'x', witness: 'wife', question: 'q', answer: 'a', round: 1 }) === true);
  ok('unavailable storage: the guard still works',
     (function () { S.state().introSeen = true; return S.canEnter('suspects'); })());
  delete global.localStorage;
}

console.log(pass + ' passed, ' + fail + ' failed');
if (fail) { fails.forEach(f => console.log('  FAILED: ' + f)); process.exit(1); }
