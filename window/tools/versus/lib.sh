# Whole app against whole app: stock = T3 Code's server and web screen, ours = Blood core and window.
# . lib.sh stock|ours    Each side has a folder with its own chats, made by the same script.
who=$1; B=$HOME/vs; W=$B/$who; export DISPLAY=:7 PATH="$HOME/node26/bin:$PATH"; mkdir -p $W; cd $W
V=$HOME/t3night/home/runtime/versions/0.1.19-nightly.20261228.6924; PORT=4970; AI=4971; U=http://127.0.0.1:$PORT
ms() { awk '{print int($1*1000)}' /proc/uptime; }
serve() { # serve DATA
  rm -f log; local e="PATH=$PATH HOME=$W/user ANTHROPIC_BASE_URL=http://127.0.0.1:$AI ANTHROPIC_API_KEY=sk-lab CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1"; t0=$(ms)
  if [ $who = stock ]; then env -i $e T3CODE_HOME=$1 T3CODE_TELEMETRY_ENABLED=false DO_NOT_TRACK=1 setsid "$V/t3" serve --port $PORT --host 127.0.0.1 $W/demo > log 2>&1 &
  else env -i $e setsid $HOME/win1/core/core.out --port $PORT --client $V/client --data $1 --cwd $W/demo --templates $HOME/win1/core/app/data > log 2>&1 & fi
  SP=$!; for i in $(seq 1500); do grep -q 'token=' log && break; sleep .02; done; READY=$(( $(ms) - t0 )); TOKEN=$(sed -n 's/.*token=\([A-Za-z0-9_-]*\).*/\1/p' log | head -1)
  COOKIE=$(node ~/win1/many.mjs $U "$TOKEN" signin); export COOKIE; }
halt() { kill $SP 2>/dev/null; for i in $(seq 80); do kill -0 $SP 2>/dev/null || break; sleep .1; done; kill -9 $SP 2>/dev/null; }
tree() { echo $1; for k in $(pgrep -P $1); do tree $k; done; }
server() { echo $SP; pgrep -P $SP | while read -r c; do case $(tr '\0' ' ' < /proc/$c/cmdline 2>/dev/null) in *process-launcher*|*resource-monitor*) tree $c;; esac; done; }
pss() { t=0; for p in "$@"; do m=$(awk '/^Pss:/{print $2}' /proc/$p/smaps_rollup 2>/dev/null); t=$((t+${m:-0})); done; echo $((t/1024)); }
cpu() { t=0; for p in "$@"; do set -- $(sed 's/.*) //' /proc/$p/stat 2>/dev/null); shift 11 2>/dev/null; t=$((t+${1:-0}+${2:-0})); done; echo $((t*10)); }
