import { DesignPageShell } from "@/components/design/design-page-shell";
import { StrModelRegister } from "@/components/design/str-schedules";
import { Box } from "lucide-react";

export default function Page() { return (<DesignPageShell title="Model register" description="ETABS/SAFE/Revit model tracking" icon={<Box className="h-5 w-5 text-status-atrisk-fg" />} iconBg="bg-status-atrisk-bg"><StrModelRegister /></DesignPageShell>); }
