// Single source of truth for the Planning navigation layout (mirrors
// lib/reporting/reporting-nav.ts): Planning routes span /dashboard/planning and
// /dashboard/wbs/lookahead, so the header tabs are rendered by a thin layout
// in each of those directories via
// components/dashboard/planning-module-header-tabs.tsx.

import { getActiveModuleGroup, type ModuleNavGroup } from "@/lib/module-nav";

export type PlanningTabItem = ModuleNavGroup["items"][number];
export type PlanningGroup = ModuleNavGroup;


export const PLANNING_GROUPS: ModuleNavGroup[] = [
  {
    key: "schedule",
    navKey: "group:planning:schedule",
    label: "Schedule",
    href: "/dashboard/planning",
    items: [
      { label: "Overview", href: "/dashboard/planning/overview" },
      { label: "Dashboard", href: "/dashboard/planning" },
      { label: "Gantt Chart", href: "/dashboard/planning/gantt" },
      { label: "Sheet", href: "/dashboard/planning/sheet" },
      {
        label: "Look-ahead",
        href: "/dashboard/wbs/lookahead",
        children: [
          { label: "Look-ahead", href: "/dashboard/wbs/lookahead?sub=lookahead" },
          { label: "Weekly Plans", href: "/dashboard/wbs/lookahead?sub=weekly" },
          { label: "S-Curve & EVM", href: "/dashboard/wbs/lookahead?sub=scurve" },
          { label: "Progress Reviews", href: "/dashboard/wbs/lookahead?sub=progress-reviews" },
        ],
      },
      {
        label: "Calendars",
        href: "/dashboard/planning/calendars",
        children: [
          { label: "Task View", href: "/dashboard/planning/calendars?sub=tasks" },
          { label: "Work Calendar Settings", href: "/dashboard/planning/calendars?sub=settings" },
        ],
      },
      { label: "Comparison", href: "/dashboard/planning/comparison" },
      { label: "Forecast", href: "/dashboard/planning/forecast" },
      // doc 35 I1: contractual dates, extensions and damages exposure
      { label: "Contract Milestones", href: "/dashboard/planning/milestones" },
      // doc 35 Q3: DCMA 14-point checks and the submission gate
      { label: "Schedule Check", href: "/dashboard/planning/schedule-check" },
      { label: "MS Project Sync", href: "/dashboard/planning/sync" },
    ],
  },
  {
    key: "resources_reports",
    navKey: "group:planning:resources_reports",
    label: "Resources & Reports",
    href: "/dashboard/planning/resource-loading",
    items: [
      { label: "Resources", href: "/dashboard/planning/resource-loading" },
      { label: "Members", href: "/dashboard/planning/members" },
      { label: "Cost & Cash Flow", href: "/dashboard/planning/cost" },
      // doc 35 I3-I7: published feeds to Procurement, HR, QA/QC, Document Control and Finance
      { label: "Outbound Feeds", href: "/dashboard/planning/feeds" },
      {
        label: "Delay Register",
        href: "/dashboard/planning/delays",
        children: [
          { label: "Register", href: "/dashboard/planning/delays?sub=register" },
          { label: "Time Impact Analysis", href: "/dashboard/planning/delays?sub=tia" },
        ],
      },
      {
        label: "Reports",
        href: "/dashboard/planning/reports",
        children: [
          { label: "Delay Analysis", href: "/dashboard/planning/reports?sub=delay" },
          { label: "Schedule Summary", href: "/dashboard/planning/reports?sub=summary" },
          { label: "Milestones", href: "/dashboard/planning/reports?sub=milestone" },
        ],
      },
    ],
  },
  {
    // Productivity plan (docs/…/16-Productivity-and-Resource-Costing-Plan.md), Phase 1
    key: "productivity",
    navKey: "group:planning:productivity",
    label: "Productivity",
    href: "/dashboard/planning/productivity",
    items: [
      { label: "Norm Library", href: "/dashboard/planning/productivity" },
      { label: "Task Work", href: "/dashboard/planning/productivity/task-work" },
      { label: "Cost Rollup", href: "/dashboard/planning/productivity/cost-rollup" },
      { label: "Site Records", href: "/dashboard/planning/productivity/site-records" },
    ],
  },
  {
    // Plan: docs/04-Business-Modules/06-Planning-Scheduling/18-Activity-Library-and-Schedule-Generation-Plan.md
    key: "activity_library",
    navKey: "group:planning:activity_library",
    // One activity list (plan_act_masters) with two views: this one (how to plan it) and Administration ›
    // Work Library (what it needs). Both open the same activity page. Group key kept for saved nav settings.
    label: "Work Library",
    href: "/dashboard/planning/activity-library",
    items: [
      { label: "Activities", href: "/dashboard/planning/activity-library" },
      { label: "Activity templates", href: "/dashboard/planning/activity-library/templates" },
      // Generation kits: the templates per part of a building pattern (Generate builds a building in one run)
      { label: "Building templates", href: "/dashboard/planning/activity-library/kits" },
      // Step breakdown of one activity (progress weights, time shares). The URL predates the move into
      // the Activity Library and is kept so existing links work; the group comes from this item.
      { label: "Activity steps", href: "/dashboard/planning/activity-step-templates" },
      { label: "BOQ rules", href: "/dashboard/planning/activity-library/qs-bridge" },
      { label: "BIM quantities", href: "/dashboard/planning/activity-library/bim" },
      { label: "Recovery", href: "/dashboard/planning/activity-library/recovery" },
      { label: "AI assistant", href: "/dashboard/planning/activity-library/ai" },
      // Shortcut: the page lives in Administration (core); same route listed under several modules.
      { label: "What work needs", href: "/dashboard/administration/work-library", status: "development" },
    ],
  },
  {
    // BOQ to Programme: one project, four steps (link BOQ → check → generate → requirements). The Overview page
    // shows each step's live status; the step pages are the existing tools. navKey keeps its historical slug
    // (formerly "Activity Database", then "BOQ & Requirements") so nav_item_settings rows survive the relabel.
    key: "activity_database",
    navKey: "group:planning:activity_database",
    label: "BOQ to Programme",
    href: "/dashboard/planning/boq-to-programme",
    items: [
      { label: "Overview", href: "/dashboard/planning/boq-to-programme", status: "development" },
      // ① Link BOQ: suggestions to confirm, then the confirmed links
      { label: "① Link BOQ", href: "/dashboard/planning/productivity/boq-mapping" },
      { label: "Linked BOQ lines", href: "/dashboard/planning/activity-library/quantity-links" },
      // ② Check: mapped vs BOQ quantity, double counting, BOQ change reviews, mapping history (doc 35 Phase B)
      { label: "② Check", href: "/dashboard/planning/boq-check", status: "development" },
      // ③ Generate: from the linked BOQ (doc 24), or from activity/building templates
      { label: "③ Generate from BOQ", href: "/dashboard/planning/boq-programme", status: "development" },
      { label: "Generate from templates", href: "/dashboard/planning/activity-library/generate" },
      // ④ Requirements: shop drawings, method statements, T&C and coordination vs the records that fulfil them
      { label: "④ Requirements", href: "/dashboard/planning/requirements-tracker", status: "development" },
    ],
  },
];

export function getActivePlanningGroup(pathname: string): ModuleNavGroup | null {
  return getActiveModuleGroup(PLANNING_GROUPS, pathname);
}
