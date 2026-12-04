# Changelog

Notable changes to DCOS. Newest first. Dates are when the change was merged or made.
Earlier history is in `git log` and `docs/`.

## Unreleased: Construction-DCOS v1.0 (Organization & Master Data Foundation)

### WP0 Set-up (04 December 2026)
- ADR-001 records the deployment decision (Construction-DCOS gets its own database) and the approved v1.0 scope.
- The full v1.0 plan (assessment, gap analysis, ERD, permissions, backlog with acceptance criteria) is kept in `docs/00-System/Construction-DCOS-v1.0-Plan.md`, exported from the approved Claude Doc.
- Second local Supabase stack for Construction-DCOS: `deployments/construction-dcos`, run with `scripts/construction-db.ps1` (API 56321, Studio 56323, web app on 3300). Same migrations, own empty seed.
- `scripts/db-backup.ps1` takes `-Container` and `-Prefix`, so the new stack is backed up the same way.
- Module manifests carry `mcodes` (M00 to M15 from the master instruction), with a test pinning the mapping.
- This changelog.
