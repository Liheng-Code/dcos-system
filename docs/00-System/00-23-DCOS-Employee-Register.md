# DCOS Employee Register (WP4)

| Field | Value |
|---|---|
| Work package | WP4, Construction-DCOS v1.0 (plan section 4) |
| Status | Built locally, 05 December 2026 |
| Migration | `supabase/migrations/20261205120500_core_employee_register.sql` |
| Tests | `supabase/tests/core_employee_register.test.sql` (about 28 checks), `apps/web/lib/hr/__tests__/employee-register.test.ts` (9 tests) |
| Screen | HR > Employees > **Register** |

## What it adds

One register of every employee, with or without a login.

| Table | Holds | Who can read | Who can change |
|---|---|---|---|
| `employees` | Number, names (full, English, Khmer), department, position, manager, employment type, join and end dates, status, work email, link to the login (`profile_id`) | Everyone signed in | HR (`is_hr()`) |
| `employee_private` | Gender, date of birth, nationality, phone, personal email, address, national ID, passport, tax number, emergency contact | HR, and the person themself | HR |

## Rules

| Rule | Enforced by |
|---|---|
| Employee number `EMP-NNNN` is issued by the database (WP2 numbering), unique in the company, never changed and never reused | Trigger + `employees_no_key` + numbering counters |
| Employees are never deleted; set status Left with an end date instead | `employees_no_delete` trigger, `employees_left_needs_end_check` |
| Department, position and manager must be in the employee's company; no loops in manager lines; no one is their own manager | `employees_before_write` trigger |
| An employee cannot move to another company | Trigger |
| Personal details are in the audit log as `[redacted]`; the change itself is recorded | `audit_enable` (WP1) |

## Link to logins (profiles)

The old HR screens still edit `profiles`. Until they move to the register:

- When a profile has an employee ID, the database creates or updates its employee and personal details (trigger `zz_employees_sync`).
- Profile status maps to employee status: resigned, terminated, left, inactive or deactivated → Left (with an end date); on leave or suspended → On leave; otherwise Active.
- In the Register, a linked employee is read-only with a note to edit them in Employee Master.
- HR adds people without a login (site workers, new joiners) directly in the Register.

## Back-fill

The 35 existing profiles with an employee ID became `EMP-0001` to `EMP-0035`, from their old running number. The old ID is kept in `legacy_employee_no` and is searchable. The counter starts after the highest number.

## Known limits

- `profiles` is still readable by every signed-in user, so personal fields stored there are not hidden yet. They move fully to `employee_private` when the HR screens switch over.
- Staff were moved from the 7 old generic departments in the development database only (see CHANGELOG); other databases need the same step.
- Administration and Settings still need the old admin role (WP5 permissions).
