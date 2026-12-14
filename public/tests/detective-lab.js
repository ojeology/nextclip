/* The laboratory's findings, as a unit.
 *
 * The rule this protects: every finding must come out of a statement the player
 * collected, and the four readings offered must be FOUR DISTINCT ANSWERS - not
 * three answers and a truncated string, and never two ways of saying the same
 * place. That second half is what a browser test cannot see.
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) pass++;
  else { fail++; console.log('  FAIL  ' + name + (detail ? '  —  ' + detail : '')); }
}

const CASE = JSON.parse(fs.readFileSync(
  path.join(__dirname, '../assets/detective/data/cases/case-001.json'), 'utf8'));

/* Every statement in the case, standing in for a player who has taken them all. */
const ALL = [];
CASE.suspects.forEach(sus => {
  ['first', 'second'].forEach(k => {
    (sus.interviews[k] || []).forEach(q => {
      ALL.push({ id: q.id, suspect: sus.id, answer: q.a });
    });
  });
});

global.BRYMEDetectiveState = {
  allStatements: () => ALL,
  statementsFor: () => ALL
};

const evPath = require.resolve('../assets/detective/engine/evidence.js');
delete require.cache[evPath];
require(evPath);
global.BRYMEEvidence = require(evPath);

const labPath = require.resolve('../assets/detective/engine/lab.js');
delete require.cache[labPath];
const Lab = require(labPath);

const pool = Lab.buildPool(CASE, 1);
const pool2 = Lab.buildPool(CASE, 2);

ok('pool: round 1 draws from the first interviews', pool.length > 0, String(pool.length));
ok('pool: round 2 draws from the second interviews', pool2.length > 0, String(pool2.length));
ok('pool: every finding carries the sentence it came from',
  pool.every(p => p.answer && p.answer.length > 10));
ok('pool: every finding names its witness', pool.every(p => p.witnessName));
ok('pool: findings are de-duplicated',
  new Set(pool.map(p => p.statementId + '|' + p.event + '|' + p.value)).size === pool.length);

/* ROUND 2 MUST NOT LEAK ROUND 1. The second interviews are a different set of
 * statements; a round-2 finding built from a first-interview sentence would let
 * the player analyse something they have not been given yet. */
const firstIds = new Set(pool.map(p => p.statementId));
const secondOnly = pool2.filter(p => firstIds.has(p.statementId));
ok('pool: round 2 does not analyse first-round statements', secondOnly.length === 0,
  secondOnly.map(p => p.statementId).join(','));

/* NOTHING COLLECTED -> NOTHING TO ANALYSE. */
{
  /* lab.js resolves State once, when the module is evaluated - exactly as the
   * page does at boot. Replacing the global would not reach it, so the existing
   * object is mutated instead. (A test that swapped the global would have passed
   * while proving nothing.) */
  const S = global.BRYMEDetectiveState;
  const realAll = S.allStatements, realFor = S.statementsFor;
  S.allStatements = () => [];
  S.statementsFor = () => [];
  const empty = Lab.buildPool(CASE, 1);
  ok('pool: a player who has taken no statements has an empty lab', empty.length === 0,
    String(empty.length));
  S.allStatements = realAll;
  S.statementsFor = realFor;
}

/* THE FOUR READINGS.
 *
 * Rendered into a fake DOM would be ideal; instead the module is asked to build
 * a finding against a minimal document and the resulting buttons are inspected.
 * What matters is only the visible text of each option. */
function fakeDom() {
  function mk(tag) {
    const node = {
      tagName: tag, className: '', children: [], style: {}, disabled: false,
      appendChild(c) { this.children.push(c); return c; },
      setAttribute(k, v) { this[k] = v; },
      removeChild() {}, focus() {},
      addEventListener() {},                       /* the test never clicks */
      classList: {
        add() {}, remove() {}, contains() { return false; }
      },
      querySelectorAll() { return []; },
      get textContent() {
        if (this._t !== undefined) return this._t;
        return this.children.map(c => c.textContent || '').join('');
      },
      set textContent(v) { this._t = v; this.children = []; }
    };
    return node;
  }
  global.document = { createElement: mk, createTextNode: t => ({ textContent: t, children: [] }) };
  return mk;
}
fakeDom();

/* Collect every option label rendered for a finding. */
function optionLabels(item) {
  const seen = [];
  const fakeContainer = (function () {
    const root = global.document.createElement('div');
    return root;
  })();
  const card = Lab.mountFinding(fakeContainer, item, CASE, pool, () => {});
  (function walk(n) {
    if (!n) return;
    if (n.className && String(n.className).indexOf('dt-find-opt') !== -1) {
      const v = (n.children || []).filter(c => String(c.className).indexOf('dt-find-opt-v') !== -1)[0];
      if (v) seen.push(v.textContent);
    }
    (n.children || []).forEach(walk);
  })(card || fakeContainer);
  return seen;
}

let checked = 0, bad = [];
pool.slice(0, 25).forEach(item => {
  const labels = optionLabels(item);
  if (!labels.length) return;
  checked++;
  if (labels.length !== 4) bad.push('not four options: ' + labels.join(' / '));
  const lowered = labels.map(l => l.toLowerCase().trim());
  if (new Set(lowered).size !== lowered.length) bad.push('duplicate option: ' + labels.join(' / '));
  labels.forEach(l => {
    if (!l || !l.trim()) bad.push('empty option label');
    if (/^\d{1,2}$/.test(l.trim()) && item.kind === 'object')
      bad.push('a bare numeral in a count question: ' + labels.join(' / '));
    if (/^\s*(dining|kitchen|pantry|gate|study)\s*$/i.test(l.trim()) && /dining/i.test(l.trim()))
      bad.push('a truncated place: ' + labels.join(' / '));
  });
});
ok('readings: every finding offers four options', checked > 0 && bad.filter(b => b.startsWith('not four')).length === 0,
  bad.filter(b => b.startsWith('not four')).join(' | '));
ok('readings: no two options say the same thing',
  bad.filter(b => b.startsWith('duplicate')).length === 0,
  bad.filter(b => b.startsWith('duplicate')).slice(0, 2).join(' | '));
ok('readings: no bare numerals in count questions',
  bad.filter(b => b.startsWith('a bare numeral')).length === 0,
  bad.filter(b => b.startsWith('a bare numeral')).slice(0, 2).join(' | '));
ok('readings: no truncated place names',
  bad.filter(b => b.startsWith('a truncated place')).length === 0,
  bad.filter(b => b.startsWith('a truncated place')).slice(0, 2).join(' | '));

/* Time readings must be near-misses, not random hours - a player has to be able
 * to confuse 7:15 with 7:20 for the question to be worth asking. */
{
  const t = pool.filter(p => p.kind === 'time')[0];
  const labels = optionLabels(t);
  ok('readings: a time question offers times', labels.length === 4 &&
    labels.filter(l => /\d|quarter|nine|seven|eight/.test(l)).length === 4,
    labels.join(' / '));
}

console.log('\nlab: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
