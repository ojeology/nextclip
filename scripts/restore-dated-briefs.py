#!/usr/bin/env python3
"""Preserve a known set of published dated brief routes after a clean build.

The source archive contains saved public snapshots. The fail-closed release
gate requires every freshly generated dated brief to match an archived source
snapshot; otherwise the build fails rather than publish an unpreserved route.
Never infer present-day availability from an older (or pre-generated future)
snapshot. Ads and consent are untouched.
"""
from __future__ import annotations

import datetime as dt
import gzip
import html
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / 'content' / 'submit-today-route-snapshots.json.gz'
MAIN = '<main id="main">'
MARKER = 'data-saved-brief-notice'


def valid_date(value: str) -> bool:
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', value):
        return False
    try:
        return dt.date.fromisoformat(value).isoformat() == value
    except ValueError:
        return False


def prepare_snapshot(date: str, page: str) -> str:
    """Retain the source page with an obvious warning and qualified status."""
    if not valid_date(date) or page.count(MAIN) != 1 or MARKER in page:
        raise ValueError(f'Unexpected archive page structure for {date}')
    meta = re.compile(r'<p class="st-meta">(.*?)</p>', re.S)
    why = re.compile(r'<p class="st-why">(.*?)</p>', re.S)
    if len(meta.findall(page)) != 1 or len(why.findall(page)) != 1:
        raise ValueError(f'Missing unique status/selection summary for {date}')
    original_meta = meta.search(page).group(1)
    original_why = why.search(page).group(1)
    # Original wording stays available, explicitly labelled as a historical
    # snapshot, while the visible status never claims it is open right now.
    details = ('<details><summary>Show the original snapshot status and selection note '
               '(may be outdated)</summary><p>' + original_meta + '</p><p>' + original_why + '</p></details>')
    page = meta.sub('<p class="st-meta">Availability not confirmed. Check the publisher before submitting.</p>', page, count=1)
    page = why.sub(lambda _: details, page, count=1)
    notice = (f'<section {MARKER}="true" class="wrap" aria-label="Saved dated brief">'
              f'<h2>Saved dated brief: {html.escape(date)}</h2>'
              '<p>This is a saved snapshot for the date shown, not a current or future availability confirmation. '
              'Pay, deadlines, submission status and links may have changed. '
              'Check the publisher before submitting. '
              '<a href="/writers/submit-today/">See the latest brief</a>.</p></section>')
    return page.replace(MAIN, MAIN + notice, 1)


def restore(archive: Path, root: Path) -> list[str]:
    with gzip.open(archive, 'rt', encoding='utf-8') as f:
        data = json.load(f)
    if data.get('schema') != 1 or not isinstance(data.get('briefs'), dict) or not data['briefs']:
        raise ValueError('Invalid or empty saved brief archive')
    prepared = {}
    # Validate everything before touching output. Reject paths/symlinks rather
    # than allowing an archive key to escape into any other file.
    for date, page in sorted(data['briefs'].items()):
        if not isinstance(date, str) or not isinstance(page, str):
            raise ValueError('Invalid saved brief entry')
        prepared[date] = prepare_snapshot(date, page)
    # Do not allow a deploy to introduce an unsnapshotted page, or to change
    # a snapshotted page without first recording the new version. A later
    # clean build could otherwise silently discard that route or its content.
    generated_dir = root / 'public' / 'writers' / 'submit-today'
    errors = []
    for file in sorted(generated_dir.glob('*/index.html')):
        date = file.parent.name
        if not valid_date(date):
            continue  # the undated landing route and unrelated files are not briefs
        if not file.resolve().is_relative_to(root.resolve()):
            raise ValueError('Unsafe generated brief path')
        text = file.read_text(encoding='utf-8')
        if date not in prepared:
            errors.append(f'{date}: missing archive entry')
        elif MARKER in text:
            if text != prepared[date]:
                errors.append(f'{date}: saved fallback differs from archive')
        elif text != data['briefs'][date]:
            errors.append(f'{date}: generated content differs from archive')
    if errors:
        raise ValueError('Dated brief archive not ready; snapshot the reviewed build before release: '
                         + '; '.join(errors[:5]) + (f' (+{len(errors)-5} more)' if len(errors) > 5 else ''))
    todo = []
    for date, page in prepared.items():
        a = root / 'writers' / 'submit-today' / date / 'index.html'
        b = root / 'public' / 'writers' / 'submit-today' / date / 'index.html'
        for path in (a, b):
            if not path.resolve().is_relative_to(root.resolve()):
                raise ValueError('Unsafe output path')
        if a.exists() != b.exists():
            raise ValueError(f'Generated tree and public mirror disagree for {date}')
        if not a.exists():
            todo.append((date, page, a, b))
    for date, page, a, b in todo:
        for path in (a, b):
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(page, encoding='utf-8')
    return [date for date, _page, _a, _b in todo]


def main() -> None:
    dates = restore(ARCHIVE, ROOT)
    print(f'dated-brief preservation: restored {len(dates)} known paths; existing generated pages untouched')


if __name__ == '__main__':
    main()
