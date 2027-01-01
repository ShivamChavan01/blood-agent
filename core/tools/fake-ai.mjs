// Stands in for the Anthropic API: streams a short canned reply; a prompt with [[bash]] asks for one tool call.
import http from "node:http";
http.createServer(async(q,r)=>{let raw="";for await(const c of q)raw+=c;
 if(q.url.includes("count_tokens"))return r.setHeader("content-type","application/json"),r.end('{"input_tokens":10}');
 if(!q.url.startsWith("/v1/messages")){r.statusCode=404;return r.end('{"type":"error","error":{"type":"not_found_error","message":"x"}}')}
 let b={};try{b=JSON.parse(raw)}catch{}
if(process.env.DUMP)(await import("node:fs")).appendFileSync(process.env.DUMP,JSON.stringify({n:b.messages?.length,tools:b.tools?.length,names:(b.tools??[]).map(t=>t.name),stream:b.stream,roles:b.messages?.map(m=>m.role+":"+JSON.stringify(m.content).slice(0,220))})+"\n");
const us=(b.messages??[]).filter(m=>m.role==="user").at(-1)?.content;const last=JSON.stringify(Array.isArray(us)?(us.some(x=>x.type==="tool_result")?us.filter(x=>x.type==="tool_result"):us.slice(-1)):us??"");const tool=last.includes("[[bash]]")&&!last.includes("tool_result")&&(b.tools?.length??0)>1;
 const ask=last.includes("[[ask]]")&&!last.includes("tool_result")&&(b.tools?.length??0)>1;
 // [[picture]] says which pictures arrived, so a test can tell that they did.
 const pictures=(Array.isArray(us)?us:[]).filter(x=>x.type==="image").map(x=>x.source.media_type+" "+Buffer.from(x.source.data,"base64").length);
 // [[recall]] says which marks its user messages held, so a test can tell what a conversation remembers.
 const marks=[...new Set(JSON.stringify((b.messages??[]).filter(m=>m.role==="user")).match(/mark-\w+/g))].join(" ")||"nothing";
 // [[count]] says how often it was told each "Note mark-...", so a test can tell that nothing is told twice.
 const told={};for(const [,k] of JSON.stringify((b.messages??[]).filter(m=>m.role==="user")).matchAll(/Note mark-(\w+)/g))told[k]=(told[k]??0)+1;
 // Asked for JSON of a shape, it fills every text in that shape.
 const shape=!last.includes("tool_result")&&(b.tools??[]).find(t=>t.name==="StructuredOutput")?.input_schema?.properties;
 // [[rich]] answers like a real model does, with a heading, a list and code. About 1,200 letters.
 const n=/\[\[rich\]\] (\d+)/.exec(last)?.[1]??0;
 const rich=last.includes("[[rich]]")&&`## Step ${n}: how the cache works\n\nThe request first looks in the **memory cache**. If the entry is missing or older than \`maxAge\`, it reads from disk and refreshes the entry in the background, so the caller never waits for a slow write.\n\n- Entries are keyed by path and revision ${n}\n- A changed file drops *every* entry below it\n- Failed reads are **not** cached, because the next try may work\n\n\`\`\`ts\nexport async function read(path: string, revision = ${n}) {\n  const hit = cache.get(path);\n  if (hit && hit.revision === revision) return hit.value;\n  const value = await disk.read(path);\n  cache.set(path, { value, revision });\n  return value;\n}\n\`\`\`\n\nI checked this with the existing tests and they all pass. One thing to watch is the size limit: with many small files the index itself can become larger than the data it points to, so the limit should count both. The next step is to move the limit into the settings file and to add a test for two callers that ask for the same missing entry at the same moment.`.split(/(?<= )/);
 const slow=last.includes("[[slow]]");const words=rich?rich:JSON.stringify(us??"").includes("[[count]]")?`I hold ${Object.entries(told).map(([k,n])=>k+":"+n).join(" ")}.`.split(" "):JSON.stringify(us??"").includes("[[recall]]")?`I remember ${marks}.`.split(" "):JSON.stringify(us??"").includes("[[picture]]")?("I see "+(pictures.join(", ")||"no picture")+".").split(" "):slow?Array.from({length:400},(_,i)=>"word"+i):("Hello from the stand-in model. Here is a **short** answer with `code`.").split(" ");
 if(!b.stream){r.setHeader("content-type","application/json");return r.end(JSON.stringify({id:"m",type:"message",role:"assistant",model:b.model,content:[{type:"text",text:"Stand-in title"}],stop_reason:"end_turn",stop_sequence:null,usage:{input_tokens:1,output_tokens:1}}))}
 r.setHeader("content-type","text/event-stream");const e=(t,d)=>r.write(`event: ${t}\ndata: ${JSON.stringify({type:t,...d})}\n\n`);
 e("message_start",{message:{id:"msg_"+Date.now(),type:"message",role:"assistant",model:b.model,content:[],stop_reason:null,stop_sequence:null,usage:{input_tokens:100,output_tokens:1}}});
 e("content_block_start",{index:0,content_block:{type:"text",text:""}});
 for(const w of words){e("content_block_delta",{index:0,delta:{type:"text_delta",text:rich?w:w+" "}});await new Promise(s=>setTimeout(s,rich?+(process.env.RICH_MS??8):30))}
 e("content_block_stop",{index:0});
 if(ask){
   const questions=[{question:"Which colour?",header:"Colour",multiSelect:false,options:[{label:"Red",description:"Warm"},{label:"Blue",description:"Cool"}]}];
   e("content_block_start",{index:1,content_block:{type:"tool_use",id:"toolu_"+Date.now(),name:"AskUserQuestion",input:{}}});
   e("content_block_delta",{index:1,delta:{type:"input_json_delta",partial_json:JSON.stringify({questions})}});
   e("content_block_stop",{index:1});
 }
 if(tool){e("content_block_start",{index:1,content_block:{type:"tool_use",id:"toolu_"+Date.now(),name:"Bash",input:{}}});e("content_block_delta",{index:1,delta:{type:"input_json_delta",partial_json:JSON.stringify({command:"echo made > made.txt && ls",description:"Create a file"})}});e("content_block_stop",{index:1})}
 if(shape){
   e("content_block_start",{index:1,content_block:{type:"tool_use",id:"toolu_"+Date.now(),name:"StructuredOutput",input:{}}});
   e("content_block_delta",{index:1,delta:{type:"input_json_delta",partial_json:JSON.stringify(Object.fromEntries(Object.keys(shape).map(k=>[k,"Stand-in "+k])))}});
   e("content_block_stop",{index:1});
 }
 e("message_delta",{delta:{stop_reason:(tool||ask||shape)?"tool_use":"end_turn",stop_sequence:null},usage:{output_tokens:20}});e("message_stop",{});r.end();
}).listen(+process.argv[2]||4795,"127.0.0.1");
