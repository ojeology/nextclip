"""Root games links must survive the writers routing pass."""
import importlib.util
from pathlib import Path
import sys
import unittest

SCRIPTS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SCRIPTS))
spec = importlib.util.spec_from_file_location('build_routing', SCRIPTS / 'build-routing.py')
routing = importlib.util.module_from_spec(spec)
spec.loader.exec_module(routing)

class RoutingPlayLinks(unittest.TestCase):
    def test_games_stay_at_root_and_writing_routes_move(self):
        origin = routing.ORIGIN
        src = ('<a href="/play/detective/">a</a><a href="/play/">b</a>'
               '<a href="/play?x=1">c</a><a href="' + origin + '/play/detective/">d</a>'
               '<a href="/playwright/">e</a><a href="/learn/">f</a>')
        out, _ = routing.rewrite_writer_paths(src)
        for link in ('href="/play/detective/"', 'href="/play/"', 'href="/play?x=1"',
                     'href="' + origin + '/play/detective/"', 'href="/writers/playwright/"',
                     'href="/writers/learn/"'):
            self.assertIn(link, out)

if __name__ == '__main__': unittest.main()
