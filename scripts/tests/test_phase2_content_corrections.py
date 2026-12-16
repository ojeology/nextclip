"""Regression tests for source-backed Phase 2 editorial corrections."""
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[2]

class Corrections(unittest.TestCase):
    def test_agni_verified_guidelines_and_uncertain_portal_status(self):
        records = json.loads((ROOT / 'content/opportunities.json').read_text())['opportunities']
        r = next(x for x in records if x['slug'] == 'agni')
        self.assertEqual(r['officialUrl'], 'https://agnionline.bu.edu/submit/')
        self.assertEqual(r['applyUrl'], 'https://agni.subfolios.com/submit')
        self.assertEqual((r['pay']['amountMin'], r['pay']['amountMax']), (30, 50))
        self.assertIn('$300', r['pay']['display'])
        self.assertIn('$3', ' '.join(r['requirements']))
        self.assertIn('waiver', ' '.join(r['requirements']))
        self.assertEqual(r['submissionStatus'], 'unknown')
        self.assertEqual(r['simultaneousSubmissions'], 'accepted')
        self.assertEqual(r['aiPolicy'], 'strict')
        self.assertIn('no open calls', r['deadline']['display'])
        self.assertIn('copyright remains', r['rights'].lower())

    def test_prism_conditions_are_not_described_as_worldwide_unrestricted(self):
        records = json.loads((ROOT / 'content/opportunities.json').read_text())['opportunities']
        r = next(x for x in records if x['slug'] == 'prism-international')
        self.assertEqual(r['applyUrl'], 'https://prisminternational.submittable.com/submit')
        self.assertEqual(r['eligibility']['mode'], 'conditional')
        self.assertIn('UBC', r['eligibility']['summary'])
        self.assertIn('sanctions', r['eligibility']['summary'])
        self.assertIn('CAD $3', ' '.join(r['requirements']))
        self.assertIn('Inclusive Access', ' '.join(r['requirements']))
        self.assertEqual(r['submissionStatus'], 'unknown')
        self.assertEqual(r['aiPolicy'], 'prohibited')
        self.assertEqual(r['experience'], 'not-stated')

    def test_aarp_location_and_unverified_pay(self):
        records = json.loads((ROOT / 'content/opportunities.json').read_text())['opportunities']
        r = next(x for x in records if x['slug'] == 'aarp-magazine')
        self.assertEqual(r['eligibility']['mode'], 'restricted')
        self.assertIn('United States and its territories', r['eligibility']['summary'])
        self.assertEqual(r['eligibility']['includesCountries'], ['US'])
        self.assertIsNone(r['pay']['amountMin'])
        self.assertIsNone(r['pay']['amountMax'])
        self.assertIn('not confirmed', r['pay']['display'])
        self.assertEqual(r['applyUrl'], 'mailto:pubspitches@aarp.org')
        self.assertEqual(r['aiPolicy'], 'no-ai')

    def test_hinterland_correct_portal_and_conflicting_availability(self):
        records = json.loads((ROOT / 'content/opportunities.json').read_text())['opportunities']
        r = next(x for x in records if x['slug'] == 'hinterland')
        self.assertEqual(r['applyUrl'], 'https://hinterlandnonfiction.submittable.com/submit')
        self.assertEqual(r['submissionStatus'], 'unknown')
        self.assertIn('no open calls', r['deadline']['display'])
        self.assertIn('subscriber', r['deadline']['display'])
        self.assertIn('£3', ' '.join(r['requirements']))
        self.assertEqual(r['experience'], 'not-stated')

    def test_briarpatch_expired_deadline_is_not_a_submission_instruction(self):
        records = json.loads((ROOT / 'content/opportunities.json').read_text())['opportunities']
        r = next(x for x in records if x['slug'] == 'briarpatch')
        self.assertEqual(r['submissionStatus'], 'unknown')
        self.assertNotIn('18 September 2026', ' '.join(r['howToSubmit']))
        self.assertIn('could not fetch', r['excerpt'])
        self.assertIn('confirm current', r['pay']['display'])
        self.assertIsNone(r['pay']['amountMin'])
        self.assertIsNone(r['pay']['amountMax'])
        self.assertEqual(r['lastVerified'], '2026-09-21')

    def test_gambling_article_discloses_correction_and_study_scope(self):
        text = (ROOT / 'content/articles/the-life-of-an-addicted-gambler.md').read_text()
        for expected in ('**Correction:**', 'weighted all available home, draw and away bets equally',
                         'not the average loss on bets people actually placed',
                         'do not make a loss certain after any fixed number of bets',
                         'not an independently verified transaction'):
            self.assertIn(expected, text)
        for absent in ('Over a thousand bets the arithmetic stops',
                       'a margin that guarantees gradual loss', 'The win is real'):
            self.assertNotIn(absent, text)

if __name__ == '__main__':
    unittest.main()
