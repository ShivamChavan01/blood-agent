// Asks a running core the given requests in plain form and prints the answers, one JSON object a line.
// node record.mjs URL TOKEN '[["subscribeServerConfig",{}],["server.getSettings",{}]]'
const [url, token, list] = process.argv.slice(2);
const auth = await fetch(url + "/api/auth/browser-session", { method: "POST", headers: { "content-type": "application/json", origin: url }, body: JSON.stringify({ credential: token }) });
if (!auth.ok) { console.log("sign-in failed", auth.status, await auth.text()); process.exit(1); }
const cookie = auth.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
const ws = new WebSocket(url.replace("http", "ws") + "/ws?orchestrationProtocol=2", { headers: { cookie, origin: url } });
await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error("WebSocket refused")); });
const asked = JSON.parse(list);
ws.onmessage = (m) => { for (const f of [].concat(JSON.parse(m.data))) { console.log(JSON.stringify({ tag: asked[f.requestId]?.[0], ...f })); if (f._tag === "Chunk") ws.send(JSON.stringify({ _tag: "Ack", requestId: f.requestId })); } };
asked.forEach(([tag, payload], id) => ws.send(JSON.stringify({ _tag: "Request", id, tag, payload, headers: [] })));
setTimeout(() => process.exit(0), 4000);
