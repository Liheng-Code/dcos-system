import { DesignPageShell } from "@/components/design/design-page-shell";
import { StrRebarReview } from "@/components/design/str-schedules";
import { GitCompare } from "lucide-react";

export default function Page() { return (<DesignPageShell title="Rebar / shop drawing review" description="Rebar shop drawing review and approval" icon={<GitCompare className="h-5 w-5 text-status-atrisk-fg" />} iconBg="bg-status-atrisk-bg"><StrRebarReview /></DesignPageShell>); }
