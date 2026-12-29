// node drive.mjs URL OUT steps.json : runs steps in headless Chrome and records HTTP and WebSocket traffic.
import {spawn} from "node:child_process";import {writeFileSync,mkdirSync,readFileSync,rmSync} from "node:fs";
const [url,out,stepsFile]=process.argv.slice(2);const steps=JSON.parse(readFileSync(stepsFile));if(!process.env.KEEP)rmSync(out+"/profile",{recursive:true,force:true});mkdirSync(out,{recursive:true});
const port=9400+process.pid%300;const chrome=spawn("google-chrome",["--headless=new",`--remote-debugging-port=${port}`,"--no-first-run","--no-sandbox","--window-size=1440,900",`--user-data-dir=${process.env.PROFILE||out+"/profile"}`,"about:blank"],{stdio:"ignore"});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let T;for(let i=0;i<60;i++){try{T=await(await fetch(`http://127.0.0.1:${port}/json`)).json();break}catch{await sleep(200)}}
const ws=new WebSocket(T.find(t=>t.type==="page").webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
let id=0;const wait=new Map(),log=[],reqs=new Map(),t0=Date.now();const send=(m,p={})=>new Promise(r=>{wait.set(++id,r);ws.send(JSON.stringify({id,method:m,params:p}))});
ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id){wait.get(d.id)?.(d.result);return}const at=Date.now()-t0,p=d.params;
 if(d.method==="Network.requestWillBeSent")reqs.set(p.requestId,{at,method:p.request.method,url:p.request.url,body:p.request.postData,reqHeaders:p.request.headers});
 if(d.method==="Network.responseReceived")Object.assign(reqs.get(p.requestId)??{},{status:p.response.status,mime:p.response.mimeType,headers:p.response.headers});
 if(d.method==="Network.webSocketCreated")log.push({at,dir:"open",data:p.url});if(d.method==="Network.webSocketClosed")log.push({at,dir:"close",data:""});
 if(d.method==="Network.webSocketFrameSent")log.push({at,dir:"up",data:p.response.payloadData});if(d.method==="Network.webSocketFrameReceived")log.push({at,dir:"down",data:p.response.payloadData});
 if(d.method==="Runtime.exceptionThrown")log.push({at,dir:"error",data:JSON.stringify(p.exceptionDetails).slice(0,900)});
 if(d.method==="Runtime.consoleAPICalled"&&["error","warning"].includes(p.type))log.push({at,dir:"console",data:p.args.map(a=>a.value??a.description??"").join(" ").slice(0,900)})};
for(const n of ["Network","Page","Runtime"])await send(n+".enable");
const ev=async e=>(await send("Runtime.evaluate",{expression:e,awaitPromise:true,returnByValue:true}))?.result?.value;
const shot=async n=>writeFileSync(`${out}/${n}.png`,Buffer.from((await send("Page.captureScreenshot",{format:"png"})).data,"base64"));
if(process.env.COOKIE)for(const c of process.env.COOKIE.split("; ")){const i=c.indexOf("=");await send("Network.setCookie",{name:c.slice(0,i),value:c.slice(i+1),url,httpOnly:true})}
await send("Page.navigate",{url});
for(const s of steps){const [k,v]=Object.entries(s)[0];
 if(k==="wait")await sleep(v);if(k==="shot")await shot(v);if(k==="mark")log.push({at:Date.now()-t0,dir:"mark",data:v});if(k==="text")console.log((await ev("document.body.innerText"))?.slice(0,v));if(k==="eval")console.log(JSON.stringify(await ev(v)));
 if(k==="until"){let ok;for(let i=0;i<60&&!(ok=await ev(`document.body.innerText.includes(${JSON.stringify(v)})`));i++)await sleep(250);if(!ok)console.log("NOT FOUND:",v)}
 if(k==="click"){const r=await ev(`(()=>{const v=${JSON.stringify(v)};const e=[...document.querySelectorAll("button,a,[role=button],[role=menuitem],[role=option]")].find(x=>x.offsetParent&&(x.innerText.trim()===v||x.getAttribute("aria-label")===v));if(!e)return null;const b=e.getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})()`);if(!r){console.log("NO BUTTON:",v);continue}for(const t of ["mousePressed","mouseReleased"])await send("Input.dispatchMouseEvent",{type:t,x:r[0],y:r[1],button:"left",clickCount:1})}
 if(k==="focus")await ev(`document.querySelector(${JSON.stringify(v)})?.focus()`);if(k==="type")await send("Input.insertText",{text:v});
 if(k==="key")for(const t of ["keyDown","keyUp"])await send("Input.dispatchKeyEvent",{type:t,key:v,code:v,windowsVirtualKeyCode:v==="Enter"?13:27,text:t==="keyDown"&&v==="Enter"?"\r":undefined});}
const hs=[];for(const [rid,r] of reqs){if(/\/api\/|\.well-known|\/oauth/.test(r.url)&&!/traces/.test(r.url)){const b=await send("Network.getResponseBody",{requestId:rid});r.response=b?.body?.slice(0,30000);hs.push(r)}}
writeFileSync(`${out}/frames.jsonl`,log.map(l=>JSON.stringify(l)).join("\n"));writeFileSync(`${out}/http.json`,JSON.stringify(hs,null,1));console.log(JSON.stringify({frames:log.length,http:hs.length}));chrome.kill();await sleep(300);process.exit(0);
