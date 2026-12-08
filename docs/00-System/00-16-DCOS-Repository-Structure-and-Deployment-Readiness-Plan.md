# DCOS Repository Structure and Deployment Readiness Plan

> **Status:** Proposal & Full Inventory (no workspace files modified)  
> **Scope:** Complete repository `d:\dcos-system` across local bootstrap, module development, CI/CD, database stacks, licensing, and deployment

---

## 1. End-to-End Lifecycle Alignment Overview

For a monorepo platform like DCOS to scale cleanly to more modules, more team lanes, and multiple customer deployments (such as `dcos-system` full suite, `construction-dcos`, and future apps like mobile/worker services), **every stage from local start to production deploy must share one source of truth**:

```mermaid
flowchart LR
    S["1. Start & Bootstrap (.env, pnpm, supabase)"] --> D["2. Module Dev (boundaries, manifests, UI/lib)"]
    D --> Q["3. Quality Gates & CI (typecheck, lint, test, directives)"]
    Q --> DB["4. DB Migrations & Seeds (tenant, HQ, deployments)"]
    DB --> P["5. Packaging & Licensing (DCOS_ENABLED_MODULES, @dcos/licensing)"]
    P --> DEP["6. Deploy (Vercel / Docker / Supabase Push)"]
```

Today, the core **module boundary engine** inside `apps/web` is well engineered, but **cross-cutting wiring** (root scripts, `.env` templates, `Dockerfile`, `apps/hq` linting, and `docs/` paths) has drifted across tools and phases. The root `libs/` and `types/` content has since been moved into the QS module, and the duplicate root Vercel config has been removed.

---

## 2. Full Existing Folder Structure (Verified Inventory)

### 2.1 Repository Root (`d:\dcos-system` — 3,673 non-build files)

```text
dcos-system/
├── .backups/                         # Gitignored local DB dumps, patches & logs
│   ├── auto/                         # Scheduled pg_dump backups (dcos_local_*.dump)
│   ├── lanes/procurement-hardening/  # Lane backups
│   ├── 20261014_phase4_retired_project_wizards/
│   ├── pre-merge-qto-docs-20261028_1727/
│   └── prototype/
├── .claude/                          # 116 files — Claude Code config, hooks, agents, skills
│   ├── agents/                       # 19 role agent specs (*.md)
│   ├── hooks/                        # block-db-wipe.ps1
│   ├── skills/                       # 92 files (dbpush, dcos-architecture, domain-*, lanes, perf-check, + dcos-* dupes)
│   ├── CLAUDE.md                     # Detailed project instructions (contains stale doc paths)
│   ├── settings.json
│   └── settings.local.json           # Gitignored personal overrides
├── .codex/                           # 9 files — Codex agent TOML definitions
│   └── agents/
├── .github/                          # 3 files — CI & ownership governance
│   ├── workflows/ci.yml              # Runs check-migrations, check-directives, apps/web + apps/hq checks
│   ├── CODEOWNERS                    # Mirrors apps/web/module-boundaries.mjs
│   └── pull_request_template.md
├── .licensing/                       # 8 files (gitignored) — local dev signing keys, test scripts, tokens
├── .temp/                            # Gitignored — currently contains full worktree copy .temp/construction-wp0/
├── .vscode/                          # 2 files — settings.json + tasks.json (auto-starts `pnpm dev` on folder open)
├── apps/
│   ├── web/                          # 1,868 files — Main Next.js 16 tenant app (port 3100)
│   └── hq/                           # 59 files — DCOS HQ licensing control plane (port 3200)
├── deployments/
│   └── construction-dcos/            # 2 tracked files — isolated Construction-DCOS vertical Supabase overlay (ports 56321-56324)
│       └── supabase/{config.toml,seed.sql}   # migrations/ & functions/ synced at start via scripts/construction-db.ps1
├── docs/                             # 836 files — Enterprise docs (279 filenames duplicated in 99-Archive/)
│   ├── 00-System/                    # 21 files — Vision, Architecture, Coding Convention, Modularisation Plan, SYS-00
│   ├── 01-Master-Data-Standards/     # 21 files — CSI MasterFormat, MDM standards, Naming Conventions
│   ├── 02-Modules/                   # 282 files — 10 business module spec folders (02-01..02-10)
│   ├── 03-Operations-SOP/            # 14 files — 7 SOP folders (03-01..03-07)
│   ├── 04-Templates-Samples/         # 109 files — Hattha Bank Tower reference package
│   ├── 99-Archive/                   # 388 files — early-startup, legacy-structure-backup, Old, Project Example, root-loose-files
│   └── README.md
├── packages/                         # 18 files — pnpm workspace packages
│   ├── licensing/                    # @dcos/licensing (7 files: catalogue, claims, effective, token-format, verify, index)
│   └── scheduling-engine/            # @dcos/scheduling-engine (11 files: CPM, work-calendar, resource-levelling, qaqc, tests)
├── scripts/                          # 37 files — Tooling & ops scripts
│   ├── codemods/                     # extract-service.mjs + names/*.json (7 module maps)
│   ├── licensing/                    # key-file.mjs, new-signing-key.mjs, issue-license.mjs, example-license.json
│   ├── prod-sql/                     # 8 dry-run/run SQL scripts + README.md
│   ├── sql/                          # diagnostic_inv_items.sql
│   ├── ui-snapshot/                  # Before/after browser diff scripts (snapshot.mjs, compare.mjs, etc.)
│   ├── check-directives.mjs          # CI check: "use client"/"use server" must be statement #1 in apps/web
│   ├── check-migrations.mjs          # CI check: unique 14-digit migration timestamps
│   ├── construction-db.ps1           # Syncs migrations/functions & runs Construction-DCOS stack
│   ├── db-backup.ps1 / db-restore.ps1 / supabase-guard.ps1
│   ├── dr-telegram-poll.mjs / generate-task-seeds.mjs
│   ├── module-scorecard.mjs          # Measures UI DB calls, file sizes, test counts per module
│   └── new-lane.ps1                  # Creates module git worktrees in D:\dcos-lanes\ (ports 3001-3003)
├── supabase/                         # 683 tracked/config files — Main tenant Supabase stack (ports 54321-54324)
│   ├── functions/                    # 4 Edge Functions (escalation-check, notify-task, qs-library-embed, qs-library-search) + _shared/
│   ├── migrations/                   # 636 SQL migrations
│   ├── proposed/                     # 2 files (20260921000001_drop_unused_empty_tables.sql, migration_history_repair.md)
│   ├── seeds/                        # 19 seed SQL files
│   ├── snippets/                     # 4 SQL hotfix/reconcile snippets
│   ├── tests/                        # 16 SQL test files (dr_*, planning/, qto_sessions, etc.)
│   └── config.toml
├── temp/                             # Empty directory (duplicate of .temp/)
├── .dockerignore
├── .gitignore
├── AGENTS.md                         # Workspace AI instructions (contains outdated stack/testing claims)
├── CHANGELOG.md
├── Dockerfile                        # Multi-stage Docker build for the web app
├── docker-compose.yml                # Runs local container on port 3000 with dev Supabase defaults
├── package.json                      # Private workspace scripts, Playwright tooling, and Supabase CLI
├── package-lock.json                 # Stray npm lockfile conflicting with pnpm-lock.yaml
├── pnpm-lock.yaml
├── pnpm-workspace.yaml               # workspaces: apps/*, packages/*
```

---

### 2.2 `apps/web` Detailed Structure (1,868 files)

```text
apps/web/
├── app/                              # 532 files (337 page.tsx routes, 163 route.ts API handlers)
│   ├── api/                          # 165 files across 13 top-level segments:
│   │   │                             # admin (9), auth (3), bim (6), dr (23), geo (2), hr (44),
│   │   │                             # inv (44), libraries (3), license (1), mdm (6), planning (14),
│   │   │                             # telegram (9), tenders (1)
│   ├── dashboard/                    # 343 files across 30 top-level segments:
│   │   ├── account/ (20)             # [module: account]
│   │   ├── administration/ (13)      # [core: administration] (except year-end/ -> hr; mdm/ re-exports ../../mdm)
│   │   ├── contracts/ (12)           # [module: qs]
│   │   ├── department/ (1)           # [core: project]
│   │   ├── design/ (27)              # [module: design] (arc/, bim/, coordination/, markup/, mep/, str/)
│   │   ├── documents/ (7)            # [module: document_control]
│   │   ├── hr/ (76)                  # [module: hr]
│   │   ├── hse/ (7)                  # [module: construction]
│   │   ├── insights/ (2)             # [module: reporting]
│   │   ├── inventory/ (27)           # [module: inventory]
│   │   ├── libraries/ (2)            # [UNMAPPED LEGACY] ([sector]/ + broken residential/)
│   │   ├── license/ (1)              # [UNMAPPED] plan-denial notice page
│   │   ├── mdm/ (1)                  # [UNMAPPED DUPLICATE] duplicated at administration/mdm/
│   │   ├── mobile/ (3)               # [UNMAPPED] mobile sync/device placeholder dashboard
│   │   ├── my-tasks/ (1)             # [core: project]
│   │   ├── planning/ (40)            # [module: planning]
│   │   ├── procurement/ (30)         # [module: procurement]
│   │   ├── profile/ (1)              # [UNMAPPED] user profile
│   │   ├── projects/ (2)             # [core: project]
│   │   ├── qaqc/ (3)                 # [module: construction]
│   │   ├── qs/ (26)                  # [module: qs]
│   │   ├── qto/ (4)                  # [module: qs]
│   │   ├── reports/ (3)              # [module: reporting]
│   │   ├── settings/ (1)             # [core: administration]
│   │   ├── site/ (9)                 # [module: construction]
│   │   ├── stakeholders/ (1)         # [core: project]
│   │   ├── subcontractors/ (5)       # [module: qs]
│   │   ├── tasks/ (2)                # [core: project]
│   │   ├── tenders/ (10)             # [module: qs]
│   │   └── wbs/ (4)                  # [core: project] (except lookahead/ -> planning)
│   ├── dr-miniapp/ (2)               # [module: construction] Telegram Daily Report Mini App
│   ├── field/ (3)                    # [module: construction] Offline Field App + manifest.json/route.ts
│   ├── forgot-password/ (1)          # [core] Auth
│   ├── icons/{192,512}/ (2)          # [core] PWA icons
│   ├── modules/ (1)                  # [core] Module Hub
│   ├── portal/programme/[projectId]/ # [module: planning] Public client programme view
│   ├── reset-password/ (1)           # [core] Auth
│   ├── telegram-app/leave/ (7)       # [module: hr] Telegram HR Leave Mini App
│   ├── verify/doc/[id]/ (1)          # [module: document_control] Public document QR verification
│   └── favicon.ico, globals.css, layout.tsx, manifest.ts, page.tsx
├── components/                       # 713 files
│   ├── account/ (20)                 # [account]
│   ├── administration/ (14)          # [core] (incl. license/ [3])
│   ├── auth/ (1)                     # [core]
│   ├── construction/ (39)            # [construction] daily-reporting/ (20), hse/ (6), qaqc/ (5), site/ (8)
│   ├── csi/ (1)                      # [core]
│   ├── dashboard/ (26)               # [core] App shell, sidebar, module-hub, project-context, header-tabs
│   ├── design/ (28)                  # [design] 11 direct + bim/ (17)
│   ├── documents/ (15)               # [document_control] 5 direct + mdr/ (2), submittals/ (4), transmittals/ (4)
│   ├── hr/ (48)                      # [hr] attendance/ (1), employees/ (21), leave/ (17), overtime/ (2), payroll/ (6), telegram/ (1)
│   ├── inventory/ (34)               # [inventory] all 34 files flat
│   ├── landing/ (9)                  # [core]
│   ├── libraries/ (5)                # [LEGACY NON-KEBAB] ImportExportModal.tsx, LibraryCard.tsx, LibraryEditor.tsx, LibraryList.tsx, SectorNav.tsx
│   ├── naming/ (7)                   # [core]
│   ├── planning/ (132)               # [planning] 115 direct files + 10 small subdirs (1-4 files each)
│   ├── procurement/ (42)             # [procurement] all 42 files flat
│   ├── project/ (95)                 # [core] projects/ (31), scurve/ (1), stakeholders/ (9), tasks/ (6), wbs/ (48 — 4 files owned by planning)
│   ├── qs/ (127)                     # [qs] 78 direct files (~45 dwl-* flat) + qto/ (13) + tenders/ (36)
│   ├── report-kit/ (7)               # [core] charts/ (4), layout/ (3)
│   ├── reporting/ (4)                # [reporting] insights/ (4)
│   ├── settings/ (12)                # [core]
│   ├── ui/ (23)                      # [core] shadcn/ui primitives
│   ├── work-library/ (23)            # [core] Construction Work Library UI
│   └── pwa-register.tsx
├── contexts/ (3)                     # license-context.tsx [core], module-settings-context.tsx [core], planning-permissions-context.tsx [planning]
├── eslint-rules/ (1)                 # module-boundaries.mjs
├── hooks/ (12)                       # 7 core hooks + 5 module hooks (use-*-permissions, use-bim-viewer, use-qs-library-search) + 1 non-kebab (useLibrary.ts)
├── lib/                              # 577 files
│   ├── account/ (2)                  # [account]
│   ├── admin-users/ (5)              # [core]
│   ├── administration/ (1)           # [core]
│   ├── auth/ (4)                     # [core]
│   ├── construction/ (47)            # [construction] daily-reporting/, site/, qaqc-service.ts
│   ├── dashboard/ (1)                # [core]
│   ├── design/ (11)                  # [design] bim/ + nav/queries
│   ├── documents/ (3)                # [document_control]
│   ├── email/ (1)                    # [core]
│   ├── hr/ (46)                      # [hr] __tests__/, telegram/, services
│   ├── inventory/ (4)                # [inventory] inv-service.ts (2,543 lines)
│   ├── licensing/ (15)               # [core] __tests__/ + runtime enforcement
│   ├── mdm/ (3)                      # [core]
│   ├── mobile/ (1)                   # [core]
│   ├── modules/ (21)                 # [core] manifests/ (12), __tests__/ (5), deployment.ts, features.ts, registry.ts, release.ts, types.ts
│   ├── naming/ (1)                   # [core]
│   ├── notifications/ (1)            # [core]
│   ├── planning/ (156)               # [planning] 58 direct files + 11 subdirs (activity-library/, boq-programme/, sync/, __tests__/, etc.)
│   ├── procurement/ (17)             # [procurement] __tests__/ (6) + services
│   ├── profile/ (1)                  # [core]
│   ├── project/ (42)                 # [core] projects/, stakeholders/, tasks/, wbs/
│   ├── qs/ (68)                      # [qs] 28 direct + qto/ (35) + __tests__/ (5)
│   ├── reporting/ (3)                # [reporting]
│   ├── settings/ (1)                 # [core]
│   ├── supabase/ (4)                 # [core] client.ts, server.ts, in-chunks.ts, database.types.ts (32,842 lines)
│   ├── work-library/ (25)            # [core] __tests__/ (8) + services
│   ├── __tests__/ (7)                # [core]
│   └── 34 direct files at lib/ root  # Core utilities & shared services (api-error.ts, utils.ts, permissions.ts, wbs-*, project-*, etc.)
├── public/ (7)                       # SVGs, sw.js, web-ifc.wasm
└── Configs & Envs                    # .env.example, .env.local, .env.local.remote-backup, .env.production,
                                      # CLAUDE.md, README.md, components.json, eslint.config.mjs, eslint-suppressions.json,
                                      # module-boundaries.mjs, module-deployment.mjs, next.config.ts, package.json,
                                      # postcss.config.mjs, proxy.ts, tsconfig.json, vercel.json, vitest.config.ts
```

---

### 2.3 `apps/hq` (59 files) & `packages/` (18 files)

```text
apps/hq/
├── app/
│   ├── (console)/                    # audit, keys, licenses/[[id]|new], plans, tenants/[[id]|new], page.tsx
│   ├── actions/                      # catalogue.ts, licenses.ts, result.ts, tenants.ts
│   ├── login/page.tsx
│   └── globals.css, layout.tsx
├── components/                       # 9 flat kebab-case files (charts, key-forms, license-*, plan-editor, sidebar, tenant-forms, topbar, ui)
├── lib/                              # 9 files + signing/ + __tests__/ (4 test files)
├── scripts/                          # create-hq-user.mjs, seed-demo.mjs
├── supabase/                         # config.toml, seed.sql, migrations/ (3 SQL files)
└── .env.local, .env.local.example, next.config.ts, package.json, postcss.config.mjs, proxy.ts, tsconfig.json, vitest.config.ts

packages/
├── licensing/                        # @dcos/licensing (src/{catalogue,claims,effective,index,token-format,verify}.ts)
└── scheduling-engine/                # @dcos/scheduling-engine (src/ + __tests__/)
```

---

## 3. Critical Alignment Gaps Across the Lifecycle ("Start → Deploy")

| Stage | Current Break / Drift | Impact on Scalability |
|---|---|---|
| **1. Start / Bootstrap** | • Root `package-lock.json` still coexists with `pnpm-lock.yaml`<br>• Generic root quality scripts still target `apps/web`; explicit HQ build/typecheck/test aliases now exist<br>• `apps/web/.env.example` vs `apps/hq/.env.local.example` (while docs tell devs to copy `.env.local.example` for `web`)<br>• Stray `temp/` directory remains | New engineers or automated runners may hit conflicting lockfiles, wrong env template names, or incomplete workspace commands. |
| **2. Development & Boundaries** | • Legacy Libraries code has been moved under QS paths, but needs follow-up feature/schema review<br>• Module-owned hooks/contexts sit in global `hooks/` & `contexts/`, and 4 Planning files sit inside `components/project/wbs/`<br>• `components/planning/` (115 direct) & `components/qs/` (78 direct) are overcrowded; 39 files > 800 lines | Adding new modules or assigning module lanes requires touching core folders (`hooks/`, `contexts/`, `components/project/wbs/`) and maintaining fragile per-file exceptions in `module-boundaries.mjs` and `CODEOWNERS`. |
| **3. Quality Gates & CI** | • [ci.yml](../../.github/workflows/ci.yml) does **not** run ESLint on `apps/hq` or `packages/*` (`apps/hq/package.json` has no `lint` script or `eslint.config.mjs`)<br>• `scripts/check-directives.mjs` only checks `apps/web`, not `apps/hq`<br>• `tmp-e2e-*.test.ts` untracked inside `__tests__/`<br>• 233 ESLint suppressions across 187 files; 74 UI DB calls remain | `apps/hq` and shared `packages/*` can ship lint errors or `"use client"` directive bugs undetected; root `pnpm lint` / `pnpm typecheck` gives false confidence by skipping `hq` and `packages`. |
| **4. Database & Multi-Stack** | • Three Supabase stacks (`supabase/` root, `apps/hq/supabase/`, `deployments/construction-dcos/supabase/`) live in inconsistent hierarchy levels<br>• Root seed names now use `seed_*` for data loads and `sample_*` for project fixtures; reset order is explicit in `supabase/config.toml` | Hard to reason about which DB owns which app/deployment as more customer verticals or apps (e.g. mobile) are added. |
| **5. Packaging & Deploy** | • Vercel config is now kept only under `apps/web/`, matching the configured Root Directory<br>• Docker now installs all workspace manifests and builds Next.js standalone output; runtime service-role credentials are no longer baked into the image<br>• Some `/dashboard/*` routes (`license`, `mdm`, `mobile`, `profile`) still need manifest coverage; `/dashboard/mdm` duplicates `/dashboard/administration/mdm` | Remaining unmapped routes can bypass module deployment gating (`DCOS_ENABLED_MODULES`) and manifest-driven governance. |
| **6. Docs & Agent Standards** | • 3 standards docs contradict each other (`Vite` vs `Next.js 16`, `PascalCase` vs `kebab-case` filenames, `No Vitest`/`No Zustand` vs actual repo)<br>• 23 files + `.gitignore` link to deleted `01-DCOS-Foundation/` & `04-Business-Modules/` paths<br>• 135 docs with spaces/`#`/`()` and 279 overlapping filenames in `docs/99-Archive/` | AI agents and new developers receive contradictory rules on naming, testing, state, and doc locations. |

---

## 4. Proposed Scalable Target Structure (Start → Deploy)

### 4.1 Design Principles for Scale
1. **Strict Monorepo Topology**: Every runnable app lives in `apps/*`, every shared library/contract/types lives in `packages/*`, and every deployment target config lives in `deployments/*`. Nothing executable or importable sits loose in root (`libs/`, `types/` eliminated).
2. **One Standardized App Internal Layout**: Both `apps/web` and future apps use uniform conventions:
   - `kebab-case` for all `.ts`/`.tsx` filenames and directories (except Next.js special tokens `[id]`, `(group)`, `__tests__`).
   - Every business module owns its vertical slice cleanly:
     - `app/dashboard/<module>/...` & `app/api/<module>/...`
     - `components/<module>/<subfeature>/...` (no folder > ~20–25 direct files; group subfeatures like `qs/dwl/`, `planning/gantt/`, `planning/sheet/`)
     - `lib/<module>/<subfeature>/...` (services, queries, schemas, types, hooks, contexts, `__tests__/`)
3. **One Root-to-Deploy Command Graph**: Root `package.json` orchestrates workspace-wide `dev`, `build`, `lint`, `typecheck`, `test`, and `db:*` via `pnpm -r` / `--filter`, matching CI step-for-step.
4. **Manifest-Complete Routing**: Every route under `/dashboard/*` either belongs to a registered manifest (`project`, `administration`, or a business module) or lives in explicit `PUBLIC_ROUTES` / `PLATFORM_SYSTEM_ROUTES` tested by `boundaries.test.ts`.
5. **Single Source of Truth for Standards & AI Tooling**: `AGENTS.md` is the AI-neutral project entry point. Tool-specific behavior remains under `.claude/` and `.codex/`; `.agents/skills` is retired because it is only a duplicate skill mirror.

---

### 4.2 Proposed Target Folder Tree

```text
dcos-system/
├── .github/
│   ├── workflows/
│   │   ├── ci.yml                    # Runs workspace-wide: migrations, directives, typecheck, lint, test, build
│   │   └── deploy-preview.yml        # Optional per-deployment / per-app preview workflow
│   ├── CODEOWNERS                    # Auto-verified in tests against module-boundaries.mjs
│   └── pull_request_template.md
├── .claude/                          # Claude-specific tool config, hooks, agents, and skills
├── .codex/                           # Codex-specific agent adapters
├── .vscode/                          # settings.json + tasks.json (aligned to workspace scripts)
│
├── apps/
│   ├── web/                          # Main tenant Next.js 16 app (port 3100)
│   │   ├── app/
│   │   │   ├── (auth)/               # Optional route group: login/root, forgot-password, reset-password
│   │   │   ├── (external)/           # Optional route group: dr-miniapp, field, portal, telegram-app, verify
│   │   │   ├── api/                  # Consistent module prefixes: admin, auth, construction (or dr), design (or bim), hr, inventory, mdm, planning, qs, geo, license
│   │   │   └── dashboard/            # Every segment mapped in lib/modules/manifests/ (no unmapped duplicates)
│   │   │       ├── account/
│   │   │       ├── administration/   # Includes users, roles-permissions, license, mdm (single canonical route), work-library, etc.
│   │   │       ├── construction/     # Or keep site/, qaqc/, hse/ mapped cleanly in manifest
│   │   │       ├── design/
│   │   │       ├── documents/
│   │   │       ├── hr/
│   │   │       ├── inventory/
│   │   │       ├── planning/         # Includes lookahead/ (moved or clearly owned)
│   │   │       ├── procurement/
│   │   │       ├── profile/          # Mapped under core `project` or `administration`
│   │   │       ├── projects/         # + wbs/, tasks/, my-tasks/, department/, stakeholders/
│   │   │       ├── qs/               # + tenders/, qto/, contracts/, subcontractors/
│   │   │       ├── reports/          # + insights/
│   │   │       └── settings/
│   │   ├── components/
│   │   │   ├── <core>/               # ui/, dashboard/, project/, report-kit/, administration/, auth/, landing/, naming/, settings/, csi/, work-library/
│   │   │   └── <module>/             # Standardized subfeature grouping:
│   │   │       ├── account/
│   │   │       ├── construction/{daily-reporting,hse,qaqc,site}/
│   │   │       ├── design/{arc,bim,mep,str,shared}/
│   │   │       ├── documents/{mdr,submittals,transmittals}/
│   │   │       ├── hr/{attendance,employees,leave,overtime,payroll,telegram}/
│   │   │       ├── inventory/{adjustments,grns,items,mrs,returns,stocktakes,stores,tools,transfers,shared}/
│   │   │       ├── planning/{activity-library,boq-programme,calendars,cost-plan,delay,gantt,overview,readiness,reports,resources,sheet,sync}/
│   │   │       ├── procurement/{boq,invoice-matches,po,pr,rfq,suppliers,settings}/
│   │   │       ├── qs/{boq,claims,cost-control,dwl,qto,tenders,variations}/
│   │   │       └── reporting/
│   │   ├── lib/
│   │   │   ├── <core>/               # auth/, admin-users/, dashboard/, licensing/, mdm/, modules/, naming/, notifications/, project/, settings/, supabase/, work-library/, shared utils
│   │   │   └── <module>/             # Mirrors components/<module>/; holds module hooks/contexts + queries + services + public.ts + __tests__/
│   │   ├── contexts/                 # Core app-wide contexts ONLY (license-context, module-settings-context)
│   │   ├── hooks/                    # Core hooks ONLY (module hooks co-located in lib/<module>/ or components/<module>/)
│   │   ├── eslint-rules/
│   │   ├── public/
│   │   ├── .env.example              # Matches onboarding docs
│   │   ├── module-boundaries.mjs
│   │   ├── module-deployment.mjs
│   │   ├── next.config.ts            # `output: "standalone"` if Docker deploy is kept
│   │   ├── package.json
│   │   ├── proxy.ts
│   │   ├── README.md                 # Real DCOS Web app README (not create-next-app boilerplate)
│   │   └── vitest.config.ts
│   │
│   └── hq/                           # Licensing control plane Next.js 16 app (port 3200)
│       ├── app/
│       ├── components/
│       ├── lib/
│       ├── scripts/
│       ├── supabase/                 # Isolated HQ database
│       ├── .env.example              # Normalized from .env.local.example
│       ├── eslint.config.mjs         # Added so CI lints apps/hq too
│       ├── next.config.ts
│       ├── package.json              # Adds `lint` script
│       └── vitest.config.ts
│
├── packages/                         # Shared workspace packages (all cross-app code & types live here)
│   ├── config/                       # Optional future shared eslint/tsconfig presets
│   ├── licensing/                    # @dcos/licensing (entitlements, token format, claims, verify)
│   ├── scheduling-engine/            # @dcos/scheduling-engine (pure TS CPM & levelling engine)
│
├── supabase/                         # Shared tenant Supabase backend (ports 54321-54324)
│   ├── config.toml
│   ├── functions/                    # Edge Functions + _shared/
│   ├── migrations/                   # Flat as required by Supabase CLI; enforced `YYYYMMDDHHMMSS_<module>_<what>.sql`
│   ├── seeds/                        # Standardized naming: `00_<scope>_<name>.sql` or `<module>_<name>.sql`
│   ├── snippets/                     # Manual admin/hotfix SQL
│   └── tests/                        # pgTAP / SQL verification tests
│
├── deployments/                      # Per-customer / per-vertical deployment profiles
│   ├── construction-dcos/            # Example vertical deployment (ports 56321-56324)
│   │   ├── deployment.env.example    # Declares DCOS_ENABLED_MODULES, DCOS_DEPLOYMENT_ID, etc.
│   │   └── supabase/                 # config.toml + seed.sql (migrations/functions synced by script)
│   └── README.md                     # How to add a new deployment profile
│
├── scripts/                          # Root automation (cleanly grouped)
│   ├── ci/                           # check-directives.mjs (scans all apps/*), check-migrations.mjs, module-scorecard.mjs
│   ├── db/                           # db-backup.ps1, db-restore.ps1, supabase-guard.ps1, construction-db.ps1
│   ├── dev/                          # new-lane.ps1, dr-telegram-poll.mjs, ui-snapshot/
│   ├── licensing/                    # new-signing-key.mjs, issue-license.mjs, key-file.mjs
│   ├── codemods/                     # extract-service.mjs, names/*.json
│   └── sql/                          # prod-sql/ + diagnostic queries
│
├── docs/                             # Strict SYS-00 compliant documentation
│   ├── 00-System/                    # Updated Architecture, Coding Convention, Naming, Modularisation, Onboarding
│   ├── 01-Master-Data-Standards/
│   ├── 02-Modules/                   # 1:1 with module keys; binaries in local _assets/; kebab-case filenames
│   ├── 03-Operations-SOP/
│   ├── 04-Templates-Samples/
│   └── 99-Archive/                   # Only truly retired unique docs (no 279-file duplicate of 02-Modules/)
│
├── .dockerignore
├── .gitignore
├── AGENTS.md                         # Single accurate AI/dev entrypoint synced with CLAUDE.md
├── CHANGELOG.md
├── Dockerfile                        # Copies workspace manifests and builds Next.js standalone output
├── docker-compose.yml
├── package.json                      # Private workspace root with app scripts and shared tooling
├── pnpm-lock.yaml                    # Single lockfile (package-lock.json removed)
└── pnpm-workspace.yaml
```

---

## 5. How the Proposed Structure Aligns End-to-End ("Starting → Deploy")

### Step 1: Starting Locally (Day-1 Onboarding & Multi-Lane Dev)
- **Single Package Manager**: Remove `package-lock.json` and root `dependencies`; enforce `packageManager` in root `package.json` so `pnpm install --frozen-lockfile` behaves identically on Windows dev laptops, `new-lane.ps1` worktrees, Docker, and GitHub Actions.
- **Uniform `.env.example`**: Rename `apps/hq/.env.local.example` → `apps/hq/.env.example` (matching `apps/web/.env.example`), update `AGENTS.md` / `CLAUDE.md` / `00-07-DCOS-Developer-Onboarding.md` to reference the exact path, and keep `deployments/<name>/deployment.env.example` for vertical stacks.
- **Workspace Root Commands**: Wire root `package.json` so `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build` run across `apps/web`, `apps/hq`, and `packages/*` (`pnpm -r run ...`), while `pnpm dev` / `pnpm dev:hq` / `pnpm dev:construction` start specific profiles cleanly.

### Step 2: Module Development & Scalability
- **True Vertical Ownership Inside `apps/web`**: Move module hooks (`use-*-permissions.ts`, `use-bim-viewer.ts`, `use-qs-library-search.ts`) and `planning-permissions-context.tsx` into their owning `lib/<module>/` folders. Move Planning's 4 views out of `components/project/wbs/` into `components/planning/`. That makes `MODULE_PATHS` in `module-boundaries.mjs` and `.github/CODEOWNERS` pure folder-level rules with minimal per-file exceptions.
- **Subfeature Folders Eliminate Flat Bloat**: Splitting `components/qs/dwl-*` → `components/qs/dwl/`, and `components/planning/` (`115` flat files) into `{gantt,sheet,activity-library,calendars,...}/` keeps every directory scannable (< 25 files) and makes future package extraction (`packages/<domain>`) mechanical.
- **Scaling to New Apps (e.g., Native Mobile / Worker)**: Because shared contracts live in `packages/*` (never root `libs/` or `types/`), any new app in `apps/mobile` or `apps/worker` consumes `@dcos/licensing`, `@dcos/scheduling-engine`, or a new `@dcos/contracts` package immediately via `workspace:*`.

### Step 3: CI & Pre-Deploy Verification
- **CI Covers Everything**:
  - `scripts/ci/check-migrations.mjs` validates all `supabase/migrations/` and `apps/hq/supabase/migrations/`.
  - `scripts/ci/check-directives.mjs` scans **both** `apps/web` and `apps/hq`.
  - `apps/hq` gets `eslint.config.mjs` + `lint` script; `packages/*` get `typecheck` + `test` scripts.
  - `boundaries.test.ts` additionally verifies that **every** `/dashboard/*` route segment is accounted for in either a module manifest or an explicit core route list (preventing unmapped routes like `/dashboard/libraries` or duplicate `/dashboard/mdm`).

### Step 4: Database & Environment Governance
- **Three Clear DB Ownership Tiers**:
  - `supabase/` → Core multi-tenant DCOS platform database.
  - `apps/hq/supabase/` → Vendor licensing control plane (`dcos-hq`).
  - `deployments/<vertical>/supabase/` → Vertical deployment overlays (e.g. `construction-dcos`) synced cleanly from `supabase/migrations/` + `supabase/functions/`.
- **Clean Seeds**: Standardize `supabase/seeds/` naming (`<scope>_<purpose>.sql`) and remove stale `proposed/` / `snippets/` once applied.

### Step 5: Build, Packaging & Deployment
- **Vercel Deployment Alignment**: The Vercel Root Directory is `apps/web`; keep its `vercel.json` and do not duplicate that config at the repository root. Keep separate Vercel project config for `apps/hq`.
- **Docker Deployment Alignment**: The `Dockerfile` copies all workspace package manifests before frozen install and uses `output: "standalone"` in `apps/web/next.config.ts`. Local env files are excluded from the build context; the service-role key is passed as a temporary BuildKit secret during build and supplied at container runtime, not stored in image layers.
- **Release & Module Selection Alignment**:
  1. **Compile/Route level**: `DCOS_ENABLED_MODULES` (`module-deployment.mjs` + `next.config.ts`)
  2. **Feature Rollout level**: `RELEASED` (`lib/modules/release.ts`) + `nav_item_settings`
  3. **Commercial Entitlement level**: `@dcos/licensing` + `proxy.ts` (`DCOS_LICENSE_MODE`)
  With every `/dashboard/*` and `/api/*` route registered in `MODULE_PATHS` and manifests, all three gates cover 100% of routes consistently.

---

## 6. Recommended Execution Order (Awaiting Your Approval)

| Phase | Scope | Risk | Reversible? |
|---|---|---|---|
| **Phase 1 — Hygiene & Build/CI Fixes** | Remaining: remove `package-lock.json`, review/remove empty `temp/`, and `.env.local.remote-backup`; update stale doc paths in code/comments/`.gitignore`; add HQ lint and broaden root quality scripts | Low | Yes |
| **Phase 2 — Standards & Docs Consolidation** | Align `AGENTS.md`, `CLAUDE.md`, `00-06-DCOS-Coding-Convention.md`, `docs/01-Master-Data-Standards/01-03-Naming-Conventions/01-03-01-DCOS-Naming-Convention-Standard.md`; remove the retired `.agents/skills` mirror and keep tool-specific adapters under `.claude/` and `.codex/`; clean `docs/` filenames & prune duplicate `99-Archive/legacy-structure-backup/` | Low | Yes |
| **Phase 3 — Legacy Cleanup & Route/Boundary Alignment** | Review the migrated Libraries feature/schema; deduplicate `/dashboard/mdm`, resolve singular/plural route pairs with `next.config.ts` redirects, move module hooks/contexts into `lib/<module>/` | Medium (URL redirects & imports) | Yes (`git mv`) |
| **Phase 4 — Subfolder & Large-File Refactoring** | Group `components/qs/dwl/`, `components/planning/*`, `components/procurement/*`, `components/inventory/*`; split 39 files > 800 lines; drain remaining 74 UI DB calls & 233 ESLint suppressions module-by-module | Medium (staged per module with `ui-snapshot` verification) | Yes (`git mv`) |

> **Next Step:** Tell me which phases (or specific items) you approve, plus your preference on the 3 open choices:
> 1. Should `docs/99-Archive/legacy-structure-backup/` (279 duplicate filenames) be **removed** (since Git history retains it) or kept?
