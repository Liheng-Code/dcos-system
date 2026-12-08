# AGENTS.md

This is the AI-neutral workspace entry point for DCOS.

## Canonical Project Standards

- Coding and naming: `docs/00-System/00-06-DCOS-Coding-Convention.md`
- Module ownership and boundaries: `apps/web/module-boundaries.mjs`
- Deployment and module selection plan:
  `docs/00-System/00-16-DCOS-Repository-Structure-and-Deployment-Readiness-Plan.md`
- Documentation structure: `docs/`

Tool-specific instructions live separately:

- Claude Code: `.claude/CLAUDE.md`, `.claude/agents/`, `.claude/skills/`
- Codex: `.codex/agents/`

Do not duplicate project rules between these locations. Update this file only
for AI-neutral project entry rules.

## Technology

- Next.js 16 App Router
- React 19
- TypeScript
- Tailwind CSS 4
- shadcn/ui
- Supabase PostgreSQL/Auth/Storage
- pnpm workspace
- Vitest

## Repository Layout

```text
apps/web/       Tenant Next.js application
apps/hq/        Licensing control-plane Next.js application
packages/       Shared workspace packages
supabase/       Tenant database migrations and seeds
docs/           Project documentation
scripts/        Development, database, and release scripts
deployments/    Deployment-specific overlays
```

## Module Boundaries

- Use `components/<module>/` and `lib/<module>/` for module code.
- Keep core shared code in explicitly owned core folders.
- Read `apps/web/module-boundaries.mjs` before cross-module imports.
- Add route and folder ownership to the module manifest and boundary registry.
- Do not add boundary-suppression exceptions for imports that can use a public API.

## Commands

Run workspace commands from the repository root:

```powershell
pnpm dev
pnpm dev:hq
pnpm typecheck
pnpm lint
pnpm test
pnpm build
docker compose --env-file apps/web/.env.local up --build
```

The default `lint`, `typecheck`, `test`, and `build` commands target `apps/web`.
Use `pnpm build:hq`, `pnpm typecheck:hq`, and `pnpm test:hq` for `apps/hq`.
The web app runs on port 3100 locally and port 3000 in Docker. The HQ app runs
on port 3200.

## Database Safety

Work against local Supabase stacks only:

```text
Tenant DB: http://127.0.0.1:54321
HQ DB:     http://127.0.0.1:55321
```

- Never connect to, migrate, pull, or push to production.
- Never run `supabase stop --no-backup` or `supabase db reset`.
- Do not use a database wipe command unless the user explicitly requests it in
  the current conversation.
- Test migrations in a transaction before applying them.
- Tenant migrations belong in `supabase/migrations/`.
- HQ migrations belong in `apps/hq/supabase/migrations/`.

## Change Verification

Use the smallest relevant verification set:

```powershell
cd apps/web
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

For database changes, follow the migration checks described in
`.claude/CLAUDE.md`.
