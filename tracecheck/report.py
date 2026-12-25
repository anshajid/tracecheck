"""Generate one portable HTML review with no network dependencies."""
import base64
import hashlib
import json
from html import escape

from .normalize import ZERO
from .review import receipt_trials
from .visuals import ETH, LOGO, UI, diagram, icon, title

FINDINGS = {"observed": "Transfer path observed", "inconclusive": "Search inconclusive",
            "no-match-in-scope": "No matching path in scope"}


def pretty(obj):
    return escape(json.dumps(obj, indent=2, sort_keys=True))


def short(value):
    return escape(value[:7] + "…" + value[-5:])


def badge(address):
    # A compact, deterministic identicon. Full addresses are in the inspector.
    hue = int(address[-6:], 16) % 360
    return f'<i class="ident" style="--h:{hue}"></i>{short(address)}'


def stress_panel(result, capture):
    trials = receipt_trials(result, capture)
    cards = []
    for trial in trials:
        claim = trial["claim"]
        kept = bool(claim["event_ids"])
        label = "Alternative path observed" if kept else "Search inconclusive"
        events = " + ".join(f"E{i}" for i in trial["events"])
        refs = [f"E{i}" for i, event in enumerate(result["events"], 1)
                if event["id"] in claim["event_ids"]]
        detail = " → ".join(refs) if kept else "No alternative found within the limits"
        if claim["truncated"]:
            detail = "Edge budget exhausted"
        cards.append(f"""<div class="trial"><small>Omit receipt for {events}</small>
          <h3 class="{'green' if kept else 'amber'}">{label}</h3>
          <p>{detail}</p><code>{trial['receipt']}</code>
          <p>{trial['receipts_received']} receipts available · {claim['edges_visited']} edges visited</p></div>""")
    if not cards:
        cards.append("<p>There is no observed path to test in this packet.</p>")
    return f"""<section id="stress" class="panel"><div class="bar">
      <h2>{icon('pulse')}{title('Stress test')}</h2><small>{len(trials)} trials</small></div>
      <p>Remove one supporting receipt at a time and rerun the same query. Each trial starts from the original packet.</p>
      <div class="trials">{''.join(cards)}</div>
      <p>An unavailable receipt leaves a gap. A surviving path may use different transfers.</p></section>"""


def row(index, event, witness, contract):
    height, tx, log = event["order"]
    if event["id"] in witness:
        role, label = "path", "On path"
    elif event["contract"] != contract:
        role, label = "excluded", "Other token"
    elif ZERO in (event["from"], event["to"]):
        role, label = "excluded", "Mint / burn"
    elif event["amount_raw"] == "0":
        role, label = "excluded", "Zero value"
    else:
        role, label = "other", "Off path"
    return f"""<tr data-event="{index}" data-role="{role}">
      <td><button aria-label="Inspect event E{index}">E{index}</button></td>
      <td>{height:,}<span class="minor"> / {tx} / {log}</span></td>
      <td>{badge(event['from'])}</td><td>{badge(event['to'])}</td>
      <td class="quantity">{event['amount_raw']}</td>
      <td><span class="role">{label}</span></td><td>{icon('open')}</td></tr>"""


def metric(symbol, label, value, note, action="packet"):
    return f"""<button class="metric" data-dialog="{action}"><span>{icon(symbol)}{label}</span>
               <strong>{value}</strong><small>{note}</small></button>"""


def dialog(key, label, body):
    return f"""<dialog id="{key}" aria-label="{label}"><div class="bar">
      <h2>{title(label)}</h2><button data-close class="square" aria-label="Close">{icon('close')}</button>
      </div>{body}</dialog>"""


def report(result, capture, sha, *, demo_navigation="", packet_download=""):
    css = (UI / "review.css").read_text(encoding="utf8")
    js = (UI / "review.js").read_text(encoding="utf8")
    script_hash = base64.b64encode(hashlib.sha256(js.encode()).digest()).decode()
    scope, query = result["scope"], result["query"]
    cov, claim = result["coverage"], result["claim"]
    witness = claim["event_ids"]
    logs, rows = [], []
    for index, event in enumerate(result["events"], 1):
        _, _, tx, _, position = event["source"].split("/")
        raw = capture["receipts"][tx]["logs"][int(position)]
        # Preserve numeric extension fields beyond JS safe integer precision.
        logs.append(json.dumps(raw, indent=2, sort_keys=True))
        rows.append(row(index, event, witness, query["contract"]))
    issues = cov["gaps"] + cov["skipped"]
    if claim["truncated"]:
        issues.append({"reason": "edge budget exhausted"})
    warning = ""
    if issues:
        warning = f"""<details class="warning"><summary>{len(issues)} unresolved {'item' if len(issues)==1 else 'items'} · Review gaps</summary>
         <pre>{pretty(issues)}</pre></details>"""
    metrics = "".join([
        metric("cube", "Blocks", f'{cov["blocks_received"]} <em>/ {cov["blocks_expected"]}</em>',
               f'{scope["first"]:,} – {scope["last"]:,}'),
        metric("receipt", "Known receipts" if cov["unknown_block_contents"] else "Receipts",
               f'{cov["receipts_received"]} <em>/ {cov["receipts_expected_known"]}</em>',
               "Partial coverage" if cov["gaps"] else "Complete in scope"),
        metric("list", "Decoded events", str(len(rows)), f'{len(cov["skipped"])} skipped logs'),
        metric("pulse", "Edge visits", f'{claim["edges_visited"]} <em>/ {query["max_edges"]:,}</em>',
               "Search truncated" if claim["truncated"] else f'Up to {query["max_hops"]} hops'),
    ])
    packet_body = f"""<p>Replay passed for the supplied records. Source assurance is declared by the creator.</p>
      <small>Packet SHA-256</small><button class="hash" data-copy="{sha}">{sha}{icon('copy')}</button>
      <pre>{pretty({k: result[k] for k in ("rules", "scope", "query", "claim", "coverage")})}</pre>"""
    verify_body = f"""<p>Check whether a local .tcb file matches this report’s SHA-256 fingerprint.
      The file stays on this device.</p><small>Expected SHA-256</small><code>{sha}</code>
      <label class="drop">Select a packet<input id="file" type="file" accept=".tcb"></label>
      <p id="verdict" aria-live="polite"></p>
      <p>This checks file identity only. Use the CLI for independent replay and a trusted digest for provenance.</p>"""
    source = scope["source"]
    label = FINDINGS[claim["finding"]]
    steps = len(witness)
    home = "index.html" if demo_navigation else "#overview"
    hop_label = f"{steps} hop" + ("" if steps == 1 else "s") if steps else "No path recorded"
    html = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-{script_hash}'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><title>TraceCheck · {label}</title><style>{css}</style></head>
<body id="overview"><header><div class="wrap">
 <a class="brand" href="{home}">{LOGO}{title("TraceCheck")}</a>
 <nav><a class="active" href="#overview">Overview</a><a href="#ledger">Evidence</a><a href="#stress">Stress test</a></nav>
 <div class="actions">{demo_navigation or '<span class="offline"><i></i>Offline</span>'}
 <button id="export" class="primary" aria-expanded="false" aria-controls="menu">{icon("export")}Export{icon("down")}</button>
 <div id="menu" hidden>{packet_download}<button id="csv">Filtered events · CSV</button>
 <button id="json">Analysis · JSON</button><button id="print">Print / Save PDF</button></div></div>
</div></header><main class="wrap">
<div class="intro"><div><div class="eyebrow">{ETH} Ethereum <em>/</em> ERC-20 <em>/</em> {source}</div>
 <h1>{title(label)}</h1></div>
 <div class="actions"><button class="status" data-dialog="packet">{icon("check")}Replay passed</button>
 <button class="outline" data-dialog="verify">{icon("verify")}Verify file</button></div></div>
{warning}
<section id="map" class="panel">
 <div class="bar"><h2>{icon("map")}{title("Transfer map")}<span class="count">{hop_label}</span></h2>
 <div class="actions"><button id="play" class="outline" {'' if steps else 'disabled'}>{icon('play')}Replay</button>
 <button class="square" id="expand" aria-label="Expand transfer map" aria-pressed="false">{icon('full')}</button></div></div>
 <div class="graph {'long' if steps==3 else ''}">{diagram(result)}</div>
 <div class="mapfoot"><button data-copy="{query['contract']}">Token <b>{short(query['contract'])}</b>{icon("copy")}</button>
 <span id="progress" aria-live="polite"></span>
 <button data-dialog="packet">Packet <b>{short(sha)}</b>{icon('info')}</button></div>
 <div class="metrics">{metrics}</div></section>
<section id="ledger" class="panel"><div class="bar">
 <h2>{icon("list")}{title("Event ledger")}<span class="count" id="count">{len(rows)}</span></h2>
 <div class="tools"><div class="filters"><button data-filter="all" aria-pressed="true">All</button>
 <button data-filter="path" aria-pressed="false">On path</button><button data-filter="excluded" aria-pressed="false">Excluded</button></div>
 <label class="search">{icon('search')}<input type="search" id="search" placeholder="Search evidence" aria-label="Search events, addresses or hashes"><kbd>/</kbd></label></div></div>
 <div class="table"><table><thead><tr><th>Event</th><th>Block / Tx / Log</th><th>From</th><th>To</th>
 <th class="quantity">Raw units</th><th>Role</th><th></th></tr></thead><tbody>{''.join(rows)}</tbody></table></div>
 <p id="empty" {'hidden' if rows else ''}>{'No events match these filters.' if rows else 'No decoded transfers in the available records.'}</p>
 <div class="pages" hidden><button id="prev">Previous</button><span></span><button id="next">Next</button></div>
</section>
{stress_panel(result,capture)}
<footer><span>TraceCheck / 0.2</span><p>Coverage is relative to the supplied records. A path cannot establish ownership, intent or movement of the same funds. Amounts are raw units. Zero-value transfers, mints and burns stay outside the search.</p></footer>
</main>
{dialog("packet","Packet details",packet_body)}{dialog("verify","Verify file",verify_body)}
{dialog("event","Event details",'<div id="inspector"></div>')}
<template id="data">{pretty({"result": result, "logs": logs, "sha256": sha})}</template>
<div id="toast" role="status"></div>
<script type="text/javascript">{js}</script></body></html>"""
    return html.encode("utf-8")
