#!/bin/sh
# Starts the load-test API, waits until the scenario is ready, runs k6, stops the API.
# Needs a throwaway Postgres database whose name contains "loadtest" (see README.md).
set -e
cd "$(dirname "$0")"
rm -f .scenario.json
node server.mjs &
API=$!
trap 'kill $API 2>/dev/null' EXIT
for i in $(seq 1 60); do [ -f .scenario.json ] && break; sleep 1; done
[ -f .scenario.json ] || { echo "The load-test API didn't start."; exit 1; }
k6 run quiz-submit.js
