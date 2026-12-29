// Stand-alone fake ACP agent (the handshake is that of Antigravity 1.6.3) for live `probe.mjs` scenarios.
// Supports the same prompt words as `core/tools/fake-ai.mjs`: [[bash]], [[slow]], [[ask]], [[picture]], [[recall]], [[count]].
// Usage: node core/tools/fake-acp.mjs [acp ...]
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import readline from "node:readline";

const sessions = new Map();
// What each session heard outlives the process, as it does in the real one.
const saved = process.env.DUMP ? `${process.env.DUMP}.sessions` : "";
if (saved) mkdirSync(saved, { recursive: true });
const pending = new Map();
const active = new Map();
let nextSession = 0;
let nextRpc = 1;

const send = (msg) => process.stdout.write(JSON.stringify(msg) + "\n");
const reply = (id, result) => send({ jsonrpc: "2.0", id, result });
const replyErr = (id, code, message) => send({ jsonrpc: "2.0", id, error: { code, message } });
const notify = (sessionId, update) =>
  send({ jsonrpc: "2.0", method: "session/update", params: { sessionId, update } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function askClient(method, params) {
  const id = nextRpc++;
  send({ jsonrpc: "2.0", id, method, params });
  return new Promise((resolve) => pending.set(id, resolve));
}

function textOf(blocks) {
  return (Array.isArray(blocks) ? blocks : [])
    .filter((b) => b && b.type === "text" && typeof b.text === "string")
    .map((b) => b.text)
    .join("\n");
}

async function runPrompt(rpcId, s, blocks) {
  const text = textOf(blocks);
  const turn = { cancelled: false, rpcId };
  if (process.env.DUMP) appendFileSync(process.env.DUMP, JSON.stringify(blocks).slice(0, 4000) + "\n");
  active.set(s.id, turn);

  const say = (chunk) =>
    notify(s.id, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: chunk } });

  const pictures = (Array.isArray(blocks) ? blocks : [])
    .filter((b) => b && b.type === "image")
    .map((b) => `${b.mimeType} ${Buffer.from(b.data, "base64").length}`);

  s.heard = `${s.heard ?? ""}\n${text}`;
  if (saved) appendFileSync(`${saved}/${s.id}`, `\n${text}`);
  const told = {};
  for (const [, k] of s.heard.matchAll(/Note mark-(\w+)/g)) told[k] = (told[k] ?? 0) + 1;
  const words = text.includes("[[count]]")
    ? `I hold ${Object.entries(told).map(([k, n]) => `${k}:${n}`).join(" ")}.`.split(" ")
    : text.includes("[[recall]]")
    ? `I remember ${[...new Set(s.heard.match(/mark-\w+/g))].join(" ") || "nothing"}.`.split(" ")
    : text.includes("[[picture]]")
    ? `I see ${pictures.join(", ") || "no picture"}.`.split(" ")
    : text.includes("[[slow]]")
      ? Array.from({ length: 400 }, (_, i) => `word${i}`)
      : "Hello from the stand-in model. Here is a **short** answer with `code`.".split(" ");

  for (const w of words) {
    if (turn.cancelled) break;
    say(`${w} `);
    await sleep(30);
  }

  if (!turn.cancelled && text.includes("[[ask]]")) {
    const res = await askClient("session/request_permission", {
      sessionId: s.id,
      toolCall: { toolCallId: `interaction_${Date.now()}`, title: "Which colour?", kind: "other" },
      options: [
        { optionId: "red", kind: "allow_once", name: "Red" },
        { optionId: "blue", kind: "allow_once", name: "Blue" },
      ],
    });
    const outcome = res?.result?.outcome || { outcome: "cancelled" };
    say(outcome.outcome === "selected" ? `You picked ${outcome.optionId}.` : "Question cancelled.");
  }

  if (!turn.cancelled && text.includes("[[bash]]")) {
    const command = "echo made > made.txt && ls";
    const tcId = `tc_${Date.now()}`;
    notify(s.id, {
      sessionUpdate: "tool_call",
      toolCallId: tcId,
      title: "Run bash",
      kind: "execute",
      status: "pending",
      rawInput: { CommandLine: command, Description: "Create a file" },
    });
    const res = await askClient("session/request_permission", {
      sessionId: s.id,
      toolCall: { toolCallId: tcId, title: "Run bash", kind: "execute", rawInput: { CommandLine: command } },
      options: [
        { optionId: "allow_once", kind: "allow_once", name: "Allow once" },
        { optionId: "allow_always", kind: "allow_always", name: "Allow always" },
        { optionId: "reject_once", kind: "reject_once", name: "Deny" },
      ],
    });
    const outcome = res?.result?.outcome || { outcome: "cancelled" };
    if (outcome.outcome === "selected" && outcome.optionId !== "reject_once") {
      let out = "";
      let code = 0;
      try {
        out = execFileSync("sh", ["-c", command], { cwd: s.cwd, encoding: "utf8" });
      } catch (e) {
        out = String(e.stdout || e.stderr || e.message);
        code = e.status || 1;
      }
      notify(s.id, {
        sessionUpdate: "tool_call_update",
        toolCallId: tcId,
        kind: "execute",
        status: code === 0 ? "completed" : "failed",
        rawOutput: { combinedOutput: out, exitCode: code },
      });
    } else {
      notify(s.id, {
        sessionUpdate: "tool_call_update",
        toolCallId: tcId,
        kind: "execute",
        status: "failed",
        rawOutput: { combinedOutput: "Permission denied.", exitCode: 1 },
      });
    }
  }

  active.delete(s.id);
  reply(turn.rpcId, {
    stopReason: turn.cancelled ? "cancelled" : "end_turn",
    usage: { inputTokens: 100, outputTokens: 20, totalTokens: 120 },
  });
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (raw) => {
  if (!raw.trim()) return;
  let msg;
  try {
    msg = JSON.parse(raw);
  } catch {
    return;
  }
  if (!msg.method) {
    const resolve = pending.get(msg.id);
    if (resolve) {
      pending.delete(msg.id);
      resolve(msg);
    }
    return;
  }
  const { id, method, params = {} } = msg;
  if (method === "initialize") {
    return reply(id, {
      protocolVersion: 1,
      agentCapabilities: {
        loadSession: true,
        promptCapabilities: { image: true, audio: true, embeddedContext: true },
        mcpCapabilities: { http: true, sse: true },
        sessionCapabilities: { list: {}, resume: {} },
        auth: { logout: {} },
      },
      authMethods: [
        { id: "oauth-personal", name: "Log in with Google", description: "Log in with your Google account" },
        { id: "gemini-api-key", name: "Gemini API key", description: "Use an API key with Gemini Developer API" },
      ],
      agentInfo: { name: "antigravity-acp", title: "Google Antigravity", version: "1.6.3" },
    });
  }
  if (method === "authenticate") return reply(id, {});
  if (method === "session/new") {
    const sid = `acp-${++nextSession}-${Date.now()}`;
    const s = { id: sid, cwd: params.cwd || process.cwd(), mode: "default", model: "gemini-3.8-flash", effort: "high" };
    sessions.set(sid, s);
    return reply(id, {
      sessionId: sid,
      modes: {
        currentModeId: "default",
        availableModes: [
          { id: "default", name: "Default" },
          { id: "plan", name: "Plan" },
        ],
      },
      configOptions: [
        {
          id: "model",
          category: "model",
          name: "Model",
          type: "select",
          currentValue: s.model,
          options: [
            { value: "gemini-3.8-flash", name: "Gemini 3.8 Flash" },
            { value: "gemini-3.8-pro", name: "Gemini 3.8 Pro" },
          ],
        },
        {
          id: "thought_level",
          category: "thought_level",
          name: "Thinking",
          type: "select",
          currentValue: s.effort,
          options: [
            { value: "low", name: "Low" },
            { value: "medium", name: "Medium" },
            { value: "high", name: "High" },
          ],
        },
      ],
    });
  }
  if (method === "session/resume" || method === "session/load") {
    const sid = params.sessionId;
    if (!sessions.has(sid) && saved && !existsSync(`${saved}/${sid}`)) return replyErr(id, -32002, `Session not found: ${sid}`);
    const s = sessions.get(sid) || { id: sid, heard: saved ? readFileSync(`${saved}/${sid}`, "utf8") : "", cwd: params.cwd || process.cwd(), mode: "default", model: "gemini-3.8-flash", effort: "high" };
    sessions.set(sid, s);
    return reply(id, { sessionId: sid });
  }
  if (method === "session/set_mode") {
    const s = sessions.get(params.sessionId);
    if (s) s.mode = params.modeId;
    return reply(id, {});
  }
  if (method === "session/set_config_option") {
    const s = sessions.get(params.sessionId);
    if (s && params.configId === "model") s.model = params.value;
    if (s && params.configId === "thought_level") s.effort = params.value;
    return reply(id, {});
  }
  if (method === "session/prompt") {
    const s = sessions.get(params.sessionId);
    if (!s) return replyErr(id, -32002, "Unknown session");
    const running = active.get(s.id);
    if (running) {
      // A prompt sent mid-turn ends the running one and carries the turn on.
      reply(running.rpcId, { stopReason: "end_turn" });
      running.rpcId = id;
      return;
    }
    runPrompt(id, s, params.prompt);
    return;
  }
  if (method === "session/cancel") {
    const turn = active.get(params.sessionId);
    if (turn) turn.cancelled = true;
    return;
  }
  if (id !== undefined) replyErr(id, -32601, `Method not found: ${method}`);
});
