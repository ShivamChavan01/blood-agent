// COOKIE=.. node fill.mjs URL CWD TITLE TURNS   makes one chat with TURNS rich answers
import { randomUUID as uuid } from "node:crypto";
const [url, cwd, title, turns] = process.argv.slice(2);
const ws = new WebSocket(url.replace("http", "ws") + "/ws?orchestrationProtocol=2", { headers: { cookie: process.env.COOKIE, origin: url } });
await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
let next = 0; const open = new Map();
ws.onmessage = (m) => { for (const f of [].concat(JSON.parse(m.data))) { const h = open.get(f.requestId); if (f._tag === "Chunk") { ws.send(JSON.stringify({ _tag: "Ack", requestId: f.requestId })); for (const v of f.values) h?.on?.(v); } if (f._tag === "Exit") f.exit._tag === "Success" ? h?.ok(f.exit.value) : (console.log(JSON.stringify(f.exit).slice(0,400)), h?.no?.(new Error("failed"))); } };
const request = (tag, payload, on) => new Promise((ok, no) => { const id = next++; open.set(id, { ok, no, on }); ws.send(JSON.stringify({ _tag: "Request", id, tag, payload, headers: [] })); });
const until = async (t) => { const end = Date.now() + 60000; while (!t()) { if (Date.now() > end) { console.log("TIMED OUT"); process.exit(1); } await new Promise((r) => setTimeout(r, 3)); } };
const projects = new Map(); let ready = false;
request("orchestration.subscribeShell", { requestCompletionMarker: true }, (v) => { for (const p of v.snapshot?.projects ?? []) projects.set(p.id, p); if (v.kind === "project.updated") projects.set(v.project.id, v.project); if (v.kind === "synchronized") ready = true; });
await until(() => ready); const mine = () => [...projects.values()].find((p) => p.workspaceRoot === cwd);
if (!mine()) { await request("projects.mutate", { type: "project.create", commandId: uuid(), projectId: uuid(), title: "demo", workspaceRoot: cwd, defaultModelSelection: null }); await until(mine); }
if (title === "project") process.exit(0); const project = mine();
const modelSelection = { instanceId: "claudeAgent", model: "claude-opus-5-6" }, threadId = uuid(), done = new Set(), OVER = ["completed", "failed", "interrupted", "cancelled"];
const text = (i) => i % 5 === 4 ? `[[bash]] please check step ${i}` : `[[rich]] ${i} Explain how step ${i} of the cache works and what could go wrong with it.`;
let i = 0; const events = (v) => { if (v.kind === "event" && v.event.type?.startsWith("run.") && OVER.includes(v.event.payload.status)) done.add(v.event.payload.id); if (v.kind === "snapshot") for (const r of v.projection.runs ?? []) if (OVER.includes(r.status)) done.add(r.id); };
await request("orchestration.launchThread", { commandId: uuid(), creationSource: "web", threadId, projectId: project.id, title, modelSelection, runtimeMode: "full-access", interactionMode: "default", workspaceStrategy: { type: "root", branch: "master" }, initialMessage: { messageId: uuid(), text: text(0), attachments: [] } });
request("orchestration.subscribeThread", { threadId, requestCompletionMarker: true }, events).catch(() => {});
await until(() => done.size >= 1);
for (i = 1; i < +turns; i++) { await request("orchestration.dispatchCommand", { type: "message.dispatch", commandId: uuid(), threadId, createdBy: "user", creationSource: "web", messageId: uuid(), text: text(i), attachments: [], modelSelection, dispatchMode: { type: "start_immediately" } }); await until(() => done.size > i); }
console.log(title, "runs", done.size, threadId); process.exit(0);
