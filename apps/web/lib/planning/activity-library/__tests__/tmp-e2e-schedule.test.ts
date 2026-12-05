// TEMPORARY end-to-end pilot step 2 (deleted after the run): schedule TST-E2E-001 and read its Package Plan.
import { expect, it, vi } from "vitest";
import { createClient as sb } from "@supabase/supabase-js";

const userClient = sb(process.env.SB_URL!, process.env.SB_ANON!, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${process.env.USER_JWT}` } } });
vi.mock("@/lib/supabase/client", () => ({ createClient: () => userClient }));

it("pilot: schedule + package plan", async () => {
  const db = userClient;
  const { data: proj } = await db.from("projects").select("id").eq("project_code", "TST-E2E-001").single();
  const projectId = proj!.id as string;

  const { attachDefaultStepTemplates } = await import("../../step-template-bulk-service");
  const { data: gen } = await db.from("wbs_tasks").select("id").eq("project_id", projectId).is("duration_days", null);
  const steps = await attachDefaultStepTemplates(db, projectId, (gen ?? []).map((t) => t.id as string));
  console.log("STEPS", JSON.stringify(steps));

  const { runProjectSchedule } = await import("../../project-schedule");
  const r = await runProjectSchedule(projectId, "2027-01-04");
  console.log("SCHEDULE", JSON.stringify({ ok: r.ok, ...(r.ok ? { rows: r.rows.length, finish: r.rows.reduce((m, x) => (x.end_date && x.end_date > m ? x.end_date : m), "") } : { error: (r as { error?: unknown }).error }) }).slice(0, 600));
  expect(r.ok).toBe(true);

  const { data: plan, error } = await db.rpc("proc_project_package_plan", { p_project_id: projectId });
  if (error) throw new Error(error.message);
  const rows = (plan ?? []) as { package_code: string; trade_category: string; activity_count: number; task_count: number; first_start: string; lead_time_days: number; order_by: string; is_long_lead: boolean }[];
  console.log("PACKAGES", rows.length);
  for (const p of rows.sort((a, b) => a.order_by.localeCompare(b.order_by)).slice(0, 60)) {
    console.log(`PKG ${p.order_by} | ${p.package_code} ${p.trade_category} | acts ${p.activity_count} tasks ${p.task_count} | start ${p.first_start} | lead ${p.lead_time_days}${p.is_long_lead ? " LONG" : ""}`);
  }
}, 300_000);
