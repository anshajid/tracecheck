# TraceCheck

[![Offline replay](https://github.com/anshajid/tracecheck/actions/workflows/test.yml/badge.svg)](https://github.com/anshajid/tracecheck/actions/workflows/test.yml)

**Can a second reviewer reproduce an ERC-20 transfer path from the same receipts, offline?**

TraceCheck packages a bounded Ethereum capture, a question and the evidence behind the answer into one file. A reviewer can check the file, recompute the answer and inspect each supporting log without an RPC account or wallet.

## Run a review in one minute

Use Python 3.11 or newer. The commands run from a fresh checkout using only the standard library. On Windows, `py` can replace `python`.

```sh
git clone https://github.com/anshajid/tracecheck.git
cd tracecheck
python -m tracecheck demo --out route.tcb
python -m tracecheck verify route.tcb --offline --report review.html
```

Open **review.html**. Follow **E1** and **E3** to the two raw logs. The direct transfer **E2** carries zero units, so it stays in the table and drops out of the path. **E4** ends at the zero address.

![TraceCheck review showing two blocks, four receipts and two linked transfer events](examples/review.png)

## Why coverage matters

Run the same query against two variations. Both have zero matching paths. Only one has all four receipts.

```sh
python -m tracecheck demo --scenario missing --out missing.tcb --report review-missing.html
python -m tracecheck demo --scenario empty --out empty.tcb --report review-empty.html
```

| Synthetic case | Receipts | Finding | What a reviewer can say |
| --- | ---: | --- | --- |
| Two transfers in order | 4 of 4 | `observed` | The logs contain a two-hop sequence. |
| One request timed out | 3 of 4 | `inconclusive` | The missing receipt could change the answer. |
| All receipts have empty logs | 4 of 4 | `no-match-in-scope` | No qualifying path appeared within the declared bounds. |

All three packets pass replay. **A valid packet can contain incomplete evidence.** The CLI returns JSON and refuses to overwrite files. Choose fresh filenames on repeat runs.

## Review your own records

Start with the [capture](examples/capture.json) and [query](examples/query.json). Version 0.1 imports a local JSON snapshot of block and receipt results. It has no live collector. Mark external records `provider-asserted` and review the entire input before sharing. Each packet embeds the original capture bytes, including extra fields.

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
```

The [fault corpus](tests/test_faults.py) covers 37 named mutations. The [graph tests](tests/test_graph.py) compare the search with exhaustive enumeration on 200 seeded graphs. [Replay tests](tests/test_packet.py) exercise changed records, conflicting block histories, offline verification and HTML escaping.

Optional installation in a virtual environment with `python -m pip install .` adds the `tracecheck` command. Building the package requires setuptools. No third-party runtime packages are needed.

All examples use invented records. This project is independent of Ethereum service providers and investigative platforms.
