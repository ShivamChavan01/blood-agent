# Blood core against stock T3 Code

Measured on Dec 28, 2026 on the Linux test machine (4 cores, 8 GB). Stock is the nightly
`0.1.19-nightly.20261228.6924`. Both started from an empty home, one at a time, with the real `claude`
program, a stand-in for Anthropic's service, and T3 Code's real screen open in Chrome.
Run it again with `sh core/tools/compare.sh ours 10` and `sh core/tools/compare.sh stock 10`.

Two runs each, taken alternately. Memory is PSS of the server and its helpers, without the agents.

| | Stock | Blood core |
| :-- | --: | --: |
| Memory, nothing open | 357 to 363 MB | 9 MB |
| Memory, screen open | 399 to 400 MB | 15 MB |
| Memory right after 11 chats | 582 to 584 MB | 18 MB |
| Memory 8 s later | 394 MB | 18 MB |
| Server processor time for all the chats | 8.4 to 9.1 s | 0.27 to 0.30 s |
| Start until ready | 2.2 to 2.3 s | under 0.1 s |
| New chat, sent until turn over | 1,171 to 1,228 ms | 707 to 738 ms |
| Next message, sent until turn over (median) | 481 to 532 ms | 400 to 404 ms |
| 10 new chats at once, turn over (median) | 3.3 to 3.8 s | 2.5 to 2.8 s |
| 10 next messages at once, turn over (median) | 907 to 994 ms | 513 to 624 ms |

The stand-in reply itself takes about 400 ms to stream, so about 400 ms is the fastest a turn can be.

## With Codex, terminals, worktrees and undo added

One run each on Dec 29, 2026, same machine and method. These features cost the core about 4 MB.

| | Stock | Blood core |
| :-- | --: | --: |
| Memory, nothing open | 361 MB | 10 MB |
| Memory, screen open | 395 MB | 19 MB |
| Memory right after 11 chats | 593 MB | 22 MB |
| Memory a moment later | 347 MB | 22 MB |
| Server processor time for all the chats | 10.1 s | 0.30 s |
| Start until ready | 2.9 s | 0.1 s |
| New chat, sent until turn over | 1,526 ms | 860 ms |
| Next message, sent until turn over (median) | 581 ms | 398 ms |
| 10 new chats at once, turn over (median) | 5.7 s | 2.8 s |
| 10 next messages at once, turn over (median) | 1,090 ms | 508 ms |

## With Git actions, files, settings and pictures added

One run each on Dec 29, 2026, one after the other, same method. The machine was slower that day: its host was
taking processor time away, and ten new chats took about five times longer than before for stock and core alike.
So compare the two columns here with each other, not with the tables above. Memory isn't affected.

| | Stock | Blood core |
| :-- | --: | --: |
| Memory, nothing open | 361 MB | 11 MB |
| Memory, screen open | 398 MB | 19 MB |
| Memory right after 11 chats | 604 MB | 22 MB |
| Server processor time for all the chats | 16.2 s | 0.51 s |
| New chat, sent until turn over | 2,730 ms | 1,289 ms |
| Next message, sent until turn over (median) | 757 ms | 450 ms |
| 10 new chats at once, turn over (median) | 16.0 s | 13.7 s |
| 10 next messages at once, turn over (median) | 4,198 ms | 1,298 ms |

After a 20 MB upload the core keeps about 36 MB, or about 15 MB with `MALLOC_MMAP_THRESHOLD_=131072`, which
`start.sh` sets. It starts in about 0.12 s on the laptop, the same as before these features.

Known fault: when the machine is very busy, Codex 0.174 sometimes runs an approved command inside its read-only
sandbox, so the command fails. An older core build does it too. It wasn't tried on stock T3 Code. It didn't
happen in the one laptop run with Codex 0.180.

With Antigravity, search, forks and pairing added (Dec 29, 2026) the core was at 15 to 17 MB at the end of each
live test run. Stock wasn't measured again.

Measured again with everything above and agent changing in (Dec 29, 2026, evening, two runs each in turn, `compare.sh`,
averages; memory is PSS):

| | Stock | Blood core |
| --- | --- | --- |
| Memory, nothing open | 354 and 361 MB | 11 and 12 MB |
| Ready after start | 3.5 s | 0.23 s |
| Memory, screen open | 393 MB | 15 MB |
| Memory right after 26 messages in 11 chats | 592 MB | 18 MB |
| Memory about 13 s later | 317 and 390 MB | 18 MB |
| Server processor time for all of it | 11.9 s | 0.35 s |
| New chat, sent until turn over | 1,491 ms | 840 ms |
| Next message, sent until turn over (median) | 615 ms | 414 ms |
| 10 new chats at once, turn over (median) | 3,986 ms | 2,615 ms |
| 10 next messages at once, turn over (median) | 1,546 ms | 541 ms |

The stand-in takes about 0.4 s to write each reply, on both sides.

Changing the agent of a chat (Dec 29, 2026, InstaBox, stand-in models). Each agent keeps its own conversation, and one
that comes back is told only what it missed. In a made-up chat of 600 turns (8 MB saved), handing over to an agent that
is new to it took the core 40 ms, and going back took it 11 ms. Other requests were answered within 2 ms. Stock wasn't
measured for this.

What this doesn't show:

- The agents use far more memory than the core: about 190 MB for each running Claude, on both sides.
- Stock does more. It also has more agents, tools for Claude, search, scheduled tasks and more, and
  some of its memory and time goes to those. Measure again as the Blood core gets them.
- Stock sends a reply by paragraph, the Blood core as it is written, so "first text" isn't compared.
- These are short chats in an empty database. Long histories and a real plan aren't measured.

## Whole app against whole app (January 1, 2027)

T3 Code's server with its web screen in Chrome against the Blood core with our own window. Both have the same 26 chats, made
by the same script. Three runs each, in turn, medians. The scripts and every result are in `window/tools/versus/`.

| | T3 Code | Blood |
| --- | --- | --- |
| Memory, server and screen, 120-turn chat open | 974 MB | 182 MB |
| The same after scrolling and one reply | 1,209 MB | 188 MB |
| Open the window on the 120-turn chat | 1,721 ms | 221 ms |
| Switch between two long chats | 257 ms | 36 ms |
| Key press until the letter shows | 14 ms | 15 ms |
| Scrolling, pictures per second | 59 | 63 |
| Screen's processor time, scrolling 4 s | 6.9 s | 10.0 s |
| Screen's processor time, one streamed reply | 1.8 s | 6.7 s |
| Start the server, no chats | 2,170 ms | 420 ms |
| Server processor time, 26 messages in 11 chats | 10.0 s | 0.3 s |
| New chat, sent until turn over | 1,330 ms | 736 ms |
| Next message | 502 ms | 401 ms |
| 10 new chats at once | 3,811 ms | 2,678 ms |
| 10 next messages at once | 1,142 ms | 507 ms |

The machine has no graphics card, so both screens are drawn by the processor. Our window spends more of it there.
T3's desktop app wasn't measured, and T3 Code has more features.
