#!/usr/bin/env python3
"""Gate: the site's AI-discovery surface must describe the site that exists.

Every AI crawler question that is worth failing a build over, in one place:

  1. robots.txt is reachable, and blocks ONLY the training scrapers the owner
     chose to block (CCBot, Meta-ExternalAgent, Amazonbot, Bytespider). The
     assistant crawlers that send readers back - GPTBot, OAI-SearchBot,
     ChatGPT-User, ClaudeBot, Claude-SearchBot, PerplexityBot - must NOT appear
     in a Disallow group.

  2. The root sitemap.xml is an index, every child it declares exists, and the
     URLs the children declare cover every indexable page on disk. Not "most
     of them" - the union must equal the set, because a crawler that trusts the
     index and finds a gap has no way to tell a gap from a decision.

  3. llms.txt and llms-full.txt exist, and llms-full.txt lists exactly the
     indexable pages - no phantom route, no omission. A file that advertises a
     page which 404s is worse than no file at all: it teaches an assistant to
     cite something that does not exist.

This exists because the previous three bugs in this area were all invisible in
the same way: each individual artifact was internally consistent, and only the
comparison between them - or against the pages on disk - showed the problem.
The catalogue counted zero pages while the sitemap listed 691; the front door
was the one page missing the brand layer while the audit reported 0 findings.
So this gate checks the surface as a whole, not each file on its own.
"""
from __future__ import annotations

import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
PUB = ROOT / "public"
ORIGIN = "https://thebryme.com"

# Blocked by owner decision (2026-09-23 / 2026-09-26): pure training scrapers
# with no citation path. They burn bandwidth on a free Render plan and never
# send a reader. Everything below ALLOWED_AI must keep reaching the site.
BLOCKED_AI = ("CCBot", "Meta-ExternalAgent", "Amazonbot", "Bytespider")
ALLOWED_AI = ("GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot",
              "Claude-SearchBot", "PerplexityBot")

problems: list[str] = []
notes: list[str] = []


def indexable_pages() -> set[str]:
    """Every published page whose own markup does not opt out of indexing."""
    out = set()
    for f in PUB.rglob("index.html"):
        rel = f.parent.relative_to(PUB).as_posix()
        route = "/" + (rel + "/" if rel and rel != "." else "")
        src = f.read_text(encoding="utf-8", errors="replace")
        if 'content="noindex' in src:
            continue
        out.add(route)
    return out


def sitemap_urls(path: pathlib.Path) -> set[str]:
    return set(re.findall(r"<loc>(https://thebryme\.com[^<]*)</loc>",
                          path.read_text(encoding="utf-8", errors="replace")))


def main() -> int:
    pages = indexable_pages()
    if not pages:
        problems.append("no published pages found - build the site before gating it")

    # 1. robots.txt -----------------------------------------------------------
    robots = PUB / "robots.txt"
    if not robots.is_file():
        problems.append("robots.txt missing from public/")
    else:
        text = robots.read_text(encoding="utf-8", errors="replace")
        # Parse the User-agent groups so a blocked name is judged by which group
        # it sits in, not by whether the string appears anywhere in the file.
        groups: list[tuple[list[str], list[str]]] = []
        agents: list[str] = []
        rules: list[str] = []
        for line in text.splitlines():
            line = line.split("#", 1)[0].strip()
            if not line:
                continue
            low = line.lower()
            if low.startswith("user-agent:"):
                value = line.split(":", 1)[1].strip()
                if rules:
                    groups.append((agents, rules))
                    agents, rules = [], []
                agents.append(value)
            elif low.startswith(("disallow:", "allow:")) and agents:
                rules.append(line)
        if agents:
            groups.append((agents, rules))

        blocked_groups = [a for a, r in groups
                          if any(x.startswith("Disallow: /") and x.strip() == "Disallow: /" for x in r)]
        # A group's agents are a LIST (several User-agent lines share one rule
        # set). Flatten before asking whether a name is blocked.
        blocked_names = {a.lower() for agents, rules in groups
                         if any(x.strip() == "Disallow: /" for x in rules)
                         for a in agents}
        named = {a.lower() for agents, _r in groups for a in agents}
        for name in ALLOWED_AI:
            if name.lower() in blocked_names:
                problems.append(f"robots.txt blocks {name}, which is allowed by policy")
        for name in BLOCKED_AI:
            if name.lower() not in named:
                notes.append(f"robots.txt no longer names {name} (policy block is now implicit)")
        if "*" not in named:
            problems.append("robots.txt has no wildcard User-agent group")
        notes.append(f"robots.txt: {len(blocked_groups)} disallow-all group(s), "
                     f"{len(groups)} group(s) total")

    # 2. sitemap --------------------------------------------------------------
    root_sm = PUB / "sitemap.xml"
    declared: list[str] = []
    if not root_sm.is_file():
        problems.append("root sitemap.xml missing")
    else:
        head = root_sm.read_text(encoding="utf-8", errors="replace")[:400]
        if "sitemapindex" not in head:
            problems.append("root sitemap.xml is not a sitemap index")
        declared = re.findall(r"<loc>(https://thebryme\.com/[^<]*\.xml)</loc>", head)
        if not declared:
            problems.append("sitemap index declares no children")
    seen_urls: set[str] = set()
    for child_url in declared:
        # child_url ends in the filename already (".../site/sitemap.xml"), so the
        # relative path is used as-is. Appending another "sitemap.xml" looked for
        # site/sitemap.xml/sitemap.xml and reported a real file as missing.
        child = PUB / child_url[len(ORIGIN):].lstrip("/")
        if not child.is_file():
            problems.append(f"sitemap index declares a child that does not exist: {child_url}")
            continue
        got = sitemap_urls(child)
        # Identical coverage under two names is an alias, not a double
        # declaration - writers/sitemap.xml is the submitted address and
        # site/sitemap.xml describes what it covers; both are byte-identical.
        # What must not happen is two DIFFERENT URL sets overlapping.
        if got != seen_urls and (got & seen_urls):
            problems.append(f"{len(got & seen_urls)} URL(s) declared by more than one "
                            f"sitemap child with differing coverage, "
                            f"e.g. {sorted(got & seen_urls)[:3]}")
        seen_urls |= got
    want = {ORIGIN + r for r in pages}
    missing = sorted(want - seen_urls)
    extra = sorted(seen_urls - want)
    if missing:
        problems.append(f"{len(missing)} indexable page(s) in no sitemap: {missing[:5]}")
    if extra:
        problems.append(f"{len(extra)} sitemap URL(s) with no page: {extra[:5]}")
    notes.append(f"sitemap: {len(declared)} child(ren), {len(seen_urls)} URLs, {len(pages)} pages")

    # 3. llms.txt / llms-full.txt --------------------------------------------
    for name in ("llms.txt", "llms-full.txt"):
        f = PUB / name
        if not f.is_file():
            problems.append(f"{name} missing from public/")
            continue
        body = f.read_text(encoding="utf-8", errors="replace")
        if not body.lstrip().startswith("# THE BRYME"):
            problems.append(f"{name} does not open with the expected H1")
        urls = set(re.findall(r"\]\((https://thebryme\.com[^)]*)\)", body))
        phantom = sorted(u for u in urls if u not in want)
        if phantom:
            problems.append(f"{name} advertises {len(phantom)} page(s) that do not exist: {phantom[:3]}")
        if name == "llms-full.txt" and urls:
            absent = sorted(want - urls)
            if absent:
                problems.append(f"llms-full.txt omits {len(absent)} indexable page(s): {absent[:3]}")
        notes.append(f"{name}: {len(urls)} link(s), {f.stat().st_size:,} B")

    for n in notes:
        print("  " + n)
    if problems:
        print()
        for p in problems:
            print("FAIL " + p)
        print(f"\n{len(problems)} problem(s)")
        return 1
    print("\nAI discovery surface: clean")
    return 0


if __name__ == "__main__":
    sys.exit(main())
