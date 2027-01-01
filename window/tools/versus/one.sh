# one.sh stock|ours NAME: one whole run of one app, from starting the server to the last reply
. ~/vs/lib.sh $1; N=$2; E=$HOME/win/eye; O=$B/out/$N; mkdir -p $O; rm -rf run; cp -a gold run; ID=$(cat long.id)
(RICH_MS=50 setsid node ~/win1/fake-ai.mjs $AI >/dev/null 2>&1 &); serve $W/run; echo "ready $READY"
if [ $who = stock ]; then
  # A fresh profile that is signed in once, then closed. Every start after that is a normal start.
  rm -rf chrome; G="google-chrome --no-first-run --no-default-browser-check --disable-default-apps --disable-extensions --disable-component-extensions-with-background-pages --user-data-dir=$W/chrome --window-size=1440,900 --window-position=0,0 --remote-debugging-port=4973"
  $G --app="$U/" >/dev/null 2>&1 & P=$!; sleep 2; node ~/vs/cookie.mjs 4973 $U; sleep 4; EN=$(curl -s $U/.well-known/t3/environment | grep -o '"environmentId":"[^"]*' | cut -d'"' -f4); AT=$U/$EN/$ID; kill $P; wait $P 2>/dev/null; sleep 1
  start() { $G --app="$AT" >/dev/null 2>&1 & P=$!; }
  BOX="750 790"; TYPE="380 740 640 70"; LONG=${LONG:-"130 166"}; SECOND=${SECOND:-"130 249"}
else
  start() { WINDOW_COOKIE="$COOKIE" LD_LIBRARY_PATH=$HOME/win/pkg $HOME/win1/window.out 127.0.0.1:$PORT "Long chat about the cache" > w.log 2>&1 & P=$!; }
  export TICKS=5; BOX="750 810"; TYPE="482 796 640 30"; LONG="130 138"; SECOND="130 171"
fi
SEE="270 80 870 620"; xdotool mousemove 1200 500
for i in 1 2 3; do $E settle $SEE 1500 > e.log & e=$!; start; wait $e; echo "open $(cat e.log)"; [ $i = 3 ] || { kill $P; wait $P 2>/dev/null; sleep .7; }; done
sleep 3; scrot -o $O/1open.png; echo "memory-open screen $(pss $(tree $P)) server $(pss $(server))"
a=$(cpu $(tree $P)); c=$(cpu $(server)); sleep 6; echo "idle6 screen $(( $(cpu $(tree $P)) - a )) server $(( $(cpu $(server)) - c ))"
for i in 1 2 3; do echo "switch $($E settle $SEE 700 $SECOND)"; [ $i = 1 ] && scrot -o $O/2second.png; sleep .4; echo "switch-back $($E settle $SEE 700 $LONG)"; sleep .4; done
xdotool mousemove $BOX click 1; sleep .6; $E type $TYPE 60; xdotool key ctrl+a BackSpace; sleep .3
a=$(cpu $(tree $P)); $E scroll $SEE 4000 1; echo "scroll-cpu $(( $(cpu $(tree $P)) - a ))"; scrot -o $O/3scroll.png
xdotool mousemove 750 400; $E scroll $SEE 5000 0 >/dev/null; sleep .5
xdotool mousemove $BOX click 1; sleep .4; xdotool type "[[rich]] 7 go"; sleep .5; a=$(cpu $(tree $P)); c=$(cpu $(server)); xdotool key Return; sleep 11; scrot -o $O/4reply.png
echo "reply11 screen $(( $(cpu $(tree $P)) - a )) server $(( $(cpu $(server)) - c ))"; echo "memory-after screen $(pss $(tree $P)) server $(pss $(server))"
kill $P; wait $P 2>/dev/null; halt; pkill -f "fake-ai.mjs $AI"; rm -rf run
