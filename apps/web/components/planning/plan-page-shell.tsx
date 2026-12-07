"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useProject } from "@/components/dashboard/project-context";
import { usePlanningPermissions } from "@/hooks/use-planning-permissions";

export function PlanPageShell({
  title,
  description,
  icon: Icon,
  children,
  headerActions,
  iconBg = "bg-status-ontrack-bg",
  iconColor = "text-status-ontrack-fg",
  contentClassName = "flex-1 overflow-y-auto p-6",
  headerClassName = "shrink-0 border-b border-border px-6 py-1",
  headerLayout = "inline",
  hideHeader = false,
}: {
  title: string; description: string; icon: React.ComponentType<{ className?: string }>; children: React.ReactNode;
  headerActions?: React.ReactNode;
  iconBg?: string; iconColor?: string;
  contentClassName?: string; headerClassName?: string;
  headerLayout?: "stacked" | "inline";
  /** Drop the title/description bar — the header tab already names the page. */
  hideHeader?: boolean;
}) {
  const router = useRouter();
  const { selectedProjectId } = useProject();
  const { loaded: permsLoaded, isClientOrConsultant } = usePlanningPermissions();
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    createClient().auth.getSession().then(({ data }) => {
      if (!data.session) { router.push("/"); return; }
      setChecking(false);
    });
  }, [router]);

  // R2.1 wiring — external clients/consultants get the read-only programme
  // portal instead of the planning workspace.
  const redirecting = !checking && permsLoaded && isClientOrConsultant;
  useEffect(() => {
    if (!redirecting) return;
    router.replace(selectedProjectId ? `/portal/programme/${selectedProjectId}` : "/modules");
  }, [redirecting, router, selectedProjectId]);

  if (checking) return <div className="flex h-full items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  if (redirecting) return <div className="flex h-full items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;

  return (
    <div className="flex h-full flex-col">
      {!hideHeader && (
        <div className={headerClassName}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className={`flex min-w-0 items-center ${headerLayout === "inline" ? "gap-2" : "gap-3"}`}>
              <div className={`flex shrink-0 items-center justify-center rounded-lg ${headerLayout === "inline" ? "h-8 w-8" : "h-9 w-9"} ${iconBg}`}>
                <Icon className={`${headerLayout === "inline" ? "h-4 w-4" : "h-5 w-5"} ${iconColor}`} />
              </div>
              <div className={headerLayout === "inline" ? "flex min-w-0 flex-nowrap items-baseline gap-x-3" : "min-w-0"}>
                <h1 className={headerLayout === "inline" ? "shrink-0 whitespace-nowrap text-base font-semibold" : "text-xl font-semibold"}>{title}</h1>
                <p className={headerLayout === "inline" ? "min-w-0 truncate whitespace-nowrap text-xs text-muted-foreground" : "text-sm text-muted-foreground"}>{description}</p>
              </div>
            </div>
            {headerActions}
          </div>
        </div>
      )}
      <div className={contentClassName}>{children}</div>
    </div>
  );
}
