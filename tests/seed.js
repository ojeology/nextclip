/* Seed investigation states so stage tests are fast.
 *
 * Mirrors the shape save() writes, including every field loadAll() validates:
 * a statement without a `said` string is DROPPED on read, which is exactly what
 * happened to the first version of this seeder - the board read 0 statements
 * and the lab stayed locked, which looked like a product bug.
 */
const ROUND_ONE = [
  ['otto','otto-s1'],['otto','otto-s2'],['otto','otto-s3'],['otto','otto-s4'],
  ['eleanor','eleanor-s1'],['eleanor','eleanor-s2'],['eleanor','eleanor-s3'],['eleanor','eleanor-s4'],
  ['david','david-s1'],['david','david-s2'],['david','david-s3'],['david','david-s4'],
  ['sarah','sarah-s1'],['sarah','sarah-s2'],['sarah','sarah-s3'],['sarah','sarah-s4'],
  ['thomas','thomas-s1'],['thomas','thomas-s2'],['thomas','thomas-s3'],
];
const ROUND_TWO = [
  ['otto','otto-s5'],['otto','otto-s6'],
  ['eleanor','eleanor-s5'],['eleanor','eleanor-s6'],
  ['david','david-s5'],['david','david-s6'],
  ['sarah','sarah-s5'],['sarah','sarah-s6'],
];

async function seed(pg, { pairs, extra = {} }) {
  await pg.evaluate(({ pairs, extra }) => {
    const c = window.BRYME_INVESTIGATIONS.cases[0];
    const byId = {};
    c.cast.forEach(m => (m.rounds || []).forEach(r => r.questions.forEach(q => {
      if (q.statement) byId[q.statement.id] = { s: q.statement, who: m, r, said: q.a };
    })));
    const stmts = pairs.map(([whoId, sid]) => {
      const e = byId[sid];
      return { id: sid, whoId, who: e.who.name, role: e.who.role,
        round: e.r.round, label: e.r.label, claim: e.s.claim, kind: e.s.kind,
        time: e.s.time, said: e.said, source: 'interview', at: Date.now() };
    });
    const rec = { started: Date.now(), stmts, found: extra.found || {},
      labs: extra.labs || {}, interviews: extra.interviews || {}, answers: {},
      roundOf: extra.roundOf || {}, accused: null, phase: 'hub', tries: 0, solved: 0 };
    localStorage.setItem('bryme.investigation.v1', JSON.stringify({ v: 1, cases: { 'case-001': rec } }));
  }, { pairs, extra });
  await pg.reload({ waitUntil: 'networkidle' });
  await pg.waitForTimeout(1400);
}

const seedRoundOne = (pg) => seed(pg, { pairs: ROUND_ONE });

/* Everything done except the verdict: both analyses passed, contradictions
 * found, second rounds taken. This is the state the accusation opens from. */
const seedFinal = (pg) => seed(pg, {
  pairs: ROUND_ONE.concat(ROUND_TWO),
  extra: {
    found: { 'c-departure': true, 'c-tray': true, 'c-pantry': true, 'c-gate': true },
    labs: { 'lab-1': { done: { d012: true, d104: true, d039: true }, passed: true },
            'lab-2': { done: { d056: true, d041: true }, passed: true } },
    roundOf: { otto: 2, eleanor: 2, david: 2, sarah: 2, james: 1, thomas: 1 },
  },
});

module.exports = { seedRoundOne, seedFinal };
