#!/usr/bin/env python3
"""Verify the method-tag promises the Articles section makes to readers.

The roadmap's first rule is that every story says how it was made, and the
section previously made the opposite promise - that every story came out of
conversations with the people in it. That claim is gone, and this script exists
so it cannot come back: it checks the data (the frontmatter gate in
``articles_content``) and the rendered pages, because a tag the loader accepts
but the page never prints is a promise the reader never sees.

Checks, in the order a reader would meet them:

1. Every published story parses with a valid method.
2. ``method: R`` appears only where ``interviews: true`` is set - the roadmap's
   hard rule. Reporting is never claimed, only earned.
3. ``method: V`` and ``D+R`` carry a ``checked`` date that is not in the future.
4. Every story page prints "How this was made" and one chip per tag.
5. The old false claim appears nowhere in the built section.
"""
from __future__ import annotations

import datetime as dt
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import articles_content as ac  # noqa: E402

PUBLIC = ROOT / "public" / "writers" / "articles"

# The sentence that shipped on the Articles landing page. Kept here verbatim so
# the test fails loudly if it is ever restored.
OLD_CLAIM = ("Every story is reported from conversations with the people in it. "
             "Quotes are checked back with the person who said them before publication.")

failures: list[str] = []
checks = 0


def check(cond: bool, message: str) -> None:
    global checks
    checks += 1
    if not cond:
        failures.append(message)


def main() -> int:
    cfg = ac.load_config()
    articles = ac.load_all(cfg)
    today = dt.date.today()

    for a in articles:
        slug = a["slug"]
        method = a.get("method")
        tags = a.get("method_tags") or []

        # 1. a method, and one the section know how to explain
        check(bool(method), f"{slug}: no method")
        check(method in ac.METHOD_TAGS or method in ac.METHOD_COMBOS,
              f"{slug}: unknown method {method!r}")
        check(len(tags) >= 1, f"{slug}: method {method!r} renders no tag")

        # 2. Reported is earned, not declared. "D+R" wears a "Reporting planned"
        # chip, which is NOT a report that the work is done - only an actual R
        # chip claims that, so only an actual R chip demands interviews.
        reports = any(t["code"] == "R" for t in tags)
        check((not reports) or bool(a.get("interviews")),
              f"{slug}: claims Reported without interviews: true")
        check(not any(t["code"] == "PR" for t in tags) or method == "D+R",
              f"{slug}: 'Reporting planned' outside D+R")

        # 3. figures have a date, and the date is real
        if method in ("V", "D+R"):
            checked = a.get("checked")
            check(checked is not None, f"{slug}: {method} needs a checked date")
            if checked:
                check(checked <= today, f"{slug}: checked date is in the future")
                check(checked >= a["published"],
                      f"{slug}: checked date predates publication")

        if a["draft"]:
            continue

        # 4. the page actually shows it
        page = PUBLIC / slug / "index.html"
        check(page.is_file(), f"{slug}: no built page")
        if not page.is_file():
            continue
        html = page.read_text(encoding="utf-8")
        check("How this was made" in html, f"{slug}: page never says how it was made")
        for t in tags:
            check(f'data-method="{t["code"]}"' in html,
                  f"{slug}: page is missing the {t['code']} chip")

    # 5. the retracted claim stays retracted, on every page of the section
    for page in PUBLIC.rglob("index.html"):
        html = page.read_text(encoding="utf-8")
        check(OLD_CLAIM not in html,
              f"{page.relative_to(ROOT)}: still carries the retracted claim")

    if failures:
        print(f"article methods: {len(failures)} problem(s)")
        for f in failures:
            print("  FAIL", f)
        return 1
    print(f"article methods: {checks} checks passed "
          f"({len(articles)} stories, {sum(1 for a in articles if not a['draft'])} published)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
