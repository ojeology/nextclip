#!/usr/bin/env bash
# Browser tests for BRYME Word Games. These are NOT part of `npm test` because
# they need a running server and a Playwright browser; run them after a build.
#
#   npm run build && bash scripts/play-tests/run.sh
#
# experience.py IS included now. It proves the layer AROUND the rules - the
# sound gate, reduced motion, the definition card and the level lock - and it
# was written but never wired in, so the suite had been reporting green while
# that entire area went untested.
set -euo pipefail
cd "$(dirname "$0")/../.."
PORT=8899
( cd public && python3 -m http.server "$PORT" >/dev/null 2>&1 ) &
SRV=$!
trap 'kill $SRV 2>/dev/null || true' EXIT
sleep 2
export PLAY_BASE="http://127.0.0.1:$PORT"
python3 scripts/play-tests/gameplay.py
python3 scripts/play-tests/mobile.py
python3 scripts/play-tests/experience.py
python3 scripts/play-tests/campaign.py
# The rotation preference is a promise to the player: dismissible, and always
# reopenable. It is tested separately because it is about a persisted
# preference, not about solving a case.
python3 scripts/play-tests/rotation.py
# The deduction layer - openable cards, the suspect strip, the statement
# against evidence comparison, and portraits on the accusation. These were
# absent from the shipped build while every other test passed, because the
# screens existed and only the INTERACTIONS were missing.
python3 scripts/play-tests/deduction.py
# The wrong-accusation screen, the persisted two-minute cooldown and the ad
# slot. The cooldown clock is driven through a test seam, so nothing here waits
# real minutes - every timing assertion is exact.
python3 scripts/play-tests/wrongverdict.py
# ONE ROUTE, FOUR MODES, ONE ENTRANCE EACH.
#
# The page once had two entrances: the case engine mounted its own welcome,
# sound gate and lobby underneath the investigation hub, 2,649px below it. This
# suite is the guard against that returning, and against any later change to one
# mode quietly killing another.
PLAY_BASE="http://127.0.0.1:$PORT" node tests/phase7-entrances.js
# The interrogation gate's single rule: a completed round, at or above the mark,
# inside ten minutes, never spent on this interview.
PLAY_BASE="http://127.0.0.1:$PORT" node tests/phase6-gate.js
# The funnel is a promise about what gets measured. It is invisible in a build
# and looks identical to "nobody played" when it breaks, so it is checked here.
PLAY_BASE="http://127.0.0.1:$PORT" node tests/detective-funnel.js
# WHAT THE EYE CATCHES AND ASSERTIONS DO NOT.
# The landing shipped with the right h1, the right gate, working ads and no
# console errors - and looked broken: a 426px crawler paragraph under the hero,
# a 900px void where the fetch had not landed yet, a dark toast pill painted on
# an empty live region, and a 250px dead ad band. Every check here is one of
# those four, at the four widths the brief names.
PLAY_BASE="http://127.0.0.1:$PORT" node tests/detective-visual.js
# HOW THE GAME IS ACTUALLY PLAYED. No speech, no storage, a mid-case refresh and
# a case file that will not load are ordinary conditions, not edge cases - Safari
# private browsing and an ad blocker produce two of them between them.
PLAY_BASE="http://127.0.0.1:$PORT" node tests/detective-resilience.js
# THE ONE PATH WHERE A BUG COSTS THE WHOLE PRODUCT. Every scene leads here; if
# the accusation cannot close the case, none of the rest mattered.
PLAY_BASE="http://127.0.0.1:$PORT" node tests/detective-accusation.js
