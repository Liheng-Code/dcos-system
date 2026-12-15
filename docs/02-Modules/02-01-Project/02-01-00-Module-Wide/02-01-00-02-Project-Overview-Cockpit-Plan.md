# Project / Projects — Project Overview as a Cockpit: Review and Plan

- Status: R0.5, 2026-12-15. Plan accepted by the owner; phases O1 to O5 built locally (not committed), ready for review and release. Owner questions in section 6 still open; defaults used.
- Audience: owner, then whoever builds it.
- Route: `/dashboard/projects/<code>` (Overview tab) of an awarded or internal project. Example: PRJ-2026-004-PC, 7 Story Mix Use Building.
- Related: doc 02-01-00-01 (All Projects dashboard); its health rules and limits are reused here.

## 1. What is there today

| Block | What it shows | What is missing |
|---|---|---|
| Needs attention | Text list of overdue and due-soon tasks | Planning only. Nothing on design, QA/QC, HSE, procurement or money |
| Setup gaps | 4 of 8 setup items done | Useful, but holds prime space permanently |
| Key facts | Manager, dates, client and so on | A form, not a summary |
| Commercial strip | Six money figures, mostly USD 0 | No progress, no trend, nothing visual |

The page answers "which tasks are late". It does not answer "how is this project doing across every discipline".

The database already holds per-project records for every discipline: tasks, milestones, S-curve, budget, BOQ, claims, VOs, cost, PRs, POs, subcontracts, drawings, RFIs, documents, transmittals, submittals, inspection requests, NCRs, HSE incidents, observations and permits, daily reports, manpower, attendance and stock.

Data is thin on real projects. PRJ-2026-004-PC (2026-12-14): 1,039 tasks, 174 BOQ items, 3 daily reports, 3 progress snapshots, a cost-loaded baseline (BAC about USD 4M), and zero drawings, RFIs, NCRs, HSE records, PRs, claims and VOs. The design must handle a discipline with no records without drawing empty charts.

## 2. Design: a project cockpit

Read top to bottom: is it healthy, on time and on budget, how is each discipline doing, what needs action.

```
┌ 7 Story Mix Use Building · PRJ-2026-004-PC · Active · ● At risk (reasons)                     ┐
├──────────────┬──────────────┬──────────────┬──────────────┬────────────────────────────────────┤
│ A Progress   │ Schedule     │ Cost         │ Cash         │ Time                               │
│ earned vs    │ SPI, overdue │ CPI, budget  │ certified vs │ % of contract time used,           │
│ planned      │ finish slip  │ vs forecast  │ paid         │ line = work earned                 │
├──────────────┴──────────────┴──────────────┴──────────────┼────────────────────────────────────┤
│ B Progress curve (planned / earned / actual, % of budget) │ C Discipline scorecard              │
│   click → S-Curve tab                                     │   one row per discipline: RAG + why │
├───────────────────────────────────────────────────────────┴────────────────────────────────────┤
│ D Discipline tiles (only disciplines in use; headline number + one small chart + link)          │
│ Planning · Site · Commercial (waterfall) · Cost · Procurement (PR → PO → delivered)             │
│ Design (drawings, RFIs by age) · Document control · QA/QC (IRs, NCRs by age) · HSE              │
│ "Not in use on this project yet: …" chips, each → its module                                    │
├───────────────────────────────────────────────┬─────────────────────────────────────────────────┤
│ E Needs attention (all disciplines)           │ F Setup gaps (one line once complete), Key facts │
└───────────────────────────────────────────────┴─────────────────────────────────────────────────┘
```

Decisions:
- **Health is a rule, not an opinion.** Same rules and limits as the All Projects dashboard (`portfolio_health_settings`, Rules dialog), so a project gets the same colour in both places. The reasons are shown next to the badge.
- **Each discipline scores with a reason** ("Planning ● 3 overdue"). A discipline with no records shows "Not started", never a fake green.
- **Unused disciplines collapse to one chip row**, not eight empty tiles.
- **Every number and chart links** to the tab or module where the work is done.
- **Permissions**: a tile shows only if the user may see that module and the module is on in Module Settings. Nothing is hidden by tender or awarded status (standing rule). Money needs QS claims view, as on the All Projects dashboard.
- **Chart rules as doc 02-01-00-01 section 7**: design-system tokens, a shape or word with every colour, dark and light themes, narrow cards stack bars under labels.

## 3. Data plan

One read-only function per page load, `project_overview_summary(p_project_id)`, security invoker so RLS applies, plus the existing `project_scurve`. Two requests in one round. Additive: the function only; later phases extend the returned object with discipline blocks (`create or replace` of this new function). A DB test checks every count against direct queries.

## 4. Phases (local only, owner commits)

| Phase | Work | Result |
|---|---|---|
| O1 | Data function and test; health header (A); progress curve (B) | Healthy? On time? On budget? |
| O2 | Planning and Site tiles (tasks by status, milestones, daily reports, manpower) | What is happening on site |
| O3 | Commercial waterfall, Cost and Procurement tiles; the commercial strip goes | The money story |
| O4 | Design, Document control, QA/QC, HSE tiles; discipline scorecard (C) | Every discipline covered |
| O5 | Attention across all disciplines (E); setup and facts re-layout (F); "not in use" chips; phone, light theme, `/perf-check` | Ready to release |

## 5. As built: O1 (local, 2026-12-15)

| Item | Where |
|---|---|
| `project_overview_summary(uuid)`: project facts, health counts (same SQL rules as `portfolio_health`), task totals (done, cancelled, overdue), cash (certified, paid) for QS claim viewers only | `supabase/migrations/20261215100000_project_overview_summary.sql` |
| DB test, 19 checks incl. "health counts equal portfolio_health() for the same project" and the cash permission rule | `supabase/tests/project_overview_summary.test.sql` |
| Loader: RPC and S-curve in parallel; health from `assessHealth` with the shared limits | `apps/web/lib/project/projects/overview-summary-service.ts` |
| A: health badge with reasons; tiles Progress (earned vs planned marker), Schedule (SPI, overdue and delayed tasks, programme finish vs contract end), Cost (CPI, budget vs forecast bars), Cash (certified, paid share, % of contract; hidden without QS claims access), Time (% of contract time used, marker = work earned). Each tile opens its tab | `apps/web/components/project/projects/overview/overview-health-header.tsx` |
| B: progress curve, planned / earned / actual cost as % of budget, data-date line, "Open S-curve" | `apps/web/components/project/projects/overview/overview-scurve-mini.tsx` |
| Overview layout: A on top, B beside Setup gaps, then Needs attention and Key facts, then the commercial strip (until O3) | `project-overview.tsx`; `postcontract-detail.tsx` passes a tab-switch callback |

Details:
- An index is coloured only when it exists. With no SPI yet, the Progress and Schedule figures stay neutral rather than green.
- Time uses the contract start and end dates, else the programme's own start and finish.
- Without a baseline, Progress falls back to "tasks done of tasks" and says so.

Checks: DB test passed (19/19). Type check and lint clean. Rendered PRJ-2026-004-PC on local data in dark and light themes and at phone width, no console errors. `/perf-check` on the Overview tab: 61 requests in 6 rounds before, 65 requests in 6 rounds after (dev mode doubles calls; the two new calls run in the same round as the existing panels).

Found while building:
- On PRJ-2026-004-PC the header reads "On track" while 3 tasks are overdue. The shared health rule counts tasks whose `delay_status` is delayed or blocked; no task on this project has a delay status set, and overdue dates are not part of the rule. Proposed for O2 (owner decision, it also changes the All Projects dashboard): count overdue open tasks in the schedule rule, with the same % limits as delayed tasks.
- Contract end date is not set on this project, so Time uses the programme finish (18 Aug 2028). Key facts shows "Nov 1, 2026 → —".

## 5b. As built: O2 (local, 2026-12-15)

| Item | Where |
|---|---|
| `project_overview_summary` extended with `planning` (tasks by status group, due in 14 days, late starts, milestones) and `site` (daily reports of the last 30 days with workers per day, active reporting units, last report date). Same signature and grants | `supabase/migrations/20261215110000_project_overview_summary_site_planning.sql` |
| DB test now 28 checks (adds status groups, due and late counts, milestone rules, report days, workers from the current report version, active units) | `supabase/tests/project_overview_summary.test.sql` |
| Planning tile: one stacked bar of tasks by status (done, in progress, blocked, not started) with counts; overdue, due in 14 days, late start; next four milestones with days left and source; overdue milestone count; "Open programme" | `overview-discipline-tiles.tsx` (`PlanningTile`) |
| Site tile: report days of 30, average workers per reported day, active units; a 30-day strip (bar = workers reported, flat = no report); last report date, amber when units are active and the last report is over 2 days old; "Open daily reports" | same file (`SiteTile`) |
| Tiles placed under the progress curve, above Needs attention | `project-overview.tsx` |

Rules used:
- **Status groups:** not started = open, assigned; in progress = in progress, paused, review, submitted; blocked = blocked, rejected; done = approved, closed, completed. Cancelled tasks are left out.
- **Late start:** past its start date and still open or assigned.
- **Milestones** come from two sources:
  - contract milestones, using the revised date else the contract date, and done when the linked task is done;
  - programme tasks flagged as milestones.
- **Site** uses the Telegram daily reports (`dr_reports`) and the workers on each report's current version (`dr_manpower.reported_count`). The older `site_daily_reports` table is not read.

Checks:
- DB test passed, 28 of 28. Type check and lint are clean.
- Rendered PRJ-2026-004-PC on local data:
  - Planning: 1 in progress, 1,038 not started, 3 overdue, 13 due in 14 days, 5 late starts, "No milestones set" with a link.
  - Site: 0 of 30 report days; last report 5 Oct 2026, 71 days ago, shown in amber.
- No local awarded project has milestones or recent reports, so the filled states were checked by adding sample milestones and report days to the response in the browser only (no database change). Dark and light themes, desktop and phone, no console errors.
- `/perf-check` on the Overview tab: 65 requests in 6 rounds, the same as O1. No new request; the tiles read the same function.

## 5c. As built: O3 (local, 2026-12-15)

| Item | Where |
|---|---|
| `project_overview_summary` extended: `procurement` (PRs and POs along the buying flow, late deliveries, items waiting for approval and the oldest wait) and, inside the QS-claims-gated `cash`, approved and pending variation orders and the latest claim | `supabase/migrations/20261215120000_project_overview_summary_commercial.sql` |
| DB test now 36 checks (PR and PO grouping, cancelled left out, late delivery rule, waiting count and age, VO approved and pending rules, latest claim) | `supabase/tests/project_overview_summary.test.sql` |
| Commercial tile: a ladder on one scale, Contract value → + approved VOs (floating) → = revised contract → pending VOs (dashed, floating) → certified (% of revised) → paid (unpaid amount); latest claim; "Contract value is not set" warning with a link to Settings; buttons to the Variations and Claims tabs. Shown only to people who can view QS claims | `overview-money-tiles.tsx` (`CommercialTile`) |
| Cost tile: budget, baseline (BAC), committed (POs), actual cost and forecast (EAC, coloured by cost health, over or under by), plus CPI, spent and committed as % of budget; "Open cost control" | same file (`CostTile`) |
| Procurement tile: PRs raised → PRs approved → POs issued → delivered, with drafts and not-yet-issued POs noted; waiting approval (coloured by the approval-age limits), oldest wait, late deliveries; "Open procurement" | same file (`ProcurementTile`) |
| The old commercial strip is removed from the Overview (the Variations, Claims and Certified Claims tabs are unchanged) | `project-overview.tsx`, `commercial.tsx` |

Rules used:
- **Variations:** approved = approved or implemented; pending = submitted. These are the old strip's rules.
- **Certified and paid** keep the All Projects money convention: the certified amount of certified and paid claims. The old strip fell back to "payment due" when a certified amount was missing, so the two can differ on a claim certified without an amount.
- **POs:** issued = approved, issued, on hold, partly delivered or delivered; delivered = delivered, invoice matching or closed. A late delivery is a PO past its expected delivery date and not yet delivered. Cancelled POs and PRs are left out.
- **Retention** is not shown. QS works it out per claim from the retention percentage, and there is no running total to reuse; it can be added if wanted.

Checks:
- DB test passed, 36 of 36. Type check and lint are clean.
- Rendered on local data in dark and light themes, no console errors:
  - **PJR-2026-003-PC:** contract value not set (warning shown), 1 approved VO of $11K, $1.4K certified and paid (13% of revised), latest claim IPC 4 in draft. Procurement 4 → 2 → 1 → 0, 2 items waiting 138 days, 1 late delivery.
  - **PRJ-2026-004-PC:** "No variation or claim yet"; Cost shows a $4M budget and baseline with no cost booked; "No purchase request or order yet".
- `/perf-check` on the Overview tab: 61 requests in 6 rounds, down from 65, because the old strip's two queries are gone.

## 5d. As built: O4 (local, 2026-12-15)

| Item | Where |
|---|---|
| `project_overview_summary` extended: `design` (drawings by status, RFIs open, answered and overdue), `documents` (documents and submittals with the consultant, overdue and how long, transmittals sent and not acknowledged), `qaqc` (inspection requests by result, NCRs open by severity, overdue, closed) and `hse` (incidents, serious incidents and the last date, open observations, permits in force and ending in 7 days, toolbox talks in the last 30 days) | `supabase/migrations/20261215130000_project_overview_summary_disciplines.sql` |
| DB test now 48 checks (status groups, superseded and archived drawings and documents left out, overdue rules and days, NCR severity, permits in force, toolbox window) | `supabase/tests/project_overview_summary.test.sql` |
| Scorecard rules, one pure function, with a unit test (6 cases) | `apps/web/lib/project/projects/overview-scorecard.ts`, `lib/__tests__/overview-scorecard.test.ts` |
| Discipline scorecard (block C), beside the progress curve, above the setup gaps: a coloured dot, the discipline, a one-line reason, and a link to the tab or module. A hollow dot means "not rated" (records but nothing to measure yet). Disciplines with no records are shown as a "Not in use on this project yet" chip row; each chip opens the module | `overview-scorecard.tsx` |
| Design, Document control, QA/QC and HSE tiles. Status bars split by status, NCRs by severity, HSE leads with days since the last incident | `overview-quality-tiles.tsx` |
| Tiles now show only for disciplines in use, in scorecard order. Planning and Site no longer show an empty tile on a project without a programme or reports | `project-overview.tsx` |

Scorecard rules (limits are the All Projects ones in `portfolio_health_settings`; "age limits" = the approval-age limits, 7 and 14 days by default):

| Discipline | In use when | Colour |
|---|---|---|
| Planning | it has tasks | any overdue task or milestone is amber; overdue tasks at the red delayed-task share of open tasks (25%) are red |
| Site | a reporting unit is active or a report exists | while units are active: last report over 2 days ago amber, over 7 days red |
| Commercial | contract value, a claim or a VO exists | contract value not set is amber; otherwise green with % certified. "No access" without QS claims view |
| Cost | a budget or baseline exists | the CPI colour from the health rules; no CPI yet = not rated |
| Procurement | a PR or PO exists | a late delivery is amber; the oldest item waiting for approval on the age limits |
| Design | a drawing or RFI exists | overdue RFIs: amber, red once the oldest is 14 days overdue |
| Document control | a document, submittal or transmittal exists | overdue with the consultant on the age limits; a transmittal not acknowledged is amber |
| QA/QC | an inspection request or NCR exists | an open critical NCR is red; an open major NCR amber; overdue NCRs on the age limits |
| HSE | any HSE record exists | the open-incident colour from the health rules; reason = days without incident |

Change from the plan: on PRJ-2026-004-PC, 3 overdue tasks out of a large open programme stay under the 10% limit, so Planning showed green next to "3 tasks overdue". Any overdue task now makes Planning at least amber. The header's overall health rule is unchanged (question 5).

Checks:
- DB test passed, 48 of 48. Unit test passed, 6 of 6. Type check and lint are clean.
- Rendered PRJ-2026-004-PC on local data: Planning amber (3 tasks overdue), Site red (last report 71 days ago), Cost not rated, Document control green; Commercial, Procurement, Design, QA/QC and HSE as "not in use yet" chips.
- Local data has almost no design, QA/QC or HSE records, so the filled tiles were checked by adding sample figures to the response in the browser only (no database change). Dark and light themes, desktop and phone, no console errors.
- `/perf-check` on the Overview tab: 61 requests in 6 rounds, the same as O3. The scorecard and tiles read the same function.

## 5e. As built: O5 (local, 2026-12-15)

| Item | Where |
|---|---|
| Needs attention covers every discipline. New groups: Deliveries (POs past or near their expected delivery), PRs and POs waiting for approval, Variations waiting for approval, Claims in approval, Open incidents, Open safety observations. Order: tasks, procurement, money, design, documents, quality, HSE | `lib/project/projects/attention.ts`, `overview-queries.ts` (`loadAttentionItems`) |
| Items that wait rather than fall due are due the amber approval-age limit (7 days by default, from `portfolio_health_settings`) after they started, so they share the overdue / this week buckets. They show "waiting N d", counted as the summary function does (submitted, else raised), so the panel and the Procurement tile give the same age | `attention.ts` (`groupAttention`, `waitDue`), `attention-panel.tsx` |
| One access rule for the whole Overview: a discipline whose module the user cannot open (role or Module Settings) is left out of the scorecard, the "not in use" chips, the tiles and Needs attention. Never by tender or awarded status | `use-can-open-route.ts`, `project-overview.tsx` |
| Register numbers drop the project code on the project's own page ("DCOS-PR-001"); the full number is in the tooltip | `attention-panel.tsx` |
| Phone: the Overview grids let their cards shrink to the screen (they grew to the longest row before; this was already so before O5). On a narrow panel the badges wrap and the register number goes under the title | `project-overview.tsx`, `attention-panel.tsx` |
| Scorecard placeholder while loading, so the page does not jump | `project-overview.tsx` |

Setup and facts (F): kept as built, which already matches the default for question 4. Setup gaps stay on top, under the scorecard, until complete. When everything is set up, the card is one line with the Activate button; on an active project it disappears. Key facts stay beside Needs attention.

Checks:
- Unit tests passed: attention and setup helpers 16 of 16 (new: waiting items, group order), scorecard 6 of 6. DB test 48 of 48 (no database change in O5). Type check and lint are clean.
- Rendered on local data, no console errors, no failed request:
  - **PJR-2026-003-PC:** Deliveries 1 overdue (DCOS-PO-001, Khmer DC, 7 Aug 2026); PRs and POs waiting for approval 2 overdue, waiting 138 days, the same as the scorecard and Procurement tile.
  - **PRJ-2026-004-PC:** Tasks 3 overdue, 3 this week, 194 later. Dark and light themes, desktop and phone.
- `/perf-check` on the Overview tab: 75 requests in 6 rounds (O4: 61 in 6). The new attention queries run in the same round as the old ones, so the page waits no longer. In dev mode effects run twice, so production makes about 7 more requests.

Release: commit on its own branch; `/dbpush` the four migrations 20261215100000 to 20261215130000 before or with the code.

## 6. Questions for the owner (defaults used)

1. Should the Overview replace the Project Dashboard (Executive, Cost, Progress tabs) for a single project? Default: both stay for now; decide before O5.
2. Discipline order: planning, money, then design, quality and safety. Default: as listed.
3. Health limits: reuse the All Projects limits, or separate per project? Default: reuse.
4. Setup gaps: stay on top until complete, then shrink to one line? Default: yes (O5).
5. Overdue tasks in the health rule (see section 5)? Default: not changed until decided.
