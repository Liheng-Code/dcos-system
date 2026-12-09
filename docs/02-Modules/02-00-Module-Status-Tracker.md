# 02-00 Module Status Tracker

**As of:** 2026-12-09 · **Owner:** DCOS owner · **Order:** same as the left sidebar

This is the one place to see where each module stands. It has one row per sidebar
group, the same groups you see in the app.

## How to read it

| Status | Meaning |
|---|---|
| **Released** | Listed in `apps/web/lib/modules/release.ts`. Users see it by default. |
| **Partly released** | Some pages in the group are released, the rest are still development. |
| **Built, hidden** | Pages exist and work locally, but the code still marks them `development`. Users only see them if an admin switches them on in Administration › Module Settings. |
| **Blocked** | Built, hidden, and a known defect must be fixed before it can be released. |

Two different "switches" decide what a user sees:

1. **Code default** (`release.ts`): what this tracker's Status column shows.
2. **Admin switch per environment** (`nav_item_settings` table): can turn a development page on.
   On the local database 160 of 164 features are switched on, which is why the app looks
   finished locally. **Production switches have not been checked yet**: fill the
   "Prod on?" column from Administration › Module Settings on production.

"Done" for a group means: pages built, rules enforced in the database (RLS, triggers), tests for
the risky paths, docs written, listed in `release.ts`, and switched on in production.

---

## 1. Summary by module

| # | Module | Pages (released / total) | Unit tests | API routes | Verdict |
|---|---|---|---|---|---|
| 1 | Project | 2 / 6 | 12 | — | **Core, partly released.** Dashboard and Projects released; WBS, Tasks, My tasks, Department still development by default |
| 2 | Reporting | 0 / 5 | 0 | — | Built, hidden |
| 3 | Document Control | 0 / 6 | 0 | — | Built, hidden |
| 4 | Planning | 7 / 37 | 67 | 14 | **Wave 1 released** (core scheduling, 2026-11-03). Waves 2–5 open |
| 5 | Design | 0 / 25 | 2 | 6 (bim) | Built, hidden |
| 6 | Procurement | 0 / 17 | 6 | — | Built, hidden |
| 7 | Inventory | 0 / 12 | 0 | 44 | Built, hidden; not switched on locally either |
| 8 | Quantity Surveying | 0 / 45 | 17 | 3 | **Blocked**: open RLS and P0 defects (see §2.8) |
| 9 | Construction | 0 / 13 | 15 | 23 (dr) + 9 (telegram) | Built, hidden; Daily Reporting has a release checklist |
| 10 | HR | 1 / 15 | 12 | 43 | Employee Master released; rest development |
| 11 | Account | 0 / 2 | 0 | — | Built, hidden |
| 12 | Administration | 11 / 11 | 0 | 10 | **Released** (platform shell, always reachable) |

**Answer to "are the core modules complete?"**

- **Administration:** released. No unit tests yet.
- **Project:** Projects is released. **WBS and Tasks are not in `release.ts`**, even though
  they are in daily use. Either they are switched on by hand in production, or they are hidden.
  Confirm on production, then add them to `release.ts`. Task Team Planning (doc 02-01-03-16)
  still has Phases 1–9 open.
- **Planning:** the core schedule is released. Everything else follows the wave plan in doc 02-04-00-22.
- **Everything else is built but not formally released.** The main gap is not missing pages
  (every page the sidebar links to exists) but **release readiness**: database-enforced
  rules, tests and a release decision.

---

## 2. Detail by sidebar group

Columns: **Pages** = tab pages in the group · **Prod on?** = fill from production Module Settings.

### 2.1 Project

| Group / page | Status | Prod on? | Next step to release | Source |
|---|---|---|---|---|
| Dashboard, Projects | Released | | — | Projects redesign (Oct 2026) |
| WBS | Built, hidden | | Confirm prod switch; add to `release.ts` | 02-01-02-17 WBS governance plan |
| Tasks, My tasks | Built, hidden | | Task Team Planning Phases 1–9 (permission keys, task engine, notifications, audit) | 02-01-03-16 |
| Department | Built, hidden | | Decide release | — |

### 2.2 Reporting

| Group | Pages | Status | Prod on? | Next step | Source |
|---|---|---|---|---|---|
| Reports | 3 | Built, hidden | | Write module docs; review | No docs folder yet |
| Insights & Automation | 2 | Built, hidden | | Write module docs; review | No docs folder yet |

### 2.3 Document Control

| Group | Pages | Status | Prod on? | Next step | Source |
|---|---|---|---|---|---|
| Documents | 4 | Built, hidden | | Docs + tests; 2 of 4 pages are switched off locally | No docs folder yet |
| Controller | 2 | Built, hidden | | Docs + tests | No docs folder yet |

### 2.4 Planning

| Group | Pages | Status | Prod on? | Next step | Source |
|---|---|---|---|---|---|
| Schedule | 11 | Partly released (7/11) | | Wave 2: Forecast, Contract Milestones, Schedule Check, MS Project Sync (needs P3 sync tests) | 02-04-00-22 §3 |
| Resources & Reports | 6 | Built, hidden | | Wave 2 | 02-04-00-22, 02-04-00-35 |
| Productivity | 4 | Built, hidden | | Wave 3: norms and calibration | 02-04-03-16 |
| Work Library | 9 | Built, hidden | | Wave 4: activate draft activities, calibrate | 02-04-04-18, 02-04-04-23, 02-04-04-36 |
| BOQ to Programme | 7 | Built, hidden | | Wave 4: QS review of the bridge first | 02-04-05-21, 02-04-05-24 |

Open hand-off items in 02-04-00-22 §9: decisions D1–D8, RLS check on planning tables, integration
map update. The full gap register is 02-04-00-35 (ICPS).

### 2.5 Design

| Group | Pages | Status | Prod on? | Next step | Source |
|---|---|---|---|---|---|
| Correspondence | 4 | Built, hidden | | Docs + tests | No docs folder yet |
| Architecture | 7 | Built, hidden | | Docs + tests | No docs folder yet |
| Structure | 7 | Built, hidden | | Docs + tests | No docs folder yet |
| MEP | 7 | Built, hidden | | Docs + tests | No docs folder yet |

### 2.6 Procurement

| Group | Pages | Status | Prod on? | Next step | Source |
|---|---|---|---|---|---|
| Overview | 3 | Built, hidden | | Release decision | 02-06-00 doc pack |
| Suppliers | 4 | Built, hidden | | Release decision | 02-06-00 doc pack |
| Sourcing & Receiving | 10 | Built, hidden | | Finish security hardening plan; PR workflow integration | 02-06-00-13, DCOS-MOD-04-11-PROC-14 |

### 2.7 Inventory

| Group | Pages | Status | Prod on? | Next step | Source |
|---|---|---|---|---|---|
| Overview | 5 | Built, hidden (off locally) | | Add tests (none today); UAT | 02-07-00-11 UAT cases |
| Stock Operations | 7 | Built, hidden (off locally) | | Add tests; UAT | 02-07-00-11 |

### 2.8 Quantity Surveying (blocked)

Blockers for the whole module (from 02-08-00-29, rechecked locally 2026-12-09):

- ~~**Open database access:** 175 of 199 RLS policies on `qs_*`, `tender_*` and `subcontract*`
  tables are `true` (any signed-in user can read or write).~~ **Closed 2026-12-09: on production** (all 8 migrations
  pushed with `/dbpush`, app PR #14 merged, owner smoke test passed). Production check afterwards: 4 open policies
  left, all WBS template reads by design; 662 migrations matched, 0 drift.
  **Built in steps:** Cost Control step done (`20261209100000_qs_rbac_cost_control_rls.sql`, 18 tables,
  test `supabase/tests/qs_cost_control_rls.test.sql` passes). Tender step done (`20261209110000_qs_rbac_tender_rls.sql`,
  30 tables, test `qs_tender_rls.test.sql` passes). Subcon Mgmt and Contract Admin done (`20261209120000`, 12 tables,
  test `qs_subcontract_contract_rls.test.sql` passes). Libraries done (`20261209130000`, 11 tables, test
  `qs_libraries_rls.test.sql` passes). Now 4 of 422 QS-area policies are open, all reads on WBS templates (structure,
  no prices, by design). Cost library writes gated (`20261209140000`, test
  `qs_dwl_write_rls.test.sql` passes). QTO leftovers done (`20261209150000`, 19 open policies plus the document and
  drawing registers, test `qs_qto_leftovers_rls.test.sql` passes). Rules R5–R8 done (`20261209160000`: locks,
  segregation of duties, ledgers written by the database, no delete after submit; test `qs_state_rules.test.sql`
  passes). R10 done (`20261209170000`: claim, VO and bid approval chains configured per project, decisions checked
  by the database, role lists removed from the app; test `qs_approval_chains.test.sql` passes). Rolled out as
  planned in
  [02-08-00-42](02-08-Quantity-Surveying/02-08-00-Module-Wide/02-08-00-42-QS-RBAC-Production-Rollout-Plan.md). Open follow-ups:
  give the QS role to a QS when one is hired, and limit QS and PM users to their projects (D2: move their role
  assignment to project scope).
  The approval chains are drawn in [02-08-00-43](02-08-Quantity-Surveying/02-08-00-Module-Wide/02-08-00-43-QS-Approval-Chains.drawio.svg).
- Retention calculated on the cumulative value, multi-step writes not atomic, stage/lock rules
  only in the app, VO/IPC numbering (02-08-00-29 §2). **Recheck each; some may be fixed since 30 Oct.**

| Group | Pages | Status | Prod on? | Next step | Source |
|---|---|---|---|---|---|
| Tender & Estimate | 5 | Blocked | | RLS; Bid Evaluation criteria UI | 02-08-00-29 §2 |
| Cost & Rate Library | 10 | Blocked | | RLS; 7 of 10 pages are off locally | ADR-QS-001 |
| Cost & Estimation | 6 | Blocked | | RLS | 02-08-03-18 (61 open items) |
| Cost Database | 1 | Blocked | | RLS | 02-08-04-15 |
| Cost Control | 11 | Blocked | | Commitments feed from Procurement (M8), forecast (M9) | 02-08-00-29 §3 |
| Subcon Mgmt | 3 | Blocked | | Subcontract IPC is a stub | 02-08-00-29 §1 |
| Quantity Take-off | 4 | Blocked (off locally) | | RLS | 02-08-07-01 to 17 |
| Contract Admin | 5 | Blocked | | Final account (M1), CVR (M2), variation depth (M3) | 02-08-00-29 §3 |

#### 2.8.1 QS documents still to write (reviewed 2026-12-09)

Only **IPC / Progress Claims** (02-08-05-01, 12 docs) and **Quantity Take-off** (02-08-07, 17 docs) have a
full spec pack. The rest of QS has design notes, plans and SOPs but no functional specs. Checked
against the 12-doc module pack (BR, FS, Use Cases, DB Schema, Integration, UI/UX, API, Test Plan,
Deployment, RBAC, SOP, Training) and the gaps in 02-08-00-29. That review is dated 30 Oct, so
some gaps may already be closed in code.

Tick each item when its document is written and approved. Items are listed in writing order
(blockers first).

| # | Done | Document to write | Sidebar group | Why it matters | Gap ref |
|---|---|---|---|---|---|
| 1 | [x] | QS RBAC / permission matrix (who sees and edits each tender, BOQ, VO, claim and subcontract record). **R1 approved 2026-12-09: [02-08-00-41](02-08-Quantity-Surveying/02-08-00-Module-Wide/02-08-00-41-QS-RBAC-Permission-Matrix.md). Built and on production 2026-12-09 (8 migrations, PR #14)** | Whole module | Needed to design the RLS fix that blocks every group | 02-08-00-29 §2.2 |
| 2 | [ ] | Variation Orders pack: instruction → valuation → BOQ and budget update → IPC | Cost Control | Largest functional gap; closes the money loop | M3, M7 |
| 3 | [ ] | Subcontract pack: subcontracts, Subcontract IPC, subcontract VOs, back charges, performance notices | Subcon Mgmt | No docs at all; Subcontract IPC is a stub | §4 |
| 4 | [ ] | Tender lifecycle and award functional spec (stages, price lock, award conversion) | Tender & Estimate | Rules live only in code and memory | §2.4 |
| 5 | [ ] | Bid Evaluation spec, including how criteria are set up | Tender & Estimate | P0 defect: no criteria UI | §2.6 |
| 6 | [ ] | Cost Control functional spec: commitments feed from Procurement, forecast and cost to complete, budget and variance, revisions, contingency, EVM | Cost Control | Commitments and actuals are manual entry | M8, M9, M10 |
| 7 | [ ] | Monthly cost report / CVR spec | Cost Control | Not built | M2 |
| 8 | [ ] | Retention release, advance recovery and payments spec (partial payments, due dates) | Cost Control | Retention release is a label only | M12, M13 |
| 9 | [ ] | Final Account pack | Contract Admin | Not built; no tables or service | M1 |
| 10 | [ ] | Contract Admin pack: register, notices, employer instructions, correspondence, entitlements (EOT and loss & expense) | Contract Admin | No docs at all | M11 |
| 11 | [ ] | Rate library functional specs: labour, equipment and subcontractor rates, Supplier Master, Price Approvals | Cost & Rate Library | Only material pricing is specified | 02-08-02-12 |
| 12 | [ ] | Dayworks, provisional and prime cost sums, price fluctuation spec | Cost Control | Not built | M4, M5, M6 |
| 13 | [ ] | Benchmarking / historic cost analysis spec | Cost Database | Cost Database saves BOQ snapshots only | M16 |
| 14 | [ ] | Module-wide Functional Spec, DB Schema, Integration Spec (Procurement, Finance, Planning), Test Plan, Training Guide | Whole module | Only the BR and the design spec outline exist | 02-08-00-00 |
| 15 | [ ] | Cost & Estimation FS, DB Schema and Test Plan (design docs exist) | Cost & Estimation | Designs exist but no build specs | 02-08-03-* |
| 16 | [ ] | QTO P1 (QTO → post-contract BOQ) and DWG source spec | Quantity Take-off | Phases not started | M17 |
| 17 | [ ] | Approve QS Business Requirement (02-08-00-01) and IPC docs 02-08-05-01-01 to 12 | Whole module, Cost Control | All still R0 Draft | §5 |

Subcon Mgmt and Contract Admin have no folder yet. Create `02-08-06-Subcon-Mgmt/` and
`02-08-08-Contract-Admin/` when their first document is written.

### 2.9 Construction

| Group | Pages | Status | Prod on? | Next step | Source |
|---|---|---|---|---|---|
| Site & Quality | 7 | Built, hidden | | Daily Reporting Phase 1A: code/security review, schedule the cron tick, pilot project, then add to `release.ts` | 02-09-01-01-23 (43 open items) |
| HSE | 6 | Built, hidden | | Write docs (none yet) + tests | No docs folder yet |

### 2.10 HR

| Group | Pages | Status | Prod on? | Next step | Source |
|---|---|---|---|---|---|
| Workforce | 10 | Partly released (1/10: Employee Master) | | Release Organization Setup, Resource Allocation, etc. | 02-10-01-01 |
| Time & Payroll | 5 | Built, hidden | | The attendance bot is live, so check the prod switch; payroll Cambodia compliance | 02-10-02-01, 02-10-02-04-04 |

### 2.11 Account

| Group | Pages | Status | Prod on? | Next step | Source |
|---|---|---|---|---|---|
| Overview | 1 | Built, hidden | | Docs | No docs folder yet |
| Reports | 1 | Built, hidden | | Docs | No docs folder yet |

### 2.12 Administration

| Page | Status | Next step | Source |
|---|---|---|---|
| Settings, Users, Roles, Departments, Security, Audit logs, License, Stakeholders, Master libraries, Work Library, MDM | Released | Add unit tests (none today); Work Library and MDM pages stay hidden while their groups are in development | 02-12-01, 00-11 licensing |

---

## 3. How to keep this current

- **When you release a page:** add it to `release.ts` and change its row here to Released.
- **When you switch something on in production:** tick "Prod on?".
- **Weekly:** update "As of", and move finished next steps out of the table.
- The counts in §1 come from the code (module manifests, `*-nav.ts`, `release.ts`). Ask Claude
  to "refresh the module status tracker" to recount them.
