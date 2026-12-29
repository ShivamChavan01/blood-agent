#!/usr/bin/env python3
"""Draws the README's charts into docs/img: python3 docs/charts.py
The numbers are the newest table in core-measurements.md. Change them there and here together."""
from pathlib import Path

CHARTS = {
    "memory": ("Memory used by the server", "MB, lower is better. The agents themselves aren't counted.", 600, 200, [
        ("Nothing open", 358, 12), ("Screen open", 393, 15), ("After 26 messages in 11 chats", 592, 18)]),
    "speed": ("From sending a message to the end of the turn", "Milliseconds, lower is better. About 400 of them are the stand-in model writing its reply.", 4000, 1000, [
        ("New chat", 1491, 840), ("Next message", 615, 414), ("10 new chats at once", 3986, 2615), ("10 messages at once", 1546, 541)]),
    "work": ("Processor time and start-up", "Seconds, lower is better.", 12, 4, [
        ("Processor time for 26 messages", 11.9, 0.35), ("Start until ready", 3.5, 0.23)]),
}
THEMES = {
    "light": dict(bg="#ffffff", ink="#191919", soft="#666666", line="#e6e6e6", t3="#f47230", ours="#257de0"),
    "dark": dict(bg="#191919", ink="#efefef", soft="#9c9c9c", line="#333333", t3="#e76624", ours="#338ced"),
}
WIDTH, LEFT, RIGHT, TOP, BAR, GROUP = 860, 236, 70, 104, 18, 64


def bar(x, y, w, color):
    """Square at the baseline, rounded at the end."""
    r = min(4, w)
    return f'<path d="M{x} {y}h{w - r:.1f}a{r:.1f} {r:.1f} 0 0 1 {r:.1f} {r:.1f}v{BAR - 2 * r:.1f}a{r:.1f} {r:.1f} 0 0 1 -{r:.1f} {r:.1f}h-{w - r:.1f}z" fill="{color}"/>'


def draw(title, note, top, step, rows, c):
    plot, bottom = WIDTH - LEFT - RIGHT, TOP + GROUP * len(rows)
    text = lambda x, y, s, size=13, color="soft", more="": f'<text x="{x:.1f}" y="{y}" font-size="{size}" fill="{c[color]}" {more}>{s}</text>'
    told = "; ".join(f"{name}: T3 Code {a:,}, Blood core {b:,}" for name, a, b in rows)
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {WIDTH} {bottom + 40}" font-family="system-ui, -apple-system, Segoe UI, Helvetica, Arial, sans-serif" role="img" aria-label="{title}. {told}">',
           f'<rect width="100%" height="100%" fill="{c["bg"]}"/>', text(24, 34, title, 18, "ink", 'font-weight="600"'), text(24, 56, note)]
    for x, name, key in ((24, "T3 Code", "t3"), (112, "Blood core", "ours")):
        out += [f'<rect x="{x}" y="73" width="10" height="10" rx="2" fill="{c[key]}"/>', text(x + 16, 83, name)]
    for tick in range(0, top + 1, step):
        x = LEFT + plot * tick / top
        out += [f'<path d="M{x:.1f} {TOP}V{bottom}" stroke="{c["line"]}"/>', text(x, bottom + 20, f"{tick:,}", 12, "soft", 'text-anchor="middle"')]
    for i, (name, stock, ours) in enumerate(rows):
        y = TOP + GROUP * i + (GROUP - 2 * BAR - 2) / 2
        out.append(text(LEFT - 14, y + BAR + 5, name, 13, "ink", 'text-anchor="end"'))
        for value, key, at in ((stock, "t3", y), (ours, "ours", y + BAR + 2)):
            w = plot * value / top
            out += [bar(LEFT, at, w, c[key]), text(LEFT + w + 7, at + 13.5, f"{value:,}", 13, "ink", f'font-weight="600" paint-order="stroke" stroke="{c["bg"]}" stroke-width="4"')]
    return "\n".join(out + ["</svg>", ""])


for name, chart in CHARTS.items():
    for theme, colors in THEMES.items():
        (Path(__file__).parent / "img" / f"{name}-{theme}.svg").write_text(draw(*chart, colors))
