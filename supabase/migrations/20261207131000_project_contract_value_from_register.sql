-- ADR-QS-001 D2: the head contract in contract_register owns the project's contract value.
--
-- projects.contract_value (Project Settings, Project Overview) and
-- contract_register.contract_value (QS Contract Admin) were edited separately with no
-- sync. From now on the project's value is copied from its head contract: the latest
-- head_contract row that is not terminated or expired, matching how claim defaults
-- choose the contract sum (getProjectClaimDefaults). Before a head contract exists the
-- project field stays editable; the UI locks it once one does.
--
-- projects.contract_type is left alone: it is the pricing basis (lump sum, unit rate...),
-- a different fact from contract_register.contract_type (head contract, subcontract...).
--
-- Additive only: a function, a trigger and a backfill (values agree on local data).

create or replace function public.project_head_contract_value(p_project_id uuid)
returns numeric
language sql
stable
as $$
  select c.contract_value
  from public.contract_register c
  where c.project_id = p_project_id
    and c.contract_type = 'head_contract'
    and c.status not in ('terminated', 'expired')
  order by c.created_at desc
  limit 1;
$$;

comment on function public.project_head_contract_value(uuid) is
  'ADR-QS-001 D2: the contract value of a project''s current head contract, or null.';

-- security definer: a QS user editing the register may not have edit rights on projects.
create or replace function public.sync_project_contract_value()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_project uuid;
  v_value numeric;
begin
  foreach v_project in array array[
    case when tg_op <> 'INSERT' then old.project_id end,
    case when tg_op <> 'DELETE' then new.project_id end
  ] loop
    continue when v_project is null;
    v_value := public.project_head_contract_value(v_project);
    -- No head contract left: keep the last value; the project field becomes editable again.
    continue when v_value is null;
    update public.projects
    set contract_value = v_value
    where id = v_project
      and contract_value is distinct from v_value;
  end loop;
  return null;
end;
$$;

drop trigger if exists contract_register_sync_project_value on public.contract_register;
create trigger contract_register_sync_project_value
  after insert or delete or update of contract_value, contract_type, status, project_id
  on public.contract_register
  for each row execute function public.sync_project_contract_value();

-- Backfill.
update public.projects p
set contract_value = public.project_head_contract_value(p.id)
where public.project_head_contract_value(p.id) is not null
  and p.contract_value is distinct from public.project_head_contract_value(p.id);
