# Roadmap

Updated Jan 1, 2027. The goal is all of T3 Code in Blood, one part at a time. The reference is T3 Code nightly
`0.1.19-nightly.20261228.6924`, and later versions aren't followed.

| # | Stage | Status |
| :-- | :-- | :-- |
| 1 | The core: T3 Code's server, behind T3 Code's own web screen | Works for daily chats |
| 2 | Our own screen, a desktop window | Works for chats and most pages, still young |
| 3 | What is left of both | Now |
| 4 | Agents with their own screens, use from a phone, voice | Later |

## 1. The core

Done: chats with six agents, approvals, changing agents in a chat, worktrees, undo, forks, terminals, files, search,
Git actions, attachments, settings, GitHub pull requests and issues, usage, scheduled tasks, MCP servers, and bringing
over old chats. Long chats open with their newest part, and earlier parts load when you scroll up. The server uses
about 96% less memory than T3 Code's. See the [measurements](core-measurements.md).

## 2. Our own screen

`window/` is a desktop window drawn with Blood's `ui`. It has chats, approvals, the changes and Git panel, terminals,
search, attachments, and pages for pull requests and issues, settings, tasks and usage.
T3 Code's web screen keeps working next to it, and both open the same chats.
See the [first measurements](window-measurements.md).

Known limits of Blood's Linux window today: no file dialogs, notifications, stored passwords or screen readers,
no input methods for Hindi, Kannada and others on Wayland, and no sideways scrolling. It also needs a Vulkan driver
and `wgpu-native`. Its `syntax` library colours 13 languages, far fewer than T3 Code.

## 3. What is left

- Several accounts for one agent
- T3 Code's own tools for agents, which let one agent start others
- Projects with several folders, and merging forks back
- Limits of subscriptions, Git hosts other than GitHub, and webhooks
- Workflows, the built-in browser, and handing a chat to another machine
- In the window: themes, fonts, notifications and voice
- Trying Antigravity, Grok Build, OpenCode, Copilot and GitHub with real accounts. They were only tested with stand-ins
- Use from another device. Blood's own TLS is unaudited, so this would go through Tailscale or SSH and never be open
  to the internet

## Later: agents with their own screens (t3os)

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

**Without t3os.** On normal Linux, start one `Xvnc` display per thread with a light window manager,
then run each agent with its own `DISPLAY`. Agents also need a tool server that can see and click.
t3os's `desktop_mcp.py` can use a given display through `T3OS_DISPLAY`, with the programs it calls
installed. It's MIT licensed. Two displays and two scripted clickers prove the idea before any agent
or account is involved.

**Limits.** t3os erases the PC it is installed on and asks for 8 GB of memory and 128 GB of disk.
Each screen's apps can take up to 6 GB, so memory decides how many fit. On an 8 GB PC, expect a few
light ones. Our app runs on that PC itself until it can be reached from elsewhere.

**To settle:** "many cursors" could also mean several pointers on one shared screen, or running the
Cursor agent. This plan reads it as one screen per agent.

## Rules

- Nothing new goes on top of code that hasn't been built and tested.
- Every stage is measured, and a slowdown is fixed before the next one.
- No T3 Code or t3os name, logo or artwork in our own screen. Ported code keeps its MIT notice.
