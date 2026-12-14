"""Tests for conservative sitemap modification-date handling."""
import importlib.util
import pathlib
import unittest
import xml.etree.ElementTree as ET

SCRIPT = pathlib.Path(__file__).resolve().parents[1] / 'fix-writers-lastmod.py'
spec = importlib.util.spec_from_file_location('sitemap_lastmod', SCRIPT)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class SitemapDatesTest(unittest.TestCase):
    def test_strips_dates_without_changing_urls_and_is_idempotent(self):
        xml = ('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
               '<url><loc>https://thebryme.com/a/</loc><lastmod>2026-10-01</lastmod></url>'
               '<url><loc>https://thebryme.com/b/</loc></url></urlset>')
        result = module.strip_lastmods(xml)
        self.assertNotIn('<lastmod>', result)
        self.assertEqual(result, module.strip_lastmods(result))
        ns = {'sm': 'http://www.sitemaps.org/schemas/sitemap/0.9'}
        locations = [x.text for x in ET.fromstring(result).findall('sm:url/sm:loc', ns)]
        self.assertEqual(locations, ['https://thebryme.com/a/', 'https://thebryme.com/b/'])

    def test_removes_index_date_without_removing_child(self):
        xml = '<sitemapindex><sitemap><loc>https://thebryme.com/writers/sitemap.xml</loc><lastmod>2026-10-01</lastmod></sitemap></sitemapindex>'
        root = ET.fromstring(module.strip_lastmods(xml))
        self.assertEqual(root.find('sitemap/loc').text, 'https://thebryme.com/writers/sitemap.xml')
        self.assertIsNone(root.find('sitemap/lastmod'))

if __name__ == '__main__':
    unittest.main()
