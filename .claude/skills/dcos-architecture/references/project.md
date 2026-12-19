# Project / WBS (key: core: `components/project`, `lib/project`)

> Mapped 2026-12-16 for the WBS part (projects, stakeholders and tasks pages not yet mapped). Code wins if it disagrees; fix this file. Review: `docs/00-System/00-26-DCOS-System-Design/00-26-06-Integration-and-Workflow/00-26-06-19-Core-Integration-Review-WBS-QS-Planning-Procurement.md`.

## 1. Purpose and pages
- Core module every other module builds on: projects, the WBS (`wbs_nodes`) and its tasks (`wbs_tasks`), stakeholders.
- WBS page `/dashboard/wbs` (`components/project/wbs/wbs-management-page.tsx`): the builder (`components/project/wbs/builder/`) with a **Builder** grid and a **Tree** view, a node details panel (`wbs-node-workspace.tsx`), governance banner and toolbar (Levels from template, Chainage sections, Apply WBS template, Save as template, Import Excel / CSV, Schedule, Versions).
- Note: several WBS views (`wbs-lookahead-view`, `wbs-lookahead-timeline`, `wbs-scurve-chart`, `wbs-gantt-view`) are listed under **Planning** in `module-boundaries.mjs`.

## 2. Data model
- `projects.cover_photo_paths` (optional card photos, max 5, in show order): object paths in the private bucket `project-photos`, `<project id>/<uuid>.jpg`, JPEG ≤ 2 MB, framed to 16:9 and shrunk in the browser by `lib/project/projects/project-photo.ts`. Any signed-in user may set it, as for the rest of `projects`.
- `wbs_nodes` (452 local): `project_id`, `parent_id`, `wbs_code`, `full_path`, `node_type` (project, phase, task_group…), `discipline`, `cost_code`, `level_type`, `work_group_code` → `plan_work_groups`, `source_level_template_id`, `status`.
- `wbs_tasks` (3,753 local): `project_id`, `wbs_node_id`, `activity_master_id` → `plan_act_masters`, `activity_method_id`, `calendar_id` → `plan_calendars`, `generation_run_id`, dates / duration / progress.
- Governance: `wbs_project_governance` (0 rows: never used), `wbs_baselines` (5), revision RPCs `wbs_initial_revision_submit`, `wbs_amendment_create`, `wbs_revision_save_draft|submit|withdraw|decide|apply_snapshot`; guards `wbs_nodes_governance_guard`, `wbs_nodes_lock_guard`, `wbs_tasks_lock_guard`, `wbs_tasks_schedule_guard`, `wbs_tasks_progress_method_guard`, `wbs_tasks_sync_duration` (duration ↔ dates), `wbs_tasks_fill_actual_dates`.
- Template apply: `apply_wbs_template`, `import_master_wbs`, `apply_wbs_codes`.
- Delete guard: `wbs_node_delete_guard` → `wbs_node_dependents` covers documents, design, daily reports, inspections, ITP/NCR, inventory, HR timesheets / overtime, subcontracts, `procurement_prs`, `procurement_pos`, `qs_cost_transactions`, `plan_task_quantity_progress`, delay register. It does **not** cover `qs_boq_items` / `tender_boq_items` (their `wbs_node_id` is ON DELETE SET NULL).
- Progress roll-up: `collect_dirty_wbs_project` / `flush_dirty_wbs_progress` triggers on nodes and tasks.
- RLS: `wbs_nodes` select `project_id in (select wbs_visible_project_ids())` (G10 fixed 2026-12-16, `20261216140000`: admin/PM/member, task people and department heads, project-scoped roles, company-wide planning schedule / QS BOQ / procurement PR), insert/update `is_wbs_editor(project_id)`, delete `is_admin()`. `wbs_tasks` project-member / participant / manager-chain scoped (`20261205140000`). `wbs_baselines` project member + `planning.baseline` permission.

## 3. Code map
- `lib/project/wbs/`: `wbs-queries.ts` (reads/writes), `wbs-governance-service.ts` (load governance, submit initial, amendment, revision draft/submit/withdraw/decide, approvers), `wbs-template.ts` + `wbs-template-queries.ts` (template expand and apply), `template-activity-rules.ts`, `master-wbs-sheet.ts` (Excel import/export), `chainage-queries.ts`.
- Builder: `wbs-builder.tsx` (toolbar, dialogs, Builder/Tree switch), `wbs-builder-grid.tsx` (editable grid, react-arborist, resizable columns), `wbs-builder-tree-view.tsx` (read view with roll-ups), `use-wbs-builder-data.ts`, `use-wbs-governance.ts`.
- Since 2026-12-16 both builder views scroll inside a box sized by `hooks/use-fill-height.ts`, with a sticky header; tree rows override react-arborist's `min-width: max-content` so long names don't break column alignment.

## 4. Invariants
- Duration is the input; dates are calculated (DB trigger `wbs_tasks_sync_duration`).
- A node with dependants in other modules can't be deleted (`wbs_node_delete_guard`).
- Once the WBS baseline is approved, structure changes go through a revision (governance guards).
- Construction template tasks must link an activity (`template-activity-rules.ts`; warns, does not block).

## 5. Integration points
- Planning: 17 FKs from `plan_*` tables to nodes / tasks; 5 FKs from WBS to Planning (activity, method, calendar, generation run, work group). Rated **Working** (S3) in the 2026-12-16 review.
- QS: `qs_boq_items.wbs_node_id`, `tender_boq_items.wbs_node_id`, `qs_cost_transactions.wbs_node_id` exist but are **never filled** (S1 Missing, gap G1).
- Procurement: `procurement_prs.wbs_node_id` / `task_id`, `procurement_pos.wbs_node_id` exist but are never filled (S7 Missing).
- See `integration-map.md`.

## 6. Status and gaps
- Gaps from the 2026-12-16 review: G1 (BOQ not on nodes), G10 (`wbs_nodes` readable by all; fixed 2026-12-16), G12 (3 construction work tasks without activity on PRJ-2026-004-PC; fixed 2026-12-16 with 6 more, linked from the template; no refresh-from-template action exists), G14 (delete guard misses BOQ lines). WBS baseline governance not used on any project.
- Tests: `lib/project/wbs/__tests__`, `components/project/wbs/builder/__tests__`.

## WBS Templates (Master Libraries) — mapped 2026-11-05
- **Table** `wbs_templates` (15 local): header columns (`template_name`, `template_category`, `building_types`, `kit_code` → `plan_act_kits`, `default_level_template_id`) and `content` jsonb `{schema, sections{nodes,tasks}, floor_blocks{basement,ground,typical,roof}{nodes,tasks}, building_anchor_key}`. Nodes: `key` / `parent_key` (dotted), `node_type` (phase, task_group…), `discipline`, `cost_code`. Tasks: `key`, `node_key`, `task_name`, `duration_days`, `discipline`, `is_milestone`, `predecessors[{key, scope sections|same|prev_floor, type, lag}]`, **`master_code`** (= `plan_act_masters.code`, version-agnostic). `wbs_template_nodes` is legacy and unused.
- **Breakdown:** phase (01 Design, 02 Procurement, 03 Construction, 04 T&C / Handover) > building anchor > level-type floor block > discipline > task. Location axis only; the Work Library (CSI > activity) defines the work. They link through `master_code` and nothing else ("link, don't merge", 2026-11-05).
- **Apply:** `lib/project/wbs/wbs-template.ts` expands per building → `apply_wbs_template(project, template, payload, levels)` → `import_master_wbs(..., 'merge')`, then stamps level types and sets `wbs_tasks.activity_master_id` from `master_code` (active version, else newest) where null. Generate and the BOQ programme match tasks by `activity_master_id`, so an unlinked template task can be duplicated.
- **Rule** (`lib/project/wbs/template-activity-rules.ts`): construction tasks (the Construction phase of the fixed sections, found by name / `C-` cost code, and every floor block) must link; non-construction phases, milestones and `FREE_DISCIPLINES` (Design, Procurement, Documentation, Shop Drawings, BIM, QA/QC, Handover, Commissioning) may stay free. The editor (`components/administration/wbs-template-editor.tsx`) shows the coverage chip, a jump list of tasks to link, row badges, and warns (does not block) on save.
- **Data (local 2026-11-05):** migration `20261105135240` linked 779 tasks and added 20 draft `WL-*` activities: construction coverage 56% → 98%; 20 multi-trade fit-out summary tasks left to split. Floor blocks and the kits' recipes (`plan_act_templates`) still differ (661 shared, 280 template-only, 659 recipe-only).
- **Work Library side:** `wl_master_template_usage(code)` (`20261105135830`) → "Used in N WBS templates" on the activity dialog.
- **2026-11-05 follow-up (migrations `20261105141434`, `20261105141723`, `20261105142136`):** 12 ASSUMPTION norms for the quantity-based WL-* activities and all 20 activated; the 21 multi-trade summary tasks split into 79 linked trade tasks (first trade keeps key and predecessors, the rest chained FS with the next free keys, dependents re-pointed to the last trade); test / inspection / procedure tasks given their real discipline; result 1,917 / 1,917 construction tasks linked. Recipes: each kit part's recipes copied per kit part (`<recipe>-<kit>-<PART>`, draft) with the template-only activities appended FS after the last step, new `TPL-<kit>-<PART>-001` where a kit part had none; shared recipes untouched (Generate picks a kit part's recipes as alternatives, `kit-plan.ts`). 51 recipes, +1,640 items; every template floor-block activity is now in its kit's recipe for that part.
