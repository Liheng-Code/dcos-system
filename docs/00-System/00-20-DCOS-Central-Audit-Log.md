# DCOS Central Audit Log (WP1)

| Field | Value |
|---|---|
| Work package | WP1, Construction-DCOS v1.0 (ADR-001, plan section 5) |
| Status | Built locally, 05 December 2026 |
| Migration | `supabase/migrations/20261205094449_core_audit_events.sql` |
| Tests | `supabase/tests/core_audit_events.test.sql` (32 checks), `apps/web/lib/audit/__tests__/audit-events.test.ts` (9 tests) |
| Screen | Administration > Audit Logs > Data changes |

## What it does

Every create, change or delete on an audited table writes one row to `public.audit_events`. The row says who made the change, when, what the record looked like before and after, and which fields changed. An update that changes nothing, or only `updated_at` / `updated_by`, writes no row.

| Column | Meaning |
|---|---|
| `occurred_at`, `transaction_id` | When; changes in the same transaction share the id |
| `actor_id`, `actor_type` | The signed-in user, or `system` when there is none; `ai` when AI made the change |
| `on_behalf_of` | The person an AI or system change was for |
| `table_name`, `record_id` | What changed; composite keys are joined with `:` |
| `action` | `insert`, `update`, `delete`, or a business event: `submit`, `approve`, `reject`, `assign`, `export` |
| `old_values`, `new_values`, `changed_fields` | The row before and after, and the changed columns |
| `company_id`, `project_id` | Taken from the row, or the actor's company |
| `reason`, `request_id` | From the session settings below |

The per-module audit tables that already existed (QS, procurement, documents, daily reports, payroll, user accounts and others) are not changed.

## Rules

- **Append-only.** Triggers refuse update, delete and truncate for every role, the table owner and the service key included. Only the trigger and `audit_log_event()` can insert.
- **Read access** needs `admin_config.view_audit_logs` (seeded for L0 to L4). Checked in the API route and again by row-level security.
- **Personal data is not copied.** On `profiles`, ID, passport, visa, work permit and tax numbers, phone, addresses, date of birth, emergency contacts, biometric ids and the Telegram id are stored as `[redacted]`. The event still shows that the field changed.
- **No foreign keys**, so an event outlives the user, project or company it names.

## Using it from code

| Need | How |
|---|---|
| Audit a new table | `select public.audit_enable('public.employees', array['national_id'], array['last_seen_at']);` in that table's migration (redacted columns, then ignored columns) |
| Record a business event | Server code with the service key, or a security-definer function: `select public.audit_log_event('approve', 'procurement_requests', '<id>', '{"amount":"1200.00"}');` |
| Mark AI or system work, give a reason | In the same transaction: `set_config('dcos.actor_type', 'ai', true)`, `set_config('dcos.on_behalf_of', '<user id>', true)`, `set_config('dcos.audit_reason', '…', true)`, `set_config('dcos.request_id', '…', true)` |
| Read events | `GET /api/admin/audit-events?table_name=&action=&actor_type=&actor_id=&project_id=&record_id=&date_from=&date_to=&limit=&offset=`, or the view `audit_events_v` (adds actor and project names) |

## Known limits (for later work packages)

- Read access is company-wide for L0 to L4. Department and project scope comes with WP5 (scoped role assignments).
- `has_permission()` still lets administrators pass every check; WP5 removes that for Submit and Approve.
- No retention or archiving yet. Volume is low on the audited tables; review when more tables are attached.
- A database superuser can still disable triggers. That is outside the app's control and is covered by backups and access to the database server.
