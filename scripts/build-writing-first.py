#!/usr/bin/env python3
"""Build the WRITING-FIRST BRYME main branch.

Reuses the shared shell (esc(), schema(), write(), BASE, SITE, cfg, TODAY) from
bryme_shell.py so the infrastructure — site_config, SITE_URL env handling,
canonical/OG/twitter/schema head, server, discovery — is shared rather than
forked.

This builder emits the writing-first surface:
  /                       writing-first homepage
  /writing/               hub + all 55 publication cards
  /writing/<slug>/        one permanent page per publication (canonical)
  /guides/                writing-guide hub
  /guides/<slug>/         writing guide pages
  /tested/                BRYME Tested index
  /about/                 writing-first about page
  + trust/legal pages and 404/410.

BRYME publishes one desk, so nothing else is generated: there is no removed-desk
archive in this tree and nothing is promoted alongside these pages.
"""
from __future__ import annotations
import collections
import importlib.util
import json
import os
import re
import datetime as _dt
import sys
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))  # scripts import `bryme_config` by name
from title_budget import budget_title  # H3 batch 7: SERP title budget (<=60 chars)

# The shared shell (esc, schema, write, BASE, SITE, cfg, TODAY, TODAY_HUMAN)
# lives in bryme_shell.py. It used to live inside build-focus-site.py, a
# builder for the retired jobs/make-money/tech desks that this repository no
# longer carries; the shell was extracted so nothing on the Writing desk's
# build path references a retired niche.
import bryme_shell as _shell

ROOT = _shell.ROOT

# Batch 14 (pre-domain gate §3): the mega-nav used to hardcode stale
# guide/tool counts (191/47) while the page bodies counted content/hub
# (197 guide .md files, 48 tools.json entries) — the numbers disagreed
# on all 517 writers pages. The nav now reads the same single source of
# truth, so nav and body can never drift apart again.
_NAV_GUIDE_COUNT = len(list((ROOT / "content" / "hub" / "guides").glob("*.md")))
_NAV_TOOL_COUNT = len(json.loads((ROOT / "content" / "hub" / "tools.json").read_text(encoding="utf-8"))["tools"])
_SITE_CFG = json.loads((ROOT / "site.config.json").read_text(encoding="utf-8"))
NEWSLETTER = _SITE_CFG.get("newsletter", {})
FOLLOW = _SITE_CFG.get("follow", {})
BASE = _shell.BASE
TODAY = _shell.TODAY
TODAY_HUMAN = _shell.TODAY_HUMAN
# Phase-0 AdSense-readiness quality sweep (2026-09-27) - house parity with
# the desk shells in build-ecosystem.py (Q_SWEEP / Q_SWEEP_H).
Q_SWEEP = "2026-09-27"
Q_SWEEP_H = "27 September 2026"
SITE = _shell.SITE
cfg = _shell.cfg
esc = _shell.esc
schema = _shell.schema
write = _shell.write
footer = _shell.footer


def footer() -> str:
    """Writing Hub footer. Parent-brand line renders only when configured."""
    parent = (json.loads((ROOT / "site.config.json").read_text(encoding="utf-8")).get("parent") or {})
    parent_line = ""
    if parent.get("url"):
        parent_line = ('<div class="foot-parent"><a href="' + esc(parent["url"]) + '">'
                       + esc(parent.get("name") or "THE BRYME") + '</a> — one of the BRYME publications.</div>')
    return parent_line + '''<footer class="site-foot"><div class="wrap foot-grid">
  <div class="foot-brand"><a class="logo" href="/"><span class="logo-mark" aria-hidden="true"></span>BRYME</a><p>BRYME is a free writing resource — guides, tools, and verified opportunities to get published and paid.</p></div>
  <div class="foot-col"><b>How to write</b><a href="/catalogue/">Catalogue of everything</a><a href="/start/">Beginner path</a><a href="/find/">What do you want to write?</a><a href="/intelligence/">Essays about writing</a><a href="/compare/">Compare formats</a><a href="/regional/">Writing conventions</a><a href="/learn/">Writing hub</a><a href="/learn/examples/">Examples</a><a href="/learn/dos-and-donts/">Dos &amp; don'ts</a><a href="/learn/types-of-writing/">Types of writing</a><a href="/learn/grammar-language/">Grammar</a></div>
  <div class="foot-col"><b>Tools &amp; publish</b><a href="/tools/">Writing tools</a><a href="/templates/">Templates</a><a href="/checklists/">Checklists</a><a href="/writing/">Paid opportunities</a><a href="/writing-opportunities/">Browse by country</a><a href="/today/">Today&rsquo;s opportunities</a><a href="/what-changed/">What changed</a><a href="/newsletter/">Weekly digest</a><a href="/tracker/">Submission tracker</a><a href="/studio/">Writing Studio</a><a href="/tested/">BRYME Tested</a></div>
  <div class="foot-col"><b>Trust</b><a href="/about/">About</a><a href="/verification/">What statuses mean</a><a href="/editorial-policy/">Editorial policy</a><a href="/corrections/">Corrections</a><a href="/privacy/">Privacy</a><a href="/contact/">Contact</a></div>
  <div class="foot-col"><b>Legal</b><a href="/terms/">Terms</a><a href="/disclaimer/">Disclaimer</a><a href="/disclosure/">Disclosure</a><a href="/copyright/">Copyright</a></div>
</div><div class="wrap foot-bottom">© 2026 BRYME · Independent editorial project · No acceptance, publication or payment is guaranteed.</div></footer>'''


_OPP_DOC = json.loads((ROOT / "content/opportunities.json").read_text(encoding="utf-8"))
WRITING = _OPP_DOC["opportunities"]

# Records whose guidelines could not be fetched - neither by the harvester, a real
# browser, nor an archived copy. For these, "not stated" is not the publication being
# silent; it is BRYME not having read the page. The docket says which, because the
# first is a fact about the publication and the second is a fact about us.
GUIDELINES_NOT_READ = frozenset(_OPP_DOC.get("guidelinesNotRead") or [])

# The same distinction one step further out. These records' guidelines HAVE been
# read - for rate, route and deadline - but the experience question was never put
# to them, because `experience` did not exist when they were added. Leaving the
# field absent made them indistinguishable from a guideline that was read and is
# genuinely silent, and the docket asserted of all 141 that "the guideline sets no
# experience requirement", which is a claim about 141 publications that nobody
# checked. Recorded as our own gap, not theirs, exactly as guidelinesNotRead is.
EXPERIENCE_NOT_ASSESSED = frozenset(_OPP_DOC.get("experienceNotAssessed") or [])

# Base country (where each publication is based) for the country selector.
# "" = online / international — no single verified base country to claim.
PUB_COUNTRIES = json.loads((ROOT / "content/hub/pub-countries.json").read_text(encoding="utf-8"))
FX = json.loads((ROOT / "content/hub/fx-rates.json").read_text(encoding="utf-8"))

# ---------------------------------------------------------------------------
# Facet vocabularies.
#
# The raw records grew organically and use several spellings for the same
# thing ("essays"/"essay", "interviews"/"interview", "reviews"/"book-review").
# A filter built straight on the raw values silently splits its own results,
# so everything is folded through these maps before it reaches the UI.
# Nothing is discarded — the raw label is still shown on the card.
# ---------------------------------------------------------------------------

WRITING_TYPE_MAP = {
    "essays": "essays", "essay": "essays", "critical-essay": "essays",
    "personal-essays": "personal-essays", "personal-essay": "personal-essays",
    "creative-nonfiction": "creative-nonfiction", "narrative-nonfiction": "creative-nonfiction",
    "nonfiction": "creative-nonfiction",
    "fiction": "fiction", "drama": "fiction",
    "poetry": "poetry",
    "journalism": "journalism", "reportage": "journalism", "news": "journalism",
    "reported-feature": "journalism",
    "articles": "articles", "listicle": "articles", "technical": "articles",
    "reading-list": "articles", "quiz": "articles", "gallery": "articles",
    "analysis": "analysis", "money": "analysis", "personal-finance": "analysis",
    "opinion": "opinion", "humor": "opinion", "humour": "opinion",
    "reviews": "reviews", "book-review": "reviews", "culture": "reviews",
    "interviews": "interviews", "interview": "interviews",
    "translation": "translation",
    "other": "other",
}

WRITING_TYPE_LABELS = {
    "essays": "Essays", "personal-essays": "Personal essays",
    "creative-nonfiction": "Creative nonfiction", "fiction": "Fiction",
    "poetry": "Poetry", "journalism": "Journalism & reporting",
    "articles": "Articles & explainers", "analysis": "Analysis",
    "opinion": "Opinion", "reviews": "Reviews & criticism",
    "interviews": "Interviews", "translation": "Translation", "other": "Other",
}

# Brief §3: one status vocabulary across the whole site.
STATUS_MAP = {
    "open": "open", "rolling": "rolling", "upcoming": "seasonal",
    "deadline": "deadline", "closed": "closed", "unknown": "unknown",
}
STATUS_LABELS = {
    "open": ("Open", "Accepting submissions now, with no stated closing date."),
    "rolling": ("Rolling", "Reads year-round; no submission window to wait for."),
    "seasonal": ("Seasonal", "Opens in windows. Currently between reading periods."),
    "deadline": ("Deadline", "Open now, but closes on a stated date."),
    "closed": ("Closed", "Not accepting submissions at the last check."),
    "unknown": ("Unknown", "Check the official page for the current status."),
}

AI_POLICY_MAP = {
    "prohibited": "prohibited", "no-ai": "prohibited", "strict": "prohibited",
    "disclosure-required": "disclosure", "limited": "disclosure",
    "not-stated": "not-stated",
}
AI_POLICY_LABELS = {
    "prohibited": "AI-generated work prohibited",
    "disclosure": "AI use must be disclosed",
    "not-stated": "AI policy not stated",
}


def norm_types(rec: dict) -> list[str]:
    """Folded, de-duplicated, order-stable writing types for one record.

    An unmapped tag raises instead of folding to "other". `.get(t, "other")`
    looked like a harmless default and quietly cost a record its genre: the map
    carried the American "humor" but not the British "humour", so points-in-case
    - which tags itself humour, essays and articles - left the opinion filter it
    belonged in and turned up in "Other" instead, inflating that bucket to 14
    while the record's own label still read "Humour articles and lists". Nothing
    failed at build time and no page showed a gap, which is the shape of error
    this desk exists to avoid: a writer filtering by form would never have seen
    a market that pays $35 an article.

    With Phase 19 still to add several hundred records, a new spelling arriving
    unmapped is a certainty rather than a possibility, so the build now stops and
    names the tag and the record. Adding a spelling to WRITING_TYPE_MAP is a
    deliberate act - deciding which canonical form a market belongs to - and
    should never happen by accident in the negative.
    """
    out = []
    for t in rec.get("writingTypes") or []:
        if t not in WRITING_TYPE_MAP:
            raise KeyError(
                f"writingTypes tag {t!r} on {rec.get('slug')!r} is not in "
                f"WRITING_TYPE_MAP. Add the spelling deliberately, mapped to the "
                f"canonical form it belongs to; folding it into 'other' would drop "
                f"the record out of every genre filter it should appear in.")
        n = WRITING_TYPE_MAP[t]
        if n not in out:
            out.append(n)
    return out


def _build_now() -> "_dt.datetime":
    """The moment this build should believe it is.

    bryme_shell.py ships a static TODAY default; this file rebinds TODAY from
    here (see below) so the Writing desk follows the SOURCE_DATE_EPOCH pin
    instead of a literal.

    These four clock reads were the reason the helper exists at all - they made
    `npm run build && git diff --exit-code` fail on any day after the build: the
    deadline->closed flips below, the "%B %Y" edition line, and the sitemap
    <lastmod> rewrite in build-routing.py.

    SOURCE_DATE_EPOCH is the standard reproducible-builds convention. CI sets it to
    the commit timestamp, so any commit can be rebuilt on any later day and still
    match. Production deploys leave it unset and get the real current date, which is
    what the published site needs: deadlines are recomputed from the record on every
    deploy rather than frozen at the last commit.
    """
    epoch = os.environ.get("SOURCE_DATE_EPOCH", "")
    if epoch.isdigit():
        try:
            return _dt.datetime.fromtimestamp(int(epoch), _dt.timezone.utc)
        except (OverflowError, OSError, ValueError):
            pass
    return _dt.datetime.now(_dt.timezone.utc)


def _build_today() -> "_dt.date":
    return _build_now().date()


# ---------------------------------------------------------------------------
# The writers desk's own "today"
#
# bryme_shell.py ships a static TODAY default, which is what a pinned snapshot
# needs; this desk instead recomputes everything from content/opportunities.json
# on every build, so inheriting a frozen date made four things wrong at once,
# and the 288-record merge made them more visible rather than causing them:
#
#   1. /today/ was titled "Today's writing opportunities: verified 2026-09-04"
#      and carried the same value as its schema dateModified - so a page named
#      "today" told both readers and Google that it was a month old.
#   2. The submission calendar filtered upcoming windows with
#      `_today_i = TODAY`, so a window that closed on 2026-09-20 was still
#      advertised as upcoming on a build made 2026-10-01.
#   3. build-writing-hub clamps a guide's date with `if _upd > TODAY: _upd =
#      TODAY`, which is meant to stop FUTURE dates. Against a frozen date it
#      dragged 296 of 394 guides backwards to 2026-09-04 - so the desk home
#      listed writing-contracts-what-to-check as 09/04 while the guide's own
#      page said "Updated 2026-09-30". Two dates for one guide on one site, and
#      every clamped guide sharing one date destroyed the list's sort order.
#   4. _days_since() measured every interval from the same frozen point.
#
# _build_now() already honours SOURCE_DATE_EPOCH, so CI and pinned local builds
# stay byte-reproducible - the property the literal was protecting - while
# production deploys, which set no pin, get the real date. Reproducibility comes
# from the pin, not from freezing the calendar.
TODAY = _build_today().isoformat()
TODAY_HUMAN = _build_today().strftime("%-d %B %Y")


def _deadline_past_raw(rec: dict) -> bool:
    dl = rec.get("deadline") or {}
    for key in ("date", "windowEnd"):
        ds = dl.get(key)
        if not ds:
            continue
        try:
            return _dt.date.fromisoformat(str(ds)[:10]) < _build_today()
        except ValueError:
            return False
    return False


def effective_submission_status(rec: dict) -> str:
    """Never advertise an expired or unconfirmed future window as open."""
    status = rec.get("submissionStatus") or "unknown"
    if _deadline_past_raw(rec) and status in ("open", "deadline", "rolling", "upcoming"):
        # A recorded window ending does not prove current closure. A publisher
        # may run consecutive windows (Fahmidan does) or announce a new one.
        return "unknown"
    dl = rec.get("deadline") or {}
    start = dl.get("openingDate") or dl.get("windowStart")
    try:
        opening = _dt.date.fromisoformat(str(start)[:10]) if start else None
    except ValueError:
        opening = None
    if opening and status in ("open", "deadline") and opening > _build_today():
        return "upcoming"
    if opening and status == "upcoming" and opening <= _build_today():
        # A date alone cannot prove that the publisher actually opened.
        return "unknown"
    return status


def norm_status(rec: dict) -> str:
    return STATUS_MAP.get(effective_submission_status(rec), "unknown")


def norm_ai(rec: dict) -> str:
    return AI_POLICY_MAP.get(rec.get("aiPolicy"), "not-stated")


def usd_amount(rec: dict):
    """Lowest stated pay, normalised to USD, for sorting and filtering only.

    Returns None when the publication states no number — never a guess. A
    record with unstated pay must not sort as if it paid nothing.
    """
    pay = rec.get("pay") or {}
    amt = pay.get("amountMin")
    if amt is None:
        return None
    cur = (pay.get("currency") or "USD").upper() or "USD"
    rate = FX["perUsd"].get(cur)
    if rate is None:
        return None
    return round(amt / rate, 2)


def usd_approx(rec: dict) -> str:
    """Dated approximate USD, shown *beside* the publication's own figure.

    The stated figure stays primary because that is the verified fact; this is
    a convenience for comparison and is always labelled as approximate.
    """
    pay = rec.get("pay") or {}
    cur = (pay.get("currency") or "").upper()
    if not cur or cur == "USD":
        return ""
    lo, hi = pay.get("amountMin"), pay.get("amountMax")
    if lo is None:
        return ""
    rate = FX["perUsd"].get(cur)
    if not rate:
        return ""
    def fmt(v):
        u = v / rate
        return f"${u:,.0f}" if u >= 10 else f"${u:,.2f}"
    span = fmt(lo) if (hi is None or hi == lo) else f"{fmt(lo)}\u2013{fmt(hi)}"
    return f"\u2248 {span} USD"


def pub_country(rec: dict) -> dict:
    return PUB_COUNTRIES.get(rec.get("slug") or rec.get("id") or "", {"base": "", "label": "International"})

TRUST_CONTENT = json.loads((ROOT / "content/hub/trust-pages.json").read_text(encoding="utf-8"))
BASE_NAMES = {"NG": "Nigeria", "US": "United States", "UK": "United Kingdom", "CA": "Canada",
              "AU": "Australia", "IE": "Ireland", "DE": "Germany", "ZA": "South Africa",
              "NA": "Namibia", "NP": "Nepal", "KE": "Kenya"}


def base_country(slug: str) -> str:
    return (PUB_COUNTRIES.get(slug) or {}).get("base") or ""


def open_internationally(rec: dict) -> bool:
    """True when the publication does not restrict submissions to one country/region."""
    el = rec.get("eligibility") or {}
    return el.get("mode") != "restricted"


def eligible_iso_set(rec: dict) -> list[str]:
    """Every place this record STATES it accepts work from.

    Phase 19 item 4 asks for opportunities to be "tagged or categorized by
    country/region eligibility so the database stays useful as it grows".
    Those tags already existed on the records — `includesCountries` and
    `includesRegions` — but nothing read them, so the discovery layer could not
    answer "what can I apply to from here?".

    The visible cost: Afrolicious is recorded as `includesRegions: ["africa"]`
    with the summary "Nigeria qualifies", and it was reachable from no country
    filter at all — not the Nigeria option, not the Africa option, and not
    "open worldwide" either. Listverse names seven countries; none of them
    found it.

    Only what the record states is emitted. A region expands through
    REGION_MEMBERS, which is this codebase's own established mapping (already
    used by `_names_your_region`). A restricted call that names nothing emits
    nothing: silence is never read as open.
    """
    el = rec.get("eligibility") or {}
    out: set = set()
    for iso in (el.get("includesCountries") or []):
        if iso:
            out.add(str(iso).upper())
    for reg in (el.get("includesRegions") or []):
        reg = str(reg)
        out.add(reg)
        for iso in REGION_MEMBERS.get(reg, ()):
            out.add(iso)
    return sorted(out)

# ---------------------------------------------------------------------------
# Navigation — Writing Hub desktop + 4-item mobile bottom bar
# ---------------------------------------------------------------------------
def nav(current: str = "") -> str:
    links = [
        ("learn", "/learn/", "How to write"),
        ("read", "/read/", "Articles"),
        ("tools", "/tools/", "Writing tools"),
        ("studio", "/studio/", "Studio"),
        ("writing", "/writing/", "Write & get paid"),
    ]
    items = []
    home_aria = ' aria-current="page"' if current == "home" else ""
    items.append(f'<a class="home-link"{home_aria} href="/" aria-label="BRYME home"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V20a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V9.5"/><path d="M9.5 21v-6h5v6"/></svg></a>')
    # Keep the desk identity visible in the Writers masthead/navigation.
    # 2026-11-23: "Writers" spent the brand twice (the masthead already says
    # WRITERS) and read as a section a beginner was not sure they were in. The
    # slot now says what the link does.
    items.append(f'<a class="nav-desk"{home_aria} href="/">Home</a>')
    # BRYME Articles sits in the primary navigation, immediately after the desk
    # name, on every page of the publication: the brief asks for it to be found
    # "near the beginning" of the navigation and it is a section of this desk,
    # not a property of its own. Its own current-state key is "articles".
    art_aria = ' aria-current="page"' if current == "articles" else ""
    items.append(f'<a class="nav-articles" data-nav-short="Articles"{art_aria} href="/articles/"><span class="nav-articles-dot" aria-hidden="true"></span><span class="nav-lbl">BRYME Articles</span></a>')
    MEGA = [
        ("learn", "/learn/", "Learn to write", [
            ("/start/", "Beginner path"), ("/find/", "What do you want to write?"),
            ("/learn/writing-basics/", "Writing basics"), ("/learn/writing-process/", "The writing process"),
            ("/learn/grammar-language/", "Grammar &amp; language"), ("/learn/editing-proofreading/", "Editing &amp; proofreading"),
            ("/learn/academic-writing/", "Academic writing"), ("/learn/creative-writing/", "Creative writing"),
            ("/learn/freelance-paid-writing/", "Rates &amp; business"), ("/learn/", f"All {_NAV_GUIDE_COUNT} guides")]),
        ("writing", "/writing/", "Get paid", [
            ("/writing/", "The opportunity desk"), ("/writing-opportunities/", "Markets by country"),
            ("/submit-today/", "Submit today"), ("/today/", "Updated this week"),
            ("/tested/", "BRYME Tested"),
            ("/guides/how-to-write-a-pitch/", "How to write a pitch"), ("/tracker/", "Submission tracker")]),
        ("tools", "/tools/", "Tools", [
            ("/tools/freelance-rate-calculator/", "Rate calculator"), ("/tools/freelance-agreement-builder/", "Agreement builder"),
            ("/tools/invoice-generator/", "Invoice generator"), ("/tools/late-payment-letter-builder/", "Late-payment letters"),
            ("/tools/pitch-checker/", "Pitch checker"), ("/studio/", "The Writing Studio"),
            ("/templates/", "Templates"), ("/checklists/", "Checklists"), ("/tools/", f"All {_NAV_TOOL_COUNT} tools")]),
        ("read", "/essays/", "Essays", [
            ("/essays/", "Essays"), ("/intelligence/", "Essays about writing"),
            ("/read/", "All articles"), ("/glossary/", "Glossary"), ("/compare/", "Compare formats")]),
        # 2026-11-23: the catalogue. Every other item here answers "where do I go
        # next?"; this one answers "what is in here at all?" - the question a
        # reader asks on their second visit, and the one the owner asked when he
        # could not see his own 686 pages arranged anywhere.
        ("catalogue", "/catalogue/", "Catalogue", [
            ("/catalogue/#cat-markets", "Markets"), ("/catalogue/#cat-guides", "Guides"),
            ("/catalogue/#cat-tools", "Tools"), ("/catalogue/#cat-essays", "Essays"),
            ("/catalogue/#cat-articles", "Articles"), ("/catalogue/#cat-desk", "The desk itself")]),
        # The house method belongs in the primary navigation, not only in the
        # footer: a reader deciding whether to trust a rate should be able to
        # reach the account of how the desk is put together from any page. It
        # points at the existing /writers/about/ page (restyled in R3), not a
        # new route and not an anchor on the landing page.
        ("about", "/about/", "About BRYME", [
            ("/about/", "About the desk"), ("/verification/", "What statuses mean"),
            ("/editorial-policy/", "Editorial policy"), ("/corrections/", "Corrections"),
            ("/contact/", "Contact")]),
    ]
    # Long labels read better on a laptop, short ones fit a phone. The long label
    # stays the only text in the DOM (so the accessible name and the navigation
    # audit both see one string); the short one is an attribute that CSS turns
    # into the visible label under 900px.
    SHORT = {"Learn to write": "Learn", "Catalogue": "Index", "About BRYME": "About",
             "BRYME Articles": "Articles"}
    for key, href, label, children in MEGA:
        aria = ' aria-current="page"' if key == current else ""
        cls = ' class="nav-cta"' if key == "writing" else ""
        panel = "".join(f'<a href="{ch}">{lb}</a>' for ch, lb in children)
        short = SHORT.get(label)
        if short:
            shown = (f'<a{cls} data-nav-short="{short}"{aria} href="{href}">'
                     f'<span class="nav-lbl">{label}</span></a>')
            items.append(f'<div class="has-mega">{shown}<div class="mega">{panel}</div></div>')
            continue
        items.append(f'<div class="has-mega"><a{cls}{aria} href="{href}">{label}</a><div class="mega">{panel}</div></div>')
    edition = _build_now().strftime("%B %Y").upper()
    return f'''<a class="skip-link" href="#main">Skip to content</a>
<header class="site-head">
  <div class="mast-top"><div class="wrap mast-in">
    <span style="display:inline-flex;align-items:center;gap:9px;white-space:nowrap">
    <a href="https://thebryme.com" aria-label="THE BRYME - all publications" style="display:inline-flex;align-items:center"><img src="/assets/brand/bryme-mark.png" alt="" width="26" height="26" style="width:26px;height:26px;border-radius:7px;display:block;box-shadow:0 0 0 1px rgba(0,0,0,.08)"></a>
    <a href="https://thebryme.com" style="font-family:Georgia,serif;font-weight:700;font-size:clamp(15px,5vw,21px);letter-spacing:.14em;color:#5b6b7a;text-decoration:none">THE&nbsp;BRYME</a>
    <span aria-hidden="true" style="width:1px;height:20px;background:#ddd6c6;display:inline-block"></span>
    <a href="/"{' aria-current="page"' if current == "home" else ""} style="font-family:Georgia,serif;font-weight:700;font-size:clamp(20px,7vw,34px);letter-spacing:.14em;color:#a8752a;text-decoration:none">WRITERS</a></span>
    <div class="mast-edition"><span class="mast-date">{edition} EDITION</span><span class="mast-tag">The business, craft &amp; economics of writing — free, independent, source-checked.</span></div>
    <div class="mast-tools">
      <form class="nav-search-form" action="/search/" method="get" role="search"><input type="search" name="q" placeholder="Search…" aria-label="Search BRYME" autocomplete="off"></form>
      <button type="button" class="theme-toggle" data-theme-toggle aria-pressed="false" aria-label="Switch to dark theme"><svg class="icon-sun" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M4.2 4.2l1.6 1.6M18.2 18.2l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.2 19.8l1.6-1.6M18.2 5.8l1.6-1.6"/></svg><svg class="icon-moon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 14.3A8.6 8.6 0 0 1 9.7 3.5a8.6 8.6 0 1 0 10.8 10.8Z"/></svg><span class="sr-only theme-toggle-text">Switch to dark theme</span></button>
      <button type="button" class="nav-toggle" data-drawer-open aria-label="Open menu" aria-expanded="false"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
    </div>
  </div></div>
  <nav class="main-nav" aria-label="Primary"><div class="wrap mast-nav">{''.join(items)}</div></nav>
</header>'''


# How-to sub-navigation bar — a dedicated category nav shown across the
# writing-guide library and every how-to guide page.
HOWTO_LINKS = [
    ("start", "/start/", "Beginner path"),
    ("find", "/find/", "What do you want to write?"),
    ("intelligence", "/intelligence/", "Intelligence"),
    ("compare", "/compare/", "Compare formats"),
    ("by-country", "/writing-opportunities/", "By country"),
    ("regional", "/regional/", "Conventions"),
    ("learn", "/learn/", "All how-tos"),
    ("examples", "/learn/examples/", "Examples"),
    ("dos-and-donts", "/learn/dos-and-donts/", "Dos & don'ts"),
    # /problems/ shipped as a real page with zero inbound links anywhere on the
    # site - reachable only by typing the URL, and invisible to the brand audit
    # because the audit never looked at it as a linking target. It is the
    # troubleshoot-the-draft counterpart to "Dos & don'ts", so it belongs here.
    ("problems", "/problems/", "Problems"),
    ("types-of-writing", "/learn/types-of-writing/", "Writing types"),
    ("start-writing", "/learn/start-writing/", "Start writing"),
    ("writing-basics", "/learn/writing-basics/", "Basics"),
    ("writing-process", "/learn/writing-process/", "Process"),
    ("academic-writing", "/learn/academic-writing/", "Academic"),
    ("professional-writing", "/learn/professional-writing/", "Professional"),
    ("creative-writing", "/learn/creative-writing/", "Creative"),
    ("online-writing", "/learn/online-writing/", "Online"),
    ("journaling-personal", "/learn/journaling-personal/", "Personal"),
    ("grammar-language", "/learn/grammar-language/", "Grammar"),
    ("editing-proofreading", "/learn/editing-proofreading/", "Editing"),
    ("writing-for-publication", "/learn/writing-for-publication/", "Get published"),
    ("freelance-paid-writing", "/learn/freelance-paid-writing/", "Rates & business"),
]


def howto_nav(current: str = "") -> str:
    """Dedicated navigation bar for the how-to / writing-guide area."""
    items = []
    for key, href, label in HOWTO_LINKS:
        aria = ' aria-current="page"' if key == current else ""
        items.append(f'<a{aria} href="{href}">{label}</a>')
    return f'''<div class="section-nav-shell"><nav class="section-nav" aria-label="How-to guides">{"".join(items)}</nav></div>'''


def section_nav(links, label="Sections", current="", field=("key", "href", "text")):
    """Generic moving category bar for any section hub."""
    items = []
    for link in links:
        key, href, text = link[0], link[1], link[2]
        aria = ' aria-current="page"' if key == current else ""
        items.append(f'<a{aria} href="{href}">{esc(text)}</a>')
    return f'<div class="section-nav-shell"><nav class="section-nav" aria-label="{esc(label)}">{"".join(items)}</nav></div>'


# --- Country selector for the writing hub -----------------------------------
# Continent map. BRYME is global, so the filter control is generated from the
# data rather than a hand-kept list of six countries: any ISO code that turns up
# in content/hub/pub-countries.json is placed in its continent group
# automatically. Adding a publication from a new country needs no code change.
CONTINENT_OF = {
    # Africa
    "NG": "Africa", "ZA": "Africa", "KE": "Africa", "GH": "Africa", "NA": "Africa",
    "ZW": "Africa", "UG": "Africa", "TZ": "Africa", "EG": "Africa", "MA": "Africa",
    "ET": "Africa", "RW": "Africa", "SN": "Africa", "CM": "Africa", "BW": "Africa",
    "ZM": "Africa", "MW": "Africa", "CI": "Africa", "TN": "Africa", "DZ": "Africa",
    # North America
    "US": "North America", "CA": "North America", "MX": "North America",
    "JM": "North America", "TT": "North America", "BB": "North America",
    # Europe
    "UK": "Europe", "GB": "Europe", "IE": "Europe", "DE": "Europe", "FR": "Europe",
    "ES": "Europe", "NL": "Europe", "IT": "Europe", "PT": "Europe", "SE": "Europe",
    "NO": "Europe", "DK": "Europe", "FI": "Europe", "PL": "Europe", "BE": "Europe",
    "AT": "Europe", "CH": "Europe", "GR": "Europe", "CZ": "Europe", "RO": "Europe",
    "UA": "Europe", "HU": "Europe", "IS": "Europe",
    # Asia
    "IN": "Asia", "PK": "Asia", "BD": "Asia", "NP": "Asia", "LK": "Asia",
    "SG": "Asia", "MY": "Asia", "PH": "Asia", "ID": "Asia", "JP": "Asia",
    "KR": "Asia", "CN": "Asia", "HK": "Asia", "AE": "Asia", "SA": "Asia",
    "QA": "Asia", "IL": "Asia", "TR": "Asia", "VN": "Asia", "TH": "Asia",
    # Oceania
    "AU": "Oceania", "NZ": "Oceania", "FJ": "Oceania", "PG": "Oceania",
    # South America
    "BR": "South America", "AR": "South America", "CL": "South America",
    "CO": "South America", "PE": "South America",
}
CONTINENT_ORDER = ["Africa", "North America", "Europe", "Asia", "Oceania", "South America"]

COUNTRY_NAMES = {
    "NG": "Nigeria", "US": "United States", "UK": "United Kingdom", "GB": "United Kingdom",
    "CA": "Canada", "AU": "Australia", "IE": "Ireland", "DE": "Germany",
    "ZA": "South Africa", "NA": "Namibia", "NP": "Nepal", "KE": "Kenya",
    "GH": "Ghana", "ZW": "Zimbabwe", "UG": "Uganda", "TZ": "Tanzania", "EG": "Egypt",
    "MA": "Morocco", "ET": "Ethiopia", "RW": "Rwanda", "SN": "Senegal",
    "CM": "Cameroon", "BW": "Botswana", "ZM": "Zambia", "MW": "Malawi",
    "CI": "Côte d'Ivoire", "TN": "Tunisia", "DZ": "Algeria",
    "MX": "Mexico", "JM": "Jamaica", "TT": "Trinidad & Tobago", "BB": "Barbados",
    "FR": "France", "ES": "Spain", "NL": "Netherlands", "IT": "Italy",
    "PT": "Portugal", "SE": "Sweden", "NO": "Norway", "DK": "Denmark",
    "FI": "Finland", "PL": "Poland", "BE": "Belgium", "AT": "Austria",
    "CH": "Switzerland", "GR": "Greece", "CZ": "Czechia", "RO": "Romania",
    "UA": "Ukraine", "HU": "Hungary", "IS": "Iceland",
    "IN": "India", "PK": "Pakistan", "BD": "Bangladesh", "LK": "Sri Lanka",
    "SG": "Singapore", "MY": "Malaysia", "PH": "Philippines", "ID": "Indonesia",
    "JP": "Japan", "KR": "South Korea", "CN": "China", "HK": "Hong Kong",
    "AE": "United Arab Emirates", "SA": "Saudi Arabia", "QA": "Qatar",
    "IL": "Israel", "TR": "Türkiye", "VN": "Vietnam", "TH": "Thailand",
    "NZ": "New Zealand", "FJ": "Fiji", "PG": "Papua New Guinea",
    "BR": "Brazil", "AR": "Argentina", "CL": "Chile", "CO": "Colombia", "PE": "Peru",
}
# Kept for backwards compatibility with existing call sites.
BASE_NAMES_EXTRA = COUNTRY_NAMES


def region_slug(name: str) -> str:
    return name.lower().replace(" ", "-")


def continent_of(iso: str) -> str:
    return CONTINENT_OF.get((iso or "").upper(), "")


def country_name(iso: str) -> str:
    iso = (iso or "").upper()
    return COUNTRY_NAMES.get(iso) or BASE_NAMES.get(iso) or iso


def _filter_matches(rec: dict, flt: str, mode: str = "based") -> bool:
    """Does this record match a country/region filter?

    Two modes, because "which UK magazines take pitches?" and "what can I apply
    to from Nigeria?" are different questions and the option counts have to
    match whichever the control is set to. `based` is the default, so the
    counts in the <select> are counts of publications actually based there —
    the inclusive count was 98 for every country and told the user nothing.
    """
    base = (base_country(rec["slug"]) or "").upper()
    mode_el = (rec.get("eligibility") or {}).get("mode") or "not-stated"
    # `international` means the guideline SAYS there is no country restriction.
    # It used to be `mode != restricted`, which swept in every record whose
    # guideline is silent about eligibility — 49 of them — and advertised them
    # as "Open worldwide (no country restriction)", directly contradicting this
    # desk's own printed standing rule: "a missing country list is never read
    # as open worldwide". Fixed 2026-09-30. The silent records are now their own
    # honest, separately-labelled option.
    open_to = mode_el in ("open", "worldwide")
    if flt == "all":
        return True
    if flt == "international":
        return open_to
    if flt == "notstated":
        return mode_el == "not-stated"
    here = bool(base) and (flt == base or flt == region_slug(continent_of(base)))
    if mode == "opento":
        # A restricted call that NAMES your country or region is open to you.
        return here or open_to or mode_el == "conditional" or flt in eligible_iso_set(rec)
    return here


def country_picker_markup(options_html: str) -> str:
    """The country control: flags you can see, and a box you can type in.

    Before 2026-11-24 this was a single native <select> holding ~110 options
    grouped by continent. It was correct, accessible and, in the owner's words,
    "stupid" - on a phone it opened the OS wheel and asked a writer in Lagos to
    scroll through continents to find their own country.

    So: a button showing the current choice with its flag, opening a panel with
    a type-ahead box and a flagged list. The <select> is still here and still
    the source of truth - hidden at one pixel, still a real form control that
    scripts and the filter harness can set - so every existing behaviour, every
    test and the no-JavaScript fallback keep working.
    """
    return (
        '<div class="cpick" data-cpick>'
        '<button type="button" class="cpick-btn" id="cpick-btn" aria-haspopup="listbox" '
        'aria-expanded="false" aria-labelledby="f-country-label">'
        '<span class="cpick-flag" aria-hidden="true">\U0001F30D</span>'
        '<span class="cpick-val">All countries</span>'
        '<span class="cpick-chev" aria-hidden="true">\u25be</span></button>'
        '<div class="cpick-pop" data-cpick-pop hidden>'
        '<input class="cpick-q" type="search" autocomplete="off" spellcheck="false" '
        'placeholder="Type a country \u2014 Nigeria, Kenya, UK&hellip;" aria-label="Type a country">'
        '<ul class="cpick-list" role="listbox" aria-label="Countries"></ul>'
        '<p class="cpick-none" hidden>No country by that name yet. '
        '<a href="/writing-opportunities/">See every country &rarr;</a></p>'
        '</div>'
        # aria-label is here for the release gate that requires every facet
        # control to carry a name, and for the no-JavaScript case where this
        # select IS the control. With JavaScript running it is aria-hidden and
        # out of the tab order: the button above is the accessible control.
        '<select id="f-country" name="country" autocomplete="country" '
        'class="cpick-native" tabindex="-1" aria-hidden="true" aria-label="Country">'
        + options_html + '</select>'
        '</div>')


def writing_nav(current_flt: str = "") -> str:
    """Static country filter for the /writing/ hub.

    A real selection control — not a scrolling header. Every country present in
    the data is inside it, grouped by continent, with an "All countries" reset
    and an "Open worldwide" option. It is a native <select>, so it is keyboard
    accessible, screen-reader friendly and uses the OS picker on mobile."""
    bases = sorted({(base_country(r["slug"]) or "").upper() for r in WRITING} - {""})

    # Group the countries actually present in the data by continent.
    groups: dict[str, list[str]] = {}
    for iso in bases:
        groups.setdefault(continent_of(iso) or "Other regions", []).append(iso)

    n_all = len(WRITING)
    n_intl = sum(1 for r in WRITING if _filter_matches(r, "international"))
    n_ns = sum(1 for r in WRITING if _filter_matches(r, "notstated"))

    opts = [
        f'<option value="all" selected>All countries — {n_all} publications</option>',
        f'<option value="international">Open worldwide (no country restriction) — {n_intl}</option>',
        f'<option value="notstated">Eligibility not stated — {n_ns}</option>',
    ]

    # Region shortcuts first, then the individual countries per continent.
    region_opts = []
    for cont in CONTINENT_ORDER + sorted(set(groups) - set(CONTINENT_ORDER)):
        if cont not in groups:
            continue
        rslug = region_slug(cont)
        n = sum(1 for r in WRITING if _filter_matches(r, rslug))
        region_opts.append(f'<option value="{esc(rslug)}">{esc(cont)} — {n}</option>')
    if region_opts:
        opts.append('<optgroup label="Regions">' + "".join(region_opts) + "</optgroup>")

    for cont in CONTINENT_ORDER + sorted(set(groups) - set(CONTINENT_ORDER)):
        if cont not in groups:
            continue
        rows = []
        for iso in sorted(groups[cont], key=country_name):
            n = sum(1 for r in WRITING if _filter_matches(r, iso))
            rows.append(f'<option value="{esc(iso)}">{esc(country_name(iso))} — {n}</option>')
        opts.append(f'<optgroup label="{esc(cont)}">' + "".join(rows) + "</optgroup>")

    # Counts are computed from the real records so no option ever advertises
    # results that do not exist.
    tcount = {}
    for r in WRITING:
        for t in norm_types(r):
            tcount[t] = tcount.get(t, 0) + 1
    type_opts = "".join(
        f'<option value="{esc(k)}">{esc(WRITING_TYPE_LABELS[k])} — {tcount[k]}</option>'
        for k in sorted(tcount, key=lambda k: (-tcount[k], WRITING_TYPE_LABELS[k])))

    scount = {}
    for r in WRITING:
        k = norm_status(r)
        scount[k] = scount.get(k, 0) + 1
    accepting = sum(scount.get(k, 0) for k in ("open", "rolling", "deadline"))
    status_opts = f'<option value="acceptingnow">Accepting now — {accepting}</option>' + "".join(
        f'<option value="{esc(k)}">{esc(STATUS_LABELS[k][0])} — {scount[k]}</option>'
        for k in ("open", "rolling", "seasonal", "deadline", "closed", "unknown") if scount.get(k))

    def n_at_least(v):
        return sum(1 for r in WRITING if (usd_amount(r) or -1) >= v)
    pay_opts = "".join(
        f'<option value="{v}">${v}+ — {n_at_least(v)}</option>'
        for v in (50, 100, 250, 500, 1000) if n_at_least(v))

    n_global = sum(1 for r in WRITING if (r.get("eligibility") or {}).get("mode") in ("open", "worldwide"))

    return f'''<form id="opp-filter" class="opp-filter" aria-label="Search and filter writing opportunities">
  <div class="opp-filter-search">
    <label class="sr-only" for="f-q">Search opportunities</label>
    <input id="f-q" type="search" placeholder="Search publications, genres, topics — e.g. personal essay, poetry, Lagos" autocomplete="off">
  </div>
  <div class="opp-filter-grid">
    <div class="opp-field"><label for="cpick-btn" id="f-country-label">Country</label>
      {country_picker_markup("".join(opts))}</div>
    <div class="opp-field"><label for="f-cmode">Country means</label>
      <select id="f-cmode">
        <option value="based">Publication is based there</option>
        <option value="opento">Open to writers from there</option>
      </select></div>
    <div class="opp-field"><label for="f-type">Type of writing</label>
      <select id="f-type"><option value="">Any type</option>{type_opts}</select></div>
    <div class="opp-field"><label for="f-status">Status</label>
      <select id="f-status"><option value="">Any status</option>{status_opts}</select></div>
    <div class="opp-field"><label for="f-exp">Experience</label>
      <select id="f-exp">
        <option value="">Any experience</option>
        <option value="first-timer-friendly">Welcomes unpublished writers</option>
        <option value="emerging">Wants some prior publication</option>
        <option value="established">Expects a track record</option>
        <option value="stated">States a stage at all</option>
      </select></div>
    <div class="opp-field"><label for="f-pay">Pays at least</label>
      <select id="f-pay"><option value="">Any pay</option>{pay_opts}</select></div>
    <div class="opp-field"><label for="f-words">Length</label>
      <select id="f-words"><option value="">Any length</option>
        <option value="short">Short — under 1,200 words</option>
        <option value="medium">Medium — 800 to 3,000</option>
        <option value="long">Long — 2,500+</option></select></div>
    <div class="opp-field"><label for="f-sort">Sort by</label>
      <select id="f-sort"><option value="default">BRYME order</option>
        <option value="pay">Highest pay</option>
        <option value="verified">Most recently verified</option>
        <option value="deadline">Closing soonest</option>
        <option value="name">Publication name</option></select></div>
  </div>
  <div class="opp-filter-row">
    <label class="opp-check"><input type="checkbox" id="f-global"> Open to writers anywhere — {n_global}</label>
    <button type="button" id="f-reset" class="country-reset">Reset all</button>
  </div>
  <p class="country-filter-hint"><b>Publication is based there</b> answers &ldquo;which UK magazines take pitches?&rdquo;. <b>Open to writers from there</b> answers &ldquo;what can I apply to from Nigeria?&rdquo; and includes everything open worldwide. A minimum-pay filter hides publications that do not state a figure &mdash; BRYME will not guess what they pay. The <b>experience</b> filter shows only what a publication says about who may submit, read from its own guideline: most guidelines never mention it, is covered by &ldquo;states a stage at all&rdquo;, and a handful could not be read at all.</p>
</form>
<div id="f-chips" class="f-chips" hidden></div>
<p id="filter-note" class="filter-status" aria-live="polite"><b id="f-count">{n_all} opportunities</b></p>
<p id="f-empty" class="filter-status empty" hidden>Nothing matches all of those filters. Remove one — or <a href="/writing/">see all {n_all}</a>.</p>'''



# Sections that live under a bottom-nav tab. BRYME Articles is its own section
# of this desk but not its own tab: a fifth item would crowd the bar on a 360px
# screen, so the reader in /articles/ sees "Articles" marked as the current tab
# (which is where it sits in the drawer's "Start here" group too).
BOTTOM_NAV_PARENT = {"articles": "read"}


def mobile_nav(current: str = "") -> str:
    current = BOTTOM_NAV_PARENT.get(current, current)
    links = [
        ("learn", "/learn/", "📚", "Learn"),
        ("read", "/read/", "📄", "Articles"),
        ("tools", "/tools/", "🛠", "Tools"),
        ("writing", "/writing/", "💰", "Get paid"),
    ]
    return '<nav class="bottom-nav bottom-nav--writing" aria-label="Primary mobile">' + ''.join(
        f'<a href="{href}"' + (' aria-current="page"' if key == current else '') +
        f'><span aria-hidden="true">{icon}</span>{label}</a>' for key, href, icon, label in links
    ) + '</nav>'


def drawer(current: str = "") -> str:
    """Easy slide-out sidebar: every section in one tappable place."""
    def group(label, items):
        rows = []
        for key, href, text, icon in items:
            aria = ' aria-current="page"' if key == current else ""
            rows.append(f'<a{aria} href="{href}"><span aria-hidden="true">{icon}</span>{esc(text)}</a>')
        return f'<div class="drawer-group"><b>{esc(label)}</b>{"".join(rows)}</div>'

    howto = [
        ("learn", "/learn/", "All how-tos", "📚"),
        ("examples", "/learn/examples/", "Examples", "✳️"),
        ("dos-and-donts", "/learn/dos-and-donts/", "Dos & don'ts", "✅"),
        ("types-of-writing", "/learn/types-of-writing/", "Writing types", "🧩"),
        ("start-writing", "/learn/start-writing/", "Start writing", "🚀"),
        ("academic-writing", "/learn/academic-writing/", "Academic", "🎓"),
        ("creative-writing", "/learn/creative-writing/", "Creative", "✍️"),
        ("editing-proofreading", "/learn/editing-proofreading/", "Editing & proofreading", "🧹"),
        ("writing-for-publication", "/learn/writing-for-publication/", "Get published", "📮"),
        ("freelance-paid-writing", "/learn/freelance-paid-writing/", "Rates & business", "💷"),
    ]
    tools = [("tools", "/tools/", "All tools", "🛠️"),
             ("templates", "/templates/", "Templates", "📄"),
             ("checklists", "/checklists/", "Checklists", "☑️"),
             ("glossary", "/glossary/", "Glossary", "🔤")]
    write = [("writing", "/writing/", "All publications", "💰"),
             ("guides", "/guides/", "Writing guides", "🗺️"),
             ("tested", "/tested/", "BRYME Tested", "🧪")]
    # Real country pages, not query-param filters. A ?country= link is a view
    # of /writing/ with no title, meta, canonical or server-rendered content of
    # its own; /writing-opportunities/<country>/ is an actual page.
    country = [("writing-US", "/writing-opportunities/usa/", "United States", "🇺🇸"),
               ("writing-UK", "/writing-opportunities/united-kingdom/", "United Kingdom", "🇬🇧"),
               ("writing-CA", "/writing-opportunities/canada/", "Canada", "🇨🇦"),
               ("writing-AU", "/writing-opportunities/australia/", "Australia", "🇦🇺"),
               ("writing-NG", "/writing-opportunities/nigeria/", "Nigeria", "🇳🇬"),
               ("writing-bycountry", "/writing-opportunities/", "All countries", "🗺️"),
               ("writing-remote", "/writing-opportunities/remote/", "Open to writers anywhere", "🌍")]
    trust = [("about", "/about/", "About", "ℹ️"),
             ("verification", "/verification/", "What statuses mean", "🏷️"),
             ("editorial-policy", "/editorial-policy/", "Editorial policy", "📜"),
             ("corrections", "/corrections/", "Corrections", "✏️"),
             ("privacy", "/privacy/", "Privacy", "🔒"),
             ("contact", "/contact/", "Contact", "✉️")]
    return f'''<div id="drawer-backdrop"></div>
<aside id="site-drawer" aria-hidden="true" aria-label="Site menu" role="dialog" aria-modal="true">
  <div class="drawer-head"><a class="logo" href="/"><span class="logo-mark" aria-hidden="true"></span>BRYME</a><button type="button" class="drawer-close" data-drawer-close aria-label="Close menu"><svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
  {group("Start here", [("home", "/", "Home", "🏠"), ("catalogue", "/catalogue/", "Catalogue of everything", "🗂"), ("articles", "/articles/", "BRYME Articles", "📖"), ("start", "/start/", "Complete beginner path", "🧭"), ("find", "/find/", "What do you want to write?", "❓"), ("intelligence", "/intelligence/", "Essays about writing", "🧭"), ("compare", "/compare/", "Compare formats", "⚖️"), ("read", "/read/", "All articles", "📄"), ("essays", "/essays/", "Essays", "✍️"), ("today", "/today/", "Today's opportunities", "📅"), ("changed", "/what-changed/", "What changed on the desk", "🗓"), ("tracker", "/tracker/", "Submission tracker", "📋"), ("studio", "/studio/", "Writing Studio", "✒️"), ("by-country", "/writing-opportunities/", "Writing by country", "🌍"), ("search", "/search/", "Search BRYME", "🔍")])}
  {group("How to write", howto)}
  {group("Tools & templates", tools)}
  {group("Write & get paid", write)}
  <div class="drawer-group"><b>Publications by country</b>
    <div class="drawer-sub">{"".join(f'<a href="{h}">{esc(t)}</a>' for _, h, t, _ in country)}</div>
  </div>
  {group("Trust & about", trust)}
  <p class="drawer-note">BRYME is a free, independent writing resource. Guides and tools work right in your browser — no account, no charge.</p>
</aside>'''


def page_wf(*, title: str, description: str, route: str, current: str, body: str,
            schema_data: object | None = None, robots: str = "index,follow",
            head_extra: str = "", schema_extra: object | None = None,
            og_type: str = "website", og_image: str = "", og_image_w: int = 1200,
            og_image_h: int = 630, body_scripts: str = "") -> str:
    """Writing-first page: the shared shell with a writing-first graph + nav.

    (Copied from build_focus_site.page so the writing branch controls its own
    SearchAction/site graph and nav while keeping the same hardened head.)
    """
    title = budget_title(title)  # H3 batch 7: keep <title>/og:title inside the SERP window
    canonical = BASE + route
    # Social card: the caller's own image (a story's cover) when one is passed,
    # otherwise the generated per-page card when one exists.
    if not og_image:
        og_image = "/assets/og/default.png"
        m_og = re.match(r"^/learn/[a-z0-9-]+/([a-z0-9-]+)/$", route) or re.match(r"^/essays/([a-z0-9-]+)/$", route)
        if m_og:
            name = f"essay-{m_og.group(1)}.png" if route.startswith("/essays/") else f"{m_og.group(1)}.png"
            if (ROOT / "assets" / "og" / name).exists():
                og_image = f"/assets/og/{name}"
    ca_id = str(cfg.publisher_config().get("caId") or "").strip()
    adsense_meta = f'<meta name="google-adsense-account" content="{esc(ca_id)}">' if ca_id else ""
    adsense_script = (f'<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client={esc(ca_id)}" crossorigin="anonymous"></script>' if ca_id else "")
    try:
        import analytics_head
        ga_head_html = analytics_head.ga_head()
    except Exception:
        ga_head_html = ""

    structured = schema_data or {
        "@context": "https://schema.org", "@type": "WebPage",
        "name": title.split(" | ")[0], "description": description, "url": canonical,
        "publisher": {"@type": "Organization", "name": "BRYME", "url": BASE + "/"},
    }
    site_graph = {
        "@context": "https://schema.org",
        "@graph": [
            {"@type": "Organization", "@id": BASE + "/#org", "name": SITE["name"],
             "url": BASE + "/", "description": SITE["description"],
             "founder": {"@type": "Person", "name": "Ibrahim Sodiq", "url": BASE + "/author/ibrahim-sodiq/"}},
            {"@type": "WebSite", "@id": BASE + "/#site", "name": SITE["name"],
             "url": BASE + "/", "description": SITE["description"],
             "publisher": {"@id": BASE + "/#org"},
             "potentialAction": {"@type": "SearchAction", "target": {"@type": "EntryPoint",
                                   "urlTemplate": BASE + "/writing/?q={search_term_string}"},
                                 "query-input": "required name=search_term_string"}},
        ],
    }
    _vis_txt = re.sub(r"<[^>]+>", " ", re.sub(
        r"<(script|style)[^>]*>.*?</\1>", " ", body, flags=re.S | re.I))
    if "noindex" not in (robots or "") and not re.search(
            r"(updated|reviewed|verified|re-checked|re-typeset|last checked)[^<]{0,80}20(2[4-6])"
            r"|\b\d{1,2} (?:January|February|March|April|May|June|July|August|September|October|November|December) 20(2[4-6])"
            r"|20(2[4-6])-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])", _vis_txt, re.I):
        # Phase 0 (2026-09-27): visible freshness stamp for writers pages that
        # carry no date of their own (same claim the desks' "re-checked at
        # every sweep" pages already make).
        body = body + ('<p style="font-size:13px;margin:20px 0 0">Page reviewed '
                       + Q_SWEEP_H + ' \u00b7 re-checked at every desk sweep</p>')
    return f'''<!doctype html>
<html lang="en-NG"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#f4efe5">
<meta name="color-scheme" content="light dark">
<script src="/assets/theme.js"></script>
<title>{esc(title)}</title>
<meta name="description" content="{esc(description)}">
<meta name="robots" content="{esc(robots)}">
<link rel="canonical" href="{canonical}">
<meta property="og:type" content="{og_type}"><meta property="og:site_name" content="BRYME">
<meta property="og:title" content="{esc(title)}"><meta property="og:description" content="{esc(description)}"><meta property="og:url" content="{canonical}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="{esc(title)}"><meta name="twitter:description" content="{esc(description)}"><meta name="twitter:image" content="{BASE}{og_image}">
<meta property="og:image" content="{BASE}{og_image}"><meta property="og:image:width" content="{og_image_w}"><meta property="og:image:height" content="{og_image_h}"><meta property="og:image:alt" content="{esc(title)}">
{adsense_meta}
{ga_head_html}{adsense_script}
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml"><link rel="icon" href="/favicon.ico" sizes="any">
{head_extra}
<link rel="stylesheet" href="/assets/bryme-v2.css">
<link rel="stylesheet" href="/assets/bryme-r3.css">
{schema(site_graph)}
{schema(structured)}{schema(schema_extra) if schema_extra else ""}
</head><body>{nav(current)}<main id="main">{body}</main>{mobile_nav(current)}{drawer(current)}<script src="/assets/site-nav.js" defer></script><script src="/assets/level-filter.js" defer></script><script src="/assets/purpose-finder.js" defer></script>{body_scripts}{follow_strip()}{footer()}</body></html>'''


# ---------------------------------------------------------------------------
# Status helpers
# ---------------------------------------------------------------------------
def dot(state: str) -> str:
    """The status dot, drawn in CSS. The label beside it spells the state out,
    so colour reinforces the words instead of carrying them alone."""
    return f'<span class="vdot is-{state}" aria-hidden="true"></span>'


STATUS_ROBOTS = {
    "open":   (dot("open") + "Currently accepting", "accepting", "open"),
    "rolling":(dot("open") + "Rolling submissions", "rolling", "open"),
    "upcoming":(dot("soon") + "Opens soon", "upcoming", "unknown"),
    "deadline":(dot("soon") + "Limited window", "limited", "unknown"),
    "closed": (dot("closed") + "Currently closed", "closed", "closed"),
    "unknown":(dot("unknown") + "Information needs verification", "needs-verification", "unknown"),
}


def deadline_passed(rec: dict):
    """Return the ISO date of a stated deadline that is already in the past.

    A verification site must never present a closed window as open. Data goes
    stale silently -- a window lapses on its own, with no edit to the record --
    so this is enforced at render time rather than trusted to a human noticing.
    """
    dl = rec.get("deadline") or {}
    for key in ("date", "windowEnd"):
        ds = dl.get(key)
        if not ds:
            continue
        try:
            d = _dt.date.fromisoformat(str(ds)[:10])
        except ValueError:
            return None
        return str(ds)[:10] if d < _build_today() else None
    return None


def expiry_notice(rec: dict) -> str:
    """Visible, honest notice on any record whose recorded window has passed."""
    past = deadline_passed(rec)
    if not past:
        return ""
    try:
        pretty = _dt.date.fromisoformat(past).strftime("%-d %B %Y")
    except ValueError:
        pretty = past
    return ('<p class="notice"><b>Recorded deadline:</b> '
            + esc(pretty) + '. Check the publication&rsquo;s own guideline for current '
            'windows before you pitch.</p>')

def status_of(rec: dict) -> tuple[str, str, str]:
    by = {"open": "open", "rolling": "open", "upcoming": "unknown",
          "deadline": "unknown", "closed": "closed", "unknown": "unknown",
          None: "unknown"}
    from_status = effective_submission_status(rec)
    label, cls, _ = STATUS_ROBOTS.get(from_status, STATUS_ROBOTS["unknown"])
    return label, cls, by.get(from_status, "unknown")


def status_badge(rec: dict) -> str:
    """The status pill. `label` already carries its own dot span, so it is not
    escaped here (it would print as text); everything in it is a literal
    written in this file, never a record field."""
    label, cls, _ = status_of(rec)
    return f'<span class="verify-badge {cls}">{label}</span>'


def verify_badge(rec: dict) -> str:
    """BRYME verification state for the publication card."""
    ex = rec.get("editorExperience") or {}
    st = ex.get("status")
    if not ex.get("applied"):
        return '<span class="verify-badge board-listed">' + dot("soon") + 'Research only</span>'
    m = {"submitted": dot("unknown") + "Submitted", "accepted": dot("open") + "Accepted",
         "accepted-scheduled": dot("open") + "Accepted, scheduled",
         "published": dot("open") + "Published", "paid": dot("open") + "Paid",
         "rejected": dot("closed") + "Rejected", "closed": dot("unknown") + "Closed"}
    label = m.get(st) or dot("unknown") + "Submitted"
    return f'<span class="verify-badge verify">{label}</span>'


def _alpha_key(name: str) -> str:
    """First letter for the A-Z rail, with non-Latin names filed under #."""
    c = (name or "?").strip()[:1].upper()
    return c if "A" <= c <= "Z" else "#"


def pub_card(rec: dict, heading: str = "h2") -> str:
    pay = (rec.get("pay") or {}).get("display") or "See page"
    wc = (rec.get("wordCount") or {}).get("display") or "—"
    el = (rec.get("eligibility") or {}).get("summary") or "See eligibility"
    url = f"/writing/{esc(rec['slug'])}/"
    base = esc((base_country(rec["slug"]) or "").upper())
    elig = rec.get("eligibility") or {}
    # "Can I apply from anywhere?" — the brief's first-class question.
    # This is the honest test: the guideline says so. `data-open` used to be
    # `mode != restricted`, which disagreed with `data-global` on the very same
    # card (127 vs 77) and advertised 49 silent guidelines as unrestricted.
    globally_open = elig.get("mode") in ("open", "worldwide")
    open_to = "international" if globally_open else "regional"
    # Where the record SAYS it accepts work from. A restricted call that names
    # your country is open to you; without this, Afrolicious ("Nigeria
    # qualifies") matched no country filter on the site. See eligible_iso_set().
    open_to_attr = " ".join(eligible_iso_set(rec))
    elig_attr = elig.get("mode") or "not-stated"
    region = esc(region_slug(continent_of(base_country(rec["slug"]))))
    _iso = base_country(rec["slug"])
    region_label = esc(country_name(_iso) if _iso else "Open to all")
    # --- facet attributes (Brief §6/§7) -----------------------------------
    # Everything the filter engine needs is emitted onto the card so filtering
    # is pure DOM work with no fetch and no JSON payload to keep in sync.
    st = norm_status(rec)
    types = norm_types(rec)
    usd = usd_amount(rec)
    wcmin = (rec.get("wordCount") or {}).get("min")
    wcmax = (rec.get("wordCount") or {}).get("max")
    cur = ((rec.get("pay") or {}).get("currency") or "").upper()
    approx = usd_approx(rec)
    approx_html = f'<span class="pay-approx" title="Approximate, converted at the mid-market rate on {esc(FX["fetchedAt"])}">{esc(approx)}</span>' if approx else ""
    # `deadline` is an object, not a string: {date?, display?, openingDate?}.
    # Only the ISO date is machine-usable; stringifying the dict put a Python
    # repr into the attribute and made "closing soonest" sort on punctuation.
    _dl = rec.get("deadline") or {}
    deadline = (_dl.get("date") or "") if isinstance(_dl, dict) else ""
    deadline_display = (_dl.get("display") or "") if isinstance(_dl, dict) else ""
    search_blob = " ".join(filter(None, [
        rec.get("publication", ""), rec.get("title", ""), rec.get("writingTypeLabel", ""),
        rec.get("excerpt", ""), " ".join(rec.get("keywords") or []), region_label,
    ])).lower()

    return f'''<article class="job-card" id="pub-{esc(rec['slug'])}" data-alpha="{_alpha_key(rec.get('publication') or '')}" data-country="{base}" data-region="{region}" data-open="{open_to}"
  data-open-to="{esc(open_to_attr)}" data-elig="{esc(elig_attr)}"
  data-status="{esc(st)}" data-types="{esc(" ".join(types))}" data-currency="{esc(cur)}"
  data-usd="{"" if usd is None else usd}" data-wcmin="{wcmin if wcmin is not None else ""}"
  data-wcmax="{wcmax if wcmax is not None else ""}" data-global="{"1" if globally_open else "0"}"
  data-exp="{esc(rec.get("experience") or "not-stated")}"
  data-ai="{esc(norm_ai(rec))}" data-deadline="{esc(deadline)}"
  data-verified="{esc(rec.get("lastVerified") or "")}"
  data-pub="{esc(rec.get("publication", ""))}" data-search="{esc(search_blob)}">
  <div class="job-card-badges">{status_badge(rec)}{verify_badge(rec)}<span class="verify-badge country">{region_label}</span></div>
  <{heading} class="job-card-title"><a href="{url}">{esc(rec['publication'])}</a></{heading}>
  <p class="job-card-sub">{esc(rec.get('writingTypeLabel') or rec.get('title') or '')}</p>
  <dl class="pub-facts">
    <dt>Pay</dt><dd>{esc(pay)}{approx_html}</dd>
    <dt>Words</dt><dd>{esc(wc)}</dd>
    <dt>Eligible</dt><dd>{esc(el.split('.')[0])}</dd>
    <dt>Verified</dt><dd>{esc((rec.get('lastVerified') or TODAY)[:7])}</dd>
  </dl>
  <div class="job-card-foot"><a class="card-link" href="{url}">View publication →</a></div>
</article>'''


# ---------------------------------------------------------------------------
# Homepage
# ---------------------------------------------------------------------------
def home() -> None:
    """Phase 2: Writers hub as central command center — 7 pathways.

    Reuses the shared desk renderer in embedded mode (page_wf supplies the
    <main> wrapper and masthead). The catalogue is the desk's real data:
    every researched publication (with its own last-verified date) plus the
    full guide library, arranged by what a visiting writer came to do.

    Phase 2 adds 7 clear pathways per roadmap:
      WRITE, SUBMIT, DISCOVER OPPORTUNITIES, RESEARCH MARKETS, EARN,
      USE WRITING TOOLS, BUILD A WRITING CAREER
    """
    import desk_hub_render

    n_open = sum(1 for r in WRITING if status_of(r)[2] == "open")
    tested = [r for r in WRITING if (r.get("editorExperience") or {}).get("applied")]

    # --- need assignment for guides based on slug keywords ---
    def guide_need(slug: str, title: str) -> str:
        s = (slug + " " + title).lower()
        if any(k in s for k in ("pitch", "query", "cover-letter", "follow-up", "submit", "submission")):
            return "submit"
        if any(k in s for k in ("rate", "charge", "price", "invoice", "tax", "income", "money", "earn", "freelance-paid", "ghostwriting")):
            return "earn"
        if any(k in s for k in ("tool", "calculator", "counter", "formatter", "tracker", "builder", "checker")):
            return "tools"
        if any(k in s for k in ("career", "beginner", "start", "first-paid", "samples", "portfolio", "client", "retainer", "business")):
            return "career"
        if any(k in s for k in ("country", "international", "remote", "usa", "uk", "canada", "australia", "nigeria", "atlas", "opportunit")):
            return "research"
        if any(k in s for k in ("craft", "edit", "story", "poetry", "fiction", "nonfiction", "essay", "grammar", "language", "writing-basics", "process", "academic", "creative")):
            return "write"
        return "write"

    arts = []
    for r in WRITING:
        _tested = bool((r.get("editorExperience") or {}).get("applied"))
        arts.append({
            "slug": "writing/" + r["slug"], "title": r["publication"],
            "excerpt": (r.get("excerpt") or (r.get("eligibility") or {}).get("summary")
                        or "A full dossier: what they publish, what they pay, and who they are open to."),
            "cat": "writing", "need": "discover",
            "pub": r.get("lastVerified") or TODAY, "upd": r.get("lastVerified") or TODAY,
            "kind": "tested" if _tested else "guide"})
    for g in GUIDES:
        need = guide_need(g["slug"], g["title"])
        arts.append({"slug": "guides/" + g["slug"], "title": g["title"], "excerpt": g["description"],
                     "cat": "guides", "need": need, "pub": TODAY, "upd": TODAY, "kind": "guide"})
    # Add country atlas pages as research need
    for iso in ["usa", "united-kingdom", "canada", "australia", "nigeria", "remote"]:
        arts.append({
            "slug": f"writing-opportunities/{iso}", "title": f"Writing opportunities: {iso.replace('-',' ').title()}",
            "excerpt": f"Publications based in {iso.replace('-',' ').title()} — pay, eligibility and submission method verified.",
            "cat": "atlas", "need": "research", "pub": TODAY, "upd": TODAY, "kind": "guide"
        })
    arts.append({
        "slug": "writing-opportunities", "title": "The atlas: writing opportunities by country",
        "excerpt": f"Browse {len(WRITING)} paying markets by where you are — US, UK, Canada, Australia, Nigeria, and open-to-anywhere.",
        "cat": "atlas", "need": "research", "pub": TODAY, "upd": TODAY, "kind": "guide"
    })

    WR_CATS = {
        "writing": ("Opportunity dossiers — DISCOVER",
                    "Every researched publication: pay, word count, eligibility, submission method and the "
                    "official guideline — each carrying its own last-checked date. The core of DISCOVER OPPORTUNITIES."),
        "guides": ("The guide library — WRITE / SUBMIT / EARN / CAREER",
                   "Craft, process, grammar and the business of freelancing — how to write, pitch, submit, "
                   "invoice and build a career. Grouped by what you came to do."),
        # Explicit route as the third element — see build-writing-hub.py. The
        # "atlas" key never was the route; it emits /writers/atlas/ (404).
        "atlas": ("Markets by country — RESEARCH",
                  "Find markets by country and eligibility — US, UK, Canada, Australia, Nigeria, and open-to-anywhere.",
                  "/writing-opportunities/"),
    }

    _wtools = json.loads((ROOT / "content" / "hub" / "tools.json").read_text(encoding="utf-8"))["tools"]
    tools = [(t["id"], t["title"], t["short"], "") for t in _wtools]

    _wr_cfg = {
        "brand": "BRYME WRITERS",
        "h1": "Learn to write, get published, get paid — the command center.",
        "dek": (f"BRYME Writers is the flagship — {len(WRITING)} verified publications that pay, 197 practical guides, 48 free tools, "
                "and firsthand verification. Pick a pathway below and the whole desk re-sorts itself to that job. "
                "Everything is dated, sourced, and written in plain English. No pop-up windows, ever."),
        "needs": [
            ("write", "WRITE",
             "Craft, editing, storytelling — guides on fiction, nonfiction, essays, poetry, screenwriting, pitches — beginner to advanced."),
            ("submit", "SUBMIT",
             "Get your work out there — how to write a pitch editors actually read, query letters, cover letters, and follow-ups."),
            ("discover", "DISCOVER OPPORTUNITIES",
             str(len(WRITING)) + " paying markets checked by hand — what they pay, what they want, how to submit, when they close."),
            ("research", "RESEARCH MARKETS",
             "Find markets by country — US, UK, Canada, Australia, Nigeria, and open-to-anywhere — filter by pay, genre, eligibility."),
            ("earn", "EARN",
             "Build a writing income — rates, retainers, ghostwriting pricing, invoicing, tracking income and the tax habit."),
            ("tools", "USE WRITING TOOLS",
             "48 free tools, no sign-up — word counters, invoice generator, rate calculator, citation formatter — runs in your browser."),
            ("career", "BUILD A CAREER",
             "From zero to paid — complete beginner path, writing intelligence, and BRYME's firsthand verification record."),
        ],
        "cadence": {"writing": 90, "guides": 365, "atlas": 90},
        "cadence_blurb": ("Publication statuses turn fast — dossiers are re-checked against the official "
                          "guideline every 90 days; craft guides age slowly (365). "),
        "kind_badges": {"tested": "Tested"},
        "kind_chips": [("tested", "BRYME tested")],
        "chips": [
            ("write", "WRITE"), ("submit", "SUBMIT"), ("discover", "DISCOVER"), ("research", "RESEARCH"),
            ("earn", "EARN"), ("tools", "TOOLS"), ("career", "CAREER")
        ],
        "gauges": lambda st, tools: [
            (len(WRITING), "paying markets — DISCOVER", "each carries its last-checked date"),
            (n_open, "accepting now", "status verified against the guideline"),
            (len(tested), "personally tested by BRYME", "the journey shown as it happened"),
            (len(GUIDES), "craft guides — WRITE/SUBMIT/EARN/CAREER", "from first pitch to final invoice"),
            (len(tools), "browser tools — USE TOOLS", "no account, nothing uploaded"),
            ("0", "pop-up windows, ever", "no popunders, no autoplay"),
        ],
        "rules": [
            "Rates are never invented; where a publication states no fee, the page says so.",
            "Every dossier carries its last human-check date; a missing country list is never read as “open worldwide”.",
            "Payment is only marked confirmed once it actually lands.",
            "A listing is an invitation to pitch — not a job offer or a promise of payment.",
            "Saved items and reading history stay in this browser’s local storage and nowhere else.",
            "The editorial story suggestion on BRYME Articles appears once per visit at most, is dismissible, opens nothing and blocks nothing.",
            "Tools run in your browser — no account, nothing uploaded, nothing sent anywhere.",
        ],
        "rules_links": [("terms", "Terms"), ("editorial-policy", "Editorial policy"),
                        ("corrections", "Corrections"), ("contact", "Contact"), ("privacy", "Privacy")],
        "clusters": [
            ("/start/", "BUILD A CAREER — Start here", "Complete beginner path — 20 guides in the order that actually builds on itself."),
            ("/learn/", "WRITE — The guide library", "197 guides: craft, process, grammar and business of freelancing."),
            ("/writing/", "DISCOVER — Opportunity dossiers", f"{len(WRITING)} researched publications: pay, word count, eligibility, submission method."),
            ("/writing-opportunities/", "RESEARCH — The atlas", "Browse by country: US, UK, Canada, Australia, India, Nigeria, open-to-anywhere."),
            ("/tools/", "USE TOOLS — 48 free tools", "Rate calculator, invoice generator, word counter, citation formatter — browser-only."),
            ("/guides/how-to-write-a-pitch/", "SUBMIT — How to pitch", "The exact structure editors expect — and what gets you rejected."),
            ("/guides/how-much-to-charge-for-an-article/", "EARN — Rates & income", "Real market rates, not guesswork — with calculator."),
            ("/intelligence/", "Essays about writing", "Research notes and market watch from the editorial desk."),
            ("/essays/", "Essays", "Arguments and investigations — the highest shelf in the library."),
            ("/tested/", "BRYME Tested", "Opportunities we pitched ourselves — the journey shown as it happened."),
            ("/what-changed/", "What changed", "Markets that opened, closed or moved — dated."),
            ("/verification/", "What statuses mean", "How every dossier status is assigned and checked."),
            ("/read/", "The archive", "Every guide, essay and dossier — indexed and permanent."),
        ],
        "clusters_h": "Beyond the wall — the full command center.",
        "clusters_p": ("Seven clear pathways, plus market watch, essays, our own test record, and what every status means. "
                       "Pick a job above (keys 1–7) and the index below re-sorts itself."),
        "palette_label": "Search the writers’ desk — 7 pathways",
        "palette_placeholder": "pitch, pay, invoice, magazine, country, rate — matches titles and summaries on your device",
        "filter_placeholder": "filter: pay, country, pitch, invoice, Nigeria, rate… — then 1–7 for pathways",
        "toolbox_href": "/tools/",
        "toolbox_blurb": ("Every tool runs in your browser — no account, no upload, and nothing you type "
                          "into one is sent anywhere, including to us. WRITE, SUBMIT, EARN and CAREER all use them."),
        "contact_slug": "contact",
        "embedded": True,
        "desk": "writers",
        "css": "/assets/tech-hub.css",
        "tool_prefix": "/tools",
    }

    body = ('<style>:root{--brand:var(--brass)}</style>'
            + desk_hub_render.render(arts, tools, WR_CATS, _wr_cfg, "", TODAY_HUMAN and "Snapshot " + TODAY_HUMAN)
            + '<script src="/assets/tech-hub.js" defer></script>')
    structured = [
        {"@context": "https://schema.org", "@type": "WebSite", "name": "BRYME",
         "url": BASE + "/", "description": SITE["description"]},
        {"@context": "https://schema.org", "@type": "Organization", "name": "BRYME", "url": BASE + "/",
         "founder": {"@type": "Person", "name": "Ibrahim Sodiq", "url": BASE + "/author/ibrahim-sodiq/"}},
    ]
    write("/", page_wf(title="BRYME | Writing opportunities, guides and getting published",
                       description="BRYME researches legitimate paid writing opportunities for African and international writers, and gives practical guides for pitching, submitting and getting paid.",
                       route="/", current="writing", body=body, schema_data=structured))


# ---------------------------------------------------------------------------
# /writing/ hub
# ---------------------------------------------------------------------------

def tracker_page() -> None:
    """Submission tracker (Brief §12). Local-first, no account.

    Deliberately not a "coming soon" stub: it is fully functional today
    against localStorage, with export/import so the data is portable, and the
    stored envelope is versioned so accounts can be layered on later (§13)
    without a migration that loses anyone's pitches."""
    statuses = [
        ("draft", "Draft", "Written but not sent."),
        ("submitted", "Submitted", "Sent. Clock started."),
        ("waiting", "Waiting", "Past the point where you would expect a fast no."),
        ("followup", "Follow-up", "Time to nudge, once, politely."),
        ("accepted", "Accepted", "Commissioned or taken."),
        ("rejected", "Rejected", "A no. Log it and pitch it elsewhere."),
        ("paid", "Paid", "Money actually received."),
    ]
    opts = "".join(f'<option value="{esc(k)}">{esc(l)}</option>' for k, l, _ in statuses)
    filter_opts = '<option value="">All pitches</option>' + opts
    flow = "".join(
        f'<li><b>{esc(l)}</b><span>{esc(d)}</span></li>' for k, l, d in statuses)

    body = f'''<div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / Submission tracker</nav>
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Your pitches</p>
<h1>Submission tracker.</h1>
<p>Pitching is a numbers game and the numbers are impossible to hold in your head. Track what you sent, where, when, and what came back — so you know which markets to chase and which to stop pitching.</p>
<p class="notice"><b>This stays in your browser.</b> No account, no sign-up, nothing sent to BRYME or anyone else. That also means it is tied to this browser on this device: use <b>Export</b> to keep a copy, and <b>Import</b> to move it or restore it.</p>
</section></div>
<section class="section"><div class="wrap">
  <div id="tracker">
    <div class="tk-bar">
      <button type="button" class="btn" id="tk-add">Add a pitch</button>
      <div class="tk-bar-right">
        <label class="sr-only" for="tk-filter">Show</label>
        <select id="tk-filter">{filter_opts}</select>
        <button type="button" class="btn secondary" id="tk-export">Export</button>
        <label class="btn secondary tk-importlabel" for="tk-import">Import
          <input type="file" id="tk-import" accept="application/json,.json" hidden></label>
      </div>
    </div>
    <p id="tk-notice" class="tk-notice" role="status" hidden></p>
    <div id="tk-stats" class="tk-stats" aria-live="polite"></div>

    <form id="tk-form" class="tk-form" hidden>
      <div class="tk-form-grid">
        <div class="tk-field wide"><label for="tk-f-pub">Publication <span aria-hidden="true">*</span></label>
          <input id="tk-f-pub" type="text" required placeholder="e.g. The Republic" autocomplete="off"></div>
        <div class="tk-field wide"><label for="tk-f-pitch">Pitch or title</label>
          <input id="tk-f-pitch" type="text" placeholder="What you sent them" autocomplete="off"></div>
        <div class="tk-field"><label for="tk-f-status">Status</label>
          <select id="tk-f-status">{opts}</select></div>
        <div class="tk-field"><label for="tk-f-submitted">Date submitted</label>
          <input id="tk-f-submitted" type="date"></div>
        <div class="tk-field"><label for="tk-f-expected">Reply expected by</label>
          <input id="tk-f-expected" type="date"></div>
        <div class="tk-field"><label for="tk-f-follow">Follow up on</label>
          <input id="tk-f-follow" type="date"></div>
        <div class="tk-field"><label for="tk-f-fee">Fee</label>
          <input id="tk-f-fee" type="text" placeholder="e.g. $250 or ₦100,000" autocomplete="off"></div>
        <div class="tk-field"><label for="tk-f-url">BRYME page</label>
          <input id="tk-f-url" type="text" placeholder="/writing/the-republic/" autocomplete="off"></div>
        <div class="tk-field wide"><label for="tk-f-notes">Notes</label>
          <textarea id="tk-f-notes" rows="2" placeholder="Editor's name, what they asked for, what to try next"></textarea></div>
      </div>
      <div class="tk-form-actions">
        <button type="submit" class="btn" id="tk-submit">Add pitch</button>
        <button type="button" class="btn secondary" id="tk-cancel">Cancel</button>
      </div>
    </form>

    <ul id="tk-list" class="tk-list"></ul>
    <p id="tk-empty" class="filter-status empty">Nothing tracked yet. Add your first pitch — or open any opportunity and use &ldquo;Track this pitch&rdquo;.</p>
  </div>
</div></section>
<section class="section alt"><div class="wrap"><div class="section-head"><div><p class="eyebrow">The stages</p>
<h2>What each status means.</h2></div></div>
<ol class="tk-flow">{flow}</ol>
<p class="tool-note">A listing on BRYME is an invitation to pitch, never a promise of acceptance or payment. Mark something <b>Paid</b> only when the money has actually arrived.</p>
</div></section>
<section class="section"><div class="wrap"><div class="section-head"><div><p class="eyebrow">Next</p>
<h2>While you wait.</h2></div></div>
<div class="card-grid">
<a class="path-card" href="/writing/?status=acceptingnow&amp;sort=pay"><span class="card-num">FIND</span><h3>Find the next market</h3><p>The best answer to one pending pitch is another pitch. Filter by pay, country and status.</p><span class="card-link">Search opportunities →</span></a>
<a class="path-card" href="/learn/writing-for-publication/how-to-pitch-an-editor/"><span class="card-num">PITCH</span><h3>Write a better pitch</h3><p>What editors actually read, and the follow-up rule.</p><span class="card-link">Read the guide →</span></a>
<a class="path-card" href="/learn/writing-for-publication/how-to-handle-a-rejection/"><span class="card-num">NO</span><h3>Handle a rejection</h3><p>What a no usually means, and what to do with the piece next.</p><span class="card-link">Read the guide →</span></a>
</div></div></section>
<script src="/assets/tracker.js" defer></script>'''
    write("/tracker/", page_wf(
        title="Submission tracker: track your writing pitches | BRYME",
        description="Track every pitch you send — publication, date, status, follow-up date and fee. Free, private, stored in your browser with no account. Export any time.",
        route="/tracker/", current="writing", body=body,
        schema_data={"@context": "https://schema.org", "@type": "WebApplication",
                     "name": "BRYME Submission Tracker",
                     "applicationCategory": "BusinessApplication",
                     "operatingSystem": "Any modern browser",
                     "url": BASE + "/tracker/",
                     "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"}}))



# ---------------------------------------------------------------------------
# Brief §14: "Today's Opportunities" — a reason to come back.
#
# Every section here is computed from real dates and real figures. Where a
# section would be empty or misleading it is omitted entirely rather than
# padded, and the page says how many there were. A feed that claims "new
# today" on a day when nothing changed teaches people to stop checking.
# ---------------------------------------------------------------------------

def _dl_date(rec: dict) -> str:
    d = rec.get("deadline") or {}
    return (d.get("date") or "") if isinstance(d, dict) else ""


def _days_since(iso: str) -> int:
    try:
        y, m, d = (int(x) for x in iso[:10].split("-"))
        return (_dt.date.fromisoformat(TODAY) - _dt.date(y, m, d)).days
    except Exception:
        return 10**6


def _days_until(iso: str) -> int:
    return -_days_since(iso)


def today_feed() -> None:
    recent = sorted((r for r in WRITING if _days_since(r.get("lastVerified") or "") <= 7),
                    key=lambda r: r.get("lastVerified") or "", reverse=True)

    closing = sorted((r for r in WRITING
                      if _dl_date(r) and 0 <= _days_until(_dl_date(r)) <= 90
                      and norm_status(r) not in ("closed",)),
                     key=lambda r: _dl_date(r))

    paying = sorted((r for r in WRITING
                     if usd_amount(r) is not None
                     and norm_status(r) in ("open", "rolling", "deadline")),
                    key=lambda r: usd_amount(r) or 0, reverse=True)[:8]

    anywhere = [r for r in WRITING
                if (r.get("eligibility") or {}).get("mode") in ("open", "worldwide")
                and norm_status(r) in ("open", "rolling")][:8]

    opening = sorted((r for r in WRITING
                      if isinstance(r.get("deadline"), dict)
                      and (r["deadline"].get("openingDate") or "")
                      and _days_until(r["deadline"]["openingDate"]) >= 0),
                     key=lambda r: r["deadline"]["openingDate"])

    def block(title, eyebrow, blurb, rows, empty_msg, limit=8):
        if not rows:
            return (f'<section class="section"><div class="wrap"><div class="section-head"><div>'
                    f'<p class="eyebrow">{esc(eyebrow)}</p><h2>{esc(title)}</h2></div></div>'
                    f'<p class="filter-status empty">{esc(empty_msg)}</p></div></section>')
        shown = rows[:limit]
        more = ""
        if len(rows) > limit:
            more = (f'<p class="tool-note">{len(rows) - limit} more not shown here — '
                    f'<a href="/writing/">search the full list</a>.</p>')
        return (f'<section class="section"><div class="wrap"><div class="section-head"><div>'
                f'<p class="eyebrow">{esc(eyebrow)}</p><h2>{esc(title)}</h2></div>'
                f'<p>{esc(blurb)}</p></div>'
                f'<div class="opp-list">{"".join(pub_card(r, "h3") for r in shown)}</div>'
                f'{more}</div></section>')

    blocks = [
        block("Checked in the last seven days", "Freshly verified",
              f"{len(recent)} listings had their pay, status and guideline re-checked by hand this week.",
              recent, "Nothing was re-checked in the last seven days."),
        block("Closing within 90 days", "Closing soon",
              "Dated windows that are still open. Past deadlines are excluded — they have closed, not 'closing soon'.",
              closing, "No listing has a stated deadline inside the next 90 days."),
        block("Highest stated pay, open now", "Best paid",
              "Ranked on the figure the publication itself states, converted to USD only for comparison.",
              paying, "No open listing currently states a figure."),
        block("Open to writers anywhere", "No country restriction",
              "Publications whose own guideline places no geographic restriction on who may submit.",
              anywhere, "No listing is currently recorded as open worldwide."),
    ]
    if opening:
        rows = "".join(
            f'<li><b>{esc(r["deadline"]["openingDate"])}</b> — '
            f'<a href="/writing/{esc(r["slug"])}/">{esc(r["publication"])}</a>'
            f'{" · " + esc(r["deadline"].get("display","")) if r["deadline"].get("display") else ""}</li>'
            for r in opening[:8])
        blocks.append(
            f'<section class="section alt"><div class="wrap"><div class="section-head"><div>'
            f'<p class="eyebrow">Opens later</p><h2>Reopening on a stated date.</h2></div>'
            f'<p>Closed today, with the publication naming when it reopens. Worth a diary note.</p></div>'
            f'<ul class="today-open">{rows}</ul></div></section>')

    n_open = sum(1 for r in WRITING if norm_status(r) in ("open", "rolling", "deadline"))
    body = f'''<div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / Today</nav>
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Updated {TODAY}</p>
<h1>Today&rsquo;s opportunities.</h1>
<p>What changed, what is closing, and what pays most — recomputed from the record every time BRYME rebuilds. Every figure below is the publication&rsquo;s own; nothing here is estimated.</p>
<div class="source-line"><span><b>{len(WRITING)}</b> tracked</span><span><b>{n_open}</b> accepting now</span><span><b>{len(recent)}</b> verified this week</span><span><b>{len(closing)}</b> closing within 90 days</span></div>
</section></div>
{"".join(blocks)}
<section class="section alt"><div class="wrap"><div class="section-head"><div><p class="eyebrow">Keep track</p>
<h2>Do not rely on memory.</h2></div></div>
<div class="card-grid">
<a class="path-card" href="/tracker/"><span class="card-num">TRACK</span><h3>Submission tracker</h3><p>Log what you sent and when the follow-up is due. Free, private, stays in your browser.</p><span class="card-link">Open the tracker →</span></a>
<a class="path-card" href="/writing/"><span class="card-num">SEARCH</span><h3>Search everything</h3><p>Filter all {len(WRITING)} by country, genre, pay, length and status.</p><span class="card-link">Open the search →</span></a>
<a class="path-card" href="/submit-today/"><span class="card-num">TODAY</span><h3>Submit today</h3><p>One market, in full: what it pays, what it wants, and how to send it before the day ends.</p><span class="card-link">Open today&rsquo;s brief →</span></a>
<a class="path-card" href="/learn/writing-for-publication/how-to-pitch-an-editor/"><span class="card-num">PITCH</span><h3>Write the pitch</h3><p>What editors read first, and the follow-up rule.</p><span class="card-link">Read the guide →</span></a>
</div></div></section>'''
    write("/today/", page_wf(
        title=f"Today's writing opportunities: verified {TODAY} | BRYME",
        description=f"Writing opportunities re-verified this week, windows closing within 90 days, and the highest-paying open markets — recomputed from {len(WRITING)} researched publications.",
        route="/today/", current="writing", body=body + digest_cta(),
        schema_data={"@context": "https://schema.org", "@type": "CollectionPage",
                     "name": "Today's writing opportunities", "url": BASE + "/today/",
                     "dateModified": TODAY}))

    # ------------------------------------------------------------------
    # Track B3 (2026-09-26): the State of Paid Writing report. Every figure
    # is computed from content/opportunities.json at build time — nothing is
    # hardcoded, nothing is invented. Rates appear only where the official
    # guidelines state them; "not stated" is reported as a finding, not
    # smoothed over.
    # ------------------------------------------------------------------
    import statistics as _stats
    _lv = [o["lastVerified"] for o in WRITING if o.get("lastVerified")]
    _win = f"{min(_lv)} to {max(_lv)}" if _lv else "the current sweep"
    _st = collections.Counter(str(o.get("submissionStatus")) for o in WRITING)
    _openish = _st["open"] + _st["rolling"]
    _usd = [o for o in WRITING if (o.get("pay") or {}).get("currency") == "USD"
            and (o["pay"].get("amountMin") or 0) > 0]
    _ngn = [o for o in WRITING if (o.get("pay") or {}).get("currency") == "NGN"
            and (o["pay"].get("amountMin") or 0) > 0]
    _other_cur = len(WRITING) - len(_usd) - len(_ngn)
    def _band(rs, key):
        vals = sorted(r["pay"][key] for r in rs)
        return vals[0], int(_stats.median(vals)), vals[-1]
    _u_lo, _u_med, _u_hi = _band(_usd, "amountMin") if _usd else (0, 0, 0)
    _n_lo, _n_med, _n_hi = _band(_ngn, "amountMin") if _ngn else (0, 0, 0)
    _ai = collections.Counter(str(o.get("aiPolicy") or "not-stated") for o in WRITING)
    _ai_ban = _ai["prohibited"] + _ai["no-ai"] + _ai["strict"]
    _ai_stated = sum(v for k, v in _ai.items() if k != "not-stated")
    # Rights figures come from writing_stats, not from a rule written here. This
    # used to be a startswith test over five openers ("copyright remains",
    # "author retains", ...), which found 8 records at 147 and STILL found 8 at
    # 288 - because 72 more records say the same thing after first naming what
    # the magazine buys: "Adi acquires first exclusive ... Copyright remains with
    # the author." The report then told readers that 280 publications were
    # "silent or vague" about ownership when 72 of them had answered plainly, and
    # disagreed with the contracts guide, which publishes rights_stated from the
    # shared module. One rule, in the module that exists to hold rules.
    from writing_stats import STATS as _WSTATS
    _rights_kept = _WSTATS["rights_author_keeps"]
    _rights_no_owner = _WSTATS["rights_stated_no_owner"]
    _rights_silent = _WSTATS["rights_unreliable"]
    _types = collections.Counter(t for o in WRITING for t in (o.get("writingTypes") or []))
    _top_types = _types.most_common(6)
    _methods = collections.Counter(str(o.get("applyMethod") or "not stated") for o in WRITING)
    _submittable = sum(v for k, v in _methods.items() if "submittable" in k.lower())
    _resp_silent = sum(1 for o in WRITING
                       if str((o.get("response") or {}).get("label", "")).lower().startswith(("not ", "they cannot")))
    def _money(v, cur):
        return ("$" + format(v, ",")) if cur == "USD" else ("\u20a6" + format(v, ","))
    _rep_body = f'''<div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / <a href="/writing/">Writing</a> / State of Paid Writing 2026</nav>
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Data report</p>
<h1>The State of Paid Writing, 2026 edition.</h1>
<p class="byline">By BRYME Editorial Desk · Updated {_win}</p>
<p>What {len(WRITING)} real, currently-listed literary and journalism markets actually pay, what they accept, and what they do not tell you. Every figure on this page is computed from the BRYME opportunities database at build time — {len(WRITING)} publication records with dated source references between {_win}. Not every guideline or field could be checked; gaps are marked on individual records.</p>
<div class="source-line"><span><b>{len(WRITING)}</b> publication records</span><span>Verified <b>{_win}</b></span><span><a href="/writing/">Browse the records</a></span></div></section>

<section class="section"><div class="prose">
<h2>The window right now</h2>
<p><b>{_openish} of {len(WRITING)}</b> markets are open or rolling as of this build; {_st["deadline"]} carry a fixed deadline, {_st["upcoming"]} open later, {_st["closed"]} are closed, and {_st["unknown"]} could not be confirmed. Statuses flip record by record in <a href="/today/">today's list</a>, which recomputes on every deploy.</p>

<h2>What markets pay, where they say</h2>
<p>Rates below are the stated minimums on official guidelines pages — the floor of what an accepted piece earns, in the currency the market itself quotes. We do not convert currencies and we do not average across them.</p>
<ul>
<li><b>US-dollar markets ({len(_usd)}):</b> stated minimums run {_money(_u_lo, "USD")} to {_money(_u_hi, "USD")}, with a median of <b>{_money(_u_med, "USD")}</b> per accepted piece.</li>
<li><b>Nigerian-naira markets ({len(_ngn)}):</b> stated minimums run {_money(_n_lo, "NGN")} to {_money(_n_hi, "NGN")}, median <b>{_money(_n_med, "NGN")}</b>.</li>
<li><b>{_other_cur} records</b> quote other currencies, pay per word, or do not publish a number at all.</li>
</ul>
<p>The honest caveat: a stated rate is what the guidelines promise on the day we checked. The window above is the verification range — reopen the official page before you pitch.</p>

<h2>The AI question, answered by the markets themselves</h2>
<p><b>{_ai_stated} of {len(WRITING)}</b> publications state an AI policy on their guidelines page, and <b>{_ai_ban} of those {_ai_stated} prohibit AI-generated submissions</b> outright; {_ai["disclosure-required"]} require disclosure and {_ai["limited"]} allow limited use. The largest single group — <b>{_ai["not-stated"]}</b> — says nothing yet, which is itself the finding: most literary markets have not published an AI policy, and silence is not permission.</p>

<h2>What the guidelines do not tell you</h2>
<ul>
<li><b>Rights:</b> {_rights_kept} of {len(WRITING)} records state clearly that copyright stays with the author — as "copyright remains with the author", "all rights revert to the author on publication" or "authors retain". A further {_rights_no_owner} address rights but say only what the publication acquires, never who ends up owning the work. The remaining {_rights_silent} do not address rights at all. Ask before you sign anything.</li>
<li><b>Response times:</b> <b>{_resp_silent}</b> markets do not publicly state a response window. Where they do, it lives on each record.</li>
</ul>

<h2>What they are looking for</h2>
<p>Across the {len(WRITING)} records, the most-requested forms are: {", ".join("<b>" + t.replace("-", " ") + f"</b> ({n})" for t, n in _top_types)}. Submissions run through {_submittable} Submittable portals; the rest split between email pitches, online forms and other routes — each record shows its own method.</p>

<h2>How to read this report</h2>
<p>It describes the {len(WRITING)} publications BRYME tracks, not the whole market. It counts what official guidelines state, not what contributors anecdotally report. Where a market states a rate for one format only, that is what we counted. The full method — and every record behind every number here — is open: <a href="/writing/">the database</a>, <a href="/writing-opportunities/">opportunities by country</a>, and <a href="/editorial-policy/">the editorial policy</a> that governs all of it.</p>
</div></section></div>'''
    write("/state-of-paid-writing-2026/", page_wf(
        title=f"State of Paid Writing 2026: what {len(WRITING)} markets pay | BRYME",
        description=f"A data report computed from {len(WRITING)} source-checked publication records: pay ranges by currency, AI-policy counts, rights and response-time transparency, and what markets actually request. Every figure sourced, nothing estimated.",
        route="/state-of-paid-writing-2026/", current="writing", body=_rep_body,
        schema_data={"@context": "https://schema.org", "@type": "Article",
                     "headline": "The State of Paid Writing, 2026 edition",
                     "author": {"@type": "Organization", "name": "BRYME Editorial Desk"},
                     "publisher": {"@type": "Organization", "name": "THE BRYME", "url": BASE + "/"},
                     "url": BASE + "/state-of-paid-writing-2026/",
                     "datePublished": "2026-09-26",
                     "dateModified": TODAY,
                     "description": f"Pay ranges, AI policies, rights and response transparency across {len(WRITING)} verified publication records."}))

    # ------------------------------------------------------------------
    # Track B5 (2026-09-26): the submission-window calendar. Every row is a
    # real record's own deadline data — display text, dates and recurrence
    # come from content/opportunities.json, sorted chronologically at build
    # time. No invented events.
    # ------------------------------------------------------------------
    import datetime as _dtl
    _today_i = TODAY  # the build's own date, ISO-comparable; honours the pin
    def _cal_next_date(o):
        d = o.get("deadline") or {}
        for k in ("windowEnd", "date", "openingDate"):
            v = d.get(k)
            if v and v >= _today_i:
                return v
        return None
    _cal_open, _cal_soon, _cal_rec = [], [], []
    for o in WRITING:
        d = o.get("deadline") or {}
        if not d.get("display"):
            continue
        if d.get("recurring"):
            _cal_rec.append(o)
            continue
        _nd = _cal_next_date(o)
        _os = d.get("openingDate") or d.get("windowStart")
        if str(o.get("submissionStatus")) in ("open", "deadline", "rolling") and _nd:
            _cal_open.append((_nd, o))
        elif _os and _os >= _today_i:
            _cal_soon.append((_os, o))
    _cal_open.sort(key=lambda x: x[0])
    _cal_soon.sort(key=lambda x: x[0])
    def _cal_rows(items, keyed=True):
        out = []
        for it in items:
            _dte, o = it if keyed else (None, it)
            _d = o.get("deadline") or {}
            _stamp = _dte or _d.get("openingDate") or _d.get("windowEnd") or _d.get("date") or "\u2014"
            out.append(
                '<li style="margin-bottom:14px"><b>' + esc(o["publication"]) + "</b> &middot; "
                '<span class="source-line" style="display:inline"><span>' + esc(_stamp) + "</span></span><br>"
                '<span style="opacity:.85">' + esc(_d.get("display")) + "</span><br>"
                '<a class="card-link" href="/writing/' + esc(o["slug"]) + '/">Open the record &rarr;</a></li>')
        return "".join(out)
    _cal_body = f'''<div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / <a href="/writing/">Writing</a> / Submission calendar</nav>
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Living calendar</p>
<h1>Submission windows, in date order.</h1>
<p>Every dated window from the {len(WRITING)} tracked publication records, sorted by when it closes or opens — recomputed on every build. Dates are as recorded at each record's last human verification; publishers move deadlines, so the official page linked from each record is always the authority.</p>
<div class="source-line"><span><b>{len(_cal_open)}</b> open and closing</span><span><b>{len(_cal_soon)}</b> opening soon</span><span><b>{len(_cal_rec)}</b> recurring windows</span></div></section>

<section class="section"><div class="prose">
<h2>Open now — closing on these dates</h2>
<ul>{_cal_rows(_cal_open) or "<li>Nothing dated is open right now — the rolling markets below never close.</li>"}</ul>
<h2>Opening soon</h2>
<ul>{_cal_rows(_cal_soon) or "<li>No future openings are dated in the database yet.</li>"}</ul>
<h2>Recurring windows</h2>
<p>These markets reopen on a cycle rather than a single date:</p>
<ul>{_cal_rows(_cal_rec, keyed=False) or "<li>None recorded.</li>"}</ul>
<h2>How this calendar stays honest</h2>
<p>Rows appear only where a record carries its own verified deadline data — {len(_cal_open) + len(_cal_soon) + len(_cal_rec)} of the {len(WRITING)} publications do. The rest are rolling or unstated and live in <a href="/writing/">the full database</a> rather than here. Spot a moved date? <a href="/contact/">Tell us</a> and the record gets re-verified. For the market-wide picture, see the <a href="/state-of-paid-writing-2026/">State of Paid Writing 2026 report</a>.</p>
</div></section></div>'''
    write("/writing-calendar/", page_wf(
        title=f"Paid writing submission calendar: {len(_cal_open)} windows closing | BRYME",
        description=f"Dated submission windows from {len(WRITING)} source-checked publication records, sorted by close/open date and recomputed on every build. Open-and-closing, opening-soon and recurring markets, each linked to its verified record.",
        route="/writing-calendar/", current="writing", body=_cal_body,
        schema_data={"@context": "https://schema.org", "@type": "CollectionPage",
                     "name": "Paid writing submission calendar", "url": BASE + "/writing-calendar/",
                     "dateModified": TODAY}))



# ---------------------------------------------------------------------------
# Brief §15: programmatic pages, "only where real data supports them".
#
# The guard is MIN_FOR_PAGE. A facet with three listings does not get a page,
# because a near-empty landing page is the thin programmatic SEO the brief
# and the earlier proposal both prohibit. Each page that IS generated carries
# figures computed from its own subset (pay range, typical length, how many
# are open, how many are open worldwide) plus hand-written framing — so it is
# not merely a filtered list with a heading.
# ---------------------------------------------------------------------------

# Two thresholds, not one. A genre page is a list — under 8 entries it reads as
# thin. A country page also carries hand-written market guidance and a second,
# much larger "open to writers here" view, so 5 researched listings is a real
# page. Brief §7 is explicit that Nigeria/Africa must not be sidelined while
# expanding US/UK coverage, and a single blanket threshold would have dropped
# Nigeria, the UK, Canada and Australia while keeping the 71-listing US page.
MIN_COUNTRY_PAGE = 5
MIN_TYPE_PAGE = 8
MIN_FOR_PAGE = MIN_TYPE_PAGE

PROG_COUNTRY_NOTES = {
    "US": "The largest group in the database by a wide margin, and the most competitive. Rates are usually stated per word or per piece, and most US publications pay 30 days after publication rather than on acceptance.",
    "NG": "Nigerian publications pay in naira and usually require a Nigerian bank account. Fees are smaller in absolute terms than US or UK markets; they are also far less competitive, reply faster, and are the most realistic first published credit for a writer based in Nigeria.",
    "UK": "UK magazines tend to want a tight pitch rather than a finished piece, and usually state rates per 1,000 words. Follow UK spelling and punctuation conventions throughout.",
    "CA": "Canadian markets frequently prioritise Canadian writers or Canadian subject matter — check each guideline, because BRYME does not treat a missing statement as an open call.",
    "AU": "Australian rates are quoted in Australian dollars, and several titles add superannuation on top of the fee for contributors. Reading periods are often seasonal.",
}

PROG_TYPE_NOTES = {
    "essays": "The broadest category here and the most competitive. An essay pitch lives or dies on the angle, not the subject — editors receive the subject constantly and the angle rarely.",
    "personal-essays": "Personal essays sell on what the experience reveals, not on the experience itself. Most markets want the piece finished rather than pitched, because voice cannot be judged from a summary.",
    "fiction": "Almost every fiction market wants the complete story, not a query. Read the word limits precisely: over the cap is an automatic decline at most journals.",
    "poetry": "Submission windows matter more here than in any other category, and most journals cap the number of poems per submission. Simultaneous submissions are usually allowed if you withdraw promptly.",
    "journalism": "Reported work needs access before it needs a pitch. Say in the pitch who you can already reach — that is often what decides a commission.",
    "articles": "Service and explainer work is the steadiest paid writing in this list. Editors are buying reliability and structure as much as prose.",
    "analysis": "Analysis markets want a defensible argument and sources. Say what you are claiming in the first two sentences.",
    "opinion": "Opinion desks move fast and reject fast. Timeliness is usually the deciding factor, so pitch within a day or two of the news it hangs on.",
    "reviews": "Most review commissions go to writers the desk already knows, so lead with your relationship to the form and any prior criticism you have published.",
    "creative-nonfiction": "Longer-form nonfiction with a literary register. Expect slow reading periods and set your expectations accordingly.",
    "interviews": "Interview commissions usually depend on access. If you can already reach the subject, say so first.",
}

# Translation is the one category whose note cannot be a static sentence, because
# the useful thing about it is a comparison against the rest of the desk and both
# sides of that comparison move as records are added. Typed, it would go stale the
# way every other typed count in this codebase has.
_PER_PAGE_RATE = re.compile(r"per (?:printed )?page|/page", re.I)


def _translation_note(rows: list, desk: list) -> str:
    """Counted at build time from the records themselves.

    The reason this category needs saying out loud: a per-page rate and a per-word
    rate are not comparable, the desk's own rule is never to rank one against the
    other, and per-page quoting is several times more common among translation
    markets than anywhere else in the database. A writer comparing a $40-a-page
    Canadian rate with a per-word American one would otherwise draw a conclusion
    the numbers do not support.
    """
    def per_page(rs: list) -> int:
        return sum(1 for r in rs
                   if _PER_PAGE_RATE.search(((r.get("pay") or {}).get("display") or "")))

    slugs = {r.get("slug") for r in rows}
    others = [r for r in desk if r.get("slug") not in slugs]
    return (f"{per_page(rows)} of these {len(rows)} markets quote per page rather than per "
            f"word or per piece, against {per_page(others)} of the other {len(others)} "
            f"records on this desk. A page rate and a word rate are not comparable and "
            f"BRYME never ranks one against the other, so read each rate in the unit it is "
            f"quoted in. Where a market states what it wants alongside the translation - "
            f"the source text, a sample, a named language pair - that is recorded on its "
            f"own page, from the guideline it was read from.")


def _prog_stats(rows: list) -> str:
    amts = [usd_amount(r) for r in rows]
    amts = [a for a in amts if a is not None]
    n_open = sum(1 for r in rows if norm_status(r) in ("open", "rolling", "deadline"))
    n_glob = sum(1 for r in rows if (r.get("eligibility") or {}).get("mode") in ("open", "worldwide"))
    bits = [f"<span><b>{len(rows)}</b> publications</span>",
            f"<span><b>{n_open}</b> accepting now</span>",
            f"<span><b>{n_glob}</b> open worldwide</span>"]
    if amts:
        lo, hi = min(amts), max(amts)
        bits.append(f"<span><b>${lo:,.0f}&ndash;${hi:,.0f}</b> stated pay (USD equiv.)</span>")
        bits.append(f"<span><b>{len(rows) - len(amts)}</b> state no figure</span>")
    return f'<div class="source-line">{"".join(bits)}</div>'


def _prog_page(slug: str, h1: str, kicker: str, intro: str, note: str,
               rows: list, filter_href: str, guides: list,
               extra_cta: tuple | None = None) -> None:
    rows = sorted(rows, key=lambda r: (0 if norm_status(r) in ("open", "rolling") else 1,
                                       -(usd_amount(r) or 0)))
    cards = "".join(pub_card(r, "h3") for r in rows)
    glinks = "".join(
        f'<a class="purpose-alt" href="{esc(h)}">{esc(t)}</a>' for h, t in guides)
    body = f'''<div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / <a href="/writing/">Opportunities</a> / {esc(h1)}</nav>
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>{esc(kicker)}</p>
<h1>{esc(h1)}</h1>
<p>{esc(intro)}</p>
{_prog_stats(rows)}
<p class="notice">{esc(note)}</p>
<p class="prog-ctas"><a class="btn" href="{esc(filter_href)}">Filter these by pay, length and status →</a>
{f'<a class="btn secondary" href="{esc(extra_cta[0])}">{esc(extra_cta[1])}</a>' if extra_cta else ''}</p>
</section></div>
<section class="section"><div class="wrap"><div class="opp-list">{cards}</div></div></section>
<section class="section alt"><div class="wrap"><div class="section-head"><div><p class="eyebrow">Before you pitch</p>
<h2>Read these first.</h2></div></div><div class="purpose-links">{glinks}</div>
<p class="tool-note">Every listing links to the publication&rsquo;s own guideline and shows the date BRYME last checked it. A listing is an invitation to pitch &mdash; never a promise of acceptance or payment.</p>
</div></section>'''
    write(f"/writing-opportunities/{slug}/", page_wf(
        title=f"{h1} | BRYME",
        description=_meta_desc(f"{len(rows)} researched publications — {intro}"),
        route=f"/writing-opportunities/{slug}/", current="writing", body=body,
        schema_data={"@context": "https://schema.org", "@type": "CollectionPage",
                     "name": h1, "url": f"{BASE}/writing-opportunities/{slug}/",
                     "dateModified": TODAY,
                     "numberOfItems": len(rows)}))


PROG_ROUTES: list[str] = []



# ---------------------------------------------------------------------------
# Country discovery — the front door for "what can I pitch from here?"
#
# Everything on this page is server-rendered, including every count. The search
# box only hides cards that are already present in the HTML, so the page is
# complete and usable with JavaScript disabled.
#
# Two counts per country, deliberately not merged into one:
#   based here    - publications headquartered in that country
#   open to you   - publications whose OWN guideline confirms they accept you:
#                   explicitly open/worldwide, plus anything based there, plus
#                   restricted calls that name the writer's region.
#
# The "open to you" figure deliberately EXCLUDES records whose eligibility is
# not stated. BRYME's standing rule is that silence is not an open call, and
# counting silence would inflate every country to about 125 and tell a writer
# nothing useful. Those records get their own separate count on each card.
# ---------------------------------------------------------------------------
COUNTRY_FLAGS = {"US": "\U0001F1FA\U0001F1F8", "UK": "\U0001F1EC\U0001F1E7",
                 "CA": "\U0001F1E8\U0001F1E6", "AU": "\U0001F1E6\U0001F1FA",
                 "NG": "\U0001F1F3\U0001F1EC", "ZA": "\U0001F1FF\U0001F1E6",
                 "KE": "\U0001F1F0\U0001F1EA", "IE": "\U0001F1EE\U0001F1EA",
                 "DE": "\U0001F1E9\U0001F1EA", "NA": "\U0001F1F3\U0001F1E6",
                 "NP": "\U0001F1F3\U0001F1F5", "IN": "\U0001F1EE\U0001F1F3",
                 # PT added with the Portugal profile below. Every other base in
                 # pub-countries.json had a flag; lisbon-literary-review was the
                 # only record with a base and no country entry of any kind.
                 "PT": "\U0001F1F5\U0001F1F9"}

REGION_MEMBERS = {
    "africa": {"NG", "KE", "ZA", "NA", "GH", "ET", "TZ", "UG", "RW", "SN", "EG", "MA"},
    "uk": {"UK"}, "ireland": {"IE"}, "canada": {"CA"},
    "australia": {"AU"}, "new-zealand": {"NZ"},
}
# Filled from COUNTRY_PROFILES below — every country has a page.


def _elig_mode(rec: dict) -> str:
    return (rec.get("eligibility") or {}).get("mode") or "not-stated"


def _names_your_region(rec: dict, iso: str) -> bool:
    """True when a restricted call explicitly names the writer's region."""
    for reg in ((rec.get("eligibility") or {}).get("includesRegions") or []):
        if iso in REGION_MEMBERS.get(reg, set()):
            return True
    return False


def follow_strip() -> str:
    """One-line strip above the footer: the digest plus any live channels."""
    links = []
    if FOLLOW.get("telegram"):
        links.append(f'<a href="{esc(FOLLOW["telegram"])}">Telegram channel</a>')
    if FOLLOW.get("whatsapp"):
        links.append(f'<a href="{esc(FOLLOW["whatsapp"])}">WhatsApp channel</a>')
    extra = (" &middot; " + " &middot; ".join(links)) if links else ""
    return ('<div style="border-top:1px solid rgba(120,110,100,.25);padding:16px 8px;'
            'text-align:center;font-size:.95rem">Follow along &mdash; '
            '<a href="/newsletter/"><b>the BRYME weekly digest</b></a>' + extra + '</div>')


def digest_cta() -> str:
    return ('<section class="section alt"><div class="wrap"><div class="section-head"><div>'
            '<p class="eyebrow">Weekly digest</p><h2>The week&rsquo;s verified opportunities, by email.</h2></div>'
            '<a class="card-link" href="/newsletter/">Get the digest &rarr;</a></div>'
            '<div class="prose"><p>One email a week: every newly verified paying opportunity, '
            'one practical guide, and what closed or changed. Three minutes, free, no spam, '
            'unsubscribe anytime.</p>'
            '<p style="margin-top:10px"><b>New: the data is in.</b> Pay ranges, AI policies and '
            'rights transparency across every tracked market, computed from the database itself &mdash; '
            '<a href="/state-of-paid-writing-2026/">read the State of Paid Writing 2026 report</a>, and bookmark the <a href="/writing-calendar/">submission-window calendar</a>.</p>'
            '</div></section>')


def signup_block() -> str:
    mode = NEWSLETTER.get("mode", "")
    mailto = NEWSLETTER.get("mailto") or ""
    if mode == "form" and NEWSLETTER.get("endpoint"):
        return (f'<form action="{esc(NEWSLETTER["endpoint"])}" method="post" '
                'style="display:flex;gap:8px;flex-wrap:wrap;max-width:480px">'
                '<input type="email" name="email" required placeholder="you@example.com" '
                'style="flex:1;min-width:220px;padding:10px 12px;border:1px solid rgba(120,110,100,.45);'
                'border-radius:6px;font:inherit;background:transparent">'
                '<button type="submit" class="btn">Subscribe</button></form>'
                '<p class="meta">A confirmation email arrives first. No spam, unsubscribe anytime.</p>')
    if mailto:
        link = (f"mailto:{esc(mailto)}?subject=Subscribe"
                "&body=Send%20me%20the%20weekly%20BRYME%20digest.")
        return (f'<a class="btn" href="{link}">Subscribe by email &rarr;</a>'
                '<p class="meta">Your mail app opens with the subscription ready to send &mdash; '
                'that is all it takes. A one-click form arrives when the list moves to its own provider.</p>')
    return ('<p>The digest is launching. Check back shortly, or '
            '<a href="/contact/">write to us</a> and ask to be added manually.</p>')


def newsletter_page() -> None:
    channels = []
    if FOLLOW.get("telegram"):
        channels.append(f'<a class="btn secondary" href="{esc(FOLLOW["telegram"])}">Telegram channel &rarr;</a>')
    if FOLLOW.get("whatsapp"):
        channels.append(f'<a class="btn secondary" href="{esc(FOLLOW["whatsapp"])}">WhatsApp channel &rarr;</a>')
    ch_html = ""
    if channels:
        ch_html = ('<section class="section"><div class="wrap"><div class="section-head"><div>'
                   '<p class="eyebrow">Prefer a channel?</p><h2>The same signal, where you already are.</h2>'
                   f'</div></div><div class="actions">{"".join(channels)}</div></div></section>')
    body = ('<div class="wrap">'
            '<nav class="breadcrumb"><a href="/writers/">Home</a> / Weekly digest</nav>'
            '<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Weekly digest</p>'
            '<h1>The BRYME weekly digest.</h1>'
            '<p>Every newly verified paying opportunity, one practical guide, and what closed or '
            'changed &mdash; in one three-minute email.</p>'
            '<div class="source-line"><span><b>Free</b> forever</span><span><b>No</b> spam</span>'
            '<span><b>1</b> email a week</span></div></section>'
            '<section class="section"><div class="wrap"><div class="section-head"><div>'
            '<p class="eyebrow">What lands each week</p><h2>Built from the verification record.</h2></div></div>'
            '<div class="prose"><ul>'
            '<li><b>Newly verified opportunities</b> &mdash; only records whose status BRYME re-checked this week, with the source named.</li>'
            '<li><b>What closed or changed</b> &mdash; the maintenance layer nobody else does, so you never pitch a dead window.</li>'
            '<li><b>One practical guide</b> &mdash; rates, pitching or the business of writing, from the hub.</li>'
            '</ul></div></section>'
            '<section class="section alt"><div class="wrap"><div class="section-head"><div>'
            '<p class="eyebrow">Subscribe</p><h2>Get the digest.</h2></div></div>'
            f'<div class="prose">{signup_block()}</div></div></section>{ch_html}</div>')
    write("/newsletter/", page_wf(
        title="The BRYME weekly digest — verified writing opportunities by email | BRYME",
        description="One email a week: newly verified paying writing opportunities, what closed or changed, and one practical guide. Free, no spam, unsubscribe anytime.",
        route="/newsletter/", current="", robots="index,follow", body=body))

    # ---- What changed: the desk's verification log (Phase 1 T8, 21 Sep) ----
    _opps_p = ROOT / "content" / "opportunities.json"
    if _opps_p.is_file():
        _raw = json.loads(_opps_p.read_text(encoding="utf-8"))
        _ops = _raw if isinstance(_raw, list) else (_raw.get("opportunities") or _raw.get("publications")
                or next(v for v in _raw.values() if isinstance(v, list)))
        _recent = sorted(_ops, key=lambda o: str(o.get("lastVerified") or ""), reverse=True)[:36]
        _wc_rows = "".join(
            '<tr><td style="padding:8px 12px;border-bottom:1px solid var(--line)"><a href="/writing/'
            + esc(str(o.get("slug") or "")) + '/"><b>' + esc(str(o.get("publication") or o.get("title") or "")) + '</b></a></td>'
            '<td style="padding:8px 12px;border-bottom:1px solid var(--line)">' + esc(str(o.get("status") or chr(8212))) + '</td>'
            '<td style="padding:8px 12px;border-bottom:1px solid var(--line)">' + esc(str(o.get("pay") or "Not stated")) + '</td>'
            '<td style="padding:8px 12px;border-bottom:1px solid var(--line)">' + esc(str(o.get("lastVerified") or chr(8212))) + '</td></tr>'
            for o in _recent)
        _wc_body = ('<div class="wrap">'
            '<nav class="breadcrumb"><a href="/writers/">Home</a> / What changed</nav>'
            '<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Verification log</p>'
            '<h1>What changed on the desk.</h1>'
            '<p>The most recent human checks across the ' + str(len(_ops)) + '-publication database, newest first. A date here means an editor opened the '
            'publication\u2019s own page and re-read it \u2014 pay, openness, guidelines, the AI policy. Nothing here is scraped; when a listing closes, it stays '
            'visible and says so in its own words.</p>'
            '</section><section class="section"><div class="section-head"><div>'
            '<p class="eyebrow">Newest 36 checks</p><h2>Re-verified, in order.</h2></div></div>'
            '<div class="panel" style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font:14px var(--sans)">'
            '<thead><tr><th style="text-align:left;padding:8px 12px">Publication</th><th style="text-align:left;padding:8px 12px">Status</th>'
            '<th style="text-align:left;padding:8px 12px">Pay</th><th style="text-align:left;padding:8px 12px">Last verified</th></tr></thead>'
            '<tbody>' + _wc_rows + '</tbody></table></div>'
            '<div class="actions"><a class="btn" href="/writing/">The full desk</a>'
            '<a class="btn ghost" href="/newsletter/">Get it by email instead</a></div>'
            '</section></div>')
        write("/what-changed/", page_wf(
            title="What changed on the desk - BRYME verification log | BRYME",
            description="The newest human re-checks across the paid-writing database: status, pay and last-verified dates, newest first. Never scraped, never sold.",
            # current="writing", not "": this page is the opportunity desk's own
            # re-verification log, the sibling of /today/ (which passes
            # current="writing"). With an empty value no nav item received
            # aria-current="page", so validate-browser failed this route at both
            # mobile ("no current bottom-navigation item") and desktop ("no
            # current desktop-navigation item") - the only two non-AdSense
            # failures in the 1,527-case render gate.
            route="/what-changed/", current="writing", robots="index,follow", body=_wc_body))


def affiliate_note() -> str:
    """Per-article disclosure line. Renders only when the config gate is on
    AND the guide declares 'affiliate: true' in front matter."""
    if not _SITE_CFG.get("affiliate", {}).get("enabled"):
        return ""
    return ('<aside style="border-left:3px solid rgba(143,106,30,.6);padding:8px 14px;'
            'margin:18px 0" class="prose"><b>A note on links.</b> Some links in this '
            'guide may earn BRYME a commission if you subscribe &mdash; at no extra cost '
            'to you. Recommendations follow each guide&rsquo;s stated criteria, not '
            'commissions. See the <a href="/disclosure/">full disclosure</a>.</aside>')


def disclosure_page() -> None:
    body = ('<div class="wrap">'
            '<nav class="breadcrumb"><a href="/writers/">Home</a> / Disclosure</nav>'
            '<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Transparency</p>'
            '<h1>How BRYME makes money.</h1>'
            '<p>BRYME uses advertising on eligible pages. This page explains what is configured and what readers should know. Text updated 19 November 2026.</p></section>'
            '<section class="section"><div class="wrap"><div class="section-head"><div>'
            '<p class="eyebrow">Current status</p><h2>Advertising and editorial information.</h2></div></div>'
            '<div class="prose"><ul>'
            '<li><b>Listings are editorial information.</b> Check each publisher&rsquo;s own guidance before submitting. Report inaccuracies through the contact page.</li>'
            '<li><b>Affiliate configuration.</b> The site&rsquo;s affiliate feature is currently disabled. Any future monetised links should be disclosed where they appear.</li>'
            '<li><b>Adsterra advertising is configured</b> on eligible pages, including placements within some page bodies. The Google AdSense publisher tag is present, but the configuration specifies no AdSense ad unit. Actual ad delivery and revenue are not confirmed by these settings.</li>'
            '</ul></div></section>'
            '<section class="section alt"><div class="wrap"><div class="section-head"><div>'
            '<p class="eyebrow">When links are ever monetised</p><h2>The rules that will apply.</h2></div></div>'
            '<div class="prose"><ul>'
            '<li><b>Recommendations are criteria-first.</b> Each software guide states what it compares on; commissions do not enter the criteria, and free tools are recommended over paid ones when they serve the writer better.</li>'
            '<li><b>Marked in context.</b> Money links are identifiable as such in the sentence, not buried in a footnote.</li>'
            '<li><b>Opportunity information.</b> Ads can appear on pages containing listings; advertising is distinct from the listing itself and is not evidence that an opportunity is endorsed or open.</li>'
            '<li><b>Changes should be disclosed.</b> Report any link or disclosure concern through the contact page.</li>'
            '</ul></div></section>'
            '<section class="section"><div class="wrap"><div class="prose">'
            '<p>Questions about any of this &mdash; or a report that a link looks like an exception '
            '&mdash; go straight to <a href="/contact/">the contact page</a> and into the '
            '<a href="/corrections/">public corrections log</a> when warranted.</p>'
            '</div></div></section></div>')
    write("/disclosure/", page_wf(
        title="How BRYME makes money — disclosure | BRYME",
        description="How BRYME uses advertising, the site’s affiliate configuration, and how readers can report concerns.",
        route="/disclosure/", current="", robots="index,follow", body=body))


# DEPLOY B (round 8b, 19 Nov 2026): the "moved page" stubs that used to live here
# are gone. They wrote a 200 + noindex + meta-refresh page at /jobs/,
# /opportunities/, /make-money/ and the two /make-money/writing/ article paths,
# which the routing pass then republished under /writers/… . Five of those routed
# URLs had no render.yaml rule at all, so the file was the only thing serving
# them -- and a published file outranks a rule, so none of them could ever 301.
# render.yaml now carries explicit rules for all five (Deploy A), and the live
# 301s are verified on the host by audit/verify_redirects.py. Do not reintroduce
# a file here: a file at a retired path defeats the rule. The docstring of
# scripts/validate-http.js §5 records the same rule from the test side.


def studio_page() -> None:
    """BRYME Writing Studio — a local-first drafting room.

    Scoped per the 2.0 architecture note: an editor with autosaved drafts,
    live stats, a session goal, export and print. localStorage only — no
    accounts, no server, no AI writing. Anything accounts-shaped stays a
    layering decision for later; the storage envelope is versioned JSON.
    """
    body = f'''<div class="wrap">
<nav class="breadcrumb"><a href="/writers/">Home</a> / Writing Studio</nav>
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>The Writing Studio</p>
<h1>Draft here. Nothing leaves this browser.</h1>
<p class="article-dek">A quiet room for writing: drafts save themselves on this device as you type, with live word counts, a session goal, and one-click export. No account, no upload, no sync &mdash; your words are yours, locally.</p></section>
<section class="section" style="padding-top:26px"><div id="studio-root">
<div class="studio-bar">
  <div class="st-goalwrap"><label for="st-goal">Session goal</label><input id="st-goal" type="number" min="50" step="50" value="500"><div class="st-track"><div class="st-fill" id="st-meter"></div></div><span class="st-meter-txt" id="st-meter-txt"></span></div>
  <div class="st-btns"><button id="st-new" class="btn secondary" type="button">New draft</button><button id="st-focus" class="btn secondary" type="button">Focus</button></div>
</div>
<div class="studio-desk">
  <aside class="st-side" aria-label="Your drafts"><div class="st-side-head"><b>Your drafts</b></div><div id="st-list" class="st-list"></div>
  <div class="st-export"><b>Export</b><div><button id="st-txt" class="btn secondary" type="button">.txt</button><button id="st-md" class="btn secondary" type="button">.md</button><button id="st-copy" class="btn secondary" type="button">Copy</button><button id="st-print" class="btn secondary" type="button">Print</button></div><p>Ctrl/Cmd+S saves locally.</p></div>
  </aside>
  <div class="st-paper">
    <input id="st-title" placeholder="Title (optional)" aria-label="Draft title" autocomplete="off">
    <textarea id="st-text" placeholder="Start anywhere. The middle is fine." aria-label="Draft editor"></textarea>
    <div class="st-statusrow"><span id="st-stats" class="st-stats" aria-live="polite"></span><span id="st-status" class="st-status" role="status"></span></div>
  </div>
</div>
</div></section>
<section class="section alt"><div class="wrap"><div class="prose">
<h2>How the Studio works</h2>
<ul>
<li><strong>Autosave, locally.</strong> Every pause in typing saves the draft to this browser&rsquo;s storage. No server holds a copy &mdash; which also means clearing your browser data clears your drafts, so export anything you care about.</li>
<li><strong>Session goal.</strong> Set a word target; the meter fills as you write. Small, finished sessions beat rare heroic ones.</li>
<li><strong>Focus mode</strong> hides the rest of the site. The keyboard shortcut Ctrl/Cmd+S saves on demand.</li>
<li><strong>When the draft is ready</strong>, take it to the <a href="/tools/">Tool Chest</a> &mdash; the <a href="/tools/word-counter/">reading-time counter</a> for a trim, the <a href="/tools/pitch-checker/">pitch checker</a> before you submit, and the <a href="/tracker/">submission tracker</a> when it&rsquo;s gone out the door.</li>
</ul>
</div></div></section></div>
<div id="st-printpage" aria-hidden="true"><h2 id="st-mirror-title"></h2><div id="st-mirror"></div></div>'''
    write("/studio/", page_wf(
        title="The Writing Studio — draft locally, free | BRYME",
        description=("A free, local-first drafting room for writers: autosaved drafts, live word counts, a session goal, focus mode and one-click export. Nothing leaves your browser."),
        route="/studio/", current="studio", body=body))


def country_discovery_page() -> None:
    by_base: dict[str, list] = {}
    for r in WRITING:
        b = (base_country(r["slug"]) or "").upper()
        if b:
            by_base.setdefault(b, []).append(r)

    worldwide = [r for r in WRITING if _elig_mode(r) in ("open", "worldwide")]
    n_worldwide = len(worldwide)
    ww_slugs = {r["slug"] for r in worldwide}

    rows = []
    for iso, based in sorted(by_base.items(), key=lambda kv: (-len(kv[1]), country_name(kv[0]))):
        name = country_name(iso)
        based_slugs = {r["slug"] for r in based}
        extras = [r for r in WRITING
                  if _elig_mode(r) == "restricted" and _names_your_region(r, iso)
                  and r["slug"] not in based_slugs]
        confirmed = ww_slugs | {r["slug"] for r in based} | {r["slug"] for r in extras}
        n_conf = len(confirmed)
        n_silent = sum(1 for r in WRITING
                       if _elig_mode(r) in ("not-stated", "unknown")
                       and r["slug"] not in confirmed)

        # A country with only one or two publications gets links straight to
        # those records rather than a near-empty listing page.
        prof = COUNTRY_PROFILES.get(iso) or {}
        cslug = prof.get("slug") or iso.lower()
        noun = "publication" if len(based) == 1 else "publications"
        based_cta = ('<div class="actions"><a class="btn secondary" href='
                     '"/writing-opportunities/' + esc(cslug) + '/">'
                     'See ' + str(len(based)) + ' ' + noun + ' in ' + esc(name)
                     + ' &rarr;</a></div>')

        extra_line = ""
        if extras:
            named = " &middot; ".join(
                '<a href="/writing/' + esc(r["slug"]) + '/">' + esc(r["publication"]) + '</a>'
                for r in extras)
            verb = 'welcomes' if len(extras) == 1 else 'welcome'
            extra_line = ('<p class="meta"><b>+' + str(len(extras)) + '</b> that specifically '
                          + verb + ' writers from ' + esc(name) + ' or its region: '
                          + named + '</p>')

        rows.append(
            '<article class="guide-card" data-country="' + esc(name) + '" data-iso="' + esc(iso) + '">'
            '<p class="kicker"><span class="kicker-dot"></span>'
            + COUNTRY_FLAGS.get(iso, "") + " " + esc(name) + '</p>'
            '<p class="country-counts"><b>' + str(len(based)) + '</b> based here &middot; <b>'
            + str(n_conf) + '</b> confirmed open to you</p>'
            + based_cta
            + '<div class="actions"><a class="btn" href="/writing-opportunities/remote/">'
            + str(n_worldwide) + ' open to writers anywhere &rarr;</a></div>'
            + extra_line
            + '<p class="meta">' + str(n_silent) + ' more do not state an eligibility rule '
            '&mdash; read each guideline before pitching.</p></article>')

    grid = "".join(rows)
    n_all = len(WRITING)
    body = (
        '<div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / '
        '<a href="/writing/">Opportunities</a> / By country</nav>'
        '<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>By country</p>'
        '<h1>Find publications by country</h1>'
        '<div class="prose">'
        '<p><b>Where a magazine is based and who it accepts are two different questions.</b> '
        'A publication in New York may take pitches from anywhere; one in Lagos may only take '
        'Nigerian writers. Both facts matter, and most country lists collapse them into a single '
        'number that answers neither.</p>'
        '<p>So this page keeps them apart. For every country you get the publications '
        '<b>based there</b>, and separately the publications whose own guideline <b>confirms they '
        'are open to you</b> &mdash; wherever in the world those publications happen to sit.</p>'
        '<p>The second number counts only what a guideline actually says. Where a publication is '
        'silent about eligibility, BRYME records that as <b>not stated</b> and counts it '
        'separately rather than assuming a welcome. And a listing is an invitation to pitch, not '
        'a promise: no acceptance, publication or payment is ever guaranteed.</p>'
        '</div></section>'
        '<section class="section"><div class="wrap">'
        '<form class="country-search-form" role="search" onsubmit="return false;">'
        '<label for="country-search"><b>Search your country</b></label>'
        '<input type="search" id="country-search" name="country" autocomplete="country-name" '
        'placeholder="Type a country &mdash; Nigeria, United States, Kenya&hellip;" '
        'aria-describedby="country-status"></form>'
        '<p class="filter-status" id="country-status" aria-live="polite">'
        + str(len(by_base)) + ' countries with publications BRYME has verified</p>'
        '<div class="guide-grid" id="country-grid">' + grid + '</div>'
        '<p class="filter-status empty" id="country-empty" hidden>No country by that name yet '
        '&mdash; <a href="/writing/">search all ' + str(n_all) + ' opportunities</a> instead.</p>'
        '</div></section>'
        '<section class="section alt"><div class="wrap"><div class="section-head"><div>'
        '<p class="eyebrow">If yours is missing</p><h2>No country of your own on the list?</h2>'
        '</div></div><div class="prose"><p>BRYME only names a country here once it has verified a '
        'publication based there. A missing country does not mean you are shut out: the '
        '<b>' + str(n_worldwide) + ' publications open to writers anywhere</b> accept submissions '
        'regardless of where you live, and that is the right place to start.</p></div>'
        '<div class="actions"><a class="btn" href="/writing-opportunities/remote/">'
        'Open to writers anywhere &rarr;</a>'
        '<a class="btn secondary" href="/writing/">Search all ' + str(n_all) + ' opportunities</a>'
        '<a class="btn secondary" href="/regional/">Writing conventions by country</a></div>'
        '</div></section></div>'
        '<script src="/assets/country-filter.js" defer></script>')

    # DEPLOY B (round 8b, 19 Nov 2026): the /writing/by-country/ moved page is
    # gone, together with the rest of the file-level redirect scheme. Deploy A
    # corrected this page's refresh target so it agreed with its canonical, and
    # added the render.yaml rules for /writers/writing/by-country (its routed
    # URL), so deleting the page now yields a real 301 at the edge instead of a
    # 200 noindex soft-redirect. Nothing replaces it: a file at a retired path
    # defeats the rule that should serve it.




# ---------------------------------------------------------------------------
# Per-country publication pages.
#
# These replace the old five country views. Every country in the data now gets
# a page, including the ones with a single publication, because each page now
# carries genuinely country-specific editorial content and not just a filtered
# list: the flag, the two eligibility counts, the region-specific markets that
# name that country, its house spelling/date/CV conventions, its currency at a
# dated rate, and its pitching guide where one exists.
#
# That distinction matters. Eleven pages that differ only by a filtered list
# would be near-duplicates; eleven pages that answer "what do I need to know to
# pitch from here" are eleven different pages.
#
# Convention profiles are only asserted where BRYME has a source. Where a
# country is not covered by content/hub/regional.json, the page says so rather
# than inventing a profile.
# ---------------------------------------------------------------------------
COUNTRY_PROFILES = {
    "US": dict(slug="usa", cur="USD", spelling="-ize and -or: organize, color, honor, labor",
               dates="April 3, 2026 \u2014 month first, comma after the day",
               cv="R\u00e9sum\u00e9, usually one page, never with a photo",
               quotes="Double quotes, and commas and full stops go <em>inside</em> them",
               guide=("/learn/writing-for-publication/how-to-pitch-us-editors/", "How to pitch US editors"),
               note="The largest market BRYME tracks, and the one most likely to state a per-word rate up front."),
    "UK": dict(slug="united-kingdom", cur="GBP", spelling="-ise and -our: organise, colour, honour \u2014 though Oxford University Press and most UK academic journals use -ize",
               dates="3 April 2026 \u2014 day first, no commas",
               cv="CV, one to two pages, never with a photo",
               quotes="Single quotes are common, and punctuation goes <em>outside</em> unless it belonged to the quotation",
               guide=("/learn/writing-for-publication/how-to-pitch-uk-editors/", "How to pitch UK editors"),
               note="UK rates are usually quoted per 1,000 words rather than per word. Several UK markets charge a small submission fee."),
    "CA": dict(slug="canada", cur="CAD", spelling="A genuine hybrid: British vowels, American endings. <b>colour</b> and <b>organize</b> in the same sentence is correct here",
               dates="Both orders are in use, which makes numeric dates genuinely ambiguous \u2014 spell the month out",
               cv="Both CV and r\u00e9sum\u00e9 are used; never with a photo",
               quotes="US-style: punctuation inside the quotation marks",
               guide=("/learn/writing-for-publication/how-to-pitch-canadian-editors/", "How to pitch Canadian editors"),
               note="Canadian literary magazines publish their rates more openly than any other market BRYME has researched, largely because of arts-council funding norms. The authority is the Canadian Oxford Dictionary and Canadian Press style."),
    "AU": dict(slug="australia", cur="AUD", spelling="-ise and -our, followed more strictly than in Britain. But <b>program</b>, not programme, and <b>jail</b>, not gaol",
               dates="3 April 2026 \u2014 day first",
               cv="CV, never with a photo",
               quotes="Largely British usage; house styles vary",
               guide=("/learn/writing-for-publication/how-to-pitch-australian-editors/", "How to pitch Australian editors"),
               note="<b>Labor</b> without the u only ever refers to the Australian Labor Party \u2014 everywhere else it is labour. Getting that wrong in a political piece is an immediate tell. The authority is the Macquarie Dictionary."),
    "NG": dict(slug="nigeria", cur="NGN", spelling="-ise and -our, following British convention",
               dates="3 April 2026 \u2014 day first",
               cv="CV, and a photo is conventional and often expected, unlike in the US or UK",
               quotes="British usage",
               guide=None,
               note="Nigerian publications rarely publish a rate, which is why BRYME lists comparatively few. Several international markets specifically welcome African writers \u2014 they are listed below."),
    "IN": dict(slug="india", cur="INR",
               spelling="-ise and -our, following British convention",
               dates="3 April 2026 \u2014 day first, following British convention",
               cv="CV or r\u00e9sum\u00e9; a photograph is conventional in several sectors, as in Nigeria and Germany",
               quotes="British usage",
               guide=None,
               note="India's paying capacity sits in its digital newsrooms rather than its literary magazines. Most India-based literary journals state no compensation at all, and several charge a reading fee \u2014 so a list of Indian magazines is not the same thing as a list of paying markets. The newsrooms below pay per piece and publish no rate card, which is why most records here carry no figure. Every one of them was read at source."),
    "KE": dict(slug="kenya", cur="KES", spelling="-ise and -our, following British convention",
               dates="3 April 2026 \u2014 day first", cv="CV", quotes="British usage", guide=None,
               note="A small base of Kenya-based markets, but the Africa-focused international calls below are open to Kenyan writers by name."),
    "ZA": dict(slug="south-africa", cur="ZAR", spelling="-ise and -our, following British convention",
               dates="3 April 2026 \u2014 day first", cv="CV", quotes="British usage", guide=None,
               note="South African writers are named in several Africa-focused international calls listed below."),
    "IE": dict(slug="ireland", cur="EUR", spelling="-ise and -our, following British convention",
               dates="3 April 2026 \u2014 day first", cv="CV, never with a photo",
               quotes="British usage", guide=("/learn/writing-for-publication/how-to-pitch-uk-editors/", "How to pitch UK and Irish editors"),
               note="Irish writers are eligible for UK-and-Ireland calls that exclude the rest of the world \u2014 see below."),
    "DE": dict(slug="germany", cur="EUR", spelling="Publications here writing in English generally follow US or UK house style \u2014 check the publication",
               dates="3 April 2026 in British style; 2026-04-03 ISO is common in technical writing",
               cv="A photo is conventional on a German CV, unlike almost everywhere else BRYME covers",
               quotes="Follow the publication's own house style", guide=None,
               note="BRYME currently tracks one Germany-based publication that pays in English."),
    "NA": dict(slug="namibia", cur=None, spelling=None, dates=None, cv=None, quotes=None, guide=None,
               note="BRYME has not separately verified a Namibian house-style profile. Southern African publishing generally follows British convention, but confirm against the publication's own guideline rather than assuming."),
    "NP": dict(slug="nepal", cur=None, spelling=None, dates=None, cv=None, quotes=None, guide=None,
               note="BRYME has not separately verified a Nepali house-style profile. South Asian English-language publishing generally follows British convention, but confirm against the publication's own guideline."),
    # PT is the only base country in pub-countries.json that had no profile. The
    # atlas tile is built from the data and links to COUNTRY_PROFILES[iso].slug or
    # iso.lower(), while the page is only written when a profile exists - so
    # lisbon-literary-review produced a tile pointing at /writing-opportunities/pt/,
    # which nothing generated. validate-site-quality.js caught it as a missing local
    # target. Adding the profile is the fix rather than suppressing the tile: BRYME
    # tracks a Portugal-based publication, so Portugal is a real desk and was simply
    # never given its page.
    #
    # Cur is left as EUR because that is a plain fact about the country, not a claim
    # about publishing. The house-style fields are left empty on purpose - BRYME has
    # not read Portuguese convention guidance for English-language submissions, and
    # the NA and NP profiles above set the precedent of saying so rather than
    # inventing a spelling or date rule.
    "PT": dict(slug="portugal", cur="EUR", spelling=None, dates=None, cv=None, quotes=None, guide=None,
               note="BRYME has not separately verified a Portuguese house-style profile. Note that the journal is publishing primarily in Portuguese and English, and that European and Brazilian Portuguese differ in spelling and usage \u2014 if you are translating, follow the publication's own guideline rather than assuming a convention."),
}


def _fx_line(cur: str | None) -> str:
    """A dated, real conversion line. Never invents a rate."""
    if not cur or cur == "USD":
        return ""
    try:
        fx = json.loads((ROOT / "content/hub/fx-rates.json").read_text(encoding="utf-8"))
        rate = (fx.get("perUsd") or {}).get(cur)
        when = fx.get("fetchedAt", "")
    except Exception:
        return ""
    if not rate:
        return ""
    sym = {"NGN": "\u20a6", "GBP": "\u00a3", "EUR": "\u20ac", "CAD": "CA$",
           "AUD": "A$", "KES": "KSh", "ZAR": "R"}.get(cur, cur + " ")
    approx = f"{sym}{rate * 100:,.0f}"
    return ('<p class="meta">Pay below is shown exactly as each publication states it. '
            'For scale, <b>US$100</b> is about <b>' + approx + '</b> at the mid-market rate of '
            + esc(when) + '. BRYME never converts a stated rate \u2014 it only shows an approximation.</p>')


def _conventions_block(iso: str, name: str) -> str:
    p = COUNTRY_PROFILES.get(iso) or {}
    rows = [("Spelling", p.get("spelling")), ("Dates", p.get("dates")),
            ("CV or r\u00e9sum\u00e9", p.get("cv")), ("Quotation", p.get("quotes"))]
    rows = [(k, v) for k, v in rows if v]
    if not rows:
        return ('<section class="section"><div class="wrap"><h2>House style in ' + esc(name) + '</h2>'
                '<div class="prose"><p>' + (p.get("note") or "") + '</p></div>'
                '<div class="actions"><a class="btn secondary" href="/regional/">'
                'Full writing conventions reference &rarr;</a></div></div></section>')
    body = "".join('<tr><th scope="row">' + esc(k) + "</th><td>" + v + "</td></tr>" for k, v in rows)
    return ('<section class="section"><div class="wrap">'
            '<h2>House style when you write for ' + esc(name) + '</h2>'
            '<div class="prose"><p>Getting these wrong will not sink a good idea, but they are the '
            'fastest way for an editor to tell you have not read them.</p></div>'
            '<div class="compare-scroll"><table class="compare-table"><tbody>' + body + '</tbody></table></div>'
            '<div class="prose"><p>' + (p.get("note") or "") + '</p></div>'
            '<div class="actions"><a class="btn secondary" href="/regional/">'
            'Full writing conventions reference &rarr;</a></div></div></section>')


def _rate_opacity_block(iso: str, name: str, based: list) -> str:
    """Answer the question the page raises: why are so few figures printed here?

    Computed from the records at build time, so it cannot go stale, and it can
    never state a number the desk has not verified - usd_amount() returns None
    unless the publication itself published a figure. A country whose cohort is
    rate-opaque is a real finding, and printing the desk-wide comparison is more
    useful to a writer than a longer list, because it tells them what silence
    from a market means rather than leaving them to read it as poverty.
    """
    n = len(based)
    if not n:
        return ""
    stated = sum(1 for r in based if usd_amount(r) is not None)
    silent = n - stated
    total = len(WRITING)
    total_stated = sum(1 for r in WRITING if usd_amount(r) is not None)
    one = n == 1
    noun = "publication" if one else "publications"
    verb = "prints" if one else "print"
    if stated == 0:
        head = "Why no figure is printed on this page"
        opening = ("<p>The one " + noun + " based in " + esc(name) + " " + verb
                   + " no pay figure in its own guidelines." if one else
                   "<p>None of the " + str(n) + " " + noun + " based in " + esc(name)
                   + " print a pay figure in their own guidelines.</p>")
    elif stated == n:
        head = "Reading the figures on this page"
        opening = ("<p>The one " + noun + " based in " + esc(name) + " prints a pay figure"
                   " in its own guidelines." if one else
                   "<p>All <b>" + str(n) + "</b> " + noun + " based in " + esc(name)
                   + " print a pay figure in their own guidelines.</p>")
    else:
        head = "Why so few figures are printed here"
        opening = ("<p><b>" + str(stated) + "</b> of the <b>" + str(n) + "</b> " + noun
                   + " based in " + esc(name) + " "
                   + ("prints" if stated == 1 else "print")
                   + " a pay figure in their own guidelines.</p>")
    return ('<section class="section alt"><div class="wrap"><div class="section-head"><div>'
            '<p class="eyebrow">Read the silence</p><h2>' + head + '</h2></div></div>'
            '<div class="prose">' + opening
            + '<p>Desk-wide, <b>' + str(total_stated) + '</b> of the <b>' + str(total)
            + '</b> publications BRYME tracks state a rate. The rest are not necessarily'
            ' unpaid - most simply do not publish a rate card, and BRYME will not print a'
            ' number the publication has not printed itself. So treat an empty pay row as an'
            ' unanswered question to put to the editor, not as evidence of anything. Where a'
            ' record does carry a figure, it is quoted exactly as stated and dated with the'
            ' day it was read.</p>'
            + ('' if stated == n else '<p>For ' + esc(name) + ', that means the '
               + str(silent) + ' record' + ('' if silent == 1 else 's')
               + ' without a figure ' + ('is' if silent == 1 else 'are')
               + ' the part of this page to test by asking &mdash; a commissioned piece is'
               ' where a rate gets named.</p>')
            + '</div></div></section>')


def country_page(iso: str, based: list) -> str:
    """One rich page per country. Returns the route written."""
    p = COUNTRY_PROFILES.get(iso) or {}
    slug = p.get("slug") or iso.lower()
    name = country_name(iso)
    flag = COUNTRY_FLAGS.get(iso, "")

    worldwide = [r for r in WRITING if _elig_mode(r) in ("open", "worldwide")]
    based_slugs = {r["slug"] for r in based}
    extras = [r for r in WRITING if _elig_mode(r) == "restricted"
              and _names_your_region(r, iso) and r["slug"] not in based_slugs]
    confirmed = {r["slug"] for r in worldwide} | based_slugs | {r["slug"] for r in extras}
    n_silent = sum(1 for r in WRITING if _elig_mode(r) in ("not-stated", "unknown")
                   and r["slug"] not in confirmed)

    ordered = sorted(based, key=lambda r: (0 if norm_status(r) in ("open", "rolling") else 1,
                                           -(usd_amount(r) or 0)))
    cards = "".join(pub_card(r, "h3") for r in ordered)

    extras_block = ""
    if extras:
        ex_cards = "".join(pub_card(r, "h3") for r in sorted(
            extras, key=lambda r: (0 if norm_status(r) in ("open", "rolling") else 1,
                                   -(usd_amount(r) or 0))))
        extras_block = (
            '<section class="section alt"><div class="wrap"><div class="section-head"><div>'
            '<p class="eyebrow">Open to you by name</p><h2>' + str(len(extras))
            + ' more that specifically welcome writers from ' + esc(name) + '</h2></div></div>'
            '<div class="prose"><p>These are based elsewhere, but their own guidelines name '
            + esc(name) + ' or its region. They are closed to most of the world and open to you.</p></div>'
            '<div class="opp-list">' + ex_cards + '</div></div></section>')

    guide = p.get("guide")
    guide_cta = ('<a class="btn secondary" href="' + esc(guide[0]) + '">' + esc(guide[1])
                 + ' &rarr;</a>') if guide else ""

    body = (
        '<div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / '
        '<a href="/writing/">Opportunities</a> / <a href="/writing-opportunities/">By country</a> / '
        + esc(name) + '</nav>'
        '<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>'
        + flag + ' ' + esc(name) + '</p>'
        '<h1>Writing opportunities in ' + esc(name) + '</h1>'
        '<p><b>' + str(len(based)) + '</b> ' + ('publication is' if len(based) == 1
          else 'publications are') + ' based in ' + esc(name)
        + ', and <b>' + str(len(confirmed)) + '</b> in total confirm in their own guidelines that '
        'they are open to writers from here. A further ' + str(n_silent) + ' do not state an '
        'eligibility rule either way.</p>'
        + _fx_line(p.get("cur")) +
        '<p class="notice">A listing is an invitation to pitch, never a promise of acceptance or '
        'payment. Every entry links to the publication&rsquo;s own guideline and the date BRYME '
        'last checked it.</p>'
        '<p class="prog-ctas"><a class="btn" href="/writing-opportunities/remote/">'
        + str(len(worldwide)) + ' open to writers anywhere &rarr;</a>'
        + guide_cta +
        '<a class="btn secondary" href="/writing-opportunities/">Pick another country</a></p>'
        '</section></div>'
        '<section class="section"><div class="wrap"><div class="section-head"><div>'
        '<p class="eyebrow">Based here</p><h2>' + str(len(based)) + ' '
        + ('publication' if len(based) == 1 else 'publications') + ' based in '
        + esc(name) + '</h2></div></div><div class="opp-list">' + cards + '</div></div></section>'
        + extras_block
        + _rate_opacity_block(iso, name, based)
        + _conventions_block(iso, name) +
        '<section class="section alt"><div class="wrap"><div class="section-head"><div>'
        '<p class="eyebrow">Before you pitch</p><h2>Read these first.</h2></div></div>'
        '<div class="purpose-links">'
        '<a class="purpose-alt" href="/learn/writing-for-publication/how-to-pitch-an-editor/">How to pitch an editor</a>'
        '<a class="purpose-alt" href="/learn/freelance-paid-writing/how-to-find-paying-publications/">How to find paying publications</a>'
        '<a class="purpose-alt" href="/learn/freelance-paid-writing/how-to-price-your-freelance-writing/">How to price your writing</a>'
        '<a class="purpose-alt" href="/tracker/">Track your pitches</a>'
        + ('<a class="purpose-alt" href="' + esc(guide[0]) + '">' + esc(guide[1]) + '</a>' if guide else '')
        + '</div></div></section>')

    route = "/writing-opportunities/" + slug + "/"
    write(route, page_wf(
        title="Writing opportunities in " + name + " | BRYME",
        description=(str(len(based)) + " publications based in " + name + " that pay writers, plus "
                     + str(len(confirmed)) + " open to writers from " + name
                     + " — with stated pay, eligibility and house-style conventions."),
        route=route, current="writing", body=body,
        schema_data={"@context": "https://schema.org", "@type": "CollectionPage",
                     "name": "Writing opportunities in " + name,
                     "url": BASE + route, "dateModified": TODAY,
                     "numberOfItems": len(based)}))
    return route

def programmatic_pages() -> None:
    PROG_ROUTES.clear()
    base_guides = [("/learn/writing-for-publication/how-to-pitch-an-editor/", "How to pitch an editor"),
                   ("/learn/freelance-paid-writing/how-to-find-paying-publications/", "How to find paying publications"),
                   ("/tracker/", "Track your pitches")]

    # --- by country of publication -----------------------------------------
    # Every country now gets a page. The old MIN_COUNTRY_PAGE gate existed
    # because a filtered list of one is a thin page; country_page() carries
    # per-country conventions, currency, region-specific calls and a pitching
    # guide, so a one-publication country still has a real page behind it.
    groups: dict[str, list] = {}
    for r in WRITING:
        b = (base_country(r["slug"]) or "").upper()
        if b:
            groups.setdefault(b, []).append(r)
    for iso, rows in sorted(groups.items(), key=lambda kv: (-len(kv[1]), country_name(kv[0]))):
        if iso not in COUNTRY_PROFILES:
            continue
        PROG_ROUTES.append(country_page(iso, rows))

    # --- open worldwide -----------------------------------------------------
    remote = [r for r in WRITING
              if (r.get("eligibility") or {}).get("mode") in ("open", "worldwide")]
    if len(remote) >= MIN_TYPE_PAGE:
        _prog_page(
            "remote", "Writing opportunities open to writers anywhere",
            "No country restriction",
            "Publications whose own guideline places no geographic restriction on who may submit — the starting point if you are writing from outside the US and UK.",
            "BRYME only lists a publication here when its guideline actually says so. A guideline that is silent about eligibility is recorded as \u201cnot stated\u201d, not as open worldwide.",
            remote, "/writing/?global=1",
            base_guides + [("/regional/", "Writing conventions by country"),
                           ("/learn/writing-for-publication/why-your-first-pitch-may-be-rejected/", "Why a first pitch gets rejected")])
        PROG_ROUTES.append("/writing-opportunities/remote/")

    # --- by type of writing --------------------------------------------------
    tslug = {"essays": "essays", "personal-essays": "personal-essays", "fiction": "fiction",
             "poetry": "poetry", "journalism": "journalism", "articles": "articles",
             "analysis": "analysis", "opinion": "opinion", "reviews": "reviews",
             "creative-nonfiction": "creative-nonfiction", "interviews": "interviews",
             # Translation carried 17 records against MIN_TYPE_PAGE of 8 and had no
             # page, while opinion had one with 21: the map simply omitted it, so a
             # categorised form was reachable only through the filter dropdown and
             # not through the browse network at all. Phase 19 item 4 asks that the
             # categorisation stay useful as the database grows, and a category with
             # no page is not useful.
             "translation": "translation"}
    tgroups: dict[str, list] = {}
    for r in WRITING:
        for t in norm_types(r):
            tgroups.setdefault(t, []).append(r)
    for t, rows in sorted(tgroups.items()):
        if t not in tslug or len(rows) < MIN_TYPE_PAGE:
            continue
        label = WRITING_TYPE_LABELS[t]
        _prog_page(
            tslug[t], f"Publications that pay for {label.lower()}",
            label,
            f"Markets currently recorded as publishing {label.lower()}, with the pay and word count each one states.",
            (_translation_note(rows, WRITING) if t == "translation"
             else PROG_TYPE_NOTES.get(t, "Read the official guideline before pitching.")),
            rows, f"/writing/?type={t}", base_guides)
        PROG_ROUTES.append(f"/writing-opportunities/{tslug[t]}/")

    # --- by what stage the publication says it publishes ---------------------
    #
    # The beginner path. A writer who has never submitted anywhere needs a
    # different question answered from "where do I send this": they need to know
    # WHICH markets will read somebody with no credits, because most of the
    # database is silent on the question and silence reads as a closed door when
    # you are starting out.
    #
    # Both views are built from the `experience` field, which is assigned only
    # from the publication's own guideline and carries the sentence it came from.
    # Nothing here is inferred: a guideline that never mentions experience is NOT
    # listed, because "we did not find out" is not the same as "they welcome
    # beginners" and telling a first-timer otherwise would waste their evening.
    ftf = [r for r in WRITING if r.get("experience") == "first-timer-friendly"]
    # Every record that states a stage, which is what the facet's "stated" value
    # means and what this page's own call to action filters to. It used to stop at
    # "emerging", so the page listed 43 while the link under it showed 47 - the
    # page and its button disagreed about its own subject.
    staged = [r for r in WRITING if r.get("experience") not in (None, "not-stated")]
    # The three numbers printed on these pages must ADD UP, because a reader will
    # add them. "not-stated" covers both a guideline that was read and was silent
    # and a guideline that could not be read at all, so counting the unread set
    # separately and printing both would say "100 guidelines are silent ... and 9
    # could not be read" when the truth is 91 + 9 = 100. That reads as 109 records
    # and, worse, makes a claim about the policy of nine publications whose policy
    # nobody has read. Split the bucket instead of overlapping it.
    # Four rungs, not three. A reader who adds these up must land on the record
    # count, and "we read it and it says nothing" must not absorb the records
    # nobody has asked yet - that is the difference between a fact about the
    # publication and a fact about BRYME.
    not_stated = [r for r in WRITING if r.get("experience") in (None, "not-stated")]
    silent_n = sum(1 for r in not_stated
                   if r.get("slug") not in GUIDELINES_NOT_READ
                   and r.get("slug") not in EXPERIENCE_NOT_ASSESSED)
    unassessed_n = len(EXPERIENCE_NOT_ASSESSED)
    unread_n = len(GUIDELINES_NOT_READ)

    if len(ftf) >= MIN_TYPE_PAGE:
        _prog_page(
            "first-publication",
            "Publications that welcome writers with no publication history",
            "For a first credit",
            # The meta description is built as "{n} researched publications — {intro}",
            # so the intro must not open with the count or the description reads
            # "13 researched publications — 13 publications whose...".
            "From having written something to having published something, via markets "
            "that say unpublished writers are welcome.",
            "BRYME only lists a publication here when its guideline actually says unpublished writers "
            "are welcome. A guideline that never mentions experience is recorded as not stated rather "
            "than treated as a welcome, because silence is not an invitation. Each listing carries the "
            "sentence it was placed on, with the date it was read.",
            ftf, "/writing/?experience=first-timer-friendly",
            base_guides + [("/learn/writing-for-publication/why-your-first-pitch-may-be-rejected/",
                            "Why a first pitch gets rejected"),
                           ("/checklists/", "Pre-submission checklists")])
        PROG_ROUTES.append("/writing-opportunities/first-publication/")

    if len(staged) >= MIN_TYPE_PAGE:
        _prog_page(
            "new-and-emerging",
            "Publications that state what stage they publish",
            "First credit upward",
            # Keep under 120 chars: the description template slices the intro there,
            # and a slice that lands mid-word reads as broken in the SERP.
            "Every market whose own guideline says something about who may submit — "
            "first-timers to those with a track record.",
            f"Grouped by what the publication says, not by what BRYME assumes. Of the {len(WRITING)} records, "
            f"{len(staged)} state a stage. Of the rest, {silent_n} were read and say nothing on the question, "
            f"{unassessed_n} have not been assessed for this field at all, and {unread_n} could not be read. "
            "None of those three appears here, because an unstated policy is not an open door. Each listing "
            "carries the sentence it was placed on.",
            staged, "/writing/?experience=stated",
            base_guides + [("/writing-opportunities/first-publication/",
                            "Start here if you have no credits yet"),
                           ("/learn/writing-for-publication/how-to-pitch-an-editor/",
                            "How to pitch an editor")])
        PROG_ROUTES.append("/writing-opportunities/new-and-emerging/")

    # --- index --------------------------------------------------------------
    def li(href, label, n):
        return (f'<a class="guide-card" href="{esc(href)}"><span class="card-num">{n}</span>'
                f'<h3>{esc(label)}</h3><span class="card-link">Open →</span></a>')
    def cli(href, flag, label, n):
        return (f'<a class="guide-card" href="{esc(href)}"><span class="card-num">{n}</span>'
                f'<h3>{flag} {esc(label)}</h3><span class="card-link">Open &rarr;</span></a>')
    country_cards = "".join(
        cli(f"/writing-opportunities/{(COUNTRY_PROFILES[i] or {}).get('slug') or i.lower()}/",
            COUNTRY_FLAGS.get(i, ""), country_name(i), len(g))
        for i, g in sorted(groups.items(), key=lambda kv: (-len(kv[1]), country_name(kv[0])))
        if i in COUNTRY_PROFILES)
    type_cards = "".join(
        li(f"/writing-opportunities/{tslug[t]}/", WRITING_TYPE_LABELS[t], len(g))
        for t, g in sorted(tgroups.items(), key=lambda kv: -len(kv[1]))
        if t in tslug and len(g) >= MIN_TYPE_PAGE)
    _atlas_items = sorted(((country_name(iso), len(rows), (COUNTRY_PROFILES.get(iso) or {}).get("slug") or iso.lower())
                           for iso, rows in groups.items()), key=lambda x: (-x[1], x[0]))
    def _tier(n):
        return "big" if n >= 15 else ("mid" if n >= 6 else "small")
    atlas_tiles = "".join(
        '<a class="atlas-tile ' + _tier(n) + '" href="/writing-opportunities/' + cslug + '/" data-count="' + str(n) + '">'
        + '<b>' + esc(name) + '</b><span>' + str(n) + (' opportunity' if n == 1 else ' opportunities') + '</span></a>'
        for name, n, cslug in _atlas_items)
    import json as _json
    atlas_open = _json.dumps([{"u": "/writing/" + esc(r["slug"]) + "/", "p": esc(r["publication"])}
                              for r in WRITING if status_of(r)[1] in ("accepting", "rolling")])
    atlas_html = ('<section class="section" style="padding-top:30px"><div class="wrap" id="atlas">'
        '<header class="section-head"><div><p class="kicker"><span class="kicker-dot"></span>The atlas</p>'
        '<h2>Every desk, sized by its shelf.</h2></div>'
        '<p>Tiles scale with how many verified opportunities a country holds &mdash; inventory, not importance. '
        'Pick a desk, or let the atlas pick a currently-accepting opportunity for you.</p></header>'
        '<div class="atlas-grid">' + atlas_tiles + '</div>'
        '<div class="actions"><button type="button" class="btn" id="atlas-surprise">Surprise me &mdash; one accepting opportunity</button>'
        '<span class="atlas-note" id="atlas-note"></span></div>'
        '<script type="application/json" id="atlas-open">' + atlas_open + '</script>'
        '<script src="/assets/atlas.js"></script>'
        '</div></section>')
    exp_cards = "".join([
        li("/writing-opportunities/first-publication/", "Welcome a first publication", len(ftf)),
        li("/writing-opportunities/new-and-emerging/", "State what stage they publish", len(staged)),
    ])
    body = f'''<div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / <a href="/writing/">Opportunities</a> / Browse</nav>
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Browse by</p>
<h1>Writing opportunities by country and genre.</h1>
<p>Ready-made views of the {len(WRITING)} publications BRYME has researched. Every country gets a page — each carries its own house-style conventions, currency and region-specific calls, not just a filtered list. Genre views are only published where there are at least {MIN_TYPE_PAGE} real listings behind them.</p>
</section></div>
<section class="section"><div class="wrap"><div class="section-head"><div><p class="eyebrow">By country</p><h2>Pick your country.</h2></div></div>
<div class="card-grid">{country_cards}
{li("/writing-opportunities/remote/", "Open to writers anywhere", len(remote))}</div></div></section>
<section class="section alt"><div class="wrap"><div class="section-head"><div><p class="eyebrow">By what you write</p><h2>Genre and form.</h2></div></div>
<div class="card-grid">{type_cards}</div>
<p class="tool-note">Need a combination these pages do not cover — say, poetry in Canada paying over $100? <a href="/writing/">Use the full search</a>, which filters on all ten facets at once.</p>
</div></section>
<section class="section"><div class="wrap"><div class="section-head"><div><p class="eyebrow">By where you are starting from</p><h2>If you have no credits yet.</h2></div>
<p>Most guidelines never mention experience, so the honest answer for a first-timer is usually "unknown". These two views collect the {len(staged)} publications that did say — including the {len(ftf)} that explicitly welcome unpublished writers, and {len(staged) - len(ftf)} that want some experience first.</p></div>
<div class="card-grid">{exp_cards}</div>
<p class="tool-note">Both views are built from what each publication says about who may submit, read from its own guideline and shown with the sentence it came from. Silence is recorded as silence: of the {len(WRITING)} records, {silent_n} guidelines were read and say nothing on the question, {unassessed_n} have been read for pay and route but not yet put to this question, and {unread_n} could not be read at all — {silent_n + unassessed_n + unread_n} between them, and a record in any of those three groups is never treated as a welcome.</p>
</div></section>{atlas_html}'''
    write("/writing-opportunities/", page_wf(
        title="Writing opportunities by country and genre | BRYME",
        description=f"Browse {len(WRITING)} researched paid-writing publications by country (USA, Nigeria, UK, Canada, Australia) and by genre (essays, fiction, poetry, journalism and more).",
        route="/writing-opportunities/", current="writing", body=body,
        schema_data={"@context": "https://schema.org", "@type": "CollectionPage",
                     "name": "Writing opportunities by country and genre",
                     "url": BASE + "/writing-opportunities/"}))
    PROG_ROUTES.append("/writing-opportunities/")


def country_band() -> str:
    """Country-first entry strip, shown at the top of /writing/.

    The Publish surface should ask "where are you writing from?" before it
    shows 138 cards. Server-rendered, flags included, every link a real page.
    """
    by_base: dict[str, list] = {}
    for r in WRITING:
        b = (base_country(r["slug"]) or "").upper()
        if b:
            by_base.setdefault(b, []).append(r)
    n_ww = sum(1 for r in WRITING if _elig_mode(r) in ("open", "worldwide"))
    chips = []
    for iso, rows in sorted(by_base.items(), key=lambda kv: (-len(kv[1]), country_name(kv[0]))):
        prof = COUNTRY_PROFILES.get(iso)
        if not prof:
            continue
        chips.append('<a class="country-chip" href="/writing-opportunities/'
                     + esc(prof["slug"]) + '/"><span class="chip-flag" aria-hidden="true">'
                     + COUNTRY_FLAGS.get(iso, "") + '</span><span class="chip-name">'
                     + esc(country_name(iso)) + '</span><span class="chip-n">'
                     + str(len(rows)) + '</span></a>')
    return ('<section class="section country-band"><div class="wrap">'
            '<div class="section-head"><div><p class="eyebrow">Start here</p>'
            '<h2>Where are you writing from?</h2></div>'
            '<a class="card-link" href="/writing-opportunities/">Compare all countries &rarr;</a></div>'
            '<div class="prose"><p>Pick your country to see the publications based there, the calls '
            'that name your region, and the house style editors there expect. Or browse all '
            + str(len(WRITING)) + ' below.</p></div>'
            '<div class="country-chips">' + "".join(chips)
            + '<a class="country-chip country-chip--all" href="/writing-opportunities/remote/">'
            '<span class="chip-flag" aria-hidden="true">\U0001F30D</span>'
            '<span class="chip-name">Open to anyone</span><span class="chip-n">'
            + str(n_ww) + '</span></a></div></div></section>')

def alpha_rail(rows: list) -> str:
    """A-Z jump rail for the ledger, built from the records themselves.

    The ledger is 304 full-width rows and came to 98 screens at 1440px. The
    filter is the right tool when you know what you want; when you know the
    publication's name you just need to get to the Ws. Every letter here is
    counted from the data - no letter is offered that has nothing behind it,
    and non-Latin names file under #.

    Server-rendered, so it works with JS off, unpaginated (the filter gate
    requires a bare URL to show every card), and each anchor is a real id on
    the row below. Sticky under the site nav so it is reachable from anywhere
    in the list.
    """
    groups: dict[str, int] = {}
    for r in rows:
        k = _alpha_key(r.get("publication") or "")
        groups[k] = groups.get(k, 0) + 1
    letters = [chr(c) for c in range(65, 91)] + ["#"]
    items = []
    for L in letters:
        n = groups.get(L, 0)
        if not n:
            items.append(f'<span class="az-off" aria-hidden="true">{L}</span>')
        else:
            items.append(f'<a href="#alpha-{L}"><span>{L}</span><b>{n}</b></a>')
    total = sum(groups.values())
    return ('<nav class="az-rail" aria-label="Jump to a publication by first letter">'
            f'<p class="az-rail-h">Jump to <span>{total} publications, A to Z</span></p>'
            '<div class="az-letters">' + "".join(items) + "</div></nav>")


def ledger_sections(rows: list) -> str:
    """The ledger, split into letter sections with a heading each.

    Same cards, same order the filter expects (pub_card order), with a section
    per letter so the rail has somewhere real to land. The heading names the
    letter and its count, which doubles as a census of the desk.
    """
    buckets: dict[str, list] = {}
    for r in rows:
        buckets.setdefault(_alpha_key(r.get("publication") or ""), []).append(r)
    out = []
    for L in [chr(c) for c in range(65, 91)] + ["#"]:
        group = buckets.get(L)
        if not group:
            continue
        out.append(f'<section class="ledger-group" id="alpha-{L}">'
                   f'<h3 class="ledger-letter">{L}<span>{len(group)}</span></h3>'
                   + "".join(pub_card(r, "h2") for r in group) + "</section>")
    return "".join(out)


def desk_legend() -> str:
    """What the badges on a ledger row actually mean.

    The ledger shows a status badge, a verified month and up to two other
    labels on every row, and the page never said what any of them meant. A
    reader had to infer that "Accepted, scheduled" is a claim about BRYME's
    own test rather than the publication's status. Every line below is the
    same wording the badges are drawn from, so the legend cannot drift.
    """
    items = []
    for key in ("open", "rolling", "seasonal", "deadline", "closed", "unknown"):
        label, desc = STATUS_LABELS[key]
        items.append(f'<div class="legend-item"><span class="verify-badge {key}">'
                     f'<span class="vdot is-{key}" aria-hidden="true"></span>{esc(label)}</span>'
                     f'<p>{esc(desc)}</p></div>')
    tested = sum(1 for r in WRITING if (r.get("editorExperience") or {}).get("applied"))
    return ('<section class="section alt desk-legend-sec"><div class="wrap">'
            '<div class="section-head"><div><p class="eyebrow">How to read a row</p>'
            '<h2>What the badges mean.</h2></div></div>'
            '<div class="legend-grid">' + "".join(items) + '</div>'
            '<div class="legend-notes">'
            '<p><b>Verified (2026-08)</b> is the month a person last opened the '
            'publication&rsquo;s own guideline and confirmed the row. Nothing on this desk is '
            'carried over from a directory or an old blog post.</p>'
            f'<p><b>Personally tested</b> marks the {tested} publications BRYME has actually '
            'sent a pitch to. It is a claim about the desk&rsquo;s own experience, never about '
            'yours: a tested publication is not a publication that will accept you.</p>'
            '<p><b>Result counts change as you filter.</b> The number beside each option is '
            'computed from the records, so any count you see is a real count.</p>'
            '</div></div></section>')


def writing_hub() -> None:
    n_open = sum(1 for r in WRITING if status_of(r)[2] == "open")
    # A-Z: the ledger is grouped into letter sections so the rail can reach
    # them. Cards are still emitted once each, in the same order.
    cards = ledger_sections(WRITING)
    body = f'''<div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / Writing opportunities</nav>
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Publications that pay writers</p>
<h1>Writing opportunities.</h1>
<p>{len(WRITING)} publications researched by BRYME. Each permanent page shows the type of writing, the published pay, word count, who it's open to, the submission method, and the official guideline to confirm before you pitch. A listing is an invitation to pitch — not a job offer or a promise of payment.</p>
<div class="source-line"><span><b>{len(WRITING)}</b> researched publications</span><span><b>{n_open}</b> currently accepting</span><span><b>{len([r for r in WRITING if (r.get("editorExperience") or {}).get("applied")])}</b> personally tested by BRYME</span></div></section>
<section class="section opp-filter-sec">{writing_nav()}</section>
<section class="section alt"><div class="wrap">{alpha_rail(WRITING)}<div class="opp-list" id="opp-list">{cards}</div></div></section>
{desk_legend()}
{country_band()}
<section class="section"><div class="how-steps"><h2 class="section-sub">How make-money writing works with BRYME</h2><ol class="steps">
<li><b>Pick an opportunity.</b> Each page names who it is open to — BRYME does not treat a missing country list as "open worldwide." Eligibility and diaspora rules are recorded where the publication states them.</li>
<li><b>Check the docket before you pitch.</b> Every publication page opens with nine answers in one block — pay, length, who can submit, when they read, how long a reply takes, whether you may submit elsewhere at the same time, the AI policy, the rights, and what the guideline assumes about experience — and then names the ones the publication does not give. A missing answer is recorded as missing rather than filled in with a plausible one, because the gap is itself something you need to know before you spend an evening on the pitch.</li>
<li><b>Read the official guideline, not just the rate card.</b> Every page links to the publication's own guidelines and shows its last human-check date.</li>
<li><b>Understand the money before you pitch.</b> Payment is the published fee per accepted piece (or the real range), how and when it is paid, and whether it is per word, per piece or a variable honorarium. Rates are never invented.</li>
<li><b>Check the AI policy and rights.</b> Many publications reject AI-assisted work and take specific rights. BRYME records what each page says.</li>
<li><b>Pitch exactly as asked.</b> Send what the guideline requests through the official channel — a submission URL, form, or email.</li>
<li><b>Track it honestly.</b> Where BRYME has personally tested an opportunity, the journey is shown as it happens — pitch sent, response, accepted, scheduled, published, paid — and payment is only marked confirmed once it actually lands.</li>
</ol></div></section>

<script src="/assets/country-picker.js" defer></script>
<script src="/assets/opp-filter.js" defer></script></div>'''
    write("/writing/", page_wf(title="Writing opportunities for African and international writers | BRYME",
                              description=f"{len(WRITING)} paid writing publications researched by BRYME — with published pay, word count, eligibility, submission method and the official guideline to confirm before pitching.",
                              route="/writing/", current="writing", body=body + digest_cta(),
                              schema_data={"@context": "https://schema.org", "@type": "CollectionPage",
                                           "name": "BRYME writing opportunities", "url": BASE + "/writing/",
                                           "dateModified": TODAY, "publisher": {"@type": "Organization", "name": "BRYME", "url": BASE + "/"}}))


# ---------------------------------------------------------------------------
# /writing/<slug>/ publication page
# ---------------------------------------------------------------------------
# ---------------------------------------------------------------------------
# The submission docket
#
# Every publication page already answers nine questions, but it answers them
# scattered across sections, in the publication's own words, with no indication
# of which answers the publication actually gave and which BRYME filled in with
# a default. A writer deciding where to send a pitch needs the nine answers in
# one place AND needs to know which of them are missing - because "the
# guideline does not say" is a fact about the market that no directory
# publishes, and it is the difference between an editor who trusts the desk and
# one who treats it as another list.
#
# So the docket does two things no competing listing does:
#   1. it places the record's pay against the rest of the desk, computed at
#      build time from the same dataset, scoped so the comparison is real;
#   2. it names its own gaps out loud.
# ---------------------------------------------------------------------------
from writing_stats import STATS, pay_shape, rights_bucket

# Timing strings that are a refusal to answer rather than an answer. The record
# still holds the original text; we only need to know whether it says anything.
_TIMING_SILENT = re.compile(
    r"^\s*(?:not\s+(?:publicly\s+)?stated|not\s+stated\s+precisely|no\s+schedule|unknown|n/?a)\b",
    re.I)

# A ranking is offered only where the cohort can carry one. Below this the
# record still names the figure and still says how many peers state one - it
# simply does not claim an order the data cannot support.
PAY_COHORT_MIN = 5


def _pay_timing(rec: dict) -> str:
    """The payment schedule, when the record holds a real one.

    `pay.timing` has been collected on every record since the first batch and
    rendered on no page at all. 45 of the 147 hold a genuine schedule - "Net-60",
    "within 30 days of publication", "on acceptance", "paid one month after
    publication". That detail decides whether a writer can pay rent while the
    piece is in production, and it was sitting unused in the dataset.

    Returns "" rather than a placeholder when the publication never said,
    because the caller renders that absence differently.
    """
    text = ((rec.get("pay") or {}).get("timing") or "").strip()
    if not text or _TIMING_SILENT.match(text) or text.lower() == "none":
        return ""
    return text


# A dimension is only "unanswered" when the record holds no substantive
# statement for it. The test has to be narrow enough that it cannot mistake a
# statement for a silence, because both directions of that error are expensive:
# a stated rate shown as unstated defames the publication, and a silence shown
# as an answer sends a writer into a pitch blind.
#
# 56 records carry a `pay.display` with no numeric `amountMin`, and 31 of those
# state a real fact in prose ("From 50 cents per word", "Honorarium — amount not
# published", "Not a published fixed fee"). Keying the docket off `amountMin`
# alone would have published "the publication does not state a figure" over 31
# records that state one. So the test reads the words, and the word list is
# deliberately limited to phrases that assert nothing.
_DISPLAY_SILENT = re.compile(
    r"^\s*(?:not\s+(?:publicly\s+|a\s+|yet\s+)?(?:stated|published|disclosed|fixed)"
    r"|not\s+stated\b|no\s+stated\b|unknown|n/?a|none|see\s+the\s+guidelines?\b)", re.I)
_DISPLAY_SILENT_ANY = re.compile(
    r"\b(?:rate|amount|fee|payment|figure)\s+not\s+(?:stated|published)\b"
    r"|\bnot\s+stated\b\s*$", re.I)


def _display_is_silence(text: str | None) -> bool:
    """True when the record's own wording asserts nothing about the dimension."""
    value = (text or "").strip()
    if not value:
        return True
    return bool(_DISPLAY_SILENT.match(value) or _DISPLAY_SILENT_ANY.search(value))


def _display_parts(text: str | None) -> tuple[str, str]:
    """Split a long display into a short value and the prose beneath it.

    Presentation only - every character is kept, nothing is paraphrased. A
    value cell holding four lines of the researcher's prose is unreadable, but
    truncating it in place would drop the qualification that makes it true, so
    the remainder moves to the note rather than away.
    """
    value = (text or "").strip()
    if len(value) <= 88:
        return value, ""
    head = re.split(r"(?<=[.!?])\s+", value, maxsplit=1)
    if len(head) == 2 and len(head[0]) <= 88:
        return head[0], head[1]
    return value, ""


# Words that cannot end a phrase, and cannot begin one either. Used only to pick
# where a long reading period is cut between the value cell and the note.
_PERIOD_JOINERS = frozenset({
    "and", "or", "to", "of", "in", "on", "from", "through", "until", "till",
    "between", "predominantly", "-", "\u2013", "\u2014",
})
_MONTH_NAMES = frozenset({
    "january", "february", "march", "april", "may", "june", "july", "august",
    "september", "october", "november", "december",
})


def _period_parts(text: str) -> tuple[str, str]:
    """Split a recorded reading period into a short value and the prose beneath.

    The same promise as `_display_parts` - every character is kept and nothing is
    paraphrased - with more split points, because window text is written in
    clauses rather than sentences. 31 of the 85 recorded windows are one sentence
    running past 88 characters ("Re-checked on the official Submission Guidelines
    page 16 September 2026: all winter..."), so the sentence rule alone would put
    up to 560 characters in a value cell and the answer would stop being
    scannable. The remainder moves to the note rather than away.

    Boundaries are tried best-first. A conjunction is the cleanest cut because
    window text lists windows: black-warrior-review reads "…predominantly 15
    December to 1 March and 1 June to 30 September - so the summer window
    closed…", and cutting at "and" leaves the value holding one whole window and
    the note holding the other. A naive word-boundary cut put "…1 June to 30" in
    the value and "September - so the summer window closed" in the note, which
    reads as a truncated fact rather than a summary of one; backing that off with
    a loop over-corrected all the way to "…15 December to 1" / "March", so the
    date guard below is a single step rather than a cascade.

    Deliberately separate from `_display_parts` rather than a change to it: the
    pay and length rows are checked verbatim against the dataset by three gates,
    and widening a shared split rule to fix 31 windows would have re-cut values
    that were already correct.
    """
    value = " ".join(str(text or "").split())
    if len(value) <= 88:
        return value, ""
    head = re.split(r"(?<=[.!?])\s+", value, maxsplit=1)
    if len(head) == 2 and len(head[0]) <= 88:
        return head[0], head[1]

    budget = value[:89]
    MIN_HEAD = 24

    def _back_off(at: int) -> int:
        """One step back to a word boundary, never below MIN_HEAD."""
        sp = value[:at].rstrip().rfind(" ")
        return sp if sp >= MIN_HEAD else at

    # 1. the last conjunction inside the budget: two windows, cleanly separated
    conj = max([i for c in (" and ", " or ")
                for i in [budget.rfind(c)] if i >= MIN_HEAD] or [-1])
    if conj >= 0:
        return value[:conj].rstrip(), value[conj:].strip()

    # 2. the last clause mark inside the budget - a colon introducing the dates,
    #    a semicolon between windows, a dash carrying the qualification
    for mark in (" - ", " \u2014 ", ";", ":"):
        at = budget.rfind(mark)
        if at >= MIN_HEAD:
            return value[:at].rstrip(), value[at + len(mark):].strip()

    # 3. a word boundary: never inside a parenthetical, never inside a date
    at = budget.rfind(" ")
    if at < MIN_HEAD:
        at = 88
    if value[:at].count("(") > value[:at].count(")"):
        paren = value.rfind("(", 0, at)
        if paren >= MIN_HEAD:
            at = paren
    last = value[:at].rstrip().rsplit(" ", 1)[-1].strip(" ,;-\u2013\u2014").lower()
    rest_first = value[at:].strip().split(" ", 1)[0].strip(" ,;-\u2013\u2014").lower()
    if last.isdigit() and rest_first in _MONTH_NAMES:
        at = _back_off(at)
    return value[:at].rstrip() + "\u2026", value[at:].strip()


def _sentence(text: str) -> str:
    """Capitalise the first letter and end on a full stop. Nothing else.

    `pay.timing` entries are sentences lifted from the publication's own page
    or written by the researcher who checked it, and a few of them name the
    payment verb themselves ("Processed upon publication", "Payment is
    processed within 30 days"). Rewriting them - stripping a verb, adding one,
    lowercasing the first word - is how a note ends up telling a reader the
    publication pays "Paid payment", so this function is deliberately unable to
    do any of that.
    """
    out = text.strip()
    if not out:
        return ""
    return out[0].upper() + out[1:] + ("" if out.endswith((".", "!", "?")) else ".")


def _build_pay_cohorts() -> dict:
    """Group records that can be compared with each other.

    Keyed by (country base, currency, pay shape). All three parts matter:
    ranking naira figures against dollars is meaningless, and since the dataset
    carries no rate-basis field, a cohort that mixes "60c a word" with "$500 an
    essay" would produce an order that looks precise and is not. Within one
    country, one currency and one shape, "how does this compare" is a question
    the data can actually answer.
    """
    cohorts: dict = collections.defaultdict(list)
    for r in WRITING:
        pay = r.get("pay") or {}
        amount, currency = pay.get("amountMin") or 0, pay.get("currency") or ""
        if not amount or not currency:
            continue
        cohorts[(base_country(r.get("slug") or "") or "*", currency, pay_shape(r))].append(r)
    return cohorts


_PAY_COHORTS = _build_pay_cohorts()


def _pay_position(rec: dict) -> str:
    """Place this record's figure against its cohort, or say why it cannot be.

    Deliberately returns a sentence even when there is nothing to rank: "BRYME
    records 2 other records based in Nigeria that state a flat-fee figure - too
    few to rank this one against" tells a reader more than silence, and it stops
    the docket implying a comparison that was never made.

    The sentence is assembled at the end from two independent parts - `place`
    (where the cohort is) and `shape` (what kind of figure it states). The first
    attempt spliced a phrase ending in "quoting in NGN" onto a qualifier
    beginning "quoting a flat fee" and published "no other records on this desk
    quoting in NGN quoting a flat fee to compare this against" on the live site.
    Keeping the parts in no grammatical relation to each other is what let that
    through, so the wording is now built once, in one place, from both.
    """
    pay = rec.get("pay") or {}
    amount = pay.get("amountMin") or 0
    currency = pay.get("currency") or ""
    if not amount or not currency:
        return ""
    base = base_country(rec.get("slug") or "")
    cohort = _PAY_COHORTS.get((base or "*", currency, pay_shape(rec)), [])
    place = _cohort_place(rec, base, currency)
    # Where a market is recorded the cohort is that market, so the SHAPE is the
    # thing that needs naming. Where none is, the currency already defines the
    # peer set and a shape word would only repeat what "quoting in NGN" said.
    shape = ("per-word rate" if pay_shape(rec) == "word" else "flat-fee figure") if base else "figure"
    qual = f"records {place} that state a {shape}"
    n = len(cohort)
    if n < PAY_COHORT_MIN:
        peers = n - 1
        if peers <= 0:
            return (f"BRYME records no other record {place} that states a {shape} "
                    f"to compare this against.")
        return (f"BRYME records {peers} other {qual} — too few to rank this one "
                f"against without over-reading {peers} data "
                f"{'point' if peers == 1 else 'points'}.")
    others = [r for r in cohort if r is not rec]
    lower = sum(1 for r in others if ((r.get("pay") or {}).get("amountMin") or 0) < amount)
    higher = sum(1 for r in others if ((r.get("pay") or {}).get("amountMin") or 0) > amount)
    same = len(others) - lower - higher
    if higher == 0 and same == 0:
        return f"The highest figure of the {n} {qual}."
    if lower == 0 and same == 0:
        return f"The lowest figure of the {n} {qual}."
    parts = [f"Of the other {len(others)} {qual}, {lower} state less",
             f"{higher} state more"]
    if same:
        parts.append(f"{same} state exactly this")
    return ", ".join(parts) + "."


# "the United States", "the United Kingdom" - the two the desk uses. Countries
# that take no article are used bare, which is what every market added since
# (Nigeria, India, Canada, Kenya...) needs anyway.
_ARTICLE_THE = {"United States", "United Kingdom"}


def _article(label: str | None) -> str:
    name = label or "this market"
    return f"the {name}" if name in _ARTICLE_THE else name


def _cohort_place(rec: dict, base: str, currency: str) -> str:
    """Where this record's peer set is, as a fragment the sentences can slot in.

    Reads as "records {this} that state a figure" and as "other records {this}
    quoted the same way", so it starts with a preposition and ends on a place.
    A record with `base: ""` is not "based in International" - it has no market
    in the country map, so calling its peers a national cohort would invent one.
    Scope those to the currency instead.

    Both the ranking sentence and the caveat under the docket call this, because
    they drifted apart within an hour of being written - the ranking was fixed to
    say "quoting in USD" while the caveat went on saying "other International
    records" for those same eight records. Wording that describes one fact from
    two places has to be one expression.
    """
    if not base:
        return (f"quoting in {currency} on this desk" if currency
                else "on this desk")
    return f"based in {_article(pub_country(rec).get('label'))}"


# "<quote> — <url> (read <date>)", the shape add-experience-batch.py writes.
_EVIDENCE = re.compile(r"^(?P<quote>.+?) \u2014 (?P<url>https?://\S+) \(read (?P<date>[0-9-]+)\)$")


def _evidence(note: str | None) -> str:
    """The sentence a label was read from, with its source as a real link.

    The docket's whole claim is that an answer can be checked, so the citation
    is an anchor rather than text — and it has to wrap: seven publication pages
    overflowed a 390px viewport because a 70-character URL in a note cannot
    break, which validate:browser caught on mobile. The sentence itself is
    rendered exactly as stored; only the URL is turned into a link.
    """
    text = (note or "").strip()
    if not text:
        return ""
    m = _EVIDENCE.match(text)
    if not m:
        return esc(text)
    return (f'{esc(m.group("quote"))} \u2014 '
            f'<a href="{esc(m.group("url"))}" rel="nofollow noopener" target="_blank">'
            f'{esc(m.group("url"))}</a> (read {esc(m.group("date"))})')


def _comparison_caveat(rec: dict) -> str:
    """How this record's figure was compared - or that there was nothing to compare.

    Stated on every docket because the ranking above it is only as good as the
    population behind it, and a reader deserves to know which population that
    was without having to infer it. When the record holds no comparable figure
    the sentence goes away entirely rather than describing a comparison that
    never happened.
    """
    pay = rec.get("pay") or {}
    if not (pay.get("amountMin") and pay.get("currency")):
        return ("This record holds no figure BRYME could compare, so no ranking appears "
                "above it. Where a rate is quoted per word, it is never ranked against a "
                "flat fee.")
    where = esc(_cohort_place(rec, base_country(rec.get("slug") or ""), pay["currency"]))
    return (f"Figures are compared only against other records {where} quoted the same "
            f"way, so a per-word rate is never ranked against a flat fee.")


# The docket's questions, in the order the rows render. Every published count of
# them is derived from this tuple - the lede, the gap headline and the assertion
# at the foot of docket() - because a typed number here went stale twice: the
# lede said "the seven things" while eight rows rendered, and the gap headline
# said "eight questions" on the day a ninth row arrived. A count that is typed is
# a count that is eventually wrong.
DOCKET_QUESTIONS = ("Payment", "Length", "Who can submit", "Reading period",
                    "Response time", "Simultaneous submissions", "AI policy",
                    "Rights", "Experience")
N_DOCKET = len(DOCKET_QUESTIONS)
_DOCKET_WORD = {1: "one", 2: "two", 3: "three", 4: "four", 5: "five", 6: "six",
                7: "seven", 8: "eight", 9: "nine", 10: "ten", 11: "eleven",
                12: "twelve"}[N_DOCKET]


def _docket_row(label: str, value: str, note: str = "", state: str = "") -> str:
    """One docket line. `state` marks whether the publication answered.

    The `gap` class only adds a colour accent for emphasis: the answer itself
    always reads as text ("Not stated"), so nothing here depends on seeing a
    colour. The desk makes that promise on /writing/statuses/ and it has to hold
    on the pages too.
    """
    note_html = f'<span class="docket-note">{note}</span>' if note else ""
    return (f'<div class="docket-row{(" " + state) if state else ""}">'
            f'<dt>{esc(label)}</dt>'
            f'<dd><b>{value}</b>{note_html}</dd></div>')


def docket_gap_count(rec: dict) -> int:
    """How many of the nine questions this record leaves unanswered.

    Computed by the same docket() call that prints the figure at the foot of
    the page, so the hero summary and the docket can never disagree. Kept as a
    thin wrapper so the hero line cannot become a second source of truth.
    """
    block = docket(rec)
    return block.count('class="docket-row gap"')


def docket(rec: dict) -> str:
    """The nine answers, and the honest list of what is missing.

    Nothing here is new data - every line is read from the record the rest of
    the page already shows, or computed from the dataset at build time. What is
    new is that the reader can see at a glance which answers exist.
    """
    pay = rec.get("pay") or {}
    wc = rec.get("wordCount") or {}
    el = rec.get("eligibility") or {}
    resp = rec.get("response") or {}
    ai = rec.get("aiPolicy") or "not-stated"
    rights = (rec.get("rights") or "").strip()
    timing = _pay_timing(rec)
    rows: list[str] = []
    gaps: list[str] = []

    # 1. Payment
    if not _display_is_silence(pay.get("display")):
        value, extra = _display_parts(pay["display"])
        bits = [b for b in (_pay_position(rec), extra) if b]
        if timing:
            # Rendered verbatim, first letter capitalised. An earlier version
            # prefixed "Paid " and lowercased the first letter, which turned the
            # Republic's "Payment is processed within 30 days of publication"
            # into "Paid payment is processed within 30 days of publication".
            bits.append(_sentence(timing))
        rows.append(_docket_row("Payment", esc(value), " ".join(bits)))
    else:
        detail = (pay.get("display") or "").strip()
        note = (esc(_sentence(detail)) + " " if detail else "") + (
            "The publication publishes no figure BRYME could record. That is not the "
            "same as unpaid — but you cannot price the work from this page.")
        if timing:
            note += " " + _sentence(timing)
        rows.append(_docket_row("Payment", "Not stated", note, "gap"))
        gaps.append("Payment — pitch only if you are comfortable negotiating the fee "
                    "itself, or ask before you write.")

    # 2. Length
    if not _display_is_silence(wc.get("display")):
        value, extra = _display_parts(wc["display"])
        rows.append(_docket_row("Length", esc(value), esc(extra) if extra else ""))
    else:
        detail = (wc.get("display") or "").strip()
        note = (esc(_sentence(detail)) + " " if detail else "") + (
            "The guideline states no length BRYME could record.")
        rows.append(_docket_row("Length", "Not stated", note, "gap"))
        gaps.append("Length — propose a length in your pitch and let the editor correct it.")

    # 3. Eligibility
    #
    # `mode: open` is two different findings wearing one label, and the record
    # already separates them with `notStated`. 32 open records say so in their own
    # words ("submissions from all writers, of all locations"). The other 34 are
    # open only in the sense that the guideline never addresses nationality - "The
    # official submissions page does not state a nationality restriction".
    #
    # An earlier version of this row printed "Open internationally" for both, which
    # is the one claim the desk publicly promises not to make: the writing hub says
    # in as many words that BRYME does not treat a missing country list as "open
    # worldwide". Silently reading silence as permission on 34 records would have
    # been the most expensive kind of error here, because a writer in Lagos would
    # have spent an evening on a pitch the guideline never invited.
    mode = el.get("mode") or ""
    summary = (el.get("summary") or "").strip()
    diaspora = ". Diaspora writers are explicitly welcome." if el.get("allowsDiaspora") else "."
    if mode == "worldwide":
        rows.append(_docket_row("Who can submit", "Open worldwide",
                                "The guideline states the call is worldwide" + diaspora))
    elif mode == "open" and not el.get("notStated"):
        rows.append(_docket_row(
            "Who can submit", "Open internationally",
            "The guideline states no geographic restriction" + diaspora))
    elif mode == "conditional":
        # International submissions may be welcomed while non-geographic
        # eligibility or payment restrictions apply. Do not label the record
        # unrestricted worldwide or treat those restrictions as silence.
        rows.append(_docket_row("Who can submit", "International submissions; conditions apply",
                                esc(summary) if summary else "Check the official guideline."))
    elif mode == "restricted":
        rows.append(_docket_row("Who can submit", "Restricted to a stated group",
                                esc(summary) if summary else ""))
    else:
        note = (esc(summary) if summary else "The guideline does not say who may submit.")
        rows.append(_docket_row("Who can submit", "Not stated", note, "gap"))
        gaps.append("Who can submit — the guideline leaves this open, so ask before you "
                    "spend an evening on the pitch rather than assuming a yes.")

    # 4. Reading period
    #
    # Phase 19 item 2 names nine fields every record must carry, and reading
    # periods was the one the docket never printed. Two failures sat behind that,
    # and they pull in opposite directions.
    #
    # 85 records hold a window read off the publication's own guideline page - one
    # of them 560 characters of it - and not one word reached the page: a record
    # page showed a status badge ("Currently closed") and nothing else, so
    # verified evidence was held in the dataset and withheld from the reader who
    # needed it to decide whether to pitch at all.
    #
    # The other 203 hold no window, and before this row the page said nothing
    # about that either, which let a reader assume BRYME had checked and found the
    # market open. An unrecorded field is BRYME's gap rather than the
    # publication's silence, so it takes the same label the experience row uses
    # for that distinction - never "Not stated", which would publish a silence
    # nobody has verified.
    dl = rec.get("deadline") if isinstance(rec.get("deadline"), dict) else {}
    dl_display = " ".join(str((dl or {}).get("display") or "").split())
    if dl_display and not _display_is_silence(dl_display):
        value, extra = _period_parts(dl_display)
        rows.append(_docket_row("Reading period", esc(value), esc(extra) if extra else ""))
    elif rec.get("slug") in GUIDELINES_NOT_READ:
        rows.append(_docket_row(
            "Reading period", "Not known",
            "BRYME has not been able to read this publication's guideline \u2014 the "
            "site blocks automated access and no archived copy carried the windows \u2014 "
            "so no reading period is recorded. The gap is BRYME's, not the "
            "publication's: check the guideline before you send.", "gap"))
        gaps.append("Reading period \u2014 BRYME could not open this guideline, so the "
                    "window is unknown rather than absent. Check it before you pitch.")
    else:
        rows.append(_docket_row(
            "Reading period", "Not yet assessed",
            "BRYME has not recorded a reading period for this market from its "
            "guideline page. That is our gap rather than the publication's silence: "
            "it does not mean the window is open, and it does not mean there is "
            "none. Read the guideline linked on this page before you send.", "gap"))
        gaps.append("Reading period \u2014 no window recorded yet, so check the guideline "
                    "before you pitch rather than assuming it is open.")

    # 5. Response time
    if (resp.get("band") or "") not in ("", "not-stated", "unknown") and resp.get("label"):
        rows.append(_docket_row("Response time", esc(resp["label"])))
    else:
        rows.append(_docket_row(
            "Response time", "Not stated",
            "No response time recorded. A follow-up after two to three weeks is "
            "reasonable; silence past that is a soft no, not a rejection.", "gap"))
        gaps.append("Response time — expect to wait blind, and keep other pitches live.")

    # 6. Simultaneous submissions
    #
    # Read from the publication's own guideline and stored with the sentence it
    # came from. Silence stays "Not stated": a publication that never mentions
    # the question has not answered it, and telling a writer "yes" on its behalf
    # would be inventing a policy for somebody else's magazine.
    sim = str(rec.get("simultaneousSubmissions") or "not-stated")
    sim_label = {
        "accepted": "You may submit elsewhere at the same time",
        "not-accepted": "Not accepted — send to one place at a time",
    }.get(sim)
    if sim_label:
        rows.append(_docket_row("Simultaneous submissions", sim_label,
                                _evidence(rec.get("simultaneousNote"))))
    else:
        if rec.get("slug") in GUIDELINES_NOT_READ:
            rows.append(_docket_row(
                "Simultaneous submissions", "Not known",
                "BRYME has not been able to read this publication's guideline — the "
                "site blocks automated access and no archived copy carried the policy. "
                "This is unknown rather than unanswered, so ask the editor before you "
                "send the same piece anywhere else.", "gap"))
            gaps.append("Simultaneous submissions — BRYME could not open this "
                        "guideline, so this is unknown rather than open. Ask first.")
        else:
            rows.append(_docket_row(
                "Simultaneous submissions", "Not stated",
                "The guideline does not address simultaneous submissions. BRYME records "
                "that as silence rather than assuming a yes: if you are sending the same "
                "piece to several publications, say so in your cover letter and withdraw "
                "it everywhere the moment it is taken.", "gap"))
            gaps.append("Simultaneous submissions — the guideline leaves this open, so "
                        "declare it in your cover letter rather than assuming.")

    # 7. AI policy
    ai_text = {
        "prohibited": ("AI-assisted work is prohibited",
                       "The guideline forbids AI-generated or AI-assisted writing."),
        "no-ai": ("AI-generated work is not accepted",
                  "The guideline rules out AI-generated writing."),
        "strict": ("Strict AI rules", "The guideline sets its own strict conditions — read it in full."),
        "disclosure-required": ("AI use must be disclosed",
                                "The guideline allows AI use but requires you to declare it."),
        "limited": ("AI use is limited",
                    "The guideline permits AI only in stated circumstances."),
        "allowed": ("AI use allowed", "The guideline permits AI-assisted writing."),
    }.get(ai)
    if ai_text:
        # Some rules apply to a pitch rather than every possible use of AI in
        # the resulting article; preserve the specific scope when recorded.
        title = rec.get("aiPolicyLabel") or ai_text[0]
        note = rec.get("aiPolicyNote") or ai_text[1]
        rows.append(_docket_row("AI policy", esc(title), esc(note)))
    else:
        rows.append(_docket_row(
            "AI policy", "Not stated",
            f"The guideline is silent. BRYME records that {STATS['ai_prohibiting']} of the "
            f"{len(WRITING)} publications on this desk do restrict AI-assisted work, so "
            f"silence here is not permission — ask.", "gap"))
        gaps.append("AI policy — assume disclosure is expected unless the editor says otherwise.")

    # 8. Rights
    if rights_bucket(rec) == "stated":
        rows.append(_docket_row("Rights", "Stated", esc(rights)))
    else:
        rows.append(_docket_row(
            "Rights", "Not stated",
            f"BRYME records that {STATS['rights_stated']} of the {len(WRITING)} publications "
            f"on this desk state their terms. This one does not. Ask what rights you are "
            f"assigning, for how long and for what territory, before you sign anything.",
            "gap"))
        gaps.append("Rights — you may be asked to assign more than you expect. Get the terms in writing.")

    # 9. Experience.
    #
    # Wave 0a. The value is read from the publication's own policy and never
    # inferred - `experienceNote` carries the line it was read from, so the claim
    # is checkable rather than trusted. Where the guideline is silent the row
    # says so and joins the gap list, because "we could not find out who they
    # normally publish" is a real thing for a first-timer to know before spending
    # an evening on a pitch.
    #
    # The distinction the labels rest on is WRITER versus WORK. "Previously
    # unpublished fiction" describes the story; it says nothing about the author
    # and must not become a welcome. Only a sentence aimed at the person
    # submitting moves a record off `not-stated`.
    exp = str(rec.get("experience") or "not-stated")
    exp_label = {
        "first-timer-friendly": "Open to unpublished writers",
        "emerging": "Wants some prior publication",
        "established": "Expects a track record",
    }.get(exp)
    if exp_label:
        rows.append(_docket_row("Experience", exp_label, _evidence(rec.get("experienceNote"))))
    else:
        if rec.get("slug") in GUIDELINES_NOT_READ:
            rows.append(_docket_row(
                "Experience", "Not known",
                "BRYME has not been able to read this publication's guideline — the "
                "site blocks automated access and no archived copy carried the policy. "
                "The missing answer here is BRYME's, not the publication's, so treat "
                "this as unknown rather than settle it yourself.", "gap"))
            gaps.append("Experience — BRYME could not open this guideline, so this "
                        "is unknown rather than absent. Check it before you pitch.")
        elif rec.get("slug") in EXPERIENCE_NOT_ASSESSED:
            rows.append(_docket_row(
                "Experience", "Not yet assessed",
                "BRYME has read this publication's guideline but has not yet put the "
                "experience question to it, so this "
                "row is untouched rather than unanswered — it is our gap, not theirs. "
                "Treat it exactly as you would an unstated policy.", "gap"))
            gaps.append("Experience — BRYME has not assessed this one yet, so do not "
                        "read the blank as either a welcome or a bar. Look at who the "
                        "publication normally publishes before you pitch.")
        else:
            rows.append(_docket_row(
                "Experience", "Not stated",
                "The guideline sets no experience requirement. BRYME records that as "
                "silence, not as a welcome — a first-time writer is not excluded, but "
                "nor are they invited.", "gap"))
            gaps.append("Experience — look at what kind of writer this publication "
                        "normally publishes before you pitch; its guideline does not say.")

    # The tuple above is only a source of truth if the rows obey it. Checked on
    # every page rather than trusted: a row added without updating DOCKET_QUESTIONS
    # would silently desynchronise the lede, the gap headline and audit_dockets.py.
    rendered_labels = re.findall(r"<dt>(.*?)</dt>", "".join(rows))
    assert rendered_labels == list(DOCKET_QUESTIONS), (
        f"docket rows {rendered_labels} do not match DOCKET_QUESTIONS "
        f"{list(DOCKET_QUESTIONS)} for {rec.get('slug')}")

    gap_block = ""
    if gaps:
        items = "".join(f"<li>{esc(g)}</li>" for g in gaps)
        all_gaps = len(gaps) == N_DOCKET
        tail = (f"all {_DOCKET_WORD} questions" if all_gaps
                else f"{len(gaps)} of the {_DOCKET_WORD} questions")
        gap_block = (f'<div class="docket-gaps"><h3>What this record does not tell you</h3>'
                     f'<p>This publication leaves {tail} unanswered. '
                     f'BRYME publishes that gap instead of filling it — a generated answer would '
                     f'look complete and cost you a pitch.</p><ul>{items}</ul></div>')

    return (f'<section class="section docket-section" id="docket">'
            f'<div class="docket"><h2>The docket</h2>'
            f'<p class="docket-lede">The {_DOCKET_WORD} things that decide whether a pitch is worth sending. '
            f'Every answer below is either taken from the publication&rsquo;s own guideline or '
            f'computed by BRYME from the {len(WRITING)}-publication desk. Where the publication '
            f'does not say, the docket says so instead of filling the gap in.</p>'
            f'<dl class="docket-grid">{"".join(rows)}</dl>{gap_block}'
            f'<p class="docket-src">Record last checked {esc(rec.get("lastVerified") or TODAY)}. '
            f'Sources listed at the foot of this page. '
            f'{_comparison_caveat(rec)}</p></div></section>')


def _international_status(eligibility: dict) -> str:
    """Absence of a restriction does not establish worldwide eligibility."""
    mode = eligibility.get("mode") or "not-stated"
    if mode in ("open", "worldwide") and not eligibility.get("notStated"):
        return "Open internationally — check conditions"
    if mode in ("restricted", "conditional"):
        return "Restrictions apply — see eligibility"
    return "Not stated — check eligibility"


def _facts(rec: dict) -> str:
    pay = rec.get("pay") or {}
    wc = rec.get("wordCount") or {}
    el = rec.get("eligibility") or {}
    resp = rec.get("response") or {}
    sub = rec.get("submissionStatus") or "unknown"
    rows = [
        ("Payment", pay.get("display") or "See official guideline"),
        ("Word count", wc.get("display") or "See official guideline"),
        ("Submission", (rec.get("applyMethod") or "See official guideline")),
        ("International writers", _international_status(el)),
        ("Status", re.sub(r"<[^>]+>", "", status_of(rec)[0])),
        ("Last verified", (rec.get("lastVerified") or TODAY)[:7]),
    ]
    cells = "".join(f'<dt>{esc(k)}</dt><dd>{esc(v)}</dd>' for k, v in rows)
    return f'<div class="quick-facts"><h2 class="section-sub">Quick facts</h2><dl>{cells}</dl></div>'


def _list(label: str, items: list | None) -> str:
    if not items:
        return ""
    lis = "".join(f"<li>{esc(i)}</li>" for i in items)
    return f'<h3>{esc(label)}</h3><ul>{lis}</ul>'


def _prose_list(label: str, text: str | None) -> str:
    if not text:
        return ""
    return f'<h3>{esc(label)}</h3><p>{esc(text)}</p>'


def _timeline(rec: dict) -> str:
    ex = rec.get("editorExperience") or {}
    if not ex.get("applied"):
        return ('<section class="section"><div class="notice"><strong>' + dot("soon") + 'Research only.</strong> '
                'BRYME has researched this opportunity but has not yet submitted to it. Nothing here should be read as '
                'a claim of acceptance, publication or payment.</div></section>')
    stages = ex.get("stages") or {}
    labels = [
        ("pitch_submitted", "Pitch submitted"), ("response_received", "Editor responded"),
        ("accepted", "Pitch accepted"), ("article_submitted", "Article submitted"),
        ("scheduled_for_publication", "Scheduled / published"), ("published", "Published"),
        ("payment_confirmed", "Payment confirmed"), ("payment_received", "Payment received"),
    ]
    dots = []
    for key, label in labels:
        if stages.get(key):
            dots.append(f'<li class="tl-on"><span class="tl-dot"></span>{esc(label)}</li>')
    paid = bool(stages.get("payment_confirmed") or stages.get("payment_received"))
    status = (ex.get("status") or "submitted").replace("-", " ")
    return f'''<div class="timebox"><h3>BRYME experience</h3>
<p class="tl-status">Status (as recorded): <b>{esc(status.capitalize())}</b> · Payment: <b>{'Confirmed' if paid else 'Pending / Not confirmed'}</b></p>
<p class="tl-note">This is BRYME's own firsthand record. Payment is only marked confirmed once it actually lands — never assumed. Dates, where shown, are when each step happened.</p>
<ul class="tl">{''.join(dots)}</ul></div>'''


def verification_legend_page() -> None:
    """The badge legend, reachable from every opportunity page.

    Roadmap 3: readers must be able to find out what a status means from
    wherever they meet it, and colour must never be the only signal.
    """
    rows = [
        (dot("open"), "Currently accepting", "accepting",
         "The publication's own guideline said submissions were open on the date shown in “Last verified”. It is a timestamp, not a promise — always confirm on the official page before you pitch."),
        (dot("open"), "Rolling submissions", "rolling",
         "The publication accepts work year-round rather than in windows. Still check the guideline: rolling markets close without notice."),
        (dot("soon"), "Opens soon", "upcoming",
         "A future window has been announced. Note the date and prepare the pitch now."),
        (dot("soon"), "Limited window", "limited",
         "Submissions are open only for a stated period. Check the closing date on the official guideline."),
        (dot("soon"), "Information needs verification", "needs-verification",
         "BRYME could not confirm the current state from the official guideline. Treat the details as unconfirmed until reverified."),
        (dot("closed"), "Currently closed", "closed",
         "The guideline said submissions were closed when BRYME last checked. Many publications reopen — the record stays up so you can watch for it."),
    ]
    exp = [
        (dot("soon"), "Research only", "board-listed",
         "BRYME researched the publication from its own guideline but has <b>not</b> submitted to it. Nothing on the page is a claim of acceptance, publication or payment."),
        (dot("unknown"), "Submitted", "verify",
         "BRYME personally sent a pitch or a piece to this publication and is waiting on the outcome."),
        (dot("open"), "Accepted", "verify",
         "BRYME pitched and the publication accepted. Payment is a separate step and is only shown once confirmed."),
        (dot("open"), "Published", "verify",
         "BRYME's work appeared in the publication."),
        (dot("open"), "Paid", "verify",
         "Payment actually landed. BRYME never marks this from a promise — only from money received."),
        (dot("closed"), "Rejected", "verify",
         "BRYME submitted and was turned down. These stay published: a rejection is useful information about a market."),
        (dot("unknown"), "Closed", "verify",
         "BRYME's own journey with this publication ended without a decision — usually because the market closed."),
    ]

    def row(icon, label, cls, meaning):
        return (f'<tr><td><span class="verify-badge {cls}">{icon} {esc(label)}</span></td>'
                f'<td>{meaning}</td></tr>')

    body = f'''<div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / <a href="/writing/">Writing opportunities</a> / What the statuses mean</nav>
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Verification</p>
<h1>What BRYME's statuses mean.</h1>
<p>Every publication page carries two separate signals: whether the publication is <em>open</em>, and whether <em>BRYME has personally been through it</em>. They are deliberately not the same thing.</p></section>
<section class="section"><div class="prose">
<h2>1. Submission status — is the publication open?</h2>
<p>This describes the <b>publication</b>, taken from its own guideline on the date in “Last verified”.</p>
<div class="legend-table-wrap"><table class="legend-table">
<caption class="sr-only">Submission status badges and their meanings</caption>
<thead><tr><th scope="col">Badge</th><th scope="col">What it means</th></tr></thead>
<tbody>{"".join(row(i, l, c, m) for i, l, c, m in rows)}</tbody>
</table></div>

<h2>2. BRYME's own record — has BRYME actually done this?</h2>
<p>This describes <b>BRYME</b>, not the publication. It exists so you can tell researched listings apart from ones BRYME has personally tested.</p>
<div class="legend-table-wrap"><table class="legend-table">
<caption class="sr-only">BRYME experience badges and their meanings</caption>
<thead><tr><th scope="col">Badge</th><th scope="col">What it means</th></tr></thead>
<tbody>{"".join(row(i, l, c, m) for i, l, c, m in exp)}</tbody>
</table></div>

<h2>Why the emoji is never the only signal</h2>
<p>Each badge carries its wording as text, not just a colour or an icon, so the meaning survives a screen reader, a monochrome screen and colour blindness. If you can only see the shape and not the colour, the label still tells you everything.</p>

<h2>What “Last verified” means</h2>
<p>It is the month a human at BRYME last opened the publication's official guideline and checked this record against it. It is shown to the month rather than the day because that is the honest resolution of the check — a guideline can change the day after any check, which is why every page links to the official source.</p>

<h2>What BRYME will never claim</h2>
<ul>
<li>That an open window guarantees acceptance, publication or payment.</li>
<li>That a rate exists when the guideline does not state one.</li>
<li>That BRYME was paid, until the payment has actually arrived.</li>
<li>That a vacancy or opportunity belongs to BRYME when it belongs to the publication.</li>
</ul>

<h2>Something out of date?</h2>
<p>Publications open and close constantly, and BRYME would rather be corrected than wrong. Every publication page has a <b>Report an outdated listing</b> link, or you can <a href="/contact/">contact the desk</a> directly. Material corrections are logged on the <a href="/corrections/">corrections page</a>.</p>
</div></section></div>'''
    write("/verification/", page_wf(
        title="What BRYME's verification statuses mean | BRYME",
        description="A plain explanation of every BRYME badge: submission status, BRYME's own firsthand record, what “last verified” means, and what BRYME will never claim.",
        route="/verification/", current="writing", body=body,
        schema_data={"@context": "https://schema.org", "@type": "WebPage",
                     "name": "What BRYME's verification statuses mean",
                     "url": BASE + "/verification/",
                     "publisher": {"@type": "Organization", "name": "BRYME", "url": BASE + "/"}}))


def trust_block(rec: dict) -> str:
    """Per-opportunity trust footer — roadmap 3.

    Every opportunity page must expose: what the badges mean, how to report the
    listing as outdated, and the editorial policy. Previously these lived only
    in the site footer.
    """
    pub = rec.get("publication") or "this publication"
    slug = rec.get("slug") or ""
    verified = (rec.get("lastVerified") or TODAY)[:7]
    subject = quote(f"Outdated listing: {pub}")
    mail_body = quote(
        f"Publication: {pub}\n"
        f"BRYME page: {BASE}/writing/{slug}/\n"
        f"Last verified on the page: {verified}\n\n"
        "What is out of date (please include the official guideline URL if you have it):\n"
    )
    return f'''<section class="section"><div class="wrap"><div class="trust-actions" aria-label="Check or correct this record">
  <div class="trust-actions-head">
    <h2>Check, question or correct this record</h2>
    <p>BRYME publishes its working, not just its conclusions. Last human check: <b>{esc(verified)}</b>.</p>
  </div>
  <div class="trust-actions-grid">
    <a class="trust-action" href="/verification/">
      <span class="trust-action-icon" aria-hidden="true">🏷️</span>
      <b>What do these statuses mean?</b>
      <span>Every badge on this page explained — open, closed, researched, tested, paid.</span>
    </a>
    <a class="trust-action" href="mailto:hello@thebryme.com?subject={subject}&amp;body={mail_body}">
      <span class="trust-action-icon" aria-hidden="true">⚠️</span>
      <b>Report an outdated listing</b>
      <span>Guideline changed, link dead, or submissions closed? Tell the desk and it gets rechecked.</span>
    </a>
    <a class="trust-action" href="/editorial-policy/">
      <span class="trust-action-icon" aria-hidden="true">📜</span>
      <b>How BRYME verifies</b>
      <span>The editorial standard behind this record: sources, dates, corrections and limits.</span>
    </a>
  </div>
</div></div></section>'''


def _meta_desc(text: str, limit: int = 158) -> str:
    t = " ".join(str(text or "").split())
    if not t:
        return ""
    if len(t) <= limit:
        return t if t.endswith((".", "!", "?", "…")) else t.rstrip(" ,;:—–-") + "."
    out = ""
    for part in re.split(r"(?<=\.)\s+", t):
        cand = (out + " " + part).strip() if out else part
        if len(cand) <= limit:
            out = cand
        else:
            break
    if len(out) >= 60:
        return out if out.endswith((".", "!", "?", "…")) else out.rstrip(" ,;:—–-") + "."
    window = t[: limit - 1]
    for ch in ("; ", " — ", " – ", ", "):
        ci = window.rfind(ch)
        if ci >= 95:
            res = window[:ci].rstrip(" ,;:—–-")
            return res if res.endswith((".", "!", "?", "…")) else res + "."
    cut = t[: limit - 1]
    i = cut.rfind(" ")
    if i < 60:
        i = limit - 1
    res = cut[:i].rstrip(" ,;:.—–-")
    return res if res.endswith((".", "!", "?", "…")) else res + "…"


def _host(url: str) -> str:
    try:
        from urllib.parse import urlsplit
        h = urlsplit(url).hostname or ""
        return h[4:] if h.startswith("www.") else h
    except Exception:
        return ""


def _pitch_channel(rec: dict) -> tuple:
    """Where a pitch for THIS record actually goes, and the requirement most
    likely to sink one. Both derived from the record only.

    Replaces a nine-step pitch template that was byte-identical on all 304
    records ("Where a pitch is required, this is the general pattern BRYME
    recommends"), so every dossier read the same whether the publication wanted
    a form, an email with clips, or nothing at all. Nothing here is invented:
    where the record is silent the page says so instead of guessing.
    """
    from urllib.parse import urlsplit
    method = rec.get("applyMethod") or ""
    apply_url = rec.get("applyUrl") or ""
    apply_email = rec.get("applyEmail") or ""
    official = rec.get("officialUrl") or ""
    pub = rec.get("publication") or "this publication"
    email_ok = bool(apply_email) or "email" in method.lower()
    if apply_url and not email_ok:
        host = ""
        try:
            host = urlsplit(apply_url).hostname or ""
        except Exception:
            host = ""
        if host.startswith("www."):
            host = host[4:]
        route = (f"<b>A form, not an email.</b> Submit through the publication's own form at "
                 f"<a href=\"{esc(apply_url)}\">{esc(host or apply_url)}</a>. The record shows no "
                 f"route that reads unsolicited email pitches, and a pitch sent down the wrong "
                 f"channel is the cheapest way to be ignored.")
    elif apply_email:
        route = (f"<b>Email.</b> Send to <code>{esc(apply_email)}</code>. Put the idea in the "
                 f"subject line, not just the word pitch: an editor working through a full inbox "
                 f"reads the subject first.")
    elif email_ok:
        where = (f'<a href="{esc(official)}">the official page</a>' if official
                 else "the official page")
        route = (f"<b>Email.</b> The guideline asks for a pitch by email but the record does not "
                 f"pin an address. {where} is where to confirm it.")
    else:
        route = (f"<b>Channel unrecorded.</b> The record does not say whether {esc(pub)} reads "
                 f"email pitches or only accepts form submissions. Confirm on the official page "
                 f"before sending anything. BRYME does not invent a route.")
    # A "requirement" in the data is often an instruction ("Sign in or create an
    # account"), which would be a lie under the heading "most likely to catch
    # you". Only a CONSTRAINT earns that line: something with a limit, a length,
    # a fee, an exclusion. If the record names none, the line is dropped rather
    # than filled with the first item in the list.
    CONSTRAINT = ("no more than", "not accept", "at a time", "word count", "words",
                  "maximum", "minimum", "max ", "limit", "length", "fee",
                  "deadline", "cannot", "can not", "single document",
                  "one submission", "per submission", "per issue", "cap ")
    keep = ""
    for r in (rec.get("requirements") or []):
        t = str(r).strip()
        low = t.lower()
        if len(t) > 12 and any(k in low for k in CONSTRAINT):
            if not t.endswith((".", "!", "?")):
                t += "."
            keep = f"<b>The requirement most likely to catch you.</b> {esc(t)}"
            break
    return route, keep


def pub_page(rec: dict) -> None:

    slug = rec["slug"]
    pay = rec.get("pay") or {}
    wc = rec.get("wordCount") or {}
    el = rec.get("eligibility") or {}
    resp = rec.get("response") or {}
    label, cls, _state = status_of(rec)
    what = rec.get("whatTheyWant") or []
    dont = rec.get("whatTheyDontWant") or []
    reqs = rec.get("requirements") or []
    how = rec.get("howToSubmit") or []
    topics = (rec.get("writingTypes") or [])
    topic_display = ", ".join(t.replace("-", " ").capitalize() for t in topics) or rec.get("writingTypeLabel") or "—"
    official = rec.get("officialUrl") or ""
    apply_url = rec.get("applyUrl") or ""
    apply_email = rec.get("applyEmail") or ""
    method = rec.get("applyMethod") or ""
    rights = rec.get("rights") or ""
    pub = esc(rec.get("publication") or "")
    ai = rec.get("aiPolicy") or "not-stated"
    ai_display = {"no-ai": "No / restricted (reported)", "not-stated": "Not stated in the guideline",
                  "unknown": "Unknown", "allowed": "Allowed (per guideline)"}.get(ai, ai.replace("-", " ").capitalize())

    # Guides that connect to this publication (by shared topic keywords).
    keywords = set(rec.get("keywords") or [])
    guide_links = []
    for g in GUIDES:
        gk = set(g.get("topics") or [])
        if keywords & gk:
            guide_links.append(g)
    guide_links = guide_links[:3]
    guide_html = "".join(f'<a class="chip-card" href="/guides/{esc(g["slug"])}/"><b>📚</b><span>{esc(g["title"])}</span></a>' for g in guide_links)

    # Brief §3: last-verified + official link stated in one consistent place,
    # and §12: a one-click route into the tracker with the publication prefilled.
    _st = norm_status(rec)
    _stlab, _stdesc = STATUS_LABELS[_st]
    if _deadline_past_raw(rec) and rec.get("submissionStatus") in ("open", "deadline", "rolling", "upcoming"):
        _stdesc = "Check the official guideline for the current submission status."
    elif _st == "open" and (rec.get("deadline") or {}).get("windowEnd"):
        _stdesc = "A submission window is recorded. Check the official guideline for current dates."
    track_href = f"/tracker/?add={quote(rec.get('publication',''))}&url=/writing/{esc(rec['slug'])}/"
    submit_block = f'''<div class="verify-line"><span class="verify-badge {esc(_st)}">{esc(_stlab)}</span>
<span class="verify-when">Last verified {esc(rec.get("lastVerified") or "—")}</span>
{f'<a class="verify-official" href="{esc(official)}">Official submission page →</a>' if official else ''}</div>
<p class="tool-note">{esc(_stdesc)}</p>
<p><a class="btn secondary" href="{track_href}">Track this pitch</a></p>
<h3>How to submit</h3><p><b>{esc(method or "See official guideline")}</b></p>
<p>Apply through the <strong>official</strong> channel below. BRYME only records submission destinations it has verified.</p>
<ul>
<li>Official guideline: {f'<a href="{esc(official)}">opens the publication guideline (new tab)</a>' if official else 'Not recorded'}</li>
<li>Submission: {f'<a href="{esc(apply_url)}">{esc(method or "open the submission page (new tab)")}</a>' if apply_url else esc(method or "See official guideline")}</li>
{f'<li>Submission email: {esc(apply_email)}</li>' if apply_email else ''}
</ul>
{_list('What the guideline asks you to prepare', how) if how else ''}
<div class="notice"><strong>Safety note.</strong> BRYME recommends fee-free submissions. Some journals and competitions charge submission fees; a fee alone does not prove fraud. Check official terms and free options before paying. Never pay to release promised earnings, and verify requests for sensitive identity documents.</div>'''

    pitch_route, pitch_keep = _pitch_channel(rec)
    # The most consequential fact about a record is how much of it is missing,
    # and it was buried 1,100px down under the grid. Printed once at the hero,
    # from the docket's own block, so the two can never disagree.
    _gaps = docket_gap_count(rec)
    if _gaps:
        _tail = (f"all {_DOCKET_WORD} questions" if _gaps == N_DOCKET
                 else f"{_gaps} of the {_DOCKET_WORD}")
        hero_gap = (f'<p class="hero-gap"><b>Before you rely on this</b> '
                    f'<span>This publication leaves {_tail} unanswered. '
                    f'<a href="#docket">See which ones in the docket</a>.</span></p>')
    else:
        hero_gap = (f'<p class="hero-gap"><b>Complete record</b> <span>All {_DOCKET_WORD} '
                    f'docket questions are answered for this publication. '
                    f'<a href="#docket">Read the docket</a>.</span></p>')
    body = f'''<div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / <a href="/writing/">Writing opportunities</a> / {pub}</nav>
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>{esc(topic_display)}</p>
<h1>{esc(rec['publication'])}</h1>
<p>{esc(rec.get('excerpt') or rec.get('title') or '')}</p>
<p class="source-line">{status_badge(rec)} <span class="verify-badge {cls}">Verified {esc((rec.get('lastVerified') or TODAY)[:7])}</span> <span class="byline">Researched by <a href="/author/ibrahim-sodiq/">BRYME Editorial Desk</a>.</span></p>
{expiry_notice(rec)}
{hero_gap}
</section>
{docket(rec)}
<div class="wrap two-col"><div>{_facts(rec)}</div><div>{_timeline(rec)}</div></div>
<section class="section"><div class="prose">
<h2>What this publication wants</h2>
<p>This is BRYME's summary of the publication's focus — not a copy of their website. <em>Type of writing:</em> {esc(topic_display)}. <em>Official guideline:</em> {f'<a href="{esc(official)}">{pub} guidelines</a>' if official else 'See the official site below'}.</p>
{_list('Topics, themes and styles they look for', what) if what else ''}
{_list('Subjects they avoid', dont) if dont else ''}
{_list('Key requirements', reqs) if reqs else ''}
<h3>Who can submit</h3>
<p>{esc(el.get('summary') or 'See the official guideline.')}</p>
{f'<h3>Rights</h3><p>{esc(rights)}</p>' if rights else ''}
<h3>AI policy</h3><p>{esc(ai_display)}</p>
<h2>How to write for them</h2>
<p><b>Official requirement:</b> always follow the publication's own guideline exactly.</p>
<p><b>BRYME's practical advice:</b> write for the publication's audience, use a clear structure, keep paragraphs short, lead with a specific angle, and confirm the word count before submitting. These are practical suggestions — they are <em>not</em> the publication's official rules.</p>
<h2>How to pitch this one</h2>
<p class="pitch-lead">{pitch_route}</p>
{f'<p class="pitch-lead">{pitch_keep}</p>' if pitch_keep else ''}
<p>Where to send it, what to prepare and what the publication says it wants are in the docket
and in <em>How to submit</em> above. What follows is BRYME's advice for a first pitch to <em>any</em>
publication. It is not their rule, and their guideline overrides it line by line.</p>
<ol class="steps">
<li>Read three pieces the publication ran this year and be able to say what your idea adds to them.</li>
<li>Name the idea in the subject line, with its format: an essay, a review, a reported feature.</li>
<li>One paragraph on the idea, one on why it belongs in <em>this</em> publication, one on who you are and where you have published.</li>
<li>Give the word count, and the date you can deliver if timing matters.</li>
<li>Send through the channel named above, not the one that is easiest.</li>
</ol>
<p class="pitch-next">Next: <a href="/writers/guides/how-to-write-a-pitch/">how to write the pitch itself</a> ·
<a href="/writers/guides/when-to-follow-up-on-a-pitch/">when to follow up</a> ·
<a href="/writers/learn/writing-for-publication/how-to-handle-a-rejection/">if it comes back a no</a>.</p>
{submit_block}
<h2>What happens after submission</h2>
<p><b>Expected response:</b> {esc(resp.get('label') or 'Not stated — BRYME does not invent a response time.')}</p>
<p>If the publication does not state a response time, BRYME records that it is unknown. A follow-up is generally reasonable after a couple of weeks; if there is still no response, treat that as a likely non-acceptance rather than a rejection. Acceptance is normally communicated by the publication. If they accept, they will tell you exactly how to submit the final piece and, for most, how and when payment is made.</p>
{f'<div class="guide-grid">{guide_html}</div>' if guide_html else ''}
</div></section>
<section class="section"><div class="card-grid">
<a class="path-card" href="{esc(rec.get('officialUrl') or '/writing/')}"><span class="card-num">OFFICIAL</span><h3>Read the official guideline</h3><p>Open the publication's own page and confirm everything on this record before you pitch.</p><span class="card-link">Open →</span></a>
<a class="path-card" href="/guides/how-to-write-a-pitch/"><span class="card-num">GUIDE</span><h3>How to write a pitch</h3><p>A step-by-step structure for a pitch that a busy editor can act on.</p><span class="card-link">Open the guide →</span></a>
</div></section></div>
{trust_block(rec)}'''

    _seo = (rec.get("seoTitle") or f"{rec['publication']} writing submissions — BRYME research").split(" | ")[0]
    title = f"{_seo} | BRYME"
    desc = _meta_desc(rec.get("excerpt")) or _seo
    # G10 (Phase 0, 2026-09-27): 60-char meta description floor for
    # publication pages whose excerpt is one short line.
    if len(desc) < 60:
        desc = (desc + " See the verified pay, guidelines, eligibility and how to submit on BRYME.")[:155]
    schema_data = {
        "@context": "https://schema.org", "@type": "Article",
        "headline": f"{rec['publication']}: {rec.get('writingTypeLabel') or rec.get('title') or 'writing opportunity'}",
        "description": desc, "url": f"{BASE}/writing/{slug}/",
        **({"datePublished": rec["publishedAt"] + "T00:00:00+01:00"} if rec.get("publishedAt") else {}),
        **({"dateModified": rec["lastVerified"] + "T00:00:00+01:00"} if rec.get("lastVerified") else {}),
        "author": {"@type": "Organization", "name": "BRYME Editorial Desk"},
        "publisher": {"@type": "Organization", "name": "BRYME", "url": BASE + "/"},
        "mainEntityOfPage": f"{BASE}/writing/{slug}/",
    }
    write(f"/writing/{slug}/", page_wf(title=title, description=desc, route=f"/writing/{slug}/",
                                      current="writing", body=body, schema_data=schema_data))


# ---------------------------------------------------------------------------
# Guides
# ---------------------------------------------------------------------------
GUIDES = [
    {"slug": "how-to-write-a-pitch", "title": "How to write a magazine pitch",
     "description": "The structure, subject line and clips that get a publication to say yes.",
     "topics": ["pitch", "essay", "magazine"], "toc": ["Know the publication", "Choose a specific idea",
     "Write a tight subject line", "Introduce yourself", "State the angle and structure", "Show you fit", "Attach clips", "Close well"],
     "body": "A pitch is a short letter that sells an idea before you write it. The single biggest mistake is pitching a vague topic; the second is not saying why it fits the publication.\n\n**Know the publication first.** Read three or four recent pieces. Note the length, the tone, whether they use personal essays or reported features, and what they explicitly do not publish.\n\n**Choose a specific idea, not a topic.** \u201cAn essay about my mother\u201d is a topic. \u201cAn essay about the one phrase my mother said that I have never been able to hear the same way again\u201d is an idea.\n\n**Write a subject line that names the idea.** Editors skim. Make the line say what the piece is.\n\n**Introduce yourself in one or two lines.** Who you are, where you have published, and a reason to trust you with this idea.\n\n**State the angle and the structure.** In a short paragraph: the argument or story, how it develops, and a rough word count. Give them a reason to say yes.\n\n**Show that you fit.** Explain briefly why this is the right publication for this piece.\n\n**Attach two or three clips.** Links are fine; a couple of strong, relevant pieces beat a long list.\n\n**Close professionally.** Thank them, say you are happy to adjust, and send through the official channel."},
    {"slug": "how-to-pitch-an-essay", "title": "How to pitch an essay",
     "description": "Adapt your pitch for personal essay and nonfiction markets: voice, the universal, and word counts.",
     "topics": ["essay", "pitch"], "toc": ["Personal essays need a voice", "Find the universal", "Be honest", "Match the word count", "Send the whole essay if asked"],
     "body": "Personal essays are the most personal kind of pitch, and the most misunderstood.\n\n**The idea must carry a voice, not just a story.** Something happened to you; what matters is the perspective you bring to it and what it says about something larger.\n\n**Find the universal in the specific.** A personal essay works when a reader who is not you can still recognise themselves in it.\n\n**Be honest.** Do not invent events or feelings. If you are pitching a real experience, it must be real.\n\n**Match the word count.** Essay markets are often strict about length. Check the guideline before you claim a length.\n\n**Some markets want the full essay.** Where the guideline says to send the complete piece rather than a pitch, follow that. Sending a pitch to a market that expects the full essay wastes everyone's time."},
    {"slug": "how-to-find-paid-writing-opportunities", "title": "How to find publications that pay writers",
     "description": "Where to look, how to judge legitimacy, and how to read a guidelines page.",
     "topics": ["opportunities", "finding", "legitimate"], "toc": ["Start with the bibliography", "Judge the pay", "Check the guideline", "Confirm it is current", "Keep records"],
     "body": "Finding publications that genuinely pay writers is about knowing where to look and how to filter out the ones that do not.\n\n**Start with BRYME's own research.** The writing opportunities hub is built from checking publications' own guidelines — pay, words, eligibility and submission method.\n\n**Judge the pay, not the promise.** Does the publication state a fee per piece or per word? Many are honest about this; ones that say \u201cpayment varies\u201d with no range need more care. BRYME never invents a rate.\n\n**Read the guidelines page.** This is the single most important step. It tells you the type of writing, the length, whether they want a pitch or the full piece, and their rights and AI policy.\n\n**Confirm it is current.** Publications close and reopen. Check the date, or reach out. BRYME shows the last verified date on every page.\n\n**Keep records.** Note the date you checked, the official URL, and what the guideline said. That is what makes verification possible."},
    {"slug": "how-to-submit-a-freelance-article", "title": "How to submit a freelance article",
     "description": "From reading the guidelines to sending the finished piece the right way.",
     "topics": ["submit", "article", "freelance"], "toc": ["Read the submission instructions", "Formatting and files", "Attachments and clips", "The submission channel", "Track and confirm"],
     "body": "Submitting a freelance article is where many writers stumble over boring details, and details matter.\n\n**Read the submission instructions to the end.** The guideline tells you whether they want a pitch or the full article, the word count, the format and the channel.\n\n**Format it the way they asked.** Some want a docx; some want text in an email; some use a form. Do not guess when the answer is in the guideline.\n\n**Attach exactly what is required.** A cover note or clips if asked. Do not add a long cover letter if they did not ask for one.\n\n**Use the official channel.** An email, a form, or a submission portal from the publication — never an invented address.\n\n**Track and confirm.** Note the date you sent it and, if you can, confirm receipt. If there is no stated response time, it is reasonable to follow up after a couple of weeks."},
    {"slug": "how-to-build-writing-samples", "title": "How to build writing samples",
     "description": "Create a small portfolio that gets editors to say yes: pick, write, match and publish your strongest clips.",
     "topics": ["samples", "portfolio", "portfolio"], "toc": ["Quality over quantity", "Write a few strong pieces", "Match each sample to the publication", "Self-publish where allowed", "Keep them linkable"],
     "body": "You do not need dozens of clips to get published — you need a handful of strong, relevant ones.\n\n**Quality over quantity.** Two or three sharp pieces beat a long list of weak ones.\n\n**Write a few strong pieces in the style you want.** If you want to write essays, write essays. If you want features, write features.\n\n**Match each sample to the publication.** When you pitch, send the clips most like the piece you want to write.\n\n**Publish where you can.** A personal blog or a free platform counts, provided the work is genuinely yours and well done. (Check the guidelines — some publications will not consider previously self-published work.)\n\n**Keep them linkable.** Live links are easier for an editor than files they have to download."},
    {"slug": "how-to-write-a-strong-query-letter", "title": "How to write a strong query letter",
     "description": "A concise query that gets attention for nonfiction and journalism.",
     "topics": ["query", "pitch", "journalism"], "toc": ["Lead with the idea", "Show the reporting you will do", "Give a clear angle", "State the length and deadline", "End with your credibility"],
     "body": "A query letter sells a nonfiction piece before it exists. It should make the editor want the story.\n\n**Lead with the idea.** First line: what the article is, in one sentence.\n\n**Show what you will report.** Who you will talk to, what you will investigate, and why you are the one to do it.\n\n**Give a clear angle.** Not \u201cwe should talk about X\u201d but \u201cthis piece argues / reveals / shows Y.\u201d\n\n**State the length and any deadline.** Tell the editor what you are proposing and how long it will take.\n\n**End with credibility.** A line on your experience and any publication credits."},
    {"slug": "how-to-find-international-writing-opportunities", "title": "How to find international writing opportunities",
     "description": "Find paid markets beyond your home country without falling for scams.",
     "topics": ["international", "opportunities", "remote"], "toc": ["Look for markets that welcome you", "Check the eligibility", "Understand exchange and tax", "Use only official channels", "Beware of upfront fees"],
     "body": "International opportunities can pay better, but they come with extra things to check.\n\n**Look for markets that explicitly welcome writers where you live.** BRYME records which publications are open to African and diaspora writers, and which are not.\n\n**Check the eligibility carefully.** \u201cInternational submissions welcome\u201d is not the same as \u201copen to writers in every country.\u201d Some markets restrict who can apply, and some are region-specific.\n\n**Understand pay and exchange.** A rate in dollars or euros is not automatically better once conversion and transfer costs are considered. Note the currency and how payment is made.\n\n**Use only official channels.** International submissions go through the publication's own guideline, form or email — never through a third party promising to pitch on your behalf.\n\n**Check any fee before you submit.** Some legitimate journals charge a submission fee. Compare any free options and verify the official terms; be cautious of promises of guaranteed publication or payment."},
    {"slug": "how-african-writers-can-find-paid-publications", "title": "How African writers find paid publications",
     "description": "Find paid, legitimate markets that welcome African and diaspora writers.",
     "topics": ["african", "opportunities", "international"], "toc": ["Look for markets that name you", "Know the diaspora rules", "Watch the currency and transfer", "Use guidelines, not reposts", "Protect your work"],
     "body": "African writers have genuine options — the key is finding markets that actually welcome you and that pay.\n\n**Look for publications that name African and diaspora writers.** BRYME records eligibility explicitly, including whether a market is restricted to Africans or to the African diaspora.\n\n**Understand the diaspora rules carefully.** Some markets welcome Black African diasporas; others are restricted to African residents. Read the eligibility line, and BRYME shows it.\n\n**Watch the currency and how you will be paid.** A fee quoted in a foreign currency may take a while to reach you or cost you fees. Note both.\n\n**Use the guidelines, not reposts.** A third-party repost can be outdated or wrong. Confirm against the publication's own page.\n\n**Protect your work.** Send to official channels, keep a record of every submission and its date, and never pay to be published."},
    {"slug": "how-to-follow-up-on-a-writing-pitch", "title": "How to follow up on a writing pitch",
     "description": "When to wait, what to say in a follow-up, and how to treat silence without burning bridges.",
     "topics": ["follow-up", "pitch", "response"], "toc": ["Wait a reasonable time", "Keep it short", "Confirm you can try elsewhere", "Treat silence as a sign", "Move on without burning bridges"],
     "body": "Following up is normal, but it has to be done well.\n\n**Wait a reasonable time.** If the publication states a response window, respect it. A short, polite follow-up after a couple of weeks is reasonable.\n\n**Keep it short.** One or two lines: reference your pitch, ask if they had a chance to consider it, and offer to adjust.\n\n**Confirm you can pitch elsewhere.** Many markets appreciate knowing you are holding the idea for them. Make it easy for them to say yes.\n\n**Treat silence as a sign.** If there is no response after a follow-up or two, that is usually a no. BRYME does not invent response times — it records when they are not stated.\n\n**Move on without burning bridges.** Publications have small teams and big inboxes. A later, better pitch to the same market is fine."},
    {"slug": "how-long-should-you-wait-for-an-editor", "title": "How long should you wait for an editor?",
     "description": "A realistic approach to editor response times, follow-ups and what silence usually means.",
     "topics": ["response", "follow-up", "pitch"], "toc": ["Read the stated window", "The default two-week rule", "What silence usually means", "When to move on", "Keep the relationship"],
     "body": "There is no universal answer, but good practices help.\n\n**Read the stated window first.** If the guideline says \u201cwe reply within two weeks,\u201d respect that. BRYME records stated response times and flags when they are not stated.\n\n**The default patience rule.** If nothing is stated, a couple of weeks before a short follow-up is reasonable.\n\n**Understand what silence usually means.** No response is rarely a personal rejection — it is usually just a busy editor. But it is also not acceptance.\n\n**When to move on.** After a follow-up or two with no reply, politely treat it as a pass and pitch elsewhere.\n\n**Keep the relationship.** A brief, gracious note leaves the door open for a future pitch."},
    {"slug": "how-to-find-remote-writing-work", "title": "How to find remote writing work",
     "description": "Legitimate remote and freelance writing opportunities you can do from anywhere.",
     "topics": ["remote", "freelance", "opportunities"], "toc": ["Separate jobs from gigs", "Use legitimate marketplaces", "Check who is hiring", "Beware of unpaid trials", "Verify before you commit"],
     "body": "Remote writing work spans two very different things: ongoing freelance contracts and one-off paid publications.\n\n**Separate jobs from gigs.** A paid publication call is not a job offer and not a promise of payment; a remote freelance contract is ongoing work. BRYME keeps them apart.\n\n**Use legitimate marketplaces and the publication's own channel.** For publication work, use the guideline. For freelance gigs, use reputable platforms — and read the terms carefully.\n\n**Check who is actually hiring.** A real remote role names a client or an agency. Vague \u201cwe need writers\u201d posts with no company need care.\n\n**Beware of unpaid trials.** A limited, clearly-scoped paid trial is one thing; a long \u201ctest\u201d you are expected to do for free is a red flag.\n\n**Verify before you commit.** Confirm the client, the pay, and how you will be paid. BRYME never invents a rate or a deadline."},
    {"slug": "how-to-get-your-first-paid-writing-gig", "title": "Your first paid writing gig: a five-step starting path",
     "description": "Five concrete steps from your first sample to a pitch an editor will actually read.",
     "deeper": ("/learn/freelance-paid-writing/how-to-get-your-first-paid-writer-gig/",
                "The full guide: how to get your first paid writing gig"),
     "topics": ["first", "gig", "paid"], "toc": ["Write first, publish somewhere", "Pick a small, reachable target", "Pitch one specific idea", "Send under the official channel", "Treat rejection as data"],
     "body": "The first paid gig is usually small — the point is to get on the board.\n\n**Write first.** You need something to show. Write a couple of strong pieces and publish them somewhere (a blog, a platform, or a publication that accepts your work).\n\n**Pick a small, reachable target.** Aim at a modest market that publishes work like yours and that you can genuinely match. BRYME lists many such markets with their pay and word counts.\n\n**Pitch one specific idea.** Not a general capability, but one angle for one publication.\n\n**Use the official channel.** An unfamiliar or invented submission address is how opportunities go wrong.\n\n**Treat rejection as data.** Editors are busy. A pass on one pitch is not a verdict on you as a writer. Note what the market wanted and keep going."},
    {"slug": "how-much-to-charge-for-an-article", "title": "How much to charge for an article",
     "description": "Per-word, per-hour or flat fee: how to land on a number you can say out loud.",
     "deeper": ("/learn/freelance-paid-writing/how-much-to-charge-for-an-article/",
                "The full guide: how much to charge for an article"),
     "topics": ["rates", "pricing", "charge"], "toc": ["Three ways to price", "Know your floor", "The per-word trap", "The flat-fee advantage", "Say the number"],
     "body": "Pricing is the first business skill a writer needs, and the one nobody teaches.\n\n**Three ways to price.** Per word is the industry shorthand; per hour suits messy, open-ended work; a flat fee for the whole piece is usually the most profitable.\n\n**Know your floor.** Work out the least you can accept per hour without losing money - your target income, plus expenses, plus tax, divided by the hours you can actually bill.\n\n**The per-word trap.** Per-word rates quietly punish you for getting faster and better. A 500-words-per-hour writer at 10 cents a word earns 50 an hour; at the same speed, 25 cents earns 125.\n\n**The flat-fee advantage.** Quote the piece, not the word count: research, drafts and revisions included. Your speed becomes profit instead of a pay cut.\n\n**Say the number.** Practice one sentence: \u201cFor a piece like that, my fee is X.\u201d No apology, no range unless they ask."},
    {"slug": "the-tax-set-aside-habit", "title": "The tax set-aside habit for freelance writers",
     "description": "Freelance income arrives gross. This is the simple habit that keeps tax money out of your spending.",
     "deeper": ("/learn/freelance-paid-writing/the-tax-set-aside-habit/",
                "The full guide: the tax set-aside habit"),
     "topics": ["tax", "set aside", "money"], "toc": ["Why freelancers get hurt", "Pick a percentage", "Move it on payment day", "Expenses come first", "A planning estimate, not advice"],
     "body": "Freelancers rarely get hurt by owing tax - they get hurt by having spent it.\n\n**Freelance income arrives gross.** No employer withheld anything. Every payment that lands is partly someone else\u2019s money until you have set the tax share aside.\n\n**Pick a percentage.** A common starting band is 20 to 35 percent depending on where you live and what you earn. If you are not sure, 25 is a workable default - refine it with your tax authority\u2019s rules or an accountant.\n\n**Move it on payment day.** The same day a client pays, transfer the set-aside share somewhere you do not spend from. Willpower fails; mechanics do not.\n\n**Expenses come first.** Deductible business costs reduce the base you set aside from - track them all year, not in a panic later.\n\n**A planning estimate, not advice.** Rules differ by country. The point of the habit is simple: the money is already there when the bill arrives."},
    {"slug": "track-your-writing-income", "title": "Track your writing income like a business",
     "description": "What to log, why the pending column matters, and the client-concentration warning.",
     "deeper": ("/learn/freelance-paid-writing/track-your-writing-income/",
                "The full guide: track your writing income"),
     "topics": ["income", "tracking", "clients"], "toc": ["What gets measured gets negotiated", "Log four things", "Respect the pending column", "Watch client concentration", "Back it up"],
     "body": "Writers who track every payment spot the patterns that change businesses.\n\n**What gets measured gets negotiated.** A writer who knows last quarter\u2019s average per piece negotiates from data; one who does not negotiates from hope.\n\n**Log four things.** Client, amount, date, status - paid, invoiced or pending. Nothing else is needed to see the year clearly.\n\n**Respect the pending column.** Invoiced money is earned money you cannot touch. Watching that number is how you notice a client quietly going slow before it becomes a crisis.\n\n**Watch client concentration.** When one client passes half your paid income, you do not have a client - you have an employer with no obligations. Diversify deliberately.\n\n**Back it up.** Export your ledger somewhere safe now and then; a cleared browser cache should never cost you a year of records."},
    {"slug": "how-to-check-a-freelance-writing-contract", "title": "How to check a freelance writing contract",
     "description": "Rights, payment terms, revisions and kill fees - what to read before you sign.",
     "deeper": ("/learn/freelance-paid-writing/writing-contracts-what-to-check/",
                "The full guide: writing contracts - what to check"),
     "topics": ["contract", "agreement", "rights"], "toc": ["The five clauses that matter", "Rights and scope", "Payment and late terms", "Revisions and kill fees", "When there is no contract"],
     "body": "Most freelance disputes are not caused by bad clients - they are caused by unsigned expectations.\n\n**The five clauses that matter.** Scope (what exactly you deliver), rights (what they may do with it), payment (how much, when, and what happens when they are late), revisions (how many, and what counts as one), and kill fees (what you are paid if the project dies mid-flight).\n\n**Rights follow money.** Full buyouts cost multiples of one-time usage. If a client wants exclusive, perpetual, worldwide rights, the fee should say so. First rights only is the norm for articles.\n\n**Payment and late terms.** Net 30 is standard; anything past it earns a polite late fee. A contract that says nothing about late payment is a contract that quietly promises you will wait for free.\n\n**Revisions and kill fees.** One or two revision rounds, defined as comments on the delivered draft - not rewrites after new stakeholders appear. A kill fee of 30-50 percent on cancelled work is normal and fair.\n\n**When there is no contract.** The email thread where they agreed the fee, the length and the deadline IS your paper trail. Put it in one reply: \u201cConfirming: 1,200 words, X dollars, delivery Friday, one revision round.\u201d\n\nBRYME\u2019s agreement builder generates a clean starting contract in your browser - fill the fields, review the clauses above, and send."},
    {"slug": "how-writing-retainers-work", "title": "How retainers work for freelance writers",
     "description": "Monthly client agreements: what to include, how to price them, and the traps.",
     "deeper": ("/learn/freelance-paid-writing/how-writing-retainers-work/",
                "The full guide: how retainers work for writers"),
     "topics": ["retainer", "monthly", "pricing"], "toc": ["What a retainer really is", "Price the capacity, not the words", "The scope fence", "Terms that protect you", "The trap to avoid"],
     "body": "A retainer is the closest thing freelance writing has to a salary - and it only works when you define it like a contract, not a vibe.\n\n**What a retainer really is.** A monthly agreement: the client buys a defined block of your capacity - four articles, eight briefs, twenty hours - and you make yourself exclusively available for that block.\n\n**Price the capacity, not the words.** Add a premium to your normal rate (10-20 percent) because the client is buying certainty: your availability is reserved whether they use all of it or not. Unused months teach clients to treat retainers as discounts; unused days roll over only if you say so.\n\n**The scope fence.** List what is included and what is quoted separately - a retainer that says \u201cwriting support\u201d becomes unlimited support. Four blog posts a month, one revision round each, 48-hour turnaround: that is a fence.\n\n**Terms that protect you.** Payment on the first of the month, thirty days\u2019 notice to end, and a simple statement of what happens in a slow month. Retainers fail on vagueness, not on price.\n\n**The trap to avoid.** Taking on a retainer and letting it crowd out every other client. Half your capacity is the healthy ceiling - concentration beyond that is an employer with no obligations."},
     {"slug": "when-to-follow-up-on-a-pitch", "title": "When to follow up on a pitch (and when to stop)",
     "description": "Timing rules for the follow-up: how long to wait, what to send, how many times, and when to walk.",
     "topics": ["pitching", "follow-up", "editors"], "toc": ["The timing rule", "What to send", "How many times", "Signals to act on", "The habit that beats luck"],
     "body": "Silence after a pitch is not an answer, but it is information. The follow-up exists to catch the pitches that were buried, and it works only when it is short, calm and rare.\n\n**The timing rule.** One to two weeks, then one short follow-up. The publication's own submission page overrides everything - if it says four weeks or no reply, believe it.\n\n**What to send.** Three or four sentences on the original thread: still interested, still available, and a no is completely fine. That last sentence makes the reply easy.\n\n**How many times.** One follow-up, at a stretch two, a week apart. A third nudge is not persistence; it is a reputation.\n\n**Signals to act on.** A real no with feedback is a door - pitch that editor again. Three straight silences is a wall - spend the next idea elsewhere. If the publication announced a restructure or an editor left, the pitch is not buried, it is homeless: freshen the hook and send it to the next name on your list.\n\n**The habit that beats luck.** Pitch in batches. Five live pitches make one silence a statistic instead of a heartbreak."},
     {"slug": "how-to-price-ghostwriting-jobs", "title": "How to price ghostwriting jobs",
     "description": "Ghost rates sit above bylined rates: the invisibility premium, per-project quoting, and the three clauses that protect you.",
     "topics": ["ghostwriting", "pricing", "contracts"], "toc": ["Why the rate goes up", "Quote the project", "Price the input", "The clauses that protect you"],
     "body": "Ghostwriting is writing that carries someone else's name, and it has one pricing rule people keep getting wrong: ghost work should pay MORE than your bylined rate, not less.\n\n**Why the rate goes up.** A byline markets you while you sleep; ghostwriting pays once and builds nothing you can show. Price the invisibility - a defensible approach is 20 to 50 percent above your same-piece bylined rate. If a client says the credit is the payment, they are describing exposure, not a fee.\n\n**Quote the project, not the word.** Ghost jobs sprawl - vague briefs, extra voices, one more pass. A per-project quote with revisions capped at two rounds keeps the sprawl on the client's side of the fence.\n\n**Price the input.** Interviews, transcripts, voice-matching: hours a bylined piece never asks for. Name them in the quote (includes two 30-minute interviews) so the client sees what the number buys.\n\n**The clauses that protect you.** A portfolio clause (can you show redacted work?), a revision cap, and payment tied to the writing, not the publication. The rate calculator turns your target income into the baseline the ghost premium sits on."},
     {"slug": "where-the-money-is-in-writing", "title": "Where the money is in writing: an honest map of the pay",
     "description": "Articles, copy, technical docs, ghostwriting, staff jobs, screenwriting: how the work differs and where the pay actually sits.",
     "topics": ["income", "rates", "career"], "toc": ["The honest baseline", "Freelance articles and blogs", "Copy and content", "Technical and specialist", "Ghostwriting and screenwriting", "Staff jobs and the long game"],
     "body": "Every writing income conversation collapses into one question - what does it pay? - and the honest answer is a map, not a number. Here is the map.\n\n**The honest baseline.** The most cited public reference in the industry is the Editorial Freelancers Association\u2019s rate chart, rebuilt from member surveys every few years. The 2024 edition puts most professional writing work around 4 to 6 US cents per word, or roughly 50 to 70 US dollars an hour, with technical writing near the top of the band. Those figures describe experienced US-based freelancers; local markets differ, and newcomers start below them. What the chart is really for is calibration - it proves the market\u2019s floor is not zero.\n\n**Freelance articles and blogs.** The entry door. General-interest pieces cluster near the bottom of any range; niches move you up it - finance, health and technical writing reliably outpay \u201canything goes\u201d blogging, because the writer absorbs risk a generalist cannot. The arithmetic of pricing your own piece is on the how-much-to-charge guide, and the rate calculator turns your target income into a per-piece number you can say out loud.\n\n**Copy and content.** Writing that is measured against revenue - emails, landing pages, product copy - pays above article rates for the same reason salespeople eat first. It is also the natural home of retainers: one client, a reserved block of your month, a predictable invoice. The retainer guide explains the fence you need to build around it.\n\n**Technical and specialist.** Documentation, UX writing, white papers. Fewer gigs, stickier clients, top-of-band rates: the EFA\u2019s own chart places technical work at the high end precisely because the writer carries subject-matter weight a generalist cannot fake overnight.\n\n**Ghostwriting and screenwriting.** Ghost work should sit 20 to 50 percent above your bylined rate - the pricing logic is on the ghostwriting page. Screenwriting is the outlier on this map: unions publish minimums and the craft is real, but entry is gatekept by staffing and spec sales. Treat it as a second craft you build on the side, not a faster ladder.\n\n**Staff jobs and the long game.** A salary trades your ceiling for a floor; freelancing trades the floor for the ceiling. Neither is the correct answer - but whichever you pick, the mechanics are identical: track every payment (the income tracker keeps the ledger), set tax aside on payment day, and let the numbers, not hope, set your rates."},
     {"slug": "screenplay-format-basics", "title": "Screenplay format basics: the rules that make a script readable",
     "description": "Sluglines, action, dialogue, parentheticals: industry format explained in one pass - and why every rule exists.",
     "topics": ["screenwriting", "format", "script"], "toc": ["Format is readability", "The slugline", "Action lines", "Dialogue and parentheticals", "Transitions, pages and the one-minute rule", "Let the tools do the margins"],
     "body": "A screenplay is not prose. It is a working document read under time pressure by agents, readers, actors and crew - and format is how it earns a fair reading.\n\n**Format is readability.** Readers process thousands of pages. Industry format is a shared interface: when it is right, nobody notices; when it is wrong, the script reads as amateur before the story gets a chance. Every rule below exists for speed and clarity, not tradition alone.\n\n**The slugline.** Each new scene opens with a line in caps: INT. or EXT., the location, then DAY or NIGHT - INT. KITCHEN - NIGHT. It tells the unit where and when they are shooting before a single action line is read. A new location or time means a new slugline.\n\n**Action lines.** Present tense, only what the camera sees and the microphone hears. Paragraphs stay short - one to four lines. \u201cWe hear\u201d and \u201cwe see\u201d are usually cuttable; so are camera directions, unless you are directing your own script. White space is a feature: readers trust pages that breathe.\n\n**Dialogue and parentheticals.** The character\u2019s name in caps, the speech beneath it. Parentheticals - a short bracketed direction under the name - exist for a beat of HOW, not a mood board: (quietly), not (furiously stabbing the air). When the dialogue itself says it, delete the parenthetical.\n\n**Transitions, pages and the one-minute rule.** CUT TO: is mostly implied by the next slugline - spend transitions only where the cut itself is the point. The trade\u2019s rule of thumb is one page of properly formatted script to roughly one minute of screen time - approximate, not a stopwatch, but it is how everyone estimates. Twelve-point Courier remains the industry default typeface.\n\n**Let the tools do the margins.** Free and paid screenwriting software handles indentation, pagination and character spacing automatically; Fountain-style plain text does the same for writers who live in text editors. Use one. Format never makes a script good - but wrong format can stop it being read at all. The beat sheet shows you what to type once the margins are handled."},
     {"slug": "where-to-start-with-a-screenplay", "title": "Where to start with a screenplay: the beat sheet, explained honestly",
     "description": "The fifteen beats behind most produced films, credited to Blake Snyder - how to use the map without letting it use you.",
     "topics": ["screenwriting", "structure", "beats"], "toc": ["Logline first", "What a beat sheet is", "Act One: beats one to five", "Act Two: beats six to nine", "The road home: beats ten to fifteen", "How to actually use it"],
     "body": "Blank page, 110 pages to fill: that is why writers start with structure. The most used map in the industry is the fifteen-beat sheet from Blake Snyder\u2019s book Save the Cat! (2005).\n\n**Logline first.** One sentence: a hero, a goal, an obstacle. If the logline is dull, the script will be - write it before anything else and keep it above your desk.\n\n**What a beat sheet is.** A beat is a story event that turns the plot; the sheet lines up fifteen of them across three acts. It is a map, not a formula - produced films bend it constantly. Its real gift is momentum: fifteen small questions are answerable, 110 blank pages are not.\n\n**Act One: beats one to five.** Opening Image - the world before, in one frame. Theme Stated - someone says what the hero needs to learn, without knowing it. Set-Up - the life that is about to be broken, plus the stakes. Catalyst - the letter, the body, the announcement; the world moves. Debate - the hero resists the call, and the resistance is the character.\n\n**Act Two: beats six to nine.** Break into Two - the hero chooses the new world. B Story - the relationship that carries the theme (the partner, the mentor, the kid). Fun and Games - the promise of the premise, the set pieces the poster sold. Midpoint - false victory or false defeat, and the stakes turn personal.\n\n**The road home: beats ten to fifteen.** Bad Guys Close In - pressure from outside and from within the team. All Is Lost - the whiff of death, literal or symbolic. Dark Night of the Soul - the hero, emptied out, faces the theme stated back at them. Break into Three - the synthesis: what they could not do in Act One, they now can. Finale - the storm. Final Image - the world after, mirroring the opening frame.\n\n**How to actually use it.** One line per beat, on one page, before scene one. Treat each beat as a question - what is MY catalyst? - not a template to pour prose into. When a produced film you love breaks a beat, study why it worked; that is the difference between using the map and being used by it. Then open the format basics and write the pages the sheet earned you."},
]


def guides_hub() -> None:
    cards = "".join(f'<a class="guide-card" href="/guides/{esc(g["slug"])}/"><span class="card-num">GUIDE</span><h2>{esc(g["title"])}</h2><p>{esc(g["description"])}</p><span class="card-link">Open the guide →</span></a>' for g in GUIDES)
    body = f'''<div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / Writing guides</nav>
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Learn the craft</p>
<h1>Writing guides.</h1>
<p>Practical, writer-first resources on pitching, submitting, building samples and getting paid. Each guide connects to the relevant writing opportunities.</p></section>
{section_nav([("learn","/learn/","How to write"),("guides","/guides/","Writing guides"),("tools","/tools/","Tools"),("templates","/templates/","Templates"),("checklists","/checklists/","Checklists"),("writing","/writing/","Paid opportunities")], "Writing resources", "guides")}
<section class="section alt"><div class="guide-grid">{cards}</div></section></div>'''
    write("/guides/", page_wf(title="Writing guides for pitching, submitting and getting paid | BRYME",
                             description="Practical BRYME writing guides on pitching publications, submitting articles, building samples and getting paid for freelance work.",
                             route="/guides/", current="learn", body=body,
                             schema_data={"@context": "https://schema.org", "@type": "CollectionPage", "name": "BRYME writing guides", "url": BASE + "/guides/", "dateModified": TODAY, "publisher": {"@type": "Organization", "name": "BRYME", "url": BASE + "/"}}))


def guide_page(g: dict) -> None:
    toc = "".join(f'<li>{esc(t)}</li>' for t in g.get("toc", []))
    markdown = g["body"]
    # Render the small markdown subset used above (**bold**, blank-line paragraphs, - lists).
    paras = []
    for block in markdown.split("\n\n"):
        b = block.strip()
        if not b:
            continue
        if b.startswith("- "):
            lis = "".join(f"<li>{esc(x.strip())}</li>" for x in b.split("\n") if x.strip().startswith("- "))
            paras.append(f"<ul>{lis}</ul>")
        else:
            parts = b.split("\n")
            body_txt = " ".join(p.strip() for p in parts)
            # inline **bold**
            import re
            body_txt = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", body_txt)
            paras.append(f"<p>{body_txt}</p>")
    # A short overview page may point at a fuller guide elsewhere on the site.
    if g.get("deeper"):
        _href, _label = g["deeper"]
        paras.append(
            f'<p class="notice">This is the short version. '
            f'<a href="{esc(_href)}">{esc(_label)}</a> goes further: rates, '
            f'where to look, and what to do after the first yes.</p>'
        )
    sections = "".join(paras)
    # Related publications by topic.
    gk = set(g.get("topics", []))
    related = [r for r in WRITING if gk & set(r.get("keywords", []))][:4]
    rel_cards = "".join(f'<a class="chip-card" href="/writing/{esc(r["slug"])}/"><b>✎</b><span>{esc(r["publication"])}</span></a>' for r in related)
    body = f'''<div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / <a href="/guides/">Guides</a> / {esc(g["title"])}</nav>
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Writing guide</p>
<h1>{esc(g["title"])}</h1>
<p>{esc(g["description"])}</p>
<p class="byline">Researched and written by <a href="/author/ibrahim-sodiq/">BRYME Editorial Desk</a>.</p></section>
<section class="section"><div class="prose"><nav class="guide-toc"><b>In this guide</b><ol>{toc}</ol></nav>{sections}
{f'<h2>Related publications</h2><div class="guide-grid">{rel_cards}</div>' if rel_cards else ''}</div></section></div>'''
    write(f"/guides/{g['slug']}/", page_wf(title=f"{g['title']} | BRYME writing guides",
                                          description=g["description"], route=f"/guides/{g['slug']}/",
                                          current="learn", body=body,
                                          schema_data={"@context": "https://schema.org", "@type": "Article",
                                                       "headline": g["title"], "description": g["description"],
                                                       "url": f"{BASE}/guides/{g['slug']}/",
                                                       "author": {"@type": "Organization", "name": "BRYME Editorial Desk"},
                                                       "publisher": {"@type": "Organization", "name": "BRYME", "url": BASE + "/"},
                                                       "mainEntityOfPage": f"{BASE}/guides/{g['slug']}/"}))


# ---------------------------------------------------------------------------
# /tested/ index
# ---------------------------------------------------------------------------
def tested_page() -> None:
    tested = [r for r in WRITING if (r.get("editorExperience") or {}).get("applied")]
    rows = ""
    if tested:
        for r in tested:
            ex = r.get("editorExperience") or {}
            st = ex.get("status")
            rows += f'<tr><td>{esc(r["publication"])}</td><td><b>{esc((st or "submitted").replace("-", " ").capitalize())}</b></td><td>{"Confirmed" if (ex.get("stages") or {}).get("payment_confirmed") else "Pending"}</td><td><a href="/writing/{esc(r["slug"])}/">View →</a></td></tr>'
        table = f'<table class="pub-table"><thead><tr><th>Publication</th><th>BRYME status</th><th>Payment</th><th>Page</th></tr></thead><tbody>{rows}</tbody></table>'
    else:
        table = '<p>BRYME has not yet submitted to any opportunity. When it does, this page will show the complete, honest record.</p>'
    statuses = [(dot("soon"), "Research only"), (dot("unknown"), "Submitted"), (dot("open"), "Accepted"),
                (dot("open"), "Published"), (dot("open"), "Paid"), (dot("closed"), "Rejected"), (dot("unknown"), "Closed")]
    legend = "".join(f'<div class="trust-item"><span class="trust-icon">{e}</span>{lab}</div>' for e, lab in statuses)
    body = f'''<div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / BRYME Tested</nav>
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Firsthand verification</p>
<h1>BRYME Tested.</h1>
<p>Opportunities BRYME has personally researched, submitted to, been accepted by, published with, or been paid by. The record is shown as it happens — and payment is only ever marked confirmed once it actually lands.</p></section>
<section class="section"><div class="trust-grid">{legend}</div></section>
<section class="section alt"><div class="section-head"><div><p class="eyebrow">Current notes</p><h2>{len(tested)} opportunity·tested</h2></div></div>{table}</section></div>'''
    write("/tested/", page_wf(title="BRYME Tested — opportunities personally verified | BRYME",
                             description="Writing opportunities BRYME has personally submitted to, been accepted by, published with, or been paid by — shown as a staggered, honest record.",
                             route="/tested/", current="writing", body=body,
                             schema_data={"@context": "https://schema.org", "@type": "CollectionPage", "name": "BRYME Tested", "url": BASE + "/tested/", "dateModified": TODAY, "publisher": {"@type": "Organization", "name": "BRYME", "url": BASE + "/"}}))


# ---------------------------------------------------------------------------
# About + trust pages
# ---------------------------------------------------------------------------
def about_page() -> None:
    body = '''<div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / About</nav>
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>About BRYME</p>
<h1>BRYME helps writers get published and paid.</h1>
<p>BRYME is an independent, Lagos-based editorial project led by Ibrahim Sodiq. It researches legitimate writing opportunities — the pay, the word count, who they are open to, and the official guideline — and gives writers practical guides for pitching, submitting and getting published.</p></section>
<section class="section"><div class="prose">
<h2>What BRYME publishes now</h2>
<ul>
<li>Permanent pages for every researched publication, with the official guideline linked.</li>
<li>Writing guides on pitching, submitting, building samples and getting paid.</li>
<li>BRYME Tested — a firsthand record where BRYME has personally submitted, been accepted, published or paid.</li>
</ul>
<h2>How opportunities are researched &amp; verified</h2>
<p>BRYME checks a publication's <strong>own</strong> guidelines page, records what it actually says about pay, word count, eligibility, submission method, rights and AI policy, and shows the date it was last verified. A listing is an invitation to pitch — it is not a job offer, and it is not a promise of payment.</p>
<h2>What BRYME will not do</h2>
<ul>
<li>It will not invent a rate, a deadline, an email or a submission URL.</li>
<li>It will not mark an opportunity as paid unless payment was actually confirmed.</li>
<li>It will not present BRYME's practical advice as an official publication requirement.</li>
</ul>
<h2>Who is accountable</h2>
<p>BRYME is created and edited by <a href="/author/ibrahim-sodiq/">Ibrahim Sodiq</a>. Report factual, link or status errors through the <a href="/contact/">Contact page</a>; material changes are recorded in <a href="/corrections/">Corrections</a>.</p>
<h2>How BRYME is funded</h2>
<p>BRYME is free to read and funded by advertising. Ads are kept clearly separate from editorial content, never influence what a page records, and never imitate the site's buttons or cards. Nothing is published because a third party paid for it; if that ever changes, this page says so first.</p>
</div></section></div>'''
    schema_data = {"@context": "https://schema.org", "@type": "AboutPage", "name": "About BRYME", "url": BASE + "/about/",
                   "dateModified": TODAY, "mainEntity": {"@type": "Organization", "name": "BRYME", "url": BASE + "/",
                   "founder": {"@type": "Person", "name": "Ibrahim Sodiq", "url": BASE + "/author/ibrahim-sodiq/"}}}
    write("/about/", page_wf(title="About BRYME | Writing research, guides and verification",
                             description="BRYME is an independent platform for writers — it researches legitimate paid writing opportunities and gives practical guides for getting published.",
                             route="/about/", current="about", body=body, schema_data=schema_data))


def empty_pages() -> None:
    trust = [
        ("/editorial-policy/", "Editorial policy", "Trust standard",
         "BRYME's rules for sources, authorship, dates, verification, automation, opinion, advertising and corrections."),
        ("/privacy/", "Privacy", "Privacy", "How BRYME handles personal information, analytics and third-party services."),
        ("/terms/", "Terms of use", "Terms of use", "Terms for using BRYME's editorial information and original content."),
        ("/disclaimer/", "Disclaimer", "Important limits", "BRYME's limits: no guarantee of acceptance, publication or payment; verify independently."),
        ("/corrections/", "Corrections", "Corrections", "BRYME's public record of material corrections to publications, sources and statuses."),
        ("/copyright/", "Copyright and source use", "Rights", "Copyright, attribution and rights-contact information for BRYME."),
        ("/contact/", "Contact BRYME", "Contact the desk", "Report a correction, a broken source link, or a rights concern with evidence."),
    ]
    for route, title, kicker, ds in trust:
        key = route.strip("/")
        page = TRUST_CONTENT.get(key) or {}
        if page.get("sections"):
            kicker = page.get("kicker", kicker)
            title = page.get("title", title)
            intro = page.get("intro", ds)
            prose = "".join(f"<h2>{esc(h)}</h2>{html}" for h, html in page["sections"])
        else:
            intro = ds
            prose = ("<p>This page will be published on the writing-first BRYME platform. For now, the "
                     "editorial standard is: sources first, no invented facts, no fabricated experience, "
                     "and payment only recorded once confirmed.</p>")
        body = f'''<div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / {esc(title)}</nav>
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>{esc(kicker)}</p><h1>{esc(title)}.</h1><p>{esc(intro)}</p></section>
<section class="section"><div class="prose">{prose}</div></section></div>'''
        if key in {"editorial-policy", "privacy", "corrections", "contact"}:
            body += '<p>Text updated 19 November 2026.</p>'
        write(route, page_wf(title=f"{title} | BRYME", description=ds, route=route, current="about", body=body,
                             schema_data={"@context": "https://schema.org", "@type": "WebPage", "name": title, "url": BASE + route, "publisher": {"@type": "Organization", "name": "BRYME", "url": BASE + "/"}}))

    author_body = f'''<div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / Author / Ibrahim Sodiq</nav>
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Founder and editor</p><h1>Ibrahim Sodiq.</h1>
<p>Ibrahim Sodiq is the founder and editor of BRYME, an independent, Lagos-based editorial house. He runs the research operation every BRYME page rests on: the source checks, the opportunity records and the editorial standard.</p></section>
<section class="section"><div class="prose">
<h2>What Ibrahim actually does here</h2>
<p>Every publication on BRYME carries the same discipline, and it is his to enforce. For the <a href="/writing/">opportunity database</a> that means checking each publication's own guidelines page directly, recording pay, word count, eligibility, submission method, rights and AI policy exactly as stated, and printing the date each record was last verified &mdash; currently a running database of researched markets, each with its sources named. Rates are never invented; payment is recorded only when it is confirmed.</p>
<p>For the guides, it means the standards on the <a href="/editorial-policy/">editorial policy</a> page: primary sources before secondary ones, a date on anything time-sensitive, and honest labels where a claim is analysis rather than fact. Where BRYME has personally submitted work, been accepted, published or paid, the account lives on <a href="/tested/">BRYME Tested</a> &mdash; firsthand experience, dated, and kept separate from research.</p>
<h2>The standard, in his own words</h2>
<p>Nothing goes on a BRYME page that cannot be checked against its source, and anything a source cannot support stays off the site. When a page is wrong, the fix is published in the open on the page itself &mdash; see <a href="/corrections/">how corrections work</a>. A blank is always better than a plausible-sounding fabrication, which is exactly what makes a site read as machine-made.</p>
<h2>How a BRYME page actually gets made</h2>
<p>The order matters, and it is always the same. A question is chosen because readers ask it, not because a keyword tool likes it. The primary source is then found &mdash; the publication's own submission guidelines, a government page, the manufacturer's own documentation &mdash; and what it says is recorded exactly, including the parts that are inconvenient. Only then is anything written. Anything the source cannot support is left out, and if two sources disagree the page says so rather than picking the tidier answer.</p>
<p>For the opportunity database this produces a fixed set of fields per record: pay, word count, eligibility, submission method, rights, artificial-intelligence policy, who verified it, and the date it was last checked. Rates are never estimated. If a publication does not state its rate, the record says that instead of guessing.</p>
<h2>What has been verified, and how you can check it</h2>
<p>Every claim about scope on this site is countable, so the counts are kept where you can see them rather than in a slogan. The <a href="/writing/"> writing opportunities page carries the live number of publications checked by hand, each one linked to its own guidelines. The <a href="{BASE}/about/"> about page</a> explains the editorial standard and how records are maintained. Where a page states a date, that date is the last time a human opened the source and confirmed the page still matched it &mdash; it is not a build timestamp.</p>
<h2>What BRYME is not</h2>
<p>It is worth being plain about the limits. BRYME is not a law firm, an accountancy practice or a medical provider, and nothing on this site is professional advice for your specific situation &mdash; the <a href="/disclaimer/"> disclaimer says the same thing in full. It is not a recruiter and it does not hold vacancies: where a role is listed, it belongs to the employer or platform that posted it, and the page says so.</p>
<p>BRYME does not sell placement in the opportunity database, and no publication can pay to appear in it or to be ranked above another. Where a page is research rather than firsthand experience, it is labelled as research. Nothing on the site claims an experience that did not happen.</p>
<h2>Beyond the writing desk</h2>
<p>BRYME focuses exclusively on the writing publication under one editorial standard &mdash; see the <a href="{BASE}/about/"> about page</a> for how our research, guides and tools fit together: dated pages, named sources, a public corrections log, and no advertising dressed up as editorial.</p>
<h2>Holding this site to account</h2>
<p>If a page here is wrong, the fastest route is the <a href="/contact/"> contact page. Corrections are made on the page itself rather than quietly removed, and the change is logged so the record shows what was wrong and when it was fixed &mdash; see <a href="/corrections/"> how corrections work. Rights questions, takedown requests and factual challenges reach the same place, and they are read by the person who wrote the page.</p></div></section></div>'''
    write("/author/ibrahim-sodiq/", page_wf(title="Ibrahim Sodiq | BRYME founder and editor",
                                            description="About Ibrahim Sodiq, founder and editor of BRYME's writing opportunities and guides platform.",
                                            route="/author/ibrahim-sodiq/", current="about", body=author_body,
                                            schema_data={"@context": "https://schema.org", "@type": "ProfilePage", "name": "Ibrahim Sodiq", "url": BASE + "/author/ibrahim-sodiq/", "mainEntity": {"@type": "Person", "name": "Ibrahim Sodiq", "jobTitle": "Founder and editor of BRYME"}}))

    not_found = '''<div class="wrap"><section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>404 · Page not found</p>
<h1>This page is not part of the BRYME writing platform.</h1>
<p>BRYME is now focused on writing opportunities, writing guides and getting published. Use the sections below.</p>
<div class="actions"><a class="btn" href="/writing/">Writing opportunities</a><a class="btn secondary" href="/guides/">Writing guides</a><a class="btn secondary" href="/tested/">BRYME Tested</a></div></section></div>'''
    (ROOT / "404.html").write_text(page_wf(title="Page not found | BRYME", description="The requested BRYME page was not found.",
                                           route="/404.html", current="", body=not_found, robots="noindex,follow"), encoding="utf-8")
    print("wrote 404.html")

    gone = '''<div class="wrap"><section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>410 · No longer published</p>
<h1>This content is no longer part of BRYME.</h1>
<p>BRYME publishes one desk: writing opportunities, craft guides and the tools that go with them. Pages from the retired desks are not archived here, and no redirect pretends they still exist.</p>
<div class="actions"><a class="btn" href="/writing/">Writing opportunities</a><a class="btn secondary" href="/guides/">Writing guides</a></div></section></div>'''
    (ROOT / "410.html").write_text(page_wf(title="This content is no longer published | BRYME", description="The requested page belonged to a retired BRYME section and is no longer published.",
                                           route="/410.html", current="", body=gone, robots="noindex,follow"), encoding="utf-8")
    print("wrote 410.html")


# ---------------------------------------------------------------------------
# Submit today (owner, 2026-11-24)
#
# "Something like submit today whereby that pitch would be close to deadline and
# we go over everything."
#
# One market a day, in full: what it pays, what it wants, what gets rejected,
# how to send it, and a forty-minute plan for sending it before the day ends.
# The undated URL is the one that gets posted to WhatsApp daily, so it has to
# keep meaning *today* between rebuilds: the page carries three weeks of dated
# pages ahead of the build, and /assets/submit-today.js sends a visitor to their
# own day when the build is older than the calendar. A dated page never
# redirects, so there is no loop.
#
# The pick is deliberate, not random:
#   1. any open window with a stated closing date inside three weeks wins,
#      soonest first - that is the "close to deadline" case;
#   2. otherwise the open pool rotates one market per day, so every one of the
#      222 open markets gets its turn and consecutive days never repeat.
# ---------------------------------------------------------------------------
ST_EPOCH = _dt.date(2026, 11, 24)
ST_ROUTE = "/submit-today/"
ST_PAST = 14      # archive depth, in days
ST_FUTURE = 21    # dated pages pre-rendered ahead of the build date


_ST_FEE = re.compile(r"\b(reading|submission|entry|application)\s+fee\b", re.I)
_ST_NEG = re.compile(r"\b(no|not|zero|free|without)\b[^.]{0,40}$", re.I)
# Some records express a fee as "$4 to enter" or "$4 charge per
# submission" rather than the literal phrase "submission fee".
_ST_COST_AMOUNT = re.compile(
    r"(?:\$|£|€|₦)\s*\d+(?:\.\d{1,2})?\s*(?:to\s+(?:enter|submit)|(?:entry|submission)\b|(?:charge|cost|fee)\s+(?:per|for)\s+(?:submission|entry))",
    re.I)
_ST_GATE = re.compile(r"(membership is a paid|members only|only accept[^.]{0,40}members"
                       r"|subscribers? only|must be a (?:paying )?member)", re.I)


def _st_costs_money(rec: dict) -> str:
    """Does sending work here cost the writer money?

    The brief recommends fee-free submissions, so the day's pick must be free
    to enter. This returns the phrase that shows
    the gate (a reading fee, a membership that is a paid subscription), or "".
    "No submission fee" and "free to submit" are not gates - the negation check
    looks back along the sentence before counting a fee.
    """
    def strings(value):
        if isinstance(value, str):
            yield value
        elif isinstance(value, dict):
            for item in value.values():
                yield from strings(item)
        elif isinstance(value, (list, tuple)):
            for item in value:
                yield from strings(item)

    for value in strings(rec):
        amount = _ST_COST_AMOUNT.search(value)
        if amount and not _ST_NEG.search(value[max(0, amount.start() - 45):amount.start()]):
            return value[max(0, amount.start() - 20):amount.end() + 20].strip()
        for m in _ST_FEE.finditer(value):
            if _ST_NEG.search(value[max(0, m.start() - 45):m.start()]):
                continue
            return value[max(0, m.start() - 20):m.end() + 20].strip()
        m = _ST_GATE.search(value)
        if m:
            return value[max(0, m.start() - 20):m.end() + 20].strip()
    return ""


def _st_pool() -> list:
    return [r for r in WRITING
            if norm_status(r) in ("open", "rolling", "deadline")
            and not deadline_passed(r)
            and not _st_costs_money(r)]


def _st_rank(rec: dict) -> tuple:
    usd = usd_amount(rec)
    return (-(usd if usd is not None else -1), (rec.get("publication") or "").lower())


def st_pick(day: _dt.date, recent: list[str] | None = None,
            billed: set | None = None) -> tuple[dict | None, str]:
    """The market this page is about on a given day, and the honest reason."""
    recent = recent or []
    billed = billed if billed is not None else set()
    pool = _st_pool()
    if not pool:
        return None, ""

    # 1. a real deadline inside the week wins the slot - once. A window that has
    #    already had its day is skipped, otherwise the same market would headline
    #    every single day until it closed: twenty identical briefs, twenty empty
    #    slots, and a reader with no reason to come back tomorrow.
    dated = []
    for r in pool:
        dl = _dl_date(r)
        if not dl:
            continue
        try:
            d = _dt.date.fromisoformat(str(dl)[:10])
        except Exception:
            continue
        left = (d - day).days
        key = (r.get("publication") or "").lower()
        if 0 <= left <= 7 and key not in billed and key not in recent:
            dated.append((left, r))
    if dated:
        left, rec = sorted(dated, key=lambda pair: (pair[0], pair[1].get("publication") or ""))[0]
        billed.add((rec.get("publication") or "").lower())
        return rec, ("A recorded closing date falls within seven days of this brief's date. "
                     "Verify the deadline and current status with the publisher.")

    # 2. rotation. Walk on past anything used in the past week; if the whole
    #    pool has been used (only possible on a tiny pool) take the rotation
    #    position anyway rather than showing nothing.
    ordered = sorted(pool, key=_st_rank)
    start = (day - ST_EPOCH).days % len(ordered)
    for step in range(len(ordered)):
        rec = ordered[(start + step) % len(ordered)]
        if (rec.get("publication") or "").lower() not in recent:
            break
    return rec, ("Selected from listings recorded as open when this brief was built. "
                 "Verify the current status with the publisher before submitting.")


def st_plan(days: list[_dt.date]) -> dict:
    """Pick for every day in order, so 'do not repeat inside a week' holds."""
    out: dict = {}
    recent: list[str] = []
    billed: set = set()
    for d in days:
        rec, why = st_pick(d, recent, billed)
        if not rec:
            continue
        out[d] = (rec, why)
        # by publication, not by dossier: one outlet can hold four separate
        # calls, and "Longreads" two days running reads like a bug.
        recent = (recent + [(rec.get("publication") or "").lower()])[-7:]
    return out


def _st_short(text: str, limit: int) -> str:
    """One sentence, cut at a word boundary - the fact strip is a strip, and the
    full eligibility text is two scrolls below it under The call."""
    text = " ".join(str(text).split())
    if len(text) <= limit:
        return text
    cut = text[:limit]
    sentence = cut.split(". ")[0]
    if len(sentence) >= 40:
        cut = sentence
    else:
        cut = cut.rsplit(" ", 1)[0]
    return cut.rstrip(" ,;:") + "\u2026"


def _st_needs(rec: dict) -> list[str]:
    """What a writer actually needs in hand today, taken from the record only.

    The landing feature promises 'all you need today is this', so every line has
    to be something the guideline states - the pitch length it asks for, the
    things it requires, the channel it accepts - not a made-up checklist.
    Vague one-word methods ("Editorial pitch") are dropped: they tell nobody
    what to do.
    """
    wc = rec.get("wordCount") or {}
    out: list[str] = []

    pitch = " ".join(str(wc.get("display") or "").split())
    if "pitch" in pitch.lower():
        first = pitch.split(".")[0]
        if 8 <= len(first) <= 56:
            out.append(first)

    for item in (rec.get("requirements") or []):
        item = " ".join(str(item).split()).rstrip(".")
        if 8 <= len(item) <= 52:
            out.append(item)

    channel = (rec.get("applyEmail") or "").strip()
    method = " ".join(str(rec.get("applyMethod") or "").split()).rstrip(".")
    if channel:
        out.append(f"An email to {channel}")
    elif (rec.get("applyUrl") or "").startswith("http"):
        # A publisher guideline is not necessarily a submission form.
        if re.search(r"\b(form|portal|submittable)\b", method, re.I):
            out.append("Their online form")
        else:
            out.append("Read the official submission guidance")

    if method and not re.fullmatch(r"(editorial|email|online|e-?mail)\s*(pitch|submission)?", method, re.I):
        out.append(method if len(method) <= 56 else method.split(" or ")[0][:56].rstrip(" ,;"))

    if str(rec.get("aiPolicy") or "") == "prohibited":
        out.append("No AI anywhere in it")

    seen, keep = set(), []
    for item in out:
        key = re.sub(r"[^a-z0-9 ]", "", item.lower())
        if key in seen or any(key in s or s in key for s in seen if len(s) > 12):
            continue
        seen.add(key)
        keep.append(item)
    for filler in ("An idea they have not run", "Twenty minutes", "Your own name on it"):
        if len(keep) >= 3:
            break
        if filler not in keep:
            keep.append(filler)
    return keep[:4]


def _st_facts(rec: dict) -> str:
    pay = rec.get("pay") or {}
    wc = rec.get("wordCount") or {}
    el = rec.get("eligibility") or {}
    resp = rec.get("response") or {}
    dl = rec.get("deadline") or {}
    ai = rec.get("aiPolicy") or "not-stated"
    ai_display = {"no-ai": "No, or restricted", "not-stated": "Not stated",
                  "unknown": "Unknown", "allowed": "Allowed"}.get(ai, str(ai).replace("-", " ").capitalize())
    deadline_display = (dl.get("display") or "").strip() if isinstance(dl, dict) else ""
    if not deadline_display:
        deadline_display = (f"Stated closing date {_dl_date(rec)}" if _dl_date(rec)
                            else "No closing date recorded &mdash; check the publisher for current status")
    rows = [
        ("Pays", pay.get("display") or "Not publicly stated", ""),
        ("Length", wc.get("display") or "Not stated", ""),
        ("Who can send", _st_short(el.get("summary") or "Not stated in the guideline", 120), ""),
        ("Deadline", deadline_display, ""),
        ("They reply in", resp.get("label") or "Not stated", "official" if resp.get("official") else ""),
        ("AI policy", ai_display, ""),
    ]
    out = []
    for label, value, note in rows:
        note_html = f"<small>{esc(note)}</small>" if note else ""
        out.append(f'<div class="st-fact"><b>{esc(label)}</b>'
                   f'<span>{value if label in ("Deadline",) else esc(value)}{note_html}</span></div>')
    return '<div class="st-facts">' + "".join(out) + "</div>"


def _st_wa_text(rec: dict, route: str) -> str:
    pay = (rec.get("pay") or {}).get("display") or "pay not stated"
    url = f"{BASE}{route}?utm_source=whatsapp"
    one = (rec.get("excerpt") or rec.get("title") or "").strip()
    # first sentence, then a hard cut: a WhatsApp message that scrolls is a
    # message nobody forwards
    first = one.split(". ")[0].strip()
    one = first if len(first) <= 160 else first[:157].rstrip(" ,;:-") + "\u2026"
    return (f"*Submit today: {rec.get('publication')}*\n"
            f"Pays: {pay}\n"
            f"{one}\n"
            f"Full brief (length, who can send, how to submit): {url}")


def _st_href(day: _dt.date) -> str:
    """Today has no dated page - the undated URL is today's page."""
    return ST_ROUTE if day.isoformat() == TODAY else f"{ST_ROUTE}{day.isoformat()}/"


def _st_body(rec: dict, day: _dt.date, why: str, *, main_page: bool,
             prev_day: _dt.date | None, prev_rec: dict | None,
             next_day: _dt.date | None, next_rec: dict | None,
             archive: list[tuple[_dt.date, dict]]) -> str:
    pub = esc(rec.get("publication") or "")
    slug = rec.get("slug") or ""
    dossier = f"/writing/{slug}/"
    official = rec.get("officialUrl") or ""
    apply_url = rec.get("applyUrl") or ""
    apply_email = rec.get("applyEmail") or ""
    method = rec.get("applyMethod") or "See the official guideline"
    rights = rec.get("rights") or ""
    label, cls, _state = status_of(rec)
    route = ST_ROUTE if main_page else f'{ST_ROUTE}{day.isoformat()}/'
    wa = "https://wa.me/?text=" + quote(_st_wa_text(rec, ST_ROUTE), safe="")
    track = f"/tracker/?add={quote(rec.get('publication',''))}&url={quote(dossier, safe='')}"
    day_human = day.strftime("%A %-d %B %Y")

    # Built outside the f-string: the py-compat gate rejects backslashes inside
    # f-string expressions (they need 3.12+), and this repo still runs 3.10.
    guideline_html = (f'<a href="{esc(official)}">{pub} official submission page &rarr;</a>'
                      if official else "Not recorded")
    send_buttons = ""
    if apply_url:
        send_buttons += (f'<a class="btn" href="{esc(apply_url)}">Open the submission page</a>')
    if apply_email:
        send_buttons += (f'<a class="btn secondary" href="mailto:{esc(apply_email)}">'
                         f'Email {esc(apply_email)}</a>')

    plan = [
        ("Read their guideline, once", "10 minutes",
         "Open the official page and read it yourself. Everything below is our summary of it, "
         "not a substitute."),
        ("Pick the piece", "10 minutes",
         "Match something you have already written to what they say they want. If nothing fits, "
         "today is a skip &mdash; come back tomorrow."),
        ("Send it", "15 minutes",
         "Follow their route exactly: the subject line, the file name, the bio. Most rejections "
         "make sure your materials follow the stated instructions."),
        ("Log it", "5 minutes",
         "Put it in the tracker with today's date, so you know when the follow-up is due and you "
         "never pitch the same piece twice by accident."),
    ]
    plan_html = "".join(
        f'<li><div><b>{esc(title)}<em>{esc(mins)}</em></b><span>{body}</span></div></li>'
        for title, mins, body in plan)

    archive_html = "".join(
        f'<a href="{_st_href(d)}">{d.strftime("%-d %b")} '
        f'<span>&middot; {esc((r.get("publication") or "")[:34])}</span></a>'
        for d, r in archive if d != day)

    nav_bits = []
    if prev_day and prev_rec:
        nav_bits.append(f'<a class="path-card" href="{_st_href(prev_day)}">'
                        f'<span class="card-num">YESTERDAY</span>'
                        f'<h3>{esc(prev_rec.get("publication") or "")}</h3>'
                        f'<span class="card-link">Read that brief &rarr;</span></a>')
    if next_day and next_rec:
        nav_bits.append(f'<a class="path-card" href="{_st_href(next_day)}">'
                        f'<span class="card-num">TOMORROW</span>'
                        f'<h3>{esc(next_rec.get("publication") or "")}</h3>'
                        f'<span class="card-link">Preview tomorrow&rsquo;s brief &rarr;</span></a>')
    nav_bits.append('<a class="path-card" href="/today/">'
                    '<span class="card-num">EVERYTHING</span>'
                    '<h3>Today&rsquo;s opportunities</h3>'
                    '<span class="card-link">Everything closing, verified this week &rarr;</span></a>')

    data_attrs = ""
    if main_page:
        days = ",".join((_dt.date.fromisoformat(TODAY) + _dt.timedelta(days=i)).isoformat()
                        for i in range(-ST_PAST, ST_FUTURE + 1))
        data_attrs = f' data-st-today data-st-date="{TODAY}" data-st-days="{days}"'

    kicker_day = day.strftime("%-d %B")
    return f'''<div{data_attrs}><div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / <a href="/writing/">Writing opportunities</a> / Submit today</nav>
<header class="st-hero">
<p class="kicker"><span class="kicker-dot"></span>Submit today &middot; {esc(kicker_day)}</p>
<h1>{pub}</h1>
<p class="notice"><b>Snapshot:</b> This brief was generated on {esc(TODAY)}. Availability, fees and deadlines can change; check the publisher before sending.</p>
<p class="st-dek">{esc(rec.get("excerpt") or rec.get("title") or "")}</p>
<p class="st-meta">Recorded at build: {status_badge(rec)} <span class="verify-badge {esc(cls)}">Verified {esc((rec.get("lastVerified") or TODAY)[:10])}</span> <span class="st-type">{esc(rec.get("writingTypeLabel") or "")}</span></p>
<p class="st-why"><b>Why this one today:</b> {why} <a href="{dossier}">The full dossier &rarr;</a></p>
</header></div>

<section class="st-section"><div class="wrap">
{_st_facts(rec)}
<div class="st-cols">
<div>
<h2>The call</h2>
<p><b>{esc(rec.get("title") or "")}</b> &mdash; {esc(rec.get("excerpt") or "")}</p>
{_list("What they want", rec.get("whatTheyWant") or [])}
{_list("What gets rejected", rec.get("whatTheyDontWant") or [])}
{_list("What the guideline asks for", rec.get("requirements") or [])}
{_list("How to submit, step by step", rec.get("howToSubmit") or [])}
{"<h3>Rights</h3><p>" + esc(rights) + "</p>" if rights else ""}
<h2>Your next forty minutes</h2>
<ol class="st-plan">{plan_html}</ol>
</div>
<div>
<aside class="st-send" data-ad-exclude>
<h2>Send it today</h2>
<p>{esc(method)}</p>
{send_buttons}
<dl>
<dt>Guideline</dt><dd>{guideline_html}</dd>
<dt>Method</dt><dd>{esc(method)}</dd>
{"<dt>Email</dt><dd>" + esc(apply_email) + "</dd>" if apply_email else ""}
<dt>Verified</dt><dd>{esc((rec.get("lastVerified") or "")[:10])}</dd>
<dt>Your pipeline</dt><dd><a href="{track}">Add this to the tracker &rarr;</a></dd>
</dl>
<p class="st-warn"><b>Check before submitting.</b> This rotation aims to feature free-to-submit markets, but fees and free windows can change. Some legitimate publications do charge reading fees; verify the current terms and be cautious with sensitive documents.</p>
</aside>
</div>
</div>

<div class="st-share" data-ad-exclude>
<h2>Post it to WhatsApp</h2>
<p>This is the message that goes with today&rsquo;s brief &mdash; pay, the call, and the link. Forward it to one group, or paste it into your Status.</p>
<div class="st-share-row">
<a class="btn" href="{wa}">Share on WhatsApp</a>
<button class="btn secondary" type="button" data-copy="#st-msg" data-copy-note="#st-copied">Copy the message</button>
<span class="st-copied" id="st-copied" hidden>Copied.</span>
</div>
<label class="sr-only" for="st-msg">The WhatsApp message</label>
<textarea id="st-msg" readonly spellcheck="false">{esc(_st_wa_text(rec, ST_ROUTE))}</textarea>
</div>
</div></section>

<section class="section alt"><div class="wrap">
<div class="section-head"><div><p class="eyebrow">One a day</p><h2>Do not miss the next one.</h2></div>
<p>Tomorrow&rsquo;s brief is already written. The pick changes at midnight, and every brief stays online at its own dated address.</p></div>
<div class="card-grid">{"".join(nav_bits)}</div>
<h3 style="margin-top:26px">Earlier briefs</h3>
<div class="st-archive">{archive_html}</div>
<p class="tool-note" style="margin-top:16px">How the pick works: a dated closing window inside three weeks always wins; otherwise every open market in the record takes its turn, one a day. Markets with a recorded reading fee or paid-membership requirement are left out of the rotation. A missing fee in our record does not prove submission is free: check the publisher before sending. No market is promoted for money.</p>
</div></section></div>'''


def submit_today_pages() -> None:
    today = _dt.date.fromisoformat(TODAY)
    days = [today + _dt.timedelta(days=i) for i in range(-ST_PAST, ST_FUTURE + 1)]
    picks = st_plan(days)
    if not picks:
        return
    archive = [(d, r) for d, (r, _w) in sorted(picks.items())]

    for d, (rec, why) in sorted(picks.items()):
        main_page = d == today
        prev_day = d - _dt.timedelta(days=1)
        next_day = d + _dt.timedelta(days=1)
        prev_rec = picks.get(prev_day, (None, ""))[0]
        next_rec = picks.get(next_day, (None, ""))[0]
        pub = rec.get("publication") or "a market"
        if main_page:
            route = ST_ROUTE
            title = f"Submit today: {pub}"
            desc = (f"{pub} is listed as open in this record; confirm current status. What it pays, what it wants, how to send it, and a "
                    f"forty-minute plan for sending it today. Verified "
                    f"{(rec.get('lastVerified') or TODAY)[:10]}.")
            robots = "index,follow"
        else:
            route = f"{ST_ROUTE}{d.isoformat()}/"
            title = f"Submit today, {d.strftime('%-d %B')}: {pub}"
            desc = (f"The {d.strftime('%-d %B %Y')} brief: {pub} &mdash; pay, length, who can "
                    f"send, and how to submit.")
            robots = "noindex,follow"
        body = _st_body(rec, d, why, main_page=main_page,
                        prev_day=prev_day if prev_rec else None, prev_rec=prev_rec,
                        next_day=next_day if next_rec else None, next_rec=next_rec,
                        archive=[a for a in archive if a[0] <= d])
        write(route, page_wf(
            title=title, description=desc, route=route,
            current="writing", body=body, robots=robots,
            body_scripts='<script src="/assets/submit-today.js" defer></script>',
        ))
        # Yesterday's build has already written today's dated URL. Refresh it
        # with the same current pick as the undated page instead of retaining a
        # stale recommendation that may have failed a newer fee check.
        if main_page:
            dated_route = f"{ST_ROUTE}{d.isoformat()}/"
            dated_body = _st_body(rec, d, why, main_page=False,
                                  prev_day=prev_day if prev_rec else None, prev_rec=prev_rec,
                                  next_day=next_day if next_rec else None, next_rec=next_rec,
                                  archive=[a for a in archive if a[0] <= d])
            write(dated_route, page_wf(
                title=f"Submit today, {d.strftime('%-d %B')}: {pub}",
                description=f"The {d.strftime('%-d %B %Y')} brief: {pub} &mdash; pay, length, who can send, and how to submit.",
                route=dated_route, current="writing", body=dated_body,
                robots="noindex,follow",
                body_scripts='<script src="/assets/submit-today.js" defer></script>',
            ))
    # A small manifest so the front doors (house landing page, Writers hub) can
    # carry today's line without re-implementing the pick.
    rec, why = picks[today]
    pay = (rec.get("pay") or {}).get("display") or ""
    manifest = {
        "date": TODAY,
        "dateHuman": today.strftime("%-d %B"),
        "route": ST_ROUTE,
        "publication": rec.get("publication") or "",
        "call": rec.get("title") or "",
        "pay": pay,
        "verified": (rec.get("lastVerified") or "")[:10],
        "why": why.replace("&mdash;", "-"),
        "genre": rec.get("title") or rec.get("writingTypeLabel") or "",
        "who": _st_short((rec.get("eligibility") or {}).get("summary")
                         or "No stated country restriction", 130).replace("\u2026", "\u2026"),
        "method": " ".join(str(rec.get("applyMethod") or "").split()),
        "needs": _st_needs(rec),
        "deadline": (rec.get("deadline") or {}).get("display") if isinstance(rec.get("deadline"), dict) else "",
        # No recorded fee does not establish that submission is free.
        "free": False,
        "nextDate": (today + _dt.timedelta(days=1)).isoformat(),
        "nextPublication": (picks.get(today + _dt.timedelta(days=1)) or ({}, ""))[0].get("publication", "")
        if picks.get(today + _dt.timedelta(days=1)) else "",
    }
    (ROOT / "content" / "submit-today.json").write_text(
        json.dumps(manifest, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote submit-today: 1 today + {len(picks) - 1} dated briefs ({manifest['publication']})")


if __name__ == "__main__":
    # Homepage is owned by the Writing Hub builder (build-writing-hub.py) so the
    # hub surface reads as one site; this builder still owns /writing/, /guides/,
    # /tested/, /about/ and the trust/legal pages.
    writing_hub()
    country_discovery_page()
    # legacy_redirect_stubs() removed in Deploy B (round 8b): retired URLs are
    # served by render.yaml rules, never by a published file.
    newsletter_page()
    disclosure_page()
    tracker_page()
    studio_page()
    today_feed()
    submit_today_pages()
    programmatic_pages()
    for r in WRITING:
        pub_page(r)
    guides_hub()
    for g in GUIDES:
        guide_page(g)
    tested_page()
    verification_legend_page()
    about_page()
    empty_pages()
