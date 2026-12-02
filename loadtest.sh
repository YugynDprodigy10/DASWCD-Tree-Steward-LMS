#!/bin/sh
# Runs the k6 load test from the test plan in Docker: 40 students submit the
# same quiz at once; passes when 95% of requests answer in under 500 ms.
set -e
cleanup() { docker compose --profile loadtest rm --stop --force loadtest-database >/dev/null 2>&1 || true; }
trap cleanup EXIT
docker compose --profile loadtest run --rm --build loadtest
