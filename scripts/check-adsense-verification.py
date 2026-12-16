#!/usr/bin/env python3
"""Require the configured verification code on every sitemap-listed page.

Checks the built output, not templates, so new generators cannot silently miss
verification. This does not require or create ad units, and skips noindex pages.
"""
import json
import pathlib
import sys
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from urllib.parse import urlsplit

ROOT = pathlib.Path(__file__).resolve().parent.parent
PUB = ROOT / "public"
NS = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}

class Head(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_head = False
        self.meta = []
        self.scripts = []
        self.noindex = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "head":
            self.in_head = True
        if tag == "meta" and a.get("name", "").lower() == "robots" and "noindex" in a.get("content", "").lower():
            self.noindex = True
        if self.in_head and tag == "meta" and a.get("name", "").lower() == "google-adsense-account":
            self.meta.append(a.get("content"))
        if self.in_head and tag == "script" and urlsplit(a.get("src", "")).path == "/pagead/js/adsbygoogle.js" and urlsplit(a.get("src", "")).netloc == "pagead2.googlesyndication.com":
            self.scripts.append(a.get("src"))

    def handle_endtag(self, tag):
        if tag == "head":
            self.in_head = False


def main():
    client = json.loads((ROOT / "site.config.json").read_text())["adsense"]["caId"]
    urls = [x.text for x in ET.parse(PUB / "writers/sitemap.xml").findall("s:url/s:loc", NS)]
    errors = []
    for url in urls:
        route = urlsplit(url).path
        page = PUB / route.lstrip("/") / "index.html"
        if not page.is_file():
            errors.append(f"{route}: missing page")
            continue
        parser = Head()
        parser.feed(page.read_text(encoding="utf-8"))
        if parser.noindex:
            errors.append(f"{route}: sitemap includes noindex page")
        # The London game remains ad-free; being indexable is not consent to
        # activate advertising. Check it stays free of Google ad code instead.
        if route == "/play/detective/london/":
            if parser.meta or parser.scripts:
                errors.append(f"{route}: unexpected Google advertising code")
            continue
        if len(parser.meta) > 1 or (parser.meta and parser.meta != [client]):
            errors.append(f"{route}: duplicated or incorrect publisher meta")
        expected = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + client
        if parser.scripts != [expected]:
            errors.append(f"{route}: missing, duplicated or incorrect verification script")
    if not urls:
        errors.append("sitemap has no URLs")
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    print(f"AdSense verification: {len(urls)} sitemap pages checked; London intentionally ad-free; 0 problems")
    return 0

if __name__ == "__main__":
    sys.exit(main())
