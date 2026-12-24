"""Small, bounded JSON dialect for captures, queries and replay packets."""
import hashlib
import json
import re
from pathlib import Path

CAPTURE_LIMIT = 4 * 1024 * 1024
QUERY_LIMIT = 4096
PACKET_LIMIT = 16 * 1024 * 1024


class Invalid(ValueError):
    """Input cannot support a consistent observation."""


def require(condition, reason):
    if not condition:
        raise Invalid(reason)


def _unique(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, "duplicate JSON key")
        result[key] = value
    return result


def _reject_number(_):
    raise Invalid("only integer JSON numbers are supported")


def decode(raw, limit):
    require(len(raw) <= limit, "input exceeds byte limit")
    try:
        data = json.loads(raw.decode("utf-8"), object_pairs_hook=_unique,
                          parse_constant=_reject_number, parse_float=_reject_number)
    except (UnicodeError, json.JSONDecodeError, RecursionError) as exc:
        raise Invalid("invalid UTF-8 JSON or excessive nesting") from exc

    def check(item, depth):
        require(depth <= 24, "JSON nesting limit")
        if isinstance(item, dict):
            for key, child in item.items():
                require(len(key) <= 128, "oversized key")
                check(child, depth + 1)
        elif isinstance(item, list):
            for child in item:
                check(child, depth + 1)

    check(data, 0)
    require(isinstance(data, dict), "expected a JSON object")
    return data


def read(path, limit):
    with Path(path).open("rb") as stream:
        raw = stream.read(limit + 1)
    require(len(raw) <= limit, "input exceeds byte limit")
    return raw


def write(path, raw):
    # Exclusive creation protects previous observations, including symlink targets.
    with Path(path).open("xb") as stream:
        stream.write(raw)


def encode(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def fields(obj, names):
    require(isinstance(obj, dict) and set(obj) == set(names.split()), "unexpected or missing fields")


def integer(value, low, high):
    require(type(value) is int and low <= value <= high, "integer outside allowed range")
    return value


def fixed(value, size=32):
    require(isinstance(value, str) and len(value) == 2 + size * 2
            and re.fullmatch(r"0x[0-9a-fA-F]+", value), "invalid fixed-width hex")
    return value.lower()


def quantity(value):
    require(isinstance(value, str) and re.fullmatch(r"0x(?:0|[1-9a-fA-F][0-9a-fA-F]{0,15})", value),
            "invalid RPC quantity")
    return int(value, 16)
