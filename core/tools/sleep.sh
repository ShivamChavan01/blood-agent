#!/bin/bash
# Run from core/: bash tools/sleep.sh CLIENT_DIR [CHATS]
# Memory of idle Claudes awake and asleep, and how long the next message takes after waking. About 80 s.
set -uo pipefail
client=$1 chats=${2:-3} log=$(mktemp)
memory() { # of every claude below the core
  core=$(pgrep -f "core.out --port 4995 " | head -1)
  for p in $(pgrep -P "$core"); do awk -v p="$p" '/^Pss:/{a=$2} /^SwapPss:/{s=$2} END{printf "claude %d: %d MB in memory, %d MB in swap\n", p, a/1024, s/1024}' "/proc/$p/smaps_rollup"; done
}
GAP=70000 DRIVERS=claudeAgent SCENARIOS=many-follow CHATS=$chats SMOKE_PORT=4995 bash tools/smoke.sh "$client" >"$log" 2>&1 & run=$!
sleep 9; echo "awake, idle:"; memory
sleep 58; echo "after a minute idle:"; memory
wait $run; code=$?
grep -E "turn ended|TIMED|Unexpected" "$log"; [[ $code == 0 ]] || cat "$log"
rm -f "$log"; exit $code
