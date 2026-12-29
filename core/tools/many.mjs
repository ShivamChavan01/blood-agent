// Times one chat, then many at once, on a running core. Works against stock T3 Code and against ours.
// COOKIE=... node many.mjs URL CWD [MANY=10] [ALONE=5]    node many.mjs URL TOKEN signin  prints the cookie
import { randomUUID as uuid } from "node:crypto";
const [url, arg, third = "10", alone = "5"] = process.argv.slice(2);
if (third === "signin") {
  const r = await fetch(url + "/api/auth/browser-session", { method: "POST", headers: { "content-type": "application/json", origin: url }, body: JSON.stringify({ credential: arg }) });
  console.log(r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ")); process.exit(r.ok ? 0 : 1);
}
const now = () => performance.now(), cwd = arg, many = +third;
const ws = new WebSocket(url.replace("http", "ws") + "/ws?orchestrationProtocol=2", { headers: { cookie: process.env.COOKIE, origin: url } });
await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error("WebSocket refused")); });
let next = 0; const open = new Map();
ws.onmessage = (m) => { for (const f of [].concat(JSON.parse(m.data))) { const h = open.get(f.requestId); if (f._tag === "Chunk") { ws.send(JSON.stringify({ _tag: "Ack", requestId: f.requestId })); for (const v of f.values) h?.on?.(v); } if (f._tag === "Exit") { open.delete(f.requestId); f.exit._tag === "Success" ? h?.ok(f.exit.value) : h?.no(new Error(h.tag + ": " + JSON.stringify(f.exit).slice(0, 300))); } } };
const request = (tag, payload, on) => new Promise((ok, no) => { const id = next++; open.set(id, { tag, ok, no, on }); ws.send(JSON.stringify({ _tag: "Request", id, tag, payload, headers: [] })); });
const until = async (what, test, ms = 45000) => { const end = now() + ms; while (!test()) { if (now() > end) { console.log("TIMED OUT waiting for", what); process.exit(1); } await new Promise((r) => setTimeout(r, 2)); } };
const projects = new Map(), ended = new Map(); let ready = false;
request("orchestration.subscribeShell", { requestCompletionMarker: true }, (v) => {
  for (const p of v.snapshot?.projects ?? []) projects.set(p.id, p); if (v.kind === "project.updated") projects.set(v.project.id, v.project); if (v.kind === "synchronized") ready = true;
}).catch(() => {});
await until("the thread list", () => ready);
const mine = () => [...projects.values()].find((p) => p.workspaceRoot === cwd);
if (!mine()) { await request("projects.mutate", { type: "project.create", commandId: uuid(), projectId: uuid(), title: "demo", workspaceRoot: cwd, defaultModelSelection: null }); await until("the project", mine); }
const project = mine(); if (!project) { console.log("no project for", cwd); process.exit(1); }
const modelSelection = { instanceId: "claudeAgent", model: "claude-opus-5-6" }, OVER = ["completed", "interrupted", "cancelled", "failed"];
// Follows a thread and notes when its reply starts and when each run is over.
const follow = (threadId) => {
  const t = { threadId, runs: new Map(), first: 0 }; const take = (type, p) => {
    if (type?.startsWith("run.") && OVER.includes(p.status) && !t.runs.has(p.id)) { t.runs.set(p.id, now()); if (p.status !== "completed") console.log("run", p.status); }
    if (type?.startsWith("turn-item") && p.type === "assistant_message" && !t.runs.has(p.runId) && !t.first) t.first = now(); };
  request("orchestration.subscribeThread", { threadId, requestCompletionMarker: true }, (v) => { if (v.kind === "snapshot") { for (const r of v.projection.runs ?? []) take("run.", r); for (const i of v.projection.turnItems ?? []) take("turn-item", i); } if (v.kind === "event") take(v.event.type, v.event.payload); }).catch(() => {});
  return t; };
const launch = async (text) => { const threadId = uuid(); const at = now(); await request("orchestration.launchThread", { commandId: uuid(), creationSource: "web", threadId, projectId: project.id, title: text, modelSelection, runtimeMode: "full-access", interactionMode: "default", workspaceStrategy: { type: "root", branch: "master" }, initialMessage: { messageId: uuid(), text, attachments: [] } }); const t = follow(threadId); t.sent = at; t.accepted = now() - at; return t; };
const say = async (t, text) => { t.first = 0; t.sent = now(); await request("orchestration.dispatchCommand", { type: "message.dispatch", commandId: uuid(), threadId: t.threadId, createdBy: "user", creationSource: "web", messageId: uuid(), text, attachments: [], modelSelection, dispatchMode: { type: "start_immediately" } }); t.accepted = now() - t.sent; };
const over = (t, n) => until(`turn ${n}`, () => t.runs.size >= n && t.first);
const row = (name, list) => { const s = list.map(Math.round).sort((a, b) => a - b); console.log(name.padEnd(34), "median", String(s[s.length >> 1]).padStart(6), "ms   worst", String(s.at(-1)).padStart(6), "ms"); };
const numbers = (name, ts) => { row(name + ": accepted", ts.map((t) => t.accepted)); row(name + ": first text", ts.map((t) => t.first - t.sent)); row(name + ": turn over", ts.map((t) => [...t.runs.values()].at(-1) - t.sent)); };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const one = await launch("Say hello please"); await over(one, 1); numbers("new chat", [one]); await pause(500);
const later = []; for (let i = 0; i < +alone; i++) { await say(one, "And again"); await over(one, i + 2); later.push({ ...one, runs: new Map(one.runs) }); await pause(300); } numbers("next message", later);
if (many) {
  const ts = await Promise.all(Array.from({ length: many }, (_, i) => launch("Now [[bash]] make a file " + i))); await Promise.all(ts.map((t) => over(t, 1))); numbers(`${many} new chats at once`, ts); await pause(1500);
  await Promise.all(ts.map((t) => say(t, "And again"))); await Promise.all(ts.map((t) => over(t, 2))); numbers(`${many} next messages at once`, ts);
}
process.exit(0);
