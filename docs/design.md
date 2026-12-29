# Design of the first small version

This page is about the command-line version in `src/`. For the rebuilt T3 Code server, see the
[README](../README.md) and [core-map](core-map.md).

Status (Dec 28, 2026): the core below compiles and its tests pass on Linux with stand-in
agents. It hasn't run with the real `claude` or `codex` yet.

## What T3 Code stands on

Taken from its source (commit fd9c26b3). Its web, mobile and remote parts are ways to look at these.

| Part | Why it is foundational | Here |
| :-- | :-- | :-- |
| One event list for every agent | Everything after it works for Claude Code and Codex alike | `agent_event`, `claude_events`, `codex_session`, `agent_process` |
| Threads that are saved | A thread outlives the app and the agent's process | `thread_store` |
| A worktree per thread | Several agents can edit one repo without colliding | `git_tree` |
| A snapshot per turn | It is what the diff view and undo are made of | `git_tree`, `turn` |

`turn` ties them together and `main` is a command line on top. A window would call `turn` instead.

## Built for speed

- Agent output is read into one buffer and split in place, with no copy per line.
- One write to the screen per read, before anything is saved. Text goes to the log once per
  finished block, not once per piece.
- No server, database or browser between the agent and the screen.
- A thread is two small files. Only the thread you open is read in full.
- Each thread keeps its own git index between turns, so a snapshot rereads only changed files.
  T3 Code does something similar, so this alone is not a win over it.
- Worktrees are checked out on all cores.

## Measuring it

`tools/bench.py` measures this app with stand-in agents. T3 Code has its own: `vp run report:server`
in its checkout, which reports CPU, memory and request times with the real `claude` and a fake API.
Fair to compare on one machine: memory while idle and during a reply, time from sending a prompt to
the agent starting, delay from the agent's text to the screen, and snapshot time on the same repo.
Not fair: total size or start time, since T3 Code starts a server with far more in it.
Until both have run on the same machine, nothing here is known to be faster.

## Safety

- It runs the `claude` or `codex` already installed and signed in. It never handles a login.
- Approvals aren't built. File edits are allowed, anything else that needs a yes is refused.
  `--read-only` refuses edits too. There is no allow-everything mode.
- Both agents run a folder's own settings, hooks and tool servers. Use it in folders you trust.
- Hooks in the repo don't run for our own git steps.

## Known limits

- Uncommitted changes in your folder don't come along into a new thread's worktree.
- Files you edit by hand in a worktree count toward the thread's next turn.
- A rewind moves files only. The agent still remembers the conversation.
- Files that git ignores aren't in snapshots.
- There's no delete command yet. `git worktree remove` and `git branch -D` do it by hand.

## Next

Time T3 Code on the same machine, then follow [the roadmap](roadmap.md).

T3 Code is MIT licensed. Nothing here is copied from it. If code is ported later, its copyright
notice has to come along, and its name and logo can't be used.
