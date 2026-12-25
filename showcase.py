"""Build a synthetic-only, static GitHub Pages demo in a fresh directory."""
from pathlib import Path

from tracecheck.codec import digest, encode
from tracecheck.demo import QUERY, sample
from tracecheck.packet import build, verify
from tracecheck.report import report

CASES = {
    "route": ("index.html", "Two hops"),
    "alternate": ("alternate.html", "Backup route"),
    "missing": ("missing.html", "Missing receipt"),
    "empty": ("empty.html", "Empty logs"),
}


def showcase(target):
    target.mkdir(parents=True, exist_ok=False)
    for name, (page, _) in CASES.items():
        packet = build(encode(sample(name)), QUERY)
        options = "".join(f'<option value="{file}" {"selected" if name == key else ""}>{label}</option>'
                          for key, (file, label) in CASES.items())
        nav = f'<select id="cases" aria-label="Synthetic demo case">{options}</select>'
        link = f'<a href="{name}.tcb" download>Demo packet · TCB</a>'
        html = report(*verify(packet), digest(packet), demo_navigation=nav, packet_download=link)
        (target / page).write_bytes(html)
        (target / f"{name}.tcb").write_bytes(packet)


if __name__ == "__main__":
    showcase(Path("out/showcase"))
