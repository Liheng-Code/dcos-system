-- Payroll: HR Manager, Finance Manager, GM and MD see everyone and each owns their own steps;
-- everyone else sees only their own records.
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/payroll_admin_access.test.sql
-- Uses the local demo accounts; rolled back.
begin;

create function pg_temp.sign_in(p_name text) returns void language plpgsql as $$
declare v_id uuid;
begin
  select id into v_id from public.profiles where full_name = p_name;
  if v_id is null then raise exception 'no demo account %', p_name; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_id, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_id::text, true);
end $$;

create function pg_temp.duties_of(p_name text, p_expected text) returns void language plpgsql as $$
declare v_id uuid; v_got text; v_others int; v_total int;
begin
  select id into v_id from public.profiles where full_name = p_name;
  select count(*) into v_total from public.payroll_entries where employee_id <> v_id;
  perform pg_temp.sign_in(p_name);
  set local role authenticated;
  select coalesce(string_agg(key, ',' order by key), '') into v_got
    from jsonb_each(public.payroll_access()) where value = 'true'::jsonb;
  select count(*) into v_others from public.payroll_entries where employee_id <> v_id;
  reset role;
  if v_got <> p_expected or v_others <> (case when p_expected = '' then 0 else v_total end) then
    raise exception 'FAIL %: duties "%", sees % of % entries of others', p_name, v_got, v_others, v_total;
  end if;
  raise notice 'PASS % (duties: %)', p_name, coalesce(nullif(v_got, ''), 'none');
end $$;

select pg_temp.duties_of('Kimseng', 'manage');
select pg_temp.duties_of('Sovanarith', 'finance');
select pg_temp.duties_of('Sophat', 'approve');
select pg_temp.duties_of('Pouth Liheng', 'approve');
select pg_temp.duties_of('Tangkea', '');
select pg_temp.duties_of('Kimly', '');
select pg_temp.duties_of('Default Admin', '');

do $$ begin
  if (select string_agg(p.full_name, ',' order by p.full_name)
        from public.payroll_duty_holders(array['finance']) h join public.profiles p on p.id = h) is distinct from 'Sovanarith' then
    raise exception 'FAIL finance duty holders';
  end if;
  raise notice 'PASS finance duty holder found for notifications';
end $$;

-- Moves the test run as one person and checks whether the database lets them.
create function pg_temp.step(p_name text, p_to text, p_ok boolean) returns void language plpgsql as $$
declare v_rows int := 0;
begin
  perform pg_temp.sign_in(p_name);
  set local role authenticated;
  begin
    update public.payroll_periods set status = p_to where period_year = 2099;
    get diagnostics v_rows = row_count;
  exception when insufficient_privilege then v_rows := 0;
  end;
  reset role;
  if (v_rows = 1) <> p_ok then
    raise exception 'FAIL % -> %: expected %', p_name, p_to, case when p_ok then 'allowed' else 'refused' end;
  end if;
  raise notice 'PASS % -> % %', p_name, p_to, case when p_ok then 'allowed' else 'refused' end;
end $$;

insert into public.payroll_periods (period_year, period_month, label, start_date, end_date, status)
values (2099, 1, 'Duty test', '2099-01-01', '2099-01-31', 'open');
insert into public.payroll_entries (period_id, employee_id, gross_salary, net_salary, status)
select p.id, e.id, 100, 100, 'draft' from public.payroll_periods p, public.profiles e
where p.period_year = 2099 and e.full_name = 'Tangkea';

-- Salary lines can be changed by the HR Manager only, and only before review.
create function pg_temp.edit_pay(p_name text, p_ok boolean) returns void language plpgsql as $$
declare v_rows int;
begin
  perform pg_temp.sign_in(p_name);
  set local role authenticated;
  update public.payroll_entries set net_salary = net_salary + 1
   where period_id = (select id from public.payroll_periods where period_year = 2099);
  get diagnostics v_rows = row_count;
  reset role;
  if (v_rows = 1) <> p_ok then raise exception 'FAIL % editing pay: expected %', p_name, p_ok; end if;
  raise notice 'PASS % editing pay %', p_name, case when p_ok then 'allowed' else 'refused' end;
end $$;

select pg_temp.edit_pay('Sovanarith', false);
select pg_temp.edit_pay('Sophat', false);
select pg_temp.edit_pay('Kimseng', true);

select pg_temp.step('Sovanarith', 'calculated', false);
select pg_temp.step('Kimseng', 'calculated', true);
select pg_temp.step('Kimseng', 'paid', false);              -- no skipping
select pg_temp.step('Kimseng', 'hr_reviewed', true);
select pg_temp.edit_pay('Kimseng', false);                  -- frozen once reviewed
select pg_temp.step('Kimseng', 'finance_verified', false);  -- not the preparer
select pg_temp.step('Sovanarith', 'finance_verified', true);
select pg_temp.step('Sovanarith', 'director_approved', false);
select pg_temp.step('Sophat', 'director_approved', true);
select pg_temp.step('Sophat', 'locked', true);
select pg_temp.step('Kimseng', 'exported', false);
select pg_temp.step('Sovanarith', 'exported', true);
select pg_temp.step('Tangkea', 'paid', false);
select pg_temp.step('Sovanarith', 'paid', true);

do $$ begin
  if (select e.status from public.payroll_entries e join public.payroll_periods p on p.id = e.period_id
       where p.period_year = 2099) <> 'paid' then
    raise exception 'FAIL payslip not published';
  end if;
  raise notice 'PASS payslip published when marked paid';
end $$;

rollback;
