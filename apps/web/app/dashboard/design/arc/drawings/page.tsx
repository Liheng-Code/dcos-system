import { DesignPageShell } from "@/components/design/design-page-shell";
import { DesignDrawingList } from "@/components/design/design-drawing-list";
import { FileText } from "lucide-react";

export default function Page() {
  return (
    <DesignPageShell title="Architecture drawings" description="ARC drawing register" icon={<FileText className="h-5 w-5 text-text-link" />} iconBg="bg-surface-info-soft">
      <DesignDrawingList discipline="arc" />
    </DesignPageShell>
  );
}
