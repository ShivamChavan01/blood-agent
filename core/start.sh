#!/bin/sh
# Starts the core and opens the screen in your browser: sh core/start.sh [PROJECT FOLDER]
# Uses the claude and codex you are signed in to. Chats are kept in ~/.blood-core, apart from any other app.
# Run sh core/tools/setup.sh once first. It builds the core and gets the web screen.
set -eu
project=$(cd "${1:-.}" && pwd)
cd "$(dirname "$0")"
port=${PORT:-4890}
data=${DATA:-$HOME/.blood-core}
for need in try/core.out try/client/index.html; do
  [ -e "$need" ] || { echo "Missing core/$need. Run sh core/tools/setup.sh first."; exit 1; }
done
if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null || ss -ltn 2>/dev/null | grep -q "127.0.0.1:$port "; then
  echo "Something is already using port $port. Stop it, or run: PORT=4891 sh core/start.sh"; exit 1
fi
# Tools installed with nvm and the like often aren't on the path yet.
for tool in claude codex agy; do
  command -v "$tool" >/dev/null && continue
  found=
  for dir in $(ls -d "$HOME"/.nvm/versions/node/*/bin 2>/dev/null | sort -rV) "$HOME/.local/bin" "$HOME/.bun/bin" /home/linuxbrew/.linuxbrew/bin /opt/homebrew/bin; do
    [ -x "$dir/$tool" ] && { found=$dir; break; }
  done
  if [ -n "$found" ]; then PATH="$PATH:$found"; else echo "Note: $tool wasn't found, so chats with it won't run."; fi
done
export PATH
mkdir -p "$data"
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
echo "Open (works once): $url"
echo "Press Ctrl-C to stop. Your chats are saved."
[ -n "${NO_OPEN:-}" ] || xdg-open "$url" >/dev/null 2>&1 || true
# A signal ends the first wait early, so wait again for the core to finish saving.
wait "$core" || wait "$core" || true
echo "Stopped."
