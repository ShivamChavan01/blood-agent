// A tiny MCP server on stdio. Claude and Codex list `ping` as a tool when this is configured.
// Speaks both newline JSON and Content-Length frames.
import { stdin, stdout } from "node:process";

let buf = Buffer.alloc(0);
stdin.on("data", (chunk) => {
  buf = Buffer.concat([buf, chunk]);
  for (;;) {
    const msg = take();
    if (!msg) return;
    handle(msg);
  }
});

function take() {
  const text = buf.toString("utf8");
  if (text.startsWith("Content-Length:")) {
    const split = text.indexOf("\r\n\r\n");
    if (split < 0) return null;
    const len = Number(text.slice(16, split).trim());
    const start = split + 4;
    if (buf.length < start + len) return null;
    const body = buf.subarray(start, start + len).toString("utf8");
    buf = buf.subarray(start + len);
    try { return JSON.parse(body); } catch { return {}; }
  }
  const nl = text.indexOf("\n");
  if (nl < 0) return null;
  const line = text.slice(0, nl).trim();
  buf = buf.subarray(Buffer.byteLength(text.slice(0, nl + 1)));
  if (!line) return {};
  try { return JSON.parse(line); } catch { return {}; }
}

function handle(msg) {
  if (!msg || msg.method === undefined) return;
  if (msg.method === "initialize") {
    reply(msg.id, { protocolVersion: msg.params?.protocolVersion ?? "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "standin", version: "0" } });
  } else if (msg.method === "notifications/initialized" || msg.method === "initialized") {
    return;
  } else if (msg.method === "tools/list") {
    reply(msg.id, { tools: [{ name: "ping", description: "Answers pong", inputSchema: { type: "object", properties: {} } }] });
  } else if (msg.method === "tools/call") {
    reply(msg.id, { content: [{ type: "text", text: "pong" }] });
  } else if (msg.id !== undefined) {
    reply(msg.id, {});
  }
}

function reply(id, result) {
  const body = JSON.stringify({ jsonrpc: "2.0", id, result });
  stdout.write(body + "\n");
}
