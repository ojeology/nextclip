#!/usr/bin/env python3
"""Ad bands - Adsterra-first monetization (owner decision 2026-10-03).

AdSense rejected the site after the 2026-10-01 cleanup; the owner pivoted the
house to Adsterra as the PRIMARY network, keeping AdSense as a possible later
pivot. This file wires every approved ad surface, all consent-gated, all
off-switchable from site.config.json with no code change.

WHAT SHIPS

  adsterra native banner - up to three placements per content page:
      top     just inside <main>, under the page header
      middle  after the median paragraph of the article body
      bottom  after </main> (the original band position)
  adsterra social bar   - owner's Social Bar snippet, before </body>
  adsterra display      - owner's classic banner snippet, in the body (55% of
                          <main>) and after </main> - two isolated iframes,
                          owner decision 2026-11-24
  adsense native band   - fallback; renders only if nativeSlotId is filled
  monetag in-page push  - zone from monetag.inPagePush, every eligible page view
  monetag vignette      - zone from monetag.vignette, every eligible page view
  monetag verification - configured meta tag on the canonical homepage only;
                         verification does not itself activate Monetag ads

WHY ONE ADSTERRA UNIT KEY PER PLACEMENT: Adsterra's native banner snippet is a
container div plus invoke.js, and the network identifies the install through
that pairing. Running one key in three containers means duplicate ids and an
unverifiable install - Adsterra support checks installs via View Page Source.
Each placement therefore resolves its OWN key/host from
adsterra.placements.<name>, falling back to the shared adsterra.key/host only
when the placement carries none. Create one Native Banner unit per placement
in the Adsterra dashboard and paste each unit's key/host; the slots are
already wired and the build does the rest.

WHY THE LOADER IS SERVER-RENDERED INTO THE HTML: Adsterra's support team
checks an install through "View page source". A loader added by client-side JS
never appears there, so the unit reads as not installed. The container div and
the data-ad-src pointer are both rendered here, div first, so the loader always
finds its container.

CONSENT: /assets/adsterra-loader.js loads each slot immediately outside the
EEA/UK/CH and only after granted ad consent inside them (see that file). The
gateConsent flag still exists; setting it false restores plain inline tags for
every visitor everywhere - read the loader's header before doing that.

MONETAG (owner decision 2026-10-06): two zones - In-Page Push and Vignette -
ship on EVERY eligible page view. Each indexable, non-stub page gets one hidden
marker per enabled zone plus the tag for /assets/monetag-loader.js, before
</body>. The markers carry the zone id and script URL, so site.config.json stays
the only place either is written and "View page source" shows both. The loader
is the only CSP-legal route (the dashboard snippet is inline) and applies the
same consent gate as the Adsterra loader. There is deliberately NO frequency cap
anywhere in the build or the loader: Vignette runs between page transitions,
which on this multi-page site means its script must be requested on every page
load, and how often an ad appears is Monetag's call. monetag.enabled is
independent of adsterra.enabled.

NEVER ON A NOINDEX PAGE: stub and soft-redirect pages are noindex precisely
because they carry no content of their own. Ads on contentless inventory is
the pattern that gets a site refused, so those pages are skipped. The guard
matches the robots meta tag, not the bare word. Monetag follows the same rule.

CSP: script-src 'self' https: with no unsafe-inline. Native-banner loaders are
external https scripts and the creatives render in https iframes, so nothing
here relaxes the policy. The social-bar and display snippets the owner pastes
are external scripts too; if a snippet needs inline script it must be refused,
not allowed by weakening CSP.

HOUSE RULES (docs/ADS.md): no placement may resemble a job card, employer link,
application button or navigation control. Popunders, forced redirects and
browser notification-permission prompts stay banned. Approved formats: Adsterra
Native Banner, Social Bar and classic display banner and - by the 2026-10-06
owner decision, which amends the older "no interstitials, no push" wording -
Monetag In-Page Push and Vignette. In-Page Push is drawn inside the page and
never asks for browser notification permission.
"""
from __future__ import annotations

import html
import json
import os
import pathlib
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BASES = (ROOT, ROOT / "public")

EXTRA_TIERS = ("ecosystem", "writers", "about", "privacy")

NOINDEX = re.compile(r'name=["\']robots["\'][^>]*content=["\'][^"\']*noindex', re.I)
NOCONTENT = re.compile(r'<meta[^>]+http-equiv=["\']refresh["\']', re.I)
MONETAG_META = re.compile(
    r'<meta\b(?=[^>]*\bname=["\']monetag["\'])[^>]*>', re.I
)

LABEL = "Advertisement"
PLACEMENTS = ("top", "middle", "bottom")
# Written by scripts/build-articles.py where the Articles layout wants the first
# unit. The mark survives injection (the unit is appended after it) so a rebuild
# strips and re-inserts instead of stacking a second band.
AD_ANCHOR = "<!--ba-ad-->"
LOADER_TAG = '<script src="/assets/adsterra-loader.js" defer></script>'

# --- Monetag (owner decision 2026-10-06) -------------------------------------
# One hidden marker per enabled zone, then the tag for the first-party loader.
# The loader reads data-ad-zone / data-ad-src off the markers; nothing about a
# zone is written anywhere but site.config.json.
MONETAG_MARK = 'data-adband="monetag"'
MONETAG_LOADER_TAG = '<script src="/assets/monetag-loader.js" defer></script>'
# (site.config.json key, marker unit name), in render order
MONETAG_UNITS = (("inPagePush", "inpage-push"), ("vignette", "vignette"))
MONETAG_ZONE_RE = re.compile(r"^[0-9]{4,12}$")
MONETAG_SRC_RE = re.compile(r"^https://[A-Za-z0-9.-]+/[A-Za-z0-9._~%+/-]+$")

# --- AdSense band (future pivot; renders only with a filled nativeSlotId) ----
ADSENSE_MARK = 'data-adband="adsense"'

ADSENSE_BAND = (
    '<aside class="adband" ' + ADSENSE_MARK + ' aria-label="' + LABEL + '">'
    '<style>'
    '.adband{margin:0;padding:24px 0 0}'
    '.adband-in{max-width:1100px;margin:0 auto;padding:0 20px}'
    '.adband-label{display:block;font:500 11.5px/1 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;'
    'letter-spacing:.14em;text-transform:uppercase;color:#8a8578;margin:0 0 10px}'
    '.adband .adsbygoogle{display:block;min-height:280px}'
    '.adband::before{content:"";display:block;max-width:1100px;margin:0 auto 24px;'
    'padding:0 20px;border-top:1px solid rgba(0,0,0,.08)}'
    '</style>'
    '<div class="adband-in">'
    '<span class="adband-label">' + LABEL + '</span>'
    '<ins class="adsbygoogle" style="display:block" '
    'data-ad-client="{client}" data-ad-slot="{slot}" '
    'data-ad-format="{fmt}" data-full-width-responsive="true"></ins>'
    '</div>'
    '</aside>'
    '<script src="/assets/ads-init.js" defer></script>'
)

# --- Adsterra native banner (per-placement) ----------------------------------
ADSTERRA_MARK = 'data-adband="adsterra"'

ADSTERRA_BAND = (
    '<aside class="adband-native" ' + ADSTERRA_MARK + ' data-placement="{placement}" '
    'aria-label="' + LABEL + '">'
    '<style>'
    '.adband-native{margin:0;padding:26px 0 0}'
    '.adband-native[data-placement="top"]{padding:14px 0 0}'
    '.adband-native .adband-in{max-width:1100px;margin:0 auto;padding:0 20px;overflow:hidden}'
    '.adband-native .adband-label{display:block;font:500 11.5px/1 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;'
    'letter-spacing:.14em;text-transform:uppercase;color:#8a8578;margin:0 0 10px}'
    '.adband-native .adband-slot{margin:0 auto;max-width:100%;min-height:0}'
    # Containment (2026-11-23): the band is its own stacking context, so a creative
    # that sets a large z-index still cannot paint or take taps above the masthead.
    '.adband-native{isolation:isolate}'
    # Unfilled (no creative, or blocked): draw nothing at all rather than an
    # 'Advertisement' label over an empty box.
    '.adband-native:has(.adband-slot:empty){display:none}'
    # Layout cost, measured not assumed (2026-11-19, /writers/writing/the-republic/):
    # when a creative arrives the band un-hides and the content below moves down
    # 284px, once. Reserving 250px in the slot does NOT remove that shift - a
    # display:none box reserves nothing - and un-hiding the band unconditionally
    # would put a labelled empty box on every page for every reader who blocks
    # ads. The owner's rule in docs/ADS.md is the deliberate choice here: no
    # void, at the cost of one bounded shift on the pages where an ad fills.
'.adband-native::before{content:"";display:block;max-width:1100px;margin:0 auto 26px;'
    'padding:0 20px;border-top:1px solid rgba(0,0,0,.08)}'
    '.adband-native[data-placement="top"]::before{display:none}'
    '</style>'
    '<div class="adband-in">'
    '<span class="adband-label">' + LABEL + '</span>'
    '<div class="adband-slot" id="container-{key}" '
    'data-ad-src="https://{host}/{key}/invoke.js"></div>'
    '</div>'
    '</aside>'
)

# Raw (ungated) loader, kept for adsterra.gateConsent = false only.
ADSTERRA_RAW_LOADER = ('<script async data-cfasync="false" '
                       'src="https://{host}/{key}/invoke.js"></script>')

# --- Adsterra classic display banner (owner unit, atOptions family) ----------
# The dashboard snippet pairs an inline `atOptions = {...}` config with an
# external invoke.js. The site CSP (script-src 'self' https:, no unsafe-inline)
# bans the inline half, so the band ships only the slot: /assets/adsterra-
# loader.js sets the atOptions object inside a dedicated iframe and loads
# invoke.js there, under the same consent gate as the native slots.
ADSTERRA_DISPLAY_MARK = 'data-adband="adsterra-display"'

ADSTERRA_DISPLAY_BAND = (
    '<aside class="adband-display" ' + ADSTERRA_DISPLAY_MARK +
    ' aria-label="' + LABEL + '">'
    '<style>'
    '.adband-display{margin:0;padding:26px 0 0}'
    '.adband-display .adband-in{max-width:1100px;margin:0 auto;padding:0 20px;overflow:hidden}'
    '.adband-display .adband-label{display:block;font:500 11.5px/1 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;'
    'letter-spacing:.14em;text-transform:uppercase;color:#8a8578;margin:0 0 10px}'
    '.adband-display .adband-slot-display{margin:0 auto;max-width:100%;border:0}'
    '.adband-display{isolation:isolate}'
    '.adband-display:has(.adband-slot-display:empty){display:none}'
    '.adband-display::before{content:"";display:block;max-width:1100px;margin:0 auto 26px;'
    'padding:0 20px;border-top:1px solid rgba(0,0,0,.08)}'
    '</style>'
    '<div class="adband-in">'
    '<span class="adband-label">' + LABEL + '</span>'
    '<div class="adband-slot adband-slot-display" data-ad-kind="display" '
    'data-ad-src="https://{host}/{key}/invoke.js" data-ad-key="{key}" '
    'data-ad-format="{format}" data-ad-width="{width}" data-ad-height="{height}" '
    'style="width:{width}px;height:{height}px;max-width:100%"></div>'
    '</div>'
    '</aside>'
)

# --- GAME BAND: a banner for the play pages ---------------------------------
# WHY THIS EXISTS
# The game pages were earning from the social bar and the site-wide top unit
# only, because the injector refuses to put a prose native band anywhere under
# /play/ - and it is right to refuse: those bands are placed by paragraph index,
# so on a game page they land between the question and the answer buttons, and
# a mistimed tap on a letter becomes an accidental ad click. That is the exact
# pattern networks refuse sites for.
#
# So this is a different shape of ad, written for a control surface:
#
#   1. IT SITS AT THE FOOT OF THE GAME, below the controls. Never between the
#      question and the answers, never beside the wheel, never in the tap path
#      of a letter.
#   2. IT RESERVES ITS HEIGHT BEFORE THE CREATIVE ARRIVES. This is the part that
#      matters most. Adsterra units do not hold their space while loading, so a
#      banner that appears late pushes everything below it down - and a player
#      mid-tap lands on the ad instead of the button they aimed at. The slot has
#      a fixed height from first paint, so the layout never moves under a thumb.
#   3. IT IS NOT STICKY, NOT ANCHORED, NOT AN INTERSTITIAL. It scrolls away with
#      the page. Nothing follows the player around the game.
#   4. IT KEEPS THE LABEL. A unit a player cannot tell from the game is the one
#      that gets the whole site punished.
#
# It renders only where a displayBanner unit is configured, so with no unit set
# nothing appears and no space is taken.
GAME_BAND_MARK = 'data-adband="game-display"'


def game_band(display: dict) -> str:
    """A foot-of-page banner sized and reserved for a game screen."""
    w = display.get("width") or 300
    h = display.get("height") or 250
    return (
        '<aside class="adband-game" ' + GAME_BAND_MARK +
        ' aria-label="' + LABEL + '">'
        '<style>'
        # The reserved box. Height is set here, not by the creative, so the
        # control row above it can never be pushed under a thumb.
        '.adband-game{margin:22px 0 0;padding:0;display:block}'
        '.adband-game .adband-in{max-width:1100px;margin:0 auto;padding:0 20px}'
        '.adband-game .adband-label{display:block;font:500 11.5px/1 ui-sans-serif,system-ui,'
        '-apple-system,"Segoe UI",Roboto,sans-serif;letter-spacing:.14em;'
        'text-transform:uppercase;color:#8a8578;margin:0 0 8px;text-align:center}'
        '.adband-game .adband-slot-game{margin:0 auto;max-width:100%;border:0;display:block;'
        'overflow:hidden}'
        # AN UNFILLED BAND MUST NOT RESERVE SPACE - the loader's mark, not just :empty.
        #
        # The :empty rule above was written for the native and display bands,
        # where the slot stays a real :empty until a creative paints. This band
        # is different: the loader appends the 300x250 iframe BEFORE invoke.js
        # runs, so the slot stops being :empty immediately and that rule can
        # never match. The result was a labelled 250px void on every game page -
        # exactly what the :empty rule existed to prevent.
        #
        # The loader marks such a slot data-ad-empty="1" and clears the mark if a
        # creative arrives late. Both selectors are needed: :empty for the units
        # the loader never touched, data-ad-empty for the ones it did.
        '.adband-game:has(.adband-slot-game:empty){display:none}'
        '.adband-game:has(.adband-slot[data-ad-empty]){display:none}'
        '</style>'
        '<div class="adband-in">'
        '<span class="adband-label">' + LABEL + '</span>'
        '<div class="adband-slot adband-slot-game" data-ad-kind="display" '
        'data-ad-src="https://{host}/{key}/invoke.js" data-ad-key="{key}" '
        'data-ad-format="' + str(display.get("format") or "iframe") + '" '
        'style="width:' + str(w) + 'px;height:' + str(h) + 'px;max-width:100%">'
        '</div>'
        '</div>'
        '</aside>'
    ).replace("{host}", display.get("host") or "").replace("{key}", display.get("key") or "")


ADSTERRA_SOCIAL_MARK = 'data-adband="adsterra-social"'

REVERT_RES = (
    re.compile(r'<aside class="adband" ' + ADSENSE_MARK + r'[\s\S]*?</aside>'
               r'<script src="/assets/ads-init\.js" defer></script>'),
    re.compile(r'<aside class="adband-native" ' + ADSTERRA_MARK +
               r'(?: data-placement="(?:top|middle|bottom)")?[\s\S]*?</aside>'),
    re.compile(r'<script src="/assets/adsterra-loader\.js" defer></script>'),
    re.compile(r'<script async data-cfasync="false" src="https://[^"]+/invoke\.js"></script>'),
    re.compile(r'<div data-adband="adsterra-social"[^>]*></div>'),
    re.compile(r'<aside class="adband-display" ' + ADSTERRA_DISPLAY_MARK +
               r'[\s\S]*?</aside>'),
    re.compile(r'<aside class="adband-game" ' + re.escape(GAME_BAND_MARK) +
               r'[\s\S]*?</aside>'),
    re.compile(r'<div ' + MONETAG_MARK + r'[^>]*></div>'),
    re.compile(r'<script src="/assets/monetag-loader\.js" defer></script>'),
)


def monetag_units(cfg: object) -> list[dict]:
    """Resolve the enabled, well-formed Monetag zones from site.config.json.

    A zone is rendered only when monetag.enabled and the unit's own enabled are
    both true and the zone id / script URL are well formed. An enabled but
    malformed unit stays off with a message rather than shipping a broken tag;
    scripts/validate-site-quality.js then fails the build because a configured
    unit is missing from the pages.
    """
    if not isinstance(cfg, dict) or not cfg.get("enabled", False):
        return []
    units: list[dict] = []
    for key, name in MONETAG_UNITS:
        unit = cfg.get(key) or {}
        if not isinstance(unit, dict) or not unit.get("enabled", False):
            continue
        zone = str(unit.get("zone") or "").strip()
        src = str(unit.get("script") or "").strip()
        if MONETAG_ZONE_RE.match(zone) and MONETAG_SRC_RE.match(src):
            units.append({"unit": name, "zone": zone, "src": src})
        else:
            print(f"ads: monetag.{key} is enabled but its zone/script is missing "
                  f"or malformed - unit stays off")
    return units


def monetag_block(units: list[dict]) -> str:
    """Hidden zone markers followed by the first-party loader tag."""
    block = "".join(
        '<div ' + MONETAG_MARK + ' data-ad-kind="monetag" data-ad-unit="' + u["unit"]
        + '" data-ad-zone="' + u["zone"]
        + '" data-ad-src="' + html.escape(u["src"], quote=True) + '" hidden></div>'
        for u in units)
    return block + MONETAG_LOADER_TAG


def config() -> dict:
    """Resolve the full ad state from site.config.json."""
    try:
        cfg = json.loads((ROOT / "site.config.json").read_text(encoding="utf-8"))
    except Exception as exc:                                    # pragma: no cover
        print(f"ads: could not read site.config.json ({exc}) - skipping")
        return {}

    ast = cfg.get("adsterra") or {}
    monetag = cfg.get("monetag") or {}
    verification = (str(monetag.get("verification") or "").strip()
                    if isinstance(monetag, dict) else "")
    # Monetag is resolved before the Adsterra early return below: its on/off
    # switch (monetag.enabled) is independent of adsterra.enabled.
    out: dict = {"gate": True, "natives": {}, "social": "", "display": "",
                 "adsense": None, "verification": verification,
                 "monetag": monetag_units(monetag)}
    if not ast.get("enabled", True):
        return out
    try:
        out["gate"] = bool(ast.get("gateConsent", True))
    except Exception:
        out["gate"] = True

    shared_key = str(ast.get("key") or "").strip()
    shared_host = str(ast.get("host") or "").strip().lstrip("/")
    placements = ast.get("placements") or {}
    for name in PLACEMENTS:
        p = placements.get(name) or {}
        if not p.get("enabled", False):
            continue
        key = str(p.get("key") or "").strip()
        host = str(p.get("host") or "").strip().lstrip("/")
        # Only the bottom placement may borrow the shared unit: Adsterra binds
        # invoke.js to one container per key, so top/middle sharing it would
        # duplicate the container id and render an unverifiable install.
        if not (key and host) and name == "bottom":
            key, host = shared_key, shared_host
        if key and host:
            out["natives"][name] = {"key": key, "host": host}
        else:
            print(f"ads: native placement '{name}' is enabled but has no unit "
                  f"key/host yet - slot stays off until the dashboard unit is "
                  f"pasted into site.config.json")

    social = ast.get("socialBar") or {}
    if social.get("enabled") and str(social.get("script") or "").strip():
        out["social"] = str(social["script"]).strip()
    display = ast.get("displayBanner") or {}
    if display.get("enabled"):
        dkey = str(display.get("key") or "").strip()
        dhost = str(display.get("host") or "").strip().lstrip("/")
        if dkey and dhost:
            out["display"] = {
                "key": dkey, "host": dhost,
                "format": str(display.get("format") or "iframe").strip() or "iframe",
                "width": int(display.get("width") or 300),
                "height": int(display.get("height") or 250),
                # 2026-11-24, owner decision: "ads should be placed on multiple
                # places of body, not just one". A second copy of the same
                # display unit goes inside the body. It is safe to repeat where
                # a native banner is not: the loader renders each display slot
                # inside its own iframe with its own atOptions, so two copies do
                # not fight over one container id.
                "inBody": bool(display.get("inBody", False)),
            }
        else:
            print("ads: displayBanner is enabled but has no unit key/host yet - "
                  "slot stays off until the dashboard unit is pasted into "
                  "site.config.json")

    ads = cfg.get("adsense") or {}
    if ads.get("enabled", True):
        client = str(ads.get("caId") or "").strip()
        slot = str(ads.get("nativeSlotId") or "").strip()
        if client and slot:
            out["adsense"] = {
                "client": client,
                "slot": slot,
                "fmt": str(ads.get("nativeFormat") or "auto").strip() or "auto",
            }
    return out


def apply_monetag_verification(t: str, value: str) -> str:
    """Ensure the Monetag verification meta appears once in a homepage head."""
    value = str(value or "").strip()
    if not value:
        return t

    tag = '<meta name="monetag" content="' + html.escape(value, quote=True) + '">'
    head = re.search(r"<head\b[^>]*>[\s\S]*?</head\s*>", t, re.I)
    if not head:
        raise ValueError("homepage has no complete <head> element")
    if MONETAG_META.findall(head.group(0)) == [tag]:
        return t

    # Replace rather than append so stale or duplicated tokens cannot survive a
    # rebuild. Attribute order and quote style are not significant in HTML.
    clean = MONETAG_META.sub("", t)
    head_end = re.search(r"</head\s*>", clean, re.I)
    return clean[:head_end.start()] + tag + "\n" + clean[head_end.start():]


def homepage_targets() -> list[Path]:
    """Return the source and staged copies of the canonical homepage only."""
    candidates = (
        ROOT / "index.html",
        ROOT / "public" / "index.html",
        ROOT / "ecosystem" / "hub" / "index.html",
    )
    return [p for p in candidates if p.is_file()]


def inject_monetag_verification(value: str) -> tuple[int, list[str]]:
    """Update homepage copies in place; generated HTML is never source-controlled here."""
    changed = 0
    problems: list[str] = []
    if not str(value or "").strip():
        return changed, problems

    publish_home = ROOT / "public" / "index.html"
    if not publish_home.is_file():
        return changed, ["public/index.html: published homepage is missing"]

    for f in homepage_targets():
        try:
            text = f.read_text(encoding="utf-8", errors="replace")
            updated = apply_monetag_verification(text, value)
        except Exception as exc:
            problems.append(f"{f.relative_to(ROOT)}: {exc}")
            continue
        if updated != text:
            f.write_text(updated, encoding="utf-8")
            changed += 1
    return changed, problems


# GAME SCREENS ARE NEVER A PROSE PAGE.
# /play/ is a game surface: a letter wheel, a timer, a row of answers. The
# injector places native units by paragraph index inside prose, so on a game
# page the "median paragraph" would land between the question and the answers,
# inside the play area, exactly where a mistimed tap turns into an accidental
# ad click. Nothing in this file may inject there. To be explicit rather than
# relying on the prose heuristic: whole trees are excluded from the walk.
#
# Ads still run on /play/ - the Adsterra units loaded by adsterra-loader.js are
# page furniture outside gameplay (and the top banner is a site-wide unit). This
# only stops the in-body native placement, not Adsterra itself.
GAME_TREES = ("play",)


def _is_game_route(route: str) -> bool:
    return route.startswith("/play/")


def _is_game_tree(rel: str) -> bool:
    return any(part in GAME_TREES for part in pathlib.PurePosixPath(rel).parts[:2])


def targets() -> list[Path]:
    seen: set[Path] = set()
    for base in BASES:
        if base.is_dir():
            for root, dirs, files in os.walk(base):
                dirs[:] = [d for d in dirs
                           if d not in ("node_modules", "_recovered", ".git")]
                if "index.html" in files:
                    seen.add(Path(root) / "index.html")
    for tier in EXTRA_TIERS:
        base = ROOT / tier
        if not base.is_dir():
            continue
        for root, dirs, files in os.walk(base):
            dirs[:] = [d for d in dirs
                       if d not in ("node_modules", "_recovered", ".git")]
            if "index.html" in files:
                seen.add(Path(root) / "index.html")
    # NOTE: play pages are intentionally IN this list. They skip the in-body
    # bands (see apply_page's game exemption) but they still receive the
    # Adsterra loader, because dropping them would remove a live unit from five
    # indexable pages rather than relocate it.
    return sorted(seen)


class _Enclosing(HTMLParser):
    """What element wraps a byte offset? Enough fidelity for ad placement.

    html.parser is forgiving about unclosed tags, which is what we want here:
    the answer we need is "is this position inside a card, a chip, a row or a
    list item", and a best-effort stack answers it without a full DOM.
    """

    VOID = {"br", "img", "meta", "link", "input", "hr", "source", "area", "col"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.stack: list[tuple[str, str, dict]] = []

    def handle_starttag(self, tag, attrs):
        if tag in self.VOID:
            return
        a = dict(attrs)
        self.stack.append((tag, (a.get("class") or ""), a))

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] == tag:
                del self.stack[i:]
                return


# Element names and class words that mean "this is a card, a chip, a row or a
# list cell". An advertisement dropped inside one of those reads as content of
# the same kind, which the house rules forbid (docs/ADS.md).
CARDISH = ("card", "chip", "tile", "grid", "cell", "item", "result",
           "-row", "row-", "_row", "rows-", "-rows")
# A real article body is an <article> too, so the tag alone is not evidence:
# these class words mean "this article is the reading column, not a card".
PROSE_HINT = ("prose", "body", "article", "post", "entry", "essay")


def inside_cardish(segment: str) -> bool:
    p = _Enclosing()
    try:
        p.feed(segment)
        p.close()
    except Exception:
        return False
    # The ad's PARENT decides how it lays out: only a flex/grid parent turns it
    # into a cell. Ancestors further up only contain that parent, so they are
    # not evidence of anything.
    if p.stack:
        tag, _cls, _attrs = p.stack[-1]
        cls = (_cls or "").lower()
        if tag in ("li", "td", "a", "button", "summary", "nav"):
            return True
        if tag == "article" and not any(h in cls for h in PROSE_HINT):
            return True
        if any(word in cls for word in CARDISH):
            return True
    # ...and anywhere in the stack: an ad inside a link would be clickable as
    # content (never), and one inside a list item or a summary is a list cell.
    for tag, _cls, attrs in p.stack:
        if tag in ("a", "button", "label", "li", "td", "summary", "nav",
                   "aside", "form", "figure", "blockquote"):
            return True
        # A page can fence off a region the layout depends on - a sticky panel, a
        # share box, anything where an ad would break the thing it sits inside.
        if "data-ad-exclude" in (attrs or {}):
            return True
    return False


def native_block(name: str, p: dict, gate: bool) -> str:
    band = (ADSTERRA_BAND
            .replace("{placement}", name)
            .replace("{key}", p["key"])
            .replace("{host}", p["host"]))
    if not gate:
        band += (ADSTERRA_RAW_LOADER.replace("{key}", p["key"])
                                    .replace("{host}", p["host"]))
    return band


def apply_page(t: str, state: dict, route: str = "") -> tuple[str, int]:
    # THE GAME EXEMPTION.
    # A game page is a control surface: a letter wheel, a timer, a row of answer
    # buttons. An in-body native band is placed by paragraph index in prose, so
    # on these pages it would land inside the play area - and a mistimed tap
    # near a unit is the one ad impression nobody should be able to make by
    # accident. So: no bands of any kind under /play/.
    #
    # Adsterra keeps running there. The loader and the shared top placement are
    # page furniture outside the game, and dropping them would quietly remove a
    # live unit from five indexable pages. The exemption is about placement, not
    # about switching the network off.
    if _is_game_route(route):
        added = 0
        if LOADER_TAG.strip() and LOADER_TAG not in t and state.get("gate"):
            t = t.replace("</body>", LOADER_TAG + "\n</body>", 1)
            added = 1

        # ONE game band, at the foot of the game, never inside the tap path.
        # It goes after the level map / controls block and before </main> so it
        # is the last thing on the page: a player reaches it by scrolling past
        # everything they came to use, and the reserved height means it cannot
        # move a button under a finger.
        display = state.get("display") or {}
        if (display.get("key") and state.get("gate")
                and GAME_BAND_MARK not in t):
            band = game_band(display)
            # WHERE EXACTLY.
            #
            # Before the level map, not at the very foot of </main>. The map is
            # a list of every level in the game and it is long - on a 390px
            # phone the band landed 1.7 to 2.2 screens down, and on a page the
            # player has already finished a level on, further still. A unit
            # nobody scrolls to earns nothing, which is the same as not being
            # there.
            #
            # This position is still outside the tap path by a wide margin: it
            # is below the answers, below the explanation and below the note,
            # and the reserved height means it cannot move any of them. What it
            # is above is only the level map - a navigation list nobody taps
            # mid-question.
            _mm = re.search(r'\n[ \t]*<div class="pl-map"', t)
            if _mm:
                t = t[: _mm.start()] + "\n" + band + t[_mm.start():]
            elif "</main>" in t:
                t = t.replace("</main>", band + "\n</main>", 1)
            elif "</body>" in t:
                t = t.replace("</body>", band + "\n</body>", 1)
            else:
                t += band
            added += 1

        # THE NATIVE BANNER THAT ALREADY FILLS ELSEWHERE.
        #
        # The owner's report was specific: the native placement earns on the
        # homepage and the games were running only the display unit, which
        # underperforms. Same zone, same key, same script, same loader - this
        # is the `top` placement from site.config.json, not a new zone.
        #
        # WHERE IT GOES, and why not the top:
        #   A game page's first screen is the game. A native band inserted
        #   above it is the one arrangement where a player taps an ad by
        #   accident while reaching for a letter, and that is the pattern
        #   networks punish sites for. So it goes at the natural break BELOW
        #   the play surface - directly after the game section, before the
        #   level map - which is where a player has stopped playing and is
        #   choosing what to do next.
        #
        # ONE instance per page. The marker makes a second run a no-op, and
        # check-play asserts the count.
        _natives = state.get("natives") or {}
        if (_natives.get("top") and state.get("gate")
                and ADSTERRA_MARK not in t):
            band = native_block("top", _natives["top"], state.get("gate"))
            _anchor = re.search(r'\n[ \t]*<div class="pl-map"', t)
            if _anchor:
                t = t[: _anchor.start()] + "\n" + band + t[_anchor.start():]
            elif "</main>" in t:
                t = t.replace("</main>", band + "\n</main>", 1)
            else:
                t += band
            added += 1

        # THE SOCIAL BAR BELONGS ON THE GAMES TOO.
        #
        # This branch used to return right here, so the only unit a game page
        # ever received was the in-flow display band, and that band is at the
        # foot of the page. The homepage - which runs the same loader - mounts
        # the Social Bar as a floating widget and that is the ad a visitor
        # actually sees on the games' sibling pages. Its absence here is why
        # the games looked unmonetised next to the homepage while every
        # placement check on our side passed.
        #
        # The marker div is hidden and the loader appends the network script
        # under the consent gate; the widget draws itself. Nothing about it
        # touches the tap path of the game - no reserved box, no reflow, no
        # element between a question and its answers.
        if state.get("social") and ADSTERRA_SOCIAL_MARK not in t:
            block = ('<div ' + ADSTERRA_SOCIAL_MARK + ' data-ad-kind="social" '
                     'data-ad-src="' + state["social"] +
                     '" hidden aria-hidden="true"></div>')
            if "</body>" in t:
                t = t.replace("</body>", block + "</body>", 1)
                added += 1

        return t, added

    """Insert every configured unit once; returns (new_text, bands_added).

    `route` is the page path. It exists for one rule: the desktop/mobile navigation
    on the Articles pages sits directly under <main>, so a native band inserted at the
    top of <main> lands in the first viewport. Those units do not reserve their height
    when the creative arrives, so the page - and every control above the story - moves
    down by up to 250px after load, and taps aimed at the header land on nothing. The
    Articles section therefore declines the `top` placement and keeps the in-flow ones.
    """
    for rx in REVERT_RES:
        t = rx.sub("", t)

    bands = 0
    gate = state["gate"]
    loader = False  # LOADER_TAG emitted at least once on this page

    natives = state["natives"]
    main_open = re.search(r"<main[^>]*>", t)

    # bottom band (also carries the shared gated loader when gating is on)
    if "bottom" in natives and t.count("</main>") == 1:
        block = native_block("bottom", natives["bottom"], gate)
        if gate:
            block += LOADER_TAG
            loader = True
        t = t.replace("</main>", "</main>" + block, 1)
        bands += 1

    # Anchored placement: the page named the spot (AD_ANCHOR), the layout wins.
    anchored = AD_ANCHOR in t
    if "top" in natives and anchored:
        block = native_block("top", natives["top"], gate)
        if gate and "bottom" not in natives:
            block += LOADER_TAG
            loader = True
        t = t.replace(AD_ANCHOR, AD_ANCHOR + block, 1)
        bands += 1

    # top band: after the page has introduced itself, not before it.
    #
    # Until 2026-11-24 this sat immediately inside <main>, so the first thing a
    # reader met - on a phone, the only thing in the first screen - was an
    # advertisement, before the headline or the three doors. The owner asked for
    # the introduction first and the ad a little further down, which is also
    # what every publication worth reading does: earn the attention, then sell.
    #
    # The rule: find the page's <h1>, then place the band after the section that
    # contains it - the hero, in practice. If a page has no <h1> inside <main>,
    # or no section close within a sane distance, fall back to the old position
    # rather than guessing at markup.
    if ("top" in natives and main_open and not anchored
            and not route.startswith("/writers/articles/")):
        block = native_block("top", natives["top"], gate)
        if gate and "bottom" not in natives:
            block += LOADER_TAG
            loader = True
        pos = main_open.end()
        m_body = re.search(r"<main[^>]*>([\s\S]*?)</main>", t)
        if m_body:
            start, end = m_body.start(1), m_body.end(1)
            h1 = t.find("<h1", start, end)
            if h1 != -1:
                close = t.find("</section>", h1, end)
                if close != -1 and close - start < 20000:
                    pos = close + len("</section>")
                # A hero section that wraps the whole page - the house landing
                # page is one - puts that band at the foot of the document.
                # If the anchor lands past 45% of <main>, use the first block
                # after the headline instead: introduction first, then the ad.
                if (pos - start) > 0.45 * (end - start):
                    first_p = t.find("</p>", h1, end)
                    if first_p != -1 and first_p - h1 < 6000:
                        pos = first_p + len("</p>")
                    else:
                        first_d = t.find("</div>", h1, end)
                        if first_d != -1 and first_d - h1 < 6000:
                            pos = first_d + len("</div>")
        t = t[:pos] + block + t[pos:]
        bands += 1

    # middle band, after the median paragraph of the main body
    if "middle" in natives and main_open:
        m = re.search(r"<main[^>]*>([\s\S]*?)</main>", t)
        if m:
            paras = [pm for pm in re.finditer(r"<p\b[\s\S]*?</p>", m.group(1))
                     if "adband" not in pm.group(0)]
            if len(paras) >= 4:
                mid = paras[len(paras) // 2]
                block = native_block("middle", natives["middle"], gate)
                if gate and "bottom" not in natives and "top" not in natives:
                    block += LOADER_TAG
                    loader = True
                insert_at = m.start(1) + mid.end()
                t = t[:insert_at] + block + t[insert_at:]
                bands += 1

    # AdSense native band (future pivot), after </main>
    if state["adsense"] and t.count("</main>") == 1:
        a = state["adsense"]
        block = (ADSENSE_BAND.replace("{client}", a["client"])
                             .replace("{slot}", a["slot"])
                             .replace("{fmt}", a["fmt"]))
        t = t.replace("</main>", "</main>" + block, 1)
        bands += 1

    # display banner, after </main>. Always loader-driven: the atOptions
    # config cannot ship inline (CSP), so adsterra-loader.js builds it inside
    # a dedicated iframe. When gating is off the native slots go raw, but the
    # display banner keeps the loader - consent-gating these formats is the
    # house rule and the loader is the only CSP-legal path to it.
    if state["display"] and t.count("</main>") == 1:
        d = state["display"]
        block = (ADSTERRA_DISPLAY_BAND
                 .replace("{key}", d["key"]).replace("{host}", d["host"])
                 .replace("{format}", d["format"])
                 .replace("{width}", str(d["width"]))
                 .replace("{height}", str(d["height"])))
        if not loader:
            block += LOADER_TAG
            loader = True
        t = t.replace("</main>", "</main>" + block, 1)
        bands += 1

    # display banner, inside the body (owner decision 2026-11-24).
    #
    # Same unit, second position: the loader gives every display slot its own
    # iframe, so a repeat is contained rather than a duplicate container id.
    # Rules: 55% of the way down <main>, at a real block boundary, never within
    # 2,500 characters of the top native band, and never on a page with fewer
    # than six paragraphs - an ad between two lines of text is worse than none.
    if state["display"] and state["display"].get("inBody") and main_open:
        d = state["display"]
        m_body2 = re.search(r"<main[^>]*>([\s\S]*?)</main>", t)
        at2 = -1
        if m_body2:
            start2, end2 = m_body2.start(1), m_body2.end(1)
            paras2 = [pm for pm in re.finditer(r"<p\b[\s\S]*?</p>", t[start2:end2])
                      if "adband" not in pm.group(0)]
            if len(paras2) >= 6 and "adband-display-mid" not in t[start2:end2]:
                # By byte position, not paragraph count: hubs pad the page with
                # hundreds of short teaser paragraphs, so an index at 60% of the
                # paragraph list can land at 90% of the page. 55% of the body
                # span puts the ad where a reader scrolling actually meets it.
                target2 = start2 + int((end2 - start2) * 0.55)
                # Split at the paragraph end NEAREST the target, not the next
                # one: a hub can run 80,000 characters between two </section>
                # closers, and "the next band end" then parks the ad at 81% of
                # the page. Nearest </p> keeps it where the reader is.
                # Prefer a band start - the opening of a new section, h2 or band
                # eyebrow - over a paragraph close. On a hub or the house landing
                # page the paragraphs are inside a CSS grid (pathways, shelves,
                # cards), and an ad dropped between two of them becomes a grid
                # cell: it would read as a card, which the house rules forbid.
                # Between bands it is a block on its own.
                bands_at = [start2 + bm.start() for bm in
                            re.finditer(r'<section\b|<div class="eyebrow"|<h2\b', t[start2:end2])]
                para_ends = [start2 + pm.end() for pm in re.finditer(r"</p>", t[start2:end2])]
                cands2 = sorted(bands_at + para_ends, key=lambda pos: abs(pos - target2))
                # Take the nearest boundary that is NOT inside a card, chip, row
                # or list cell: an ad there would read as one of the things it
                # sits between. Five tries, then leave the slot empty rather than
                # break a layout.
                for cand in cands2[:40]:
                    # A 20,000-character window is enough to see the cards this
                    # position sits between, and cheap to parse 40 times.
                    if inside_cardish(t[max(start2, cand - 20000):cand]):
                        continue
                    # Whole-document check for an unclosed <a>: a card link can
                    # open far above the window, and an ad inside a link is the
                    # one outcome worth paying a scan for.
                    if len(re.findall(r"<a\b", t[start2:cand])) > t.count("</a>", start2, cand):
                        continue
                    at2 = cand
                    break
                top_at = t.find('data-placement="top"', start2)
                if top_at != -1 and at2 != -1 and (at2 - top_at) <= 2500:
                    at2 = -1
        if at2 != -1:
            block2 = (ADSTERRA_DISPLAY_BAND
                      .replace('class="adband-display"', 'class="adband-display adband-display-mid"')
                      .replace("{key}", d["key"]).replace("{host}", d["host"])
                      .replace("{format}", d["format"])
                      .replace("{width}", str(d["width"]))
                      .replace("{height}", str(d["height"])))
            if not loader:
                block2 += LOADER_TAG
                loader = True
            t = t[:at2] + block2 + t[at2:]
            bands += 1

    # social bar, before </body>. Marker div only: the loader appends the
    # network's external script under the same consent gate, and the script
    # mounts its own floating widget. Same gate rule as the display banner.
    if state["social"] and "</body>" in t:
        block = ('<div ' + ADSTERRA_SOCIAL_MARK + ' data-ad-kind="social" '
                 'data-ad-src="' + state["social"] + '" hidden aria-hidden="true"></div>')
        if not loader:
            block += LOADER_TAG
            loader = True
        t = t.replace("</body>", block + "</body>", 1)
        bands += 1

    # monetag, before </body>: hidden zone markers + the first-party loader,
    # which applies the consent gate and appends each zone's external script.
    # Needs no <main>, so it rides on every page that reaches this function
    # (main() has already skipped noindex and meta-refresh stubs). It adds no
    # visible element and no inline script, so no layout and no CSP change.
    if state.get("monetag") and "</body>" in t:
        t = t.replace("</body>", monetag_block(state["monetag"]) + "</body>", 1)
        bands += len(state["monetag"])

    return t, bands


def revert() -> int:
    """Remove every injected unit. Undo for the activation test."""
    n = 0
    for f in targets():
        t = f.read_text(encoding="utf-8", errors="replace")
        if "data-adband" not in t:
            continue
        for rx in REVERT_RES:
            t = rx.sub("", t)
        f.write_text(t, encoding="utf-8")
        n += 1
    print(f"ads: reverted {n} file(s)")
    return 0


def main() -> int:
    if "--revert" in sys.argv:
        return revert()

    state = config()
    verification_updated, verification_problems = inject_monetag_verification(
        state.get("verification", "")
    )
    if verification_problems:
        print("ads: Monetag verification injection failed:")
        for problem in verification_problems:
            print(f"  {problem}")
        return 1
    if state.get("verification"):
        print(f"ads: Monetag verification present on homepage; "
              f"{verification_updated} homepage copy/copies updated")

    natives = state.get("natives", {})
    if not natives and not state.get("social") and not state.get("display") \
            and not state.get("adsense") and not state.get("monetag"):
        print("ads: nothing configured -> all bands stay off (0 pages touched)")
        return 0

    applied = skipped = problems = upgraded = 0
    total_bands = 0

    for f in targets():
        # London was published without ad placements. Indexing it must not
        # silently turn on ads there; monetisation is a separate owner decision.
        if f.relative_to(ROOT).as_posix() == "public/play/detective/london/index.html":
            continue
        try:
            t = f.read_text(encoding="utf-8", errors="replace")
        except Exception:
            continue
        had_band = "data-adband" in t
        if NOINDEX.search(t) or NOCONTENT.search(t):
            if had_band:
                for rx in REVERT_RES:
                    t = rx.sub("", t)
                f.write_text(t, encoding="utf-8")
            problems += 1
            continue
        # Files can live in the routed source tree OR in the published mirror.
        # Without stripping the "public/" segment, a play page's route resolves
        # to "/public/play/" and every route-based policy - including the game
        # exemption below - silently fails to match. That is how three in-body
        # native units landed on the games in the first run.
        rel = f.relative_to(ROOT).as_posix()
        if rel.startswith("public/"):
            rel = rel[len("public/"):]
        route = "/" + rel.replace("/index.html", "/")
        new_t, bands = apply_page(t, state, route)
        if new_t == t:
            if had_band:
                skipped += 1
            continue
        f.write_text(new_t, encoding="utf-8")
        total_bands += bands
        if had_band:
            upgraded += 1
        else:
            applied += 1

    summary = ", ".join(f"{n}: {p['key'][:8]}..." for n, p in sorted(natives.items()))
    monetag = ", ".join(f"{u['unit']}: zone {u['zone']}" for u in state.get("monetag", []))
    print(f"ads: wired {total_bands} unit(s) - native [{summary or 'none'}]"
          f"{' + social bar' if state.get('social') else ''}"
          f"{' + display banner' if state.get('display') else ''}"
          f"{' + adsense band' if state.get('adsense') else ''}"
          f"{' + monetag [' + monetag + ']' if monetag else ''}; "
          f"{applied} page(s) new, {upgraded} upgraded, {skipped} already "
          f"current, {problems} skipped (noindex/stub)")
    if not state["gate"] and natives:
        print("ads: WARNING adsterra.gateConsent=false - units load for every "
              "visitor before any consent, including the EEA and UK.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
