#!/usr/bin/env python3
"""DCOS draw.io diagram generator.

Turns a JSON diagram spec into a `.drawio.svg` file: one file that is both
  * an SVG image (renders in browsers, Markdown preview, GitHub), and
  * an editable draw.io diagram (the mxGraph model is embedded in the SVG `content` attribute,
    which the VS Code "Draw.io Integration" extension and diagrams.net open directly).

Usage:
  py -3 drawio_gen.py SPEC.json OUT.drawio.svg [--theme dark|light] [--preview PREVIEW.png]

The spec format is documented in ../references/spec-format.md.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
from xml.sax.saxutils import escape, quoteattr

FONT = "Segoe UI, Helvetica, Arial, sans-serif"

# Colour name -> (fill, stroke). "module" boxes use the theme's BOX fill with the colour's stroke.
THEMES = {
    "dark": {
        "bg": "#0B1220", "text": "#E5E7EB", "muted": "#9CA3AF", "box": "#0F172A", "arrow": "#94A3B8",
        "title_fill": "#1E3A5F", "title_stroke": "#3B6EA8", "title_text": "#FFFFFF",
        "colors": {
            "layer": ("#172033", "#2E3B52"),
            "neutral": ("#1E293B", "#64748B"),
            "blue": ("#16233F", "#6B93E0"),
            "green": ("#12291F", "#4CB07A"),
            "amber": ("#2C2113", "#E0A24A"),
            "purple": ("#241A36", "#A983DB"),
            "red": ("#2E1616", "#E5736B"),
            "slate": ("#1E293B", "#8A99B0"),
            "teal": ("#0F2A33", "#45A9C9"),
            "external": ("#0F172A", "#64748B"),
        },
    },
    "light": {
        "bg": "#FFFFFF", "text": "#1F2937", "muted": "#4B5563", "box": "#FFFFFF", "arrow": "#4B5563",
        "title_fill": "#1E3A5F", "title_stroke": "#1E3A5F", "title_text": "#FFFFFF",
        "colors": {
            "layer": ("#F5F6F8", "#C9CED6"),
            "neutral": ("#FFFFFF", "#8A94A6"),
            "blue": ("#E8EEF9", "#3B63B5"),
            "green": ("#E6F4EA", "#2E7D4F"),
            "amber": ("#FDF1E3", "#B9701C"),
            "purple": ("#F1E9FA", "#7A4BB0"),
            "red": ("#FBEAEA", "#B4362C"),
            "slate": ("#EEF0F3", "#5B6573"),
            "teal": ("#E3F2F7", "#1F7A99"),
            "external": ("#FFFFFF", "#8A94A6"),
        },
    },
}

ROLES = ("layer", "group", "box", "module")


def fc(html, color):
    """Wrap label HTML in an explicit <font color>.

    The draw.io editor (especially with a dark editor theme) can override a cell's fontColor style,
    which made bold titles render grey-on-dark. A colour set inside the label HTML always wins.
    Use real double quotes here; quoteattr() escapes them once. Pre-escaping as &quot; breaks the colour.
    """
    return f'<font color="{color}">{html}</font>'


def load_spec(path):
    with open(path, encoding="utf-8") as f:
        spec = json.load(f)
    for n in spec["nodes"]:
        n.setdefault("role", "box")
        n.setdefault("color", "layer" if n["role"] == "layer" else "neutral")
        n.setdefault("shape", "box")
        n.setdefault("planned", False)
        sub = n.get("sub", [])
        n["sub"] = [sub] if isinstance(sub, str) else list(sub)
    for e in spec.get("edges", []):
        e.setdefault("label", "")
        e.setdefault("via", [])
        e.setdefault("planned", False)
    return spec


def validate(spec, theme):
    """Return a list of warnings. Errors (bad ids/colours) raise."""
    warn = []
    ids = [n["id"] for n in spec["nodes"]]
    dup = {i for i in ids if ids.count(i) > 1}
    if dup:
        raise SystemExit(f"duplicate node ids: {sorted(dup)}")
    by_id = {n["id"]: n for n in spec["nodes"]}
    for n in spec["nodes"]:
        if n["role"] not in ROLES:
            raise SystemExit(f"node {n['id']}: role must be one of {ROLES}")
        if n["color"] not in theme["colors"]:
            raise SystemExit(f"node {n['id']}: unknown color {n['color']!r}; use one of {sorted(theme['colors'])}")
        if n["role"] in ("box", "module"):
            est = 7.6 * len(n["title"]) + 16
            if est > n["w"]:
                warn.append(f"{n['id']}: title '{n['title']}' (~{est:.0f}px) may not fit width {n['w']}")
            for s in n["sub"]:
                if 5.9 * len(s) + 12 > n["w"]:
                    warn.append(f"{n['id']}: sub-line '{s}' may not fit width {n['w']}")
            lines = 1 + len(n["sub"])
            if 17 + 15 * (lines - 1) + 8 > n["h"]:
                warn.append(f"{n['id']}: {lines} text lines may not fit height {n['h']}")
    boxes = [n for n in spec["nodes"] if n["role"] in ("box", "module")]
    for i, a in enumerate(boxes):
        for b in boxes[i + 1:]:
            if a["x"] < b["x"] + b["w"] and b["x"] < a["x"] + a["w"] and a["y"] < b["y"] + b["h"] and b["y"] < a["y"] + a["h"]:
                warn.append(f"boxes overlap: {a['id']} / {b['id']}")
    for e in spec.get("edges", []):
        for end, pt in (("from", e["from_pt"]), ("to", e["to_pt"])):
            nid = e[end]
            if nid not in by_id:
                raise SystemExit(f"edge {e['from']}->{e['to']}: unknown node {nid!r}")
            n = by_id[nid]
            x, y = pt
            on_edge = (abs(x - n["x"]) < 1 or abs(x - n["x"] - n["w"]) < 1 or abs(y - n["y"]) < 1 or abs(y - n["y"] - n["h"]) < 1)
            inside = n["x"] - 1 <= x <= n["x"] + n["w"] + 1 and n["y"] - 1 <= y <= n["y"] + n["h"] + 1
            if not (inside and on_edge):
                warn.append(f"edge {e['from']}->{e['to']}: {end}_pt {pt} is not on the border of {nid}")
        if not e["label"]:
            warn.append(f"edge {e['from']}->{e['to']}: no label (label every arrow)")
    H = spec["canvas"]["height"]
    if spec.get("legend"):
        ly = spec.get("legend_y", H - 82)
        for n in spec["nodes"]:
            if n["y"] + n["h"] > ly - 10:
                warn.append(f"{n['id']}: bottom edge {n['y'] + n['h']} runs into the legend at y={ly}; move it up or set legend_y / canvas height")
    return warn


def build(spec, theme_name):
    T = THEMES[theme_name]
    C = T["colors"]
    W, H = spec["canvas"]["width"], spec["canvas"]["height"]
    M = spec["canvas"].get("margin", 40)
    TB = spec.get("title_bar", {})
    tbx, tby = TB.get("x", M), TB.get("y", 12)
    tbw, tbh = TB.get("width", W - 2 * M), TB.get("height", 64)
    nodes, edges = spec["nodes"], spec.get("edges", [])
    by_id = {n["id"]: n for n in nodes}

    def fill_stroke(n):
        fill, stroke = C[n["color"]]
        if n["role"] == "module":
            fill = T["box"]
        return fill, stroke

    # ---------- draw.io model ----------
    def label(n):
        if n["role"] == "layer":
            return fc(escape(n["title"]), T["muted"])
        if n["role"] == "group":
            return fc(escape(n["title"]), C[n["color"]][1])
        parts = [f"<b>{fc(escape(n['title']), T['text'])}</b>"]
        parts += [f'<font style="font-size:11px" color="{T["muted"]}">{escape(s)}</font>' for s in n["sub"]]
        return "<br>".join(parts)

    def dashed_node(n):
        # dashed border = outside DCOS ("external") or not built yet ("planned": true)
        return n["color"] == "external" or n["planned"]

    def style(n):
        fill, stroke = fill_stroke(n)
        dashed = "dashed=1;" if dashed_node(n) else ""
        if n["role"] == "layer":
            return (f"rounded=1;arcSize=2;whiteSpace=wrap;html=1;fillColor={fill};strokeColor={stroke};"
                    f"verticalAlign=top;align=left;spacingLeft=12;spacingTop=4;fontStyle=1;fontSize=12;fontColor={T['muted']};")
        if n["role"] == "group":
            return (f"rounded=1;arcSize=4;whiteSpace=wrap;html=1;fillColor={fill};strokeColor={stroke};{dashed}"
                    f"verticalAlign=top;align=center;spacingTop=4;fontStyle=1;fontSize=13;fontColor={stroke};")
        if n["shape"] == "cylinder":
            return (f"shape=cylinder3;boundedLbl=1;backgroundOutline=1;size=8;whiteSpace=wrap;html=1;"
                    f"fillColor={fill};strokeColor={stroke};{dashed}fontSize=13;fontColor={T['text']};")
        return (f"rounded=1;arcSize=12;whiteSpace=wrap;html=1;fillColor={fill};strokeColor={stroke};"
                f"{dashed}fontSize=13;fontColor={T['text']};")

    def frac(n, p):
        return round((p[0] - n["x"]) / n["w"], 4), round((p[1] - n["y"]) / n["h"], 4)

    cells = ['<mxCell id="0"/>', '<mxCell id="1" parent="0"/>',
             # locked full-canvas background panel: keeps the diagram's background whatever the editor theme
             f'<mxCell id="bg" value="" style="rounded=0;html=1;fillColor={T["bg"]};strokeColor=none;locked=1;" vertex="1" parent="1">'
             f'<mxGeometry x="0" y="0" width="{W}" height="{H}" as="geometry"/></mxCell>']
    title_html = f'<b>{fc(escape(spec["title"]), T["title_text"])}</b>'
    if spec.get("subtitle"):
        title_html += f'<br><font style="font-size:13px" color="{T["title_text"]}">{escape(spec["subtitle"])}</font>'
    # title sits on a solid bar: free-floating text cells can be re-coloured by the editor theme
    cells.append(f'<mxCell id="title" value={quoteattr(title_html)} style="rounded=1;arcSize=10;whiteSpace=wrap;html=1;'
                 f'fillColor={T["title_fill"]};strokeColor={T["title_stroke"]};align=left;verticalAlign=middle;spacingLeft=16;'
                 f'fontSize=22;fontColor={T["title_text"]};" vertex="1" parent="1">'
                 f'<mxGeometry x="{tbx}" y="{tby}" width="{tbw}" height="{tbh}" as="geometry"/></mxCell>')
    # layers first, then groups, then boxes so z-order is back-to-front
    order = {"layer": 0, "group": 1, "box": 2, "module": 2}
    for n in sorted(nodes, key=lambda n: order[n["role"]]):
        cells.append(f'<mxCell id="{n["id"]}" value={quoteattr(label(n))} style="{style(n)}" vertex="1" parent="1">'
                     f'<mxGeometry x="{n["x"]}" y="{n["y"]}" width="{n["w"]}" height="{n["h"]}" as="geometry"/></mxCell>')
    for i, e in enumerate(edges):
        s, t = by_id[e["from"]], by_id[e["to"]]
        ex, ey = frac(s, e["from_pt"])
        nx, ny = frac(t, e["to_pt"])
        st = (f"edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;endArrow=block;endFill=1;strokeColor={T['arrow']};strokeWidth=1.5;{'dashed=1;' if e['planned'] else ''}"
              f"fontSize=11;fontColor={T['muted']};labelBackgroundColor={T['bg']};"
              f"exitX={ex};exitY={ey};exitDx=0;exitDy=0;entryX={nx};entryY={ny};entryDx=0;entryDy=0;")
        pts = ""
        if e["via"]:
            pts = '<Array as="points">' + "".join(f'<mxPoint x="{x}" y="{y}"/>' for x, y in e["via"]) + "</Array>"
        cells.append(f'<mxCell id="e{i}" value={quoteattr(fc(escape(e["label"]), T["muted"]))} style="{st}" edge="1" parent="1" '
                     f'source="{e["from"]}" target="{e["to"]}"><mxGeometry relative="1" as="geometry">{pts}</mxGeometry></mxCell>')

    legend = spec.get("legend", [])
    LY = spec.get("legend_y", H - 82)
    legend_pos, lx = [], M
    for i, item in enumerate(legend):
        fill, stroke = C[item["color"]]
        dashed = "dashed=1;" if item["color"] == "external" or item.get("planned") else ""
        cells.append(f'<mxCell id="lg{i}" value="" style="rounded=1;arcSize=20;html=1;fillColor={fill};strokeColor={stroke};{dashed}" '
                     f'vertex="1" parent="1"><mxGeometry x="{lx}" y="{LY}" width="22" height="14" as="geometry"/></mxCell>')
        tw = 6.6 * len(item["label"]) + 6
        cells.append(f'<mxCell id="lgt{i}" value={quoteattr(fc(escape(item["label"]), T["muted"]))} '
                     f'style="text;html=1;align=left;verticalAlign=middle;fontSize=12;fontColor={T["muted"]};" vertex="1" parent="1">'
                     f'<mxGeometry x="{lx + 28}" y="{LY - 3}" width="{tw}" height="20" as="geometry"/></mxCell>')
        legend_pos.append((item, lx))
        lx += 28 + tw + 18
    note = spec.get("note", "")
    NY = spec.get("note_y", H - 52)
    if note:
        cells.append(f'<mxCell id="note" value={quoteattr(fc(escape(note), T["muted"]))} '
                     f'style="text;html=1;align=left;verticalAlign=middle;fontSize=12;fontColor={T["muted"]};fontStyle=2;" vertex="1" parent="1">'
                     f'<mxGeometry x="{M}" y="{NY}" width="{W - 2 * M}" height="24" as="geometry"/></mxCell>')

    # grid="0": the editor grid made dark diagrams unreadable
    model = (f'<mxGraphModel dx="{W}" dy="{H}" grid="0" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" '
             f'fold="1" page="1" pageScale="1" pageWidth="{W}" pageHeight="{H}" background="{T["bg"]}" math="0" shadow="0">'
             f'<root>{"".join(cells)}</root></mxGraphModel>')
    diagram_name = escape(spec.get("diagram_name", "Diagram"))
    mxfile = f'<mxfile host="Electron" type="device"><diagram id="dcos-diagram" name="{diagram_name}">{model}</diagram></mxfile>'

    # ---------- SVG image (same coordinates) ----------
    svg = []
    A = svg.append

    def text(x, y, s, size=13, weight="normal", color=None, anchor="middle", style_="normal"):
        A(f'<text x="{x}" y="{y}" font-family="{FONT}" font-size="{size}" font-weight="{weight}" font-style="{style_}" '
          f'fill="{color or T["text"]}" text-anchor="{anchor}">{escape(s)}</text>')

    A(f'<rect x="0" y="0" width="{W}" height="{H}" fill="{T["bg"]}"/>')
    A(f'<rect x="{tbx}" y="{tby}" width="{tbw}" height="{tbh}" rx="8" fill="{T["title_fill"]}" stroke="{T["title_stroke"]}" stroke-width="1.2"/>')
    if spec.get("subtitle"):
        text(tbx + 16, tby + 29, spec["title"], 22, "bold", T["title_text"], "start")
        text(tbx + 16, tby + 51, spec["subtitle"], 13, color=T["title_text"], anchor="start")
    else:
        text(tbx + 16, tby + tbh / 2 + 8, spec["title"], 22, "bold", T["title_text"], "start")

    for n in sorted(nodes, key=lambda n: order[n["role"]]):
        fill, stroke = fill_stroke(n)
        x, y, w, h = n["x"], n["y"], n["w"], n["h"]
        if n["role"] == "layer":
            A(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="6" fill="{fill}" stroke="{stroke}"/>')
            text(x + 12, y + 18, n["title"], 12, "bold", T["muted"], "start")
            continue
        dash = ' stroke-dasharray="5 3"' if dashed_node(n) else ""
        if n["role"] == "group":
            A(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="6" fill="{fill}" stroke="{stroke}"{dash}/>')
            text(x + w / 2, y + 20, n["title"], 13, "bold", stroke)
            continue
        if n["shape"] == "cylinder":
            r = 8
            A(f'<path d="M{x},{y + r} A{w / 2},{r} 0 0 1 {x + w},{y + r} L{x + w},{y + h - r} A{w / 2},{r} 0 0 1 {x},{y + h - r} Z" '
              f'fill="{fill}" stroke="{stroke}" stroke-width="1.2"{dash}/>')
            A(f'<path d="M{x},{y + r} A{w / 2},{r} 0 0 0 {x + w},{y + r}" fill="none" stroke="{stroke}" stroke-width="1.2"{dash}/>')
            top, inner = y + 2 * r, h - 3 * r
        else:
            A(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="8" fill="{fill}" stroke="{stroke}" stroke-width="1.2"{dash}/>')
            top, inner = y, h
        lines = [(n["title"], 13, "bold", T["text"], 17)] + [(s, 11, "normal", T["muted"], 15) for s in n["sub"]]
        cy = top + (inner - sum(l[4] for l in lines)) / 2
        for s, size, wt, col, dh in lines:
            cy += dh
            text(x + w / 2, cy - 4, s, size, wt, col)

    A(f'<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">'
      f'<path d="M0,0 L10,5 L0,10 z" fill="{T["arrow"]}"/></marker></defs>')
    for e in edges:
        pts = [tuple(e["from_pt"])] + [tuple(p) for p in e["via"]] + [tuple(e["to_pt"])]
        A(f'<polyline points="{" ".join(f"{x},{y}" for x, y in pts)}" fill="none" stroke="{T["arrow"]}" stroke-width="1.5"{' stroke-dasharray="6 4"' if e["planned"] else ""} marker-end="url(#arr)"/>')
        if e["label"]:
            segs = list(zip(pts, pts[1:]))
            (ax, ay), (bx, by) = max(segs, key=lambda s: abs(s[0][0] - s[1][0]) + abs(s[0][1] - s[1][1]))
            mx, my = (ax + bx) / 2, (ay + by) / 2
            tw = 6.2 * len(e["label"]) + 8
            A(f'<rect x="{mx - tw / 2}" y="{my - 9}" width="{tw}" height="16" fill="{T["bg"]}"/>')
            text(mx, my + 3, e["label"], 11, color=T["muted"])

    for item, x in legend_pos:
        fill, stroke = C[item["color"]]
        dash = ' stroke-dasharray="4 2"' if item["color"] == "external" or item.get("planned") else ""
        A(f'<rect x="{x}" y="{LY}" width="22" height="14" rx="3" fill="{fill}" stroke="{stroke}"{dash}/>')
        text(x + 28, LY + 11, item["label"], 12, color=T["muted"], anchor="start")
    if note:
        text(M, NY + 16, note, 12, color=T["muted"], anchor="start", style_="italic")

    aria = spec.get("aria", spec["title"])
    return (f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" '
            f'width="{W}px" height="{H}px" viewBox="0 0 {W} {H}" role="img" aria-label={quoteattr(aria)} '
            f'content={quoteattr(mxfile)}>' + "".join(svg) + "</svg>")


def find_browser():
    for p in (r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
              r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
              r"C:\Program Files\Google\Chrome\Application\chrome.exe"):
        if os.path.exists(p):
            return p
    for name in ("msedge", "google-chrome", "chromium", "chrome"):
        if shutil.which(name):
            return shutil.which(name)
    return None


def preview(svg_path, png_path, w, h):
    browser = find_browser()
    if not browser:
        print("preview skipped: no Edge/Chrome found")
        return
    url = "file:///" + os.path.abspath(svg_path).replace("\\", "/").replace(" ", "%20")
    # "--headless=new" plus a throwaway profile: the old headless mode stopped writing screenshots
    # when a normal Edge window was open on the same profile (2026-12-09).
    import tempfile
    profile = tempfile.mkdtemp(prefix="drawio-preview-")
    png_abs = os.path.abspath(png_path)
    if os.path.exists(png_abs):
        os.remove(png_abs)
    subprocess.run([browser, "--headless=new", "--disable-gpu", f"--user-data-dir={profile}",
                    f"--screenshot={png_abs}", f"--window-size={w},{h}", url],
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=60)
    # Edge's launcher can exit before its child process writes the screenshot: wait for it.
    import time
    for _ in range(40):
        if os.path.exists(png_abs) and os.path.getsize(png_abs) > 0:
            break
        time.sleep(0.5)
    if os.path.exists(png_abs):
        print("preview:", png_abs)
    else:
        print("WARN preview failed: browser wrote no screenshot")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("spec")
    ap.add_argument("out")
    ap.add_argument("--theme", choices=sorted(THEMES), default=None, help="overrides spec 'theme' (default dark)")
    ap.add_argument("--preview", help="also render a PNG screenshot of the SVG with headless Edge/Chrome")
    args = ap.parse_args()

    spec = load_spec(args.spec)
    theme = args.theme or spec.get("theme", "dark")
    for w in validate(spec, THEMES[theme]):
        print("WARN", w)
    out = build(spec, theme)

    # self-check: both the SVG and the embedded draw.io model must parse
    import xml.etree.ElementTree as ET
    root = ET.fromstring(out)
    model = ET.fromstring(root.get("content"))
    ncells = len(model.findall(".//mxCell"))

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        f.write(out)
    print(f"wrote {args.out} ({len(out)} bytes, {ncells} draw.io cells, theme={theme})")
    if args.preview:
        preview(args.out, args.preview, spec["canvas"]["width"], spec["canvas"]["height"])


if __name__ == "__main__":
    sys.exit(main())
