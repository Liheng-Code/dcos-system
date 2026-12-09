# QS Module — RBAC Production Rollout Plan

**Document Code:** DCOS-QS-RBAC-002 | **Version:** R5 | **Date:** 2026-12-09
**Module Code:** QS (Quantity Surveying) | **Status:** R5 — **done 2026-12-09**: pushed to production and live, smoke test passed
**Spec:** [02-08-00-41 QS RBAC Permission Matrix](02-08-00-41-QS-RBAC-Permission-Matrix.md) (R1.9)

This plan takes the QS permission work from the local database to production in one release: eight
database migrations and one app change, pushed together. It says what goes out, who loses what, what to
check first, the steps on the day, how to check the result, and how to undo it.

The role and user counts below come from the **local** database, which is an older copy of production.
Pre-flight check P1 (§4) gets the real numbers from production before anything is pushed.

---

## 1. What goes out

### 1.1 Database: eight migrations, one `/dbpush`

They are the only migrations not yet on production, and they must go together: later ones use functions
from earlier ones.

| # | Migration | What it does |
|---|---|---|
| 1 | `20261209100000_qs_rbac_cost_control_rls.sql` | Cost Control (18 tables): claims, VOs, BOQ, costs, retention, budget revisions, contingency. Rows visible by role and project. New `qs_*` permission codes. `project_id` added to child tables |
| 2 | `20261209110000_qs_rbac_tender_rls.sql` | Tender & Estimate (30 tables). The tender's project comes from `tender_register` |
| 3 | `20261209120000_qs_rbac_subcontract_contract_rls.sql` | Subcon Mgmt and Contract Admin (12 tables), new permission modules `subcontract` and `contract_admin` |
| 4 | `20261209130000_qs_rbac_libraries_rls.sql` | QS libraries and the Cost Database (11 tables): company data, by permission |
| 5 | `20261209140000_qs_rbac_dwl_write_rls.sql` | Cost & Rate Library writes (83 policies on 31 `dwl_*` tables) need a library permission |
| 6 | `20261209150000_qs_rbac_qto_leftovers_rls.sql` | The last 19 open QTO policies, plus the document and drawing registers |
| 7 | `20261209160000_qs_rbac_state_rules.sql` | Locks, segregation of duties, ledgers written by the database only, no delete after submit (R5–R8) |
| 8 | `20261209170000_qs_rbac_approval_chains.sql` | Approval chains per project, checked by the database; new permission `qs.approval_chains` (R10) |

Each migration **resets that area's permission rows** (`role_permissions`) to the matrix. Any change made on
production through the role editor to `qs`, `tender` or `qto` permissions will be overwritten. Check P2
(§4) finds such changes first.

### 1.2 App: one pull request, merged to `main`

Vercel deploys `main` to production as soon as the pull request is merged. The QS part of the uncommitted
work:

- **New:** `lib/qs/approval-chains.ts`, `components/qs/approval-chains-section.tsx`
- **Changed:** `lib/qs/qs-service.ts`, `lib/qs/tender-approval.ts`,
  `components/qs/progress-claim-list.tsx`, `components/qs/variation-order-list.tsx`,
  `components/qs/cost-per-m2-dashboard.tsx`, `components/project/projects/precontract-detail.tsx`,
  `components/project/projects/precontract/control-sections.tsx`,
  `components/project/projects/precontract/shared.tsx`,
  `components/project/projects/settings/project-settings.tsx`, `lib/project/projects/project-routes.ts`,
  `lib/project-setup-service.ts`, `hooks/use-qs-permissions.ts`, `hooks/use-qto-permissions.ts`,
  `hooks/use-tender-permissions.ts`, `lib/supabase/database.types.ts`, `module-boundaries.mjs`
- **Also in the same commit:** the eight migrations, the nine DB tests (`supabase/tests/qs_*.test.sql`,
  including `qs_test_accounts.test.sql`, the manual test script run as the local demo accounts), the docs
  02-08-00-41 to 02-08-00-44 (matrix, rollout plan, approval chains diagram, manual test script), the two
  diagrams with their `.spec.json` files (`02-08-00-41-QS-Permission-Check-Pipeline`,
  `02-08-00-43-QS-Approval-Chains`) and the tracker.

The new app needs the new database (it calls `qs_approval_steps` and the two retention RPCs). The old app
mostly works on the new database. So the database goes first and the app follows within minutes (§5).

---

## 2. Who loses what

Before this release almost every QS table was open: any signed-in user could read or change it through the
API, and only the screens hid things. After it, the database decides. What people **see in the app**
changes only where their role's permission flags change, listed here. Production users (active role
assignments on 2026-12-09, check P1) are in brackets.

### 2.1 By role

| Role (production users) | Loses | Gains (for balance) |
|---|---|---|
| **L6 Employee** (1) | Editing QS libraries (cost items, elements, descriptions, WBS templates): now view only | View of the Cost & Rate Library |
| **L4 Department Manager** (1) | Approving or rejecting tender bids (view only); the tender stage controls; creating Cost Database snapshots | Editing QS libraries; raising price submissions; subcontract back charges and notices |
| **L5 Senior Engineer** (0), **ENG** (0) | Approving or rejecting tender bids; the tender stage controls; Cost Database snapshots; deleting and exporting QS library rows | Tender clarifications, returnables and workstreams; subcontract back charges and notices |
| **SYSADMIN** (3) | Everything in QS, Tender and QTO (D6). Configuration screens are not affected | — |
| **PO Procurement** (0) | Bid revisions (create, edit, submit); submitting the tender; Cost Database snapshots; exporting tender BOQ, price list, cost/m², cost summary and cover | Cost & Rate Library editing; tender budget, cost/m² and cost summary editing; go / no-go; subcontracts |
| **AC Accountant** (0) | Submitting or approving bid revisions; exporting the tender cover | Subcontract IPC approval (payment); audit log, currency, Contract Admin views |
| **L0, L1, L2, PFM Directors** (1, an L1) | Writing to the retention ledger directly (they approve releases); creating or editing bid revisions (they approve them); creating price submissions (they approve them) | Approval chains (configure), retention override, budget revision and contingency approval, Subcon and Contract Admin |
| **L3 Project Manager** (0) | Deleting contract BOQs; Cost Database snapshots; creating or editing bid revisions (approves them); tender cover export; the internal cost/m² warnings | Budget revisions, contingency, Subcon, Contract Admin |
| **QS** (0) | Deleting claims (only drafts can be deleted anyway); submitting bid revisions; tender cover export | Claim step 1 approval (D3), retention override, tender submission, Subcon, Contract Admin |
| **FM Finance Manager** (0) | Submitting or approving bid revisions; tender cover export | Internal cost/m² (D4), subcontract IPC approval, audit log |
| **EXT-SUB Subcontractor** (1) | Contract BOQ, claims, cost/m², retention, tender BOQ and subcontractor quotes (D5) | — |
| **EXT-CLT, EXT-CON** (0) | All QS, Tender and QTO data (D5) | — |
| **VIEW** (0) | QS project data, Tender and QTO (D6); keeps library read | — |
| **EXT-AUD** (0) | — | Audit log read (D7) |
| **HR, HR_Manager, DC, SK, SS, QA, HSE, PE, BIM** | Nothing they use today | Library read; SS, QA, HSE: subcontract back charges and notices; DC: correspondence |

**Outside the QS pages:** a user without claims or VO view sees zero for those figures on Project Overview
and dashboards. Before, the open tables let any screen read them.

**Project reach does not change.** Every role assignment is company-wide, so nobody loses projects on the
day. Limiting a QS or PM to their own projects (D2) is a later admin step: move their role assignment to
project scope.

### 2.2 Rules for everyone (R5–R8, R10)

- **Locked BOQ lines** keep their quantity, rate, description, unit, contingency and currency. Only BOQ
  approvers (Directors, PM) can reopen a line.
- **Submitted, certified and paid claims are frozen,** except client adjustments, certified values and the
  move to paid.
- **Approved VOs, certified subcontract IPCs, approved subcontract variations, approved budget revisions
  and decided drawdowns are frozen.**
- **Nobody approves their own submission:** claims, VOs, budget revisions, drawdowns, retention releases.
  A team with one QS or one PM needs a second person (often a Director) for those approvals.
- **Each approval step follows the project's chain:** the right role, in order, while the claim is in
  internal review or the VO is submitted. A claim cannot skip to submitted, and a VO cannot skip to
  implemented.
- **Only drafts can be deleted** (drawdowns while pending, BOQ lines while unlocked). Mistakes are rejected
  or returned instead.
- **The retention and advance-recovery ledgers are written by the database:** certifying a claim posts
  them, and releases go through request and approve.

---

## 3. Decide before the push

| # | Question | Recommendation |
|---|---|---|
| O1 | On production nobody has the **QS role**, and nobody does QS work as a separate job. The L1, L4 and one SYSADMIN role belong to the same person, the Managing Director | **No QS role needed yet.** Whoever prepares claims, VOs and bids submits them, and the other Director approves. Give the QS role when a QS is hired |
| O2 | **L6** (1 user, invited and not yet signed in) loses library editing. Does that person maintain the QS libraries? | Accept, or give them ENG or QS once they start |
| O3 | **L4 and L5** lose bid approval. The only L4 role is held by the Managing Director, who keeps approval through L1, and made no QS decisions in the last 90 days (P3) | Accept (matrix §4: a commercial decision). No action needed |
| O4 | **Second approver**: nobody approves their own submission, and only one person can approve today. Give the **General Manager the L2 role** before the push (now he has only SYSADMIN, which loses all QS data) | Do it. L2 sits in every step of every chain, so the two Directors approve each other's claims, VOs and bids. Keep the chains as they are. Do not add QS to the PM step. If one person may not take both claim steps, the two Directors split them. A project with one PM and no second Director needs a Director to change that chain in Settings |
| O5 | QS can approve **retention releases** (others' only) through retention override | Keep, or remove QS from `retention_override` approve so only Finance and Directors release |
| O6 | **Push window** | A quiet evening; tell QS users not to certify claims or release retention for 30 minutes |

---

## 4. Pre-flight checks on production (read only)

With the owner's OK, Claude runs these read-only queries against production (SQL in Appendix A) and
reports the results. Nothing is changed.

| # | Check | If found |
|---|---|---|
| P1 | Active users per role | Update §2.1 with real numbers; revisit O1, O2 |
| P2 | `qs`, `tender`, `qto` permission rows on production compared with the local copy taken before these migrations | Each difference is a change someone made in the role editor, which the push overwrites. Decide per row: keep (add it to the matrix and a follow-up migration) or let it go |
| P3 | Which roles made QS decisions in the last 90 days (VO, claim and bid approvals, VO submissions) | Shows who needs the QS role (O1) and where a second approver is missing (O4) |
| P4 | Work in progress: claims in draft or internal review, VOs submitted, retention releases pending, budget revisions unapproved, drawdowns pending | Finish or note them. In-progress items continue under the new rules |
| P5 | Tenders with no project | They will be visible only to Directors and their creator until linked |
| P6 | Users with a library edit permission but no `profiles.company_id` | They already cannot write libraries; fix their profile if they should |
| P7 | `project_approval_flows` rows saved as text instead of a list (old Settings bug) | Re-save them in project Settings after the release |
| P8 | Migration list: local vs production | Only the eight migrations pending, no drift (`/dbpush` step 3 repeats this) |

### 4.1 Results (run 2026-12-09, read only)

Production is much smaller than the local copy, so most worries shrink.

| # | Result | What it means |
|---|---|---|
| P1 | **7 active role assignments** held by **5 accounts**: the Managing Director has L1, L4 and SYSADMIN; two more people have SYSADMIN (HR & Admin Manager, General Manager); one L6 user (invited, not signed in); one EXT-SUB test account. No QS, L0, L2, L3, PM, ENG or PO | Only **one person (the Managing Director, via L1)** can approve anything under the chains. Both other SYSADMIN accounts lose QS, Tender and QTO data (D6). §2.1 uses these counts |
| P2 | **843 rows compared, 0 differences** against the 08:14 local backup | Nobody changed QS, tender or QTO permissions in the role editor. The push overwrites nothing of value |
| P3 | **No QS decisions or VO submissions in the last 90 days** | No approval history to protect, and nobody to name for O1 from data |
| P4 | Claims: 3 draft, 2 paid. VOs: 2 implemented. No retention releases, budget revisions or drawdowns | Nothing is mid-approval, so nothing gets stuck. The 3 draft claims will follow the chain when sent for review |
| P5 | 1 of 7 tenders has no project | Visible only to Directors and its creator until linked |
| P6 | 2 role holders have no company on their profile (the L6 user and the EXT-SUB user) | Harmless: the subcontractor loses access anyway, and the L6 user loses library editing |
| P7 | No project has saved approval flows | Every project uses the default chains. Nothing to re-save |
| P8 | Production's latest migration is `20261208100000` (654 applied). Local has 662 = those plus exactly the 8 new migrations | No drift. Only the 8 are pending |

**Effect on the decisions in §3:**
- **O1 / O4 (most important):** only the Managing Director can approve, and nobody approves their own submission, so their own items would be stuck. Before the push, give the General Manager the **L2** role (Administration › Users). Then claim steps 1 and 2, the VO steps and the bid steps can all be decided by the other Director. No QS role is needed until a QS is hired.
- **O2 / O3:** the L6 user has not signed in yet, and the L4 role is the Managing Director's, so there is nothing to ask anyone.
- **O5, O6:** no change. With no retention or in-flight approvals, any evening works.

---

## 5. Push day

Total time about 30 minutes. **Owner** = you, **Claude** = in this workspace.

| Step | Who | What |
|---|---|---|
| 1 | Owner | Tell QS users the window starts (Appendix B message) |
| 2 | Owner | GitHub › Actions › *prod-backup* › Run workflow. Wait for green (a fresh full backup in R2) |
| 3 | Claude | Save production's current policies and permission rows (`supabase db dump --linked --schema public` and a `role_permissions` export) to `.backups/manual/` for the rollback |
| 4 | Owner | Commit the files in §1.2 on a new branch (e.g. `feat/qs-rbac`), open the pull request, wait for `lint-and-build` to pass. **Do not merge yet** |
| 5 | Owner | Type `/dbpush`. It backs up and replays the local DB, compares with production, shows the dry run, and asks before pushing |
| 6 | Owner | As soon as the push succeeds, merge the pull request. Vercel builds and goes live in a few minutes |
| 7 | Claude | Checks in §6.1 |
| 8 | Owner | Checks in §6.2 |
| 9 | Claude | Regenerate `database.types.ts` from production (replaces the hand-added RPC types) and open a small follow-up PR if it differs |
| 10 | Owner | Tell users the window is over |

**Between steps 5 and 6** (the old app on the new database): certifying a claim shows an error although
the claim and its ledger rows are saved; requesting or approving a retention release fails. Everything else
works. That is why the window asks QS users to pause those two actions.

---

## 6. Checks after the push

### 6.1 Database (Claude, read only)

- `supabase migration list --linked`: local and production match.
- Open policies left on QS tables: 4 (the WBS template reads, by design).
- Encoding check: `select count(*) from pg_proc where prosrc ~ 'â€|Â'` returns 0.
- Functions present: `qs_can`, `qs_approval_steps`, `qs_request_retention_release`,
  `qs_decide_retention_release`, `qto_can`.

The DB tests are not run on production: they borrow two local user IDs. They ran locally in `/dbpush`
step 2, and all 31 passed before the push.

### 6.2 App smoke test (owner, as a Director, about 15 minutes)

1. QS home, Cost Control, a claim list and a VO list open without errors.
2. A VO list shows its approval chain ("PM → QS").
3. Project › Settings › Commercial approvals shows three chains and lets you edit (do not save unless you
   mean it).
4. Tender › a bid in review: the step cards show and you can decide the management step.
5. Cost & Rate Library opens and a rate can be edited.
6. Ask one person each from L6, L4 and PO to open their usual pages and report anything missing that they
   need. Compare with §2.1: listed losses are expected; anything else is a bug.

---

## 7. If something goes wrong

### 7.1 Quick fixes (no rollback)

| Problem | Fix |
|---|---|
| A role is missing a permission it needs | Administration › Roles & Permissions: tick the flag. Takes effect at the user's next page load. Then record it in the matrix |
| A person needs QS approvals | Give them the QS role (or the role the chain names) |
| A chain is too strict for one project | A Director edits it in Project › Settings › Commercial approvals |
| A lock blocks a genuine correction (a locked line, a frozen claim) | Claude runs the fix in the SQL editor with `set local dcos.qs_unlock = 'on'` inside one transaction, after you approve the exact statement |
| One rule misbehaves for everyone | Turn off just that trigger (`alter table … disable trigger …`), fix it in a new migration, turn it back on |
| A page errors after the app deploy | Vercel › Deployments › previous production deployment › Instant Rollback (only together with the full rollback below, because the old app writes the ledgers directly) |

### 7.2 Full rollback (last resort)

1. Claude writes a migration that recreates the old policies and permission rows from the step-3 dump.
   New columns and functions stay, since they do no harm. You approve it and push it with `/dbpush`.
2. Owner: Vercel › Instant Rollback to the deployment before the merge.
3. No data is lost. Rows written under the new rules (ledger rows posted by certify, approvals) stay valid.

Restoring the R2 backup is **not** part of the rollback: it would also undo the day's real work.

---

## 8. After the release

- Tracker 02-00: QS RBAC blocker closed; matrix 02-08-00-41 status "on production".
- D2 (QS and PM limited to their projects): when ready, move their role assignments to project scope, one
  person at a time.
- Remaining QTO policies still use `has_permission()` with its administrator bypass; moving them to the QS
  functions is a later step (matrix §3.7).

---

## Appendix A. Pre-flight SQL (read only)

```sql
-- P1 active users per role
select role_code, scope_type, count(distinct user_id)
from role_assignments
where revoked_at is null and valid_from <= current_date and (valid_to is null or valid_to >= current_date)
group by 1, 2 order by 1;

-- P2 permission rows to compare with the local pre-migration copy (.backups/auto/dcos_local_20261209_081439.dump)
copy (select * from role_permissions where module in ('qs', 'tender', 'qto') order by 1, 2, 3) to stdout;

-- P3 roles that made QS decisions in the last 90 days
with d as (
  select user_id as uid from qs_vo_approvals    where decided_at > now() - interval '90 days'
  union select user_id from qs_claim_approvals  where decided_at > now() - interval '90 days'
  union select user_id from tender_bid_approvals where decided_at > now() - interval '90 days'
  union select submitted_by from qs_variation_orders where submitted_at > now() - interval '90 days'
)
select ra.role_code, count(distinct d.uid)
from d join role_assignments ra on ra.user_id = d.uid and ra.revoked_at is null
group by 1 order by 2 desc;

-- P4 work in progress
select 'claim' as kind, status, count(*) from qs_progress_claims group by 2
union all select 'vo', status, count(*) from qs_variation_orders group by 2
union all select 'retention release', approval_status, count(*) from qs_retention_ledger where transaction_type = 'release' group by 2
union all select 'budget revision', case when approved_by is null then 'open' else 'approved' end, count(*) from qs_budget_revisions group by 2
union all select 'drawdown', status, count(*) from qs_contingency_drawdowns group by 2;

-- P5 tenders without a project
select count(*) from tender_register where project_id is null;

-- P6 users with an active role but no company on their profile
select count(distinct ra.user_id)
from role_assignments ra join profiles p on p.id = ra.user_id
where ra.revoked_at is null and p.company_id is null;

-- P7 approval flows saved as text
select flow_type, jsonb_typeof(role_chain), count(*) from project_approval_flows group by 1, 2;
```

## Appendix B. Message to staff (draft)

> **DCOS update tonight, [time] to [time + 30 min]**
>
> We are tightening who can see and change commercial (QS) records. During the update, please do not
> certify claims or release retention.
>
> After the update:
> - You see the QS records your role allows. If a page you need is empty or a button is missing, tell
>   [owner] and we will fix the permission.
> - Approvals follow each project's approval chain, and nobody approves their own claim, VO or request.
> - Submitted, certified and approved records can no longer be edited or deleted. Reject or return them
>   instead.

---

## Related documents

- [02-08-00-41 QS RBAC Permission Matrix](02-08-00-41-QS-RBAC-Permission-Matrix.md): the spec, decisions D1–D8, rules R1–R10
- [02-00 Module Status Tracker](../../02-00-Module-Status-Tracker.md)
- [00-26-05-08 Disaster Recovery Plan](../../../00-System/00-26-DCOS-System-Design/00-26-05-Infrastructure-and-Deployment/00-26-05-08-DCOS-Disaster-Recovery-Plan.md): backups and restore

## Revision history

| Rev | Date | Change |
|---|---|---|
| R0 | 2026-12-09 | First draft from the eight local migrations, the role-permission difference against the 2026-12-09 08:14 local backup, and the `/dbpush` procedure |
| R1 | 2026-12-09 | Pre-flight checks P1–P8 run on production (§4.1); O1–O4 notes updated |
| R2 | 2026-12-09 | §2.1 role counts and §3 notes use production numbers instead of the local copy |
| R3 | 2026-12-09 | O1–O4 settled from who holds the roles: General Manager gets L2, no QS role yet |
| R4 | 2026-12-09 | Commit list in §1.2 now includes `qs_test_accounts.test.sql`, doc 02-08-00-44 and both diagrams |
| R5 | 2026-12-09 | Released: 8 migrations pushed with `/dbpush`, app PR #14 merged, database checks and owner smoke test passed. Rollback copies kept in `.backups/manual/` |
