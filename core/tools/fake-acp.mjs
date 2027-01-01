// Stand-alone fake ACP agent for live `probe.mjs` scenarios.
// Select agent with `FAKE_ACP_AGENT=antigravity|cursor|opencode|copilot` or `--agent <name>`.
// Supports the same prompt words as `core/tools/fake-ai.mjs`: [[bash]], [[slow]], [[ask]], [[picture]], [[recall]], [[count]].
// Usage: node core/tools/fake-acp.mjs [--agent <name>] [acp ...]
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import readline from "node:readline";

const agentArgIdx = process.argv.indexOf("--agent");
const agent = (
  (agentArgIdx >= 0 && process.argv[agentArgIdx + 1]) ||
  process.env.FAKE_ACP_AGENT ||
  "antigravity"
).toLowerCase();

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
const replyErr = (id, code, message, data) =>
  send({ jsonrpc: "2.0", id, error: data ? { code, message, data } : { code, message } });
const notify = (sessionId, update) =>
  send({ jsonrpc: "2.0", method: "session/update", params: { sessionId, update } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function askClient(method, params) {
  const id = nextRpc++;
  send({ jsonrpc: "2.0", id, method, params });
  return new Promise((resolve) => pending.set(id, resolve));
}

function defaultState() {
  if (agent === "cursor") return { mode: "agent", model: "auto", effort: "medium" };
  if (agent === "opencode") return { mode: "build", model: "opencode/big-pickle", effort: "" };
  if (agent === "copilot") return { mode: "default", model: "claude-sonnet-5.5", effort: "medium" };
  return { mode: "default", model: "gemini-3.8-flash", effort: "high" };
}

function initResult() {
  if (agent === "cursor") {
    return {
      protocolVersion: 1,
      agentCapabilities: { loadSession: true, promptCapabilities: { image: true, embeddedContext: true }, sessionCapabilities: { resume: {} } },
      authMethods: [{ id: "cursor-login", name: "Log in to Cursor" }],
      agentInfo: { name: "cursor-acp", title: "Cursor", version: "2026.05.09-abc1234" },
    };
  }
  if (agent === "opencode") {
    return {
      protocolVersion: 1,
      agentCapabilities: {
        loadSession: true,
        mcpCapabilities: { http: true, sse: true },
        promptCapabilities: { embeddedContext: true, image: true },
        sessionCapabilities: { close: {}, fork: {}, list: {}, resume: {} },
      },
      authMethods: [{ id: "opencode-login", name: "Login with opencode", description: "Run `opencode auth login` in the terminal" }],
      agentInfo: { name: "OpenCode", version: "1.19.6" },
    };
  }
  if (agent === "copilot") {
    return {
      protocolVersion: 1,
      agentCapabilities: { loadSession: true, promptCapabilities: { image: true, embeddedContext: true }, sessionCapabilities: { resume: {} } },
      authMethods: [{ id: "github-copilot", name: "Sign in with GitHub" }],
      agentInfo: { name: "Copilot", version: "1.0.114" },
    };
  }
  return {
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
  };
}

function sessionReply(s) {
  if (agent === "opencode") {
    return {
      sessionId: s.id,
      configOptions: [
        {
          id: "model",
          category: "model",
          name: "Model",
          type: "select",
          currentValue: s.model,
          options: [
            { value: "opencode/big-pickle", name: "OpenCode/Big Pickle" },
            { value: "opencode/deepseek-v4.1-flash-free", name: "OpenCode/DeepSeek V4.1 Flash Free" },
          ],
        },
        {
          id: "mode",
          category: "mode",
          name: "Session Mode",
          type: "select",
          currentValue: s.mode,
          options: [
            { value: "build", name: "build" },
            { value: "plan", name: "plan" },
          ],
        },
      ],
    };
  }
  if (agent === "cursor") {
    return {
      sessionId: s.id,
      modes: { currentModeId: s.mode, availableModes: [{ id: "agent", name: "Agent" }, { id: "plan", name: "Plan" }] },
      configOptions: [
        {
          id: "model",
          category: "model",
          name: "Model",
          type: "select",
          currentValue: s.model,
          options: [
            { value: "auto", name: "Auto" },
            { value: "composer-2.5", name: "Composer 2.5" },
          ],
        },
        {
          id: "thought_level",
          category: "thought_level",
          name: "Thinking",
          type: "select",
          currentValue: s.effort,
          options: [{ value: "low", name: "Low" }, { value: "medium", name: "Medium" }, { value: "high", name: "High" }],
        },
      ],
    };
  }
  if (agent === "copilot") {
    return {
      sessionId: s.id,
      modes: { currentModeId: s.mode, availableModes: [{ id: "default", name: "Default" }, { id: "plan", name: "Plan" }] },
      configOptions: [
        {
          id: "model",
          category: "model",
          name: "Model",
          type: "select",
          currentValue: s.model,
          options: [
            { value: "auto", name: "Auto" },
            { value: "claude-sonnet-5.5", name: "Claude Sonnet 5.5" },
          ],
        },
        {
          id: "reasoning_effort",
          category: "thought_level",
          name: "Reasoning effort",
          type: "select",
          currentValue: s.effort,
          options: [{ value: "medium", name: "Medium" }, { value: "xhigh", name: "Extra High" }],
        },
      ],
    };
  }
  return {
    sessionId: s.id,
    modes: { currentModeId: s.mode, availableModes: [{ id: "default", name: "Default" }, { id: "plan", name: "Plan" }] },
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
  };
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
    if (agent === "antigravity") {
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
    } else {
      const res = await askClient("elicitation/create", {
        sessionId: s.id,
        mode: "form",
        message: "Which colour?",
        requestedSchema: {
          type: "object",
          properties: { color: { type: "string", title: "Which colour?", enum: ["Red", "Blue"] } },
          required: ["color"],
        },
      });
      say(
        res?.result?.action === "accept"
          ? `You picked ${res.result.content?.color}.`
          : "Question cancelled.",
      );
    }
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
  if (method === "initialize") return reply(id, initResult());
  if (method === "authenticate") return reply(id, {});
  if (method === "session/new") {
    const sid = `${agent === "opencode" ? "ses" : "acp"}-${++nextSession}-${Date.now()}`;
    const s = { id: sid, cwd: params.cwd || process.cwd(), ...defaultState() };
    sessions.set(sid, s);
    return reply(id, sessionReply(s));
  }
  if (method === "session/resume" || method === "session/load") {
    const sid = params.sessionId;
    if (!sessions.has(sid) && saved && !existsSync(`${saved}/${sid}`)) {
      if (agent === "opencode") {
        return replyErr(id, -32603, "Internal error: OpenCode service failure", { service: "session" });
      }
      return replyErr(id, -32002, `Session not found: ${sid}`);
    }
    const s = sessions.get(sid) || {
      id: sid,
      heard: saved ? readFileSync(`${saved}/${sid}`, "utf8") : "",
      cwd: params.cwd || process.cwd(),
      ...defaultState(),
    };
    sessions.set(sid, s);
    return reply(id, sessionReply(s));
  }
  if (method === "session/set_mode") {
    const s = sessions.get(params.sessionId);
    if (s) s.mode = params.modeId;
    return reply(id, {});
  }
  if (method === "session/set_config_option") {
    const s = sessions.get(params.sessionId);
    if (s && params.configId === "model") s.model = params.value;
    if (s && (params.configId === "thought_level" || params.configId === "reasoning_effort")) s.effort = params.value;
    if (s && params.configId === "mode") s.mode = params.value;
    return reply(id, { configOptions: s ? sessionReply(s).configOptions : [] });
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
