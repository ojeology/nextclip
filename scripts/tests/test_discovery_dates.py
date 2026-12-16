"""Discovery dates come from the page or build clock, never a policy timestamp."""
import datetime
import importlib.util
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

SCRIPTS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SCRIPTS))
spec = importlib.util.spec_from_file_location('discovery_dates', SCRIPTS / 'build-discovery.py')
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

class DiscoveryDates(unittest.TestCase):
    def read(self, schema=''):
        with tempfile.TemporaryDirectory() as folder:
            p = Path(folder) / 'index.html'
            p.write_text('<title>Example</title><meta name="robots" content="index,follow">'
                         '<link rel="canonical" href="https://thebryme.com/example/">' + schema)
            with patch.object(mod, 'route_file', return_value=p), patch.object(mod, 'REVIEWED', datetime.date(2026,11,19)), patch.dict(mod.POLICY, {'reviewedAt':'2026-12-14'}):
                return mod.read_page('/example/')

    def test_fresh_unrouted_tree_takes_precedence_over_stale_routed_pages(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / 'writers/learn').mkdir(parents=True)
            self.assertTrue(mod.uses_routed_tree(root))
            (root / 'learn').mkdir()
            self.assertFalse(mod.uses_routed_tree(root))

    def test_unverified_lastmod_is_omitted_even_if_policy_is_future(self):
        page = self.read()
        self.assertEqual(page['modified'], '')
        self.assertNotIn('<lastmod>', mod.sitemap_entry(page))
        self.assertNotIn('2026-12-14', mod.sitemap_entry(page))

    def test_explicit_article_date_is_retained(self):
        page = self.read('<script type="application/ld+json">{"@type":"Article", "datePublished":"2026-10-01", "dateModified":"2026-11-01"}</script>')
        self.assertIn('<lastmod>2026-11-01</lastmod>', mod.sitemap_entry(page))

    def test_future_article_dates_are_still_rejected(self):
        with self.assertRaisesRegex(RuntimeError, 'Future dateModified'):
            self.read('<script type="application/ld+json">{"@type":"Article", "datePublished":"2026-10-01", "dateModified":"2026-12-14"}</script>')
