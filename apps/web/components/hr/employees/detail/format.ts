// Display helpers for the Employee Master detail page.

export function initials(name: string) {
  return name.split(" ").map((p) => p[0]).join("").toUpperCase().slice(0, 2) || "EM";
}
export function labelize(v: string | null | undefined) {
  if (!v) return "—";
  return v.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
export function fmtDate(v: string | null | undefined) {
  if (!v) return "—";
  return new Date(`${v}T00:00:00`).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
}
export function fmtMoney(n: number) {
  return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export const STATUS_BADGE: Record<string, string> = {
  pending: "border-status-live-line bg-status-live-bg text-status-live-fg",
  active: "border-status-ontrack-line bg-status-ontrack-bg text-status-ontrack-fg",
  inactive: "border-status-draft-line bg-status-draft-bg text-status-draft-fg",
  suspended: "border-status-atrisk-line bg-status-atrisk-bg text-status-atrisk-fg",
  disabled: "border-status-draft-line bg-status-draft-bg text-status-draft-fg",
  resigned: "border-status-draft-line bg-status-draft-bg text-status-draft-fg",
  terminated: "border-status-blocked-line bg-status-blocked-bg text-status-blocked-fg",
  archived: "border-line-hairline bg-surface-page text-text-muted",
};
export const PAYROLL_STATUS: Record<string, string> = {
  draft: "bg-status-draft-bg text-status-draft-fg",
  reviewed: "bg-status-complete-bg text-status-complete-fg",
  approved: "bg-status-complete-bg text-status-complete-fg",
  paid: "bg-status-complete-bg text-status-complete-fg",
};
