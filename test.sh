#!/usr/bin/env bash
# Runs every test: content validation (Python) and the game's logic (Node).
set -e
cd "$(dirname "$0")"
python3 -m unittest discover -s tests -q
node --test tests/*.test.js
