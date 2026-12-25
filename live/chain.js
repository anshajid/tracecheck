/* Ethereum mainnet, read-only. API cursors are data, never request URLs. */
const Chain = (() => {
  "use strict";
  const SCOUT = "https://eth.blockscout.com/api/v2";
  const ROUTE = "https://api.routescan.io/v2/network/mainnet/evm/1/etherscan/api";
  const RPC = "https://ethereum-rpc.publicnode.com";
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
    return {from, to, tx, value, contract, block, index, status,
      decimals: decimals !== null && decimals <= 255 ? decimals : null,
      symbol: token ? symbol(x.token?.symbol ?? x.tokenSymbol) : "ETH",
      timestamp: route ? (Number(x.timeStamp) * 1000 || null) : Date.parse(x.timestamp) || null,
      method: token ? "Transfer" : typeof call === "string" && /^[a-zA-Z0-9_]{1,80}$/.test(call) ? call :
        (value === "0" ? "Call" : "Transfer"),
      blockHash: hash(x.block_hash ?? x.blockHash)};
  }
  const eligible = e => !!(e && e.to && e.to !== ZERO && e.from !== ZERO && e.value !== "0" &&
    (e.status === "Success" || e.status === "Indexed"));
  function later(a, b) {
    if (!eligible(a) || !eligible(b) || b.from !== a.to || a.contract !== b.contract) return false;
    if (a.block !== b.block) return b.block > a.block;
    if (a.blockHash && b.blockHash && a.blockHash !== b.blockHash) return false;
    return a.index !== null && b.index !== null && b.index > a.index;
  }
  function unique(rows) {
    const seen = new Set();
    return rows.filter(e => {
      // Some indexers omit the log index. Preserve indistinguishable records.
      if (e.contract !== "eth" && e.index === null) return true;
      const key = [e.tx, e.contract, e.index].join(":");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  async function request(url, signal, body, timeout=12000) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal.aborted) throw new Error("Cancelled");
    signal.addEventListener("abort", abort, {once:true});
    const timer = setTimeout(abort, timeout);
    try {
      const response = await fetch(url, {signal:controller.signal, credentials:"omit",
        referrerPolicy:"no-referrer", redirect:"error", cache:"no-store",
        ...(body ? {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body)} : {})});
      if (!response.ok) throw new Error("HTTP " + response.status);
      if (Number(response.headers.get("content-length")) > 8000000) throw new Error("Oversized response");
      return await response.json();
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
    }
  }
  async function rpc(method, key, signal) {
    const r = await request(RPC, signal, {id:1,jsonrpc:"2.0",method,params:[key]});
    if (r.error || r.id !== 1 || !Object.hasOwn(r,"result")) throw new Error("RPC unavailable");
    return r.result;
  }
  function decodeLog(log, transaction) {
    const topics = log.topics;
    if (topics?.[0]?.toLowerCase() !== TRANSFER) return null;
    // Four indexed topics indicate a different event shape, e.g. an NFT.
    if (topics.length === 4 && log.data === "0x") return null;
    if (topics.length !== 3 || !hash(log.data) || !topics.slice(1).every(t => /^0x0{24}[0-9a-f]{40}$/i.test(t))
      || !addr(log.address) || log.removed || hash(log.transactionHash) !== transaction.tx
      || hash(log.blockHash) !== transaction.blockHash || Number(log.blockNumber) !== transaction.block
      || !Number.isSafeInteger(Number(log.logIndex))) throw new Error("Inconsistent transfer log");
    return {...transaction, contract:addr(log.address),symbol:"Token",decimals:null,
      from:addr("0x"+topics[1].slice(-40)),to:addr("0x"+topics[2].slice(-40)),
      value:BigInt(log.data).toString(),method:"Transfer",status:"Indexed",index:Number(log.logIndex)};
  }
  async function rpcTransaction(key, signal) {
    const [tx, receipt] = await Promise.all([rpc("eth_getTransactionByHash",key,signal),
      rpc("eth_getTransactionReceipt",key,signal)]);
    if (!tx) throw new Error("Transaction not found on Ethereum mainnet. Check the hash or retry after it is indexed.");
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
    const notes = ["PublicNode fallback · Token metadata unavailable. Amounts are raw units."];
    if (!receipt) notes.push("No receipt available yet.");
    const rows = [main];
    if (main.status === "Success") {
      for (const log of receipt.logs) {
        try { const e = decodeLog(log,main); if (e) rows.push(e); }
        catch { if (!notes.includes("Skipped malformed transfer logs.")) notes.push("Skipped malformed transfer logs."); }
      }
    }
    const fee = receipt?.effectiveGasPrice && receipt.gasUsed
      ? (BigInt(receipt.effectiveGasPrice)*BigInt(receipt.gasUsed)).toString() : null;
    return {key,kind:"transaction",rows,notes,fee,source:["PublicNode"],more:[]};
  }
  function cursorParams(params) {
    const out = {};
    for (const [k,v] of Object.entries(params || {})) {
      if (/^[a-z_]{1,40}$/.test(k) && !["token","type","filter"].includes(k)
          && ["string","number","boolean"].includes(typeof v) && String(v).length <= 180) out[k] = v;
    }
    return Object.keys(out).length ? out : null;
  }
  async function page(key, spec, signal) {
    const {token, follow, cursor} = spec;
    const isTx = !!hash(key);
    const path = (isTx ? "/transactions/" : "/addresses/") + key + (token ? "/token-transfers" : "/transactions");
    const params = new URLSearchParams({...cursor,...(token ? {type:"ERC-20"} : {}),
      ...(follow ? {filter:"from"} : {}),...(token && follow ? {token:follow.contract} : {})});
    let items, next, source = "Blockscout";
    try {
      if (spec.routePage) throw new Error("Use Routescan");
      const data = await request(SCOUT + path + "?" + params, signal, null, follow && !cursor ? 5500 : 12000);
      if (!Array.isArray(data.items) || data.items.length > 200) throw new Error("Missing items");
      items = data.items;
      const nextCursor = cursorParams(data.next_page_params);
      if (nextCursor) next = {...spec,cursor:nextCursor};
    } catch (error) {
      if (isTx || cursor || signal.aborted) throw error;
      const n = spec.routePage || 1;
      const p = new URLSearchParams({module:"account",action:token ? "tokentx" : "txlist",
        address:key,sort:"desc",page:n,offset:50,
        ...(follow ? {startblock:follow.block} : {}),...(follow && token ? {contractaddress:follow.contract} : {})});
      const data = await request(ROUTE + "?" + p,signal);
      if (!Array.isArray(data.result) || data.result.length > 200 ||
         (data.status !== "1" && !/no (transactions|records) found/i.test(data.message))) throw error;
      items = data.result;
      source = "Routescan";
      if (items.length === 50) next = {...spec,routePage:n+1};
    }
    const rows = [];
    let skipped = 0;
    for (const item of items) {
      const e = item && transfer(item, token, source === "Routescan");
      if (!e || (isTx ? e.tx !== key : (e.from !== key && e.to !== key))) { skipped++; continue; }
      if (!follow || later(follow, e)) rows.push(e);
    }
    return {rows,source,next,skipped};
  }
  async function loadPages(key,specs,signal) {
    const settled = await Promise.allSettled(specs.map(s => page(key,s,signal)));
    const data = {rows:[], more:[], notes:[], source:[], retry:[]};
    settled.forEach((item,i) => {
      if (item.status === "rejected") {
        data.notes.push((specs[i].token ? "ERC-20" : "ETH") + " history unavailable. Retry to check for missing records.");
        data.retry.push(specs[i]);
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
  async function lookup(key, signal) {
    if (hash(key)) {
      let detail;
      try {
        detail = await request(SCOUT + "/transactions/" + key,signal);
        const main = transfer(detail,false);
        if (!main || main.tx !== key) throw new Error("Unknown transaction");
        const data = {key,kind:"transaction",rows:[main],notes:[],source:["Blockscout"],more:[],
          fee:raw(detail.fee?.value), confirmations:count(detail.confirmations)};
        if (main.status === "Success") {
          const p = await page(key,{token:true},signal);
          if (p.rows.some(e => e.block !== main.block || (main.blockHash && e.blockHash && e.blockHash !== main.blockHash))) {
            throw new Error("Block mismatch");
          }
          data.rows.push(...p.rows.map(e => ({...e,timestamp:main.timestamp})));
          if (p.next) data.more.push(p.next);
          if (p.skipped) data.notes.push(p.skipped+" unsupported records skipped.");
        }
        return data;
      } catch {
        try { return await rpcTransaction(key,signal); }
        catch (err) {
          const main = detail && transfer(detail,false);
          if (main && main.tx === key) return {key,kind:"transaction",rows:[main],more:[],source:["Blockscout"],
            notes:["Token logs unavailable. The transaction summary is partial."]};
          if (err.message.startsWith("Transaction ")) throw err;
          throw new Error("Transaction providers unavailable. Retry in a moment.");
        }
      }
    }
    if (!addr(key)) throw new Error("Invalid address");
    const [summary, pages] = await Promise.all([
      request(SCOUT + "/addresses/" + key,signal).catch(() => null),
      loadPages(key,[{token:false},{token:true}],signal)]);
    if (!pages.source.length) throw new Error("Both history providers are unavailable. Retry in a moment.");
    const balance = addr(summary?.hash) === key ? raw(summary.coin_balance) : null;
    return {...pages,key,kind:"address",balance};
  }
  return {identify,addr,hash,decimal,transfer,decodeLog,eligible,later,unique,lookup,loadPages,ZERO};
})();
if (typeof module !== "undefined") module.exports = Chain;
