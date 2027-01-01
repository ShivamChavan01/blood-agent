#!/bin/bash
# scene.sh SCENE.sh OUT: runs a scene on the test machine and brings its pictures back to the folder OUT.
# A scene is a few lines like:  go; click 760 800; say "hello"; shot 1typed; bye
set -e
S=$(cd "$(dirname "$0")" && pwd); L=${LANE:-}; w=win$L
instabox cp "$S/up.sh" t3code:$w/up.sh >/dev/null; instabox cp "$1" t3code:$w/scene.sh >/dev/null
instabox exec t3code --timeout 90 -- bash -c "LANE=$L; export LANE; . ~/$w/up.sh; . ~/$w/scene.sh"
mkdir -p "$2"; instabox cp t3code:$w/shots.tar "$2/shots.tar" >/dev/null; tar -C "$2" -xf "$2/shots.tar"; rm "$2/shots.tar"; ls "$2"
