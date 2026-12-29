# Blood core for T3 Code

[T3 Code](https://github.com/pingdotgg/t3code) runs coding agents like Claude Code and Codex from one screen.
This project rebuilds its server in [Blood](https://github.com/anomalyco/blood), so it uses far less memory and
answers faster.

**Right now this is only the core.** You still see T3 Code's own web screen, and the Blood core runs everything
behind it. The whole frontend comes next, one part at a time. See the [roadmap](docs/roadmap.md).

**Written in Blood:** about 44,000 lines, 95% of the code here. The rest is test and setup scripts. GitHub doesn't
recognise Blood yet, so it can't show it under Languages.

Independent project, not made or endorsed by the T3 Code team.

## How much lighter it is

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/memory-dark.svg">
  <img alt="Memory used by the server. Nothing open: T3 Code 358 MB, Blood core 12 MB. Screen open: 393 and 15 MB. After 26 messages in 11 chats: 592 and 18 MB." src="docs/img/memory-light.svg">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/work-dark.svg">
  <img alt="Processor time for 26 messages: T3 Code 11.9 s, Blood core 0.35 s. Start until ready: 3.5 s and 0.23 s." src="docs/img/work-light.svg">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/speed-dark.svg">
  <img alt="From sending a message to the end of the turn. New chat: T3 Code 1,491 ms, Blood core 840 ms. Next message: 615 and 414 ms. 10 new chats at once: 3,986 and 2,615 ms. 10 messages at once: 1,546 and 541 ms." src="docs/img/speed-light.svg">
</picture>

How to read these:

- Both ran the same work on the same machine (4 cores, 8 GB) on Dec 29, 2026, with T3 Code nightly
  `0.1.19-nightly.20261228.6924`. The numbers are averages of two runs each.
- They used the real `claude` program with a stand-in for the AI service, so replies take the same time on both
  sides. A real model takes longer to answer, which makes the difference in speed less noticeable.
- The agents aren't counted. Each running Claude uses about 190 MB on either side.
- T3 Code does more than this core does today, and some of its memory goes to those features.

All results, and how to run them yourself, are in [core-measurements](docs/core-measurements.md).

## How it fits together

```mermaid
flowchart LR
  screen["T3 Code's web screen<br/>(to be rebuilt next)"] <-->|WebSocket| link
  subgraph core["The core, one Blood program"]
    link["link<br/>web server, sign-in"] <--> app["app<br/>one thread owns all chats"]
    app <--> chat["chat<br/>threads, turns, history"]
    app <--> work["work<br/>Git, files, search"]
    app <--> term["term<br/>terminals"]
    app <--> agents["agent, codex, acp<br/>run the agents"]
  end
  chat --> db[("SQLite")]
  agents <--> claude["Claude Code"]
  agents <--> codex["Codex"]
  agents <--> agy["Antigravity"]
```

One thread decides and saves. Anything slow, like Git or reading files, runs on other threads, so a busy agent
doesn't hold up the rest.

## What works

- Chats with Claude Code, Codex and Antigravity, with approvals, stop, and many at once
- Changing the agent in the middle of a chat. Each agent keeps its own conversation. When you go back to one, it
  picks up where it was and is told only what it missed
- Worktrees, diffs, undo and forks
- Terminals, files, search, pictures and attachments
- Commit, push and other Git actions
- Settings, and opening the app in another browser on the same computer

Claude Code and Codex were tested with their real programs and a stand-in for the AI service. Antigravity was only
tested with a stand-in program.

**Not there yet:** importing your old T3 Code chats, scheduled tasks, pull request and issue pages, usage pages,
Cursor, OpenCode and other agents, projects with several folders, merging forks back, and T3 Code's own tools for
agents. Some settings are saved but don't do anything yet. The core only accepts connections from your own computer.

## Try it

You need Linux on x86_64, Clang, Git and curl, and at least one agent installed and signed in. The build was tested
on Ubuntu 26.04 with Clang 21.

```sh
git clone https://github.com/ShivamChavan01/blood-agent.git
cd blood-agent
sh core/tools/setup.sh
sh core/start.sh /path/to/your/project
```

`setup.sh` downloads the matching T3 Code web screen (about 200 MB) and Blood 0.0.23 if you don't have it, checks
both, and builds the core. `start.sh` opens the screen in your browser. Chats are kept in `~/.blood-core`, so an
installed T3 Code isn't touched.

It's early software and agents can change files, so start with a project that is saved in Git.

## Work on it

Everything is in [`core/`](core), one folder per part. Run these from there, with Blood 0.0.23 on your PATH:

```sh
blood check chat && blood test chat   # one part
sh tools/smoke.sh try/client          # the whole app, after a build. Needs Node, claude and codex
```

The tests use stand-ins for the AI services, so they don't use your plan.

- [Roadmap](docs/roadmap.md): what comes next
- [Core map](docs/core-map.md): what T3 Code's server does and where its memory goes
- [The first small version](docs/first-version.md): the command-line workspace this repo started with, in `src/`

## Credits

T3 Code is made by its own team and is MIT licensed. Parts ported from it keep that notice, and its license is in
[`core/app/data/LICENSE`](core/app/data/LICENSE). The web screen isn't in this repo. `setup.sh` downloads it from
T3 Code's own releases.
