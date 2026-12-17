"""The unpinned deploy must reproduce the explicitly prepared release date."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('prepared_build_epoch', ROOT / 'scripts/prepared-build-epoch.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class PreparedBuildEpoch(unittest.TestCase):
    def test_release_date_is_utc_midnight(self):
        with tempfile.TemporaryDirectory() as td:
            p = Path(td) / 'manifest.json'
            p.write_text(json.dumps({'date': '2026-11-19'}))
            self.assertEqual(m.prepared_epoch(p), 1795046400)

    def test_invalid_or_missing_date_fails(self):
        with tempfile.TemporaryDirectory() as td:
            p = Path(td) / 'manifest.json'
            for val in (None, '2026-02-30', '2026-1-01', 'tomorrow', 20261119):
                p.write_text(json.dumps({'date': val}))
                with self.assertRaises(ValueError):
                    m.prepared_epoch(p)
            p.write_text('{}')
            with self.assertRaises(ValueError):
                m.prepared_epoch(p)


if __name__ == '__main__':
    unittest.main()
