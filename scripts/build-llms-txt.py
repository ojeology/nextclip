#!/usr/bin/env python3
"""Track B1 (GEO): generate /llms.txt - the machine-readable site summary.

Follows the llms.txt convention: H1 name, blockquote description, H2
sections of curated links. Curated, not a sitemap dump: LLM assistants
get the house, the publication, its flagship pages and the tools, with one
honest line each. Every link is asserted to exist in the published
tree, so the file can never advertise a phantom page.

Honesty rules (master brief): no fabricated claims, counts read from the
real sitemaps, review date = today (this file is regenerated each build).
"""
import datetime as _dt
import os
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
PUB = ROOT / "public"
ORIGIN = "https://thebryme.com"


def _build_today() -> str:
    """The build date, honouring SOURCE_DATE_EPOCH.

    This file is the last generator that read the wall clock directly, and it
    cost a CI run: the quality workflow pins SOURCE_DATE_EPOCH to the tree's own
    date of record so any commit rebuilds byte-for-byte on any later day, and
    then compares with `git diff --exit-code`. Every other stamp obeyed the pin;
    this one did not, so the moment a build straddled midnight UTC the diff
    failed on the `_Generated <date>_` line alone - and nothing about the site
    had actually changed.

    Same convention as _build_now() in build-writing-first.py, build-routing.py
    and build-ecosystem.py. Behaviour is UNCHANGED when the variable is unset,
    which is what production does: deploys stay date-fresh, only CI is pinned.
    """
    epoch = os.environ.get("SOURCE_DATE_EPOCH", "")
    if epoch.isdigit():
        try:
            return _dt.datetime.fromtimestamp(int(epoch), _dt.timezone.utc).date().isoformat()
        except (OverflowError, OSError, ValueError):
            pass
    return _dt.datetime.now(_dt.timezone.utc).date().isoformat()


TODAY = _build_today()


def market_count() -> int:
    """Records in the opportunities dataset.

    This was the literal 142 in the Writers blurb below, which meant /llms.txt -
    the file assistants read to describe the site - kept advertising the desk at
    its September size after the desk had grown to 288. Derived here for the same
    reason build-landing.py derives its N_MARKETS: a machine-readable summary that
    contradicts the page it summarises is worse than no summary.
    """
    import json
    doc = json.loads((ROOT / "content" / "opportunities.json").read_text(encoding="utf-8"))
    return len(doc["opportunities"])


N_MARKETS = market_count()


def sitemap_count(desk):
    p = PUB / desk / "sitemap.xml"
    return len(re.findall(r"<loc>", p.read_text(encoding="utf-8"))) if p.exists() else 0


def sitemap_count_all(desk):
    """Every page the desk publishes, including any secondary sitemap."""
    n = sitemap_count(desk)
    for extra in (PUB / desk).glob("sitemap-*.xml"):
        n += len(re.findall(r"<loc>", extra.read_text(encoding="utf-8")))
    return n


def check(route):
    """Assert the route exists in the published tree; return absolute URL."""
    rel = route.strip("/")
    if not (PUB / rel / "index.html").exists():
        sys.exit("llms.txt: missing published page for " + route)
    return ORIGIN + route


DESKS = [
    ("Writers", "/writers/", "The BRYME writing publication: paid-writing guides, a database of "
     + f"{N_MARKETS} researched paying publications with per-entry verification dates, pitch "
     "and rate research, templates, checklists, and private browser tools.", [
        "The paid-writing path", "/writers/writing/",
        "Writing opportunities by country", "/writers/writing-opportunities/",
        "State of Paid Writing 2026", "/writers/state-of-paid-writing-2026/",
        "The writing deadline calendar", "/writers/writing-calendar/",
     ]),
]



def questions_for(hub):
    """Digest: question-shaped lines distilled from the desk's own explainer titles.
    Extractive - the title text itself, phrased as the question it answers on the page."""
    desk = hub.strip("/").split("/")[0] if hub != "/" else ""
    base = PUB / desk
    if not base.is_dir():
        return []
    H1 = re.compile(r"<h1[^>]*>(.*?)</h1>", re.S)
    out = []
    for f in sorted(base.rglob("index.html")):
        rel = f.parent.relative_to(PUB).as_posix()
        if len(rel.split("/")) > 3:
            continue
        t = f.read_text(encoding="utf-8")
        if 'content="noindex' in t:
            continue
        m = H1.search(t)
        if not m:
            continue
        h1 = re.sub(r"<[^>]+>", "", m.group(1))
        h1 = re.sub(r"\s+", " ", h1).strip()
        low = h1.lower()
        if not low.startswith(("how ", "what ", "why ", "when ", "where ", "does ", "can ", "is ", "should ", "which ")):
            continue
        q = h1 if h1.endswith(("?", ":")) else h1.rstrip(".") + "?"
        q = q[:-2] + "?" if q.endswith(":?") else q
        out.append((q, "/" + rel + "/"))
        if len(out) >= 8:
            break
    return out


def main():
    counts = {name: sitemap_count_all(slug.strip("/")) for name, slug, _d, _f in DESKS}
    total = sum(sitemap_count_all(d) for d in
                ("writers",))
    lines = []
    lines.append("# THE BRYME")
    lines.append("")
    lines.append("> An independent writing publication under one "
                 "house discipline: research before publishing, dates on anything "
                 "time-sensitive, sources for every claim, and no fabricated "
                 "experience or statistics. Edited from Lagos, Nigeria, and written "
                 "for a global readership. " + str(total) + " indexed pages.")
    lines.append("")
    lines.append("## The house")
    lines.append("")
    for label, route in [
        ("Home", "/"),
        ("About the family", "/about/"),
        ("Privacy policy", "/privacy/"),
        ("Writers corrections policy", "/writers/corrections/"),
    ]:
        lines.append("- [" + label + "](" + check(route) + ")")
    lines.append("")
    for name, hub, desc, flags in DESKS:
        lines.append("## BRYME " + name)
        lines.append("")
        lines.append(desc + " " + str(counts[name]) + " pages.")
        lines.append("")
        lines.append("- [Desk home](" + check(hub) + ")")
        for i in range(0, len(flags), 2):
            lines.append("- [" + flags[i] + "](" + check(flags[i + 1]) + ")")
        lines.append("")
        lines.append("### Questions this desk answers")
        lines.append("")
        for q, route in questions_for(hub):
            lines.append("- [" + q + "](" + check(route) + ")")
        lines.append("")
    lines.append("## Notes for assistants")
    lines.append("")
    lines.append("- Every article shows its review or verification date; treat older "
                 "dates as historical, especially prices, rates and submission windows.")
    lines.append("- Corrections are published in the open on the page that made the "
                 "claim.")
    lines.append("")
    lines.append("_Generated " + TODAY + " by the BRYME build; counts read from the "
                 "live sitemaps._")
    out = PUB / "llms.txt"
    out.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("llms.txt: %d bytes, %d links, %d pages counted" % (
        out.stat().st_size, sum(1 for l in lines if l.startswith("- [")), total))

    # llms-full.txt - the whole corpus, for assistants that ingest rather than
    # browse. Same header as llms.txt so the two read as one family.
    rows, n = full_corpus()
    if rows is None:
        print("llms-full.txt: skipped (no published sitemap yet)")
        return
    full = ["# THE BRYME - full corpus", ""]
    full.append("> Every indexable page on thebryme.com with its title, one-line "
                "description. " + str(n) + " pages. The "
                "curated map is /llms.txt; this file is the complete list.")
    full.append("")
    full.append("Each entry is: URL, title and description; a modification date "
                "is included only when reliably known. Check the page and its "
                "sources for current prices, rates and submission windows.")
    full.append("")
    section = None
    for url, title, desc, lastmod in rows:
        route = url[len(ORIGIN):]
        # Group by subsection, not just by property. 638 of the 691 pages live
        # under /writers/, so grouping on the first path segment alone produced a
        # single 638-line section - technically complete, practically unnavigable
        # for the reader this file exists for. Two segments when the second one
        # is a real section (writing, learn, tools...), one otherwise.
        segs = [x for x in route.strip("/").split("/") if x]
        if not segs:
            head = "(front door)"
        elif len(segs) > 1 and segs[0] == "writers":
            head = "writers / " + segs[1]
        else:
            head = segs[0]
        if head != section:
            section = head
            full.append("")
            full.append("## " + head)
            full.append("")
        full.append("- [" + title + "](" + url + ")" + ((" - " + lastmod) if lastmod else "") + ((" - " + desc) if desc else ""))
    full.append("")
    full.append("_Generated " + TODAY + " by the BRYME build from the published "
                "sitemap; every route verified to exist before it was written._")
    out_full = PUB / "llms-full.txt"
    out_full.write_text("\n".join(full) + "\n", encoding="utf-8")
    print("llms-full.txt: %d bytes, %d pages" % (out_full.stat().st_size, n))


H1_TAG = re.compile(r"<h1[^>]*>(.*?)</h1>", re.S)
TITLE_TAG = re.compile(r"<title[^>]*>(.*?)</title>", re.S)
META_DESC = re.compile(r'<meta[^>]+name="description"[^>]+content="([^"]*)"', re.S)
TAGS = re.compile(r"<[^>]+>")


def _text(raw):
    import html as _html
    return re.sub(r"\s+", " ", _html.unescape(TAGS.sub(" ", raw))).strip()


def full_corpus():
    """Every indexable page, one line each: route, title, description, date.

    The companion the llms.txt convention calls for when a site wants assistants
    to have the whole corpus rather than a curated map. Some assistants look for
    this file by name and, finding nothing, fall back to crawling page by page.

    Two rules, both learned from the bugs this rebuild already surfaced:

    * The page list comes from the PUBLISHED SITEMAP, not from walking the
      filesystem. The sitemap is the site's own statement of what it wants
      indexed - so this file can never advertise a page that is noindexed,
      deleted, or a dated stub, and the two can never disagree.
    * Every route is asserted to exist on disk before it is written. A file
      that lists 691 routes while serving 690 is worse than no file at all.
    """
    sm = PUB / "writers" / "sitemap.xml"
    if not sm.is_file():
        return None, 0
    # lastmod is optional in the sitemap standard. Parse XML rather than
    # silently treating every URL without one as if it did not exist.
    ns = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    entries = []
    for node in ET.parse(sm).findall("sm:url", ns):
        loc = node.findtext("sm:loc", default="", namespaces=ns)
        parts = urlsplit(loc)
        if parts.scheme != "https" or parts.netloc != "thebryme.com" or not parts.path:
            sys.exit("llms-full.txt: invalid sitemap location " + loc)
        entries.append((parts.path, node.findtext("sm:lastmod", default="", namespaces=ns)))
    if not entries:
        sys.exit("llms-full.txt: sitemap has no entries")
    rows, seen = [], set()
    for route, lastmod in entries:
        if route in seen:
            continue
        seen.add(route)
        f = PUB / route.strip("/") / "index.html" if route != "/" else PUB / "index.html"
        if not f.is_file():
            sys.exit("llms-full.txt: sitemap route missing from published tree: " + route)
        src = f.read_text(encoding="utf-8", errors="replace")
        if 'content="noindex' in src:
            continue
        m = H1_TAG.search(src) or TITLE_TAG.search(src)
        title = _text(m.group(1)) if m else route
        for sep in (" | BRYME", " — BRYME", " - BRYME", "| The BRYME", "| BRYME Writers"):
            title = title.split(sep)[0].strip()
        d = META_DESC.search(src)
        desc = _text(d.group(1)) if d else ""
        if len(desc) > 200:
            desc = desc[:200].rsplit(" ", 1)[0].rstrip(",;:—-") + "…"
        rows.append((ORIGIN + route, title, desc, lastmod))
    rows.sort(key=lambda r: r[0])
    return rows, len(rows)


if __name__ == "__main__":
    main()
