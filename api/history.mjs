// One read-only Base index page per request. The caller cannot select an
// upstream host, method, credentials or arbitrary JSON-RPC arguments.
const fields = ["blockNumber","blockHash","transactionIndex","timeStamp","hash","from","to","value",
  "contractAddress","type","traceId","isError","errCode","tokenID","tokenValue","tokenSymbol","tokenDecimal"];
const methods = {tx:"get_transactions",internal:"get_internal_transactions",
  erc20:"get_token_transfers",erc721:"get_token_transfers",erc1155:"get_token_transfers"};

export function argumentsFor(body) {
  const {address,feed,start,end,page,size}=body || {};
  if (typeof address!=="string" || !/^0x[0-9a-f]{40}$/.test(address) ||
      typeof feed!=="string" || !Object.hasOwn(methods,feed) ||
      ![start,end,page,size].every(Number.isSafeInteger) || start<0 || end<start || end>2147483647 ||
      page<1 || ![25,50,100,200].includes(size) || page*size>10000) return null;
  return {name:methods[feed],arguments:{address,chainid:"8453",startblock:start,endblock:end,
    page,offset:size,sort:"desc",...(feed.startsWith("erc") ? {standard:feed} : {})}};
}

export function decode(text) {
  const line=text.split(/\r?\n/).find(s=>s.startsWith("data:"));
  const envelope=JSON.parse(line ? line.slice(5) : text);
  const content=envelope.result?.content?.find(c=>c.type==="text");
  if (!content) return {status:502};
  const data=JSON.parse(content.text);
  if (data.ok!==true || envelope.result.isError || !Array.isArray(data.result)) {
    const message=String(data.error || data.message || "");
    return {status:/rate limit|too many|quota/i.test(message) ? 429 :
      /timeout|time out|smaller|window|too large/i.test(message) ? 413 : 502};
  }
  if (data.status!=="1" && !(data.status==="0" && !data.result.length && /no (transactions|records|transfers)/i.test(data.message))) {
    return {status:502};
  }
  return {status:200,items:data.result.map(item=>Object.fromEntries(fields.filter(k=>
    typeof item[k]==="string" && item[k].length<=256).map(k=>[k,item[k]])))};
}

export default async function handler(req,res) {
  res.setHeader("Cache-Control","private, no-store");
  res.setHeader("Vary","Origin");
  const origin=req.headers.origin;
  if (origin!=="https://anshajid.github.io" && origin!=="http://127.0.0.1:8787") {
    res.statusCode=403;
    return res.end();
  }
  res.setHeader("Access-Control-Allow-Origin",origin);
  res.setHeader("Access-Control-Allow-Headers","Content-Type");
  res.setHeader("Access-Control-Allow-Methods","POST, OPTIONS");
  res.setHeader("Access-Control-Expose-Headers","Retry-After");
  res.setHeader("Access-Control-Max-Age","600");
  const send=(status,items)=>{
    res.statusCode=status;
    res.setHeader("Content-Type","application/json");
    res.end(JSON.stringify(items ? {items} : {status}));
  };
  if (req.method==="OPTIONS") { res.statusCode=204; return res.end(); }
  if (req.method!=="POST") return send(405);
  if (!/^application\/json\b/i.test(req.headers["content-type"]) || Number(req.headers["content-length"])>512) return send(400);
  const params=argumentsFor(req.body);
  if (!params) return send(400);
  try {
    const response=await fetch("https://mcp-keyless.etherscan.io/mcp",{
      method:"POST",redirect:"error",signal:AbortSignal.timeout(18000),
      headers:{"Content-Type":"application/json",Accept:"application/json, text/event-stream"},
      body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params})
    });
    const wait=response.headers.get("retry-after");
    if (wait) res.setHeader("Retry-After",wait);
    if (!response.ok) return send([413,429,503,504].includes(response.status)?response.status:502);
    if (Number(response.headers.get("content-length"))>16000000) return send(413);
    const {status,items}=decode(await response.text());
    if (status===429 && !wait) res.setHeader("Retry-After","5");
    return send(status,items);
  } catch (err) { return send(err.name==="TimeoutError" ? 504 : 502); }
}
