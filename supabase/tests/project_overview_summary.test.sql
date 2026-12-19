-- Project Overview cockpit: project_overview_summary() test (doc 02-01-00-02, phases O1-O4).
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/project_overview_summary.test.sql
-- One transaction, rolled back. "PROJECT OVERVIEW SUMMARY TESTS PASSED" means success.
begin;

create or replace function pg_temp.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'TEST FAILED [%]', p_label; end if;
  raise notice 'ok   %', p_label;
end $$;

create temp table t_ctx (k text primary key, v text) on commit drop;
grant all on t_ctx to public;

-- one user who may view QS claims and one who may not (found by asking the permission function itself)
do $$ declare r record; ok boolean; begin
  for r in select id from public.profiles loop
    perform set_config('request.jwt.claims', json_build_object('sub', r.id, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select public.qs_has_permission('qs', 'claims', 'view') into ok;
    reset role;
    insert into t_ctx values (case when ok then 'can' else 'cannot' end, r.id::text) on conflict do nothing;
  end loop;
  -- The fixture below is set up without a signed-in user (project_status_guard).
  perform set_config('request.jwt.claims', '', true);
end $$;
select pg_temp.ok((select count(*) from t_ctx) = 2, 'found one user with and one without QS claims access');

insert into public.projects (project_code, project_name, project_type, project_status, currency, contract_value, start_date, end_date)
values ('ZZ-PO-A', 'Overview test', 'awarded', 'active', 'CHF', 1000, current_date - 30, current_date + 60);
insert into t_ctx select 'p', id::text from public.projects where project_code = 'ZZ-PO-A';

-- tasks: one overdue open, one overdue but completed, one overdue but cancelled, one delayed and not yet due
insert into public.wbs_nodes (project_id, node_type, wbs_code, wbs_name)
values ((select v::uuid from t_ctx where k = 'p'), 'phase', 'ZZ', 'Overview test');
insert into public.wbs_tasks (wbs_node_id, project_id, task_code, task_name, status, delay_status, end_date)
select (select id from public.wbs_nodes where wbs_code = 'ZZ' and project_id = (select v::uuid from t_ctx where k = 'p')),
       (select v::uuid from t_ctx where k = 'p'), c, c, s, d, e from (values
  ('ZZ-T1', 'open', 'on_track', current_date - 3),
  ('ZZ-T2', 'completed', 'on_track', current_date - 3),
  ('ZZ-T3', 'cancelled', 'on_track', current_date - 3),
  ('ZZ-T4', 'in_progress', 'delayed', current_date + 5)
) v(c, s, d, e);

insert into public.hse_incidents (project_id, incident_number, incident_type, description, status)
select (select v::uuid from t_ctx where k = 'p'), n, 'near_miss', 'test', s from (values ('ZZ-H1', 'investigating'), ('ZZ-H2', 'closed')) v(n, s);
insert into public.procurement_prs (project_id, pr_number, approval_status, status_changed_at)
values ((select v::uuid from t_ctx where k = 'p'), 'ZZ-PR-1', 'submitted', now() - interval '9 days');
-- PR triggers rename the PR, reset status_changed_at and refuse direct status edits, so age it with triggers off
set local session_replication_role = replica;
update public.procurement_prs set status_changed_at = now() - interval '9 days', created_at = now() - interval '9 days'
where project_id = (select v::uuid from t_ctx where k = 'p');
set local session_replication_role = origin;

insert into public.qs_progress_claims (project_id, claim_number, period_start, period_end, status, certified_amount)
select (select v::uuid from t_ctx where k = 'p'), n, current_date - 30, current_date - 1, s, a from (values
  (1, 'paid', 300), (2, 'certified', 200), (3, 'submitted', 9999)
) v(n, s, a);

-- variation orders: approved, implemented, submitted, draft
insert into public.qs_variation_orders (project_id, vo_number, title, status, total_amount)
select (select v::uuid from t_ctx where k = 'p'), n, n, s, a from (values
  ('ZZ-VO1', 'approved', 100), ('ZZ-VO2', 'implemented', 50), ('ZZ-VO3', 'submitted', 30), ('ZZ-VO4', 'draft', 999)
) v(n, s, a);

-- purchase orders (triggers off: they number POs and guard status changes); the PR above is already submitted
set local session_replication_role = replica;
insert into public.procurement_pos (project_id, supplier_id, po_number, status, delivery_date_expected, submitted_at)
select (select v::uuid from t_ctx where k = 'p'), (select id from public.procurement_suppliers limit 1), n, s, d, now() - interval '3 days' from (values
  ('ZZ-PO1', 'issued', current_date - 2), ('ZZ-PO2', 'issued', current_date + 9), ('ZZ-PO3', 'delivered', current_date - 5),
  ('ZZ-PO4', 'submitted', null::date), ('ZZ-PO5', 'cancelled', current_date - 9)
) v(n, s, d);
set local session_replication_role = origin;

-- design, documents, QA/QC, HSE fixtures (triggers off: numbering and workflow triggers guard these tables)
set local session_replication_role = replica;
insert into public.design_drawings (project_id, discipline, drawing_no, title, status)
select (select v::uuid from t_ctx where k = 'p'), 'arc', n, n, s from (values
  ('ZZ-D1', 'draft'), ('ZZ-D2', 'under_review'), ('ZZ-D3', 'ifc'), ('ZZ-D4', 'superseded')) v(n, s);
insert into public.design_rfi (project_id, discipline, rfi_no, title, question, status, due_date)
select (select v::uuid from t_ctx where k = 'p'), 'str', n, n, 'q', s, d from (values
  ('ZZ-RFI1', 'open', current_date - 6), ('ZZ-RFI2', 'open', current_date + 3), ('ZZ-RFI3', 'answered', current_date - 20), ('ZZ-RFI4', 'cancelled', current_date - 30)) v(n, s, d);
insert into public.documents (project_id, document_type_id, document_number, title, created_by, status, consultant_due_date)
select (select v::uuid from t_ctx where k = 'p'), (select id from public.document_types limit 1), n, n, (select v::uuid from t_ctx where k = 'can'), s, d from (values
  ('ZZ-DOC1', 'under_review', current_date - 4), ('ZZ-DOC2', 'approved', null::date), ('ZZ-DOC3', 'archived', current_date - 40)) v(n, s, d);
insert into public.submittal_packages (project_id, submittal_number, title, submittal_type, discipline, created_by, consultant_status, consultant_due_date)
select (select v::uuid from t_ctx where k = 'p'), n, n, 'shop_drawing', 'arc', (select v::uuid from t_ctx where k = 'can'), s, d from (values
  ('ZZ-SUB1', 'submitted', current_date - 2), ('ZZ-SUB2', 'code_c_revise_resubmit', null::date), ('ZZ-SUB3', 'code_a_approved', null::date)) v(n, s, d);
insert into public.inspection_requests (project_id, ir_number, status)
select (select v::uuid from t_ctx where k = 'p'), n, s from (values ('ZZ-IR1', 'draft'), ('ZZ-IR2', 'scheduled'), ('ZZ-IR3', 'passed'), ('ZZ-IR4', 'failed')) v(n, s);
insert into public.ncrs (project_id, ncr_number, description, status, severity, due_date)
select (select v::uuid from t_ctx where k = 'p'), n, 'd', s, sev, d from (values
  ('ZZ-NCR1', 'open', 'critical', current_date - 12), ('ZZ-NCR2', 'corrective_action', 'minor', current_date + 5), ('ZZ-NCR3', 'closed', 'major', current_date - 30), ('ZZ-NCR4', 'voided', 'major', current_date - 30)) v(n, s, sev, d);
insert into public.hse_observations (project_id, observation_type, description, status)
select (select v::uuid from t_ctx where k = 'p'), 'unsafe_act', 'd', s from (values ('open'), ('closed')) v(s);
insert into public.hse_permits (project_id, permit_number, permit_type, title, status, start_date, end_date)
select (select v::uuid from t_ctx where k = 'p'), n, 'hot_work', n, s, sd, ed from (values
  ('ZZ-PT1', 'active', current_date - 1, current_date + 3), ('ZZ-PT2', 'approved', current_date + 10, current_date + 20), ('ZZ-PT3', 'closed', current_date - 9, current_date - 2)) v(n, s, sd, ed);
insert into public.hse_toolbox_talks (project_id, topic, talk_date)
select (select v::uuid from t_ctx where k = 'p'), t, d from (values ('ZZ-T1', current_date - 3), ('ZZ-T2', current_date - 45)) v(t, d);
set local session_replication_role = origin;

-- milestones: a contract milestone ahead, one done through its linked task, a programme milestone overdue
insert into public.wbs_tasks (wbs_node_id, project_id, task_code, task_name, status, end_date, is_milestone)
select (select id from public.wbs_nodes where wbs_code = 'ZZ' and project_id = (select v::uuid from t_ctx where k = 'p')),
       (select v::uuid from t_ctx where k = 'p'), c, c, s, e, m from (values
  ('ZZ-M1', 'open', current_date - 2, true),
  ('ZZ-M2', 'completed', current_date + 10, false)
) v(c, s, e, m);
insert into public.plan_contract_milestones (project_id, code, name, kind, contract_date, revised_date, revision_ref, task_id)
select (select v::uuid from t_ctx where k = 'p'), c, n, 'handover', cd, rd, case when rd is not null then 'EOT-1' end, t from (values
  ('ZZ-CM1', 'Handover A', current_date + 20, current_date + 25, null::uuid),
  ('ZZ-CM2', 'Handover B', current_date + 10, null::date, (select id from public.wbs_tasks where task_code = 'ZZ-M2'))
) v(c, n, cd, rd, t);

-- site: two units report yesterday (4 and 3 workers on the current version, an older version ignored), one 40 days ago
set local session_replication_role = replica;
insert into public.dr_reporting_units (project_id, unit_code, unit_type, display_name, status)
values ((select v::uuid from t_ctx where k = 'p'), 'ZZ-U1', 'SUBCONTRACTOR', 'Unit 1', 'Active'),
       ((select v::uuid from t_ctx where k = 'p'), 'ZZ-U2', 'SUBCONTRACTOR', 'Unit 2', 'Active'),
       ((select v::uuid from t_ctx where k = 'p'), 'ZZ-U3', 'SUBCONTRACTOR', 'Unit 3', 'Demobilised');
insert into public.dr_reports (report_no, project_id, unit_id, report_date, report_kind, current_version_no)
select n, (select v::uuid from t_ctx where k = 'p'), (select id from public.dr_reporting_units where unit_code = u), d, 'WORK', cv
from (values ('ZZ-R1', 'ZZ-U1', current_date - 1, 2), ('ZZ-R2', 'ZZ-U2', current_date - 1, 1), ('ZZ-R3', 'ZZ-U1', current_date - 40, 1)) v(n, u, d, cv);
insert into public.dr_report_versions (report_id, project_id, unit_id, version_no, version_kind, report_kind, payload, content_hash, idempotency_key)
select r.id, r.project_id, r.unit_id, vn, 'ORIGINAL', 'WORK', '{}'::jsonb, r.report_no || vn, r.report_no || vn
from public.dr_reports r, (values (1), (2)) v(vn)
where r.report_no like 'ZZ-R%' and vn <= r.current_version_no;
insert into public.dr_manpower (version_id, project_id, line_id, trade, reported_count)
select v.id, v.project_id, 'L1', 'Mason', case when r.report_no = 'ZZ-R1' and v.version_no = 1 then 99
                                                when r.report_no = 'ZZ-R1' then 4 when r.report_no = 'ZZ-R2' then 3 else 7 end
from public.dr_report_versions v join public.dr_reports r on r.id = v.report_id where r.report_no like 'ZZ-R%';
set local session_replication_role = origin;

create temp table r_admin on commit drop as select public.project_overview_summary((select v::uuid from t_ctx where k = 'p')) j;

select pg_temp.ok((j->'project'->>'currency') = 'CHF' and (j->'project'->>'contract_value')::numeric = 1000, 'project facts returned') from r_admin;
select pg_temp.ok((j->'tasks'->>'total')::int = 6, 'all tasks counted (4 plus 2 milestone fixtures)') from r_admin;
select pg_temp.ok((j->'tasks'->>'done')::int = 2, 'completed tasks count as done') from r_admin;
select pg_temp.ok((j->'tasks'->>'cancelled')::int = 1, 'cancelled task counted apart') from r_admin;
select pg_temp.ok((j->'tasks'->>'overdue')::int = 2, 'overdue = past end date and not done or cancelled') from r_admin;
select pg_temp.ok((j->'health'->>'delayed_tasks')::int = 1, 'delayed tasks use delay_status, as portfolio_health') from r_admin;
select pg_temp.ok((j->'health'->>'hse_open')::int = 1, 'only reported or investigating incidents are open') from r_admin;
select pg_temp.ok((j->'health'->>'pending_approvals')::int = 4, 'submitted PR, PO, claim and VO wait for approval') from r_admin;
select pg_temp.ok((j->'health'->>'oldest_pending_days')::int = 9, 'oldest waiting approval is 9 days') from r_admin;
select pg_temp.ok((j->'settings'->>'spi_amber')::numeric > 0, 'health settings returned') from r_admin;

select pg_temp.ok((j->'planning'->>'not_started')::int = 2 and (j->'planning'->>'in_progress')::int = 1 and (j->'planning'->>'done')::int = 2, 'tasks grouped by status (cancelled left out)') from r_admin;
select pg_temp.ok((j->'planning'->>'due_14d')::int = 1, 'due in 14 days counts open tasks only') from r_admin;
select pg_temp.ok((j->'planning'->>'milestones_total')::int = 3, 'contract milestones and programme milestones counted') from r_admin;
select pg_temp.ok((j->'planning'->>'milestones_overdue')::int = 1, 'overdue programme milestone counted') from r_admin;
select pg_temp.ok(jsonb_array_length(j->'planning'->'milestones') = 1 and j->'planning'->'milestones'->0->>'name' = 'Handover A'
  and (j->'planning'->'milestones'->0->>'date')::date = current_date + 25, 'upcoming: revised date used, milestone done through its task left out') from r_admin;
select pg_temp.ok((j->'site'->>'units_active')::int = 2, 'only active reporting units') from r_admin;
select pg_temp.ok((j->'site'->>'last_report_date')::date = current_date - 1, 'last report date') from r_admin;
select pg_temp.ok(jsonb_array_length(j->'site'->'days') = 1, 'only the last 30 days') from r_admin;
select pg_temp.ok((j->'site'->'days'->0->>'reports')::int = 2 and (j->'site'->'days'->0->>'workers')::int = 7, 'workers from the current version of each report') from r_admin;

select pg_temp.ok((j->'procurement'->'prs'->>'in_approval')::int = 1 and (j->'procurement'->'prs'->>'total')::int = 1, 'PR in approval') from r_admin;
select pg_temp.ok((j->'procurement'->'pos'->>'total')::int = 4, 'cancelled PO left out') from r_admin;
select pg_temp.ok((j->'procurement'->'pos'->>'open')::int = 2 and (j->'procurement'->'pos'->>'delivered')::int = 1 and (j->'procurement'->'pos'->>'in_approval')::int = 1, 'POs grouped along the flow') from r_admin;
select pg_temp.ok((j->'procurement'->'pos'->>'late')::int = 1, 'late = past expected delivery and not delivered') from r_admin;
select pg_temp.ok((j->'procurement'->'waiting'->>'count')::int = 2 and (j->'procurement'->'waiting'->>'oldest_days')::int = 9, 'waiting for approval: PR and PO, oldest 9 days') from r_admin;

select pg_temp.ok((j->'design'->'drawings'->>'total')::int = 3 and (j->'design'->'drawings'->>'in_review')::int = 1 and (j->'design'->'drawings'->>'approved')::int = 1, 'drawings by status, superseded left out') from r_admin;
select pg_temp.ok((j->'design'->'rfis'->>'total')::int = 3 and (j->'design'->'rfis'->>'open')::int = 2 and (j->'design'->'rfis'->>'answered')::int = 1, 'RFIs open and answered, cancelled left out') from r_admin;
select pg_temp.ok((j->'design'->'rfis'->>'overdue')::int = 1 and (j->'design'->'rfis'->>'overdue_days')::int = 6, 'RFI overdue = open past due date, 6 days') from r_admin;
select pg_temp.ok((j->'documents'->'docs'->>'total')::int = 2 and (j->'documents'->'docs'->>'overdue')::int = 1 and (j->'documents'->'docs'->>'overdue_days')::int = 4, 'documents: archived left out, consultant 4 days late') from r_admin;
select pg_temp.ok((j->'documents'->'submittals'->>'in_review')::int = 1 and (j->'documents'->'submittals'->>'revise')::int = 1 and (j->'documents'->'submittals'->>'approved')::int = 1
  and (j->'documents'->'submittals'->>'overdue')::int = 1, 'submittals by consultant code, one past due') from r_admin;
select pg_temp.ok((j->'qaqc'->'irs'->>'total')::int = 3 and (j->'qaqc'->'irs'->>'pending')::int = 1 and (j->'qaqc'->'irs'->>'passed')::int = 1 and (j->'qaqc'->'irs'->>'failed')::int = 1, 'IRs: drafts left out') from r_admin;
select pg_temp.ok((j->'qaqc'->'ncrs'->>'total')::int = 3 and (j->'qaqc'->'ncrs'->>'open')::int = 2 and (j->'qaqc'->'ncrs'->>'open_critical')::int = 1 and (j->'qaqc'->'ncrs'->>'closed')::int = 1, 'NCRs open by severity, voided left out') from r_admin;
select pg_temp.ok((j->'qaqc'->'ncrs'->>'overdue')::int = 1 and (j->'qaqc'->'ncrs'->>'overdue_days')::int = 12, 'NCR overdue 12 days') from r_admin;
select pg_temp.ok((j->'hse'->'incidents'->>'total')::int = 2 and (j->'hse'->'incidents'->>'open')::int = 1, 'incidents total and open') from r_admin;
select pg_temp.ok((j->'hse'->'observations'->>'open')::int = 1, 'open observations') from r_admin;
select pg_temp.ok((j->'hse'->'permits'->>'in_force')::int = 1 and (j->'hse'->'permits'->>'ending_7d')::int = 1, 'permit in force today, ending within 7 days') from r_admin;
select pg_temp.ok((j->'hse'->'toolbox'->>'last_30d')::int = 1 and (j->'hse'->'toolbox'->>'last_date')::date = current_date - 3, 'toolbox talks in the last 30 days') from r_admin;

-- same numbers as the All Projects health table
select pg_temp.ok(
  (select e->'tasks' = j->'health'->'tasks' and e->'delayed_tasks' = j->'health'->'delayed_tasks'
      and e->'hse_open' = j->'health'->'hse_open' and e->'pending_approvals' = j->'health'->'pending_approvals'
      and e->'oldest_pending_days' = j->'health'->'oldest_pending_days'
   from jsonb_array_elements(public.portfolio_health()->'projects') e where e->>'project_code' = 'ZZ-PO-A'),
  'health counts equal portfolio_health() for the same project') from r_admin;

-- cash follows QS claims permission
create or replace function pg_temp.as_user(p_user text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.project_overview_summary((select v::uuid from t_ctx where k = 'p'));
  reset role;
  return r;
end $$;

create temp table r_can on commit drop as select pg_temp.as_user((select v from t_ctx where k = 'can')) j;
select pg_temp.ok((j->'cash'->>'certified')::numeric = 500, 'certified = certified and paid claims, not submitted') from r_can;
select pg_temp.ok((j->'cash'->>'paid')::numeric = 300, 'paid = paid claims') from r_can;
select pg_temp.ok((j->'cash'->>'claims')::int = 2, 'two certified claims') from r_can;
select pg_temp.ok((j->'cash'->>'vo_approved_count')::int = 2 and (j->'cash'->>'vo_approved_amount')::numeric = 150, 'approved = approved or implemented VOs') from r_can;
select pg_temp.ok((j->'cash'->>'vo_pending_count')::int = 1 and (j->'cash'->>'vo_pending_amount')::numeric = 30, 'pending = submitted VOs, drafts left out') from r_can;
select pg_temp.ok((j->'cash'->'latest_claim'->>'number')::int = 3 and j->'cash'->'latest_claim'->>'status' = 'submitted', 'latest claim is the highest number') from r_can;

create temp table r_cannot on commit drop as select pg_temp.as_user((select v from t_ctx where k = 'cannot')) j;
select pg_temp.ok(j is null or j->'cash' = 'null'::jsonb, 'no cash for a user without QS claims access') from r_cannot;

select pg_temp.ok(public.project_overview_summary(gen_random_uuid()) is null, 'unknown project returns null');
select pg_temp.ok(not has_function_privilege('anon', 'public.project_overview_summary(uuid)', 'execute'), 'anon cannot execute');
select pg_temp.ok((select not prosecdef from pg_proc where proname = 'project_overview_summary'), 'security invoker, so RLS applies');

do $$ begin raise notice 'PROJECT OVERVIEW SUMMARY TESTS PASSED'; end $$;
rollback;
