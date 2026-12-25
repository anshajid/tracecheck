/* Explicit cross-chain links only. Never join by amount, time or matching account. */
const Bridges = (() => {
  "use strict";
  const C = typeof module !== "undefined" ? require("./chain.js") : Chain;
  const eidMap = new Map(Object.entries(C.networks).map(([id,n]) => [n.eid,Number(id)]));
  const status = value => typeof value === "string" && /^[a-z_ -]{1,32}$/i.test(value) ? value : "unknown";
  const chain = value => Number.isSafeInteger(Number(value)) && Number(value)>0 ? Number(value) : null;
  function across(x, key, id) {
    const from = chain(x.originChainId), to = chain(x.destinationChainId);
    const origin = C.hash(x.depositTxHash), destination = C.hash(x.fillTx);
    if (!origin || !from || !to || from !== id || from === to) return null;
    if (C.hash(key) ? origin !== key : C.addr(x.depositor) !== key) return null;
    return {protocol:"Across",from,to,origin,destination,status:status(x.status),
      reference:/^\d{1,78}$/.test(x.depositId) ? String(x.depositId) : null,
      depositor:C.addr(x.depositor),recipient:C.addr(x.recipient),
      inputToken:C.addr(x.inputToken),outputToken:C.addr(x.outputToken),
      inputAmount:/^\d{1,78}$/.test(x.inputAmount) ? String(x.inputAmount) : null,
      outputAmount:/^\d{1,78}$/.test(x.outputAmount) ? String(x.outputAmount) : null};
  }
  function layerZero(x,key,id) {
    const from = eidMap.get(Number(x.pathway?.srcEid)), to = eidMap.get(Number(x.pathway?.dstEid));
    const origin = C.hash(x.source?.tx?.txHash), destination = C.hash(x.destination?.tx?.txHash);
    if (!origin || !from || !to || from === to) return null;
    if (C.hash(key) ? !(from === id && origin === key || to === id && destination === key)
        : from !== id || C.addr(x.source?.tx?.from) !== key) return null;
    return {protocol:"LayerZero",from,to,origin,destination,status:status(x.status?.name),
      reference:C.hash(x.guid)};
  }
  function matches(link,key,id) {
    const {from,to,origin,destination,depositor}=link;
    if (!origin || !C.networks[from] || !C.networks[to] || from===to) return null;
    const valid=C.hash(key) ? (id===from && key===origin || id===to && key===destination)
      : id===from && C.addr(key) && depositor===key;
    return valid ? link : null;
  }
  // Wormhole identifiers are protocol IDs, distinct from both EVM IDs and LayerZero EIDs.
  const wormholeIds=new Map([[2,1],[5,137],[14,42220],[23,42161],[24,10],[30,8453],[44,130]]);
  function wormhole(x,key,id) {
    const a=x.sourceChain, b=x.targetChain, properties=x.content?.standarizedProperties;
    if (a?.chainId!==x.emitterChain || (properties?.toChain && b && properties.toChain!==b.chainId)) return null;
    return matches({protocol:"Wormhole",from:wormholeIds.get(a?.chainId),to:wormholeIds.get(b?.chainId || properties?.toChain),
      origin:C.hash(a?.transaction?.txHash),destination:C.hash(b?.transaction?.txHash),
      status:status(b?.status || a?.status),depositor:C.addr(a?.from),recipient:C.addr(properties?.toAddress),
      reference:/^\d+\/[0-9a-f]{64}\/\d+$/i.test(x.id) ? x.id : null},key,id);
  }
  const axelarIds=new Map([["ethereum",1],["base",8453],["arbitrum",42161],["optimism",10],
    ["polygon",137],["celo",42220],["unichain",130],["soneium",1868],["ink",57073]]);
  function axelar(x,key,id) {
    const call=x.call, dest=x.executed, origin=C.hash(call?.transactionHash);
    const name=call?.returnValues?.destinationChain;
    if (x.is_invalid_call || x.is_invalid_destination_chain || x.is_invalid_payload_hash ||
        (dest && (dest.chain!==name || (dest.sourceTransactionHash && C.hash(dest.sourceTransactionHash)!==origin)))) return null;
    return matches({protocol:"Axelar",from:axelarIds.get(call?.chain),to:axelarIds.get(name),
      origin,destination:C.hash(dest?.transactionHash),status:status(x.status),
      depositor:C.addr(call?.transaction?.from),reference:C.hash(x.command_id)},key,id);
  }
  function lifi(x,key,id) {
    const a=x.sending,b=x.receiving;
    if (x.status==="NOT_FOUND" || (a?.token?.chainId && a.token.chainId!==a.chainId) ||
        (b?.token?.chainId && b.token.chainId!==b.chainId)) return null;
    return matches({protocol:"LI.FI",tool:/^[a-z0-9._-]{1,40}$/i.test(x.tool || "") ? x.tool : null,
      from:chain(a?.chainId),to:chain(b?.chainId),origin:C.hash(a?.txHash),destination:C.hash(b?.txHash),
      status:status(x.status),depositor:C.addr(x.fromAddress),recipient:C.addr(x.toAddress),
      reference:C.hash(x.transactionId)},key,id);
  }
  async function lookup(key,id,signal) {
    const tx = C.hash(key);
    const plans = [
      ["Across", "https://app.across.to/api/" + (tx ? "deposit/status?depositTxHash="+key : "deposits?depositor="+key+"&limit=20"),across],
      ["LayerZero", "https://scan.layerzero-api.com/v1/messages/"+(tx ? "tx/" : "wallet/")+key,layerZero],
      ["Wormhole","https://api.wormholescan.io/api/v1/operations?"+(tx ? "txHash=" : "address=")+key+"&pageSize=20",wormhole],
      ["LI.FI","https://li.quest/v1/"+(tx ? "status?txHash=" : "analytics/transfers?wallet=")+key,lifi]
    ];
    if (tx) plans.push(["Axelar","https://api.axelarscan.io/gmp/searchGMP?txHash="+key,axelar]);
    const result = {links:[],unavailable:[],limited:!tx};
    const groups = await Promise.allSettled(plans.map(async ([name,url,normalize]) => {
      let data;
      try { data = await C.request(url,signal,null,6500); }
      catch (e) { if (e.status === 404) return []; throw e; }
      const list = name==="Across" ? (tx ? [data] : data) :
        name==="Wormhole" ? data.operations :
        name==="LI.FI" ? (tx ? (data.batchStatus?.calls ?? [data]) : data.transfers) : data.data;
      if (!Array.isArray(list)) throw new Error("Malformed bridge response");
      if (list.length>50 || data?.pagination?.maxIndex > 0 || data?.nextToken) result.limited=true;
      return list.slice(0,50).map(item=>normalize(item,key,id)).filter(link=>link && C.networks[link.to]);
    }));
    groups.forEach((group,i)=>{
      if (group.status === "fulfilled") result.links.push(...group.value);
      else result.unavailable.push(plans[i][0]);
    });
    return result;
  }
  return {lookup,across,layerZero,wormhole,axelar,lifi};
})();
if (typeof module !== "undefined") module.exports = Bridges;
