import { redirect } from "next/navigation";

// Legacy sector-library URL; the sector libraries are retired (see
// app/dashboard/qs/cost-estimation/libraries/[sector]/page.tsx).
export default function LegacyLibrarySectorPage() {
  redirect("/dashboard/qs/dwl-cost-items");
}
