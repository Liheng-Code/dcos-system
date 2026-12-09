# DCOS Staging Environment Plan (Phase 1)

> **Status:** Planned, not started. Drafted 2026-12-08 for later implementation.
> **MDR:** 02.06 Infrastructure Architecture. The finished setup feeds 09.04 Staging Environment Setup and 09.14 Environment Access Register.
> **Diagram:** [00-26-05-06 Infrastructure and Deployment](./00-26-05-06-DCOS-Infrastructure-and-Deployment.drawio.svg), the dashed "Staging / UAT" group.
> **Owner decision (2026-12-08):** staging is a **free-tier Supabase project**.

## 1. Why

Today there are only two places where DCOS runs: each developer's local machine and production. Every database migration and every release goes straight from local to production. A staging copy gives one safe place to:

- push migrations first and see them succeed on a real Supabase project;
- let users test a change (UAT) through a Vercel preview link before it reaches production;
- rehearse disaster recovery without touching production (see [00-26-05-08](./00-26-05-08-DCOS-Disaster-Recovery-Plan.md)).

## 2. Where we start from (as built, 2026-12-08)

| Item | Today |
|---|---|
| Production DB | Supabase project `swyhplzjhdypvkhstpgp`, region ap-northeast-2 (Seoul), PostgreSQL 17 |
| Production app | Vercel project `dcos-system-web` (Hobby plan, region icn1), production tracks `main` |
| Vercel previews | **Switched off** on purpose: Ignored Build Step = "only build production", and the server-side secrets were removed from the Preview environment, so a preview can never reach the production database |
| Migrations to production | `/dbpush` skill (`.claude/skills/dbpush/SKILL.md`), always against the `--linked` production project, after an owner confirmation |
| CI | `.github/workflows/ci.yml` (lint, types, tests, build) on every pull request |
| Backups | Nightly to Cloudflare R2 (`prod-backup.yml`), restore tested weekly (`restore-verify.yml`) |

## 3. Target

```
pull request ──► CI ──► Vercel preview ──► staging Supabase (test data)
                         │ (UAT by users)
merge to main ──► Vercel production ──► production Supabase (real data)

/dbpush staging    ──► staging DB    (first)
/dbpush production ──► production DB (only after staging passed UAT)
```

## 4. Decisions to keep

1. **No production personal data in staging.** Staging gets the schema from migrations plus test data from seed files. If realistic volumes are ever needed, use an anonymised subset, never a copy of the production backup.
2. **Same region as production** (Seoul), so timings and behaviour match.
3. **Production stays the `--linked` project.** Staging is reached with an explicit connection string (`--db-url`), so leaving the target out can never reach production by accident.
4. **No production bots or AI keys in staging.** The Telegram bots (@DCOSNotifyBot, @dcos_Attendance_bot, @DCOSSiteReport_Bot) must never get staging webhooks. Leave `TELEGRAM_*` and `GEMINI_API_KEY`/`ANTHROPIC_API_KEY` unset in Preview, or register separate test bots and keys later.

## 5. Free-tier limits to accept

| Limit | Effect | How we live with it |
|---|---|---|
| Pauses after about 7 days without activity | Preview links fail until it wakes | Resume it from the Supabase dashboard before a UAT round (takes a minute or two) |
| 500 MB database, 1 GB file storage | Enough for seeds and a demo project | Don't load production-size data |
| At most 2 active free projects per organisation | Staging may use the last free slot | If production is on the same free organisation, a DR rehearsal needs staging paused first (see 00-26-05-08) |
| No automatic backups | Staging data can be lost | Fine: it is rebuilt from migrations and seeds |

## 6. Steps

Owner = clicks in a web console. Claude = repository changes, each committed only after owner approval.

| # | Who | Step | Done when |
|---|---|---|---|
| 1 | Owner | Create Supabase project **`dcos-staging`**, region **Northeast Asia (Seoul)**, Free plan. Save its database password in the safe note (never in chat). | Project shows "Healthy" |
| 2 | Owner | Copy from the staging project: Project URL, anon (publishable) key, service-role (secret) key, and the **Session pooler** connection string. Keep them in the safe note. | Four values saved |
| 3 | Owner | On the development PC, create `supabase/.env.staging.local` (ignored by git through the `.env.*.local` rule) with one line: `STAGING_DB_URL=<session pooler string>` | File exists, not shown in `git status` |
| 4 | Claude | Extend `/dbpush` with a target: `/dbpush staging` (default) uses `--db-url $STAGING_DB_URL`; `/dbpush production` keeps today's `--linked` flow and adds the question "Has staging passed UAT?" to the step-5 confirmation. Also add the same backup guard and dry run for staging. | Skill updated and reviewed |
| 5 | Claude + owner | First `/dbpush staging`: all migrations applied to the empty staging DB. The storage buckets are created by migrations (documents, qto-files, material-photos, bim-models, task-attachments) and the three `pg_cron` jobs too. | `migration list` against staging shows every local migration applied |
| 6 | Claude | Prepare `supabase/seeds/staging/` with a staging seed set: master libraries (activity library, norms, cost items, templates) and the demo project. **Review `seed_staff_list.sql` and `seed_demo_users.sql` first**: they hold real staff names and a shared demo password; staging should use fictional users or change that password. | Seed set reviewed by owner |
| 7 | Claude + owner | Load the seed set into staging with `psql "$STAGING_DB_URL" -f ...` (never through `--linked`). Create 3–5 test logins (admin, project manager, site staff) for UAT. | Logging in to a preview with a test account works |
| 8 | Owner | Vercel → Settings → Environment Variables, **Preview** environment only: set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` to the staging values. The two `NEXT_PUBLIC_*` variables could not be edited on 2026-12-08 (stored as Secret); delete the Preview copy and add it again. Leave `TELEGRAM_*`, AI keys and `APP_URL` unset for Preview. | Preview variables point at the staging URL |
| 9 | Owner | Vercel → Settings → Git → Ignored Build Step: switch from "only build production" back to "automatic", so pull requests get preview links. Keep Vercel Authentication on, so only team members can open previews. | A new pull request shows a Vercel preview link |
| 10 | Owner | Open the preview link, sign in with a test account, and check in the browser's Network tab that requests go to the **staging** Supabase URL, not `swyhplzjhdypvkhstpgp`. | Confirmed, with a screenshot kept |
| 11 | Claude | Edge functions: `supabase functions deploy --project-ref <staging ref>` for the functions that UAT needs (escalation-check, notify-task, qs-library-embed, qs-library-search), with test secrets only. Optional; only when a UAT round needs them. | Functions listed on staging |
| 12 | Claude | Documentation: write 09.04 Staging Environment Setup and 09.14 Environment Access Register (who can open which environment), flip the staging group in diagram 00-26-05-06 from dashed to solid, update this plan's status. | Diagram regenerated, docs indexed in the README |

## 7. New way of working after Phase 1

1. Develop and test locally (unchanged).
2. Open a pull request → CI runs → Vercel builds a preview against staging.
3. If the change has migrations: `/dbpush staging`, then test on the preview link (UAT).
4. Merge the pull request → Vercel deploys production.
5. `/dbpush production` (asks whether staging passed).

Keep staging in step with production: every migration that reaches production must have gone to staging first. If staging drifts (for example after a failed experiment), rebuild it: create a fresh free project and repeat steps 1–7, instead of repairing it by hand.

## 8. Risks

| Risk | Mitigation |
|---|---|
| Someone points `/dbpush staging` at production by mistake | Staging uses `--db-url` from a separate file; the skill prints the target host and refuses if it contains the production ref `swyhplzjhdypvkhstpgp` |
| A preview reaches production data | Step 10 check; Preview variables never hold production keys |
| Staging is paused when testers need it | Resume before each UAT round; note it in the UAT invitation |
| Real staff data spreads into staging | Step 6 review; no production backup is ever restored into staging |

## 9. Effort

About 2–3 working days in total, spread over several short sessions. Owner time is about 1–2 hours (steps 1–3 and 8–10).
