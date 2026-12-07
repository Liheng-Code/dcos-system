export type ScheduleLevel = 1 | 2 | 3 | 4 | 5;

export type GanttZoom = "day" | "week" | "month";

export interface GanttTask {
  id: string;
  task_code: string;
  task_name: string;
  discipline: string | null;
  wbs_node_id: string;
  wbs_name: string;
  wbs_depth: number;
  parent_wbs_node_id: string | null;
  start_date: string | null;
  end_date: string | null;
  progress: number;
  status: string;
  delay_status: string;
  priority: string;
  owner_name: string | null;
  dependency_task_ids: string[];
  dependency_types: string[];
  dependency_lag_days: number[];
  is_milestone: boolean;
  constraint_type: string | null;
  baseline_start_date: string | null;
  baseline_finish_date: string | null;
  is_critical: boolean;
  is_near_critical: boolean;
  total_float: number | null;
  // --- Activity detail panel (Planning ▸ Gantt Chart) ---
  activity_type?: string | null;
  actual_start_date?: string | null;
  actual_finish_date?: string | null;
  field_observation_notes?: string | null;
  // CPM analysis, derived from get_critical_path_tasks()
  early_start?: string | null;
  early_finish?: string | null;
  late_start?: string | null;
  late_finish?: string | null;
  free_float?: number | null;
}

// One row of get_critical_path_tasks() output
export interface CpmRow {
  id: string;
  early_start: string | null;
  early_finish: string | null;
  late_start: string | null;
  late_finish: string | null;
  total_float_days: number | null;
}

export const ACTIVITY_TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: "normal", label: "Normal" },
  { value: "loe", label: "Level of effort" },
  { value: "hammock", label: "Hammock / summary" },
  { value: "start_milestone", label: "Start milestone" },
  { value: "finish_milestone", label: "Finish milestone" },
];

export function getActivityTypeLabel(value: string | null | undefined): string {
  if (!value) return "Normal";
  return ACTIVITY_TYPE_OPTIONS.find((o) => o.value === value)?.label ?? value;
}

export interface GanttGroupRow {
  id: string;
  type: "wbs_group";
  wbs_code: string;
  wbs_name: string;
  wbs_depth: number;
  is_expanded: boolean;
  children: string[];
  start_date: string | null;
  end_date: string | null;
  progress: number;
  task_count: number;
}

export type GanttDisplayRow =
  | { kind: "task"; id: string; data: GanttTask; depth: number }
  | { kind: "group"; id: string; data: GanttGroupRow; depth: number };

export const ZOOM_LABELS: Record<GanttZoom, string> = {
  day: "Day",
  week: "Week",
  month: "Month",
};

export const DAY_W: Record<GanttZoom, number> = {
  day: 36,
  week: 80,
  month: 200,
};

export const BAR_HEIGHT = 24;
export const ROW_HEIGHT = 36;
export const HEADER_H = 48;
export const LABEL_W = 400;
export const GROUP_HEADER_H = 28;

export const STATUS_BADGE: Record<string, { variant: "default" | "secondary" | "destructive" | "outline"; label: string }> = {
  open: { variant: "outline", label: "Open" },
  assigned: { variant: "secondary", label: "Assigned" },
  in_progress: { variant: "default", label: "In Progress" },
  on_hold: { variant: "secondary", label: "On hold" },
  completed: { variant: "outline", label: "Completed" },
  submitted_for_approval: { variant: "default", label: "Submitted" },
  approved: { variant: "default", label: "Approved" },
  rejected: { variant: "destructive", label: "Rejected" },
  closed: { variant: "secondary", label: "Closed" },
  cancelled: { variant: "outline", label: "Cancelled" },
};

export const DELAY_STATUS_COLORS: Record<string, string> = {
  on_track: "bg-status-ontrack-dot",
  risk: "bg-status-atrisk-dot",
  delayed: "bg-status-blocked-dot",
  blocked: "bg-status-blocked-bg",
};

export const DELAY_STATUS_BG: Record<string, string> = {
  on_track: "bg-status-ontrack-bg text-status-ontrack-fg border-status-ontrack-line",
  risk: "bg-status-atrisk-bg text-status-atrisk-fg border-status-atrisk-line",
  delayed: "bg-status-blocked-bg text-status-blocked-fg border-status-blocked-line",
  blocked: "bg-surface-page text-text-body border-line-hairline",
};

export const DEPENDENCY_COLORS: Record<string, string> = {
  FS: "#3b82f6",
  SS: "#22c55e",
  FF: "#a855f7",
  SF: "#f97316",
};
