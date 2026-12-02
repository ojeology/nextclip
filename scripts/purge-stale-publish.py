#!/usr/bin/env python3
"""Purge the stale publish: remove every retired legacy path from the artifact.

Every legacy root the site ever served (the pre-routing writers scheme, plus the
retired jobs / make-money / opportunities hubs) has a 301 declared in
render.yaml. That file is the only authority on where a retired URL goes.

DEPLOY B (round 8b, 19 Nov 2026) - what changed and why
-------------------------------------------------------
This script used to do two things: purge the stale directories, and then write a
"stub" file at every one of those paths (200 + noindex,follow + instant
meta-refresh + a cross-canonical). The stubs were added when the host appeared to
ignore render.yaml. That premise is false today: the rules fire, and they were
verified live on 19 Nov 2026 (file-less legacy paths answer a real 301; e.g.
/make-money/<anything> 301s to /writers/writing-opportunities/ and /tech/<any>
404s because its rules were retired). What actually happens is simpler and was
always true of a static host:

    a published file outranks a route

So a stub at a legacy path did not "protect" anything - it replaced a 301 with a
200 soft-redirect, which passes no signal, and (before that) 500+ index,follow
duplicates. The stubs were the defect wearing the costume of the fix.

This script now does the purge only, and writes a machine-readable manifest of
what it removed so the test suite can prove, against the built artifact, that
(a) nothing was missed and (b) every removed path is covered by a render.yaml
rule. It never writes a file into a retired path.

  PURGE:   deletes public/<segment>/ for every legacy segment whose root scheme is
           not live (guard: the routed allowlist must contain no route at
           /<segment>/... - a segment that ever becomes a real property is skipped
           loudly instead of purged).
  MANIFEST: reports/legacy-purge-manifest.json - every path removed, plus the
           segments and the rule count it was working from.

The segment table and destinations are parsed from render.yaml at runtime - one
source of truth, no duplicated list to drift. The output carries no dates, so
regeneration is byte-identical and the CI reproducibility diff stays clean.
"""
from __future__ import annotations

import json
import re
import shutil
import sys
from pathlib import Path

import bryme_config as cfg  # batch 15: canonical origin single source

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
RENDER_YAML = ROOT / "render.yaml"
ALLOWLIST = ROOT / "content" / "index-allowlist.routed.json"
SITE = cfg.site_url()  # batch 15

RULE_RE = re.compile(
    r"\{\s*type:\s*redirect,\s*source:\s*(?P<src>[^,]+?),\s*destination:\s*(?P<dst>[^}]+?)\s*\}"
)


def parse_rules() -> dict[str, str]:
    """Return the bare legacy-segment -> destination map declared in render.yaml."""
    text = RENDER_YAML.read_text(encoding="utf-8")
    bare: dict[str, str] = {}
    for m in RULE_RE.finditer(text):
        src, dst = m.group("src").strip(), m.group("dst").strip()
        if "*" in src or "/" in src.strip("/"):
            continue                   # wildcards and nested sources (by-country)
        seg = src.strip("/")
        if seg and not src.endswith("/"):
            bare[seg] = dst
    return bare


# No stub_html() here any more. A page that answers a retired URL is the thing
# this script exists to remove; see the module docstring. If a host ever stops
# honouring render.yaml, the correct response is to fix the host or add the rule,
# not to republish a file that shadows it.


def main() -> int:
    bare = parse_rules()
    if not bare:
        print("purge-stale-publish: no redirect rules parsed from render.yaml", file=sys.stderr)
        return 1

    al = json.loads(ALLOWLIST.read_text(encoding="utf-8"))
    routes = al["routes"] if isinstance(al, dict) else al

    purged = skipped = 0
    removed: list[str] = []          # every URL path removed from the artifact
    for seg in sorted(bare):
        # Guard: never touch a segment that is a live root property.
        live = [r for r in routes if r == f"/{seg}/" or r.startswith(f"/{seg}/")]
        if live:
            print(f"purge-stale-publish: SKIP /{seg}/ - live root property ({len(live)} allowlisted routes)")
            skipped += 1
            continue

        d = PUBLIC / seg
        if d.exists():
            # Record what is being removed before removing it: the manifest is the
            # only record a test can check against render.yaml afterwards.
            for f in sorted(d.rglob("index.html")):
                rel = f.parent.relative_to(PUBLIC).as_posix()
                removed.append("/" + (rel.strip("/") + "/" if rel else ""))
            shutil.rmtree(d)
            purged += 1

    # Defensive sweep for Render's cached build workspace, which keeps UNTRACKED
    # files across deploys. Earlier builds copied a "_recovered" archive store of
    # retired-desk pages into public/<prop>/_recovered/, where it stayed publicly
    # served long after the sources were gone. The sources no longer exist here,
    # but a stale workspace can still hold them, so purge any _recovered/ dir
    # under the publish workspace by name class - deterministic, no git needed.
    stale_rec = 0
    for base in (PUBLIC, ROOT, ROOT / "ecosystem"):
        for prop in ("sports", "entertainment", "tech", "fitness", "home", "writers", "money"):
            d = base / prop / "_recovered"
            if d.is_dir():
                shutil.rmtree(d)
                stale_rec += 1

    # CORRECTED 2026-11-19 (round 8b). This block used to assert that "deletions
    # never reach the serving side" and that the only way to retire a path was to
    # overwrite it with a file. That was true of one broken pipeline (the build's
    # `git clean public/` was failing silently, so a cached workspace kept
    # republishing the 2026-09-14 vintage), and it is false now: nine retired
    # properties - /tech/, /movies/, /anime/, /articles/, /sports/,
    # /entertainment/, /money/, /home/, /series/ - were once published pages and
    # all answer 404 today, because the purge removes them and nothing puts them
    # back. Deletion is the mechanism; a file is not. See the module docstring.
    tomb = 0

    # Manifest of the purge, for scripts/validate-http.js to check against the
    # artifact and against render.yaml. Written outside public/ on purpose: it is
    # build evidence, not a served resource.
    reports = ROOT / "reports"
    reports.mkdir(parents=True, exist_ok=True)
    manifest = {
        "generatedBy": "scripts/purge-stale-publish.py",
        "renderYamlRules": len(RULE_RE.findall(RENDER_YAML.read_text(encoding="utf-8"))),
        "segments": sorted(bare),
        "skippedLiveSegments": skipped,
        "removedCount": len(removed),
        "removed": sorted(removed),
        "stubsWritten": 0,
    }
    (reports / "legacy-purge-manifest.json").write_text(
        json.dumps(manifest, indent=1) + "\n", encoding="utf-8")

    print(f"purge-stale-publish: purged {purged} stale dirs ({len(removed)} paths), "
          f"skipped {skipped} live segments, wrote 0 stubs "
          f"(render.yaml rules are authoritative), removed {stale_rec} stale _recovered dirs, "
          f"wrote {tomb} _recovered tombstones")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
