/* global Chain, WalletHistory */
function historyControls(callbacks) {
  "use strict";
  const {present,begin,end}=callbacks;
  const H=WalletHistory, $=id=>document.getElementById(id);
  const number=n=>n.toLocaleString("en-US");
  const original=$("submit").innerHTML;
  const local="http://127.0.0.1:8787";
  let active=null, running=null, full=false, saved=false;
  const isBase=()=>Number($("chain").value)===8453;
  function configure() {
    const direct=$("access").value==="api";
    $("base-access").hidden=!isBase();
    $("credential").hidden=!direct;
    $("access-note").textContent=direct ?
      "A paid plan with Base access is required. The key goes only to Etherscan and is never saved." :
      location.origin===local ? "This local edition uses Etherscan’s read-only index. No API key needed." :
      "Run the helper on this computer first. If the browser blocks local access, open the local edition directly.";
    if (!direct && location.origin!==local) {
      const open=document.createElement("a");
      open.href=local+"/#base";
      open.target="_blank";
      open.rel="noopener noreferrer";
      open.textContent=" Open local edition ↗";
      open.onclick=()=>{
        const address=Chain.addr($("key").value.trim());
        open.href=local+"/#base"+(address?"/"+address:"");
      };
      $("access-note").append(open);
      const link=document.createElement("a");
      link.href="./tracecheck-local.zip";
      link.target="_blank";
      link.rel="noopener noreferrer";
      link.textContent=" · Download ZIP ↓";
      $("access-note").append(link);
      const guide=document.createElement("a");
      guide.href="https://github.com/anshajid/tracecheck#full-wallet-history";
      guide.textContent=" · Setup ↗";
      guide.target="_blank";
      guide.rel="noopener noreferrer";
      $("access-note").append(guide);
    }
    if (!direct || !isBase()) $("apikey").value="";
  }
  function mode(value) {
    full=value;
    $("quick").setAttribute("aria-pressed",String(!full));
    $("full").setAttribute("aria-pressed",String(full));
    $("full-options").hidden=!full;
    $("examples").hidden=full;
    $("key").placeholder=full ? "Public wallet address" : "Wallet address or transaction hash";
    if (full) $("submit").textContent="Scan wallet";
    else { $("submit").innerHTML=original; $("apikey").value=""; }
    configure();
  }
  function storage(hasSaved,message="") {
    saved=hasSaved;
    $("restore").hidden=$("forget").hidden=!saved;
    $("storage-note").textContent=message || (saved ?
      "Starting another scan with saving enabled replaces the saved scan." :
      "The saved wallet address and records stay on this device until cleared.");
  }
  function paint(scan,text) {
    $("scan-panel").hidden=false;
    $("scan-title").textContent=Chain.networks[scan.id].name+" · Wallet history";
    $("pause").hidden=!running;
    $("resume").hidden=!!running || H.finished(scan);
    $("scan-message").textContent=text;
    $("scan-total").textContent=number(scan.records)+" records · "+number(scan.pages)+" pages";
    $("feed-status").replaceChildren(...scan.feeds.map(f=>{
      const card=document.createElement("div");
      const title=document.createElement("span"), count=document.createElement("strong"), mark=document.createElement("small");
      const done=!f.pending.length;
      card.className=done?"scanned":"";
      title.textContent=H.labels[f.name];
      count.textContent=number(f.count);
      mark.textContent=done?"✓ Checked":running?"Pending":"Paused";
      card.append(title,count,mark);
      return card;
    }));
    $("scan-scope").textContent=scan.key.slice(0,8)+"…"+scan.key.slice(-6)+" · "+
      scan.via+" · Target #0 – #"+number(scan.head)+" ("+scan.anchor.tag+")"+
      (scan.skipped ? " · "+number(scan.skipped)+" unsupported rows skipped" : "")+
      " · Indexed records only. Open a transaction for bridge links and log order.";
  }
  function result(scan,rows,message) {
    const done=H.finished(scan);
    const notes=[];
    if (!done) notes.push("Partial history. Resume to check the remaining pages.");
    if (scan.skipped) notes.push(number(scan.skipped)+" unsupported records skipped.");
    return {key:scan.key,kind:"address",chainId:scan.id,source:[scan.via],notes,rows,time:Date.now(),
      more:[],scan,scanMessage:message};
  }
  function show(data) {
    active=data.scan ? data : null;
    $("scan-panel").hidden=!active;
    $("scan-wallet").hidden=!!active || data.kind!=="address";
    mode(!!active);
    if (active) {
      $("remember").checked=!!active.scan.saved;
      $("access").value=data.scan.via==="Etherscan API"?"api":"helper";
      configure();
      paint(data.scan,data.scanMessage);
    }
  }
  function summary(scan) {
    return scan.skipped ? "Feeds exhausted · some records skipped" : "All indexed feeds checked";
  }
  async function start(existing=null) {
    if (running) return;
    const key=existing?.key || Chain.addr($("key").value.trim());
    const id=existing?.chainId || Number($("chain").value);
    const via=existing?.scan.via || (id!==8453?"Blockscout":$("access").value==="api"?"Etherscan API":"Etherscan");
    const apiKey=$("apikey").value.trim();
    const notice=$("notice");
    notice.textContent="";
    if (!key) { notice.textContent="Full history requires a public wallet address.";return; }
    $("chain").value=id;
    $("key").value=key;
    if (via==="Etherscan API" && !/^[a-zA-Z0-9]{20,50}$/.test(apiKey)) {
      mode(true);
      $("access").value="api";configure();
      notice.textContent="Enter a Base-enabled Etherscan API key in the private field.";
      $("apikey").focus();return;
    }
    $("apikey").value="";
    const options={apiKey,endpoint:local+"/api/history"};
    const request=new AbortController(), signal=request.signal;
    let scan=existing?.scan, rows=existing?existing.rows.slice():[];
    let persist=existing ? !!scan.saved : $("remember").checked;
    begin();
    running=request;
    $("searchbox").inert=true;
    $("scan-panel").hidden=false;
    $("feed-status").replaceChildren();
    $("scan-title").textContent="Wallet history";
    $("pause").hidden=false;
    $("resume").hidden=true;
    $("scan-scope").textContent="";
    $("scan-total").textContent="";
    window.scrollTo({top:0,behavior:"instant"});
    const progress=text=>{ $("scan-message").textContent=text; };
    progress("Checking network head…");
    const save=async (mode,part)=>{
      if (!persist) return;
      try {
        await H.store(mode,scan,part);
        storage(true);
      } catch {
        persist=scan.saved=false;
        storage(saved,"Could not save this scan on disk. Keep this tab open to resume.");
      }
    };
    let message="Paused";
    try {
      if (!scan) {
        const anchor=await H.retry(()=>H.anchor(id,signal),signal,progress);
        signal.throwIfAborted();
        scan={...H.create(key,id,anchor.number,via),anchor,saved:persist};
        await save("start");
      }
      while (!H.finished(scan)) {
        signal.throwIfAborted();
        const feed=scan.feeds.slice(scan.next).concat(scan.feeds.slice(0,scan.next)).find(f=>f.pending.length);
        paint(scan,"Checking "+H.labels[feed.name]+"…");
        const part=await H.retry(()=>H.step(scan,options,signal),signal,progress);
        signal.throwIfAborted();
        if (part.scan.pages>scan.pages) {
          scan=part.scan;
          rows.push(...part.rows);
          await save("save",part.rows);
        } else scan=part.scan;
        if (!H.finished(scan)) await H.sleep(id===8453?1050:450,signal);
      }
      message=summary(scan);
    } catch(err) {
      if (!signal.aborted) {
        message="Paused · "+(err.status===429?"Provider is rate limited. Resume later.":err.message);
      }
    } finally {
      running=null;
      $("searchbox").inert=false;
      end();
      if (scan) present(result(scan,rows,message),!!existing);
      else { $("scan-panel").hidden=!active;notice.textContent=message; }
    }
  }
  $("pause").onclick=()=>running?.abort();
  $("resume").onclick=()=>start(active);
  $("full").onclick=()=>{mode(true);$("key").focus();};
  $("quick").onclick=()=>mode(false);
  $("chain").addEventListener("change",configure);
  $("access").onchange=configure;
  $("scan-wallet").onclick=()=>{mode(true);window.scrollTo({top:0,behavior:"instant"});$("key").focus();};
  $("restore").onclick=async()=>{
    try {
      const data=await H.store("load");
      if (!data || data.rows.length!==data.scan.records) throw Error();
      present(result(data.scan,data.rows,H.finished(data.scan)?summary(data.scan):"Saved scan · paused"),false);
    } catch {storage(false,"No readable checkpoint. Start a new scan.");}
  };
  $("forget").onclick=async()=>{
    await H.store("clear");
    if (active) active.scan.saved=false;
    storage(false,"Saved scan removed. Loaded results stay in this tab.");
  };
  H.store("has").then(value=>storage(!!value)).catch(()=>{ $("remember").checked=false;storage(false,"Local storage unavailable."); });
  if (location.origin===local && /^#base(?:\/0x[\da-f]{40})?$/.test(location.hash)) {
    $("chain").value="8453";
    $("key").value=Chain.addr(location.hash.split("/")[1]) || "";
    window.history.replaceState(null,"",location.pathname);
    mode(true);
  }
  return {show,submit:()=>{ if (full) start();return full; }};
}
