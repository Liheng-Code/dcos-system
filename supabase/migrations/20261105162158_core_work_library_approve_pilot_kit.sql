-- Work Library: approve the pilot kit KIT-RES-HIGHRISE and its recipes (2026-11-05, workflow review step 2a).
--
-- Drafts are preview-only in Generate (kit-plan.ts generateBlockers), so no project could generate yet. The user chose
-- to approve one kit first, run Generate end-to-end on a test project, then approve the other 13. This approves the
-- kit and the current version of every recipe its parts use (basement, ground, podium, typical, roof, site).
-- TPL-BLD-PODIUM-001 and TPL-EXT-COM-001 are shared with other kits: approving freezes their steps (a change needs a
-- new version); the other kits stay draft, so they remain preview-only. Recipes go draft -> under_review -> approved
-- (the template guard has no direct draft -> approved). Approver as in 20261104163001. Re-runnable.

create temp table _pilot_recipe on commit drop as
select distinct on (t.code) t.id
  from public.plan_act_kits k
  join public.plan_act_kit_items ki on ki.kit_id = k.id
  join public.plan_act_templates t on t.code = ki.template_code and t.status not in ('superseded', 'archived')
 where k.code = 'KIT-RES-HIGHRISE' and k.status not in ('superseded', 'archived')
 order by t.code, t.version desc;

update public.plan_act_templates set status = 'under_review'
 where id in (select id from _pilot_recipe) and status = 'draft';
update public.plan_act_templates
   set status = 'approved', approved_by = '73c2d06c-6af7-414d-97a9-2658fe74243e', approved_at = now()
 where id in (select id from _pilot_recipe) and status = 'under_review';

update public.plan_act_kits
   set status = 'approved', approved_by = '73c2d06c-6af7-414d-97a9-2658fe74243e', approved_at = now()
 where code = 'KIT-RES-HIGHRISE' and status = 'draft';
