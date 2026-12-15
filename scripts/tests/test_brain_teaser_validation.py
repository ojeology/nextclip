import importlib.util
from pathlib import Path
import unittest
p=Path(__file__).resolve().parents[1]/'validate-brain-teasers.py'
s=importlib.util.spec_from_file_location('brain_validate',p); v=importlib.util.module_from_spec(s); s.loader.exec_module(v)

class TestBrainValidation(unittest.TestCase):
    def question(self):
        return {'id':'brm-bt-9999','prompt':'Which box is open?','options':['Red','Blue','Green','Yellow'],'correct':0,'answer':'Red','accepted_alternatives':[],'explanation':'Only red is open.','category':'logic','difficulty':2,'format':'single_choice','originality':'original_draft_unverified','concept_id':'concept-x','status':'draft','review':{'answer_check':'pending','ambiguity_check':'pending','originality_check':'pending','reviewer':None},'usage_history':'local'}
    def test_normalization(self): self.assertEqual(v.normalized('FOO—bar!'),v.normalized('foo bar'))
    def test_valid_draft(self): self.assertEqual(v.validate([self.question()],[])[0],[])
    def test_duplicates(self):
        a=self.question();b=self.question();b['id']='brm-bt-9998';b['prompt']='WHICH box is open!';b['concept_id']='different'
        self.assertTrue(any('duplicate normalized prompt' in x for x in v.validate([a,b],[])[0]))
    def test_existing_duplicate(self):
        q=self.question();self.assertTrue(any('existing-bank duplicate' in x for x in v.validate([q],[{'id':'old','prompt':q['prompt']}])[0]))
    def test_wrong_answer_and_review(self):
        q=self.question();q['answer']='Blue';q['status']='approved'
        err=v.validate([q],[])[0];self.assertTrue(any('disagrees' in x for x in err));self.assertTrue(any('review' in x for x in err))
    def test_reject_alternatives_in_multiple_choice(self):
        q=self.question();q['accepted_alternatives']=['red'];self.assertTrue(v.validate([q],[])[0])
if __name__=='__main__': unittest.main()
