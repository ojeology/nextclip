"""Preserve known dated URLs without making stale status claims."""
import datetime as dt
import gzip
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('brief_preserve', ROOT / 'scripts/restore-dated-briefs.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
update_spec = importlib.util.spec_from_file_location('brief_snapshot', ROOT / 'scripts/snapshot-dated-briefs.py')
u = importlib.util.module_from_spec(update_spec)
update_spec.loader.exec_module(u)

PAGE = '''<!doctype html><html><head><meta name="robots" content="noindex,follow"></head><body><main id="main"><header><p class="st-meta"><span>Currently accepting</span></p><p class="st-why"><b>Why this one today:</b> Open right now.</p></header><p>Original editorial content</p></main><aside data-adband="adsterra">ad</aside><script src="/assets/adsterra-loader.js"></script></body></html>'''


class SavedBriefs(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.archive = self.root / 'archive.gz'

    def tearDown(self):
        self.tmp.cleanup()

    def write_archive(self, briefs):
        with gzip.open(self.archive, 'wt', encoding='utf-8') as f:
            json.dump({'schema': 1, 'briefs': briefs}, f)

    def target(self, folder, day):
        return self.root / folder / 'writers' / 'submit-today' / day / 'index.html' if folder else self.root / 'writers' / 'submit-today' / day / 'index.html'

    def test_restore_preserves_content_and_ad_markup_with_warning(self):
        self.write_archive({'2026-12-11': PAGE})
        self.assertEqual(m.restore(self.archive, self.root), ['2026-12-11'])
        a, b = self.target('', '2026-12-11'), self.target('public', '2026-12-11')
        self.assertEqual(a.read_bytes(), b.read_bytes())
        text = b.read_text()
        for expect in ('data-saved-brief-notice', 'not a current or future availability confirmation',
                       'Availability not confirmed', 'Original editorial content', 'data-adband="adsterra"',
                       'adsterra-loader.js', 'noindex,follow', 'Original snapshot'):
            self.assertIn(expect.lower(), text.lower())
        self.assertNotIn('<p class="st-meta"><span>Currently accepting</span></p>', text)
        self.assertEqual(m.restore(self.archive, self.root), [])
        self.assertEqual(text, b.read_text())

    def test_current_generated_page_is_never_overwritten(self):
        self.write_archive({'2026-12-11': PAGE})
        for folder in ('', 'public'):
            p = self.target(folder, '2026-12-11')
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(PAGE)
        self.assertEqual(m.restore(self.archive, self.root), [])
        self.assertEqual(self.target('public','2026-12-11').read_text(), PAGE)

    def test_unarchived_or_modified_generated_pages_fail_closed(self):
        self.write_archive({'2026-12-11': PAGE})
        for folder in ('', 'public'):
            p = self.target(folder, '2026-12-12')
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(PAGE)
        with self.assertRaisesRegex(ValueError, 'missing archive entry'):
            m.restore(self.archive, self.root)
        self.assertFalse(self.target('public', '2026-12-11').exists())
        for folder in ('', 'public'):
            self.target(folder, '2026-12-12').unlink()
            p = self.target(folder, '2026-12-11')
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(PAGE.replace('Original editorial content', 'Changed content'))
        with self.assertRaisesRegex(ValueError, 'generated content differs'):
            m.restore(self.archive, self.root)

    def test_snapshot_records_new_and_changed_pages_without_losing_history(self):
        self.write_archive({'2026-12-11': PAGE})
        changed = PAGE.replace('Original editorial content', 'Changed content')
        for day, content in (('2026-12-11', changed), ('2026-12-12', PAGE)):
            for folder in ('', 'public'):
                p = self.target(folder, day)
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_text(content)
        self.assertEqual(u.update_archive(self.archive, self.root), (1, 1))
        with gzip.open(self.archive, 'rt', encoding='utf-8') as f:
            data = json.load(f)
        self.assertEqual(data['history']['2026-12-11'], [PAGE])
        self.assertEqual(data['briefs']['2026-12-11'], changed)
        self.assertEqual(u.update_archive(self.archive, self.root), (0, 0))
        self.assertEqual(m.restore(self.archive, self.root), [])

    def test_malformed_archive_and_partial_mirror_fail_before_writing(self):
        self.write_archive({'2026-12-11': PAGE, '../escape': PAGE})
        with self.assertRaises(ValueError):
            m.restore(self.archive, self.root)
        self.assertFalse(self.target('public','2026-12-11').exists())
        self.write_archive({'2026-12-11': PAGE})
        p = self.target('', '2026-12-11'); p.parent.mkdir(parents=True, exist_ok=True); p.write_text('fresh')
        with self.assertRaises(ValueError):
            m.restore(self.archive, self.root)
        self.assertFalse(self.target('public','2026-12-11').exists())

    def test_committed_archive_is_valid_and_covers_the_known_release(self):
        with gzip.open(m.ARCHIVE, 'rt', encoding='utf-8') as f:
            data = json.load(f)
        self.assertEqual(data['schema'], 1)
        first, last = dt.date(2026, 11, 5), dt.date(2027, 1, 6)
        baseline = {(first + dt.timedelta(days=i)).isoformat()
                    for i in range((last - first).days + 1)}
        self.assertTrue(baseline.issubset(data['briefs']))
        self.assertGreaterEqual(sum(len(v) for v in data.get('history', {}).values()), 9)
        for day, page in data['briefs'].items():
            result = m.prepare_snapshot(day, page)
            self.assertIn('data-saved-brief-notice', result)
            self.assertIn('Availability not confirmed', result)

    def test_bad_date_and_unknown_page_structure_rejected(self):
        for date in ('2026-02-30','2026-1-01','../bad'):
            self.assertFalse(m.valid_date(date))
        with self.assertRaises(ValueError):
            m.prepare_snapshot('2026-12-11', '<html>not a complete brief</html>')


if __name__ == '__main__':
    unittest.main()
