# Construction-DCOS: System assessment and v1.0 plan

Dec 4, 2026 · @Pouth

## Summary

**The repository is not empty. It is a large, working system.** `dcos-system` already has 12 modules, about 610 database tables (633 migrations), 151 unit-test files, CI checks and a licensing control plane. Planning, QS, Procurement, HR and Daily Reporting are well advanced. The Construction-DCOS plan should build on it, not start again.

**The weak part is exactly the foundation that v1.0 is meant to deliver.** Organisation, people, roles and project data exist, but they were built early and never tightened:

- Any signed-in user can read, create and edit every project. Projects have no owning company.
- Project codes are `PJR-YYYY-NNN`, not `DCOS-YYYY-NNN`.
- About 230 tables still let any signed-in user read and change every row. Only Finance has been fixed.
- A system administrator automatically passes every permission check, including business approvals.
- There is no company-wide audit log, no delegated authority with dates, and no MFA.
- Departments, roles and people are recorded in two or three overlapping places.
- No n8n, no central AI log, and no knowledge base yet. The existing AI features use Claude, not OpenAI.

**What v1.0 should do.** Release “Organization & Master Data Foundation v1.0” as a set of additive changes: one company record, clean departments and positions, an employee register, scoped roles with delegated authority, projects owned by a company with `DCOS-YYYY-NNN` codes, locked-down project access, a central audit log and MFA for senior roles. Nothing existing is deleted or renamed. Estimated size: 9 work packages, about 6 to 8 weeks of part-time build.

**Decisions needed before any code changes** are listed in the last section. The biggest one is whether Construction-DCOS gets its own deployment (own database), or shares the current database with the existing data.

## 1. Existing system assessment and gap analysis

### What is there today

| Item | Current state (checked 04 December 2026, `main` at commit `647eb26`, last change 05 November 2026) |
| --- | --- |
| Front end | Next.js 16, React 19, TypeScript, Tailwind 4, shadcn/ui. Matches the instruction. |
| Database and login | Supabase Postgres and Supabase Auth. 633 migrations, about 610 tables. Local stack only for Claude; production promoted by the owner with `/dbpush`. |
| Modules | 12 module manifests: Project (core), Administration, Planning, QS, Procurement, Inventory, Construction (site, daily reports, QA/QC, HSE), Design, Document Control, HR, Account (finance), Reporting. Module boundaries are enforced by a lint rule. |
| Released to users | Only Administration, Projects, HR Employees and Planning Wave 1. Everything else is behind “development” switches. |
| Tests and CI | 151 unit-test files (Vitest), 16 SQL test files, GitHub CI runs typecheck, lint, test and build. |
| Licensing | Separate “DCOS HQ” app and database for customers, plans and licences, so one code base can serve several deployments. |
| Master data | An MDM governance layer (change requests, registry, events) built and accepted locally in October 2026. Owner ratification of its decisions is still open. |
| AI | Three features call Claude (Activity Library assistant, daily-report assurance, tender BOQ draft) and log their runs per module. One pgvector search (QS library). |
| Automation | Two Supabase edge functions (task notify, escalation check) and Telegram bots. No n8n. |
| Documents | Register, revisions, running numbers, transmittals, submittals. Statuses already include Draft, Submitted, Under Review, Approved, Rejected, Superseded, Archived (plus Approved with comment and IFC). |

### Gap analysis against the master instruction

| # | Area (instruction section) | What exists | Gap | Priority |
| --- | --- | --- | --- | --- |
| G1 | Company / tenant (§2, §5) | `companies` table, `profiles.company_id`, company sent in the login token as `tenant_id`. Seed row is a placeholder “My Construction Company”. | Construction-DCOS is not set up as a company. Projects, departments and most tables have no company column. | High |
| G2 | Departments and reporting lines (§2) | `departments` (with parent), `teams`, `positions` (with “reports to”), `reporting_structure`. 8 seeded departments. | Departments do not match the 15 in the instruction. `profiles.department` is free text, separate from the `departments` table. No department scope in permissions. | High |
| G3 | Employees (§5) | HR fields sit on `profiles` (the login record): employee ID, job title, position, grade, join date. | Employee and login are the same record, so a person without a login cannot be an employee. No unique employee number rule. | Medium |
| G4 | Roles (§9) | 25 roles: L0 to L6 levels, 11 functional (QS, DC, PO, QA, HSE, AC, HR…), 6 external. Plus a legacy `profiles.role` list and an `admin` role code. | Missing: Portfolio Manager, Engineer (generic), Employee, Viewer, System Administrator as distinct roles. Three overlapping role sources. | High |
| G5 | Permissions (§9) | `role_permissions` with View, Create, Edit, Delete, Submit, Approve, Reject, Export, Transmit, Configure, Reassign, and a scope (own, department, project, company). `has_permission()` and `is_project_member()` helpers. | Roles are company-wide only: you cannot give someone QS rights on one project and Viewer on another, except through `project_members.role_code`, which nothing enforces yet. Scope column is stored but not used. | High |
| G6 | Admin vs approval (§9) | `is_admin()` returns true for every check. | Breaks the rule “system administration does not grant business approval authority”. | High |
| G7 | Delegated authority (§2, §9) | `approval_thresholds` (module, tier, amount band, roles), per-project approval chains, leave and daily-report approver delegation. | No general delegation table (who acts for whom, for what, up to what amount, from and to which date). | Medium |
| G8 | Projects (§5) | `projects` with lifecycle `tender, active, on_hold, completed, closed`; allocator issues codes that are never reused. | Code format is `PJR-YYYY-NNN`, not `DCOS-YYYY-NNN`. No owning company or department. Any signed-in user can read, create and edit any project. Locally 12 of 14 projects have no members. | High |
| G9 | Row-level security (§9) | RLS is switched on everywhere. Finance fixed on 01 October 2026 with a reusable pattern. | About 377 policies on about 231 tables still allow every signed-in user everything. | High (staged) |
| G10 | Audit (§5, §9) | About 10 separate audit tables (QS, WBS, procurement, inventory, documents, daily reports, payroll, overtime, users, MDM). | No single company audit trail with who, what, when, old and new values, and whether a person, the system or AI made the change. | High |
| G11 | MFA and security (§9) | Supabase Auth with email login. | No MFA enrolment or enforcement. | Medium |
| G12 | Clients and parties (§5) | `stakeholders` (clients, consultants, suppliers) and contacts; separate `procurement_suppliers`. | Two party lists with no shared code. MDM decision D2 still open. | Medium |
| G13 | Money types (§5) | Most amounts are `numeric` without fixed precision. | Precision rule not standardised (for example `numeric(18,2)` for money, `numeric(18,4)` for rates). | Low |
| G14 | Environments (§12) | Local and production. | No staging environment. | Medium |
| G15 | Documentation (§12) | Large `docs/` tree (vision, architecture, module packs, SOPs). | No `CHANGELOG.md`. Several docs are “Approved” by title only. | Low |
| G16 | AI Manager (§7) | Three separate AI features with their own run logs. | No central DCOS-AIM, agent registry or shared AI activity log. Provider is Claude; instruction says OpenAI. | Later (release 5) |
| G17 | n8n workflows (§8) | None. | All six workflows to build. | Later (release 6) |
| G18 | Knowledge / RAG (§3, M15) | One pgvector search on the QS library. | No knowledge module. | Later |
| G19 | Business Development, Portfolio (M01, M03) | Tender register and control-room dashboard only. | No leads/opportunities module, no portfolio view across projects by status, cost and risk. | Later (release 4) |

## 2. Proposed module and folder structure

**Recommendation: keep the existing module keys and folders, and add the M-codes as labels.** Renaming 12 working modules and their routes would touch hundreds of files for no business gain. Each M-code maps to one owner module in code. New modules are added only where nothing exists.

### M-codes mapped to the code

| M-code | Instruction name | Code module (key) | Status today | v1.0 work |
| --- | --- | --- | --- | --- |
| M00 | Organization & Governance | `administration` + HR organisation tables | Partly built | **Main v1.0 scope** |
| M01 | Business Development | none (new `business` module later) | Not built | Later |
| M02 | Tender Management | `qs` (tenders) + project pre-contract | Built, in development | None |
| M03 | Portfolio Management | `reporting` + dashboard control room | Partly built | Later (release 4) |
| M04 | Project Management | `project` (core) | Built | **Project master, code, access** |
| M05 | Planning & Scheduling | `planning` | Wave 1 released | None |
| M06 | Engineering & Technical | `design` | Built, in development | None |
| M07 | Procurement | `procurement` + `inventory` | Built, in development | None |
| M08 | QS & Commercial | `qs` | Built, in development | None |
| M09 | Construction Operations | `construction` (site, daily reports) | Built, in development | None |
| M10 | QA/QC & EHS | `construction` (qaqc, hse sub-folders) | Partly built | None |
| M11 | Finance & Accounting | `account` | Built, RLS fixed | None |
| M12 | HR & Administration | `hr` | Employees released | **Employee register** |
| M13 | Document Management | `document_control` | Built, in development | Release 3 |
| M14 | AI Management | none (new `ai` core service) | Scattered | Release 5 |
| M15 | Knowledge Management | none (new `knowledge` module) | Not built | Later |

The M-code goes into each module manifest as a new field (`mcode: "M04"`), so the sidebar, module hub and reports can show it.

### Where the v1.0 code goes

v1.0 is core work, so it is done in the main window, not in a parallel lane.

| Layer | Folder | What goes there |
| --- | --- | --- |
| Database | `supabase/migrations/2026MMDDHHMMSS_core_org_*.sql` | One migration per work package, additive only |
| Services | `apps/web/lib/organization/` (new, core) | Company, department, position, employee, role assignment and delegation services and Zod schemas |
| Services | `apps/web/lib/project/projects/` (existing) | Project ownership, code prefix, membership |
| Services | `apps/web/lib/audit/` (new, core) | Read helpers for the audit trail |
| Screens | `apps/web/components/administration/organization/` | Company profile, departments tree, positions, employees, role assignments, delegations, audit viewer |
| Pages | `apps/web/app/dashboard/administration/organization/...` | Pages under Administration |
| Tests | `apps/web/lib/organization/__tests__/`, `supabase/tests/org_*.test.sql` | Unit tests and RLS tests run inside a rolled-back transaction |
| Docs | `docs/02-Modules/02-12-Administration/`, `CHANGELOG.md` (new) | Module pack and change log |

### Company folder classification in the app

Documents and records in the app will carry a folder class that matches the approved Drive layout: company `00_ORGANIZATION` to `04_HR`, projects `05_POTENTIAL` to `07_COMPLETED_PROJECTS`, disciplines `08_DESIGN` to `14_QAQC_EHS`, then `15_AI_DIGITAL`, `16_KNOWLEDGE`, `17_ARCHIVE`, `99_INBOX`. Inside a project, the 12 DCOS sections (`00_PROJECT_MANAGEMENT` to `11_HANDOVER`). v1.0 only stores these as a reference list; Document Management (release 3) uses them.

**Alignment today (checked 04 December 2026):** the app and the Drive folders are not yet aligned. The app has no company folder list and no 12 project sections. It files documents per project and classifies them only by 23 document types (DWG, RFI, MS, IR, VO, PC…) and a free-text discipline. Project codes are `PJR-YYYY-NNN`, not `DCOS-YYYY-NNN`. Modules only roughly match the folders: there is one Design module for both `08_DESIGN` and `09_ENGINEERING`, and nothing yet for `02_BUSINESS`, `15_AI_DIGITAL` or `16_KNOWLEDGE`.

**Added to WP2:** one crosswalk table, kept in the app, that links each company folder and each project section to its module, owning department and allowed document types. The app and the Drive folders then use the same codes, and the filing check can read the same list.

## 3. Initial ERD and schema (Organization & Master Data v1.0)

**Approach:** reuse the existing tables and add columns or small new tables beside them. Every change is additive (no drop, no rename), so the other modules keep working. UUIDs stay the keys; business codes are readable labels, unique and never reused.

```mermaid
erDiagram
  companies ||--o{ departments : has
  companies ||--o{ projects : owns
  companies ||--o{ employees : employs
  departments ||--o{ departments : parent_of
  departments ||--o{ positions : has
  positions ||--o{ positions : reports_to
  positions ||--o{ employees : held_by
  departments ||--o{ employees : works_in
  employees |o--o| profiles : login
  profiles ||--o{ role_assignments : granted
  roles ||--o{ role_assignments : used_in
  roles ||--o{ role_permissions : allows
  departments |o--o{ role_assignments : scope
  projects |o--o{ role_assignments : scope
  projects ||--o{ project_members : has
  profiles ||--o{ project_members : joins
  profiles ||--o{ delegations : delegates
  stakeholders ||--o{ projects : client_of
  companies ||--o{ numbering_rules : sets
  audit_events }o--|| profiles : actor
```

### Tables

| Table | New or existing | Key columns (v1.0) | Rules |
| --- | --- | --- | --- |
| `companies` | Existing, extend | `code` (unique), `legal_name`, `trading_name`, `tax_id` (VATTIN), `base_currency` default `USD`, `timezone` default `Asia/Phnom_Penh`, `status` | One row for Construction-DCOS. Only System Administrator edits. |
| `departments` | Existing, extend | add `company_id`, `mcode` (M00…M15, optional), `is_active`; keep `department_code`, `parent_id`, `department_head` | Code unique per company. Never deleted; set inactive. Seeded with the 15 instruction departments. |
| `positions` | Existing, extend | add `company_id`, `authority_level` (L1…L6), `is_active`; keep `reports_to_position_id`, `grade` | Reporting lines come from positions, so they survive staff changes. |
| `employees` | **New** | `id`, `company_id`, `employee_no` (`EMP-NNNN`, unique, never reused), `full_name`, `department_id`, `position_id`, `manager_employee_id`, `employment_type`, `join_date`, `end_date`, `status` (active, on leave, left), `profile_id` (nullable link to login) | Separates the person from the login. Back-filled one-to-one from today’s `profiles` HR fields; HR screens keep reading `profiles` until switched over. |
| `profiles` | Existing | login record; keep as is | `department` free text kept read-only, replaced by `employees.department_id`. |
| `roles` | Existing, extend | add `category` (management, functional, system, external), `can_approve` default true, `is_active` | Add PM-level roles missing today (see section 4). |
| `role_permissions` | Existing | `role_code`, `module`, `action`, View / Create / Edit / Submit / Approve / Configure (= Administer) + others, `scope` | Unchanged shape. Seeded for M00 and M04 actions. |
| `role_assignments` | **New** | `user_id`, `role_code`, `scope_type` (company, department, project), `department_id`, `project_id`, `valid_from`, `valid_to`, `granted_by`, `reason` | Replaces company-wide `user_roles` over time. Existing `user_roles` rows copied in as company scope; `user_roles` kept and kept in sync until all callers move. |
| `delegations` | **New** | `delegator_id`, `delegate_id`, `module`, `action`, `project_id` (optional), `max_amount numeric(18,2)`, `currency`, `valid_from`, `valid_to`, `reason`, `approved_by`, `status` | A delegate can never exceed the delegator’s own authority. Cannot delegate to yourself. Time-boxed. |
| `approval_thresholds` | Existing, extend | add `company_id`, `currency`; amounts `numeric(18,2)` | Becomes the authority matrix (who approves what amount). |
| `projects` | Existing, extend | add `company_id`, `lifecycle` (potential, active, completed), `owning_department_id`; keep `project_code`, `project_status`, `project_manager_id`, `client_id` | `project_code` issued by the allocator in the company’s format `DCOS-YYYY-NNN`; existing codes kept. |
| `project_members` | Existing | `project_id`, `user_id`, `role_code`, `added_by` | PM is always a member (back-fill). Drives project access. |
| `numbering_rules` | **New** (or extend `project_code_sequences`) | `company_id`, `entity` (project, employee, …), `pattern` e.g. `DCOS-{YYYY}-{NNN}`, `reset` (yearly / never) | Counters are locked row by row so two users never get the same number. |
| `stakeholders` | Existing, extend | add `party_code` (`CLI-NNNN` for clients), `company_id` | Client master for v1.0. Supplier merge waits for MDM decision D2. |
| `audit_events` | **New**, append-only | `id`, `occurred_at`, `company_id`, `actor_id`, `actor_type` (user, system, ai), `on_behalf_of`, `table_name`, `record_id`, `action` (insert, update, delete, approve…), `old_values`, `new_values`, `project_id`, `request_id` | No update or delete allowed, even for administrators. One shared trigger writes it for every v1.0 table. |
| `reference_lists` | **New** | `list_key` (company folders, project sections, disciplines, units…), `code`, `label`, `sort`, `is_active` | Holds the approved folder numbering and the 12 project sections. |

### Common rules for every v1.0 table

- Audit fields: `created_at`, `created_by`, `updated_at`, `updated_by`, filled by the database, not the browser.
- Money `numeric(18,2)`, rates and quantities `numeric(18,4)`, currency code with every amount.
- Foreign keys on every link, indexes on every foreign key and code.
- Soft delete only (`is_active` or `status`); approved records cannot be edited except by a new revision.
- RLS on, four policies per table (read, add, change, remove) using the permission helpers, no “everyone may” policies.

## 4. Organization, project and permission architecture

### Organisation

One company record (Construction-DCOS). Under it, the 15 departments from the instruction, each with a code, a head position and an M-code owner. For a lean company, one person can head several departments; the structure stays the same as the company grows.

| Code | Department | Owns module | Reports to |
| --- | --- | --- | --- |
| MGT | Management | M00 | — |
| BD | Business Development | M01 | MGT |
| TND | Tender | M02 | MGT |
| PMO | Project Management | M03, M04 | MGT |
| ENG | Engineering | M06 | PMO |
| PLN | Planning | M05 | PMO |
| QS | QS & Commercial | M08 | MGT |
| PRC | Procurement | M07 | MGT |
| CON | Construction | M09 | PMO |
| QHSE | QA/QC & EHS | M10 | MGT |
| FIN | Finance | M11 | MGT |
| HR | HR & Administration | M12 | MGT |
| IT | IT | M14 | MGT |
| DC | Document Control | M13 | PMO |
| KM | Knowledge Management | M15 | MGT |

The “reports to” column is a proposal for the owner to confirm. Reporting lines between people come from positions (each position reports to another position), not from names.

### Roles

Instruction roles mapped onto the existing role codes, so current permission rows keep working:

| Instruction role | Role code | New or existing | Default scope |
| --- | --- | --- | --- |
| MD | `L1` Managing Director | Existing | Company |
| Portfolio Manager | `PFM` | **New** | Company (all projects) |
| Department Manager | `L4` | Existing | Own department |
| PM | `L3` | Existing | Assigned projects |
| Engineer | `L5` Senior Engineer + new `ENG` | **New** generic | Assigned projects |
| QS | `QS` | Existing | Assigned projects |
| Finance | `AC` Accountant + new `FM` Finance Manager | **New** FM | Company |
| Document Controller | `DC` | Existing | Assigned projects |
| QA/QC | `QA` (+ `HSE` for EHS) | Existing | Assigned projects |
| Procurement | `PO` | Existing | Company |
| HR | `HR` | Existing | Company |
| Employee | `L6` Staff, renamed label “Employee” | Existing | Own records |
| Viewer | `VIEW` | **New** | View only, where assigned |
| System Administrator | `SYSADMIN` | **New**, replaces `admin` | Configure only, **no approve** |

`L0` Super Admin stays as the platform owner for emergencies; it is not given to day-to-day users. External roles (client, consultant, subcontractor, supplier) stay for later portals.

### Permissions

Six instruction permissions map onto the existing columns: View = `view`, Create = `can_create`, Edit = `edit`, Submit = `submit`, Approve = `approve` (and `reject`), Administer = `configure`.

A check answers: **may this user do this action in this module, on this record?** It passes only when all of these are true:

1. The user is signed in and active, and (for senior roles) has passed MFA.
2. The user holds a role assignment that is valid today, whose role has the permission in `role_permissions`, **or** holds an active delegation for it.
3. The record is inside the assignment’s scope: company-wide, the user’s department, or a project the user is a member of.
4. For Approve: the amount is inside the role’s or delegation’s limit in `approval_thresholds`, and the approver is not the person who created or submitted it (maker and checker are different people).

The same check runs in the database (RLS policies and functions) and on the server (API routes). The browser only hides buttons; it never decides.

**Administrator separation.** `is_admin()` will keep passing View and Configure, but will no longer pass Submit or Approve. An administrator who must approve needs a business role like anyone else.

**AI inherits the user.** When AI acts (release 5), it calls the same check as the user who asked, writes `actor_type = ai` and `on_behalf_of = user` to the audit log, and can never approve.

### Projects

- **Lifecycle:** Potential (lead or tender) → Active (awarded) → Completed. The existing detailed statuses (tender, active, on hold, completed, closed) stay as sub-statuses.
- **Code:** `DCOS-YYYY-NNN`, year in Cambodia time, number restarts each year, issued only by the database, never typed, never reused. First project is `DCOS-2026-001`. Existing `PJR-` codes are left alone.
- **Ownership:** every project belongs to the company and to an owning department (normally PMO).
- **Access:** you see a project if you are a member, or your role has company scope (MD, Portfolio Manager, Finance…). Creating a project needs `project.create` (Portfolio Manager, MD, BD for potential projects). The PM is added as a member automatically.
- **Project sections:** each project carries the 12 DCOS sections as its standard folder and module structure.

### Security baseline

- MFA (authenticator app) required for MD, Portfolio Manager, Finance, HR and System Administrator; optional for others at v1.0.
- Secrets only in environment settings, never in the repository.
- Three environments: local, staging (new) and production. Migrations go local → staging → production.
- Backups: existing two-hourly local backups; daily production backups with a tested restore before go-live.

## 5. Prioritised backlog for v1.0

Each work package is one branch, one pull request, one or more additive migrations, tests and a CHANGELOG line. Nothing starts until the owner approves this plan. Size: S = 1 to 3 days, M = 4 to 7 days, L = 8 to 12 days of build.

| # | Work package | Depends on | Size | Acceptance criteria |
| --- | --- | --- | --- | --- |
| WP0 | **Set-up**: staging environment, `CHANGELOG.md`, M-code field on module manifests, decision record for this plan, backup before every migration | Owner decisions D1–D4 | S | Staging database runs all 633 migrations cleanly. CHANGELOG exists. Every module shows its M-code. |
| WP1 | **Central audit log**: `audit_events` table, shared trigger, read screen in Administration | WP0 | M | Any insert, update or delete on a v1.0 table writes one row with actor, time, old and new values. Nobody, including SYSADMIN, can change or delete an audit row (tested). |
| WP2 | **Company and reference data**: extend `companies`, create the Construction-DCOS row, `reference_lists` with approved folder numbering and the 12 project sections, `numbering_rules` | WP1 | S | Company profile screen shows Construction-DCOS. Folder and section lists match the approved Drive layout exactly. |
| WP3 | **Departments and positions**: add company, M-code, active flag; seed the 15 departments; position hierarchy screen | WP2 | M | Organisation chart shows 15 departments and position reporting lines. A department with staff cannot be removed, only set inactive. Codes unique per company. |
| WP4 | **Employee register**: `employees` table, `EMP-NNNN` numbers, back-fill from `profiles`, link to login, HR screen | WP3 | M | Every existing profile with HR data has exactly one employee row (count check). A person can be an employee without a login. Employee numbers never repeat. HR-only fields hidden from non-HR users (RLS test). |
| WP5 | **Roles and scoped permissions**: new roles (PFM, ENG, FM, VIEW, SYSADMIN), `role_assignments` with scope and dates, copy from `user_roles`, update `has_permission()` to read scope, stop admin bypass on Submit and Approve, permission matrix screen | WP3 | L | A QS on project A can edit project A’s records and cannot see project B (API test as a real user). SYSADMIN can configure but an Approve as SYSADMIN is refused. An expired assignment gives no access. All existing screens still work for current users (regression run). |
| WP6 | **Delegated authority and authority matrix**: `delegations`, extend `approval_thresholds` with company and currency, `can_approve()` helper with maker/checker | WP5 | M | A delegation outside its dates or above the delegator’s limit is refused. A user cannot approve their own submission. Every approval writes an audit row naming any delegation used. |
| WP7 | **Project master and access**: `company_id`, lifecycle and owning department on projects; allocator switched to `DCOS-YYYY-NNN`; PM auto-membership; replace the open project policies with member/scope policies; member management screen | WP5 | L | New project gets `DCOS-2026-001`, then `-002`; a deleted number is never reissued; two projects created at the same moment get different codes (test). A non-member without company scope sees zero projects. Existing projects keep their codes and are owned by a company (back-fill checked by count). |
| WP8 | **MFA and release**: MFA enrolment and enforcement for senior roles, RLS regression check in CI (fails on a new “everyone may” policy), module pack docs, user guide, release to staging then production | WP1–WP7 | M | Senior roles cannot open the app without MFA. CI fails on a test migration with `using (true)`. Owner signs off on staging before `/dbpush`. |

**Order and timing.** WP0 → WP1 → WP2 → WP3 → (WP4 and WP5 in parallel) → (WP6 and WP7 in parallel) → WP8. About 6 to 8 weeks part-time.

**v1.0 is complete when:** all eight packages pass their acceptance tests on staging; the existing modules pass typecheck, lint, test and build; the RLS tracker shows Project, Organisation and HR tables closed; the module pack and CHANGELOG are updated; the owner approves the release.

### After v1.0 (instruction roadmap)

| Release | Scope | Starts with |
| --- | --- | --- |
| 2 | Database, permissions, audit across all modules | Close the remaining “everyone may” policies by risk: Contracts, Tender, HSE, HR, then QS, Procurement, Subcontracts, Design, Site, Documents |
| 3 | Document management and approval control | Folder classes, project-level document numbering for `DCOS-YYYY-NNN`, upload is never approval |
| 4 | Project workspace and management dashboards | Portfolio view (M03), project home with the 12 sections |
| 5 | DCOS AI Manager and agents | Central AI log, agent registry, permission inheritance |
| 6 | n8n automation, alerts, reporting | Project registration, award and set-up, daily/weekly reports |

## 6. Decisions needed and what was checked

### Decisions for the owner

| # | Decision | Recommendation | Why |
| --- | --- | --- | --- |
| D1 | Where does Construction-DCOS live: its own deployment (own Supabase project and database), or as a second company inside the current database? | Decided 04 December 2026: **Own deployment** of the same code, with its own database, using the licensing set-up that already exists. | The current database is a clone of existing production data (`PJR-` projects, real staff). Mixing a new company into it means adding a company column and company filter to about 600 tables. A separate deployment keeps the data apart and is far less work. |
| D2 | Approve the v1.0 scope and order (WP0–WP8). | Approve as written. | It follows roadmap step 1 and reuses existing work. |
| D3 | Confirm the 15 departments, their codes and reporting lines (section 4). | Confirm, or mark changes in the doc. | Seed data is hard to change once records point to it. |
| D4 | Employee numbers `EMP-NNNN` and client codes `CLI-NNNN`. | Accept. | Simple, readable, unique per company. |
| D5 | AI provider: instruction says OpenAI, existing features use Claude. | Keep the AI layer provider-neutral; decide at release 5. | Not needed for v1.0. |
| D6 | MD and owner roles: who holds MD, Portfolio Manager and SYSADMIN at launch? | Different people for SYSADMIN and MD where possible. | Keeps administration separate from approval. |
| D7 | Ratify the open MDM decisions (D1–D8 in `docs/01-Master-Data-Standards/01-02-MDM-Master-Data-Management/01-02-05-Implementation-Planning/01-02-05-02-MDM-Phase-0-Current-State-and-Decisions.md`). | Ratify the project, company and people defaults now; leave supplier and material for later. | v1.0 depends only on those three. |

### How this was checked

- Read the `dcos-system` repository at `main` commit `647eb26` (05 November 2026); it is in step with GitHub.
- Listed every table created by the 633 migrations, and read the RBAC, companies, departments, positions, profiles, projects, project members, project code allocator and permission helper migrations.
- Read the RLS remediation tracker, the MDM Phase 0 and Phase 2 assessments, the module manifests, the release list, the integration map and the roadmap.
- Not checked: the live local database and production. Row counts quoted (for example 14 projects, 12 without members) come from the MDM assessment of 22 October 2026, not from a fresh query.
- No code, database or GitHub changes were made.
