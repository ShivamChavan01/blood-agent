#!/bin/sh
# Compiles, checks, tests, builds and measures, and puts everything in report.txt.
# Run it from this folder: sh check.sh
cd "$(dirname "$0")" || exit 1
BLOOD_JOBS=${BLOOD_JOBS:-2}; export BLOOD_JOBS
report=report.txt
: > "$report"
failed=""
step() {
  name=$1; shift
  echo "== $name: $*" >> "$report"
  printf '%s... ' "$name"
  if "$@" >> "$report" 2>&1; then echo ok; echo "== $name: ok" >> "$report"
  else code=$?; echo "failed"; echo "== $name: failed with $code" >> "$report"; failed="$failed $name"; return 1; fi
}
{ uname -srm; free -m 2>/dev/null; git --version; clang --version 2>/dev/null | head -1; } >> "$report" 2>&1
step version blood --version || { echo "Blood isn't installed or isn't on your PATH."; exit 1; }
if step check blood check; then
  step lint blood lint
  step test blood test
  if step build blood build blood_agent.main -o blood-agent; then step speed python3 tools/bench.py ./blood-agent; fi
fi
if [ -z "$failed" ]; then echo "All good. Results are in $PWD/$report"; else echo "Failed:$failed. Paste $PWD/$report back."; exit 1; fi
