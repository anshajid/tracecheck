"""Build the live explorer and isolated synthetic examples."""
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from live_page import build_live
from tracecheck.codec import digest, encode
from tracecheck.demo import QUERY, sample
from tracecheck.packet import build, verify
from tracecheck.report import report

CASES = {
    "route": ("route.html", "Two hops"),
    "alternate": ("alternate.html", "Backup route"),
    "missing": ("missing.html", "Missing receipt"),
    "empty": ("empty.html", "Empty logs"),
}


def showcase(target):
    target.mkdir(parents=True, exist_ok=False)
    build_live(target)
    for name, (page, _) in CASES.items():
        packet = build(encode(sample(name)), QUERY)
        options = "".join(f'<option value="{file}" {"selected" if name == key else ""}>{label}</option>'
                          for key, (file, label) in CASES.items())
        nav = f'<select id="cases" aria-label="Synthetic demo case"><option value="index.html">Live trace</option>{options}</select>'
        link = f'<a href="{name}.tcb" download>Demo packet · TCB</a>'
        html = report(*verify(packet), digest(packet), demo_navigation=nav, packet_download=link)
        (target / page).write_bytes(html)
        (target / f"{name}.tcb").write_bytes(packet)

    # Bundle only the freshly generated public demo and the loopback helper.
    root = Path(__file__).resolve().parent
    public = list(target.iterdir())
    with ZipFile(target / "tracecheck-local.zip", "w", ZIP_DEFLATED) as archive:
        for asset in public:
            archive.write(asset, "out/showcase/" + asset.name)
        for file in ("archive-server.mjs", "api/history.mjs", "Start-TraceCheck.cmd", "README.md"):
            archive.write(root / file, file)


if __name__ == "__main__":
    showcase(Path("out/showcase"))
