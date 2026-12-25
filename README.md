# TraceCheck

[![Offline replay](https://github.com/anshajid/tracecheck/actions/workflows/test.yml/badge.svg)](https://github.com/anshajid/tracecheck/actions/workflows/test.yml)

[**Trace a wallet or transaction ↗**](https://anshajid.github.io/tracecheck/) · [Offline demo](https://anshajid.github.io/tracecheck/route.html) · [Backup route](https://anshajid.github.io/tracecheck/alternate.html) · [Missing receipt](https://anshajid.github.io/tracecheck/missing.html) · [Empty logs](https://anshajid.github.io/tracecheck/empty.html)

Trace native transfers, internal calls, ERC-20 tokens and NFTs across **Ethereum, Base, Arbitrum One, Optimism, Polygon, Unichain, Ink, Soneium and Celo**. Polygon uses POL and Celo uses CELO. The other seven networks use ETH. Follow a reported bridge link into a destination transaction. The separate Python CLI builds and replays offline Ethereum ERC-20 evidence packets.

[![TraceCheck network selector and live search](examples/live.png)](https://anshajid.github.io/tracecheck/)

## Full wallet history

Choose **Full wallet history**, select a network, paste a public wallet address and click **Scan wallet**. Try `0xe1ebaada99667bcf87f92ab8e192de84cfdd4917` on Base. The scanner pins a finalized block where available, otherwise the latest block. Each feed runs independently back to the start of the available index. Open an individual transaction for bridge links and exact log positions.

**Ethereum, Arbitrum, Optimism, Polygon, Unichain, Ink, Soneium and Celo** use Blockscout directly in the browser. The scanner follows each provider cursor for transactions, internal transfers, ERC-20 and NFT events. It excludes records above the pinned block.

**Base** uses Etherscan's address index for transactions, internal transfers, ERC-20, ERC-721 and ERC-1155. Choose one of two access methods.

1. **Local helper, no key**. [Download the local edition](https://anshajid.github.io/tracecheck/tracecheck-local.zip), extract the ZIP and install [Node.js 22 or later](https://nodejs.org/) if needed. On Windows open `Start-TraceCheck.cmd`. On macOS or Linux run `node archive-server.mjs` from the extracted folder. Open [TraceCheck locally](http://127.0.0.1:8787/) and keep the terminal open while scanning. The helper binds only to loopback and sends narrowly scoped read-only requests to [Etherscan's keyless service](https://claude.com/marketplace/plugins/etherscan). Close the terminal to stop it. GitHub Pages can also use the running helper if the browser allows local network access.
2. **Personal Etherscan key**. On the hosted site, select this option and enter an API key with [Base access](https://docs.etherscan.io/supported-chains). The browser sends it directly to Etherscan. TraceCheck excludes it from the saved scan, the local helper and the export. Never enter a wallet private key.

**Pause** keeps the pages already checked available for inspection and JSON export. With saving enabled, IndexedDB stores one wallet's results and progress on this browser and origin. Select **Open saved scan** and **Resume** after a reload. A personal API key must be reentered. A new saved scan replaces the previous one. **Clear saved scan** deletes the checkpoint. The local edition and GitHub Pages have separate browser storage.

**Coverage** is provider-reported. The scanner backs off on temporary failures and pauses after repeated errors. Base requests use descending block windows. A full page is rechecked at its oldest block to avoid dropping tied transfers. Oversized queries shrink before retrying. If a single block alone exceeds the index's 10,000-row pagination ceiling for one feed, the scan stops with partial coverage. Rate limits, indexing delays, unsupported events, browser memory and storage quotas still apply. The export records the selected block and hash, each feed's completion status and any skipped records. Exhausting every feed cannot prove that the index includes every on-chain event.

## Quick trace

1. Select the network and paste a public address (0x + 40 hex characters) or transaction hash (0x + 64 hex characters). Choose **Trace**. The examples run live queries on Ethereum and Base.
2. Filter the ledger by type, asset, direction or text. Select a record to map the sender and recipient, then **Inspect** for full identifiers and exact units.
3. Select **Follow recipient** to find later positive transfers in the same asset on that network. Use **Load more** for another page or **Back** to explore another branch.
4. **Export JSON** saves the selected network, loaded records, selected path, available bridge links and coverage notes. The live snapshot is separate from a verifiable CLI packet.

| Live example | What to inspect |
| --- | --- |
| Internal ETH | Inspect the call type, transaction index and internal call index. The filter includes successful positive-value calls and excludes reverted calls, zero-value calls, delegate calls and duplicate root transfers. |
| NFT | Choose **NFT history** to see earlier transfers for the same collection and token ID. The ledger handles ERC-721 and ERC-1155 quantities. |
| Bridge | Choose the destination in **Cross-chain links** to open the Base fill of an Ethereum deposit. **Inspect link** shows the protocol reference and both hashes when known. |
| Base history | Try **Previous outgoing** to find an older active block. Enter **45434065** and select **Go to block** to inspect an archived example. |

### Base history in Quick trace

Base lookups run in your browser without a paid key. The **Base history** panel and JSON export list which blocks were checked for each type of record.

- **Latest** requests up to 10,000 blocks from [SQD](https://docs.sqd.dev/). When no outgoing transaction appears, TraceCheck also looks for the wallet’s last earlier nonce change and fetches that block.
- **Previous outgoing** uses historical account nonces to find an earlier block. The ledger only shows transactions and logs returned by a provider. Contract creation and delegated accounts may also change a nonce. Incoming payments alone do not change it.
- **Go to block** sets the end of a scan. When the index cannot serve an older range, [dRPC](https://drpc.org/) checks the specified block for native transactions and internal calls, plus up to 100 blocks ending there for token and NFT logs. If a full trace times out, TraceCheck tries individual transactions involving the wallet.
- **Load more** pages backward from the oldest loaded window or forward when following a recipient. Unchecked blocks between windows can contain activity. Wallet balances and wallet bridge searches remain current when viewing an older block.
- Paste a Base transaction hash to load the receipt and internal calls directly. The browser requests ERC-20 symbols and decimals at the event block for up to six contract and block pairs per page. Other amounts stay in raw units.

### Bridge coverage

| Provider | Lookup |
| --- | --- |
| [Across](https://app.across.to/) | Deposit hash or depositor |
| [LayerZero Scan](https://layerzeroscan.com/) | Message transaction or sending wallet |
| [Wormholescan](https://wormholescan.io/) | Indexed operation hash or source wallet |
| [Axelarscan](https://axelarscan.io/) | Indexed cross-chain message transaction |
| [LI.FI](https://docs.li.fi/introduction/user-flows-and-examples/status-tracking) | Transaction hash or sending wallet for routes through LI.FI, including the reported bridge tool |

Both networks must be supported. Try this [Wormhole transfer](https://etherscan.io/tx/0x99610b052358ec6d2bd1f5c526c3c3417e7e1786b1c4449eb1c74e28015911fb) or [Axelar message](https://etherscan.io/tx/0xa71f49195107a7d8c145a285de6de44522c45e8f3e32a237258924066cfbd908) on Ethereum, then select the Base leg. A pending link stays disabled until its destination hash is known.

### Coverage and privacy

Quick trace needs no sign-in, wallet connection or personal API key. Enter public identifiers only. Never submit a private key or recovery phrase. A hex private key can look exactly like a transaction hash. Your browser sends identifiers directly to the relevant bridge services above and to SQD, [Blast](https://blastapi.io/), dRPC and PublicNode for Base, or Blockscout, [Routescan](https://routescan.io/) and [PublicNode](https://www.publicnode.com/) on other networks. Providers may log requests, impose limits or change access.

A bridge link requires a matching network and transaction hash or source wallet. Several providers may report the same route. Wallet searches check a recent page of source activity. A message can carry data without moving assets. Missing provider results do not establish absence. TraceCheck never joins different chains by matching amounts, symbols or addresses alone.

Within a chain, the explorer compares block numbers, transaction positions, internal call indices or log indices as appropriate. It keeps different contracts and NFT IDs separate. When indexes are unavailable, an RPC fallback may return only the wallet balance or a transaction receipt without internal calls, token metadata or historical activity. Consult coverage notes before interpreting counts. Token names and symbols can be misleading. A potential continuation cannot prove the same funds moved.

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
node --test tests/live.test.js tests/history.test.js
```

The [fault corpus](tests/test_faults.py) covers 37 named mutations. The [graph tests](tests/test_graph.py) compare the search with exhaustive enumeration on 200 seeded graphs. [Replay tests](tests/test_packet.py) exercise changed records, conflicting block histories, offline verification and HTML escaping.

Optional installation in a virtual environment with `python -m pip install .` adds the `tracecheck` command. Building the package requires setuptools. No third-party runtime packages are needed.

Run `python showcase.py` to generate the explorer, demos and local ZIP in a fresh `out/showcase` folder. Run `node archive-server.mjs` and open [localhost](http://127.0.0.1:8787/). Node 22 or newer runs the mocked provider tests without a network connection. Fixed heading graphics use [Disket Mono by Mariano Diez](https://rostype.com/disket/). The font files remain separate from this repository.

The four offline packet examples use invented records. The live examples query public mainnet identifiers. This project is independent of Ethereum service providers and investigative platforms.
