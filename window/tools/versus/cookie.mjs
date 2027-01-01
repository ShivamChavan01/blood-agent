// Gives the open Chrome the sign-in cookie, then loads the page again.
const [port, url] = process.argv.slice(2); const t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page");
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r)); let id = 0; const w = new Map(); ws.onmessage = (m) => { const d = JSON.parse(m.data); w.get(d.id)?.(d); };
const send = (method, params) => new Promise((r) => { w.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
for (const c of process.env.COOKIE.split("; ")) { const i = c.indexOf("="); const r = await send("Network.setCookie", { name: c.slice(0, i), value: c.slice(i + 1), url, httpOnly: true, expires: Date.now() / 1000 + 86400 }); if (!r.result?.success) console.log("cookie refused"); }
await send("Page.navigate", { url: url + "/" }); process.exit(0);
