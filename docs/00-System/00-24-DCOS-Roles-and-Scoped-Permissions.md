# DCOS Roles and Scoped Permissions (WP5)

| Field | Value |
|---|---|
| Work package | WP5, Construction-DCOS v1.0 (plan section 4, "Roles" and "Permissions") |
| Status | Built locally, 05 December 2026 |
| Migration | `supabase/migrations/20261205123000_core_role_assignments.sql` |
| Tests | `supabase/tests/core_role_assignments.test.sql` (36 checks), `apps/web/lib/organization/__tests__/role-assignments.test.ts` (10 tests) |
| Screen | Administration > Roles & Permissions: **Permission matrix** and **Role assignments** |

## New roles

| Code | Role | Permissions copied from |
|---|---|---|
| `PFM` | Portfolio Manager | `L2` General Manager |
| `ENG` | Engineer | `L5` Senior Engineer |
| `FM` | Finance Manager | `AC` Accountant, plus approve and reject where the accountant submits in finance |
| `VIEW` | Viewer | View only, on everything any role may view |
| `SYSADMIN` | System Administrator | View everything, configure what any role may configure, full Admin Configuration. **Never** submit, approve or reject. |

`L6` is now labelled **Employee**. `L0` Super Admin stays for emergencies.

## Role assignments

`role_assignments` records who holds which role, where and when.

| Column | Meaning |
|---|---|
| `scope_type` | `company` (everything), `department` (one department), `project` (one project) |
| `valid_from`, `valid_to` | Dates in Cambodia time. Valid when start ≤ today ≤ end. |
| `revoked_at`, `revoked_by` | Ended now, for an assignment that started today or has not started yet |
| `source` | `backfill` (copied in WP5), `user_roles` (given in the old Users screen), `manual` (Role assignments tab) |

Rules: never deleted (ended or revoked instead); only the dates and reason change; no two assignments of the same role and scope overlap; only an administrator grants `L0` or `SYSADMIN`; a project role also makes the person a project member. Every change is in the audit log.

**Back-fill:** the 50 `user_roles` rows became company assignments, and the 5 administrators (`profiles.role = 'admin'`) got a `SYSADMIN` assignment: 55 in all.

**Link to `user_roles`:** the Users screen and about 15 older functions still use `user_roles`. A role given or removed there becomes or ends a company assignment. A company assignment valid today has a `user_roles` row; a daily job (`dcos-role-assignments-daily`, 00:05 Cambodia time) removes rows for assignments that have ended. Project and department assignments never reach `user_roles`, so those older functions treat them as "no role": stricter, never wider.

## Permission checks

| Function | Answers | Used by |
|---|---|---|
| `has_permission(module, action, field)` | May the user do this **company-wide**? Reads company assignments valid today. | All existing policies and functions |
| `has_scoped_permission(module, action, field, project, department)` | Company permission, or a project assignment for this project, or a department assignment for this department | The 139 converted project policies |
| `my_role_codes()` | Every role held today at any scope | Menus and buttons (`lib/permissions.ts`); the database still decides |

**Project tables:** every policy on a table with `project_id` that called `has_permission(...)` with no other sub-query now reads "company permission **or** permission on this row's project". Each carries the policy comment "WP5: …". Everyone had company scope after the back-fill, so no existing user lost access (checked on about 57,000 user/permission pairs before and after).

**Administrators and approval:** `is_admin()` (now also true for a valid `SYSADMIN` assignment) still passes View, Create, Edit, Delete, Export and Configure, but no longer Submit, Approve or Reject. The matrix locks those three for `SYSADMIN`, and the database refuses them.

**Owner decision (05 December 2026, option A):** the MD role `L1` holds every submit, approve and reject that any business role holds, so the MD lost nothing. The other administrator accounts keep only what their own roles give.

## Known limits

- `role_permissions.scope` (own, department, project, company) is still not read; scope comes from the assignment.
- Department scope is checked only where a caller passes a department (`has_scoped_permission`); no policy does yet. Projects get an owning department in WP7.
- Policies with sub-queries, and about 160 policies on tables without `project_id`, stay company-wide. Many tables still have open "everyone may" policies (release 2).
- Policies and functions that call `is_admin()` directly (20 policies) keep the administrator bypass. Release 2 reviews them.
- A user's own active status and MFA are not part of the check yet (WP8).
