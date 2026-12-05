import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuditEvent, AuditEventsPage, AuditEventsQuery } from "@/lib/audit/audit-events";

// Server-side reads of the central audit log. Always pass the signed-in user's client: row-level security on
// public.audit_events decides what the user may see (admin_config.view_audit_logs).

export async function canViewAuditEvents(client: SupabaseClient): Promise<boolean> {
  const { data, error } = await client.rpc("has_permission", {
    p_module: "admin_config",
    p_action: "view_audit_logs",
    p_field: "view",
  });
  if (error) throw new Error(`Permission check failed: ${error.message}`);
  return data === true;
}

export async function listAuditEvents(client: SupabaseClient, query: AuditEventsQuery): Promise<AuditEventsPage> {
  let q = client
    .from("audit_events_v")
    .select("*", { count: "exact" })
    .order("occurred_at", { ascending: false })
    .order("id", { ascending: false })
    .range(query.offset, query.offset + query.limit - 1);

  if (query.table_name) q = q.eq("table_name", query.table_name);
  if (query.action) q = q.eq("action", query.action);
  if (query.actor_type) q = q.eq("actor_type", query.actor_type);
  if (query.actor_id) q = q.eq("actor_id", query.actor_id);
  if (query.project_id) q = q.eq("project_id", query.project_id);
  if (query.record_id) q = q.eq("record_id", query.record_id);
  if (query.date_from) q = q.gte("occurred_at", query.date_from);
  if (query.date_to) q = q.lte("occurred_at", query.date_to);

  const { data, error, count } = await q;
  if (error) throw new Error(`Could not load audit events: ${error.message}`);
  return { events: (data ?? []) as AuditEvent[], total: count ?? 0 };
}
