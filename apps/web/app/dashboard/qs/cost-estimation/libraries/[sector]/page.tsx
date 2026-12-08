import { redirect } from "next/navigation";

// Retired: the per-sector cost libraries (table cost_libraries) duplicated the
// Cost & Rate Library. Rates now live in the Cost Item Library.
export default function LegacySectorLibraryPage() {
  redirect("/dashboard/qs/dwl-cost-items");
}
