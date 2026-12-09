# DCOS Disaster Recovery Plan (Phase 4)

> **Status:** Planned, not started. Drafted 2026-12-08 for later implementation. The backup and the weekly restore test it relies on are **live** (Phases 2 and 3, 2026-12-08).
> **MDR:** 02.06 Infrastructure Architecture. The finished runbook becomes MDR 11.08 under `docs/03-Operations-SOP/`.
> **Diagrams:** [00-26-05-06 Infrastructure and Deployment](./00-26-05-06-DCOS-Infrastructure-and-Deployment.drawio.svg) (dashed "Disaster recovery env."), [00-26-05-05 Disaster recovery procedure](./_assets/00-26-05-05-Disaster-Recovery-Procedure.png) (flow).

## 1. Why

Production now has an independent nightly copy outside Supabase, and a weekly test proves that copy restores. What is still missing is a **written, rehearsed procedure** for the day production is lost: who decides, which steps, in which order, and how long it takes. Without it, a real incident becomes improvisation under pressure.

## 2. What already exists (2026-12-08)

| Piece | Where | What it gives |
|---|---|---|
| Nightly backup | `.github/workflows/prod-backup.yml`, 02:00 Cambodia | `daily/<stamp>/db.tar.gz` (roles.sql, schema.sql, data.sql, row-counts.txt) and `manifest.json` in R2 bucket `dcos-backups`; uploaded files mirrored to `files/<bucket>/<path>`; `latest.txt` names the newest backup |
| Retention | R2 lifecycle rules | Daily backups kept 30 days, monthly (1st of month) kept 365 days; `files/` kept |
| Weekly restore test | `.github/workflows/restore-verify.yml`, Sunday 04:00 Cambodia | Restores the newest backup into an empty Supabase database and compares every table's row count and 10 sample files; report in `verify/<stamp>.json` |
| Checker | `scripts/backup/verify-restore.mjs` | Same comparison can be run after a real recovery |
| First results | Backup run #4, restore check run #3 | 656 tables, 81,412 rows, 8 files (55 MB); restore PASS |

## 3. Targets

| Target | Value | Comes from |
|---|---|---|
| **RPO** (most data we may lose) | 24 hours | Nightly backup. Tighten later with Supabase Point-in-Time Recovery (paid add-on) if needed |
| **RTO** (time to be working again) | 8 hours | To be confirmed by the rehearsal (section 7) |

## 4. When to use it

Use this plan only when production **cannot be brought back in place**:

| Situation | First action | DR plan? |
|---|---|---|
| A bad release broke the app | Roll back in Vercel (Deployments → previous Ready deployment → Promote) | No |
| A bad migration damaged some data | Fix forward with a new migration; for lost rows, copy them back from a backup restored into a temporary project | Partly (section 6, steps 2–6 into a temporary project) |
| Supabase project deleted, corrupted, locked or unreachable for a long time | Start this plan | **Yes** |
| Supabase region outage | Wait for Supabase status first; start this plan if the outage passes the RTO | Yes, if long |

The **owner** decides to start the recovery and approves returning to service.

## 5. Information to prepare now (not in the backup)

The backup holds the database and the files. These settings live outside it and must be written down **before** an incident, in the owner's safe note or an access-controlled document (never in the repository if they contain secrets):

| Setting | Where to find it today |
|---|---|
| Auth: Site URL, redirect URLs, email templates, SMTP sender, enabled sign-in methods | Supabase → Authentication → URL Configuration / Emails / Providers |
| Vercel production environment variables (names and where each value comes from) | Vercel → dcos-system-web → Settings → Environment Variables |
| Edge function secrets (names) | Supabase → Edge Functions → Secrets |
| Scheduled jobs | Created by migrations `20260824040148`, `20261004000011`, `20261205123000` (jobs `usr_auto_disable_inactive_accounts`, `dr_run_schedule`, `dcos-role-assignments-daily`) |
| Telegram bot webhooks | They point at the app URL on Vercel; unchanged unless the domain changes |
| R2 access for the person recovering | Cloudflare account access, or an R2 API token with read access to `dcos-backups` |

## 6. Recovery procedure (draft, to be proven in the rehearsal)

| # | Step | Detail |
|---|---|---|
| 1 | **Assess and declare** | Confirm production cannot be recovered in place. Owner declares the incident, notes the time (RTO clock starts) and tells users that DCOS is down. |
| 2 | **Create the new project** | Supabase → New project, same organisation, region **Seoul**, PostgreSQL 17, a new strong database password (safe note). |
| 3 | **Get the backup** | From R2 `dcos-backups`: read `latest.txt`, download `daily/<stamp>/db.tar.gz` and `manifest.json`. Check the restore report `verify/<stamp>.json` of a recent week exists and says PASS. Unpack the archive. |
| 4 | **Restore the database** | Supabase's documented restore, as the `postgres` user of the new project, in one transaction: roles, then schema, then data with triggers off: `psql --single-transaction -v ON_ERROR_STOP=1 -f roles.sql -f schema.sql -c "SET session_replication_role = replica" -f data.sql "<new session pooler URL>"`. Note: the weekly test restores as the local admin user; restoring on the platform as `postgres` is what the rehearsal must prove. |
| 5 | **Restore the files** | Upload every object from R2 `files/<bucket>/<path>` into the new project's storage bucket of the same name, overwriting (the `storage.objects` rows already came back with the data). **Needs a new script** `scripts/backup/upload-storage.mjs`, the reverse of `download-storage.mjs` (see section 8). |
| 6 | **Recreate what the backup does not hold** | (a) the three `pg_cron` jobs (re-run their `cron.schedule` statements from the migrations listed in section 5); (b) mark every migration as applied, so `/dbpush` does not replay them: `supabase migration repair --status applied <every version in supabase/migrations>`; (c) deploy the edge functions and set their secrets; (d) apply the auth settings from section 5. |
| 7 | **Check integrity** | Run `scripts/backup/row-counts.sql` against the new project and compare with the manifest using `scripts/backup/verify-restore.mjs check` (every table, every row). Spot-check a few downloaded files. |
| 8 | **Switch the app over** | Vercel → Production environment variables: set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` to the new project, then Redeploy (without build cache). Update the GitHub backup secrets (`PROD_DB_URL`, `PROD_SUPABASE_URL`, `PROD_SERVICE_ROLE_KEY`) so the nightly backup follows the new project. Run `supabase link --project-ref <new ref>`. |
| 9 | **Test core workflows** | Log in as an admin and as a normal user (passwords survive the restore; everyone must sign in again because the new project has new keys). Open a project, the task list, a daily report and a document; upload one file; check that a Telegram bot reply arrives. |
| 10 | **Return to service** | Owner approves. Tell users. Note the time (RTO clock stops) and how much data was lost (time of the backup used). |
| 11 | **Afterwards** | Keep the old project (if it still exists) untouched for evidence until the review is done. Hold a short post-incident review: cause, timeline, what to change in this plan. Run the backup workflow by hand once on the new project. |

## 7. Rehearsal

Rehearse the procedure **twice a year** and after any big infrastructure change.

1. Create a **temporary** free Supabase project (if the free-project limit is reached, pause staging for the day).
2. Follow section 6 steps 2–7 and step 9 against the temporary project, with a preview deployment or a local app pointed at it. **Do not** change production settings (step 8) during a rehearsal.
3. Record: start and end times per step, problems met, fixes to this plan.
4. **Delete the temporary project the same day**: it holds a full copy of production personal data. Only the owner has access while it exists.
5. Compare the total time with the 8-hour RTO; adjust the target or the procedure.

The first rehearsal will also settle three open questions: (a) does the restore run as `postgres` on the platform without errors; (b) does the file upload with overwrite work for all buckets; (c) how long does the whole procedure really take.

## 8. Development still needed

| # | Item | Size |
|---|---|---|
| 1 | `scripts/backup/upload-storage.mjs`: upload `files/<bucket>/<path>` (downloaded from R2) into a target project's buckets with overwrite, then list and compare with the manifest | Small, 1 session |
| 2 | `scripts/backup/recreate-cron.sql`: the three `cron.schedule` statements, kept in step with the migrations | Small |
| 3 | `scripts/dr-restore.ps1`: one script for steps 3–7 on Windows (download from R2, unpack, restore, upload files, repair migration history, run the integrity check), asking for confirmation before each step | Medium, 1–2 sessions |
| 4 | Runbook MDR 11.08 in `docs/03-Operations-SOP/`, written from this plan after the first rehearsal, with screenshots | Medium |
| 5 | Diagram 00-26-05-06: flip "Disaster recovery env." to solid after the first successful rehearsal | Small |
| 6 | Optional: Telegram alert from @DCOSNotifyBot when the nightly backup or weekly restore check fails (today GitHub emails the owner) | Small |
| 7 | Setting check on every PR: a CI step lists each `process.env.<NAME>` the code uses and compares it with `apps/web/.env.example`. A new name turns the PR red with "add it in Vercel → Settings → Environment Variables, then add it to .env.example". First sort the 28 names already missing (2026-12-08): test-only ones (`DR_IT_*`, `DCOS_CAD_*`, `DCOS_PARITY`, `DCOS_DB_CONTAINER`, `NODE_ENV`) go on an ignore list, real ones are added to `.env.example` and checked in Vercel | Small–medium, 1–2 h |
| 8 | Clear backup error: when the nightly backup cannot log in to the production database, print "Production database password was rejected. If you changed it in Supabase, update the PROD_DB_URL secret in GitHub → Settings → Secrets" | Small |

## 9. Effort

About 1–2 working days of development and writing, then half a day for the first rehearsal (owner present for project creation and the final checks).
