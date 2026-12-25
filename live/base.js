/* Base history. The public index and archive node have different coverage.
   Preserve exact scan bounds and call paths in every exported snapshot. */
const BaseHistory = (() => {
  "use strict";
  const C = typeof module !== "undefined" ? require("./chain.js") : Chain;
  const portal = "https://portal.sqd.dev/datasets/base-mainnet";
  const endpoint = "https://base.drpc.org";
  const hex = n => "0x"+n.toString(16);
  const quantity = q => {
    if (!/^0x[0-9a-f]{1,64}$/i.test(q)) throw new Error("Invalid Base quantity.");
    return BigInt(q).toString();
  };
  const integer = n => Number.isSafeInteger(n) && n>=0;
  const payload = (method,params,id=1) => ({id,jsonrpc:"2.0",method,params});
  async function rpc(method,params,signal) {
    const r = await C.request(endpoint,signal,payload(method,params));
    if (r.id!==1 || r.error || !Object.hasOwn(r,"result")) throw new Error("Base archive unavailable. Please retry.");
    return r.result;
  }
  const blast="https://base-mainnet.public.blastapi.io";
  async function nonces(key,points,signal,sources) {
    const batch=points.map((n,i)=>payload("eth_getTransactionCount",[key,hex(n)],i));
    for (const url of [blast,endpoint]) {
      try {
        const result=await C.request(url,signal,batch,5500);
        if (!Array.isArray(result) || result.length!==points.length) throw new Error();
        const values=points.map((_,i)=>BigInt(quantity(result.find(x=>x.id===i)?.result)));
        sources.add(url===blast?"Blast":"dRPC");
        return values;
      } catch (err) {
        if (signal.aborted) throw err;
      }
    }
    throw new Error("Base nonce history is temporarily unavailable. Try a specific block.");
  }
  // An account nonce is monotone. Search three split points per round to
  // locate the most recent increment, then look up the actual block records.
  async function lastSent(key,end,signal,sources=new Set()) {
    if (!integer(end)) throw new Error("Invalid Base block.");
    const [nonce]=await nonces(key,[end],signal,sources);
    if (!nonce) return null;
    let lo=0, hi=end, first=true;
    while (lo<hi) {
      const points = first && end>1024 ? [end-1024,end-32,end-1] :
        [...new Set([1,2,3].map(i=>lo+Math.floor((hi-lo)*i/4)))];
      first=false;
      const counts=await nonces(key,points,signal,sources);
      points.forEach((n,i)=>{
        const count=counts[i];
        if (count>nonce) throw new Error("Inconsistent nonce history.");
        if (count===nonce) hi=Math.min(hi,n);
        else lo=Math.max(lo,n+1);
      });
      if (lo>hi) throw new Error("Inconsistent nonce history.");
    }
    return hi;
  }
  function traces(list,block,blockHash,timestamp,expected) {
    if (!Array.isArray(list) || !list.length) throw new Error("Missing Base traces.");
    const successful = new Set(), rows=[];
    for (const [i,t] of list.entries()) {
      const tx=C.hash(t.transactionHash), path=t.traceAddress, a=t.action;
      if (!tx || (expected && tx!==expected) || t.blockNumber!==block || C.hash(t.blockHash)!==blockHash ||
          !Array.isArray(path) || !path.every(integer) || !integer(t.transactionPosition)) throw new Error("Mismatched Base trace.");
      // SQD includes parents of selected calls. Ignore every reverted subtree.
      if (t.error || (path.length && !successful.has(tx+":"+path.slice(0,-1).join(".")))) continue;
      successful.add(tx+":"+path.join("."));
      if (!path.length) continue;
      const row=C.internal({transaction_hash:tx,block_hash:blockHash,block_number:block,transaction_index:t.transactionPosition,
        type:t.type==="call" ? a.callType : t.type,success:true,index:i+1,
        from:{hash:a.from ?? a.address},to:{hash:a.to ?? a.refundAddress ?? t.result?.address},
        value:quantity(a.value ?? a.balance ?? "0x0")});
      if (row) rows.push({...row,tracePath:path,timestamp,chainId:8453});
    }
    return rows;
  }
  function tokenSymbol(value) {
    if (!/^0x[0-9a-f]{64,192}$/i.test(value)) return null;
    let bytes=value.slice(2);
    if (bytes.length===192 && Number("0x"+bytes.slice(0,64))===32) {
      const length=Number("0x"+bytes.slice(64,128));
      if (length>18) return null;
      bytes=bytes.slice(128,128+length*2);
    } else if (bytes.length!==64) return null;
    const name=String.fromCharCode(...(bytes.match(/../g)||[]).map(b=>parseInt(b,16))).replace(/\0+$/,"");
    return /^[a-zA-Z0-9._$+-]{1,18}$/.test(name) ? name : null;
  }
  async function metadata(data,signal) {
    // Read symbol() and decimals() at the event block. Limit work for busy
    // accounts and preserve exact raw units if a contract cannot be read.
    const groups=new Map();
    for (const row of data.rows) {
      if (row.standard!=="ERC-20") continue;
      const key=row.contract+":"+row.block;
      if (!groups.has(key) && groups.size<6) groups.set(key,[]);
      groups.get(key)?.push(row);
    }
    await Promise.allSettled([...groups.values()].map(async rows=>{
      const {contract,block}=rows[0];
      const batch=["0x95d89b41","0x313ce567"].map((input,id)=>
        payload("eth_call",[{to:contract,data:input,gas:"0x186a0"},hex(block)],id));
      const result=await C.request(blast,signal,batch,3500);
      const name=tokenSymbol(result.find(x=>x.id===0)?.result);
      const decimals=result.find(x=>x.id===1)?.result;
      if (!name || !C.hash(decimals) || Number(decimals)>255) return;
      rows.forEach(row=>{row.symbol=name;row.decimals=Number(decimals);});
      if (!data.source.includes("Blast")) data.source.push("Blast");
    }));
    if (data.rows.some(e=>e.standard==="ERC-20" && e.decimals===null)) {
      data.notes.push("Some token metadata is unavailable. Values marked raw are in base units.");
    }
    return data;
  }
  async function enrich(data,signal) {
    const main=data.rows[0];
    if (main.block===null || !main.blockHash) return data;
    const header = await rpc("eth_getBlockByNumber",[hex(main.block),false],signal).catch(()=>null);
    if (header && C.hash(header.hash)!==main.blockHash) throw new Error("Base block changed. Retry the lookup.");
    if (header && !data.source.includes("dRPC")) data.source.push("dRPC");
    if (header) data.rows.forEach(e=>e.timestamp=Number(header.timestamp)*1000);
    if (main.status==="Success") {
      try {
        const list=await rpc("trace_transaction",[main.tx],signal);
        data.rows.push(...traces(list,main.block,main.blockHash,main.timestamp,main.tx));
        if (!data.source.includes("dRPC")) data.source.push("dRPC");
      } catch { data.notes.push("Internal ETH traces unavailable for this transaction."); }
    }
    return metadata(data,signal);
  }
  const fields = names => Object.fromEntries(names.split(" ").map(n=>[n,true]));
  function filters(key,instance) {
    if (instance) {
      const id=hex(BigInt(instance.tokenId)).slice(2).padStart(64,"0");
      return instance.standard==="ERC-721" ? [{address:key,topics:[C.TRANSFER,null,null,"0x"+id]}]
        : [{address:key,topics:[[C.SINGLE,C.BATCH]]}];
    }
    const topic="0x"+key.slice(2).padStart(64,"0");
    return [{topics:[C.TRANSFER,topic]},{topics:[[C.TRANSFER,C.SINGLE,C.BATCH],null,topic]},
      {topics:[[C.SINGLE,C.BATCH],null,null,topic]}];
  }
  function query(key,instance,start,end) {
    const logs=filters(key,instance).map(({address,topics})=>{
      const log=address ? {address:[address]} : {};
      topics.forEach((v,i)=>{if(v) log["topic"+i]=Array.isArray(v)?v:[v];});
      return log;
    });
    return {type:"evm",fromBlock:start,toBlock:end,logs,fields:{
      block:fields("number hash timestamp"),transaction:fields("hash transactionIndex from to value status contractAddress"),
      log:fields("transactionHash logIndex topics data address"),
      trace:fields("type transactionIndex traceAddress callCallType callFrom callTo callValue error createFrom createValue createResultAddress suicideAddress suicideRefundAddress suicideBalance")
    },...(!instance && {transactions:[{from:[key]},{to:[key]}],
      traces:["callFrom","callTo","createFrom","suicideRefundAddress"].map(field=>({[field]:[key],transaction:true,parents:true}))})};
  }
  function addLog(data,log,header) {
    const tx=C.hash(log.transactionHash);
    if (!tx || !C.hash(header.hash) || !integer(header.number)) throw new Error("Unmatched Base log.");
    try {
      data.rows.push(...C.decodeLogs(log,{tx,blockHash:header.hash,block:header.number,chainId:8453,
        timestamp:header.timestamp ? header.timestamp*1000 : null}));
    } catch { data.notes.push("Skipped malformed Base transfer logs."); }
  }
  function addBlock(data,b) {
    const {number,hash,timestamp}=b.header, byIndex=new Map();
    if (!integer(number) || !C.hash(hash) || !integer(timestamp)) throw new Error("Malformed Base block.");
    for (const t of b.transactions || []) {
      const row=C.transfer({...t,block_number:number,block_hash:hash,created_contract:{hash:t.contractAddress},
        value:quantity(t.value),status:t.status===1?"ok":t.status===0?"error":null},false);
      if (!row || row.index===null) throw new Error("Missing Base transaction.");
      byIndex.set(row.index,row);
      data.rows.push({...row,chainId:8453,timestamp:timestamp*1000});
    }
    for (const log of b.logs || []) {
      addLog(data,{...log,blockNumber:hex(number),blockHash:hash,logIndex:hex(log.logIndex)},b.header);
    }
    if (b.traces?.length) {
      const list=b.traces.map(t=>{
        const parent=byIndex.get(t.transactionIndex);
        return {...t,transactionHash:parent?.tx,transactionPosition:t.transactionIndex,
          blockNumber:number,blockHash:hash,error:t.error || parent?.status!=="Success"};
      });
      data.rows.push(...traces(list,number,hash,timestamp*1000));
    }
  }
  function empty() {
    return {rows:[],notes:[],source:[],more:[],retry:[],coverage:[]};
  }
  async function indexed(key,instance,start,end,signal) {
    const data=empty();
    const blocks=await C.request(portal+"/stream",signal,query(key,instance,start,end),12000,true);
    let cursor=start-1;
    for (const b of blocks) {
      const n=b.header.number;
      if (n<=cursor || n>end) throw new Error("Unexpected Base block range.");
      addBlock(data,b);
      cursor=n;
    }
    if (cursor!==end) throw new Error("Incomplete Base stream.");
    data.source.push("SQD");
    data.coverage.push({source:"SQD",start,end,scope:instance?"NFT logs":"transactions, calls and token logs"});
    return data;
  }
  async function archive(key,instance,end,signal) {
    const data=empty(), start=Math.max(0,end-99);
    const logRequests=filters(key,instance).map(filter=>rpc("eth_getLogs",[{...filter,fromBlock:hex(start),toBlock:hex(end)}],signal));
    const [logs,block]=await Promise.all([Promise.allSettled(logRequests),
      instance ? null : rpc("eth_getBlockByNumber",[hex(end),true],signal).catch(()=>null)]);
    if (block && Number(block.number)===end && C.hash(block.hash)) {
      let calls=[];
      try {
        calls=await rpc("trace_block",[hex(end)],signal);
        data.rows.push(...traces(calls,end,block.hash,Number(block.timestamp)*1000));
        data.coverage.push({source:"dRPC",start:end,end,scope:"internal calls"});
      } catch {
        calls=[];
        // Large blocks can exceed public trace limits. Recover individual
        // account transactions and never present them as a full block scan.
        const relevant=block.transactions.filter(t=>C.addr(t.from)===key || C.addr(t.to)===key).slice(0,4);
        await Promise.allSettled(relevant.map(async t=>{
          if (!C.hash(t.hash)) return;
          const list=await rpc("trace_transaction",[t.hash],signal);
          data.rows.push(...traces(list,end,block.hash,Number(block.timestamp)*1000,t.hash));
          calls.push(...list);
          data.coverage.push({source:"dRPC",start:end,end,scope:"calls in "+t.hash.slice(0,10)+"…",tx:t.hash});
        }));
        data.notes.push("Block-wide internal calls unavailable. Only individually recovered traces are shown.");
      }
      const roots=new Map(calls.filter(t=>!t.traceAddress.length).map(t=>[t.transactionHash,t]));
      for (const t of block.transactions) {
        const root=roots.get(t.hash);
        if (C.addr(t.from)!==key && C.addr(t.to)!==key && C.addr(root?.result?.address)!==key) continue;
        if (C.hash(t.blockHash)!==block.hash || Number(t.blockNumber)!==end) throw new Error("Base block changed.");
        const row=C.transfer({...t,block_number:end,position:Number(t.transactionIndex),created_contract:{hash:root?.result?.address},
          value:quantity(t.value),status:root ? root.error ? "error" : "ok" : null},false);
        if (row) data.rows.push({...row,chainId:8453,timestamp:Number(block.timestamp)*1000});
      }
      data.coverage.push({source:"dRPC",start:end,end,scope:"transactions"});
    } else if (!instance) data.notes.push("Native transaction history unavailable for this block.");
    for (const result of logs) {
      if (result.status!=="fulfilled" || !Array.isArray(result.value)) continue;
      for (const log of result.value) {
        const number=Number(log.blockNumber);
        if (!integer(number) || number<start || number>end || (number===end && block && log.blockHash!==block.hash))
          throw new Error("Base log outside requested block range.");
        addLog(data,log,{number,hash:log.blockHash,timestamp:number===end ? Number(block?.timestamp) : null});
      }
    }
    const n=logs.filter(r=>r.status==="fulfilled" && Array.isArray(r.value)).length;
    if (n) data.coverage.push({source:"dRPC",start,end,scope:n===logs.length?"token logs":"partial token logs"});
    if (n!==logs.length) data.notes.push("Some token log filters were unavailable.");
    if (!data.coverage.length) throw new Error("Base history unavailable. Retry this block.");
    data.source.push("dRPC");
    return data;
  }
  async function page(key,spec={},signal) {
    const {instance,follow}=spec;
    let end=spec.end;
    if (end==null) {
      const head=await C.request(portal+"/head",signal,null,4000).catch(()=>null);
      const tip=integer(head?.number) ? head.number : Number(await rpc("eth_blockNumber",[],signal));
      end=instance ? instance.block : follow ? Math.min(tip,follow.block+9999) : tip;
    }
    if (!integer(end)) throw new Error("Enter a valid Base block.");
    const start=Math.max(0,end-9999,follow?.block || 0);
    if (end<start) throw new Error("The index has not reached this Base block yet.");
    let data;
    try { data=await indexed(key,instance,start,end,signal); }
    catch {
      // Stay near the original transfer when an older indexed range is unavailable.
      if (follow && !spec.end) end=start;
      data=await archive(key,instance,end,signal);
    }
    data.rows=C.unique(data.rows.filter(e=>instance ? C.assetKey(e)===C.assetKey(instance)
      : follow ? C.later(follow,e) : e.from===key || e.to===key));
    await metadata(data,signal);
    const first=Math.min(...data.coverage.map(r=>r.start));
    if (follow) {
      const tip=Number(await rpc("eth_blockNumber",[],signal).catch(()=>null));
      if (tip>end) data.more.push({follow,end:Math.min(tip,end+(data.source[0]==="SQD"?10000:100))});
    } else if (first>0) data.more.push({instance,end:first-1});
    return data;
  }
  async function wallet(key,options,signal) {
    let {end,previous}=options;
    const sources=new Set();
    if (end!=null && (!integer(end) || end>Number(await rpc("eth_blockNumber",[],signal)))) {
      throw new Error("Enter a mined Base block number.");
    }
    if (previous) {
      end=await lastSent(key,end,signal,sources);
      if (end===null) throw new Error("No earlier nonce changes found for this account.");
    }
    const [balance,data]=await Promise.all([
      rpc("eth_getBalance",[key,"latest"],signal).then(quantity).catch(()=>null),page(key,{end},signal)]);
    if (end==null && !data.rows.some(e=>e.from===key && e.standard==="ETH")) {
      const before=Math.min(...data.coverage.filter(r=>r.scope.includes("transactions")).map(r=>r.start))-1;
      if (integer(before)) {
        try {
          const anchor=await lastSent(key,before,signal,sources);
          if (anchor!==null) {
            const prior=await page(key,{end:anchor},signal);
            data.more=prior.more;
            for (const field of ["rows","notes","coverage","source"]) data[field].push(...prior[field]);
          }
        } catch { data.notes.push("Could not locate an earlier outgoing block. Retry or select a block manually."); }
      }
    }
    if (balance!==null) data.source.push("dRPC");
    data.source.push(...sources);
    data.source=[...new Set(data.source)];
    return {...data,kind:"address",key,chainId:8453,balance};
  }
  return {rpc,lastSent,traces,enrich,page,wallet};
})();
if (typeof module !== "undefined") module.exports = BaseHistory;
