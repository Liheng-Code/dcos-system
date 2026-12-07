"use client";

import { useSearchParams } from "next/navigation";
import { PlanCalendarList } from "@/components/planning/plan-calendar-list";
import { PlanTaskCalendar } from "@/components/planning/plan-task-calendar";
import { PlanProgressReviewSettings } from "@/components/planning/plan-progress-review-settings";

const SUB_TAB_IDS = ["tasks", "settings"] as const;
type CalendarsTab = (typeof SUB_TAB_IDS)[number];

export function PlanCalendarsTabs() {
  const searchParams = useSearchParams();
  const subParam = searchParams.get("sub") as CalendarsTab | null;
  const tab: CalendarsTab = subParam && SUB_TAB_IDS.includes(subParam) ? subParam : "tasks";

  if (tab === "settings") {
    return (
      <div className="space-y-5">
        <PlanCalendarList />
        <div className="border-t pt-5">
          <div className="mb-3">
            <h2 className="text-sm font-semibold">Schedule settings</h2>
            <p className="text-xs text-muted-foreground">Configure progress review behavior for this project.</p>
          </div>
          <PlanProgressReviewSettings />
        </div>
      </div>
    );
  }

  return <PlanTaskCalendar />;
}
