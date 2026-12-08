import { redirect } from "next/navigation";

// Retired: the Unit Rate Library (table unit_rate_library) duplicated the Cost &
// Rate Library and no tender read from it. Rates now live in the Cost Item Library.
export default function LegacyUnitRatesPage() {
  redirect("/dashboard/qs/dwl-cost-items");
}
