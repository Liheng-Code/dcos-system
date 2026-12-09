# Project / Dashboard — All-Projects (Portfolio) View: Review and Plan

- Status: R0.2, 2026-12-09. Phases 1 to 5 built locally (not committed, not on production). Owner answers to section 5 are still open; defaults used, see section 6.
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
