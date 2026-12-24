import argparse
import json
import sys

from . import __version__
from .codec import CAPTURE_LIMIT, PACKET_LIMIT, QUERY_LIMIT, decode, digest, encode, read, write
from .demo import QUERY, sample
from .normalize import normalize
from .packet import build, replay, verify
from .report import report


def parser():
    root = argparse.ArgumentParser(prog="tracecheck", description="Offline ERC-20 evidence review")
    root.add_argument("--version", action="version", version=__version__)
    commands = root.add_subparsers(dest="command", required=True)
    demo = commands.add_parser("demo", help="build and replay a synthetic example")
    demo.add_argument("--scenario", choices=["route", "missing", "empty"], default="route")
    demo.add_argument("--out", required=True, help="new .tcb file")
    demo.add_argument("--report", help="new HTML report")
    for name, purpose in [("validate", "inspect coverage"), ("trace", "run a query"),
                          ("pack", "bundle a capture and query")]:
        command = commands.add_parser(name, help=purpose)
        command.add_argument("capture", help="JSON file with scoped blocks and receipts")
        if name != "validate":
            command.add_argument("--query", required=True)
        if name == "pack":
            command.add_argument("--out", required=True, help="new .tcb file")
    check = commands.add_parser("verify", help="check packet and recompute its finding")
    check.add_argument("packet")
    check.add_argument("--offline", action="store_true", help="explicit offline mode (always enabled)")
    check.add_argument("--sha256", help="compare with an independently supplied packet hash")
    check.add_argument("--report", help="new HTML report")
    return root


def run(args):
    if args.command == "verify":
        packet = read(args.packet, PACKET_LIMIT)
    elif args.command == "demo":
        packet = build(encode(sample(args.scenario)), QUERY)
    else:
        raw = read(args.capture, CAPTURE_LIMIT)
        if args.command == "validate":
            return normalize(decode(raw, CAPTURE_LIMIT))
        query = decode(read(args.query, QUERY_LIMIT), QUERY_LIMIT)
        if args.command == "trace":
            return replay(raw, query)
        packet = build(raw, query)

    result, capture = verify(packet, getattr(args, "sha256", None))
    if args.command != "verify":
        write(args.out, packet)
    sha = digest(packet)
    if getattr(args, "report", None):
        write(args.report, report(result, capture, sha))
    return {"integrity": "valid", "packet_sha256": sha, "source": result["scope"]["source"],
            "coverage": result["coverage"], "claim": result["claim"]}


def main(argv=None):
    args = parser().parse_args(argv)
    try:
        output = run(args)
    except (OSError, ValueError, RecursionError) as exc:
        print(json.dumps({"error": str(exc)}), file=sys.stderr)
        return 1
    print(json.dumps(output, indent=2, sort_keys=True))
    return 0
