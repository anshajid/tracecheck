"""Supplementary analyses computed outside the immutable packet."""
from .codec import digest, require
from .graph import analyze
from .normalize import normalize
from .packet import verify


def receipt_trials(result, capture):
    """Omit one witness receipt at a time, including every event in it."""
    txs = {}
    for index, event in enumerate(result["events"], 1):
        if event["id"] in result["claim"]["event_ids"]:
            txs.setdefault(event["source"].split("/")[2], []).append(index)
    trials = []
    for tx, indices in txs.items():
        modified = dict(capture, receipts={**capture["receipts"], tx: "unavailable"})
        rerun = analyze(normalize(modified), result["query"])
        trials.append({"receipt": tx, "events": indices, "claim": rerun["claim"],
                       "receipts_received": rerun["coverage"]["receipts_received"]})
    return trials


def compare(before, after):
    """Verify both inputs before comparing evidence for the same question."""
    a, ac = verify(before)
    b, bc = verify(after)
    keys = ("first", "last", "chain_id", "contracts")
    require(a["query"] == b["query"] and all(a["scope"][k] == b["scope"][k] for k in keys),
            "comparison requires the same query, chain, interval and contract set")

    def hashes(capture):
        return {k: v["hash"].lower() for k, v in capture["blocks"].items() if isinstance(v, dict)}

    old, new = hashes(ac), hashes(bc)
    events_a = {event["id"]: event for event in a["events"]}
    events_b = {event["id"]: event for event in b["events"]}

    def summary(packet, result):
        return {"sha256": digest(packet), "scope": result["scope"], "claim": result["claim"],
                "coverage": result["coverage"]}

    return {"before": summary(before, a), "after": summary(after, b), "query": a["query"],
            "changed_blocks": sorted(int(k) for k in old.keys() & new.keys() if old[k] != new[k]),
            "blocks_gained": sorted(map(int, new.keys() - old.keys())),
            "blocks_lost": sorted(map(int, old.keys() - new.keys())),
            "events_added": sorted(events_b.keys() - events_a.keys()),
            "events_removed": sorted(events_a.keys() - events_b.keys()),
            "events_changed": sorted(k for k in events_a.keys() & events_b.keys()
                                     if events_a[k] != events_b[k])}
