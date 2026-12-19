-- 20261219120000: project and tender status changes are checked by the database.
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/project_status_guard.test.sql
-- One transaction, rolled back. "ALL PROJECT STATUS GUARD TESTS PASSED" means success.

begin;

create temp table t_ctx (k text primary key, v uuid) on commit drop;
create temp table t_fail (label text) on commit drop;
grant all on t_ctx, t_fail to public;
create or replace function pg_temp.ctx(p text) returns uuid language sql as $$ select v from t_ctx where k = p $$;
-- Collects every failure, so one run shows all the open doors.
create or replace function pg_temp.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if p_cond is not true then insert into t_fail values (p_label); raise notice 'FAIL %', p_label;
  else raise notice 'ok   %', p_label; end if;
end $$;
create or replace function pg_temp.sign_in(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', case when p_user is null then '' else jsonb_build_object('sub', p_user::text, 'role', 'authenticated')::text end, true);
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
end $$;
-- Rows changed, or -1 when the database refuses. p_keep false undoes a change that went through.
create or replace function pg_temp.try(p_user text, p_sql text, p_keep boolean default false) returns int language plpgsql as $$
declare n int := -1;
begin
  perform pg_temp.sign_in(pg_temp.ctx(p_user));
  set local role authenticated;
  begin
    execute p_sql; get diagnostics n = row_count;
    if not p_keep then raise exception 'UNDO' using errcode = 'P0099'; end if;
  exception when insufficient_privilege then n := -1;
            when sqlstate 'P0099' then null;
  end;
  reset role;
  perform pg_temp.sign_in(null);
  return n;
end $$;
create or replace function pg_temp.proj(p text, p_set text) returns text language sql as $$
  select format('update public.projects set %s where id = %L', p_set, pg_temp.ctx(p)) $$;
create or replace function pg_temp.det(p_set text) returns text language sql as $$
  select format('update public.project_precontract_details set %s where project_id = %L', p_set, pg_temp.ctx('tender')) $$;
create or replace function pg_temp.at(p_set text) returns void language plpgsql as $$
begin execute pg_temp.det(p_set); end $$;

-- People: four profiles with exactly one role each. low = employee, qs = cost engineer, boss = general manager.
insert into t_ctx
select (array['low', 'qs', 'boss', 'pm'])[row_number() over (order by p.created_at, p.id)], p.id
from (select id, created_at from public.profiles where role = 'viewer' order by created_at, id limit 4) p;
insert into t_ctx select 'sysadmin', id from public.profiles where role = 'admin' order by created_at limit 1;
update public.role_assignments set revoked_at = now() where user_id in (select v from t_ctx) and revoked_at is null;
delete from public.user_roles where user_id in (select v from t_ctx where k <> 'sysadmin');
insert into public.role_assignments (company_id, user_id, role_code, scope_type, valid_from)
select (select company_id from public.role_assignments limit 1), pg_temp.ctx(x.k), x.r, 'company', public.dcos_today() - 1
from (values ('low', 'L6'), ('qs', 'QS'), ('boss', 'L2'), ('pm', 'L6')) x(k, r);

-- Projects: one tender with a linked register entry, one live project managed by "pm".
insert into t_ctx select 'tender', d.project_id from public.project_precontract_details d join public.projects p on p.id = d.project_id
  where d.tender_register_id is not null and p.project_type = 'tender' order by d.created_at limit 1;
insert into t_ctx select 'reg', tender_register_id from public.project_precontract_details where project_id = pg_temp.ctx('tender');
insert into t_ctx select 'live', id from public.projects where project_type = 'awarded' order by created_at limit 1;
update public.projects set project_manager_id = pg_temp.ctx('pm'), project_status = 'active' where id = pg_temp.ctx('live');
update public.projects set project_manager_id = null, project_status = 'active' where id = pg_temp.ctx('tender');
delete from public.tender_bid_approvals where tender_id = pg_temp.ctx('reg');
update public.project_precontract_details set tender_stage = 'tendering' where project_id = pg_temp.ctx('tender');
insert into public.tender_bid_summaries (tender_id, revision_no, direct_cost, status)
  select pg_temp.ctx('reg'), 990, 1000, 'draft';
insert into t_ctx select 'bid', id from public.tender_bid_summaries where tender_id = pg_temp.ctx('reg') and revision_no = 990;

-- ── An employee with no status rights ───────────────────────────────────────────────────────────────────────────
select pg_temp.ok(pg_temp.try('low', pg_temp.proj('live', format('project_status = %L', s))) = -1, 'employee cannot set a live project to ' || s)
  from unnest(array['draft', 'on_hold', 'completed', 'archived']) s;
select pg_temp.ok(pg_temp.try('low', pg_temp.proj('tender', 'project_status = ''archived''')) = -1, 'employee cannot archive a tender');
select pg_temp.ok(pg_temp.try('low', pg_temp.proj('live', format('project_manager_id = %L', pg_temp.ctx('low')))) = -1, 'employee cannot become project manager');
select pg_temp.ok(pg_temp.try('low', pg_temp.proj('tender', 'project_type = ''awarded''')) = -1, 'employee cannot make a tender post-contract');
select pg_temp.ok(pg_temp.try('low', format('delete from public.project_precontract_details where project_id = %L', pg_temp.ctx('tender'))) = -1, 'employee cannot delete tender details');
select pg_temp.ok(pg_temp.try('low', 'insert into public.projects (project_name, project_type, project_status) values (''ZZ'', ''awarded'', ''completed'')') = -1, 'a new project cannot start as completed');
select pg_temp.ok(pg_temp.try('low', pg_temp.proj('live', 'progress_percentage = 1, description = ''ZZ''')) = 1, 'other project fields still save');

select pg_temp.at('tender_stage = ''go_no_go'', award_status = ''pending'', go_no_go_decision = null, go_no_go_date = null, go_no_go_by = null, approval_round = 0, review_bid_summary_id = null, bid_approved_at = null, approved_bid_summary_id = null, submitted_at = null, submitted_by = null, submitted_bid_summary_id = null, award_date = null, closed_reason = null');
select pg_temp.ok(pg_temp.try('low', pg_temp.det(format('tender_stage = %L', s))) = -1, 'employee cannot move Go / No-Go to ' || s)
  from unnest(array['opportunity', 'tendering', 'approval', 'submitted', 'awarded', 'closed']) s;
select pg_temp.ok(pg_temp.try('low', pg_temp.det('award_status = ''awarded''')) = -1, 'employee cannot set the award status');
select pg_temp.ok(pg_temp.try('low', pg_temp.det('go_no_go_decision = ''go''')) = -1, 'employee cannot record a Go decision');
select pg_temp.ok(pg_temp.try('low', pg_temp.det('bid_approved_at = now()')) = -1, 'employee cannot record a bid approval');

-- ── Senior people cannot skip a gate either ─────────────────────────────────────────────────────────────────────
select pg_temp.ok(pg_temp.try('boss', pg_temp.det('tender_stage = ''awarded''')) = -1, 'a manager cannot jump to Awarded');
select pg_temp.ok(pg_temp.try('boss', pg_temp.det('tender_stage = ''tendering''')) = -1, 'Tendering needs a recorded Go');
select pg_temp.ok(pg_temp.try('qs', pg_temp.det(format('tender_stage = ''tendering'', go_no_go_decision = ''go'', go_no_go_date = current_date, go_no_go_by = %L', pg_temp.ctx('qs')))) = -1, 'the QS cannot give the Go');
select pg_temp.ok(pg_temp.try('boss', pg_temp.det('tender_stage = ''closed''')) = -1, 'closing needs a reason');
select pg_temp.ok(pg_temp.try('sysadmin', pg_temp.det('tender_stage = ''tendering'', go_no_go_decision = ''go''')) = -1, 'an administrator without an approving role cannot give the Go');

-- ── The normal path, with the fields the screens send ───────────────────────────────────────────────────────────
select pg_temp.ok(pg_temp.try('boss', pg_temp.det(format('tender_stage = ''tendering'', award_status = ''pending'', go_no_go_decision = ''go'', go_no_go_date = current_date, go_no_go_by = %L', pg_temp.ctx('boss'))), true) = 1, 'Go by the general manager');
select pg_temp.ok(pg_temp.try('qs', pg_temp.det('approval_round = 5')) = -1, 'the approval round cannot be set by hand');
select pg_temp.ok(pg_temp.try('qs', pg_temp.det(format('tender_stage = ''internal_review'', approval_round = 1, review_bid_summary_id = %L, bid_approved_at = null, approved_bid_summary_id = null', pg_temp.ctx('bid'))), true) = 1, 'the QS starts the internal review');
select pg_temp.ok(pg_temp.try('boss', pg_temp.det('tender_stage = ''approval''')) = -1, 'Approval needs the three reviews');
insert into public.tender_bid_approvals (tender_id, round, bid_summary_id, step, decision, user_id)
  select pg_temp.ctx('reg'), 1, pg_temp.ctx('bid'), s, 'approved', pg_temp.ctx('boss') from unnest(array['technical', 'commercial', 'price']) s;
select pg_temp.ok(pg_temp.try('boss', pg_temp.det('tender_stage = ''approval'''), true) = 1, 'reviews done: to Approval');
select pg_temp.ok(pg_temp.try('boss', pg_temp.det(format('bid_approved_at = now(), approved_bid_summary_id = %L', pg_temp.ctx('bid')))) = -1, 'no bid approval without the management step');
select pg_temp.ok(pg_temp.try('qs', pg_temp.det(format('tender_stage = ''submitted'', submitted_at = now(), submitted_by = %L', pg_temp.ctx('qs')))) = -1, 'no submission before management approval');
insert into public.tender_bid_approvals (tender_id, round, bid_summary_id, step, decision, user_id)
  values (pg_temp.ctx('reg'), 1, pg_temp.ctx('bid'), 'management', 'approved', pg_temp.ctx('boss'));
select pg_temp.ok(pg_temp.try('boss', pg_temp.det(format('bid_approved_at = now(), approved_bid_summary_id = %L, bid_price = 1000', pg_temp.ctx('bid'))), true) = 1, 'management approval is recorded');
savepoint addendum;
select pg_temp.ok(pg_temp.try('qs', format('insert into public.tender_addenda (tender_id, addendum_no, title, description) values (%L, ''990'', ''ZZ'', ''ZZ'')', pg_temp.ctx('reg')), true) = 1, 'an addendum can be recorded');
select pg_temp.ok((select tender_stage = 'tendering' and bid_approved_at is null from public.project_precontract_details where project_id = pg_temp.ctx('tender')), 'the addendum returns the tender to Tendering and clears the approval');
create temp table t_keep as select * from t_fail;
do $$ begin if exists (select 1 from t_keep) then raise exception 'FAILED before the addendum: %', (select string_agg(label, '; ') from t_keep); end if; end $$;
rollback to savepoint addendum;
select pg_temp.ok(pg_temp.try('qs', pg_temp.det(format('tender_stage = ''submitted'', submitted_at = now(), submitted_by = %L, submission_method = ''email'', submitted_bid_summary_id = %L', pg_temp.ctx('qs'), pg_temp.ctx('bid'))), true) = 1, 'the QS records the submission');
select pg_temp.ok((select award_status = 'submitted' from public.project_precontract_details where project_id = pg_temp.ctx('tender')), 'the award status follows the stage');
select pg_temp.ok(pg_temp.try('boss', pg_temp.det('submitted_at = now() - interval ''9 days''')) = -1, 'the submission record is frozen');
select pg_temp.ok(pg_temp.try('boss', pg_temp.det('bid_price = 1')) = -1, 'the bid price is frozen');
select pg_temp.ok(pg_temp.try('low', pg_temp.det('tender_stage = ''awarded'', award_date = current_date')) = -1, 'employee cannot award');
select pg_temp.ok(pg_temp.try('qs', pg_temp.det('tender_stage = ''awaiting_result'''), true) = 1, 'to Awaiting result');
select pg_temp.ok(pg_temp.try('boss', pg_temp.det('tender_stage = ''unsuccessful'', loss_reason = ''price''')) = 1, 'a loss can be recorded');
select pg_temp.ok(pg_temp.try('boss', pg_temp.det('tender_stage = ''awarded'', award_date = current_date'), true) = 1, 'a win can be recorded');
select pg_temp.ok(pg_temp.try('boss', pg_temp.det('tender_stage = ''tendering''')) = -1, 'an awarded tender stays awarded');
select pg_temp.ok(pg_temp.try('boss', pg_temp.proj('tender', 'project_type = ''awarded''')) = 1, 'the award makes it post-contract');

-- ── Allowed status changes still work ───────────────────────────────────────────────────────────────────────────
select pg_temp.ok(pg_temp.try('pm', pg_temp.proj('live', 'project_status = ''on_hold''')) = 1, 'the project manager can hold the project');
select pg_temp.ok(pg_temp.try('pm', pg_temp.proj('tender', 'project_status = ''on_hold''')) = -1, '...but not another project');
select pg_temp.ok(pg_temp.try('boss', pg_temp.proj('live', 'project_status = ''completed''')) = 1, 'the general manager can complete it');
select pg_temp.ok(pg_temp.try('qs', pg_temp.proj('tender', 'project_status = ''on_hold''')) = 1, 'the QS can hold a tender');
select pg_temp.ok(pg_temp.try('qs', pg_temp.proj('live', 'project_status = ''on_hold''')) = -1, '...but not a live project');
select pg_temp.ok(pg_temp.try('boss', pg_temp.proj('live', format('project_manager_id = %L', pg_temp.ctx('qs')))) = 1, 'the general manager can name the manager');

-- ── Creating and re-saving a tender ─────────────────────────────────────────────────────────────────────────────
select pg_temp.ok(pg_temp.try('low', 'insert into public.projects (project_name, project_type, project_status) values (''ZZ new tender'', ''tender'', ''draft'')', true) = 1, 'anyone can still create a draft');
insert into t_ctx select 'fresh', id from public.projects where project_name = 'ZZ new tender';
select pg_temp.ok(pg_temp.try('low', format('insert into public.project_precontract_details (project_id, tender_stage) values (%L, ''awarded'')', pg_temp.ctx('fresh'))) = -1, 'a new tender cannot start at Awarded');
select pg_temp.ok(pg_temp.try('low', format('insert into public.project_precontract_details (project_id, tender_register_id) values (%L, %L)', pg_temp.ctx('fresh'), pg_temp.ctx('reg'))) = -1, 'a tender cannot link another project''s register entry');
select pg_temp.ok(pg_temp.try('low', format('insert into public.project_precontract_details (project_id, tender_days) values (%L, 30)', pg_temp.ctx('fresh')), true) = 1, 'a new tender starts at Opportunity');
select pg_temp.ok(pg_temp.try('qs', format('insert into public.project_precontract_details (project_id, tender_register_id, tender_days) values (%L, %L, 45) on conflict (project_id) do update set tender_register_id = excluded.tender_register_id, tender_days = excluded.tender_days', pg_temp.ctx('tender'), pg_temp.ctx('reg'))) = 1, 'saving the registration of a later-stage tender still works');
select pg_temp.ok(pg_temp.try('sysadmin', format('delete from public.projects where id = %L', pg_temp.ctx('fresh'))) = 1, 'an administrator can delete a project with its tender details');

do $$
declare n int; l text;
begin
  select count(*), string_agg(label, E'\n  - ') into n, l from t_fail;
  if n > 0 then raise exception E'% TEST(S) FAILED\n  - %', n, l; end if;
  raise notice 'ALL PROJECT STATUS GUARD TESTS PASSED';
end $$;
rollback;
