#!/usr/bin/env bash
# Browser tests for BRYME Word Games. These are NOT part of `npm test` because
# they need a running server and a Playwright browser; run them after a build.
#
#   npm run build && bash scripts/play-tests/run.sh
#
set -euo pipefail
cd "$(dirname "$0")/../.."
PORT=8899
( cd public && python3 -m http.server "$PORT" >/dev/null 2>&1 ) &
SRV=$!
trap 'kill $SRV 2>/dev/null || true' EXIT
sleep 2
python3 scripts/play-tests/gameplay.py
python3 scripts/play-tests/mobile.py
