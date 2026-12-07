// Shared task-status derivation for Planning views (schedule reports'
// Milestones report and the Task Calendar's bar colouring both need the same
// label/status logic — extracted here so they can never drift apart).

export interface TaskStatusInput {
  status: string;
  end_date: string | null;
  delay_status: string | null;
}

export interface TaskStatusResult {
  label: string;
  /** Soft `bg-*-100 text-*-700` classes for a table badge. */
  badgeClass: string;
  /** Solid-fill classes (plus text color) for a calendar bar. */
  barClass: string;
}

const BADGE_CLASS: Record<string, string> = {
  Complete: "bg-status-complete-bg text-status-complete-fg",
  Overdue: "bg-status-blocked-bg text-status-blocked-fg",
  "At Risk": "bg-status-atrisk-bg text-status-atrisk-fg",
  "On Track": "bg-status-ontrack-bg text-status-ontrack-fg",
  "No Date": "bg-status-draft-bg text-status-draft-fg",
};

const BAR_CLASS: Record<string, string> = {
  Complete: "bg-status-complete-dot text-white",
  Overdue: "bg-status-blocked-dot text-white",
  "At Risk": "bg-status-atrisk-dot text-white",
  "On Track": "bg-status-ontrack-dot text-white",
  "No Date": "bg-status-draft-bg text-white",
};

/** Fixed status label order + swatch, for legends (e.g. the Task Calendar). */
export const TASK_STATUS_LEGEND: { label: string; barClass: string }[] = [
  { label: "On Track", barClass: BAR_CLASS["On Track"] },
  { label: "At Risk", barClass: BAR_CLASS["At Risk"] },
  { label: "Overdue", barClass: BAR_CLASS["Overdue"] },
  { label: "Complete", barClass: BAR_CLASS["Complete"] },
  { label: "No Date", barClass: BAR_CLASS["No Date"] },
];

/** Days before `end_date` that a task starts showing the "due soon" row icon. */
const DUE_SOON_DAYS = 3;

export type DeadlineFlag = "overdue" | "due_soon" | null;

/**
 * Pure date-proximity flag for the Sheet grid's row icon — deliberately
 * separate from `getTaskStatus`'s "At Risk" (which is the hand-set
 * `delay_status` field, not a date computation). "Overdue" here matches
 * `getTaskStatus`'s definition exactly so the two never disagree.
 */
export function getDeadlineFlag(task: { status: string; end_date: string | null }): DeadlineFlag {
  const isComplete = task.status === "completed" || task.status === "closed" || task.status === "approved";
  if (isComplete || !task.end_date) return null;
  const today = new Date().toISOString().slice(0, 10);
  if (task.end_date < today) return "overdue";
  const soon = new Date();
  soon.setDate(soon.getDate() + DUE_SOON_DAYS);
  if (task.end_date <= soon.toISOString().slice(0, 10)) return "due_soon";
  return null;
}

/** `today` defaults to the real date; the dashboard passes the project data date so it agrees with the KPI tiles. */
export function getTaskStatus(task: TaskStatusInput, today: string = new Date().toISOString().slice(0, 10)): TaskStatusResult {
  const isComplete = task.status === "completed" || task.status === "closed" || task.status === "approved";
  const label = isComplete ? "Complete"
    : !task.end_date ? "No Date"
    : task.end_date < today ? "Overdue"
    : task.delay_status === "risk" ? "At Risk"
    : "On Track";
  return {
    label,
    badgeClass: BADGE_CLASS[label] ?? "",
    barClass: BAR_CLASS[label] ?? "",
  };
}
