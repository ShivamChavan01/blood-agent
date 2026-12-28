# Blood Workspace

An independent project to rebuild the T3 Code experience in Blood. The current build has an interactive terminal workspace. The native desktop window, parallel sessions, and interactive approvals are still on the [roadmap](docs/roadmap.md).

Run Claude Code or Codex in a dedicated Git worktree for each conversation. The CLI streams replies to your terminal, saves the thread locally, and takes a Git snapshot after each turn so you can review changes or rewind.

**Status** · Early Linux prototype written in [Blood](https://github.com/anomalyco/blood). All 29 tests passed with stand-in agents. Live Claude Code and Codex sessions are still unverified.

## Build and test

Use Linux with Blood 0.0.23, Clang, Git, and Python 3. The tested environment used Ubuntu 26.04 and Clang 21.

```sh
git clone https://github.com/ShivamChavan01/blood-agent.git
cd blood-agent
sh check.sh
```

The script checks and lints the source, runs the tests, builds `./blood-agent`, and benchmarks it. See `report.txt` for the full output. Tests and benchmarks use local stand-ins and require no agent account.

## Open the workspace

After building, run `./blood-agent` to start in the current directory with Claude Code and editing enabled. The executable keeps its original name. To start with Codex in read-only mode, run this instead.

```sh
./blood-agent workspace --agent codex --read-only --dir /path/to/repo
```

Type a message to start a thread. Each subsequent line continues that conversation. Wait for a reply before sending the next message.

| Command | Action |
| --- | --- |
| `/threads` | List saved conversations |
| `/open ID` | Resume a thread with its saved agent and permissions |
| `/new` | Start a fresh thread on the next message |
| `/show` | Read the transcript |
| `/diff` | Review file changes |
| `/quit` | Leave the workspace |

Launch flags apply to new threads. An existing thread can still allow edits when opened from a read-only session. Outside Git, the agent works directly in the chosen directory without snapshots.

## Run individual commands

Install and sign in to the agent CLI you want to use. Choose a Git repository with at least one commit. Start with a read-only request because the default mode allows edits.

```sh
./blood-agent new --agent codex --dir /path/to/repo --read-only "How do I run the tests?"
./blood-agent list
```

Use `--agent claude` for Claude Code. To continue a conversation, replace `ID` with the thread ID from `list`.

```sh
./blood-agent send ID "Which tests cover error handling?"
./blood-agent show ID
./blood-agent diff ID
```

For editing sessions, use `diff ID TURN` to inspect a specific turn. Save any manual changes before running `rewind ID TURN`, which restores files in the thread's worktree. A worktree separates checkouts but does not sandbox an agent.

Thread data lives under `$XDG_STATE_HOME/blood-agent` or defaults to `~/.local/state/blood-agent`.

## Further reading

- [Design](docs/design.md) describes event handling, thread storage, snapshots, and performance measurements.
- [Roadmap](docs/roadmap.md) outlines planned features beyond the CLI.
