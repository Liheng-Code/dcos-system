import { DesignPageShell } from "@/components/design/design-page-shell";
import { MepMaterialSubmittal } from "@/components/design/mep-schedules";
import { CheckSquare } from "lucide-react";

export default function Page() { return (<DesignPageShell title="Material submittals" description="MEP material and shop drawing submittals" icon={<CheckSquare className="h-5 w-5 text-status-ontrack-fg" />} iconBg="bg-status-ontrack-bg"><MepMaterialSubmittal /></DesignPageShell>); }
