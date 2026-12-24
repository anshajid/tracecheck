"""Self-contained review page. All data-dependent markup is escaped."""
import json
from html import escape

from .normalize import ZERO

STYLE = """
*{box-sizing:border-box}
body{margin:0;background:#f4f5f1;color:#182e34;font:16px/1.55 system-ui,sans-serif}
main{max-width:1110px;margin:auto;padding:28px 5% 60px}
header, .line{display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap}
header{padding-bottom:18px;border-bottom:1px solid #becac8}
b{letter-spacing:-.04em;font-size:22px}b span{color:#12695c}
small,th{font:600 12px/1.4 monospace;letter-spacing:.07em;text-transform:uppercase}
article{background:#103638;color:#eefbf6;margin:28px 0 0;padding:30px;border-radius:12px 12px 0 0}
article small{color:#8ce6c6}h1{font-size:clamp(28px,4vw,43px);line-height:1.15;letter-spacing:-.045em;margin:12px 0}
article p{margin:10px 0 0;max-width:62ch;color:#d4e4e0}
h2{font-size:21px;letter-spacing:-.03em;margin:32px 0 12px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:1px;
background:#d3dfd9;border:1px solid #d3dfd9;border-radius:0 0 12px 12px;overflow:hidden}
.grid>div{background:white;padding:19px}.grid strong{display:block;font-size:20px}
small,th,footer{color:#446065}.warn{padding:16px;background:#fff0c9;color:#724308;border-left:4px solid #cc8700}
code,pre,.route{font:14px/1.55 ui-monospace,Consolas,monospace;overflow-wrap:anywhere}
.route{display:flex;flex-wrap:wrap;align-items:center;gap:14px}
.route code{padding:10px 14px;border-radius:6px;background:#dcece2}
a{color:#006d61;font-weight:600}section{overflow-x:auto}
table{width:100%;border-collapse:collapse;text-align:left;background:white;font-size:14px}
th,td{padding:13px 12px;border-bottom:1px solid #dae4df;white-space:nowrap}
th{background:#e4ebe7}tr.hit{background:#edfaf3}details{padding:12px 0;border-bottom:1px solid #d1ddda}
summary{cursor:pointer;font-weight:550}pre{white-space:pre-wrap;background:#fff;padding:16px}
footer{margin-top:32px;border-top:1px solid #becac8;padding-top:18px;font-size:14px}
@media print{body{background:white}article,article p,article small{color:#103638}main{padding:0}td,th{padding:5px}}
"""


def short(value):
    return escape(value[:7] + "…" + value[-5:])


def pretty(value):
    return "<pre>" + escape(json.dumps(value, indent=2, sort_keys=True)) + "</pre>"


def report(result, capture, sha):
    scope, query = result["scope"], result["query"]
    cov, claim = result["coverage"], result["claim"]
    events = result["events"]
    titles = {"observed": "Transfer path observed", "inconclusive": "Search inconclusive",
              "no-match-in-scope": "No matching path in scope"}
    witness = claim["event_ids"]
    rows, sources, steps = [], [], []
    for i, event in enumerate(events, 1):
        height, tx_index, log_index = event["order"]
        _, _, tx, _, position = event["source"].split("/")
        raw_log = capture["receipts"][tx]["logs"][int(position)]
        hit = event["id"] in witness
        role = "On path" if hit else "Other"
        if ZERO in (event["from"], event["to"]):
            role = "Mint / burn"
        elif event["amount_raw"] == "0":
            role = "Zero value"
        if hit:
            steps.append(f'<a href="#event-{i}">E{i} →</a><code>{short(event["to"])}</code>')
        rows.append(f"""<tr class="{'hit' if hit else ''}"><td><a href="#event-{i}">E{i}</a></td>
          <td>{height:,} / {tx_index} / {log_index}</td><td><code>{short(event['from'])}</code></td>
          <td><code>{short(event['to'])}</code></td><td><code>{event['amount_raw']}</code></td>
          <td>{role}</td></tr>""")
        sources.append(f"""<details id="event-{i}"><summary>E{i} · Block {height:,} · Log {log_index}</summary>
          <code>{escape(event['source'])}</code>{pretty(raw_log)}</details>""")
    route = ""
    if steps:
        route = f"""<h2>Witness path</h2><div class="route"><code>{short(query['from'])}</code>
        {''.join(steps)}</div>"""
    issues = cov["gaps"] + cov["skipped"]
    if claim["truncated"]:
        issues.append({"reason": "edge budget exhausted"})
    warning = ""
    if issues:
        warning = f"""<p class="warn">Incomplete evidence or search. A missing path is inconclusive.</p>
         <details open><summary>Review {len(issues)} unresolved item(s)</summary>{pretty(issues)}</details>"""
    receipts_label = "Known receipts" if cov["unknown_block_contents"] else "Receipts"
    body = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>TraceCheck · Evidence review</title><style>{STYLE}</style></head>
<body><main><header><b>Trace<span>Check</span></b><small>Offline review / {scope['source']}</small></header>
<article><div class="line"><small>Packet replay passed</small><small>Ethereum · Chain 1</small></div>
<h1>{titles[claim['finding']]}</h1>
<p>Search from <code>{short(query['from'])}</code> to <code>{short(query['to'])}</code>
in blocks {scope['first']:,}–{scope['last']:,}. Only positive transfers of
<code>{short(query['contract'])}</code> count toward the path.</p></article>
<div class="grid">
<div><small>Acquisition</small><strong>{cov['acquisition']}</strong></div>
<div><small>Blocks</small><strong>{cov['blocks_received']} / {cov['blocks_expected']}</strong></div>
<div><small>{receipts_label}</small><strong>{cov['receipts_received']} / {cov['receipts_expected_known']}</strong></div>
<div><small>Skipped logs</small><strong>{len(cov['skipped'])}</strong></div></div>
{warning}{route}
<p>Search limit of {query['max_hops']} hops · {claim['edges_visited']:,} of {query['max_edges']:,} edges visited
· Truncated {'yes' if claim['truncated'] else 'no'}</p>
<h2>Transfer evidence</h2>
<section><table><thead><tr><th>Log</th><th>Block / tx / log</th><th>From</th><th>To</th>
<th>Raw units</th><th>Role</th></tr></thead><tbody>
{''.join(rows) or '<tr><td colspan="6">No decoded transfers in the available records.</td></tr>'}
</tbody></table></section>
<h2>Inspect the records</h2>
<details><summary>Scope, query and exact event references</summary>{pretty([scope, query, claim])}</details>
{''.join(sources)}
<footer>Coverage is relative to the supplied records. Replay checks consistency only.
A path cannot establish ownership, movement of the same funds, intent or wrongdoing.
Amounts are unscaled integers. Zero-value and mint or burn events are excluded from traversal.
<p>Packet SHA-256<br><code>{escape(sha)}</code></p></footer>
</main></body></html>"""
    return body.encode("utf-8")
