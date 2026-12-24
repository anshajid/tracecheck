import io
import json
import tempfile
import unittest
from contextlib import redirect_stdout, redirect_stderr
from pathlib import Path
from unittest.mock import patch

from tracecheck.cli import main
from tracecheck.codec import Invalid, decode, digest, encode
from tracecheck.demo import QUERY, sample, word
from tracecheck.packet import build, verify
from tracecheck.report import report


class PacketTests(unittest.TestCase):
    def setUp(self):
        self.raw = encode(sample())
        self.packet = build(self.raw, QUERY)

    def test_reproducible_offline(self):
        with patch("socket.socket", side_effect=AssertionError("network disabled")):
            self.assertEqual(build(self.raw, QUERY), self.packet)
            self.assertEqual(verify(self.packet, digest(self.packet))[1], sample())
        self.assertEqual(digest(self.packet), "68a77073db8d8bd2c192974d96eb1d363951e78d6aac95fe322d20d1a6e9d05a")

    def test_scope_and_findings(self):
        for case, expected in [("route", "observed"), ("missing", "inconclusive"),
                               ("empty", "no-match-in-scope")]:
            result, _ = verify(build(encode(sample(case)), QUERY))
            self.assertEqual(result["claim"]["finding"], expected)

    def test_missing_block(self):
        data = sample()
        del data["blocks"]["20000000"]
        for tx in [word(1), word(2)]:
            del data["receipts"][tx]
        result, _ = verify(build(encode(data), QUERY))
        self.assertTrue(result["coverage"]["unknown_block_contents"])
        self.assertEqual(result["claim"]["finding"], "inconclusive")

    def test_mismatched_digest(self):
        with self.assertRaisesRegex(Invalid, "external"):
            verify(self.packet, "0" * 64)
        obj = json.loads(self.packet)
        obj["capture"] = "AAAA" + obj["capture"][4:]
        with self.assertRaisesRegex(Invalid, "capture digest"):
            verify(encode(obj))

    def test_rehashed_false_evidence(self):
        for key, replacement in [("claim", {}), ("events", []), ("coverage", {})]:
            obj = json.loads(self.packet)
            obj["result"][key] = replacement
            obj["manifest"]["result_sha256"] = digest(encode(obj["result"]))
            with self.assertRaisesRegex(Invalid, "replay mismatch"):
                verify(encode(obj))

    def test_reorg_requires_new_packet(self):
        data = sample()
        data["blocks"]["20000001"]["hash"] = word(103)
        with self.assertRaisesRegex(Invalid, "end hash mismatch"):
            build(encode(data), QUERY)
        data["scope"]["end_hash"] = word(103)
        for tx in [word(3), word(4)]:
            receipt = data["receipts"][tx]
            receipt["blockHash"] = receipt["logs"][0]["blockHash"] = word(103)
        new = build(encode(data), QUERY)
        self.assertNotEqual(verify(new)[0]["claim"], verify(self.packet)[0]["claim"])
        self.assertEqual(verify(self.packet)[1], sample())

    def test_invalid_containers(self):
        for raw in [b'PK\\x03\\x04', b'{"x":1,"x":2}', b'{"x":NaN}', b'{"x":0.1}',
                    b'{"x":' + b'[' * 25 + b']' * 25 + b'}', b'[]', self.packet + b' ']:
            with self.assertRaises(Invalid):
                verify(raw)
        with self.assertRaises(Invalid):
            decode(b"{}", 1)

    def test_escaped_report(self):
        data = sample()
        data["receipts"][word(1)]["logs"][0]["memo"] = "<script>bad()</script>"
        packet = build(encode(data), QUERY)
        page = report(*verify(packet), digest(packet))
        self.assertIn(b"&lt;script&gt;", page)
        self.assertNotIn(b"<script>", page)
        self.assertIn(b"default-src 'none'", page)

    def test_cli_outputs_and_overwrite_guard(self):
        with tempfile.TemporaryDirectory() as tmp, redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
            dest = str(Path(tmp) / "result.tcb")
            html = str(Path(tmp) / "review.html")
            args = ["examples/capture.json", "--query", "examples/query.json"]
            self.assertEqual(main(["validate", args[0]]), 0)
            self.assertEqual(main(["trace", *args]), 0)
            self.assertEqual(main(["pack", *args, "--out", dest]), 0)
            original = Path(dest).read_bytes()
            self.assertEqual(main(["verify", dest, "--offline", "--report", html]), 0)
            self.assertIn("Transfer path observed", Path(html).read_text(encoding="utf-8"))
            self.assertEqual(main(["demo", "--out", dest]), 1)
            self.assertEqual(Path(dest).read_bytes(), original)
            self.assertEqual(main(["verify", dest, "--sha256", "wrong"]), 1)
