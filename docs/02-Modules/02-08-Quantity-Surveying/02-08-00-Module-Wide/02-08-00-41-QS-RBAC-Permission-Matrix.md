# QS Module — RBAC Permission Matrix

**Document Code:** DCOS-QS-RBAC-001 | **Version:** R1 | **Date:** 2026-12-09
**Module Code:** QS (Quantity Surveying) | **Status:** R1.9 — **on production 2026-12-09**: decisions D1–D8 accepted and built (8 migrations), rollout in 02-08-00-42
**Tracker item:** [02-00 §2.8.1 #1](../../02-00-Module-Status-Tracker.md#281-qs-documents-still-to-write-reviewed-2026-12-09)

This document defines who may see and change each QS record, and how the database must enforce it.
It is the input for the QS row-level security (RLS) migration, the P0 blocker in
[02-08-00-29 §2.2](02-08-00-29-QS-Module-Gap-Review-2026-10-30.md).

The "current" values come from the local database on 2026-12-09 (`role_permissions`, `pg_policies`).
"Target" values are proposals. Where they differ from the current seed, the cell is marked **(chg)**
and the reason is in §4.

![QS permission check pipeline](02-08-00-41-QS-Permission-Check-Pipeline.drawio.svg)

Approval chains (claim, VO, tender bid) are drawn in [02-08-00-43 QS Approval Chains](02-08-00-43-QS-Approval-Chains.drawio.svg).

---

## 1. Current state (local DB, 2026-12-09)

| Fact | Value |
|---|---|
| RBAC tables | `roles` (30 codes), `role_permissions` (module, action, 11 flags, `scope`), `role_assignments` (all 55 rows are `scope_type = 'company'`), `project_members` (`role_code` per project) |
| QS permission codes | `qs` module: 11 actions. `tender` module: 22 actions. `qto` module: 14 actions |
| No permission codes yet | Subcontracts (Subcon Mgmt), Contract Admin, contingency, budget revisions, currency, QS audit log |
| RLS helpers | `has_permission(module, action, field)` checks company role assignments only and ignores `role_permissions.scope`. `is_admin()` passes every field except submit, approve and reject. `is_project_member(project_id)` checks `project_members` |
| Open policies | 175 of 199 policies on `qs_*`, `tender_*`, `subcontract*`, `contract_*` and `entitlement_register` are `true`. The `dwl_*` library tables are tenant-scoped already, except the 3 frozen division/category tables. QTO: 19 of 64 policies are still `true` |
| Enforcement in the app only | `hooks/use-tender-permissions.ts` (hard-coded role lists); VO approval thresholds 5,000 / 50,000 in `lib/qs/qs-service.ts` (`getVoApprovalSteps`). Fixed by R10 (built locally) |
| Scope gap | `role_permissions.scope` says `project` or `own` for many QS rows, but nothing enforces it. Today a PM can read every project's claims |

---

## 2. Role groups

The 30 role codes are grouped by how they use QS. A permission given to a group applies to every role in it.

| Group | Role codes | Reach |
|---|---|---|
| **DIR** Directors | L0, L1, L2, PFM | Company: every project |
| **PM** Project Manager | L3 | Projects they are a member of |
| **QS** QS / Cost Engineer | QS | Company for libraries; projects they are a member of for project records (D2, accepted) |
| **FIN** Finance | FM, AC | Company: every project |
| **PO** Procurement | PO | Company for libraries; member projects for subcontracts |
| **ENG** Engineers | L4, L5, ENG, PE, BIM | Member projects; read only unless stated |
| **STAFF** Other internal | L6, SS, SK, HSE, QA, DC, HR, HR_Manager | Libraries read only. No project QS records, except DC on correspondence |
| **EXT** Client, consultant | EXT-CLT, EXT-CON | None until a client portal exists (see D5) |
| **SUB** Subcontractor | EXT-SUB | None until a subcontractor portal exists (see D5) |
| **AUD** External auditor | EXT-AUD | Read only on the audit log and certified records, when assigned (see D7) |
| **ADM** System admin | SYSADMIN | Configuration only, no commercial data (see D6) |
| **VIEW** Viewer | VIEW | Libraries read only |

---

## 3. Target permission matrix

Flags: **V** view · **C** create · **E** edit · **D** delete · **S** submit · **A** approve and reject ·
**X** export. "—" means no access. Scope comes from §2: project records also need project membership,
except for DIR and FIN (see R1).

### 3.1 Tender & Estimate (module `tender`, tables `tender_*`)

| Resource (permission code) | DIR | PM | QS | FIN | PO | ENG | STAFF | EXT | SUB | ADM / VIEW |
|---|---|---|---|---|---|---|---|---|---|---|
| Tender register, lifecycle, go / no-go (`tender_register`, `tender_lifecycle`, `tender_go_no_go`) | VCEDSA X | VCES | VCES **(chg)** | V | VCES | V | — | — **(chg)** | — | — / V |
| Tender pricing: BOQ, price list, prelims, provisional sums, dayworks, risks, cost summary, cost/m² (`tender_boq`, `tender_price_list`, `tender_preliminaries`, `tender_provisional_sums`, `tender_dayworks`, `tender_risks`, `tender_cost_summary`, `tender_cost_per_m2`) | VCED X | VCE X | VCED X | V X | VCE | V | — | — **(chg)** | — **(chg)** | — / — **(chg)** |
| Commercial and technical returnables, workstreams, clarifications (`tender_commercial`, `tender_technical`, `tender_returnables`, `tender_workstreams`, `tender_clarifications`) | VCED | VCE | VCE | V | VCE | VCE | VCE (HSE, QA only) | — | — | — / V |
| Subcontractor and supplier quotes (`tender_sub_quotes`) | VCED | VCE | VCED | V | VCE | V | — | — | — **(chg)** | — / — |
| Bid summary, bid approval (`tender_bid_summary`, `tender_bid_approval`) | V A X | V A | VCE A | V | V | V **(chg)** | — | — | — | — / — |
| Submission and award conversion (`tender_lifecycle` submit / approve) | V S A | V S | V S | V | V | — | — | — | — | — / — |

### 3.2 Cost & Rate Library (module `qs`, tables `dwl_*`), company-wide

| Resource (permission code) | DIR | PM | QS | FIN | PO | ENG | STAFF | EXT | SUB | ADM / VIEW |
|---|---|---|---|---|---|---|---|---|---|---|
| Materials, labour, equipment and subcontractor rates, resources, suppliers (`cost_library`) | VCED X | V | VCED X | V | VCE **(chg)** | V | V | — **(chg)** | — | — / V |
| Price submissions and approvals (`qs_price_approval`) | V S A X | V S | VCE S A X | V | VC S | VC S | VC S (L6) | — | — | — / V |

### 3.3 Cost & Estimation and Cost Database (module `qs`), company-wide

| Resource (permission code) | DIR | PM | QS | FIN | PO | ENG | STAFF | EXT | SUB | ADM / VIEW |
|---|---|---|---|---|---|---|---|---|---|---|
| Cost items, element, description, prelim and WBS-template libraries (`qs_libraries`) | VCED X | V | VCED X | V | V | VCE **(chg)** | V **(chg)** | — **(chg)** | — | — / V |
| Cost Database snapshots (`qs_cost_database`) | VCED X | V X **(chg)** | VCED X | V X | V X **(chg)** | V X **(chg)** | — | — | — | — / V |

### 3.4 Cost Control (module `qs`, tables `qs_*`), project records

| Resource (permission code) | DIR | PM | QS | FIN | PO | ENG | STAFF | EXT | SUB | ADM / VIEW |
|---|---|---|---|---|---|---|---|---|---|---|
| Contract BOQ, sections, items (`boq`) | VCEDSA X | VCE SA X | VCED S X | V X | V | V | — | — **(chg)** | — **(chg)** | — / — |
| Budget revisions (`budget_revisions`, **new**) | V A X | VC S A | VC S X | V X | — | V | — | — | — | — / — |
| Cost transactions, cost baseline, EVM (`costs`) | VCED SA X | VCE SA X | VCED S X | VCE SA X | VC (POs, after M8) | VC **(chg: project, not own)** | — | — | — | — / — |
| Contingency drawdowns (`contingency`, **new**) | V A X | V S A | VC S X | V X | — | — | — | — | — | — / — |
| Cost / m² (`cost_per_m2`) | V X | V X | V X | V X | — | V | — | — | — | — / — |
| Internal cost / m² (`cost_per_m2_internal`) | V X | — | V X | V X, FM only **(chg, D4)** | — | — | — | — | — | — **(chg)** |
| Progress claims (IPC), claim items, advance recovery (`claims`) | VCED SA X | VCE SA X | VCE S A(step 1, D3) X | V A(finance) X | — | V | — | — **(chg)** | — **(chg)** | — / — |
| Retention ledger (`retention`) | V A X | V S X | VC S X (C until R7's certify RPC) | V A X | — | V | — | — **(chg)** | — **(chg)** | — / — |
| Retention manual override (`retention_override`, **new**, IPC FS BR4) | A | — | A (Commercial Manager only) | — | — | — | — | — | — | — |
| Variation orders, VO items, VO approvals (`variation_orders`) | VCED SA X | VCE SA X | VCED S A(step 2) X | V X | — | V | — | — **(chg)** | — | — / — |
| Exchange rates, project currency (`currency`, **new**) | VCE | V | VCE | VCE | — | — | — | — | — | — / — |
| QS audit log (`audit`, **new**) | V X | V | V X | V X | — | — | — | — | — | — / — (AUD: V, see D7) |

### 3.5 Subcon Mgmt (module `subcontract`, **new**), project records

| Resource (permission code) | DIR | PM | QS | FIN | PO | ENG | STAFF | EXT | SUB | ADM / VIEW |
|---|---|---|---|---|---|---|---|---|---|---|
| Subcontracts and subcontract items (`subcontracts`) | VCED SA X | VCE SA X | VCE S X | V X | VCE S | V | V (SS, HSE, QA: Daily Reporting and back-charge pickers) | — | — (portal later) | — / — |
| Subcontract IPCs and IPC items (`subcontract_ipc`) | V A X | V A X | VCE S X | V A(payment) X | V | V | — | — | — | — / — |
| Subcontract variations (`subcontract_variations`) | V A X | VCE SA | VCE S X | V | V | V | — | — | — | — / — |
| Back charges (`back_charges`) | V A X | VCE SA | VCE S X | V | V | VC S | VC S (SS, HSE, QA) | — | — | — / — |
| Performance notices (`performance_notices`) | V A | VCE S | VCE S | — | V | VC S | VC S (SS, HSE, QA) | — | — | — / — |

### 3.6 Contract Admin (module `contract_admin`, **new**), project records

| Resource (permission code) | DIR | PM | QS | FIN | PO | ENG | STAFF | EXT | SUB | ADM / VIEW |
|---|---|---|---|---|---|---|---|---|---|---|
| Contract register (`contract_register`) | VCED X | VCE X | VCE X | V X | V | V | — | — | — | — / — |
| Notices (`notices`) | V A X | VCE S | VCE S | V | — | V (PE: VC S, raises EOT notices from the delay register) | — | — | — | — / — |
| Employer instructions (`employer_instructions`) | V X | VCE | VCE | V | — | V | — | — | — | — / — |
| Correspondence (`correspondence`) | V X | VCE | VCE | — | V | V | VCE (DC) | — | — | — / — |
| Entitlements: EOT, loss and expense (`entitlements`) | V A X | VCE S | VCE S X | V | — | V | — | — | — | — / — |

### 3.7 Quantity Take-off (module `qto`)

QTO already has its permission codes and most of its RLS (migration `20261027131623_qs_qto_rls.sql`).
This matrix adds no rows for QTO, except that externals, SYSADMIN and VIEW lose all QTO access (D5, D6).
The 19 policies that were open to every signed-in user, and the document and drawing registers that only
checked the company, were fixed in `20261209150000_qs_rbac_qto_leftovers_rls.sql`:

| Table | Read | Write |
|---|---|---|
| Assumptions, clarifications | `qto_register` V | `qto_workspace` E (delete follows edit) |
| Packages | `qto_register` V | `qto_sessions` C, E, D |
| Reviews, revisions | `qto_register` V | Insert with `qto_workspace` E, as yourself only. No update or delete (history) |
| QTO audit log | `qto_register` V | Insert as yourself only, until R7 moves these writes into the database |
| Document register | `qto_documents` V | `qto_documents` C, E, D (only DIR deletes) |
| Drawing register and revisions | `qto_drawings` V | `qto_drawings` C, E, D (only DIR deletes) |

Rows tied to a tender also accept a project-scope role assignment on the tender's project (`qto_can`). The
other QTO policies keep `has_permission()` with its administrator bypass. Moving QTO to the QS functions (D6)
is a later step.

---

## 4. Reasons for the changes **(chg)**

| Change | Reason |
|---|---|
| Remove EXT-CLT, EXT-CON and EXT-SUB access to tender pricing, the cost library, libraries, BOQ, claims, retention and VOs | DCOS is the contractor's system. Clients and subcontractors must never see internal rates, cost build-ups or drafts. They have no portal yet, so they get no direct table access (D5) |
| Remove client approve / reject on claims, retention and VOs | The client certifies outside DCOS. The QS **records** the client's decision ("Certify-Record" in the IPC permission matrix 02-08-05-01-07) |
| Remove VIEW and SYSADMIN from tender pricing, the internal cost/m² and project financials | A viewer or system administrator role must not reveal internal cost and margin (D6) |
| ENG and L4, L5: bid approval V only (was approve) | Bid approval is a commercial decision for DIR, PM and QS |
| L6 and STAFF: libraries V only (L6 had create, edit and delete) | Master data is maintained by QS and engineers |
| ENG: libraries VCE, no delete | Deleting library rows breaks rate links. Retire them instead |
| Cost Database: L3, L4, L5, ENG, PO view and export only (had create and edit) | Snapshots are taken by QS at tender close |
| PO: cost library VCE (had no row) | Procurement maintains supplier prices and quotations |
| QS: tender register submit | QS owns the tender until submission |
| `costs` scope `own` becomes `project` | `own` cannot be enforced on cost lines. Project membership can |

---

## 5. Rules the database must enforce

| # | Rule | How |
|---|---|---|
| R1 | **Project records** (`qs_*` with `project_id`, `subcontract*`, `contract_*`, `entitlement_register`) are visible only where the user's role applies to that project | Built for Cost Control in `20261209100000_qs_rbac_cost_control_rls.sql`, using the platform's WP5 role scope: a company-scope role assignment applies to every project; a project-scope assignment applies to that project only. Policy shape: `(select qs_has_permission(m, a, f)) or qs_has_project_permission(m, a, f, project_id)`. `qs_can(project, m, a, f)` combines both for RPCs. No administrator bypass (D6) |
| R2 | **Tender records** (`tender_*` with `tender_id`) take the project from `tender_register.project_id` | Helper `qs_tender_project(p_tender_id)`, used inside `qs_can`. 1 of 13 local tenders has no `project_id`: it is visible to DIR and the tender's `created_by` only, until linked |
| R3 | **Child tables without `project_id`** (claim items, VO items, approvals, subcontract IPCs and items, correspondence, employer instructions) check the parent's project | Add `project_id` with a fill-from-parent trigger (D1). The alternative is a join inside each policy |
| R4 | **Library tables** (`dwl_*`, `qs_cost_*`, `qs_element_library`, `qs_description_library`, `qs_wbs_template*`, `tender_cost_database*`) are company data | `tenant_id` check plus `has_permission('qs', <action>, <field>)`. The frozen `dwl_material_categories`, `dwl_material_divisions` and `dwl_material_division_sections` become read only |
| R5 | **State locks apply to every role**: a locked BOQ, a tender price lock, a submitted IPC's lines (IPC BR6), a certified IPC, an approved VO | Triggers that raise on write. Tender price lock keeps its existing escape `dcos.tender_unlock`. **Built locally** in `20261209160000_qs_rbac_state_rules.sql`. A locked BOQ line keeps its quantity, rate, description, unit, contingency and currency; notes, codes and links still change, and reopening it needs BOQ approve. After a claim is submitted only the client adjustment and certified values change; a certified claim changes only to paid. Approved VOs, certified subcontract IPCs, approved subcontract variations, approved budget revisions and decided drawdowns are frozen. Escape for the database owner: `dcos.qs_unlock` |
| R6 | **Segregation of duties**: the person who submits a VO, IPC, budget revision or contingency drawdown cannot approve it | There are no approve RPCs, so triggers check the approval rows and status changes. **Built locally**: a claim's preparer (new column `qs_progress_claims.created_by`) cannot approve its internal steps; a VO's submitter (or creator) cannot approve a step or the VO; budget revisions, drawdowns and retention releases cannot be approved by whoever raised them. Approvals are recorded under the signed-in user. `is_admin()` already cannot submit or approve |
| R7 | **Ledgers are written by the database only**: retention ledger, advance recovery ledger, audit log, notification rows | No insert, update or delete policy for `authenticated`. **Built locally**: certifying a claim posts its retention deduction and advance recovery (trigger `qs_claim_certified_ledgers`); releases go through `qs_request_retention_release()` (checks the retention still held) and `qs_decide_retention_release()`. The audit log and notifications were already closed |
| R8 | **No delete after submit**: financial records are cancelled or voided, never deleted | Delete policy allows `status = 'draft'` only, plus the D flag. **Built locally**: claims, VOs, subcontract IPCs and variations and BOQ headers delete only as drafts; drawdowns only while pending; budget revisions only before approval; BOQ lines only when not locked; claim and VO lines and approvals only while the parent is still open |
| R9 | **Notifications**: a user sees only their own | `recipient_id = auth.uid()` |
| R10 | **No role lists in the app**: the UI reads permission codes, and approval chains come from configuration | **Built locally** in `20261209170000_qs_rbac_approval_chains.sql`. `project_approval_flows` holds three more flow types, `qs_claim_approval`, `qs_vo_approval` (with each step's `min_amount`, replacing 5,000 / 50,000) and `tender_bid_approval`; a project without a row uses `qs_default_approval_chain()`, the previous chains. The app reads `qs_approval_steps(project, flow, amount)`, which adds `can_decide` for the caller; the QS, QTO and tender permission hooks return permission codes only. The database checks each decision: the step is in the chain (a VO's by its amount), the user holds one of its roles, earlier steps are approved, and the claim is in internal review or the VO submitted. A claim leaves internal review, and a VO is approved, only with every step approved; a VO is implemented only after approval. Directors change chains in project Settings › Commercial approval chains (new permission `qs.approval_chains` configure: L0, L1, L2; view: L3, QS, FM, PFM) |

---

## 6. Rollout notes

1. **Restricting someone to their projects is an admin step, not a code change.** Every role assignment is
   company scope today, so after R1 nobody loses access by scope. To limit a PM, QS or engineer to their own
   projects, change their role assignment from company scope to project scope (one assignment per project).
   `role_permissions.scope` only documents the intended reach; the assignment decides it.
2. **Seed the new permission codes** (§3: `budget_revisions`, `contingency`, `retention_override`,
   `currency`, `audit`, and the `subcontract` and `contract_admin` modules) before the policies that use them.
3. **One additive migration per group**, in tracker order: Cost Control and IPC first (money), then
   Tender, Subcon, Contract Admin, libraries, QTO leftovers. Each migration replaces the `true`
   policies of its group only.
4. **Test per role** with pgTAP or the existing DB tests: for each group in §2, one allowed and one denied
   read and write per table group, plus R5 to R8.
5. **The page nav does not change.** Pages stay controlled by roles, Module Settings and release status.
   RLS only limits the rows a page returns.

---

## 7. Owner decisions (accepted 2026-12-09)

| # | Decision | Accepted |
|---|---|---|
| D1 | Add `project_id` to child tables (R3), or join to the parent in every policy? | Add `project_id` with a trigger: simpler policies and faster PostgREST queries |
| D2 | QS role scope for project records: every project (company) or member projects only? | Member projects only. QS staff are added to the teams they work on. DIR keeps company reach |
| D3 | Claim approval chain: the IPC docs say QS / Commercial Manager approves step 1, but the seed gives QS no approve on `claims` | Follow the IPC docs: give QS approve, as step 1 only, enforced by R6 |
| D4 | May Finance (FM, AC) see the internal cost/m² (true cost and margin)? | Yes for FM, no for AC |
| D5 | External roles (client, consultant, subcontractor): remove all direct access until a portal exists? | Yes. Re-add read access to *submitted* records only, when a portal is built |
| D6 | SYSADMIN and VIEW: remove all project commercial data? | Yes. SYSADMIN configures; VIEW reads libraries only |
| D7 | External auditor (EXT-AUD): company-wide read of the audit log and certified claims? | Yes, read only, while the role assignment is valid |
| D8 | Keep `tender_*` and `qs_*` permission codes split as today, or merge `tender` into `qs`? | Keep them split: fewer seed changes |

---

## 8. Related documents

- [02-08-00-42 QS RBAC Production Rollout Plan](02-08-00-42-QS-RBAC-Production-Rollout-Plan.md): how this goes to production, who loses what
- [02-08-00-43 QS Approval Chains](02-08-00-43-QS-Approval-Chains.drawio.svg): diagram of the claim, VO and tender bid approval chains
- [02-08-00-29 QS Module Gap Review](02-08-00-29-QS-Module-Gap-Review-2026-10-30.md): P0 defects, M1 to M18
- [02-08-05-01-07 IPC Permission Matrix](../02-08-05-Cost-Control/02-08-05-01-IPC-Progress-Claims/02-08-05-01-07-Permission-Matrix.md): IPC actions in detail (this document is consistent with it after D3)
- [02-08-07-07 QTO RBAC Matrix](../02-08-07-Quantity-Take-off/02-08-07-07-RBAC-Matrix.md)
- [ADR-QS-001 Duplicate Master Data](ADR-QS-001-Duplicate-Master-Data.md)

## Revision history

| Rev | Date | Change |
|---|---|---|
| R0 | 2026-12-09 | First draft from the local DB state and the 30 Oct gap review |
| R1 | 2026-12-09 | Owner accepted D1–D8 as recommended |
| R1.1 | 2026-12-09 | Cost Control step built locally (`20261209100000`); R1 uses WP5 role scope; PM may raise budget revisions; QS keeps retention create until R7 |
| R1.2 | 2026-12-09 | Tender step built locally (`20261209110000`, 30 tables). R2: project from `tender_register` via `qs_tender_project()`; the creator of a tender register row reads and updates it (quick project create). `tender_cover` follows the register row, `tender_budget` and `tender_exclude_items` follow pricing. QS also deletes bid summaries. Cost-database tables move to the libraries step |
| R1.3 | 2026-12-09 | Subcon Mgmt and Contract Admin built locally (`20261209120000`, 12 tables, new modules `subcontract` and `contract_admin`). SS, HSE, QA view subcontracts; PE raises notices. Child tables carry `project_id` filled from the subcontract or contract; rows with no contract are company-scope only. Where the matrix gives no delete, delete follows edit until R8 |
| R1.4 | 2026-12-09 | Libraries built locally (`20261209130000`, 11 tables). Library permissions count a role assignment at any scope (`qs_has_any_permission`), so a QS on one project still uses the company libraries. Reference lists without prices (CSI divisions and sections, elemental map, old material divisions) are readable by every signed-in user. Priced libraries are also readable with `tender_boq` view (AI BOQ draft). Still to do: permission checks on writes to the `dwl_*` cost library (today any internal user in the company can change rates) |
| R1.5 | 2026-12-09 | `dwl_*` cost library writes gated locally (`20261209140000`, 83 write policies on 31 tables): each keeps its company check (and draft-only delete) and now also needs `cost_library`, `qs_price_approval` or `qs_libraries` permission. Reads unchanged (every internal user reads rates). Work Library policies that use `can_manage_master_libraries()` unchanged |
| R1.6 | 2026-12-09 | QTO leftovers built locally (`20261209150000`): the 19 open policies and the company-only document and drawing registers now need `qto` permission (§3.7). EXT-CLT, EXT-CON, EXT-SUB, SYSADMIN and VIEW lose QTO access (D5, D6). QS no longer deletes QTO documents, drawings or packages |
| R1.7 | 2026-12-09 | R5 to R8 built locally (`20261209160000`, test `qs_state_rules.test.sql`): state-lock and segregation-of-duties triggers, ledgers written by the database (certify trigger and two retention release RPCs; the app's direct ledger writes removed), delete only before submission (§5) |
| R1.8 | 2026-12-09 | R10 built locally (`20261209170000`, test `qs_approval_chains.test.sql`): claim, VO and bid approval chains configured per project with defaults; decisions checked by the database; role lists removed from the app; Settings section for Directors (§5) |
| R1.9 | 2026-12-09 | Released to production: the 8 migrations (`20261209100000`–`20261209170000`) pushed with `/dbpush`, app PR #14 merged, owner smoke test passed. Production check: 4 open policies left (WBS template reads), 0 migration drift |
