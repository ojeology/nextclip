"""Evidence-based regression checks for trust disclosures; no ad behavior changes."""
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

class TrustDisclosures(unittest.TestCase):
    def test_privacy_discloses_consent_mode_and_local_storage(self):
        pages = json.loads((ROOT / 'content/hub/trust-pages.json').read_text())
        text = ' '.join(body for _, body in pages['privacy']['sections'])
        self.assertIn('cookieless', text)
        self.assertIn('denied by default', text)
        self.assertIn('closing a tab does not necessarily erase', text)
        self.assertNotIn('Analytics and advertising both stay switched off', text)
        root = (ROOT / 'privacy/index.html').read_text()
        self.assertIn('cookieless consent or measurement signals', root)
        self.assertIn('between sections', root)
        self.assertNotIn('strictly separate from editorial text', root)

    def test_disclosure_and_corrections_are_not_claimed_empty(self):
        src = (ROOT / 'scripts/build-writing-first.py').read_text()
        self.assertNotIn('Advertising is planned, not present', src)
        self.assertIn('Adsterra advertising is configured', src)
        pages = json.loads((ROOT / 'content/hub/trust-pages.json').read_text())
        text = ' '.join(body for _, body in pages['corrections']['sections'])
        self.assertIn('not a complete history', text)
        self.assertNotIn('No material corrections have been logged yet', text)
        self.assertIn('literary-fantasy-magazine', text)

    def test_editorial_policy_acknowledges_automation_and_review_limits(self):
        pages = json.loads((ROOT / 'content/hub/trust-pages.json').read_text())
        text = ' '.join(body for _, body in pages['editorial-policy']['sections'])
        self.assertIn('AI assistance', text)
        self.assertIn('review of existing pages is ongoing', text)
        self.assertNotIn('compared it, line by line', text)
        self.assertNotIn('If display advertising is introduced', text)

if __name__ == '__main__':
    unittest.main()
