# First test of our own screen (30 December 2026)

`window/` is a small test window in Blood: chat list, one chat, message box, live replies. It was compared with T3's own screen (nightly 0.1.19 in Chrome) on the same machine, against the same Blood core, with the same 26 chats. The longest has 120 turns. The machine has 4 cores and no graphics card, so both draw with the processor.

Medians of the last two alternating rounds. `window/tools/measure.sh` does every step the same way for both, and `eye.c` times what changes on the screen.

| | T3's screen | Blood window |
|---|---|---|
| Launch until the 120-turn chat stops changing | 2,099 ms | 191 ms |
| Switch to the 40-turn chat | 606 ms | 37 ms |
| Switch back to the 120-turn chat | 288 ms | 45 ms |
| Key press until the letter shows | 19 ms | 23 ms |
| Scrolling, pictures per second | 57 | 78 |
| Memory with the long chat open | 596 MB (page alone 256) | 154 MB |
| Memory after the test | 788 MB (page alone 432) | 166 MB |
| Processor time, 8 s idle | 0.72 s | 0.07 s |
| Processor time, 5 s scrolling | 7.5 s (3.4 drawing) | 10.4 s (9.1 drawing) |
| Processor time, one streamed reply | 5.0 s (1.8 drawing) | 6.3 s (4.1 drawing) |

"Drawing" is work a graphics card would normally do.

What this doesn't show:

- The window had a small part of T3's features then: no code colours, menus, text selection, changes view or terminal.
- T3's opening time includes starting Chrome. T3's desktop app was not measured.
- Nothing was measured with a graphics card.

Known waste in the window: it redraws everything for each key or word, and lays out all rows of a chat, not only the visible ones (`ui.VList` exists for that).

Update, January 1, 2027: the window now also has code colours, menus, the changes view, terminals, search, attachments and four pages. With a long chat open it uses 159 to 166 MB on the same machine. Newer numbers for the whole app are in [core-measurements](core-measurements.md).

The window has to be built inside Blood's own source tree (`apps/window`), because Blood blocks its window library in separate projects.
