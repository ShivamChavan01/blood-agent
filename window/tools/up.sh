# Source it on the test machine: a hidden display, the stand-in model and the core with a fresh copy of the test
# chats. LANE=1..9 keeps people who work side by side apart: each has a folder, a display and ports of their own.
N=${LANE:-0}; [ "$N" = 0 ] && { W=$HOME/win; PORT=4970; } || { W=$HOME/win$N; PORT=$((5100 + N * 100)); }
export PATH="$HOME/node26/bin:$PATH" DISPLAY=:$((7 + N)); AI=$((PORT + 1)); C=$W/core; CL=$(echo $HOME/t3night/home/runtime/versions/*/client); cd $W
own() { pgrep -f "^$W/window.out 127.0.0.1:$PORT"; }
core() { # core DATA: starts it and waits for its link
  local p="$PATH"; [ -x "$W/bin/gh" ] && p="$W/bin:$p"
  git -C "$W/demo" remote get-url origin >/dev/null 2>&1 || git -C "$W/demo" remote add origin https://github.com/acme/app.git 2>/dev/null || true
  (setsid env -i PATH="$p" HOME="$W/user" FAKE_GH_LOG="${FAKE_GH_LOG:-$W/gh.log}" FAKE_GH_STATE="${FAKE_GH_STATE:-$W/gh-state.json}" FAKE_GH_MODE="${FAKE_GH_MODE:-ok}" ANTHROPIC_BASE_URL=http://127.0.0.1:$AI ANTHROPIC_API_KEY=sk-lab CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 $C/core.out --port $PORT --client $CL --data $1 --cwd $W/demo --templates $C/app/data > $W/log 2>&1 &)
  for i in $(seq 100); do grep -q token= log && break; sleep .05; done; URL=$(grep -o 'http.*token=.*' log); }
up() { # starts everything that isn't running
  pgrep -f "Xvfb $DISPLAY " >/dev/null || { (setsid Xvfb $DISPLAY -screen 0 1440x900x24 >/dev/null 2>&1 &); sleep 1; (setsid openbox --sm-disable >/dev/null 2>&1 &); sleep .5; }
  pkill -f "core.out --port $PORT" && sleep 2.5; pkill -f "fake-ai.mjs $AI"; rm -rf run; cp -r data run
  (RICH_MS=${RICH_MS:-8} setsid node fake-ai.mjs $AI >/dev/null 2>&1 &)
  core $W/run; }
down() { pkill -f "core.out --port $PORT"; pkill -f "fake-ai.mjs $AI"; }
tree() { echo $1; for k in $(pgrep -P $1); do tree $k; done; }
mem() { t=0; for p in $(tree $1); do m=$(awk '/^Pss:/{print $2}' /proc/$p/smaps_rollup 2>/dev/null); t=$((t+${m:-0})); done; echo $((t/1024)); }
cpu() { t=0; for p in $(tree $1); do set -- $(sed 's/.*) //' /proc/$p/stat 2>/dev/null); shift 11 2>/dev/null; t=$((t+${1:-0}+${2:-0})); done; echo $((t*10)); }
# For scenes: go [CHAT TITLE] opens the window, shot NAME takes a picture, bye shows its log and closes everything.
go() { up; T=$(echo $URL | sed 's/.*token=//'); CK=$(node many.mjs http://127.0.0.1:$PORT "$T" signin); rm -rf shots; mkdir -p shots
  (WINDOW_COOKIE="$CK" setsid $W/window.out 127.0.0.1:$PORT "${1:-Long chat about the cache}" > w.log 2>&1 &); sleep 1.5; xdotool mousemove 720 500; }
shot() { sleep ${2:-.35}; scrot -o shots/$1.png; }
click() { xdotool mousemove $1 $2; sleep .05; xdotool click ${3:-1}; }
say() { xdotool type --delay 8 "$1"; }
key() { xdotool key --delay 20 "$@"; }
bye() { p=$(own); echo "window: ${p:-IT IS GONE} $([ -n "$p" ] && echo "$(mem $p) MB")"; head -c 1500 w.log; kill $p 2>/dev/null; down; tar -C shots -cf shots.tar .; }
