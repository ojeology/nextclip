#!/usr/bin/env python3
"""Remove unreliable sitemap lastmod values until genuine changes are tracked.

Several page generators put the build day in dateModified. Other dates record a
listing's last verification or an editor-supplied story update, but neither is a
complete record of every substantial page change. Git dates and checkout mtimes
are not reliable substitutes for generated pages either. Sitemap lastmod is
optional; omitting it is more accurate than telling crawlers a rebuild changed the
content. This applies to the child and index, including compatibility aliases.

A future per-route content-change tracker can selectively add dates once it can
prove their provenance. This step deliberately leaves JSON-LD and visible dates
alone; they require a separate editorial/schema audit.
"""
from pathlib import Path
import re
import sys
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent
PUB = ROOT / "public"
NS = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
LASTMOD = re.compile(r"\s*<lastmod>[^<]*</lastmod>")


def strip_lastmods(text: str) -> str:
    """Strip optional lastmod elements while preserving all other XML bytes."""
    return LASTMOD.sub("", text)


def main() -> int:
    sm_path = PUB / "writers" / "sitemap.xml"
    text = sm_path.read_text(encoding="utf-8")
    tree = ET.fromstring(text)
    urls = tree.findall("sm:url", NS)
    if len(urls) < 400:
        sys.exit(f"fix-writers-lastmod: only {len(urls)} urls found - unexpected tree, aborting")
    if any(u.find("sm:loc", NS) is None for u in urls):
        sys.exit("fix-writers-lastmod: sitemap URL without loc")
    cleaned = strip_lastmods(text)
    # Parse before writing, and ensure every URL survives the transformation.
    if len(ET.fromstring(cleaned).findall("sm:url", NS)) != len(urls):
        sys.exit("fix-writers-lastmod: sitemap URL count changed")
    for path in (sm_path, ROOT / "writers" / "sitemap.xml",
                 ROOT / "site" / "sitemap.xml", PUB / "site" / "sitemap.xml"):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(cleaned, encoding="utf-8")
    for path in (ROOT / "sitemap.xml", PUB / "sitemap.xml", PUB / "sitemap_index.xml"):
        if path.is_file():
            index = strip_lastmods(path.read_text(encoding="utf-8"))
            ET.fromstring(index)
            path.write_text(index, encoding="utf-8")
    print(f"fix-writers-lastmod: {len(urls)} URLs; omitted unverified modification dates")
    return 0


if __name__ == "__main__":
    sys.exit(main())
