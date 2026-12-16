"""Check the classic concepts and typed-word clues independently of the UI.
Traditional puzzle concepts are not represented as newly invented puzzles.
"""
import heapq, itertools, json, pathlib, re, unittest

ROOT=pathlib.Path(__file__).resolve().parents[2]
Q=json.loads((ROOT/'assets/detective/data/clash-specials.json').read_text())
D={q['id']:q for q in Q}

class Specials(unittest.TestCase):
 def answer(self,id):
  q=D['classic-'+id]; return q['options'][q['correct']]
 def test_structure_and_word_clues(self):
  self.assertEqual(len(D),len(Q));self.assertEqual(sum(x['kind']=='classic' for x in Q),12);self.assertEqual(sum(x['kind']=='guess' for x in Q),12)
  lengths={'Five':5,'Six':6,'Seven':7,'Eight':8,'Nine':9}
  for q in Q:
   self.assertTrue(q['id'] and q['prompt'] and q['why'])
   if q['kind']=='classic':
    self.assertEqual(len(set(q['options'])),4);self.assertIn(q['correct'],range(4));self.assertIn('traditional',q['origin'])
   else:
    a=q['answer'];length=next((n for w,n in lengths.items() if w+' letters' in q['prompt']),None)
    self.assertEqual(len(a),length,q['id']);self.assertIn('starts '+a[0].upper(),q['prompt']);self.assertIn('ends '+a[-1].upper(),q['prompt']);self.assertTrue(a.isalpha())
 def test_boxes_by_enumeration(self):
  # Every label is wrong; a sample from MIXED determines the full placement.
  labels=['APPLES','ORANGES','MIXED']; possibilities=[p for p in itertools.permutations(labels) if all(a!=b for a,b in zip(labels,p))]
  self.assertEqual(len(possibilities),2);self.assertEqual({p[2] for p in possibilities},{'APPLES','ORANGES'});self.assertEqual(self.answer('wrong-labels'),'MIXED')
 def test_bridge_by_shortest_path(self):
  times=(1,2,5,10); start=(15,0); distances={start:0}; queue=[(0,start)]
  while queue:
   cost,(left,torch)=heapq.heappop(queue)
   if cost!=distances[(left,torch)]:continue
   if left==0:break
   side=[i for i in range(4) if bool(left&(1<<i))==(torch==0)]
   for n in (1,2):
    for group in itertools.combinations(side,n):
     mask=sum(1<<i for i in group);state=(left^mask,1-torch);new=cost+max(times[i] for i in group)
     if new<distances.get(state,999):distances[state]=new;heapq.heappush(queue,(new,state))
  self.assertEqual(cost,17);self.assertEqual(self.answer('bridges'),'17 minutes')
 def test_number_facts(self):
  self.assertEqual(self.answer('clock'),str(sum(range(1,6))));self.assertEqual(self.answer('machines'),'Five minutes');self.assertEqual(self.answer('weight'),'They have equal mass');self.assertEqual(self.answer('calendar'),'Eleven');self.assertEqual(self.answer('race'),'Second');self.assertEqual(self.answer('candles'),'Two');self.assertEqual(self.answer('balls'),'Two');self.assertEqual(self.answer('coins'),'A 25-cent coin and a 5-cent coin')
 def test_switch_states_distinguishable(self):
  self.assertEqual(len({(True,True),(False,True),(False,False)}),3)
  self.assertIn('warmth',self.answer('switches'));self.assertIn('grandfather',self.answer('generations'))

if __name__=='__main__':unittest.main()
