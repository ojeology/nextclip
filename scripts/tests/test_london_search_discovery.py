"""London is independently discoverable without changing gameplay or ads."""
from html.parser import HTMLParser
import json
from pathlib import Path
import unittest
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[2]
URL = 'https://thebryme.com/play/detective/london/'
ROUTE = '/play/detective/london/'

class Parser(HTMLParser):
    def __init__(self):
        super().__init__(); self.robots=[]; self.canonical=[]; self.blocks=[]; self.in_ld=False; self.buf=''
    def handle_starttag(self, tag, attrs):
        a=dict(attrs)
        if tag=='meta' and a.get('name')=='robots': self.robots.append(a.get('content'))
        if tag=='link' and a.get('rel')=='canonical': self.canonical.append(a.get('href'))
        if tag=='script' and a.get('type')=='application/ld+json': self.in_ld=True; self.buf=''
    def handle_data(self, data):
        if self.in_ld: self.buf+=data
    def handle_endtag(self, tag):
        if tag=='script' and self.in_ld:
            obj=json.loads(self.buf); self.blocks.extend(obj if isinstance(obj,list) else [obj]); self.in_ld=False

class LondonDiscovery(unittest.TestCase):
    def test_page_sitemap_and_robots_consistent(self):
        for name in ('content/index-allowlist.json','content/index-allowlist.routed.json'):
            self.assertEqual(json.loads((ROOT/name).read_text())['routes'].count(ROUTE),1)
        ns={'s':'http://www.sitemaps.org/schemas/sitemap/0.9'}
        tree=ET.parse(ROOT/'public/writers/sitemap.xml')
        self.assertEqual([n.text for n in tree.findall('s:url/s:loc',ns)].count(URL),1)
        src=(ROOT/'public/play/detective/london/index.html').read_text()
        p=Parser();p.feed(src)
        self.assertEqual(p.robots,['index,follow']);self.assertEqual(p.canonical,[URL])
        self.assertTrue(any(o.get('@type')=='VideoGame' and o.get('url')==URL for o in p.blocks))
        crumbs=next(o for o in p.blocks if o.get('@type')=='BreadcrumbList')
        self.assertEqual([x['name'] for x in crumbs['itemListElement']],['Home','BRYME Games','The Woman Who Called After She Died'])
        self.assertIn('id="dt-root"',src);self.assertIn('london-saga.js',src)
        for absent in ('data-adband=', 'data-ad-src=', 'adsterra-loader.js', 'googlesyndication.com', 'fundingchoicesmessages.google.com'):
            self.assertNotIn(absent,src)
        for slug in ('case-002','case-003','map'):
            retired=(ROOT/'public/play/detective'/slug/'index.html').read_text()
            self.assertIn('noindex',retired)

if __name__ == '__main__': unittest.main()
