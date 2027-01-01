. ~/vs/lib.sh $1; rm -rf gold user demo; mkdir -p user gold; [ $who = stock ] && ln -s $HOME/t3night/home/runtime gold/runtime
git init -q -b master demo; echo hi > demo/README.md; git -C demo add -A; git -C demo -c user.name=t -c user.email=t@example.com commit -qm one
RICH_MS=1 node ~/win1/fake-ai.mjs $AI >/dev/null 2>&1 & ai=$!; s=$(ms); serve $W/gold; F=~/vs/fill.mjs; node $F $U $W/demo project 0
for b in 1 2 3 4; do p=(); for k in 1 2 3 4 5 6; do node $F $U $W/demo "Task $b.$k tidy up the settings" 4 & p+=($!); done; wait "${p[@]}"; done
node $F $U $W/demo "Second long chat" 40; node $F $U $W/demo "Long chat about the cache" 120
sleep 2; halt; kill $ai; echo "$who filled in $(( $(ms) - s )) ms"; du -sh --exclude=runtime gold
