# ADR-QS-001: Duplicate master data in Quantity Surveying

**Status:** Accepted (2026-12-07, all four items: recommended options)
**Date:** 2026-12-07
**Decision owner:** DCOS Product Owner, with the QS and Procurement leads
**Related:** [ADR-MDM-001 Canonical Identity and Scope](../../../01-Master-Data-Standards/01-02-MDM-Master-Data-Management/01-02-04-Decisions-ADR/ADR-MDM-001-Canonical-Identity-and-Scope.md), [QS Module Gap Review](02-05-01-29-QS-Module-Gap-Review-2026-10-30.md)

## Context

A review of every QS tab on 2026-12-07 found facts recorded twice: in QS and in another module, or in two QS tables. The duplicate screens are already fixed:
- One save path for tender addenda, sub-quotes, risks and QTO documents.
- The legacy rate libraries are retired.

The four items below need a source-of-record decision before any code changes. Each lists the options, a recommendation and the migration path. Figures are from the local database on 2026-12-07.

Rule carried over from ADR-MDM-001: keep the UUID keys, do not rewrite transaction foreign keys, and make every merge through a reviewed crosswalk.

---

## D1. Supplier and subcontractor registry

**Today.** Two company registries exist, with no link between them:

| Registry | Used by | Rows |
|---|---|---|
| `dwl_suppliers` (+ `dwl_supplier_profiles`); `vendor_kind` = `material_supplier` or `subcontractor` | QS Supplier Master, Subcontractor Rates, price records | 33 |
| `procurement_suppliers` | Procurement Supplier List, RFQs, POs, and `subcontracts.vendor_id` (Subcon Mgmt) | 5 |

No company name appears in both today. But nothing stops one company being entered twice, once per module. A subcontractor priced in QS (`dwl_suppliers`) cannot be the same record as the one under subcontract (`procurement_suppliers`).

**Options**
- **A. `procurement_suppliers` is the party master.** Add `dwl_suppliers.procurement_supplier_id` (nullable FK) and backfill it by crosswalk. QS then picks from the procurement list when it creates a supplier. `dwl_supplier_profiles` stays QS-specific (price terms, trade).
- **B. `dwl_suppliers` is the master.** Repoint Procurement and Subcon Mgmt to it. This rewrites transaction FKs (POs, subcontracts), which ADR-MDM-001 rules out.
- **C. A new `parties` master** (ADR-MDM-001 decision 4) that both tables link to. This is the long-term target, but it waits on the MDM Phase 2 reconciliation.

**Recommendation: A now, folding into C when MDM Phase 2 lands.** It is additive, keeps every existing FK, and is cheap while the overlap is still zero.

**Migration path**
1. Additive column plus index.
2. A crosswalk report: name and tax-ID matches for QS review.
3. QS create-supplier dialog searches procurement first.
4. Later: a NOT NULL constraint for new rows.

## D2. Contract value and contract type

**Today.** Each project's contract is described in two places:
- **On the project:** `projects.contract_value` / `contract_type`, edited in Project Settings › Contract and read by the Project Overview commercial strip.
- **In the contract register:** `contract_register.contract_value` / `contract_type`, edited in QS › Contract Admin.

Nothing syncs them. On local data the two registered contracts agree on value (3,000,000). But the type fields mean different things:
- `projects.contract_type` is the **pricing basis** (`lump_sum`, …).
- `contract_register.contract_type` is the **contract tier** (`head_contract`, …).

**Options**
- **A. The head contract in `contract_register` owns the value.** Project Settings shows it read-only, with a link to edit in Contract Admin. `projects.contract_value` becomes a value kept in sync by trigger (or a view) for the readers that still use it. While a project has no contract register entry (pre-award), the project field stays editable.
- **B. `projects.contract_value` owns it**, and the register copies it. Variations and claims are recorded against the contract, so this puts the master on the wrong side.

**Recommendation: A.** Also rename the project field's label to "Pricing basis" so it no longer reads as a second contract type. The two type fields stay, since they are different facts.

**Migration path**
1. Trigger on `contract_register` (`head_contract` rows) that updates `projects.contract_value`.
2. A one-off report of projects where the two values differ.
3. UI: Project Settings locks the field once a head contract exists.

## D3. Tender stage

**Today.** A tender's status is held in three places:

| Field | Owner | Values |
|---|---|---|
| `project_precontract_details.tender_stage` | `lib/qs/tender-lifecycle.ts`: drives the pre-contract workspace, gates and price lock | opportunity … awarded / unsuccessful / closed |
| `project_precontract_details.award_status` | legacy; `tender-lifecycle.ts` keeps it in sync | |
| `tender_register.status` | QS Tender Register list | draft, published, invitation, submission, evaluation, awarded, cancelled, closed |

They have already drifted. On local data, every linked tender shows register status `draft`, including 3 whose stage is `awarded` and 1 `unsuccessful`.

**Options**
- **A. `tender_stage` is the master.** `tender-lifecycle.ts` also writes a mapped `tender_register.status` on every transition, as it already does for `award_status`. The register list shows the stage label.
- **B. Retire `tender_register.status`.** Point the register list at `tender_stage` and drop the column later. This needs every reader moved first.

**Recommendation: A, with a one-off backfill.** It is the smallest change, uses the existing sync point, and is additive.

Proposed mapping:

| `tender_stage` | `tender_register.status` |
|---|---|
| opportunity, review, go_no_go | `draft` |
| tendering, internal_review, approval | `submission` |
| submitted, awaiting_result | `evaluation` |
| awarded | `awarded` |
| unsuccessful, closed | `closed` |

A tender register with no linked project keeps its own status.

## D4. What "Payments" means

**Today.** The same label shows two different data sources:
- **Project Overview › Payments** (`components/project/projects/overview/commercial.tsx`) lists certified and paid **progress claims**.
- **QS › Progress Claims › Payments** lists **payment vouchers** (`getQsPaymentVouchers`).

The two can show different amounts for the same project.

**Options**
- **A. Payments means receipts against certified claims.** The Project Overview tab reads payment vouchers, linked to claims, the same way QS does.
- **B. Keep both and relabel:** the project tab becomes "Certified claims"; QS stays "Payments".

**Recommendation: B now, A once vouchers are linked to claims.** B is a label change with no risk. A needs the voucher-to-claim link checked by the `commercial-qs` review, alongside the shared cost-figure definitions (Budget, Committed, Actual, Certified).

---

## Decision record

| Item | Option chosen | Approved by | Date |
|---|---|---|---|
| D1 Supplier registry | A: `procurement_suppliers` is the party master; `dwl_suppliers` links to it | Product Owner | 2026-12-07 |
| D2 Contract value | A: head contract in `contract_register` owns the value; project field synced and read-only once a contract exists; relabel project type "Pricing basis" | Product Owner | 2026-12-07 |
| D3 Tender stage | A: `tender_stage` drives `tender_register.status` via the mapping above, plus a one-off backfill | Product Owner | 2026-12-07 |
| D4 Payments label | B: rename the Project Overview tab "Certified claims" now; switch it to vouchers once they are linked to claims | Product Owner | 2026-12-07 |

### Implementation (2026-12-07, local)

- **D1:** migration `20261207132000_dwl_supplier_procurement_link`.
  - Adds `dwl_suppliers.procurement_supplier_id`, adds it to `dwl_v_suppliers`, and adds the review view `dwl_v_supplier_link_candidates`.
  - The QS supplier dialog (Supplier Master and Subcontractor Rates) has a Procurement supplier picker, and links automatically when the name matches.
- **D2:** migration `20261207131000_project_contract_value_from_register`.
  - A trigger copies the head contract's value to `projects.contract_value`.
  - Project Settings locks the field once a head contract exists, with a link to edit it in Contract Admin.
  - `contract_type` is labelled "Pricing basis".
- **D3:** migration `20261207130000_tender_register_status_from_stage`.
  - A trigger on `project_precontract_details` keeps the register status in step, using the mapping above. It is a trigger rather than app code because database functions also move the stage.
  - The backfill corrected 7 register rows locally.
- **D4:** the project tab is labelled "Certified Claims". Its URL id stays `payments`, and its link points to QS Progress Claims.
