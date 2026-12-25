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
  async function lookup(key,id,signal) {
    const tx = C.hash(key);
    const plans = [
      ["Across", "https://app.across.to/api/" + (tx ? "deposit/status?depositTxHash="+key : "deposits?depositor="+key+"&limit=20"),across],
      ["LayerZero", "https://scan.layerzero-api.com/v1/messages/"+(tx ? "tx/" : "wallet/")+key,layerZero]
    ];
    const result = {links:[],unavailable:[],limited:!tx};
    const groups = await Promise.allSettled(plans.map(async ([name,url,normalize]) => {
      let data;
      try { data = await C.request(url,signal,null,6500); }
      catch (e) { if (e.status === 404) return []; throw e; }
      const list = name==="Across" ? (tx ? [data] : data) : data.data;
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
  return {lookup,across,layerZero};
})();
if (typeof module !== "undefined") module.exports = Bridges;
