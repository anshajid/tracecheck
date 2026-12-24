"""Reconcile a pinned block interval with receipts before interpreting logs."""
from .codec import Invalid, fields, fixed, integer, quantity, require

TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef"
ZERO = "0x" + "00" * 20
MAX_BLOCKS, MAX_RECEIPTS, MAX_LOGS = 1000, 10000, 10000
OUTCOMES = ("missing", "timeout", "unsupported", "budget", "unavailable")


def parse_scope(scope):
    fields(scope, "chain_id first last contracts end_hash source")
    integer(scope["chain_id"], 1, 1)
    start = integer(scope["first"], 0, 2**63 - 1)
    integer(scope["last"], start, start + MAX_BLOCKS - 1)
    require(scope["source"] in ("synthetic", "provider-asserted"), "unsupported source")
    contracts = scope["contracts"]
    require(isinstance(contracts, list) and 1 <= len(contracts) <= 2, "choose 1 or 2 contracts")
    normalized = sorted(fixed(c, 20) for c in contracts)
    require(len(set(normalized)) == len(contracts) and ZERO not in normalized, "invalid contract list")
    return dict(scope, contracts=normalized, end_hash=fixed(scope["end_hash"]))


def membership(record, height, block_hash, tx, index):
    require(isinstance(record, dict), "expected RPC object")
    require(quantity(record.get("blockNumber")) == height and fixed(record.get("blockHash")) == block_hash,
            "block membership mismatch")
    require(fixed(record.get("transactionHash")) == tx and quantity(record.get("transactionIndex")) == index,
            "transaction membership mismatch")


def address_topic(topic):
    word = fixed(topic)
    require(word[2:26] == "0" * 24, "invalid address padding")
    return "0x" + word[-40:]


def transfer(log, contracts):
    contract = fixed(log.get("address"), 20)
    if contract not in contracts:
        return None
    topics = log.get("topics")
    require(isinstance(topics, list), "missing topics")
    if not topics or fixed(topics[0]) != TRANSFER:
        return None
    require(len(topics) == 3, "unsupported Transfer shape")
    return {"contract": contract, "from": address_topic(topics[1]), "to": address_topic(topics[2]),
            "amount_raw": str(int(fixed(log.get("data")), 16))}


def normalize(capture):
    fields(capture, "scope blocks receipts")
    scope = parse_scope(capture["scope"])
    blocks, receipts = capture["blocks"], capture["receipts"]
    require(isinstance(blocks, dict) and isinstance(receipts, dict), "expected keyed RPC objects")
    heights = range(scope["first"], scope["last"] + 1)
    require(set(blocks) <= {str(h) for h in heights}, "out-of-scope block")
    gaps, skipped, events = [], [], []
    expected, hashes = set(), set()
    received = log_count = 0
    previous = None
    for height in heights:
        block = blocks.get(str(height))
        if block is None or block in OUTCOMES:
            gaps.append({"block": height, "reason": block or "missing"})
            previous = None
            continue
        require(isinstance(block, dict) and quantity(block.get("number")) == height, "bad block height")
        block_hash, parent = fixed(block.get("hash")), fixed(block.get("parentHash"))
        require(previous is None or previous == parent, "parent hash mismatch")
        require(block_hash not in hashes and block_hash != parent, "repeated block hash")
        if height == scope["last"]:
            require(block_hash == scope["end_hash"], "end hash mismatch")
        hashes.add(block_hash)
        previous = block_hash
        transactions = block.get("transactions")
        require(isinstance(transactions, list), "missing transaction list")
        last_log = -1
        contiguous = True
        for index, value in enumerate(transactions):
            tx = fixed(value)
            require(tx not in expected, "duplicate transaction")
            expected.add(tx)
            require(len(expected) <= MAX_RECEIPTS, "receipt limit")
            receipt = receipts.get(tx)
            pointer = "/receipts/" + tx
            if receipt is None or receipt in OUTCOMES:
                gaps.append({"receipt": tx, "reason": receipt or "missing"})
                contiguous = False
                continue
            membership(receipt, height, block_hash, tx, index)
            if "status" not in receipt:
                gaps.append({"receipt": tx, "reason": "unsupported"})
                contiguous = False
                continue
            status = quantity(receipt["status"])
            logs = receipt.get("logs")
            require(status in (0, 1) and isinstance(logs, list), "invalid status or logs")
            require(status or not logs, "failed transaction contains logs")
            received += 1
            for position, log in enumerate(logs):
                log_count += 1
                require(log_count <= MAX_LOGS, "log limit")
                membership(log, height, block_hash, tx, index)
                require(log.get("removed", False) is False, "removed log")
                number = quantity(log.get("logIndex"))
                require(number > last_log, "duplicate or unordered log")
                require(not contiguous or number == last_log + 1, "gap in log indices")
                contiguous = True
                last_log = number
                source = f"{pointer}/logs/{position}"
                try:
                    event = transfer(log, scope["contracts"])
                except Invalid as exc:
                    skipped.append({"source": source, "reason": str(exc)})
                    continue
                if event:
                    events.append(dict(event, id=f"1:{block_hash}:{tx}:{number}",
                                       order=[height, index, number], source=source))
    require(set(receipts) <= expected, "unexpected receipt")
    missing_blocks = sum("block" in gap for gap in gaps)
    coverage = {
        "acquisition": "partial" if gaps else "complete-in-scope",
        "normalization": "partial" if skipped else "complete-for-received",
        "blocks_expected": len(heights), "blocks_received": len(heights) - missing_blocks,
        "receipts_expected_known": len(expected), "receipts_received": received,
        "unknown_block_contents": bool(missing_blocks), "gaps": gaps, "skipped": skipped,
    }
    return {"scope": scope, "coverage": coverage, "events": events}
