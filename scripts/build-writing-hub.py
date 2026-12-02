#!/usr/bin/env python3
"""Build the BRYME Writing Hub — the expanded writing-education surface.

Content-driven (add a guide file in content/hub/guides, add a tool entry, and
rebuild — no generator change needed). Reuses the shared shell (page, esc,
schema, write, BASE) from the writing-first builder so the head/canonical/OG
handling and the hub navigation stay consistent.

Emits:
  /                       Hub homepage (overrides the writing-first home)
  /learn/                 all 20 sections grouped
  /learn/<section>/       one hub page per section (noindex while empty)
  /learn/<section>/<guide>/  one page per guide (canonical)
  /tools/ + /tools/<id>/  the in-browser tools
  /glossary/              searchable glossary
  /templates/             template library
  /checklists/            interactive checklists
  /problems/              common writing problems
  /search/                client-side site search
"""
from __future__ import annotations
import html
import importlib.util
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

# Reuse the writing-first builder's shell (page_wf, esc, write, BASE, TODAY) so
# head/canonical/OG/schema + the (updated) hub navigation stay consistent.
_spec = importlib.util.spec_from_file_location(
    "build_writing_first", str(ROOT / "scripts" / "build-writing-first.py"))
_bwf = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_bwf)

# BRYME Articles lives on this desk, so the desk home has to announce it. Its
# builder owns the copy and the stylesheet; importing it here keeps the ribbon
# identical to the landing page it points at (and reading it from disk is the
# same trick used for the shared shell above).
_aspec = importlib.util.spec_from_file_location(
    "build_articles", str(ROOT / "scripts" / "build-articles.py"))
_bart = importlib.util.module_from_spec(_aspec)
_aspec.loader.exec_module(_bart)
import articles_content as _articles_content  # noqa: E402
import r3_home  # noqa: E402  (R3 house landing page)

esc = _bwf.esc
write = _bwf.write
BASE = _bwf.BASE
TODAY = _bwf.TODAY
page_wf = _bwf.page_wf
nav = _bwf.nav
mobile_nav = _bwf.mobile_nav
howto_nav = _bwf.howto_nav
section_nav = _bwf.section_nav
affiliate_note = _bwf.affiliate_note
TOOLS_NAV = [
    ("tools", "/tools/", "All tools"),
    ("templates", "/templates/", "Templates"),
    ("checklists", "/checklists/", "Checklists"),
    ("writing", "/writing/", "Paid opportunities"),
    ("guides", "/guides/", "Writing guides"),
    ("glossary", "/glossary/", "Glossary"),
]
LEARN_NAV = [
    ("learn", "/learn/", "All how-tos"),
    ("examples", "/learn/examples/", "Examples"),
    ("dos-and-donts", "/learn/dos-and-donts/", "Dos & don'ts"),
    ("types-of-writing", "/learn/types-of-writing/", "Writing types"),
    ("academic-writing", "/learn/academic-writing/", "Academic"),
    ("creative-writing", "/learn/creative-writing/", "Creative"),
    ("editing-proofreading", "/learn/editing-proofreading/", "Editing"),
    ("writing-for-publication", "/learn/writing-for-publication/", "Get published"),
]
WRITING = _bwf.WRITING


def load(name: str):
    return json.loads((ROOT / "content" / "hub" / name).read_text(encoding="utf-8"))


SECTIONS = load("sections.json")
TOOL_CONTENT = json.loads((ROOT / "content" / "hub" / "tool-content.json").read_text(encoding="utf-8"))
GROUPS = {g["id"]: g for g in SECTIONS["groups"]}
SECTIONS_BY_ID = {s["id"]: s for s in SECTIONS["sections"]}
TOOLS = load("tools.json")["tools"]
TOOLS_BY_ID = {t["id"]: t for t in TOOLS}
GLOSSARY = load("glossary.json")["terms"]
TEMPLATES = load("templates.json")["templates"]
PURPOSES = load("purposes.json")
COMPARISONS = load("comparisons.json")["comparisons"]
REGIONAL = load("regional.json")
CHECKLISTS = load("checklists.json")["checklists"]
PROBLEMS = load("problems.json")["problems"]

# --------------------------------------------------------------------------
# Markdown subset renderer for guide bodies
# --------------------------------------------------------------------------
def render_md(text: str) -> str:
    blocks = []
    lines = text.split("\n")
    i = 0
    while i < len(lines):
        line = lines[i]
        stripped = line.strip()
        if not stripped:
            i += 1
            continue
        # heading
        if stripped.startswith("### "):
            blocks.append(f"<h3>{inline(stripped[4:])}</h3>")
            i += 1
            continue
        if stripped.startswith("## "):
            blocks.append(f"<h2>{inline(stripped[3:])}</h2>")
            i += 1
            continue
        if stripped.startswith("# "):
            blocks.append(f"<h2>{inline(stripped[2:])}</h2>")
            i += 1
            continue
        if stripped.startswith("---"):
            i += 1
            continue
        # pipe table:  | a | b |  /  |---|---|  /  | 1 | 2 |
        if (stripped.startswith("|") and stripped.endswith("|")
                and i + 1 < len(lines)
                and re.match(r"^\|[\s:|-]+\|$", lines[i + 1].strip())):
            def _cells(row: str) -> list[str]:
                return [c.strip() for c in row.strip().strip("|").split("|")]
            head = _cells(lines[i])
            i += 2  # skip header and the |---| separator
            body_rows = []
            while i < len(lines):
                r = lines[i].strip()
                if not (r.startswith("|") and r.endswith("|")):
                    break
                body_rows.append(_cells(r))
                i += 1
            thead = "".join(f"<th>{inline(c)}</th>" for c in head)
            tbody = "".join(
                "<tr>" + "".join(f"<td>{inline(c)}</td>" for c in row) + "</tr>"
                for row in body_rows)
            blocks.append(
                f'<div class="compare-scroll"><table class="compare-table">'
                f"<thead><tr>{thead}</tr></thead><tbody>{tbody}</tbody></table></div>")
            continue
        # blockquote
        if stripped.startswith("> "):
            q = []
            while i < len(lines) and lines[i].strip().startswith("> "):
                q.append(lines[i].strip()[2:])
                i += 1
            blocks.append(f"<blockquote>{inline(' '.join(q))}</blockquote>")
            continue
        # task / bullet / number lists
        if stripped.startswith("- [ ] ") or stripped.startswith("- [x] "):
            items = []
            while i < len(lines) and (lines[i].strip().startswith("- [ ]") or lines[i].strip().startswith("- [x]")):
                s = lines[i].strip()
                checked = s.startswith("- [x]")
                body = s[6:].strip()
                items.append(f'<li><label class="tl"><input type="checkbox"{" checked" if checked else ""}> {inline(body)}</label></li>')
                i += 1
            blocks.append('<ul class="task-list">' + "".join(items) + "</ul>")
            continue
        if stripped.startswith("- "):
            items = []
            while i < len(lines) and lines[i].strip().startswith("- "):
                items.append(f"<li>{inline(lines[i].strip()[2:])}</li>")
                i += 1
            blocks.append("<ul>" + "".join(items) + "</ul>")
            continue
        m = re.match(r"^\d+\.\s+(.*)$", stripped)
        if m:
            items = []
            while i < len(lines):
                mm = re.match(r"^\d+\.\s+(.*)$", lines[i].strip())
                if not mm:
                    break
                items.append(f"<li>{inline(mm.group(1))}</li>")
                i += 1
            blocks.append("<ol>" + "".join(items) + "</ol>")
            continue
        # paragraph: gather until blank line
        para = []
        while i < len(lines):
            s = lines[i].strip()
            if not s or s.startswith(("## ", "# ", "### ", "- ", "> ", "---", "|")):
                break
            if re.match(r"^\d+\.\s", s):
                break
            para.append(s)
            i += 1
        if para:
            blocks.append(f"<p>{inline(' '.join(para))}</p>")
    return "\n".join(blocks)


def inline(t: str) -> str:
    t = esc(t)
    # [label](href) - rendered before emphasis so a link inside *...* still works
    # (two published articles were shipping the literal markdown). The href class
    # excludes * so a stray asterisk in a URL can never become an <em> inside the
    # attribute. esc() has already run, so & and " are safe in the href. Plain
    # <a href>, no rel and no target: that is the convention every other external
    # link on the site follows.
    t = re.sub(r"\[([^\]]+)\]\(([^)\s*]+)\)", r'<a href="\2">\1</a>', t)
    t = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", t)
    t = re.sub(r"(?<!\*)\*([^*]+)\*(?!\*)", r"<em>\1</em>", t)
    return t


def parse_frontmatter(text: str) -> tuple[dict, str]:
    if not text.startswith("---"):
        return {}, text
    end = text.find("\n---", 3)
    if end == -1:
        return {}, text
    fm = text[3:end].strip()
    body = text[end + 4:].lstrip("\n")
    data = {}
    for line in fm.split("\n"):
        if ":" not in line:
            continue
        k, v = line.split(":", 1)
        k = k.strip()
        v = v.strip().strip("\"'")
        if v.startswith("[") and v.endswith("]"):
            if v == "[]":
                data[k] = []
            else:
                data[k] = [x.strip().strip("\"'") for x in v[1:-1].split(",") if x.strip()]
        else:
            data[k] = v
    return data, body


# --------------------------------------------------------------------------
# Page helpers
# --------------------------------------------------------------------------
def load_guides() -> list[dict]:
    """Load every hub guide, filling dataset figures in as they load.

    This is the one place all 197 guides pass through, so it is the one place
    that has to substitute. Guides write {{records}}, {{ai_prohibiting}} and
    the rest; writing_stats computes them from content/opportunities.json.
    Before this, those counts were typed into nine files as literals and had
    been drifting out of date ever since. An unknown token raises rather than
    rendering literally, so a typo cannot reach a published page.
    """
    from writing_stats import fill, fill_mapping  # local: keeps import cost off other builders

    guides = []
    for p in sorted((ROOT / "content" / "hub" / "guides").glob("*.md")):
        fm, body = parse_frontmatter(p.read_text(encoding="utf-8"))
        fm = fill_mapping(fm)
        fm["slug"] = p.stem
        fm["body"] = fill(body)
        fm["section"] = fm.get("section", "")
        guides.append(fm)
    return guides


GUIDES = load_guides()
GUIDES_BY_SLUG = {g["slug"]: g for g in GUIDES}
GUIDES_BY_SECTION: dict[str, list[dict]] = {}
for g in GUIDES:
    GUIDES_BY_SECTION.setdefault(g["section"], []).append(g)
for sec in GUIDES_BY_SECTION:
    GUIDES_BY_SECTION[sec].sort(key=lambda g: g.get("updated", ""), reverse=True)


def breadcrumb(*parts: list[str]) -> str:
    links = ['<a href="/">Home</a>']
    for label, href in parts:
        links.append(f'<a href="{esc(href)}">{esc(label)}</a>')
    return '<nav class="breadcrumb">' + " / ".join(links) + "</nav>"


LEVELS = {
    "beginner":     ("Beginner",     "Start here — assumes no prior knowledge."),
    "intermediate": ("Intermediate", "Assumes you can already draft and revise a piece."),
    "advanced":     ("Advanced",     "For longer or professional projects with higher stakes."),
}


def level_of(g: dict) -> str:
    lv = (g.get("level") or "intermediate").strip().lower()
    return lv if lv in LEVELS else "intermediate"


def level_badge(g: dict) -> str:
    """Skill-level tag. The word is always present, never colour alone."""
    lv = level_of(g)
    label, _ = LEVELS[lv]
    return f'<span class="level-badge level-{lv}">{esc(label)}</span>'


def guide_card(g: dict, heading: str = "h3") -> str:
    """Shared guide card carrying its skill level, so /learn/ can filter."""
    lv = level_of(g)
    return (f'<a class="guide-card" data-level="{lv}" href="/learn/{esc(g["section"])}/{esc(g["slug"])}/">'
            f'<span class="card-num">GUIDE</span>{level_badge(g)}'
            f'<{heading}>{esc(g["title"])}</{heading}>'
            f'<p>{esc(g.get("description", ""))}</p>'
            f'<span class="card-link">Open the guide →</span></a>')


def level_filter(guides: list[dict], label: str = "guides") -> str:
    """Static skill-level filter. Radio buttons, so it works without JS and is
    keyboard/screen-reader native; JS only hides cards."""
    counts = {k: sum(1 for g in guides if level_of(g) == k) for k in LEVELS}
    opts = [f'<label class="level-opt"><input type="radio" name="level" value="all" checked>'
            f'<span>All levels <b>{len(guides)}</b></span></label>']
    for key, (lab, _desc) in LEVELS.items():
        if not counts[key]:
            continue
        opts.append(f'<label class="level-opt level-opt-{key}"><input type="radio" name="level" value="{key}">'
                    f'<span>{esc(lab)} <b>{counts[key]}</b></span></label>')
    return (f'<form id="level-filter" class="level-filter" aria-label="Filter {esc(label)} by skill level">'
            f'<span class="level-filter-label">Your level</span>'
            f'<div class="level-opts">{"".join(opts)}</div>'
            f'<p id="level-note" class="level-note" aria-live="polite">Showing all {len(guides)} {esc(label)}.</p>'
            f'</form>')


def tool_links(items: list[str]) -> str:
    if not items:
        return ""
    cards = "".join(
        f'<a class="chip-card" href="/tools/{esc(t)}/"><b>🛠</b><span>{esc(TOOLS_BY_ID[t]["title"])}</span></a>'
        for t in items if t in TOOLS_BY_ID)
    return f'<div class="wrap"><section class="section"><div class="section-head"><div><p class="eyebrow">Tools that can help</p><h2>Try a free BRYME tool</h2></div><p>No account needed — these run right in your browser.</p></div><div class="guide-grid">{cards}</div></section></div>' if cards else ""


def related_links(items: list[str]) -> str:
    if not items:
        return ""
    cards = "".join(
        f'<a class="path-card" href="/learn/{esc(g["section"])}/{esc(g["slug"])}/"><span class="card-num">GUIDE</span><h3>{esc(g["title"])}</h3><p>{esc(g.get("description", ""))}</p><span class="card-link">Open the guide →</span></a>'
        for g in (GUIDES_BY_SLUG.get(s) for s in items) if g)
    return f'<div class="wrap"><section class="section alt"><div class="section-head"><div><p class="eyebrow">Related guides</p><h2>Go deeper</h2></div></div><div class="guide-grid">{cards}</div></section></div>' if cards else ""



def regional_note(g: dict) -> str:
    """Proposal §5: every major format guide carries a note where convention
    genuinely differs by country, linking to the full /regional/ reference.

    Only rendered when the guide declares one — a boilerplate note on every
    guide would be noise, and the proposal asks for it "where it matters"."""
    note = (g.get("regional") or "").strip()
    if not note:
        return ""
    return (f'<aside class="regional-note"><p class="regional-tag">Regional variation</p>'
            f'<p>{esc(note)} <a href="/regional/">See how conventions differ by country →</a></p></aside>')



# ---------------------------------------------------------------------------
# Brief §9: every article ends with a next step, never a dead end.
#
# Audit before this existed: 0 of 156 guide bodies linked into /writing/, while
# 134 linked to a tool. The loop Google -> article -> tool -> opportunity ->
# return was broken at exactly the opportunity step.
#
# The destination is chosen from the guide's own section and slug rather than
# bolted on identically everywhere, because a generic "find opportunities"
# button under a guide about semicolons is noise, not a next step.
# ---------------------------------------------------------------------------

NEXT_STEP_BY_SECTION = {
    "writing-for-publication": ("/writing/?status=acceptingnow&sort=pay",
        "Find a market for it", "Publications accepting pitches now, sorted by what they pay."),
    "freelance-paid-writing": ("/writing/?status=acceptingnow&sort=pay",
        "Find paid work", "Every publication BRYME has researched, filterable by pay and country."),
    "creative-writing": ("/writing/?type=fiction&status=acceptingnow",
        "Find somewhere to send it", "Publications currently reading fiction and poetry."),
    "academic-writing": ("/tools/citation-formatter/",
        "Format your references", "APA, MLA and Chicago from the details you already have."),
    "professional-writing": ("/templates/",
        "Start from a template", "Working templates for letters, reports, minutes and more."),
    "online-writing": ("/tools/readability-score/",
        "Check it reads easily", "Grade level and sentence length before you publish."),
    "editing-proofreading": ("/tools/",
        "Run it through the tools", "38 free checks — filler words, passive voice, clichés, repetition."),
    "grammar-language": ("/tools/",
        "Check your draft", "Free in-browser checks that catch what reading over it does not."),
    "research-sources": ("/tools/citation-formatter/",
        "Format your citations", "Turn source details into a correctly formatted reference."),
    "writing-process": ("/tools/outline-builder/",
        "Build the outline", "Plan the sections and budget the words before you draft."),
    "types-of-writing": ("/templates/",
        "Start from a template", "A working structure you can fill in."),
    "examples": ("/find/", "Find the guide for your task",
        "Describe what you are writing and BRYME routes you to it."),
    "common-problems": ("/find/", "Find the right guide",
        "Say what you are trying to write and get the guide, template and tool for it."),
    "dos-and-donts": ("/checklists/", "Check it against a checklist",
        "Run your draft past the list before you send it."),
    "writing-basics": ("/start/", "Follow the beginner path",
        "The essentials in order, so you are not guessing what to learn next."),
    "start-writing": ("/start/", "Follow the beginner path",
        "Twenty guides in the order that actually builds on itself."),
    "structure-formatting": ("/tools/outline-builder/", "Build the structure",
        "Plan your sections and budget the words before you draft."),
    "journaling-personal": ("/tools/random-writing-prompt/", "Get a prompt",
        "Something to write about when the page is blank."),
}

# Slug-level overrides where the section default would be wrong.
NEXT_STEP_BY_SLUG = {
    "how-to-pitch-an-editor": ("/writing/?status=acceptingnow&sort=pay",
        "Pitch one of these", "Publications accepting pitches now, with pay and word count stated."),
    "how-to-write-a-query-letter": ("/writing/?type=fiction",
        "Find a market", "Publications currently reading fiction."),
    "how-to-price-your-freelance-writing": ("/writing/?pay=250&sort=pay",
        "See what markets actually pay", "Publications paying $250 or more per piece."),
    "how-to-find-paying-publications": ("/writing/", "Search all 105",
        "Filter by country, genre, pay, length and status."),
    "how-to-handle-a-rejection": ("/tracker/", "Log it and move on",
        "Track what you sent where, so a no becomes data instead of a bad day."),
    "a-rejected-pitch-is-not-wasted": ("/tracker/", "Track the next one",
        "Free, private, stored in your browser."),
    "why-your-first-pitch-may-be-rejected": ("/tracker/", "Track your pitches",
        "See which markets reply and which never do."),
    "how-to-build-a-writing-portfolio": ("/writing/?status=acceptingnow",
        "Get a published credit", "Publications accepting work now."),
    "how-to-get-your-first-paid-writer-gig": ("/writing/?status=acceptingnow&sort=pay",
        "Start here", "Open markets, smallest barrier first."),
    "how-to-write-with-ai": ("/writing/", "Check the AI policy before you pitch",
        "BRYME records what each publication states about AI-assisted work."),
    "how-to-manage-a-long-writing-project": ("/tools/writing-timer/",
        "Start a session", "A timer for the block you are about to do."),
    "how-to-plan-a-novel": ("/tools/outline-builder/", "Build the plan",
        "Sections, order and a word budget you can actually hold."),
}


def next_step(g: dict) -> str:
    step = NEXT_STEP_BY_SLUG.get(g["slug"]) or NEXT_STEP_BY_SECTION.get(g["section"])
    if not step:
        return ""
    href, title, blurb = step
    return (f'<section class="section next-step"><div class="wrap">'
            f'<a class="next-step-card" href="{esc(href)}">'
            f'<span class="next-step-tag">Next step</span>'
            f'<span class="next-step-title">{esc(title)}</span>'
            f'<span class="next-step-blurb">{esc(blurb)}</span>'
            f'<span class="next-step-go" aria-hidden="true">→</span></a></div></section>')


def guide_page(g: dict) -> None:
    section = SECTIONS_BY_ID.get(g["section"])
    tool_items = g.get("tools", [])
    # Where the guide's tools live inline in prose, we render a section at the end.
    prose = render_md(g["body"])
    _words = len(re.sub(r"<[^>]+>", " ", prose).split())
    read_min = max(1, round(_words / 220))
    # The guide's own sections, given ids so a reader can jump them. Measured on
    # how-to-handle-a-rejection: 777 words, six h2 headings, and no way to reach
    # any of them except by scrolling. Ids come from the heading text, so a guide
    # that renames a section keeps working, and duplicates get an index.
    _toc, _seen = [], {}
    def _slug_heading(match):
        text = re.sub(r"<[^>]+>", "", match.group(1)).strip()
        base = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-") or "section"
        n = _seen.get(base, 0)
        _seen[base] = n + 1
        sid = base if not n else f"{base}-{n + 1}"
        _toc.append((sid, text))
        return f'<h2 id="{sid}">{match.group(1)}</h2>'
    prose_with_ids = re.sub(r"<h2>(.*?)</h2>", _slug_heading, prose, flags=re.S)
    # Three sections or more is worth a jump list; fewer is noise.
    toc_html = ""
    if len(_toc) >= 3:
        links = "".join(f'<li><a href="#{esc(i)}">{esc(t)}</a></li>' for i, t in _toc)
        toc_html = (f'<nav class="guide-toc" aria-label="On this page">'
                    f'<p class="guide-toc-h">On this page</p><ol>{links}</ol></nav>')
    body = f'''{howto_nav(g['section'])}<div class="wrap">{breadcrumb(("Learn", "/learn/"), (section["title"], f"/learn/{section['id']}/"), (g["title"], ""))}
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>{esc(section['title'])}</p>
<h1>{esc(g['title'])}</h1>
<p class="article-dek">{esc(g.get('description', ''))}</p>
<p class="level-line">{level_badge(g)} <span class="level-desc">{esc(LEVELS[level_of(g)][1])}</span></p>
<p class="byline">Researched &amp; written by <a href="/author/ibrahim-sodiq/">BRYME Editorial Desk</a> &middot; {read_min} min read &middot; Updated {esc(g.get('updated') or TODAY)}</p>
<a class="btn secondary" href="/learn/{esc(section['id'])}/">← All {esc(section['title'])} guides</a></section>
<section class="section guide-body"><div class="prose">{prose_with_ids}{regional_note(g)}</div>{toc_html}</section></div>
{affiliate_note() if g.get('affiliate') else ''}{tool_links(tool_items)}{next_step(g)}{related_links(g.get('related', []))}'''
    write(f"/learn/{g['section']}/{g['slug']}/", page_wf(
        title=f"{g.get('seo_title') or g['title']} | BRYME writing guides",
        description=g.get("description", ""),
        route=f"/learn/{g['section']}/{g['slug']}/",
        current="learn", body=body,
        schema_data={"@context": "https://schema.org", "@type": "Article",
                     "headline": g["title"], "description": g.get("description", ""),
                     "url": f"{BASE}/learn/{g['section']}/{g['slug']}/",
                     "datePublished": TODAY + "T00:00:00+01:00", "dateModified": (g.get("updated") or TODAY).replace("-", "-") + "T00:00:00+01:00",
                     "author": {"@type": "Person", "name": "BRYME Editorial Desk", "url": BASE + "/author/ibrahim-sodiq/"},
                     "publisher": {"@type": "Organization", "name": "BRYME", "url": BASE + "/"},
                     "mainEntityOfPage": f"{BASE}/learn/{g['section']}/{g['slug']}/"},
        schema_extra={"@context": "https://schema.org", "@type": "BreadcrumbList",
                      "itemListElement": [
                          {"@type": "ListItem", "position": 1, "name": "Home", "item": BASE + "/"},
                          {"@type": "ListItem", "position": 2, "name": "How-tos", "item": BASE + "/learn/"},
                          {"@type": "ListItem", "position": 3, "name": SECTIONS_BY_ID[g["section"]]["title"], "item": f"{BASE}/learn/{g['section']}/"},
                          {"@type": "ListItem", "position": 4, "name": g["title"]}]}))


def section_hub(sec: dict) -> None:
    guides = GUIDES_BY_SECTION.get(sec["id"], [])
    # The four "utility" sections (tools, templates, checklists, glossary) are
    # served by their own dedicated hub pages rather than guides. Render them as
    # an indexable landing that links to the hub.
    utility = {
        "writing-tools": ("/tools/", len(TOOLS), "free tools", "Open the tool library"),
        "writing-templates": ("/templates/", len(TEMPLATES), "templates", "Open the template library"),
        "writing-checklists": ("/checklists/", len(CHECKLISTS), "checklists", "Open the checklists"),
        "writing-glossary": ("/glossary/", len(GLOSSARY), "terms", "Open the glossary"),
    }
    if sec["id"] in utility:
        href, n, noun, label = utility[sec["id"]]
        cards = f'<a class="path-card" href="{href}"><span class="card-num">OPEN</span><h3>{esc(sec["title"])}</h3><p>{esc(sec.get("tagline", sec.get("description", "")))}</p><span class="card-link">{label} →</span></a>'
        content = f'<section class="section"><div class="guide-grid">{cards}</div></section>'
        # also show a few representative items
        extra = ""
        if sec["id"] == "writing-tools":
            extra = '<section class="section alt"><div class="section-head"><div><p class="eyebrow">Popular</p><h2>Start with these tools.</h2></div></div><div class="guide-grid">' + "".join(f'<a class="chip-card" href="/tools/{esc(t["id"])}/"><b>🛠</b><span>{esc(t["title"])}</span></a>' for t in TOOLS[:8]) + '</div></section>'
        elif sec["id"] == "writing-templates":
            extra = '<section class="section alt"><div class="section-head"><div><p class="eyebrow">Popular</p><h2>Most-used templates.</h2></div></div><div class="guide-grid">' + "".join(f'<a class="guide-card" href="/templates/#{esc(t["id"])}"><span class="card-num">{esc(t["title"][:8].upper())}</span><h3>{esc(t["title"])}</h3><p>{esc(t["use"])}</p><span class="card-link">View →</span></a>' for t in TEMPLATES[:6]) + '</div></section>'
        body = f'''{howto_nav(sec['id'])}<div class="wrap">{breadcrumb(("Learn", "/learn/"))}
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>{esc(sec['icon'])} Writing Hub</p>
<h1>{esc(sec['title'])}.</h1>
<p>{esc(sec.get('tagline', sec.get('description', '')))}</p>
<div class="source-line"><span><b>{n}</b> {noun}</span></div></section>
{content}{extra}</div>'''
        write(f"/learn/{sec['id']}/", page_wf(
            title=f"{sec['title']}: the learn index | BRYME", description=sec.get("description", "").replace("\n", " "),
            route=f"/learn/{sec['id']}/", current="learn", body=body, robots="index,follow"))
        return
    pillars = sec.get("pillars") or []
    if pillars and guides:
        # Pillar-hub layout (Part E): the section page becomes a real hub —
        # a chip index, then one anchored cluster per pillar with a blurb,
        # its guide cards (any section; hubs aggregate), related links and
        # optionally the investigative essays. Anything unassigned falls
        # through to a catch-all so no guide is orphaned.
        assigned = set()
        chips = "".join(
            f'<a class="chip-card" href="#pillar-{esc(p["id"])}"><b>{esc(p.get("icon", "▸"))}</b>'
            f'<span>{esc(p["title"])}</span></a>' for p in pillars)
        parts = [f'<section class="section"><div class="guide-grid">{chips}</div></section>']
        for p in pillars:
            p_cards = []
            for s in p.get("guides", []):
                g = GUIDES_BY_SLUG.get(s)
                if g:
                    p_cards.append(guide_card(g, "h3"))
                    assigned.add(s)
                else:
                    print(f"  ! pillar '{p['id']}': no guide with slug '{s}'")
            if p.get("essays"):
                p_cards.extend(essay_card(e) for e in ESSAYS)
            rel = ""
            links = p.get("links") or []
            if links:
                rel = '<p class="meta">Related: ' + " &middot; ".join(
                    f'<a href="{esc(h)}">{esc(t)}</a>' for t, h in links) + "</p>"
            grid = f'<div class="guide-grid">{"".join(p_cards)}</div>' if p_cards else ""
            parts.append(
                f'<section class="section alt"><div class="section-head"><div>'
                f'<p class="eyebrow">Pillar</p><h2 id="pillar-{esc(p["id"])}">{esc(p["title"])}</h2>'
                f'</div></div><div class="prose"><p>{esc(p.get("blurb", ""))}</p></div>{rel}{grid}</section>')
        rest = [g for g in guides if g["slug"] not in assigned]
        if rest:
            rest_cards = "".join(guide_card(g, "h3") for g in rest)
            parts.append(
                f'<section class="section"><div class="section-head"><div>'
                f'<p class="eyebrow">More</p><h2>Everything else in {esc(sec["title"])}</h2>'
                f'</div></div><div class="guide-grid">{rest_cards}</div></section>')
        content = "".join(parts)
        robots = "index,follow"
    elif guides:
        cards = "".join(guide_card(g, "h2") for g in guides)
        content = (f'<section class="section">{level_filter(guides)}'
                   f'<div class="guide-grid">{cards}</div></section>')
        robots = "index,follow"
    else:
        content = '<section class="section"><div class="prose"><p>This section is being written. Check back soon — BRYME adds new guides steadily. In the meantime, browse the <a href="/learn/">full library</a> or the <a href="/writing/">paid writing opportunities</a>.</p></div></section>'
        robots = "noindex,follow"
    body = f'''{howto_nav(sec['id'])}<div class="wrap">{breadcrumb(("Learn", "/learn/"))}
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>{esc(sec['icon'])} Writing Hub</p>
<h1>{esc(sec['title'])}.</h1>
<p>{esc(sec.get('tagline', sec.get('description', '')))}</p>
<div class="source-line"><span><b>{len(guides)}</b> guides published</span><span><b>{len(WRITING)}</b> paid opportunities</span></div></section>
{content}</div>'''
    write(f"/learn/{sec['id']}/", page_wf(
        title=f"{sec['title']} | BRYME writing guides",
        description=sec.get("description", ""),
        route=f"/learn/{sec['id']}/", current="learn", body=body, robots=robots))


def tools_index() -> None:
    cats = {"count": "Count and measure", "analyze": "Analyse your writing", "format": "Format and clean text", "work": "Work and plan"}
    grid = []
    for t in TOOLS:
        grid.append(f'<a class="path-card" href="/tools/{esc(t["id"])}/"><span class="card-num">TOOL</span><h3>{esc(t["title"])}</h3><p>{esc(t["short"])}</p><span class="card-link">Use the tool →</span></a>')
    body = f'''<div class="wrap">{breadcrumb(("Learn", "/learn/"))}
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Free, in-browser</p>
<h1>Writing tools.</h1>
<p>{len(TOOLS)} free utilities that run right in your browser. No account, no download — type and get instant answers for counting, checking, formatting and planning your writing.</p></section>
{section_nav(TOOLS_NAV, "Writing resources", "tools")}
<section class="section"><div class="guide-grid">{''.join(grid)}</div></section></div>'''
    write("/tools/", page_wf(title="Writing tools — free word counter, character counter and more | BRYME A count you trust is one you can quote back with confidence - which is the difference between telling an editor two thousand words and hoping. None of these tools can tell you a sentence is good - that stays your job - but every one of them can show you exactly where to look first. Money that arrives late, or never, is the most common freelance failure - and almost always a tracking failure first.",
                            description=f"{len(TOOLS)} free in-browser writing tools: word counter, character counter, reading time, readability score, case converter, text cleaner, outline generator and more. No account needed.",
                            route="/tools/", current="tools", body=body,
                            schema_data={"@context": "https://schema.org", "@type": "CollectionPage", "name": "BRYME writing tools", "url": BASE + "/tools/"}))



CAT_FIT = {
    "count": "Counting tools answer one question precisely: how much? They matter at the boundaries - the limit on a form, the length an editor asked for, the session you promised yourself. Used once, a counter answers a question; used as a habit, it keeps your work inside the frames that get it read.",
    "format": "Formatting tools are the honest kind of tidy: they change nothing you said, only how it is carried. Run them before proofreading, not after - there is no sense polishing text a cleanup pass is about to reshape, and a clean base makes every later check mean what it says.",
    "analyze": "Analysis tools put numbers where a writer's blind spots live: the sentence you always write, the word you lean on, the reading level you drifted into. The number is never the verdict - it is the pointer. Read each flag in its sentence, keep what is deliberate, fix what is not.",
    "quality": "Quality tools are the last pass, not the first: they catch what familiarity has made you blind to once the real work is done. Used at the end they are a safety net; used at the start they become a way to avoid writing. Finish the draft first, then let the checks be ruthless on your behalf. The order matters less than the habit: same pass, same checks, every time, so nothing depends on how tired you are.",
    "work": "Working-writer tools guard the commercial side of the craft: the rate, the invoice, the deadline, the agreement. The writing only pays if the paperwork holds, and these do the arithmetic and the tracking that busy weeks push aside - the ten minutes here that protect the invoice are never wasted.",
}

_TOOL_BY_ID = {t["id"]: t for t in TOOLS}

def _cat_neighbours(this_id: str, category: str) -> str:
    """Two sibling tools from the same category - real links, not filler."""
    sibs = [t2 for t2 in TOOLS if t2.get("category") == category and t2["id"] != this_id][:2]
    if not sibs:
        return "the rest of the <a href=\"/tools/\">writing tools shelf</a>"
    parts = [f'<a href="/tools/{esc(t2["id"])}/">{esc(t2["title"])}</a>' for t2 in sibs]
    return " and ".join(parts)


def tool_page(t: dict) -> None:
    # Substantive per-tool SEO content (how/what/why) so tool pages aren't thin.
    tc = TOOL_CONTENT.get(t["id"], {})
    about = ""
    if tc:
        about = f'''<section class="section"><div class="wrap"><div class="section-head"><div><p class="eyebrow">About this tool</p><h2>How to use the {esc(t['title'].lower())}.</h2></div></div>
<div class="prose">
<p><b>What it does.</b> {inline(tc.get('what', t.get('description', '')))}</p>
<p><b>How to use it.</b> {inline(tc.get('howto', ''))}</p><p><b>Why it matters.</b> {inline(tc.get('why', ''))}</p>
<p><b>Your data.</b> The tool runs entirely in your browser - text you paste never leaves the page, and nothing is uploaded to a server.</p>
</div>
<div class="prose">
<h2>Good to know</h2>
<p>{inline(tc.get('know', ''))}</p>
<h2>Where this fits</h2>
<p>{CAT_FIT.get(t.get('category', ''), '')}</p>
<p><b>Category neighbours:</b> {_cat_neighbours(t['id'], t.get('category', ''))}</p>
<p class="byline">Maintained by the BRYME writing desk.</p>
</div>
<div class="related-cta"><a class="btn secondary" href="/tools/">← All writing tools</a></div>
</div></section>'''
    body = f'''<div class="wrap">{breadcrumb(("Writing tools", "/tools/"))}
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Free tool</p>
<h1>{esc(t['title'])}.</h1>
<p>{esc(t['description'])}</p>
<a class="btn secondary" href="/tools/">← All tools</a></section>
<section class="section">{render_tool(t)}</section></div>
{about}'''
    st = t.get("seo_title") or f"{t['title']} — free online writing tool | BRYME"
    sd = t.get("seo_desc") or f"Free {t['title'].lower()} from BRYME. It works instantly in your browser — no account, no upload, no download."
    head_extra = ('<link rel="stylesheet" href="/assets/writer-portfolio-builder.css">'
                  if t["id"] == "portfolio-builder" else "")
    write(f"/tools/{t['id']}/", page_wf(
        title=st,
        description=sd,
        route=f"/tools/{t['id']}/", current="tools", body=body,
        schema_data={"@context": "https://schema.org", "@type": "WebApplication", "name": t["title"], "applicationCategory": "Utility", "url": f"{BASE}/tools/{t['id']}/", "operatingSystem": "Any", "description": t["description"], "publisher": {"@type": "Organization", "name": "BRYME", "url": BASE + "/"}},
        head_extra=head_extra))


def pdf_render(i: str) -> str:
    """Markup for the in-browser PDF tools (fully client-side)."""
    if i == "pdf-editor":
        return '''<div class="tool-prose"><p>Open a PDF and <b>rotate, delete, reorder or merge</b> its pages, then export a new PDF. Runs entirely in your browser — nothing is uploaded.</p>
<label for="pdf-file">Choose a PDF</label><input id="pdf-file" type="file" accept="application/pdf">
<input id="pdf-file-src" type="file" accept="application/pdf" aria-label="Choose a PDF file" style="display:none">
<div class="tool-actions"><button id="editor-export" class="btn">Export edited PDF</button></div>
<div class="tool-note" id="editor-status"></div>
<span class="tool-note" id="editor-count"></span>
<div class="pdf-pages" id="pages-list"></div></div>'''
    if i == "pdf-to-text":
        return '''<div class="tool-prose"><p>Extract the text from a PDF so you can copy, edit or reuse it. Runs in your browser.</p>
<label for="pdft-text-file">Choose a PDF</label><input id="pdft-text-file" type="file" accept="application/pdf">
<textarea id="pdft-out" readonly aria-label="Extracted text (read-only)" placeholder="Extracted text appears here…"></textarea>
<div class="tool-actions"><button id="pdft-copy" class="btn">Copy text</button></div>
<span class="tool-note" id="pdft-count"></span>
<div class="tool-note" id="pdft-status"></div></div>'''
    if i == "text-to-pdf":
        return '''<div class="tool-prose"><p>Turn plain text into a clean, downloadable PDF. Great for a first draft or a simple document. Runs in your browser.</p>
<label for="txt2pdf-in">Your text</label><textarea id="txt2pdf-in" placeholder="Type or paste your text here…"></textarea>
<div class="tool-actions"><button id="txt2pdf-go" class="btn">Create PDF</button></div>
<div class="tool-note" id="txt2pdf-status"></div></div>'''
    if i == "images-to-pdf":
        return '''<div class="tool-prose"><p>Turn one or more JPG/PNG images into a single PDF, each on its own page. Runs in your browser.</p>
<label for="img2pdf-file">Choose images</label><input id="img2pdf-file" type="file" accept="image/*" multiple>
<div class="tool-actions"><button id="img2pdf-add" class="btn">Add images</button></div>
<div class="tool-note" id="img2pdf-status"></div></div>'''
    return ""


def render_tool(t: dict) -> str:
    i = t["id"]
    if i == "portfolio-builder":
        return '''<div class="tool-box wpb-shell">
<div class="tool-prose wpb-intro"><p>Build a clean, shareable portfolio page from your bio, writing areas and public clips. Preview as you go, then download a standalone HTML file you can host anywhere. No account, upload or auto-save.</p></div>
<div class="wpb-layout">
<form class="wpb-form" id="wpb-form" autocomplete="off" novalidate>
<fieldset class="wpb-fieldset"><legend>About you</legend>
<div class="tool-grid">
<div class="tool-input"><label for="wpb-name">Name or professional byline <span aria-hidden="true">*</span></label><input id="wpb-name" type="text" maxlength="80" autocomplete="name" placeholder="Your name" required></div>
<div class="tool-input"><label for="wpb-tagline">What you write</label><input id="wpb-tagline" type="text" maxlength="120" placeholder="Freelance culture writer and essayist"></div>
<div class="tool-input"><label for="wpb-location">Location (optional)</label><input id="wpb-location" type="text" maxlength="80" autocomplete="address-level2" placeholder="Lagos, Nigeria"></div>
<div class="tool-input"><label for="wpb-focus">Topics or formats</label><input id="wpb-focus" type="text" maxlength="240" placeholder="Culture, books, personal essays"><p class="wpb-help">Separate areas with commas. Keep them specific and true to your work.</p></div>
</div>
<label for="wpb-bio">Short bio</label><textarea id="wpb-bio" rows="4" maxlength="700" placeholder="Two or three factual sentences: who you are, what you cover, and the work you want to do."></textarea>
</fieldset>
<fieldset class="wpb-fieldset"><legend>Selected work</legend><p class="wpb-help">Use links you are allowed to share publicly. A few relevant clips are stronger than an exhaustive list.</p>
<div id="wpb-samples">
<fieldset class="wpb-sample" data-wpb-sample><legend>Sample 1</legend>
<label>Title <input type="text" data-wpb-field="title" maxlength="100" placeholder="Title of the piece"></label>
<label>Publication / client <input type="text" data-wpb-field="publication" maxlength="100" placeholder="Where it appeared (optional)"></label>
<label>Public link <input type="url" data-wpb-field="url" maxlength="500" placeholder="https://example.com/your-piece" inputmode="url"></label>
<label>One-line note <textarea data-wpb-field="summary" rows="2" maxlength="400" placeholder="What this sample demonstrates (optional)"></textarea></label>
<button class="btn secondary" type="button" data-remove-sample disabled>Remove this sample</button>
</fieldset>
</div>
<button class="btn secondary" id="wpb-add-sample" type="button">+ Add another sample</button>
</fieldset>
<fieldset class="wpb-fieldset"><legend>Contact and links</legend>
<div class="tool-grid">
<div class="tool-input"><label for="wpb-email">Public contact email (optional)</label><input id="wpb-email" type="email" maxlength="254" autocomplete="email" placeholder="you@example.com"></div>
<div class="tool-input"><label for="wpb-website">Website (optional)</label><input id="wpb-website" type="url" maxlength="500" placeholder="https://yourname.com" inputmode="url"></div>
<div class="tool-input"><label for="wpb-profile">Other public profile (optional)</label><input id="wpb-profile" type="url" maxlength="500" placeholder="https://www.linkedin.com/in/you" inputmode="url"></div>
</div>
<p class="wpb-help">Only add contact details and links you are comfortable making public.</p>
</fieldset>
<div class="wpb-actions"><button class="btn" id="wpb-download" type="button">Download portfolio HTML</button><button class="btn secondary" id="wpb-reset" type="button">Clear form</button></div>
<p class="wpb-status" id="wpb-status" role="status" aria-live="polite"></p>
<p class="wpb-warning" id="wpb-link-warning" role="status" aria-live="polite" hidden></p>
<p class="wpb-help">Your details stay in this browser session unless you download them. Nothing is sent to BRYME. The HTML file is yours to host; check every link and remove anything private before sharing.</p>
</form>
<section class="wpb-preview-panel" aria-labelledby="wpb-preview-title"><h2 id="wpb-preview-title">Live preview</h2><p>This is what the downloaded portfolio will look like.</p><div class="wpb-preview" id="wpb-preview"></div></section>
</div></div>
<script src="/assets/writer-portfolio-builder.js?v=1" defer></script>'''
    if i == "freelance-rate-calculator":
        return f'''<div class="tool-box"><div class="tool-prose">
<div class="tool-grid">
<div class="tool-input"><label for="rc-target">Take-home you need per year (USD)</label><input id="rc-target" type="number" min="0" step="500" value="24000"></div>
<div class="tool-input"><label for="rc-tax">Tax + contributions (%)</label><input id="rc-tax" type="number" min="0" max="80" step="1" value="25"></div>
<div class="tool-input"><label for="rc-expenses">Business expenses per year (USD)</label><input id="rc-expenses" type="number" min="0" step="100" value="1200"></div>
<div class="tool-input"><label for="rc-weeks">Weeks you will work</label><input id="rc-weeks" type="number" min="1" max="52" step="1" value="46"></div>
<div class="tool-input"><label for="rc-billable">Billable hours per week</label><input id="rc-billable" type="number" min="1" max="60" step="1" value="20"></div>
<div class="tool-input"><label for="rc-wpm">Words you draft per billable hour</label><input id="rc-wpm" type="number" min="50" max="3000" step="50" value="500"></div>
<div class="tool-input"><label for="rc-piece">Typical piece length (words)</label><input id="rc-piece" type="number" min="100" step="100" value="1200"></div>
</div>
<div class="tool-result" id="out" aria-live="polite"></div></div></div>
<script src="/assets/hub-tools.js?v=5" data-hub-tool="freelance-rate-calculator"></script>'''

    if i == "deadline-tracker":
        return '''<div class="tool-box"><div class="tool-prose">
<div class="tool-grid">
<div class="tool-input"><label for="dt-name">What is due</label><input id="dt-name" type="text" maxlength="80" placeholder="Feature for Client X"></div>
<div class="tool-input"><label for="dt-date">Due date</label><input id="dt-date" type="date"></div>
</div>
<div class="tool-actions"><button id="dt-add" class="btn" type="button">Add deadline</button></div>
<p class="tool-note" id="dt-status" aria-live="polite"></p>
<div id="dt-list"></div>
<p class="tool-note">The list lives in this browser only - nothing is uploaded. Clearing site data clears the list, so export anything precious first.</p>
</div></div>
<script src="/assets/hub-tools.js?v=5" data-hub-tool="deadline-tracker"></script>'''

    if i == "tax-estimator":
        return '''<div class="tool-box"><div class="tool-prose">
<div class="tool-grid">
<div class="tool-input"><label for="te-income">What clients will pay you this year (USD)</label><input id="te-income" type="number" min="0" step="500" value="18000"></div>
<div class="tool-input"><label for="te-expenses">Deductible business expenses (USD)</label><input id="te-expenses" type="number" min="0" step="100" value="800"></div>
<div class="tool-input"><label for="te-rate">Set-aside rate (%)</label><input id="te-rate" type="number" min="0" max="90" step="1" value="25"></div>
<div class="tool-input"><label for="te-already">Already set aside so far (USD)</label><input id="te-already" type="number" min="0" step="100" value="0"></div>
</div>
<div class="tool-result" id="te-out" aria-live="polite"></div></div></div>
<script src="/assets/hub-tools.js?v=5" data-hub-tool="tax-estimator"></script>'''

    if i == "income-tracker":
        return '''<div class="tool-box"><div class="tool-prose">
<div class="tool-grid">
<div class="tool-input"><label for="it-client">Client / publication</label><input id="it-client" type="text" placeholder="Who paid you"></div>
<div class="tool-input"><label for="it-amount">Amount (USD)</label><input id="it-amount" type="number" min="0" step="10" placeholder="250"></div>
<div class="tool-input"><label for="it-date">Date</label><input id="it-date" type="date"></div>
<div class="tool-input"><label for="it-status">Status</label><select id="it-status"><option value="paid">Paid</option><option value="invoiced">Invoiced</option><option value="pending">Pending</option></select></div>
</div>
<div class="tool-actions"><button id="it-add" class="btn">Add entry</button></div>
<div class="tool-result" id="it-out" aria-live="polite"></div>
<div id="it-list"></div>
<div class="tool-actions"><button id="it-export" class="btn secondary">Export CSV</button> <button id="it-clear" class="btn secondary">Clear all</button></div>
<p class="tool-note">Stored only in this browser (localStorage) - export a CSV now and then so a cleared cache never costs you your records.</p></div></div>
<script src="/assets/hub-tools.js?v=5" data-hub-tool="income-tracker"></script>'''

    if i == "structure-quiz":
        return '''<style>
.sq-q{font-size:15.5px;margin:16px 0 8px}
.sq-step{font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:var(--dim);margin:12px 0 0}
.sq-opts{display:flex;flex-direction:column;gap:8px;max-width:640px}
.sq-opt{border:1px solid var(--line-strong);border-radius:10px;padding:10px 14px;font:inherit;font-size:14.5px;background:var(--card);cursor:pointer;text-align:left}
.sq-opt:hover{border-color:var(--accent)}
.sq-ok{border-color:#2e7d32;background:rgba(46,125,50,.08);font-weight:700}
.sq-no{border-color:#b3402e;background:rgba(179,64,46,.08)}
.sq-why{border-left:3px solid var(--accent);padding:8px 12px;font-size:13.5px;color:var(--dim);max-width:640px;margin:10px 0}
.sq-next{border:1px solid var(--line-strong);background:var(--card);border-radius:8px;padding:8px 18px;font:inherit;font-size:14px;cursor:pointer}
.sq-score{font-size:30px;font-weight:800;margin:10px 0 4px}
</style><div class="tool-box"><div class="tool-prose">
<div id="structure-quiz-calc"></div>
<noscript><p><b>The short static version:</b> an opening earns the next sentence; the inverted pyramid puts the least important news last; a nut graf says what the piece is and why now; Act One sets hero, world and problem; show feelings through action, not labels; a skimmable skeleton should carry the argument alone; meaning is a thread, not a conclusion-slot; and professionals outline the point plus three-to-five proving moves before drafting.</p></noscript>
</div></div>
<script src="/assets/hub-tools.js?v=5" data-hub-tool="structure-quiz"></script>'''

    if i == "freelance-agreement-builder":
        return '''<style>
#agr-sheet{background:#fff;color:#1a1a1a;max-width:720px;margin:18px auto;padding:36px 44px;border:1px solid #d8d2c8;font-family:Georgia,'Times New Roman',serif;font-size:14px;line-height:1.55}
#agr-sheet h2{font-size:20px;text-align:center;letter-spacing:.08em;margin:0 0 20px}
#agr-sheet ol{padding-left:22px;margin:10px 0}
#agr-sheet li{margin-bottom:9px}
#agr-sheet .sig{display:flex;justify-content:space-between;gap:30px;margin-top:34px;font-size:13px}
#agr-sheet .sig div{flex:1;border-top:1px solid #1a1a1a;padding-top:5px}
@media print{body *{visibility:hidden}#agr-sheet,#agr-sheet *{visibility:visible}#agr-sheet{position:absolute;left:0;top:0;width:100%;border:none;margin:0;padding:24px}}
</style><div class="tool-box"><div class="tool-prose">
<div class="tool-grid">
<div class="tool-input"><label for="agr-from">Writer / business name</label><input id="agr-from" placeholder="Your name or business"></div>
<div class="tool-input"><label for="agr-fromemail">Writer email</label><input id="agr-fromemail" placeholder="you@example.com"></div>
<div class="tool-input"><label for="agr-client">Client name</label><input id="agr-client" placeholder="The Publication Co."></div>
<div class="tool-input"><label for="agr-clientemail">Client email</label><input id="agr-clientemail" placeholder="editor@publication.com"></div>
<div class="tool-input"><label for="agr-project">Project (one line)</label><input id="agr-project" placeholder="Four monthly blog articles for the client's technology blog"></div>
<div class="tool-input"><label for="agr-fee">Fee (amount)</label><input id="agr-fee" type="number" min="0" step="0.01" placeholder="1200"></div>
<div class="tool-input"><label for="agr-currency">Currency</label><select id="agr-currency">
<option value="USD">USD &mdash; US dollar ($)</option>
<option value="GBP">GBP &mdash; pound sterling (&pound;)</option>
<option value="EUR">EUR &mdash; euro (&euro;)</option>
<option value="CAD">CAD &mdash; Canadian dollar (CA$)</option>
<option value="AUD">AUD &mdash; Australian dollar (A$)</option>
<option value="NGN">NGN &mdash; Nigerian naira (&#8358;)</option>
<option value="KES">KES &mdash; Kenyan shilling (KSh)</option>
<option value="ZAR">ZAR &mdash; South African rand (R)</option>
<option value="GHS">GHS &mdash; Ghanaian cedi (GH&#8373;)</option>
<option value="INR">INR &mdash; Indian rupee (&#8377;)</option>
</select></div>
<div class="tool-input"><label for="agr-terms">Payment terms</label><select id="agr-terms">
<option value="50% advance, 50% on delivery of the final deliverables">50% advance, 50% on delivery</option>
<option value="100% payable within 15 days of delivery (net 15)">On delivery, net 15</option>
<option value="100% payable within 30 days of invoice (net 30)">On invoice, net 30</option>
</select></div>
<div class="tool-input"><label for="agr-revisions">Revision rounds included</label><input id="agr-revisions" type="number" min="0" max="10" step="1" value="2"></div>
<div class="tool-input"><label for="agr-killfee">If cancelled after work starts, writer receives</label><select id="agr-killfee">
<option value="25">25% of the fee</option>
<option value="50" selected>50% of the fee</option>
<option value="none">No kill fee (not recommended)</option>
</select></div>
<div class="tool-input"><label for="agr-law">Governing law (place)</label><input id="agr-law" placeholder="e.g. Lagos, Nigeria / England and Wales / New York"></div>
<div class="tool-input"><label for="agr-date">Date</label><input id="agr-date" type="date"></div>
</div>
<p style="margin:14px 0 6px"><b>Deliverables (the agreed work)</b> &mdash; one per line:</p>
<div class="tool-grid"><div class="tool-input"><textarea id="agr-deliverables" aria-label="Deliverables, one per line" rows="4" placeholder="Article 1: 1,200 words on X&#10;Article 2: 1,200 words on Y&#10;A published internal link set"></textarea></div></div>
<div class="actions" style="margin-top:14px"><button id="agr-print" class="btn" type="button">Print / save as PDF</button> <button id="agr-reset" class="btn secondary" type="button">Reset</button></div>
<p class="meta">A general template for ordinary writing engagements &mdash; not legal advice. For high-value or unusual deals, have it reviewed locally. Everything stays in this browser.</p>
</div></div>
<div id="agr-sheet" aria-label="Agreement preview"></div>
<script src="/assets/hub-tools.js?v=5" data-hub-tool="freelance-agreement-builder"></script>'''

    if i == "invoice-generator":
        return '''<style>
#inv-sheet{background:#fff;color:#1a1a1a;max-width:720px;margin:18px auto;padding:36px 40px;border:1px solid #d8d2c8;font-family:Georgia,'Times New Roman',serif}
#inv-sheet h2{font-size:26px;letter-spacing:.14em;margin:0 0 18px}
#inv-meta{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;font-size:14px;margin-bottom:18px}
#inv-items-table{width:100%;border-collapse:collapse;font-size:14px;margin:12px 0}
#inv-items-table th{text-align:left;border-bottom:2px solid #1a1a1a;padding:6px 4px}
#inv-items-table td{border-bottom:1px solid #e4dfd6;padding:6px 4px;vertical-align:top}
#inv-totals{margin-left:auto;width:240px;font-size:14px}
#inv-totals div{display:flex;justify-content:space-between;padding:3px 0}
#inv-totals .grand{border-top:2px solid #1a1a1a;font-weight:700;margin-top:4px;padding-top:6px}
.inv-muted{color:#555}
@media print{body *{visibility:hidden}#inv-sheet,#inv-sheet *{visibility:visible}#inv-sheet{position:absolute;left:0;top:0;width:100%;border:none;margin:0;padding:24px}}
</style><div class="tool-box"><div class="tool-prose">
<div class="tool-grid">
<div class="tool-input"><label for="inv-from">Your name / business</label><input id="inv-from" placeholder="Ama Mensah Writing Ltd"></div>
<div class="tool-input"><label for="inv-email">Your email</label><input id="inv-email" placeholder="you@example.com"></div>
<div class="tool-input"><label for="inv-number">Invoice number</label><input id="inv-number" value="INV-001"></div>
<div class="tool-input"><label for="inv-currency">Currency</label><select id="inv-currency">
<option value="USD">USD &mdash; US dollar ($)</option>
<option value="GBP">GBP &mdash; pound sterling (&pound;)</option>
<option value="EUR">EUR &mdash; euro (&euro;)</option>
<option value="CAD">CAD &mdash; Canadian dollar (CA$)</option>
<option value="AUD">AUD &mdash; Australian dollar (A$)</option>
<option value="NGN">NGN &mdash; Nigerian naira (&#8358;)</option>
<option value="KES">KES &mdash; Kenyan shilling (KSh)</option>
<option value="ZAR">ZAR &mdash; South African rand (R)</option>
<option value="GHS">GHS &mdash; Ghanaian cedi (GH&#8373;)</option>
</select></div>
<div class="tool-input"><label for="inv-date">Invoice date</label><input id="inv-date" type="date"></div>
<div class="tool-input"><label for="inv-due">Due date</label><input id="inv-due" type="date"></div>
<div class="tool-input"><label for="inv-client">Client name</label><input id="inv-client" placeholder="The Publication Co."></div>
<div class="tool-input"><label for="inv-clientdetails">Client address / details (optional)</label><input id="inv-clientdetails" placeholder="Commissioning editor, address&hellip;"></div>
</div>
<p style="margin:14px 0 6px"><b>Line items</b></p>
<div class="compare-scroll"><table class="compare-table" id="inv-items"><thead><tr><th style="text-align:left">Description of work</th><th>Qty</th><th>Unit rate</th><th>Amount</th><th></th></tr></thead><tbody></tbody></table></div>
<button id="inv-add" class="btn secondary" type="button">+ Add a line item</button>
<div class="tool-grid" style="margin-top:12px">
<div class="tool-input"><label for="inv-tax">Tax / VAT (%)</label><input id="inv-tax" type="number" min="0" max="60" step="0.5" value="0"></div>
<div class="tool-input"><label for="inv-notes">Notes (payment terms, thank-you)</label><input id="inv-notes" value="Payment due within 30 days. Thank you for the work!"></div>
</div>
<div class="actions" style="margin-top:14px"><button id="inv-print" class="btn" type="button">Print / save as PDF</button> <button id="inv-reset" class="btn secondary" type="button">Reset</button></div>
<p class="meta">Everything stays in this browser &mdash; no account, nothing uploaded. Your details stay on this device for next time.</p>
</div></div>
<div id="inv-sheet" aria-label="Invoice preview"></div>
<script src="/assets/hub-tools.js?v=5" data-hub-tool="invoice-generator"></script>'''

    if i == "late-payment-letter-builder":
        return '''<style>
#ltr-sheet{background:#fff;color:#1a1a1a;max-width:720px;margin:18px auto;padding:36px 44px;border:1px solid #d8d2c8;font-family:Georgia,'Times New Roman',serif;font-size:15px;line-height:1.6}
@media print{body *{visibility:hidden}#ltr-sheet,#ltr-sheet *{visibility:visible}#ltr-sheet{position:absolute;left:0;top:0;width:100%;border:none;margin:0;padding:24px}}
</style><div class="tool-box"><div class="tool-prose">
<div class="tool-grid">
<div class="tool-input"><label for="ltr-from">Your name / business</label><input id="ltr-from" placeholder="Ama Mensah Writing Ltd"></div>
<div class="tool-input"><label for="ltr-client">Client name</label><input id="ltr-client" placeholder="The Publication Co."></div>
<div class="tool-input"><label for="ltr-number">Invoice number</label><input id="ltr-number" value="INV-001"></div>
<div class="tool-input"><label for="ltr-amount">Amount owed</label><input id="ltr-amount" type="number" min="0" step="0.01" placeholder="450"></div>
<div class="tool-input"><label for="ltr-currency">Currency</label><select id="ltr-currency">
<option value="USD">USD &mdash; US dollar ($)</option>
<option value="GBP">GBP &mdash; pound sterling (&pound;)</option>
<option value="EUR">EUR &mdash; euro (&euro;)</option>
<option value="CAD">CAD &mdash; Canadian dollar (CA$)</option>
<option value="AUD">AUD &mdash; Australian dollar (A$)</option>
<option value="NGN">NGN &mdash; Nigerian naira (&#8358;)</option>
<option value="KES">KES &mdash; Kenyan shilling (KSh)</option>
<option value="ZAR">ZAR &mdash; South African rand (R)</option>
<option value="GHS">GHS &mdash; Ghanaian cedi (GH&#8373;)</option>
<option value="INR">INR &mdash; Indian rupee (&#8377;)</option>
</select></div>
<div class="tool-input"><label for="ltr-due">Due date</label><input id="ltr-due" type="date"></div>
<div class="tool-input"><label for="ltr-stage">Letter stage</label><select id="ltr-stage">
<option value="1" selected>1 &mdash; Polite reminder (assume oversight)</option>
<option value="2">2 &mdash; Firm follow-up (ask for a payment date)</option>
<option value="3">3 &mdash; Final notice (state the next step)</option>
</select></div>
<div class="tool-input"><label for="ltr-work">The work (one line, optional)</label><input id="ltr-work" placeholder="e.g. two features for the March issue"></div>
<div class="tool-input"><label for="ltr-payhow">How to pay (optional)</label><input id="ltr-payhow" placeholder="e.g. bank details are on the invoice"></div>
<div class="tool-input"><label for="ltr-extra">Anything to add (optional)</label><input id="ltr-extra" placeholder="e.g. purchase-order number, agreed late fee&hellip;"></div>
</div>
<div class="actions" style="margin-top:14px"><button id="ltr-print" class="btn" type="button">Print / save as PDF</button> <button id="ltr-copy" class="btn" type="button">Copy letter text</button> <button id="ltr-reset" class="btn secondary" type="button">Reset</button></div>
<p class="meta">Most chases end at stage one. Start there, wait a few working days, then escalate to 2, then 3. These are business letters, not legal ones &mdash; a general template, not legal advice. Everything stays in this browser.</p>
</div></div>
<div id="ltr-sheet" aria-label="Letter preview"></div>
<script src="/assets/hub-tools.js?v=5" data-hub-tool="late-payment-letter-builder"></script>'''

    if i == "pitch-checker":
        return '''<style>
.pc-row{display:flex;gap:10px;align-items:baseline;border-bottom:1px dotted var(--line);padding:9px 2px;font-size:14px}
.pc-mark{font-weight:800;width:20px;flex:none;text-align:center;font-size:15px}
.pc-ok{color:var(--green)}.pc-warn{color:var(--brass)}.pc-bad{color:var(--red)}
.pc-sum{font:800 12px var(--sans);letter-spacing:.12em;text-transform:uppercase;margin:0 0 8px;color:var(--ink)}
.pc-tip{color:var(--muted)}
</style><div class="tool-box"><div class="tool-prose">
<div class="tool-grid">
<div class="tool-input"><label for="pc-subject">Subject line (if emailing)</label><input id="pc-subject" placeholder="Pitch: [story] &mdash; [your name]"></div>
<div class="tool-input"><label for="pc-pub">Publication you&rsquo;re pitching</label><input id="pc-pub" placeholder="e.g. The Atlantic"></div>
</div>
<p style="margin:14px 0 6px"><b>The pitch</b> &mdash; paste the whole thing:</p>
<div class="tool-grid"><div class="tool-input"><textarea id="pc-text" aria-label="Your pitch text" rows="9" placeholder="Dear editor&hellip;"></textarea></div></div>
<div class="actions" style="margin-top:12px"><button id="pc-run" class="btn" type="button">Check my pitch</button> <button id="pc-reset" class="btn secondary" type="button">Reset</button></div>
<p class="meta">Rule-based checks, not AI: your pitch is analysed on this device and never uploaded, and no tool here writes a word for you. These are the checks a tired editor runs in the first ten seconds.</p>
<div id="pc-out" aria-live="polite" style="margin-top:14px"></div>
</div></div>
<script src="/assets/hub-tools.js?v=5" data-hub-tool="pitch-checker"></script>'''

    if i == "word-count-to-pages":
        return f'''<div class="tool-box"><div class="tool-prose">
<div class="tool-grid">
<div class="tool-input"><label for="wp-words">Word count</label><input id="wp-words" type="text" inputmode="numeric" value="1500" autocomplete="off"></div>
<div class="tool-input"><label for="wp-format">Format</label><select id="wp-format">
<option value="manuscript">Standard manuscript (double, 12pt)</option>
<option value="double-12">Double-spaced, 12pt Times</option>
<option value="single-12">Single-spaced, 12pt</option>
<option value="double-11">Double-spaced, 11pt Arial</option>
<option value="single-11">Single-spaced, 11pt Arial</option>
<option value="a4-academic">A4 academic, 1.5 spacing</option>
<option value="book">Printed book page (6x9in)</option>
</select></div>
</div>
<div class="tool-result" id="out" aria-live="polite"></div></div></div>
<script src="/assets/hub-tools.js?v=5" data-hub-tool="word-count-to-pages"></script>'''

    if i == "outline-builder":
        return f'''<div class="tool-box"><div class="tool-prose">
<p>Pick a starting shape, then make it yours — rename, reorder, delete, add, and give each section a word budget.</p>
<label for="t">Working title</label><input id="t" type="text" placeholder="e.g. Why the 2019 figures cannot be compared" autocomplete="off">
<div class="tool-grid"><div class="tool-input"><label for="otype">Starting shape</label>
<select id="otype"><option value="essay">Essay</option><option value="article">Article or feature</option><option value="report">Report</option><option value="blog">Blog post or how-to</option><option value="story">Short story</option><option value="speech">Speech</option><option value="blank">Blank</option></select></div></div>
<ol class="ob-list" id="sections"></ol>
<div class="tool-actions"><button type="button" class="btn secondary" id="add">Add section</button><button type="button" class="btn" id="copy">Copy outline</button></div>
<div class="tool-result" id="out" aria-live="polite"></div></div></div>
<script src="/assets/hub-tools.js?v=5" data-hub-tool="outline-builder"></script>'''
    if i == "tone-checker":
        return f'''<div class="tool-box"><div class="tool-prose"><p>Paste a paragraph or a full draft. BRYME estimates how formal it sounds and shows you which signals produced that estimate.</p>
<label for="ta">Your text</label><textarea id="ta" placeholder="Paste your draft here…"></textarea><div class="tool-result" id="out" aria-live="polite"></div></div></div>
<script src="/assets/hub-tools.js?v=5" data-hub-tool="tone-checker"></script>'''
    if i == "citation-formatter":
        return f'''<div class="tool-box"><div class="tool-prose"><p>Fill in what you have. The reference updates as you type.</p>
<div class="tool-grid"><div class="tool-input"><label for="style">Style</label><select id="style"><option value="apa">APA (7th)</option><option value="mla">MLA (9th)</option><option value="chicago">Chicago</option></select></div>
<div class="tool-input"><label for="ctype">Source type</label><select id="ctype"><option value="web">Web page or article</option><option value="book">Book</option></select></div></div>
<div class="tool-grid"><div class="tool-input"><label for="author">Author</label><input id="author" type="text" placeholder="Chinua Achebe" autocomplete="off"></div>
<div class="tool-input"><label for="year">Year</label><input id="year" type="text" placeholder="2024" autocomplete="off"></div></div>
<label for="title">Title</label><input id="title" type="text" placeholder="Title of the book, article or page" autocomplete="off">
<div class="tool-grid"><div class="tool-input"><label for="container">Journal, site or newspaper</label><input id="container" type="text" placeholder="The Guardian" autocomplete="off"></div>
<div class="tool-input"><label for="publisher">Publisher</label><input id="publisher" type="text" placeholder="Heinemann" autocomplete="off"></div></div>
<div class="tool-grid"><div class="tool-input"><label for="url">URL</label><input id="url" type="text" placeholder="https://…" autocomplete="off"></div>
<div class="tool-input"><label for="accessed">Date accessed (MLA)</label><input id="accessed" type="text" placeholder="4 Sept. 2026" autocomplete="off"></div></div>
<div class="tool-result" id="out" aria-live="polite"></div></div></div>
<script src="/assets/hub-tools.js?v=5" data-hub-tool="citation-formatter"></script>'''
    if i == "word-alternatives":
        return f'''<div class="tool-box"><div class="tool-prose"><p>Type one overused word or phrase to see stronger options — and to be told when deleting it is the better move.</p>
<label for="w">Word or phrase</label><input id="w" type="text" placeholder="e.g. said, very, important, in order to" autocomplete="off">
<div class="tool-result" id="out" aria-live="polite"></div></div></div>
<script src="/assets/hub-tools.js?v=5" data-hub-tool="word-alternatives"></script>'''
    if i in ("writing-timer",):
        return f'''<div class="tool-box"><div class="tool-prose"><p>Set a goal and write for a focused stretch. BRYME's timer keeps you honest without nagging you.</p>
<div class="tool-grid"><div class="tool-input"><label for="goal">Goal (minutes)</label><input id="goal" type="number" value="25" min="1"></div><div class="tool-input"><button id="setgoal" class="btn">Set goal</button></div></div>
<div class="timer-display" id="time" aria-live="polite">25:00</div>
<div class="tool-actions"><button id="start" class="btn">Start</button><button id="reset" class="btn secondary">Reset</button></div></div></div>
<script src="/assets/hub-tools.js?v=5" data-hub-tool="writing-timer"></script>'''
    if i in ("case-converter", "text-sorter"):
        extra = '<div class="tool-grid"><div class="tool-input"><label for="ta">Input</label><textarea id="ta" placeholder="Type or paste your text…"></textarea></div><div class="tool-input"><label for="out">Output</label><textarea id="out" readonly placeholder="Result appears here…"></textarea></div></div>'
        ctl = '<div class="tool-grid"><div class="tool-input"><label for="mode">Mode</label>' + ('<select id="mode"><option value="title">Title Case</option><option value="lower">lowercase</option><option value="upper">UPPERCASE</option><option value="sentence">Sentence case</option><option value="camel">camelCase</option></select>' if i == "case-converter" else '<select id="dir"><option value="asc">A–Z</option><option value="desc">Z–A</option></select>') + '</div></div>' if i == "case-converter" else ''
        if i == "text-sorter":
            ctl = '<div class="tool-grid"><div class="tool-input"><label for="dir">Direction</label><select id="dir"><option value="asc">A–Z</option><option value="desc">Z–A</option></select></div></div>'
        return f'''<div class="tool-box"><div class="tool-prose"><p>Type or paste your text below — the result updates as you go.</p>{ctl}{extra}</div></div>
<script src="/assets/hub-tools.js?v=5" data-hub-tool="{i}"></script>'''
    if i in ("text-cleaner", "remove-extra-spaces", "line-break-cleaner", "duplicate-line-remover"):
        return f'''<div class="tool-box"><div class="tool-prose"><p>Paste messy text and get clean text back.</p>
<div class="tool-grid"><div class="tool-input"><label for="ta">Input</label><textarea id="ta" placeholder="Paste your text…"></textarea></div><div class="tool-input"><label for="out">Output</label><textarea id="out" readonly placeholder="Cleaned text…"></textarea></div></div></div>
<script src="/assets/hub-tools.js?v=5" data-hub-tool="{i}"></script>'''
    if i == "word-density":
        return f'''<div class="tool-box"><div class="tool-prose"><p>Paste your text to see the words you use most.</p><label for="ta">Your text</label><textarea id="ta" placeholder="Type or paste…"></textarea><div class="tool-result" id="out"></div></div></div>
<script src="/assets/hub-tools.js?v=5" data-hub-tool="word-density"></script>'''
    if i == "article-outline-generator":
        return f'''<div class="tool-box"><div class="tool-prose"><label for="t">Working title</label><input id="t" type="text" placeholder="e.g. How to write a strong introduction"><label for="p">Your key points (one per line)</label><textarea id="p" placeholder="The hook&#10;Who it's for&#10;The proof"></textarea><button class="btn" id="go">Generate outline</button><div class="tool-result" id="out"></div></div></div>
<script src="/assets/hub-tools.js?v=5" data-hub-tool="article-outline-generator"></script>'''
    if i == "writing-checklist-generator":
        return f'''<div class="tool-box"><div class="tool-prose"><label for="ta">Checklist items (one per line)</label><textarea id="ta" placeholder="I checked the facts&#10;I proofread once&#10;I added a clear next step"></textarea><div class="tool-result" id="out"></div></div></div>
<script src="/assets/hub-tools.js?v=5" data-hub-tool="writing-checklist-generator"></script>'''
    if i == "title-generator":
        return f'''<div class="tool-box"><div class="tool-prose"><p>Type your topic and get a fresh bank of headlines.</p>
<label for="topic">Topic</label><input id="topic" type="text" placeholder="e.g. write a strong introduction" autocomplete="off"><label for="audience">Audience (optional)</label><input id="audience" type="text" placeholder="e.g. busy beginners" autocomplete="off"><div class="tool-result" id="out"></div></div></div>
<script src="/assets/hub-tools.js?v=5" data-hub-tool="title-generator"></script>'''
    if i == "meta-description-generator":
        return f'''<div class="tool-box"><div class="tool-prose"><p>Draft a search-friendly description under the character limit.</p>
<label for="topic">Page topic</label><input id="topic" type="text" placeholder="e.g. how to proofread" autocomplete="off"><label for="benefit">Reader benefit</label><input id="benefit" type="text" placeholder="e.g. catch typos before you submit" autocomplete="off"><div class="tool-result" id="out"></div></div></div>
<script src="/assets/hub-tools.js?v=5" data-hub-tool="meta-description-generator"></script>'''
    if i == "random-writing-prompt":
        return f'''<div class="tool-box"><div class="tool-prose"><p>Click for a fresh prompt to beat the blank page.</p>
<div class="tool-actions"><button class="btn" id="new">New prompt</button></div><div class="tool-result" id="out"></div></div></div>
<script src="/assets/hub-tools.js?v=5" data-hub-tool="random-writing-prompt"></script>'''
    if i == "word-document-converter":
        return f'''<div class="tool-box"><div class="tool-prose"><p>Paste or write your text, then download it as a Word-compatible file. Everything happens in your browser — nothing is uploaded.</p>
<label for="ta">Your text</label><textarea id="ta" placeholder="Paste or write your document here…"></textarea>
<div class="tool-actions"><label class="tool-select">Format <select id="format"><option value="doc">Word (.doc)</option><option value="txt">Plain text (.txt)</option></select></label><button id="download" class="btn">Download document</button></div>
<div class="tool-result" id="out"></div></div></div>
<script src="/assets/hub-tools.js?v=5" data-hub-tool="word-document-converter"></script>'''
    if i == "pdf-editor":
        # editor uses pdf.js for thumbnails and pdf-lib to rebuild the file
        return f'''<div class="tool-box">{pdf_render(i)}</div>
<script src="/assets/vendor/pdfjs.min.js"></script>
<script src="/assets/vendor/pdf-lib.min.js"></script>
<script src="/assets/pdf-tools.js" data-hub-tool="{i}"></script>'''
    if i in ("text-to-pdf", "images-to-pdf"):
        return f'''<div class="tool-box">{pdf_render(i)}</div>
<script src="/assets/vendor/pdf-lib.min.js"></script>
<script src="/assets/pdf-tools.js" data-hub-tool="{i}"></script>'''
    if i == "pdf-to-text":
        return f'''<div class="tool-box">{pdf_render(i)}</div>
<script src="/assets/vendor/pdfjs.min.js"></script>
<script src="/assets/pdf-tools.js" data-hub-tool="{i}"></script>'''
    if i in ("self-plagiarism-checker",):
        return f'''<div class="tool-box"><div class="tool-prose"><p>Check your text for repeated or near-identical sentences <em>within itself</em> — a self-plagiarism and internal-duplication check. Everything runs locally in your browser.</p>
<textarea id="plag-in" aria-label="Your text" placeholder="Paste your text here…"></textarea>
<div class="tool-actions"><button id="plag-run" class="btn">Check for repetition</button></div>
<div class="tool-result" id="plag-out"></div></div></div>
<script src="/assets/pdf-tools.js" data-hub-tool="self-plagiarism-checker"></script>'''
    if i in ("ai-writing-checker",):
        return f'''<div class="tool-box"><div class="tool-prose"><p>A <b>rule-based heuristic</b> look for formulaic phrases and AI-favoured words in your text. It is an honest nudge to sound more natural — not a real AI detector (no tool can reliably do that).</p>
<textarea id="ai-in" aria-label="Your text" placeholder="Paste your text here…"></textarea>
<div class="tool-actions"><button id="ai-run" class="btn">Analyse style</button></div>
<div class="tool-result" id="ai-out"></div></div></div>
<script src="/assets/pdf-tools.js" data-hub-tool="ai-writing-checker"></script>'''
    # default: single textarea with live count
    return f'''<div class="tool-box"><div class="tool-prose"><label for="ta">Your text</label><textarea id="ta" placeholder="Type or paste your text…"></textarea><div class="tool-result" id="out"></div></div></div>
<script src="/assets/hub-tools.js?v=5" data-hub-tool="{i}"></script>'''


def glossary_page() -> None:
    items = "".join(f'<dt>{esc(x["term"])}</dt><dd>{esc(x["definition"])}</dd>' for x in GLOSSARY)
    body = f'''<div class="wrap">{breadcrumb(("Learn", "/learn/"))}
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Reference</p>
<h1>Writing glossary.</h1>
<p>{len(GLOSSARY)} writing terms explained in plain language, with examples. Use the search box to find a term.</p>
<div class="searchbar"><input id="gsearch" type="search" placeholder="Search the glossary… (e.g. pitch, thesis, tone)" aria-label="Search the glossary"></div></section>
<section class="section"><dl class="glossary" id="glossary">{items}</dl></section></div>
<script src="/assets/hub-tools.js?v=5" data-hub-glossary></script>'''
    write("/glossary/", page_wf(title="Writing glossary — every writing term explained | BRYME",
                                description="A plain-language glossary of writing terms: pitch, thesis, tone, voice, draft, paraphrase and more, with simple examples.",
                                route="/glossary/", current="learn", body=body,
                                schema_data={"@context": "https://schema.org", "@type": "CollectionPage", "name": "BRYME writing glossary", "url": BASE + "/glossary/"}))


def templates_page() -> None:
    cards = "".join(
        f'<article class="card-block"><h3>{esc(t["title"])}</h3><p class="muted">{esc(t["use"])}</p><ol>{"".join("<li>" + esc(s) + "</li>" for s in t["structure"])}</ol></article>'
        for t in TEMPLATES)
    body = f'''<div class="wrap">{breadcrumb(("Learn", "/learn/"))}
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Blueprints</p>
<h1>Writing templates.</h1>
<p>{len(TEMPLATES)} reusable structures for the most common kinds of writing. Use them to see how a piece is built — then make the structure your own.</p></section>
{section_nav(TOOLS_NAV, "Writing resources", "templates")}
<section class="section"><div class="template-grid">{cards}</div></section></div>'''
    write("/templates/", page_wf(title="Writing templates — structures for every kind of writing | BRYME",
                                 description="Reusable writing templates for articles, essays, emails, cover letters, reports, stories and more — each teaches the structure, not just copy.",
                                 route="/templates/", current="learn", body=body))


def checklists_page() -> None:
    def card(c: dict) -> str:
        items = "".join('<li><label class="tl"><input type="checkbox"> ' + esc(x) + '</label></li>' for x in c["items"])
        return ('<details class="card-block checklist-block"><summary><h3>' + esc(c["title"]) +
                '</h3><p class="muted">Tap to open</p></summary><ul class="task-list">' + items + '</ul></details>')
    cards = "".join(card(c) for c in CHECKLISTS)
    body = f'''<div class="wrap">{breadcrumb(("Learn", "/learn/"))}
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Before you finish</p>
<h1>Writing checklists.</h1>
<p>{len(CHECKLISTS)} checklists to run through at each stage — research, drafting, editing, proofreading, and submission. Open one and tick it off as you go.</p></section>
{section_nav(TOOLS_NAV, "Writing resources", "checklists")}
<section class="section"><div class="template-grid">{cards}</div></section></div>'''
    write("/checklists/", page_wf(title="Writing checklists — research, editing, proofreading and submission | BRYME",
                                  description="Practical writing checklists to run before, during and after you write: research, article, essay, email, editing, proofreading, submission and publication.",
                                  route="/checklists/", current="learn", body=body))


def problems_page() -> None:
    cards = "".join(f'<article class="card-block"><h3>{esc(p["q"])}</h3><p>{esc(p["fix"])}</p></article>' for p in PROBLEMS)
    body = f'''<div class="wrap">{breadcrumb(("Learn", "/learn/"))}
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Troubleshooting</p>
<h1>Common writing problems.</h1>
<p>The problems writers actually face — and the practical fix for each one.</p></section>
<section class="section"><div class="template-grid">{cards}</div></section></div>'''
    write("/problems/", page_wf(title="Common writing problems and how to fix them | BRYME",
                                description="Fix the writing problems that trip up most writers: can't start, weak intro, boring, repeating yourself, confusing sentences, and more.",
                                route="/problems/", current="learn", body=body))


def search_page() -> None:
    index = []
    for g in GUIDES:
        sec = SECTIONS_BY_ID.get(g["section"])
        index.append({"t": g["title"], "d": g.get("description", ""), "u": f"/learn/{g['section']}/{g['slug']}/", "s": sec["title"] if sec else ""})
    for t in TOOLS:
        index.append({"t": t["title"], "d": t["short"], "u": f"/tools/{t['id']}/", "s": "Tools"})
    for p in PROBLEMS:
        index.append({"t": p["q"], "d": p["fix"][:120], "u": "/problems/", "s": "Problems"})
    for x in GLOSSARY:
        index.append({"t": "Glossary: " + x["term"], "d": x["definition"], "u": "/glossary/", "s": "Glossary"})
    search_index = json.dumps(index, ensure_ascii=False).replace("</", "<\\/")
    (ROOT / "assets" / "search-index.js").write_text("window.__INDEX=" + search_index + ";\n", encoding="utf-8")
    body = f'''<div class="wrap">{breadcrumb(("Home", "/"))}
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Search</p>
<h1>Search BRYME.</h1>
<p>Search all our writing guides and tools. Try "how to write an essay", "comma rules", "word counter", or "how to submit an article".</p>
<div class="searchbar"><input id="q" type="search" placeholder="What do you want to learn about writing?" aria-label="Search" autocomplete="off"></div></section>
<section class="section"><div class="guide-grid" id="results"></div></section></div>
<script src="/assets/search-index.js"></script><script src="/assets/hub-tools.js?v=5" data-hub-search></script>'''
    write("/search/", page_wf(title="Search BRYME — writing guides and tools | BRYME",
                              description="Search BRYME's writing guides, tools and resources. Find how to write an essay, comma rules, how to write a work email, how to write a short story and more.",
                              route="/search/", current="learn", body=body,
                              robots="noindex,follow"))


def learn_index() -> None:
    by_group = {g["id"]: [] for g in SECTIONS["groups"]}
    for s in SECTIONS["sections"]:
        by_group.setdefault(s["group"], []).append(s)
    for gid in by_group:
        by_group[gid].sort(key=lambda s: s["order"])
    sections_html = ""
    for g in SECTIONS["groups"]:
        cards = "".join(
            f'<a class="path-card" href="/learn/{esc(s["id"])}/"><span class="card-num">{esc(s["icon"])}</span><h3>{esc(s["title"])}</h3><p>{esc(s.get("tagline", s.get("description", "")))}</p><span class="card-link">Explore →</span></a>'
            for s in by_group[g["id"]])
        sections_html += f'<section class="section"><div class="wrap"><div class="section-head"><div><p class="eyebrow">{esc(g["title"])}</p><h2>{esc(g["subtitle"])}</h2></div></div><div class="card-grid">{cards}</div></div></section>'
    body = f'''{howto_nav('learn')}<div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / How to write</nav>
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>The BRYME Writing Hub</p>
<h1>How to write.</h1>
<p>Everything you need to write better — from the very first sentence to getting published and paid. Start where you are and follow the journey: learn, plan, write, check, improve, finish.</p>
<div class="searchbar"><form action="/search/" method="get"><input type="search" name="q" placeholder="What do you want to learn about writing? (e.g. essay, comma, email)" aria-label="Search guides"></form></div></section>
<div class="journey-strip"><ol class="steps-journey"><li>Learn</li><li>Plan</li><li>Write</li><li>Check</li><li>Improve</li><li>Finish</li></ol></div>
{sections_html}
<section class="section alt" id="all-guides"><div class="wrap">
<div class="section-head"><div><p class="eyebrow">Every guide</p><h2>Browse all {len(GUIDES)} guides by your level.</h2></div>
<p>Not sure where to start? Filter by how much writing experience you already have.</p></div>
{level_filter(sorted(GUIDES, key=lambda x: x["title"]), "guides")}
<div class="guide-grid">{"".join(guide_card(g) for g in sorted(GUIDES, key=lambda x: x["title"]))}</div>
</div></section>'''
    _az = {}
    for _g in sorted(GUIDES, key=lambda g: g["title"].lower()):
        _az.setdefault(_g["title"][0].upper(), []).append(_g)
    az_html = '<section class="section alt"><div class="wrap"><div class="section-head"><div><p class="kicker"><span class="kicker-dot"></span>A to Z</p><h2>The full shelf, alphabetically.</h2></div></div>' + "".join(
        '<div class="az-row"><b>' + L + '</b><div class="az-links">' + "".join(
            f'<a href="/learn/{esc(g["section"])}/{esc(g["slug"])}/">{esc(g["title"])}</a>' for g in gs)
        + "</div></div>" for L, gs in sorted(_az.items())) + "</div></section>"
    body = body + az_html
    write("/learn/", page_wf(title="Learn to write — writing guides for every level | BRYME",
                             description="BRYME's Writing Hub: beginner-friendly guides on starting to write, writing basics, types of writing, grammar, editing, research, and getting published and paid.",
                             route="/learn/", current="learn", body=body,
                             schema_data={"@context": "https://schema.org", "@type": "CollectionPage", "name": "BRYME writing guides", "url": BASE + "/learn/", "about": "Writing"}))


def essays_home_block() -> str:
    """Homepage entry point for Essays.

    The header hides every nav link except the CTA below 880px, so on a phone
    the Essays link exists only in the bottom bar and the drawer. This section
    makes it discoverable on the homepage at any width.
    """
    if not ESSAYS:
        return ""
    cards = "".join(essay_card(e) for e in ESSAYS[:3])
    return (f'<section class="section"><div class="wrap"><div class="section-head"><div>'
            f'<p class="eyebrow">Essays</p><h2>Arguments about the business of writing.</h2>'
            f'</div><a class="card-link" href="/essays/">All essays &rarr;</a></div>'
            f'<div class="guide-grid">{cards}</div></div></section>')


def homepage() -> None:
    """Front page: the living machine for the writers desk (2026-09-25).

    Reuses the shared desk renderer in embedded mode (page_wf supplies the
    <main> wrapper and masthead). The catalogue is the desk's real data:
    every researched publication (each with its own last-verified date) plus
    the full markdown guide library (each with its own updated date), arranged
    by what a visiting writer came to do.
    """
    import desk_hub_render

    n_open = sum(1 for r in WRITING if (r.get("submissionStatus") or "") in ("open", "rolling", "deadline"))
    tested = [r for r in WRITING if (r.get("editorExperience") or {}).get("applied")]

    def guide_need_hub(slug: str, title: str) -> str:
        s = (slug + " " + title).lower()
        if any(k in s for k in ("pitch", "query", "cover-letter", "follow-up", "submit", "submission")):
            return "submit"
        if any(k in s for k in ("rate", "charge", "price", "invoice", "tax", "income", "money", "earn", "freelance-paid", "ghostwriting")):
            return "earn"
        if any(k in s for k in ("tool", "calculator", "counter", "formatter", "tracker", "builder", "checker")):
            return "tools"
        if any(k in s for k in ("career", "beginner", "start", "first-paid", "samples", "portfolio", "client", "retainer", "business")):
            return "career"
        if any(k in s for k in ("country", "international", "remote", "usa", "uk", "canada", "australia", "nigeria", "atlas")):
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
        _upd = g.get("updated") or ""
        if _upd and _upd > TODAY:
            _upd = TODAY
        need = guide_need_hub(g["slug"], g["title"])
        arts.append({"slug": "learn/" + g.get("section", "") + "/" + g["slug"],
                     "title": g["title"], "excerpt": g.get("description", ""),
                     "cat": "learn", "need": need, "pub": _upd, "upd": _upd,
                     "kind": "guide"})
    for iso in ["usa", "united-kingdom", "canada", "australia", "nigeria", "india", "remote"]:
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
        "learn": ("The guide library — WRITE / SUBMIT / EARN / CAREER",
                  "Craft, process, grammar and the business of freelancing — how to write, pitch, submit, "
                  "invoice and build a career. Grouped by what you came to do."),
        # The third element is the explicit route. This shelf's key is "atlas"
        # but its page has always been /writing-opportunities/; deriving the
        # href from the key emitted /writers/atlas/ (a live 404 on the flagship
        # hub) and gave it the same label as the RESEARCH MARKETS pathway tile
        # while counting a different set. Fixed 2026-09-30.
        "atlas": ("Markets by country — RESEARCH",
                  "Find markets by country and eligibility — US, UK, Canada, Australia, Nigeria, and open-to-anywhere.",
                  "/writing-opportunities/"),
    }

    tools = [(t["id"], t["title"], t["short"], "") for t in TOOLS]

    # --- the front door (2026-11-23) -------------------------------------
    # The owner's note: "our entire website is hard and not beginner friendly."
    # The measurement agreed - 36 links above the fold, 210 on the page, 2,022
    # words, and the first button invited a stranger to read all 509 pieces. The
    # beginner path at /start/ existed but no door pointed at it. The hero now
    # asks one question and offers three answers, in the reader's words; the
    # catalogue, the gauges and the ribbon all survive, one screen lower.
    _wr_cfg = {
        "brand": "BRYME WRITERS",
        "eyebrow": "START HERE",
        "eyebrow_r": "Updated " + _articles_content.human_date(
            __import__("datetime").date.fromisoformat(str(TODAY)[:10])),
        "h1": "You want to write. Start where you are.",
        "dek": ("Three doors, and everything behind them is free \u2014 no account, no email wall, "
                "nothing to buy. Pick the one that sounds like you."),
        "promise": ("<b>Who this is for:</b> anyone who wants to write for a living and has not been "
                    "published yet \u2014 or has, and is tired of writing for nothing. The desk is paid for "
                    "by advertising, and every page says so."),
        "palette_btn": "Find one answer",
        "catalogue_href": "/catalogue/",
        # The reading shelf: every live article with its own opening paragraph,
        # so the front page shows the work rather than announcing it.
        "articles_h": "Read the long ones",
        "articles_p": ("Reported pieces and long reads from the same desk \u2014 free, no wall, "
                       "sources listed at the foot of each one. Start anywhere; the button takes "
                       "you into the piece."),
        "doors": [
            ("/start/", "Door 1 \u00b7 never published",
             "I have never been published",
             "Twenty short lessons in the order they should be read \u2014 from a blank page to a finished "
             "piece you can send somewhere. No sign-up.",
             "Start the beginner path"),
            ("/writing/", "Door 2 \u00b7 ready to earn",
             "I can write \u2014 I need people who pay",
             str(len(WRITING)) + " outlets, checked by hand: what each one pays, how long it takes to "
             "answer, and whether they take writers working from Nigeria.",
             "See who pays"),
            ("/find/", "Door 3 \u00b7 one answer, now",
             "I need one answer, not a course",
             str(len(GUIDES)) + " guides and " + str(len(TOOLS)) + " free tools, searchable in plain "
             "words. How long should a pitch be? What do I charge? Where do I start?",
             "Find the answer"),
        ],
        "ribbon_h": "Latest from BRYME Articles",
        "needs_h": "What are you trying to do?",
        # Band headings in plain words. The metaphors ("The whole desk, open",
        # "The comparison wall") named the furniture; these say what is behind
        # the heading. Keys are read by desk_hub_render.render().
        "core_h": "Everything we have published",
        "core_p": ("The whole catalogue on one page \u2014 no \u201cload more\u201d wall between you and the "
                   "answer. Filter it by what you came to do, or search it above."),
        "needs_p": ("Seven jobs. Pick one and the list below re-sorts itself to that job. Keys "
                    "<kbd>1</kbd>\u2013<kbd>7</kbd> on a keyboard."),
        "toolbox_h": "The tools",
        "wall_h": "Compare writing formats",
        "standards_h": "How this desk works",
        "clusters_p": ("The other desks and shelves on this site \u2014 market watch, essays, our own test "
                       "record, and what every status on a record actually means."),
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
        "cadence": {"writing": 90, "learn": 365, "atlas": 90},
        "cadence_blurb": ("Publication statuses turn fast \u2014 dossiers are re-checked against the official "
                          "guideline every 90 days; craft guides age slowly (365). "),
        "kind_badges": {"tested": "Tested"},
        "kind_chips": [("tested", "BRYME tested")],
        "chips": [
            ("write", "WRITE"), ("submit", "SUBMIT"), ("discover", "DISCOVER"), ("research", "RESEARCH"),
            ("earn", "EARN"), ("tools", "TOOLS"), ("career", "CAREER")
        ],
        # The captions used to end in the desk's internal taxonomy ("— DISCOVER",
        # "— WRITE/SUBMIT/EARN/CAREER"). It was shorthand for the four jobs the
        # desk organises itself by, and on a phone it read as machine output.
        # The number says the count; the caption says the thing.
        "gauges": lambda st, tools: [
            (len(WRITING), "paying markets", "each carries its last-checked date"),
            (n_open, "open to submissions now", "status verified against the guideline"),
            (len(tested), "tested by BRYME ourselves", "the journey shown as it happened"),
            (len(GUIDES), "craft and business guides", "from first pitch to final invoice"),
            (len(tools), "free browser tools", "no account, nothing uploaded"),
            ("0", "pop-up windows, ever", "no popunders, no autoplay"),
        ],
        "rules": [
            "Rates are never invented; where a publication states no fee, the page says so.",
            "Every dossier carries its last human-check date; a missing country list is never read as &ldquo;open worldwide&rdquo;.",
            "Payment is only marked confirmed once it actually lands.",
            "A listing is an invitation to pitch \u2014 not a job offer or a promise of payment.",
            "Saved items and reading history stay in this browser\u2019s local storage and nowhere else.",
        ],
        "rules_links": [("terms", "Terms"), ("editorial-policy", "Editorial policy"),
                        ("corrections", "Corrections"), ("contact", "Contact"), ("privacy", "Privacy")],
        "clusters": [
            ("/intelligence/", "Writing intelligence", "Research notes and market watch from the editorial desk."),
            ("/essays/", "Essays", "Arguments and investigations \u2014 the highest shelf in the library."),
            ("/tested/", "BRYME Tested", "Opportunities we pitched ourselves \u2014 the journey shown as it happened."),
            ("/what-changed/", "What changed", "Markets that opened, closed or moved \u2014 dated."),
            ("/verification/", "What statuses mean", "How every dossier status is assigned and checked."),
            ("/read/", "The archive", "Every guide, essay and dossier \u2014 indexed and permanent."),
        ],
        "clusters_h": "Other desks on this site",
        "clusters_p": ("The desks and shelves that sit beside the catalogue \u2014 market watch, essays, our own "
                       "test record, and what every status on a dossier actually means."),
        "palette_label": "Search the writers\u2019 desk",
        "palette_placeholder": "pitch, pay, invoice, magazine \u2014 matches titles and summaries on your device",
        "filter_placeholder": "filter: pay, country, pitch, invoice\u2026",
        "toolbox_href": "/tools/",
        "toolbox_blurb": ("Every tool runs in your browser \u2014 no account, no upload, and nothing you type "
                          "into one is sent anywhere, including to us."),
        "contact_slug": "contact",
        "embedded": True,
        "desk": "writers",
        "css": "/assets/tech-hub.css",
        "tool_prefix": "/tools",
    }

    _art_cfg = _articles_content.load_config()
    _art_live = _articles_content.load_published(_art_cfg)

    _essay_files = [p for p in (ROOT / "content" / "essays").glob("*.md")
                    if p.name.lower() != "readme.md"]

    # What is actually in here, counted, in one line under the doors.
    _wr_cfg["registers"] = [
        ("markets", "/writing/", "Paying markets", len(WRITING)),
        ("guides", "/learn/", "Guides", len(GUIDES)),
        ("tools", "/tools/", "Tools", len(TOOLS)),
        ("essays", "/essays/", "Essays", len(_essay_files)),
        ("articles", "/articles/", "Articles", len(_art_live)),
        ("desk", "/catalogue/", "Everything",
         len(WRITING) + len(GUIDES) + len(TOOLS) + len(_essay_files) + len(_art_live)),
    ]

    # Today's brief, carried on the hub too (owner, 2026-11-24): the desk owes a
    # reader one reason to come back tomorrow, and this is it.
    try:
        _st = json.loads((ROOT / "content" / "submit-today.json").read_text(encoding="utf-8"))
    except Exception:
        _st = {}
    if _st.get("publication"):
        _tail = " &middot; ".join(
            html.escape(x, quote=False) for x in (_st.get("pay") or "", _st.get("call") or "") if x)
        _wr_cfg["submit_today"] = (
            '<a class="st-today" href="' + _st["route"] + '">'
            '<span class="st-today-k">Submit today &middot; '
            + html.escape(_st.get("dateHuman", ""), quote=False) + '</span>'
            '<span class="st-today-t"><b>' + html.escape(_st["publication"], quote=False) + '</b>'
            + (' <span>&mdash; ' + _tail + '</span>' if _tail else '')
            + '</span><span class="st-today-c">Open the brief &rarr;</span></a>')

    _wr_cfg["articles"] = [
        {
            "href": a["route"],
            "opening": _articles_content.opening_lines(a.get("body", "")),
            "kicker": (a.get("category") or {}).get("name", "BRYME Articles"),
            "title": a["title"],
            "teaser": a.get("teaser") or a.get("description", ""),
            "cover": a.get("cover", ""),
            "cover_w": a.get("cover_width", 640),
            "cover_h": a.get("cover_height", 400),
            "minutes": a.get("reading_minutes", ""),
        }
        for a in _art_live[:4]
    ]
    # R3: the house landing page is rendered by r3_home, not the Writers hub
    # template. desk_hub_render is kept for the section hubs; the homepage gets
    # an editorial body built from the same records. See scripts/r3_home.py.
    body = ("<style>" + r3_home.STYLE + "</style>"
            + r3_home.render(WRITING, GUIDES, TOOLS, _art_live))
    structured = [
        {"@context": "https://schema.org", "@type": "WebSite", "name": "BRYME Writers", "url": BASE + "/", "description": "Practical writing guides, browser-based tools, a submission tracker and researched publication-market records."},
        {"@context": "https://schema.org", "@type": "Organization", "name": "BRYME", "url": BASE + "/", "founder": {"@type": "Person", "name": "Ibrahim Sodiq", "url": BASE + "/author/ibrahim-sodiq/"}},
    ]
    write("/", page_wf(title="BRYME Writers: writing guides, tools and paying markets",
                       description=f"A writing desk with {len(WRITING)} researched markets, {len(GUIDES)} practical guides and {len(TOOLS)} free tools. Find a publication, read what it pays, and send the right pitch.",
                       route="/", current="", body=body, schema_data=structured,
                       head_extra='<link rel="stylesheet" href="/assets/articles.css">'))


def prune_stale_guides() -> None:
    """Remove guide pages that no longer exist (e.g. after a guide's section
    changes) so no stale/duplicate routes remain on disk."""
    import shutil
    current = {f"/learn/{g['section']}/{g['slug']}" for g in GUIDES}
    root = ROOT / "learn"
    if not root.is_dir():
        return
    for section_dir in root.iterdir():
        if not section_dir.is_dir():
            continue
        for slug_dir in section_dir.iterdir():
            if not slug_dir.is_dir():
                continue
            route = f"/learn/{section_dir.name}/{slug_dir.name}"
            if route not in current:
                shutil.rmtree(slug_dir, ignore_errors=True)


# --------------------------------------------------------------------------
# "Writing by purpose" finder + the complete beginner path
# --------------------------------------------------------------------------
TEMPLATES_BY_ID = {t["id"]: t for t in TEMPLATES}


def _validate_purposes() -> None:
    """Fail the build rather than ship a finder that routes to a 404."""
    bad = []
    for item in PURPOSES["purposes"]:
        for key in ("guide", "also"):
            slug = item.get(key)
            if slug and slug not in GUIDES_BY_SLUG:
                bad.append(f'{item["q"]}: {key}="{slug}" is not a guide')
        t = item.get("template")
        if t and t not in TEMPLATES_BY_ID:
            bad.append(f'{item["q"]}: template="{t}" is not a template')
        tl = item.get("tool")
        if tl and tl not in TOOLS_BY_ID:
            bad.append(f'{item["q"]}: tool="{tl}" is not a tool')
        if not item.get("guide") and not item.get("template"):
            bad.append(f'{item["q"]}: routes nowhere')
    if bad:
        raise SystemExit("purposes.json has broken routes:\n  - " + "\n  - ".join(bad))


def purpose_finder_page() -> None:
    _validate_purposes()
    cats = {c["id"]: c for c in PURPOSES["categories"]}
    by_cat: dict[str, list[dict]] = {}
    for item in PURPOSES["purposes"]:
        by_cat.setdefault(item["cat"], []).append(item)

    blocks = []
    for c in PURPOSES["categories"]:
        items = by_cat.get(c["id"], [])
        if not items:
            continue
        rows = []
        for it in items:
            links = []
            g = GUIDES_BY_SLUG.get(it.get("guide", ""))
            if g:
                links.append(f'<a class="purpose-go" href="/learn/{esc(g["section"])}/{esc(g["slug"])}/">Read the guide →</a>')
            a = GUIDES_BY_SLUG.get(it.get("also", ""))
            if a:
                links.append(f'<a class="purpose-alt" href="/learn/{esc(a["section"])}/{esc(a["slug"])}/">{esc(a["title"])}</a>')
            t = TEMPLATES_BY_ID.get(it.get("template", ""))
            if t:
                links.append(f'<a class="purpose-alt" href="/templates/#{esc(t["id"])}">{esc(t["title"])} template</a>')
            tl = TOOLS_BY_ID.get(it.get("tool", ""))
            if tl:
                links.append(f'<a class="purpose-alt" href="/tools/{esc(tl["id"])}/">{esc(tl["title"])}</a>')
            lvl = f'{level_badge(g)}' if g else ""
            note = f'<p class="purpose-note">{esc(it["note"])}</p>' if it.get("note") else ""
            rows.append(
                f'<li class="purpose-row" data-purpose="{esc(it["q"].lower())} {esc(c["title"].lower())}">'
                f'<div class="purpose-q"><b>I need to write {esc(it["q"])}</b>{lvl}</div>'
                f'{note}<div class="purpose-links">{"".join(links)}</div></li>')
        blocks.append(
            f'<section class="section" data-cat-block><div class="wrap">'
            f'<div class="section-head"><div><p class="eyebrow">{esc(c["icon"])} {esc(c["title"])}</p>'
            f'<h2>{esc(c["blurb"])}</h2></div></div>'
            f'<ul class="purpose-list">{"".join(rows)}</ul></div></section>')

    total = len(PURPOSES["purposes"])
    body = f'''<div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / What do you want to write?</nav>
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Find the right guide</p>
<h1>What are you trying to write?</h1>
<p>You do not need to know the name of the format to find help with it. Say what you are trying to write and BRYME points you at the guide, the template and the tool for it — {total} starting points across {len(PURPOSES["categories"])} situations.</p>
<div class="purpose-search"><label for="purpose-q" class="sr-only">Search what you want to write</label>
<input id="purpose-q" type="search" placeholder="Type what you need — e.g. email, essay, speech, pitch" autocomplete="off">
<p id="purpose-count" class="purpose-count" aria-live="polite">{total} things to write</p>
<p id="purpose-empty" class="purpose-count empty" hidden>Nothing matches that yet. Try a simpler word — “letter”, “story”, “report” — or <a href="/learn/">browse every guide</a>.</p></div>
</section></div>
{"".join(blocks)}
<section class="section alt"><div class="wrap"><div class="section-head"><div><p class="eyebrow">Not listed?</p><h2>Still not sure what you need.</h2></div></div>
<div class="card-grid">
<a class="path-card" href="/start/"><span class="card-num">PATH</span><h3>Start from the beginning</h3><p>A guided track through the essentials, in order, for anyone starting from zero.</p><span class="card-link">Open the beginner path →</span></a>
<a class="path-card" href="/learn/"><span class="card-num">ALL</span><h3>Browse every guide</h3><p>All {len(GUIDES)} guides, filterable by your skill level.</p><span class="card-link">Browse the library →</span></a>
<a class="path-card" href="/contact/"><span class="card-num">ASK</span><h3>Ask BRYME</h3><p>No guide for your problem? Tell the desk and it may become one.</p><span class="card-link">Contact the desk →</span></a>
</div></div></section>'''
    write("/find/", page_wf(
        title="What do you want to write? Find the right guide | BRYME",
        description=f"Say what you are trying to write — an email, an essay, a speech, a pitch — and BRYME routes you to the right guide, template and tool. {total} starting points.",
        route="/find/", current="learn", body=body,
        schema_data={"@context": "https://schema.org", "@type": "CollectionPage",
                     "name": "What do you want to write?", "url": BASE + "/find/"}))


BEGINNER_PATH = [
    ("what-is-writing", "Understand what writing actually is before worrying about doing it well."),
    ("how-to-start-writing", "Get words on the page for the first time, without a plan or confidence."),
    ("sentence-basics", "The unit everything else is built from."),
    ("paragraph-basics", "Group sentences so a reader can follow you."),
    ("tone-voice-audience", "Decide who you are writing for — this changes every other choice."),
    ("how-to-brainstorm-and-find-ideas", "Find something worth saying."),
    ("how-to-turn-an-idea-into-an-outline", "Turn a vague idea into a shape you can write."),
    ("the-writing-process", "See the whole journey so you know which stage you are in."),
    ("how-to-write-an-introduction", "Open in a way that makes someone keep reading."),
    ("how-to-write-a-conclusion", "End on purpose instead of just stopping."),
    ("how-to-use-headings-effectively", "Make a longer piece navigable."),
    ("common-grammar-mistakes", "Fix the errors that cost you credibility fastest."),
    ("comma-rules", "The single most misused mark in English."),
    ("active-vs-passive-voice", "Make sentences direct."),
    ("how-to-make-writing-more-concise", "Cut what is not earning its place."),
    ("how-to-edit-your-own-writing", "Become your own first editor."),
    ("how-to-proofread", "Catch what editing missed, before anyone else sees it."),
    ("how-to-overcome-writers-block", "Keep going when it stops being fun."),
    ("how-to-build-a-writing-routine", "Turn writing into something you do, not something you plan to do."),
    ("how-to-tell-if-your-writing-is-good", "Judge your own work honestly and know what to fix next."),
]


def beginner_path_page() -> None:
    missing = [s for s, _ in BEGINNER_PATH if s not in GUIDES_BY_SLUG]
    if missing:
        raise SystemExit(f"beginner path references missing guides: {missing}")
    steps = []
    for i, (slug, why) in enumerate(BEGINNER_PATH, 1):
        g = GUIDES_BY_SLUG[slug]
        steps.append(
            f'<li class="path-step"><span class="path-num">{i:02d}</span>'
            f'<div class="path-step-body"><h3><a href="/learn/{esc(g["section"])}/{esc(g["slug"])}/">{esc(g["title"])}</a></h3>'
            f'<p class="path-why">{esc(why)}</p>'
            f'<p class="path-meta">{level_badge(g)}</p></div></li>')
    body = f'''<div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / Complete beginner path</nav>
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Structured learning</p>
<h1>The complete beginner path.</h1>
<p>{len(BEGINNER_PATH)} guides in a deliberate order, for anyone who would rather be taught than browse. Each one assumes only what came before it. Work through them at any pace — nothing here expires, and there is nothing to sign up for.</p>
<div class="source-line"><span><b>{len(BEGINNER_PATH)}</b> guides</span><span>Free, no account</span><span><a href="/find/">Or jump to a specific thing you need to write →</a></span></div></section>
<section class="section"><ol class="path-list">{"".join(steps)}</ol></section>
<section class="section alt"><div class="section-head"><div><p class="eyebrow">After the path</p><h2>Where to go next.</h2></div></div>
<div class="card-grid">
<a class="path-card" href="/learn/?level=intermediate"><span class="card-num">NEXT</span><h3>Intermediate guides</h3><p>Formats and craft that assume you can already draft and revise.</p><span class="card-link">Browse intermediate →</span></a>
<a class="path-card" href="/find/"><span class="card-num">FIND</span><h3>Write a specific thing</h3><p>Jump straight to the guide for the document in front of you.</p><span class="card-link">Open the finder →</span></a>
<a class="path-card" href="/writing/"><span class="card-num">PAID</span><h3>Get published and paid</h3><p>Researched publications that pay writers, with the pay and rules recorded.</p><span class="card-link">See opportunities →</span></a>
</div></section></div>'''
    write("/start/", page_wf(
        title=f"The complete beginner path — {len(BEGINNER_PATH)} writing guides in order | BRYME",
        description=f"A guided track through the {len(BEGINNER_PATH)} most essential BRYME writing guides, in order, for complete beginners. Free, no account needed.",
        route="/start/", current="learn", body=body,
        schema_data={"@context": "https://schema.org", "@type": "Course",
                     "name": "The complete beginner writing path", "url": BASE + "/start/",
                     "description": "A structured, ordered track through BRYME's essential writing guides for complete beginners.",
                     "provider": {"@type": "Organization", "name": "BRYME", "url": BASE + "/"},
                     "isAccessibleForFree": True}))



# ---------------------------------------------------------------------------
# Cross-format comparison pages (/compare/) — Proposal §3.
#
# Beginners routinely do not know which format they have been asked for. These
# pages put two or three neighbouring formats side by side on the axes that
# actually decide the choice, rather than describing each one in isolation.
# ---------------------------------------------------------------------------

def _validate_comparisons() -> None:
    """Fail the build rather than ship a comparison that links nowhere."""
    slugs = set()
    for c in COMPARISONS:
        if c["slug"] in slugs:
            raise SystemExit(f"comparisons.json: duplicate slug {c['slug']!r}")
        slugs.add(c["slug"])
        if len(c.get("formats", [])) < 2:
            raise SystemExit(f"comparisons.json: {c['slug']!r} compares fewer than two formats")
        for g in c.get("guides", []):
            if g not in GUIDES_BY_SLUG:
                raise SystemExit(f"comparisons.json: {c['slug']!r} references unknown guide {g!r}")
        for t in c.get("tools", []):
            if t not in TOOLS_BY_ID:
                raise SystemExit(f"comparisons.json: {c['slug']!r} references unknown tool {t!r}")
        for t in c.get("templates", []):
            if t not in TEMPLATES_BY_ID:
                raise SystemExit(f"comparisons.json: {c['slug']!r} references unknown template {t!r}")
    for g in REGIONAL.get("guides", []):
        if g not in GUIDES_BY_SLUG:
            raise SystemExit(f"regional.json: references unknown guide {g!r}")


def _related_block(guides: list, tools: list, templates: list) -> str:
    out = []
    if guides:
        cards = "".join(guide_card(GUIDES_BY_SLUG[g]) for g in guides if g in GUIDES_BY_SLUG)
        out.append(f'<h2>Related guides</h2><div class="card-grid">{cards}</div>')
    chips = []
    for t in tools:
        tl = TOOLS_BY_ID.get(t)
        if tl:
            chips.append(f'<a class="purpose-alt" href="/tools/{esc(tl["id"])}/">{esc(tl["title"])}</a>')
    for t in templates:
        tp = TEMPLATES_BY_ID.get(t)
        if tp:
            chips.append(f'<a class="purpose-alt" href="/templates/#{esc(tp["id"])}">{esc(tp["title"])} template</a>')
    if chips:
        out.append(f'<h2>Tools that can help</h2><div class="purpose-links">{"".join(chips)}</div>')
    return "".join(out)


def comparison_page(c: dict) -> None:
    names = [f["name"] for f in c["formats"]]

    # Side-by-side table: the comparison axes as rows, the formats as columns.
    axes = [("gist", "In one line"), ("length", "Typical length"), ("reader", "Who reads it"),
            ("voice", "Voice"), ("shape", "Shape"), ("use", "Use it when")]
    head = "".join(f"<th scope=\"col\">{esc(n)}</th>" for n in names)
    rows = "".join(
        f'<tr><th scope="row">{esc(label)}</th>'
        + "".join(f"<td>{esc(f.get(key, '—'))}</td>" for f in c["formats"])
        + "</tr>"
        for key, label in axes)
    table = (f'<div class="compare-scroll"><table class="compare-table">'
             f'<caption class="sr-only">{esc(c["title"])} compared across six axes</caption>'
             f'<thead><tr><td></td>{head}</tr></thead><tbody>{rows}</tbody></table></div>')

    # The same content as stacked cards, which is what mobile actually reads.
    cards = "".join(
        f'<div class="compare-card"><h3>{esc(f["name"])}</h3><p class="compare-gist">{esc(f["gist"])}</p>'
        + "".join(f'<p><b>{esc(label)}:</b> {esc(f.get(key, "—"))}</p>'
                  for key, label in axes[1:])
        + "</div>"
        for f in c["formats"])

    decide = "".join(f"<li>{esc(d)}</li>" for d in c.get("decide", []))
    conf = "".join(
        f'<div class="compare-q"><h3>{esc(x["q"])}</h3><p>{esc(x["a"])}</p></div>'
        for x in c.get("confusions", []))

    body = f'''<div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / <a href="/compare/">Compare formats</a> / {esc(c["title"])}</nav>
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Which format do I need?</p>
<h1>{esc(c["title"])}</h1>
<p>{esc(c["description"])}</p>
<p class="level-line">{level_badge({"level": c.get("level", "beginner")})} <span class="level-desc">{esc(LEVELS[c.get("level", "beginner")][1])}</span></p>
</section></div>
<section class="section"><div class="wrap"><div class="prose"><p>{esc(c["intro"])}</p></div>
<h2>Side by side</h2>{table}
<div class="compare-cards">{cards}</div>
</div></section>
<section class="section alt"><div class="wrap"><div class="section-head"><div><p class="eyebrow">Decide quickly</p>
<h2>Which one do you actually need?</h2></div></div>
<ul class="compare-decide">{decide}</ul></div></section>
<section class="section"><div class="wrap"><div class="section-head"><div><p class="eyebrow">Common confusions</p>
<h2>The questions that come up every time.</h2></div></div>
<div class="compare-qs">{conf}</div>
{_related_block(c.get("guides", []), c.get("tools", []), c.get("templates", []))}
</div></section>'''

    # Master brief: no FAQPage/HowTo schema on any page. The visible "Common
    # confusions" Q&A stays on the page; the JSON-LD falls back to WebPage.
    graph = None

    write(f"/compare/{c['slug']}/", page_wf(
        title=f"{c['title']}: which one do you need? | BRYME",
        description=c["description"], route=f"/compare/{c['slug']}/",
        current="learn", body=body, schema_data=graph))



# ---------------------------------------------------------------------------
# Brief §8: Writing Intelligence hub.
#
# "Rework the existing articles, do not delete them." So this is a VIEW over
# the 133 guides that already exist, not a new content silo: each guide keeps
# its canonical /learn/<section>/<slug>/ URL and appears here under one of the
# four categories the brief names. Nothing is duplicated and nothing moves.
#
# Assignment is by section first, with slug overrides where a guide clearly
# belongs somewhere other than its section implies.
# ---------------------------------------------------------------------------

INTEL_CATEGORIES = [
    ("skills", "\u270d\ufe0f", "Writing Skills",
     "Openings, structure, editing, grammar \u2014 the craft the rest depends on."),
    ("paid", "\U0001f4b0", "Getting Paid",
     "Rates, invoicing, pricing, and how freelance money actually moves."),
    ("pitching", "\U0001f3af", "Pitching",
     "Pitches by country, follow-ups, subject lines, and why pitches get turned down."),
    ("ai", "\U0001f916", "AI + Writing",
     "Using AI without losing your voice or breaching a publication's policy."),
]

INTEL_BY_SECTION = {
    "writing-basics": "skills", "start-writing": "skills", "writing-process": "skills",
    "structure-formatting": "skills", "grammar-language": "skills",
    "editing-proofreading": "skills", "dos-and-donts": "skills",
    "types-of-writing": "skills", "examples": "skills", "common-problems": "skills",
    "creative-writing": "skills", "academic-writing": "skills",
    "journaling-personal": "skills", "research-sources": "skills",
    "online-writing": "skills", "professional-writing": "skills",
    "freelance-paid-writing": "paid",
    "writing-for-publication": "pitching",
}

INTEL_BY_SLUG = {
    "how-to-write-with-ai": "ai",
    "how-plagiarism-and-ai-checkers-are-made": "ai",
    "how-to-avoid-plagiarism": "ai",
    "how-to-price-your-freelance-writing": "paid",
    "how-to-get-your-first-paid-writer-gig": "paid",
    "how-to-find-paying-publications": "paid",
    "how-to-build-a-writing-portfolio": "paid",
    "how-to-pitch-an-editor": "pitching",
    "how-to-pitch-us-editors": "pitching",
    "how-to-pitch-uk-editors": "pitching",
    "how-to-pitch-canadian-editors": "pitching",
    "how-to-pitch-australian-editors": "pitching",
    "dos-and-donts-of-pitching-editors": "pitching",
    "why-your-first-pitch-may-be-rejected": "pitching",
    "a-rejected-pitch-is-not-wasted": "pitching",
    "how-to-handle-a-rejection": "pitching",
    "how-to-write-a-query-letter": "pitching",
    "how-to-write-a-grant-application": "pitching",
}

# Brief §8 defines "AI + Writing" as including tool comparisons. Those already
# exist as /compare/*-alternatives/ pages, so they are surfaced here rather
# than rewritten as guides.
INTEL_EXTRA = {
    "ai": [("/compare/chatgpt-alternatives-for-writers/", "ChatGPT alternatives for writers"),
           ("/compare/grammarly-alternatives/", "Grammarly alternatives"),
           ("/compare/hemingway-editor-alternatives/", "Hemingway Editor alternatives"),
           ("/tools/ai-writing-checker/", "AI writing checker")],
    "paid": [("/writing/?status=acceptingnow&sort=pay", "Markets accepting work now, by pay"),
             ("/writing-opportunities/", "Browse markets by country and genre"),
             ("/tools/freelance-rate-calculator/", "Freelance rate calculator")],
    "pitching": [("/tracker/", "Submission tracker"),
                 ("/today/", "Today\u2019s opportunities"),
                 # Derived, never the literal it used to be: this said "105
                 # publications" while the desk held 288, because the number was
                 # typed when the desk was smaller and nothing connected it to the
                 # dataset. WRITING is the same list the desk renders from, so this
                 # label and the desk can no longer disagree.
                 ("/writing/", f"Search all {len(WRITING)} publications")],
    "skills": [("/compare/", "Compare writing formats"),
               ("/templates/", "Writing templates"),
               ("/checklists/", "Writing checklists")],
}

# "Writing Skills" is legitimately the biggest bucket \u2014 most writing advice is
# craft advice. But 119 cards in one list is not navigation, so it is split by
# the guide's own section into named sub-groups.
INTEL_SUBGROUPS = [
    ("Getting started", ["start-writing", "writing-basics"]),
    ("Planning & process", ["writing-process", "structure-formatting"]),
    ("Formats & examples", ["types-of-writing", "examples", "creative-writing"]),
    ("Editing & grammar", ["editing-proofreading", "grammar-language", "dos-and-donts"]),
    ("Academic & professional", ["academic-writing", "professional-writing", "research-sources"]),
    ("Online & personal", ["online-writing", "journaling-personal"]),
    ("Common problems", ["common-problems"]),
]

INTEL_TOOLS = {
    "skills": ["readability-score", "passive-voice-detector", "cliche-detector", "outline-builder"],
    "paid": ["freelance-rate-calculator", "word-counter", "writing-timer"],
    "pitching": ["tone-checker", "word-counter", "character-counter"],
    "ai": ["ai-writing-checker", "self-plagiarism-checker", "cliche-detector"],
}


def intel_cat(g: dict) -> str:
    return INTEL_BY_SLUG.get(g["slug"]) or INTEL_BY_SECTION.get(g["section"], "skills")


def intelligence_hub() -> None:
    buckets: dict[str, list] = {c[0]: [] for c in INTEL_CATEGORIES}
    for g in GUIDES:
        buckets[intel_cat(g)].append(g)
    for k in buckets:
        buckets[k].sort(key=lambda g: (0 if g.get("popular") else 1, g["title"]))

    blocks = []
    for cid, icon, title, blurb in INTEL_CATEGORIES:
        rows = buckets[cid]
        if not rows:
            continue
        if cid == "skills":
            # split into named sub-groups so 100+ guides stay navigable
            by_sec = {}
            for g in rows:
                by_sec.setdefault(g["section"], []).append(g)
            parts, seen = [], set()
            for sub_title, secs in INTEL_SUBGROUPS:
                items = [g for sec in secs for g in by_sec.get(sec, [])]
                if not items:
                    continue
                seen.update(g["slug"] for g in items)
                links = "".join(
                    f'<a class="purpose-alt" href="/learn/{esc(g["section"])}/{esc(g["slug"])}/">{esc(g["title"])}</a>'
                    for g in sorted(items, key=lambda g: g["title"]))
                parts.append(f'<div class="intel-sub"><h3>{esc(sub_title)} '
                             f'<span class="intel-n">{len(items)}</span></h3>'
                             f'<div class="purpose-links">{links}</div></div>')
            leftover = [g for g in rows if g["slug"] not in seen]
            if leftover:
                links = "".join(
                    f'<a class="purpose-alt" href="/learn/{esc(g["section"])}/{esc(g["slug"])}/">{esc(g["title"])}</a>'
                    for g in leftover)
                parts.append(f'<div class="intel-sub"><h3>More '
                             f'<span class="intel-n">{len(leftover)}</span></h3>'
                             f'<div class="purpose-links">{links}</div></div>')
            cards = f'<div class="guide-grid">{"".join(guide_card(g) for g in rows[:6])}</div>' + "".join(parts)
            more = ""
        else:
            cards = f'<div class="guide-grid">{"".join(guide_card(g) for g in rows[:9])}</div>'
            more = ""
            if len(rows) > 9:
                links = "".join(
                    f'<a class="purpose-alt" href="/learn/{esc(g["section"])}/{esc(g["slug"])}/">{esc(g["title"])}</a>'
                    for g in rows[9:])
                more = (f'<details class="intel-more"><summary>All {len(rows)} in {esc(title)}</summary>'
                        f'<div class="purpose-links">{links}</div></details>')
        chips = "".join(
            f'<a class="purpose-alt" href="/tools/{esc(t)}/">{esc(TOOLS_BY_ID[t]["title"])}</a>'
            for t in INTEL_TOOLS.get(cid, []) if t in TOOLS_BY_ID)
        chips += "".join(f'<a class="purpose-alt" href="{esc(h)}">{esc(lbl)}</a>'
                         for h, lbl in INTEL_EXTRA.get(cid, []))
        blocks.append(
            f'<section class="section" id="{esc(cid)}"><div class="wrap">'
            f'<div class="section-head"><div><p class="eyebrow">{icon} {esc(title)}</p>'
            f'<h2>{esc(blurb)}</h2></div><span class="card-link">{len(rows)} guides</span></div>'
            f'{cards}{more}'
            f'<p class="tool-note">Tools for this: </p><div class="purpose-links">{chips}</div>'
            f'</div></section>')

    toc = "".join(
        f'<a class="chip-card" href="#{esc(c[0])}"><b>{c[1]}</b><span>{esc(c[2])} — {len(buckets[c[0]])}</span></a>'
        for c in INTEL_CATEGORIES)

    body = f'''<div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / Writing Intelligence</nav>
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Writing Intelligence</p>
<h1>Everything BRYME knows, in four parts.</h1>
<p>All {len(GUIDES)} guides organised by what you are actually trying to do \u2014 write better, get paid, get commissioned, or use AI without breaching a policy. Every guide keeps its own page; this is a way in, not a copy.</p>
<div class="chip-grid">{toc}</div>
</section></div>
{"".join(blocks)}
<section class="section alt"><div class="wrap"><div class="section-head"><div><p class="eyebrow">Then what</p>
<h2>Reading is not the point.</h2></div></div>
<div class="card-grid">
<a class="path-card" href="/writing/?status=acceptingnow&amp;sort=pay"><span class="card-num">PITCH</span><h3>Find a market</h3><p>Publications accepting work now, sorted by what they pay.</p><span class="card-link">Search opportunities →</span></a>
<a class="path-card" href="/tracker/"><span class="card-num">TRACK</span><h3>Track what you send</h3><p>Free, private, stays in your browser.</p><span class="card-link">Open the tracker →</span></a>
<a class="path-card" href="/find/"><span class="card-num">FIND</span><h3>Not sure what you need?</h3><p>Describe the task and BRYME routes you to the guide.</p><span class="card-link">Open the finder →</span></a>
</div></div></section>'''
    write("/intelligence/", page_wf(
        title="Writing Intelligence: skills, getting paid, pitching and AI | BRYME",
        description=f"All {len(GUIDES)} BRYME guides organised into four practical tracks \u2014 writing skills, getting paid, pitching editors, and using AI responsibly.",
        route="/intelligence/", current="learn", body=body,
        schema_data={"@context": "https://schema.org", "@type": "CollectionPage",
                     "name": "Writing Intelligence", "url": BASE + "/intelligence/"}))


def compare_index() -> None:
    cards = "".join(
        f'<a class="guide-card" href="/compare/{esc(c["slug"])}/">'
        f'<span class="card-num">{esc(" vs ".join(f["name"].split(" (")[0] for f in c["formats"]))}</span>'
        f'<h3>{esc(c["title"])}</h3><p>{esc(c["description"])}</p>'
        f'<span class="card-link">Compare →</span></a>'
        for c in COMPARISONS)
    body = f'''<div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / Compare formats</nav>
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Compare formats</p>
<h1>Which format do you actually need?</h1>
<p>Being told to &ldquo;write a report&rdquo; is only useful if you know how a report differs from an essay. These {len(COMPARISONS)} pages put neighbouring formats side by side on the things that decide the choice — who reads it, how long it runs, and what counts as finished.</p>
</section></div>
<section class="section"><div class="wrap"><div class="card-grid">{cards}</div></div></section>
<section class="section alt"><div class="wrap"><div class="section-head"><div><p class="eyebrow">Still unsure?</p>
<h2>Describe it instead.</h2></div></div>
<div class="card-grid">
<a class="path-card" href="/find/"><span class="card-num">FIND</span><h3>Say what you want to write</h3><p>Skip the format names entirely and describe the task.</p><span class="card-link">Open the finder →</span></a>
<a class="path-card" href="/writing-opportunities/"><span class="card-num">WORLD</span><h3>Writing by country</h3><p>Pick your country: publications based there, and publications open to you.</p><span class="card-link">Find your country →</span></a>
</div></div></section>'''
    write("/compare/", page_wf(
        title="Compare writing formats: essay vs article, CV vs r\u00e9sum\u00e9 and more | BRYME",
        description=f"{len(COMPARISONS)} side-by-side comparisons of writing formats beginners confuse \u2014 essay vs article vs blog post, CV vs r\u00e9sum\u00e9, report vs essay, and more.",
        route="/compare/", current="learn", body=body,
        schema_data={"@context": "https://schema.org", "@type": "CollectionPage",
                     "name": "Compare writing formats", "url": BASE + "/compare/"}))


# ---------------------------------------------------------------------------
# Writing by country (/regional/) — Proposal §3 and §5.
# ---------------------------------------------------------------------------

def regional_page() -> None:
    blocks = []
    for t in REGIONAL["topics"]:
        rows = "".join(
            f'<tr><th scope="row">{esc(r["item"])}</th><td>{esc(r["us"])}</td>'
            f'<td>{esc(r["uk"])}</td><td>{esc(r["note"])}</td></tr>'
            for r in t["rows"])
        cards = "".join(
            f'<div class="compare-card"><h3>{esc(r["item"])}</h3>'
            f'<p><b>US:</b> {esc(r["us"])}</p><p><b>UK &amp; Commonwealth:</b> {esc(r["uk"])}</p>'
            f'<p class="tool-note">{esc(r["note"])}</p></div>'
            for r in t["rows"])
        blocks.append(
            f'<section class="section" id="{esc(t["id"])}"><div class="wrap">'
            f'<div class="section-head"><div><p class="eyebrow">{esc(t["title"])}</p>'
            f'<h2>{esc(t["blurb"])}</h2></div></div>'
            f'<div class="compare-scroll"><table class="compare-table">'
            f'<caption class="sr-only">{esc(t["title"])}: US and UK conventions compared</caption>'
            f'<thead><tr><td></td><th scope="col">United States</th>'
            f'<th scope="col">UK &amp; Commonwealth</th><th scope="col">Notes and other regions</th></tr></thead>'
            f'<tbody>{rows}</tbody></table></div>'
            f'<div class="compare-cards">{cards}</div></div></section>')

    toc = "".join(f'<a class="purpose-alt" href="#{esc(t["id"])}">{esc(t["title"])}</a>'
                  for t in REGIONAL["topics"])
    body = f'''<div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / Writing by country</nav>
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Writing by country</p>
<h1>What changes when you cross a border.</h1>
<p>{esc(REGIONAL["intro"])}</p>
<p class="notice"><b>The rule:</b> {esc(REGIONAL["principle"])}</p>
<p class="byline">Researched and written by <a href="/author/ibrahim-sodiq/">BRYME Editorial Desk</a>.</p>
<div class="purpose-links">{toc}</div>
</section></div>
{"".join(blocks)}
<section class="section alt"><div class="wrap">
{_related_block(REGIONAL.get("guides", []), ["text-cleaner", "word-counter"], [])}
</div></section>'''
    write("/regional/", page_wf(
        title="Writing by country: spelling, dates, letters and CV conventions | BRYME",
        description="US, UK and Commonwealth writing conventions compared \u2014 spelling, date formats, letter salutations, punctuation, CV expectations and pitching across cultures.",
        route="/regional/", current="learn", body=body,
        schema_data={"@context": "https://schema.org", "@type": "Article",
                     "headline": "Writing by country: what changes when you cross a border",
                     "description": "US, UK and Commonwealth writing conventions compared.",
                     "url": BASE + "/regional/",
                     "datePublished": TODAY + "T00:00:00+01:00",
                     "dateModified": TODAY + "T00:00:00+01:00",
                     "author": {"@type": "Person", "name": "BRYME Editorial Desk",
                                "url": BASE + "/author/ibrahim-sodiq/"},
                     "publisher": {"@type": "Organization", "name": "BRYME", "url": BASE + "/"},
                     "mainEntityOfPage": BASE + "/regional/"}))


# ---------------------------------------------------------------------------
# Essays — BRYME's own editorial writing, separate from the how-to guides.
#
# A guide answers "how do I do this?". An essay makes an argument. They are
# kept apart deliberately: mixing opinion into the reference library would
# muddy both. To publish one, drop a markdown file in content/essays/ with the
# frontmatter shown in content/essays/README.md and run the build.
# ---------------------------------------------------------------------------
ESSAY_DIR = ROOT / "content/essays"

AUDIENCE_LABELS = {
    "uk": "United Kingdom", "us": "United States", "ca": "Canada",
    "au": "Australia", "ng": "Nigeria", "intl": "International",
}


def load_essays() -> list[dict]:
    out = []
    if not ESSAY_DIR.is_dir():
        return out
    for f in sorted(ESSAY_DIR.glob("*.md")):
        if f.stem.lower() in {"readme", "template"}:
            continue  # authoring docs, not essays
        meta, body = parse_frontmatter(f.read_text(encoding="utf-8"))
        if not meta.get("title"):
            raise SystemExit(f"essay {f.name}: missing title")
        if not meta.get("description"):
            raise SystemExit(f"essay {f.name}: missing description")
        if not meta.get("published"):
            raise SystemExit(f"essay {f.name}: missing published date")
        aud = str(meta.get("audience") or "intl").lower()
        if aud not in AUDIENCE_LABELS:
            raise SystemExit(f"essay {f.name}: audience must be one of {sorted(AUDIENCE_LABELS)}")
        meta["audience"] = aud
        meta["slug"] = f.stem
        meta["body"] = body
        out.append(meta)
    out.sort(key=lambda e: (str(e.get("published")), e["slug"]), reverse=True)
    return out


ESSAYS = load_essays()


def essay_card(e: dict) -> str:
    label = AUDIENCE_LABELS[e["audience"]]
    return (f'<article class="guide-card"><p class="kicker">'
            f'<span class="kicker-dot"></span>{esc(label)}</p>'
            f'<h3><a href="/essays/{esc(e["slug"])}/">{esc(e["title"])}</a></h3>'
            f'<p>{esc(e.get("description", ""))}</p>'
            f'<p class="meta"><time datetime="{esc(str(e["published"]))}">'
            f'{esc(str(e["published"]))}</time></p></article>')


def essays_index() -> None:
    if ESSAYS:
        cards = "".join(essay_card(e) for e in ESSAYS)
        grid = f'<div class="guide-grid">{cards}</div>'
        count_line = (f'<div class="source-line"><span><b>{len(ESSAYS)}</b> '
                      f'{"essay" if len(ESSAYS) == 1 else "essays"} published</span>'
                      f'<span><b>{len(GUIDES)}</b> how-to guides</span></div>')
    else:
        grid = ('<div class="prose"><p>The first essays are being written. '
                'In the meantime, the <a href="/learn/">guide library</a> covers '
                'the practical side.</p></div>')
        count_line = ""
    body = f'''<div class="wrap">{breadcrumb(("Essays", ""))}
<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Essays</p>
<h1>Essays on writing and getting published</h1>
<p>Arguments, not instructions. Where the <a href="/learn/">guides</a> tell you how to
do something, these make a case about the business of writing — what markets pay,
what editors actually want, and how the ground is shifting.</p>
{count_line}</section>
<section class="section">{grid}</section>
<section class="section alt"><div class="wrap"><div class="section-head"><div>
<p class="eyebrow">Put it to work</p><h2>Every essay points back to real, paid markets.</h2></div></div>
<div class="actions"><a class="btn" href="/writing/">Browse paid opportunities →</a>
<a class="btn secondary" href="/learn/">How-to guides</a></div></div></section></div>'''
    write("/essays/", page_wf(
        title="Essays on writing and getting published | BRYME",
        description=("BRYME's essays on the business of writing — what publications pay, "
                     "what editors want, and how the market is changing."),
        route="/essays/", current="read", body=body,
        schema_data={"@context": "https://schema.org", "@type": "CollectionPage",
                     "name": "BRYME Essays",
                     "description": "Essays on writing, publishing and paid markets.",
                     "url": BASE + "/essays/",
                     "publisher": {"@type": "Organization", "name": "BRYME", "url": BASE + "/"}}))


def essay_page(e: dict) -> None:
    label = AUDIENCE_LABELS[e["audience"]]
    published = str(e["published"])
    updated = str(e.get("updated") or published)
    dek = e.get("dek")
    dek_html = f'<p class="essay-dek">{esc(dek)}</p>' if dek else ""
    body = f'''<div class="wrap">{breadcrumb(("Essays", "/essays/"), (e["title"], ""))}
<section class="page-hero essay-hero"><p class="kicker"><span class="kicker-dot"></span>Essay · {esc(label)}</p>
<h1>{esc(e["title"])}</h1>
{dek_html}
<p class="byline">By <a href="/author/ibrahim-sodiq/">Ibrahim Sodiq</a> ·
<time datetime="{esc(published)}">{esc(published)}</time></p>
<a class="btn secondary" href="/essays/">← All essays</a></section>
<section class="section"><div class="prose prose-essay">{render_md(e["body"])}</div></section></div>
{related_links(e.get("related", []))}'''
    write(f"/essays/{e['slug']}/", page_wf(
        title=f"{e['title']} | BRYME",
        description=e.get("description", ""),
        route=f"/essays/{e['slug']}/",
        current="read", body=body,
        schema_data={"@context": "https://schema.org", "@type": "Article",
                     "headline": e["title"], "description": e.get("description", ""),
                     "url": f"{BASE}/essays/{e['slug']}/",
                     "datePublished": published + "T00:00:00+01:00",
                     "dateModified": updated + "T00:00:00+01:00",
                     "author": {"@type": "Person", "name": "Ibrahim Sodiq",
                                "url": BASE + "/author/ibrahim-sodiq/"},
                     "publisher": {"@type": "Organization", "name": "BRYME", "url": BASE + "/"},
                     "mainEntityOfPage": f"{BASE}/essays/{e['slug']}/"},
        schema_extra={"@context": "https://schema.org", "@type": "BreadcrumbList",
                      "itemListElement": [
                          {"@type": "ListItem", "position": 1, "name": "Home", "item": BASE + "/"},
                          {"@type": "ListItem", "position": 2, "name": "Essays", "item": BASE + "/essays/"},
                          {"@type": "ListItem", "position": 3, "name": e["title"]}]}))


# ---------------------------------------------------------------------------
# /read/ — one index for everything BRYME publishes.
#
# The site had two content types in two places: essays at /essays/ and 157
# guides spread across 21 /learn/ sections. A reader looking for "the
# articles" found nine essays and concluded the rest did not exist. This is
# the single navigable list: every essay and every guide, newest first, with
# the type and section labelled, and a filter that narrows without hiding
# anything from the HTML.
# ---------------------------------------------------------------------------
def _all_articles() -> list[dict]:
    items = []
    for g in GUIDES:
        sec = SECTIONS_BY_ID.get(g["section"]) or {}
        items.append({
            "title": g["title"], "desc": g.get("description", ""),
            "href": f"/learn/{g['section']}/{g['slug']}/",
            "kind": "Guide", "group": sec.get("title", g["section"]),
            "date": str(g.get("updated") or ""),
            "hay": f"{g['title']} {g.get('description','')} {sec.get('title','')} "
                   f"{' '.join(g.get('keywords') or [])}".lower(),
        })
    for e in ESSAYS:
        items.append({
            "title": e["title"], "desc": e.get("description", ""),
            "href": f"/essays/{e['slug']}/",
            "kind": "Essay", "group": "Essays",
            "date": str(e.get("updated") or e.get("published") or ""),
            "hay": f"{e['title']} {e.get('description','')} essay "
                   f"{' '.join(e.get('keywords') or [])}".lower(),
        })
    items.sort(key=lambda x: (x["date"], x["title"]), reverse=True)
    return items


def articles_index() -> None:
    items = _all_articles()
    n_g = sum(1 for i in items if i["kind"] == "Guide")
    n_e = len(items) - n_g

    groups = sorted({i["group"] for i in items})
    chips = "".join(
        '<button type="button" class="filter-chip" data-filter="'
        + esc(g.lower()) + '">' + esc(g) + "</button>" for g in groups)

    rows = "".join(
        '<article class="article-row" data-kind="' + esc(i["kind"].lower())
        + '" data-group="' + esc(i["group"].lower())
        + '" data-hay="' + esc(i["hay"]) + '">'
        '<p class="article-meta"><span class="article-kind article-kind--'
        + esc(i["kind"].lower()) + '">' + esc(i["kind"]) + '</span>'
        '<span class="article-group">' + esc(i["group"]) + '</span>'
        + ('<time datetime="' + esc(i["date"]) + '">' + esc(i["date"]) + "</time>"
           if i["date"] else "") + "</p>"
        '<h3><a href="' + esc(i["href"]) + '">' + esc(i["title"]) + "</a></h3>"
        "<p>" + esc(i["desc"]) + "</p></article>"
        for i in items)

    body = (
        '<div class="wrap"><nav class="breadcrumb"><a href="/">Home</a> / Articles</nav>'
        '<section class="page-hero"><p class="kicker"><span class="kicker-dot"></span>Articles</p>'
        '<h1>Everything BRYME has published</h1>'
        '<div class="prose"><p>One list, newest first. <b>' + str(n_g) + ' guides</b> answer a '
        'question and get updated; <b>' + str(n_e) + ' essays</b> make an argument and carry a date. '
        'Both are here because you should not need to know which is which to find one.</p></div>'
        '<div class="source-line"><span><b>' + str(len(items)) + '</b> articles</span>'
        '<span><b>' + str(n_g) + '</b> guides</span><span><b>' + str(n_e) + '</b> essays</span></div>'
        "</section></div>"
        '<section class="section"><div class="wrap">'
        '<form class="country-search-form" role="search" onsubmit="return false;">'
        '<label for="article-search"><b>Search all articles</b></label>'
        '<input type="search" id="article-search" placeholder="Search titles, topics, sections&hellip;" '
        'aria-describedby="article-status"></form>'
        '<div class="filter-chips"><button type="button" class="filter-chip is-on" '
        'data-filter="">All</button>' + chips + "</div>"
        '<p class="filter-status" id="article-status" aria-live="polite">'
        + str(len(items)) + " articles</p>"
        '<div class="article-list" id="article-list">' + rows + "</div>"
        '<p class="filter-status empty" id="article-empty" hidden>Nothing matches that. '
        '<a href="/search/">Try the full search</a>.</p>'
        "</div></section>"
        '<script src="/assets/article-filter.js" defer></script>')

    write("/read/", page_wf(
        title="All articles | BRYME",
        description=("Every guide and essay BRYME has published \u2014 "
                     + str(len(items)) + " articles on writing, rates, markets and getting paid."),
        route="/read/", current="read", body=body,
        schema_data={"@context": "https://schema.org", "@type": "CollectionPage",
                     "name": "BRYME articles", "url": BASE + "/read/",
                     "dateModified": TODAY, "numberOfItems": len(items)}))

def build() -> None:
    prune_stale_guides()
    homepage()
    learn_index()
    for sec in SECTIONS["sections"]:
        section_hub(sec)
    for g in GUIDES:
        guide_page(g)
    tools_index()
    for t in TOOLS:
        tool_page(t)
    glossary_page()
    templates_page()
    checklists_page()
    problems_page()
    search_page()
    purpose_finder_page()
    beginner_path_page()
    _validate_comparisons()
    for _c in COMPARISONS:
        comparison_page(_c)
    compare_index()
    regional_page()
    intelligence_hub()
    essays_index()
    articles_index()
    for _e in ESSAYS:
        essay_page(_e)
    print(f"wrote hub: {len(GUIDES)} guides, {len(ESSAYS)} essays, {len(TOOLS)} tools, {len(SECTIONS['sections'])} sections, /search/ + /glossary/ + /templates/ + /checklists/ + /problems/")


if __name__ == "__main__":
    build()
