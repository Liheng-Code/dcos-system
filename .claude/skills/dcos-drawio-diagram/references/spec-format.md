# Diagram spec format

A spec is one JSON file. `scripts/drawio_gen.py` turns it into a `.drawio.svg`.
Worked example: `assets/system-overview.spec.json` (the DCOS master System Overview).

## Top level

| Key | Required | Meaning |
|---|---|---|
| `theme` | no | `"dark"` (default, DCOS house style) or `"light"` (print). `--theme` on the command line overrides it. |
| `canvas` | yes | `{"width": 1600, "height": 1150, "margin": 40}`. All coordinates are absolute pixels on this canvas. |
| `title` | yes | Main heading, shown white on a solid title bar. |
| `subtitle` | no | Second line on the title bar: status, document ID, version, date. |
| `title_bar` | no | `{"x","y","width","height"}`. Default: full width inside the margins, y=12, height 64. |
| `diagram_name` | no | Page name inside draw.io. |
| `aria` | no | One sentence stating what the picture shows (accessibility label). |
| `nodes` | yes | List of boxes, see below. |
| `edges` | no | List of arrows, see below. |
| `legend` | no | `[{"color": "blue", "label": "Project & corporate"}, ...]`, drawn as a row of swatches. Add `"planned": true` to an item for a dashed swatch (e.g. `{"color": "layer", "planned": true, "label": "Planned, not built yet"}`). |
| `legend_y`, `note_y` | no | Defaults: `height - 82` and `height - 52`. |
| `note` | no | One italic footnote line, e.g. "Target architecture: R2 is not built yet." |

## Nodes

```json
{"id": "web", "role": "box", "color": "neutral", "x": 780, "y": 218, "w": 300, "h": 52,
 "title": "DCOS Web Application", "sub": ["Next.js · desktop · tablet · mobile"]}
```

| Key | Meaning |
|---|---|
| `id` | Unique; edges refer to it. |
| `role` | `layer`: wide grey band with a small caps title top-left (ACCESS, DATA…). `group`: tinted panel with a coloured centred title, holding related boxes. `box`: a filled component. `module`: a box inside a group (dark fill + the group's colour border). |
| `color` | `layer`, `neutral`, `blue`, `green`, `amber`, `purple`, `red`, `slate`, `teal`, `external` (dashed outline, for things outside DCOS). |
| `shape` | `box` (default) or `cylinder` (databases and storage). |
| `title` | Bold label, a few words. |
| `sub` | Optional list of muted lines (0-2), e.g. `["DNS · WAF · CDN"]`. |
| `planned` | `true` draws a dashed border (box, module, group or cylinder) and keeps the colour. Use it for parts of a target design that aren't built yet, so one diagram shows the target and the build status. Don't combine with `external`, which is also dashed. |

Draw order is automatic: layers, then groups, then boxes. So containers never hide their contents.

DCOS colour meaning (keep it consistent across diagrams):
blue = project & corporate modules, green = technical, amber = commercial, purple = reporting,
slate = shared platform services, teal = data and storage, external = third-party or platform outside DCOS,
red = risk, security boundary or "not allowed" (use sparingly).

## Edges

```json
{"from": "s_int", "to": "extsys", "from_pt": [976, 862], "to_pt": [1425, 966],
 "label": "API & events", "via": [[976, 907], [1425, 907]]}
```

- `from_pt` / `to_pt` are absolute points **on the border** of the source and target node. The generator converts
  them to draw.io connection points, so the arrow stays attached when someone moves a box in draw.io.
- `via` lists optional bend points. Keep to orthogonal (horizontal/vertical) segments, with at most two bends.
- `label` is required in practice. The generator warns on an empty label.
- `"planned": true` draws the arrow dashed: use it for flows into or between planned parts.
- An edge may start or end on a `layer` or `group` node. Use this to connect a whole group with one arrow
  instead of fanning out from every module.

## Layout recipe (top-to-bottom layered overview, 1600 px wide)

- Main column x 40-1240 (width 1200); optional side column x 1290-1560 for platform/external items.
- Layer bands are full main-column width, with **50 px gaps** between bands. The gap is where arrow labels sit.
- Boxes 52 px high (title + one sub line), 34 px for title-only modules, 56-64 px for cylinders.
- Rows of N equal boxes: `w = (1156 - (N-1)*20) / N`, `x_i = 62 + i*(w+20)`.
- Box title width ≈ 7.6 px per character + 16, so a 148 px box fits about 17 characters. Sub lines ≈ 5.9 px per character.
- Put a side-column box at the same y as the thing it connects to, so the arrow is one straight horizontal line.
