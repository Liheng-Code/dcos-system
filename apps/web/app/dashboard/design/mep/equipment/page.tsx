import { DesignPageShell } from "@/components/design/design-page-shell";
import { MepEquipment } from "@/components/design/mep-schedules";
import { Cpu } from "lucide-react";

export default function Page() { return (<DesignPageShell title="Equipment schedule" description="MEP equipment register" icon={<Cpu className="h-5 w-5 text-status-ontrack-fg" />} iconBg="bg-status-ontrack-bg"><MepEquipment /></DesignPageShell>); }
