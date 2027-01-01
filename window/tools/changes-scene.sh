# Scene for the changes panel and Git head. Run with: LANE=1 bash window/tools/scene.sh window/tools/changes-scene.sh OUT
# The window sits under a title bar, so clicks add 22 to the y of the 870-tall client.
python3 - <<'PY'
from pathlib import Path
demo = Path.home() / "win1/demo"
if not demo.exists():
    demo = Path("/var/tmp/win1/demo")
p = demo / "README.md"
p.write_text((p.read_text() if p.exists() else "hi\n") + "changed line\n")
(demo / "note.ts").write_text("const a = 1;\nconst b = 2;\n")
# A regular file, not a link: the core will not follow a symlink for a diff.
big = demo / "big.txt"
if big.is_symlink() or not big.exists() or big.stat().st_size < 1000:
    big.write_text("".join(f"{i}\n" for i in range(20000)))
PY
go "Long chat about the cache"
shot 1chat
# Changes sits in the chat head, toward the right.
click 1095 48
sleep 1.4
shot 2panel
# Scroll the panel.
xdotool mousemove 1280 420
xdotool click 5
xdotool click 5
xdotool click 5
shot 3scrolled
# Close and open again with the shortcut.
click 700 400
key ctrl+shift+d
sleep 0.5
shot 4closed
key ctrl+shift+d
sleep 1.2
shot 5reopened
# Commit asks for a message, which may be left empty.
click 1188 48
sleep 0.5
shot 6commit
key Escape
sleep 0.3
# New chat place picker.
click 80 62
sleep 0.6
shot 7new
bye
