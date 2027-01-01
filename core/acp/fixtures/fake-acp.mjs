// Stands in for ACP servers driven by `core/acp`:
// - antigravity (default): Google Antigravity (`agy acp`)
// - cursor: Cursor CLI (`cursor-agent acp`)
// - opencode: OpenCode (`opencode acp`, modeled on captured 1.19.6 handshake)
// - copilot: GitHub Copilot (`copilot --acp`, modeled on t3ref quirks #5293 and #5363)
// Sessions are persisted in FAKE_ACP_HOME so a restarted process can resume them.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import readline from "node:readline";

const home = process.env.FAKE_ACP_HOME || "/tmp/fake-acp-default";
mkdirSync(home, { recursive: true });
const savedPath = (id) => `${home}/${id}.json`;

const agent = (process.env.FAKE_ACP_AGENT || "antigravity").toLowerCase();
const version =
  process.env.FAKE_ACP_VERSION ||
  (agent === "cursor"
    ? "2026.05.09-abc1234"
    : agent === "opencode"
      ? "1.19.6"
      : agent === "copilot"
        ? "1.0.114"
        : "agy_acp_server_1.1.1");
const unauth = process.env.FAKE_ACP_UNAUTH === "1";

const sessions = new Map();
const pendingClientRequests = new Map();
const activeTurns = new Map();
let nextSession = 0;
let nextClientId = 1;
let clientCaps = {};

const send = (msg) => process.stdout.write(JSON.stringify(msg) + "\n");
const reply = (id, result) => send({ jsonrpc: "2.0", id, result });
const replyErr = (id, code, message, data) =>
  send({ jsonrpc: "2.0", id, error: data ? { code, message, data } : { code, message } });
const notify = (sessionId, update) =>
  send({ jsonrpc: "2.0", method: "session/update", params: { sessionId, update } });
const copilotEvent = (sessionId, type, data = {}, agentId) =>
  send({
    jsonrpc: "2.0",
    method: "github.com/copilot/sessionEvent",
    params: agentId ? { sessionId, type, data, agentId } : { sessionId, type, data },
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function askClient(method, params) {
  const id = nextClientId++;
  send({ jsonrpc: "2.0", id, method, params });
  return new Promise((resolve) => pendingClientRequests.set(id, resolve));
}

function defaultState() {
  if (agent === "cursor") {
    return { mode: "agent", model: "auto", effort: "medium", contextWindow: "200k", fastMode: false };
  }
  if (agent === "opencode") {
    return { mode: "build", model: "opencode/big-pickle", effort: "" };
  }
  if (agent === "copilot") {
    return { mode: "default", model: "claude-sonnet-5.5", effort: "medium" };
  }
  return { mode: "default", model: "gemini-3.8-flash", effort: "high" };
}

function saveSession(s) {
  writeFileSync(
    savedPath(s.id),
    JSON.stringify({
      id: s.id,
      cwd: s.cwd,
      mode: s.mode,
      model: s.model,
      effort: s.effort,
      contextWindow: s.contextWindow,
      fastMode: s.fastMode,
      turns: s.turns,
    }),
  );
}

const initializeResult = () => {
  if (agent === "cursor") {
    return {
      protocolVersion: 1,
      agentCapabilities: {
        loadSession: true,
        promptCapabilities: { image: true, embeddedContext: true },
        sessionCapabilities: { resume: {} },
      },
      authMethods: [{ id: "cursor-login", name: "Log in to Cursor" }],
      agentInfo: { name: "cursor-acp", title: "Cursor", version },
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
      authMethods: [
        {
          id: "opencode-login",
          name: "Login with opencode",
          description: "Run `opencode auth login` in the terminal",
        },
      ],
      agentInfo: { name: "OpenCode", version },
    };
  }
  if (agent === "copilot") {
    return {
      protocolVersion: 1,
      agentCapabilities: {
        loadSession: true,
        promptCapabilities: { image: true, embeddedContext: true },
        sessionCapabilities: { resume: {} },
      },
      authMethods: [{ id: "github-copilot", name: "Sign in with GitHub" }],
      agentInfo: { name: "Copilot", version },
    };
  }
  return {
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
  };
};

const configOptions = (s) => {
  if (agent === "cursor") {
    return [
      {
        id: "model",
        category: "model",
        name: "Model",
        type: "select",
        currentValue: s.model || "auto",
        options: [
          { value: "auto", name: "Auto" },
          { value: "composer-2.5", name: "Composer 2.5" },
          { value: "claude-sonnet-5.6", name: "Claude Sonnet 5.6" },
        ],
      },
      {
        id: "thought_level",
        category: "thought_level",
        name: "Thinking",
        type: "select",
        currentValue: s.effort || "medium",
        options: [
          { value: "low", name: "Low" },
          { value: "medium", name: "Medium" },
          { value: "high", name: "High" },
        ],
      },
      {
        id: "context_window",
        category: "context_window",
        name: "Context Window",
        type: "select",
        currentValue: s.contextWindow || "200k",
        options: [
          { value: "200k", name: "200k" },
          { value: "1m", name: "1M" },
        ],
      },
      {
        id: "fast_mode",
        name: "Fast Mode",
        type: "boolean",
        currentValue: Boolean(s.fastMode),
      },
    ];
  }
  if (agent === "opencode") {
    return [
      {
        id: "model",
        name: "Model",
        category: "model",
        type: "select",
        currentValue: s.model || "opencode/big-pickle",
        options: [
          { value: "opencode/big-pickle", name: "OpenCode/Big Pickle" },
          { value: "opencode/deepseek-v4.1-flash-free", name: "OpenCode/DeepSeek V4.1 Flash Free" },
        ],
      },
      {
        id: "mode",
        name: "Session Mode",
        category: "mode",
        type: "select",
        currentValue: s.mode || "build",
        options: [
          { value: "build", name: "build", description: "Default agent." },
          { value: "plan", name: "plan", description: "Plan mode. Disallows all edit tools." },
        ],
      },
    ];
  }
  if (agent === "copilot") {
    return [
      {
        id: "model",
        name: "Model",
        category: "model",
        type: "select",
        currentValue: s.model || "claude-sonnet-5.5",
        options: [
          { value: "auto", name: "Auto" },
          { value: "claude-sonnet-5.5", name: "Claude Sonnet 5.5" },
          { value: "claude-haiku-4.5", name: "Claude Haiku 4.5" },
        ],
      },
      {
        id: "reasoning_effort",
        name: "Reasoning effort",
        category: "thought_level",
        type: "select",
        currentValue: s.effort || "medium",
        options: [
          { value: "medium", name: "Medium" },
          { value: "xhigh", name: "Extra High" },
        ],
      },
    ];
  }
  return [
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
};

// OpenCode 1.19.6 omits top-level `modes` and exposes `mode` via `configOptions`.
const modesState = (s) => {
  if (agent === "opencode") return undefined;
  if (agent === "cursor") {
    return {
      currentModeId: s.mode || "agent",
      availableModes: [
        { id: "agent", name: "Agent" },
        { id: "plan", name: "Plan" },
      ],
    };
  }
  return {
    currentModeId: s.mode || "default",
    availableModes: [
      { id: "default", name: "Default" },
      { id: "plan", name: "Plan" },
      { id: "auto", name: "Auto" },
    ],
  };
};

function sessionReply(s) {
  const out = { sessionId: s.id, configOptions: configOptions(s) };
  const modes = modesState(s);
  if (modes) out.modes = modes;
  return out;
}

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
    sayText(`lo agent=${agent} pid=${process.pid}`);
  } else if (word === "args") {
    sayText(
      JSON.stringify({
        agent,
        pid: process.pid,
        session: s.id,
        how: s.how,
        turns: s.turns,
        mode: s.mode,
        modeVia: s.modeVia || "",
        model: s.model,
        effort: s.effort,
        contextWindow: s.contextWindow || "",
        fastMode: Boolean(s.fastMode),
        configWrites: s.configWrites || [],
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
  } else if (word === "form") {
    const res = await askClient("elicitation/create", {
      sessionId: s.id,
      mode: "form",
      message: "Pick a colour",
      requestedSchema: {
        type: "object",
        properties: {
          color: { type: "string", title: "Colour?", enum: ["red", "green"] },
          confirm: { type: "boolean", title: "Sure?" },
        },
        required: ["color"],
      },
    });
    sayText(`form=${JSON.stringify(res?.result || null)}`);
  } else if (word === "asyncidle") {
    // github/copilot-cli#5293: stale idle before turn_start must be ignored; root idle finishes
    // foreground turn while session/prompt stays open. Subagent idle must also be ignored.
    copilotEvent(s.id, "assistant.idle");
    copilotEvent(s.id, "assistant.turn_start");
    sayText("copilot-ok");
    copilotEvent(s.id, "assistant.idle", {}, "agent-sub");
    await sleep(30);
    copilotEvent(s.id, "assistant.idle");
    // Release the foreground turn slot while the old session/prompt RPC replies late.
    activeTurns.delete(s.id);
    const heldRpcId = turn.rpcId;
    setTimeout(() => reply(heldRpcId, { stopReason: "end_turn" }), 1500);
    return;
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
    return reply(id, initializeResult());
  }
  if (method === "authenticate") {
    if (unauth) return replyErr(id, -32000, "Authentication required");
    return reply(id, {});
  }
  if (method === "session/new") {
    if (unauth) return replyErr(id, -32000, "Authentication required");
    const sid = `${agent === "opencode" ? "ses" : "sess"}-${++nextSession}-${process.pid}`;
    const def = defaultState();
    const s = { id: sid, cwd: params.cwd || ".", ...def, turns: 0, how: "new", configWrites: [] };
    sessions.set(sid, s);
    saveSession(s);
    reply(id, sessionReply(s));
    if (agent === "opencode") {
      notify(sid, {
        sessionUpdate: "available_commands_update",
        availableCommands: [{ name: "init", description: "guided AGENTS.md setup" }],
      });
    }
    return;
  }
  if (method === "session/resume" || method === "session/load") {
    const sid = params.sessionId;
    if (!sid || !existsSync(savedPath(sid))) {
      // Real OpenCode 1.19.6 returns -32603 with data.service === "session" on missing resume.
      if (agent === "opencode") {
        return replyErr(id, -32603, "Internal error: OpenCode service failure", { service: "session" });
      }
      return replyErr(id, -32002, `Session '${sid}' not found`);
    }
    const saved = JSON.parse(readFileSync(savedPath(sid), "utf8"));
    const s = { ...saved, how: method === "session/resume" ? "resume" : "load", configWrites: [] };
    sessions.set(sid, s);
    return reply(id, sessionReply(s));
  }
  if (method === "session/set_mode") {
    const s = sessions.get(params.sessionId);
    if (!s) return replyErr(id, -32002, "Unknown session");
    s.mode = params.modeId;
    s.modeVia = "set_mode";
    notify(s.id, { sessionUpdate: "current_mode_update", currentModeId: s.mode });
    return reply(id, {});
  }
  if (method === "session/set_config_option") {
    const s = sessions.get(params.sessionId);
    if (!s) return replyErr(id, -32002, "Unknown session");
    if (!s.configWrites) s.configWrites = [];
    s.configWrites.push(`${params.configId}=${params.value}`);
    if (params.configId === "model") s.model = params.value;
    if (params.configId === "thought_level" || params.configId === "reasoning_effort") s.effort = params.value;
    if (params.configId === "mode") {
      s.mode = params.value;
      s.modeVia = "set_config_option";
    }
    if (params.configId === "context_window") s.contextWindow = params.value;
    if (params.configId === "fast_mode") s.fastMode = params.value === "true" || params.value === true;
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
