"""Cost cues in a market record must never be advertised as free entry."""
import ast
import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
tree = ast.parse((ROOT / 'scripts/build-writing-first.py').read_text(encoding='utf-8'))
names = {'_ST_FEE', '_ST_NEG', '_ST_GATE', '_ST_COST_AMOUNT'}
parts = [n for n in tree.body if (isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id in names for t in n.targets)) or (isinstance(n, ast.FunctionDef) and n.name == '_st_costs_money')]
namespace = {'re': re}
exec(compile(ast.Module(body=parts, type_ignores=[]), '<fee-check>', 'exec'), namespace)
check = namespace['_st_costs_money']

class SubmissionCosts(unittest.TestCase):
    def test_amount_and_nested_cues(self):
        self.assertTrue(check({'title':'$200 paid, $4 to enter'}))
        self.assertTrue(check({'pay':{'conditions':'A $4.00 charge per submission applies.'}}))
        self.assertTrue(check({'requirements':['An entry fee is required.']}))
        self.assertFalse(check({'requirements':['There is no submission fee.']}))
        self.assertFalse(check({'title':'Pays $200 per story; free to submit.'}))
    def test_lemonwood_never_advertised_free(self):
        records = json.loads((ROOT / 'content/opportunities.json').read_text(encoding='utf-8'))['opportunities']
        rec = next(x for x in records if x.get('id') == 'lemonwood-quarterly')
        self.assertTrue(check(rec))

if __name__ == '__main__': unittest.main()
