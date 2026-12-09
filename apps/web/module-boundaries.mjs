// Module ownership map for apps/web, enforced by the `dcos/module-boundaries`
// ESLint rule (eslint-rules/module-boundaries.mjs).
//
// Every source file belongs to exactly one module: the business module whose
// path list below contains it, or "core" (the platform shell and shared
// foundation) when none does.
//
// The rule:
//   - any file may import core;
//   - a file may import anything inside its own module;
//   - a file may import another business module ONLY through that module's
//     public API (PUBLIC_API below);
//   - core may import a business module only through its public API too.
//
// To let other modules use something, add it to its module's PUBLIC_API entry
// (a deliberate, reviewed change) or move it into core. Paths are relative to
// apps/web; a folder owns everything beneath it.

/** @type {Record<string, string[]>} keyed by module_settings.module_key */
export const MODULE_PATHS = {
  hr: [
    "components/hr",
    "lib/hr",
    "app/dashboard/hr",
    "app/api/hr",
    "app/api/telegram",
    "app/telegram-app",
    // Leave year-end run: an HR page that sits under the Administration routes.
    "app/dashboard/administration/year-end",
  ],
  qs: [
    "components/qs",
    "lib/qs",
    "app/dashboard/qs",
    "app/dashboard/tenders",
    "app/dashboard/qto",
    "app/dashboard/contracts",
    "app/dashboard/subcontractors",
    "app/api/tenders",
    "app/api/qs",
    "hooks/use-qs-permissions.ts",
    "hooks/use-qto-permissions.ts",
    "hooks/use-tender-permissions.ts",
    "hooks/use-qs-library-search.ts",
  ],
  planning: [
    "components/planning",
    "lib/planning",
    "app/dashboard/planning",
    "app/api/planning",
    "app/portal/programme",
    // Look-ahead is a Planning feature whose route and views still sit under wbs.
    "app/dashboard/wbs/lookahead",
    "components/project/wbs/wbs-lookahead-view.tsx",
    "components/project/wbs/wbs-lookahead-timeline.tsx",
    "components/project/wbs/wbs-scurve-chart.tsx",
    "components/project/wbs/wbs-gantt-view.tsx",
    "hooks/use-planning-permissions.ts",
    "contexts/planning-permissions-context.tsx",
  ],
  procurement: ["components/procurement", "lib/procurement", "app/dashboard/procurement"],
  inventory: ["components/inventory", "lib/inventory", "app/dashboard/inventory", "app/api/inv"],
  design: [
    "components/design",
    "lib/design",
    "app/dashboard/design",
    "app/api/bim",
    "hooks/use-bim-viewer.ts",
  ],
  construction: [
    "components/construction",
    "lib/construction",
    "app/dashboard/site",
    "app/dashboard/qaqc",
    "app/dashboard/hse",
    // Module 10-01 Daily Reporting gateway routes.
    "app/api/dr",
    // Module 10-01 Field App (offline daily report).
    "app/field",
    // Module 10-01 Daily Report Mini App (opened from the Daily Reporting bot).
    "app/dr-miniapp",
  ],
  document_control: ["components/documents", "lib/documents", "app/dashboard/documents", "app/verify/doc"],
  account: ["components/account", "lib/account", "app/dashboard/account"],
  // components/report-kit (chart and report-frame primitives) is shared UI, so it is core.
  reporting: [
    "components/reporting",
    "lib/reporting",
    "app/dashboard/reports",
    "app/dashboard/insights",
  ],
};

// Files other modules (and core) may import. Everything else in a module is internal.
/** @type {Record<string, string[]>} */
export const PUBLIC_API = {
  hr: [
    "lib/hr/hr-nav.ts",
    // Dashboard widget.
    "components/hr/leave/who-is-on-leave-today.tsx",
    // Telegram message sender, used by the notification dispatcher.
    "lib/hr/telegram/bot.ts",
    // Mini App initData signature check (a pure function), shared with the Daily Report Mini App.
    "lib/hr/telegram/init-data.ts",
  ],
  qs: [
    "lib/qs/qs-nav.ts",
    // Named exports of the two large QS services that others may use.
    "lib/qs/public.ts",
    "lib/qs/public-tender.ts",
    // Owner of tender_stage and its transitions; the project screens drive it.
    "lib/qs/tender-lifecycle.ts",
    // Which figure is a tender's value (approved bid / latest estimate / legacy manual).
    "lib/qs/tender-value.ts",
    // Bid review, approval and submission steps; driven from the project screens.
    "lib/qs/tender-approval.ts",
    // Approval chains (who decides each claim / VO / bid step); read by the bid approval screen.
    "lib/qs/approval-chains.ts",
    // Project Settings › Commercial approval chains.
    "components/qs/approval-chains-section.tsx",
    "hooks/use-tender-permissions.ts",
    // Dashboard widget.
    "components/qs/cost-control.tsx",
    // Legacy URL alias: app/api/libraries/[sector]/route.ts (core) re-exports these handlers so the old
    // /api/libraries/[sector] address keeps working. cost_libraries is deprecated (20261207121000);
    // drop the alias and this entry together.
    "app/api/qs/libraries/[sector]/route.ts",
  ],
  planning: [
    "lib/planning/planning-nav.ts",
    // Named exports of the resource service that others may use.
    "lib/planning/public.ts",
    // Working-day arithmetic.
    "lib/planning/work-calendar.ts",
    // Progress snapshots: the progress data earned-value and dashboards read.
    "lib/planning/schedule-service.ts",
    // Baselines: set when a tender is converted to a contract.
    "lib/planning/baseline-service.ts",
    // Weighted activity steps of a WBS task, edited from the WBS task panel.
    "lib/planning/activity-steps-service.ts",
    // Spreads an activity's (quantity-driven) duration over its steps.
    "lib/planning/activity-step-spread.ts",
    // Step-template suggestions and picker groups (recommended for the project's building type).
    "lib/planning/step-template-matching.ts",
    // Default step templates for activities linked to a master (Apply WBS template, Generate).
    "lib/planning/step-template-bulk-service.ts",
    // WBS Code Definition (code mask): the WBS builder shows the same codes as the schedule.
    "lib/planning/wbs-code-mask.ts",
    // CPM engine helpers (link arrays, loop check, durations) for WBS task editing.
    "lib/planning/schedule-engine.ts",
    // Whole-project scheduling from a start date (WBS builder "Schedule").
    "lib/planning/project-schedule.ts",
    // BOQ-driven programme (doc 24): preview + commit, run by the award dialog before the contract baseline.
    "lib/planning/boq-programme/boq-programme-service.ts",
    // Activity Library services, types and editors the core Construction Work Library builds on.
    "lib/planning/library-public.ts",
    "components/planning/library-public.tsx",
  ],
  procurement: [
    "lib/procurement/procurement-nav.ts",
    // Raise a purchase requisition from BOQ lines; opened from the QS BOQ builder.
    "components/procurement/raise-pr-from-boq-dialog.tsx",
  ],
  inventory: ["lib/inventory/inventory-nav.ts"],
  design: ["lib/design/design-nav.ts"],
  construction: [
    "lib/construction/construction-nav.ts",
    // Named exports of the site daily-report service that others may use.
    "lib/construction/site/public.ts",
    // Read-only site measurement of a subcontract, shown on the QS subcontract page next to its payment certificates.
    "components/construction/daily-reporting/dr-subcontract-measurement.tsx",
  ],
  document_control: [
    "lib/documents/document-control-nav.ts",
  ],
  account: ["lib/account/account-nav.ts"],
  reporting: ["lib/reporting/reporting-nav.ts"],
};

export const CORE = "core";

const stripExt = (p) => p.replace(/\.(tsx?|mts|mjs|jsx?)$/, "");

const OWNERS = Object.entries(MODULE_PATHS).flatMap(([module, paths]) =>
  paths.map((p) => ({ module, path: stripExt(p) })),
);
const PUBLIC = new Set(Object.values(PUBLIC_API).flat().map(stripExt));

/** Module that owns a path relative to apps/web (with or without extension). */
export function moduleOf(relPath) {
  const p = stripExt(relPath.replace(/\\/g, "/"));
  let best = null;
  for (const owner of OWNERS) {
    if ((p === owner.path || p.startsWith(owner.path + "/")) && (!best || owner.path.length > best.path.length)) {
      best = owner;
    }
  }
  return best ? best.module : CORE;
}

export function isPublicApi(relPath) {
  return PUBLIC.has(stripExt(relPath.replace(/\\/g, "/")));
}
