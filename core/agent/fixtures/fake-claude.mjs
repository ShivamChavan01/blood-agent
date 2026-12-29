// Stands in for Claude Code's stream-json protocol, as recorded from 2.1.336. The words of a
// message choose what happens.
import { spawn } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";

const flag = name => { const i = process.argv.indexOf(name); return i < 0 ? "" : process.argv[i + 1]; };
const copy = process.argv.includes("--fork-session");
const session = (!copy && flag("--resume")) || `session-${process.pid}`;
const resumeAt = flag("--resume-session-at");
let mode = flag("--permission-mode"), model = flag("--model") || "default", effort = flag("--effort") || "default";
let turns = 0, slow = null, waiting = null, deaf = false, n = 0, steerBehavior = "start";

const send = o => process.stdout.write(JSON.stringify({ parent_tool_use_id: null, ...o }) + "\n");
const event = e => send({ type: "stream_event", event: e });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let message = "";
const begin = () => { message = `msg-${++n}`; event({ type: "message_start", message: { id: message } }); };
const delta = (index, text) => event({ type: "content_block_delta", index, delta: { type: "text_delta", text } });
const stop = index => event({ type: "content_block_stop", index });
const assistant = (content, extra = {}) => send({ type: "assistant", message: { id: message, content }, ...extra });
const say = (...parts) => { begin(); for (const p of parts) delta(0, p); assistant([{ type: "text", text: parts.join("") }]); stop(0); };
const result = (extra = {}) => send({ type: "result", subtype: "success", is_error: false, result: "",
  usage: { input_tokens: 3, cache_read_input_tokens: 4, output_tokens: 5 }, ...extra });
const tool = (id, name, input) => assistant([{ type: "tool_use", id, name, input }]);
const toolResult = (id, content, is_error = false, extra = {}) =>
  send({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, content, is_error }] }, ...extra });
const respond = (id, response = {}) => send({ type: "control_response", response: { subtype: "success", request_id: id, response } });

async function turn(text) {
  turns++;
  send({ type: "system", subtype: "init", session_id: session });
  const word = text.split(" ")[0];
  if (word === "hello") say("Hel", "lo ", `pid=${process.pid}`);
  else if (word === "args") say(JSON.stringify({ pid: process.pid, resume: flag("--resume"), resumeAt, copy, mode, model, effort, turns, bypass: process.argv.includes("--allow-dangerously-skip-permissions") }));
  else if (word === "cursor") {
    begin();
    assistant([{ type: "text", text: `turn-${turns}` }], { uuid: `uuid-a-${turns}` });
    send({ type: "assistant", uuid: `uuid-syn-${turns}`, message: { id: message, model: "<synthetic>", content: [{ type: "text", text: "ignored" }] } });
    toolResult("tool-c", "ok", false, { uuid: `uuid-u-${turns}` });
    toolResult("tool-r", "replay", false, { uuid: `uuid-rep-${turns}`, isReplay: true });
    toolResult("tool-s", "synth", false, { uuid: `uuid-usyn-${turns}`, isSynthetic: true });
    stop(0);
  } else if (word === "steer_wait") {
    steerBehavior = text.split(" ")[1] || "start";
    begin();
    let i = 0;
    slow = setInterval(() => delta(0, `s${i++} `), 20);
    return;
  } else if (word === "ask_safe") {
    begin(); tool("tool-s1", "Bash", { command: "git status" });
    waiting = `ask-${n}`;
    send({
      type: "control_request",
      request_id: waiting,
      request: {
        subtype: "can_use_tool",
        tool_name: "Bash",
        input: { command: "git status" },
        tool_use_id: "tool-s1",
        permission_suggestions: [
          { type: "addRules", rules: [{ toolName: "Bash", ruleContent: "git status" }], behavior: "allow", destination: "localSettings" },
          { type: "setMode", mode: "bypassPermissions", destination: "session" },
          { type: "removeRules", rules: [{ toolName: "Bash" }], behavior: "deny", destination: "session" },
          { type: "addDirectories", directories: ["/"], destination: "session" },
          { type: "addRules", rules: [{ toolName: "Bash" }], behavior: "deny", destination: "session" },
        ],
      },
    });
    return;
  } else if (word === "ask_unsafe") {
    begin(); tool("tool-s2", "Bash", { command: "rm -rf /" });
    waiting = `ask-${n}`;
    send({
      type: "control_request",
      request_id: waiting,
      request: {
        subtype: "can_use_tool",
        tool_name: "Bash",
        input: { command: "rm -rf /" },
        tool_use_id: "tool-s2",
        permission_suggestions: [
          { type: "setMode", mode: "bypassPermissions", destination: "session" },
          { type: "replaceRules", rules: [{ toolName: "Bash" }], behavior: "allow", destination: "userSettings" },
        ],
      },
    });
    return;
  } else if (word === "ask_none") {
    begin(); tool("tool-s3", "mcp__t3__ping", {});
    waiting = `ask-${n}`;
    send({
      type: "control_request",
      request_id: waiting,
      request: {
        subtype: "can_use_tool",
        tool_name: "mcp__t3__ping",
        input: {},
        tool_use_id: "tool-s3",
      },
    });
    return;
  } else if (word === "ask_question") {
    begin(); tool("tool-q1", "AskUserQuestion", { questions: [{ question: "Color?", header: "Pick", options: [{ label: "Red", description: "r" }], multiSelect: false }] });
    waiting = `ask-${n}`;
    send({
      type: "control_request",
      request_id: waiting,
      request: {
        subtype: "can_use_tool",
        tool_name: "AskUserQuestion",
        input: { questions: [{ question: "Color?", header: "Pick", options: [{ label: "Red", description: "r" }], multiSelect: false }] },
        tool_use_id: "tool-q1",
      },
    });
    return;
  } else if (word === "ask_empty_q") {
    begin(); tool("tool-q2", "AskUserQuestion", {});
    waiting = `ask-${n}`;
    send({
      type: "control_request",
      request_id: waiting,
      request: {
        subtype: "can_use_tool",
        tool_name: "AskUserQuestion",
        input: {},
        tool_use_id: "tool-q2",
      },
    });
    return;
  } else if (word === "think") {
    begin();
    event({ type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "hmm" } });
    stop(0); delta(1, "done"); stop(1);
  } else if (word === "tool") {
    say("running");
    tool("tool-1", "Bash", { command: "ls" });
    toolResult("tool-1", [{ type: "text", text: "a.txt" }]);
  } else if (word === "big") {
    begin(); tool("tool-2", "Bash", {});
    toolResult("tool-2", "é".repeat(700000), true);
  } else if (word === "ask") {
    begin(); tool("tool-3", "Bash", { command: "rm x" });
    waiting = `ask-${n}`;
    send({ type: "control_request", request_id: waiting, request: { subtype: "can_use_tool", tool_name: "Bash", input: { command: "rm x" }, tool_use_id: "tool-3" } });
    return;
  } else if (word === "slow") {
    begin();
    let i = 0;
    slow = setInterval(() => delta(0, `w${i++} `), 20);
    return;
  } else if (word === "crash") {
    begin(); delta(0, "about to");
    process.stderr.write("boom: something broke\n", () => process.exit(3));
    return;
  } else if (word === "split") {
    begin();
    const line = JSON.stringify({ type: "stream_event", parent_tool_use_id: null, event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "in pieces ✓" } } }) + "\r\n";
    const bytes = Buffer.from(line);
    for (let at = 0; at < bytes.length; at += 17) { process.stdout.write(bytes.subarray(at, at + 17)); await sleep(2); }
    process.stdout.write("this is not json\n");
    delta(0, "x".repeat(3000000));
    stop(0);
  } else if (word === "sub") {
    send({ type: "stream_event", parent_tool_use_id: "task-1", event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "SUBAGENT" } } });
    send({ type: "assistant", parent_tool_use_id: "task-1", message: { id: "s", content: [{ type: "text", text: "SUBAGENT" }] } });
    say("main");
  } else if (word === "fail") {
    message = "msg-f";
    send({ type: "assistant", message: { id: message, model: "<synthetic>", content: [{ type: "text", text: "Not logged in · Please run /login" }] } });
    return result({ is_error: true, result: "Not logged in · Please run /login" });
  } else if (word === "spawn") {
    // Like a tool: its own process group.
    const child = spawn("sleep", ["60"], { detached: true, stdio: "ignore" });
    say(`child=${child.pid} pid=${process.pid}`);
  } else if (word === "server") {
    // Like an MCP server: in our group.
    const child = spawn("sleep", ["60"], { stdio: "ignore" });
    say(`child=${child.pid} pid=${process.pid}`);
  } else if (word === "later") {
    say("started");
    result();
    await sleep(100);
    send({ type: "system", subtype: "init", session_id: session });
    say("the task ended");
  } else if (word === "deafen") {
    deaf = true;
    say(`pid=${process.pid}`);
  } else say(`echo ${text}`);
  result();
}

function control(id, request) {
  if (request.subtype === "set_model") model = request.model;
  if (request.subtype === "set_permission_mode") mode = request.mode;
  if (request.subtype === "apply_flag_settings" && request.settings?.effortLevel) effort = request.settings.effortLevel;
  if (request.subtype === "interrupt") {
    respond(id);
    if (waiting) { send({ type: "control_cancel_request", request_id: waiting }); waiting = null; }
    if (slow) { clearInterval(slow); slow = null; }
    return result({ subtype: "error_during_execution", is_error: true });
  }
  respond(id);
}

let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", data => {
  buffer += data;
  let at;
  while ((at = buffer.indexOf("\n")) >= 0) {
    const line = JSON.parse(buffer.slice(0, at));
    buffer = buffer.slice(at + 1);
    if (deaf) continue;
    if (line.type === "control_request") control(line.request_id, line.request);
    else if (line.type === "control_response") {
      const answer = line.response.response;
      waiting = null;
      toolResult(answer.toolUseID, answer.behavior === "allow" ? "ran" : answer.message, answer.behavior !== "allow");
      say(JSON.stringify({
        behavior: answer.behavior,
        updatedInput: answer.updatedInput ?? null,
        updatedPermissions: answer.updatedPermissions ?? null,
        decisionClassification: answer.decisionClassification ?? null,
      }));
      result();
    } else if (line.uuid && line.priority === "next") {
      if (slow) { clearInterval(slow); slow = null; }
      const text = line.message.content[0].text;
      if (steerBehavior === "start") {
        send({ type: "command_lifecycle", command_uuid: line.uuid, state: "started" });
        say(`steered ${text} uuid=${line.uuid}`);
        result();
      } else if (steerBehavior === "echo") {
        say(`echoed ${text}`);
        result({ user_message_uuids: [line.uuid] });
      } else if (steerBehavior === "cancel") {
        send({ type: "command_lifecycle", command_uuid: line.uuid, state: "cancelled" });
        result();
      } else {
        // Drop silently: manager must emit failed before finished.
        result();
      }
    } else {
      const text = line.message.content[0].text;
      // "mute" stays deaf in every process started in this folder.
      if (text === "mute") writeFileSync("mute", "");
      if (existsSync("mute")) { deaf = true; continue; }
      turn(text);
    }
  }
});
process.stdin.on("end", () => process.exit(0));
