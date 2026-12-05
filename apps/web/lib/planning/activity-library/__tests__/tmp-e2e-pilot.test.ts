// TEMPORARY end-to-end pilot on the local stack (deleted after the run): apply the High-rise WBS template to
// TST-E2E-001 with the Residential Tower level template, then Generate with the approved KIT-RES-HIGHRISE.
import { createClient } from "@supabase/supabase-js";
import { expect, it } from "vitest";
import { expandWbsTemplate, parseWbsTemplateDoc } from "@/lib/project/wbs/wbs-template";
import { listTemplates } from "../library-service";
import { listKitItems, listKits } from "../kit-service";
import { assignTemplates } from "../kit-plan";
import { commitKitGeneration, inferLevelType, listLevelNodes, previewKitGeneration } from "../generation-service";

const url = process.env.SB_URL!;
const key = process.env.SB_KEY!;
const COMMIT = process.env.PILOT_COMMIT === "1";

it("pilot: template apply + kit Generate", async () => {
  const db = createClient(url, key, { auth: { persistSession: false } });
  const { data: proj } = await db.from("projects").select("id, building_type").eq("project_code", "TST-E2E-001").single();
  const projectId = proj!.id as string;

  // 1. apply the WBS template (only once)
  const { count: existing } = await db.from("wbs_tasks").select("id", { count: "exact", head: true }).eq("project_id", projectId);
  if (!existing) {
    const { data: tpl } = await db.from("wbs_templates").select("id, content").eq("template_name", "Residential – High-rise Apartment / Condominium").single();
    const { data: lt } = await db.from("level_naming_templates").select("id").eq("template_name", "Residential Tower (2B + G + 20)").single();
    const { data: items } = await db.from("level_template_items").select("level_code, level_name, level_type, floor_height_m, typical_gfa_m2").eq("template_id", lt!.id).order("sort_order");
    const doc = parseWbsTemplateDoc(tpl!.content);
    const expanded = expandWbsTemplate(doc, [{ code: "T1", name: "Tower 1", levels: (items ?? []).map((l) => ({ ...l, source_level_template_id: lt!.id })) }]);
    if (process.env.DUMP) { (await import("node:fs")).writeFileSync(process.env.DUMP, JSON.stringify({ project: projectId, template: tpl!.id, payload: expanded.payload, levels: expanded.levels })); console.log("DUMPED", expanded.payload.tasks.length, expanded.payload.nodes.length); return; }
    const { data: applied, error } = await db.rpc("apply_wbs_template", { p_project_id: projectId, p_template_id: tpl!.id, p_payload: expanded.payload, p_levels: expanded.levels });
    if (error) throw new Error(error.message);
    console.log("APPLY", JSON.stringify(applied));
  }

  // 2. Generate with the kit
  const kit = (await listKits(db)).find((k) => k.code === "KIT-RES-HIGHRISE")!;
  const kitItems = await listKitItems(db, kit.id);
  const templates = await listTemplates(db);
  const nodes = await listLevelNodes(db, projectId);
  const parts = nodes.map((n) => ({ id: n.id, part: inferLevelType(n) }));
  console.log("LEVEL NODES", nodes.map((n) => `${n.wbs_name}:${inferLevelType(n)}`).join(", "));
  const assignments = assignTemplates(parts, kitItems, proj!.building_type, templates);
  const preview = await previewKitGeneration(db, {
    projectId, kit: { id: kit.id, code: kit.code, version: kit.version, status: kit.status },
    assignments: Object.fromEntries(Object.entries(assignments).filter(([, v]) => v.length)), attributes: {}, linkLevels: true,
  });
  console.log("PREVIEW", JSON.stringify({ blockers: preview.blockers, counts: preview.counts, tasks: preview.tasks.length, items: preview.items.length }));
  const reasons: Record<string, number> = {};
  for (const s of preview.skipped) reasons[String((s as { reason?: string }).reason ?? "?")] = (reasons[String((s as { reason?: string }).reason ?? "?")] ?? 0) + 1;
  console.log("SKIPPED", JSON.stringify(reasons));
  const actions: Record<string, number> = {};
  for (const it of preview.items) { const a = String((it as unknown as { action?: string }).action ?? "?"); actions[a] = (actions[a] ?? 0) + 1; }
  console.log("ITEM ACTIONS", JSON.stringify(actions));
  const byM: Record<string, number> = {};
  for (const t of preview.tasks) { const k = (t as unknown as { task_name: string }).task_name; byM[k] = (byM[k] ?? 0) + 1; }
  console.log("NEW TASKS", JSON.stringify(Object.entries(byM).sort((a, b) => b[1] - a[1])));
  expect(preview.blockers).toEqual([]);
  if (COMMIT) {
    const userDb = createClient(url, process.env.SB_ANON!, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${process.env.USER_JWT}` } } });
    const r = await commitKitGeneration(userDb, preview);
    console.log("COMMIT", JSON.stringify(r));
  }
}, 240_000);
