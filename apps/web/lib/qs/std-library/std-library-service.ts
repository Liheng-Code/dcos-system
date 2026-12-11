// QS Standard Library (qs_std_*): read-only in DCOS; loaded from the Excel master by qs_std_library_load().
import { createClient } from "@/lib/supabase/client";
import type { StdLibraryPayload } from "@/lib/qs/std-library/parse-library";

export interface StdItemRow {
  code: string;
  discipline: string;
  section_name: string | null;
  sub_section_name: string | null;
  sub_element_code: string;
  sub_element_name: string | null;
  description: string;
  unit: string;
  status: "Approved" | "Draft" | "Obsolete";
  budget_package: string | null;
  rfq_package: string | null;
  rev_added: string | null;
  notes: string | null;
  in_latest: boolean;
}

export interface StdSubElementRow {
  code: string;
  measurement_rule: string | null;
  included: string | null;
  excluded: string | null;
}

export interface StdRevisionRow {
  revision: string;
  file_name: string | null;
  loaded_at: string;
  item_count: number;
  unit_count: number;
  sub_element_count: number;
  items_added: number;
  items_changed: number;
  items_missing: number;
}

const ITEM_COLUMNS =
  "code, discipline, section_name, sub_section_name, sub_element_code, sub_element_name, description, unit, " +
  "status, budget_package, rfq_package, rev_added, notes, in_latest";

// PostgREST returns at most 1000 rows per request and the library will grow past that.
const PAGE = 1000;

export async function listStdItems(): Promise<StdItemRow[]> {
  const db = createClient();
  const out: StdItemRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from("qs_std_items")
      .select(ITEM_COLUMNS)
      .order("sort_order")
      .order("code")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as unknown as StdItemRow[]));
    if ((data?.length ?? 0) < PAGE) return out;
  }
}

export async function listStdUnits(): Promise<{ unit: string; decimals: number }[]> {
  const { data, error } = await createClient().from("qs_std_units").select("unit, decimals").order("sort_order");
  if (error) throw new Error(error.message);
  return (data ?? []) as { unit: string; decimals: number }[];
}

export async function listStdSubElements(): Promise<StdSubElementRow[]> {
  const { data, error } = await createClient()
    .from("qs_std_sub_elements")
    .select("code, measurement_rule, included, excluded");
  if (error) throw new Error(error.message);
  return (data ?? []) as StdSubElementRow[];
}

export async function getLatestStdRevision(): Promise<StdRevisionRow | null> {
  const { data, error } = await createClient()
    .from("qs_std_revisions")
    .select("revision, file_name, loaded_at, item_count, unit_count, sub_element_count, items_added, items_changed, items_missing")
    .order("loaded_at", { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message);
  return (data?.[0] as StdRevisionRow | undefined) ?? null;
}

export async function canLoadStdLibrary(): Promise<boolean> {
  const { data, error } = await createClient().rpc("can_manage_master_libraries");
  if (error) return false;
  return data === true;
}

export async function loadStdLibrary(payload: StdLibraryPayload): Promise<StdRevisionRow> {
  const { data, error } = await createClient().rpc("qs_std_library_load", { p_payload: payload });
  if (error) throw new Error(error.message.replace(/^QS_STD_[A-Z]+: /, ""));
  return data as StdRevisionRow;
}
