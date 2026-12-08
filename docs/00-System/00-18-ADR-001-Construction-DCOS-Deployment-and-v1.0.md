# ADR-001: Construction-DCOS Deployment and v1.0 Scope

| Field | Value |
|---|---|
| Status | Accepted; D1 revised 05 December 2026 |
| Date | 04 December 2026 |
| Decided by | Pouth (owner) |
| Plan | "Construction-DCOS: System assessment and v1.0 plan" (Claude Doc, 04 December 2026), copy in [`00-19-Construction-DCOS-v1.0-Plan.md`](00-19-Construction-DCOS-v1.0-Plan.md) |
| Source | CONSTRUCTION-DCOS Master Project Instruction v1.3, sections 11 to 13 |

## Context

The master instruction asks for "Construction-DCOS Organization & Master Data Foundation v1.0" as the first release. `dcos-system` is not empty: 12 modules, about 610 tables, 633 migrations. The development database is a clone of an existing production system (`PJR-YYYY-NNN` projects, real staff). The foundation tables exist but are weak: open project access, no company owner on projects, admin bypass of approvals, no central audit, no delegation, no MFA.

## Decisions

| # | Decision |
|---|---|
| D1 | Construction-DCOS runs as **its own deployment with its own database**, from the same code. The existing development database and its data are not changed. Locally this is a second Supabase stack (`dcos-construction`, `scripts/construction-db.ps1`, API port 56321, Studio 56323). In the cloud it is a new Supabase project under the owner's current Supabase account, created by the owner. |
| D1 (revised 05 December 2026) | Owner decision, replacing D1 above: **one database**. Construction-DCOS grows from the existing development database and its data. Its company (code MCC) becomes Construction-DCOS (code DCOS) through `deployments/construction-dcos/supabase/seed.sql`. The 15 approved departments are added, the older generic departments are set inactive (never deleted), and existing projects and people stay. The separate `dcos-construction` stack is no longer used. Backup taken first: `.backups/manual/pre_construction_merge_20261205_113050.dump`. |
| D2 | v1.0 scope and order approved: WP0 set-up, WP1 central audit log, WP2 company and reference data (with the folder / section / module crosswalk), WP3 departments and positions, WP4 employee register, WP5 roles and scoped permissions, WP6 delegated authority, WP7 project master and access, WP8 MFA and release. All changes additive. |
| D3 | The 15 departments, codes and reporting lines in plan section 4 are approved: MGT, BD, TND, PMO, ENG, PLN, QS, PRC, CON, QHSE, FIN, HR, IT, DC, KM. |
| D4 | Employee numbers `EMP-NNNN`, client codes `CLI-NNNN`, project codes `DCOS-YYYY-NNN`; unique per company, never reused. |
| D6 | At launch the owner holds MD, Portfolio Manager and System Administrator. |
| — | Module keys stay as they are; M00 to M15 are labels on the manifests (`mcodes`). M01, M14 and M15 have no module yet. |

Deferred: D5 AI provider (release 5). D7 MDM ratification for project, company and people defaults is covered by D2 to D4; supplier and material decisions stay open.

## Consequences

- One person holds MD and System Administrator, so the "administration is not approval" rule is enforced by role, not by person. With a single approver, maker/checker (no approving your own submission) needs a second approver or a recorded MD override; WP6 must decide which before it is built.
- Every v1.0 migration must replay on an empty database. Checked on 04 December 2026: all 633 migrations apply cleanly to a new stack. The empty stack still receives the reference data that migrations insert (25 roles, 1,327 role permissions, 8 departments, 360 activity masters, 69 work items, 5 procurement suppliers, 1 placeholder company "My Construction Company").
- The Construction-DCOS stack uses its own seed file (`deployments/construction-dcos/supabase/seed.sql`), never the staff list or demo seeds.
- A hosted staging project is needed before production (owner to create; Claude never touches hosted Supabase).
