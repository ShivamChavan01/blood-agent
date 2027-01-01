#!/bin/sh
# Starts the core and opens our own window: sh window/start.sh [PROJECT FOLDER]
# Uses the claude and codex you are signed in to. Chats are the same ones core/start.sh shows, in ~/.blood-core.
# Closing the window stops everything.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
[ -x "$here/try/window.out" ] || { echo "Missing window/try/window.out. See window/tools/build.sh."; exit 1; }
LD_LIBRARY_PATH="$here/try${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
export LD_LIBRARY_PATH
WINDOW=$here/try/window.out exec sh "$here/../core/start.sh" "${1:-.}"
