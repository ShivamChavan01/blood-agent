# T3 Code's core, and how to rebuild it in Blood

Scanned Dec 28, 2026. Pinned to T3 Code nightly `v0.1.19-nightly.20261228.6924` (`930ba0f1`).
We build against that version and don't follow later ones. This was the plan before the work started. What is
built by now is in the [README](../README.md).

The screen stays T3 Code's web app. The core is `apps/server`: about 447,000 lines without tests,
285 operations the screen can call, 35 of them live streams.

## Where the time and memory go

| Finding | Measured |
| :-- | :-- |
| Core with an empty project and no chats | 391 MB, of which 155 MB is live JavaScript. An empty Node process is 45 MB |
| What that JavaScript is | 62 MB of text and 39 MB of compiled code in a 180 MB snapshot. 2,568 script files (44 MB) load at start |
| Core on a laptop in daily use | about 500 MB with swap |
| CPU with many agents working | 44% Effect (the framework), 12% native calls, 10% Node, 5% garbage collection. T3's own server folders are about 14% |
| 20 agents at once | 92% of one core. Turn end goes from 143 ms to 1,604 ms. The 4-core test machine was overloaded too |
| Processes started in daily use | about 1,200 an hour, 540 of them Git |
| Work before each Claude turn | 0.3 to 1 s, with the same folder and Git scans run two or three times |
| Database reads | 1 to 5 ms. Not a problem |
| Largest tables | tool calls and their output are 414 MB of a 949 MB database |

So the memory is mostly the program, not the chats. That is the part a compiled core removes.

## Checked in Blood

| Need | Result |
| :-- | :-- |
| HTTP and database reads | Works. 15 MB, against 75 to 160 MB for the same probe in Node, at about the same speed |
| Reading a T3 Code database | Works on a small one |
| Writing to a T3 Code database | Refused, even for a new plain table. Use our own file and import from T3 Code's |
| Triggers, plain text search, partial indexes, JSON | Work in a new database |
| T3 Code's search index (trigram, contentless), window functions, recursive queries | Not supported. Use plain FTS5 and simpler queries, or link the C SQLite library |
| Sleeping agent | Works. Claude kept its whole chat after 5 s and 30 s asleep: 82 MB down to 52 MB plus 30 MB of swap, and answered in 80 ms |
| Same Claude killed and resumed | 227 ms with no plugins or connectors, about 3 s with a full setup |
| Terminal, file watching, Git reading, MCP, fuzzy search | Blood has a library for each. Not tried yet |

The chat tests used a local stand-in for the AI service. A sleep of hours, and waking with real
connectors attached, are untested.

## How the new core works

1. **One owner for chat state.** One thread decides and saves. Everything slow (Git, disk, parsing)
   runs on other CPU cores, so one busy agent can't hold up the rest.
2. **A lane per agent.** Each agent's output goes straight to the screens showing it, and is saved in
   batches.
3. **Agents sleep before they are closed.** Freeze when idle, push out of memory, wake on the next
   message or when its thread is opened. Close the oldest when memory runs low.
4. **Watch files, don't rescan.** Folder and Git state is kept once per project and refreshed when
   files change. Git reads happen inside the core. Git writes still use the `git` command.
5. **Small database, big output outside it.** Tool output goes to compressed files. The database keeps
   a short preview and opens the rest on request.
6. **Features load when opened.** Pull requests, issues, devices and the rest use no memory until then.

## Every feature

Lines are T3 Code's, without tests. "Win" is what rebuilding it does for speed or memory.

### Core: rebuild first, most of the win

| Part | Lines | Calls | Win | Difficulty |
| :-- | --: | :-- | :-- | :-- |
| Connection, sign-in, settings | 16,000 | `server`, config and lifecycle streams | High | Medium. Messages are plain JSON |
| Threads, turns, queue, approvals, search, side chats, forks | 133,000 with agents | `orchestration` (23) | High | **Hardest part.** Dozens of thread commands |
| Claude and Codex | about 32,000 of those | through turns | High | Hard. Both change often |
| Undo, diffs, worktrees, Git status | 31,000 | `vcs`, `git`, `review` | High | Medium |
| Terminal | 6,200 | `terminal` (7) | Medium | Medium |
| Projects, files, search | 20,000 | `projects`, `workspace`, `filesystem` | Medium | Easy to medium |
| T3's tools for agents (subagents, delegate, notices) | 26,000 | MCP server | Medium | Medium. Agents rely on it |

### Second: small win, needed to replace T3 Code fully

| Part | Lines | Calls | Difficulty |
| :-- | --: | :-- | :-- |
| Pull requests and source control hosts | 10,000 | `pullRequests` (35), `sourceControl` (10) | Medium. Start with GitHub |
| Issues and trackers | 1,800 | `issues`, `issueTrackers` | Easy |
| Other agents: OpenCode, Cursor, Copilot, Antigravity, Muse, Kiro, Grok, Pi, fx, ACP | 39,000 | `provider` (16) | Medium. One shared ACP client covers several |
| Scheduled tasks | 4,700 | `scheduledTasks` (7) | Easy |
| Workflows | 9,900 | `workflows` (10) | Hard. They run user scripts, which need a JavaScript engine |
| Usage and limits | 7,100 | part of `server` | Medium |
| Built-in browser, port finder | 11,000 | `preview` (9) | Medium. Chrome does the drawing |
| Phones and emulators | 9,400 | `device` (10) | Medium. Uses outside tools |
| Handoffs, linked machines, guest links, secrets | 12,000 | `peerLinks`, `threadHandoff`, `guestShare`, `secrets` | Medium to hard |

### Leave out, or keep as a separate program

| Part | Lines | Why |
| :-- | --: | :-- |
| T3 Connect | 13,400 | Depends on T3's own online service. Use Tailscale or SSH for remote access |
| Voice | 11,800 | Runs speech models. Start a separate program when used |
| Self-update, product analytics, old-version import | not counted | Not needed in a frozen build |

## Where it stands (January 1, 2027)

Done: the whole first table except T3's tools for agents, and from the second GitHub pull requests and issues,
Antigravity, Grok Build, OpenCode and Copilot through one shared client, scheduled tasks without webhooks, usage,
importing old chats, MCP servers from the settings, and each agent's program, folder, arguments and variables.
One account per agent for now. Limits of subscriptions, other Git hosts and the rest of the second table are not started.

## Order

1. T3 Code's screen connects, lists threads, and runs one Claude chat.
   **Gate:** run T3 Code's own server benchmark on both. Stop if the core isn't clearly smaller and faster.
2. Sleeping agents, approvals, stop, queue, undo, diffs, worktrees.
3. Codex, terminal, files, import from T3 Code.
4. T3's tools for agents, then pull requests and scheduled tasks.
5. The rest, by what gets used.

Targets to test at the gate, not promises: under 80 MB with no chats, and turn end under 200 ms with
20 agents.

## Risks

- **Threads and turns.** T3 Code's rules for these took 133,000 lines. We port what the screen needs
  and check it by replaying recorded traffic from the real server.
- **Blood is pre-alpha** and its encryption is unaudited. The core listens only on this machine.
- **Frozen version.** When Claude or Codex changes its protocol, we fix it ourselves.
- **Name and logo.** The code is MIT, but T3 Code's name, logo and icons can't ship in our release.
