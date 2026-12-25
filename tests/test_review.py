import base64
import hashlib
from html.parser import HTMLParser
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from showcase import showcase
from tracecheck.codec import Invalid, digest, encode
from tracecheck.demo import QUERY, sample, word
from tracecheck.packet import build, verify
from tracecheck.report import report
from tracecheck.review import compare, receipt_trials


def packet(name="route"):
    return build(encode(sample(name)), QUERY)


class ReviewTests(unittest.TestCase):
    def test_receipt_trials(self):
        raw = packet()
        result, capture = verify(raw)
        trials = receipt_trials(result, capture)
        self.assertEqual([t["events"] for t in trials], [[1], [3]])
        self.assertTrue(all(t["claim"]["finding"] == "inconclusive" for t in trials))
        self.assertEqual(capture, sample())
        self.assertEqual(receipt_trials(*verify(packet("empty"))), [])

    def test_alternative_after_omission(self):
        result, capture = verify(packet("alternate"))
        self.assertEqual(len(result["claim"]["event_ids"]), 1)
        trial, = receipt_trials(result, capture)
        self.assertEqual(trial["receipt"], word(2))
        self.assertEqual(trial["claim"]["finding"], "observed")
        self.assertEqual(len(trial["claim"]["event_ids"]), 2)

    def test_diff(self):
        diff = compare(packet(), packet("missing"))
        self.assertEqual(diff["after"]["claim"]["finding"], "inconclusive")
        self.assertEqual(len(diff["events_removed"]), 1)
        self.assertEqual(diff["changed_blocks"], [])
        self.assertEqual(len(compare(packet(), packet("alternate"))["events_changed"]), 1)
        with self.assertRaisesRegex(Invalid, "same query"):
            compare(packet(), build(encode(sample()), dict(QUERY, max_hops=2)))
        with self.assertRaises(Invalid):
            compare(packet(), b"invalid")

    def test_replaced_block(self):
        data = sample()
        data["scope"]["end_hash"] = data["blocks"]["20000001"]["hash"] = word(105)
        for tx in (word(3), word(4)):
            rec = data["receipts"][tx]
            rec["blockHash"] = rec["logs"][0]["blockHash"] = word(105)
        diff = compare(packet(), build(encode(data), QUERY))
        self.assertEqual(diff["changed_blocks"], [20000001])
        self.assertEqual(len(diff["events_added"]), 2)
        self.assertEqual(len(diff["events_removed"]), 2)

    def test_script_policy_and_untrusted_log(self):
        class Tags(HTMLParser):
            def __init__(self):
                super().__init__()
                self.scripts = 0

            def handle_starttag(self, tag, attrs):
                if tag == "script":
                    self.scripts += 1
                self_outer.assertFalse(any(k.startswith("on") for k, _ in attrs))

        self_outer = self
        data = sample()
        data["receipts"][word(1)]["logs"][0]["extra"] = "</template><script>alert(1)</script>"
        raw = build(encode(data), QUERY)
        html = report(*verify(raw), digest(raw)).decode()
        tags = Tags()
        tags.feed(html)
        self.assertEqual(tags.scripts, 1)
        script = html.split('<script type="text/javascript">')[1].split("</script>")[0]
        sha = base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
        self.assertIn(f"script-src 'sha256-{sha}'", html)
        self.assertNotIn('id="cases"', html)

    def test_live_explorer_is_separate_from_synthetic_packets(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "site"
            showcase(path)
            self.assertEqual(len(list(path.glob("*.tcb"))), 4)
            self.assertEqual(len(list(path.glob("*.html"))), 5)
            for p in path.glob("*.tcb"):
                self.assertEqual(verify(p.read_bytes())[0]["scope"]["source"], "synthetic")
            home = (path / "index.html").read_text(encoding="utf8")
            self.assertIn('id="lookup"', home)
            self.assertIn('src="chain.js"', home)
            self.assertIn('src="app.js"', home)
            for case in ("route", "empty", "missing", "alternate"):
                demo = (path / (case + ".html")).read_text(encoding="utf8")
                self.assertIn('id="cases"', demo)
                self.assertNotIn("connect-src", demo)
                self.assertNotIn("chain.js", demo)
