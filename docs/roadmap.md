# Roadmap: from the core to all of T3 Code

Written Dec 28, 2026 from T3 Code (commit fd9c26b3), t3os (d40d76f) and Blood 0.0.23 (7648146).
Plan only. The core now compiles and has been timed on its own. Each stage ends
with something you can use.

For size: T3 Code's server and web app are about 430,000 lines of TypeScript each, and the
desktop, mobile and shared parts come to about 770,000 more. So this follows what it does, not
how its files are laid out, and the parts used every day come first.

| # | Stage | You can | Needs |
| :-- | :-- | :-- | :-- |
| 0 | Core | run, save, diff and rewind threads from the command line | compiles, tests pass |
| 1 | Approvals and control | say yes or no to an agent, stop it, queue the next message | 0 |
| 2 | Many at once | run several threads side by side in one terminal app | 1 |
| 3 | The window | use all of this in a native window | 2 |
| 4 | Agents with their own screens | watch several agents click around, and take over one | 1, 3 |
| 5 | Terminal and files | run a shell, browse and edit files, comment on a diff | 3 |
| 6 | Git and pull requests | commit, push, open and review a PR | 5 |
| 7 | More agents and tools | use other agents, share tools between them | 1 |
| 8 | Use it from anywhere | drive your PC from a phone or another laptop | 3 |
| 9 | Automation | run threads on a schedule | 7 |
| 10 | Browser, voice, phone apps | the rest | 8 |

## 1. Approvals and control

- Ask, allow edits, or allow everything, set per thread. T3 Code also has an automatic mode, which
  each agent provides itself.
- Stop a turn, queue a message, and send one into a running turn.
- Codex already sends its approval requests to us and we decline them. Claude Code needs its
  two-way streaming mode instead of one process per message.
- Blood has it all: processes, JSON, and `std.tasks` for timeouts.

## 2. Many at once

- One background process owns the agents, so closing a view doesn't stop them.
- A terminal app with a thread list on the left and the open thread on the right.
- Search across threads. If plain files get slow, move them to SQLite.
- Blood has `tui`, `terminal`, `md` for replies, `syntax` for code, `fuzzy`, `sql` and Unix sockets.

## 3. The window

- Thread list, chat, message box, diff view, settings, keyboard shortcuts.
- Blood has `ui`, `ui.app`, `ui.kit` and `diff`. `ui.doc` helps with long text.
- On Linux it needs Clang 19+, a Vulkan driver, `wgpu-native` v29, and font and display packages.
- Blood can't do these on Linux yet: file dialogs, notifications, stored passwords, screen readers,
  typing Kannada, Hindi or other languages through an input method on Wayland, and sideways
  scrolling. We can work around the first two with system commands.
- `syntax` colours 13 languages. T3 Code covers many more.
- Speed test: this is the first fair comparison with T3 Code's app, for start time, memory, and
  typing and scrolling while agents reply.

## 4. Agents with their own screens (t3os)

Many agents work at the same time, each with its own screen, mouse and keyboard, so they never
fight over one cursor. One view shows all the screens. Click one to watch it, or take it over.

t3os already does the hard part. It gives each agent session its own display, on its own local VNC
port, and gives Claude Code and Codex the tools to see and click it. It matches a screen to a session
by the session's id, which our threads already save. So the app has to:

1. Link each thread to its screen, from the files t3os keeps for each session.
2. Show the screens live. Blood has no VNC client, so we write a small one. The window can already
   draw and replace images. t3os protects its screens with a VNC password, whose old DES cipher
   isn't in Blood's library either.
3. Pass on mouse and keys once you take over, and hold the agent until you hand back. The hold is
   ours to build, because t3os doesn't stop an agent when you take over.

It needs stage 1 because the screen tools count as actions that ask first, and the core refuses those.

**Without t3os.** On normal Linux, start one `Xvnc` display per thread with a light window manager,
then run each agent with its own `DISPLAY`. Agents also need a tool server that can see and click.
t3os's `desktop_mcp.py` can use a given display through `T3OS_DISPLAY`, with the programs it calls
installed. It's MIT licensed. Two displays and two scripted clickers prove the idea before any agent
or account is involved.

**Limits.** t3os erases the PC it is installed on and asks for 8 GB of memory and 128 GB of disk.
Each screen's apps can take up to 6 GB, so memory decides how many fit. On an 8 GB PC, expect a few
light ones. Our app runs on that PC itself until stage 8 lets it connect from elsewhere.

**To settle:** "many cursors" could also mean several pointers on one shared screen, or running the
Cursor agent. This plan reads it as one screen per agent. The Cursor agent is in stage 7.

## 5. Terminal and files

- Blood has `pty`, `vt`, `ui.terminal` (used by its `bterm` app), `watch` and a text editor field.
- Still to build: a file tree and review comments that go back to the agent.

## 6. Git and pull requests

- Commit, push, branch, open a PR, read reviews and checks. GitHub first, through the `gh` command.
- Blood's `git` library only reads, so changes keep going through the `git` command, as they do now.

## 7. More agents and tools

- ACP is a shared protocol for agents, so one adapter covers many of them. After it, Cursor,
  OpenCode, Copilot and the others that need their own.
- Let agents start other agents and share tools over MCP. Blood has `jsonrpc` and an `mcp` server.
  The client side isn't there.

## 8. Use it from anywhere

- A small server on your PC, and a web page to reach it. The window can then connect to it too.
- Blood has `http`, WebSocket frames and a web version of `ui`.
- Blood's own TLS and cryptography are unaudited, and its authors say not to use them in production.
  So it stays on your own machine or goes through Tailscale or SSH, never open to the internet.

## 9. Automation

- Scheduled threads, webhooks, and workflows with several steps.
- Blood has `schedule`. T3 Code's workflows are TypeScript files, so ours would need another format.

## 10. The rest

- **Browser preview:** Blood can't embed a web browser. Driving an installed Chrome is the way in.
- **Voice:** Blood has audio basics, but speech to text needs an outside program.
- **Phone apps:** Blood has iOS and Android targets, but its Android builds are cross-compiled only.
- T3 Connect, guest links and other parts that need a hosted service come last, if at all.

## Order rules

- Nothing new goes on top of code that hasn't compiled.
- Every stage is timed with `tools/bench.py`, and a slowdown is fixed before the next stage.
- No T3 Code or t3os name, logo or artwork. Ported code keeps its MIT notice.
