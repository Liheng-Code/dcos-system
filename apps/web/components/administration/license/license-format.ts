import type { LicenseState } from "@/lib/licensing/effective";

export function formatLicenseDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export const STATE_LABELS: Record<LicenseState, string> = {
  off: "Not enforced",
  unlicensed: "No valid license",
  active: "Active",
  expiring: "Expiring",
  grace: "Grace period",
  readonly: "Read-only",
  locked: "Locked",
  suspended: "Suspended",
  revoked: "Revoked",
};

export const STATE_TONES: Record<LicenseState, string> = {
  off: "bg-muted text-muted-foreground",
  unlicensed: "bg-status-blocked-bg text-status-blocked-fg",
  active: "bg-status-ontrack-bg text-status-ontrack-fg",
  expiring: "bg-status-atrisk-bg text-status-atrisk-fg",
  grace: "bg-status-atrisk-bg text-status-atrisk-fg",
  readonly: "bg-status-draft-bg text-status-draft-fg",
  locked: "bg-status-live-bg text-status-live-fg",
  suspended: "bg-status-atrisk-bg text-status-atrisk-fg",
  revoked: "bg-status-blocked-bg text-status-blocked-fg",
};
