# Evidence contract v1

## What travels with a review

A `.tcb` is one UTF-8 JSON object. The verifier reads it in memory and never extracts files, evaluates code or contacts an endpoint.

| Key | Meaning |
| --- | --- |
| `capture` | Standard base64 of the original capture file, byte for byte |
| `result` | Scope, normalized query, rule identifier, coverage, ordered events and claim |
| `manifest` | Format identifier `tracecheck/1` and SHA-256 digests of the original capture, normalized query and result |

Canonical encoding uses Python's JSON serializer with sorted keys, ASCII escaping, compact separators and no trailing newline. Floats, nonfinite numbers, duplicate object keys and nesting deeper than 24 levels are rejected. The verifier checks digests, recomputes from the captured input and query, and requires a byte-identical envelope. Use a trusted external packet digest to identify a particular version. The source label is a declaration by the packet creator.

## Capture contract

The input is a manually assembled [snapshot](../examples/capture.json) of [Ethereum JSON-RPC](https://ethereum.org/developers/docs/apis/json-rpc/) result objects. Preserve the original responses separately if request timestamps, retries or transport metadata matter. Strip credentials and private annotations before constructing a snapshot. Use only records you have permission to process and share.

1. Set `scope.chain_id` to 1 and `source` to `synthetic` or `provider-asserted`. Choose inclusive integer heights `first` and `last`, one or two distinct nonzero `contracts`, and the expected final block hash `end_hash`. Check the chain and pin against your source independently.
2. Key `blocks` by decimal height. Supply the result of `eth_getBlockByNumber` with transaction hashes in order. Each block needs `number`, `hash`, `parentHash` and `transactions`. Consecutive supplied blocks must link. Unknown blocks leave the transaction count for that portion unknown.
3. Key `receipts` by lowercase transaction hash using `eth_getTransactionReceipt` results. Receipt and log membership depends on `blockHash`, `blockNumber`, `transactionHash` and `transactionIndex`. Each receipt needs a modern status and a log array. A failed receipt must have no logs. Missing status marks the receipt unsupported.
4. A missing key, JSON null or one of `missing`, `timeout`, `unavailable`, `unsupported`, `budget` records an unresolved obligation. Never insert an empty log array to represent a failed request. Extra blocks, unexpected receipts, removed logs, duplicate identities and inconsistent membership invalidate the input.
5. Keep a new capture and packet for each changed block history. TraceCheck checks continuity within available segments. It cannot recognize a consistent but stale fork without an external reference.

RPC quantities are canonical unsigned hex strings. Addresses are 20 bytes. Hashes, topics and data words are 32 bytes. For selected contracts, the [ERC-20 Transfer event](https://eips.ethereum.org/EIPS/eip-20#events) requires the signature, two left-padded address topics and one amount word. A four-topic [ERC-721 Transfer](https://eips.ethereum.org/EIPS/eip-721#specification) or malformed candidate creates a normalization gap. Other signatures and other contracts are outside the requested event set.

Limits are 4 MiB per capture, 4 KiB per query, 16 MiB per packet, 1,000 requested blocks, 10,000 known transactions and 10,000 supplied logs. Oversized inputs fail. Create a separately declared smaller case when necessary. These limits do not guarantee a fixed memory footprint.

## Query and finding

Use the [query example](../examples/query.json). Select distinct nonzero `from` and `to` addresses, a single allowed `contract`, `max_hops` from 1 to 3 and `max_edges` from 1 to 10,000. Breadth-first search indexes positive transfers by sender and keeps a separate arrival order for each path. Each step must occur strictly later than the preceding step. Bisecting ordered adjacency lists skips ineligible earlier events. A repeated address is allowed. The same event cannot recur in a path.

Zero amounts and events touching the zero address remain visible but never extend a path. There is no amount allocation, token conversion, balance reconciliation, identity label or cross-chain inference.

| Condition in priority order | Finding |
| --- | --- |
| A qualifying sequence exists in examined records | `observed`, with event IDs even if other data is missing |
| No witness and acquisition, decoding or search is incomplete | `inconclusive` |
| Search exhausted the declared hop range over fully supplied records | `no-match-in-scope` |

The edge budget counts eligible traversals, including repeated visits through different paths. Exhausting it with eligible work left sets `truncated`. The hop bound defines the question. Event IDs combine chain ID, block hash, transaction hash and block-level log index. Each event also carries a JSON pointer into the decoded capture.

## Exit codes and privacy

Exit 0 means the command finished, including partial cases. Inspect `coverage` and `claim.finding` before interpreting an answer. Exit 1 means invalid input, replay failure or an I/O error. Exit 2 means invalid command syntax.

The HTML report includes raw fields from decoded event logs. Both report and packet may contain sensitive data. Keep private work under the ignored `cases/` directory. HTML is a convenience view. Regenerate it from a verified packet using trusted local code.

## Interactive review

Each report embeds a fixed script authorized by its content hash. It uses local browser APIs for inspection, filtering, file hashing, printing and downloads. The file picker reads at most 16 MiB and compares the selected bytes with the report fingerprint. Only the CLI recomputes a packet. Opening a report from an unknown sender is outside the verifier's trust model.

The ledger shows up to 30 rows per page. CSV export includes every matching row across pages, along with scope, coverage, path status and filter metadata. It prefixes raw decimal strings with `raw:` to discourage spreadsheet rounding. The search text itself stays out of the export. The analysis JSON contains all decoded events, query, coverage, claim and packet digest. Neither export replaces the original evidence packet.

The stress test uses a separate in-memory capture per distinct supporting receipt. Every trial begins with the baseline and replaces that receipt with `unavailable`. No derived report changes the v1 packet format or its digests.
