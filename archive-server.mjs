// Optional local mode. Serve only the built explorer assets on loopback.
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import handler from "./api/history.mjs";

const host="127.0.0.1:8787";
const server=createServer(async (req,res)=>{
  if (req.headers.host!==host) { res.writeHead(403).end(); return; }
  try {
    if (req.url==="/api/history") {
      let body="";
      for await (const part of req) {
        body+=part;
        if (body.length>512) { res.writeHead(413).end(); return; }
      }
      req.body=JSON.parse(body||"{}");
      return await handler(req,res);
    }
    const file=req.url==="/" ? "index.html" : req.url.slice(1);
    if (!/^(index|route|missing|empty|alternate)\.html$|^(chain|base|history|scan|bridges|app)\.js$|^(route|missing|empty|alternate)\.tcb$/.test(file)) {
      res.writeHead(404).end();return;
    }
    const bytes=await readFile(new URL("./out/showcase/"+file,import.meta.url));
    res.setHeader("Content-Type",file.endsWith(".js")?"text/javascript":file.endsWith(".html")?"text/html; charset=utf-8":"application/octet-stream");
    res.end(bytes);
  } catch {res.writeHead(400).end("Build the explorer with python showcase.py before starting local mode.");}
});
server.listen(8787,"127.0.0.1",()=>console.log("TraceCheck at http://"+host));
if (process.argv.includes("--idle-exit")) {
  let timer;
  const reset=()=>{
    clearTimeout(timer);
    timer=setTimeout(()=>server.close(),2*60*60*1000);
  };
  server.on("request",reset);
  reset();
}
