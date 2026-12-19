-- Core integration review 2026-12-16 (doc 00-26-06-19), gap G5: purchase requests carry real budget codes, and the
-- WBS node and programme task of the BOQ lines they come from.
--
-- Procurement uses the budget_code text as the budget group letter (A..Z, the PR page shows "Budget group"). Raise PR
-- from BOQ filled it with the BOQ line's elemental category instead ("substructure"), and any text was accepted.
-- Now:
--   * request lines and request headers get budget_code_id, a link to the CMED budget code (budget_codes);
--   * a request line on a BOQ line takes the BOQ line's budget code (and its group letter as the text);
--   * typed text must be a budget group letter or a CMED code ("B.04" is stored as group "B" plus the code link);
--   * while a request is a draft (or returned), an empty header is filled from its BOQ lines: the budget code (when
--     the lines share one, else their shared group), the nearest WBS node they share, and the programme task that
--     uses them first (earliest start among the tasks linked to the lines in plan_task_boq_lines). With a task, the
--     approved request becomes a materials constraint on that task (existing sync_pr_to_constraint).
--
-- Additive: two nullable columns, new functions and triggers, and a backfill of the existing rows.

-- ── 1. The code link ─────────────────────────────────────────────────────────
alter table public.procurement_pr_items add column if not exists budget_code_id uuid
  references public.budget_codes(id) on delete set null;
alter table public.procurement_prs add column if not exists budget_code_id uuid
  references public.budget_codes(id) on delete set null;
create index if not exists procurement_pr_items_budget_code_idx on public.procurement_pr_items (budget_code_id);
create index if not exists procurement_prs_budget_code_idx on public.procurement_prs (budget_code_id);
comment on column public.procurement_pr_items.budget_code_id is
  'G5: the CMED budget code (from the BOQ line, or picked); budget_code keeps its group letter.';
comment on column public.procurement_prs.budget_code_id is
  'G5: the CMED budget code of the request, when its lines share one; budget_code keeps its group letter.';

-- ── 2. Reading a typed budget code ───────────────────────────────────────────
create or replace function public.proc_budget_code_resolve(p_text text, out letter text, out code_id uuid)
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v text := upper(btrim(coalesce(p_text, '')));
begin
  letter := null; code_id := null;
  if v = '' then return; end if;
  if exists (select 1 from budget_code_groups g where upper(g.code_letter) = v) then
    letter := (select g.code_letter from budget_code_groups g where upper(g.code_letter) = v limit 1);
    return;
  end if;
  select c.code_letter, c.id into letter, code_id from budget_codes c where upper(c.code) = v limit 1;
  if code_id is null then
    raise exception 'PROC_VALIDATION: budget code "%" does not exist: pick a budget group (A to Z) or a CMED code such as B.04', btrim(p_text)
      using errcode = 'P0001';
  end if;
end;
$$;
grant execute on function public.proc_budget_code_resolve(text) to authenticated;

-- ── 3. Request lines: code from the BOQ line, or a checked typed code ────────
create or replace function public.procurement_pr_item_budget_code()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_boq_code uuid;
  r record;
begin
  -- on a BOQ line: the BOQ line's code wins when the line is set or changed, or no code is given
  if new.boq_item_id is not null
     and (tg_op = 'INSERT' or new.boq_item_id is distinct from old.boq_item_id or new.budget_code_id is null) then
    select budget_code_id into v_boq_code from qs_boq_items where id = new.boq_item_id;
    if v_boq_code is not null then
      new.budget_code_id := v_boq_code;
      new.budget_code := (select code_letter from budget_codes where id = v_boq_code);
      return new;
    end if;
  end if;

  if new.budget_code_id is not null
     and (tg_op = 'INSERT' or new.budget_code_id is distinct from old.budget_code_id) then
    new.budget_code := (select code_letter from budget_codes where id = new.budget_code_id);
  elsif tg_op = 'INSERT' or new.budget_code is distinct from old.budget_code then
    r := public.proc_budget_code_resolve(new.budget_code);
    new.budget_code := r.letter;
    if r.code_id is not null then
      new.budget_code_id := r.code_id;
    elsif new.budget_code_id is not null
          and (select code_letter from budget_codes where id = new.budget_code_id) is distinct from r.letter then
      new.budget_code_id := null;   -- a different group was typed: the old code no longer fits
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.procurement_pr_item_budget_code() from public, anon, authenticated;

drop trigger if exists trg_procurement_pr_items_budget_code on public.procurement_pr_items;
create trigger trg_procurement_pr_items_budget_code
  before insert or update of boq_item_id, budget_code, budget_code_id on public.procurement_pr_items
  for each row execute function public.procurement_pr_item_budget_code();

-- ── 4. Request header: a typed code is checked the same way ──────────────────
create or replace function public.procurement_pr_budget_code()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r record;
begin
  if new.budget_code_id is not null
     and (tg_op = 'INSERT' or new.budget_code_id is distinct from old.budget_code_id) then
    new.budget_code := (select code_letter from budget_codes where id = new.budget_code_id);
  elsif tg_op = 'INSERT' or new.budget_code is distinct from old.budget_code then
    r := public.proc_budget_code_resolve(new.budget_code);
    new.budget_code := r.letter;
    if r.code_id is not null then
      new.budget_code_id := r.code_id;
    elsif new.budget_code_id is not null
          and (select code_letter from budget_codes where id = new.budget_code_id) is distinct from r.letter then
      new.budget_code_id := null;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.procurement_pr_budget_code() from public, anon, authenticated;

drop trigger if exists trg_procurement_prs_budget_code on public.procurement_prs;
create trigger trg_procurement_prs_budget_code
  before insert or update of budget_code, budget_code_id on public.procurement_prs
  for each row execute function public.procurement_pr_budget_code();

-- ── 5. Fill an empty draft header from its BOQ lines ─────────────────────────
create or replace function public.procurement_pr_fill_from_boq(p_pr_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_pr      procurement_prs%rowtype;
  v_code    uuid;
  v_letter  text;
  v_node    uuid;
  v_task    uuid;
begin
  select * into v_pr from procurement_prs where id = p_pr_id;
  if not found or v_pr.approval_status not in ('draft', 'returned') then
    return;   -- a submitted or approved request is not changed
  end if;

  if v_pr.budget_code is null and v_pr.budget_code_id is null then
    select case when count(distinct i.budget_code_id) = 1 and count(*) = count(i.budget_code_id)
                then min(i.budget_code_id::text)::uuid end,
           case when count(distinct i.budget_code) = 1 and count(*) = count(i.budget_code)
                then min(i.budget_code) end
      into v_code, v_letter
      from procurement_pr_items i
     where i.pr_id = p_pr_id and i.boq_item_id is not null;
  end if;

  if v_pr.wbs_node_id is null then
    v_node := public.wbs_common_ancestor(array(
      select b.wbs_node_id from procurement_pr_items i join qs_boq_items b on b.id = i.boq_item_id
       where i.pr_id = p_pr_id and b.wbs_node_id is not null));
  end if;

  if v_pr.task_id is null then
    select t.id into v_task
      from plan_task_boq_lines l
      join wbs_tasks t on t.id = l.task_id
     where l.qs_boq_item_id in (select boq_item_id from procurement_pr_items where pr_id = p_pr_id and boq_item_id is not null)
     order by t.start_date nulls last, t.task_code nulls last, t.id
     limit 1;
  end if;

  if v_code is not null or v_letter is not null or v_node is not null or v_task is not null then
    update procurement_prs
       set budget_code_id = coalesce(budget_code_id, v_code),
           budget_code    = case when budget_code_id is null and v_code is null then coalesce(budget_code, v_letter) else budget_code end,
           wbs_node_id    = coalesce(wbs_node_id, v_node),
           task_id        = coalesce(task_id, v_task),
           updated_at     = now()
     where id = p_pr_id;
  end if;
end;
$$;
revoke all on function public.procurement_pr_fill_from_boq(uuid) from public, anon, authenticated;
comment on function public.procurement_pr_fill_from_boq(uuid) is
  'G5: fill a draft request''s empty budget code, WBS node and task from its BOQ lines.';

create or replace function public.procurement_pr_items_fill_header()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op <> 'DELETE' then perform public.procurement_pr_fill_from_boq(new.pr_id); end if;
  if tg_op <> 'INSERT' and old.pr_id is distinct from (case when tg_op = 'DELETE' then null else new.pr_id end) then
    perform public.procurement_pr_fill_from_boq(old.pr_id);
  end if;
  return null;
end;
$$;
revoke all on function public.procurement_pr_items_fill_header() from public, anon, authenticated;

drop trigger if exists trg_procurement_pr_items_fill_header on public.procurement_pr_items;
create trigger trg_procurement_pr_items_fill_header
  after insert or update of boq_item_id, budget_code_id, budget_code or delete on public.procurement_pr_items
  for each row execute function public.procurement_pr_items_fill_header();

-- ── 6. The quantity cap only re-checks when quantity or the BOQ line changes ─
-- (it fired on every update, so a line already over its cap couldn't even have its budget code corrected)
drop trigger if exists trg_check_pr_item_quantity on public.procurement_pr_items;
create trigger trg_check_pr_item_quantity
  before insert or update of quantity, boq_item_id, pr_id on public.procurement_pr_items
  for each row execute function public.check_pr_item_quantity();

-- ── 7. Backfill ──────────────────────────────────────────────────────────────
-- Existing rows are corrected in place, also on requests that are no longer drafts (the code is a classification,
-- not an approval figure); a text that is not a code is cleared, with the old text kept in the line's notes.
do $$
declare
  r   record;
  res record;
begin
  perform set_config('dcos.proc_transition', 'on', true);

  -- lines on a BOQ line with a budget code
  update procurement_pr_items i
     set budget_code_id = b.budget_code_id, budget_code = c.code_letter
    from qs_boq_items b join budget_codes c on c.id = b.budget_code_id
   where b.id = i.boq_item_id
     and (i.budget_code_id is distinct from b.budget_code_id or i.budget_code is distinct from c.code_letter);

  -- other lines and headers: read the typed text
  for r in select id, budget_code from procurement_pr_items
            where budget_code_id is null and nullif(btrim(budget_code), '') is not null loop
    begin
      res := public.proc_budget_code_resolve(r.budget_code);
      update procurement_pr_items set budget_code = res.letter, budget_code_id = res.code_id where id = r.id;
    exception when others then
      update procurement_pr_items
         set budget_code = null,
             notes = concat_ws(' · ', nullif(notes, ''), 'Budget code "' || r.budget_code || '" was not a budget code (cleared 2026-12-16)')
       where id = r.id;
    end;
  end loop;
  for r in select id, budget_code from procurement_prs
            where budget_code_id is null and nullif(btrim(budget_code), '') is not null loop
    begin
      res := public.proc_budget_code_resolve(r.budget_code);
      update procurement_prs set budget_code = res.letter, budget_code_id = res.code_id where id = r.id;
    exception when others then
      update procurement_prs set budget_code = null where id = r.id;
    end;
  end loop;

  perform set_config('dcos.proc_transition', '', true);

  -- draft headers: fill from their BOQ lines
  for r in select id from procurement_prs where approval_status in ('draft', 'returned') loop
    perform public.procurement_pr_fill_from_boq(r.id);
  end loop;
end $$;
