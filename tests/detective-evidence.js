/* The evidence board, as a unit.
 *
 * WHY THIS TEST IS PURE AND NOT A BROWSER RUN
 *
 * The board's whole value is in judgements that are easy to get subtly wrong:
 * what counts as a conflict, which clock format a person can actually read, and
 * whether two readings are five minutes or five hours apart. Those are decided
 * in three small functions. A browser test can only see that words appeared on a
 * screen; these assert what the words MEAN.
 *
 * The bug this file was written for: the board called any group with two
 * differing values a conflict, so one witness giving two times for two places
 * was reported as though two people had contradicted each other. On a screen
 * whose entire purpose is telling a player where to press, an accusation that
 * is not an accusation is worse than nothing.
 */
'use strict';

const assert = require('assert');

/* evidence.js attaches to globalThis when it is not require()d by name, so the
 * module is loaded the same way the page loads it - and a state stub stands in
 * for the player's collected statements. */
function load(stateStatements) {
  global.BRYMEDetectiveState = {
    allStatements: () => stateStatements,
    statementsFor: () => stateStatements
  };
  const path = require.resolve('../assets/detective/engine/evidence.js');
  delete require.cache[path];
  const mod = require(path);
  /* The module publishes through module.exports under Node and through
   * root.BRYMEEvidence in a browser. Read whichever it gave us. */
  return mod && mod.buildEvidence ? mod : global.BRYMEEvidence;
}

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; }
  else { fail++; console.log('  FAIL  ' + name + (detail ? '  —  ' + detail : '')); }
}

/* ------------------------------------------------------------- clock text -- */

{
  const E = load([]);
  ok('clock: 19:15 reads as 7:15 PM', E.clockText('19:15') === '7:15 PM', E.clockText('19:15'));
  ok('clock: 09:05 keeps the leading zero', E.clockText('09:05') === '9:05 AM', E.clockText('09:05'));
  ok('clock: midnight is 12:00 AM', E.clockText('00:00') === '12:00 AM', E.clockText('00:00'));
  ok('clock: noon is 12:00 PM', E.clockText('12:00') === '12:00 PM', E.clockText('12:00'));
  ok('clock: 23:59 is 11:59 PM', E.clockText('23:59') === '11:59 PM', E.clockText('23:59'));
  ok('clock: nonsense passes through untouched', E.clockText('late') === 'late');
  ok('clock: an impossible hour is not reformatted', E.clockText('31:00') === '31:00');
}

/* --------------------------------------------------------------- distances -- */

{
  const E = load([]);
  ok('span: five minutes', E.spanText(19 * 60 + 15, 19 * 60 + 20) === '5 minutes apart',
    E.spanText(1155, 1160));
  ok('span: one minute is singular', E.spanText(600, 601) === '1 minute apart');
  ok('span: an hour and a half', E.spanText(600, 690) === '1 hour 30 minutes apart',
    E.spanText(600, 690));
  ok('span: two hours exactly', E.spanText(600, 720) === '2 hours apart', E.spanText(600, 720));
  ok('span: same time has no gap', E.spanText(600, 600) === 'no gap at all');
  ok('span: order does not matter', E.spanText(720, 600) === E.spanText(600, 720));
}

/* ------------------------------------------------------------- conflict law -- */

/* Two witnesses, two times, one event - a real disagreement. */
{
  const stmts = [{ id: 'a' }, { id: 'b' }];
  const E = load(stmts);
  const CASE = {
    suspects: [
      { name: 'Wife', interviews: { first: [
        { id: 'a', a: 'He left at 7:15.', facts: [{ kind: 'time', event: 'left', value: '19:15' }] }
      ] } },
      { name: 'Butler', interviews: { first: [
        { id: 'b', a: 'He left at 7:20.', facts: [{ kind: 'time', event: 'left', value: '19:20' }] }
      ] } }
    ]
  };
  const ev = E.buildEvidence(CASE);
  const g = ev.groups.filter(x => x.event === 'left')[0];
  ok('conflict: two witnesses disagreeing is a conflict', g && g.conflict === true);
  ok('conflict: the gap is measured', g && g.gapText === '5 minutes apart', g && g.gapText);
  ok('conflict: both accounts are kept', g && g.distinct.length === 2);
  ok('conflict: both witnesses are named', g && g.witnesses.length === 2);
}

/* ONE witness, two places, two times - a sequence, not a contradiction. This is
 * the regression that started the file. */
{
  const stmts = [{ id: 'a' }, { id: 'b' }];
  const E = load(stmts);
  const CASE = {
    suspects: [
      { name: 'Butler', interviews: { first: [
        { id: 'a', a: 'At the gate.', facts: [{ kind: 'place', event: 'where', value: 'main gate' }] },
        { id: 'b', a: 'In the pantry.', facts: [{ kind: 'place', event: 'where', value: 'pantry' }] }
      ] } }
    ]
  };
  const ev = E.buildEvidence(CASE);
  const g = ev.groups.filter(x => x.event === 'where')[0];
  ok('sequence: one witness in two places is NOT a conflict', g && g.conflict === false);
  ok('sequence: no gap is invented for it', g && !g.gapText);
  ok('sequence: it is not counted in the conflict total', ev.conflicts.length === 0);
}

/* Two witnesses, SAME value - agreement. */
{
  const stmts = [{ id: 'a' }, { id: 'b' }];
  const E = load(stmts);
  const CASE = {
    suspects: [
      { name: 'Wife', interviews: { first: [
        { id: 'a', a: 'Two glasses.', facts: [{ kind: 'object', event: 'glasses', value: '2' }] }
      ] } },
      { name: 'Sarah', interviews: { first: [
        { id: 'b', a: 'Two places.', facts: [{ kind: 'object', event: 'glasses', value: '2' }] }
      ] } }
    ]
  };
  const ev = E.buildEvidence(CASE);
  const g = ev.groups.filter(x => x.event === 'glasses')[0];
  ok('agreement: same answer twice is not a conflict', g && g.conflict === false);
  ok('agreement: it is one finding, not two', g && g.distinct.length === 1);
  ok('agreement: the count shows both accounts', g && g.distinct[0].count === 2,
    g && String(g.distinct[0].count));
  ok('agreement: both names are listed', g && g.distinct[0].rows.length === 2);
}

/* THE RULE THAT MUST NEVER BREAK: uncollected statements are invisible. */
{
  const stmts = [{ id: 'a' }];                    /* only 'a' has been collected */
  const E = load(stmts);
  const CASE = {
    suspects: [
      { name: 'Wife', interviews: { first: [
        { id: 'a', a: 'Said.', facts: [{ kind: 'time', event: 'left', value: '19:15' }] }
      ] } },
      { name: 'Butler', interviews: { first: [
        { id: 'b', a: 'Not yet taken.', facts: [{ kind: 'time', event: 'left', value: '19:20' }] }
      ] } }
    ]
  };
  const ev = E.buildEvidence(CASE);
  const g = ev.groups.filter(x => x.event === 'left')[0];
  ok('privacy: an uncollected statement is not on the board',
    g && g.rows.length === 1, g && String(g.rows.length));
  ok('privacy: an uncollected statement cannot create a conflict',
    g && g.conflict === false);
}

/* Nothing collected at all - an empty board, not an error. */
{
  const E = load([]);
  const ev = E.buildEvidence({ suspects: [{ name: 'X', interviews: { first: [
    { id: 'z', a: 'x', facts: [{ kind: 'time', event: 'e', value: '10:00' }] }
  ] } }] });
  ok('empty: no statements means no groups', ev.groups.length === 0);
  ok('empty: the totals are zero, not undefined', ev.totalFacts === 0 && ev.witnesses === 0);
}

/* Conflicts are ordered ahead of agreements. */
{
  const stmts = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  const E = load(stmts);
  const CASE = {
    suspects: [
      { name: 'A', interviews: { first: [
        { id: 'a', a: 'x', facts: [{ kind: 'place', event: 'agreed', value: 'hall' }] }
      ] } },
      { name: 'B', interviews: { first: [
        { id: 'b', a: 'y', facts: [{ kind: 'place', event: 'agreed', value: 'hall' }] },
        { id: 'c', a: 'z', facts: [{ kind: 'time', event: 'split', value: '20:00' }] }
      ] } },
      { name: 'C', interviews: { first: [
        { id: 'd', a: 'w', facts: [{ kind: 'time', event: 'split', value: '21:00' }] }
      ] } }
    ]
  };
  const ev = E.buildEvidence(CASE);
  ok('order: a conflict is listed before an agreement',
    ev.groups[0].event === 'split', ev.groups.map(g => g.event).join(','));
  ok('order: the conflict total counts only real conflicts', ev.conflicts.length === 1,
    String(ev.conflicts.length));
}

/* Labels - a case written later with unknown events still reads as English. */
{
  const E = load([]);
  ok('label: a known event gets its written label',
    E.labelFor('otto_left') === 'When Otto Blackwood left the house', E.labelFor('otto_left'));
  ok('label: an unknown event is humanised, not shown raw',
    E.labelFor('some_new_event') === 'Some new event', E.labelFor('some_new_event'));
  ok('label: an empty event does not print "undefined"',
    E.labelFor('') === 'Something unrecorded', E.labelFor(''));
}

console.log('\nevidence: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
