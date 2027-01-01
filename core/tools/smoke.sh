#!/bin/bash
# Run from core/ after building core.out. Use a disposable project and loopback AI services.
set -euo pipefail
client=${1:?pass the directory containing the pinned web client}
tmp=$(mktemp -d)
port=${SMOKE_PORT:-4960}
children=()
cleanup() {
  for pid in "${children[@]}"; do kill "$pid" 2>/dev/null || true; done
  wait || true
  if [[ ${KEEP_SMOKE:-0} == 1 ]]; then echo "Saved $tmp"; return; fi
  # An agent may still be writing its last files.
  for _ in 1 2 3 4 5; do rm -rf "$tmp" 2>/dev/null && break; sleep 1; done
}
trap cleanup EXIT
export HOME="$tmp/home" CODEX_HOME="$tmp/home/.codex" CLAUDE_CONFIG_DIR="$tmp/home/.claude"
mkdir -p "$CODEX_HOME" "$CLAUDE_CONFIG_DIR"
unset OPENAI_API_KEY CODEX_API_KEY ANTHROPIC_AUTH_TOKEN CLAUDE_CODE_OAUTH_TOKEN
export STANDIN_KEY=sk-lab ANTHROPIC_API_KEY=sk-lab ANTHROPIC_BASE_URL="http://127.0.0.1:$((port+1))"
export CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1
cat >"$CODEX_HOME/config.toml" <<CFG
model = "gpt-5.5"
model_provider = "standin"
check_for_update_on_startup = false
[analytics]
enabled = false
[model_providers.standin]
name = "standin"
base_url = "http://127.0.0.1:$((port+2))/v1"
wire_api = "responses"
env_key = "STANDIN_KEY"
CFG
git init -q -b master "$tmp/demo"
echo test >"$tmp/demo/README"
git -C "$tmp/demo" add README
git -C "$tmp/demo" -c user.name=Test -c user.email=test@example.com commit -qm initial
DUMP="$tmp/claude.jsonl" node tools/fake-ai.mjs "$((port+1))" & children+=($!)
DUMP="$tmp/codex.jsonl" node tools/fake-openai.mjs "$((port+2))" & children+=($!)
# One stand-in plays every agent that speaks the shared language.
mkdir "$tmp/bin"
for agent in antigravity:agy:1.6.3 cursor:cursor-agent:2026.05.09-abc opencode:opencode:1.19.6 githubCopilot:copilot:1.0.114; do
  IFS=: read -r driver program version <<<"$agent"
  kind=$driver; [[ $kind == githubCopilot ]] && kind=copilot
  cat >"$tmp/bin/$program" <<STANDIN
#!/bin/sh
[ "\$1" = --version ] && { echo $version; exit; }
DUMP="$tmp/$driver.jsonl" exec node "$PWD/tools/fake-acp.mjs" --agent $kind "\$@"
STANDIN
done
cp hosts/fixtures/fake-gh "$tmp/bin/gh"
chmod +x "$tmp"/bin/*
export PATH="$tmp/bin:$PATH"
export STANDIN_MCP="$PWD/tools/standin-mcp.mjs"
./core.out --port "$port" --client "$client" --cwd "$tmp/demo" --data "$tmp/data" >"$tmp/server" 2>&1 &
server=$!
children+=("$server")
for i in {1..100}; do
  if grep -q 'token=' "$tmp/server"; then break; fi
  sleep .1
done
for pid in "${children[@]}"; do kill -0 "$pid"; done
url="http://127.0.0.1:$port"
token=$(sed -n 's/.*token=//p' "$tmp/server")
curl -fsS -c "$tmp/cookies" -H "Origin: $url" -H 'Content-Type: application/json' \
  -d "{\"credential\":\"$token\"}" "$url/api/auth/browser-session" >/dev/null
PROBE_COOKIE=$(awk '/^#HttpOnly_|^[^#]/ && NF==7 { print $6 "=" $7 }' "$tmp/cookies" | paste -sd ';')
export PROBE_COOKIE
test -n "$PROBE_COOKIE"
if [[ ${STOP_AFTER:-0} == 1 ]]; then
  # Used by stop.sh: both agents are in the middle of a long answer when the core is told to stop.
  for driver in claudeAgent codex; do
    PROBE_DRIVER=$driver timeout 45 node tools/probe.mjs "$url" - "$tmp/demo" busy >"$tmp/busy-$driver" &
    children+=($!)
  done
  for _ in {1..200}; do [[ $(cat "$tmp"/busy-* | grep -c '^busy') == 2 ]] && break; sleep .1; done
  cat "$tmp"/busy-*
  below() { for p in $(pgrep -P "$1"); do echo "$p"; below "$p"; done; }
  agents=$(below "$server" | tr '\n' ' ')
  test -n "$agents"
  began=$(date +%s%N)
  kill -"${STOP_SIGNAL:-TERM}" "$server"
  for _ in {1..150}; do kill -0 "$server" 2>/dev/null || break; sleep .1; done
  kill -0 "$server" 2>/dev/null && { echo "still running after 15 s"; kill -KILL "$server"; exit 1; }
  code=0; wait "$server" || code=$?
  echo "stop with ${STOP_SIGNAL:-TERM}: code $code after $(( ($(date +%s%N) - began) / 1000000 )) ms, agents were: $agents"
  test "$code" == 0
  sleep .5
  for pid in $agents; do kill -0 "$pid" 2>/dev/null && { echo "left behind: $(ps -o pid,args -p "$pid" | tail -1)"; exit 1; }; done
  python3 - "$tmp/data/core.db" <<'PY'
import sqlite3, sys
db = sqlite3.connect(sys.argv[1])
print("again: database", db.execute("pragma integrity_check").fetchone()[0])
PY
  ./core.out --port "$port" --client "$client" --cwd "$tmp/demo" --data "$tmp/data" >"$tmp/server2" 2>&1 & children+=($!)
  sleep 1
  PROBE_DRIVER=claudeAgent timeout 20 node tools/probe.mjs "$url" - "$tmp/demo" chats
  exit 0
fi
for driver in ${DRIVERS:-claudeAgent codex}; do
  export PROBE_DRIVER=$driver
  dump=$tmp/$driver.jsonl
  if [[ $driver == claudeAgent ]]; then dump=$tmp/claude.jsonl; fi
  for scenario in ${SCENARIOS:-follow queue tool approve deny stop worktree ask rollback image memory switch mcp}; do
    echo "== $driver $scenario"
    if [[ $scenario == many-follow ]]; then # used by sleep.sh
      pids=()
      for _ in $(seq "${CHATS:-3}"); do node tools/probe.mjs "$url" - "$tmp/demo" follow & pids+=($!); done
      wait "${pids[@]}"; continue
    fi
    rm -f "$tmp/demo/made.txt"
    before=$(stat -c %s "$dump" 2>/dev/null || echo 0)
    timeout 60 node tools/probe.mjs "$url" - "$tmp/demo" "$scenario" "$tmp/$driver-$scenario.jsonl"
    if [[ $scenario == projects || $scenario == git || $scenario == files || $scenario == term || $scenario == pair || $scenario == pages || $scenario == tasks || $scenario == upkeep ]]; then continue; fi
    test "$(stat -c %s "$dump")" -gt "$before"
    if [[ $scenario == mcp ]]; then
      if [[ $driver == claudeAgent ]]; then grep -R -q "mcp__standin__ping" "$CLAUDE_CONFIG_DIR/projects"; else grep -R -q "mcp__standin" "$CODEX_HOME/sessions"; fi
    fi
    case "$scenario" in
      tool|approve) grep -qx made "$tmp/demo/made.txt" ;;
      deny) test ! -e "$tmp/demo/made.txt" ;;
      worktree)
        test ! -e "$tmp/demo/made.txt"
        id=$(node -e 'const l=require("fs").readFileSync(process.argv[1],"utf8").trim().split("\n").map(JSON.parse);console.log(l.find(x=>x.data.tag==="orchestration.launchThread").data.payload.threadId)' "$tmp/$driver-$scenario.jsonl")
        grep -qx made "$tmp/data/worktrees/$id/made.txt"
        ;;
    esac
  done
done
grep -E 'VmRSS|VmHWM' "/proc/$server/status"
