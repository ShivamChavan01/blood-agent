# The core

T3 Code's real web screen talks to this program instead of T3 Code's Node server. Stage 1, done, was
that the screen opens, lists projects and threads, and runs a Claude chat with approvals and stop.
We match T3 Code nightly `0.1.19-nightly.20261228.6924`. Its source is the reference.

## Shape

One **owner thread** (package `app`) receives `shape.Event` values from a single
`std.sync.Channel<shape.Event>` and is the only one that touches chat state. Everything slow runs on
other threads and sends an event back. Never block the owner.

| Package | Job |
| :-- | :-- |
| `shape` | The event types. Read `shape/src/event.blood` first. Don't change it, ask the lead |
| `link` | HTTP, WebSocket, sign-in, static files |
| `chat` | Threads and turns: commands in, changes and JSON out, saved to our own database |
| `agent` | Runs Claude Code processes |
| `work` | Git and files |
| `codex` | Runs Codex, with the same calls as `agent` (stage 2) |
| `term` | Terminals (stage 2) |
| `acp` | Runs Antigravity, Grok Build, OpenCode and GitHub Copilot, which speak one language |
| `hosts` | Pull requests, issues and repositories on GitHub, through `gh` |
| `usage` | What the agents used, and how this computer and the core are doing |
| `tasks` | Scheduled tasks: when one is due, and what came of it |
| `app` | Joins them. The lead writes this |

Packages don't depend on each other, only on `shape`. Edit only your own package.

## The answer key

`fixtures/gold/*.jsonl` is real traffic between a client and T3 Code for six chats: `hello`, `follow`
(two turns), `tool`, `approve`, `deny`, `stop`. One JSON object a line: `at` (ms), `dir` (`up` is client to
server), `data` (the message). `fixtures/screen/*.jsonl` is the real screen opening and chatting,
`fixtures/screen/http.json` its HTTP calls. When T3 Code's source and this file leave a question open,
do what the recordings do.

## Messages on the WebSocket

JSON text frames. Client: `{"_tag":"Request","id":N,"tag":"…","payload":{…},"headers":[]}`,
`{"_tag":"Ack","requestId":N}`, `{"_tag":"Interrupt","requestId":N}`, `{"_tag":"Ping"}`.
Server: `{"_tag":"Chunk","requestId":N,"values":[…]}`,
`{"_tag":"Exit","requestId":N,"exit":{"_tag":"Success","value":…}}`,
`{"_tag":"Exit","requestId":N,"exit":{"_tag":"Failure","cause":[{"_tag":"Fail","error":{…}}]}}`, `{"_tag":"Pong"}`.
A stream sends chunks until it is interrupted. Payload keys starting `accept`, `compact` or `omit` are
offers the server may ignore, so we always send the plain, full form, as `fixtures/gold` shows.

## Rules

- Blood 0.0.23. Read `/data/home/bloodsrc/skills/blood/SKILL.md` and its `references/` on the test
  machine, or the same files at the path in your brief. Search `pkg/` and `std/` before writing a helper.
- Compile and test on the test machine only, never on this laptop:
  `sh tools/remote.sh YOURNAME 'cd core; blood test link 2>&1 | tail -40'` from the repo root. It copies the
  folder over and runs the command in your own copy. Use your package's name as YOURNAME.
- Finish with `blood test`, `blood check` and `blood lint` clean for your package.
- Tests never use a real AI plan. `tools/fake-ai.mjs PORT` stands in for Anthropic's service, with
  `ANTHROPIC_BASE_URL=http://127.0.0.1:PORT ANTHROPIC_API_KEY=sk-lab`. `[[bash]]` in a prompt asks for a tool
  call, `[[slow]]` gives a long reply.
- Don't stop processes you didn't start: other people use the machine. Pick your own port.
- Low memory and speed are the point. Don't poll what the system can tell you about, don't copy big
  strings needlessly, and don't keep tool output in memory.
- Small, plain files with clear names. A comment says why, not what. No `unsafe`, no C.
- Don't commit, push or touch files outside your package.

## Stage 2: the interfaces

Stage 1 works from T3 Code's real screen. Measured against the stock server on the test machine, screen
open: 18 MB of memory against 394, and about 30 times less processor time. Keep it that way.

**Drivers.** A thread's driver is the `instanceId` of its model selection: `claudeAgent` or `codex`.
`chat` puts it in `Effect.StartTurn` and `TurnSpec` as `driver`, along with `options`, the selection's
`options` array as JSON (`[{"id":"effort","value":"medium"}]`, `reasoningEffort` for Codex). `app` picks
the fleet by driver and passes the effort in `Spec.effort`, empty for the default.

**Fleets.** `agent.Fleet` and `codex.Fleet` have the same calls: `new(config, sink)`, `warm(spec)`,
`say(spec, prompt)`, `answer(thread, request, allow, message)`, `stop(thread)`, `forget(thread)`, `close()`.
Every `say` gets exactly one `Finished`. Both report `shape.AgentEvent`.

**Questions** from an agent are `AgentEvent.Asked` with the name `AskUserQuestion` and the input Claude uses,
`{"questions":[{"question","header","options":[{"label","description"}],"multiSelect"}]}`. They are answered
with `allow` and the answers as a JSON object in `message`, question text to chosen label(s).

**New effects of `chat`**, each answered by a call from `app` when the work is done:

- `Title { thread, driver, cwd, text }` then `Chat.titled(thread, title, now)`
- `Worktree { thread, cwd, base, branch }` then `Chat.worktree_ready(thread, path, branch, error, now) -> Vec<Effect>`
- `Restore { thread, cwd, ordinal }` then `Chat.restored(thread, ordinal, error, now) -> Vec<Effect>`

**Terminals.** `term.Terms.new(sink)`, `request(conn, id, tag, payload) -> Answer` (`Now(json)`, `Open` for a
stream, `Failed(json)`), `leave(conn, id)`, `leave_all(conn)`, `close()`. Output reaches the screen as
`shape.Event.Stream`.
