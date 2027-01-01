# m.sh t3|ours NAME: every measurement of one screen, same steps, same places watched
export RICH_MS=50; . ~/win/up.sh; up; S=$1; N=$2; ID=$(sed -n 's/^Long chat.* //p' data.log)
if [ $S = t3 ]; then
  rm -rf chrome; G="google-chrome --no-first-run --no-default-browser-check --disable-default-apps --disable-extensions --disable-component-extensions-with-background-pages --user-data-dir=$W/chrome --window-size=1440,900 --window-position=0,0 --remote-debugging-port=4973"
  $G --app="$URL" >/dev/null 2>&1 & P=$!; sleep 6; xdotool mousemove 130 166 click 1; sleep 3
  AT=$(curl -s http://127.0.0.1:4973/json | grep -o "http://127.0.0.1:4970/[^\"]*$ID" | head -1); echo "address $AT"; [ -n "$AT" ] || { curl -s http://127.0.0.1:4973/json | grep url; scrot -o $N-1.png; kill $P; down; exit 1; }; kill $P; wait $P 2>/dev/null; sleep 1
  start() { $G --app="$AT" >/dev/null 2>&1 & P=$!; }
  BOX="750 790"; TYPE="380 740 640 70"; LONG="130 166"; SECOND="130 249"
else
  T=$(echo $URL | sed 's/.*token=//'); CK=$(node many.mjs http://127.0.0.1:4970 "$T" signin)
  start() { WINDOW_COOKIE="$CK" $W/window.out 127.0.0.1:4970 "Long chat about the cache" > w.log 2>&1 & P=$!; }
  export TICKS=5; BOX="750 810"; TYPE="482 796 640 30"; LONG="130 140"; SECOND="130 173"
fi
SEE="270 80 870 620"
date +%T; for i in 1 2 3; do ./eye settle $SEE 1500 > e.log & E=$!; start; wait $E; echo "open $(cat e.log)"; [ $i = 3 ] || { kill $P; wait $P 2>/dev/null; sleep .7; }; done
sleep 2; scrot -o $N-1.png
gfx() { t=0; for p in $(tree $P); do if grep -qa -- "--type=gpu-process" /proc/$p/cmdline 2>/dev/null; then L=/proc/$p/stat; else L=$(grep -l llvmpipe /proc/$p/task/*/comm 2>/dev/null | sed 's/comm$/stat/'); fi; for f in $L; do set -- $(sed 's/.*) //' $f 2>/dev/null); shift 11 2>/dev/null; t=$((t+${1:-0}+${2:-0})); done; done; echo $((t*10)); }
page() { for p in $(tree $P); do grep -qa -- "--type=renderer" /proc/$p/cmdline 2>/dev/null && awk '/^Pss:/{print int($2/1024)}' /proc/$p/smaps_rollup; done | sort -n | tail -1; }
date +%T; echo "memory open $(mem $P) page $(page)"
a=$(cpu $P); ga=$(gfx); sleep 8; b=$(cpu $P); gb=$(gfx); echo "cpu idle8 $((b-a)) ms, of it graphics $((gb-ga))"
for i in 1 2 3; do echo "switch $(./eye settle $SEE 700 $SECOND)"; sleep .5; echo "switch-back $(./eye settle $SEE 700 $LONG)"; sleep .5; done
xdotool mousemove $BOX click 1; sleep .6; a=$(cpu $P); ga=$(gfx); ./eye type $TYPE 60; b=$(cpu $P); gb=$(gfx); echo "cpu type60 $((b-a)) ms, of it graphics $((gb-ga))"; scrot -o $N-2.png
xdotool key ctrl+a BackSpace; sleep .3
a=$(cpu $P); ga=$(gfx); ./eye scroll $SEE 5000 1; b=$(cpu $P); gb=$(gfx); echo "cpu scroll5 $((b-a)) ms, of it graphics $((gb-ga))"; scrot -o $N-3.png; sleep .5
xdotool mousemove 750 400; ./eye scroll $SEE 6000 0 >/dev/null; sleep .5
xdotool mousemove $BOX click 1; sleep .4; xdotool type "[[rich]] 7 go"; sleep .5; a=$(cpu $P); ga=$(gfx); xdotool key Return; sleep 6; scrot -o $N-4.png; sleep 6; b=$(cpu $P); gb=$(gfx); echo "cpu reply12 $((b-a)) ms, of it graphics $((gb-ga))"; scrot -o $N-5.png
echo "memory after $(mem $P) page $(page)"; kill $P; sleep .7; down
