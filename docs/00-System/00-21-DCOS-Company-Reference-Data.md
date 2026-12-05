# DCOS Company and Reference Data (WP2)

| Field | Value |
|---|---|
| Work package | WP2, Construction-DCOS v1.0 (plan section 5) |
| Status | Built locally, 05 December 2026 |
| Migration | `supabase/migrations/20261205102512_core_company_reference_data.sql` |
| Seed | `deployments/construction-dcos/supabase/seed.sql` |
| Tests | `supabase/tests/core_company_reference.test.sql` (31 checks), `apps/web/lib/organization/__tests__/reference-data.test.ts` (9 tests) |
| Screens | Settings > Company Profile, Settings > Filing & Numbering |
| Source | OPC-MGT-STD-001 Filing and Revision Control Standard Rev 01 (04 December 2026), project folder template `17_KNOWLEDGE\01_TEMPLATES\05_Project_Folder` |

## What it adds

| Object | Purpose |
|---|---|
| `companies` new columns | `legal_name`, `trading_name`, `base_currency` (ISO, default USD), `timezone` (default Asia/Phnom_Penh), `status` (active / inactive), `document_prefix` (e.g. OPC), `project_code_prefix` (default DCOS), `created_by`, `updated_by` |
| `reference_lists` | Approved lists per company. `list_key` is one of `company_folder`, `department_subfolder`, `project_section`, `document_area`, `document_type`, `document_status`. Folders and sections carry their department code and module. |
| `numbering_rules` | One pattern per company and entity: `project`, `employee`, `client`, `company_document`, `project_document`. Reset `yearly` or `never`. |
| `numbering_counters` | Last issued value per rule, period (year or `all`) and scope (e.g. area and type). |
| `numbering_format()` | Formats a pattern without issuing a number (used for previews). Mirrored in `lib/organization/reference-data.ts`. |
| `numbering_next()` | Issues the next number. Server code only (service key). |
| `seed_company_reference()` | Loads the approved lists and rules into one company. Safe to run again: it adds only what is missing. |
| `set_audit_fields()` | Stamps `updated_at`, `created_by`, `updated_by` from the signed-in user. Reusable by later tables. |

## Numbering

| Item | Pattern | Example | Counter |
|---|---|---|---|
| Project ID | `{PREFIX}-{YYYY}-{NNN}` | DCOS-2026-001 | Restarts each year |
| Employee number | `EMP-{NNNN}` | EMP-0001 | Never restarts |
| Client code | `CLI-{NNNN}` | CLI-0001 | Never restarts |
| Company document | `{PREFIX}-{AREA}-{TYPE}-{NNN}` | OPC-QS-TMP-001 | One counter per area and type |
| Project document | `{PROJECT}-{AREA}-{TYPE}-{NNN}` | DCOS-2026-001-QS-RPT-001 | One counter per project, area and type |

`{PREFIX}` comes from the company: the project ID prefix for projects, the document prefix for everything else. `{YYYY}` is the year in the company time zone. The running number grows past its padding (EMP-12345).

Calling it from server code:

```sql
select public.numbering_next('<company id>', 'project');                                  -- DCOS-2026-001
select public.numbering_next('<company id>', 'company_document', '{"area":"QS","type":"TMP"}');
```

## Rules

- **A number is never reused.** Counters cannot go down or be deleted. A caller that rolls back leaves a gap, which is allowed.
- **Two callers never get the same number.** The counter row is locked while a number is issued.
- **List entries are never deleted.** Set `is_active = false` instead.
- **Read:** every signed-in user. **Change:** `admin_config.manage_tenant` (configure, L0). Counters change only through `numbering_next()`.
- Every change to `reference_lists` and `numbering_rules` is in the central audit log (WP1).

## Construction-DCOS seed

The migration loads nothing into any company, so the development database (another company) is unchanged. The Construction-DCOS seed:

1. Renames the placeholder company (code MCC) to Construction-DCOS, code DCOS, document prefix OPC, project ID prefix DCOS, USD, Asia/Phnom_Penh.
2. Calls `seed_company_reference()` for it: 59 list entries and 5 numbering rules.

Legal name and VAT TIN are left empty for the owner to fill in on Settings > Company Profile. The company code DCOS was confirmed by the owner on 05 December 2026. Company document codes keep the OPC prefix from OPC-MGT-STD-001.

## Known limits (for later work packages)

- `department_code` is a code, not yet a link: WP3 adds the departments table and the foreign key.
- The lists and rules are read-only on screen. Changes go through a migration or seed until an edit screen is needed.
- Nothing calls `numbering_next()` yet. Project registration (WP4) and document control (v1.1) will use it; the existing `PJR-YYYY-NNN` project code stays in the development database.
- Settings is still gated by `profiles.role = 'admin'`; WP5 moves it to permissions.
