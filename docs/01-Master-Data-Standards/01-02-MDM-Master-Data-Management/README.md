# DCOS Master Data Management

This folder contains the MDM catalogue, standards, decisions, and implementation planning documents.

## Current MDM documents

| Document | Purpose | Status |
|---|---|---|
| [DCOS-MDM-STD-001](./01-02-03-MDM-STD-001-Standard/DCOS-MDM-STD-001.md) | Enterprise master data governance and controls | Draft for owner review |
| [DCOS-MDM-CAT-001](./01-02-01-MDM-CAT-001-Catalogue/DCOS-MDM-CAT-001.md) | Master data entities and scope catalogue | Draft |
| [DCOS-MDM-COD-001](./01-02-02-MDM-COD-001-Coding/DCOS-MDM-COD-001.md) | Business code and naming patterns | Draft for standardization |

The proposed Master Data Dictionary (DIC-001), Governance & Responsibility (GOV-001), and Procedures (PRO-001) are future document families; no current files are published for them.

## Implementation planning

See [01-02-05 Implementation Planning](./01-02-05-Implementation-Planning/README.md) for the phased plan and current-state work.

## Decisions

- [ADR-MDM-001 — Canonical Identity and Scope](./01-02-04-Decisions-ADR/ADR-MDM-001-Canonical-Identity-and-Scope.md) — proposed for owner ratification.
- [ADR-MDM-002 — Business Codes and Legacy Migration](./01-02-04-Decisions-ADR/ADR-MDM-002-Business-Codes-and-Legacy-Migration.md) — proposed for owner ratification.

- [MDM Phase 1 Supabase migration](../../../supabase/migrations/20261022160000_mdm_governance_foundation.sql) — tenant registry, request/event tables, RLS, permission seeds, and transactional governance RPCs (applied and acceptance-checked locally; hosted promotion remains gated).

The coding proposals in COD-001 and ADR-MDM-002 have not been reconciled with the existing document marked Approved in [01-03 Naming Conventions](../01-03-Naming-Conventions/README.md). Do not treat either set of conflicting code patterns as superseding the other until the owner confirms the governing standard.
