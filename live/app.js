/* global Chain */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const wallet = "0xd8da6bf26964af9d7eed9e03e53415d37aa96045";
  const swap = "0x9dc96c0d7c3b815630723c623577b35204b840c076e692b42e81e4ae56f622a2";
  const short = id => id ? id.slice(0,7) + "…" + id.slice(-5) : "Contract creation";
  const number = n => n == null ? "—" : n.toLocaleString("en-US");
  const stamp = ms => ms && Number.isFinite(new Date(ms).getTime()) ? new Date(ms).toISOString().replace("T"," ").slice(0,19) + " UTC" : "Time unavailable";
  const asset = e => e.contract === "eth" ? "ETH" : e.symbol + " · " + short(e.contract);
  const amount = e => Chain.decimal(e.value,e.decimals) + (e.decimals === null ? " raw " : " ") + e.symbol;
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
  const explorer = key => "https://etherscan.io/" + (Chain.hash(key) ? "tx/" : "address/") + key;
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
    if (Chain.eligible(e)) actions.append(button("Follow recipient →",() => follow(e),"primary"));
    if (state.kind !== "transaction") actions.append(button("Open transaction",() => search(e.tx)));
    actions.append(button("Inspect",() => inspect(e)));
    return actions;
  }
  function inspect(e) {
    const box = $("record");
    box.replaceChildren();
    const fields = [["Status",e.status],["Amount",amount(e)],["Raw units",e.value],["Asset",asset(e)],
      ["Contract",e.contract === "eth" ? "Native ETH" : e.contract],
      ["From",e.from],["To",e.to || "Contract creation"],["Transaction",e.tx],
      ["Block",e.block ?? "Pending"],["Block hash",e.blockHash || "Unavailable"],
      [e.contract === "eth" ? "Transaction index" : "Log index",e.index ?? "Unknown"],["Time",stamp(e.timestamp)]];
    for (const [name,value] of fields) {
      const entry = el("div",undefined,"field");
      entry.append(el("small",name),el("code",value));
      if (Chain.addr(value) || name === "Transaction") entry.append(button("Trace ↗",() => {
        $("inspect").close();
        search(value);
      }));
      box.append(entry);
    }
    box.append(button("Copy transaction hash",() => copy(e.tx)));
    $("inspect").showModal();
  }
  function node(address, label, cls) {
    const b = button("",() => search(address),"node "+cls);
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
    const isToken = e.contract !== "eth";
    const positive = Chain.eligible(e);
    const isZero = e.value === "0";
    const action = ["Failed","Pending","Unknown"].includes(e.status) ? e.status :
      isZero ? (isToken ? "Zero value" : "Contract call") :
      e.from === Chain.ZERO ? "Mint" : e.to === Chain.ZERO ? "Burn" : "Transfer";
    $("position").textContent = action + " · " + (e.block ? "#" + number(e.block) : "Unmined");
    const graph = el("div",undefined,"graph"+(positive ? "" : " inactive"));
    const bridge = $("bridge").content.firstElementChild.cloneNode(true);
    const tag = button(positive ? e.symbol + "  →" : action,() => inspect(e),"inspect-tag");
    tag.title = amount(e);
    bridge.append(tag,el("span",positive ? compact(Chain.decimal(e.value,e.decimals)) + (e.decimals===null ? " raw" : "") : e.status));
    graph.append(node(e.from,"Sender","source"),bridge,node(e.to,e.to === Chain.ZERO ? "Burn" : "Recipient","destination"));
    diagram.append(graph);
    const text = el("div",undefined,"description");
    const attempted = ["Failed","Pending","Unknown"].includes(e.status);
    text.append(el("strong",(attempted ? "Requested · " : "")+amount(e)),
      el("span",isToken ? "ERC-20 · " + short(e.contract) + " · Log " + (e.index ?? "unknown") : "Native ETH · " + e.method));
    details.append(text,actionsFor(e));
  }
  function stats() {
    const data = state;
    const metric = (label,value,note) => {
      const box = el("div",undefined,"metric");
      box.append(el("span",label),el("strong",value),el("small",note));
      return box;
    };
    const tokens = data.rows.filter(e => e.contract !== "eth");
    const values = data.kind === "transaction" ? [
      metric("Status",data.rows[0].status,data.rows[0].method),
      metric("Block",number(data.rows[0].block),stamp(data.rows[0].timestamp)),
      metric("Network fee",data.fee ? compact(Chain.decimal(data.fee,18)) : "—","ETH"),
      metric("ERC-20 logs",tokens.length,new Set(tokens.map(e=>e.contract)).size + " token contracts")
    ] : [
      metric(data.kind==="follow" ? "Prior block" : "ETH balance",data.kind==="follow" ? number(data.path.at(-1).block) :
        data.balance == null ? "—" : compact(Chain.decimal(data.balance,18)),data.kind==="follow" ? "Earlier records excluded" : "Provider snapshot"),
      metric("Transactions",data.rows.length - tokens.length,"Top-level calls loaded"),
      metric("ERC-20 events",tokens.length,"Token transfers loaded"),
      metric("Counterparties",new Set(data.rows.map(e=>e.from === data.key ? e.to : e.from).filter(Boolean)).size,"Across loaded records")
    ];
    $("stats").replaceChildren(...values);
  }
  function direction(e) {
    if (state.kind === "transaction") return e.contract === "eth" ? "TX" : "LOG";
    return e.from === e.to ? "SELF" : e.from === state.key ? "OUT" : "IN";
  }
  function renderRows(reset = false) {
    const term = $("filter").value.trim().toLowerCase();
    const results = state.rows.filter(e =>
      ($("asset").value === "all" || e.contract === $("asset").value) &&
      ($("direction").value === "all" || ($("direction").value === "in" ? e.to === state.key : e.from === state.key)) &&
      [e.tx,e.from,e.to,e.contract,e.symbol,e.block,e.method,e.status,e.value].join(" ").toLowerCase().includes(term));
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
      value.append(el("b",compact(Chain.decimal(e.value,e.decimals)) + (e.decimals === null ? " raw" : "") + " " + e.symbol),
        el("span",e.contract==="eth" ? e.status+" · "+e.method : "ERC-20 · "+short(e.contract)));
      row.title = amount(e);
      row.append(tag,tx,pair,value,el("span","›","chev"));
      list.append(row);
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
    $("addressTitle").hidden = isTx;
    $("transactionTitle").hidden = !isTx;
    $("key").value = state.key;
    $("subject").textContent = state.key;
    $("external").href = explorer(state.key);
    $("source").textContent = state.source.join(" + ") + " / " + (history ? "Later transfers" : "Ethereum") + " / " + stamp(state.time);
    $("issues").replaceChildren(...[...new Set(state.notes)].map(s=>el("p",s,"warning")));
    const path = $("trail");
    path.hidden = !history;
    if (history) {
      path.replaceChildren(el("small","Selected path · " + state.path.length + " hop(s)"));
      state.path.forEach((e,i) => path.append(button((i+1) + "   " + short(e.from) + " → " + short(e.to) + "   ·   " + amount(e),() => inspect(e),"path-step")));
      path.append(el("p","The ledger shows later outgoing transfers of " + asset(state.path.at(-1)) + " in the loaded window. Each step is a possible connection, not proof of the same funds."));
    }
    $("back").hidden = !stack.length;
    $("direction").hidden = isTx || history;
    const oldAsset = $("asset").value;
    $("asset").replaceChildren(new Option("All assets","all"));
    const assets = new Map(state.rows.map(e=>[e.contract,asset(e)]));
    for (const [id,label] of assets) $("asset").add(new Option(label,id));
    if (!keep) {
      $("filter").value = "";
      $("direction").value = "all";
      page = 0;
    } else if (assets.has(oldAsset)) $("asset").value = oldAsset;
    $("more").hidden = !state.more.length;
    $("limit").textContent = state.rows.length + " records loaded · " + (state.more.length ? "More records available" : "No further pages returned") + " · Provider data may be incomplete";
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
  function search(input) {
    const key = Chain.identify(input);
    if (!key) {
      cancel();
      $("notice").textContent = "Enter 0x followed by 40 hex characters for an address or 64 for a transaction hash.";
      $("key").focus();
      return;
    }
    $("key").value = key;
    return run(signal => Chain.lookup(key,signal));
  }
  function follow(e) {
    if (!Chain.eligible(e)) return;
    run(async signal => {
      const path = [...(state.path||[]),e];
      const inView = state.rows.filter(other => Chain.later(e,other));
      const pages = await Chain.loadPages(e.to,[{token:e.contract!=="eth",follow:e}],signal);
      if (!pages.source.length && !inView.length) throw new Error("Recipient history unavailable. Try again shortly.");
      return {...pages,kind:"follow",key:e.to,path,rows:[...inView,...pages.rows],
        source:[...new Set([...pages.source,...(inView.length ? state.source : [])])]};
    });
  }
  $("more").onclick = () => run(async signal => {
    const p = await Chain.loadPages(state.key,state.more,signal);
    if (!p.source.length) throw new Error("Could not load the next page. Please retry.");
    const tx = state.kind === "transaction" && state.rows[0];
    if (tx && p.rows.some(e=>e.block !== tx.block || (tx.blockHash && e.blockHash && e.blockHash !== tx.blockHash))) {
      throw new Error("Block mismatch. Refresh the original transaction.");
    }
    if (tx) p.rows.forEach(e=>e.timestamp = tx.timestamp);
    return {...state,rows:state.rows.concat(p.rows),notes:state.notes.concat(p.notes),
      more:p.more.concat(p.retry),source:[...new Set(state.source.concat(p.source))]};
  },true);
  $("lookup").onsubmit = e => { e.preventDefault(); search($("key").value); };
  $("wallet-example").onclick = () => search(wallet);
  $("tx-example").onclick = () => search(swap);
  $("cancel").onclick = cancel;
  $("copy").onclick = () => copy(state.key);
  $("back").onclick = () => { cancel(); $("notice").textContent=""; render(stack.pop()); };
  $("close").onclick = () => $("inspect").close();
  for (const id of ["filter","asset","direction"]) $(id).oninput = () => { page=0; renderRows(true); };
  for (const [id,delta] of [["prev",-1],["next",1]]) $(id).onclick = () => {
    page+=delta; renderRows(true); $("ledger").scrollIntoView();
  };
  $("save").onclick = () => {
    const {key,kind,time,source,notes,rows,balance,fee,path,more} = state;
    const data = {format:"tracecheck-live/1",chainId:1,assurance:"provider-asserted",key,kind,
      observedAt:new Date(time).toISOString(),source,notes,moreAvailable:!!more.length,
      scope:"Loaded top-level transactions and ERC-20 events only. Unverified snapshot.",balance,fee,path,rows};
    const a = el("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
    a.download = "tracecheck-live-"+key.slice(0,12)+".json";
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  };
})();
