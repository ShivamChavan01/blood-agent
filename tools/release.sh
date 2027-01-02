#!/bin/sh
# Packs the built core and window into one download: sh tools/release.sh [OUTPUT FOLDER]
# Needs core/try/core.out (core/tools/build-portable.sh) and window/try (window/tools/build.sh).
# T3 Code's web screen isn't in it. A short page says how to get it.
set -eu
cd "$(dirname "$0")/.."
out=$(mkdir -p "${1:-.}" && cd "${1:-.}" && pwd); name=blood-agent-linux-x86_64
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
to=$tmp/$name
mkdir -p "$to/core/try/client" "$to/core/app" "$to/window/try" "$to/licenses"
cp core/start.sh "$to/core/"; cp core/try/core.out "$to/core/try/"; cp -r core/app/data "$to/core/app/"
cp window/start.sh "$to/window/"; cp window/try/window.out window/try/libwgpu_native.so "$to/window/try/"
cp window/licenses/* "$to/licenses/"; cp core/app/data/LICENSE "$to/licenses/t3code.txt"
echo '<!doctype html><title>Window only</title><p>This download only has the window. For the browser screen see github.com/ShivamChavan01/blood-agent' >"$to/core/try/client/index.html"
cat >"$to/start.sh" <<'X'
#!/bin/sh
# ./start.sh PROJECT_FOLDER            opens the window on a project
# ./start.sh --import [PROJECT_FOLDER] first copies over your T3 Code chats (they are only read)
exec sh "$(dirname "$0")/window/start.sh" "$@"
X
cat >"$to/README.txt" <<'X'
Chats with Claude Code, Codex and other coding agents in one window, written in Blood.

  ./start.sh /path/to/your/project

Needs Linux on x86_64, Ubuntu 24.04 or newer (or another system from about the same time), curl, Git, and Claude Code
or Codex installed and signed in. To take over your T3 Code chats first: ./start.sh --import /path/to/your/project

Chats are kept in ~/.blood-core. To remove everything, delete that folder and this one.
It's early software. New chats start with Full access, so the agent changes files and runs commands without asking
first. You can change that under the message box. Start with a project that is saved in Git.

Code and questions: https://github.com/ShivamChavan01/blood-agent
Independent project, not made or endorsed by the T3 Code team. Licences of the parts it uses are in licenses/.
X
chmod +x "$to/start.sh" "$to/core/try/core.out" "$to/window/try/window.out"
tar -C "$tmp" --owner=0 --group=0 --sort=name -czf "$out/$name.tar.gz" "$name"
cd "$out" && sha256sum "$name.tar.gz" >"$name.tar.gz.sha256" && ls -la "$name.tar.gz" && cat "$name.tar.gz.sha256"
