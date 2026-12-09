-- QS RBAC: the manual test script (02-08-00-44) run as the local demo accounts, at database level.
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/qs_test_accounts.test.sql
-- Accounts (local only): Sophat L2, Default Admin L0, QA Projects Tester L0, Vuthy L3 (PM), Chenda L4, Bophea L6.
-- One transaction, rolled back. Ends with an error if any row is FAIL. "record" rows are questions, not failures.
begin;
create temp table t_ctx (k text primary key, v text) on commit drop;
create temp table t_res (n serial, id text, label text, expect text, got text, verdict text) on commit drop;
grant all on t_ctx, t_res to public;
grant all on sequence t_res_n_seq to public;
create function pg_temp.c(p text) returns text language sql as $$ select v from t_ctx where k=p $$;
create function pg_temp.sign_in(u text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', case when u is null then '' else jsonb_build_object('sub',u,'role','authenticated')::text end, true);
  perform set_config('request.jwt.claim.sub', coalesce(u,''), true);
end $$;
create function pg_temp.try(u text, q text) returns text language plpgsql as $$
declare r text; n int;
begin
  perform pg_temp.sign_in(u);
  set local role authenticated;
  begin
    execute q; get diagnostics n = row_count;
    r := case when n = 0 then 'DENIED: 0 rows' else 'OK' end;
  exception when others then r := 'DENIED: ' || left(sqlerrm, 110);
  end;
  reset role; perform pg_temp.sign_in(null);
  return r;
end $$;
create function pg_temp.val(u text, q text) returns text language plpgsql as $$
declare r text;
begin
  perform pg_temp.sign_in(u); set local role authenticated;
  begin execute q into r; exception when others then r := 'ERR ' || left(sqlerrm, 90); end;
  reset role; perform pg_temp.sign_in(null);
  return r;
end $$;
create function pg_temp.chk(id text, label text, expect text, got text) returns void language plpgsql as $$
begin
  insert into t_res (id,label,expect,got,verdict) values (id,label,expect,got,
    case when expect='RECORD' then 'record' when got like expect||'%' then 'PASS' else 'FAIL' end);
end $$;

insert into t_ctx values
 ('sop','d12566af-4e73-4bd7-8bf1-e117a145df49'),('adm','b083da54-d022-487e-b45b-973df5e67061'),
 ('vut','36308164-bca8-4540-a72d-09f7021c5569'),('che','e2744ebc-1d03-4f17-91a0-cbbf63090bdd'),
 ('bop','cba57560-0413-4c8e-901f-8f44b27db05f'),
 ('qat',(select id::text from public.profiles where email like 'qa.projects@%')),
 ('pA',(select project_id::text from public.qs_boq_items where baseline_status='locked' order by id limit 1)),
 ('tA',(select tender_id::text from public.tender_boq_items group by 1 order by count(*) desc limit 1));
delete from public.project_approval_flows where project_id=pg_temp.c('pA')::uuid and flow_type in ('qs_claim_approval','qs_vo_approval','tender_bid_approval');

-- ===== A settings
select pg_temp.chk('A2','Director (L2) saves a valid VO chain','OK', pg_temp.try(pg_temp.c('sop'), format($q$insert into project_approval_flows (project_id,flow_type,role_chain) values (%L,'qs_vo_approval','[{"code":"PM","label":"PM","roles":["L3"],"min_amount":0},{"code":"QS","label":"QS","roles":["L0","L2"],"min_amount":8000}]')$q$, pg_temp.c('pA'))));
delete from public.project_approval_flows where project_id=pg_temp.c('pA')::uuid and flow_type='qs_vo_approval';
select pg_temp.chk('A4','VO thresholds going down are refused','DENIED', pg_temp.try(pg_temp.c('sop'), format($q$insert into project_approval_flows (project_id,flow_type,role_chain) values (%L,'qs_vo_approval','[{"label":"A","roles":["L3"],"min_amount":8000},{"label":"B","roles":["L2"],"min_amount":100}]')$q$, pg_temp.c('pA'))));
select pg_temp.chk('A5','Unknown role code is refused','DENIED', pg_temp.try(pg_temp.c('sop'), format($q$insert into project_approval_flows (project_id,flow_type,role_chain) values (%L,'qs_vo_approval','[{"label":"X","roles":["XX9"]}]')$q$, pg_temp.c('pA'))));
select pg_temp.chk('A6','PM (L3) cannot save a chain','DENIED', pg_temp.try(pg_temp.c('vut'), format($q$insert into project_approval_flows (project_id,flow_type,role_chain) values (%L,'qs_claim_approval','[{"label":"X","roles":["L3"]}]')$q$, pg_temp.c('pA'))));
select pg_temp.chk('A7','Employee (L6) cannot save a chain','DENIED', pg_temp.try(pg_temp.c('bop'), format($q$insert into project_approval_flows (project_id,flow_type,role_chain) values (%L,'qs_claim_approval','[{"label":"X","roles":["L3"]}]')$q$, pg_temp.c('pA'))));
select pg_temp.chk('A1','Default chains: claim 2 steps / VO 1k=1, 20k=2, 60k=3 steps','OK 2/1/2/3',
  'OK '||jsonb_array_length(pg_temp.val(pg_temp.c('sop'),format($q$select qs_approval_steps(%L,'qs_claim_approval',0)::text$q$,pg_temp.c('pA')))::jsonb)||'/'||
  jsonb_array_length(pg_temp.val(pg_temp.c('sop'),format($q$select qs_approval_steps(%L,'qs_vo_approval',1000)::text$q$,pg_temp.c('pA')))::jsonb)||'/'||
  jsonb_array_length(pg_temp.val(pg_temp.c('sop'),format($q$select qs_approval_steps(%L,'qs_vo_approval',20000)::text$q$,pg_temp.c('pA')))::jsonb)||'/'||
  jsonb_array_length(pg_temp.val(pg_temp.c('sop'),format($q$select qs_approval_steps(%L,'qs_vo_approval',60000)::text$q$,pg_temp.c('pA')))::jsonb));

-- ===== B claim chain
select pg_temp.chk('B1','PM creates a draft claim','OK', pg_temp.try(pg_temp.c('vut'), format($q$insert into qs_progress_claims (project_id,claim_number,period_start,period_end,retention_pct,status) values (%L,9801,current_date-30,current_date,5,'draft')$q$, pg_temp.c('pA'))));
insert into t_ctx select 'cl1', id::text from public.qs_progress_claims where project_id=pg_temp.c('pA')::uuid and claim_number=9801;
select pg_temp.chk('B2','PM submits for internal review','OK', pg_temp.try(pg_temp.c('vut'), format($q$update qs_progress_claims set status='internal_review' where id=%L$q$, pg_temp.c('cl1'))));
select pg_temp.chk('B3','PM cannot approve step 1 (not a step-1 role)','DENIED', pg_temp.try(pg_temp.c('vut'), format($q$insert into qs_claim_approvals (claim_id,step,approver_role,decision) values (%L,1,'x','approved')$q$, pg_temp.c('cl1'))));
select pg_temp.chk('B4','Director (L2) approves step 1','OK', pg_temp.try(pg_temp.c('sop'), format($q$insert into qs_claim_approvals (claim_id,step,approver_role,decision) values (%L,1,'x','approved')$q$, pg_temp.c('cl1'))));
select pg_temp.chk('B7','PM cannot approve step 2 of the claim PM created','DENIED', pg_temp.try(pg_temp.c('vut'), format($q$insert into qs_claim_approvals (claim_id,step,approver_role,decision) values (%L,2,'x','approved')$q$, pg_temp.c('cl1'))));
select pg_temp.chk('B5','Claim cannot be endorsed with step 2 open','DENIED', pg_temp.try(pg_temp.c('adm'), format($q$update qs_progress_claims set status='pm_endorsed' where id=%L$q$, pg_temp.c('cl1'))));
select pg_temp.chk('B8','Second Director approves step 2','OK', pg_temp.try(pg_temp.c('adm'), format($q$insert into qs_claim_approvals (claim_id,step,approver_role,decision) values (%L,2,'x','approved')$q$, pg_temp.c('cl1'))));
select pg_temp.chk('B9a','Claim endorsed once the chain is complete','OK', pg_temp.try(pg_temp.c('adm'), format($q$update qs_progress_claims set status='pm_endorsed' where id=%L$q$, pg_temp.c('cl1'))));
insert into public.qs_claim_items (claim_id, description, scheduled_value, this_period) values (pg_temp.c('cl1')::uuid, 'ZZ-TEST line', 1000, 100);
select pg_temp.chk('B9b','PM submits to client','OK', pg_temp.try(pg_temp.c('vut'), format($q$update qs_progress_claims set status='submitted' where id=%L$q$, pg_temp.c('cl1'))));
select pg_temp.chk('B10','Submitted claim: claimed line quantity cannot be changed','DENIED', pg_temp.try(pg_temp.c('vut'), format($q$update qs_claim_items set this_period=500 where claim_id=%L$q$, pg_temp.c('cl1'))));
select pg_temp.chk('B10b','Submitted claim: client adjustment can still be recorded','OK', pg_temp.try(pg_temp.c('vut'), format($q$update qs_claim_items set client_adjustment=10 where claim_id=%L$q$, pg_temp.c('cl1'))));
-- second claim: one Director takes both steps?
select pg_temp.try(pg_temp.c('vut'), format($q$insert into qs_progress_claims (project_id,claim_number,period_start,period_end,retention_pct,status) values (%L,9802,current_date-30,current_date,5,'draft')$q$, pg_temp.c('pA')));
insert into t_ctx select 'cl2', id::text from public.qs_progress_claims where project_id=pg_temp.c('pA')::uuid and claim_number=9802;
select pg_temp.try(pg_temp.c('vut'), format($q$update qs_progress_claims set status='internal_review' where id=%L$q$, pg_temp.c('cl2')));
select pg_temp.try(pg_temp.c('sop'), format($q$insert into qs_claim_approvals (claim_id,step,approver_role,decision) values (%L,1,'x','approved')$q$, pg_temp.c('cl2')));
select pg_temp.chk('B6','Same Director takes step 1 and then step 2','RECORD', pg_temp.try(pg_temp.c('sop'), format($q$insert into qs_claim_approvals (claim_id,step,approver_role,decision) values (%L,2,'x','approved')$q$, pg_temp.c('cl2'))));
-- third claim: skipping and rejection
select pg_temp.try(pg_temp.c('vut'), format($q$insert into qs_progress_claims (project_id,claim_number,period_start,period_end,retention_pct,status) values (%L,9803,current_date-30,current_date,5,'draft')$q$, pg_temp.c('pA')));
insert into t_ctx select 'cl3', id::text from public.qs_progress_claims where project_id=pg_temp.c('pA')::uuid and claim_number=9803;
select pg_temp.try(pg_temp.c('vut'), format($q$update qs_progress_claims set status='internal_review' where id=%L$q$, pg_temp.c('cl3')));
select pg_temp.chk('B13','Claim in review cannot skip to submitted','DENIED', pg_temp.try(pg_temp.c('vut'), format($q$update qs_progress_claims set status='submitted' where id=%L$q$, pg_temp.c('cl3'))));
select pg_temp.chk('B11a','Director rejects step 1','OK', pg_temp.try(pg_temp.c('sop'), format($q$insert into qs_claim_approvals (claim_id,step,approver_role,decision,comments) values (%L,1,'x','rejected','test')$q$, pg_temp.c('cl3'))));
select pg_temp.chk('B14','L6 employee sees claims (record count)','RECORD', 'n='||pg_temp.val(pg_temp.c('bop'),'select count(*)::text from qs_progress_claims'));

-- ===== C variation orders
create function pg_temp.vo(no text, amt numeric, who text) returns void language plpgsql as $$
begin
  perform pg_temp.try(pg_temp.c(who), format($q$insert into qs_variation_orders (project_id,vo_number,title,status,total_amount,created_by) values (%L,%L,'ZZ-TEST','draft',%s,%L)$q$, pg_temp.c('pA'), no, amt, pg_temp.c(who)));
  insert into t_ctx select no, id::text from public.qs_variation_orders where project_id=pg_temp.c('pA')::uuid and vo_number=no;
  perform pg_temp.try(pg_temp.c(who), format($q$update qs_variation_orders set status='submitted', submitted_by=%L where id=%L$q$, pg_temp.c(who), pg_temp.c(no)));
end $$;
create function pg_temp.vd(vo text, step int, who text, decn text default 'approved') returns text language sql as $$
  select pg_temp.try(pg_temp.c(who), format($q$insert into qs_vo_approvals (vo_id,step,approver_role,decision) values (%L,%s,'x',%L)$q$, pg_temp.c(vo), step, decn)) $$;
create function pg_temp.vs(vo text, st text, who text) returns text language sql as $$
  select pg_temp.try(pg_temp.c(who), format($q$update qs_variation_orders set status=%L where id=%L$q$, st, pg_temp.c(vo))) $$;
select pg_temp.vo('ZZ-V1',1000,'sop');
select pg_temp.chk('C1','Director submitted a 1,000 VO','OK', (select case when status='submitted' then 'OK' else 'status='||status end from public.qs_variation_orders where id=pg_temp.c('ZZ-V1')::uuid));
select pg_temp.chk('C2','PM approves step 1 of 1,000 VO (not the submitter)','OK', pg_temp.vd('ZZ-V1',1,'vut'));
select pg_temp.chk('C3','1,000 VO approved after the PM step alone','OK', pg_temp.vs('ZZ-V1','approved','vut'));
select pg_temp.chk('C4','VO implemented','OK', pg_temp.vs('ZZ-V1','implemented','sop'));
select pg_temp.vo('ZZ-V2',20000,'sop');
select pg_temp.vd('ZZ-V2',1,'vut');
select pg_temp.chk('C6','20,000 VO is not approved with only the PM step','DENIED', pg_temp.vs('ZZ-V2','approved','vut'));
select pg_temp.chk('C6b','PM cannot take the QS step','DENIED', pg_temp.vd('ZZ-V2',2,'vut'));
select pg_temp.chk('C7a','Second Director takes the QS step','OK', pg_temp.vd('ZZ-V2',2,'adm'));
select pg_temp.chk('C7b','20,000 VO approved','OK', pg_temp.vs('ZZ-V2','approved','adm'));
select pg_temp.vo('ZZ-V3',60000,'sop');
select pg_temp.chk('C9a','Submitter cannot approve their own VO (step 1)','DENIED', pg_temp.vd('ZZ-V3',1,'sop'));
select pg_temp.vd('ZZ-V3',1,'vut');
select pg_temp.vd('ZZ-V3',2,'adm');
select pg_temp.chk('C9b','60,000 VO not approved before the Director step','DENIED', pg_temp.vs('ZZ-V3','approved','adm'));
select pg_temp.chk('C9c','Submitter cannot take the Director step on own VO','DENIED', pg_temp.vd('ZZ-V3',3,'sop'));
select pg_temp.chk('C9d','Third Director (L0) takes the Director step','OK', pg_temp.vd('ZZ-V3',3,'qat'));
select pg_temp.chk('C9e','60,000 VO approved after 3 steps','OK', pg_temp.vs('ZZ-V3','approved','qat'));
select pg_temp.chk('C10','Approved VO cannot be edited (title)','DENIED', pg_temp.try(pg_temp.c('sop'), format($q$update qs_variation_orders set title='changed' where id=%L$q$, pg_temp.c('ZZ-V3'))));
select pg_temp.vo('ZZ-V4',3000,'sop');
select pg_temp.chk('C11a','PM rejects a submitted VO','OK', pg_temp.vd('ZZ-V4',1,'vut','rejected'));
select pg_temp.vs('ZZ-V4','rejected','vut');
select pg_temp.chk('C11b','Reset: old approvals can be removed and VO set to draft','OK', pg_temp.try(pg_temp.c('sop'), format($q$delete from qs_vo_approvals where vo_id=%L$q$, pg_temp.c('ZZ-V4'))));
select pg_temp.chk('C11c','Rejected VO back to draft','OK', pg_temp.vs('ZZ-V4','draft','sop'));
select pg_temp.chk('C12','L6 employee sees VOs (record count)','RECORD','n='||pg_temp.val(pg_temp.c('bop'),'select count(*)::text from qs_variation_orders'));

-- ===== D tender bid
select pg_temp.chk('D2','L4 manager cannot decide a bid step','DENIED', pg_temp.try(pg_temp.c('che'), format($q$insert into tender_bid_approvals (tender_id,round,step,decision) values (%L,9901,'technical','approved')$q$, pg_temp.c('tA'))));
select pg_temp.chk('D2b','L6 employee cannot decide a bid step','DENIED', pg_temp.try(pg_temp.c('bop'), format($q$insert into tender_bid_approvals (tender_id,round,step,decision) values (%L,9901,'technical','approved')$q$, pg_temp.c('tA'))));
select pg_temp.chk('D3','Director approves technical','OK', pg_temp.try(pg_temp.c('sop'), format($q$insert into tender_bid_approvals (tender_id,round,step,decision) values (%L,9901,'technical','approved')$q$, pg_temp.c('tA'))));
select pg_temp.chk('D4a','Director approves commercial','OK', pg_temp.try(pg_temp.c('sop'), format($q$insert into tender_bid_approvals (tender_id,round,step,decision) values (%L,9901,'commercial','approved')$q$, pg_temp.c('tA'))));
select pg_temp.chk('D4b','Director approves price','OK', pg_temp.try(pg_temp.c('sop'), format($q$insert into tender_bid_approvals (tender_id,round,step,decision) values (%L,9901,'price','approved')$q$, pg_temp.c('tA'))));
select pg_temp.chk('D5','Director approves management','OK', pg_temp.try(pg_temp.c('sop'), format($q$insert into tender_bid_approvals (tender_id,round,step,decision) values (%L,9901,'management','approved')$q$, pg_temp.c('tA'))));

-- ===== E roles
select pg_temp.chk('E1','L6 employee: library edit permission','f', pg_temp.val(pg_temp.c('bop'),$q$select qs_has_permission('qs','qs_libraries','edit')::text$q$));
select pg_temp.chk('E1b','L6 employee: library view permission','t', pg_temp.val(pg_temp.c('bop'),$q$select qs_has_permission('qs','qs_libraries','view')::text$q$));
select pg_temp.chk('E5','L4 manager: library edit permission','t', pg_temp.val(pg_temp.c('che'),$q$select qs_has_permission('qs','qs_libraries','edit')::text$q$));
select pg_temp.chk('E2','PM: internal cost/m2 view','f', pg_temp.val(pg_temp.c('vut'),$q$select qs_has_permission('qs','cost_per_m2_internal','view')::text$q$));
select pg_temp.chk('E3','Director: internal cost/m2 view','t', pg_temp.val(pg_temp.c('sop'),$q$select qs_has_permission('qs','cost_per_m2_internal','view')::text$q$));
select pg_temp.chk('E4','Director reads claims and BOQ (record counts)','RECORD','claims='||pg_temp.val(pg_temp.c('sop'),'select count(*)::text from qs_progress_claims')||' boq='||pg_temp.val(pg_temp.c('sop'),'select count(*)::text from qs_boq_items'));

select id, verdict, label, case when verdict='record' then got else case when verdict='FAIL' then 'expected '||expect||', got '||got else '' end end as note from t_res order by n;
select verdict, count(*) from t_res group by 1 order by 1;
do $$ begin
  if exists (select 1 from t_res where verdict = 'FAIL') then raise exception 'QS TEST ACCOUNTS: some checks FAILED (see the table above)'; end if;
  raise notice 'ALL QS TEST ACCOUNT CHECKS PASSED';
end $$;
rollback;
