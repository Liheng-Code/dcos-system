# Changelog

Notable changes to DCOS. Newest first. Dates are when the change was merged or made.
Earlier history is in `git log` and `docs/`.

## Unreleased: Construction-DCOS v1.0 (Organization & Master Data Foundation)

### WP5 Roles and scoped permissions (05 December 2026)
- New roles: Portfolio Manager (`PFM`), Engineer (`ENG`), Finance Manager (`FM`), Viewer (`VIEW`) and System Administrator (`SYSADMIN`). `L6` is labelled Employee.
- New table `role_assignments`: a role for the whole company, one department or one project, with start and end dates. Never deleted, only ended or revoked; audited. The 50 `user_roles` rows and the 5 administrators were copied in (55 assignments). Roles given or removed in the Users screen follow automatically; a daily job ends expired ones in `user_roles`.
- `has_permission()` reads company assignments valid today. New `has_scoped_permission()` adds project and department scope. 139 policies on project tables now allow "company permission or permission on this row's project". No existing user lost access.
- Administrators no longer pass Submit, Approve or Reject through the bypass; `SYSADMIN` can never hold them. Owner decision (option A): the MD role holds every approval any business role holds.
- Administration > Roles & Permissions has two tabs: Permission matrix (S, A and R locked for `SYSADMIN`) and the new Role assignments (filters, assign, end).
- Menus use `my_role_codes()`, so a person with only a project role still sees their modules.
- Migration `20261205123000_core_role_assignments.sql`; database tests `supabase/tests/core_role_assignments.test.sql` (36 checks); unit tests `lib/organization/__tests__/role-assignments.test.ts`. Notes: `docs/00-System/00-24-DCOS-Roles-and-Scoped-Permissions.md`.

### WP4 Employee register (05 December 2026)
- New table `employees`: one row per employee, with or without a login. The database issues `EMP-NNNN` (WP2 numbering); a number is never changed, deleted or reused. Leaving needs an end date. Department, position and manager must be in the same company, with no loops in manager lines.
- New table `employee_private` for personal details (ID, passport, tax number, phone, address, date of birth, emergency contact). Only HR and the person themself can read it; only HR can change it. The audit log records changes with the values `[redacted]`.
- Everyone signed in can read the register; only HR (`is_hr()`) adds or changes employees.
- Logins stay linked: a profile with an employee ID creates or updates its employee automatically. The 35 existing staff became `EMP-0001` to `EMP-0035`; their old IDs are kept and searchable.
- Development database only (data, not a migration): 31 staff moved from the old departments to the approved ones (CONST→CON 17, DESIGN→ENG 3, FINANCE→FIN 4, PROC→PRC 4), and the 3 OPS staff by role (General Manager and Managing Director → MGT, Project Manager → PMO).
- New tab HR > Employees > **Register**: counts, search and filters, add people without a login, and personal details for HR.
- Migration `20261205120500_core_employee_register.sql`; database tests `supabase/tests/core_employee_register.test.sql`; unit tests `lib/hr/__tests__/employee-register.test.ts`. Notes: `docs/00-System/00-23-DCOS-Employee-Register.md`.

### WP3 Departments and positions (05 December 2026)
- `departments` gains company, owned modules (M-codes), head position, active flag and sort order; `positions` gains company, authority level (L1 to L6), active flag and sort order. Codes are unique in the company in any case. No loops in the department tree or position reporting lines.
- A department with staff, positions, sub-departments or teams, or that owns a folder or project section, cannot be deleted, only set inactive. The same for a position that staff hold, others report to, or that heads a department.
- `seed_company_org()` loads the 15 approved departments (ADR-001 D3) with their reporting lines and one head position each. The Construction-DCOS seed runs it and sets the 7 generic departments inactive.
- WP2 folders and project sections now point at real departments (`reference_lists_department_fkey`).
- Administration > Departments becomes **Departments & Positions** with three tabs: Organisation chart, Departments and Positions.
- Migration `20261205105510_core_departments_positions.sql`; database tests `supabase/tests/core_departments_positions.test.sql` (31 checks); unit tests `lib/organization/__tests__/org-structure.test.ts`. Notes: `docs/00-System/00-22-DCOS-Departments-and-Positions.md`.

### WP2 Company and reference data (05 December 2026)
- `companies` gains legal name, trading name, base currency (USD), time zone (Asia/Phnom_Penh), status, document prefix and project ID prefix. Company codes are now unique in any case. `created_by` / `updated_by` are stamped by the database (`set_audit_fields()`).
- New table `reference_lists` holds the approved filing lists from OPC-MGT-STD-001 Rev 01: 20 company folders (each with its department and module), 8 department subfolders, 12 project sections, 7 document areas, 9 document types and 3 statuses. Entries are never deleted, only made inactive. Everyone signed in can read them; changes need `admin_config.manage_tenant`.
- New numbering service: `numbering_rules`, `numbering_counters` and `numbering_next()` (server only). Project IDs `DCOS-YYYY-NNN` restart each year; employee `EMP-NNNN`, client `CLI-NNNN`, company document `OPC-Area-Type-NNN` and project document `DCOS-YYYY-NNN-Area-Type-NNN`. Counters never go down and are never deleted, so a number is never reused.
- `seed_company_reference()` loads the lists and rules for one company. The Construction-DCOS seed sets the company to Construction-DCOS (code DCOS, document prefix OPC) and loads them; the development database is not changed.
- Settings > Company Profile shows the new fields. New read-only tab Settings > **Filing & Numbering** lists the folders, sections, codes and numbering rules with examples.
- Migration `20261205102512_core_company_reference_data.sql`; database tests `supabase/tests/core_company_reference.test.sql` (31 checks); unit tests `lib/organization/__tests__`. Notes: `docs/00-System/00-21-DCOS-Company-Reference-Data.md`.

### WP1 Central audit log (05 December 2026)
- New append-only table `audit_events`: one row per create, change or delete, with who (person, system or AI, and on whose behalf), when, old and new values, changed fields, project, reason and request id. No role can change, delete or truncate it, including administrators and the service key.
- Trigger attached to 13 organisation, people, permission and project tables (`companies`, `departments`, `positions`, `teams`, `reporting_structure`, `profiles`, `roles`, `role_permissions`, `user_roles`, `approval_thresholds`, `projects`, `project_members`, `stakeholders`). Later work packages attach theirs with `audit_enable()`.
- Personal fields on `profiles` (ID, passport, tax, phone, addresses, date of birth, biometric and Telegram ids) are stored as `[redacted]`; the change itself is still recorded. Login-time updates are not logged.
- `audit_log_event()` records approve, reject, submit, assign and export events from server code only.
- Administration > Audit Logs has a new **Data changes** tab (filters, paging, before/after detail). The account-activity log moved to its own tab, unchanged. Read access: `admin_config.view_audit_logs` (L0 to L4).
- Migration `20261205094449_core_audit_events.sql`; database tests `supabase/tests/core_audit_events.test.sql` (32 checks); unit tests `lib/audit/__tests__`. Design notes: `docs/00-System/00-20-DCOS-Central-Audit-Log.md`.

### WP0 Set-up (04 December 2026)
- ADR-001 records the deployment decision (Construction-DCOS gets its own database) and the approved v1.0 scope.
- The full v1.0 plan (assessment, gap analysis, ERD, permissions, backlog with acceptance criteria) is kept in `docs/00-System/00-19-Construction-DCOS-v1.0-Plan.md`, exported from the approved Claude Doc.
- Second local Supabase stack for Construction-DCOS: `deployments/construction-dcos`, run with `scripts/construction-db.ps1` (API 56321, Studio 56323, web app on 3300). Same migrations, own empty seed.
- `scripts/db-backup.ps1` takes `-Container` and `-Prefix`, so the new stack is backed up the same way.
- Module manifests carry `mcodes` (M00 to M15 from the master instruction), with a test pinning the mapping.
- This changelog.
