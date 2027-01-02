#!/bin/sh
# Starts the core and opens the screen in your browser: sh core/start.sh [PROJECT FOLDER]
# Uses the claude and codex you are signed in to. Chats are kept in ~/.blood-core, apart from any other app.
# Run sh core/tools/setup.sh once first. It builds the core and gets the web screen.
# sh core/start.sh --import [T3 CODE FOLDER] first takes over your T3 Code chats. They are only read.
set -eu
bring=
if [ "${1:-}" = --import ]; then
  shift
  if [ -d "${1:-}/userdata" ]; then bring=$(cd "$1" && pwd); shift; else bring=$HOME/.t3; fi
fi
project=$(cd "${1:-.}" && pwd)
cd "$(dirname "$0")"
port=${PORT:-4890}
data=${DATA:-$HOME/.blood-core}
for need in try/core.out try/client/index.html; do
  [ -e "$need" ] || { echo "Missing core/$need. Run sh core/tools/setup.sh first."; exit 1; }
done
if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null || ss -ltn 2>/dev/null | grep -q "127.0.0.1:$port "; then
  echo "Something is already using port $port. Stop it, or put PORT=4891 in front of the same command."; exit 1
fi
# Tools installed with nvm and the like often aren't on the path yet.
for tool in claude codex agy cursor-agent opencode copilot gh; do
  command -v "$tool" >/dev/null && continue
  found=
  for dir in $(ls -d "$HOME"/.nvm/versions/node/*/bin 2>/dev/null | sort -rV) "$HOME/.local/bin" "$HOME/.bun/bin" /home/linuxbrew/.linuxbrew/bin /opt/homebrew/bin; do
    [ -x "$dir/$tool" ] && { found=$dir; break; }
  done
  if [ -n "$found" ]; then PATH="$PATH:$found"; else case $tool in claude | codex) echo "Note: $tool wasn't found, so chats with it won't run." ;; esac; fi
done
export PATH
mkdir -p "$data"
[ -z "$bring" ] || ./try/core.out --import "$bring" --data "$data"
# Hands the memory of a big upload back to the system straight away.
export MALLOC_MMAP_THRESHOLD_=131072
log=$data/log.txt
./try/core.out --port "$port" --client try/client --templates app/data --data "$data" --cwd "$project" >"$log" 2>&1 &
core=$!
trap 'kill "$core" 2>/dev/null || true' INT TERM HUP
url=
for _ in $(seq 100); do
  url=$(grep -m1 '^http' "$log" 2>/dev/null) && break
  kill -0 "$core" 2>/dev/null || { cat "$log"; exit 1; }
  sleep .1
done
[ -n "$url" ] || { cat "$log"; kill "$core"; exit 1; }
# window/start.sh sets this to show its own window instead of the browser. Closing the window stops the core.
if [ -n "${WINDOW:-}" ]; then
  at=127.0.0.1:$port
  WINDOW_COOKIE=$(curl -sS -D - -o /dev/null -H 'content-type: application/json' -H "origin: http://$at" \
    --data-binary "{\"credential\":\"${url##*token=}\"}" "http://$at/api/auth/browser-session" |
    tr -d '\r' | sed -n 's/^[Ss]et-[Cc]ookie: \([^;]*\).*/\1/p' | paste -sd';')
  export WINDOW_COOKIE
  echo "The window is open. Close it to stop. Your chats are saved."
  code=0; "$WINDOW" "$at" || code=$?
  kill "$core" 2>/dev/null || true
  wait "$core" || true
  exit "$code"
fi
echo "Open (works once): $url"
echo "Press Ctrl-C to stop. Your chats are saved."
[ -n "${NO_OPEN:-}" ] || xdg-open "$url" >/dev/null 2>&1 || true
# A signal ends the first wait early, so wait again for the core to finish saving.
wait "$core" || wait "$core" || true
echo "Stopped."
