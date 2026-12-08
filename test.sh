#!/usr/bin/env bash
# Runs the fast tests: content validation (Python), the game's logic (Vitest) and the type check.
# The browser tests and simulated drives need a build first: bash build.sh, then node tests/browser/run.js
set -e
cd "$(dirname "$0")"
[ -d node_modules ] || npm ci
python3 -m unittest discover -s tests -q
npx --no-install vitest run
npx --no-install tsc --noEmit
