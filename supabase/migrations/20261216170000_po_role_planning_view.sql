-- G13 (core integration review 00-26-06-19): the Procurement Officer role (PO) had no Planning
-- permission at all. Procurement already reads the programme through its own feed (Package Plan,
-- plan_feed_reader 'materials') and sees a project's tasks through team membership, but the PO
-- could not open the Planning screens (Gantt, look-ahead, programme) to check when work needs its
-- materials, nor see task quantities.
--
-- Grant READ-ONLY Planning view: schedule, programme and look-ahead (the set the VIEW role has), plus
-- task work, so the PO can see the quantity each task needs when sizing orders.
-- No edit, create, delete or approve. Data stays project-scoped: Planning tables and functions still
-- require project membership (is_project_member / my_project_ids).
-- Additive and idempotent: only turns view on; never turns anything off.

insert into public.role_permissions (role_code, module, action, view, scope)
values
  ('PO', 'planning', 'schedule',  true, 'project'),
  ('PO', 'planning', 'programme', true, 'project'),
  ('PO', 'planning', 'lookahead', true, 'project'),
  ('PO', 'planning', 'task_work', true, 'project')
on conflict (role_code, module, action) do update
  set view = true;
