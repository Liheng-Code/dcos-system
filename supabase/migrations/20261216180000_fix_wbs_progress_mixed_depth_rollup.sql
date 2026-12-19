-- Migration: 20261216180000_fix_wbs_progress_mixed_depth_rollup.sql
-- Purpose: Fix mixed-depth WBS progress roll-up in public.recalculate_wbs_progress.
--          Previously, the bottom-up depth loop updated parent nodes per child
--          depth `d = v_level - 1`, overwriting a parent node's progress_percent
--          when it had children at different depths (e.g. a leaf sibling 01.01
--          at depth 0 alongside a nested branch 01.04 at depth 1) and giving
--          intermediate nodes without direct tasks a weight of 0.
--          Computing each node's budget_cost-weighted average directly over its
--          full descendant subtree handles arbitrary/mixed depths and resets
--          empty nodes cleanly to 0.

create or replace function public.recalculate_wbs_progress(p_project_id uuid)
returns void
language plpgsql
as $$
begin
  -- Roll up every WBS node directly from all non-cancelled/rejected tasks in its subtree
  with recursive subtree as (
    select id as root_id, id as node_id
    from wbs_nodes
    where project_id = p_project_id
    union all
    select s.root_id, c.id as node_id
    from subtree s
    join wbs_nodes c on c.parent_id = s.node_id
    where c.project_id = p_project_id
  ),
  node_agg as (
    select
      s.root_id as wbs_node_id,
      sum(wt.progress * coalesce(wt.budget_cost, 1)) as weighted_progress,
      sum(coalesce(wt.budget_cost, 1)) as total_weight
    from subtree s
    join wbs_tasks wt on wt.wbs_node_id = s.node_id
    where wt.project_id = p_project_id
      and wt.status not in ('cancelled', 'rejected')
    group by s.root_id
  )
  update wbs_nodes wn
  set progress_percent = coalesce(
      (select case when na.total_weight > 0 then round((na.weighted_progress / na.total_weight)::numeric, 2) else 0 end
       from node_agg na where na.wbs_node_id = wn.id),
      0
    ),
    updated_at = now()
  where wn.project_id = p_project_id;

  -- Project-level progress directly from all active tasks
  update public.projects p
  set progress_percentage = coalesce((
    select round(
      sum(wt.progress * coalesce(wt.budget_cost, 1))
      / nullif(sum(coalesce(wt.budget_cost, 1)), 0), 2
    )
    from wbs_tasks wt
    where wt.project_id = p_project_id
      and wt.status not in ('cancelled', 'rejected')
  ), 0),
    updated_at = now()
  where p.id = p_project_id;
end;
$$;
