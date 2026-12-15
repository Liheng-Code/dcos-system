# Project / Dashboard — All-Projects (Portfolio) View: Review and Plan

- Status: R0.3, 2026-12-14. Phases 1 to 5 released (PR #15). Section 7 adds charts in place of cards; phases C1 to C5 built locally (not committed), ready for owner review.
- Audience: owner, then whoever builds it.
- Route: `/dashboard` with no project selected (the "All Projects" switcher state).

## 1. What is there today

| Item | Finding |
|---|---|
| Page | `app/dashboard/page.tsx`: 3 tabs (Executive, Cost, Progress). Cost and Progress need a project and show "Select a project" otherwise. |
| All-projects state | A dashed hint box, six count tiles, then the Admin widget ("Account security"). |
| Tiles | Tender projects, Awarded projects, Tasks, Documents, HSE incidents, Pending procurement. Counts only, no value, no trend, no status. |
| Data | `getPortfolioKpis()` in `lib/control-room-service.ts` downloads every row of `wbs_tasks` and `documents` just to count them. It will slow down as data grows. |
| Status | Tiles split on `project_type` (tender / awarded). `project_status` (draft, pending_approval, active, on_hold, completed, archived) and `tender_stage` (opportunity … awarded, unsuccessful, closed) are not shown. |
| Already built, not used here | `getProjectCostAnalytics()` (BAC, PV, EV, AC, delayed tasks per project), `PortfolioBand`, `HealthGrid`, `NeedsAttention`, `ActionInbox`, `KPICard`, `ChartCard`. |

Problems for the stated goal ("high-level company summary of all statuses, projects being added, company process"):
1. It answers "how many things exist", not "is the company healthy" or "what needs a decision".
2. The first screen is mostly empty space plus an admin security panel that is not a project concern.
3. No view of the project process (pipeline → award → delivery → close), and no recent additions.
4. No money anywhere on the all-projects view.

## 2. Recommended design

Principle: one screen, read top to bottom in 30 seconds. Summary first, then where it is stuck, then who. Every number links to the filtered list behind it. No phase-based hiding of modules (standing rule).

```
┌ Project dashboard                       [Period ▾] [Type ▾] [Manager ▾] [Client ▾]  [Export] ┐
│ Executive · Cost · Progress   (tabs stay; Cost/Progress without a project show the portfolio  │
│                                version instead of "Select a project")                        │
├────────────────────────────────────────────────────────────────────────────────────────────┤
│ A  KPI strip (6)                                                                           │
│ Active projects | Contract value | Avg progress | At-risk projects | Pending approvals | Open HSE │
│   12  (+2 mo)   |  $48.2M        |  54% (vs plan 58%) |  3 red · 4 amber |  17  | 2        │
├──────────────────────────────────────┬─────────────────────────────────────────────────────┤
│ B  Company process (lifecycle bar)   │ C  Status mix                                        │
│ Opportunity→Tendering→Submitted→     │ donut: draft / pending approval / active / on hold / │
│ Awarded→Mobilising→Active→Complete→  │ completed / archived, centre = total                 │
│ Closed, count + value per stage,     │                                                      │
│ conversion % between stages          │                                                      │
├──────────────────────────────────────┴─────────────────────────────────────────────────────┤
│ D  Portfolio health table (one row per project, sortable, RAG chips)                        │
│ Code · Name · Stage/Status · PM · Progress bar · Schedule SPI · Cost CPI · Delayed tasks ·  │
│ Open HSE · Pending approvals · Contract value · Health (R/A/G)        → click = Control room │
├──────────────────────────────────────┬─────────────────────────────────────────────────────┤
│ E  Needs attention (cross-project)   │ F  Money                                             │
│ overdue tasks, approvals waiting     │ Contract value vs certified vs paid vs actual cost;  │
│ > N days, open NCR/HSE, expiring     │ 6-month cash-in / cash-out bars                      │
│ docs. Each row: item, project, age,  │                                                      │
│ owner, [Open]                        │                                                      │
├──────────────────────────────────────┴─────────────────────────────────────────────────────┤
│ G  Recently added / changed projects (last 10: created, status moved, awarded)  [+ Add project] │
└────────────────────────────────────────────────────────────────────────────────────────────┘
```

Decisions behind it:
- **Health is a rule, not an opinion.** RAG per project from numbers we already have: schedule (SPI or delayed-task share), cost (CPI from EVM), HSE (open incidents), approvals (oldest pending age). Show the rule in a tooltip. Thresholds are Settings values, not code.
- **Two lifecycles, one bar.** Tender stages for pre-contract and `project_status` for delivery are shown as one left-to-right process so the owner sees the whole company flow. Conversion % tells how the pipeline performs (submitted → awarded).
- **Money in the strip and in F**, using contract value (projects), certified and paid (QS claims), cost (EVM AC). Mixed currencies: group by currency or convert at a Settings rate; recommend one reporting currency with a per-project currency shown in the table.
- **Account security leaves this page.** Move it to Administration (it is already self-gated); keep at most a one-line badge for admins.
- **Dark default, semantic tokens only** (design system doc 00-25). Status colours from the existing status tokens; RAG always carries an icon or text, never colour alone.
- **Empty and loading states** per block (skeletons exist); a block that fails shows its own error, not a blank page.
- **Role-aware**: the numbers come through RLS, so a user sees only projects they can access. Finance blocks (F) show only with a finance or QS permission. No new permission model needed.
- **Mobile**: KPI strip 2 columns, B and C stack, D becomes cards.

## 3. Data plan

Replace the client-side row downloads with one read-only RPC (security invoker so RLS applies):

`portfolio_summary(p_from date, p_to date, p_type text, p_manager uuid, p_client uuid) returns jsonb`

| Block | Source |
|---|---|
| A, C | `projects` (status, type, contract_value, progress_percentage), counts and sums |
| B | `project_precontract_details.tender_stage` + `projects.project_status`, value from tender bid summary / contract_value |
| D | `projects` + `wbs_tasks` (delay_status) + `hse_incidents` + pending approvals + `getProjectCostAnalytics` for SPI/CPI |
| E | `wbs_tasks` overdue, `procurement_prs/pos` pending, `qs_progress_claims` and VO pending, `hse_incidents` open, documents |
| F | `qs_progress_claims` (certified, paid), cost records, project S-curve meta |
| G | `projects.created_at`, status history if present (audit log otherwise) |

Migration is additive (a function only, no table change). Verify counts against the old tiles before switching.
To check before building: whether a status-change history exists for G; whether projects carry a currency mix; SPI/CPI cost for many projects (the S-curve RPC is per project, so D may need a cached or batched summary).

## 4. Phases (local only, owner commits)

| Phase | Work | Result |
|---|---|---|
| P1 | RPC `portfolio_summary` (blocks A, B, C, G) + DB test, new `PortfolioDashboard` component, wire into the all-projects state, move Account security | Owner sees status mix, pipeline, recent projects |
| P2 | Block D health table + RAG rule + Settings thresholds | One row per project with health |
| P3 | Block E needs-attention feed, reuse `NeedsAttention` | Cross-project actions |
| P4 | Block F money + Cost and Progress tabs show portfolio versions | Company financial summary |
| P5 | Filters in URL, export, polish, perf check (`/perf-check`) | Ready to release |

Each phase is shippable alone. P1 is the smallest slice that answers "projects, status, process".

## 5. Questions for the owner

1. Reporting currency: USD for all, or group by currency?
2. Health thresholds: use proposed defaults (SPI/CPI below 0.95 amber, below 0.85 red) or your own?
3. Who sees the Money block: all Admin, or only finance and QS roles?
4. Should the tender pipeline show value (bid price) per stage, or counts only?
5. OK to move Account security to Administration?

## 6. As built (local, 2026-12-09)

| Phase | Built | Where |
|---|---|---|
| P1 | KPI strip, company process bar, delivery status, recently added | `portfolio_summary`, `portfolio-dashboard.tsx` |
| P2 | Health table, rules dialog (admins edit), thresholds in `portfolio_health_settings` | `portfolio_health`, `portfolio-health.ts`, `portfolio-health-table.tsx` |
| P3 | Needs-attention feed (approvals past the amber limit, open HSE, overdue tasks) | `portfolio_attention`, `portfolio-attention.tsx` |
| P4 | Money card per currency, Cost and Progress tabs for all projects | `portfolio_money`, `portfolio-money.tsx`, `portfolio-views.tsx` |
| P5 | Filters in the URL (type, manager), CSV export, shared summary request | `portfolio-filter-bar.tsx`, `portfolio-filters.ts`, `portfolio-export.ts` |

Migrations (additive, functions plus one settings table): 20261209180000 to 20261209210000. DB tests: `portfolio_summary`, `portfolio_health`, `portfolio_attention`, `portfolio_money` in `supabase/tests/`.

Defaults used where the owner had not answered section 5:
1. Currency: per currency, never converted or added.
2. Health limits: SPI and CPI amber below 0.95 and critical below 0.85; delayed tasks 10 and 25 percent; oldest approval 7 and 14 days; open HSE 1 and 3. Editable in the Rules dialog.
3. Money: only for people who can view QS claims, enforced in the database.
4. Pipeline shows bid value where a bid price exists.
5. Account security moved off the dashboard (the Security page keeps it).

Not built: period and client filters, documents in the attention feed (no clear "overdue" rule), batching the S-curve calls (one per project; fine for a few projects, batch at dozens).

Performance (local probe, All Projects, 5 delivery projects): 34 requests in 6 rounds, 0 server navigations, inside the 4 to 7 round baseline. The S-curve is the main cost (one call per project).

## 7. Charts instead of cards (R0.3, 2026-12-14)

Owner request: the All Projects view reads as a wall of cards and tables. Turn it into charts so a manager sees the state of the company at a glance. No new data or migrations: every chart uses `portfolio_summary`, `portfolio_health` (plus the S-curve) or `portfolio_money`, already loaded by the page. Recharts 3 is already in the app.

### 7.1 Review of the current blocks

| Block | Shown as | What a manager cannot see |
|---|---|---|
| KPI strip | 6 number tiles | Nothing; headline numbers read fastest as numbers. Keep. |
| Company process | 13 count cards | Where the funnel narrows; how tender value spreads over the stages |
| Health table | One row per project | Which projects are late, over budget or both, without reading each row |
| Needs attention | Text list | Which project carries most of the issues |
| Delivery status | Thin bars | Close to a chart already |
| Money | Tiles plus a cash bar chart | Already half a chart |
| Cost and Progress tabs | Tables only | Planned against earned, budget against forecast |

### 7.2 Charts

1. **Project health map.** Scatter chart, one dot per delivery project: schedule index (SPI) across, cost index (CPI) up. The amber limits from the Rules dialog split the plot into on track, behind schedule, over budget, and late and over budget. Dot colour and shape follow the overall health (circle on track, triangle at risk, diamond critical). The tooltip shows the numbers and the reasons. Click opens the project. Projects with no SPI or CPI yet are listed beside the map.
2. **Health mix.** A donut with the critical, at-risk and on-track counts and the total in the centre.
3. **Company process.** The cards become a tender-stage bar chart (count, bid value in the tooltip, win rate) and one stacked delivery bar (pending approval, active, on hold, completed). Click a bar to open the filtered list.
4. **Delivery status.** A donut with the total in the centre.
5. **Progress tab.** One bar per project for earned %, with a marker at planned %, slowest first. The table moves below the chart.
6. **Cost tab.** Budget (BAC) against forecast (EAC) per project, coloured by CPI, per currency. The table moves below.
7. **Needs attention by project.** A stacked bar per project (overdue tasks, late approvals, open HSE). Click filters the list.
8. **Unchanged:** KPI strip, Money card, Recently added (a list of names).

Rules: every mark links where its card or row links today. Red, amber and green always carry a shape, icon or word, never colour alone. Charts use the design-system tokens, so the dark and light themes both work. Each chart has its own loading, empty and error state. On a phone the charts stack, and the health table stays the readable alternative to the map.

```
[ KPI strip: 6 numbers                                               ]
[ Health map (scatter)                ][ Health mix donut            ]
[ Health table (kept, under the charts)                              ]
[ Company process: tender bar  |  delivery stacked bar               ]
[ Needs attention by project   ][ Delivery status donut              ]
[ Money (existing)                                                   ]
[ Recently added                                                     ]
```

### 7.3 Phases (local only, owner commits)

| Phase | Work | Result |
|---|---|---|
| C1 | Health map and health mix; the page loads health data once, shared by map, donut and table | "Which projects are in trouble" in 5 seconds |
| C2 | Company process bars and delivery status donut, replacing the cards | Company flow at a glance |
| C3 | Progress and Cost tab charts above their tables | Planned vs earned, budget vs forecast |
| C4 | Needs attention by project chart | Where to act first |
| C5 | Chart/Table toggle per block if wanted, mobile pass, `/perf-check` | Ready to release |

### 7.4 Defaults used (owner may change)

1. Health table: kept open under the charts. A collapse toggle can come in C5.
2. Projects with no SPI or CPI: listed beside the map as "Not on the map", with their health chip.
3. Dot size: the same for every project. Contract values are in several currencies, so sizing by value would compare unlike amounts.

### 7.5 As built: C1 (local, 2026-12-14)

| Item | Where |
|---|---|
| Health map and health mix | `components/dashboard/portfolio-health-map.tsx` |
| One shared health load (`usePortfolioHealth`); the table now takes data as props | `components/dashboard/portfolio-health-table.tsx`, `portfolio-dashboard.tsx` |

Checks: type check and lint clean. Rendered in a local browser (dark theme). The local projects have no SPI and CPI yet, so the map shows its empty state and all five in "Not on the map". The plotted state was checked by feeding test S-curve figures into the browser only (no database change). Request count is unchanged: the map and donut reuse the table's load, with no extra S-curve calls.

### 7.6 As built: C2 (local, 2026-12-14)

| Item | Where |
|---|---|
| Company process: tender-stage bar chart (count, bid value in the tooltip, win rate) and a delivery stacked bar with a labelled legend | `components/dashboard/portfolio-process-charts.tsx` (`CompanyProcessChart`) |
| Delivery status donut with total and shares | same file (`DeliveryStatusDonut`) |
| Old card markup and step builder removed from the page | `components/dashboard/portfolio-dashboard.tsx` |

Chart colours for delivery status differ from the status pills used in lists. The pill colour for Active ("live" orange) and On hold (red) are almost the same in a chart (normal-vision ΔE 3.6, the floor is 15). So in charts only: Pending approval amber, Active blue, On hold red, Completed green, Archived grey. Chart legends use a square swatch plus the word, not the pill, so the legend always matches the chart. Green and red stay distinguishable for colour-blind readers through the word labels, counts and the 2 px gaps between segments.

Bars and segments are links to the same filtered lists as the old cards. The tender bars also have a hidden link list, so keyboard and screen-reader users reach the same lists.

Checks: type check and lint clean; rendered on local data in a browser (dark theme), no console errors.

### 7.7 As built: C3 (local, 2026-12-14)

| Item | Where |
|---|---|
| Progress tab: "Planned against earned" chart above the table. One row per project: bar = earned %, white line = planned % today, then "earned / planned", the gap in points and the schedule health | `components/dashboard/portfolio-tab-charts.tsx` (`ProgressChart`) |
| Cost tab: "Budget against forecast" chart above the table. Per project: budget (BAC) bar in blue, forecast at completion (EAC) bar coloured by cost health, then "BAC → EAC" and the overrun or saving. One currency at a time, with a currency switch when there are several | same file (`CostChart`) |
| Charts placed above the existing tables | `components/dashboard/portfolio-views.tsx` |

Both charts reuse the rows the tables already load (no extra requests), keep the tables' order (worst first) and show at most 15 projects; a note points to the table for the rest. Each row is a button that opens the project's own dashboard. The Cost chart is behind the same QS claims permission as the Cost table. Projects without an S-curve, budget or booked cost show a plain note instead of a bar.

Checks: type check and lint clean. Rendered both tabs in a local browser (dark theme) with test S-curve figures fed into the browser only, as for C1; no console errors.

### 7.8 As built: C4 (local, 2026-12-14)

| Item | Where |
|---|---|
| "Issues by project" bar chart at the top of the Needs attention card: one bar per project (worst 8), stacked critical / at risk, with the total. Hover or screen reader gives the breakdown (approvals past their limit, open HSE incidents, overdue tasks) | `components/dashboard/portfolio-attention.tsx` |
| Clicking a project filters the list to that project and shows its breakdown; "Show all projects" clears it | same file |

Changed from 7.2: the bars are stacked by critical / at risk instead of by kind. The kinds have very different counts (one project can have dozens of overdue tasks and one approval), so a kind stack would be one long tasks bar. The critical / at-risk split also answers "where to act first", and it reuses the status colours. The kind breakdown is in the tooltip and in the line shown when a project is picked.

One issue = one line of the feed (all overdue tasks of a project are one line). The card now asks the RPC for its maximum of 100 lines and still lists 20. If more than 100 exist, the description says the counts use the worst 100. With only one project in the feed the chart is hidden (the list says it all).

Checks: type check and lint clean. Rendered on local data (2 projects, 3 critical issues), including the filtered state, no console errors.

### 7.9 As built: C5 (local, 2026-12-14)

Checks across all the new charts, desktop (1440 px) and phone (390 px), dark and light themes:

| Check | Result |
|---|---|
| Light theme | All charts use design-system tokens; colours, labels and areas read correctly. No change needed. |
| Phone width | Fixed: Progress, Cost and Issues-by-project bars collapsed to nothing beside the name and value columns. Rows now use container queries: in a narrow card the bar takes its own full-width line under the name. |
| Health map legend | Fixed: the chart library's legend overlapped the plot on narrow screens. Replaced by a small legend above the plot that wraps and draws the same shapes as the dots. |
| Tender pipeline | Win-rate line now wraps cleanly; tooltip may extend below the plot instead of being cut off. |
| Horizontal overflow, console errors | None, at either width. |
| Performance (`/perf-check`, `/dashboard`, All Projects, dev mode) | 34 requests in 6 rounds, the same as before the charts (section 6). The S-curve is still the main cost: one call per project, x2 in dev mode. |

Chart/Table toggle: not built. The health table stays open under the charts (default 7.4.1), and the Progress and Cost tables sit under their charts, so nothing is hidden. Add a toggle only if the owner asks.

Found, not fixed (outside this work, app shell): on a phone the left menu stays open and takes about 250 px of a 390 px screen on every page, including Projects. The page content is about 110 px wide until the user collapses the menu. Proposed fix for the main lane: collapse the sidebar by default below the `md` breakpoint, or show it as an overlay.

Release: code only (no migrations). Files: `portfolio-health-map.tsx`, `portfolio-process-charts.tsx`, `portfolio-tab-charts.tsx` (new); `portfolio-dashboard.tsx`, `portfolio-health-table.tsx`, `portfolio-attention.tsx`, `portfolio-views.tsx` (changed), all in `apps/web/components/dashboard/`.
