"""Inline symbols and fixed Disket Mono word art for the offline report."""
import json
from html import escape
from math import cos, radians, sin
from pathlib import Path

UI = Path(__file__).with_name("ui")
ART = json.loads((UI / "lettering.json").read_text(encoding="utf8"))
ICONS = {
    "map": "M6 8v8m3-9 7 4m-7 6 7-4 M9 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M9 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0M22 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
    "list": "M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5",
    "pulse": "M2 12h5l3-9 4 18 3-9h5",
    "down": "m6 9 6 6 6-6",
    "arrow": "M5 12h14m-6-6 6 6-6 6",
    "open": "m9 6 6 6-6 6",
    "close": "M6 6l12 12M6 18 18 6",
    "copy": "M8 8h12v13H8z M15 5V3H3v13h2",
    "full": "M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6",
    "export": "M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5",
    "replay": "M4 10a8.5 8.5 0 1 1 2 8M4 4v6h6m1 0 4 2-4 2z",
    "verify": "m12 2 8 3v6q0 7-8 11-8-4-8-11V5zM8 12l3 3 5-6",
    "search": "M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0M16 16l5 5",
    "cube": "m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10",
    "receipt": "M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21zM9 8h6M9 12h6",
    "check": "M21 12a9 9 0 1 1-9-9q2 0 4 1M8 11l4 4 9-10",
    "info": "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5M12 7v.5",
    "play": "M6 4v16l13-8z",
    "pause": "M8 5v14M16 5v14",
}


def icon(name):
    return (f'<svg class="icon" aria-hidden="true" viewBox="0 0 24 24">'
            f'<path d="{ICONS[name]}"/></svg>')


def title(label):
    return f'<span class="art"><span class="sr">{escape(label)}</span>{ART[label]}</span>'


LOGO = """<svg viewBox="0 0 38 40" class="logo" fill="currentColor" aria-hidden="true">
<path d="M1 10 19 0l18 10-6.5 3.7L19 7.2l-5.3 3L25 16.6l-6 3.5zM1 14l14.8 8.5v16L9.7 35V26L1 21zM37 14v7l-8.7 5v9l-6.1 3.5v-16z"/></svg>"""
ETH = """<svg aria-hidden="true" viewBox="0 0 64 100" class="eth">
<path fill="currentColor" d="M32 0 2 51l30-13zM2 57l30 43V75z"/>
<path fill="currentColor" opacity=".63" d="M32 0 62 51 32 38zM62 57 32 100V75z"/>
<path fill="currentColor" opacity=".79" d="M2 51 32 38v31z"/>
<path fill="currentColor" opacity=".38" d="M62 51 32 38v31z"/></svg>"""


def orbit():
    marks = []
    for i in range(72):
        a = radians(i * 5)
        r = 69 if i % 6 else 65
        marks.append(f"M{80+r*cos(a):.1f} {80+r*sin(a):.1f}L{80+72*cos(a):.1f} {80+72*sin(a):.1f}")
    return f"""<svg viewBox="0 0 160 160" class="orbit" fill="none" stroke="currentColor" aria-hidden="true">
      <circle cx="80" cy="80" r="78" opacity=".15"/>
      <path d="{' '.join(marks)}" opacity=".52"/>
      <circle cx="80" cy="80" r="61" opacity=".38"/>
      <circle cx="80" cy="80" r="54" opacity=".22" stroke-dasharray="2 4"/>
      <circle cx="80" cy="80" r="61" stroke-dasharray="44 147.64" stroke-width="2.5" class="turn"/>
      <circle cx="80" cy="80" r="76" stroke-dasharray="3 116.38" stroke-width="4"/></svg>"""


def crystal():
    # Isometric wireframe block with etched faces and a translucent core.
    lines = "".join(f"M{4+i*5} {26+i*2.75}v44 M{84-i*5} {26+i*2.75}v44 "
                    f"M4 {26+i*5.5}l40 22 40-22 M{4+i*5} {26-i*2.75}l40 22 "
                    f"M{84-i*5} {26-i*2.75}l-40 22 " for i in range(1, 8))
    return f"""<svg viewBox="0 0 88 96" class="crystal" aria-hidden="true" fill="currentColor" stroke="currentColor">
      <path d="M4 26 44 4l40 22v44L44 92 4 70z" fill-opacity=".08" stroke-width="1.6"/>
      <path d="M4 26 44 4l40 22-40 22z" fill-opacity=".35"/>
      <path d="M4 26 44 48v44L4 70z" fill-opacity=".17"/>
      <path d="{lines}" fill="none" opacity=".65" stroke-width=".7"/>
      <path d="m25 37 19-11 19 11v22L44 70 25 59z" fill-opacity=".27"/>
      <path d="m25 37 19 11 19-11-19-11z" fill-opacity=".75"/>
      <path d="M4 26 44 48l40-22M44 48v44" fill="none" stroke-width="1.6"/></svg>"""


def connector(index, height):
    waves = []
    for n in range(-7, 8):
        waves.append(f"M0 50 C25 {50+4*n} 29 {50-6*n} 50 50 S75 {50+5*n} 100 50")
    return f"""<div class="link" data-step="{index}">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" fill="none" stroke="currentColor">
        <path opacity=".18" stroke-width=".38" d="{' '.join(waves)}"/>
        <path stroke-width=".8" opacity=".8" d="M0 50h100"/>
        <path class="flow" stroke-width="2" stroke-dasharray="5 95" d="M0 50h100"/></svg>
      <button data-event="{index}" aria-label="Inspect event E{index}">E{index} {icon('arrow')}</button>
      <span>#{height:,}</span></div>"""


def diagram(result):
    query, ids = result["query"], result["claim"]["event_ids"]
    hops = [(i, e) for i, e in enumerate(result["events"], 1) if e["id"] in ids]
    addresses = [query["from"]] + [e["to"] for _, e in hops] if hops else [query["from"], query["to"]]
    pieces = []
    for j, address in enumerate(addresses):
        if j:
            if hops:
                idx, event = hops[j-1]
                pieces.append(connector(idx, event["order"][0]))
            else:
                label = "Unresolved" if result["claim"]["finding"] == "inconclusive" else "No match"
                pieces.append(f'<div class="broken">{label}</div>')
        middle = 0 < j < len(addresses) - 1
        label = "Source" if not j else "Intermediary" if middle else "Destination"
        glyph = ETH if middle else crystal()
        pieces.append(f"""<button class="node {label.lower()}" data-copy="{address}" title="Copy {address}">
         <span class="orb">{orbit()}{glyph}</span>
         <span class="node-address">{address[:7]}…{address[-5:]} {icon('copy')}</span>
         <span class="node-role">{label}</span></button>""")
    return "".join(pieces)
