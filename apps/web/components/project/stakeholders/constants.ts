// Shared label + color maps for the Stakeholders module.

export const EXTERNAL_TYPE_LABELS: Record<string, string> = {
  CLI: "Client / Owner",
  CON: "Consultant",
  MC: "Main Contractor",
  SUB: "Subcontractor",
  SUP: "Supplier",
  AUT: "Authority",
  TST: "Testing Agency",
  FM: "Facility Management",
};

export const INTERNAL_TYPE_LABELS: Record<string, string> = {
  INT: "Internal Department",
};

export const ALL_TYPE_LABELS: Record<string, string> = {
  ...EXTERNAL_TYPE_LABELS,
  ...INTERNAL_TYPE_LABELS,
};

export const TYPE_COLORS: Record<string, string> = {
  CLI: "bg-graphite-40 text-tone-neutral-fg border-line-hairline",
  CON: "bg-tone-neutral-bg text-tone-neutral-fg border-line-hairline",
  MC: "bg-graphite-40 text-tone-neutral-fg border-line-hairline",
  SUB: "bg-graphite-40 text-tone-neutral-fg border-line-hairline",
  SUP: "bg-graphite-40 text-tone-neutral-fg border-line-hairline",
  AUT: "bg-graphite-40 text-tone-neutral-fg border-line-hairline",
  TST: "bg-graphite-40 text-tone-neutral-fg border-line-hairline",
  FM: "bg-graphite-40 text-tone-neutral-fg border-line-hairline",
  INT: "bg-graphite-40 text-tone-neutral-fg border-line-hairline",
};

// Top accent bar per type (solid tints).
export const TYPE_ACCENTS: Record<string, string> = {
  CLI: "bg-graphite-40",
  CON: "bg-graphite-40",
  MC: "bg-graphite-40",
  SUB: "bg-graphite-40",
  SUP: "bg-graphite-40",
  AUT: "bg-graphite-40",
  TST: "bg-graphite-40",
  FM: "bg-graphite-40",
  INT: "bg-graphite-40",
};

// Initials-avatar tint rotation.
export const AVATAR_COLORS = [
  "bg-blueprint-50/10 text-text-link",
  "bg-status-ontrack-dot/10 text-status-ontrack-fg",
  "bg-status-atrisk-dot/10 text-status-atrisk-fg",
  "bg-trade-finishes/10 text-trade-finishes",
  "bg-status-blocked-dot/10 text-status-blocked-fg",
];

export const STATUS_COLORS: Record<string, string> = {
  active: "bg-status-ontrack-dot/10 text-status-ontrack-fg border-status-ontrack-line",
  inactive: "bg-status-draft-bg text-status-draft-fg border-status-draft-line",
  blacklisted: "bg-status-blocked-dot/10 text-status-blocked-fg border-status-blocked-line",
  preferred: "bg-graphite-40 text-tone-neutral-fg border-line-hairline",
};

export const APPROVAL_COLORS: Record<string, string> = {
  draft: "bg-status-draft-bg text-status-draft-fg",
  pending_review: "bg-status-live-dot/10 text-status-live-fg",
  approved: "",
  rejected: "bg-status-blocked-dot/10 text-status-blocked-fg",
};

export const EXTERNAL_TYPE_OPTIONS = Object.entries(EXTERNAL_TYPE_LABELS);
export const INTERNAL_TYPE_OPTIONS = Object.entries(INTERNAL_TYPE_LABELS);
export const ALL_TYPE_OPTIONS = Object.entries(ALL_TYPE_LABELS);

export function initials(name: string): string {
  return name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}
