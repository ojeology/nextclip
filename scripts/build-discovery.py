#!/usr/bin/env python3
"""Build robots, XML sitemaps and RSS from BRYME's explicit Search policy."""
from __future__ import annotations

import datetime as dt
import email.utils
import html
import json
import os
import re
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

import bryme_config as cfg

ROOT = Path(__file__).resolve().parents[1]
SITE = cfg.site_url()  # SITE_URL env wins; otherwise site.config.json (custom-domain ready)
# Match the allowlist to the tree shape: a routed tree (writers/ present —
# always true on Render, where the checkout ships the migrated layout) is
# validated against the routed artifact; a freshly built unrouted tree uses v24.
_routed_tree = (ROOT / "writers/learn").is_dir()
_al = ROOT / ("content/index-allowlist.routed.json" if _routed_tree else "content/index-allowlist.json")
if not _al.is_file():
    _al = ROOT / "content/index-allowlist.json"
POLICY = json.loads(_al.read_text(encoding="utf-8"))
ROUTES = list(dict.fromkeys(POLICY["routes"]))
# reviewedAt is authored policy and it lives in the SOURCE allowlist. The routed
# artifact is regenerated from that source by build-routing.py, which runs two
# steps after this one - so reading the stamp off the artifact meant a genuinely
# bumped stamp could never take effect in the build that needed it. The stamp
# was advanced to cover today's re-verified records, and this step then rejected
# those very pages as "Future dateModified". Take the stamp from the source;
# take only the route list from whichever file matches the tree shape.
_SOURCE_AL = ROOT / "content/index-allowlist.json"
_STAMP_DOC = json.loads((_SOURCE_AL if _SOURCE_AL.is_file() else _al).read_text(encoding="utf-8"))
# THE PIN WINS, OTHERWISE THE BUILD IS NOT REPRODUCIBLE.
#
# This used to be `max(stamp, today)`. Under CI's SOURCE_DATE_EPOCH pin that
# meant the stamp in the source file beat the pin whenever someone had run the
# allowlist generator on a later calendar day - and every date-derived output
# (the feeds' lastBuildDate, every dateModified, the change log) then carried a
# date the rest of the tree did not have. `git diff --exit-code` failed on
# every CI run from that moment on, on files nobody had edited.
#
# Under a pin, `today` is the pin. Unpinned - which is production - the source
# stamp still wins if it is ahead, so a genuinely bumped review date still takes
# effect on the live site.
_EPOCH = os.environ.get("SOURCE_DATE_EPOCH", "")
_TODAY = (dt.datetime.fromtimestamp(int(_EPOCH), dt.timezone.utc).date()
          if _EPOCH.isdigit() else dt.datetime.now(dt.timezone.utc).date())
REVIEWED = max(dt.date.fromisoformat(_STAMP_DOC["reviewedAt"]), _TODAY)
if _EPOCH.isdigit() and REVIEWED > _TODAY:
    REVIEWED = _TODAY
NEWS_POLICY = json.loads((ROOT / "content/news-allowlist.json").read_text(encoding="utf-8"))
NEWS_ROUTES = set(NEWS_POLICY["routes"])


# Routes that are generated straight into public/ rather than into the routed
# source tree: /play/ is its own property (build-play.py writes it after the
# mirror step), so discovery has to look for it where it actually lives.
PUBLIC_TREES = ("/play/",)


def route_file(route: str) -> Path:
    if route.startswith(PUBLIC_TREES):  # see PUBLIC_TREES above
        return ROOT / "public" / (route.strip("/") + "/index.html")
    return ROOT / ("index.html" if route == "/" else route.strip("/") + "/index.html")


def norm_path(value: object) -> str:
    if isinstance(value, dict):
        value = value.get("@id") or value.get("url") or ""
    if not isinstance(value, str) or not value:
        return ""
    p = re.sub(r"/+", "/", urlsplit(value).path or "/")
    return "/" if p == "/" else p.rstrip("/") + "/"


class MetadataParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.title_parts: list[str] = []
        self.in_title = False
        self.in_jsonld = False
        self.json_parts: list[str] = []
        self.json_blocks: list[str] = []
        self.description = ""
        self.robots = ""
        self.canonical = ""

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        a = {k.lower(): (v or "") for k, v in attrs}
        if tag.lower() == "title":
            self.in_title = True
        elif tag.lower() == "meta":
            if a.get("name", "").lower() == "description":
                self.description = a.get("content", "").strip()
            elif a.get("name", "").lower() == "robots":
                self.robots = a.get("content", "").strip().lower()
        elif tag.lower() == "link" and a.get("rel", "").lower() == "canonical":
            self.canonical = a.get("href", "").strip()
        elif tag.lower() == "script" and a.get("type", "").lower() == "application/ld+json":
            self.in_jsonld = True
            self.json_parts = []

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "title":
            self.in_title = False
        elif tag.lower() == "script" and self.in_jsonld:
            self.in_jsonld = False
            self.json_blocks.append("".join(self.json_parts).strip())
            self.json_parts = []

    def handle_data(self, data: str) -> None:
        if self.in_title:
            self.title_parts.append(data)
        if self.in_jsonld:
            self.json_parts.append(data)

    @property
    def title(self) -> str:
        return re.sub(r"\s+", " ", "".join(self.title_parts)).strip()


def read_page(route: str) -> dict:
    path = route_file(route)
    if not path.is_file():
        raise RuntimeError(f"Allowlisted route has no HTML file: {route}")
    parser = MetadataParser()
    parser.feed(path.read_text(encoding="utf-8"))
    if "noindex" in parser.robots or "index" not in parser.robots:
        raise RuntimeError(f"Allowlisted route is not index,follow: {route} ({parser.robots!r})")
    if norm_path(parser.canonical) != norm_path(route):
        raise RuntimeError(f"Canonical mismatch for {route}: {parser.canonical!r}")
    entities: list[dict] = []
    for raw in parser.json_blocks:
        try:
            value = json.loads(raw)
        except json.JSONDecodeError as exc:
            raise RuntimeError(f"Invalid JSON-LD on {route}: {exc}") from exc
        for obj in value if isinstance(value, list) else [value]:
            if isinstance(obj, dict):
                entities.append(obj)
    article = None
    for obj in entities:
        if obj.get("@type") in {"Article", "NewsArticle", "BlogPosting"}:
            own = norm_path(obj.get("mainEntityOfPage") or obj.get("url"))
            if not own or own == norm_path(route):
                article = obj
                break
    published = str((article or {}).get("datePublished") or "")[:10]
    modified = str((article or {}).get("dateModified") or published or POLICY["reviewedAt"])[:10]
    for label, value in (("datePublished", published), ("dateModified", modified)):
        if value:
            try:
                parsed = dt.date.fromisoformat(value)
            except ValueError as exc:
                raise RuntimeError(f"Invalid {label} on {route}: {value!r}") from exc
            if parsed > REVIEWED:
                raise RuntimeError(f"Future {label} on {route}: {value}")
    return {
        "route": route,
        "url": SITE + route,
        "title": parser.title.removesuffix(" | BRYME").strip(),
        "description": parser.description,
        "article": article,
        "published": published,
        "modified": modified,
    }


def xml_escape(value: object) -> str:
    return html.escape(str(value), quote=True)


def rss_date(value: str) -> str:
    day = dt.date.fromisoformat(value)
    stamp = dt.datetime.combine(day, dt.time(12, 0), tzinfo=dt.timezone.utc)
    return email.utils.format_datetime(stamp)


def build() -> None:
    if len(ROUTES) != len(set(ROUTES)):
        raise RuntimeError("Duplicate routes in index allowlist")
    pages = [read_page(route) for route in ROUTES]

    sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    sitemap += "\n".join(
        f"  <url><loc>{xml_escape(page['url'])}</loc><lastmod>{xml_escape(page['modified'])}</lastmod></url>"
        for page in pages
    )
    sitemap += "\n</urlset>\n"
    (ROOT / "sitemap.xml").write_text(sitemap, encoding="utf-8")

    cutoff = REVIEWED - dt.timedelta(days=2)
    by_route = {page["route"]: page for page in pages}
    unknown_news = NEWS_ROUTES - set(by_route)
    if unknown_news:
        raise RuntimeError(f"News routes are not Search-allowlisted: {sorted(unknown_news)}")
    news_pages = []
    for route in sorted(NEWS_ROUTES):
        page = by_route[route]
        if not page["article"] or not page["published"]:
            raise RuntimeError(f"News route lacks Article/datePublished: {route}")
        date = dt.date.fromisoformat(page["published"])
        if cutoff <= date <= REVIEWED:
            news_pages.append(page)
    news = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n'
    news += "\n".join(
        "  <url><loc>{url}</loc><news:news><news:publication><news:name>BRYME</news:name>"
        "<news:language>en</news:language></news:publication><news:publication_date>{date}</news:publication_date>"
        "<news:title>{title}</news:title></news:news></url>".format(
            url=xml_escape(page["url"]), date=xml_escape(page["published"]), title=xml_escape(page["title"])
        ) for page in news_pages[:1000]
    )
    news += "\n</urlset>\n"
    (ROOT / "news-sitemap.xml").write_text(news, encoding="utf-8")

    # The feed is the writers-property feed (its channel title says so).
    # When this build pass used the routed allowlist, the full site is in
    # `pages`, so restrict membership to /writers/ routes; the writers-only
    # v24 allowlist is already exactly that set. Same feed in every build
    # context (ritual rebuild vs CI/Render checkout) - run 336 drift fix.
    # The feed must publish the address a reader can actually open. Every writers
    # route is served under /writers/ once routing finishes, whatever tree shape
    # this run started from - so the /writers/ prefix is applied here rather than
    # inherited from which allowlist happened to be picked at import time.
    #
    # Without this the feed alternated between two address spaces: a clean build
    # (CI, or `rm -rf writers`) had no writers/learn on disk, so _routed_tree was
    # False, ROUTES came from the unrouted allowlist, and the <link>s went out as
    # thebryme.com/regional/. The very next incremental build saw the routed
    # tree and emitted thebryme.com/writers/regional/. Same page, two addresses,
    # flipping every build - which is what made the determinism gate fail while
    # every individual run looked correct.
    def served(route: str) -> str:
        """The address a reader can open for this route, once routing finishes.

        Idempotent on purpose: on a clean build the route is unrouted
        ("/regional/") and needs the prefix; on an incremental build it has
        already been routed ("/writers/regional/") and must not get a second one.
        Getting this wrong is how /writers/writers/regional/ appeared in the feed.
        """
        if route == "/":
            return "/writers/"
        return route if route.startswith("/writers/") else "/writers" + route

    for page in pages:
        page["writers_url"] = SITE + served(page["route"])
    feed_pages = [page for page in pages if page["article"] and page["published"]]
    # Total order (date, then url): without the url tiebreak, same-day
    # items sorted by input order, which differed between a full ritual
    # rebuild and CI's npm-build-only regeneration -> unstable feed.
    feed_pages.sort(key=lambda page: (page["published"], page["writers_url"]), reverse=True)
    rss = '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>\n'
    rss += f"  <title>BRYME — writing opportunities, guides and verification</title><link>{SITE}/</link>"
    rss += "<description>Legitimate paid-writing opportunities, practical guides and BRYME's firsthand verification record.</description>"
    rss += f'<language>en-ng</language><lastBuildDate>{rss_date(POLICY["reviewedAt"])}</lastBuildDate>'
    rss += f'<atom:link href="{SITE}/feed.xml" rel="self" type="application/rss+xml"/>\n'
    for page in feed_pages[:30]:
        rss += "  <item><title>{title}</title><link>{url}</link><guid isPermaLink=\"true\">{url}</guid>".format(
            title=xml_escape(page["title"]), url=xml_escape(page["writers_url"])
        )
        rss += f"<pubDate>{rss_date(page['published'])}</pubDate><description>{xml_escape(page['description'])}</description></item>\n"
    rss += "</channel></rss>\n"
    (ROOT / "feed.xml").write_text(rss, encoding="utf-8")

    # Five-publication era: the hub sitemap plus one sitemap per property.
    # build-routing.py rewrites this file after the tree is migrated; this
    # template matches it so any build path produces the same robots.txt.
    robots = (
        "User-agent: *\n"
        "Allow: /\n"
        "Disallow: /scripts/\n"
        "Disallow: /content/\n"
        "Disallow: /docs/\n"
        "Disallow: /server/\n"
        "Disallow: /ecosystem/\n\n"
        f"Sitemap: {SITE}/sitemap.xml\n"
        f"Sitemap: {SITE}/writers/sitemap.xml\n"
    )
    (ROOT / "robots.txt").write_text(robots, encoding="utf-8")

    for name in ("sitemap.xml", "news-sitemap.xml", "feed.xml"):
        ET.parse(ROOT / name)
    print(json.dumps({"sitemap_urls": len(pages), "news_urls": len(news_pages), "rss_items": min(30, len(feed_pages))}, indent=2))


if __name__ == "__main__":
    build()
