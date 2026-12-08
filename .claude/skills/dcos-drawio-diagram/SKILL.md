---
name: dcos-drawio-diagram
version: 1.0.0
description: Create or revise DCOS architecture and system diagrams as editable draw.io files (.drawio.svg) in the DCOS house style (dark theme, layered bands, colour-coded module groups, labelled arrows). Use this whenever the user wants a system overview, architecture, module map, integration, data-flow, deployment, security or workflow diagram for DCOS, wants to redraw or clean up one of the PNG diagrams in docs/00-System/00-26-DCOS-System-Design, mentions draw.io / diagrams.net / .drawio files, or asks to change the style, colours or readability of an existing DCOS diagram, even if they don't say "draw.io".
---

# DCOS draw.io diagrams

Produce diagrams that a manager can read in 30 seconds and that a developer can open and edit in draw.io.
The output is a single `.drawio.svg` file: it shows as an image everywhere (browser, Markdown preview,
GitHub) and opens as an editable diagram in the VS Code "Draw.io Integration" extension (`hediet.vscode-drawio`).

Don't hand-write the XML. Write a JSON spec and run the bundled generator. It writes the image and the
embedded draw.io model from the same coordinates, and it carries fixes for readability problems we already
hit (see "Why the generator does what it does").

## Workflow

1. **Pin down the brief.** Before drawing, get the audience (management overview or developer detail), the
   state to show (target design or as-built; label the target design as such) and the scope (one diagram, or which one).
   If the conversation already answers these, don't ask again.
2. **Gather content from the source, not memory.** Use the relevant docs in `docs/00-System/` (Master Document
   Register, architecture docs, existing PNGs in `00-26-DCOS-System-Design/<category>/_assets/`). For as-built questions, use the
   `dcos-architecture` skill. If a component in the diagram isn't in the code yet, put it in the footnote.
3. **Write the spec.** Start from `assets/system-overview.spec.json` (copy it, then edit) and follow
   `references/spec-format.md` for keys, colour meanings and the layout recipe. Keep specs next to the output as
   `<name>.spec.json` in a scratch folder, or in the docs folder if the owner wants them kept.
4. **Generate with a preview:**
   ```bash
   py -3 .claude/skills/dcos-drawio-diagram/scripts/drawio_gen.py SPEC.json "OUT.drawio.svg" --preview "<scratchpad>/preview.png"
   ```
   (`python3` on non-Windows.) Fix every `WARN` line: text that won't fit, overlapping boxes, arrow ends
   that aren't on a box border, unlabelled arrows.
5. **Look at the preview PNG yourself** (Read it) before reporting. Check that no arrows cross, that labels
   don't collide, that spacing is even, and that it's readable when zoomed to fit.
6. **Report** the file path as a clickable link. Tell the user to open it with *Open With… → Draw.io Editor*,
   and to close and reopen the tab after any regeneration.

## Style rules (and why)

- **One claim per diagram.** A system overview shows layers and the main flow, not every table or endpoint.
  Detail belongs in separate drill-down diagrams.
- **Label every arrow** with a verb or short phrase ("hosts", "read / write data", "calls"). An unlabelled
  arrow only says "related somehow".
- **Connect groups, not every member.** One arrow from the *Business modules* layer to *Shared services*
  beats eleven crossing arrows.
- **Colour carries meaning, consistently:** blue = project & corporate, green = technical, amber = commercial,
  purple = reporting, slate = shared platform, teal = data & storage, dashed external = outside DCOS,
  red only for risk or security boundaries. Add a legend whenever colours are used.
- **Align to a grid**, with 50 px gaps between bands for arrow labels, equal box widths in a row, and side-column
  boxes level with what they connect to so arrows run straight.
- **Short labels:** a title of a few words plus at most two muted sub-lines. Sentences go in the footnote.
- **Target vs built in one picture:** mark unbuilt boxes and arrows `"planned": true` (dashed), add a dashed
  "Planned, not built yet" legend item and say "Solid = built today, dashed = planned" in the footnote. Then don't use
  the dashed `external` colour for something that is built, or readers will take it as planned.
- **Dark theme by default** (the DCOS app is dark-first). Use `--theme light` when the user wants a printable or
  light version; the colour meanings stay the same.

## Why the generator does what it does

These rules came from real problems, so keep them if you modify the script:
- **Text colour is set inside each label** (`<font color>`), not only as the cell's `fontColor` style. In the
  draw.io editor with a dark editor theme, style-only colours rendered as grey-on-dark and were unreadable.
- **Write real double quotes inside label HTML** and let `quoteattr` escape them once. A pre-escaped `&quot;`
  becomes part of the colour value, and draw.io falls back to dark text.
- **The title sits on a solid bar.** Free-floating text cells were still re-coloured by the editor theme.
- **`grid="0"` plus a locked full-canvas background panel**, so the editor's grid doesn't cover a dark diagram.
- **Edges use source/target plus connection points**, so arrows stay attached when someone drags boxes in draw.io.

## Editing an existing diagram safely

Regenerating overwrites the whole file. Before regenerating a `.drawio.svg` that already exists, check whether
someone edited it by hand in draw.io: regenerate from its spec into a temp file and compare it with the existing
file. If they differ, don't overwrite. Tell the user, and either make the change by hand in the existing XML
or ask whether to discard their manual edits. Never delete or rename the existing PNG diagrams unless asked.
Leave the files uncommitted; the owner reviews and commits.

## Files

- `scripts/drawio_gen.py`: generator (spec → `.drawio.svg`, validation warnings, optional headless Edge/Chrome PNG preview).
- `references/spec-format.md`: spec keys, colour names, layout recipe with box-width maths.
- `assets/system-overview.spec.json`: worked example. It regenerates
  `docs/00-System/00-26-DCOS-System-Design/00-26-01-Overall-Architecture/00-26-01-01-DCOS-System-Overview.drawio.svg`.
  New diagrams go in the matching category folder of `docs/00-System/00-26-DCOS-System-Design/` with the next
  free item number, with the `.spec.json` beside the `.drawio.svg`; add a line to that folder's README.
