#!/usr/bin/env bash
# An existing test can't be silently replaced (owner, December 2026). A session once wrote a new test file over
# another session's test file of the same name; this check stops that from slipping through again.
#
# Fails when, compared with where this branch left main (or with the last commit, on main itself), a file under tests/
# was deleted, or was rewritten so that at least half of it is new (git's rewrite detection, -B50%), unless a commit
# message on the branch names it on its own line:
#     Test-rewrite: tests/unit/voice.test.ts
#     Test-delete: tests/unit/old.test.ts
# Uncommitted changes count too, so it catches the mistake before a commit. Adding new test files, and editing
# existing ones in the ordinary way, is never affected.
set -euo pipefail
cd "$(dirname "$0")/.."
git rev-parse --git-dir >/dev/null 2>&1 || { echo "check_tests: not a git checkout, skipped"; exit 0; }

base=""
if git rev-parse -q --verify origin/main >/dev/null; then
  base=$(git merge-base origin/main HEAD 2>/dev/null || true)
fi
if [ -z "$base" ] || [ "$base" = "$(git rev-parse HEAD)" ]; then
  base=$(git rev-parse -q --verify HEAD~1 || true)   # on main itself: just the last commit
fi
[ -n "$base" ] || { echo "check_tests: no earlier commit to compare with, skipped"; exit 0; }

allowed=$(git log --format=%B "$base..HEAD" | sed -n 's/^Test-\(rewrite\|delete\): *//p' | tr -d '\r')
bad=0
# The working tree against the base: committed and uncommitted changes together.
while IFS=$'\t' read -r status path; do
  [ -n "${path:-}" ] || continue
  case "$status" in
    D) what="deleted" ;;
    M0[5-9][0-9]|M100) what="rewritten ($((10#${status#M}))% new)" ;;
    *) continue ;;
  esac
  if grep -qxF "$path" <<<"$allowed"; then continue; fi
  echo "check_tests: $path was $what. If that's intended, say so in the commit message: Test-${what%% *}: $path" | sed 's/Test-rewritten/Test-rewrite/; s/Test-deleted/Test-delete/' >&2
  bad=1
done < <(git diff -B50%/50% --no-renames --name-status "$base" -- tests)
[ "$bad" = 0 ] && echo "check_tests: no existing test was replaced or deleted"
exit "$bad"
