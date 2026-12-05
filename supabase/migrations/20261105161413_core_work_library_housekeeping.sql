-- Work Library / WBS Templates housekeeping after the alignment (2026-11-05, workflow review steps 2b, 3d, 4a).
--
-- 1. Archive the shared original recipes that no kit uses any more. 20261105142136 gave every kit part its own
--    copy (<recipe>-<kit>-<PART>), so the originals (e.g. TPL-RES-VILLA-GF-001) only clutter the pickers. Every
--    draft or approved recipe with no kit item is archived (19 on 2026-11-05, incl. the never-used
--    TPL-STR-HR-RC-FLOOR-001 and the approved TPL-BLD-TYP-FLOOR-001); rows, items and past generation runs stay.
--    Re-runnable.
-- 2. "7F Mixed-use (from PRJ-2026-004-PC)" gets the level template its project uses, DCOS-Floor-Template
--    (B2 + G + 3 + PH + RF); only when it has none.
-- 3. Projects whose WBS was applied from a template before the templates carried master_code (PJR-2026-011,
--    PRJ-2026-005) get their Work Library links: a task with no activity whose name has exactly one master_code in the
--    project's own template takes that activity (active version, else newest, as apply_wbs_template). Tasks already
--    linked are not touched; nothing else on the task changes (dcos.master_repoint passes the lock guard).

-- 1 ─ archive unused recipes (approved ones step back to draft first: approved -> archived is not a legal change)
create temp table _unused_recipe on commit drop as
select t.id from public.plan_act_templates t
 where t.status in ('draft', 'approved')
   and not exists (select 1 from public.plan_act_kit_items ki where ki.template_code = t.code);

update public.plan_act_templates t set status = 'draft'
 where t.id in (select id from _unused_recipe) and t.status = 'approved';
update public.plan_act_templates t set status = 'archived'
 where t.id in (select id from _unused_recipe) and t.status = 'draft';

-- 2 ─ default level template for the 7F mixed-use WBS template
update public.wbs_templates w
   set default_level_template_id = lt.id
  from public.level_naming_templates lt
 where w.template_name = '7F Mixed-use (from PRJ-2026-004-PC)'
   and w.default_level_template_id is null
   and lt.template_name = 'DCOS-Floor-Template';

-- 3 ─ back-link template-applied project tasks to the Work Library
select set_config('dcos.master_repoint', 'on', true);

with tt as (
  select p.id as project_id, x->>'task_name' as task_name, btrim(x->>'master_code') as master_code
    from public.projects p
    join public.wbs_templates w on w.id = p.wbs_template_id
   cross join lateral jsonb_path_query(w.content, '$.**.tasks[*]') x
   where p.project_code in ('PJR-2026-011', 'PRJ-2026-005')
     and coalesce(btrim(x->>'master_code'), '') <> ''
), uniq as (
  select project_id, task_name, min(master_code) as master_code
    from tt group by project_id, task_name
  having count(distinct master_code) = 1
), masters as (
  select distinct on (m.code) m.code, m.id
    from public.plan_act_masters m
   where m.code in (select master_code from uniq)
     and m.status in ('active', 'approved', 'under_review', 'draft')
   order by m.code, (m.status = 'active') desc, m.version desc
)
update public.wbs_tasks t
   set activity_master_id = ms.id
  from uniq u
  join masters ms on ms.code = u.master_code
 where t.project_id = u.project_id
   and t.task_name = u.task_name
   and t.activity_master_id is null;
