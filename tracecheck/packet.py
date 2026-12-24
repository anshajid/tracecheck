"""One canonical JSON envelope. No archive paths, compression or extraction."""
from base64 import b64decode, b64encode
from binascii import Error

from .codec import (CAPTURE_LIMIT, PACKET_LIMIT, QUERY_LIMIT, Invalid, decode, digest,
                    encode, fields, require)
from .graph import analyze
from .normalize import normalize


def replay(raw, query):
    require(len(encode(query)) <= QUERY_LIMIT, "query too large")
    return analyze(normalize(decode(raw, CAPTURE_LIMIT)), query)


def build(raw, query):
    result = replay(raw, query)
    manifest = {
        "format": "tracecheck/1",
        "capture_sha256": digest(raw),
        "query_sha256": digest(encode(result["query"])),
        "result_sha256": digest(encode(result)),
    }
    packet = encode({"manifest": manifest, "capture": b64encode(raw).decode(), "result": result})
    require(len(packet) <= PACKET_LIMIT, "packet too large")
    return packet


def verify(packet, expected=None):
    if expected is not None:
        require(digest(packet) == expected, "external packet digest mismatch")
    envelope = decode(packet, PACKET_LIMIT)
    fields(envelope, "manifest capture result")
    manifest = envelope["manifest"]
    fields(manifest, "format capture_sha256 query_sha256 result_sha256")
    require(manifest["format"] == "tracecheck/1", "unsupported format")
    require(isinstance(envelope["capture"], str), "expected base64 capture")
    try:
        raw = b64decode(envelope["capture"], validate=True)
    except (Error, ValueError) as exc:
        raise Invalid("invalid base64 capture") from exc
    require(digest(raw) == manifest["capture_sha256"], "capture digest mismatch")
    claimed = envelope["result"]
    require(isinstance(claimed, dict) and isinstance(claimed.get("query"), dict), "missing query")
    require(digest(encode(claimed["query"])) == manifest["query_sha256"], "query digest mismatch")
    require(digest(encode(claimed)) == manifest["result_sha256"], "result digest mismatch")
    # Rebuild from the raw records. Internally consistent hashes alone do not
    # establish that the recorded conclusion follows from those records.
    require(build(raw, claimed["query"]) == packet, "replay mismatch or noncanonical packet")
    return claimed, decode(raw, CAPTURE_LIMIT)
