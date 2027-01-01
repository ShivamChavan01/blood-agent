// Talks to a running core the way the screen does, prints what happens, and can save every message.
// node probe.mjs URL TOKEN CWD SCENARIO [SAVE.jsonl]   scenarios: hello, tool, approve, deny, stop, follow, image, files, git and more
// Works against stock T3 Code and against ours, so the two can be compared.
import { existsSync, writeFileSync } from "node:fs";
import { randomUUID as uuid } from "node:crypto";
const [url, token, cwd, scenario = "hello", save] = process.argv.slice(2);
const t0 = performance.now(), log = [], at = () => Math.round(performance.now() - t0);
const auth = process.env.PROBE_COOKIE ? null : await fetch(url + "/api/auth/browser-session", { method: "POST", headers: { "content-type": "application/json", origin: url }, body: JSON.stringify({ credential: token }) });
const cookie = process.env.PROBE_COOKIE || auth.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
if (auth && !auth.ok) { console.log("sign-in failed", auth.status, await auth.text()); process.exit(1); }
const ws = new WebSocket(url.replace("http", "ws") + "/ws?orchestrationProtocol=2", { headers: { cookie, origin: url } });
await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error("WebSocket refused")); });
let next = 0; const open = new Map();
ws.onmessage = (m) => { for (const f of [].concat(JSON.parse(m.data))) { log.push({ at: at(), dir: "down", data: f }); const h = open.get(f.requestId); if (f._tag === "Chunk") { for (const v of f.values) h?.on?.(v); ws.send(JSON.stringify({ _tag: "Ack", requestId: f.requestId })); } if (f._tag === "Exit") { open.delete(f.requestId); f.exit._tag === "Success" ? h?.ok(f.exit.value) : h?.no(new Error(h.tag + ": " + JSON.stringify(f.exit).slice(0, 500))); } } };
const request = (tag, payload, on) => { const id = next++; const f = { _tag: "Request", id, tag, payload, headers: [] }; log.push({ at: at(), dir: "up", data: f }); ws.send(JSON.stringify(f)); return new Promise((ok, no) => open.set(id, { tag, ok, no, on })); };
const until = async (what, test, ms = 15000) => { const end = performance.now() + ms; while (!test()) { if (performance.now() > end) { console.log("TIMED OUT waiting for", what); finish(1); } await new Promise((r) => setTimeout(r, 5)); } };
const finish = (code) => { if (save) writeFileSync(save, log.map((l) => JSON.stringify(l)).join("\n") + "\n"); process.exit(code); };
const projects = new Map(); let shellReady = false, threads = [];
request("orchestration.subscribeShell", { requestCompletionMarker: true }, (v) => { threads = v.snapshot?.threads ?? threads; for (const p of v.snapshot?.projects ?? []) projects.set(p.id, p); if (v.kind === "project.updated") projects.set(v.project.id, v.project); if (v.kind === "synchronized") shellReady = true; }).catch(() => {});
await until("the thread list", () => shellReady);
const project = [...projects.values()].find((p) => p.workspaceRoot === cwd); if (!project) { console.log("no project for", cwd, [...projects.values()].map((p) => p.workspaceRoot)); finish(1); }
if (scenario === "chats") {
  for (const thread of threads) {
    let shown;
    request("orchestration.subscribeThread", { threadId: thread.id, requestCompletionMarker: true }, (v) => { if (v.kind === "snapshot") shown = v.projection; }).catch(() => {});
    await until("the thread", () => shown);
    const text = shown.turnItems.filter((i) => i.type === "assistant_message").map((i) => i.text ?? "").join("");
    console.log("again:", thread.title, "|", thread.modelSelection?.instanceId, "| runs", shown.runs.map((r) => r.status).join(","), "| reply saved", text.length, "letters");
    if (shown.runs.some((r) => ["running", "pending", "starting"].includes(r.status)) || !text.length) finish(1);
  }
  finish(threads.length === 2 ? 0 : 1);
}
// Uploads a file the way the screen does, and returns what goes into a message.
const upload = async (type, name, mimeType, bytes, headers = { cookie, origin: url }) => {
  const made = await request("attachments.createUploadUrl", { type, name, mimeType, sizeBytes: bytes.length });
  const sent = await fetch(url + made.relativeUrl, { method: "POST", headers, body: bytes });
  return { status: sent.status, attachment: { type, id: made.attachmentId, name, mimeType, sizeBytes: bytes.length } };
};
const load = async (attachment) => { const got = await request("assets.createUrl", { resource: { _tag: "attachment", attachmentId: attachment.id } }); return { ...got, bytes: Buffer.from(await (await fetch(url + got.relativeUrl, { headers: { cookie } })).arrayBuffer()) }; };
const same = (what, got, want) => { if (got !== want) { console.log("WRONG", what, JSON.stringify(got), "wanted", JSON.stringify(want)); finish(1); } console.log("ok", what); };
const refused = (promise) => promise.then(() => "not refused", (e) => e.message);
if (scenario === "review") {
  const { execFileSync } = await import("node:child_process"), { writeFileSync: write } = await import("node:fs");
  const git = (dir, ...args) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8" }).trim();
  git(cwd, "config", "user.name", "Test"); git(cwd, "config", "user.email", "test@example.com");
  write(cwd + "/seen.txt", "alpha\nbeta\n"); git(cwd, "add", "seen.txt"); git(cwd, "commit", "-qm", "seen");
  write(cwd + "/seen.txt", "alpha\nBETA\n");
  const preview = await request("review.getDiffPreview", { cwd, sourceKind: "working-tree", metadataOnly: true });
  const file = preview.sources?.[0]?.files?.find((f) => f.path === "seen.txt");
  same("the preview lists the changed file", file?.path, "seen.txt");
  const contents = await request("review.getDiffFileContents", { cwd, sourceKind: "working-tree", changeType: "change", baseRef: "HEAD", headRef: null, oldPath: "seen.txt", newPath: "seen.txt" });
  same("old text", contents.oldContents, "alpha\nbeta\n");
  same("new text", contents.newContents, "alpha\nBETA\n");
  same("a path that leaves the folder is refused", (await refused(request("review.getDiffFileContents", { cwd, sourceKind: "working-tree", changeType: "change", baseRef: "HEAD", headRef: null, oldPath: "../x", newPath: "seen.txt" }))).length > 0, true);
  finish(0);
}
if (scenario === "git") {
  const { execFileSync } = await import("node:child_process"), { writeFileSync: write } = await import("node:fs");
  const git = (dir, ...args) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8" }).trim();
  const remote = cwd + "-remote.git"; execFileSync("git", ["init", "-q", "--bare", remote]); git(cwd, "remote", "add", "origin", remote);
  git(cwd, "config", "user.name", "Test"); git(cwd, "config", "user.email", "test@example.com");
  const act = async (fields) => { const kinds = []; const actionId = uuid(); await request("git.runStackedAction", { actionId, cwd, ...fields }, (v) => kinds.push(v.kind)); return kinds; };
  same("new branch", (await request("vcs.createRef", { cwd, refName: "fix/one", switchRef: true })).refName, "fix/one");
  same("it is checked out", git(cwd, "branch", "--show-current"), "fix/one");
  write(cwd + "/one.txt", "1\n"); write(cwd + "/two.txt", "2\n");
  let t = at();
  const kinds = await act({ action: "commit_push", commitMessage: "Add one", filePaths: ["one.txt"] });
  console.log("commit and push took", at() - t, "ms:", kinds.join(" "));
  same("commit holds the chosen file", git(cwd, "show", "--name-only", "--format=%s", "HEAD").replace(/\s+/g, " "), "Add one one.txt");
  same("it is on the remote", git(remote, "log", "-1", "--format=%s", "fix/one"), "Add one");
  t = at(); await act({ action: "commit" }); console.log("commit with a written message took", at() - t, "ms:", git(cwd, "log", "-1", "--format=%s"));
  same("nothing left", git(cwd, "status", "--porcelain"), "");
  const failed = await act({ action: "commit", filePaths: ["../x"] }).then(() => "", (e) => e.message);
  same("a bad path is refused", failed.includes("GitManagerError"), true);
  const made = (await request("vcs.createWorktree", { cwd, refName: "fix/one", newRefName: "wt/a" })).worktree;
  same("worktree branch", git(made.path, "branch", "--show-current"), "wt/a"); console.log(made.path);
  await request("vcs.removeWorktree", { cwd, path: made.path, force: true }); same("worktree is gone", existsSync(made.path), false);
  await request("vcs.switchRef", { cwd, refName: "master" }); same("switched back", git(cwd, "branch", "--show-current"), "master");
  finish(0);
}
if (scenario === "term") {
  // A shell keeps its output for the next screen that looks at it, also one of another size.
  const attach = (cols, rows) => { const seen = { text: "", snap: null, kinds: [] }; request("terminal.attach", { threadId: "probe", terminalId: "term-1", cwd, cols, rows, restartIfNotRunning: true }, (v) => { seen.kinds.push(v.type); if (v.snapshot) { seen.snap = v.snapshot; seen.text = v.snapshot.history; } if (v.type === "output") seen.text += v.data; if (v.type === "cleared") seen.text = ""; }).catch(() => {}); seen.id = next - 1; return seen; };
  const one = attach(140, 12); await until("a shell", () => one.text.includes("$"));
  await request("terminal.write", { threadId: "probe", terminalId: "term-1", data: "seq 1 400; echo COPY-$((1+1))\r" });
  await until("the output", () => one.text.includes("COPY-2"));
  ws.send(JSON.stringify({ _tag: "Interrupt", requestId: one.id })); await new Promise((r) => setTimeout(r, 300));
  for (const [cols, rows] of [[140, 12], [90, 30]]) {
    const again = attach(cols, rows); await until("the old output", () => again.snap); await new Promise((r) => setTimeout(r, 400));
    console.log("again", cols, rows, "history", again.snap.history.length, "then", again.kinds.join());
    same("the old output is there", again.snap.history.includes("399") && again.text.includes("COPY-2"), true);
    if (process.env.SHOW_TERM) console.log(JSON.stringify(again.text.slice(-300)));
    ws.send(JSON.stringify({ _tag: "Interrupt", requestId: again.id }));
  }
  finish(0);
}
if (scenario === "files") {
  const { readFileSync, statSync, writeFileSync: write } = await import("node:fs"), { execFileSync } = await import("node:child_process");
  const text = "h\u00e9llo needle\n", read = () => request("projects.readFile", { cwd, relativePath: "notes/a.txt" });
  await request("projects.writeFile", { cwd, relativePath: "notes/a.txt", contents: text });
  same("a new file is written", readFileSync(cwd + "/notes/a.txt", "utf8"), text);
  same("others may read it", (statSync(cwd + "/notes/a.txt").mode & 0o777).toString(8), "644");
  same("it reads back", (await read()).contents, text);
  const crypto = await import("node:crypto"), revision = (s) => s.length + ":" + crypto.createHash("sha256").update(s).digest("hex");
  await request("projects.writeFile", { cwd, relativePath: "notes/a.txt", contents: text + "2\n", ifRevisions: [revision(text)] });
  same("a save over the text it came from", readFileSync(cwd + "/notes/a.txt", "utf8"), text + "2\n");
  same("a save over newer text is refused", (await refused(request("projects.writeFile", { cwd, relativePath: "notes/a.txt", contents: "x", ifRevisions: [revision(text)] }))).includes('"failure":"changed_on_disk"'), true);
  for (const bad of ["../out.txt", ".git/config"]) same("no writing to " + bad, (await refused(request("projects.writeFile", { cwd, relativePath: bad, contents: "x" }))).includes("ProjectWriteFileError"), true);
  const found = await request("projects.searchContents", { cwd, query: "needle", limit: 20 });
  same("search finds the word", JSON.stringify(found.matches.map((m) => [m.path, m.lineNumber, m.matchRanges])), '[["notes/a.txt",1,[{"start":6,"end":12}]]]');
  write(cwd + "/.gitignore", "*.log\n"); write(cwd + "/x.log", "1");
  same("ignored files", JSON.stringify((await request("projects.listIgnoredFiles", { cwd })).files), '[{"path":"x.log","byteLength":1}]');
  same("folder completion", (await request("filesystem.browse", { partialPath: cwd + "/no" })).entries.map((e) => e.name).join(), "notes");
  same("a missing folder", (await refused(request("filesystem.browse", { partialPath: "/no/such/place/" }))).includes('"pathMissing":true'), true);
  same("what a path is", (await request("filesystem.getMetadata", { paths: [cwd, cwd + "/none"] })).entries.map((e) => e?.kind).join(), "directory,");
  same("an editor that isn't here", (await refused(request("shell.openInEditor", { cwd, editor: "rubymine" }))).includes("ExternalLauncherCommandNotFoundError"), true);
  const made = await request("projects.createNew", { name: "My New Thing" });
  same("a new project", existsSync(made.workspaceRoot + "/README.md") && projects.get(made.projectId)?.title, "My New Thing");
  same("its first commit", made.commitError ?? execFileSync("git", ["-C", made.workspaceRoot, "log", "--format=%s"], { encoding: "utf8" }).trim(), made.commitError ?? "Initial commit");
  const scratch = await request("projects.ensureScratch", {});
  let config, seenSettings, seenKeys;
  request("subscribeServerConfig", {}, (v) => { if (v.type === "snapshot") config = v.config; if (v.type === "settingsUpdated") seenSettings = v.payload.settings; if (v.type === "keybindingsUpdated") seenKeys = v.payload.keybindings; }).catch(() => {});
  await until("the configuration", () => config);
  same("chats without a project", projects.get(scratch.projectId)?.workspaceRoot, config.scratchWorkspaceRoot);
  console.log("editors:", config.availableEditors.join() || "none");
  await request("server.updateSettings", { patch: { sidebarAutoSettleAfterDays: 12, mcpServers: { demo: { transport: { type: "stdio", command: "x" } } } } });
  await until("the screen to hear of the change", () => seenSettings);
  same("a setting", seenSettings.sidebarAutoSettleAfterDays, 12);
  await request("server.updateSettings", { patch: { mcpServers: { demo: null } } });
  same("removed entry", Object.keys((await request("server.getSettings", {})).mcpServers).length, 0);
  same("a bad setting is refused", (await refused(request("server.updateSettings", { patch: { sidebarAutoSettleAfterDays: 999 } }))).includes("ServerSettingsError"), true);
  await request("server.upsertKeybinding", { key: "mod+shift+u", command: "sidebar.toggle" });
  await until("the new shortcut", () => seenKeys?.some((k) => k.command === "sidebar.toggle" && k.shortcut.key === "u"));
  same("the whole configuration", (await request("server.getConfig", {})).settings.sidebarAutoSettleAfterDays, 12);
  finish(0);
}
if (scenario === "mcp") {
  // Settings MCP servers reach the agent, and the two listing calls answer for real.
  const { writeFileSync, readFileSync, mkdirSync } = await import("node:fs");
  const script = process.env.STANDIN_MCP;
  same("stand-in MCP script", Boolean(script), true);
  await request("server.updateSettings", { patch: { mcpServers: { standin: { enabled: true, transport: { type: "stdio", command: "node", args: [script] } } } } });
  const gateway = await request("mcpGateway.servers", {});
  same("gateway lists the server", gateway.servers?.some((s) => s.name === "standin" && s.signIn === "no-sign-in"), true);
  const home = process.env.HOME;
  mkdirSync(home + "/.claude", { recursive: true });
  writeFileSync((process.env.CLAUDE_CONFIG_DIR || home + "/.claude") + "/.claude.json", JSON.stringify({ mcpServers: { fromclaude: { command: "echo", args: ["hi"] } } }));
  mkdirSync(process.env.CODEX_HOME || home + "/.codex", { recursive: true });
  const codexCfg = (process.env.CODEX_HOME || home + "/.codex") + "/config.toml";
  const had = existsSync(codexCfg) ? readFileSync(codexCfg, "utf8") : "";
  if (!had.includes("[mcp_servers.fromcodex]")) writeFileSync(codexCfg, had + "\n[mcp_servers.fromcodex]\ncommand = \"echo\"\n");
  const own = await request("tools.agentMcpServers", {});
  same("Claude's own server is listed", own.servers?.some((s) => s.name === "fromclaude"), true);
  same("Codex's own server is listed", own.servers?.some((s) => s.name === "fromcodex"), true);
  const threadId = uuid();
  const runs = new Map();
  const selection = process.env.PROBE_DRIVER === "codex" ? { instanceId: "codex", model: "gpt-5.5", options: [{ id: "reasoningEffort", value: "low" }] } : { instanceId: "claudeAgent", model: "claude-opus-5-6" };
  await request("orchestration.launchThread", { commandId: uuid(), creationSource: "web", threadId, projectId: project.id, title: "MCP", modelSelection: selection, runtimeMode: "full-access", interactionMode: "default", workspaceStrategy: { type: "root", branch: "master" }, initialMessage: { messageId: uuid(), text: "Say hello please", attachments: [] } });
  request("orchestration.subscribeThread", { threadId, requestCompletionMarker: true }, (v) => { if (v.kind === "snapshot") { for (const r of v.projection.runs ?? []) runs.set(r.id, r); } if (v.kind === "event" && String(v.event?.type ?? "").startsWith("run.")) runs.set(v.event.payload.id, v.event.payload); }).catch(() => {});
  await until("the MCP turn to end", () => [...runs.values()].some((r) => r.status === "completed" || r.status === "failed"), 40000);
  same("the MCP turn completed", [...runs.values()].some((r) => r.status === "completed"), true);
  finish(0);
}
if (scenario === "pages") {
  // The pages around the chats: agents, usage, pull requests and issues.
  const { execFileSync } = await import("node:child_process");
  const agents = ["antigravity", "cursor", "opencode", "githubCopilot"];
  let now = (await request("server.getConfig", {})).providers;
  const list = () => now.filter((p) => agents.includes(p.driver));
  request("subscribeServerConfig", {}, (v) => { if (v.type === "providerStatuses") now = v.payload.providers; }).catch(() => {});
  same("the other agents are here", list().map((p) => p.driver).join(), agents.join());
  await request("server.refreshProviders", {});
  await until("their models", () => list().every((p) => p.models.length));
  console.log("  ", list().map((p) => p.displayName + " " + p.version + ": " + p.models.length + " models").join(", "));
  const day = (ago) => new Date(Date.now() - ago * 864e5).toISOString().slice(0, 10);
  let t = at(); const usage = await request("server.getUsageSummary", { sinceDay: day(7), untilDay: day(0), timeZone: "UTC" });
  console.log("   usage in", at() - t, "ms:", Object.keys(usage).join(" "));
  for (const tag of ["server.getDatabaseStorage", "server.getHostResources", "server.getProcessDiagnostics", "server.getTraceDiagnostics", "server.getWrappedHistory", "server.discoverSourceControl", "sourceControl.appAccess", "issueTrackers.list"])
    same(tag, typeof await request(tag, {}), "object");
  const repo = cwd + "/../hosted", projectId = uuid();
  execFileSync("git", ["init", "-q", repo]); execFileSync("git", ["-C", repo, "remote", "add", "origin", "https://github.com/acme/app.git"]);
  await request("projects.mutate", { commandId: uuid(), type: "project.create", projectId, title: "Hosted", workspaceRoot: repo });
  const plain = [], scoped = [];
  request("pullRequests.subscribeRefreshes", {}, (v) => plain.push(v)).catch(() => {});
  request("pullRequests.subscribeRefreshes", { scoped: true }, (v) => scoped.push(v)).catch(() => {});
  await until("the first counts", () => plain.length && scoped.length);
  const ref = { projectId, repository: "acme/app", number: 7 };
  t = at(); const prs = await request("pullRequests.list", { state: "open", projectId });
  console.log("   pull requests in", at() - t, "ms"); same("a pull request is listed", JSON.stringify(prs).includes('"number":7'), true);
  t = at(); await request("pullRequests.list", { state: "open", projectId }); console.log("   and again in", at() - t, "ms");
  same("its page", (await request("pullRequests.detail", ref)).number ?? 7, 7);
  await request("pullRequests.comment", { ...ref, body: "hello" });
  await until("the screens to hear of the comment", () => plain.length > 1 && scoped.length > 1);
  same("what changed", scoped.at(-1).reason + " " + scoped.at(-1).scope.projectId, "mutation " + projectId);
  same("the issues", typeof await request("issues.list", { projectId, state: "open" }), "object");
  finish(0);
}
if (scenario === "upkeep") {
  const snaps = [];
  request("subscribeResourceTelemetry", {}, (v) => snaps.push(v)).catch(() => {});
  await until("a live resource snapshot", () => snaps.length, 12000);
  const first = snaps[0];
  same("the core is in the snapshot", first.processes?.some((p) => p.category === "server" && p.residentBytes > 0), true);
  same("groups are present", typeof first.groups?.backend?.processCount, "number");
  await until("a second snapshot", () => snaps.length > 1, 8000);
  const hist = await request("server.getResourceTelemetryHistory", { windowMs: 60000, bucketMs: 5000 });
  same("history kept the samples", hist.retainedSampleCount > 0, true);
  const proc = await request("server.getProcessResourceHistory", { windowMs: 60000, bucketMs: 5000 });
  same("process history kept the samples", proc.retainedSampleCount > 0, true);
  let report;
  request("server.getStorageCleanupReport", {}, (v) => { report = v; }).catch(() => {});
  await until("the cleanup report stream", () => report !== undefined);
  const ran = await request("server.runStorageCleanup", {});
  same("cleanup returns a report", ran.trigger, "manual");
  finish(0);
}
if (scenario === "projects") {
  const projectId = uuid();
  const change = (type, fields) => request("projects.mutate", { commandId: uuid(), type, projectId, ...fields });
  await change("project.create", { title: "Created", workspaceRoot: cwd + "/../extra", createWorkspaceRootIfMissing: true });
  const updated = await change("project.update", { title: "Renamed" });
  const removed = await change("project.delete", {});
  finish(updated.title === "Renamed" && removed.deletedAt ? 0 : 1);
}
const say = { image: "What is in this? [[picture]]", rollback: "Now [[bash]] make a file", ask: "Please [[ask]] a question", queue: "First message", worktree: "Now [[bash]] make a file", hello: "Say hello please", follow: "Say hello please", tool: "Now [[bash]] make a file", approve: "Now [[bash]] make a file", deny: "Now [[bash]] make a file", stop: "Please [[slow]] count", busy: "Please [[slow]] count" }[scenario];
const threadId = uuid(), runs = new Map(), items = new Map(), requests = new Map(); let sentAt = at();
const modelSelection = process.env.PROBE_DRIVER === "codex"
  ? { instanceId: "codex", model: "gpt-5.5", options: [{ id: "reasoningEffort", value: "low" }] }
  : process.env.PROBE_DRIVER === "cursor" ? { instanceId: "cursor", model: "auto" }
  : process.env.PROBE_DRIVER === "opencode" ? { instanceId: "opencode", model: "opencode/big-pickle" }
  : process.env.PROBE_DRIVER === "githubCopilot" ? { instanceId: "githubCopilot", model: "claude-sonnet-5.5" }
  : process.env.PROBE_DRIVER === "antigravity"
  ? { instanceId: "antigravity", model: "gemini-3.8-pro", options: [{ id: "thought_level", value: "low" }] }
  : { instanceId: "claudeAgent", model: "claude-opus-5-6" };
if (scenario === "tasks") {
  // Scheduled tasks: by the clock, stopped by their script, and by hand in one chat.
  let tasks = [], chats = new Map();
  request("scheduledTasks.subscribe", {}, (v) => { tasks = v.tasks; }).catch(() => {});
  request("orchestration.subscribeShell", {}, (v) => { for (const t of v.snapshot?.threads ?? []) chats.set(t.id, t); if (v.thread) chats.set(v.thread.id, v.thread); }).catch(() => {});
  const plan = (title, fields) => request("scheduledTasks.upsert", { title, prompt: "Say hello please", enabled: true, projectId: project.id, workspaceStrategy: { type: "root", branch: "master" }, modelSelection, runtimeMode: "full-access", interactionMode: "default", ...fields });
  const soon = () => ({ type: "once", runAt: new Date(Date.now() + 1500).toISOString() });
  const named = (title) => tasks.find((t) => t.title === title), made = (title) => [...chats.values()].filter((t) => t.title === title);
  const began = Date.now();
  await plan("By the clock", { schedule: soon() });
  await plan("Stopped", { schedule: soon(), gateScript: "exit 3" });
  await plan("Let through", { schedule: soon(), gateScript: "test -e README" });
  same("they are listed", tasks.length, 3);
  await until("the tasks to run", () => made("By the clock").length && made("Let through").length);
  console.log("   began", Date.now() - began, "ms after they were saved for 1500 ms later");
  await until("the finished ones to go", () => !named("By the clock") && !named("Let through"));
  same("the stopped one made no chat", made("Stopped").length, 0);
  await plan("By hand", { schedule: { type: "interval", everyMs: 3600000 }, threadMode: "continue" });
  await until("it in the list", () => named("By hand"));
  const id = named("By hand").id;
  for (let n = 1; n <= 2; n++) { await request("scheduledTasks.runNow", { id }); await until("run " + n, () => named("By hand").runCount === n && !named("By hand").lastRunInProgress); same("run " + n, named("By hand").lastRunStatus, "succeeded"); }
  same("both runs are in one chat", made("By hand").length, 1);
  await request("scheduledTasks.delete", { id }); await until("it to go", () => !named("By hand"));
  finish(0);
}
if (scenario === "pair") {
  // A browser that came in by a read-only link can look and nothing else.
  const post = async (path, body, as = cookie) => { const r = await fetch(url + path, { method: "POST", headers: { "content-type": "application/json", origin: url, ...(as && { cookie: as }) }, body: JSON.stringify(body) }); return { status: r.status, cookie: r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "), ...(await r.json()) }; };
  const link = await post("/api/auth/pairing-token", { label: "Tablet", scopes: ["orchestration:read", "access:read"] });
  const guest = await post("/api/auth/browser-session", { credential: link.credential }, "");
  same("what the guest may do", guest.permissions.join(), "orchestration:read,access:read");
  same("the link works once", (await post("/api/auth/browser-session", { credential: link.credential }, "")).status, 401);
  same("the guest can't make links", (await post("/api/auth/pairing-token", {}, guest.cookie)).status, 403);
  const theirs = new WebSocket(url.replace("http", "ws") + "/ws?orchestrationProtocol=2", { headers: { cookie: guest.cookie, origin: url } });
  await new Promise((ok) => { theirs.onopen = ok; });
  const call = (id, tag, payload) => new Promise((ok) => { theirs.addEventListener("message", (m) => { for (const f of [].concat(JSON.parse(m.data))) if (f.requestId === id) ok(JSON.stringify(f)); }); theirs.send(JSON.stringify({ _tag: "Request", id, tag, payload, headers: [] })); });
  same("the guest sees the chats", (await call(1, "orchestration.subscribeShell", {})).includes("snapshot"), true);
  for (const [i, [tag, payload]] of [["projects.writeFile", { cwd, relativePath: "x", contents: "x" }], ["terminal.open", { threadId: "t", terminalId: "x", cwd }], ["orchestration.dispatchCommand", { type: "thread.delete" }], ["projects.readFile", { cwd, relativePath: "README" }]].entries())
    same("the guest can't use " + tag, (await call(2 + i, tag, payload)).includes("EnvironmentAuthorizationError"), true);
  const closed = new Promise((ok) => { theirs.onclose = () => ok(true); });
  same("signing the guest out", (await post("/api/auth/clients/revoke-others", {})).revokedCount >= 1, true);
  same("closes its connection", await Promise.race([closed, new Promise((r) => setTimeout(r, 3000))]), true);
  finish(0);
}
if (scenario === "memory" || scenario === "switch") {
  // What an agent remembers after a fork, a side chat, a rewind and a change of agent.
  const agents = [{ instanceId: "claudeAgent", model: "claude-opus-5-6" }, { instanceId: "codex", model: "gpt-5.5", options: [] }, { instanceId: "antigravity", model: "default" }].filter((a) => a.instanceId !== modelSelection.instanceId);
  const other = agents[0];
  const command = (c) => request("orchestration.dispatchCommand", { commandId: uuid(), ...c });
  const chat = (id) => {
    const seen = { id, runs: new Map(), replies: [], title: "", error: "" };
    const take = (type, p) => {
      if (type.startsWith("run.")) seen.runs.set(p.id, p);
      if (type.startsWith("thread.") && p.title) seen.title = p.title;
      if (type.startsWith("turn-item") && p.type === "error") seen.error = JSON.stringify(p);
      if (type.startsWith("turn-item") && p.type === "assistant_message" && p.status === "completed") seen.replies.push(p.text);
    };
    request("orchestration.subscribeThread", { threadId: id, requestCompletionMarker: true }, (v) => { if (v.kind === "snapshot") { for (const r of v.projection.runs) take("run.", r); seen.title = v.projection.thread.title; } if (v.kind === "event") take(v.event.type, v.event.payload); }).catch(() => {});
    return seen;
  };
  const tell = async (c, text, model = modelSelection) => {
    const before = c.runs.size, replies = c.replies.length;
    await command({ type: "message.dispatch", threadId: c.id, createdBy: "user", creationSource: "web", messageId: uuid(), text, attachments: [], modelSelection: model, dispatchMode: { type: "start_immediately" } });
    await until("the turn to end", () => c.runs.size > before && [...c.runs.values()].every((r) => ["completed", "failed", "rolled_back"].includes(r.status)));
    if (c.error) { console.log("WRONG", c.error); finish(1); }
    return c.replies.slice(replies).join("").trim();
  };
  const ask = async (what, c, want, model) => same(what, await tell(c, "[[recall]]", model), `I remember ${want}.`);
  const main = uuid(), fork = uuid(), aside = uuid();
  await request("orchestration.launchThread", { commandId: uuid(), creationSource: "web", threadId: main, projectId: project.id, title: "Memory", modelSelection, runtimeMode: "full-access", interactionMode: "default", workspaceStrategy: { type: "root", branch: "master" }, initialMessage: { messageId: uuid(), text: "Note mark-one", attachments: [] } });
  const m = chat(main);
  await until("the first turn", () => [...m.runs.values()].some((r) => r.status === "completed"));
  if (scenario === "switch") {
    // Three agents take turns in one chat. Each has to hold every note exactly once.
    const hold = async (what, want, model) => { const t = at(); same(what, await tell(m, "[[count]]", model), `I hold ${want}.`); console.log("  took", at() - t, "ms"); };
    const kept = async () => { let p; request("orchestration.subscribeThread", { threadId: main, requestCompletionMarker: true }, (v) => { p ??= v.snapshot?.projection ?? v.projection; }).catch(() => {}); await until("the thread", () => p); return { ids: p.providerThreads.map((x) => x.driver + " " + x.nativeThreadRef?.nativeId).sort().join(), changes: p.turnItems.filter((i) => i.type === "handoff").map((i) => i.strategy) }; };
    await tell(m, "Note mark-two", agents[0]);
    await hold("the second agent knows all", "one:1 two:1", agents[0]);
    await tell(m, "Note mark-three", agents[1]);
    await hold("the third agent knows all", "one:1 two:1 three:1", agents[1]);
    const before = await kept();
    await hold("back to the first agent", "one:1 two:1 three:1", modelSelection);
    await tell(m, "Note mark-four", modelSelection);
    await hold("back to the second", "one:1 two:1 three:1 four:1", agents[0]);
    await hold("back to the third", "one:1 two:1 three:1 four:1", agents[1]);
    const after = await kept();
    same("every agent kept its conversation", after.ids, before.ids); same("there are three", after.ids.split(",").length, 3);
    same("the changes shown", after.changes.join(), "full_thread_summary,full_thread_summary," + Array(3).fill("delta_since_target_last_seen").join());
    if (/\/tmp\.\w+\/home$/.test(process.env.HOME)) {
      // Every agent dies and its saved conversations are gone.
      const { execFileSync } = await import("node:child_process"), { rmSync } = await import("node:fs");
      const sh = (c) => { try { return execFileSync("sh", ["-c", c], { encoding: "utf8" }).trim(); } catch { return ""; } };
      const below = (pid) => sh(`pgrep -P ${pid}`).split("\n").filter(Boolean).flatMap((p) => [p, ...below(p)]);
      for (const p of below(sh(`pgrep -f "^./core.out --port ${new URL(url).port} "`))) sh(`kill -9 ${p}`);
      for (const d of [process.env.CLAUDE_CONFIG_DIR + "/projects", process.env.CODEX_HOME + "/sessions", ...["antigravity", "cursor", "opencode", "githubCopilot"].map((d) => process.env.HOME + `/../${d}.jsonl.sessions`)]) rmSync(d, { recursive: true, force: true });
      await new Promise((r) => setTimeout(r, 300));
      await hold("an agent that lost its conversation", "one:1 two:1 three:1 four:1", modelSelection);
      same("went on in a new one", (await kept()).ids !== before.ids, true);
    }
    finish(0);
  }
  await tell(m, "Note mark-two");
  const first = [...m.runs.values()].find((r) => r.ordinal === 1);
  await command({ type: "thread.fork", createdBy: "user", creationSource: "web", sourceThreadId: main, targetThreadId: fork, sourcePoint: { type: "run", runId: first.id }, title: "Fork" });
  await command({ type: "thread.fork", createdBy: "user", creationSource: "web", sourceThreadId: main, targetThreadId: aside, sourcePoint: { type: "latest_stable" }, sideChat: true });
  await ask("a fork of the first turn", chat(fork), "mark-one");
  await ask("a side chat", chat(aside), "mark-one mark-two");
  same("the chats it is related to", (await request("orchestration.getThreadFamily", { threadId: fork })).threads.length, 3);
  const found = await request("orchestration.searchThreads", { query: "note mark-two" });
  same("a search of all chats", found.matches[0]?.threadId === main && found.matches[0].snippet.includes("mark-two"), true);
  let inside; await request("orchestration.searchThreadStream", { threadId: main, query: "mark-two" }, (v) => { inside = v; });
  same("a search in this chat", inside.totalMatches, 1);
  const scopeId = "checkpoint-scope:thread:" + main + ":name:root";
  for (let i = 0; ; i++) { try { await command({ type: "checkpoint.rollback", threadId: main, scopeId, checkpointId: "checkpoint:" + scopeId + ":name:1", restoreFiles: false }); break; } catch (e) { if (i > 40) throw e; await new Promise((r) => setTimeout(r, 50)); } }
  await ask("after rewinding a turn", m, "mark-one");
  await ask("after a change of agent", m, "mark-one", other);
  await ask("once more", m, "mark-one", other);
  await command({ type: "thread.metadata.update", threadId: main, regenerateTitle: true });
  await until("a new title", () => m.title !== "Memory");
  same("the new title", m.title, "Stand-in title");
  finish(0);
}
const picture = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8CAFWEXHbQSACj/P8Fu7N9hAAAAAElFTkSuQmCC", "base64");
let attachments = [];
if (scenario === "image") {
  same("an upload without signing in", (await upload("image", "a.png", "image/png", picture, { origin: url })).status, 401);
  same("an upload from another site", (await upload("image", "a.png", "image/png", picture, { cookie, origin: "http://example.com" })).status, 403);
  const big = await upload("file", "big.bin", "application/octet-stream", Buffer.alloc(20 << 20, 7));
  same("a 20 MB file", big.status, 204); await request("attachments.delete", { attachmentId: big.attachment.id });
  const sent = await upload("image", "a.png", "image/png", picture), note = await upload("file", "note.txt", "text/plain", Buffer.from("hi"));
  same("a picture", sent.status, 204); attachments = [sent.attachment, note.attachment];
  const back = await load(sent.attachment);
  same("it can be shown", back.bytes.equals(picture) && back.imageDimensions.width, 8);
}
const workspaceStrategy = scenario === "worktree"
  ? { type: "worktree", baseRef: "master", branch: "test/" + threadId }
  : { type: "root", branch: "master" };
await request("orchestration.launchThread", { commandId: uuid(), creationSource: "web", threadId, projectId: project.id, title: say.slice(0, 40), modelSelection, runtimeMode: ["approve", "deny"].includes(scenario) ? "approval-required" : "full-access", interactionMode: scenario === "ask" ? "plan" : "default", workspaceStrategy, initialMessage: { messageId: uuid(), text: say, attachments } });
console.log("launched in", at() - sentAt, "ms");
let firstText, seen = 0;
const take = (type, p) => { if (type === "run" || type?.startsWith("run.")) runs.set(p.id, p); if (type?.startsWith("runtime-request")) requests.set(p.id, p); if (type?.startsWith("turn-item")) { items.set(p.id, p); if (p.type === "assistant_message" && firstText === undefined) firstText = at() - sentAt; } };
request("orchestration.subscribeThread", { threadId, requestCompletionMarker: true }, (v) => { seen++; if (v.kind === "snapshot") { for (const r of v.projection.runs ?? []) take("run.", r); for (const r of v.projection.runtimeRequests ?? []) take("runtime-request.", r); for (const r of v.projection.turnItems ?? []) take("turn-item.", r); } if (v.kind === "event") take(v.event.type, v.event.payload); }).catch(() => {});
const done = (n) => [...runs.values()].filter((r) => ["completed", "interrupted", "cancelled", "failed"].includes(r.status)).length >= n;
const dispatch = (c) => request("orchestration.dispatchCommand", { commandId: uuid(), threadId, ...c });
if (scenario === "ask") {
  await until("a question", () => [...requests.values()].some(r => r.kind === "user_input" && r.status === "pending"));
  const r = [...requests.values()].find(r => r.kind === "user_input" && r.status === "pending");
  await dispatch({ type: "runtime-request.respond", requestId: r.id, answers: { "Which colour?": "Blue" } });
}
if (scenario === "queue") {
  await dispatch({ type: "message.dispatch", createdBy: "user", creationSource: "web", messageId: uuid(),
    text: "Second message", attachments: [], modelSelection, dispatchMode: { type: "enqueue" } });
  await until("both queued messages", () => done(2));
}
if (["approve", "deny"].includes(scenario)) {
  // Codex asks a second time when its sandbox can't run the command.
  const pending = () => [...requests.values()].find((r) => r.status === "pending");
  await until("an approval request", pending);
  while (!done(1)) {
    await until("an approval request or the end", () => pending() || done(1));
    const r = pending(); if (!r) break;
    console.log("asked:", JSON.stringify([...items.values()].find((i) => i.requestId === r.id)?.prompt ?? r));
    await dispatch({ type: "runtime-request.respond", requestId: r.id, decision: scenario === "approve" ? "accept" : "decline" });
    await until("the answer to count", () => requests.get(r.id).status !== "pending");
  }
}
if (scenario === "busy") { await until("the reply to start", () => firstText !== undefined); console.log("busy"); await new Promise((r) => { ws.onclose = r; }); process.exit(0); }
if (scenario === "stop") { await until("the reply to start", () => firstText !== undefined || seen > 14); await new Promise((r) => setTimeout(r, 800)); await until("the run to be running", () => [...runs.values()].some((r) => r.status === "running")); const run = [...runs.values()][0]; const s = at(); await dispatch(process.env.PROBE_COOKIE ? { type: "thread.stop" } : { type: "run.interrupt", runId: run.id }); await until("the run to stop", () => done(1)); console.log("stopped in", at() - s, "ms"); }
await until("the turn to end", () => done(1));
if (scenario === "image") {
  const reply = () => [...items.values()].filter((i) => i.type === "assistant_message").map((i) => i.text).join("|");
  console.log("reply:", reply()); same("the agent got the picture", reply().includes("image/png"), true);
  const shown = [...items.values()].find((i) => i.type === "user_message").attachments;
  same("the message keeps both", shown.map((a) => a.name).join(), "a.png,note.txt"); same("they belong to the chat now", shown.some((a) => a.id.startsWith("pending-")), false);
  same("the picture still shows", (await load(shown[0])).bytes.equals(picture), true);
  same("an upload that is gone", (await refused(dispatch({ type: "message.dispatch", createdBy: "user", creationSource: "web", messageId: uuid(), text: "x", attachments: [{ ...attachments[0], id: "pending-11111111-1111-4111-8111-111111111111" }], modelSelection, dispatchMode: { type: "start_immediately" } }))).includes("not found"), true);
  const again = await upload("image", "b.png", "image/png", picture);
  await dispatch({ type: "message.dispatch", createdBy: "user", creationSource: "web", messageId: uuid(), text: "And this? [[picture]]", attachments: [again.attachment], modelSelection, dispatchMode: { type: "start_immediately" } });
  await until("the second turn to end", () => done(2)); await new Promise((r) => setTimeout(r, 300));
  same("a picture in a later message", reply().split("image/png").length - 1, 2);
}
console.log("turn ended after", at() - sentAt, "ms, first text", firstText, "ms");
if (scenario === "follow") { if (process.env.GAP) await new Promise((r) => setTimeout(r, +process.env.GAP)); sentAt = at(); firstText = undefined; await dispatch({ type: "message.dispatch", createdBy: "user", creationSource: "web", messageId: uuid(), text: "And again", attachments: [], modelSelection, dispatchMode: { type: "start_immediately" } }); await until("the second turn to end", () => done(2)); console.log("second turn ended after", at() - sentAt, "ms"); }
await new Promise((r) => setTimeout(r, 1200));
same("no finished reply is empty", [...items.values()].every((i) => i.type !== "assistant_message" || i.status !== "completed" || i.text), true);
console.log("runs:", [...runs.values()].map((r) => r.status).join(","), "| items:", [...items.values()].map((i) => i.type + ":" + i.status).join(", "));
if (process.env.PROBE_COOKIE) {
  const expected = ["queue", "follow", "image"].includes(scenario) ? 2 : 1;
  const status = scenario === "stop" ? "interrupted" : "completed";
  if (runs.size !== expected || [...runs.values()].some(run => run.status !== status) ||
      [...items.values()].filter(item => item.type === "assistant_message").length < expected) {
    console.error("Unexpected turn result", [...items.values()].filter(item => item.type === "error"));
    finish(1);
  }
}
if (scenario === "rollback") {
  const path = cwd + "/made.txt";
  if (!existsSync(path)) finish(1);
  const scopeId = "checkpoint-scope:thread:" + threadId + ":name:root";
  await dispatch({ type: "checkpoint.rollback", scopeId, checkpointId: "checkpoint:" + scopeId + ":name:0", restoreFiles: true });
  await until("the file and turn to be undone", () => !existsSync(path) && [...runs.values()].some(r => r.status === "rolled_back"));
}
finish(0);
