#!/usr/bin/env bash
# Runs the fast tests: content validation (Python), the game's logic (Vitest), the type check, the seed check and the
# database tests (every migration on a throwaway local Postgres; skipped with a note if Postgres isn't installed,
# required in CI where GROO_DB_TESTS=required).
# The browser tests and simulated drives need a build first: bash build.sh, then node tests/browser/run.js
set -e
cd "$(dirname "$0")"
[ -d node_modules ] || npm ci
tools/check_tests.sh   # an existing test is never silently replaced or deleted
python3 -m unittest discover -s tests -q
npx --no-install vitest run
npx --no-install tsc --noEmit
python3 tools/export_seed.py --check
if ls /usr/lib/postgresql/*/bin/initdb >/dev/null 2>&1 || command -v initdb >/dev/null || [ -n "$PG_BIN" ]; then
  npx --no-install vitest run --config vitest.db.config.mjs
elif [ "$GROO_DB_TESTS" = "required" ]; then
  echo "Database tests are required but Postgres is not installed" >&2; exit 1
else
  echo "Skipping the database tests: Postgres server binaries not found (see docs/DATABASE.md)"
fi
