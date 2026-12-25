"""Render the online explorer separately from network-isolated packet reports."""
from pathlib import Path

from tracecheck.visuals import ETH, LOGO, UI, crystal, icon, orbit, title

ASSETS = Path(__file__).parent / "live"


def build_live(target):
    for name in ("chain.js", "app.js"):
        (target / name).write_bytes((ASSETS / name).read_bytes())
    style = "\n".join(p.read_text(encoding="utf8") for p in [UI / "review.css", ASSETS / "style.css"])
    html = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src https://eth.blockscout.com https://api.routescan.io https://ethereum-rpc.publicnode.com; base-uri 'none'; form-action 'none'">
<title>TraceCheck · Live Ethereum explorer</title>
<meta name="description" content="Follow ETH and ERC-20 transfers on Ethereum mainnet. Look up a public address or transaction hash and inspect its transfer path.">
<style>{style}</style><script defer src="chain.js"></script><script defer src="app.js"></script></head>
<body>
<header><div class="wrap">
<a class="brand" href="./">{LOGO}{title("TraceCheck")}</a>
<nav><a class="active" href="./">Live trace</a><a href="route.html">Offline demo</a>
<a href="https://github.com/anshajid/tracecheck" rel="noopener noreferrer" target="_blank">GitHub ↗</a></nav>
<div class="actions"><span class="network"><i></i>{ETH} Ethereum <span>mainnet</span></span>
<button class="primary" id="save" hidden>{icon('export')}Export JSON</button></div></div></header>
<main class="wrap">
<section id="home">
 <div class="hero-art" aria-hidden="true">
  <svg class="mesh" viewBox="0 0 1000 210" preserveAspectRatio="none" fill="none">
  {''.join(f'<path d="M0 {105+i*4} C215 {105-i*11} 248 {105+i*11} 500 105 S800 {105-i*14} 1000 {105+i*4}" />' for i in range(-18,19))}
  </svg>
  <div class="sat left">{crystal()}</div><div class="halo">{orbit()}{ETH}</div><div class="sat right">{crystal()}</div>
 </div>
 <h1>{title('Trace Ethereum')}</h1>
 <p>Explore a wallet or follow a transaction across ETH and ERC-20 transfers.</p>
</section>
<section id="searchbox">
 <form id="lookup" autocomplete="off">{icon("search")}
 <input id="key" type="text" placeholder="Wallet address or transaction hash" aria-label="Ethereum address or transaction hash" spellcheck="false" autocapitalize="none" autocomplete="off" required>
 <button class="primary" id="submit" type="submit">Trace {icon("arrow")}</button></form>
 <div id="examples">Try a live example
 <button class="outline" id="wallet-example">{icon("cube")}Wallet</button>
 <button class="outline" id="tx-example">{icon("map")}Token swap</button></div>
 <p id="privacy">Public addresses and hashes only. Lookups go to Blockscout, with Routescan or PublicNode as fallbacks. Never paste a private key or recovery phrase.</p>
</section>
<noscript>Enable JavaScript for live lookups.</noscript>
<div id="notice" role="status"></div>
<div id="busy" hidden><span class="spinner"></span><span>Reading Ethereum mainnet…</span><button id="cancel" class="outline">Cancel</button></div>
<div id="results" hidden>
 <section class="intro">
  <div><div class="eyebrow" id="source"></div>
  <h1 id="addressTitle">{title("Address activity")}</h1><h1 id="transactionTitle">{title("Transaction")}</h1>
  <div class="keyline"><code id="subject"></code><button id="copy" title="Copy full identifier" aria-label="Copy full identifier">{icon("copy")}</button></div></div>
  <div class="actions"><button class="outline" id="back">← Back</button>
  <a class="outline" id="external" target="_blank" rel="noopener noreferrer">Etherscan ↗</a></div>
 </section>
 <div id="issues"></div>
 <section class="panel" id="map">
  <div class="bar"><h2>{icon("map")}{title("Transfer map")}</h2>
  <span class="count" id="position"></span></div>
  <div id="diagram"></div>
  <div class="mapfoot" id="details"></div>
  <div class="metrics" id="stats"></div>
 </section>
 <div class="panel" id="trail" hidden></div>
 <section class="panel" id="ledger">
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
 <p id="bounds">Provider-reported activity on Ethereum mainnet. This view covers top-level transactions and indexed ERC-20 transfers. Internal ETH calls, fees as transfers, NFTs and other chains are excluded. Token symbols can be misleading. Check the contract. A sequence of transfers cannot prove ownership or that the same funds moved.</p>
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
