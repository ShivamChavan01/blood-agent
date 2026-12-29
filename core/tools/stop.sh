#!/bin/bash
# Run from core/ after building core.out: bash tools/stop.sh CLIENT_DIR
# Stops the core while Claude and Codex are both answering. It must end quickly with nothing left running,
# and the chats must be there when it starts again.
set -uo pipefail
client=${1:?pass the directory containing the pinned web client}
one() {
  out=$(SMOKE_PORT=$2 STOP_SIGNAL=$1 STOP_AFTER=1 bash tools/smoke.sh "$client" 2>&1); code=$?
  if [[ $code == 0 ]]; then grep -E '^(stop|again)' <<<"$out"; else printf 'FAILED %s\n%s\n' "$1" "$out"; fi
  return $code
}
one TERM 4980 & one INT 4990 & one HUP 5000 &
fails=0
for _ in 1 2 3; do wait -n || fails=1; done
exit $fails
