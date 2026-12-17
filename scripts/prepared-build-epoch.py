#!/usr/bin/env python3
"""Return the UTC epoch of the source tree's prepared daily-brief date.

A release is rebuilt from reviewed, archived pages. Without an explicit
SOURCE_DATE_EPOCH, production uses this date instead of the host clock so the
build matches that reviewed archive. To advance the date, prepare and review a
new archive using an explicit epoch, then commit it with the generated tree.
"""
from __future__ import annotations

import datetime as dt
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def prepared_epoch(manifest: Path) -> int:
    data = json.loads(manifest.read_text(encoding='utf-8'))
    value = data.get('date')
    if not isinstance(value, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', value):
        raise ValueError('Prepared brief manifest must have a YYYY-MM-DD date')
    day = dt.date.fromisoformat(value)
    return int(dt.datetime.combine(day, dt.time(), tzinfo=dt.timezone.utc).timestamp())


def main() -> None:
    print(prepared_epoch(ROOT / 'content' / 'submit-today.json'))


if __name__ == '__main__':
    main()
