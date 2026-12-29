#!/bin/sh
# The check with the real `claude` program and the stand-in AI. Run on the test machine, in a
# throwaway copy of `core` (it adds a file to agent/src), never with a real account:
#   sh agent/check/real.sh PORT
set -eu
port=${1:?port}
home=$(mktemp -d /tmp/agent-real-XXXXXX)
cp agent/check/real_check.blood agent/src/zz_real_check_tests.blood
# Only the check prints.
cp agent/package.blood "$home/package.blood"
sed -i "s/caps: \[\./caps: [.Stdio, ./" agent/package.blood
DUMP="$home/dump" node tools/fake-ai.mjs "$port" &
ai=$!
trap 'kill $ai 2>/dev/null; cp "$home/package.blood" agent/package.blood; rm -rf "$home" agent/src/zz_real_check_tests.blood' EXIT
export AGENT_HOME="$home" AGENT_AI="$port" AGENT_DUMP="$home/dump"
blood test 'agent.real claude, plain' --show-output --timeout 300 2>&1
blood test 'agent.real claude, scope' --show-output --timeout 300 2>&1

# A server that is killed while an agent sleeps must not leave it frozen for ever.
echo "===== server killed while the agent sleeps ====="
blood test 'agent.real claude, orphan' --show-output --timeout 300 >"$home/orphan.log" 2>&1 &
orphan=$!
for _ in $(seq 120); do [ -s "$home/plain/pids" ] && [ "$(wc -w <"$home/plain/pids")" = 2 ] && break; sleep 1; done
sleep 1
# No newline ends the file, which `read` reports as a failure.
read -r server agent <"$home/plain/pids" || true
echo "before: server $server, claude $agent $(ps -o stat= -p "$agent")"
kill -9 "$server"
sleep 3
echo "after: claude $(ps -o stat= -p "$agent" || echo gone)"
wait "$orphan" || true
