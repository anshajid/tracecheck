"""Named, single-change fixtures derived from the known two-hop example."""
import unittest

from tracecheck.codec import Invalid, encode
from tracecheck.demo import QUERY, sample, word
from tracecheck.packet import replay

DROP = object()
# id, path relative to the synthetic capture, replacement, expected diagnostic
FAULTS = [
    ("wrong-chain", "scope.chain_id", 10, "integer outside"),
    ("boolean-chain", "scope.chain_id", True, "integer outside"),
    ("unbounded", "scope.last", 20001000, "integer outside"),
    ("reversed", "scope.last", 19999999, "integer outside"),
    ("no-contract", "scope.contracts", [], "choose 1"),
    ("bad-address", "scope.contracts.0", "0xab", "fixed-width"),
    ("wrong-pin", "scope.end_hash", word(98), "end hash mismatch"),
    ("bad-parent", "blocks.20000001.parentHash", word(6), "parent hash"),
    ("repeated-block", "blocks.20000001.hash", word(101), "repeated block"),
    ("wrong-height", "blocks.20000001.number", "0x1", "bad block"),
    ("no-tx-list", "blocks.20000000.transactions", DROP, "transaction list"),
    ("repeated-tx", "blocks.20000001.transactions.0", word(1), "duplicate transaction"),
    ("orphan-receipt", "blocks.20000001.transactions", [], "unexpected receipt"),
    ("receipt-block", "tx.blockHash", word(1), "block membership"),
    ("receipt-height", "tx.blockNumber", "0x2", "block membership"),
    ("receipt-index", "tx.transactionIndex", "0x1", "transaction membership"),
    ("receipt-hash", "tx.transactionHash", word(5), "transaction membership"),
    ("reverted-logs", "tx.status", "0x0", "failed transaction"),
    ("noncanonical-qty", "tx.status", "0x01", "RPC quantity"),
    ("unknown-status", "tx.status", "0x2", "invalid status"),
    ("no-logs-field", "tx.logs", DROP, "invalid status or logs"),
    ("removed", "log.removed", True, "removed log"),
    ("log-block", "log.blockHash", word(5), "block membership"),
    ("log-receipt", "log.transactionHash", word(1), "transaction membership"),
    ("duplicate-log", "receipts." + word(4) + ".logs.0.logIndex", "0x0", "duplicate or unordered"),
    ("log-gap", "log.logIndex", "0x5", "gap in log"),
    ("missing", "tx", DROP, "gap:missing"),
    ("null", "tx", None, "gap:missing"),
    ("timeout", "tx", "timeout", "gap:timeout"),
    ("unsupported", "tx", "unsupported", "gap:unsupported"),
    ("budget", "tx", "budget", "gap:budget"),
    ("unavailable", "tx", "unavailable", "gap:unavailable"),
    ("legacy", "tx.status", DROP, "gap:unsupported"),
    ("erc721-shape", "log.topics", [None] * 4, "skip:unsupported Transfer shape"),
    ("bad-padding", "log.topics.1", word(2**160), "skip:invalid address padding"),
    ("short-data", "log.data", "0xff", "skip:invalid fixed-width hex"),
    ("no-topics", "log.topics", DROP, "skip:missing topics"),
]


def fault(path, replacement):
    data = sample()
    tx = "receipts." + word(3)
    parts = path.replace("log.", "tx.logs.0.").replace("tx", tx).split(".")
    obj = data
    for part in parts[:-1]:
        obj = obj[int(part) if isinstance(obj, list) else part]
    key = int(parts[-1]) if isinstance(obj, list) else parts[-1]
    if replacement is DROP:
        del obj[key]
    elif replacement == [None] * 4:
        obj[key].append(word(42))
        obj["data"] = "0x"
    else:
        obj[key] = replacement
    return data


class FaultCorpus(unittest.TestCase):
    def test_faults(self):
        self.assertGreaterEqual(len({row[0] for row in FAULTS}), 30)
        for name, path, value, diagnostic in FAULTS:
            with self.subTest(case=name):
                raw = encode(fault(path, value))
                if ":" not in diagnostic:
                    with self.assertRaisesRegex(Invalid, diagnostic):
                        replay(raw, QUERY)
                    continue
                kind, reason = diagnostic.split(":")
                result = replay(raw, QUERY)
                self.assertEqual(result["claim"]["finding"], "inconclusive")
                cov = result["coverage"]
                axis, items = ("acquisition", "gaps") if kind == "gap" else ("normalization", "skipped")
                self.assertEqual(cov[axis], "partial")
                self.assertEqual(cov[items][0]["reason"], reason)
