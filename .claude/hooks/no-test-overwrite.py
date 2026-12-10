#!/usr/bin/env python3
"""Claude Code hook (PreToolUse, Write): never write a whole new file over an existing test file (owner, December 2026).

A session once created a "new" test whose name another session's test file already had, and replaced it. Writing over
an existing file under tests/ is refused here with the reason; edit it with Edit, or pick a new name. tools/check_tests.sh
catches the same thing in ./test.sh and CI for anything that gets past this.
"""
import json, os, sys

try:
    call = json.load(sys.stdin)
except Exception:
    sys.exit(0)
path = (call.get("tool_input") or {}).get("file_path") or ""
root = os.environ.get("CLAUDE_PROJECT_DIR") or call.get("cwd") or os.getcwd()
rel = os.path.relpath(os.path.abspath(path), os.path.abspath(root)) if path else ""
if rel.startswith("tests" + os.sep) and os.path.isfile(path):
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": "PreToolUse",
        "permissionDecision": "deny",
        "permissionDecisionReason": f"{rel} already exists and may be another session's test. Change it with Edit, "
                                    "or write your new tests to a file with a new name.",
    }}))
sys.exit(0)
