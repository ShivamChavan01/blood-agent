#!/bin/sh
# Copies this folder, with files not in Git yet, to the test machine and runs a command there.
# sh tools/remote.sh NAME 'blood test core/link'
# NAME is a folder of your own on the machine, so people working side by side don't clash.
set -eu
cd "$(dirname "$0")/.."
name=$1; shift
file=$(mktemp /tmp/core-sync-XXXXXX.tar.gz)
trap 'rm -f "$file"' EXIT
git ls-files -co --exclude-standard | while read -r f; do [ -e "$f" ] && printf '%s\n' "$f"; done | tar czf "$file" -T -
instabox cp "$file" "t3code:/data/home/sync-$name.tar.gz" >/dev/null
instabox exec t3code --timeout "${REMOTE_TIMEOUT:-110}" -- "export PATH=\"\$HOME/clang-bin:\$HOME/.blood/bin:\$HOME/node26/bin:\$PATH\" BLOOD_JOBS=\${BLOOD_JOBS:-2}
mkdir -p ~/work-$name && cd ~/work-$name && find . -mindepth 1 -maxdepth 1 ! -name .blood ! -name '*.out' ! -name data -exec rm -rf {} + && tar xzf ~/sync-$name.tar.gz && { [ ! -e ~/trim.sh ] || sh ~/trim.sh ~/work-$name/core 900; } && $*"
