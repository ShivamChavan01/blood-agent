<img alt="The T3 Code logo in thick white 3D letters, covered in blood that drips into a pool on the floor" src="docs/img/banner.png" width="100%">

# Blood core for T3 Code

[T3 Code](https://github.com/pingdotgg/t3code) runs coding agents like Claude Code and Codex from one screen.
This project rebuilds its server in [Blood](https://github.com/anomalyco/blood), so it uses far less memory and
answers faster.

**What you can use today:** our own desktop window, written in Blood, as a [ready-made download](#try-it) for Linux. Or
T3 Code's own web screen with the Blood core running everything behind it. Both show the same chats. The window has
most pages, but it is young. See the [roadmap](docs/roadmap.md).

**Written in Blood:** about 70,000 lines, 93% of the code here. The rest is test and setup scripts. GitHub doesn't
recognise Blood yet, so it can't show it under Languages.

Independent project, not made or endorsed by the T3 Code team. The T3 Code name and
logo belong to them.

## The whole app in Blood

The core with our own window, against T3 Code's server with its web screen in Chrome. Same chats, same machine,
January 1, 2027.

![Memory with a 120-turn chat open: T3 Code 974 MB, Blood 182 MB. After scrolling and one reply: 1,209 and 188 MB.](docs/img/post/1-memory.png)

![Opening the window on a 120-turn chat: T3 Code 1,721 ms, Blood 221 ms. Switching between two long chats: 257 and 36 ms.](docs/img/post/2-speed.png)

![Processor time. Server, 26 messages: T3 Code 10.0 s, Blood 0.3 s. Screen while scrolling: 6.9 and 10.0 s. Screen during one streamed reply: 1.8 and 6.7 s.](docs/img/post/4-processor.png)

Our window still uses more processor time than T3 Code's screen when you scroll and while a reply comes in. The
machine has no graphics card, so the processor draws everything. T3's desktop app wasn't measured, and T3 Code has
more features.

## The core on its own

T3 Code's server against the Blood core, both behind T3 Code's web screen.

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
  screen["T3 Code's web screen<br/>or our own window"] <-->|WebSocket| link
  subgraph core["The core, one Blood program"]
    link["link<br/>web server, sign-in"] <--> app["app<br/>one thread owns all chats"]
    app <--> chat["chat<br/>threads, turns, history"]
    app <--> work["work<br/>Git, files, search"]
    app <--> term["term<br/>terminals"]
    app <--> more["hosts, usage, tasks<br/>GitHub, usage, schedule"]
    app <--> agents["agent, codex, acp<br/>run the agents"]
  end
  chat --> db[("SQLite")]
  agents <--> claude["Claude Code"]
  agents <--> codex["Codex"]
  agents <--> others["Antigravity, Grok Build,<br/>OpenCode, GitHub Copilot"]
```

One thread decides and saves. Anything slow, like Git or reading files, runs on other threads, so a busy agent
doesn't hold up the rest.

## What works

- Chats with Claude Code, Codex, Antigravity, Grok Build, OpenCode and GitHub Copilot, with approvals, stop, and many at once
- Changing the agent in the middle of a chat. Each agent keeps its own conversation. When you go back to one, it
  picks up where it was and is told only what it missed
- Worktrees, diffs, undo and forks
- Terminals, files, search, pictures and attachments
- Commit, push and other Git actions
- Pull requests and issues on GitHub, through the `gh` program you are signed in to
- Usage pages and scheduled tasks
- Bringing over your old T3 Code chats: `sh core/start.sh --import` (they are only read)
- Long chats open fast with their newest part, and the rest loads as you scroll up
- MCP servers, and which program, folder, arguments and variables each agent uses
- Settings, and opening the app in another browser on the same computer

Claude Code and Codex were tested with their real programs and a stand-in for the AI service. The other
agents and GitHub were only tested with stand-in programs.

**Not there yet:** several accounts for one agent, projects with several folders, merging forks back, webhooks, workflows, the built-in browser, and
T3 Code's own tools for agents. Some settings are saved but don't do anything yet. The core only accepts connections from your own computer.

## Try it

### The window

Nothing to build, a 13 MB download. You need Linux on x86_64, Ubuntu 24.04 or newer (or another system from about the
same time), curl, Git, and Claude Code or Codex installed and signed in.

```sh
curl -LO https://github.com/ShivamChavan01/blood-agent/releases/latest/download/blood-agent-linux-x86_64.tar.gz
tar xzf blood-agent-linux-x86_64.tar.gz
./blood-agent-linux-x86_64/start.sh /path/to/your/project
```

To bring your T3 Code chats along, put `--import` before the folder. They are only read.

It's early software. New chats start with **Full access**, so the agent changes files and runs commands without asking
first. You can change that under the message box. Start with a project that is saved in Git.

### With T3 Code's web screen

This builds the core on your computer. You need Linux on x86_64, Clang, Git and curl, and at least one agent installed
and signed in. The build was tested on Ubuntu 26.04 with Clang 21.

```sh
git clone https://github.com/ShivamChavan01/blood-agent.git
cd blood-agent
sh core/tools/setup.sh
sh core/start.sh /path/to/your/project
```

`setup.sh` downloads the matching T3 Code web screen (about 200 MB) and Blood 0.0.23 if you don't have it, checks
both, and builds the core. `start.sh` opens the screen in your browser. Chats are kept in `~/.blood-core`, so an
installed T3 Code isn't touched.

## Work on it

Everything is in [`core/`](core), one folder per part. Run these from there, with Blood 0.0.23 on your PATH:

```sh
blood check chat && blood test chat   # one part
sh tools/smoke.sh try/client          # the whole app, after a build. Needs Node, claude and codex
```

The tests use stand-ins for the AI services, so they don't use your plan.

The window only builds inside Blood's own source tree, because Blood keeps its window library to itself for now.
[`window/tools/build.sh`](window/tools/build.sh) does that on our test machine and needs changes to run elsewhere.

- [Roadmap](docs/roadmap.md): what comes next
- [Core map](docs/core-map.md): what T3 Code's server does and where its memory goes
- [The first small version](docs/first-version.md): the command-line workspace this repo started with, in `src/`

## Credits

T3 Code is made by its own team and is MIT licensed. Parts ported from it keep that notice, and its license is in
[`core/app/data/LICENSE`](core/app/data/LICENSE). The web screen isn't in this repo. `setup.sh` downloads it from
T3 Code's own releases.
