#!/bin/sh
# Starts the core and opens our own window: sh window/start.sh [PROJECT FOLDER]
# sh window/start.sh --import first takes over your T3 Code chats. They are only read.
# Uses the claude and codex you are signed in to. Chats are the same ones core/start.sh shows, in ~/.blood-core.
# Closing the window stops everything.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
[ -x "$here/try/window.out" ] || { echo "Missing window/try/window.out. See window/tools/build.sh."; exit 1; }
LD_LIBRARY_PATH="$here/try${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
export LD_LIBRARY_PATH
command -v curl >/dev/null || { echo "Install curl first."; exit 1; }
missing=$(ldd "$here/try/window.out" 2>/dev/null | awk '/not found/{print $1}' | sort -u | tr '\n' ' ')
if [ -n "$missing" ]; then
  echo "This computer is missing: $missing"
  echo "On Ubuntu, Mint or Debian run: sudo apt install libwayland-client0 libxkbcommon0 libxcb1 libxcb-randr0 libharfbuzz0b libfontconfig1 libfreetype6"
  exit 1
fi
WINDOW=$here/try/window.out exec sh "$here/../core/start.sh" "$@"
