#!/usr/bin/env python3
"""Measures the built app with stand-in agents, so no account or network is involved.

    python3 tools/bench.py ./blood-agent [--files 20000] [--deltas 100000]

Every number is this app's own overhead. Run it on an idle machine, twice, and compare.
"""
import argparse, json, os, shutil, statistics, subprocess, sys, tempfile, time

ENV_DROP = ("GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE")


def delta(text):
    return json.dumps({"type": "stream_event", "parent_tool_use_id": None, "session_id": "s", "event": {
        "type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": text}}}) + "\n"


def ending(text):
    return json.dumps({"type": "result", "subtype": "success", "is_error": False, "result": text, "session_id": "s"}) + "\n"


def script(path, body):
    with open(path, "w") as f:
        f.write(body)
    os.chmod(path, 0o755)
    return path


class App:
    def __init__(self, binary, work):
        self.binary, self.work = binary, work
        self.env = {k: v for k, v in os.environ.items() if k not in ENV_DROP}
        self.env["XDG_STATE_HOME"] = os.path.join(work, "state")

    def run(self, *args):
        """Returns seconds, peak memory in MB, and stdout. Stops if the app fails."""
        out = open(os.path.join(self.work, "out"), "w+b")
        err = open(os.path.join(self.work, "err"), "w+b")
        start = time.monotonic()
        child = subprocess.Popen([self.binary, *args], stdout=out, stderr=err, env=self.env)
        _, status, usage = os.wait4(child.pid, 0)
        took = time.monotonic() - start
        child.returncode = os.waitstatus_to_exitcode(status)
        out.seek(0), err.seek(0)
        text, problem = out.read(), err.read().decode(errors="replace")
        out.close(), err.close()
        if child.returncode != 0:
            sys.exit(f"{args[0]} failed with {child.returncode}: {problem}")
        return took, usage.ru_maxrss / 1024, text

    def newest(self):
        return max(os.listdir(os.path.join(self.work, "state", "blood-agent", "threads")), key=int)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("binary")
    ap.add_argument("--files", type=int, default=20000)
    ap.add_argument("--deltas", type=int, default=100000)
    opt = ap.parse_args()
    binary = os.path.abspath(opt.binary)
    work = tempfile.mkdtemp(prefix="agent-bench-")
    try:
        app = App(binary, work)
        plain = os.path.join(work, "plain")
        os.mkdir(plain)

        runs = [app.run("list") for _ in range(30)]
        print(f"start and list           {statistics.median(r[0] for r in runs) * 1000:9.2f} ms   {max(r[1] for r in runs):6.1f} MB peak")

        # How long a piece of text takes from the agent's write to our output.
        paced = script(os.path.join(work, "paced"), f"""#!{sys.executable}
import json, sys, time
sys.stdin.read()
for _ in range(200):
    line = {delta('@@')!r}.replace('@@', str(time.monotonic_ns()) + ' ')
    sys.stdout.write(line); sys.stdout.flush(); time.sleep(0.005)
sys.stdout.write({ending('')!r})
""")
        child = subprocess.Popen([binary, "new", "--dir", plain, "--program", paced, "go"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=app.env)
        delays = []
        while chunk := os.read(child.stdout.fileno(), 65536):
            now = time.monotonic_ns()
            delays += [(now - int(w)) / 1e6 for w in chunk.split() if w.isdigit() and len(w) > 9]
        if child.wait() != 0 or not delays:
            sys.exit("the paced run failed")
        delays.sort()
        print(f"agent to screen          {statistics.median(delays):9.3f} ms   {delays[int(len(delays) * .99)]:6.3f} ms at worst 1%   ({len(delays)} pieces)")

        # A flood of small pieces, with the time the agent alone needs taken off.
        flood = os.path.join(work, "flood.jsonl")
        with open(flood, "w") as f:
            for i in range(opt.deltas):
                f.write(delta(f"word{i} "))
            f.write(ending(""))
        fast = script(os.path.join(work, "fast"), f"#!/bin/sh\ncat > /dev/null\nexec cat '{flood}'\n")
        took, peak, text = app.run("new", "--dir", plain, "--program", fast, "go")
        if text.count(b"word") != opt.deltas:
            sys.exit(f"lost text: {text.count(b'word')} of {opt.deltas}")
        size = os.path.getsize(flood) / 1e6
        print(f"{opt.deltas} pieces at once   {took * 1000:9.1f} ms   {peak:6.1f} MB peak   ({size / took:.0f} MB/s)")

        # A long thread, opened from disk.
        log = os.path.join(work, "state", "blood-agent", "threads", app.newest(), "log.jsonl")
        with open(log, "a") as f:
            for i in range(20000):
                f.write(json.dumps({"t": "text", "text": "A line of a long conversation. " * 8}) + "\n")
        runs = [app.run("show", app.newest()) for _ in range(5)]
        print(f"open a {os.path.getsize(log) / 1e6:.0f} MB thread      {statistics.median(r[0] for r in runs) * 1000:9.1f} ms   {max(r[1] for r in runs):6.1f} MB peak")

        # A thread in a big repo: making its worktree, then a snapshot after a one-file change.
        repo = os.path.join(work, "repo")
        for i in range(opt.files):
            folder = os.path.join(repo, f"d{i // 200}")
            if i % 200 == 0:
                os.makedirs(folder)
            with open(os.path.join(folder, f"f{i}.txt"), "w") as f:
                f.write(f"file {i}\n" * 40)
        git = ["git", "-C", repo, "-c", "user.name=bench", "-c", "user.email=bench@example.com", "-c", "commit.gpgsign=false"]
        for args in (["init", "-q"], ["add", "."], ["commit", "-q", "-m", "all"]):
            subprocess.run(git + args, check=True, env=app.env)
        stamps = os.path.join(work, "stamps")
        edits = script(os.path.join(work, "edits"), f"""#!{sys.executable}
import sys, time
start = time.monotonic()
sys.stdin.read()
open('d0/f0.txt', 'a').write('changed\\n')
sys.stdout.write({ending('ok')!r}); sys.stdout.flush()
open({stamps!r}, 'w').write(f'{{start}} {{time.monotonic()}}')
""")

        def turn(*args):
            before = time.monotonic()
            app.run(*args)
            after = time.monotonic()
            began, ended = map(float, open(stamps).read().split())
            return began - before, after - ended

        first_wait, _ = turn("new", "--dir", repo, "--program", edits, "go")
        thread = app.newest()
        turns = [turn("send", "--program", edits, thread, "go") for _ in range(5)]
        print(f"new worktree, {opt.files} files {first_wait * 1000:7.0f} ms before the agent starts")
        print(f"next turns               {statistics.median(t[0] for t in turns) * 1000:9.1f} ms before the agent starts")
        print(f"snapshot after a turn    {statistics.median(t[1] for t in turns) * 1000:9.1f} ms")
        took, _, patch = app.run("diff", thread)
        if b"+changed" not in patch:
            sys.exit("the diff is missing the change")
        print(f"diff                     {took * 1000:9.1f} ms")
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    main()
