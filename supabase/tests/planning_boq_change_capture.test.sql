-- G11 (core integration review 00-26-06-19): the BOQ change review had never fired on real data.
-- Covers plan_boq_change_capture (trigger on qs_boq_items / tender_boq_items) and plan_decide_boq_change.
--   docker exec -i supabase_db_dcos-system psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/planning_boq_change_capture.test.sql
-- One transaction, rolled back. "ALL BOQ CHANGE CAPTURE TESTS PASSED" means success.
-- Borrows a contract BOQ line that drives the programme, a line that drives nothing, and an admin user.

begin;

create temp table t_ctx (k text primary key, v uuid) on commit drop;
create temp table t_num (k text primary key, v numeric) on commit drop;
grant all on t_ctx, t_num to public;

create or replace function pg_temp.ctx(p text) returns uuid language sql as $$ select v from t_ctx where k = p $$;
create or replace function pg_temp.num(p text) returns numeric language sql as $$ select v from t_num where k = p $$;
create or replace function pg_temp.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'TEST FAILED [%]', p_label; end if;
  raise notice 'ok   %', p_label;
end $$;
create or replace function pg_temp.raises(p_sql text, p_like text) returns boolean language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    return sqlerrm ilike p_like;
  end;
  return false;
end $$;
create or replace function pg_temp.open_reviews(p_item uuid) returns bigint language sql as $$
  select count(*) from plan_boq_change_reviews where boq_item_id = p_item and status = 'open'
$$;

-- Fixture: a contract line on programme tasks (all shares together = 100 %), a line with no programme use.
insert into t_ctx
select 'line', b.qs_boq_item_id
  from plan_task_boq_lines b
  join qs_boq_items q on q.id = b.qs_boq_item_id
 where q.quantity > 0
   and not exists (select 1 from plan_boq_change_reviews r where r.boq_item_id = q.id and r.status = 'open')
 group by b.qs_boq_item_id
having abs(sum(b.share_pct) - 100) < 0.5
 order by count(distinct b.task_id) desc
 limit 1;
insert into t_ctx select 'project', project_id from qs_boq_items where id = pg_temp.ctx('line');
insert into t_ctx
select 'unmapped', q.id from qs_boq_items q
 where q.project_id = pg_temp.ctx('project') and q.quantity > 0
   and not exists (select 1 from plan_task_boq_lines b where b.qs_boq_item_id = q.id)
   and not exists (select 1 from plan_task_work w where w.qs_boq_item_id = q.id)
   and not exists (select 1 from plan_act_quantity_links l where l.boq_source = 'qs_boq' and l.boq_item_id = q.id)
 limit 1;
insert into t_ctx select 'admin', p.id from profiles p where p.role = 'admin' order by p.created_at limit 1;
insert into t_num select 'q0', quantity from qs_boq_items where id = pg_temp.ctx('line');

select pg_temp.ok(pg_temp.ctx('line') is not null and pg_temp.ctx('unmapped') is not null, 'fixture: a mapped line and an unmapped line');

-- Contract lines are locked baselines; the test edits quantities as QS would after reopening.
set local dcos.qs_unlock = 'on';

-- 1. A quantity change on a mapped line opens one review with the old and new quantity and the tasks.
update qs_boq_items set quantity = pg_temp.num('q0') * 1.2 where id = pg_temp.ctx('line');
select pg_temp.ok(pg_temp.open_reviews(pg_temp.ctx('line')) = 1, 'a quantity change on a mapped line opens a review');
select pg_temp.ok((select old_quantity = pg_temp.num('q0') and new_quantity = pg_temp.num('q0') * 1.2
                          and change_kind = 'quantity' and cardinality(task_ids) > 0 and project_id = pg_temp.ctx('project')
                     from plan_boq_change_reviews where boq_item_id = pg_temp.ctx('line') and status = 'open'),
  'the review records old and new quantity, the project and the affected tasks');

-- 2. A second change updates the same open review.
update qs_boq_items set quantity = pg_temp.num('q0') * 1.5 where id = pg_temp.ctx('line');
select pg_temp.ok(pg_temp.open_reviews(pg_temp.ctx('line')) = 1
  and (select new_quantity from plan_boq_change_reviews where boq_item_id = pg_temp.ctx('line') and status = 'open') = pg_temp.num('q0') * 1.5,
  'a second change updates the same open review');

-- 3. Back to the original quantity: the review closes itself as reverted.
update qs_boq_items set quantity = pg_temp.num('q0') where id = pg_temp.ctx('line');
select pg_temp.ok(pg_temp.open_reviews(pg_temp.ctx('line')) = 0
  and exists (select 1 from plan_boq_change_reviews where boq_item_id = pg_temp.ctx('line') and status = 'reverted'),
  'returning to the earlier quantity closes the review as reverted');

-- 4. A line that drives nothing raises no review.
update qs_boq_items set quantity = quantity + 1 where id = pg_temp.ctx('unmapped');
select pg_temp.ok(not exists (select 1 from plan_boq_change_reviews where boq_item_id = pg_temp.ctx('unmapped')),
  'a change on a line with no programme use raises no review');

-- 5. Decide: keep needs a reason; apply pushes the new quantity to the programme lines by share.
update qs_boq_items set quantity = pg_temp.num('q0') * 2 where id = pg_temp.ctx('line');
insert into t_ctx select 'review', id from plan_boq_change_reviews where boq_item_id = pg_temp.ctx('line') and status = 'open';

select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.ctx('admin')::text, 'role', 'authenticated')::text, true);
set local role authenticated;

select pg_temp.ok(pg_temp.raises(format($q$select plan_decide_boq_change(%L, 'keep', null)$q$, pg_temp.ctx('review')), '%reason is required%'),
  'keeping the plan without a reason is refused');
select pg_temp.ok((plan_decide_boq_change(pg_temp.ctx('review'), 'apply', 'G11 test') ->> 'programme_tasks')::int > 0,
  'apply updates the programme tasks');
reset role;

select pg_temp.ok((select status from plan_boq_change_reviews where id = pg_temp.ctx('review')) = 'applied', 'the review is marked applied');
select pg_temp.ok(not exists (
  select 1 from plan_task_boq_lines b
   where b.qs_boq_item_id = pg_temp.ctx('line')
     and abs(b.quantity - round(pg_temp.num('q0') * 2 * b.share_pct / 100, 4)) > 0.001)
  -- shares are stored to 4 dp (18 x 5.5556 % = 100.0008 %), so the total may differ by rounding only
  and abs((select sum(quantity) from plan_task_boq_lines where qs_boq_item_id = pg_temp.ctx('line')) - pg_temp.num('q0') * 2) <= pg_temp.num('q0') * 2 * 0.0001,
  'programme lines now carry the new BOQ quantity by share');
select pg_temp.ok(pg_temp.raises(format($q$select plan_decide_boq_change(%L, 'apply', null)$q$, pg_temp.ctx('review')), '%already applied%'),
  'a decided review cannot be decided again');

-- 6. Keep with a reason leaves the programme as it is.
set local dcos.qs_unlock = 'on';
update qs_boq_items set quantity = pg_temp.num('q0') * 3 where id = pg_temp.ctx('line');
insert into t_ctx select 'review2', id from plan_boq_change_reviews where boq_item_id = pg_temp.ctx('line') and status = 'open';
insert into t_num select 'prog_before', sum(quantity) from plan_task_boq_lines where qs_boq_item_id = pg_temp.ctx('line');
select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.ctx('admin')::text, 'role', 'authenticated')::text, true);
set local role authenticated;
select plan_decide_boq_change(pg_temp.ctx('review2'), 'keep', 'Quantity is provisional; replan after the remeasure');
reset role;
select pg_temp.ok((select status from plan_boq_change_reviews where id = pg_temp.ctx('review2')) = 'kept'
  and (select sum(quantity) from plan_task_boq_lines where qs_boq_item_id = pg_temp.ctx('line')) = pg_temp.num('prog_before'),
  'keep closes the review and leaves the programme unchanged');

do $$ begin raise notice 'ALL BOQ CHANGE CAPTURE TESTS PASSED'; end $$;
rollback;
