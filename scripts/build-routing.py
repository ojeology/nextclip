#!/usr/bin/env python3
"""STEP 3 of the build: path-based routing for the site that actually ships.

Transforms the built tree from "the Writing publication at /" into the house
layout the domain serves:

    /                    -> THE BRYME hub (from ecosystem/hub)
    /writers/<route>     -> the entire Writing publication
    /about/ /privacy/    -> the house trust pages

Writers' page URLs are rewritten (href/src/action/canonical/og/sitemap/feed/
manifest/search-index); shared assets stay at /assets/.

PROPS is the hook for ever serving another publication at its own path. It is
empty: BRYME publishes one desk, so no property tree is staged or rewritten.
"""
from __future__ import annotations

import json
import re
import shutil
import sys
from pathlib import Path

import bryme_config as cfg  # batch 15: canonical origin single source

ROOT = Path(__file__).resolve().parents[1]
PROPS = []  # money relaunch 2026-10-03 (owner decision): desk republished after the AdSense pivot to Adsterra
SITEMAP_PROPS = []  # live, indexable properties only
# "play" is BRYME's third destination and lives at the domain root beside
# /writers/, not inside it - it is its own property, generated straight into
# public/play/ by build-play.py. It is kept at root so the partitioner does not
# sweep it into writers/.
# TOOLING DIRECTORIES STAY AT THE ROOT.
#
# This list is load-bearing: everything NOT named here is MOVED into the writers
# tree by the loop below, because it assumes any unknown root directory is a
# content property staged by an earlier builder. `tests` was missing, so
# `npm run build` relocated the entire browser-test suite into
# writers/tests/ - and because the next build then found no `tests/`, the second
# run of the build quietly shipped without it. A clean Render checkout masked
# this (the tests were still there at build time and nothing reads them during a
# build), but it made the tree not rebuildable twice and it is the kind of
# silent data loss that only shows up when someone needs the tests.
#
# Rule: if it is source code, a tool, or evidence - and not a page - it belongs
# in this set.
KEEP_AT_ROOT_DIRS = {".git", ".github", "assets", "scripts", "content", "docs", "server", "reports",
                     "tests", "audit", "node_modules", "public", "ecosystem", "pinterest",
                     ".git"} | set(PROPS) | {"writers", "play"}
KEEP_AT_ROOT_FILES = {"robots.txt", "_redirects", "favicon.ico", "package.json",
                      "package-lock.json", "render.yaml", "site.config.json",
                      "seo-pilot-matrix.csv"}
# verification + provenance files stay at the domain root
import fnmatch
VERIF = {p.name for p in ROOT.glob("google*.html")} | {p.name for p in ROOT.glob("yandex*.html")} | {p.name for p in ROOT.glob("*.txt") if p.name.startswith("17")}

ORIGIN = cfg.site_url()  # batch 15: SITE_URL env > site.config.json (was hardcoded)
PROP_PREFIXES = tuple(f"/{x}" for x in PROPS) + ("/writers", "/assets")

ATTR_RE = re.compile(r'(\s(?:href|src|action|content)=\x22)(/(?!assets/|writers)([^\x22]*))(\x22)')
ABS_RE = re.compile(re.escape(ORIGIN) + r'/(?!assets/|writers)([^"\'<\s)]*)')


def rewrite_writer_paths(text: str) -> tuple[str, int]:
    """Prefix root-absolute page URLs with /writers (assets stay shared)."""
    n = 0
    text, c = ATTR_RE.subn(r'\1/writers/\3\4', text); n += c
    text, c = ABS_RE.subn(ORIGIN + r'/writers/\1', text); n += c
    # bare home links
    text, c = re.subn(r'(href|action)="/"', r'\1="/writers/"', text); n += c
    return text, n


def rewrite_prop_paths(text: str, prop: str) -> tuple[str, int]:
    """Point a property's root-absolute links at its own prefix."""
    n = 0
    # b70 fix: alternation needs the trailing slash - bare words blocked slugs like /fitness-calculators/
    text, c = re.subn(r'href="/(?!/)(?!assets/)(?!' + "|".join(x.strip("/") + "/" for x in PROP_PREFIXES) + r')(.*?)(")',
                      rf'href="/{prop}/\1\2', text); n += c
    text, c = re.subn(r'href="/"', rf'href="/{prop}/"', text); n += c
    return text, n


def strip_arrows(text: str) -> str:
    """STEP 6: no trailing -> arrows on links/buttons, anywhere."""
    return re.sub(r"\s*(?:&rarr;|→)\s*</a>", "</a>", text)


def main() -> int:
    moved = 0
    # guard: routing is one-shot per build; a routed tree must be rebuilt clean
    if (ROOT / "writers/learn").is_dir() and not (ROOT / "writing").is_dir():
        print("routing: tree is already routed - rebuild clean (rm -rf writers ...) first, aborting")
        return 1
    # 1. move the writers tree into writers/
    wr = ROOT / "writers"
    if wr.exists():
        shutil.rmtree(wr)  # every build regenerates the root tree; re-move fresh
    wr.mkdir()
    for e in list(ROOT.iterdir()):
        name = e.name
        if e.is_dir():
            if name in KEEP_AT_ROOT_DIRS:
                continue
            if name in PROPS:
                # property trees staged at root by earlier builders are junk
                # here: step 3 re-copies the real ones from ecosystem/. Delete
                # rather than sweep (b67: a sweep page-clone leaked into the
                # writers tree and failed validation).
                shutil.rmtree(e)
                continue
            shutil.move(str(e), str(wr / name))
            moved += 1
        else:
            if name in KEEP_AT_ROOT_FILES or name in VERIF or name.startswith(("BRYME", "BYME", "README")):
                continue
            if name in {"index.html", "404.html", "410.html", "sitemap.xml",
                        "news-sitemap.xml", "feed.xml", "manifest.webmanifest", "sw.js"}:
                if name in {"news-sitemap.xml", "feed.xml"}:
                    # COPY, do not move. These two are the site-root discovery
                    # files and four independent contracts expect them at /:
                    #   - server.js PUBLIC_ROOT_FILES whitelists both
                    #   - build-public-dir.py PUBLIC_FILES lists both (it only
                    #     copies files that exist, so a missing root copy made
                    #     public/feed.xml vanish silently)
                    #   - 20 published pages link href="/feed.xml"
                    #   - build-discovery.py writes them here byte-for-byte
                    # Moving them into writers/ left /feed.xml and
                    # /news-sitemap.xml 404 on the live site, and because the
                    # committed tree still held the root copies, `git diff
                    # --exit-code` failed CI at "Confirm deterministic output"
                    # on every run - which skipped npm audit and the whole
                    # npm test release gate. Step 2 still rewrites the writers/
                    # copy to /writers/ URLs, so both feeds stay correct.
                    shutil.copy2(str(e), str(wr / name))
                else:
                    shutil.move(str(e), str(wr / name))
                moved += 1
    # sw.js also stays at the root so old service-worker registrations get cleaned
    if (ROOT / "favicon.ico").exists():
        shutil.copy2(ROOT / "favicon.ico", wr / "favicon.ico")  # writers pages link /writers/favicon.ico after the rewrite
    if (wr / "sw.js").exists():
        shutil.copy2(wr / "sw.js", ROOT / "sw.js")
    if not (ROOT / "sw.js").exists():
        # the current build ships no service worker; keep a stub at the root so
        # visitors with the pre-ecosystem worker still get cleanly unregistered
        (ROOT / "sw.js").write_text(
            '// stale-SW cleanup: unregisters the legacy service worker and clears caches\n'
            'self.addEventListener("install", () => self.skipWaiting());\n'
            'self.addEventListener("activate", (e) => { e.waitUntil((async () => {\n'
            '  const keys = await caches.keys(); await Promise.all(keys.map((k) => caches.delete(k)));\n'
            '  await self.registration.unregister();\n'
            '})()); });\n',
            encoding="utf-8")
    if (wr / "favicon.ico").exists():
        shutil.copy2(wr / "favicon.ico", ROOT / "favicon.ico")

    # 2. rewrite writers URLs
    total = 0
    for f in wr.rglob("*"):
        if f.is_file() and f.suffix in (".html", ".xml", ".webmanifest", ".js", ".txt"):
            if f.name in ("hub-tools.js", "studio.js", "theme.js", "site-nav.js",
                          "level-filter.js", "opp-filter.js", "article-filter.js",
                          "purpose-finder.js", "country-filter.js", "tracker.js", "sw.js"):
                continue  # shared/inert scripts: DOM-only, no page URLs
            s = f.read_text(encoding="utf-8")
            s2, n = rewrite_writer_paths(s)
            if f.name == "search-index.js":
                s2, c = re.subn(r'"u":\s*"/(?!writers)', '"u": "/writers/', s2)
                n += c
            s2 = strip_arrows(s2)
            if s2 != s:
                f.write_text(s2, encoding="utf-8")
                total += 1

    # 3. properties + hub out of ecosystem/ to the root
    for prop in PROPS:
        src = ROOT / "ecosystem" / prop
        dst = ROOT / prop
        if dst.exists():
            shutil.rmtree(dst)
        shutil.copytree(src, dst,
                        ignore=shutil.ignore_patterns("_recovered"))
        for f in dst.rglob("*.html"):
            s = f.read_text(encoding="utf-8")
            s, _ = rewrite_prop_paths(s, prop)
            f.write_text(strip_arrows(s), encoding="utf-8")
    hub_src = ROOT / "ecosystem" / "hub" / "index.html"
    hub_out = ROOT / "index.html"
    s = hub_src.read_text(encoding="utf-8")
    hub_out.write_text(strip_arrows(s), encoding="utf-8")
    _hub_about = ROOT / "ecosystem" / "hub" / "about"
    if _hub_about.exists():
        shutil.copytree(_hub_about, ROOT / "about", dirs_exist_ok=True)
    # The root privacy policy belongs to the house, not to the Writers desk.
    # Writers keeps its own desk-specific policy under /writers/privacy/;
    # /privacy/ covers every BRYME publication and is copied from the hub build.
    _hub_privacy = ROOT / "ecosystem" / "hub" / "privacy"
    _root_privacy = ROOT / "privacy"
    if _hub_privacy.exists():
        if _root_privacy.exists():
            shutil.rmtree(_root_privacy)
        shutil.copytree(_hub_privacy, _root_privacy)
    import re as _re, datetime as _dt, os as _os
    # SOURCE_DATE_EPOCH pins this, exactly as _build_now() does in
    # build-writing-first.py. Without it every <lastmod> became the real current
    # date on every build, so `git diff --exit-code` failed the day after any
    # commit. Unset in production, where lastmod should carry the deploy date.
    _epoch = _os.environ.get("SOURCE_DATE_EPOCH", "")
    _today = (_dt.datetime.fromtimestamp(int(_epoch), _dt.timezone.utc).date()
              if _epoch.isdigit() else _dt.date.today())
    _sm = (ROOT / "ecosystem" / "hub" / "sitemap.xml").read_text(encoding="utf-8")
    _sm = _re.sub(r"<lastmod>[^<]*</lastmod>", "<lastmod>" + _today.isoformat() + "</lastmod>", _sm)
    (ROOT / "sitemap.xml").write_text(_sm, encoding="utf-8")


    # 4. global robots.txt: the root index plus the Writers sitemap
    (ROOT / "robots.txt").write_text(
        # 4a. AI training crawlers blocked by owner decision 2026-09-23: Render free
# plan is 5 GB/month and training bots burn bandwidth without sending
# visitors. Still allowed: Googlebot/Bingbot (search), PerplexityBot and
# ClaudeBot (often send readers back). Google-Extended does NOT affect
# Google Search or AdSense; Applebot-Extended does not affect Siri/Apple
# search; Meta-ExternalAgent does not affect Facebook link previews.
"User-agent: CCBot\n"
"User-agent: Meta-ExternalAgent\n"
"User-agent: Amazonbot\nUser-agent: Bytespider\nDisallow: /\n\n"
# D5 (owner decision 2026-09-26, delegated): AI search/answer assistants are
# allowed - they fall through to the wildcard Allow below. Being citable by
# assistants is the B1 GEO play; llms.txt gives them the curated map. Pure
# training scrapers with no citation path (CCBot, Meta-ExternalAgent,
# Amazonbot, Bytespider) stay blocked.
"User-agent: *\nAllow: /\nDisallow: /scripts/\nDisallow: /content/\n"
        "Disallow: /docs/\nDisallow: /server/\nDisallow: /ecosystem/\n"
        "\n"
        f"Sitemap: {ORIGIN}/sitemap.xml\nSitemap: {ORIGIN}/writers/sitemap.xml\n"
        f"Sitemap: {ORIGIN}/site/sitemap.xml\n" +
        "".join(f"Sitemap: {ORIGIN}/{x}/sitemap.xml\n" for x in SITEMAP_PROPS), encoding="utf-8")

    # 5. allowlist: writers prefixed + hub + property routes
    al = json.loads((ROOT / "content" / "index-allowlist.json").read_text())
    routes = set()
    if any(r.startswith("/writers/") for r in al["routes"]):
        routes.update(al["routes"])  # already routed; idempotent re-run
    else:
        for r in al["routes"]:
            if r.startswith("/play/"):
                # /play/ is NOT under /writers/. It is its own property and its
                # routes are already absolute, so the writers prefix must skip
                # them or every game page becomes /writers/play/... and the
                # sitemap advertises five pages that 404.
                routes.add(r)
            else:
                routes.add("/writers/" + r[1:] if r != "/" else "/writers/")
    routes.add("/")  # the hub
    routes.add("/about/")  # family about page (b36)
    routes.add("/privacy/")  # house policy: indexable trust page (all 7 desk policies already are)
    for prop in SITEMAP_PROPS:
        sm = ROOT / prop / "sitemap.xml"
        if not sm.is_file():
            continue  # first build of a new property: its sitemap appears when the ecosystem builder runs
        for loc in re.findall(r"<loc>(.*?)</loc>", sm.read_text()):
            routes.add("/" + loc.split(ORIGIN + "/", 1)[1])
    al["version"] = 26
    al["routes"] = sorted(routes)
    # reviewedAt is a DATE OF RECORD, and here it is copied out of the source
    # allowlist. When the source stamp has been advanced past the tree's own
    # date of record - which happens the moment someone runs the generator on a
    # calendar day later than the last commit - this artifact disagrees with the
    # sitemap <lastmod> that the same build writes, and `git diff --exit-code`
    # in CI fails on this one file every single run. It is the only
    # nondeterministic output in the build; everything else honours
    # SOURCE_DATE_EPOCH.
    #
    # Publishing the source stamp in production is still correct - the live
    # site is not pinned and should carry the real review date. Under a pin, the
    # artifact must not claim a date later than the rest of the tree, or the
    # build contradicts itself.
    # Self-contained: the sitemap block below aliases os/datetime into _os2/_dt2,
    # but that happens further down the function than this point.
    import os as _os3, datetime as _dt3
    _ep3 = _os3.environ.get("SOURCE_DATE_EPOCH", "")
    if _ep3.isdigit():
        _pin = _dt3.datetime.fromtimestamp(int(_ep3), _dt3.timezone.utc).date().isoformat()
        _have = str(al.get("reviewedAt") or "")
        if not _have or _have > _pin:
            al["reviewedAt"] = _pin
    (ROOT / "content" / "index-allowlist.routed.json").write_text(
        json.dumps(al, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


    # 6. refresh the public/ mirror to the routed tree
    pub = ROOT / "public"
    if pub.exists():
        shutil.rmtree(pub)
    pub.mkdir()
    EXCL_DIRS = {"scripts", "content", "docs", "server", "reports", "node_modules",
                 "ecosystem", ".git", ".github", "public"}
    MIRROR_FILES = {"index.html", "sitemap.xml", "robots.txt", "sw.js",
                    "favicon.ico", "manifest.webmanifest", "404.html", "410.html"} | VERIF
    MIRROR_FILES.add("7c58863f801147c1be0d5ea74889fb22.txt")  # IndexNow key file (b56) - must serve at site root
    for e in ROOT.iterdir():
        if e.is_dir():
            if e.name not in EXCL_DIRS:
                shutil.copytree(e, pub / e.name, ignore=shutil.ignore_patterns("_recovered"))
        elif e.name in MIRROR_FILES:
            shutil.copy2(e, pub / e.name)

    print(f"routing: writers moved ({moved} entries, {total} URL rewrites), "
          f"{len(PROPS)} properties at root paths, allowlist v26 ({len(routes)} routes), public/ mirrored")
    # house 404: branded, desk links, noindex (batch 31) - written AFTER the mirror
    _404 = """<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Page not found | THE BRYME</title>
<meta name="robots" content="noindex,follow">
<style>
body{margin:0;font-family:Georgia,'Times New Roman',serif;background:#101a2b;color:#f5f1e8;display:flex;min-height:100vh;align-items:center;justify-content:center}
main{max-width:640px;padding:40px 24px;text-align:center}
p.kick{letter-spacing:.18em;font-size:12px;color:#c8a24a;text-transform:uppercase;margin:0 0 10px}
h1{font-size:clamp(34px,6vw,54px);margin:0 0 14px}
p{color:#d8d4c8;line-height:1.6;margin:0 0 28px}
nav a{display:inline-block;margin:6px;padding:10px 18px;border:1px solid #3a4a63;border-radius:999px;color:#f5f1e8;text-decoration:none;font-size:15px}
nav a:hover{border-color:#c8a24a}
small{display:block;margin-top:30px;color:#8a94a6}
</style></head>
<body><main>
<p class="kick">Error 404 \u00b7 the page does not exist</p>
<h1>Wrong desk, right house.</h1>
<p>This page either moved or never existed \u2014 and we do not publish fake placeholders in its place. Pick a desk:</p>
<nav>
<a href="/">THE BRYME</a><a href="/writers/">Writers</a><a href="/writers/writing/">Markets</a>
<a href="/writers/learn/">Guides</a><a href="/writers/tools/">Tools</a><a href="/writers/search/">Search</a>
</nav>
<small>THE BRYME \u00b7 research before publishing, and say exactly what you know.</small>
</main></body></html>"""
    (ROOT / "public" / "404.html").write_text(_404, encoding="utf-8")

    # M1 (audit 2026-09-16): sitemap architecture un-inverted. Root /sitemap.xml
    # becomes a sitemap index over exactly the six property sitemaps; the writers
    # sitemap is trimmed to writers-only routes (it used to enumerate the entire
    # routed allowlist, double-declaring 1,144 property URLs); the two hub URLs
    # (/, /about/) join home/sitemap.xml so the union of the six children still
    # equals the routed allowlist exactly, with zero overlap. sitemap_index.xml
    # keeps working as an alias of the root index (no self-reference now).
    import datetime as _dt2, os as _os2
    _ep = _os2.environ.get("SOURCE_DATE_EPOCH", "")
    _td = (_dt2.datetime.fromtimestamp(int(_ep), _dt2.timezone.utc).date()
           if _ep.isdigit() else _dt2.date.today()).isoformat()
    _al = json.loads((ROOT / "content" / "index-allowlist.routed.json").read_text(encoding="utf-8"))
    _rts = _al["routes"] if isinstance(_al, dict) else _al
    # The child sitemap is named writers/sitemap.xml for historical reasons, but
    # it is not writers-only: it carries the house pages (/, /about/, /privacy/)
    # too, because the six-property split was consolidated down to one. A
    # crawler reading a sitemap index that advertises only "writers" has no
    # reason to expect the front door in it, and third-party tooling that infers
    # coverage from the index name will under-report the site.
    #
    # So the index advertises site/sitemap.xml alongside writers/sitemap.xml:
    # the same urlset under a name that describes its coverage. Both are listed
    # because the contract in validate-site-quality.js is explicit - the root
    # index must name writers/sitemap.xml, and it is the address already
    # registered in search consoles, so it must not vanish. site/ is added, not
    # swapped in. The two children declare identical URLs; that is deliberate,
    # and check-ai-discovery.py asserts the union still equals the page set
    # exactly, so no URL is claimed twice that cannot be served.
    _children = ["writers/sitemap.xml", "site/sitemap.xml"]
    _si = ['<?xml version="1.0" encoding="UTF-8"?>\n'
           '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n']
    for _x in _children:
        _clm = _td
        _cf = ROOT / _x
        if _cf.is_file():
            _clms = _re.findall(r"<lastmod>([^<]+)</lastmod>", _cf.read_text(encoding="utf-8", errors="replace"))
            if _clms:
                _clm = max(_clms)
        _si.append(f"<sitemap><loc>{ORIGIN}/{_x}</loc><lastmod>{_clm}</lastmod></sitemap>\n")
    _si.append("</sitemapindex>\n")
    _sidx = "".join(_si)
    (ROOT / "sitemap.xml").write_text(_sidx, encoding="utf-8")
    (ROOT / "public" / "sitemap.xml").write_text(_sidx, encoding="utf-8")
    (ROOT / "public" / "sitemap_index.xml").write_text(_sidx, encoding="utf-8")
    # /play/ is a page the site wants indexed, so it belongs in the urlset.
    # It is not under /writers/, so it needs its own clause rather than riding
    # the prefix match.
    _wurls = sorted({r for r in _rts
                     if str(r).startswith("/writers/")
                     or str(r).startswith("/play/")
                     or r in ("/", "/about/", "/privacy/")})
    _date_re = _re.compile(r'"date(?:Modified|Published)": ?"(\d{4}-\d{2}-\d{2})"')
    _wsm = ('<?xml version="1.0" encoding="UTF-8"?>\n'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n')
    for _r in _wurls:
        _lm = _td
        _pf = (ROOT / "index.html") if _r == "/" else (ROOT / _r.lstrip("/") / "index.html")
        if _pf.is_file():
            _m = _date_re.search(_pf.read_text(encoding="utf-8", errors="replace"))
            if _m:
                _lm = _m.group(1)
        _wsm += f"<url><loc>{ORIGIN}{_r}</loc><lastmod>{_lm}</lastmod></url>\n"
    _wsm += "</urlset>\n"
    (ROOT / "writers" / "sitemap.xml").write_text(_wsm, encoding="utf-8")
    (ROOT / "public" / "writers" / "sitemap.xml").write_text(_wsm, encoding="utf-8")
    # Same urlset under a truthful name (see the _children comment above).
    (ROOT / "site" / "sitemap.xml").parent.mkdir(parents=True, exist_ok=True)
    (ROOT / "site" / "sitemap.xml").write_text(_wsm, encoding="utf-8")
    (ROOT / "public" / "site" / "sitemap.xml").parent.mkdir(parents=True, exist_ok=True)
    (ROOT / "public" / "site" / "sitemap.xml").write_text(_wsm, encoding="utf-8")
    for _hp in (ROOT / "home" / "sitemap.xml", ROOT / "public" / "home" / "sitemap.xml"):
        if not _hp.is_file():
            continue
        _hsm = _hp.read_text(encoding="utf-8")
        _add = "".join(f"<url><loc>{ORIGIN}{_r}</loc><lastmod>{_td}</lastmod></url>\n"
                       for _r in sorted(r for r in _rts if r in ("/", "/about/", "/event-calendar/", "/privacy/"))
                       if f"<loc>{ORIGIN}{_r}</loc>" not in _hsm)
        if _add:
            _hp.write_text(_hsm.replace("</urlset>", _add + "</urlset>"), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
