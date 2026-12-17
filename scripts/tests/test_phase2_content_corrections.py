"""Regression tests for source-backed Phase 2 editorial corrections."""
import ast
import json
import re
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
        self.assertNotIn('pitches welcome', r['seoTitle'].lower())
        self.assertNotIn('18 September 2026', ' '.join(r['howToSubmit']))
        self.assertIn('could not fetch', r['excerpt'])
        self.assertIn('confirm current', r['pay']['display'])
        self.assertIsNone(r['pay']['amountMin'])
        self.assertIsNone(r['pay']['amountMax'])
        self.assertEqual(r['lastVerified'], '2026-09-21')

    def test_dead_guidelines_and_unconfirmed_pay_are_corrected(self):
        records = json.loads((ROOT / 'content/opportunities.json').read_text())['opportunities']
        records = {r['slug']: r for r in records}
        o = records['overtime']
        self.assertEqual(o['applyUrl'], 'https://www.workerswritejournal.com/overtime.htm')
        self.assertNotIn('overtime.html', str(o))
        w = records['writers-digest']
        self.assertEqual(w['applyUrl'], 'https://www.writersdigest.com/resources/submission-guidelines')
        self.assertIn('usually unpaid', w['pay']['display'])
        self.assertIn('acceptance', w['pay']['timing'])
        self.assertIn('AI-generated pitches', w['aiPolicyLabel'])
        w = records['wired']
        self.assertEqual(w['applyUrl'], 'https://www.wired.com/about/how-to-pitch-stories-to-wired/')
        self.assertIsNone(w['pay']['amountMin'])
        self.assertIsNone(w['wordCount']['max'])
        self.assertNotIn('$2,500', str(w))
        for slug in ('rest-of-world', 'rest-of-world-2'):
            self.assertEqual(records[slug]['submissionStatus'], 'unknown')
        self.assertNotIn('$1/word', records['rest-of-world-2']['pay']['display'])
        self.assertIsNone(records['rest-of-world-2']['pay']['amountMin'])
        w = records['wasafiri-interviews']
        self.assertEqual(w['submissionStatus'], 'unknown')
        self.assertIn('404', w['excerpt'])
        self.assertIsNone(w['wordCount']['max'])

    def test_literary_fantasy_publisher_guidelines_and_windows(self):
        records = json.loads((ROOT / 'content/opportunities.json').read_text())['opportunities']
        r = next(x for x in records if x['slug'] == 'literary-fantasy-magazine')
        url = 'https://magazine.thearcanist.net/submissions/'
        self.assertEqual(r['officialUrl'], url)
        self.assertEqual(r['applyUrl'], url)
        self.assertNotIn('www.thearcanist.net/submissions', str(r))
        self.assertEqual(r['submissionStatus'], 'closed')
        self.assertIsNone(r['eligibility']['allowsDiaspora'])
        self.assertIn('participant', ' '.join(r['howToSubmit']))
        self.assertIn('disagree on .rtf', ' '.join(r['requirements']))
        self.assertEqual(r['lastVerified'], '2026-11-19')

    def test_guidelines_are_not_misrepresented_as_a_submission_form(self):
        tree = ast.parse((ROOT / 'scripts/build-writing-first.py').read_text())
        fn = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == '_st_needs')
        namespace = {'re': re}
        exec(compile(ast.Module(body=[fn], type_ignores=[]), '<submit-today-needs>', 'exec'), namespace)
        needs = namespace['_st_needs']({'applyUrl': 'https://example.org/guidelines',
                                         'applyMethod': 'Pitch the relevant editor', 'requirements': []})
        self.assertNotIn('Their online form', needs)
        self.assertIn('Read the official submission guidance', needs)
        portal = namespace['_st_needs']({'applyUrl': 'https://example.org/portal',
                                          'applyMethod': 'Submit via the portal', 'requirements': []})
        self.assertIn('Their online form', portal)
        home = (ROOT / 'public/index.html').read_text()
        manifest = json.loads((ROOT / 'content/submit-today.json').read_text())
        self.assertFalse(manifest['free'])
        self.assertIn('Check submission fees', home)
        self.assertIn('check with the publisher', home)
        self.assertNotIn('Open right now', manifest['why'])
        self.assertIn('Verify the current status', manifest['why'])
        brief = (ROOT / 'public/writers/submit-today/index.html').read_text()
        self.assertIn('This brief was generated on', brief)
        self.assertIn('Availability, fees and deadlines can change', brief)
        self.assertIn('Recorded at build:', brief)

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
