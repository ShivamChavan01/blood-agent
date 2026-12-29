// Stands in for `codex app-server`'s JSON-RPC lines, in the shapes recorded from Codex 0.174.0.
// The first word of a message chooses what happens. Threads that had a turn are saved in the
// folder FAKE_CODEX_HOME, so a later process can resume them.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

if (process.argv.at(-1) !== "app-server") process.exit(2);

const home = process.env.FAKE_CODEX_HOME;
mkdirSync(home, { recursive: true });
const saved = id => `${home}/${id}`;
const loaded = new Map();
const asks = new Map();
// `ids` names threads and turns, and `serial` items, so tests know the items' names.
let ids = 0, serial = 0, rpc = 0, initialized = false;

const send = message => process.stdout.write(JSON.stringify(message) + "\n");
const reply = (id, result) => send({ id, result });
const refuse = (id, message) => send({ id, error: { code: -32600, message } });
const notify = (method, params) => send({ method, params, emittedAtMs: Date.now() });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function ask(method, params) {
  const id = rpc++;
  send({ method, id, params });
  return new Promise(resolve => asks.set(id, { resolve, params }));
}

async function turn(state, id, turnId, text, params) {
  const here = { threadId: id, turnId };
  const item = `item-${++serial}`;
  const started = object => notify("item/started", { item: object, ...here });
  const completed = object => notify("item/completed", { item: object, ...here });
  const say = (parts, itemId = `msg-${++serial}`) => {
    started({ type: "agentMessage", id: itemId, text: "" });
    for (const delta of parts) notify("item/agentMessage/delta", { itemId, delta, ...here });
    completed({ type: "agentMessage", id: itemId, text: parts.join("") });
  };
  const command = (command, extra) =>
    ({ type: "commandExecution", id: item, command, cwd: state.cwd, status: "inProgress", aggregatedOutput: null, exitCode: null, ...extra });
  const usage = () => {
    state.input += 100;
    state.output += 20;
    notify("thread/tokenUsage/updated", { ...here, tokenUsage: {
      total: { inputTokens: state.input, outputTokens: state.output },
      last: { inputTokens: 100, outputTokens: 20 } } });
  };
  const end = (status = "completed", error = null) => {
    save();
    notify("turn/completed", { threadId: id, turn: { id: turnId, status, error } });
  };
  const save = () => writeFileSync(saved(id), JSON.stringify({ input: state.input, output: state.output }));
  // Codex saves a conversation as soon as its first turn starts.
  save();
  notify("turn/started", { threadId: id, turn: { id: turnId, status: "inProgress" } });
  started({ type: "userMessage", id: `user-${serial}`, content: [] });
  const word = text.split(" ")[0];

  if (word === "hello") say(["Hel", "lo ", `pid=${process.pid}`]);
  else if (word === "args") {
    say([JSON.stringify({ pid: process.pid, thread: id, how: state.how, turns: ++state.turns,
      model: params.model, effort: params.effort, approval: params.approvalPolicy, reviewer: params.approvalsReviewer,
      sandbox: params.sandboxPolicy, collaboration: params.collaborationMode?.mode })]);
  } else if (word === "think") {
    started({ type: "reasoning", id: item, summary: [], content: [] });
    notify("item/reasoning/summaryTextDelta", { itemId: item, delta: "hmm", summaryIndex: 0, ...here });
    notify("item/reasoning/summaryTextDelta", { itemId: item, delta: "so", summaryIndex: 1, ...here });
    completed({ type: "reasoning", id: item, summary: ["hmm", "so"], content: [] });
    completed({ type: "agentMessage", id: `msg-${++serial}`, text: "done" });
  } else if (word === "tool") {
    started(command("/bin/bash -lc ls"));
    completed(command("/bin/bash -lc ls", { status: "completed", aggregatedOutput: "a.txt\n", exitCode: 0 }));
    started(command("false", { id: `${item}b` }));
    completed(command("false", { id: `${item}b`, status: "failed", aggregatedOutput: "", exitCode: 1 }));
    const changes = [
      { path: "/w/new.txt", kind: { type: "add" }, diff: "one\ntwo\n" },
      { path: "/w/old.txt", kind: { type: "update", move_path: null }, diff: "@@ -1,2 +1,2 @@\n same\n-before\n+after\n" },
    ];
    started({ type: "fileChange", id: `${item}c`, changes, status: "inProgress" });
    completed({ type: "fileChange", id: `${item}c`, changes, status: "completed" });
    const mcp = { type: "mcpToolCall", id: `${item}d`, server: "docs", tool: "find", arguments: { q: "x" } };
    started({ ...mcp, status: "inProgress", result: null });
    completed({ ...mcp, status: "completed", result: { content: [{ type: "text", text: "found" }] } });
    started({ type: "webSearch", id: `${item}e`, query: "", action: { type: "other" } });
    completed({ type: "webSearch", id: `${item}e`, query: "blood lang", action: { type: "search" } });
  } else if (word === "big") {
    started(command("yes"));
    completed(command("yes", { status: "completed", aggregatedOutput: "é".repeat(5000000), exitCode: 0 }));
  } else if (word === "approve" || word === "network") {
    started(command("rm x"));
    const answer = await ask("item/commandExecution/requestApproval", { ...here, itemId: item, command: "rm x", cwd: state.cwd,
      reason: null, ...(word === "network" ? { networkApprovalContext: { host: "example.com", protocol: "https" } } : {}) });
    if (answer === undefined) return;
    const yes = answer.decision === "accept" || answer.decision === "acceptForSession";
    completed(command("rm x", { status: yes ? "completed" : "declined", aggregatedOutput: yes ? "removed" : null, exitCode: yes ? 0 : null }));
    say([`decision=${answer.decision}`]);
  } else if (word === "patch") {
    const changes = [{ path: "/w/new.txt", kind: { type: "add" }, diff: "one\n" }];
    started({ type: "fileChange", id: item, changes, status: "inProgress" });
    const answer = await ask("item/fileChange/requestApproval", { ...here, itemId: item, reason: null, grantRoot: null });
    if (answer === undefined) return;
    const yes = answer.decision === "accept" || answer.decision === "acceptForSession";
    completed({ type: "fileChange", id: item, changes, status: yes ? "completed" : "declined" });
    say([`decision=${answer.decision}`]);
  } else if (word === "perms") {
    const answer = await ask("item/permissions/requestApproval", { ...here, itemId: item, permissions: { network: { enabled: true } }, reason: "need net" });
    if (answer === undefined) return;
    say([`perms=${JSON.stringify(answer)}`]);
  } else if (word === "question") {
    const answer = await ask("item/tool/requestUserInput", { ...here, itemId: item, isBlocking: true, questions: [
      { id: "colour", header: "Colour", question: "Which colour?", options: [{ label: "Red", description: "Warm" }, { label: "Blue", description: "Cool" }] },
      { id: "name", header: "Name", question: "What \"name\"?", options: null }] });
    if (answer === undefined) return;
    say([JSON.stringify(answer)]);
  } else if (word === "mcp") {
    const mcp = { type: "mcpToolCall", id: item, server: "docs", tool: "write", arguments: {} };
    started({ ...mcp, status: "inProgress" });
    const answer = await ask("mcpServer/elicitation/request", { threadId: id, turnId, serverName: "docs", mode: "form",
      message: "Allow docs to write?", requestedSchema: { type: "object", properties: {} } });
    if (answer === undefined) return;
    completed({ ...mcp, status: "completed", result: { content: [{ type: "text", text: answer.action }] } });
  } else if (word === "subagent") {
    const child = `child-${++ids}`;
    completed({ type: "collabAgentToolCall", id: item, tool: "spawnAgent", status: "completed", prompt: "look around", receiverThreadIds: [child], senderThreadId: id });
    notify("item/agentMessage/delta", { threadId: child, turnId: "child-turn", itemId: "c1", delta: "SUBAGENT" });
    notify("turn/completed", { threadId: child, turn: { id: "child-turn", status: "completed" } });
    const answer = await ask("item/commandExecution/requestApproval", { threadId: child, turnId: "child-turn", itemId: "c2", command: "make" });
    if (answer === undefined) return;
    say([`decision=${answer.decision}`]);
  } else if (word === "slow" || word === "deaf" || word === "crash" || word === "nosteer") {
    const itemId = `msg-${++serial}`;
    if (word === "deaf") state.deaf = true;
    if (word === "nosteer") state.nosteer = true;
    notify("item/agentMessage/delta", { itemId, delta: "w0 ", ...here });
    if (word === "crash") {
      process.stderr.write("boom: something broke\n", () => process.exit(3));
      return;
    }
    state.activeTurn = turnId;
    state.activeItem = itemId;
    state.slow = setInterval(() => notify("item/agentMessage/delta", { itemId, delta: "w ", ...here }), 20);
    state.end = end;
    return;
  } else if (word === "background") {
    // Like a dev server: still running when its turn ends.
    const child = spawn("sleep", ["60"], { detached: true, stdio: "ignore" });
    started(command("serve"));
    say([`child=${child.pid} pid=${process.pid}`]);
    if (text.includes("brief")) setTimeout(() => completed(command("serve", { status: "completed", exitCode: 0 })), 600);
  } else if (word === "fail") {
    notify("error", { ...here, willRetry: true, error: { message: "Reconnecting... 1/1" } });
    const error = { message: "unexpected status 401 Unauthorized", codexErrorInfo: { httpConnectionFailed: { httpStatusCode: 401 } } };
    notify("error", { ...here, willRetry: false, error });
    return end("failed", error);
  } else say([`echo ${text}`]);
  usage();
  end();
}

function request({ id, method, params }) {
  if (method === "initialize") return reply(id, { userAgent: "fake" });
  if (!initialized) return refuse(id, "Not initialized");
  if (method === "account/read")
    return reply(id, existsSync(`${home}/signed-out`) ? { account: null, requiresOpenaiAuth: true } : { account: { type: "apiKey" }, requiresOpenaiAuth: true });
  if (method === "thread/start" || method === "thread/resume" || method === "thread/fork") {
    if (params.cwd === "/no/such/folder") return refuse(id, "cwd does not exist");
    const fork = method === "thread/fork";
    const thread = (!fork && params.threadId) || `thread-${process.pid}-${++ids}`;
    let usage = { input: 0, output: 0 };
    if (params.threadId) {
      if (!existsSync(saved(params.threadId))) return refuse(id, `no rollout found for thread id ${params.threadId}`);
      usage = JSON.parse(readFileSync(saved(params.threadId), "utf8"));
    }
    const how = fork ? `${method} ${params.threadId} ${params.lastTurnId}` : method;
    loaded.set(thread, { cwd: params.cwd, how, turns: 0, ...usage });
    reply(id, { thread: { id: thread, parentThreadId: null }, model: params.model ?? "default-model" });
    return notify("thread/started", { thread: { id: thread, parentThreadId: null } });
  }
  if (method === "thread/unsubscribe") {
    loaded.delete(params.threadId);
    writeFileSync(`${home}/unsubscribed`, params.threadId);
    return reply(id, { status: "unsubscribed" });
  }
  const state = loaded.get(params.threadId);
  if (!state) return refuse(id, `thread not found: ${params.threadId}`);
  if (method === "turn/start") {
    const turnId = `turn-${process.pid}-${++ids}`;
    const text = params.input[0].text;
    if (text === "late-start") {
      writeFileSync(`${home}/starting`, turnId);
      return setTimeout(() => {
        reply(id, { turn: { id: turnId, status: "inProgress" } });
        turn(state, params.threadId, turnId, "slow", params);
      }, 800);
    }
    reply(id, { turn: { id: turnId, status: "inProgress" } });
    return turn(state, params.threadId, turnId, text, params);
  }
  if (method === "turn/steer") {
    if (state.nosteer) return refuse(id, "turn cannot be steered");
    if (state.activeTurn !== params.expectedTurnId) return refuse(id, `expected active turn ${state.activeTurn}, got ${params.expectedTurnId}`);
    notify("item/agentMessage/delta", { threadId: params.threadId, turnId: params.expectedTurnId, itemId: state.activeItem, delta: `steered:${params.clientUserMessageId}:${params.input[0].text} ` });
    return reply(id, { turnId: params.expectedTurnId });
  }
  if (method === "turn/interrupt") {
    if (state.deaf) return reply(id, {});
    writeFileSync(`${home}/interrupted`, params.turnId);
    clearInterval(state.slow);
    state.activeTurn = null;
    state.nosteer = false;
    for (const [asked, waiting] of asks) {
      if (waiting.params.threadId !== params.threadId) continue;
      asks.delete(asked);
      notify("serverRequest/resolved", { threadId: params.threadId, requestId: asked });
      waiting.resolve(undefined);
    }
    reply(id, {});
    return notify("turn/completed", { threadId: params.threadId, turn: { id: params.turnId, status: "interrupted", error: null } });
  }
  refuse(id, `unknown method ${method}`);
}

let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", data => {
  buffer += data;
  let at;
  while ((at = buffer.indexOf("\n")) >= 0) {
    const message = JSON.parse(buffer.slice(0, at));
    buffer = buffer.slice(at + 1);
    if (message.method === "initialized") initialized = true;
    // "mute" stays deaf in every process started with this home.
    else if (existsSync(`${home}/mute`)) continue;
    else if (message.method) request(message);
    else if (asks.has(message.id)) {
      const waiting = asks.get(message.id);
      asks.delete(message.id);
      notify("serverRequest/resolved", { threadId: waiting.params.threadId, requestId: message.id });
      waiting.resolve(message.result);
    }
  }
});
process.stdin.on("end", () => process.exit(0));
