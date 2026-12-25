/* Read-only, fixed chain endpoints. API cursors are data, never request URLs. */
const Chain = (() => {
  "use strict";
  const networks = {
    1: {name:"Ethereum", scout:"eth.blockscout.com", rpc:"ethereum", scan:"etherscan.io", eid:30101},
    8453: {name:"Base", rpc:"base", scan:"basescan.org", eid:30184},
    42161: {name:"Arbitrum", scout:"arbitrum.blockscout.com", rpc:"arbitrum-one", scan:"arbiscan.io", eid:30110},
    10: {name:"Optimism", scout:"explorer.optimism.io", rpc:"optimism", scan:"optimistic.etherscan.io", eid:30111},
    130: {name:"Unichain", scout:"unichain.blockscout.com", rpc:"unichain", scan:"uniscan.xyz", eid:30320},
    1868: {name:"Soneium", scout:"soneium.blockscout.com", rpc:"soneium", scan:"soneium.blockscout.com", eid:30340},
    57073: {name:"Ink", scout:"explorer.inkonchain.com", rpc:"ink", scan:"explorer.inkonchain.com", eid:30339},
    137: {name:"Polygon", scout:"polygon.blockscout.com", rpc:"polygon-bor", scan:"polygonscan.com", eid:30109, native:"POL"},
    42220: {name:"Celo", scout:"celo.blockscout.com", rpc:"celo", scan:"celoscan.io", eid:30125, native:"CELO"}
  };
  const base = () => typeof module !== "undefined" ? require("./base.js") : BaseHistory;
  const native = id => networks[id]?.native || "ETH";
  const isNative = e => e.contract === "eth" || e.contract === "native";
  const isCall = e => e.standard.startsWith("Internal ");
  function onChain(e,id) {
    e.chainId = id;
    if (isNative(e) && native(id) !== "ETH") {
      e.contract = "native";
      e.symbol = native(id);
      e.standard = (isCall(e) ? "Internal " : "") + e.symbol;
    }
    return e;
  }
  const scout = id => "https://" + networks[id].scout + "/api/v2";
  const SINGLE = "0xc3d58168c5ae7397731d063d5bbf3d657854427343f4c083240f7aacaa2d0f62";
  const BATCH = "0x4a39dc06d4c0dbc64b70af90fd698a233a518aa5d07e595d983b8c0526c8f7fb";
  const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
  const ZERO = "0x" + "0".repeat(40);
  const addr = v => typeof v === "string" && /^0x[a-fA-F0-9]{40}$/.test(v) ? v.toLowerCase() : null;
  const hash = v => typeof v === "string" && /^0x[a-fA-F0-9]{64}$/.test(v) ? v.toLowerCase() : null;
  const identify = input => addr(input.trim()) || hash(input.trim());
  const count = v => /^\d+$/.test(String(v)) && Number.isSafeInteger(Number(v)) ? Number(v) : null;
  function raw(v) {
    if (typeof v !== "string" || !/^\d{1,78}$/.test(v) || BigInt(v) >= 2n**256n) return null;
    return BigInt(v).toString();
  }
  function decimal(v, d) {
    if (d === null || d > 255 || !d) return v;
    const s = v.padStart(d+1, "0");
    return (s.slice(0,-d) + "." + s.slice(-d)).replace(/0+$/, "").replace(/\.$/, "");
  }
  function symbol(s) {
    return typeof s === "string" && /^[a-zA-Z0-9._$+-]{1,18}$/.test(s) ? s : "Token";
  }
  function transfer(x, token, route = false) {
    const from = addr(x.from?.hash ?? x.from);
    const to = addr(x.to?.hash ?? x.to) || (!token && addr(x.created_contract?.hash ?? x.contractAddress)) || null;
    const tx = hash(x.transaction_hash ?? x.hash);
    const value = raw(token && !route ? x.total?.value : x.value);
    const contract = token ? addr(x.token?.address_hash ?? x.contractAddress) : "eth";
    const block = count(x.block_number ?? x.blockNumber);
    const index = count(token ? x.log_index : (x.position ?? x.transactionIndex));
    const decimals = token ? count(x.total?.decimals ?? x.token?.decimals ?? x.tokenDecimal) : 18;
    if (!from || !tx || value === null || !contract || (token && (!to || block === null))) return null;
    if (token && !route && x.token?.type !== "ERC-20") return null;
    const status = block === null ? "Pending" : token ? "Indexed" :
      route ? (x.isError === "0" ? "Success" : x.isError === "1" ? "Failed" : "Unknown") :
      x.status === "ok" ? "Success" : x.status === "error" ? "Failed" : "Unknown";
    const call = x.method || (typeof x.functionName === "string" && x.functionName.split("(")[0]);
    return {from, to, tx, value, contract, block, index, status,standard:token ? "ERC-20" : "ETH",
      decimals: decimals !== null && decimals <= 255 ? decimals : null,
      symbol: token ? symbol(x.token?.symbol ?? x.tokenSymbol) : "ETH",
      timestamp: route ? (Number(x.timeStamp) * 1000 || null) : Date.parse(x.timestamp) || null,
      method: token ? "Transfer" : typeof call === "string" && /^[a-zA-Z0-9_]{1,80}$/.test(call) ? call :
        (value === "0" ? "Call" : "Transfer"),
      blockHash: hash(x.block_hash ?? x.blockHash)};
  }
  function nft(x) {
    const standard = x.token?.type;
    if (!["ERC-721","ERC-1155"].includes(standard)) return null;
    const tokenId = raw(x.total?.token_id);
    const value = standard === "ERC-721" ? "1" : raw(x.total?.value);
    const from = addr(x.from?.hash), to = addr(x.to?.hash), contract = addr(x.token.address_hash);
    const tx = hash(x.transaction_hash), block = count(x.block_number), index = count(x.log_index);
    if (tokenId === null || value === null || !from || !to || !contract || !tx || block === null || index === null) return null;
    return {standard,tokenId,value,from,to,contract,tx,block,index,status:"Indexed",decimals:0,
      symbol:symbol(x.token.symbol),timestamp:Date.parse(x.timestamp)||null,method:"Transfer",blockHash:hash(x.block_hash)};
  }
  function internal(x) {
    // Delegate calls can inherit msg.value without moving ETH.
    const method = String(x.type).toLowerCase();
    if (!["call","create","create2","selfdestruct","suicide"].includes(method) ||
        x.success !== true || x.error || raw(x.value) === "0") return null;
    const tx = hash(x.transaction_hash), from = addr(x.from?.hash), to = addr(x.to?.hash) || addr(x.created_contract?.hash);
    const block = count(x.block_number), index = count(x.index), value = raw(x.value);
    if (!tx || !from || !to || block === null || index === null || index === 0 || !value) return null;
    return {tx,from,to,block,index,value,txIndex:count(x.transaction_index),method,standard:"Internal ETH",
      contract:"eth",status:"Success",decimals:18,symbol:"ETH",timestamp:Date.parse(x.timestamp)||null,blockHash:hash(x.block_hash)};
  }
  const assetKey = e => e.tokenId === undefined ? e.contract : [e.standard,e.contract,e.tokenId].join(":");
  const eligible = e => !!(e && e.to && e.to !== ZERO && e.from !== ZERO && e.value !== "0" &&
    (e.status === "Success" || e.status === "Indexed"));
  function later(a, b) {
    if (!eligible(a) || !eligible(b) || b.from !== a.to || assetKey(a) !== assetKey(b) || a.chainId !== b.chainId) return false;
    if (a.block !== b.block) return b.block > a.block;
    if (a.blockHash && b.blockHash && a.blockHash !== b.blockHash) return false;
    if (isNative(a)) {
      const position = e => isCall(e) ? e.txIndex : e.index;
      const step = e => isCall(e) ? (e.index ?? 1) : 0;
      if (a.tx === b.tx) {
        if (a.tracePath && b.tracePath) {
          for (let i=0;i<Math.min(a.tracePath.length,b.tracePath.length);i++) {
            if (a.tracePath[i] !== b.tracePath[i]) return b.tracePath[i] > a.tracePath[i];
          }
          return b.tracePath.length > a.tracePath.length;
        }
        return step(b) > step(a);
      }
      return position(a) != null && position(b) != null && position(b) > position(a);
    }
    return a.index !== null && b.index !== null && b.index > a.index;
  }
  function unique(rows) {
    const seen = new Set();
    return rows.filter(e => {
      // Some indexers omit the log index. Preserve indistinguishable records.
      if (!isNative(e) && e.index === null) return true;
      const key = [e.chainId, e.tx, e.standard, assetKey(e), e.tracePath?.join(".") ?? e.index, e.batchIndex].join(":");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  async function request(url, signal, body, timeout=12000, stream=false) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal.aborted) throw new Error("Cancelled");
    signal.addEventListener("abort", abort, {once:true});
    const timer = setTimeout(abort, timeout);
    try {
      const response = await fetch(url, {signal:controller.signal, credentials:"omit",
        referrerPolicy:"no-referrer", redirect:"error", cache:"no-store",
        ...(body ? {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body)} : {})});
      if (!response.ok) {
        const retry=response.headers.get("retry-after");
        const retryMs=/^\d+$/.test(retry) ? Number(retry)*1000 : Date.parse(retry)-Date.now();
        throw Object.assign(new Error("HTTP "+response.status),{status:response.status,retryMs:Math.max(0,retryMs||0)});
      }
      if (Number(response.headers.get("content-length")) > 8000000) throw new Error("Oversized response");
      if (stream) {
        const reader = response.body.getReader(), decoder = new TextDecoder();
        let length = 0, text = "";
        while (true) {
          const {done,value} = await reader.read();
          if (done) break;
          length += value.length;
          if (length > 8000000) {
            await reader.cancel();
            throw new Error("Narrow the block range.");
          }
          text += decoder.decode(value,{stream:true});
        }
        return (text + decoder.decode()).trim().split(/\r?\n/).map(s=>JSON.parse(s));
      }
      return await response.json();
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
    }
  }
  async function rpc(method, key, signal, id=1, publicNode=false) {
    const url = "https://" + networks[id].rpc + "-rpc.publicnode.com";
    if (id===8453 && !publicNode) return base().rpc(method,[key],signal);
    const r = await request(url, signal, {id:1,jsonrpc:"2.0",method,params:[key]});
    if (r.error || r.id !== 1 || !Object.hasOwn(r,"result")) throw new Error("RPC unavailable");
    return r.result;
  }
  function decodeLogs(log, transaction) {
    const topics = log.topics;
    const signature = topics?.[0]?.toLowerCase();
    if (![TRANSFER,SINGLE,BATCH].includes(signature)) return [];
    const index = Number(log.logIndex);
    if (!addr(log.address) || log.removed || hash(log.transactionHash) !== transaction.tx
        || !transaction.blockHash || hash(log.blockHash) !== transaction.blockHash
        || Number(log.blockNumber) !== transaction.block || !/^0x[0-9a-f]+$/i.test(log.logIndex)
        || !Number.isSafeInteger(index)) throw new Error("Inconsistent transfer log");
    const multi = signature !== TRANSFER;
    const start = multi ? 2 : 1;
    const parties = topics.slice(start,start+2);
    if (parties.length !== 2 || !parties.every(t => /^0x0{24}[0-9a-f]{40}$/i.test(t))) throw new Error("Bad parties");
    const event = {...transaction, contract:addr(log.address),symbol:"Token",decimals:null,
      from:addr("0x"+parties[0].slice(-40)), to:addr("0x"+parties[1].slice(-40)),
      method:"Transfer",status:"Indexed",index};
    if (!multi && topics.length === 3 && hash(log.data))
      return [{...event,standard:"ERC-20",value:BigInt(log.data).toString()}];
    if (!multi && topics.length === 4 && hash(topics[3]) && log.data === "0x")
      return [{...event,standard:"ERC-721",decimals:0,value:"1",tokenId:BigInt(topics[3]).toString()}];
    if (!multi || topics.length !== 4 || !/^0x0{24}[0-9a-f]{40}$/i.test(topics[1]) ||
        !/^0x[0-9a-f]+$/i.test(log.data) || (log.data.length-2)%64) throw new Error("Bad event shape");
    const n = (log.data.length-2)/64;
    const word = i => BigInt("0x"+log.data.slice(2+i*64,66+i*64));
    const item = (id,quantity,batchIndex) => ({...event,standard:"ERC-1155",decimals:0,
      tokenId:id.toString(),value:quantity.toString(),batchIndex});
    if (signature === SINGLE && n === 2) return [item(word(0),word(1))];
    if (signature !== BATCH || n < 4 || word(0) !== 64n) throw new Error("Bad batch");
    const length = Number(word(2));
    if (length > 2048 || n !== length*2+4 || word(1) !== BigInt((length+3)*32) ||
        word(length+3) !== BigInt(length)) throw new Error("Bad batch offsets");
    return Array.from({length},(_,i) => item(word(3+i),word(4+length+i),i));
  }
  async function rpcTransaction(key, signal, id) {
    let source = id===8453 ? "dRPC" : "PublicNode";
    const read=publicNode=>Promise.all([rpc("eth_getTransactionByHash",key,signal,id,publicNode),
      rpc("eth_getTransactionReceipt",key,signal,id,publicNode)]);
    const [tx,receipt]=await read(false).catch(err=>{
      if (id!==8453 || signal.aborted) throw err;
      source="PublicNode";
      return read(true);
    });
    if (!tx) throw new Error("Transaction not found on the selected network. Check the hash or retry after it is indexed.");
    if (hash(tx.hash) !== key || !addr(tx.from)) throw new Error("Unmatched transaction");
    if (receipt && (hash(receipt.transactionHash) !== key || hash(receipt.blockHash) !== hash(tx.blockHash)
      || receipt.blockNumber !== tx.blockNumber || receipt.transactionIndex !== tx.transactionIndex)) {
      throw new Error("Transaction and receipt disagree. Retry after the block settles.");
    }
    const main = transfer({from:tx.from, to:tx.to, created_contract:{hash:receipt?.contractAddress},
      hash:key, block_hash:tx.blockHash, position:tx.transactionIndex == null ? null : Number(tx.transactionIndex),
      block_number:tx.blockNumber == null ? null : Number(tx.blockNumber), value:BigInt(tx.value).toString(),
      status:receipt?.status === "0x1" ? "ok" : receipt?.status === "0x0" ? "error" : null},false);
    if (!main) throw new Error("Missing transaction fields");
    const notes = [];
    if (!receipt) notes.push("No receipt available yet.");
    const rows = [main];
    if (main.status === "Success") {
      for (const log of receipt.logs) {
        try { rows.push(...decodeLogs(log,main)); }
        catch { if (!notes.includes("Skipped malformed transfer logs.")) notes.push("Skipped malformed transfer logs."); }
      }
    }
    if (id!==8453 && rows.length>1) notes.push("Token metadata unavailable. Fungible token amounts are raw units.");
    const fee = receipt?.effectiveGasPrice && receipt.gasUsed
      ? (BigInt(receipt.effectiveGasPrice)*BigInt(receipt.gasUsed)+BigInt(receipt.l1Fee || 0)).toString() : null;
    return {key,kind:"transaction",rows,notes,fee,source:[source],more:[]};
  }
  function cursorParams(params) {
    const out = {};
    for (const [k,v] of Object.entries(params || {})) {
      if (/^[a-z_]{1,40}$/.test(k) && !["token","type","filter"].includes(k)
          && ["string","number","boolean"].includes(typeof v) && String(v).length <= 180) out[k] = v;
    }
    return Object.keys(out).length ? out : null;
  }
  async function page(key, spec, signal, id) {
    const {token, follow, cursor, calls, collectibles, instance} = spec;
    const isTx = !!hash(key);
    const path = instance ? "/tokens/"+key+"/instances/"+instance.tokenId+"/transfers" :
      (isTx ? "/transactions/" : "/addresses/") + key +
      (calls ? "/internal-transactions" : token ? "/token-transfers" : "/transactions");
    const options = instance ? {} : calls ? {include_zero_value:false} : token ? {type:collectibles ? "ERC-721,ERC-1155" : "ERC-20"} : {};
    const params = new URLSearchParams({...cursor,...options,...(follow ? {filter:"from"} : {}),
      ...(token && follow ? {token:follow.contract} : {})});
    let items, next, source = "Blockscout";
    try {
      if (spec.routePage) throw new Error("Use Routescan");
      const data = await request(scout(id) + path + "?" + params, signal, null, follow && !cursor ? 5500 : 10000);
      if (!Array.isArray(data.items) || data.items.length > 200 || data.meta?.status === 0) throw new Error("Missing items");
      items = data.items;
      const nextCursor = cursorParams(data.next_page_params);
      if (spec.strict && (!Object.hasOwn(data,"next_page_params") || (data.next_page_params!==null && !nextCursor))) {
        throw new Error("Missing page cursor. Retry this feed.");
      }
      if (nextCursor) next = {...spec,cursor:nextCursor};
    } catch (error) {
      if (spec.strict || isTx || calls || collectibles || cursor || signal.aborted) throw error;
      const n = spec.routePage || 1;
      const p = new URLSearchParams({module:"account",action:token ? "tokentx" : "txlist",
        address:key,sort:"desc",page:n,offset:50,
        ...(follow ? {startblock:follow.block} : {}),...(follow && token ? {contractaddress:follow.contract} : {})});
      const data = await request("https://api.routescan.io/v2/network/mainnet/evm/"+id+"/etherscan/api?" + p,signal);
      if (!Array.isArray(data.result) || data.result.length > 200 ||
         (data.status !== "1" && !/no (transactions|records) found/i.test(data.message))) throw error;
      items = data.result;
      source = "Routescan";
      if (items.length === 50) next = {...spec,routePage:n+1};
    }
    const rows = [];
    let skipped = 0;
    for (const item of items) {
      if (calls && item && (item.value === "0" || item.success === false || item.error ||
         ["delegatecall","staticcall","callcode"].includes(item.type) || item.index===0)) continue;
      const e = item && (calls ? internal(item) : collectibles ? nft(item) : transfer(item, token, source === "Routescan"));
      if (!e || (instance ? assetKey(e) !== assetKey(instance) :
         isTx ? e.tx !== key : (e.from !== key && e.to !== key))) { skipped++; continue; }
      onChain(e,id);
      if (!follow || later(follow, e)) rows.push(e);
    }
    return {rows,source,next,skipped};
  }
  async function loadPages(key,specs,signal,id=1) {
    if (id===8453) return base().page(key,specs[0],signal);
    const settled = await Promise.allSettled(specs.map(s => page(key,s,signal,id)));
    const data = {rows:[], more:[], notes:[], source:[], retry:[]};
    settled.forEach((item,i) => {
      if (item.status === "rejected") {
        const spec = specs[i];
        const label = spec.calls ? "Internal "+native(id) : spec.collectibles ? "NFT" : spec.token ? "ERC-20" : native(id);
        data.notes.push(label + " history unavailable. Retry to check for missing records.");
        data.retry.push(spec);
        return;
      }
      const p = item.value;
      data.rows.push(...p.rows);
      data.source.push(p.source);
      if (p.next) data.more.push(p.next);
      if (p.skipped) data.notes.push(p.skipped + " inconsistent or unsupported records skipped.");
    });
    data.source = [...new Set(data.source)];
    if (data.source.includes("Routescan")) data.notes.push("Routescan fallback · Token log order may be unavailable.");
    return data;
  }
  function feeds(follow) {
    const types = follow ? isNative(follow) ? [{token:false},{calls:true}]
        : [{token:true,collectibles:follow.tokenId !== undefined}]
        : [{token:false},{token:true},{token:true,collectibles:true},{calls:true}];
    return types.map(s => ({...s,follow}));
  }
  async function txLookup(key,signal,id) {
    if (id===8453) {
      const data = await rpcTransaction(key,signal,id);
      return base().enrich(data,signal);
    }
    let data, detail;
    try {
      detail = await request(scout(id) + "/transactions/" + key,signal);
      const main = transfer(detail,false);
      if (!main || main.tx !== key) throw new Error("Unknown transaction");
      data = {key,kind:"transaction",rows:[main],notes:[],source:["Blockscout"],more:[],
        fee:raw(detail.fee?.value),confirmations:count(detail.confirmations)};
    } catch {
      try { data = await rpcTransaction(key,signal,id); }
      catch (err) {
        if (err.message.startsWith("Transaction ")) throw err;
        throw new Error("Transaction providers unavailable on "+networks[id].name+". Retry in a moment.");
      }
    }
    const main = data.rows[0];
    if (main.status === "Success") {
      const specs = data.source[0] === "PublicNode" ? [{calls:true}] : feeds().slice(1);
      const p = await loadPages(key,specs,signal,id);
      if (p.rows.some(e => e.block !== main.block || (main.blockHash && e.blockHash && e.blockHash !== main.blockHash)))
        throw new Error("Block mismatch. Retry after the block settles.");
      if (p.retry.some(s=>s.token)) {
        try {
          const fallback = await rpcTransaction(key,signal,id);
          if (!main.blockHash || fallback.rows[0].blockHash !== main.blockHash ||
              fallback.rows[0].status !== "Success") throw new Error("Mismatch");
          for (const e of fallback.rows.slice(1)) {
            if (p.retry.some(s=>s.token && !!s.collectibles === (e.tokenId !== undefined))) p.rows.push(e);
          }
          p.source.push("PublicNode");
          p.notes = [...p.notes.filter(n=>!n.startsWith("ERC-20 history") && !n.startsWith("NFT history")),...fallback.notes];
        } catch { /* Retain the explicit missing-stream diagnostics. */ }
      }
      data.rows.push(...p.rows.map(e => ({...e,timestamp:main.timestamp || e.timestamp})));
      data.more = p.more;
      data.source = [...new Set(data.source.concat(p.source))];
      data.notes.push(...p.notes);
    }
    return data;
  }
  async function lookup(key, signal, id=1, archive={}) {
    if (!Object.hasOwn(networks,id)) throw new Error("Choose a supported network");
    let data;
    if (hash(key)) data = await txLookup(key,signal,id);
    else {
      if (!addr(key)) throw new Error("Invalid address");
      if (id===8453) return base().wallet(key,archive,signal);
      const [summary, pages] = await Promise.all([
        request(scout(id) + "/addresses/" + key,signal).catch(() => null),
        loadPages(key,feeds(),signal,id)]);
      let balance = addr(summary?.hash) === key ? raw(summary.coin_balance) : null;
      if (!pages.source.length) {
        try {
          const b = await request("https://"+networks[id].rpc+"-rpc.publicnode.com",signal,
            {id:1,jsonrpc:"2.0",method:"eth_getBalance",params:[key,"latest"]});
          if (!/^0x[0-9a-f]+$/i.test(b.result)) throw new Error();
          balance = BigInt(b.result).toString();
          pages.source.push("PublicNode");
          pages.notes = ["Only the balance is available. History providers are offline for this network. Try a transaction hash."];
        } catch { throw new Error("History providers unavailable on "+networks[id].name+". Retry in a moment."); }
      }
      data = {...pages,key,kind:"address",balance};
    }
    data.chainId = id;
    for (const row of data.rows) onChain(row,id);
    return data;
  }
  return {identify,addr,hash,decimal,transfer,decodeLogs,eligible,later,unique,lookup,loadPages,ZERO,
    page,onChain,networks,internal,nft,assetKey,feeds,request,native,isNative,isCall,TRANSFER,SINGLE,BATCH};
})();
if (typeof module !== "undefined") module.exports = Chain;
