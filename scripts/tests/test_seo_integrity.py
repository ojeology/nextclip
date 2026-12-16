"""Regression tests for truthful, build-date-independent SEO metadata."""
import importlib.util
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'scripts'))

def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, ROOT / 'scripts' / filename)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod

class SeoIntegrity(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.hub = load('hub_seo_test', 'build-writing-hub.py')
        cls.first = cls.hub._bwf
        cls.llms = load('llms_seo_test', 'build-llms-txt.py')

    def test_guide_uses_editorial_update_not_build_date(self):
        g = dict(self.hub.GUIDES[0]); results = []
        with patch.object(self.hub, 'write', side_effect=lambda route, body: results.append(body)):
            with patch.object(self.hub, 'TODAY', '2099-01-01'):
                self.hub.guide_page(g)
        s = results[0]
        self.assertNotIn('"datePublished":', s)
        self.assertIn('"author":{"@type":"Organization","name":"BRYME Editorial Desk"}', s)
        self.assertIn('"dateModified":"' + g['updated'], s)
        self.assertNotIn('2099-01-01', s)

    def test_fee_warning_does_not_claim_all_submission_fees_are_fraud(self):
        source = (ROOT / 'scripts' / 'build-writing-first.py').read_text()
        trust = json.loads((ROOT / 'content' / 'hub' / 'trust-pages.json').read_text())
        self.assertNotIn('A legitimate publication does not ask writers to pay', source)
        self.assertIn('a fee alone does not prove fraud', source)
        self.assertIn('a fee alone does not prove fraud', json.dumps(trust).lower())

    def test_bayou_pay_preserves_published_boundaries(self):
        records = json.loads((ROOT / 'content' / 'opportunities.json').read_text())['opportunities']
        record = next(r for r in records if r['slug'] == 'bayou-magazine')
        self.assertEqual(record['pay']['amountMin'], 40)
        self.assertIn('$40 per piece', record['pay']['display'])
        self.assertIn('exactly 3,000', record['pay']['conditions'])
        self.assertNotIn('3,000 words or more', record['excerpt'])
        self.assertNotIn('open to', record['seoTitle'].lower())

    def test_window_notice_gives_date_without_asserting_it_has_ended(self):
        record = {'deadline': {'windowEnd': '2026-12-15'}}
        with patch.object(self.first, 'deadline_passed', return_value='2026-12-15'):
            notice = self.first.expiry_notice(record)
        self.assertIn('15 December 2026', notice)
        self.assertNotIn('has ended', notice)
        self.assertIn('guideline', notice)

    def test_unknown_expired_window_does_not_claim_closed(self):
        with patch.object(self.first, '_deadline_past_raw', return_value=True):
            for status in ('open', 'deadline', 'rolling', 'upcoming'):
                self.assertEqual(self.first.effective_submission_status({'submissionStatus': status}), 'unknown')
            self.assertEqual(self.first.effective_submission_status({'submissionStatus': 'closed'}), 'closed')

    def test_corpus_fails_when_sitemap_route_has_no_page(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp); (p / 'writers').mkdir()
            (p / 'writers' / 'sitemap.xml').write_text('''<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://thebryme.com/writers/missing/</loc></url></urlset>''')
            with patch.object(self.llms, 'PUB', p):
                with self.assertRaisesRegex(SystemExit, 'sitemap route missing'):
                    self.llms.full_corpus()

if __name__ == '__main__': unittest.main()
