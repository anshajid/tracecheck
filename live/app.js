/* global Chain, Bridges, historyControls, WalletHistory */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const wallet = "0xd8da6bf26964af9d7eed9e03e53415d37aa96045";
  const swap = "0x9dc96c0d7c3b815630723c623577b35204b840c076e692b42e81e4ae56f622a2";
  const short = id => id ? id.slice(0,7) + "…" + id.slice(-5) : "Contract creation";
  const number = n => n == null ? "—" : n.toLocaleString("en-US");
  const stamp = ms => ms && Number.isFinite(new Date(ms).getTime()) ? new Date(ms).toISOString().replace("T"," ").slice(0,19) + " UTC" : "Time unavailable";
  const net = id => Chain.networks[id].name;
  const numberTag = e => e.tokenId === undefined ? "" : " #" + e.tokenId;
  const asset = e => Chain.isNative(e) ? e.symbol : e.symbol + numberTag(e) + " · " + short(e.contract);
  const amount = e => Chain.decimal(e.value,e.decimals) + (e.decimals === null ? " raw " : " ") + e.symbol + numberTag(e);
  const typeOf = e => e.tokenId !== undefined ? "NFTs" : e.standard;
  let kind = "All";
  function compact(value) {
    if (value.length <= 16) return value;
    const [whole,frac] = value.split(".");
    if (whole.length > 12) return whole.slice(0,7) + "…";
    return frac ? whole + "." + frac.slice(0,Math.max(4,12-whole.length)) + "…" : value;
  }
  function el(tag, text, cls) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  function button(text, fn, cls="outline") {
    const b = el("button",text,cls);
    b.onclick = fn;
    return b;
  }
  const explorer = key => "https://" + Chain.networks[state.chainId].scan + "/" + (Chain.hash(key) ? "tx/" : "address/") + key;
  let state, controller, page = 0, selected, toastTimer;
  const stack = [];
  function copy(value) {
    navigator.clipboard?.writeText(value).then(() => {
      clearTimeout(toastTimer);
      $("toast").textContent = "Copied";
      toastTimer = setTimeout(() => $("toast").textContent = "",1800);
    }).catch(() => window.prompt("Copy this value",value));
    if (!navigator.clipboard) window.prompt("Copy this value",value);
  }
  function actionsFor(e) {
    const actions = el("div",undefined,"record-actions");
    if (e.tokenId !== undefined && state.kind !== "nft") actions.append(button("NFT history",() => nftHistory(e)));
    if (Chain.eligible(e)) actions.append(button("Follow recipient →",() => follow(e),"primary"));
    if (state.kind !== "transaction") actions.append(button("Open transaction",() => search(e.tx)));
    actions.append(button("Inspect",() => inspect(e)));
    return actions;
  }
  function inspect(e) {
    const box = $("record");
    box.replaceChildren();
    const fields = [["Network",net(e.chainId)],["Type",e.standard],["Status",e.status],["Amount",amount(e)],["Raw units",e.value],["Asset",asset(e)],
      ["Contract",Chain.isNative(e) ? "Native "+e.symbol : e.contract],
      ["From",e.from],["To",e.to || "Contract creation"],["Transaction",e.tx],
      ["Block",e.block ?? "Pending"],["Block hash",e.blockHash || "Unavailable"],
      [Chain.isCall(e) ? "Call index" : Chain.isNative(e) ? "Transaction index" : "Log index",e.index ?? "Unknown"],["Time",stamp(e.timestamp)]];
    if (e.tracePath) fields[fields.findIndex(([key])=>key==="Call index")]=["Trace path",e.tracePath.join(".")];
    if (e.tokenId !== undefined) fields.splice(2,0,["Token ID",e.tokenId]);
    if (Chain.isCall(e)) fields.splice(2,0,["Call type",e.method],["Transaction index",e.txIndex ?? "Unknown"]);
    for (const [name,value] of fields) {
      const entry = el("div",undefined,"field");
      entry.append(el("small",name),el("code",value));
      if (["Contract","From","To","Transaction"].includes(name) && Chain.identify(value)) entry.append(button("Trace ↗",() => {
        $("inspect").close();
        search(value,e.chainId);
      }));
      box.append(entry);
    }
    box.append(button("Copy transaction hash",() => copy(e.tx)));
    $("inspect").showModal();
  }
  function node(address, label, cls) {
    const b = button("",() => search(address,state.chainId),"node "+cls);
    b.append($("orb").content.cloneNode(true),el("span",short(address),"node-address"),el("span",label,"node-role"));
    b.title = address ? "Trace " + address : "Contract creation";
    b.disabled = !address || address === Chain.ZERO;
    return b;
  }
  function renderMap(e) {
    selected = e;
    const diagram = $("diagram"), details = $("details");
    diagram.replaceChildren();
    details.replaceChildren();
    if (!e) {
      $("position").textContent = "No selection";
      diagram.append(el("p","No matching records in the loaded data.","no-match"));
      return;
    }
    const isToken = !Chain.isNative(e);
    const positive = Chain.eligible(e);
    const isZero = e.value === "0";
    const action = ["Failed","Pending","Unknown"].includes(e.status) ? e.status :
      isZero ? (isToken ? "Zero value" : "Contract call") :
      e.from === Chain.ZERO ? "Mint" : e.to === Chain.ZERO ? "Burn" : e.standard;
    $("position").textContent = action + " · " + (e.block ? "#" + number(e.block) : "Unmined");
    const graph = el("div",undefined,"graph"+(positive ? "" : " inactive"));
    const bridge = $("bridge").content.firstElementChild.cloneNode(true);
    const tag = button(positive ? e.symbol + "  →" : action,() => inspect(e),"inspect-tag");
    tag.title = amount(e);
    bridge.append(tag,el("span",positive ? compact(Chain.decimal(e.value,e.decimals)) + (e.decimals===null ? " raw" : "") : e.status));
    graph.append(node(e.from,e.from === Chain.ZERO ? "Mint" : "Sender","source"),bridge,node(e.to,e.to === Chain.ZERO ? "Burn" : "Recipient","destination"));
    diagram.append(graph);
    const text = el("div",undefined,"description");
    const attempted = ["Failed","Pending","Unknown"].includes(e.status);
    text.append(el("strong",(attempted ? "Requested · " : "")+amount(e)),
      el("span",isToken ? e.standard + " · " + short(e.contract) + " · Log " + (e.index ?? "unknown") : e.standard + " · " + e.method));
    details.append(text,actionsFor(e));
  }
  function stats() {
    const data = state, unit=Chain.native(data.chainId);
    const metric = (label,value,note) => {
      const box = el("div",undefined,"metric");
      box.append(el("span",label),el("strong",value),el("small",note));
      return box;
    };
    const tokens = data.rows.filter(e => e.standard === "ERC-20");
    const calls = data.rows.filter(e => Chain.isCall(e)).length;
    const nfts = data.rows.filter(e => e.tokenId !== undefined).length;
    if (data.kind==="nft") {
      $("stats").replaceChildren(metric("Collection",data.nft.symbol,short(data.key)),
        metric("Token ID",compact(data.nft.tokenId),data.nft.standard),
        metric("Transfers",nfts,"Loaded events"),
        metric("Addresses",new Set(data.rows.flatMap(e=>[e.from,e.to]).filter(a=>a!==Chain.ZERO)).size,"Excluding zero address"));
      return;
    }
    const values = data.kind === "transaction" ? [
      metric("Status",data.rows[0].status,data.rows[0].method),
      metric("Block",number(data.rows[0].block),stamp(data.rows[0].timestamp)),
      metric("Network fee",data.fee ? compact(Chain.decimal(data.fee,18)) : "—",unit),
      metric("Internal "+unit,calls,nfts + " NFTs · " + tokens.length + " ERC-20")
    ] : [
      data.scan ? metric("Through block",number(data.scan.head),data.scan.anchor.tag+" at scan start") : metric(data.kind==="follow" ? "Prior block" : unit+" balance",data.kind==="follow" ? number(data.path.at(-1).block) :
        data.balance == null ? "—" : compact(Chain.decimal(data.balance,18)),data.kind==="follow" ? "Earlier records excluded" : "Provider snapshot"),
      metric("Internal "+unit,calls,data.rows.filter(e=>e.standard===unit).length+" top-level transactions"),
      metric("NFT transfers",nfts,tokens.length + " ERC-20 events"),
      metric("Counterparties",new Set(data.rows.map(e=>e.from === data.key ? e.to : e.from).filter(Boolean)).size,"Across loaded records")
    ];
    $("stats").replaceChildren(...values);
  }
  function direction(e) {
    if (state.kind==="nft") return e.from===Chain.ZERO ? "MINT" : e.to===Chain.ZERO ? "BURN" : "NFT";
    if (state.kind === "transaction") return Chain.isCall(e) ? "CALL" : e.tokenId !== undefined ? "NFT" : Chain.isNative(e) ? "TX" : "LOG";
    return e.from === e.to ? "SELF" : e.from === state.key ? "OUT" : "IN";
  }
  function renderRows(reset = false) {
    const term = $("filter").value.trim().toLowerCase();
    const results = state.rows.filter(e =>
      (kind === "All" || typeOf(e) === kind) &&
      ($("asset").value === "all" || Chain.assetKey(e) === $("asset").value) &&
      ($("direction").value === "all" || ($("direction").value === "in" ? e.to === state.key : e.from === state.key)) &&
      [e.tx,e.from,e.to,e.contract,e.symbol,e.block,e.method,e.status,e.value,e.tokenId,e.standard].join(" ").toLowerCase().includes(term));
    const size = 12;
    const pages = Math.ceil(results.length / size);
    page = Math.min(page,Math.max(0,pages-1));
    const visible = results.slice(page*size,(page+1)*size);
    if (reset || !visible.includes(selected)) renderMap(visible.find(Chain.eligible) || visible[0]);
    $("count").textContent = results.length;
    $("pager").hidden = pages < 2;
    $("prev").disabled = page === 0;
    $("next").disabled = page >= pages-1;
    document.querySelector("#pager span").textContent = (page+1) + " / " + pages;
    const list = $("entries");
    list.replaceChildren();
    if (!visible.length) list.append(el("p","No matching activity in this window.","no-match"));
    for (const e of visible) {
      const row = button("",() => {
        renderMap(e);
        for (const r of list.children) r.setAttribute("aria-pressed",String(row===r));
        $("map").scrollIntoView({block:"start"});
      },"entry");
      row.setAttribute("aria-pressed",String(e===selected));
      const dir = direction(e);
      const tag = el("span",dir,"direction "+dir);
      const tx = el("div");
      tx.append(el("b",short(e.tx)),el("span","#" + number(e.block) + (e.index === null ? "" : " / " + e.index)));
      const pair = el("div",undefined,"pair");
      pair.append(el("b",short(e.from)+" → "+short(e.to)),el("span",stamp(e.timestamp)));
      const value = el("div",undefined,"amount");
      value.append(el("b",compact(Chain.decimal(e.value,e.decimals)) + (e.decimals === null ? " raw" : "") + " " + e.symbol + numberTag(e)),
        el("span",Chain.isNative(e) ? (Chain.isCall(e) ? e.standard : e.status)+" · "+e.method : e.standard+" · "+short(e.contract)));
      row.title = amount(e);
      row.append(tag,tx,pair,value,el("span","›","chev"));
      list.append(row);
    }
  }
  function renderBridges() {
    const section = $("cross");
    section.hidden = !state.bridges;
    if (section.hidden) return;
    const {links,unavailable,limited} = state.bridges;
    const rows = $("links");
    rows.replaceChildren();
    $("links-count").textContent = links.length + (links.length===1 ? " link" : " links");
    for (const link of links) {
      const row = el("div",undefined,"cross-row");
      const meta = el("div",undefined,"cross-meta");
      meta.append(el("strong",link.protocol + (link.tool ? " · "+link.tool : link.protocol==="Across" ? " deposit" : link.protocol==="LI.FI" ? " route" : " message")),
        el("span",link.status,"bridge-status"));
      const legs = el("div",undefined,"legs");
      for (const [network,tx] of [[link.from,link.origin],[link.to,link.destination]]) {
        if (legs.children.length) legs.append(el("span","→","cross-arrow"));
        const active = tx === state.key && network === state.chainId;
        const leg = button("",()=>search(tx,network,link),"leg");
        leg.disabled = !tx || active;
        leg.append(el("b",net(network)),el("span",tx ? short(tx) : "Awaiting hash"),
          el("small",active ? "Current" : tx ? "Trace ↗" : "Unavailable"));
        leg.title = tx || "No destination transaction reported";
        legs.append(leg);
      }
      row.append(meta,legs);
      const evidence = el("details");
      evidence.append(el("summary","Inspect link"),el("pre",JSON.stringify(link,null,2)));
      row.append(evidence);
      rows.append(row);
    }
    $("cross-note").textContent = [
      links.length ? "Select a linked transaction to trace it on its network." : "No supported link returned for this lookup.",
      limited ? "Only a recent page of bridge activity is shown." : "",
      unavailable.length ? "Unavailable: " + unavailable.join(", ") + "." : "",
      "A message alone does not prove asset movement. Multiple sources can report the same route."
    ].filter(Boolean).join(" ");
  }
  function renderKinds() {
    const box = $("kinds");
    box.replaceChildren();
    const unit=Chain.native(state.chainId);
    for (const label of ["All",unit,"Internal "+unit,"ERC-20","NFTs"]) {
      const n = state.rows.filter(e=>label==="All" || typeOf(e)===label).length;
      const btn = button(label+"  "+n,()=>{
        kind=label;
        page=0;
        $("asset").value="all";
        renderKinds();
        renderRows(true);
        $("map").scrollIntoView({block:"start"});
      },"kind");
      btn.disabled=!n;
      btn.dataset.type=label;
      btn.setAttribute("aria-pressed",String(kind===label));
      box.append(btn);
    }
  }
  function render(next, keep=false) {
    state = next;
    const isTx = state.kind==="transaction";
    const history = state.kind==="follow";
    state.rows = Chain.unique(state.rows);
    if (!isTx) state.rows.sort((a,b) => (history ? 1 : -1)*((a.block??Infinity)-(b.block??Infinity) || (a.index??0)-(b.index??0)));
    $("results").hidden = false;
    $("save").hidden = false;
    $("home").hidden = true;
    document.body.classList.add("loaded");
    $("addressTitle").hidden = isTx || state.kind==="nft";
    $("nftTitle").hidden = state.kind!=="nft";
    $("transactionTitle").hidden = !isTx;
    $("key").value = state.key;
    $("chain").value = state.chainId;
    $("active-net").textContent = net(state.chainId);
    $("external").textContent = net(state.chainId) + " explorer ↗";
    renderBridges();
    scans.show(state);
    $("archive").hidden=!state.coverage;
    if (state.coverage) {
      const wallet=state.kind==="address";
      $("jump").hidden=!wallet;
      const end=Math.max(...state.coverage.map(r=>r.end));
      $("end-block").value=end;
      $("earlier").disabled=previousEnd()<0;
      $("ranges").replaceChildren(...state.coverage.map(r=>{
        const line=el("p");
        line.append(el("b",r.source),el("span",r.scope),el("code","#"+number(r.start)+(r.start===r.end?"":" – #"+number(r.end))));
        return line;
      }),el("small","Only the blocks listed above were checked. Gaps may contain activity."+(wallet?" Balance and bridge results are current.":"")));
    }
    $("subject").textContent = state.key;
    $("external").href = explorer(state.key);
    $("source").textContent = state.source.join(" + ") + " / " + net(state.chainId) + " / " + stamp(state.time);
    $("issues").replaceChildren(...[...new Set(state.notes)].map(s=>el("p",s,"warning")));
    const path = $("trail");
    path.hidden = !history;
    if (history) {
      path.replaceChildren(el("small","Selected path · " + state.path.length + " hop(s)"));
      state.path.forEach((e,i) => path.append(button((i+1) + "   " + short(e.from) + " → " + short(e.to) + "   ·   " + amount(e),() => inspect(e),"path-step")));
      path.append(el("p","The ledger shows later outgoing transfers of " + asset(state.path.at(-1)) + " in the loaded window. Each step is a possible connection, not proof of the same funds."));
    }
    $("back").hidden = !stack.length;
    $("direction").hidden = isTx || history || state.kind==="nft";
    const oldAsset = $("asset").value;
    $("asset").replaceChildren(new Option("All assets","all"));
    const assets = new Map(state.rows.map(e=>[Chain.assetKey(e),asset(e)]));
    for (const [id,label] of assets) $("asset").add(new Option(label,id));
    if (!keep) {
      kind = state.initialFilter || "All";
      $("filter").value = "";
      $("direction").value = "all";
      page = 0;
    } else if (assets.has(oldAsset)) $("asset").value = oldAsset;
    $("more").hidden = !state.more.length;
    $("limit").textContent = state.scan ? state.rows.length+" records loaded · "+state.scanMessage :
      state.rows.length + " records loaded · " + (state.more.length ? "More records available" : "No further pages returned") + " · Provider data may be incomplete";
    renderKinds();
    stats();
    renderRows(!keep);
    if (!keep) window.scrollTo({top:0,behavior:"instant"});
  }
  function cancel() {
    controller?.abort();
    controller = null;
    $("busy").hidden = true;
    $("results").inert = false;
    $("save").disabled = false;
  }
  async function run(task, keep=false) {
    cancel();
    const request = new AbortController();
    controller = request;
    $("notice").textContent = "";
    $("busy").hidden = false;
    $("results").inert = true;
    $("save").disabled = true;
    if (!keep) window.scrollTo({top:0,behavior:"instant"});
    try {
      const next = await task(request.signal);
      if (request.signal.aborted) return;
      if (!keep && state) {
        stack.push(state);
        if (stack.length > 15) stack.shift();
      }
      render({...next,time:Date.now()},keep);
    } catch (err) {
      if (!request.signal.aborted) {
        $("notice").textContent = err.message + (state ? " Previous results retained." : "");
        window.scrollTo({top:0,behavior:"instant"});
      }
    } finally {
      if (controller === request) cancel();
    }
  }
  function previousEnd() {
    const outgoing=state.rows.filter(e=>e.standard==="ETH" && e.from===state.key).map(e=>e.block);
    const native=state.coverage.filter(r=>r.scope.includes("transactions")).map(r=>r.start);
    return Math.min(...(outgoing.length ? outgoing : native.length ? native : state.coverage.map(r=>r.start)))-1;
  }
  $("jump").onsubmit=e=>{
    e.preventDefault();
    search(state.key,8453,null,null,{end:Number($("end-block").value)});
  };
  $("earlier").onclick=()=>search(state.key,8453,null,null,{end:previousEnd(),previous:true});
  $("latest").onclick=()=>search(state.key,8453);
  function search(input,id=state?.chainId ?? 1,via=null,preferred=null,archive={}) {
    const key = Chain.identify(input);
    if (!key) {
      cancel();
      $("notice").textContent = "Enter 0x followed by 40 hex characters for an address or 64 for a transaction hash.";
      $("key").focus();
      return;
    }
    $("key").value = key;
    $("chain").value=id;
    return run(async signal => {
      const [data,bridges] = await Promise.all([Chain.lookup(key,signal,id,archive),Bridges.lookup(key,id,signal)]);
      if (via && !bridges.links.some(b=>b.protocol===via.protocol && b.origin===via.origin && b.destination===via.destination)) {
        bridges.links.unshift(via);
      }
      return {...data,bridges,initialFilter:data.rows.some(e=>typeOf(e)===preferred) ? preferred : "All"};
    });
  }
  function nftHistory(e) {
    run(async signal=>{
      const data = await Chain.loadPages(e.contract,[{token:true,collectibles:true,instance:e}],signal,e.chainId);
      if (!data.source.length) throw new Error("The NFT history index is unavailable on this network.");
      return {...data,key:e.contract,kind:"nft",chainId:e.chainId,nft:e};
    });
  }
  function follow(e) {
    if (!Chain.eligible(e)) return;
    run(async signal => {
      const path = [...(state.path||[]),e];
      const inView = state.rows.filter(other => Chain.later(e,other));
      const pages = await Chain.loadPages(e.to,Chain.feeds(e),signal,state.chainId);
      if (!pages.source.length && !inView.length) throw new Error("Recipient history unavailable. Try again shortly.");
      return {...pages,kind:"follow",chainId:state.chainId,key:e.to,path,rows:[...inView,...pages.rows],
        source:[...new Set([...pages.source,...(inView.length ? state.source : [])])]};
    });
  }
  $("more").onclick = () => run(async signal => {
    const p = await Chain.loadPages(state.key,state.more,signal,state.chainId);
    if (!p.source.length) throw new Error("Could not load the next page. Please retry.");
    const tx = state.kind === "transaction" && state.rows[0];
    if (tx && p.rows.some(e=>e.block !== tx.block || (tx.blockHash && e.blockHash && e.blockHash !== tx.blockHash))) {
      throw new Error("Block mismatch. Refresh the original transaction.");
    }
    if (tx) p.rows.forEach(e=>e.timestamp = tx.timestamp);
    return {...state,coverage:state.coverage?.concat(p.coverage || []),rows:state.rows.concat(p.rows),notes:state.notes.concat(p.notes),
      more:p.more.concat(p.retry),source:[...new Set(state.source.concat(p.source))]};
  },true);
  const scans=historyControls({
    begin() {
      cancel();
      $("results").inert=true;
      $("results").hidden=true;
      $("save").disabled=true;
      $("home").hidden=true;
      document.body.classList.add("loaded");
    },
    end() {
      $("save").disabled=false;
      $("results").inert=false;
      $("results").hidden=!state;
      $("home").hidden=!!state;
      document.body.classList.toggle("loaded",!!state);
    },
    present(data,resumed) {
      cancel();
      if (state && !resumed) {
        stack.push(state);
        if (stack.length>15) stack.shift();
      }
      render(data);
    }
  });
  $("lookup").onsubmit = e => { e.preventDefault(); if (scans.submit()) return; search($("key").value,Number($("chain").value)); };
  $("base-example").onclick = () => search(wallet,8453);
  $("wallet-example").onclick = () => search(wallet,1);
  $("tx-example").onclick = () => search(swap,1);
  $("internal-example").onclick = () => search("0xcda80ab153416cfcc2e4dc716f6e602a1d0e8a7de1e1880ad2a269315ec1a88c",1,null,"Internal ETH");
  $("nft-example").onclick = () => search("0x534fa58682474c8ad7a6c6b02fc7ccde2fe987401c7dead65fb4e87ee337065a",1,null,"NFTs");
  $("bridge-example").onclick = () => search("0x4df3f4844d252b65b96f7c9386c109e0aa9c3bcdc5a4957a648ab82e573cbb3f",1);
  $("cancel").onclick = cancel;
  $("copy").onclick = () => copy(state.key);
  $("back").onclick = () => { cancel(); $("notice").textContent=""; render(stack.pop()); };
  $("close").onclick = () => $("inspect").close();
  $("asset").onchange = () => { kind="All"; renderKinds(); page=0; renderRows(true); };
  for (const id of ["filter","direction"]) $(id).oninput = () => { page=0; renderRows(true); };
  for (const [id,delta] of [["prev",-1],["next",1]]) $(id).onclick = () => {
    page+=delta; renderRows(true); $("ledger").scrollIntoView();
  };
  $("save").onclick = () => {
    const {key,kind,time,source,notes,rows,balance,fee,path,more} = state;
    const data = {format:"tracecheck-live/2",chainId:state.chainId,bridges:state.bridges,tokenId:state.nft?.tokenId,assurance:"provider-asserted",key,kind,
      walletHistory:state.scan && {fromBlock:0,through:state.scan.anchor,
        started:new Date(state.scan.started).toISOString(),feedsExhausted:WalletHistory.finished(state.scan),
        skipped:state.scan.skipped,pages:state.scan.pages,
        feeds:state.scan.feeds.map(f=>({name:f.name,records:f.count,exhausted:!f.pending.length}))},
      coverage:state.coverage,observedAt:new Date(time).toISOString(),source,notes,moreAvailable:state.scan?!WalletHistory.finished(state.scan):!!more.length,
      scope:"Loaded transactions, internal native transfers, ERC-20, ERC-721, ERC-1155 and indexed bridge records. Unverified snapshot.",balance,fee,path,rows};
    const a = el("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
    a.download = "tracecheck-live-"+key.slice(0,12)+".json";
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  };
})();
