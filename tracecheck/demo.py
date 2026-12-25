"""Small invented RPC records, never fetched from a chain."""
from .normalize import TRANSFER, ZERO


def word(n):
    return f"0x{n:064x}"


A, B, C, TOKEN = ("0x" + c * 40 for c in "abcd")
QUERY = {"from": A, "to": C, "contract": TOKEN, "max_hops": 3, "max_edges": 10000}


def sample(scenario="route"):
    first = 20000000
    scope = {"chain_id": 1, "first": first, "last": first + 1, "contracts": [TOKEN],
             "end_hash": word(102), "source": "synthetic"}
    blocks, receipts = {}, {}
    rows = [
        [(A, B, 2**80 + 17), (A, C, 0)],
        [(B, C, 900), (C, ZERO, 12)],
    ]
    for offset, transfers in enumerate(rows):
        height = first + offset
        block_hash = word(101 + offset)
        block = {"number": hex(height), "hash": block_hash, "parentHash": word(100 + offset),
                 "transactions": []}
        blocks[str(height)] = block
        for index, (sender, receiver, amount) in enumerate(transfers):
            tx = word(1 + offset * 2 + index)
            block["transactions"].append(tx)
            ref = {"blockHash": block_hash, "blockNumber": hex(height), "transactionHash": tx,
                   "transactionIndex": hex(index)}
            log = dict(ref, logIndex=hex(index), address=TOKEN, removed=False,
                       topics=[TRANSFER, word(int(sender, 16)), word(int(receiver, 16))],
                       data=word(amount))
            receipts[tx] = dict(ref, status="0x1", logs=[log])
    if scenario == "missing":
        receipts[word(3)] = "timeout"
    elif scenario == "alternate":
        # Replace the zero-value direct event with a positive one. Omitting
        # its receipt restores the original two-hop witness through B.
        receipts[word(2)]["logs"][0]["data"] = word(12)
    elif scenario == "empty":
        for receipt in receipts.values():
            receipt["logs"] = []
    return {"scope": scope, "blocks": blocks, "receipts": receipts}
