# TraceCheck

[![Offline replay](https://github.com/anshajid/tracecheck/actions/workflows/test.yml/badge.svg)](https://github.com/anshajid/tracecheck/actions/workflows/test.yml)

[**Trace an Ethereum address or transaction ↗**](https://anshajid.github.io/tracecheck/) · [Offline demo](https://anshajid.github.io/tracecheck/route.html) · [Backup route](https://anshajid.github.io/tracecheck/alternate.html) · [Missing receipt](https://anshajid.github.io/tracecheck/missing.html) · [Empty logs](https://anshajid.github.io/tracecheck/empty.html)

Explore Ethereum mainnet activity in your browser or use the Python CLI to build and independently replay evidence packets.

[![TraceCheck live Ethereum search](examples/live.png)](https://anshajid.github.io/tracecheck/)

## Trace live activity

1. Paste a public Ethereum address (0x + 40 hex characters) or a public transaction hash (0x + 64 hex characters). You can also try the **Wallet** and **Token swap** examples. Both fetch real data.
2. Select **Trace**. Filter the ledger by asset, direction or text. Choose any record to map the sender and recipient, then select **Inspect** for full identifiers and exact units.
3. Select **Follow recipient** to find later positive transfers sent by that recipient in the same asset. Use **Load more** for older pages or **Back** to explore another branch. Select either address on the map to start a fresh address lookup.
4. **Export JSON** saves all loaded records, the selected path, provider names and coverage notes. The live snapshot is separate from a verifiable CLI packet.

The explorer needs no sign-in, wallet connection or personal API key. Enter public identifiers only. Never submit a private key or recovery phrase. A hex private key can look exactly like a transaction hash. Your browser sends lookups directly to [Blockscout](https://eth.blockscout.com/), with [Routescan](https://routescan.io/) for address history and [PublicNode](https://ethereum.publicnode.com/) for transaction fallbacks. No search is saved by TraceCheck after a reload. Providers may log requests, impose limits or change access.

The live view covers top-level ETH transactions and indexed ERC-20 events. Internal ETH transfers, NFTs, swaps across different contracts and cross-chain routes are outside path tracing. The explorer compares block numbers and, within a block, transaction or log indices. Missing indices prevent same-block chaining. A potential continuation cannot prove the same funds moved. Coverage depends on the loaded pages and the providers. Token symbols and decimals come from third parties. Check the contract address before interpreting an amount.

## Try the evidence review

[![TraceCheck transfer map, receipt coverage and searchable event ledger](examples/review.png)](https://anshajid.github.io/tracecheck/route.html)

1. Press **Replay** to follow the path. Select an event on the map to inspect its raw log. Select an address to copy it.
2. Press **/** to search for an address, transaction hash, amount or event. **Excluded** shows transfers outside the traversal rules.
3. Open **Stress test** in the backup route case. Removing the direct transfer reveals a two-hop alternative. Try the same test on the original two-hop path and see why the answer becomes inconclusive.
4. Choose **Export → Demo packet**, then **Verify file**. The browser compares the selected file's fingerprint with the report locally. Full verification runs in the Python CLI.

Each CLI report is a self-contained HTML file. The public demo adds a case switcher and packet downloads. All four public cases are synthetic.

## Run a review in one minute

Use Python 3.11 or newer. The commands run from a fresh checkout using only the standard library. On Windows, `py` can replace `python`.

```sh
git clone https://github.com/anshajid/tracecheck.git
cd tracecheck
python -m tracecheck demo --out route.tcb
python -m tracecheck verify route.tcb --offline --report review.html
```

Open **review.html**. Follow **E1** and **E3** to the two raw logs. The direct transfer **E2** carries zero units, so it stays in the table and drops out of the path. **E4** ends at the zero address.

## Why coverage matters

Run the same query against two variations. Both have zero matching paths. Only one has all four receipts.

```sh
python -m tracecheck demo --scenario missing --out missing.tcb --report review-missing.html
python -m tracecheck demo --scenario empty --out empty.tcb --report review-empty.html
python -m tracecheck demo --scenario alternate --out alternate.tcb --report review-alternate.html
```

| Synthetic case | Receipts | Finding | What a reviewer can say |
| --- | ---: | --- | --- |
| Two transfers in order | 4 of 4 | `observed` | The logs contain a two-hop sequence. |
| One request timed out | 3 of 4 | `inconclusive` | The missing receipt could change the answer. |
| All receipts have empty logs | 4 of 4 | `no-match-in-scope` | No qualifying path appeared within the declared bounds. |
| Direct transfer with a backup route | 4 of 4 | `observed` | The shortest path takes one hop. A second route survives loss of the direct event. |

All four packets pass replay. **A valid packet can contain incomplete evidence.** The CLI returns JSON and refuses to overwrite files. Choose fresh filenames on repeat runs.

## Compare snapshots and test a route

```sh
python -m tracecheck compare route.tcb missing.tcb
python -m tracecheck stress alternate.tcb
```

`compare` verifies both packets and lists gained, lost and changed blocks or events. It requires the same query, chain, interval and contract set. A changed block hash is a discrepancy to investigate. The tool cannot determine which history is canonical.

`stress` removes one supporting receipt per trial, including every log in that receipt. It reruns normalization and search against each temporary snapshot. The original packet stays unchanged.

## Review your own records

Start with the [capture](examples/capture.json) and [query](examples/query.json). The offline CLI requires a local snapshot of block and receipt results. A live browser export lacks complete block membership and cannot replace this input. Mark external records `provider-asserted` and review the entire input before sharing. Each packet embeds the original capture bytes, including extra fields.

```sh
python -m tracecheck validate examples/capture.json
python -m tracecheck trace examples/capture.json --query examples/query.json
python -m tracecheck pack examples/capture.json --query examples/query.json --out case.tcb
python -m tracecheck verify case.tcb --offline --report review-case.html
```

For a stronger check, pass `--sha256` with a packet digest received independently. An editor can replace both a packet and its internal checksums. See the [evidence contract](docs/evidence-contract.md) for the exact format and trust assumptions.

## Engineering choices

- Reconcile blocks, ordered transaction lists, receipts and logs before answering a query. Track unavailable records separately from undecodable logs.
- Keep uint256 amounts as exact decimal strings in raw units. Filter by token contract and strictly increasing block, transaction and log order.
- Return one shortest witness within three hops and 10,000 edge visits. Preserve event IDs and JSON pointers so the reviewer can inspect the source.
- Rebuild the entire packet during verification. Reject changed claims even if someone recalculated their internal checksums.

A sequence cannot establish who owns an address, whether the same funds moved, or anyone's intent. Coverage is relative to the input. The tool cannot establish chain consensus, finality, token compliance or the accuracy of a provider.

## Development

```sh
python -m unittest discover -v
node --test tests/live.test.js
```

The [fault corpus](tests/test_faults.py) covers 37 named mutations. The [graph tests](tests/test_graph.py) compare the search with exhaustive enumeration on 200 seeded graphs. [Replay tests](tests/test_packet.py) exercise changed records, conflicting block histories, offline verification and HTML escaping.

Optional installation in a virtual environment with `python -m pip install .` adds the `tracecheck` command. Building the package requires setuptools. No third-party runtime packages are needed.

Run `python showcase.py` to generate the explorer and demos in a fresh `out/showcase` folder. Serve it locally with `python -m http.server 8000 --bind 127.0.0.1 --directory out/showcase` and open [localhost](http://127.0.0.1:8000/). Node 22 or newer runs the mocked provider tests without a network connection. Fixed heading graphics use [Disket Mono by Mariano Diez](https://rostype.com/disket/). The font files remain separate from this repository.

The four offline packet examples use invented records. The live examples query public mainnet identifiers. This project is independent of Ethereum service providers and investigative platforms.
