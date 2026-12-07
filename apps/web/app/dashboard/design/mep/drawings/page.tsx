import { DesignPageShell } from "@/components/design/design-page-shell";
import { DesignDrawingList } from "@/components/design/design-drawing-list";
import { FileText } from "lucide-react";

export default function Page() { return (<DesignPageShell title="MEP Drawings" description="MEP drawing register" icon={<FileText className="h-5 w-5 text-status-ontrack-fg" />} iconBg="bg-status-ontrack-bg"><DesignDrawingList discipline="mep" /></DesignPageShell>); }
