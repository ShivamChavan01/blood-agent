// PLAYWRIGHT_AT=folder with playwright-core  node cards.mjs cards.json OUTDIR : draws each card as a 1600x900 picture at double size
import { createRequire } from "node:module"; import fs from "node:fs";
const { chromium } = createRequire(process.env.PLAYWRIGHT_AT + "/")("playwright-core");
const [file, out] = process.argv.slice(2); const { foot, cards } = JSON.parse(fs.readFileSync(file)); fs.mkdirSync(out, { recursive: true });
const T3 = "#e76624", OURS = "#338ced", fmt = (n) => n.toLocaleString("en-US", { minimumFractionDigits: top1 ? 1 : 0 });
let top1 = false;
const html = (c) => { top1 = c.unit === "s"; const top = c.top, n = c.rows.length, h = Math.min(34, Math.floor(430 / n / 2.9));
  const bar = (v, color) => `<div class="b"><i style="width:${Math.max(0.35, v / top * 100)}%;height:${h}px;background:${color}"></i><b style="font-size:${Math.min(34, h + 4)}px">${fmt(v)}<small> ${c.unit}</small></b></div>`;
  return `<!doctype html><meta charset=utf8><style>*{box-sizing:border-box;margin:0}body{width:1600px;height:900px;background:#111113;color:#f2f2f3;font-family:Lato,"Noto Sans",sans-serif;padding:64px 76px 48px;display:flex;flex-direction:column}
h1{font-size:60px;font-weight:800;letter-spacing:-1px;line-height:1.1}h2{font-size:28px;font-weight:400;color:#a9a9b0;margin-top:14px}
.k{display:flex;gap:36px;margin-top:30px;font-size:26px;color:#d5d5da}.k i{display:inline-block;width:20px;height:20px;border-radius:4px;margin-right:12px;vertical-align:-2px}
.p{flex:1;display:flex;flex-direction:column;justify-content:space-evenly;margin-top:14px}.r{display:grid;grid-template-columns:400px 1fr;align-items:center;gap:28px}.n{text-align:right;font-size:28px;line-height:1.25}.n em{display:block;font-style:normal;font-size:21px;color:#a9a9b0;margin-top:3px}
.g{border-left:2px solid #3a3a40;padding:3px 190px 3px 0}.b{display:flex;align-items:center;margin:3px 0}.b i{display:block;flex:none;border-radius:0 5px 5px 0}.b b{margin-left:14px;font-weight:700;white-space:nowrap}.b small{font-weight:400;color:#a9a9b0;font-size:.72em}
footer{font-size:20px;color:#a0a0a8;line-height:1.45;border-top:1px solid #2c2c31;padding-top:18px}</style>
<h1>${c.title}</h1><h2>${c.sub}</h2><div class=k><span><i style="background:${T3}"></i>T3 Code</span><span><i style="background:${OURS}"></i>${c.ours ?? "Rewritten in Blood"}</span></div>
<div class=p>${c.rows.map(([name, note, a, b]) => `<div class=r><div class=n>${name}${note ? `<em>${note}</em>` : ""}</div><div class=g>${bar(a, T3)}${bar(b, OURS)}</div></div>`).join("")}</div><footer>${c.foot ? c.foot + " " : ""}${foot}</footer>`; };
const d = process.env.HOME + "/.cache/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-linux64/";
const b = await chromium.launch({ executablePath: d + fs.readdirSync(d).find((f) => f.startsWith("chrome-headless-shell") || f === "headless_shell") });
const p = await b.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 });
for (const c of cards) { await p.setContent(html(c)); const over = await p.evaluate(() => [document.documentElement.scrollHeight, document.documentElement.scrollWidth]); if (over[0] > 900 || over[1] > 1600) console.log("TOO BIG", c.name, over); await p.screenshot({ path: `${out}/${c.name}.png` }); console.log(c.name); }
await b.close();
