import { redirect } from "next/navigation";

export default function StakeholderTemplatesPage() {
  redirect("/dashboard/stakeholders?tab=templates");
}
