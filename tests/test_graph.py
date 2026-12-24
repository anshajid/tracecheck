import itertools
import random
import unittest

from tracecheck.codec import Invalid, encode
from tracecheck.demo import A, B, C, QUERY, TOKEN, sample, word
from tracecheck.graph import search
from tracecheck.normalize import ZERO
from tracecheck.packet import replay


def edge(i, sender, receiver, amount=1, token=TOKEN):
    return {"order": [1, 0, i], "from": sender, "to": receiver, "contract": token,
            "amount_raw": str(amount), "id": str(i)}


class Traversal(unittest.TestCase):
    def test_exact_quantities_and_exclusions(self):
        data = sample()
        data["receipts"][word(1)]["logs"][0]["data"] = word(2**256 - 1)
        result = replay(encode(data), QUERY)
        self.assertEqual(result["events"][0]["amount_raw"], str(2**256 - 1))
        self.assertEqual(result["events"][1]["amount_raw"], "0")
        self.assertEqual(result["claim"]["event_ids"], [result["events"][i]["id"] for i in (0, 2)])

    def test_boundaries(self):
        for events in [
            [edge(0, B, C), edge(1, A, B)],
            [edge(0, A, ZERO), edge(1, ZERO, C)],
            [edge(0, A, B), edge(1, B, C, token=A)],
            [edge(0, A, A), edge(1, A, B), edge(2, B, A)],
            [edge(0, A, C, amount=0)],
        ]:
            self.assertEqual(search(events, QUERY)[0], [])

    def test_same_address_earlier_arrival(self):
        other = "0x" + "e" * 40
        events = [edge(0, A, other), edge(1, other, B), edge(2, B, C), edge(3, A, B)]
        self.assertEqual(search(events, QUERY)[0], ["0", "1", "2"])

    def test_limits(self):
        raw = encode(sample())
        for key, value in [("max_hops", 4), ("max_edges", 0), ("contract", A), ("from", ZERO)]:
            with self.assertRaises(Invalid):
                replay(raw, dict(QUERY, **{key: value}))
        limited = replay(raw, dict(QUERY, max_edges=1))["claim"]
        self.assertTrue(limited["truncated"])
        self.assertEqual(limited["finding"], "inconclusive")
        one = replay(raw, dict(QUERY, max_hops=1))["claim"]
        self.assertFalse(one["truncated"])
        self.assertEqual(one["finding"], "no-match-in-scope")

    def test_exhaustive_oracle_on_random_small_graphs(self):
        rng = random.Random(731)
        for _ in range(200):
            events = [edge(i, rng.choice([A, B, C]), rng.choice([A, B, C])) for i in range(8)]
            limit = rng.randint(1, 3)
            possible = any(
                path[0]["from"] == A and path[-1]["to"] == C
                and all(x["to"] == y["from"] for x, y in itertools.pairwise(path))
                for length in range(1, limit + 1)
                for path in itertools.combinations(events, length)
            )
            rng.shuffle(events)
            path, _, truncated = search(events, dict(QUERY, max_hops=limit))
            self.assertFalse(truncated)
            self.assertEqual(bool(path), possible)
            self.assertEqual(len(path), len(set(path)))
