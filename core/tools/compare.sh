#!/bin/sh
# Runs the same work on stock T3 Code or on this core, each from an empty home, and prints time and memory.
# sh compare.sh stock|ours [MANY]     Needs ~/t3night (the pinned nightly) and a built core.out. One at a time.
set -u
which=$1; many=${2:-10}; here=$(cd "$(dirname "$0")/.." && pwd); W=$HOME/compare-$which; real=$HOME
V=$real/t3night/home/runtime/versions/0.1.19-nightly.20261228.6924
[ -f "$W/pids" ] && kill $(cat "$W/pids") 2>/dev/null
rm -rf "$W"; mkdir -p "$W/user" "$W/home" "$W/shot"
git init -q -b master "$W/demo"; echo hi > "$W/demo/README.md"; git -C "$W/demo" add -A; git -C "$W/demo" -c user.name=t -c user.email=t@example.com commit -qm one
node "$here/tools/fake-ai.mjs" 4899 > /dev/null 2>&1 & ai=$!
ms() { awk "{print int(\$1*1000)}" /proc/uptime; }   # the wall clock of a virtual machine can jump
t0=$(ms)
if [ "$which" = stock ]; then
  ln -s "$real/t3night/home/runtime" "$W/home/runtime"
  env -i PATH="$PATH" HOME="$W/user" T3CODE_HOME="$W/home" T3CODE_TELEMETRY_ENABLED=false DO_NOT_TRACK=1 ANTHROPIC_BASE_URL=http://127.0.0.1:4899 ANTHROPIC_API_KEY=sk-lab CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 "$V/t3" serve --port 4898 --host 127.0.0.1 "$W/demo" > "$W/log" 2>&1 &
else
  env -i PATH="$PATH" HOME="$W/user" ANTHROPIC_BASE_URL=http://127.0.0.1:4899 ANTHROPIC_API_KEY=sk-lab CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 "$here/core.out" --port 4898 --client "$V/client" --data "$W/home" --cwd "$W/demo" > "$W/log" 2>&1 &
fi
P=$!; echo "$P $ai" > "$W/pids"
# The server and its own helpers, without the agents and Git processes it starts.
server() { echo "$P"; pgrep -P "$P" | while read -r c; do case $(tr '\0' ' ' < "/proc/$c/cmdline" 2>/dev/null) in *process-launcher*|*resource-monitor*) echo "$c"; pgrep -P "$c" | while read -r d; do case $(tr '\0' ' ' < "/proc/$d/cmdline" 2>/dev/null) in *resource-monitor*) echo "$d";; esac; done;; esac; done; }
memory() { label=$1; r=0; p=0; s=0; for x in $(server); do set -- $(awk '/^Rss:/{r=$2}/^Pss:/{p=$2}/^Swap:/{s=$2}END{print r+0,p+0,s+0}' "/proc/$x/smaps_rollup"); r=$((r+$1)); p=$((p+$2)); s=$((s+$3)); done; echo "MEMORY $label: rss $((r/1024)) MB, pss $((p/1024)) MB, swap $((s/1024)) MB, processes $(server | wc -l)"; }
cpu() { t=0; for x in $(server); do set -- $(sed 's/.*) //' "/proc/$x/stat"); shift 11; t=$((t+$1+$2)); done; echo $((t*10)); }
token() { sed -n 's/.*token=\([A-Za-z0-9_-]*\).*/\1/p' "$W/log" | head -1; }
i=0; while [ -z "$(token)" ] && [ $i -lt 600 ]; do sleep 0.02; i=$((i+1)); done
echo "START ready after $(( $(ms) - t0 )) ms"
sleep 6; memory "nothing open"
COOKIE=$(node "$here/tools/many.mjs" http://127.0.0.1:4898 "$(token)" signin); export COOKIE
echo '[{"wait":4000},{"text":200},{"wait":'"${SCREEN_MS:-45000}"'},{"shot":"end"}]' > "$W/steps.json"
node "$here/tools/screen.mjs" http://127.0.0.1:4898/ "$W/shot" "$W/steps.json" > "$W/screen.log" 2>&1 & S=$!
sleep 7; memory "screen open"
c0=$(cpu); node "$here/tools/many.mjs" http://127.0.0.1:4898 "$W/demo" "$many"; c1=$(cpu)
echo "CPU of the server for all of it: $((c1-c0)) ms"; memory "after the chats, screen open"
sleep 8; c2=$(cpu); sleep 5; c3=$(cpu); memory "a moment later"; echo "CPU idle with the screen open: $((c3-c2)) ms in 5 s"
kill $S 2>/dev/null; pkill -f "$W/shot/profile"; kill $P $ai 2>/dev/null; sleep 1; rm -f "$W/pids"
