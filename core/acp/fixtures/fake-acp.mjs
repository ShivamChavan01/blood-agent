// Stands in for Google Antigravity's ACP server (`agy acp`), following the recorded
// packages/effect-acp/test/fixtures/antigravity-initialize.json handshake.
// Sessions are persisted in FAKE_ACP_HOME so a restarted process can resume them.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import readline from "node:readline";

const home = process.env.FAKE_ACP_HOME || "/tmp/fake-acp-default";
mkdirSync(home, { recursive: true });
const savedPath = (id) => `${home}/${id}.json`;

const version = process.env.FAKE_ACP_VERSION || "agy_acp_server_1.1.1";
const unauth = process.env.FAKE_ACP_UNAUTH === "1";

const sessions = new Map();
const pendingClientRequests = new Map();
const activeTurns = new Map();
let nextSession = 0;
let nextClientId = 1;
let clientCaps = {};

const send = (msg) => process.stdout.write(JSON.stringify(msg) + "\n");
const reply = (id, result) => send({ jsonrpc: "2.0", id, result });
const replyErr = (id, code, message) => send({ jsonrpc: "2.0", id, error: { code, message } });
const notify = (sessionId, update) =>
  send({ jsonrpc: "2.0", method: "session/update", params: { sessionId, update } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function askClient(method, params) {
  const id = nextClientId++;
  send({ jsonrpc: "2.0", id, method, params });
  return new Promise((resolve) => pendingClientRequests.set(id, resolve));
}

function saveSession(s) {
  writeFileSync(
    savedPath(s.id),
    JSON.stringify({ id: s.id, cwd: s.cwd, mode: s.mode, model: s.model, effort: s.effort, turns: s.turns }),
  );
}

const configOptions = (s) => [
  {
    id: "model",
    category: "model",
    name: "Model",
    type: "select",
    currentValue: s.model || "gemini-3.8-flash",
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
    currentValue: s.effort || "high",
    options: [
      { value: "low", name: "Low" },
      { value: "medium", name: "Medium" },
      { value: "high", name: "High" },
    ],
  },
];

const modesState = (s) => ({
  currentModeId: s.mode || "default",
  availableModes: [
    { id: "default", name: "Default" },
    { id: "plan", name: "Plan" },
    { id: "auto", name: "Auto" },
  ],
});

function promptText(blocks) {
  return (Array.isArray(blocks) ? blocks : [])
    .filter((b) => b && b.type === "text" && typeof b.text === "string")
    .map((b) => b.text)
    .join("\n");
}

async function runTurn(rpcId, s, blocks) {
  const text = promptText(blocks);
  const word = text.trim().split(/\s+/)[0] || "";
  const turn = { cancelled: false, steer: null, word, rpcId };
  activeTurns.set(s.id, turn);
  s.turns += 1;
  saveSession(s);

  const sayText = (chunk) =>
    notify(s.id, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: chunk } });
  const sayThink = (chunk) =>
    notify(s.id, { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: chunk } });

  if (word === "hello") {
    sayText("Hel");
    sayText(`lo pid=${process.pid}`);
  } else if (word === "args") {
    sayText(
      JSON.stringify({
        pid: process.pid,
        session: s.id,
        how: s.how,
        turns: s.turns,
        mode: s.mode,
        model: s.model,
        effort: s.effort,
        argv: process.argv.slice(2),
        fsCap: clientCaps.fs || null,
        terminalCap: clientCaps.terminal ?? null,
        forceFile: process.env.AGY_ACP_FORCE_FILE_STORAGE || "",
        noUpdate: process.env.AGY_CLI_DISABLE_AUTO_UPDATE || "",
      }),
    );
  } else if (word === "think") {
    sayThink("hmm");
    sayThink(" ok");
    sayText("done");
  } else if (word === "tool") {
    notify(s.id, {
      sessionUpdate: "tool_call",
      toolCallId: "tc-1",
      title: "Run ls",
      kind: "execute",
      status: "in_progress",
      rawInput: { CommandLine: "ls -la", Description: "List files" },
    });
    notify(s.id, {
      sessionUpdate: "tool_call_update",
      toolCallId: "tc-1",
      kind: "execute",
      status: "completed",
      rawOutput: { combinedOutput: "a.txt\n", exitCode: 0 },
    });
    // Antigravity reports non-zero exitCode as status: "completed".
    notify(s.id, {
      sessionUpdate: "tool_call",
      toolCallId: "tc-2",
      title: "Run false",
      kind: "execute",
      status: "completed",
      rawInput: { CommandLine: "false" },
      rawOutput: { combinedOutput: "boom", exitCode: 1 },
    });
    notify(s.id, {
      sessionUpdate: "tool_call",
      toolCallId: "tc-3",
      title: "Edit file",
      kind: "edit",
      status: "completed",
      content: [{ type: "diff", path: "/w/foo.txt", oldText: "old", newText: "new" }],
    });
    notify(s.id, {
      sessionUpdate: "tool_call",
      toolCallId: "tc-4",
      title: "Write file",
      kind: "edit",
      status: "completed",
      content: [{ type: "diff", path: "/w/new.txt", newText: "hello" }],
    });
    notify(s.id, {
      sessionUpdate: "tool_call",
      toolCallId: "tc-5",
      title: "Run update_steps",
      kind: "other",
      status: "completed",
      rawInput: { steps: [{ title: "Inspect", status: "done" }, { title: "Ship", status: "pending" }] },
    });
    notify(s.id, {
      sessionUpdate: "plan",
      entries: [{ content: "Plan step one", status: "completed", priority: "medium" }],
    });
    notify(s.id, {
      sessionUpdate: "tool_call",
      toolCallId: "tc-6",
      title: "Run mcp_docs_find",
      kind: "other",
      status: "completed",
      rawInput: { query: "blood" },
      rawOutput: { output: "found" },
    });
    sayText("tools-done");
  } else if (word === "big") {
    notify(s.id, {
      sessionUpdate: "tool_call",
      toolCallId: "tc-big",
      title: "Run yes",
      kind: "execute",
      status: "completed",
      rawInput: { CommandLine: "yes" },
      rawOutput: { combinedOutput: "x".repeat(2_000_000), exitCode: 0 },
    });
  } else if (word === "approve" || word === "deny") {
    notify(s.id, {
      sessionUpdate: "tool_call",
      toolCallId: "tc-perm",
      title: "Run rm x",
      kind: "execute",
      status: "pending",
      rawInput: { CommandLine: "rm x" },
    });
    const res = await askClient("session/request_permission", {
      sessionId: s.id,
      toolCall: {
        toolCallId: "tc-perm",
        title: "Run rm x",
        kind: "execute",
        rawInput: { CommandLine: "rm x" },
      },
      options: [
        { optionId: "once", kind: "allow_once", name: "Allow once" },
        { optionId: "always", kind: "allow_always", name: "Allow always" },
        { optionId: "no", kind: "reject_once", name: "Deny" },
      ],
    });
    const outcome = res?.result?.outcome || { outcome: "cancelled" };
    sayText(`outcome=${outcome.outcome}:${outcome.optionId || ""}`);
  } else if (word === "question") {
    const res = await askClient("session/request_permission", {
      sessionId: s.id,
      toolCall: {
        toolCallId: "interaction_1",
        title: "Which colour?",
        kind: "other",
      },
      options: [
        { optionId: "opt_red", kind: "allow_once", name: "Red" },
        { optionId: "opt_blue", kind: "allow_once", name: "Blue" },
      ],
    });
    const outcome = res?.result?.outcome || { outcome: "cancelled" };
    sayText(`choice=${outcome.outcome}:${outcome.optionId || ""}`);
  } else if (word === "stop") {
    sayText("working...");
    for (let i = 0; i < 100 && !turn.cancelled; i++) await sleep(50);
    activeTurns.delete(s.id);
    if (turn.cancelled) {
      return reply(rpcId, { stopReason: "cancelled", usage: { inputTokens: 10, outputTokens: 2, totalTokens: 12 } });
    }
    sayText("finished-late");
  } else if (word === "slow") {
    const tag = text.trim().split(/\s+/)[1] || s.id;
    sayText(`start:${tag} `);
    await sleep(250);
    sayText(`end:${tag}`);
  } else if (word === "crash") {
    sayText("before-crash");
    await sleep(20);
    process.stderr.write("fatal boom\n");
    process.exit(17);
  } else if (word === "image") {
    const imgs = (Array.isArray(blocks) ? blocks : []).filter((b) => b && b.type === "image");
    const desc = imgs.map((b) => `${b.mimeType}:${Buffer.from(b.data, "base64").length}`).join(",");
    sayText(`images=${desc || "none"}`);
  } else if (word === "readfile") {
    const path = text.trim().split(/\s+/)[1] || "sample.txt";
    const ok = await askClient("fs/read_text_file", { sessionId: s.id, path, line: 2, limit: 2 });
    const bad = await askClient("fs/read_text_file", { sessionId: s.id, path: "/etc/hosts" });
    sayText(
      JSON.stringify({
        ok: ok?.result?.content ?? null,
        badCode: bad?.error?.code ?? null,
      }),
    );
  } else if (word === "refusals") {
    const wf = await askClient("fs/write_text_file", { sessionId: s.id, path: "/tmp/x", content: "no" });
    const tr = await askClient("terminal/create", { sessionId: s.id, command: "ls" });
    const un = await askClient("vendor/unknown", { sessionId: s.id });
    send({ jsonrpc: "2.0", method: "vendor/note", params: { anything: true } });
    notify(s.id, { sessionUpdate: "future_update", data: 123 });
    sayText(JSON.stringify({ wf: wf?.error?.code, tr: tr?.error?.code, un: un?.error?.code }));
  } else if (word === "steer") {
    sayText("waiting-steer");
    for (let i = 0; i < 60 && !turn.steer && !turn.cancelled; i++) await sleep(25);
    if (turn.steer) sayText(` steered=${turn.steer}`);
  } else if (word === "handover") {
    // As `agy` does it: a prompt sent mid-turn ends the running one and carries the turn on.
    sayText("waiting-steer");
    for (let i = 0; i < 60 && !turn.steer && !turn.cancelled; i++) await sleep(25);
    await sleep(50);
    sayText(` after=${turn.steer}`);
  } else if (word === "lateedit") {
    notify(s.id, { sessionUpdate: "tool_call", toolCallId: "ed-1", title: "Edit a.txt", kind: "edit", status: "pending" });
    notify(s.id, { sessionUpdate: "tool_call_update", toolCallId: "ed-1", content: [{ type: "diff", path: "/w/a.txt", oldText: "one", newText: "two" }] });
    notify(s.id, { sessionUpdate: "tool_call_update", toolCallId: "ed-1", status: "completed" });
  } else if (word === "onlyno") {
    const res = await askClient("session/request_permission", {
      sessionId: s.id,
      toolCall: { toolCallId: "tc-no", title: "Run rm", kind: "execute", rawInput: { CommandLine: "rm x" } },
      options: [{ optionId: "never", kind: "reject_always", name: "Never" }],
    });
    sayText(`outcome=${res?.result?.outcome?.outcome}`);
  } else if (word === "refusal") {
    activeTurns.delete(s.id);
    return reply(rpcId, { stopReason: "refusal", usage: { inputTokens: 5, outputTokens: 0, totalTokens: 5 } });
  } else {
    sayText(`echo:${text}`);
  }

  activeTurns.delete(s.id);
  reply(turn.rpcId, {
    stopReason: turn.cancelled ? "cancelled" : "end_turn",
    usage: { inputTokens: 120, outputTokens: 30, totalTokens: 150 },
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
    const resolve = pendingClientRequests.get(msg.id);
    if (resolve) {
      pendingClientRequests.delete(msg.id);
      resolve(msg);
    }
    return;
  }
  const { id, method, params = {} } = msg;
  if (method === "initialize") {
    clientCaps = params.clientCapabilities || {};
    return reply(id, {
      protocolVersion: 2,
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
      agentInfo: { name: "antigravity-acp", title: "Google Antigravity", version },
    });
  }
  if (method === "authenticate") {
    if (unauth) return replyErr(id, -32000, "Authentication required");
    return reply(id, {});
  }
  if (method === "session/new") {
    if (unauth) return replyErr(id, -32000, "Authentication required");
    const sid = `sess-${++nextSession}-${process.pid}`;
    const s = { id: sid, cwd: params.cwd || ".", mode: "default", model: "gemini-3.8-flash", effort: "high", turns: 0, how: "new" };
    sessions.set(sid, s);
    saveSession(s);
    return reply(id, { sessionId: sid, modes: modesState(s), configOptions: configOptions(s) });
  }
  if (method === "session/resume" || method === "session/load") {
    const sid = params.sessionId;
    if (!sid || !existsSync(savedPath(sid))) {
      return replyErr(id, -32002, `Session '${sid}' not found`);
    }
    const saved = JSON.parse(readFileSync(savedPath(sid), "utf8"));
    const s = { ...saved, how: method === "session/resume" ? "resume" : "load" };
    sessions.set(sid, s);
    return reply(id, { sessionId: sid, modes: modesState(s), configOptions: configOptions(s) });
  }
  if (method === "session/set_mode") {
    const s = sessions.get(params.sessionId);
    if (!s) return replyErr(id, -32002, "Unknown session");
    s.mode = params.modeId;
    notify(s.id, { sessionUpdate: "current_mode_update", currentModeId: s.mode });
    return reply(id, {});
  }
  if (method === "session/set_config_option") {
    const s = sessions.get(params.sessionId);
    if (!s) return replyErr(id, -32002, "Unknown session");
    if (params.configId === "model") s.model = params.value;
    if (params.configId === "thought_level") s.effort = params.value;
    return reply(id, { configOptions: configOptions(s) });
  }
  if (method === "session/prompt") {
    const s = sessions.get(params.sessionId);
    if (!s) return replyErr(id, -32002, "Unknown session");
    const active = activeTurns.get(s.id);
    if (active) {
      active.steer = promptText(params.prompt);
      if (active.word === "handover") {
        reply(active.rpcId, { stopReason: "end_turn", usage: { inputTokens: 7, outputTokens: 3 } });
        active.rpcId = id;
        return;
      }
      return reply(id, { stopReason: "end_turn" });
    }
    runTurn(id, s, params.prompt);
    return;
  }
  if (method === "session/cancel") {
    const active = activeTurns.get(params.sessionId);
    if (active) active.cancelled = true;
    return;
  }
  if (id !== undefined) {
    replyErr(id, -32601, `Method not found: ${method}`);
  }
});
