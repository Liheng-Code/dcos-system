-- Project-level WBS baseline approval and controlled amendment workflow.
-- Existing projects remain editable until an initial revision is submitted and
-- approved; no current snapshot is silently promoted to an approved baseline.

alter table public.task_alerts drop constraint if exists task_alerts_alert_type_check;
alter table public.task_alerts
  add constraint task_alerts_alert_type_check
  check (alert_type = any (array[
    'baseline_set',
    'dr_correction_overdue',
    'dr_delay_notice',
    'dr_info_requested',
    'dr_report_approved',
    'dr_report_missing',
    'dr_report_returned',
    'dr_report_submitted',
    'dr_requires_review',
    'dr_review_overdue',
    'dr_review_required',
    'dr_safety_incident',
    'dr_summary_published',
    'dr_telegram_migrated',
    'dr_telegram_suspended',
    'monthly_report_ready',
    'programme_revision_decided',
    'programme_revision_submitted',
    'progress_review_decided',
    'progress_review_requested',
    'schedule_critical_path_changed',
    'schedule_float_consumed',
    'schedule_overrun',
    'task_approved',
    'task_assigned',
    'task_assignment_accepted',
    'task_assignment_rejected',
    'task_overdue',
    'task_progress_updated',
    'task_reassigned',
    'task_rejected',
    'task_submitted',
    'plan_published',
    'plan_revised',
    'wbs_revision_submitted',
    'wbs_revision_decided'
  ]::text[]));

create table if not exists public.wbs_revision_approvers (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  active boolean not null default true,
  assigned_by uuid references public.profiles(id) on delete set null,
  assigned_at timestamptz not null default now()
);

alter table public.wbs_revision_approvers enable row level security;

drop policy if exists "WBS approvers are visible to admins and themselves" on public.wbs_revision_approvers;
create policy "WBS approvers are visible to admins and themselves"
  on public.wbs_revision_approvers for select to authenticated
  using (public.is_admin() or user_id = auth.uid());

drop policy if exists "Admins manage WBS approvers" on public.wbs_revision_approvers;
create policy "Admins manage WBS approvers"
  on public.wbs_revision_approvers for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());
grant select, insert, update, delete on public.wbs_revision_approvers to authenticated, service_role;

create table if not exists public.wbs_revisions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  revision_number integer not null check (revision_number > 0),
  base_revision_id uuid references public.wbs_revisions(id) on delete cascade,
  revision_type text not null check (revision_type in ('initial', 'amendment')),
  status text not null check (status in ('draft', 'submitted', 'approved', 'rejected', 'withdrawn')),
  reason text not null,
  proposed_snapshot jsonb not null,
  content_hash text not null,
  created_by uuid not null references public.profiles(id),
  submitted_by uuid references public.profiles(id),
  submitted_at timestamptz,
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  decision_comment text,
  applied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(proposed_snapshot) = 'object'),
  check (jsonb_typeof(proposed_snapshot -> 'nodes') = 'array')
);

create index if not exists idx_wbs_revisions_project_created
  on public.wbs_revisions(project_id, created_at desc);
create unique index if not exists idx_wbs_revisions_one_draft_per_project
  on public.wbs_revisions(project_id) where status = 'draft';
create unique index if not exists idx_wbs_revisions_one_pending_per_project
  on public.wbs_revisions(project_id) where status = 'submitted';

create table if not exists public.wbs_project_governance (
  project_id uuid primary key references public.projects(id) on delete cascade,
  active_revision_id uuid not null references public.wbs_revisions(id) on delete cascade,
  active_revision_number integer not null check (active_revision_number > 0),
  approved_at timestamptz not null,
  approved_by uuid not null references public.profiles(id),
  updated_at timestamptz not null default now()
);

create table if not exists public.wbs_revision_audit (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  revision_id uuid not null references public.wbs_revisions(id) on delete cascade,
  event_type text not null check (event_type in ('submitted', 'approved', 'rejected', 'withdrawn', 'applied')),
  actor_user_id uuid references public.profiles(id) on delete set null,
  comment text,
  created_at timestamptz not null default now()
);

create index if not exists idx_wbs_revision_audit_project_created
  on public.wbs_revision_audit(project_id, created_at desc);

alter table public.wbs_revisions enable row level security;
alter table public.wbs_project_governance enable row level security;
alter table public.wbs_revision_audit enable row level security;

drop policy if exists "Project members read WBS revisions" on public.wbs_revisions;
create policy "Project members read WBS revisions"
  on public.wbs_revisions for select to authenticated
  using (public.is_project_member(project_id));

drop policy if exists "Project members read WBS governance" on public.wbs_project_governance;
create policy "Project members read WBS governance"
  on public.wbs_project_governance for select to authenticated
  using (public.is_project_member(project_id));

drop policy if exists "Project members read WBS revision audit" on public.wbs_revision_audit;
create policy "Project members read WBS revision audit"
  on public.wbs_revision_audit for select to authenticated
  using (public.is_project_member(project_id));

grant select on public.wbs_revisions, public.wbs_project_governance, public.wbs_revision_audit
  to authenticated, service_role;
revoke insert, update, delete on public.wbs_revisions from anon, authenticated;
revoke insert, update, delete on public.wbs_project_governance from anon, authenticated;
revoke insert, update, delete on public.wbs_revision_audit from anon, authenticated;

create or replace function public.is_wbs_editor(
  p_project_id uuid,
  p_user_id uuid default auth.uid()
)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select p_user_id is not null and (
    public.is_admin(p_user_id)
    or exists (
      select 1
      from public.projects p
      where p.id = p_project_id
        and p.project_manager_id = p_user_id
    )
    or exists (
      select 1
      from public.project_members pm
      where pm.project_id = p_project_id
        and pm.user_id = p_user_id
    )
  );
$$;

create or replace function public.is_wbs_revision_approver(
  p_user_id uuid default auth.uid()
)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select p_user_id is not null
    and public.is_admin(p_user_id)
    and exists (
      select 1
      from public.wbs_revision_approvers a
      where a.user_id = p_user_id
        and a.active
    );
$$;

revoke all on function public.is_wbs_editor(uuid, uuid) from public, anon;
revoke all on function public.is_wbs_revision_approver(uuid) from public, anon;
grant execute on function public.is_wbs_editor(uuid, uuid) to authenticated, service_role;
grant execute on function public.is_wbs_revision_approver(uuid) to authenticated, service_role;

create or replace function public.notify_wbs_revision_event(
  p_project_id uuid,
  p_revision_id uuid,
  p_alert_type text,
  p_actor_id uuid,
  p_recipient_ids uuid[],
  p_title text,
  p_body text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_name text;
begin
  select p.full_name into v_actor_name
  from public.profiles p
  where p.id = p_actor_id;

  insert into public.task_alerts (
    project_id,
    actor_id,
    actor_name,
    recipient_id,
    source_key,
    alert_type,
    title,
    body,
    metadata
  )
  select
    p_project_id,
    p_actor_id,
    v_actor_name,
    recipient.user_id,
    'wbs-revision:' || p_revision_id::text || ':' || p_alert_type || ':' || recipient.user_id::text,
    p_alert_type,
    p_title,
    p_body,
    jsonb_build_object(
      'href', '/dashboard/wbs',
      'module', 'wbs_governance',
      'project_id', p_project_id,
      'revision_id', p_revision_id
    )
  from unnest(coalesce(p_recipient_ids, '{}'::uuid[])) as recipient(user_id)
  where recipient.user_id is not null
    and recipient.user_id <> p_actor_id
  on conflict (source_key) where source_key is not null do nothing;
end;
$$;

revoke all on function public.notify_wbs_revision_event(uuid, uuid, text, uuid, uuid[], text, text)
  from public, anon, authenticated;

create or replace function public.capture_wbs_revision_snapshot(p_project_id uuid)
returns jsonb
language sql
security definer
set search_path = ''
stable
as $$
  select jsonb_build_object(
    'nodes',
    coalesce(
      jsonb_agg(
        (to_jsonb(n)
          - 'status'
          - 'progress_percent'
          - 'full_path'
          - 'created_at'
          - 'updated_at'
          - 'is_locked'
          - 'locked_at'
          - 'locked_by')
        || jsonb_build_object(
          'quantities',
          coalesce((
            select jsonb_agg(
              to_jsonb(q)
                - 'id'
                - 'created_by'
                - 'updated_by'
                - 'created_at'
                - 'updated_at'
                - 'revised_at'
                - 'revised_by'
              order by q.metric_code
            )
            from public.wbs_node_quantities q
            where q.wbs_node_id = n.id
          ), '[]'::jsonb)
        )
        order by n.parent_id nulls first, n.sort_order, n.wbs_code, n.id
      ),
      '[]'::jsonb
    )
  )
  from public.wbs_nodes n
  where n.project_id = p_project_id;
$$;

revoke all on function public.capture_wbs_revision_snapshot(uuid) from public, anon, authenticated;
grant execute on function public.capture_wbs_revision_snapshot(uuid) to service_role;

create table if not exists public.wbs_revision_apply_context (
  backend_pid integer not null,
  transaction_id bigint not null,
  revision_id uuid not null,
  token uuid not null,
  primary key (backend_pid, transaction_id)
);

revoke all on public.wbs_revision_apply_context from public, anon, authenticated;

create or replace function public.wbs_revision_apply_is_authorized()
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.wbs_revision_apply_context c
    where c.backend_pid = pg_backend_pid()
      and c.transaction_id = txid_current()
      and c.token::text = coalesce(current_setting('dcos.wbs_apply_token', true), '')
  );
$$;

revoke all on function public.wbs_revision_apply_is_authorized() from public, anon, authenticated;

create or replace function public.wbs_nodes_governance_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project_id uuid := case when tg_op = 'DELETE' then old.project_id else new.project_id end;
  v_protected boolean;
  v_old jsonb;
  v_new jsonb;
  v_parent_project_id uuid;
begin
  if public.wbs_revision_apply_is_authorized() then
    return coalesce(new, old);
  end if;
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
    return old;
  end if;

  if tg_op = 'INSERT' then
    if new.parent_id is not null then
      select project_id into v_parent_project_id
      from public.wbs_nodes
      where id = new.parent_id;
      if v_parent_project_id is distinct from new.project_id then
        raise exception 'A WBS parent must belong to the same project'
          using errcode = 'foreign_key_violation';
      end if;
    end if;
    select exists (
      select 1
      from public.wbs_project_governance g
      where g.project_id in (old.project_id, new.project_id)
    ) or exists (
      select 1
      from public.wbs_revisions r
      where r.project_id in (old.project_id, new.project_id)
        and r.status = 'submitted'
    ) into v_protected;
    if v_protected then
      raise exception 'The WBS is under approval or has an approved baseline; propose an amendment instead'
        using errcode = 'check_violation';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    select exists (
      select 1 from public.wbs_project_governance g where g.project_id = v_project_id
    ) or exists (
      select 1 from public.wbs_revisions r
      where r.project_id = v_project_id and r.status = 'submitted'
    ) into v_protected;
    if v_protected then
      raise exception 'The WBS is under approval or has an approved baseline; propose an amendment instead'
        using errcode = 'check_violation';
    end if;
    return old;
  end if;

  if new.project_id is distinct from old.project_id then
    raise exception 'A WBS node cannot be moved to another project'
      using errcode = 'check_violation';
  end if;
  if new.parent_id is not null then
    select project_id into v_parent_project_id
    from public.wbs_nodes
    where id = new.parent_id;
    if v_parent_project_id is distinct from new.project_id then
      raise exception 'A WBS parent must belong to the same project'
        using errcode = 'foreign_key_violation';
    end if;
    if exists (
      with recursive ancestors as (
        select id, parent_id from public.wbs_nodes where id = new.parent_id
        union
        select parent.id, parent.parent_id
        from public.wbs_nodes parent
        join ancestors child on parent.id = child.parent_id
      )
      select 1 from ancestors where id = new.id
    ) then
      raise exception 'A WBS node cannot be moved beneath itself or its descendants'
        using errcode = 'check_violation';
    end if;
  end if;

  select exists (
    select 1 from public.wbs_project_governance g where g.project_id = v_project_id
  ) or exists (
    select 1 from public.wbs_revisions r
    where r.project_id = v_project_id and r.status = 'submitted'
  ) into v_protected;

  if v_protected then
    v_old := to_jsonb(old)
      - 'status' - 'progress_percent' - 'full_path' - 'updated_at';
    v_new := to_jsonb(new)
      - 'status' - 'progress_percent' - 'full_path' - 'updated_at';
    if v_old is distinct from v_new then
      raise exception 'Approved WBS structure and metadata are read-only; propose an amendment instead'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_wbs_nodes_lock_guard on public.wbs_nodes;
drop trigger if exists trg_wbs_nodes_governance_guard on public.wbs_nodes;
create trigger trg_wbs_nodes_governance_guard
  before insert or update or delete on public.wbs_nodes
  for each row execute function public.wbs_nodes_governance_guard();

create or replace function public.wbs_node_quantities_governance_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old_project_id uuid;
  v_new_project_id uuid;
begin
  if public.wbs_revision_apply_is_authorized() then
    return coalesce(new, old);
  end if;

  select project_id into v_old_project_id
  from public.wbs_nodes
  where id = old.wbs_node_id;
  if tg_op <> 'DELETE' then
    select project_id into v_new_project_id
    from public.wbs_nodes
    where id = new.wbs_node_id;
  end if;
  if exists (
    select 1 from public.wbs_project_governance g
    where g.project_id in (v_old_project_id, v_new_project_id)
  ) or exists (
    select 1 from public.wbs_revisions r
    where r.project_id in (v_old_project_id, v_new_project_id)
      and r.status = 'submitted'
  ) then
    raise exception 'Approved WBS quantities are read-only; propose an amendment instead'
      using errcode = 'check_violation';
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_wbs_node_quantities_lock_guard on public.wbs_node_quantities;
drop trigger if exists trg_wbs_node_quantities_governance_guard on public.wbs_node_quantities;
create trigger trg_wbs_node_quantities_governance_guard
  before insert or update or delete on public.wbs_node_quantities
  for each row execute function public.wbs_node_quantities_governance_guard();

create or replace function public.wbs_tasks_lock_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  return coalesce(new, old);
end;
$$;

comment on function public.wbs_tasks_lock_guard() is
  'Legacy trigger function retained as a no-op: WBS governance freezes structure, not task execution.';

drop policy if exists "Authenticated users can create wbs nodes" on public.wbs_nodes;
drop policy if exists "Authenticated users can update wbs nodes" on public.wbs_nodes;
drop policy if exists "Admins can delete WBS nodes" on public.wbs_nodes;
drop policy if exists "Admins can delete wbs nodes" on public.wbs_nodes;

create policy "Project WBS editors can create nodes"
  on public.wbs_nodes for insert to authenticated
  with check (public.is_wbs_editor(project_id));

create policy "Project WBS editors can update nodes"
  on public.wbs_nodes for update to authenticated
  using (public.is_wbs_editor(project_id))
  with check (public.is_wbs_editor(project_id));

create policy "Admins can delete WBS nodes"
  on public.wbs_nodes for delete to authenticated
  using (public.is_admin());

drop policy if exists "Authenticated users can create wbs node quantities" on public.wbs_node_quantities;
drop policy if exists "Authenticated users can update wbs node quantities" on public.wbs_node_quantities;
drop policy if exists "Admins can delete wbs node quantities" on public.wbs_node_quantities;

create policy "Project WBS editors can create node quantities"
  on public.wbs_node_quantities for insert to authenticated
  with check (exists (
    select 1 from public.wbs_nodes n
    where n.id = wbs_node_quantities.wbs_node_id
      and public.is_wbs_editor(n.project_id)
  ));

create policy "Project WBS editors can update node quantities"
  on public.wbs_node_quantities for update to authenticated
  using (exists (
    select 1 from public.wbs_nodes n
    where n.id = wbs_node_quantities.wbs_node_id
      and public.is_wbs_editor(n.project_id)
  ))
  with check (exists (
    select 1 from public.wbs_nodes n
    where n.id = wbs_node_quantities.wbs_node_id
      and public.is_wbs_editor(n.project_id)
  ));

create policy "Admins can delete WBS node quantities"
  on public.wbs_node_quantities for delete to authenticated
  using (public.is_admin());

create or replace function public.wbs_initial_revision_submit(
  p_project_id uuid,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_snapshot jsonb;
  v_revision_id uuid;
begin
  if not public.is_wbs_editor(p_project_id, v_user_id) then
    raise exception 'You are not authorized to submit this project WBS'
      using errcode = 'insufficient_privilege';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'A reason is required to submit the WBS'
      using errcode = 'invalid_parameter_value';
  end if;
  if exists (select 1 from public.wbs_project_governance g where g.project_id = p_project_id) then
    raise exception 'This project already has an approved WBS baseline'
      using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.wbs_revisions r where r.project_id = p_project_id and r.status in ('draft', 'submitted')) then
    raise exception 'A WBS revision is already in progress'
      using errcode = 'check_violation';
  end if;

  v_snapshot := public.capture_wbs_revision_snapshot(p_project_id);
  if jsonb_array_length(v_snapshot -> 'nodes') = 0 then
    raise exception 'Add at least one WBS node before submitting'
      using errcode = 'check_violation';
  end if;

  insert into public.wbs_revisions (
    project_id, revision_number, revision_type, status, reason,
    proposed_snapshot, content_hash, created_by, submitted_by, submitted_at
  )
  values (
    p_project_id, 1, 'initial', 'submitted', btrim(p_reason),
    v_snapshot, md5(v_snapshot::text),
    v_user_id, v_user_id, now()
  )
  returning id into v_revision_id;

  insert into public.wbs_revision_audit (project_id, revision_id, event_type, actor_user_id, comment)
  values (p_project_id, v_revision_id, 'submitted', v_user_id, btrim(p_reason));
  perform public.notify_wbs_revision_event(
    p_project_id,
    v_revision_id,
    'wbs_revision_submitted',
    v_user_id,
    array(
      select a.user_id
      from public.wbs_revision_approvers a
      where a.active and public.is_admin(a.user_id)
    ),
    'WBS revision awaiting approval',
    format('Initial WBS baseline submitted for review: %s', btrim(p_reason))
  );
  return v_revision_id;
end;
$$;

create or replace function public.wbs_amendment_create(
  p_project_id uuid,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_governance public.wbs_project_governance%rowtype;
  v_revision_id uuid;
  v_snapshot jsonb;
begin
  if not public.is_wbs_editor(p_project_id, v_user_id) then
    raise exception 'You are not authorized to propose a WBS amendment'
      using errcode = 'insufficient_privilege';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'A reason is required to create an amendment'
      using errcode = 'invalid_parameter_value';
  end if;
  select * into v_governance
  from public.wbs_project_governance
  where project_id = p_project_id
  for update;
  if not found then
    raise exception 'Approve an initial WBS baseline before creating amendments'
      using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.wbs_revisions r where r.project_id = p_project_id and r.status in ('draft', 'submitted')) then
    raise exception 'A WBS revision is already in progress'
      using errcode = 'check_violation';
  end if;

  select proposed_snapshot into v_snapshot
  from public.wbs_revisions
  where id = v_governance.active_revision_id;
  if v_snapshot is null then
    raise exception 'The active WBS revision snapshot is missing'
      using errcode = 'integrity_constraint_violation';
  end if;

  insert into public.wbs_revisions (
    project_id, revision_number, base_revision_id, revision_type, status,
    reason, proposed_snapshot, content_hash, created_by
  )
  values (
    p_project_id, v_governance.active_revision_number + 1,
    v_governance.active_revision_id, 'amendment', 'draft',
    btrim(p_reason), v_snapshot,
    md5(v_snapshot::text),
    v_user_id
  )
  returning id into v_revision_id;
  return v_revision_id;
end;
$$;

create or replace function public.wbs_revision_save_draft(
  p_revision_id uuid,
  p_snapshot jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project_id uuid;
begin
  select project_id into v_project_id
  from public.wbs_revisions
  where id = p_revision_id and status = 'draft'
  for update;
  if not found then
    raise exception 'The WBS amendment draft is no longer editable'
      using errcode = 'check_violation';
  end if;
  if not public.is_wbs_editor(v_project_id) then
    raise exception 'You are not authorized to edit this WBS amendment'
      using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(p_snapshot) <> 'object'
     or jsonb_typeof(p_snapshot -> 'nodes') <> 'array' then
    raise exception 'The proposed WBS snapshot is invalid'
      using errcode = 'invalid_parameter_value';
  end if;
  if jsonb_array_length(p_snapshot -> 'nodes') = 0 then
    raise exception 'An amendment cannot leave the WBS empty'
      using errcode = 'check_violation';
  end if;

  update public.wbs_revisions
  set proposed_snapshot = p_snapshot,
      content_hash = md5(p_snapshot::text),
      updated_at = now()
  where id = p_revision_id;
end;
$$;

create or replace function public.wbs_revision_submit(p_revision_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_revision public.wbs_revisions%rowtype;
begin
  select * into v_revision
  from public.wbs_revisions
  where id = p_revision_id
  for update;
  if not found or v_revision.status <> 'draft' then
    raise exception 'The WBS amendment draft is no longer submittable'
      using errcode = 'check_violation';
  end if;
  if not public.is_wbs_editor(v_revision.project_id) then
    raise exception 'You are not authorized to submit this WBS amendment'
      using errcode = 'insufficient_privilege';
  end if;
  if coalesce(btrim(v_revision.reason), '') = '' then
    raise exception 'An amendment reason is required'
      using errcode = 'invalid_parameter_value';
  end if;
  if jsonb_array_length(v_revision.proposed_snapshot -> 'nodes') = 0 then
    raise exception 'An amendment cannot leave the WBS empty'
      using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.wbs_revisions r where r.project_id = v_revision.project_id and r.status = 'submitted') then
    raise exception 'Another WBS revision is already awaiting approval'
      using errcode = 'check_violation';
  end if;

  update public.wbs_revisions
  set status = 'submitted',
      submitted_by = auth.uid(),
      submitted_at = now(),
      updated_at = now()
  where id = p_revision_id;

  insert into public.wbs_revision_audit (project_id, revision_id, event_type, actor_user_id, comment)
  values (v_revision.project_id, p_revision_id, 'submitted', auth.uid(), v_revision.reason);
  perform public.notify_wbs_revision_event(
    v_revision.project_id,
    p_revision_id,
    'wbs_revision_submitted',
    auth.uid(),
    array(
      select a.user_id
      from public.wbs_revision_approvers a
      where a.active and public.is_admin(a.user_id)
    ),
    'WBS amendment awaiting approval',
    format('WBS revision %s submitted for review: %s', v_revision.revision_number, v_revision.reason)
  );
end;
$$;

create or replace function public.wbs_revision_withdraw(p_revision_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_revision public.wbs_revisions%rowtype;
begin
  select * into v_revision
  from public.wbs_revisions
  where id = p_revision_id and status = 'submitted'
  for update;
  if not found then
    raise exception 'The WBS revision is no longer pending'
      using errcode = 'check_violation';
  end if;
  if v_revision.submitted_by <> auth.uid()
     and not public.is_admin()
     and not public.is_wbs_editor(v_revision.project_id) then
    raise exception 'Only the submitter or a project WBS editor can withdraw this revision'
      using errcode = 'insufficient_privilege';
  end if;
  update public.wbs_revisions
  set status = 'withdrawn', updated_at = now()
  where id = p_revision_id;
  insert into public.wbs_revision_audit (project_id, revision_id, event_type, actor_user_id)
  values (v_revision.project_id, p_revision_id, 'withdrawn', auth.uid());
end;
$$;

create or replace function public.wbs_revision_apply_snapshot(
  p_revision_id uuid,
  p_project_id uuid,
  p_snapshot jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token uuid := gen_random_uuid();
  v_item jsonb;
  v_quantity jsonb;
  v_node_id uuid;
  v_row public.wbs_nodes%rowtype;
  v_insert_row public.wbs_nodes%rowtype;
  v_insert_json jsonb;
  v_delete_ids uuid[];
  v_columns text;
  v_values text;
  v_updates text;
  v_constraint record;
  v_has_references boolean;
begin
  insert into public.wbs_revision_apply_context (backend_pid, transaction_id, revision_id, token)
  values (pg_backend_pid(), txid_current(), p_revision_id, v_token);
  perform set_config('dcos.wbs_apply_token', v_token::text, true);

  if exists (
    select 1
    from jsonb_array_elements(p_snapshot -> 'nodes') n
    where nullif(n.value ->> 'id', '') is null
       or nullif(n.value ->> 'wbs_code', '') is null
       or nullif(n.value ->> 'wbs_name', '') is null
       or nullif(n.value ->> 'node_type', '') is null
  ) then
    raise exception 'Every proposed WBS node needs an id, code, name, and type'
      using errcode = 'invalid_parameter_value';
  end if;

  if exists (
    select n.value ->> 'id'
    from jsonb_array_elements(p_snapshot -> 'nodes') n
    group by n.value ->> 'id'
    having count(*) > 1
  ) then
    raise exception 'The proposed WBS contains duplicate node ids'
      using errcode = 'unique_violation';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_snapshot -> 'nodes') n
    where nullif(n.value ->> 'parent_id', '') is not null
      and not exists (
        select 1 from jsonb_array_elements(p_snapshot -> 'nodes') p
        where p.value ->> 'id' = n.value ->> 'parent_id'
      )
  ) then
    raise exception 'Every proposed node parent must be in the same revision'
      using errcode = 'foreign_key_violation';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_snapshot -> 'nodes') n
    where n.value ->> 'id' = n.value ->> 'parent_id'
       or (n.value ? 'project_id' and n.value ->> 'project_id' <> p_project_id::text)
  ) then
    raise exception 'A WBS node cannot parent itself or belong to another project'
      using errcode = 'check_violation';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_snapshot -> 'nodes') n
    group by n.value ->> 'parent_id', n.value ->> 'wbs_code'
    having count(*) > 1
  ) then
    raise exception 'Sibling WBS codes must be unique in the proposed revision'
      using errcode = 'unique_violation';
  end if;

  if exists (
    with recursive node_links as (
      select (value ->> 'id')::uuid as id,
             nullif(value ->> 'parent_id', '')::uuid as parent_id
      from jsonb_array_elements(p_snapshot -> 'nodes')
    ),
    ancestry(start_id, current_id, path, cycle_found) as (
      select id, parent_id, array[id], false
      from node_links
      union all
      select a.start_id, p.parent_id, a.path || p.id, p.id = any(a.path)
      from ancestry a
      join node_links p on p.id = a.current_id
      where a.current_id is not null and not a.cycle_found
    )
    select 1 from ancestry where cycle_found
  ) then
    raise exception 'The proposed WBS contains a hierarchy cycle'
      using errcode = 'check_violation';
  end if;

  select array_agg(n.id)
  into v_delete_ids
  from public.wbs_nodes n
  where n.project_id = p_project_id
    and not exists (
      select 1 from jsonb_array_elements(p_snapshot -> 'nodes') proposed
      where proposed.value ->> 'id' = n.id::text
    );

  if coalesce(array_length(v_delete_ids, 1), 0) > 0 then
    for v_constraint in
      select c.conrelid::regclass as relation,
             a.attname as column_name,
             ns.nspname as schema_name,
             rel.relname as table_name
      from pg_constraint c
      join pg_class rel on rel.oid = c.conrelid
      join pg_namespace ns on ns.oid = rel.relnamespace
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      where c.contype = 'f'
        and c.confrelid = 'public.wbs_nodes'::regclass
        and c.conrelid not in ('public.wbs_nodes'::regclass, 'public.wbs_node_quantities'::regclass)
        and array_length(c.conkey, 1) = 1
    loop
      execute format(
        'select exists (select 1 from %I.%I where %I = any ($1))',
        v_constraint.schema_name,
        v_constraint.table_name,
        v_constraint.column_name
      )
      into v_has_references
      using v_delete_ids;
      if v_has_references then
        raise exception 'Cannot remove WBS nodes referenced by %. Reassign or retain the affected records first.',
          v_constraint.relation
          using errcode = 'foreign_key_violation';
      end if;
    end loop;
  end if;

  select string_agg(format('%I = ($2).%I', a.attname, a.attname), ', ' order by a.attnum)
  into v_updates
  from pg_attribute a
  where a.attrelid = 'public.wbs_nodes'::regclass
    and a.attnum > 0
    and not a.attisdropped
    and a.attgenerated = ''
    and a.attname not in (
      'id', 'project_id', 'status', 'progress_percent', 'full_path',
      'created_at', 'updated_at', 'is_locked', 'locked_at', 'locked_by'
    );

  -- Free sibling-code keys before applying the snapshot so valid code swaps
  -- and node moves cannot collide with rows that have not yet been updated.
  update public.wbs_nodes
  set wbs_code = '__wbs_revision_' || v_token::text || '_' || id::text
  where project_id = p_project_id;

  for v_item in
    with recursive ordered_nodes as (
      select n.value, 0 as depth
      from jsonb_array_elements(p_snapshot -> 'nodes') n
      where nullif(n.value ->> 'parent_id', '') is null
      union all
      select child.value, parent.depth + 1
      from ordered_nodes parent
      join jsonb_array_elements(p_snapshot -> 'nodes') child
        on child.value ->> 'parent_id' = parent.value ->> 'id'
    )
    select value
    from ordered_nodes
    order by depth, value ->> 'id'
  loop
    v_node_id := (v_item ->> 'id')::uuid;
    select * into v_row
    from public.wbs_nodes
    where id = v_node_id and project_id = p_project_id
    for update;

    if found then
      v_row := jsonb_populate_record(v_row, v_item - 'quantities');
      execute format(
        'update public.wbs_nodes set %s, updated_at = now() where id = $1',
        v_updates
      )
      using v_node_id, v_row;
    else
      if exists (select 1 from public.wbs_nodes where id = v_node_id) then
        raise exception 'A proposed node id belongs to a different project'
          using errcode = 'foreign_key_violation';
      end if;
      v_insert_json := (v_item - 'quantities') || jsonb_build_object(
        'project_id', p_project_id,
        'status', 'active',
        'progress_percent', 0,
        'full_path', null,
        'created_at', now(),
        'updated_at', now(),
        'is_locked', false,
        'locked_at', null,
        'locked_by', null
      );
      v_insert_row := jsonb_populate_record(null::public.wbs_nodes, v_insert_json);
      select string_agg(format('%I', a.attname), ', ' order by a.attnum),
             string_agg(format('($1).%I', a.attname), ', ' order by a.attnum)
      into v_columns, v_values
      from pg_attribute a
      where a.attrelid = 'public.wbs_nodes'::regclass
        and a.attnum > 0
        and not a.attisdropped
        and a.attgenerated = ''
        and v_insert_json ? a.attname;
      execute format('insert into public.wbs_nodes (%s) values (%s)', v_columns, v_values)
      using v_insert_row;
    end if;

    if jsonb_typeof(v_item -> 'quantities') = 'array' then
      for v_quantity in select value from jsonb_array_elements(v_item -> 'quantities')
      loop
        insert into public.wbs_node_quantities (
          wbs_node_id, metric_code, value, unit, source, revision_reason
        )
        values (
          v_node_id,
          v_quantity ->> 'metric_code',
          (v_quantity ->> 'value')::numeric,
          coalesce(v_quantity ->> 'unit', 'm2'),
          v_quantity ->> 'source',
          v_quantity ->> 'revision_reason'
        )
        on conflict (wbs_node_id, metric_code) do update
          set value = excluded.value,
              unit = excluded.unit,
              source = excluded.source,
              revision_reason = excluded.revision_reason,
              revised_at = now(),
              revised_by = auth.uid();
      end loop;
      delete from public.wbs_node_quantities q
      where q.wbs_node_id = v_node_id
        and not exists (
          select 1
          from jsonb_array_elements(v_item -> 'quantities') proposed
          where proposed.value ->> 'metric_code' = q.metric_code
        );
    end if;
  end loop;

  if coalesce(array_length(v_delete_ids, 1), 0) > 0 then
    delete from public.wbs_nodes where id = any(v_delete_ids);
  end if;

  delete from public.wbs_revision_apply_context
  where backend_pid = pg_backend_pid()
    and transaction_id = txid_current();
  perform set_config('dcos.wbs_apply_token', '', true);
end;
$$;

revoke all on function public.wbs_revision_apply_snapshot(uuid, uuid, jsonb) from public, anon, authenticated;

create or replace function public.wbs_revision_decide(
  p_revision_id uuid,
  p_decision text,
  p_comment text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_revision public.wbs_revisions%rowtype;
  v_governance public.wbs_project_governance%rowtype;
begin
  if p_decision not in ('approve', 'reject') then
    raise exception 'Decision must be approve or reject'
      using errcode = 'invalid_parameter_value';
  end if;
  if not public.is_wbs_revision_approver(auth.uid()) then
    raise exception 'Only a designated full-access system approver can decide WBS revisions'
      using errcode = 'insufficient_privilege';
  end if;
  if p_decision = 'reject' and coalesce(btrim(p_comment), '') = '' then
    raise exception 'A comment is required when rejecting a WBS revision'
      using errcode = 'invalid_parameter_value';
  end if;

  select * into v_revision
  from public.wbs_revisions
  where id = p_revision_id
  for update;
  if not found or v_revision.status <> 'submitted' then
    raise exception 'This WBS revision is no longer awaiting approval'
      using errcode = 'check_violation';
  end if;
  if v_revision.submitted_by = auth.uid() then
    raise exception 'The WBS revision submitter cannot approve or reject their own submission'
      using errcode = 'insufficient_privilege';
  end if;

  if p_decision = 'reject' then
    update public.wbs_revisions
    set status = 'rejected',
        decided_by = auth.uid(),
        decided_at = now(),
        decision_comment = btrim(p_comment),
        updated_at = now()
    where id = p_revision_id;
    insert into public.wbs_revision_audit (project_id, revision_id, event_type, actor_user_id, comment)
    values (v_revision.project_id, p_revision_id, 'rejected', auth.uid(), btrim(p_comment));
    perform public.notify_wbs_revision_event(
      v_revision.project_id,
      p_revision_id,
      'wbs_revision_decided',
      auth.uid(),
      array(
        select pm.user_id
        from public.project_members pm
        where pm.project_id = v_revision.project_id
        union
        select v_revision.submitted_by
        union
        select p.project_manager_id
        from public.projects p
        where p.id = v_revision.project_id
      ),
      'WBS revision rejected',
      format('WBS revision %s was rejected: %s', v_revision.revision_number, btrim(p_comment))
    );
    return;
  end if;

  if v_revision.revision_type = 'initial' then
    if exists (select 1 from public.wbs_project_governance g where g.project_id = v_revision.project_id) then
      raise exception 'An initial WBS revision cannot replace an existing approved baseline'
        using errcode = 'serialization_failure';
    end if;
    if public.capture_wbs_revision_snapshot(v_revision.project_id) <> v_revision.proposed_snapshot then
      raise exception 'The WBS changed after submission. Withdraw and submit the latest structure again.'
        using errcode = 'serialization_failure';
    end if;
  else
    select * into v_governance
    from public.wbs_project_governance
    where project_id = v_revision.project_id
    for update;
    if not found
       or v_governance.active_revision_id <> v_revision.base_revision_id
       or v_governance.active_revision_number + 1 <> v_revision.revision_number then
      raise exception 'This amendment is based on a stale WBS revision. Create a new amendment from the active baseline.'
        using errcode = 'serialization_failure';
    end if;
    perform public.wbs_revision_apply_snapshot(
      p_revision_id,
      v_revision.project_id,
      v_revision.proposed_snapshot
    );
  end if;

  update public.wbs_revisions
  set status = 'approved',
      decided_by = auth.uid(),
      decided_at = now(),
      decision_comment = nullif(btrim(p_comment), ''),
      applied_at = now(),
      updated_at = now()
  where id = p_revision_id;

  insert into public.wbs_project_governance (
    project_id, active_revision_id, active_revision_number, approved_at, approved_by, updated_at
  )
  values (
    v_revision.project_id, p_revision_id, v_revision.revision_number, now(), auth.uid(), now()
  )
  on conflict (project_id) do update
    set active_revision_id = excluded.active_revision_id,
        active_revision_number = excluded.active_revision_number,
        approved_at = excluded.approved_at,
        approved_by = excluded.approved_by,
        updated_at = excluded.updated_at;

  insert into public.wbs_revision_audit (project_id, revision_id, event_type, actor_user_id, comment)
  values (v_revision.project_id, p_revision_id, 'approved', auth.uid(), nullif(btrim(p_comment), ''));
  insert into public.wbs_revision_audit (project_id, revision_id, event_type, actor_user_id, comment)
  values (v_revision.project_id, p_revision_id, 'applied', auth.uid(), null);
  perform public.notify_wbs_revision_event(
    v_revision.project_id,
    p_revision_id,
    'wbs_revision_decided',
    auth.uid(),
    array(
      select pm.user_id
      from public.project_members pm
      where pm.project_id = v_revision.project_id
      union
      select v_revision.submitted_by
      union
      select p.project_manager_id
      from public.projects p
      where p.id = v_revision.project_id
    ),
    'WBS revision approved',
    format('WBS revision %s was approved and applied.', v_revision.revision_number)
  );
end;
$$;

revoke all on function public.wbs_initial_revision_submit(uuid, text) from public, anon;
revoke all on function public.wbs_amendment_create(uuid, text) from public, anon;
revoke all on function public.wbs_revision_save_draft(uuid, jsonb) from public, anon;
revoke all on function public.wbs_revision_submit(uuid) from public, anon;
revoke all on function public.wbs_revision_withdraw(uuid) from public, anon;
revoke all on function public.wbs_revision_decide(uuid, text, text) from public, anon;

grant execute on function public.wbs_initial_revision_submit(uuid, text) to authenticated, service_role;
grant execute on function public.wbs_amendment_create(uuid, text) to authenticated, service_role;
grant execute on function public.wbs_revision_save_draft(uuid, jsonb) to authenticated, service_role;
grant execute on function public.wbs_revision_submit(uuid) to authenticated, service_role;
grant execute on function public.wbs_revision_withdraw(uuid) to authenticated, service_role;
grant execute on function public.wbs_revision_decide(uuid, text, text) to authenticated, service_role;

comment on table public.wbs_revisions is
  'Append-only approval history for project WBS baselines and amendments; only draft snapshots may be edited through the revision RPC.';
comment on table public.wbs_project_governance is
  'Active approved WBS revision pointer. Structural updates are blocked until an approved amendment is applied transactionally.';
comment on table public.wbs_revision_approvers is
  'Explicit approver assignment; a user must also retain full system admin access to decide a WBS revision.';
