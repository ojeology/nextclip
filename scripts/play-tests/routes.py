#!/usr/bin/env python3
"""Where each game lives, in one place.

WHY THIS FILE EXISTS
--------------------
The rebuild retired three public routes: /play/vocabulary-clash/,
/play/word-connect/ and /play/word-detective/ now 301 to /play/detective/.
Their engines are not gone - they were PORTED into
assets/detective/mechanics/ and are still built, at an unlinked noindex path,
for exactly one reason: eight test suites drive the real engines through the
real pages, and they are the only coverage that exists for 250 connect levels,
250 detective levels and 400 clash questions.

Every suite used to hardcode those routes as string literals, which meant the
day the routes retired, eight files needed editing and one would have been
missed. They import from here instead. When the harness is eventually deleted
too, this file is where that is expressed, and the suites that cannot survive
it fail loudly at import rather than quietly testing a 301.
"""
from __future__ import annotations

import os

# The engine harness. Unlinked, noindexed, disallowed in robots.txt, and
# deliberately not a public product page.
HARNESS = "/play/_engine-harness"

# The one product.
DETECTIVE = "/play/detective/"

BASE = os.environ.get("PLAY_BASE", "http://127.0.0.1:8899")

# Where each engine is driven from now. If a suite needs the standalone
# behaviour (a level played on its own page, the level map, the daily), it goes
# here - not to a retired public URL.
WORD_CONNECT = HARNESS + "/word-connect/"
WORD_DETECTIVE = HARNESS + "/word-detective/"
VOCABULARY_CLASH = HARNESS + "/vocabulary-clash/"


def url(path: str, query: str = "") -> str:
    """Absolute URL for a route, with an optional query string."""
    return BASE + path + (("?" + query) if query else "")


def detective() -> str:
    return BASE + DETECTIVE
