#!/usr/bin/env python3
"""Record a reviewed local build's dated briefs before a release.

Run only after reviewing a complete local build. The archive is versioned with
site source; no network request, deployment, or Git operation is performed.
Previously archived versions remain in the history so they are not discarded.
A missing/mismatched archive causes the regular build to fail closed.
"""
from __future__ import annotations

import argparse
import gzip
import importlib.util
import json
import os
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('brief_restore', ROOT / 'scripts' / 'restore-dated-briefs.py')
restore = importlib.util.module_from_spec(spec)
spec.loader.exec_module(restore)


def update_archive(archive: Path, root: Path) -> tuple[int, int]:
    with gzip.open(archive, 'rt', encoding='utf-8') as f:
        data = json.load(f)
    if data.get('schema') != 1 or not isinstance(data.get('briefs'), dict) or not data['briefs']:
        raise ValueError('Invalid or empty saved brief archive')
    briefs = dict(data['briefs'])
    history = data.setdefault('history', {})
    if not isinstance(history, dict):
        raise ValueError('Invalid snapshot history')
    for day, page in briefs.items():
        restore.prepare_snapshot(day, page)
    for day, versions in history.items():
        if not restore.valid_date(day) or not isinstance(versions, list):
            raise ValueError('Invalid snapshot history entry')
        for page in versions:
            restore.prepare_snapshot(day, page)
    new, changed = 0, 0
    found = 0
    for p in sorted((root / 'public' / 'writers' / 'submit-today').glob('*/index.html')):
        day = p.parent.name
        if not restore.valid_date(day):
            continue
        if not p.resolve().is_relative_to(root.resolve()):
            raise ValueError('Unsafe public brief path')
        original = root / 'writers' / 'submit-today' / day / 'index.html'
        if not original.is_file() or not original.resolve().is_relative_to(root.resolve()):
            raise ValueError(f'Routed source is missing or unsafe: {day}')
        page = p.read_text(encoding='utf-8')
        if restore.MARKER in page:
            continue  # Never archive the warning-wrapped fallback as an original.
        restore.prepare_snapshot(day, page)
        found += 1
        previous = briefs.get(day)
        if previous is None:
            new += 1
        elif previous != page:
            versions = history.setdefault(day, [])
            if previous not in versions:
                versions.append(previous)
            changed += 1
        briefs[day] = page
    if not found:
        raise ValueError('No fresh dated brief pages found; archive unchanged')
    data['briefs'] = briefs
    raw = json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode('utf-8')
    # Atomic replacement, with deterministic gzip metadata.
    fd, name = tempfile.mkstemp(prefix='.brief-snapshots-', dir=str(archive.parent))
    try:
        with os.fdopen(fd, 'wb') as f:
            with gzip.GzipFile(filename='', mode='wb', fileobj=f, mtime=0) as gz:
                gz.write(raw)
        os.replace(name, archive)
    except BaseException:
        try:
            os.unlink(name)
        except FileNotFoundError:
            pass
        raise
    return new, changed


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--update', action='store_true', required=True,
                        help='record the reviewed generated pages in the local source archive')
    parser.parse_args()
    new, changed = update_archive(restore.ARCHIVE, ROOT)
    print(f'dated-brief archive: {new} new routes, {changed} revised snapshots; previous versions retained')


if __name__ == '__main__':
    main()
