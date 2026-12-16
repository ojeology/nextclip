#!/usr/bin/env python3
"""Build BRYME Word Games (/play/ and the game pages).

Runs AFTER build-routing.py, so it writes each page twice: once into the
routed source tree (writers/...) is NOT what we want here - /play/ is a
top-level property that sits beside /writers/, not inside it. So this writes
straight into public/play/ and the routed allowlist carries the routes.

Why a separate builder instead of build-writing-hub.py: the desk builder is
already 2,300 lines and its `write()` targets the repo root for the routing
step to partition. Play pages are neither writers pages nor partitioned - they
are their own property. Keeping them in their own builder means the flagship
build cannot break the games and vice versa.

Page shell: the same tokens and type as the rest of the site (bryme-r3.css),
plus assets/play.css. Scripts are external files because the CSP in
server/server.js forbids inline script.
"""
from __future__ import annotations

import base64
import html
import hashlib
import json
import pathlib
import shutil
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
PUB = ROOT / "public"
ORIGIN = "https://thebryme.com"

sys.path.insert(0, str(ROOT / "scripts"))


def cfg() -> dict:
    return json.loads((ROOT / "site.config.json").read_text())


def page(*, title: str, description: str, route: str, body: str,
         scripts: list[str], schema: dict | None = None,
         h1: str = "", noindex: bool = False,
         styles: list[str] | None = None, body_class: str = "",
         pre_body: str = "",
         og_image: str = "/assets/og/default.png") -> str:
    """The play shell: brand masthead, the game surface, the lane links."""
    # Analytics and the ad loader are injected by later build steps
    # (inject-analytics.py, inject-ads.py) on every indexable, non-stub page.
    # They find the play pages because they walk the tree; nothing needs to be
    # hand-added here. The one thing this builder must NOT do is emit its own
    # ad markup: the games are a play surface, so the in-body native placement
    # is excluded for the whole /play/ tree in inject-ads.py (GAME_TREES).

    # Sound and game feel load on every play page, ahead of the game itself.
    # Doing it here rather than in each page's script list is what stops the
    # three games drifting apart on whether they have audio at all.
    # Order matters: the sound module must exist before the music engine is
    # asked to start, and the music engine before the controls are built.
    # play-momentum is not deferred: the combo meter is above the fold on every
    # game and must exist before the first word is found, or the first hit has
    # nowhere to land.
    scripts = ["/assets/play-sound.js", "/assets/play-music.js",
               "/assets/play-feel.js", "/assets/play-momentum.js",
               "/assets/play-nib.js",
               "/assets/play-soundui.js",
               "/assets/play-definitions.js", "/assets/play-defpanel.js"] + list(scripts)
    # A returning player may have an older game engine cached for an hour.
    # Version each Detective script by its content so a new page loads the
    # matching code without asking anyone to erase their saved progress.
    def script_url(path: str) -> str:
        if not path.startswith('/assets/detective/'):
            return path
        source = ROOT / path.lstrip('/')
        digest = hashlib.sha256(source.read_bytes()).hexdigest()[:12]
        return path + '?v=' + digest

    js = "".join(f'<script src="{script_url(s)}" defer></script>' for s in scripts)

    # THE CHARACTER IS A SHARED ASSET, NOT A DATA URI.
    #
    # He is the Biro Flick pupil from the-liars-game, rendered out of that
    # repo's own schoolyard-player.glb and packed into one sprite sheet (see
    # assets/play-nib.js).
    #
    # This used to inline the sheet as base64 in EVERY play page: 89,436 bytes
    # of WebP, which is 119,248 bytes of base64 text, on five pages. Verified
    # byte-identical to assets/biro-sheet.webp (same sha256), so the inline
    # copy was pure duplication - roughly 119 KB of HTML per page, downloaded
    # and parsed before a game could start, for an image the browser can fetch
    # once and reuse from cache across every other play page.
    #
    # The inlining argument was first paint and CSP immunity. Both still hold
    # if the sprite is fetched at the same priority as the board: it is a
    # same-origin file, it is the ONLY image the games use, and it is now
    # preloaded in the head so the fetch starts before the deferred game
    # scripts even run. If the fetch fails, play-nib.js already degrades to a
    # drawn placeholder rather than an empty box.
    sheet_rel = "/assets/biro-sheet.webp"
    sheet_path = ROOT / "assets" / "biro-sheet.webp"
    if not sheet_path.exists():
        raise SystemExit(
            "build-play: missing assets/biro-sheet.webp. The character is the "
            "Biro Flick pupil rendered from the-liars-game's "
            "schoolyard-player.glb; without this file he cannot be drawn and "
            "the build must not publish a page that silently has no character."
        )
    # Copy it into the published tree next to the other play assets.
    published = ROOT / "public" / "assets" / "biro-sheet.webp"
    published.parent.mkdir(parents=True, exist_ok=True)
    if not published.exists() or published.read_bytes() != sheet_path.read_bytes():
        published.write_bytes(sheet_path.read_bytes())

    biro_sheet = sheet_rel
    # Start the sprite fetch in the head, not when the deferred game scripts
    # mount the character. Same-origin, one file, reused from cache on every
    # other play page - and it is the only image the games use.
    BIRO_PRELOAD = ('<link rel="preload" as="image" href="' + sheet_rel + '" '
                    'fetchpriority="high">')
    nib_template = (
        '<template id="nib-template">'
        '<span data-biro="sheet" data-src="' + biro_sheet + '"></span>'
        "</template>"
    )

    # JSON-LD stays inline: it is a data block, not executable script, and CSP
    # script-src does not apply to type="application/ld+json". check-play.py
    # allows exactly this type and rejects every other inline <script>.
    schema_tag = ""
    if schema:
        schema_tag = ('<script type="application/ld+json">'
                      + json.dumps(schema, ensure_ascii=False, separators=(",", ":"))
                      .replace("</", "<\\/") + "</script>")
    # Match the existing site-wide AdSense verification, without inventing an
    # ad unit. Restrict this to the three public indexable play routes: the
    # profile and retired engine harnesses are noindex and carry no ads.
    publisher = str(cfg().get("adsense", {}).get("caId") or "").strip()
    verification = ""
    if publisher and not noindex and route in {"/play/", "/play/detective/", "/play/detective/case-002/", "/play/detective/case-003/", "/play/daily-challenge/"}:
        client = html.escape(publisher, quote=True)
        verification = (f'<meta name="google-adsense-account" content="{client}">\n'
                        f'<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client={client}" crossorigin="anonymous"></script>\n')
    robots = "noindex,follow" if noindex else "index,follow"
    _extra_css = "".join(
        f'<link rel="stylesheet" href="{script_url(c)}">\n' for c in (styles or []))

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{title}</title>
<meta name="description" content="{description}">
<meta name="robots" content="{robots}">
<meta name="theme-color" content="#f4efe5">
<meta name="color-scheme" content="light dark">
<link rel="canonical" href="{ORIGIN}{route}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="BRYME">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{description}">
<meta property="og:url" content="{ORIGIN}{route}">
<meta property="og:image" content="{ORIGIN}{og_image}">
<meta name="twitter:card" content="summary_large_image">
<script src="/assets/theme.js"></script>
<link rel="stylesheet" href="/assets/bryme-r3.css">
<link rel="stylesheet" href="/assets/play.css">
{_extra_css}{BIRO_PRELOAD}
{schema_tag}
{verification}</head>
<body class="pl-body{(' ' + body_class) if body_class else ''}">
<a class="skip-link" href="#main">Skip to content</a>
{nib_template}
<div class="pl-wrap">
  <header class="pl-mast">
    <a class="pl-brand" href="/">THE BRYME<span>PLAY</span></a>
    <div class="pl-hud" id="pl-hud"></div>
<div class="pl-sound-host" data-pl-sound></div>
  </header>
  <main id="main">
{body}
  </main>
</div>
<div class="pl-toast" id="pl-toast" role="status" aria-live="polite"></div>
{pre_body}
<script src="/assets/play-data.js"></script>
<script src="/assets/play-core.js"></script>
{js}
</body>
</html>
"""


def hud_markup() -> str:
    """The persistent XP / streak chips. Filled by play-core on every page."""
    return ""


LANES = """
<div class="pl-lanes">
  <a class="pl-lane" href="/writers/">
    <span><b>BRYME Flagship</b><small>Publishing opportunities, guides and tools for writers.</small></span>
    <span class="ar" aria-hidden="true">→</span>
  </a>
  <a class="pl-lane" href="/writers/articles/">
    <span><b>BRYME Articles</b><small>Stories on people, money, culture and how the world actually works.</small></span>
    <span class="ar" aria-hidden="true">→</span>
  </a>
</div>
"""


# ---------------------------------------------------------------- landing ---
def landing() -> str:
    """The games hub, with a progress-aware map of both detective stories."""
    # Count only the five suspects in the case actually shipped to players.
    case_doc = json.loads((ROOT / "assets/detective/data/cases/case-001.json").read_text())
    n_suspects = len(case_doc.get("suspects", []))
    blackwood_data_version = hashlib.sha256((ROOT / "assets/detective/data/blackwood-saga.json").read_bytes()).hexdigest()[:12]
    london_data_version = hashlib.sha256((ROOT / "assets/detective/data/london-saga.json").read_bytes()).hexdigest()[:12]

    body = f"""
<section class="pl-flagship" aria-labelledby="flagship-h">
  <span class="pl-flag-kicker">Two mysteries · Ten connected chapters</span>
  <h1 id="flagship-h">BRYME DETECTIVE GAMES</h1>
  <p class="pl-flag-line">Think beyond the obvious. Every statement matters.
     Every clue tells a story.</p>

  <a class="pl-flag-cta" href="/play/detective/" id="flagship-play">
    <span>Enter the agency</span>
    <span class="pl-flag-arrow" aria-hidden="true">\u2192</span>
  </a>
  <p class="pl-flag-sub">Free to play. No account required. <a class="journey-jump" href="#case-journey">Explore all 10 levels ↓</a></p>

  <dl class="pl-flag-facts">
    <div><dt>Suspects per case</dt><dd>{n_suspects}</dd></div>
    <div><dt>Stories</dt><dd>Two cases</dd></div>
    <div><dt>Evidence</dt><dd>Every statement</dd></div>
  </dl>

  <p class="pl-flag-pitch">
    Follow the evidence through Otto Blackwood’s house, then take on a missing-child mystery in London. Each case is a complete story with five connected chapters.
  </p>
</section>

<section id="case-journey" class="level-journey" aria-labelledby="journey-heading">
  <p class="journey-kicker">YOUR DETECTIVE JOURNEY</p>
  <h2 id="journey-heading">Choose your next stop</h2>
  <p>Two mysteries, ten chapters. Follow the winding paths, select a stop and continue your story. Completed levels can be replayed without erasing progress.</p>
  <div class="journey-legend" aria-label="Map key"><span><i></i>Current</span><span><i class="legend-done"></i>Completed</span><span><i class="legend-locked"></i>Locked</span></div>
  <div id="journey-tracks" data-blackwood="/assets/detective/data/blackwood-saga.json?v={blackwood_data_version}" data-london="/assets/detective/data/london-saga.json?v={london_data_version}">
    <p>Loading the level map. <a href="/play/detective/">Play Blackwood</a> or <a href="/play/detective/london/">play London</a>.</p>
  </div>
</section>

<section class="pl-support" aria-labelledby="support-h">
  <h2 class="pl-section-h" id="support-h">How the case is played</h2>
  <p class="pl-support-lede">Three challenges, one job each. They open inside
     the investigation, never as a separate game.</p>

  <div class="pl-tile feature">
    <div class="pl-tile-icon" aria-hidden="true">Aa</div>
    <h3>Word Connect</h3>
    <p>Find every word hiding in the letters. It is how you earn your way
       into an interview with some of the household.</p>
    <div class="pl-tile-meta"><span>Gate</span><span class="pl-dot"></span>
      <span>opens inline</span></div>
  </div>
  <div class="pl-tile">
    <div class="pl-tile-icon" aria-hidden="true">\u26a1</div>
    <h3>Vocabulary Clash</h3>
    <p>Five questions, four correct to pass. The other way into an
       interview - and every answer explains itself.</p>
    <div class="pl-tile-meta"><span>Gate</span><span class="pl-dot"></span>
      <span>five questions</span></div>
  </div>
  <div class="pl-tile">
    <div class="pl-tile-icon" aria-hidden="true">\u25c6</div>
    <h3>Evidence analysis</h3>
    <p>Compare the statements and evidence you have collected before
       following the story to its next chapter.</p>
    <div class="pl-tile-meta"><span>Case board</span><span class="pl-dot"></span>
      <span>from the evidence</span></div>
  </div>
</section>

<section class="pl-daily" aria-labelledby="case-links-h">
  <div class="pl-daily-head"><h2 id="case-links-h">Explore the cases</h2></div>
  <a class="pl-daily-row" href="/play/detective/">
    <span><b>Play the Blackwood Case</b><small>Open the investigation</small></span>
  </a>
  <a class="pl-daily-row" href="/play/detective/london/">
    <span><b>Play the London Case</b><small>The Woman Who Called After She Died</small></span>
  </a>
  <a class="pl-daily-row" href="/play/daily-challenge/">
    <span><b>Read the case guide</b><small>What to expect before you play</small></span>
  </a>
</section>
<div id="pl-promo-slot"></div>
{LANES}
<p class="pl-hub-foot">Two playable cases, with word challenges inside each investigation.</p>
""" + (ROOT / "content/play/guide-hub.html").read_text(encoding="utf-8")
    schema = {
        "@context": "https://schema.org",
        "@type": "WebSite",
        "name": "BRYME Word Games",
        "url": ORIGIN + "/play/",
        "description": "Play two detective stories: ten connected chapters, evidence and word challenges.",
        "publisher": {"@type": "Organization", "name": "THE BRYME", "url": ORIGIN + "/"},
        "inLanguage": "en",
    }
    return page(
        title="Word Detective | BRYME Games - Solve the Case",
        description="Two detective stories, ten chapters and word challenges. Follow the evidence in your browser without an account.",
        route="/play/",
        body=body,
        # bryme-promo.js MUST come first: play-landing.js mounts a promotion
        # during its own IIFE, and a deferred script that runs before the
        # module exists silently does nothing. (Found by test, not by reading.)
        scripts=["/assets/bryme-promo.js", "/assets/play-landing.js", "/assets/detective/level-trail.js"],
        styles=["/assets/detective/level-trail.css"],
        schema=schema,
    )


# ----------------------------------------------------------- word connect ---
def word_connect() -> str:
    body = """
<section class="pl-stage" id="pl-connect">
  <div class="pl-momentum" id="wc-momentum"></div>
  <div class="pl-bar">
    <a class="pl-back" href="/play/">← Word Games</a>
  </div>
  <h1 style="font:800 clamp(22px,5.6vw,30px)/1.05 var(--display,Georgia,serif);margin:0 0 2px;color:var(--ink)">Word Connect</h1>
  <p class="pl-reason">Every word in the set is spelled from the letters in the
     ring - each letter used at most as often as it appears. The slots are the
     words you need; anything else you find is a bonus.</p>
  <p class="pl-note" style="margin:2px 0 14px">
    <span id="wc-level">Level</span> · <span id="wc-progress">0/0</span> found
  </p>

  <div class="pl-wc-targets" id="wc-targets" aria-label="Words to find"></div>

  <div class="pl-wheel-row">
    <div class="pl-wheel-hold" id="wc-wheel"></div>
  </div>
  <div class="pl-current" id="wc-current" aria-live="polite"></div>

  <!-- His yard: an empty band under the board, in the flow, so he can pace
       across the page without ever covering a letter, a word or a button. -->
  <div class="pl-yard" id="wc-yard" aria-hidden="true">
    <div class="pl-nib" id="wc-nib"></div>
  </div>

  <div class="pl-controls">
    <button type="button" class="pl-btn" id="wc-shuffle">Shuffle</button>
    <button type="button" class="pl-btn" id="wc-clear">Clear</button>
    <button type="button" class="pl-btn primary" id="wc-submit">Submit</button>
    <button type="button" class="pl-btn" id="wc-hint">Hint</button>
  </div>

  <div class="pl-found" id="wc-found" aria-label="Bonus words found"></div>
  <p class="pl-note">Drag across the letters, or tap them one at a time. Tap the
     last letter again to submit.</p>

  <div class="pl-map" id="pl-map"></div>
</section>
"""
    schema = {
        "@context": "https://schema.org",
        "@type": "VideoGame",
        "name": "BRYME Word Connect",
        "url": ORIGIN + "/play/word-connect/",
        "description": "Connect scrambled letters to spell every word in the set. A daily word-connection puzzle with bonus words and hints.",
        "genre": ["Word game", "Puzzle", "Educational"],
        "gamePlatform": "Web browser",
        "playMode": "SinglePlayer",
        "applicationCategory": "Game",
        "operatingSystem": "Any",
        "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
    }
    return page(
        title="Word Connect — a daily word puzzle | BRYME Word Games",
        description="Spell every word hiding in the letter set. Drag or tap to connect letters, find bonus words, and use hints when you are stuck. Free, no sign-up.",
        route="/play/word-connect/",
        body=body,
        scripts=["/assets/play-wordconnect.js", "/assets/play-map.js"],
        schema=schema,
    )


# --------------------------------------------------------- word detective ---
def word_detective() -> str:
    """The Word Detective page: the agency, and the puzzle engine it hosts.

    ONE PAGE, TWO ENGINES.

    The brief asks for an entrance, a lobby, a case, an investigation and an
    archive - and forbids reloads between stages. Rather than build five routes
    that would each lose the audio context and the player's place, the whole
    experience is one document:

      #cd-app        the case engine (play-case.js) draws every agency screen
      #pl-detective  the existing puzzle engine, mounted inside a case stage

    The puzzle engine keeps its own markup and its own behaviour, so the 250
    existing levels are played by exactly the code that has always played them.
    A case stage points it at a level id via window.BRYMECaseCtx.

    The standalone puzzle routes are untouched: ?level=N and ?daily=1 still
    render the old page below, which is why this function emits two shells and
    lets the scripts decide.
    """
    # ---- the agency shell --------------------------------------------------
    agency = """
<!-- THE INVESTIGATION LAYER.
     The case engine below is the puzzle game: five word locks, five pieces of
     evidence, a verdict. This is the layer above it - earning access to people,
     collecting what they say, and weighing accounts against each other.
     It owns its own root so the two engines never share an id. If
     investigations.json is absent, this stays empty and the puzzle case engine
     runs exactly as it did before. -->
<div class="iv-app" id="iv-root" aria-label="Detection notebook"></div>
<div class="iv-toastbar" id="iv-toast" role="status" aria-live="polite"></div>

<div class="cd-app" id="cd-app" tabindex="-1" aria-label="BRYME Word Detective agency"></div>

<!-- The template a case stage clones for each puzzle.
     It is a <template>, not a live section, precisely so its ids never collide
     with the ids of the stage the engine is actually driving - two elements
     with id="dt-clues" made the DOM ambiguous and every query a coin toss. -->
<template id="cd-stage-template">
<section class="pl-stage cd-stage" id="pl-detective" hidden>
  <div class="pl-momentum" id="dt-momentum"></div>
  <h1 class="cd-sr-only">Word Detective puzzle</h1>
  <!-- The tier badge, and the lead line under it. Both are written by the
       engine (render()) and both are real information: the tier is what decides
       whether the player opens with three clues or two. -->
  <p class="pl-reason" id="dt-lead">One word, hidden behind up to three clues.</p>
  <div class="pl-tag" id="dt-badge">Today&#39;s puzzle</div>
  <div id="dt-body">
    <div class="pl-clues" id="dt-clues"></div>
    <div class="pl-attempts" id="dt-attempts" aria-label="Attempts remaining"></div>
    <div class="pl-yard pl-yard-dt" id="dt-yard" aria-hidden="true">
      <div class="pl-nib" id="dt-nib"></div>
    </div>

    <div class="pl-input-row">
      <input class="pl-input" id="dt-input" type="text" inputmode="text"
             autocomplete="off" autocorrect="off" autocapitalize="none"
             spellcheck="false" placeholder="Your answer" aria-label="Your answer">
      <button type="button" class="pl-btn primary" id="dt-submit">Guess</button>
    </div>

    <div class="pl-controls" style="margin-top:12px">
      <button type="button" class="pl-btn" id="dt-clue">Next clue</button>
    </div>

    <p class="pl-note" id="dt-msg" role="status" aria-live="polite" style="min-height:20px"></p>
  </div>
</section>
</template>
"""

    schema = {
        "@context": "https://schema.org",
        "@type": "VideoGame",
        "name": "BRYME Word Detective",
        "url": ORIGIN + "/play/word-detective/",
        "description": "Solve five word puzzles to uncover five pieces of evidence, then name the culprit. An original detective mystery game.",
        "genre": ["Word game", "Puzzle", "Mystery", "Educational"],
        "gamePlatform": "Web browser",
        "playMode": "SinglePlayer",
        "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
    }
    return page(
        title="Word Detective \u2014 the detective agency | BRYME Word Games",
        description="Enter the agency. Solve five word puzzles to uncover the evidence, then name the culprit in a case built to be reasoned out. Free, and a fresh case to crack.",
        route="/play/word-detective/",
        body=agency,
        # play-map.js is NOT listed: the boot script injects it, in the one branch
        # that has a level map to mount into. See play-case-boot.js.
        # bryme-promo.js FIRST, for the same reason as on the hub: play-case.js
        # mounts house promotions into the wrong-verdict and case-closed screens
        # during its IIFE, so the module has to exist before it runs. A missing
        # module is handled (every mount is guarded), but the card would simply
        # never appear - which is the kind of silent absence a test cannot
        # distinguish from "no promotion was eligible".
        scripts=["/assets/bryme-promo.js",
                 "/assets/play-case.js", "/assets/play-case-boot.js",
                 # The investigation layer runs last: it reads
                 # window.BRYME_PLAY_DETAILS, which play-definitions.js fills in
                 # asynchronously, and it must not mount before the deferred
                 # payload has landed.
                 "/assets/play-investigation.js",
                 "/assets/play-investigation-boot.js"],
        styles=["/assets/play-case.css", "/assets/play-investigation.css"],
        body_class="cd-body",
        schema=schema,
    )


# Shared mechanic data is required by every case, even after the old
# Blackwood page has been retired. Do not couple it to rendering that page.
def stage_detective_data():
    import json as _json
    case_path = ROOT / "assets" / "detective" / "data" / "cases" / "case-001.json"
    if not case_path.exists():
        raise SystemExit(f"build-play: missing {case_path} - the detective page "
                         "cannot render without Case 001")
    case_doc = _json.loads(case_path.read_text(encoding="utf-8"))
    # </script> inside a JSON string would close the tag early. The only
    # occurrence risk is in prose, but escaping is one replace and removes the
    # class of bug entirely.
    case_js = (_json.dumps(case_doc, ensure_ascii=False, separators=(",", ":"))
               .replace("</", "<\\/"))

    # THE MECHANICS' DATA, from the same source files the old pages used.
    #
    # The brief says port the existing banks, not invent new ones, so the
    # question bank, the connect levels and the dictionary are read from
    # content/play/ exactly as the standalone games read them. They are inlined
    # for the same reason the case is: the first gate must not wait on a fetch.
    cdir = ROOT / "content" / "play"

    def _load(name, fallback):
        f = cdir / name
        if not f.exists():
            return fallback
        return _json.loads(f.read_text(encoding="utf-8"))

    # Dedupe by prompt. The raw files contain 804 questions that collapse to
    # 400 unique ones; shipping the duplicates would let a single attempt draw
    # the same question twice under two ids, which is exactly the "no duplicate
    # inside an attempt" rule the brief sets out.
    _seen, _bank = set(), []
    for _name in ("clash-bank.json", "clash-extra.json", "clash.json"):
        for _q in _load(_name, []):
            if not isinstance(_q, dict):
                continue
            _key = (_q.get("prompt") or "").strip().lower()
            if not _key or _key in _seen:
                continue
            if not (isinstance(_q.get("options"), list) and len(_q["options"]) == 4):
                continue
            if not isinstance(_q.get("correct"), int):
                continue
            _seen.add(_key)
            _bank.append({
                "id": "v%d" % len(_bank),
                "prompt": _q["prompt"],
                "options": _q["options"],
                "correct": _q["correct"],
                "why": _q.get("why", ""),
                "kind": _q.get("kind", "meaning"),
                "difficulty": _q.get("difficulty", 1),
            })
    # The mechanics' data is FETCHED, not inlined.
    #
    # Inlining put 327KB into the document: the 400-question bank plus 250
    # connect levels plus the dictionary. That is a quarter of a megabyte
    # before the hero paints, on the connection most of this site's players
    # have. The case file stays inline (24KB, needed to render the first
    # screen); the mechanics' data is only needed once a gate opens, so it is
    # fetched then and cached by the browser.
    _levels = _load("levels.json", [])
    _words = (cdir / "words.txt").read_text().split() if (cdir / "words.txt").exists() else []
    data_dest = PUB / "play" / "detective"
    data_dest.mkdir(parents=True, exist_ok=True)
    (data_dest / "vocab-bank.json").write_text(
        _json.dumps(_bank, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (data_dest / "connect-sets.json").write_text(
        _json.dumps(_levels, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (data_dest / "words.json").write_text(
        _json.dumps(_words, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (data_dest / "case-001.json").write_text(
        _json.dumps(case_doc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return case_path, case_doc, case_js


# ------------------------------------------------------ detective games ---
def detective_games(legacy: bool = False) -> str:
    """The one product: BRYME Detective Games.

    /play/detective/ is the landing, and it is also every screen after it. The
    shell (assets/detective/detective.js) mounts one root and swaps screens into
    it, so a gate opens where the player already is instead of navigating them
    to another route and back - which is the whole point of the rebuild.

    The case file is EMBEDDED, not fetched. It is ~24KB of JSON, it is needed
    before the first screen can render, and a fetch would put a network round
    trip between the tap and the hero. build-play.py reads it from the source
    tree and inlines it, so the page cannot ship with a case that disagrees
    with the file on disk.
    """
    case_path, case_doc, case_js = stage_detective_data()
    # NOTHING HERE ANY MORE.
    #
    # This slot used to carry a second <script> tag for data-loader.js, which the
    # script list below already loads - so the module executed twice on every
    # boot. It was harmless (the loader is idempotent) but it meant the page had
    # two sources of truth for what to load, and the second one was invisible in
    # the script list where anyone would look. The list is the only place scripts
    # are declared now.
    mechanics_data = ""

    body = """
<div class="dt-shell" id="dt-root">
  <noscript>
    <h1>BRYME Detective Games</h1>
    <p>Otto Blackwood was convicted of attempted murder. He says he was at home
       between seven and eight on the evening of 14 November. Five people live
       under his roof, and every one of them knows something.</p>
    <p>This is a word game played in a browser: interrogate five suspects by
       passing vocabulary and word-connect challenges, then weigh their
       statements against each other and name the person responsible.</p>
    <p>Please enable JavaScript to play.</p>
  </noscript>
</div>
<div class="dt-toast" id="dt-toast" role="status" aria-live="polite"></div>
"""
    # Bind the engine to the exact case revision, including returning browsers
    # that have cached an older case file without the guided-story metadata.
    case_version = hashlib.sha256(case_path.read_bytes()).hexdigest()[:12]
    body = body.replace('id="dt-root"',
                        'id="dt-root" data-case-url="/play/detective/case-001.json?v=' + case_version + '"')

    schema = {
        "@context": "https://schema.org",
        "@type": "VideoGame",
        "name": "BRYME Detective Games",
        "url": ORIGIN + "/play/detective/",
        "description": "A detective word game. Interrogate five suspects, collect "
                       "statements, and solve the Blackwood case.",
        "genre": ["Word game", "Puzzle", "Mystery", "Educational"],
        "gamePlatform": "Web browser",
        "playMode": "SinglePlayer",
        "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
    }

    return page(
        title="Word Detective. Think beyond the obvious. | BRYME Detective Games",
        description="A detective word game: interrogate five suspects, collect "
                    "statements, compare accounts and investigate the Blackwood case.",
        route="/play/detective/legacy/" if legacy else "/play/detective/",
        noindex=legacy,
        # The game shares as a case, not as a writing site.
        og_image="/assets/og/detective.png",
        body=body + (ROOT / ("content/play/guide-blackwood-legacy.html" if legacy else "content/play/guide-case.html")).read_text(encoding="utf-8"),
        scripts=[
            "/assets/detective/engine/data-loader.js",
            "/assets/detective/engine/progress.js",
            "/assets/detective/engine/state.js",
            "/assets/detective/engine/voiceover.js",
            "/assets/detective/engine/storytelling.js",
            "/assets/detective/engine/gate.js",
            "/assets/detective/engine/interview.js",
            "/assets/detective/engine/notebook.js",
            "/assets/detective/engine/sound.js",
            "/assets/detective/engine/otto.js",
            "/assets/detective/engine/board.js",
            "/assets/detective/engine/meet.js",
            "/assets/detective/engine/evidence.js",
            "/assets/detective/engine/lab.js",
            "/assets/detective/engine/trial.js",
            "/assets/detective/engine/compare.js",
            "/assets/detective/engine/accuse.js",
            "/assets/detective/engine/ending.js",
            "/assets/detective/mechanics/vocab-clash.js",
            "/assets/detective/mechanics/word-connect.js",
            "/assets/detective/mechanics/word-detective.js",
            "/assets/detective/detective.js",
        ],
        styles=["/assets/detective/detective.css"],
        body_class="dt-body",
        schema=None if legacy else schema,
        # NO INLINE SCRIPT. The site's CSP is script-src 'self' https: with no
        # 'unsafe-inline', so an inline data block would be blocked in
        # production - silently, and only in production, because the local test
        # server sends no CSP at all. The case is written to a same-origin file
        # and fetched before the shell boots; that is also cacheable, which the
        # inline copy was not.
        pre_body=mechanics_data,
    )


# Case 002 uses its own state key and story shell; Blackwood remains untouched.
def aurelia_case() -> str:
    return page(
        title="The Lagos Star | BRYME Detective Games",
        description="A diamond has vanished from a Lagos gallery. Interview witnesses, compare evidence and follow the story.",
        route="/play/detective/case-002/",
        body=('<div id="aurelia-root"><h1>The Lagos Star</h1><p>A diamond has vanished from a Lagos gallery. The case is loading.</p><noscript>Please enable JavaScript to play.</noscript></div>'
              + (ROOT / "content/play/guide-aurelia.html").read_text(encoding="utf-8")),
        schema={"@context":"https://schema.org", "@type":"VideoGame", "name":"The Lagos Star", "url":ORIGIN + "/play/detective/case-002/", "description":"A fictional detective word game set in a Lagos art gallery.", "genre":["Word game","Puzzle","Mystery"], "gamePlatform":"Web browser", "playMode":"SinglePlayer", "offers":{"@type":"Offer","price":"0","priceCurrency":"USD"}},
        scripts=["/assets/detective/engine/progress.js", "/assets/detective/engine/data-loader.js", "/assets/detective/engine/voiceover.js", "/assets/detective/mechanics/vocab-clash.js", "/assets/detective/mechanics/word-connect.js", "/assets/detective/engine/story-film.js", "/assets/detective/case-002.js"],
        styles=["/assets/detective/detective.css", "/assets/detective/case-002.css", "/assets/detective/story-film.css"],
        body_class="dt-body",
    )


def broadcast_case() -> str:
    return page(
        title="The Broadcast Switch | BRYME Detective Games",
        description="A literary prize broadcast names the wrong winner. Meet five witnesses, solve word puzzles and follow the evidence.",
        route="/play/detective/case-003/",
        body=('<div id="aurelia-root"><h1>The Broadcast Switch</h1><p>A literary prize broadcast has gone wrong. The case is loading.</p><noscript>Please enable JavaScript to play.</noscript></div>'
              + (ROOT / "content/play/guide-broadcast.html").read_text(encoding="utf-8")),
        schema={"@context":"https://schema.org", "@type":"VideoGame", "name":"The Broadcast Switch", "url":ORIGIN + "/play/detective/case-003/", "description":"A fictional detective word game about a literary prize broadcast.", "genre":["Word game","Puzzle","Mystery"], "gamePlatform":"Web browser", "playMode":"SinglePlayer", "offers":{"@type":"Offer","price":"0","priceCurrency":"USD"}},
        scripts=["/assets/detective/engine/progress.js", "/assets/detective/engine/data-loader.js", "/assets/detective/engine/voiceover.js", "/assets/detective/mechanics/vocab-clash.js", "/assets/detective/mechanics/word-connect.js", "/assets/detective/engine/story-film.js", "/assets/detective/case-003.js"],
        styles=["/assets/detective/detective.css", "/assets/detective/case-002.css", "/assets/detective/story-film.css"],
        body_class="dt-body",
    )


def retired_detective_case(route: str) -> str:
    return page(
        title="This detective case has been retired | BRYME",
        description="Explore the Blackwood and London detective investigations.",
        route=route, noindex=True,
        body='<section class="dt-shell" style="color:#fff7e8"><h1 style="color:#fff7e8">This case has been retired</h1><p>Your saved progress has not been deleted. Explore the Blackwood and London investigations instead.</p><p><a class="dt-btn" href="/play/detective/map/">View the case map</a></p></section>',
        scripts=[], styles=["/assets/detective/detective.css"], body_class="dt-body",
    )


def blackwood_saga(primary: bool = False) -> str:
    stage_detective_data()
    return page(
        title="The Otto Blackwood Investigation | BRYME Detective Games",
        description="One detective mystery across five levels. Interview witnesses, solve word puzzles and follow the evidence.",
        route="/play/detective/" if primary else "/play/detective/blackwood/", noindex=not primary,
        body='<div id="dt-root"><h1>The Otto Blackwood Investigation</h1><p>The investigation is loading.</p><noscript>Please enable JavaScript to play.</noscript></div><div id="dt-toast" role="status" aria-live="polite"></div>' + ((ROOT / 'content/play/guide-case.html').read_text(encoding='utf-8') if primary else ''),
        schema={"@context":"https://schema.org","@type":"VideoGame","name":"The Otto Blackwood Investigation","url":ORIGIN + "/play/detective/","description":"A fictional detective word game across five connected levels.","genre":["Word game","Puzzle","Mystery"],"gamePlatform":"Web browser","playMode":"SinglePlayer","offers":{"@type":"Offer","price":"0","priceCurrency":"USD"}} if primary else None,
        scripts=["/assets/detective/engine/data-loader.js", "/assets/detective/engine/state.js", "/assets/detective/engine/voiceover.js", "/assets/detective/engine/gate.js", "/assets/detective/engine/interview.js", "/assets/detective/engine/board.js", "/assets/detective/engine/evidence.js", "/assets/detective/mechanics/vocab-clash.js", "/assets/detective/mechanics/word-connect.js", "/assets/detective/engine/story-film.js", "/assets/detective/blackwood-saga.js"],
        styles=["/assets/detective/detective.css", "/assets/detective/blackwood-saga.css", "/assets/detective/story-film.css"], body_class="dt-body",
    )


def london_saga() -> str:
    stage_detective_data()
    return page(
        title="The Woman Who Called After She Died | BRYME Detective Games",
        description="Begin a London mystery: a missing child and a call from a dead woman's number.",
        route="/play/detective/london/", noindex=False,
        body='<div id="dt-root"><h1>The Woman Who Called After She Died</h1><p>The investigation is loading.</p><noscript>Please enable JavaScript to play.</noscript></div><div id="dt-toast" role="status" aria-live="polite"></div><section class="pl-wrap"><h2>A London detective mystery in five chapters</h2><p>A child has vanished, and a phone call comes from a woman who is supposed to be dead. Take the case, question witnesses, examine the evidence and follow each clue through a connected story.</p><p>Play this free browser mystery at your own pace. Solve word challenges and compare statements as the investigation unfolds. Your progress stays in this browser, so you can return to the case later.</p></section>',
        schema=[{"@context":"https://schema.org","@type":"VideoGame","name":"The Woman Who Called After She Died","url":ORIGIN + "/play/detective/london/","description":"A free fictional London detective mystery across five connected chapters.","genre":["Word game","Puzzle","Mystery"],"gamePlatform":"Web browser","playMode":"SinglePlayer","offers":{"@type":"Offer","price":"0","priceCurrency":"USD"}},
                {"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"Home","item":ORIGIN + "/"},{"@type":"ListItem","position":2,"name":"BRYME Games","item":ORIGIN + "/play/"},{"@type":"ListItem","position":3,"name":"The Woman Who Called After She Died","item":ORIGIN + "/play/detective/london/"}]}],
        scripts=["/assets/detective/engine/data-loader.js", "/assets/detective/engine/state.js", "/assets/detective/engine/voiceover.js", "/assets/detective/engine/gate.js", "/assets/detective/engine/interview.js", "/assets/detective/engine/board.js", "/assets/detective/engine/evidence.js", "/assets/detective/mechanics/vocab-clash.js", "/assets/detective/mechanics/word-connect.js", "/assets/detective/engine/story-film.js", "/assets/detective/london-saga.js"],
        styles=["/assets/detective/detective.css", "/assets/detective/blackwood-saga.css", "/assets/detective/story-film.css"], body_class="dt-body",
    )


def detective_map() -> str:
    return page(
        title="Case map | BRYME Detective Games",
        description="Follow the BRYME detective cases in order, return to earlier mysteries, and see new levels coming soon.",
        route="/play/detective/map/", noindex=True,
        body='<div id="case-map"><h1>The case map</h1><p>Choose a detective case. Please enable JavaScript to see your progress.</p></div>',
        scripts=["/assets/detective/engine/progress.js", "/assets/detective/case-map.js"],
        styles=["/assets/detective/case-map.css"], body_class="dt-body",
    )


# ------------------------------------------------------ vocabulary clash ---
def vocabulary_clash() -> str:
    body = """
<section class="pl-stage" id="pl-clash">
  <div class="pl-momentum" id="cl-momentum"></div>
  <div class="pl-bar">
    <a class="pl-back" href="/play/">← Word Games</a>
    <span class="pl-chip" id="cl-score">0 pts</span>
  </div>
  <h1 style="font:800 clamp(22px,5.6vw,30px)/1.05 var(--display,Georgia,serif);margin:0 0 2px;color:var(--ink)">Vocabulary Clash</h1>

  <div class="pl-clash-top">
    <span class="pl-chip" id="cl-progress" style="min-width:52px;justify-content:center">1 / 10</span>
    <div class="pl-timer" id="cl-timer" aria-hidden="true"><i id="cl-timerfill"></i></div>
    <span class="pl-streak" id="cl-streak"></span>
  </div>

  <p class="pl-reason">Ten questions on meaning, spelling, grammar and the right
     word for the job. Every answer explains itself, right or wrong - the point
     is that you leave knowing something.</p>

  <p class="pl-question" id="cl-question"></p>

  <!-- His yard sits directly under the question, above the four answers, so he
       is beside the words the round is about - not in the header, and not
       below the fold where the answers push him off screen. He reacts where
       the player is already looking. -->
  <div class="pl-yard" id="cl-yard" aria-hidden="true">
    <div class="pl-nib" id="cl-nib"></div>
  </div>

  <div class="pl-answers" id="cl-answers"></div>
  <div class="pl-explain" id="cl-explain" style="display:none"></div>

  <p class="pl-note" id="cl-timer-note">The clock depends on the level. A correct
     answer in a row is worth more than a correct answer alone.</p>

  <div class="pl-map" id="pl-map"></div>
</section>
"""
    schema = {
        "@context": "https://schema.org",
        "@type": "VideoGame",
        "name": "BRYME Vocabulary Clash",
        "url": ORIGIN + "/play/vocabulary-clash/",
        "description": "A timed English quiz on vocabulary, spelling, grammar and word choice. Ten questions with an explanation after every answer.",
        "genre": ["Quiz", "Educational", "Word game"],
        "gamePlatform": "Web browser",
        "playMode": "SinglePlayer",
        "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
    }
    return page(
        title="Vocabulary Clash — a timed English quiz | BRYME Word Games",
        description="Ten fast questions on meaning, spelling, grammar and the right word for the job. Every answer explains itself. Free, no sign-up.",
        route="/play/vocabulary-clash/",
        body=body,
        scripts=["/assets/play-clash.js", "/assets/play-map.js"],
        schema=schema,
    )


# ------------------------------------------------------- daily challenge ---
def daily_challenge() -> str:
    # Preserve this established URL, but do not promise a rotating daily case.
    body = """
<section class="pl-hero">
  <span class="pl-kicker">BRYME Detective Games</span>
  <h1>The Blackwood <em>case guide</em>.</h1>
  <p>Explore the current investigation and the word challenges inside it.</p>
  <a class="pl-btn primary" href="/play/detective/">Open the Blackwood Case</a>
</section>
""" + (ROOT / "content/play/guide-case-hub.html").read_text(encoding="utf-8") + LANES
    schema = {
        "@context": "https://schema.org", "@type": "WebPage",
        "name": "The Blackwood Case guide", "url": ORIGIN + "/play/daily-challenge/",
        "description": "A guide to BRYME's current detective case and its word challenges.",
        "isPartOf": {"@type": "WebSite", "name": "BRYME Word Games", "url": ORIGIN + "/play/"},
    }
    return page(
        title="The Blackwood Case Guide | BRYME Games",
        description="Learn how to question suspects, compare evidence and play the Blackwood Case. Free to play in your browser.",
        route="/play/daily-challenge/", body=body,
        scripts=["/assets/play-landing.js"], schema=schema,
    )



def profile_page() -> str:
    """The shared BRYME profile.

    WHY A PAGE AND NOT A MODAL. The brief asks for one identity across three
    games with combined stats, personal bests, achievements and progress
    history. That is more than a panel can hold without becoming a wall of
    tiny type, and it needs a URL so a player can return to it.

    NO ACCOUNT. Progress is already local, versioned and migrated; this page
    reads the same store. It adds no registration step and no server, which the
    brief requires. It says so plainly on the page rather than implying a
    login exists.
    """
    body = """
<section class="pl-hero">
  <span class="pl-kicker">Your profile</span>
  <h1>One <em>BRYME</em> identity.</h1>
  <p>Everything across the three word games in one place: XP, levels, words
     learned and the runs you are proudest of. Saved in this browser, on this
     device - no account, no sign-in.</p>
</section>
<section class="pl-profile" id="pl-profile-page">
  <div class="pl-prof-top">
    <div class="pl-prof-rank">
      <span class="pl-kicker">Rank</span>
      <b id="pf-title">Beginner</b>
      <small id="pf-next"></small>
    </div>
    <div class="pl-prof-xp">
      <span class="pl-kicker">Total XP</span>
      <b id="pf-xp">0</b>
      <div class="pl-prof-bar" aria-hidden="true"><i id="pf-bar"></i></div>
    </div>
  </div>

  <div class="pl-prof-games" id="pf-games"></div>

  <h2>Your collection</h2>
  <div class="pl-coll" id="pf-coll"></div>

  <h2>Words you have learned</h2>
  <div class="pl-prof-stats" id="pf-stats"></div>

  <h2>Achievements</h2>
  <div class="pl-ach" id="pf-ach"></div>

  <div class="pl-controls">
    <a class="pl-btn" href="/play/">All games</a>
    <button type="button" class="pl-btn" id="pf-share">Share profile</button>
  </div>
</section>
"""
    schema = {
        "@context": "https://schema.org",
        "@type": "WebPage",
        "name": "Your BRYME profile",
        "url": ORIGIN + "/play/profile/",
        "description": "Your BRYME XP, level progress across Word Connect, Word Detective and Vocabulary Clash, words learned and achievements.",
        "isPartOf": {"@type": "WebSite", "name": "BRYME Word Games", "url": ORIGIN + "/play/"},
    }
    return page(
        title="Your profile | BRYME Word Games",
        # Kept out of search results: it is a personal read-out with nothing
        # for a stranger to find, and indexing it would only add thin pages.
        description="Your BRYME profile: XP, levels cleared, words learned and achievements across the three word games. Saved on your device.",
        route="/play/profile/",
        body=body,
        scripts=["/assets/play-profile.js"],
        schema=schema,
        noindex=True,
    )


def emit_data() -> None:
    """Regenerate assets/play-data.js from content/play/.

    This belongs in the build, not in a human's shell history: the day someone
    edits levels.json and forgets to re-run a one-liner, the site ships a word
    list that disagrees with the content. Generated at build = no drift.
    """
    cdir = ROOT / "content" / "play"
    words = (cdir / "words.txt").read_text().split()
    payload = {}
    for fn, key in (("levels.json", "levels"), ("definitions.json", "definitions"),
                    ("definitions-extra.json", "definitionsExtra"),
                    ("detective.json", "detective"), ("clash.json", "clash"),
                    ("detective-levels.json", "detectiveLevels"),
                    ("detective-pool.json", "detectivePool"),  # -> detail file
                    ("connect-daily.json", "connectDaily"),
                    ("clash-daily.json", "clashDaily"),  # -> detail file
                    ("clash-bank.json", "clashBank"),
                    ("clash-levels.json", "clashLevels"),
                    ("cases.json", "cases"),
                    ("investigations.json", "investigations")):
        payload[key] = json.loads((cdir / fn).read_text())

    # Ship only the definitions a player can actually reach. definitions.json
    # is the authoring file - it covers the whole dictionary so that adding a
    # level or a puzzle never leaves a word undefined - but sending all 7,600
    # of them costs ~430 KB for the ~1,600 that any level, puzzle or question
    # can surface. This is the difference between a 550 KB payload and a 200 KB
    # one on a Nigerian mobile connection.
    reachable = set()
    for lv in payload["levels"]:
        reachable.update(lv["answers"])
        reachable.update(lv.get("bonus", []))
    for p in payload["detective"] + payload.get("detectiveLevels", []):
        for k in ("answer", "synonym"):
            v = p.get(k)
            if isinstance(v, str):
                reachable.add(v.lower())
    for q in payload.get("clashBank", payload["clash"]):
        for k in ("answer", "word", "target"):
            v = q.get(k)
            if isinstance(v, str):
                reachable.add(v.lower())
    # The daily deck is a DISJOINT word set (that is the whole point of it), so
    # its words are deliberately absent from `reachable`. Their glosses go in
    # the deferred detail file instead of bloating every page's payload.
    daily_words = set()
    for lv in payload.get("connectDaily", []):
        daily_words.update(lv["answers"])
        daily_words.update(lv.get("bonus", []))
    for q in payload.get("clashDaily", []):
        for o in q["options"]:
            daily_words.add(o.lower())

    all_defs = payload["definitions"]
    payload["definitions"] = {w: g for w, g in all_defs.items()
                              if w in reachable}
    daily_gloss = {w: all_defs[w] for w in daily_words if w in all_defs}
    # POS / IPA / example: the deferred detail file carries EVERY word a player
    # can reach - campaign (required + bonus), the daily deck, and the puzzle
    # answers - because that file is fetched on demand by the pages that show a
    # definition, not paid for by every visitor.
    #
    # THIS WAS BROKEN, AND IT MADE EVERY DEFINITION CARD THIN.
    #
    # The two filters used to run back to back:
    #     keep only words that are in daily_words AND NOT in reachable
    #     then keep only words that ARE in reachable
    # Those conditions are mutually exclusive, so the second pass always
    # emptied the result. The file shipped `"defs":{}` - 0 entries - and every
    # card lost its part of speech, its pronunciation and its example while the
    # plain gloss (a different map, untouched) kept working. Nothing looked
    # broken enough to notice, which is exactly why it survived.
    _detail = payload.get("definitionsExtra", {})
    payload["definitionsExtra"] = {
        w: v for w, v in _detail.items() if w in reachable or w in daily_words
    }

    lines = [
        "/* BRYME Play data. Generated by scripts/build-play.py - do not edit.",
        "   Word list: curated, screened, 3-9 letters, British+American+regional.",
        "   Levels, definitions and puzzles are data; game logic lives in play-*.js. */",
        "window.BRYME_PLAY_DATA = {",
        # JSON.parse on one quoted string beats a 5,400-line array literal: it is
        # smaller on the wire and the whole file gzips to a few KB.
        "  words: JSON.parse('" + json.dumps(" ".join(words)) + "').trim().split(/\\s+/),",
    ]
    # BONUS WORDS DO NOT SHIP.
    #
    # Every level's bonus list is "the dictionary words spellable from this
    # ring that are not required answers" - derivable on the device from data
    # already in memory. Shipping them cost 9,054 words (~60 KB compressed)
    # after the campaign grew to 250 levels, for a lookup that takes under a
    # millisecond. The lists stay in levels.json as the authority that
    # check-play.py validates, and the page computes the same set at run time.
    payload["levels"] = [
        {k: v for k, v in lv.items() if k != "bonus"}
        for lv in payload["levels"]
    ]

    for key in ("levels", "definitions", "detective",
                "detectiveLevels", "clash", "clashLevels"):
        if key not in payload:
            continue
        lines.append(f"  {key}: " + json.dumps(payload[key], ensure_ascii=False,
                                             separators=(",", ":")) + ",")
    lines.append("};")
    assets_dir = ROOT / "assets"
    out = assets_dir / "play-data.js"
    out.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"  wrote assets/play-data.js ({out.stat().st_size:,} B; {len(words)} words)")

    # The detail file. Same JSON, wrapped in an assignment so it can be fetched
    # and evaluated without a <script> tag (see assets/play-definitions.js).
    detail = assets_dir / "play-definitions-data.js"
    # The detail file carries two things: the per-word detail (POS, IPA,
    # example) and the Detective daily pool. Both are large and both are needed
    # by only one page each, so neither belongs in the always-fetched payload.
    detail_payload = {
        "defs": payload["definitionsExtra"],
        # Glosses for words that only ever appear in the Connect daily deck.
        "dailyGloss": daily_gloss,
        # Both daily decks travel here rather than in play-data.js. Each is
        # needed by exactly one page, and together they would add 33 KB gzipped
        # to every visitor's first load.
        "detectivePool": payload.get("detectivePool", []),
        "connectDaily": payload.get("connectDaily", []),
        # The Clash daily deck: 540 questions and no campaign overlap, so it
        # cannot live in clashBank. Same deferred-file treatment as the other
        # two daily decks.
        "clashDaily": payload.get("clashDaily", []),
        # The campaign question bank. It grew to 558 questions when the
        # campaign went from 70 to 120 levels, and it is needed by exactly one
        # page, so it travels with the other deferred data instead of being
        # paid for by every visitor to the play hub.
        "clashBank": payload.get("clashBank", []),
        # The case campaigns. Only the agency page needs them, so they travel
        # with the other deferred data rather than in every visitor's payload.
        "cases": payload.get("cases", {"cases": []}),
        # The investigation layer's own data. Deferred with the cases, for the
        # same reason: only the agency page needs it.
        "investigations": payload.get("investigations", {"cases": []}),
    }
    detail.write_text(
        "/* BRYME Play detail data. Generated - do not edit.\n"
        "   Loaded on demand by assets/play-definitions.js. */\n"
        "window.BRYME_PLAY_DETAILS = "
        + json.dumps(detail_payload, ensure_ascii=False, sort_keys=True,
                     separators=(",", ":"))
        + ";\n",
        encoding="utf-8",
    )
    print(f"  wrote {detail.relative_to(ROOT)} ({detail.stat().st_size:,} B; "
          f"{len(payload['definitionsExtra'])}+{len(daily_gloss)} words, "
          f"{len(payload.get('detectivePool', []))}+"
          f"{len(payload.get('connectDaily', []))} daily puzzles)")


# THE RETIRED ROUTES.
#
# Phase Seven makes one product: /play/detective/. Vocabulary Clash, Word
# Connect and Word Detective survive as MECHANICS inside it, but their public
# routes stop being games. render.yaml 301s them; that only works if the files
# are gone, because on a static host a published file outranks a route rule
# (validate-http enforces exactly this, and it is right to).
#
# THE ENGINES ARE NOT DELETED. Three things depend on those pages existing
# somewhere real:
#   1. the mechanics ported into assets/detective/mechanics/ are PORTS of
#      these files, and a port needs a reference to diff against;
#   2. eight test suites drive the real engines through the real pages, and
#      they are the only thing testing 250 connect levels, 250 detective
#      levels and 400 clash questions;
#   3. if the new product has to be rolled back, the games are one flag away.
#
# So the pages are still BUILT - into a route nothing links to and nothing
# indexes - and the suites are retargeted at it. The public routes are what is
# retired, not the software.
RETIRED_HARNESS = "play/_engine-harness"

PAGES = [
    ("play/index.html", landing),
    (f"{RETIRED_HARNESS}/word-connect/index.html", word_connect),
    (f"{RETIRED_HARNESS}/word-detective/index.html", word_detective),
    (f"{RETIRED_HARNESS}/vocabulary-clash/index.html", vocabulary_clash),
    ("play/daily-challenge/index.html", daily_challenge),
    ("play/profile/index.html", profile_page),
    ("play/detective/index.html", lambda: blackwood_saga(primary=True)),
    ("play/detective/case-002/index.html", lambda: retired_detective_case("/play/detective/case-002/")),
    ("play/detective/case-003/index.html", lambda: retired_detective_case("/play/detective/case-003/")),
    ("play/detective/map/index.html", detective_map),
    ("play/detective/london/index.html", london_saga),
]

# Pages built for their tests only. They must not be indexable, must not appear
# in a sitemap, and must not be advertised anywhere a player could arrive.
HARNESS_ONLY = {f"{RETIRED_HARNESS}/word-connect/index.html",
                f"{RETIRED_HARNESS}/word-detective/index.html",
                f"{RETIRED_HARNESS}/vocabulary-clash/index.html"}


def stage_assets() -> None:
    """Copy the play assets into public/assets/.

    assets/ is the SOURCE tree; public/assets/ is what the server serves. The
    build's mirror step (build-public-dir.py) only stages what it is told to,
    and it runs BEFORE this script, so anything play needs must be staged here.
    Adding a play asset to assets/ and forgetting this list is the failure mode
    that produced five 404s on the first browser test.
    """
    names = ["play.css", "play-data.js", "play-core.js",
             "play-wordconnect.js", "play-detective.js",
             "play-clash.js", "play-landing.js", "play-map.js",
             # game feel: sound synthesis, particle/score-pop effects, and the
             # shared sound-settings row. Kept as three small files so a page
             # that needs only the controls does not pay for the synthesiser.
             "play-sound.js", "play-music.js", "play-feel.js", "play-soundui.js",
             "play-momentum.js", "play-nib.js",
             "play-definitions.js", "play-definitions-data.js",
             "play-defpanel.js", "play-profile.js",
             # the Word Detective agency: the case engine, its stylesheet, and
             # the mode switch that decides agency vs standalone puzzle.
             "play-case.js", "play-case.css", "play-case-boot.js",
             # BRYME house promotions - the first-party card, shared by the
             # case engine and the landing page. Not an ad component.
             "bryme-promo.js",
             # The investigation layer: interviews, statements, contradictions.
             "play-investigation.js", "play-investigation.css",
             "play-investigation-boot.js"]
    dest = PUB / "assets"
    dest.mkdir(parents=True, exist_ok=True)
    for n in names:
        src = ROOT / "assets" / n
        if not src.exists():
            raise SystemExit(f"build-play: missing asset assets/{n}")
        shutil.copyfile(src, dest / n)

    # THE DETECTIVE REBUILD.
    #
    # assets/detective/ is a TREE, not a flat list, so it is staged by walking
    # it rather than by naming files. The reason the list above is explicit does
    # not apply here: those files are a handful that change rarely, while this
    # tree grows a module per step and an unlisted file would 404 silently.
    # Walking means a new engine module ships the moment it is saved.
    det_src = ROOT / "assets" / "detective"
    if det_src.is_dir():
        for f in sorted(det_src.rglob("*")):
            if not f.is_file():
                continue
            rel = f.relative_to(det_src)
            target = dest / "detective" / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(f, target)

    # CASE ARTWORK AND NARRATION.
    #
    # The Phase Two case scenes need binary media: six cinematic stills and
    # three narration takes. They live in assets/case/ as SOURCE and are staged
    # into public/assets/case/ as the served copy, the same way the JS modules
    # above are. Explicit list, for the same reason the list above is explicit:
    # an unlisted file silently does not ship, and a 404 image is worse than no
    # image because the layout reserves space for it.
    case_names = [
        "blackwood-study.jpg",
        # Portraits for the cases. These are DERIVED from the case files below
        # rather than listed by hand: the investigation layer and the case
        # engine both point at portraits by name, and a hand-written list is a
        # second source of truth that drifts the moment a case gains a suspect.
        # The drift is invisible in development - the file is in assets/ - and
        # shows up in production as a broken image with reserved space, which
        # is exactly the failure the explicit list was meant to prevent.
        "vo-welcome.mp3", "vo-case.mp3", "vo-solved.mp3",
    ]
    for _doc_name in ("cases.json", "investigations.json"):
        _f = ROOT / "content" / "play" / _doc_name
        if not _f.exists():
            continue
        try:
            _doc = json.loads(_f.read_text(encoding="utf-8"))
        except Exception:
            continue
        for _case in (_doc.get("cases") or []):
            for _s in (_case.get("suspects") or []) + (_case.get("cast") or []):
                _p = _s.get("portrait")
                if _p and _p not in case_names:
                    case_names.append(_p)
    case_src = ROOT / "assets" / "case"
    case_dest = dest / "case"
    case_dest.mkdir(parents=True, exist_ok=True)
    for n in case_names:
        f = case_src / n
        if not f.exists():
            raise SystemExit(f"build-play: missing asset assets/case/{n}")
        shutil.copyfile(f, case_dest / n)
    # BRYME HOUSE PROMOTIONS - DATA.
    #
    # The promotions are content, not code: content/play/promotions.json is the
    # source of truth and the browser fetches the staged copy. It is validated
    # here rather than trusted, because a malformed promotions file must fail
    # the build, not a player's waiting screen. A promotion whose destination
    # is not a real route is dropped with a warning - the card simply does not
    # appear, rather than shipping a dead link.
    promo_src = ROOT / "content" / "play" / "promotions.json"
    if not promo_src.exists():
        raise SystemExit("build-play: missing content/play/promotions.json")
    try:
        promos = json.loads(promo_src.read_text(encoding="utf-8"))
    except Exception as exc:
        raise SystemExit(f"build-play: promotions.json is not valid JSON: {exc}")
    if not isinstance(promos.get("promotions"), list):
        raise SystemExit("build-play: promotions.json has no 'promotions' list")

    # Announced here; VALIDATED below, after the pages exist. A destination can
    # only be checked against a tree that has been rendered, and stage_assets()
    # runs before render_pages() - and, on the early pass, before public/ has
    # been rebuilt at all.
    live = [p for p in promos["promotions"] if p.get("enabled") is not False]

    (dest / "promotions.json").write_text(
        json.dumps(promos, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Optional card imagery. Missing files are not an error: bryme-promo.js
    # removes the media block when an image fails to load, so a promotion
    # without art is a text card rather than a broken one.
    promo_img_src = ROOT / "assets" / "promos"
    staged_imgs = 0
    if promo_img_src.is_dir():
        promo_img_dest = dest / "promos"
        promo_img_dest.mkdir(parents=True, exist_ok=True)
        for f in sorted(promo_img_src.iterdir()):
            if f.is_file() and f.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp"):
                shutil.copyfile(f, promo_img_dest / f.name)
                staged_imgs += 1

    print(f"  staged {len(names)} play assets into public/assets/ "
          f"+ {len(case_names)} case assets into public/assets/case/")
    print(f"  staged promotions.json with {len(promos['promotions'])} promotions "
          f"({len(live)} enabled) + {staged_imgs} card images")


# THE THREE PUBLIC ROUTES, RETIRED.
#
# `render_pages` raises a file into place; nothing here deletes. That is the
# right default for a static build - a delete-on-clean would gut a cached
# Render workspace - but it means a route that stops being rendered keeps its
# old file forever, and a published file beats a redirect rule.
#
# So the retirement is EXPLICIT and narrow: exactly these three directories,
# named here, removed on every build. Anything else under public/play/ is
# untouched, and the harness copies are untouched because they live elsewhere.
RETIRED_PUBLIC_PATHS = (
    "play/vocabulary-clash",
    "play/word-connect",
    "play/word-detective",
    "play/detective/legacy",
)


def purge_retired(verbose: bool = True) -> int:
    removed = 0
    for rel in RETIRED_PUBLIC_PATHS:
        d = PUB / rel
        if d.is_dir():
            shutil.rmtree(d)
            removed += 1
            if verbose:
                print(f"  purged retired public/{rel}/")
    return removed


def render_pages(verbose: bool = True) -> int:
    import re as _re
    for rel, fn in PAGES:
        out = PUB / rel
        out.parent.mkdir(parents=True, exist_ok=True)
        html = fn()
        if rel in HARNESS_ONLY:
            # THE CANONICAL MUST POINT SOMEWHERE THAT EXISTS.
            #
            # These pages are built from the same builders as the old public
            # games, so their canonical still names the retired route. On a
            # noindexed test harness the canonical is not a ranking signal - it
            # is a broken link, and check-internal-links is right to fail it.
            # Point it at the harness page itself: honest about where it is,
            # and harmless because nothing indexes it.
            live_route = "/" + rel[:-len("index.html")]
            html = _re.sub(r'<link rel="canonical" href="[^"]*">',
                           f'<link rel="canonical" href="{ORIGIN}{live_route}">',
                           html, count=1)
            # A test harness must never be indexable. It is also disallowed in
            # robots.txt below, but the meta tag is the one that actually holds:
            # robots.txt is a request, a noindex is an instruction.
            html = _re.sub(r'<meta name="robots" content="[^"]*">',
                           '<meta name="robots" content="noindex,nofollow">', html, count=1)
        out.write_text(html, encoding="utf-8")
        if verbose:
            print(f"  wrote public/{rel} ({out.stat().st_size:,} B)")
    return len(PAGES)


def validate_promotions() -> None:
    """Check every live promotion's destination is a page that will ship.

    THE ORDERING BUG THIS EXISTS TO PREVENT.
    This check used to live inside stage_assets(), which runs BEFORE
    render_pages() writes the play pages, and on the --stage-only pass before
    build-routing.py has rebuilt public/ at all. So /play/ - a destination this
    very script generates a moment later - looked like a dead link, the check
    raised, and `set -e` aborted the whole production build. Render then had
    nothing to publish and kept serving the previous release, which is exactly
    what happened on the first attempt to deploy this phase: the site did not
    move, and the only evidence was in the build log.

    It runs after rendering now, against the tree the visitor will actually
    request, and it is skipped on the early pass for the same reason.
    """
    promo_src = ROOT / "content" / "play" / "promotions.json"
    try:
        promos = json.loads(promo_src.read_text(encoding="utf-8"))
    except Exception as exc:
        raise SystemExit(f"build-play: promotions.json is not valid JSON: {exc}")

    live = [p for p in promos["promotions"] if p.get("enabled") is not False]
    problems = []
    for p in live:
        for field in ("id", "headline", "description", "cta", "url", "placements"):
            if not p.get(field):
                problems.append(f"{p.get('id', '?')}: missing {field}")
        url = p.get("url", "")
        if url:
            rel = url.strip("/")
            page = PUB / rel / "index.html" if rel else PUB / "index.html"
            if not page.exists():
                problems.append(f"{p.get('id', '?')}: destination {url} has no page")
    if problems:
        raise SystemExit("build-play: promotion problems:\n  " + "\n  ".join(problems))


def main(stage_only: bool = False) -> int:
    emit_data()
    stage_assets()
    # The chain runs this script twice. build-routing.py deletes public/ and
    # rebuilds it from the routed source tree, so the first pass exists only so
    # build-discovery.py can validate the five allowlisted routes before routing
    # runs; the second pass writes the copy that actually ships. Rendering in
    # both passes keeps this script's only side effects identical every time,
    # which is what makes it safe to call in either position.
    n = render_pages(verbose=not stage_only)
    if not stage_only:
        purge_retired(verbose=True)
    print(f"play: {n} pages" + (" (early pass)" if stage_only else ""))
    # Only the final pass can be validated: the early pass runs before
    # build-routing.py has rebuilt public/, so its play pages do not exist yet.
    if not stage_only:
        validate_promotions()
    return 0


if __name__ == "__main__":
    sys.exit(main(stage_only="--stage-only" in sys.argv[1:]))
