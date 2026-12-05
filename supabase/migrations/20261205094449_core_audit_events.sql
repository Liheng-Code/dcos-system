-- WP1 Central audit log (Construction-DCOS v1.0, ADR-001 D2; plan docs/00-System Construction-DCOS-v1.0-Plan.md §3, §5).
--
-- One company-wide, append-only audit trail: who changed what, when, old and new values, and whether a person,
-- the system or AI made the change. Additive only: the per-module audit tables (qs_audit_log, procurement_audit_log,
-- user_audit_logs, ...) are not changed.
--
--   public.audit_events            append-only table (no update, delete or truncate, for any role)
--   public.audit_events_trigger()  row trigger that writes one event per insert, update or delete
--   public.audit_enable(table, redact, ignore)  attaches the trigger to a table
--   public.audit_log_event(...)    explicit business events (approve, reject, submit, assign, export) for server code
--   public.audit_events_v          read view with actor names, under the caller's row-level security
--
-- Session settings read by the trigger (set with set_config(..., true) inside the same transaction):
--   dcos.actor_type     'user' | 'system' | 'ai'   (default: user when signed in, else system)
--   dcos.on_behalf_of   uuid of the person an AI or system action is for
--   dcos.audit_reason   free text reason for the change
--   dcos.request_id     request id; falls back to the x-request-id request header
--
-- Read access: has_permission('admin_config', 'view_audit_logs', 'view') (seeded for L0 to L4).

-- ---------------------------------------------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists public.audit_events (
  id              uuid primary key default gen_random_uuid(),
  occurred_at     timestamptz not null default clock_timestamp(),
  transaction_id  bigint not null default txid_current(),
  company_id      uuid,
  actor_id        uuid,
  actor_type      text not null default 'user',
  on_behalf_of    uuid,
  table_schema    text not null default 'public',
  table_name      text not null,
  record_id       text,
  action          text not null,
  old_values      jsonb,
  new_values      jsonb,
  changed_fields  text[],
  project_id      uuid,
  request_id      text,
  reason          text,
  constraint audit_events_actor_type_check check (actor_type in ('user', 'system', 'ai')),
  constraint audit_events_action_check check (action in ('insert', 'update', 'delete', 'submit', 'approve', 'reject', 'assign', 'export'))
);

-- No foreign keys on purpose: an audit row must outlive the user, project or company it names.
comment on table public.audit_events is
  'WP1 central audit trail. Append-only: no role may update, delete or truncate it. Written only by audit_events_trigger() and audit_log_event().';
comment on column public.audit_events.record_id is 'Primary key of the changed row as text; composite keys joined with ":".';
comment on column public.audit_events.old_values is 'Row before the change. Columns listed as redacted for the table hold "[redacted]".';
comment on column public.audit_events.changed_fields is 'Columns whose value changed (update only).';

create index if not exists audit_events_occurred_at_idx on public.audit_events (occurred_at desc);
create index if not exists audit_events_table_record_idx on public.audit_events (table_name, record_id);
create index if not exists audit_events_actor_idx on public.audit_events (actor_id, occurred_at desc);
create index if not exists audit_events_project_idx on public.audit_events (project_id, occurred_at desc) where project_id is not null;
create index if not exists audit_events_company_idx on public.audit_events (company_id, occurred_at desc);

-- ---------------------------------------------------------------------------------------------------------------
-- Append-only guard. Triggers stop service_role and table owners too; privileges alone would not.
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.audit_events_block_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_events is append-only: % is not allowed', lower(tg_op)
    using errcode = 'insufficient_privilege';
end;
$$;

drop trigger if exists audit_events_no_update_delete on public.audit_events;
create trigger audit_events_no_update_delete
  before update or delete on public.audit_events
  for each row execute function public.audit_events_block_change();

drop trigger if exists audit_events_no_truncate on public.audit_events;
create trigger audit_events_no_truncate
  before truncate on public.audit_events
  for each statement execute function public.audit_events_block_change();

alter table public.audit_events enable row level security;
alter table public.audit_events force row level security;

revoke all on public.audit_events from anon, authenticated, service_role;
grant select on public.audit_events to authenticated, service_role;

drop policy if exists audit_events_select on public.audit_events;
create policy audit_events_select on public.audit_events
  for select to authenticated
  using ((select public.has_permission('admin_config', 'view_audit_logs', 'view')));
-- No insert, update or delete policy: rows are written only by the security-definer functions below.

-- service_role bypasses RLS for reads only (it has no write privilege and the guard triggers block changes).

-- ---------------------------------------------------------------------------------------------------------------
-- Context helpers
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.audit_current_context(
  out o_actor_id uuid,
  out o_actor_type text,
  out o_on_behalf_of uuid,
  out o_reason text,
  out o_request_id text
)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_type text := nullif(current_setting('dcos.actor_type', true), '');
  v_behalf text := nullif(current_setting('dcos.on_behalf_of', true), '');
  v_headers text := nullif(current_setting('request.headers', true), '');
begin
  o_actor_id := auth.uid();
  o_actor_type := case
    when v_type in ('user', 'system', 'ai') then v_type
    when o_actor_id is null then 'system'
    else 'user'
  end;
  if v_behalf ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    o_on_behalf_of := v_behalf::uuid;
  end if;
  o_reason := nullif(current_setting('dcos.audit_reason', true), '');
  o_request_id := nullif(current_setting('dcos.request_id', true), '');
  if o_request_id is null and v_headers is not null then
    begin
      o_request_id := (v_headers::jsonb) ->> 'x-request-id';
    exception when others then
      o_request_id := null;
    end;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Row trigger. TG_ARGV[0] = primary-key columns, TG_ARGV[1] = redacted columns, TG_ARGV[2] = ignored columns
-- (each a comma-separated list; set by audit_enable). An update that changes only ignored columns, or nothing,
-- writes no event.
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.audit_events_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pk text[] := string_to_array(nullif(tg_argv[0], ''), ',');
  v_redact text[] := coalesce(string_to_array(nullif(tg_argv[1], ''), ','), '{}');
  v_ignore text[] := coalesce(string_to_array(nullif(tg_argv[2], ''), ','), '{}') || array['updated_at', 'updated_by'];
  v_old jsonb;
  v_new jsonb;
  v_row jsonb;
  v_changed text[];
  v_record text;
  v_company uuid;
  v_project uuid;
  v_col text;
  v_ctx record;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_old := to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := to_jsonb(new); end if;
  v_row := coalesce(v_new, v_old);

  if tg_op = 'UPDATE' then
    select coalesce(array_agg(k order by k), '{}') into v_changed
    from jsonb_object_keys(v_new) k
    where v_new -> k is distinct from v_old -> k;
    if not exists (select 1 from unnest(v_changed) c where c <> all (v_ignore)) then
      return null;
    end if;
  end if;

  -- Record key, from the primary-key columns (composite keys joined with ':').
  if v_pk is not null then
    select string_agg(v_row ->> c, ':' order by ord) into v_record
    from unnest(v_pk) with ordinality as t(c, ord);
  else
    v_record := v_row ->> 'id';
  end if;

  -- Redaction: keep the fact that a sensitive column changed, never its value.
  foreach v_col in array v_redact loop
    if v_old ? v_col and v_old -> v_col <> 'null'::jsonb then v_old := jsonb_set(v_old, array[v_col], '"[redacted]"'); end if;
    if v_new ? v_col and v_new -> v_col <> 'null'::jsonb then v_new := jsonb_set(v_new, array[v_col], '"[redacted]"'); end if;
  end loop;

  select * into v_ctx from public.audit_current_context();

  v_project := case
    when tg_table_name = 'projects' then (v_row ->> 'id')::uuid
    when v_row ? 'project_id' then (v_row ->> 'project_id')::uuid
  end;

  if v_row ? 'company_id' and v_row ->> 'company_id' is not null then
    v_company := (v_row ->> 'company_id')::uuid;
  elsif tg_table_name = 'companies' then
    v_company := (v_row ->> 'id')::uuid;
  elsif v_ctx.o_actor_id is not null then
    select p.company_id into v_company from public.profiles p where p.id = v_ctx.o_actor_id;
  end if;

  insert into public.audit_events (
    company_id, actor_id, actor_type, on_behalf_of, table_schema, table_name, record_id, action,
    old_values, new_values, changed_fields, project_id, request_id, reason
  ) values (
    v_company, v_ctx.o_actor_id, v_ctx.o_actor_type, v_ctx.o_on_behalf_of, tg_table_schema, tg_table_name, v_record,
    lower(tg_op), v_old, v_new, case when tg_op = 'UPDATE' then v_changed end, v_project, v_ctx.o_request_id,
    v_ctx.o_reason
  );

  return null;
end;
$$;

revoke all on function public.audit_events_trigger() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Attach the audit trigger to a table. Re-running it replaces the trigger (for example to change the redact list).
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.audit_enable(
  p_table regclass,
  p_redact text[] default '{}',
  p_ignore text[] default '{}'
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_pk text;
begin
  select string_agg(a.attname, ',' order by array_position(i.indkey::int2[], a.attnum))
    into v_pk
  from pg_index i
  join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
  where i.indrelid = p_table and i.indisprimary;

  execute format('drop trigger if exists zz_audit_events on %s', p_table);
  execute format(
    'create trigger zz_audit_events after insert or update or delete on %s '
    'for each row execute function public.audit_events_trigger(%L, %L, %L)',
    p_table, coalesce(v_pk, ''), array_to_string(p_redact, ','), array_to_string(p_ignore, ',')
  );
end;
$$;

revoke all on function public.audit_enable(regclass, text[], text[]) from public, anon, authenticated, service_role;

comment on function public.audit_enable(regclass, text[], text[]) is
  'Attach the WP1 audit trigger (zz_audit_events) to a table. p_redact: columns stored as "[redacted]". '
  'p_ignore: columns whose change alone writes no event (updated_at and updated_by are always ignored).';

-- ---------------------------------------------------------------------------------------------------------------
-- Explicit business events, for server code and database functions (not callable from the browser).
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.audit_log_event(
  p_action text,
  p_table_name text,
  p_record_id text,
  p_details jsonb default null,
  p_project_id uuid default null,
  p_company_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ctx record;
  v_id uuid;
  v_company uuid := p_company_id;
begin
  if p_action not in ('submit', 'approve', 'reject', 'assign', 'export') then
    raise exception 'audit_log_event: action % is not a business event', p_action using errcode = 'check_violation';
  end if;
  select * into v_ctx from public.audit_current_context();
  if v_company is null and v_ctx.o_actor_id is not null then
    select p.company_id into v_company from public.profiles p where p.id = v_ctx.o_actor_id;
  end if;
  insert into public.audit_events (
    company_id, actor_id, actor_type, on_behalf_of, table_name, record_id, action, new_values, project_id,
    request_id, reason
  ) values (
    v_company, v_ctx.o_actor_id, v_ctx.o_actor_type, v_ctx.o_on_behalf_of, p_table_name, p_record_id, p_action,
    p_details, p_project_id, v_ctx.o_request_id, v_ctx.o_reason
  ) returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.audit_log_event(text, text, text, jsonb, uuid, uuid) from public, anon, authenticated;
grant execute on function public.audit_log_event(text, text, text, jsonb, uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- Read view: events with actor names, under the caller's RLS on audit_events (security_invoker).
-- ---------------------------------------------------------------------------------------------------------------
drop view if exists public.audit_events_v;
create view public.audit_events_v
with (security_invoker = true)
as
select
  e.id, e.occurred_at, e.transaction_id, e.company_id, e.actor_id, e.actor_type, e.on_behalf_of,
  e.table_schema, e.table_name, e.record_id, e.action, e.old_values, e.new_values, e.changed_fields,
  e.project_id, e.request_id, e.reason,
  coalesce(a.full_name, a.email) as actor_name,
  coalesce(b.full_name, b.email) as on_behalf_of_name,
  pr.project_code
from public.audit_events e
left join public.profiles a on a.id = e.actor_id
left join public.profiles b on b.id = e.on_behalf_of
left join public.projects pr on pr.id = e.project_id;

revoke all on public.audit_events_v from anon, authenticated, service_role;
grant select on public.audit_events_v to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- Attach to the v1.0 organisation, people, permission and project tables that exist today. Later work packages
-- call audit_enable() for the tables they add (employees, role_assignments, delegations, ...).
-- ---------------------------------------------------------------------------------------------------------------
do $$
declare
  v_profiles_redact text[] := array[
    'date_of_birth', 'phone', 'address', 'current_address', 'permanent_address',
    'emergency_contact_name', 'emergency_contact_relationship', 'emergency_contact_phone', 'emergency_contact_address',
    'national_id_number', 'passport_number', 'visa_number', 'work_permit_number', 'tax_identification_number',
    'rfid_card', 'fingerprint_id', 'face_recognition_id', 'telegram_user_id'
  ];
  v_t text;
begin
  foreach v_t in array array[
    'companies', 'departments', 'positions', 'teams', 'reporting_structure',
    'roles', 'role_permissions', 'user_roles', 'approval_thresholds',
    'projects', 'project_members', 'stakeholders'
  ] loop
    if to_regclass('public.' || v_t) is not null then
      perform public.audit_enable(('public.' || v_t)::regclass);
    end if;
  end loop;

  if to_regclass('public.profiles') is not null then
    perform public.audit_enable(
      'public.profiles'::regclass,
      v_profiles_redact,
      array['last_login_at', 'first_login_at']
    );
  end if;
end;
$$;
