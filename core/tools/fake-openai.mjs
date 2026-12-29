// Stands in for the OpenAI Responses API, for running the real Codex without a plan or a key:
// `node fake-openai.mjs PORT`. A prompt with [[bash]] asks for one command and [[slow]] gives a
// long reply, as `fake-ai.mjs` does; [[sleep]] runs a long command; [[patch]] writes a file,
// [[edit]] then changes and moves it and [[remove]] deletes it; [[ask]] asks a question and
// [[think]] reasons first. [[picture]] says which pictures arrived
// and [[recall]] which marks the user messages held. A key with `bad` in it is refused. DUMP=file records each request.
import http from "node:http";
import { appendFileSync } from "node:fs";

const PATCHES = {
  patch: "*** Add File: patched.txt\n+one\n+two\n",
  edit: "*** Update File: patched.txt\n*** Move to: moved.txt\n@@\n one\n-two\n+three\n",
  remove: "*** Delete File: moved.txt\n",
};
const COMMAND = "echo made > made.txt && ls";

const textOf = item => (Array.isArray(item?.content) ? item.content : []).map(part => part.text ?? "").join("");

// The way this Codex runs commands depends on the model it thinks it talks to.
function commandCall(tools, command) {
  const names = new Set((tools ?? []).map(tool => tool.name ?? tool.type));
  if (names.has("exec_command")) return ["exec_command", { cmd: command }];
  if (names.has("shell_command")) return ["shell_command", { command }];
  return ["shell", { command: ["bash", "-lc", command] }];
}

let serial = 0;

http.createServer(async (request, response) => {
  let raw = "";
  for await (const chunk of request) raw += chunk;
  const json = (status, value) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(value));
  };
  if (request.method === "GET" && request.url.includes("/models")) return json(200, { models: [] });
  if (request.method !== "POST" || !request.url.includes("/responses"))
    return json(404, { error: { type: "not_found_error", message: "not found" } });
  if ((request.headers.authorization ?? "").includes("bad"))
    return json(401, { error: { type: "invalid_request_error", code: "invalid_api_key", message: "Incorrect API key provided." } });
  let body = {};
  try { body = JSON.parse(raw); } catch {}
  if (process.env.DUMP) appendFileSync(process.env.DUMP, JSON.stringify(body) + "\n");

  const input = body.input ?? [];
  const last = input.at(-1);
  const answered = last?.type?.endsWith("_output");
  const prompt = textOf(input.filter(item => item.role === "user").at(-1));
  const wants = word => !answered && prompt.includes(`[[${word}]]`);
  const id = ++serial;

  response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
  const send = (type, data) => response.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  const pause = () => new Promise(resolve => setTimeout(resolve, 30));
  let index = 0;
  const done = item => send("response.output_item.done", { output_index: index++, item });
  send("response.created", { response: { id: `resp_${id}` } });

  if (wants("think")) {
    const item_id = `rs_${id}`;
    send("response.output_item.added", { output_index: index, item: { type: "reasoning", id: item_id, summary: [] } });
    const summary = [];
    for (const [part, text] of ["Looking at it.", "Deciding."].entries()) {
      send("response.reasoning_summary_part.added", { item_id, output_index: index, summary_index: part, part: { type: "summary_text", text: "" } });
      send("response.reasoning_summary_text.delta", { item_id, output_index: index, summary_index: part, delta: text });
      summary.push({ type: "summary_text", text });
    }
    done({ type: "reasoning", id: item_id, summary, encrypted_content: null });
  }

  const words = answered
    ? `The tool answered: ${String(typeof last.output === "string" ? last.output : JSON.stringify(last.output)).slice(0, 200)}`.split(" ")
    : wants("picture")
      ? `I see ${input.filter(item => item.role === "user").at(-1).content.filter(part => part.type === "input_image")
          .map(part => part.image_url.split(";")[0].slice(5)).join(", ") || "no picture"}.`.split(" ")
    : wants("count") // how often it was told each "Note mark-..."
      ? `I hold ${Object.entries([...JSON.stringify(input.filter(item => item.role === "user")).matchAll(/Note mark-(\w+)/g)].reduce((n, [, k]) => ({ ...n, [k]: (n[k] ?? 0) + 1 }), {})).map(([k, n]) => `${k}:${n}`).join(" ")}.`.split(" ")
    : wants("recall")
      ? `I remember ${[...new Set(JSON.stringify(input.filter(item => item.role === "user")).match(/mark-\w+/g))].join(" ") || "nothing"}.`.split(" ")
    : wants("slow")
      ? Array.from({ length: 400 }, (_, i) => `word${i}`)
      : "Hello from the stand-in model. Here is a **short** answer with `code`.".split(" ");
  const item_id = `msg_${id}`;
  send("response.output_item.added", { output_index: index, item: { type: "message", role: "assistant", id: item_id, content: [] } });
  send("response.content_part.added", { item_id, output_index: index, content_index: 0, part: { type: "output_text", text: "" } });
  let text = "";
  for (const word of words) {
    if (response.destroyed) return;
    const delta = `${word} `;
    text += delta;
    send("response.output_text.delta", { item_id, output_index: index, content_index: 0, delta });
    await pause();
  }
  done({ type: "message", role: "assistant", id: item_id, content: [{ type: "output_text", text }] });

  const call = (name, args) => done({ type: "function_call", id: `fc_${id}`, call_id: `call_${id}`, name, arguments: JSON.stringify(args) });
  if (wants("bash")) call(...commandCall(body.tools, COMMAND));
  if (wants("sleep")) call(...commandCall(body.tools, "sleep 25; echo slept"));
  if (wants("ask"))
    call("request_user_input", { questions: [{ id: "colour", header: "Colour", question: "Which colour?",
      options: [{ label: "Red", description: "Warm" }, { label: "Blue", description: "Cool" }] }] });
  for (const [word, change] of Object.entries(PATCHES)) {
    if (!wants(word)) continue;
    const patch = `*** Begin Patch\n${change}*** End Patch\n`;
    if ((body.tools ?? []).some(tool => tool.name === "apply_patch" && tool.type === "custom"))
      done({ type: "custom_tool_call", id: `ct_${id}`, call_id: `call_${id}`, name: "apply_patch", input: patch });
    else call("exec_command", { cmd: `apply_patch <<'EOF'\n${patch}EOF\n` });
  }

  send("response.completed", { response: { id: `resp_${id}`, usage: {
    input_tokens: 100, input_tokens_details: { cached_tokens: 40 },
    output_tokens: 20, output_tokens_details: { reasoning_tokens: 5 }, total_tokens: 120 } } });
  response.end();
}).listen(Number(process.argv[2]) || 4795, "127.0.0.1");
