const assert=require('assert');const S=require('../../assets/detective/engine/puzzle-selector.js');
function q(n,cat='logic',difficulty=2,concept='c'+n){return {id:'q'+n,concept_id:concept,status:'approved',category:cat,difficulty,prompt:'Question '+n,options:['a','b','c','d'],correct:0,explanation:'Reason.'};}
const bank=Array.from({length:30},(_,i)=>q(i,i%2?'logic':'pattern',i%2?2:3));
let round=S.draw(bank,{count:10,random:()=>.5,categoryTargets:{logic:5,pattern:5},difficultyTargets:{2:5,3:5}});
assert.equal(round.shortage,0);assert.equal(round.questions.length,10);assert.equal(round.categoryCounts.logic,5);assert.equal(round.categoryCounts.pattern,5);assert.equal(new Set(round.questions.map(x=>x.id)).size,10);
let history=round.questions.map(x=>({id:x.id,concept_id:x.concept_id}));
let next=S.draw(bank,{count:10,history,random:()=>.5});assert(next.questions.every(x=>!history.some(y=>y.id===x.id)));assert.equal(next.usedCooldownFallback,false);
const all=bank.map(x=>({id:x.id,concept_id:x.concept_id}));let repeat=S.draw(bank,{count:3,history:all,random:()=>.5});assert.deepEqual(repeat.questions.map(x=>x.id),['q0','q1','q2']);assert(repeat.usedCooldownFallback);
let small=S.draw([q(1),q(2,'logic',2,'c1'),{...q(3),status:'draft'}],{count:10});assert.equal(small.shortage,9);assert.equal(small.questions.length,1);
let saved={};const storage={getItem:k=>saved[k]||null,setItem:(k,v)=>saved[k]=v};assert(S.recordShown(storage,bank[0]));assert.equal(S.readHistory(storage)[0].id,'q0');assert(!S.recordShown({getItem(){throw Error()} ,setItem(){throw Error()}},bank[0]));
assert.equal(S.readHistory({getItem(){return '{'}}).length,0);assert(!S.recordShown(storage,{...bank[0],status:'draft'}));
console.log('PASS staged selector: approved-only, category/difficulty, concept uniqueness, cooldown, oldest-first, shortages and safe local history');
// A target category cannot make a seen question displace a truly unseen one.
const fresh=q(99,'pattern',3), stale=q(98,'logic',2);
let freshness=S.draw([stale,fresh],{count:1,history:[{id:stale.id,concept_id:stale.concept_id}],cooldown:0,categoryTargets:{logic:1},random:()=>.5});
assert.equal(freshness.questions[0].id,'q99');
// Shown history is bounded; the case-save key is never touched.
for(let i=0;i<1010;i++)assert(S.recordShown(storage,q(i)));
assert.equal(S.readHistory(storage).length,1000);assert.deepEqual(Object.keys(saved),[S.HISTORY_KEY]);
