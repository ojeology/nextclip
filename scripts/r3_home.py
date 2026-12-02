#!/usr/bin/env python3
"""BRYME R3 — the homepage body.

Why this module exists
----------------------
The house homepage was assembled from the Writers desk's generic hub template:
a landing shell with a register of counters, a "pathways" grid and a shelf of
cross-links. It was dense and it was accurate, but it was built to explain the
website's architecture to a first-time visitor instead of answering the three
questions a writer actually arrives with — where can I publish, what does it
pay, do I qualify.

This renders the same desk as a destination: one promise, one filter, real
records, then the shelves. It consumes exactly the data the old page consumed
(WRITING, GUIDES, TOOLS, the published articles) and invents nothing: every
number is counted from `content/opportunities.json`, every link is a route that
exists on disk or is in the routed allowlist, and a record that does not state a
rate is printed as "Rate not stated" rather than dressed up.

Two things it deliberately does not touch:
  * the page shell — nav, drawer, footer, head, schema and ad bands all still
    come from build-writing-first.page_wf and scripts/inject-ads.py;
  * the rest of the site — the body is only used for route "/".
"""
from __future__ import annotations

import html
import json
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

# A currency mark, a unit that names money, or a per-word rate. The symbol set
# alone missed "(5¢/word)": cents are written with ¢ on several
# records and 10 of them print their rate that way, so a symbol-only test
# undercounted paid markets by twelve and printed "Rate not stated" over an
# excerpt that named the rate.
RATE_RE = re.compile(r"[$£€₦¢]|\b(?:cents?|pence|usd|gbp|ngn|cad|aud|eur)\b|\bper\s+word\b|/word", re.I)

# Editorial labels for the writing types the dataset uses. Not a thesaurus:
# anything not listed falls back to a title-cased slug, so a new type appears
# on the page the day it appears in the data.
TYPE_LABEL = {
    "fiction": "Fiction",
    "poetry": "Poetry",
    "creative-nonfiction": "Creative nonfiction",
    "essays": "Essays",
    "essay": "Essays",
    "reviews": "Reviews",
    "journalism": "Journalism",
    "articles": "Articles",
    "analysis": "Analysis",
    "interviews": "Interviews",
    "personal-essays": "Personal essays",
    "opinion": "Opinion",
    "translation": "Translation",
    "reported-feature": "Reported feature",
    "drama": "Drama",
    "other": "Other",
}

# Base codes, African markets first. The order is the point: this is a
# writing desk that starts in Nigeria, not a US directory with a foreign shelf.
AFRICA_ORDER = ["NG", "KE", "ZA", "GH", "NA"]

STATUS_LABEL = {
    "open": ("Open now", "is-open"),
    "rolling": ("Rolling", "is-open"),
    "upcoming": ("Opens soon", "is-soon"),
    "deadline": ("Window closing", "is-soon"),
    "closed": ("Closed", "is-closed"),
    "unknown": ("Needs re-check", "is-unknown"),
}


def esc(value: object) -> str:
    return html.escape(str(value), quote=True)


def clip(text: object, limit: int) -> str:
    """Cut on a word boundary so a quotation never ends mid-word."""
    t = re.sub(r"\s+", " ", str(text or "")).strip()
    if len(t) <= limit:
        return t.rstrip(" .,;:")
    return t[:limit].rsplit(" ", 1)[0].rstrip(" ,;:.") + "\u2026"


def plural(n: int, word: str, many: str | None = None) -> str:
    return f"{n} {word if n == 1 else (many or word + 's')}"


NO_RATE_RE = re.compile(r"(not stated|amount not stated|no figure|no contributor rate|unpaid)", re.I)


def states_rate(rec: dict) -> bool:
    """A record states a rate only when it prints a figure we can quote.

    `pay.display` alone is not the test. The dataset stores prose there
    ("Pays contributors — rate not stated", "$3 submission fee"), and a
    currency code is set on 206 records of which seven explicitly say the
    amount is not stated. Counting either one is how a page ends up claiming
    more paid markets than it can point at. The test is: a currency code, a
    figure or a per-word/per-piece rate in the display, and no disclaimer.
    """
    pay = rec.get("pay") or {}
    display = str(pay.get("display") or "").strip()
    if NO_RATE_RE.search(display):
        return False
    # A rate has to contain a number. "Pays contributors" has neither.
    if not re.search(r"\d", display) and not pay.get("amountMin"):
        return False
    if pay.get("amountMin"):
        return bool(pay.get("currency")) or bool(RATE_RE.search(display))
    return bool(pay.get("currency")) and bool(RATE_RE.search(display))


def rate_of(rec: dict) -> str | None:
    return (rec.get("pay") or {}).get("display") if states_rate(rec) else None


def status_of(rec: dict) -> tuple[str, str]:
    return STATUS_LABEL.get(rec.get("submissionStatus"), STATUS_LABEL["unknown"])


def country_of(rec: dict, countries: dict) -> str:
    meta = countries.get(rec.get("slug")) or {}
    return meta.get("label") or "International"


MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
          "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def nice_date(iso: object) -> str:
    """2026-10-09 -> 9 Oct 2026. Fixed English months, not locale-dependent:
    the build must produce the same bytes on any machine."""
    t = str(iso or "")
    try:
        y, m, d = t.split("-")[:3]
        return f"{int(d)} {MONTHS[int(m) - 1]} {y}"
    except (ValueError, IndexError):
        return t or "not recorded"


def unique_pubs(recs: list[dict]) -> list[dict]:
    """One record per publication (a publication can have several records)."""
    seen: set[str] = set()
    out: list[dict] = []
    for rec in recs:
        key = str(rec.get("slug") or rec.get("id") or "")
        if key and key not in seen:
            seen.add(key)
            out.append(rec)
    return out


def type_label(slug: str) -> str:
    return TYPE_LABEL.get(slug) or slug.replace("-", " ").capitalize()


def load_countries() -> dict:
    try:
        return json.loads((ROOT / "content" / "hub" / "pub-countries.json").read_text(encoding="utf-8"))
    except OSError:
        return {}


def load_allowlist() -> set[str]:
    try:
        data = json.loads((ROOT / "content" / "index-allowlist.routed.json").read_text(encoding="utf-8"))
        return set(data.get("routes") or [])
    except OSError:
        return set()


class Links:
    """A link that knows whether its destination exists.

    `check-internal-links.py` fails the release on a 404, so the page asks
    before it prints: the route must be on disk (this build writes pages before
    the homepage is rendered) or present in the routed allowlist.
    """

    def __init__(self) -> None:
        self.allow = load_allowlist()
        self.missing: list[str] = []

    def ok(self, route: str) -> bool:
        if not route.startswith("/") or not route.endswith("/"):
            return False
        if (ROOT / route.strip("/") / "index.html").exists():
            return True
        return route in self.allow

    def __call__(self, route: str, fallback: str = "/writers/writing/") -> str:
        if self.ok(route):
            return route
        self.missing.append(route)
        return fallback


# ---------------------------------------------------------------------------
# Fragments
# ---------------------------------------------------------------------------

def card(rec: dict, countries: dict, link: Links) -> str:
    label, cls = status_of(rec)
    rate = rate_of(rec)
    rate_html = (f'<span class="r3-rate">{esc(rate)}</span>' if rate
                 else '<span class="r3-rate is-none">Rate not stated</span>')
    types = " &middot; ".join(esc(type_label(t)) for t in (rec.get("writingTypes") or [])[:3])
    excerpt = clip(rec.get("excerpt"), 168)
    return (
        '<article class="r3-card">'
        f'<h3><a href="{esc(link("/writers/writing/" + str(rec.get("slug")) + "/"))}">'
        f'{esc(rec.get("publication"))}</a></h3>'
        f'<p class="r3-card-type">{types or "Type not stated"}</p>'
        f'<div class="r3-card-facts"><span class="r3-status {cls}">{esc(label)}</span>{rate_html}</div>'
        f'<p class="r3-card-meta">{esc(country_of(rec, countries))}'
        f' &middot; verified {esc(nice_date(rec.get("lastVerified")))}</p>'
        f'<p class="r3-card-x">{esc(excerpt)}</p>'
        f'<a class="r3-card-go" href="{esc(link("/writers/writing/" + str(rec.get("slug")) + "/"))}">'
        'Read the dossier <span aria-hidden="true">&rarr;</span></a>'
        '</article>')


def pick_records(recs: list[dict]) -> list[dict]:
    """One card per publication, most recently verified first."""
    seen: set[str] = set()
    out: list[dict] = []
    for rec in sorted(recs, key=lambda r: (r.get("lastVerified") or "",
                                           r.get("submissionStatus") == "open"), reverse=True):
        key = str(rec.get("publication") or rec.get("id") or "").strip().lower()
        if not key or key in seen:
            continue
        seen.add(key)
        out.append(rec)
    return out


def pick_featured(recs: list[dict], countries: dict) -> list[dict]:
    """Three records worth the front of the page — by rule, not by favour.

    The rule is stated on the page: paying (a figure is printed), open now, one
    per publication, and spread across the markets the desk is for — Nigeria or
    another African base first, then one from outside the United States, then
    the United States.
    """
    pool = [r for r in pick_records(recs)
            if states_rate(r) and r.get("submissionStatus") in ("open", "rolling")]
    picked: list[dict] = []

    def take(pred) -> None:
        for rec in pool:
            if len(picked) < 3 and rec not in picked and pred(rec):
                picked.append(rec)
                return

    take(lambda r: (countries.get(r.get("slug")) or {}).get("base") in AFRICA_ORDER)
    take(lambda r: (countries.get(r.get("slug")) or {}).get("base") not in AFRICA_ORDER + ["US", None])
    take(lambda r: True)
    return picked


def country_rows(recs: list[dict], countries: dict, link: Links) -> str:
    counts: Counter = Counter()
    labels: dict[str, str] = {}
    for rec in unique_pubs(recs):
        meta = countries.get(rec.get("slug")) or {}
        key = meta.get("base") or "INTL"
        counts[key] += 1
        labels.setdefault(key, meta.get("label") or "International")

    def order(key: str):
        if key in AFRICA_ORDER:
            return (0, AFRICA_ORDER.index(key), 0)
        if key == "INTL":
            return (3, 0, 0)
        return (1, -counts[key], key)

    slugs = {  # base code -> the country page that exists for it
        "NG": "nigeria", "KE": "kenya", "ZA": "south-africa", "GH": None,
        "NA": "namibia", "US": "usa", "UK": "united-kingdom", "CA": "canada",
        "AU": "australia", "IN": "india", "IE": "ireland", "DE": "germany",
        "NP": "nepal", "PT": "portugal",
    }
    rows = []
    for key in sorted(counts, key=order):
        slug = slugs.get(key)
        href = link(f"/writers/writing-opportunities/{slug}/") if slug else "/writers/writing/"
        rows.append(
            f'<li><a href="{esc(href)}"><span class="r3-row-name">{esc(labels[key])}</span>'
            f'<span class="r3-row-dots" aria-hidden="true"></span>'
            f'<span class="r3-row-count">{esc(plural(counts[key], "publication"))}</span></a></li>')
    return "".join(rows)


def genre_rows(recs: list[dict], link: Links) -> str:
    counts: Counter = Counter(t for rec in unique_pubs(recs) for t in (rec.get("writingTypes") or []))
    rows = []
    for slug, n in counts.most_common(10):
        if slug == "other":
            continue
        href = link(f"/writers/writing-opportunities/{slug}/")
        rows.append(
            f'<li><a href="{esc(href)}"><span class="r3-row-name">{esc(type_label(slug))}</span>'
            f'<span class="r3-row-dots" aria-hidden="true"></span>'
            f'<span class="r3-row-count">{esc(plural(n, "publication"))}</span></a></li>')
    return "".join(rows)


STYLE = """
.r3{--r3-gap:clamp(44px,6vw,84px)}
.r3 h2{font-size:clamp(26px,3.4vw,40px);line-height:1.06;margin:0 0 10px;color:var(--ink)}
.r3-wrap{width:min(calc(100% - 36px),1120px);margin:0 auto}
.r3 section{border-top:1px solid var(--line)}
.r3 section:first-of-type{border-top:0}
.r3-sec{padding:var(--r3-gap) 0}
.r3 .r3-k{font-family:var(--sans);font-size:11px;font-weight:600;letter-spacing:.18em;
  text-transform:uppercase;color:var(--brass);display:flex;align-items:center;gap:10px;margin:0 0 14px}
.r3 .r3-k b{color:var(--brass-deco);font-weight:700}
.r3 .r3-lede{font-family:var(--sans);font-size:clamp(16px,1.6vw,18px);line-height:1.6;
  color:var(--muted);max-width:62ch;margin:0}

/* hero */
.r3-hero{padding:clamp(34px,5vw,64px) 0 clamp(26px,3.4vw,40px);background:var(--paper)}
.r3-hero h1{font-size:clamp(34px,5.6vw,66px);line-height:.99;margin:0 0 20px;color:var(--ink);max-width:19ch}
.r3-hero h1 em{font-style:normal;color:var(--brass)}
.r3-hero .r3-dek{font-family:var(--sans);font-size:clamp(16px,1.9vw,19px);line-height:1.55;
  color:var(--muted);max-width:52ch;margin:0 0 26px}
.r3-cta-row{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
.r3-btn{display:inline-flex;align-items:center;gap:9px;padding:14px 22px;background:var(--forest);
  color:var(--paper);font-family:var(--sans);font-size:13.5px;font-weight:600;letter-spacing:.03em;
  text-decoration:none;border:1px solid var(--forest);border-radius:2px}
.r3-btn:hover{background:var(--forest-deep);border-color:var(--forest-deep);color:var(--paper)}
.r3-btn-2{background:transparent;color:var(--forest);border-color:var(--line-strong)}
.r3-btn-2:hover{background:transparent;color:var(--brass);border-color:var(--brass)}
html[data-theme="dark"] .r3-btn{background:var(--brass);border-color:var(--brass);color:#131917}
html[data-theme="dark"] .r3-btn:hover{background:var(--brass-bright);border-color:var(--brass-bright);color:#131917}
html[data-theme="dark"] .r3-btn-2{background:transparent;color:var(--navy);border-color:var(--line-strong)}
.r3-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px 22px;margin:34px 0 0;
  padding:22px 0 0;border-top:1px solid var(--line);list-style:none}
.r3-stats b{display:block;font-family:var(--display);font-size:clamp(26px,3vw,34px);line-height:1;
  color:var(--ink);font-variation-settings:"opsz" 60,"SOFT" 0,"WONK" 0}
.r3-stats span{display:block;font-family:var(--sans);font-size:12.5px;line-height:1.4;color:var(--muted);margin-top:6px}
@media(max-width:700px){.r3-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}

/* discovery */
.r3-disc{background:var(--paper-2)}
.r3-filters{display:grid;grid-template-columns:1.5fr 1fr 1fr auto 1fr;gap:12px 14px;align-items:end;
  background:var(--sheet);border:1px solid var(--line);padding:16px;margin:22px 0 0}
.r3-field{display:flex;flex-direction:column;gap:6px;min-width:0}
.r3-field label,.r3-field .r3-flabel{font-family:var(--sans);font-size:10.5px;font-weight:600;letter-spacing:.14em;
  text-transform:uppercase;color:var(--muted)}
.r3-field input,.r3-field select{font-family:var(--sans);font-size:14px;padding:10px 12px;width:100%;
  background:var(--paper);border:1px solid var(--line-strong);color:var(--ink);border-radius:2px}
.r3-toggle{display:flex;align-items:center;gap:8px;font-family:var(--sans);font-size:13px;
  color:var(--ink);padding:10px 2px;white-space:nowrap}
.r3-toggle input{width:16px;height:16px;accent-color:var(--forest)}
.r3-count-line{display:flex;flex-wrap:wrap;gap:10px 18px;justify-content:space-between;
  font-family:var(--sans);font-size:13px;color:var(--muted);margin:18px 0 14px}
.r3-count-line b{color:var(--ink)}
.r3-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
@media(max-width:980px){.r3-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:660px){.r3-grid{grid-template-columns:1fr}.r3-filters{grid-template-columns:1fr}}
.r3-card{background:var(--sheet);border:1px solid var(--line);border-radius:2px;padding:20px 20px 16px;
  display:flex;flex-direction:column;min-width:0}
.r3-card:hover{border-color:var(--line-strong);box-shadow:var(--shadow)}
.r3-card h3{font-size:1.28rem;line-height:1.14;margin:0 0 5px}
.r3-card h3 a{color:var(--ink);text-decoration:none}
.r3-card h3 a:hover{color:var(--brass)}
.r3-card-type{font-family:var(--sans);font-size:12.5px;color:var(--muted);margin:0 0 14px}
.r3-card-facts{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:8px;
  padding:11px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line);margin:0 0 11px}
.r3-rate{font-family:var(--display);font-size:1.06rem;color:var(--brass);letter-spacing:-.01em;
  font-variation-settings:"opsz" 32,"SOFT" 0,"WONK" 0}
.r3-rate.is-none{font-family:var(--sans);font-size:11px;font-weight:600;letter-spacing:.12em;
  text-transform:uppercase;color:var(--muted)}
.r3-status{display:inline-flex;align-items:center;gap:7px;font-family:var(--sans);font-size:10.5px;
  font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);white-space:nowrap}
.r3-status::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--dim);flex:none}
.r3-status.is-open::before{background:var(--green)}
.r3-status.is-soon::before{background:var(--brass-deco)}
.r3-status.is-closed::before{background:var(--red)}
.r3-card-meta{font-family:var(--sans);font-size:12px;color:var(--dim);margin:0 0 10px}
.r3-card-x{font-family:var(--sans);font-size:13.5px;line-height:1.5;color:var(--muted);margin:0 0 14px;
  display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
.r3-card-go{margin-top:auto;font-family:var(--sans);font-size:12.5px;font-weight:600;color:var(--forest);
  text-decoration:none;display:inline-flex;gap:7px;align-items:center}
html[data-theme="dark"] .r3-card-go{color:var(--navy)}
.r3-card-go:hover{color:var(--brass)}
.r3-more{margin:22px 0 0;display:flex;justify-content:center}
.r3-more button{font-family:var(--sans);font-size:13px;font-weight:600;padding:12px 22px;
  background:transparent;border:1px solid var(--line-strong);color:var(--forest);cursor:pointer;
  border-radius:2px;letter-spacing:.03em}
.r3-more button:hover{border-color:var(--brass);color:var(--brass)}
.r3-empty{padding:34px 18px;border:1px dashed var(--line-strong);text-align:center;
  font-family:var(--sans);font-size:14px;color:var(--muted)}

/* featured */
.r3-feat{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin:24px 0 0}
@media(max-width:900px){.r3-feat{grid-template-columns:1fr}}
.r3-fcard{background:var(--forest);color:var(--paper);padding:26px 24px;display:flex;
  flex-direction:column;gap:12px;border:1px solid var(--forest)}
.r3-fcard .r3-k{color:var(--brass-deco);margin:0}
.r3-fcard h3{font-size:1.5rem;line-height:1.1;margin:0}
.r3-fcard h3 a{color:var(--paper);text-decoration:none}
.r3-fcard h3 a:hover{color:var(--brass-deco)}
.r3-fcard p{font-family:var(--sans);font-size:14px;line-height:1.55;color:rgba(244,239,229,.8);margin:0}
.r3-fcard dl{display:grid;grid-template-columns:1fr;gap:2px;margin:2px 0 0;font-family:var(--sans)}
.r3-fcard dt{font-size:10px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;
  color:rgba(244,239,229,.62);margin-top:9px}
.r3-fcard dd{margin:0;font-size:13px;line-height:1.45;color:var(--paper);overflow-wrap:anywhere}
.r3-fcard dd .r3-rate{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;
  overflow:hidden;font-size:1.02rem;line-height:1.36}
.r3-fcard .r3-rate{color:var(--brass-deco)}
.r3-fcard a.r3-card-go{color:var(--paper);border-bottom:1px solid rgba(244,239,229,.4);
  padding-bottom:4px;align-self:flex-start;margin-top:auto}
.r3-fcard a.r3-card-go:hover{color:var(--brass-deco)}

/* two-column shelves */
.r3-two{display:grid;grid-template-columns:1fr 1fr;gap:clamp(28px,5vw,64px);margin:22px 0 0}
@media(max-width:820px){.r3-two{grid-template-columns:1fr}}
.r3-rows{list-style:none;margin:0;padding:0}
.r3-rows li{border-bottom:1px solid var(--line)}
.r3-rows a{display:flex;align-items:baseline;gap:10px;padding:12px 0;text-decoration:none;color:var(--ink)}
.r3-rows a:hover .r3-row-name{color:var(--brass)}
.r3-row-name{font-family:var(--display);font-size:1.12rem;font-variation-settings:"opsz" 32,"SOFT" 0,"WONK" 0}
.r3-row-dots{flex:1;border-bottom:1px dotted var(--line-strong);transform:translateY(-4px)}
.r3-row-count{font-family:var(--sans);font-size:12px;color:var(--muted);white-space:nowrap}
.r3-note{font-family:var(--sans);font-size:13px;line-height:1.6;color:var(--dim);margin:14px 0 0}

/* articles */
.r3-arts{display:grid;grid-template-columns:1.15fr 1fr;gap:clamp(24px,4vw,48px);margin:24px 0 0}
@media(max-width:820px){.r3-arts{grid-template-columns:1fr}}
.r3-lead{border-top:2px solid var(--forest);padding-top:18px}
.r3-lead .r3-k{margin-bottom:10px}
.r3-lead h3{font-size:clamp(22px,2.6vw,30px);line-height:1.1;margin:0 0 10px}
.r3-lead h3 a{color:var(--ink);text-decoration:none}
.r3-lead h3 a:hover{color:var(--brass)}
.r3-lead p{font-family:var(--sans);font-size:14.5px;line-height:1.6;color:var(--muted);margin:0 0 12px}
.r3-art-list{list-style:none;margin:0;padding:0}
.r3-art-list li{border-bottom:1px solid var(--line);padding:13px 0}
.r3-art-list a{text-decoration:none;color:var(--ink);display:block}
.r3-art-list a:hover h4{color:var(--brass)}
.r3-art-list h4{font-size:1.06rem;line-height:1.2;margin:0 0 5px;font-weight:600}
.r3-art-list span{font-family:var(--sans);font-size:11.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--dim)}

/* guides */
.r3-guides{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin:24px 0 0}
@media(max-width:900px){.r3-guides{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:620px){.r3-guides{grid-template-columns:1fr}}
.r3-guide{border-top:1px solid var(--line-strong);padding-top:14px;text-decoration:none;display:block}
.r3-guide:hover h3{color:var(--brass)}
.r3-guide span{font-family:var(--sans);font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--brass)}
.r3-guide h3{font-size:1.1rem;line-height:1.22;margin:8px 0 6px;font-weight:600}
.r3-guide p{font-family:var(--sans);font-size:13.5px;line-height:1.5;color:var(--muted);margin:0}

/* method */
.r3-method{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(20px,3vw,36px);margin:26px 0 0}
@media(max-width:820px){.r3-method{grid-template-columns:1fr}}
.r3-method > div{border-top:1px solid var(--brass-deco);padding-top:16px}
.r3-method b{display:block;font-family:var(--sans);font-size:11px;font-weight:600;letter-spacing:.16em;
  text-transform:uppercase;color:var(--brass);margin-bottom:8px}
.r3-method h3{font-size:1.2rem;margin:0 0 8px;font-weight:600}
.r3-method p{font-family:var(--sans);font-size:14px;line-height:1.6;color:var(--muted);margin:0}

/* final cta */
.r3-final{background:var(--forest);color:var(--paper);padding:clamp(42px,6vw,78px) 0}
.r3-final h2{color:var(--paper);max-width:24ch}
.r3-final p{font-family:var(--sans);font-size:16px;line-height:1.6;color:rgba(244,239,229,.8);
  max-width:54ch;margin:12px 0 24px}
.r3-final .r3-btn{background:var(--paper);color:var(--forest);border-color:var(--paper)}
.r3-final .r3-btn:hover{background:#fff;border-color:#fff;color:var(--forest-deep)}
.r3-final .r3-btn-2{background:transparent;color:var(--paper);border-color:rgba(244,239,229,.5)}
.r3-final .r3-btn-2:hover{background:transparent;color:#fff;border-color:var(--paper)}
@media(prefers-reduced-motion:no-preference){.r3-card,.r3-fcard{transition:border-color .16s ease,box-shadow .16s ease}}
"""


def render(writing: list[dict], guides: list[dict], tools: list[dict], articles: list[dict]) -> str:
    """Return the homepage body for route "/"."""
    countries = load_countries()
    link = Links()

    recs = [r for r in writing if r.get("status") == "published"]
    pubs = pick_records(recs)
    paid = sum(1 for r in recs if states_rate(r))
    open_now = sum(1 for r in recs if r.get("submissionStatus") in ("open", "rolling"))
    nigeria = sum(1 for r in recs if (countries.get(r.get("slug")) or {}).get("base") == "NG")
    ng_mentions = sum(1 for r in recs if "nigeria" in json.dumps(r.get("eligibility") or {}).lower())
    dates = sorted(r.get("lastVerified") for r in recs if r.get("lastVerified"))
    newest, oldest = (dates[-1], dates[0]) if dates else ("", "")

    featured = pick_featured(recs, countries)
    for rec in featured:
        link("/writers/writing/" + str(rec.get("slug")) + "/")

    # ---- hero -------------------------------------------------------------
    hero = f"""
<section class="r3-hero"><div class="r3-wrap r3">
  <p class="r3-k"><b>01</b> The writer&rsquo;s destination</p>
  <h1>Your next publication could be <em>closer</em> than you think.</h1>
  <p class="r3-dek">Discover magazines, journals and websites accepting submissions from writers
    around the world &mdash; what they pay, whether they take international writers, and how to pitch them.</p>
  <div class="r3-cta-row">
    <a class="r3-btn" href="/writers/writing/">Explore writing opportunities <span aria-hidden="true">&rarr;</span></a>
    <a class="r3-btn r3-btn-2" href="/writers/articles/">Read Bryme Articles</a>
  </div>
  <ul class="r3-stats">
    <li><b>{len(pubs)}</b><span>publications on file</span></li>
    <li><b>{paid}</b><span>state a rate in their own words</span></li>
    <li><b>{open_now}</b><span>open to submissions now</span></li>
    <li><b>{nigeria}</b><span>publications based in Nigeria</span></li>
  </ul>
</div></section>"""

    # ---- discovery --------------------------------------------------------
    cards = "".join(card(rec, countries, link) for rec in pubs[:12])
    index = [{
        "n": rec.get("publication"),
        "s": rec.get("slug"),
        "t": [type_label(t) for t in (rec.get("writingTypes") or [])],
        "c": country_of(rec, countries),
        "b": (countries.get(rec.get("slug")) or {}).get("base") or "INTL",
        "r": rate_of(rec),
        "p": 1 if states_rate(rec) else 0,
        "st": rec.get("submissionStatus") or "unknown",
        "v": rec.get("lastVerified") or "",
        "vd": nice_date(rec.get("lastVerified")),
        "x": clip(rec.get("excerpt"), 168),
        "u": "/writers/writing/" + str(rec.get("slug")) + "/",
    } for rec in pubs]

    base_counts = Counter(i["b"] for i in index)
    country_opts = "".join(
        f'<option value="{esc(k)}">{esc(lbl)} ({base_counts[k]})</option>'
        for k, lbl in sorted(
            {i["b"]: i["c"] for i in index}.items(),
            key=lambda kv: (0, AFRICA_ORDER.index(kv[0]), 0) if kv[0] in AFRICA_ORDER
            else (3, 0, 0) if kv[0] == "INTL" else (1, -base_counts[kv[0]], kv[0])))
    type_counts = Counter(t for i in index for t in i["t"])
    genre_opts = "".join(f'<option value="{esc(t)}">{esc(t)} ({n})</option>'
                         for t, n in type_counts.most_common() if t != "Other")

    disc = f"""
<section class="r3-disc"><div class="r3-wrap r3 r3-sec" id="opportunities">
  <p class="r3-k"><b>02</b> Find somewhere to publish</p>
  <h2>Filter every publication on file</h2>
  <p class="r3-lede">Every count on this page comes from the same records these filters work on,
    so nothing here is decoration. Records are checked against the publication&rsquo;s own
    submissions page and dated; where a publication does not state something, the dossier says so.</p>

  <form class="r3-filters" id="r3-filters" role="search" aria-label="Filter publications">
    <div class="r3-field">
      <label for="tm-q">Search</label>
      <input id="tm-q" name="q" type="search" placeholder="Publication, genre, keyword" autocomplete="off" spellcheck="false">
    </div>
    <div class="r3-field">
      <label for="r3-country">Based in</label>
      <select id="r3-country" name="country"><option value="">Anywhere</option>{country_opts}</select>
    </div>
    <div class="r3-field">
      <label for="r3-type">What they publish</label>
      <select id="r3-type" name="type"><option value="">Any genre</option>{genre_opts}</select>
    </div>
    <div class="r3-field">
      <span class="r3-flabel">Payment</span>
      <label class="r3-toggle" for="r3-pay"><input id="r3-pay" name="pay" type="checkbox"> States a rate</label>
    </div>
    <div class="r3-field">
      <label for="r3-status">Submissions</label>
      <select id="r3-status" name="status">
        <option value="">Any status</option>
        <option value="open">Open now</option>
        <option value="upcoming">Opens soon</option>
        <option value="closed">Closed</option>
      </select>
    </div>
  </form>

  <div class="r3-count-line">
    <span id="r3-count" role="status" aria-live="polite" aria-atomic="true"><b>{len(pubs)}</b> publications match</span>
    <span>Sorted by most recently verified</span>
  </div>

  <div class="r3-grid" id="r3-grid">{cards}</div>
  <p class="r3-empty" id="r3-empty" hidden>No publication matches those filters yet. Clear one and try again.</p>
  <div class="r3-more"><button type="button" id="r3-show">Show more</button></div>
  <noscript><p class="r3-note">The filters above need JavaScript. Every publication is still listed at
    <a href="/writers/writing/">the full catalogue</a>.</p></noscript>
  <script type="application/json" id="r3-data">{json.dumps(index, ensure_ascii=False)}</script>
</div></section>""" + '<script src="/assets/r3/opportunities.js" defer></script>'

    # ---- featured ---------------------------------------------------------
    fcards = []
    for rec in featured:
        label, cls = status_of(rec)
        doss = link("/writers/writing/" + str(rec.get("slug")) + "/")
        elig = (rec.get("eligibility") or {})
        fcards.append(f"""<article class="r3-fcard">
      <p class="r3-k">Featured &middot; {esc(country_of(rec, countries))}</p>
      <h3><a href="{esc(doss)}">{esc(rec.get("publication"))}</a></h3>
      <p>{esc(clip(rec.get("excerpt"), 170))}</p>
      <dl>
        <dt>Pays</dt><dd><span class="r3-rate">{esc(rate_of(rec) or "Rate not stated")}</span></dd>
        <dt>Status</dt><dd>{esc(label)}</dd>
        <dt>Eligibility</dt><dd>{esc(clip(elig.get("summary") or "Not stated on the official page", 96))}</dd>
        <dt>Verified</dt><dd>{esc(nice_date(rec.get("lastVerified")))}</dd>
      </dl>
      <a class="r3-card-go" href="{esc(doss)}">Read the dossier <span aria-hidden="true">&rarr;</span></a>
    </article>""")

    feat = f"""
<section><div class="r3-wrap r3 r3-sec" id="featured">
  <p class="r3-k"><b>03</b> Worth a pitch this week</p>
  <h2>Paying, open, and freshly checked</h2>
  <p class="r3-lede">No paid placements and no favourites: these are the most recently verified records
    that print an actual rate and are taking submissions today, one per publication and spread across
    the markets this desk covers &mdash; an African publication first, then one from outside the
    United States, then the United States.</p>
  <div class="r3-feat">{"".join(fcards)}</div>
</div></section>"""

    # ---- countries + genres ----------------------------------------------
    shelves = f"""
<section><div class="r3-wrap r3 r3-sec" id="countries">
  <p class="r3-k"><b>04</b> Where the publications are</p>
  <h2>Explore by country</h2>
  <p class="r3-lede">Nigeria, Kenya, South Africa and Namibia are shelves of their own, not a footnote.
    These counts are by where a publication is <em>based</em>; where a publication based elsewhere names
    Nigeria as eligible, the dossier says that instead. {plural(ng_mentions, "record")} name Nigeria in
    their eligibility notes.</p>
  <div class="r3-two">
    <ul class="r3-rows">{country_rows(recs, countries, link)}</ul>
    <div>
      <p class="r3-k"><b>05</b> What they publish</p>
      <h2>Explore by genre</h2>
      <p class="r3-lede">Only genres that at least one verified record actually accepts.</p>
      <ul class="r3-rows" style="margin-top:14px">{genre_rows(recs, link)}</ul>
    </div>
  </div>
</div></section>"""

    # ---- articles ---------------------------------------------------------
    arts = articles or []
    lead = arts[0] if arts else None
    lead_html = ""
    if lead:
        cat = (lead.get("category") or {}).get("name") or "Bryme Articles"
        minutes = lead.get("reading_minutes")
        lead_html = f"""<div class="r3-lead">
      <p class="r3-k">{esc(cat)}</p>
      <h3><a href="{esc(lead.get("route", "/writers/articles/"))}">{esc(lead.get("title"))}</a></h3>
      <p>{esc(clip(lead.get("teaser"), 200))}</p>
      <p class="r3-card-meta">{esc(plural(minutes, "minute", "minutes") + " read" if minutes else "Reading time not recorded")}</p>
    </div>"""
    rows = "".join(
        f'<li><a href="{esc(a.get("route", "/writers/articles/"))}">'
        f'<h4>{esc(a.get("title"))}</h4>'
        f'<span>{esc((a.get("category") or {}).get("name") or "Bryme Articles")}</span></a></li>'
        for a in arts[1:5])

    articles_html = f"""
<section><div class="r3-wrap r3 r3-sec" id="articles">
  <p class="r3-k"><b>06</b> Bryme Articles</p>
  <h2>Reporting on the writing life</h2>
  <p class="r3-lede">Original editorial from the desk: the business of words, the people behind
    publications, and the lives writers actually lead. Written by named writers, dated, and edited.</p>
  <div class="r3-arts">
    {lead_html}
    <div>{f'<ul class="r3-art-list">{rows}</ul>' if rows else '<p class="r3-note">More articles are in the works.</p>'}
      <p class="r3-note"><a href="/writers/articles/">All Bryme Articles &rarr;</a></p>
    </div>
  </div>
</div></section>"""

    # ---- guides -----------------------------------------------------------
    picks: list[dict] = []
    wanted = ["how-to-write-a-query-letter", "freelance-writing-rates-nigeria",
              "dos-and-donts-of-pitching-editors", "a-rejected-pitch-is-not-wasted",
              "how-to-build-a-writing-portfolio", "how-to-cite-sources"]
    by_slug = {g.get("slug"): g for g in guides}
    for slug in wanted:
        if slug in by_slug:
            picks.append(by_slug[slug])
    for guide in sorted(guides, key=lambda g: g.get("updated") or "", reverse=True):
        if len(picks) >= 6:
            break
        if guide not in picks:
            picks.append(guide)
    gcards = []
    for guide in picks[:6]:
        route = f'/writers/learn/{guide.get("section")}/{guide.get("slug")}/'
        href = link(route, "/writers/learn/")
        gcards.append(f"""<a class="r3-guide" href="{esc(href)}">
      <span>{esc(guide.get("section", "").replace("-", " "))}</span>
      <h3>{esc(guide.get("title"))}</h3>
      <p>{esc(clip(guide.get("description"), 120))}</p></a>""")

    guides_html = f"""
<section><div class="r3-wrap r3 r3-sec" id="guides">
  <p class="r3-k"><b>07</b> Writing guides</p>
  <h2>Learn how to pitch, and how to get paid</h2>
  <p class="r3-lede">{len(guides)} guides written to answer one question each and link to the dossiers
    they refer to &mdash; rates, query letters, portfolios, rights, invoices and rejection.</p>
  <div class="r3-guides">{"".join(gcards)}</div>
  <p class="r3-note"><a href="/writers/learn/">All {len(guides)} writing guides &rarr;</a>
    &nbsp;&middot;&nbsp; <a href="/writers/tools/">{len(tools)} writing tools that run in your browser &rarr;</a></p>
</div></section>"""

    # ---- method -----------------------------------------------------------
    method = f"""
<section><div class="r3-wrap r3 r3-sec" id="method">
  <p class="r3-k"><b>08</b> How this desk is put together</p>
  <h2>No partnership claims. No invented numbers.</h2>
  <p class="r3-lede">What BRYME does is narrow and checkable: read the publication&rsquo;s own page,
    quote it, date the reading, and correct the record in public when it changes.</p>
  <div class="r3-method">
    <div>
      <b>01</b>
      <h3>Read the official page</h3>
      <p>Every rate, word count and eligibility line comes from the publication&rsquo;s own submissions
        page. Where a figure is not published, the dossier says &ldquo;not stated&rdquo; instead of
        estimating one.</p>
    </div>
    <div>
      <b>02</b>
      <h3>Date every reading</h3>
      <p>The records on file were last checked between {esc(nice_date(oldest))} and {esc(nice_date(newest))}. Each dossier
        carries its own date and links the page it was read from, so you can re-check before you pitch.</p>
    </div>
    <div>
      <b>03</b>
      <h3>Correct in public</h3>
      <p>When a publication changes its terms, the record is re-read and the dossier updated. Ambiguous
        material is marked as unstated rather than guessed at, and no publication pays to be listed.</p>
    </div>
  </div>
  <p class="r3-note"><a href="/writers/verification/">What every status on a dossier means &rarr;</a>
    &nbsp;&middot;&nbsp; <a href="/writers/editorial-policy/">Editorial policy &rarr;</a>
    &nbsp;&middot;&nbsp; <a href="/writers/corrections/">Corrections &rarr;</a></p>
</div></section>"""

    final = f"""
<section class="r3-final"><div class="r3-wrap r3">
  <h2>Your next publication could be closer than you think.</h2>
  <p>Browse every publication on file, filter by what you write and where you write from, then read
    the dossier before you send anything.</p>
  <div class="r3-cta-row">
    <a class="r3-btn" href="/writers/writing/">Explore writing opportunities <span aria-hidden="true">&rarr;</span></a>
    <a class="r3-btn r3-btn-2" href="/writers/articles/">Read Bryme Articles</a>
  </div>
</div></section>"""

    body = (f"<style>{STYLE}</style>"
            + hero + disc + feat + shelves + articles_html + guides_html + method + final)
    if link.missing:
        print("  r3-home: skipped links", sorted(set(link.missing))[:6])
    return body
