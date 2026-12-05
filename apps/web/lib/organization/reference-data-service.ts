// WP2 data access for the company reference lists and numbering rules (browser client, RLS applies).
// Every signed-in user can read them; changes need admin_config.manage_tenant (configure).

import { createClient } from "@/lib/supabase/client";
import type { NumberingRuleRow, ReferenceListRow } from "./reference-data";

const db = () => createClient();

// @table reference_lists
export function listReferenceLists(companyId: string) {
  return db()
    .from("reference_lists")
    .select("id, list_key, code, label, description, sort_order, module_key, department_code, is_active")
    .eq("company_id", companyId)
    .order("list_key")
    .order("sort_order")
    .returns<ReferenceListRow[]>();
}

// @table numbering_rules
export function listNumberingRules(companyId: string) {
  return db()
    .from("numbering_rules")
    .select("id, entity, pattern, reset, start_value, description, is_active")
    .eq("company_id", companyId)
    .returns<NumberingRuleRow[]>();
}
