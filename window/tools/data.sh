#!/bin/bash
# Makes the test chats of this LANE, with the core and the stand-in model.
. ~/win${LANE:-}/up.sh; rm -rf data user demo; mkdir -p user
git init -q -b master demo; echo hi > demo/README.md; git -C demo add -A; git -C demo -c user.name=t -c user.email=t@example.com commit -qm one
RICH_MS=1 node fake-ai.mjs $AI >/dev/null 2>&1 & ai=$!; U=http://127.0.0.1:$PORT
run() { core $W/data; COOKIE=$(node many.mjs $U "$(echo $URL | sed 's/.*token=//')" signin); export COOKIE; }
stop() { pkill -f "core.out --port $PORT"; while pgrep -f "core.out --port $PORT" >/dev/null; do sleep .1; done; }
s=$(date +%s)
for b in 1 2 3 4; do run; p=(); for k in 1 2 3 4 5 6; do node fill.mjs $U $W/demo "Task $b.$k tidy up the settings" 4 & p+=($!); done; wait "${p[@]}"; stop; done
run; node fill.mjs $U $W/demo "Second long chat" 40; node fill.mjs $U $W/demo "Long chat about the cache" ${LONG:-120}; stop
kill $ai; echo "took $(($(date +%s)-s)) s"; du -sh data
