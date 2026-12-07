"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { MyTasksDashboard } from "@/components/project/tasks/my-tasks-dashboard";
import { MyWorkspace } from "@/components/project/tasks/my-workspace";
import { TeamMonitor } from "@/components/project/tasks/team-monitor";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  canAcceptCrossRequests,
  canApproveTasks,
  canMonitorTeam,
  resolveViewer,
  type TaskViewer,
} from "@/lib/task-scope";
import { listMyApprovalTaskIds } from "@/lib/project/tasks/tasks-queries";

type TabKey = "work" | "approvals" | "team";

export default function MyTasksPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [viewer, setViewer] = useState<TaskViewer | null>(null);
  const [hasApprovalTasks, setHasApprovalTasks] = useState(false);
  const [tab, setTab] = useState<TabKey>("work");

  useEffect(() => {
    const supabase = createClient();
    void (async () => {
      const v = await resolveViewer(supabase);
      if (!v) {
        router.push("/");
        return;
      }
      const { data } = await listMyApprovalTaskIds(v.userId);
      setViewer(v);
      setHasApprovalTasks((data ?? []).length > 0);
      setChecking(false);
    })();
  }, [router]);

  if (checking || !viewer) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const showApprovals =
    hasApprovalTasks ||
    canApproveTasks(viewer) ||
    canAcceptCrossRequests(viewer) ||
    canMonitorTeam(viewer);
  const showTeam = canMonitorTeam(viewer);

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-line-hairline bg-surface-card px-4 pt-2">
        <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)}>
          <TabsList>
            <TabsTrigger value="work">My work</TabsTrigger>
            {showApprovals && <TabsTrigger value="approvals">Overview &amp; approvals</TabsTrigger>}
            {showTeam && <TabsTrigger value="team">Team</TabsTrigger>}
          </TabsList>
        </Tabs>
      </div>
      <div className="min-h-0 flex-1">
        {tab === "work" && <MyWorkspace />}
        {tab === "approvals" && showApprovals && <MyTasksDashboard />}
        {tab === "team" && showTeam && <TeamMonitor viewer={viewer} />}
      </div>
    </div>
  );
}
