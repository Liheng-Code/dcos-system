import { DesignPageShell } from "@/components/design/design-page-shell";
import { MepSleeveCoordination } from "@/components/design/mep-schedules";
import { GitCompare } from "lucide-react";

export default function Page() { return (<DesignPageShell title="Sleeve/Opening coordination" description="MEP sleeves and structural openings" icon={<GitCompare className="h-5 w-5 text-status-ontrack-fg" />} iconBg="bg-status-ontrack-bg"><MepSleeveCoordination /></DesignPageShell>); }
