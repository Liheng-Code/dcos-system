# DCOS Departments and Positions (WP3)

| Field | Value |
|---|---|
| Work package | WP3, Construction-DCOS v1.0 (plan section 4, ADR-001 D3) |
| Status | Built locally, 05 December 2026 |
| Migration | `supabase/migrations/20261205105510_core_departments_positions.sql` |
| Seed | `deployments/construction-dcos/supabase/seed.sql` |
| Tests | `supabase/tests/core_departments_positions.test.sql` (31 checks), `apps/web/lib/organization/__tests__/org-structure.test.ts` (10 tests) |
| Screen | Administration > Departments: Organisation chart, Departments, Positions |

## What it adds

The existing `departments` and `positions` tables are extended, not replaced.

| Table | New columns | Rules |
|---|---|---|
| `departments` | `company_id`, `mcodes` (modules owned, M00 to M15), `head_position_id`, `is_active`, `sort_order`, `created_by`, `updated_by` | Code unique in the company in any case, stored in capitals. Parent in the same company. No loops. Head position must be in the department. |
| `positions` | `company_id` (always the department's company), `authority_level` (L1 to L6), `is_active`, `sort_order`, `created_by`, `updated_by` | Code unique in the company in any case. Reports to a position in the same company. No loops. A head position cannot move to another department. |

`company_id` is filled by the database from the user's company (or the only company), so existing screens need not send it.

## Never deleted when in use

| Record | Cannot be deleted while | Instead |
|---|---|---|
| Department | it has staff, positions, sub-departments or teams, or owns a company folder or project section (WP2) | Set inactive |
| Position | staff hold it, other positions report to it, or it heads a department | Set inactive |

An unused record can still be deleted; the delete is in the audit log (WP1).

## The approved organisation

`seed_company_org(company)` loads the 15 departments of ADR-001 D3 and one head position each. It adds only what is missing. A department that already has modules set is left as the company set it.

| Code | Department | Modules | Reports to | Head position | Level |
|---|---|---|---|---|---|
| MGT | Management | M00 | — | MGT-MD Managing Director | L1 |
| BD | Business Development | M01 | MGT | BD-MGR Business Development Manager | L4 |
| TND | Tender | M02 | MGT | TND-MGR Tender Manager | L4 |
| PMO | Project Management | M03, M04 | MGT | PMO-PFM Portfolio Manager | L2 |
| ENG | Engineering | M06 | PMO | ENG-MGR Engineering Manager | L4 |
| PLN | Planning | M05 | PMO | PLN-MGR Planning Manager | L4 |
| QS | QS & Commercial | M08 | MGT | QS-MGR QS & Commercial Manager | L4 |
| PRC | Procurement | M07 | MGT | PRC-MGR Procurement Manager | L4 |
| CON | Construction | M09 | PMO | CON-MGR Construction Manager | L4 |
| QHSE | QA/QC & EHS | M10 | MGT | QHSE-MGR QA/QC & EHS Manager | L4 |
| FIN | Finance | M11 | MGT | FIN-MGR Finance Manager | L4 |
| HR | HR & Administration | M12 | MGT | HR-MGR HR & Administration Manager | L4 |
| IT | IT | M14 | MGT | IT-MGR IT Manager | L4 |
| DC | Document Control | M13 | PMO | DC-MGR Document Control Manager | L4 |
| KM | Knowledge Management | M15 | MGT | KM-MGR Knowledge Manager | L4 |

Each head position reports to the head position of the parent department. Head position names, codes and levels are a proposal: change them on the Positions tab.

The Construction-DCOS seed runs this, then sets the 7 generic departments from the shared migrations (CONST, DESIGN, FINANCE, HSE, OPS, PROC, QA) inactive. They are kept, not deleted.

## WP2 link

`reference_lists.department_code` is now a foreign key to `departments (company_id, department_code)`. A folder or project section must name a real department of its company. A company that already had the WP2 lists gets the approved departments when the migration runs, so the link holds.

## Known limits (for later work packages)

- `department_code` and `position_code` also keep their older database-wide unique constraints. With one company per deployment (ADR-001 D1) this changes nothing.
- Who may change departments and positions is still the existing rule (HR Manager or admin). WP5 moves it to scoped permissions.
- Staff are linked through `profiles.department_id` and `profiles.position_id` until the employee register (WP4).
