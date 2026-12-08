// BOQ to Programme: loads the facts for the four steps (./boq-steps.ts) in one parallel round. Each source is
// optional: if one fails (no BOQ yet, no access) its step shows as not started instead of the page failing.

import type { SupabaseClient } from "@supabase/supabase-js";
import { countOpenChangeReviews, loadReconciliation } from "../boq-mapping/boq-mapping-service";
import { listProjectRequirements } from "../activity-library/requirement-status-service";
import { stateCounts } from "../activity-library/requirement-status";
import { getProjectReadiness, type ReadinessSource } from "./readiness-service";
import { boqSteps, type BoqStep } from "./boq-steps";

export async function loadBoqSteps(db: SupabaseClient, projectId: string, source: ReadinessSource): Promise<BoqStep[]> {
  const soft = <T,>(p: Promise<T>): Promise<T | null> => p.catch(() => null);
  const [mapping, reviews, readiness, facts, requirements] = await Promise.all([
    soft(loadReconciliation(db, projectId).then((r) => r.summary)),
    soft(countOpenChangeReviews(db, projectId)),
    soft(getProjectReadiness(db, projectId, { source })),
    soft(Promise.resolve(db.rpc("plan_programme_readiness", { p_project_id: projectId })).then((r) => {
      if (r.error) throw new Error(r.error.message);
      return r.data as { tasks?: { activities?: number } } | null;
    })),
    soft(listProjectRequirements(db, projectId)),
  ]);

  return boqSteps({
    mapping,
    openChangeReviews: reviews ?? 0,
    readiness: readiness ? { ready: readiness.ready.lines, total: readiness.totalLines } : null,
    activities: facts?.tasks?.activities ?? 0,
    requirements: requirements ? stateCounts(requirements.map((r) => r.state)) : null,
  });
}
