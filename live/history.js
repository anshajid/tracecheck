/* Complete the selected wallet's indexed feeds against a fixed upper block.
   A missing page, an invalid cursor or a failed request never advances coverage. */
const WalletHistory = (() => {
  "use strict";
  const C=typeof module!=="undefined" ? require("./chain.js") : Chain;
  const actions={tx:"txlist",internal:"txlistinternal",erc20:"tokentx",erc721:"tokennfttx",erc1155:"token1155tx"};
  const labels={tx:"Transactions",internal:"Internal",erc20:"ERC-20",erc721:"ERC-721",erc1155:"ERC-1155",nft:"NFTs"};
  const size=200;
  const fail=(message,status)=>Object.assign(new Error(message),{status});
  const block=n=>/^\d+$/.test(String(n)) && Number.isSafeInteger(Number(n)) ? Number(n) : null;
  const finished=scan=>scan.feeds.every(f=>!f.pending.length);
  function create(key,id,head,via) {
    if (!C.addr(key) || !C.networks[id] || block(head)===null) throw Error("Invalid history scope.");
    const names=id===8453?Object.keys(actions):["tx","internal","erc20","nft"];
    return {key,id,head,via,started:Date.now(),pages:0,next:0,skipped:0,records:0,
      feeds:names.map(name=>({name,count:0,pending:id===8453 ? [{start:0,end:head,page:1,size}] : [{}]}))};
  }
  async function anchor(id,signal) {
    const url="https://"+C.networks[id].rpc+"-rpc.publicnode.com";
    for (const tag of ["finalized","latest"]) {
      try {
        const r=await C.request(url,signal,{id:1,jsonrpc:"2.0",method:"eth_getBlockByNumber",params:[tag,false]});
        if (r.id===1 && C.hash(r.result?.hash) && /^0x[0-9a-f]+$/i.test(r.result.number)) {
          return {number:Number(r.result.number),hash:C.hash(r.result.hash),tag};
        }
      } catch {signal.throwIfAborted();}
    }
    throw Error("Could not pin the network head. Retry the scan.");
  }
  async function baseItems(scan,feed,range,options,signal) {
    const address=scan.key;
    let items;
    if (scan.via==="Etherscan API") {
      const {start,end,page,size}=range;
      const params=new URLSearchParams({chainid:8453,module:"account",action:actions[feed.name],address,
        startblock:start,endblock:end,sort:"desc",offset:size,page,apikey:options.apiKey});
      const data=await C.request("https://api.etherscan.io/v2/api?"+params,signal,null,22000);
      if (data.status==="1" || (data.status==="0" && /no (transactions|records|transfers)/i.test(data.message))) items=data.result;
      else if (/rate limit|too many|quota/i.test(data.result)) throw fail("Provider rate limit.",429);
      else if (/timeout|window|smaller/i.test(data.result)) throw fail("Reduce the query window.",413);
      else throw fail("Etherscan declined the request. Check the key and Base plan.",403);
    } else {
      const data=await C.request(options.endpoint,signal,{address,feed:feed.name,...range},23000).catch(err=>{
        if (err instanceof TypeError) throw Error("Start the local helper or open the local edition, then resume.");
        throw err;
      });
      items=data.items;
    }
    if (!Array.isArray(items) || items.length>range.size) throw Error("Unexpected index response.");
    return items;
  }
  function normalize(item,name,key) {
    let e;
    if (name==="internal") {
      if (item.isError==="1" || item.errCode || item.value==="0" ||
          ["delegatecall","staticcall","callcode"].includes(item.type)) return false;
      if (!/^\d+(_\d+)*$/.test(item.traceId)) return null;
      const path=item.traceId.split("_").map(Number);
      if (!path.every(Number.isSafeInteger)) return null;
      e=C.internal({type:item.type,transaction_hash:item.hash,block_hash:item.blockHash,block_number:item.blockNumber,
        transaction_index:item.transactionIndex,from:{hash:item.from},to:{hash:item.to},created_contract:{hash:item.contractAddress},
        value:item.value,success:item.isError==="0",index:1});
      if (e) Object.assign(e,{timestamp:Number(item.timeStamp)*1000,tracePath:path,index:null});
    } else {
      const nft=name==="erc721" || name==="erc1155";
      e=C.transfer({...item,value:nft ? (name==="erc721"?"1":item.tokenValue) : item.value},name!=="tx",true);
      if (e && nft) {
        if (!/^\d{1,78}$/.test(item.tokenID) || BigInt(item.tokenID)>=2n**256n) return null;
        Object.assign(e,{standard:labels[name],tokenId:BigInt(item.tokenID).toString(),decimals:0});
      }
    }
    if (!e || e.block===null || (e.from!==key && e.to!==key)) return null;
    return C.onChain(e,8453);
  }
  // Drop the last block of a full page and fetch it again in its entirety.
  // This avoids splitting equal-block events or deduplicating identical log rows.
  function consume(items,range) {
    const {start,end,page,size}=range;
    let last=end;
    for (const x of items) {
      const n=block(x.blockNumber);
      if (n===null || n<start || n>last) throw Error("Out-of-range or unordered history. Retry this page.");
      last=n;
    }
    if (items.length<size) return {accepted:items,pending:[]};
    if (Number(items[0].blockNumber)!==last) {
      return {accepted:items.filter(x=>Number(x.blockNumber)>last),pending:[{...range,end:last,page:1}]};
    }
    if ((page+1)*size>10000) throw Error("This single block exceeds the index page ceiling. Coverage remains partial.");
    const pending=[{...range,start:last,end:last,page:page+1}];
    if (last>start) pending.push({...range,end:last-1,page:1});
    return {accepted:items,pending};
  }
  function split(range) {
    if (range.page!==1) return null;
    if (range.size>25) return [{...range,size:range.size/2}];
    if (range.start===range.end) return null;
    const mid=Math.floor((range.start+range.end)/2);
    return [{...range,start:mid+1},{...range,end:mid}];
  }
  async function step(current,options,signal) {
    const scan=structuredClone(current);
    while (!scan.feeds[scan.next].pending.length && !finished(scan)) scan.next=(scan.next+1)%scan.feeds.length;
    if (finished(scan)) throw Error("Already at the end of all feeds.");
    const feed=scan.feeds[scan.next], range=feed.pending.shift();
    let rows=[];
    if (scan.id===8453) {
      let items;
      try {items=await baseItems(scan,feed,range,options,signal);}
      catch (error) {
        const smaller=[413,504].includes(error.status) && split(range);
        if (!smaller) throw error;
        feed.pending.unshift(...smaller);
        return {scan,rows};
      }
      const {accepted,pending}=consume(items,range);
      feed.pending.unshift(...pending);
      for (const item of accepted) {
        const e=normalize(item,feed.name,scan.key);
        if (e) rows.push(e);
        else if (e===null) scan.skipped++;
      }
    } else {
      const spec={strict:true,cursor:range.cursor,token:["erc20","nft"].includes(feed.name),
        collectibles:feed.name==="nft",calls:feed.name==="internal"};
      const p=await C.page(scan.key,spec,signal,scan.id);
      if (p.next) {
        const cursor=p.next.cursor;
        const signature=JSON.stringify(Object.entries(cursor).sort());
        if ((!p.rows.length && !p.skipped && !spec.calls) || feed.recent?.includes(signature)) throw Error("Index cursor stalled. Coverage remains partial.");
        feed.recent=[...(feed.recent||[]).slice(-7),signature];
        feed.pending.push({cursor});
      }
      rows=p.rows.filter(e=>e.block!==null && e.block<=scan.head);
      scan.skipped+=p.skipped;
    }
    scan.pages++;
    scan.next=(scan.next+1)%scan.feeds.length;
    feed.count+=rows.length;
    scan.records+=rows.length;
    return {scan,rows};
  }
  function sleep(ms,signal) {
    signal.throwIfAborted();
    return new Promise((resolve,reject)=>{
      const stop=()=>{ clearTimeout(timer);reject(signal.reason); };
      const timer=setTimeout(()=>{signal.removeEventListener("abort",stop);resolve();},ms);
      signal.addEventListener("abort",stop,{once:true});
    });
  }
  async function retry(task,signal,progress,wait=sleep) {
    for (let n=0;;n++) {
      signal.throwIfAborted();
      try { return await task(); }
      catch(err) {
        signal.throwIfAborted();
        const transient=[408,429,500,502,503,504,529].includes(err.status) ||
          err instanceof TypeError || err.name==="AbortError" || err.name==="TimeoutError";
        if (!transient || n>=5) throw err;
        const delay=Math.max(err.retryMs || 0,Math.min(60000,2000*2**n));
        if (delay>600000) throw Error("Provider requested a long cooldown. Resume later.");
        progress("Provider busy · retry "+(n+1)+"/5 in "+Math.ceil(delay/1000)+"s");
        await wait(delay,signal);
      }
    }
  }

  // A single opt-in checkpoint per browser. Save each page and its new
  // cursor atomically. Keys, service URLs and HTTP requests stay out of storage.
  async function store(mode,scan,rows) {
    const db=await new Promise((resolve,reject)=>{
      const r=indexedDB.open("tracecheck-wallet-v1",1);
      r.onupgradeneeded=()=>r.result.createObjectStore("pages");
      r.onerror=()=>reject(r.error);
      r.onsuccess=()=>resolve(r.result);
    });
    try {
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction("pages",(mode==="load" || mode==="has")?"readonly":"readwrite");
        const table=tx.objectStore("pages");
        let result;
        tx.oncomplete=()=>resolve(result);
        tx.onabort=()=>reject(tx.error || Error("Checkpoint conflict."));
        if (mode==="clear" || mode==="start") table.clear();
        if (mode==="has") {
          const request=table.count(0);
          request.onsuccess=()=>{result=request.result;};
        } else if (mode==="load") {
          const r=table.get(0);
          r.onsuccess=()=>{
            if (!r.result) return;
            const saved=r.result;
            result={scan:saved,rows:[]};
            const cursor=table.openCursor(IDBKeyRange.lowerBound(1));
            cursor.onsuccess=()=>{
              const c=cursor.result;
              if (c) { result.rows.push(...c.value);c.continue(); }
            };
          };
        } else if (mode==="start") table.put(scan,0);
        else if (mode==="save") {
          const r=table.get(0);
          r.onsuccess=()=>{
            if (r.result?.started!==scan.started || r.result.pages!==scan.pages-1) return tx.abort();
            table.put(rows,scan.pages);
            table.put(scan,0);
          };
        }
      });
    } finally {db.close();}
  }
  return {create,finished,anchor,step,retry,sleep,store,normalize,consume,split,labels};
})();
if (typeof module!=="undefined") module.exports=WalletHistory;
