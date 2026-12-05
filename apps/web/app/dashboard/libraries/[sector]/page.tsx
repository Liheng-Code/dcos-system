import { redirect } from "next/navigation";

export default async function LegacyLibrarySectorPage({
  params,
}: {
  params: Promise<{ sector: string }>;
}) {
  const { sector } = await params;
  redirect(`/dashboard/qs/cost-estimation/libraries/${sector}`);
}
