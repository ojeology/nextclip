"""Do not turn missing geography information into permission to submit."""
import importlib.util
from pathlib import Path
import sys
import unittest
import json
from unittest.mock import patch
import datetime
SCRIPTS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SCRIPTS))
spec = importlib.util.spec_from_file_location('writing_first', SCRIPTS / 'build-writing-first.py')
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
class EligibilityFacts(unittest.TestCase):
    def test_no_assumption_from_silence_or_diaspora_flag(self):
        for record in ({}, {'mode':'not-stated'}, {'mode':'open','notStated':True},
                       {'mode':'not-stated','allowsDiaspora':True}):
            self.assertEqual(mod._international_status(record), 'Not stated — check eligibility')
    def test_explicit_open_and_restricted(self):
        self.assertIn('Open internationally', mod._international_status({'mode':'open','notStated':False}))
        self.assertIn('Open internationally', mod._international_status({'mode':'worldwide'}))
        self.assertIn('Restrictions apply', mod._international_status({'mode':'restricted','allowsDiaspora':True}))
        self.assertIn('Restrictions apply', mod._international_status({'mode':'conditional'}))
        self.assertIn('International submissions; conditions apply', mod.docket({'eligibility':{'mode':'conditional','summary':'Payment conditions apply'}}))
    def test_status_is_text_not_escaped_html(self):
        result=mod._facts({'eligibility':{'mode':'not-stated'},'submissionStatus':'unknown'})
        self.assertNotIn('&lt;span',result)
        self.assertIn('Not stated',result)
class WindowStatus(unittest.TestCase):
    def test_upcoming_not_automatically_opened(self):
        rec={'submissionStatus':'upcoming','deadline':{'openingDate':'2026-12-01','windowEnd':'2027-01-31'}}
        with patch.object(mod, '_build_today', return_value=datetime.date(2026,11,19)):
            self.assertEqual(mod.effective_submission_status(rec), 'upcoming')
        with patch.object(mod, '_build_today', return_value=datetime.date(2026,12,14)):
            self.assertEqual(mod.effective_submission_status(rec), 'unknown')
        with patch.object(mod, '_build_today', return_value=datetime.date(2027,2,1)):
            self.assertEqual(mod.effective_submission_status(rec), 'unknown')
    def test_open_before_window_is_upcoming(self):
        rec={'submissionStatus':'open','deadline':{'openingDate':'2027-01-01','windowEnd':'2027-03-31'}}
        with patch.object(mod, '_build_today', return_value=datetime.date(2026,11,19)):
            self.assertEqual(mod.effective_submission_status(rec), 'upcoming')

class DuplicateMarket(unittest.TestCase):
    def test_claudine_has_one_record_and_redirects(self):
        root=SCRIPTS.parent
        records=json.loads((root/'content/opportunities.json').read_text())['opportunities']
        slugs=[r['slug'] for r in records]
        self.assertEqual(slugs.count('claudine'), 1)
        self.assertNotIn('claudine-a-literary-magazine', slugs)
        routes=json.loads((root/'content/index-allowlist.json').read_text())['routes']
        self.assertIn('/writing/claudine/', routes)
        self.assertNotIn('/writing/claudine-a-literary-magazine/', routes)
        redirects=(root/'_redirects').read_text()
        render=(root/'render.yaml').read_text()
        for prefix in ('/writing/', '/writers/writing/'):
            for suffix in ('', '/'):
                path=prefix+'claudine-a-literary-magazine'+suffix
                self.assertIn(path+'  /writers/writing/claudine/  301', redirects)
                self.assertIn('source: '+path+', destination: /writers/writing/claudine/', render)

if __name__ == '__main__': unittest.main()
