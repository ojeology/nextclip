"""After a build, today's dated brief must agree with the main brief."""
import json
from html.parser import HTMLParser
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
class Heading(HTMLParser):
    def __init__(self):
        super().__init__(); self.active = False; self.text = ''
    def handle_starttag(self, tag, attrs):
        if tag == 'h1': self.active = True
    def handle_endtag(self, tag):
        if tag == 'h1': self.active = False
    def handle_data(self, data):
        if self.active: self.text += data
manifest = json.loads((ROOT / 'content/submit-today.json').read_text(encoding='utf-8'))
date = manifest['date']
for route in ('index.html', date + '/index.html'):
    path = ROOT / 'public/writers/submit-today' / route
    parser = Heading(); parser.feed(path.read_text(encoding='utf-8'))
    assert parser.text == manifest['publication'], (route, parser.text, manifest['publication'])
print('PASS daily submission alias matches the current selected publication')
