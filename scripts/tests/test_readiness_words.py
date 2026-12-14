"""Audit triage must count page content, not headers, CSS or ad labels."""
import importlib.util
import pathlib
import unittest

SCRIPT = pathlib.Path(__file__).resolve().parents[1] / 'audit-adsense-readiness.py'
spec = importlib.util.spec_from_file_location('readiness', SCRIPT)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class MainWordsTest(unittest.TestCase):
    def test_only_main_without_code_and_ad_bands(self):
        page = '''<header>outside navigation</header><main id="main">
        <h1>Good writing</h1><p>one &amp; two.</p>
        <script>javascript fake words</script><style>.fake { color: blue }</style>
        <template>template fake words</template><noscript>fallback fake</noscript>
        <aside data-adband="adsterra">Advertisement fake words</aside>
        </main><footer>outside footer</footer>'''
        self.assertEqual(module.main_word_count(page), 4)

    def test_no_main(self):
        self.assertEqual(module.main_word_count('<p>not content</p>'), 0)

if __name__ == '__main__':
    unittest.main()
