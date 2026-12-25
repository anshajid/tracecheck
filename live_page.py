"""Render the online explorer separately from network-isolated packet reports."""
from pathlib import Path

from tracecheck.visuals import ETH, LOGO, UI, crystal, icon, orbit, title

ASSETS = Path(__file__).parent / "live"


def build_live(target):
    for name in ("chain.js", "base.js", "history.js", "scan.js", "bridges.js", "app.js"):
        (target / name).write_bytes((ASSETS / name).read_bytes())
    style = "\n".join(p.read_text(encoding="utf8") for p in [UI / "review.css", ASSETS / "style.css"])
    html = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self' https://api.etherscan.io http://127.0.0.1:8787 https://eth.blockscout.com https://portal.sqd.dev https://base.drpc.org https://base-rpc.publicnode.com https://base-mainnet.public.blastapi.io https://api.wormholescan.io https://li.quest https://api.axelarscan.io https://unichain.blockscout.com https://soneium.blockscout.com https://explorer.inkonchain.com https://polygon.blockscout.com https://celo.blockscout.com https://unichain-rpc.publicnode.com https://soneium-rpc.publicnode.com https://ink-rpc.publicnode.com https://polygon-bor-rpc.publicnode.com https://celo-rpc.publicnode.com https://arbitrum.blockscout.com https://explorer.optimism.io https://api.routescan.io https://ethereum-rpc.publicnode.com https://arbitrum-one-rpc.publicnode.com https://optimism-rpc.publicnode.com https://app.across.to https://scan.layerzero-api.com; base-uri 'none'; form-action 'none'">
<title>TraceCheck · Multichain explorer</title>
<meta name="description" content="Trace ETH, internal transfers, tokens, NFTs and bridge activity on Ethereum, Base, Arbitrum, Optimism, Unichain, Polygon, Celo, Ink and Soneium.">
<style>{style}</style><script defer src="chain.js"></script><script defer src="base.js"></script><script defer src="history.js"></script><script defer src="scan.js"></script><script defer src="bridges.js"></script><script defer src="app.js"></script></head>
<body>
<header><div class="wrap">
<a class="brand" href="./">{LOGO}{title("TraceCheck")}</a>
<nav><a class="active" href="./">Live trace</a><a href="route.html">Offline demo</a>
<a href="https://github.com/anshajid/tracecheck" rel="noopener noreferrer" target="_blank">GitHub ↗</a></nav>
<div class="actions"><span class="network"><i></i>{ETH} <b id="active-net">9 networks</b></span>
<button class="primary" id="save" hidden>{icon('export')}Export JSON</button></div></div></header>
<main class="wrap">
<section id="home">
 <div class="hero-art" aria-hidden="true">
  <svg class="mesh" viewBox="0 0 1000 210" preserveAspectRatio="none" fill="none">
  {''.join(f'<path d="M0 {105+i*4} C215 {105-i*11} 248 {105+i*11} 500 105 S800 {105-i*14} 1000 {105+i*4}" />' for i in range(-18,19))}
  </svg>
  <div class="sat left">{crystal()}</div><div class="halo">{orbit()}{ETH}</div><div class="sat right">{crystal()}</div>
 </div>
 <h1>{title('Trace across chains')}</h1>
 <p>Follow transfers, tokens, NFTs and bridges across nine networks.</p>
</section>
<section id="searchbox">
 <div id="modes" role="group" aria-label="Search mode">
 <button id="quick" aria-pressed="true">{icon("pulse")}Quick trace</button>
 <button id="full" aria-pressed="false">{icon("list")}Full wallet history</button>
 </div>
 <form id="lookup" autocomplete="off">
 <select id="chain" aria-label="Network"><option value="1">Ethereum</option><option value="8453">Base</option><option value="42161">Arbitrum</option><option value="10">Optimism</option><option value="137">Polygon</option><option value="130">Unichain</option><option value="57073">Ink</option><option value="1868">Soneium</option><option value="42220">Celo</option></select>
 <input id="key" type="text" placeholder="Wallet address or transaction hash" aria-label="Address or transaction hash" spellcheck="false" autocapitalize="none" autocomplete="off" required>
 <button class="primary" id="submit" type="submit">Trace {icon("arrow")}</button></form>
 <div id="full-options" hidden>
  <div id="base-access" hidden>
   <label>Base index <select id="access"><option value="helper">Local helper</option><option value="api">Personal Etherscan key</option></select></label>
   <label id="credential" hidden>Base-enabled API key <input id="apikey" type="password" autocomplete="off" spellcheck="false"></label>
   <p id="access-note"></p>
  </div>
  <p>Scan the selected network from its first indexed block. Transfers, calls and NFTs are checked separately. Keep this tab open during the scan.</p>
  <div class="checkpoint"><label><input type="checkbox" id="remember" checked> Save one scan in this browser for resume</label>
  <button id="restore" class="outline" hidden>Open saved scan</button><button id="forget" class="outline" hidden>Clear saved scan</button></div>
  <small id="storage-note"></small>
 </div>
 <div id="examples">Live examples
 <button class="outline" id="wallet-example">{icon("cube")}Wallet</button>
 <button class="outline" id="tx-example">{icon("map")}Swap</button>
 <button class="outline" id="internal-example">{icon("pulse")}Internal ETH</button>
 <button class="outline" id="nft-example">{icon("cube")}NFT</button>
 <button class="outline" id="bridge-example">{icon("arrow")}Bridge</button>
 <button class="outline" id="base-example">{icon("list")}Base history</button></div>
 <p id="privacy">Enter public identifiers only. Never paste a private key or recovery phrase.</p>
 <details id="providers"><summary>Where does my lookup go?</summary>
 <p>Queries go directly to SQD, Blast, dRPC and PublicNode for Base, or Blockscout, Routescan and PublicNode for other networks. Full history uses Blockscout or the selected Base index. Bridge lookups use Across, LayerZero Scan, Wormholescan, LI.FI and, for hashes, Axelarscan.</p></details>
</section>
<noscript>Enable JavaScript for live lookups.</noscript>
<div id="notice" role="status"></div>
<div id="busy" hidden><span class="spinner"></span><span>Checking activity and bridge records…</span><button id="cancel" class="outline">Cancel</button></div>
<section id="scan-panel" class="panel" hidden>
 <div class="bar"><h2>{icon("list")}<span id="scan-title">Wallet history</span></h2>
 <div class="actions"><button class="outline" id="pause">Pause</button><button class="primary" id="resume" hidden>Resume</button></div></div>
 <div id="feed-status"></div>
 <div class="scan-summary"><strong id="scan-message" role="status"></strong><span id="scan-total"></span></div>
 <p id="scan-scope"></p>
</section>
<div id="results" hidden>
 <section class="intro">
  <div><div class="eyebrow" id="source"></div>
  <h1 id="addressTitle">{title("Address activity")}</h1><h1 id="transactionTitle">{title("Transaction")}</h1>
  <h1 id="nftTitle">{title("NFT history")}</h1>
  <div class="keyline"><code id="subject"></code><button id="copy" title="Copy full identifier" aria-label="Copy full identifier">{icon("copy")}</button></div></div>
  <div class="actions"><button class="outline" id="back">← Back</button>
  <button id="scan-wallet" class="outline" hidden>Full history</button>
  <a class="outline" id="external" target="_blank" rel="noopener noreferrer">Etherscan ↗</a></div>
 </section>
 <section id="archive" class="panel" hidden>
  <div class="bar"><h2>{icon("list")}Base history</h2>
   <form id="jump" autocomplete="off">
    <input inputmode="numeric" type="number" min="0" step="1" required id="end-block" aria-label="Ending Base block" placeholder="End block">
    <button class="outline">Go to block</button>
    <button type="button" class="outline" id="earlier">Previous outgoing</button>
    <button type="button" class="outline" id="latest">Latest</button>
   </form>
  </div>
  <div id="ranges"></div>
 </section>
 <div id="issues"></div>
 <section class="panel" id="cross"><div class="bar"><h2>{icon("map")}{title("Cross-chain links")}</h2><span class="count" id="links-count"></span></div>
 <div id="links"></div><p id="cross-note"></p></section>
 <section class="panel" id="map">
  <div class="bar"><h2>{icon("map")}{title("Transfer map")}</h2>
  <span class="count" id="position"></span></div>
  <div id="diagram"></div>
  <div class="mapfoot" id="details"></div>
  <div class="metrics" id="stats"></div>
 </section>
 <div class="panel" id="trail" hidden></div>
 <section class="panel" id="ledger">
  <div id="kinds" class="filters"></div>
  <div class="bar"><h2>{icon("list")}{title("Event ledger")}<span class="count" id="count"></span></h2>
   <div class="tools">
   <select id="asset" aria-label="Asset filter"><option value="all">All assets</option></select>
   <select id="direction" aria-label="Direction filter"><option value="all">Both directions</option><option value="in">Incoming</option><option value="out">Outgoing</option></select>
   <label class="search">{icon('search')}<input id="filter" aria-label="Filter loaded activity" type="search" placeholder="Filter results"></label></div>
  </div>
  <div id="entries"></div>
  <div class="pages" id="pager"><button id="prev">Previous</button><span></span><button id="next">Next</button></div>
  <div class="bottom"><span id="limit"></span><button class="outline" id="more">Load more</button></div>
 </section>
 <p id="bounds">Provider-reported activity on the selected chain. Internal transfers include successful native value calls. NFT matches require the same collection and token ID. Bridge results cover Across, LayerZero, Wormhole, Axelar and LI.FI routes between supported networks. A message can carry data without transferring assets. Check contract addresses and original transactions before drawing conclusions.</p>
</div>
<footer><span>TraceCheck / Live</span><a href="route.html">Explore the offline evidence demo ↗</a></footer>
</main>
<dialog id="inspect"><div class="bar"><h2>{title('Transfer details')}</h2><button class="square" aria-label="Close" id="close">{icon("close")}</button></div><div id="record"></div></dialog>
<template id="orb"><span class="orb">{orbit()}{crystal()}</span></template>
<template id="bridge"><div class="link"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" fill="none" stroke="currentColor">
{''.join(f'<path opacity=".28" stroke-width=".36" d="M0 50 C25 {50+4*n} 29 {50-6*n} 50 50 S75 {50+5*n} 100 50"/>' for n in range(-7,8))}
<path stroke-width=".9" d="M0 50h100"/><path class="flow" stroke-width="2" stroke-dasharray="5 95" d="M0 50h100"/></svg></div></template>
<div id="toast" role="status"></div>
</body></html>"""
    (target / "index.html").write_text(html, encoding="utf8", newline="\n")
