# DCOS Design System Rules

Version: 1.0 · Status: Draft for owner review · Updated: 2026-12-07

How every DCOS screen uses the DCOS Design System. This applies to people and
AI agents. Coding rules are in [00-06-DCOS-Coding-Convention.md](./00-06-DCOS-Coding-Convention.md).

## 1. Source of truth

The system is the claude.ai artifact **DCOS_Design_System**:
<https://claude.ai/artifact/Xe3FcsCF5ZgVmLjSR7Dftc>

Read these before designing or restyling a screen:

| File | What it gives you |
| --- | --- |
| `project/README.md` | Voice, visual foundations, iconography, light and dark themes |
| `project/tokens.json` | Every colour (light and dark), type style, spacing, radius, shadow |
| `project/components/<Component>/README.md` | Usage and props of each component you plan to use |
| `project/ui_kits/command-center/` | Reference screens for the web app |

If you cannot open them, stop and say so. Don't guess colours or styles.

The app copy of the system lives in:

| Path | Holds |
| --- | --- |
| `apps/web/app/globals.css` | Ramps, semantic tokens (light and dark) and the shadcn mapping, exposed as Tailwind classes |
| `apps/web/app/layout.tsx` | Fonts: IBM Plex Sans, IBM Plex Mono, Archivo |
| `apps/web/components/theme-provider.tsx` | Light and dark switch (`data-theme` on `<html>`, stored as `dcos-theme`) |
| `apps/web/components/ui/` | The system's components on shadcn/Base UI |

When the artifact changes, update `globals.css` from `tokens.json` first. Then
check `components/ui`.

## 2. Rules

1. **Use the system's components and tokens.** Don't invent colours, fonts,
   radii or shadows.
2. **Use semantic tokens so Light and Dark both work.** In DCOS, Dark is the
   default (owner decision 2026-12-07; the artifact's own default is Light).
   Each user can switch from the user menu. Every screen must work in both.
   Module code uses only these families:

   | Family | Tailwind classes | Use for |
   | --- | --- | --- |
   | `surface-*` | `bg-surface-page`, `bg-surface-card`, `bg-surface-sunken`, `bg-surface-hover`, `bg-surface-selected`, `bg-surface-info-soft`, `bg-surface-inverse` | Backgrounds |
   | `text-*` | `text-text-strong`, `text-text-body`, `text-text-muted`, `text-text-faint`, `text-text-link`, `text-text-accent`, `text-text-danger` | Text |
   | `line-*` | `border-line-hairline`, `border-line-strong`, `border-line-accent` | Borders and dividers |
   | `action-*` | `bg-action-primary`, `bg-action-secondary`, `bg-action-danger`, `bg-action-disabled-bg` | Interactive fills (normally via `Button`) |
   | `status-*` | `bg-status-atrisk-bg`, `text-status-atrisk-fg`, `bg-status-atrisk-dot` … | The six status states only |
   | `tone-*` | `bg-tone-info-bg text-tone-info-fg`, `tone-success`, `tone-warning`, `tone-danger`, `tone-accent`, `tone-neutral`, `tone-solid` | Badges and soft callouts |

   shadcn names (`bg-card`, `text-muted-foreground`, `border-border`,
   `bg-primary`) are mapped to these tokens and are fine to use.
3. **Follow the writing style.**
   - Sentence case everywhere.
   - Short labels: buttons 1–3 words, verb first.
   - Every number, ID, date, unit and delta is monospaced (`font-mono`).
   - Use a middle dot `·` to separate metadata.
   - No emoji and no exclamation marks.
4. **If something you need isn't in the system, say so before adding it.**
   Raise it with the owner, and add it to the artifact before the app uses it.

## 3. Which component to use

| Need | Use | Not |
| --- | --- | --- |
| Action | `Button` (`default` = signal orange, one per view; `outline`, `ghost`, `secondary`, `destructive`) | Coloured `className` overrides on buttons |
| Status of a record | `StatusPill` with `ontrack`, `atrisk`, `blocked`, `complete`, `draft`, `live` | A seventh state, or a Badge for status |
| Count, revision, qualifier | `Badge` (`neutral`, `accent`, `info`, `success`, `warning`, `danger`, `inverse`, plus `mono`) | Rounded-full coloured chips |
| Headline number | `MetricTile` or `KpiCard` | Custom gradient cards |
| Form fields | `Input`, `Textarea`, `Select`, `Label`, `nativeSelectClass` | Hand-styled inputs |
| Tables | `Table` (mono eyebrow heads, signal selection edge) | Zebra stripes, coloured headers |
| Overlays | `Dialog`, `AlertDialog`, `Popover`, `DropdownMenu`, `Tooltip`, `toast` (bottom-left) | Zoom/slide animations, blurred scrims |
| Eyebrow or overline | `.ds-eyebrow` | Ad-hoc uppercase text |

Trade colours (`bg-trade-concrete` … `bg-trade-sitework`) label categories:
schedule bars, cost components, legends. They never show status.

### Module home pages

Every module's main page uses one layout, from
`components/dashboard/module-home/`. The sections appear in this order, and a
module fills only the ones it has:

1. `ModuleHome` header: a neutral icon box, the title, one line of description
   and optional actions. For a sub-view, use `ModuleHomeHeader` with a back
   button in `below`.
2. `KpiRow` of `KPICard`s, at most five. A card links to its list when the
   number has one.
3. `AttentionList` ("Needs attention") beside `ActivityList` ("Recent
   activity", newest five).
4. `QuickLinks`: monochrome icon, label and an optional one-line description.
5. Module-specific sections, passed as `children` (e.g. QS "Cost position").

Attention tones are the same as the landing page's My work:

| Tone | Use for |
| --- | --- |
| `blocked` | Overdue items or over-budget amounts |
| `atrisk` | Items waiting on someone (approval, review, an expiry date) |
| `live` | Items in progress (e.g. deliveries in transit) |

Rows stay neutral; only the count chip is coloured. Do not hand-make count
cards, coloured icon squares or coloured alert rows. Converted so far:
Procurement and QS (pilot, 2026-12-07).

## 4. Don't

- Old Tailwind palettes (`slate-*`, `blue-*`, `emerald-*`, `amber-*` …) or hex
  values in `className`.
- Ramp classes (`graphite-*`, `signal-*`, `blueprint-*`) in module code. They
  don't change with the theme. Two exceptions: dark chrome that stays dark in
  both themes, and data marks in charts.
- Gradients, glass or blur panels, coloured shadows, and scale, translate or
  bounce on hover or press.
- Circles for status. Status is a square plus a word.

## 5. Approved local extensions

These are in `globals.css` but not in the artifact. The owner approved them
on 2026-12-07. Add them to the artifact the next time it is updated.

| Token | Light | Dark | Why |
| --- | --- | --- | --- |
| `status-*-line` (`border-status-atrisk-line` …) | the 20 step of each status ramp | status dot at 35% | 1px tinted edge on status callouts and chips |
| `--chart-1…5` follow the theme | blueprint-50, green-50, amber-50, red-50, trade-finishes | the status dots (blueprint-40, `#2fae73`, `#d69a16`, `#e5533d`) and trade-finishes | Chart series stay legible on dark cards. Values come from the system, only the grouping is new |

### Charts

- Series: `var(--chart-1)` to `var(--chart-5)`, or `var(--trade-*)` for trades.
- Gridlines: `var(--line-hairline)`. Axis lines: `var(--line-strong)`.
- Axis and legend text: `var(--text-muted)`.
- Recharts' default tooltip is themed in `globals.css`. A custom `contentStyle`
  uses `var(--surface-raised)`, `var(--line-hairline)` and `var(--shadow-3)`.
- Don't use hex values in charts. Exports (Excel, PDF) and canvas or 3D
  drawing can't read CSS variables, so they keep their own fixed colours.

## 6. Adoption status (2026-12-07)

| Area | Light | Dark |
| --- | --- | --- |
| Shared UI, report kit, app chrome | Done | Done |
| QS and Tenders | Done, charts included | Done |
| Project (projects, WBS, tasks, stakeholders, S-curve) | Done, charts included | Done |
| All other modules (HR, Planning, Procurement, Construction, Documents, Administration, Inventory, Design, Account, Settings, Reporting, the home dashboard, the public and mini-app pages) | Done 2026-12-07, charts included | Done |

The whole web app now has 0 old palette classes, 0 chart hex values and no
gradients. The one exception is the allowed photo protection gradient on the
landing panel.

Still to do by hand, screen by screen:

Status, category and copy passes ran 2026-12-07 with the owner's defaults:

| Status words | State |
|---|---|
| Submitted, under review, pending approval, awaiting | Live |
| Active, in progress, open | On track |
| Approved, paid, closed, certified, resolved, issued | Complete |
| Rejected, failed, disputed, overdue, expired | Blocked |
| Cancelled, withdrawn, void, archived, draft, not started | Draft |
| Due soon, on hold, suspended, partial, returned | At risk |

Categories (leave types, departments, document types, audit actions) are
neutral. Disciplines use `trade-*`. Severity scales, cost types, colour pickers
and chart palettes keep their colours. Static KPI strips were removed; strips
that change with a condition stay. Labels, titles, buttons and toasts are
sentence case; placeholders were left alone.

Still to do by hand:

- About 190 Title Case labels that the code also compares or looks up
  ("General Ledger", "Cost Dashboard", "View Employees"). Change the label and
  every comparison together.
- Status colours set inline rather than through a status map. (The blue
  procurement "awaiting approval" alert went with the module home layout.)
- Severity scales (low, medium, high, critical) have no state of their own.
  They keep their old hue mapping for now.

When you sweep new code:

1. Map old palettes to semantic tokens, not to ramps.
2. Remove the old `dark:` overrides.
3. Turn forced button colours back into `Button` variants.
4. Replace gradients with a single status marker.
5. Move chart hex values to the chart variables (§5).

## 7. Prompt for new UI work

Paste this when you ask an AI agent, or brief a person, to design or build a
screen:

```text
Use my design system "DCOS_Design_System":
https://claude.ai/artifact/Xe3FcsCF5ZgVmLjSR7Dftc
In this repo, follow docs/00-System/00-25-DCOS-Design-System-Rules.md.

Before designing, read project/README.md, project/tokens.json and the README
of each component you plan to use. If you can't open them, stop and tell me.
Don't guess the colours or styles.

Rules:
- Use the system's components (apps/web/components/ui) and tokens; don't
  invent new colours or fonts.
- Use semantic tokens (surface-*, text-*, line-*, action-*, status-*, tone-*)
  so Light and Dark both work. Dark is the DCOS default; check both.
- Follow the README's writing style: sentence case, short labels, monospaced
  numbers, no emoji.
- If something you need isn't in the system, tell me before adding it.

What I want: […]
Who uses it and where: […]
```
