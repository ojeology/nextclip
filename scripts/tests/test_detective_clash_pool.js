/* Data integrity and sampling checks for the detective's mixed quiz pool. */
const assert = require('assert');
const bank = require('../../assets/detective/data/general-vocab.json');
const clash = require('../../assets/detective/mechanics/vocab-clash.js');
const counts = {};
const ids = new Set(), prompts = new Set();
for (const q of bank) {
  assert(q.id && !ids.has(q.id), `duplicate id ${q.id}`); ids.add(q.id);
  assert(q.prompt && !prompts.has(q.prompt.toLowerCase()), `duplicate prompt ${q.prompt}`); prompts.add(q.prompt.toLowerCase());
  assert.equal(q.options.length,4, q.id);
  assert.equal(new Set(q.options.map(x => x.trim().toLowerCase())).size,4, q.id);
  assert(Number.isInteger(q.correct) && q.correct>=0 && q.correct<4, q.id);
  assert(q.options.every(x=>typeof x==='string'&&x.trim()),q.id);
  assert(q.why && q.why.trim(),q.id);
  counts[q.kind]=(counts[q.kind]||0)+1;
  let m;
  if ((m=/^teaser-sequence-(\d+)-(\d+)$/.exec(q.id))) assert.equal(Number(q.options[q.correct]),+m[2]+4*(+m[1]),q.id);
  if ((m=/^teaser-remainder-(\d+)-(\d+)$/.exec(q.id))) assert.equal(Number(q.options[q.correct]),+m[1]-Number(m[2]),q.id);
  if ((m=/^teaser-groups-(\d+)-(\d+)$/.exec(q.id))) assert.equal(Number(q.options[q.correct]),+m[1]*Number(m[2]),q.id);
  if ((m=/^teaser-clock-(\d+)-(\d+)$/.exec(q.id))) assert.equal(q.options[q.correct],`${+m[1]}:${m[2].padStart(2,'0')}`,q.id);
}
for(const [kind,min] of Object.entries({case:16,meaning:60,synonym:70,antonym:70,logic:90}))assert(counts[kind]>=min,`${kind}: ${counts[kind]}`);
let recent=[], firstAnswers=new Set(), firstRounds=new Set();
for(let round=0; round<500; round++){
  const draw=clash.drawRound(bank,10,recent);
  assert.equal(draw.length,10);
  assert.equal(new Set(draw.map(x=>x.id)).size,10);
  for(const kind of ['case','meaning','synonym','antonym','logic'])assert.equal(draw.filter(q=>q.kind===kind).length,2,kind);
  if(round) assert(draw.filter(q=>recent.includes(q.id)).length<=2,'unexpected repeat outside the small case pool');
  for(const q of draw){ const source=bank.find(x=>x.id===q.id); assert.equal(q.options[q.correct],source.options[source.correct],q.id); }
  firstRounds.add(draw.map(x=>x.id).sort().join(','));firstAnswers.add(draw[0].correct);
  recent=recent.concat(draw.map(q=>q.id)).slice(-200);
}
assert(firstRounds.size>490,'insufficient draw variation');assert.equal(firstAnswers.size,4,'correct answer not shuffled across positions');
console.log('PASS detective pool integrity,',bank.length,'questions',counts,'and 500 mixed/shuffled/recent-aware draws');
