"""Time-respecting reachability with one deterministic witness."""
from bisect import bisect_right
from collections import defaultdict, deque
from operator import itemgetter

from .codec import fields, fixed, integer, require
from .normalize import ZERO


def parse_query(query, scope):
    fields(query, "from to contract max_hops max_edges")
    addresses = {key: fixed(query[key], 20) for key in ("from", "to", "contract")}
    require(addresses["contract"] in scope["contracts"], "contract outside scope")
    require(ZERO not in addresses.values() and addresses["from"] != addresses["to"],
            "choose distinct, nonzero endpoints")
    integer(query["max_hops"], 1, 3)
    integer(query["max_edges"], 1, 10000)
    return dict(query, **addresses)


def search(events, query):
    outgoing = defaultdict(list)
    order = itemgetter("order")
    for event in sorted(events, key=order):
        if (event["contract"] == query["contract"] and event["amount_raw"] != "0"
                and ZERO not in (event["from"], event["to"])):
            outgoing[event["from"]].append(event)

    # Each frontier entry carries its arrival order. A previously visited address
    # can still have a useful earlier arrival via a different sequence.
    queue = deque([(query["from"], [], [])])
    visits = 0
    while queue:
        address, after, path = queue.popleft()
        edges = outgoing[address]
        for i in range(bisect_right(edges, after, key=order), len(edges)):
            if visits == query["max_edges"]:
                return [], visits, True
            visits += 1
            event = edges[i]
            witness = path + [event["id"]]
            if event["to"] == query["to"]:
                return witness, visits, False
            if len(witness) < query["max_hops"]:
                queue.append((event["to"], order(event), witness))
    return [], visits, False


def analyze(case, query):
    query = parse_query(query, case["scope"])
    path, visits, truncated = search(case["events"], query)
    coverage = case["coverage"]
    if path:
        finding = "observed"
    elif truncated or coverage["gaps"] or coverage["skipped"]:
        finding = "inconclusive"
    else:
        finding = "no-match-in-scope"
    return dict(case, rules="tracecheck/1", query=query, claim={
        "finding": finding, "event_ids": path, "edges_visited": visits, "truncated": truncated,
    })
