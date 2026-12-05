// WP3 departments and positions: types, form schemas and tree helpers.
// Pure functions only, so they can be unit tested. The database enforces the same rules
// (supabase/migrations/20261205105510_core_departments_positions.sql); these give early, readable messages.

import { z } from "zod";

export interface OrgDepartment {
  id: string;
  company_id: string;
  department_code: string;
  department_name: string;
  description: string | null;
  parent_id: string | null;
  department_head: string | null;
  head_position_id: string | null;
  mcodes: string[];
  is_active: boolean;
  sort_order: number;
}

export interface OrgPosition {
  id: string;
  company_id: string;
  department_id: string;
  position_code: string;
  position_name: string;
  description: string | null;
  grade: string | null;
  authority_level: AuthorityLevel | null;
  reports_to_position_id: string | null;
  is_active: boolean;
  sort_order: number;
}

export const AUTHORITY_LEVELS = ["L1", "L2", "L3", "L4", "L5", "L6"] as const;
export type AuthorityLevel = (typeof AUTHORITY_LEVELS)[number];

/** Labels follow the role codes in public.roles (L6 is shown as Employee, plan section 4). */
export const AUTHORITY_LEVEL_LABELS: Record<AuthorityLevel, string> = {
  L1: "L1 Managing Director",
  L2: "L2 General / Portfolio Manager",
  L3: "L3 Project Manager",
  L4: "L4 Department Manager",
  L5: "L5 Senior Engineer",
  L6: "L6 Employee",
};

export const MCODE_PATTERN = /^M(0\d|1[0-5])$/;

/** Parse "M03, m04 M03" into ["M03", "M04"]; returns the bad entries too. */
export function parseMcodes(input: string): { mcodes: string[]; invalid: string[] } {
  const parts = input
    .split(/[\s,;]+/)
    .map((p) => p.trim().toUpperCase())
    .filter(Boolean);
  const invalid = parts.filter((p) => !MCODE_PATTERN.test(p));
  const mcodes = [...new Set(parts.filter((p) => MCODE_PATTERN.test(p)))].sort();
  return { mcodes, invalid };
}

const code = (max: number, label: string) =>
  z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => new RegExp(`^[A-Z][A-Z0-9_-]{0,${max - 1}}$`).test(v), {
      message: `${label}: start with a letter; letters, digits, - and _ only; up to ${max} characters`,
    });

const optionalId = z
  .string()
  .transform((v) => (v === "" ? null : v))
  .nullable();

export const departmentFormSchema = z.object({
  department_code: code(16, "Code"),
  department_name: z.string().trim().min(1, "Name is required").max(120),
  description: z.string().trim().max(500).transform((v) => (v === "" ? null : v)),
  parent_id: optionalId,
  department_head: optionalId,
  head_position_id: optionalId,
  mcodes: z.string().transform((v, ctx) => {
    const { mcodes, invalid } = parseMcodes(v);
    if (invalid.length) ctx.addIssue({ code: "custom", message: `Not a module code (M00 to M15): ${invalid.join(", ")}` });
    return mcodes;
  }),
  is_active: z.boolean(),
});

export const positionFormSchema = z.object({
  position_code: code(24, "Code").refine((v) => v.length >= 2, { message: "Code: at least 2 characters" }),
  position_name: z.string().trim().min(1, "Name is required").max(120),
  description: z.string().trim().max(500).transform((v) => (v === "" ? null : v)),
  department_id: z.string().min(1, "Department is required"),
  reports_to_position_id: optionalId,
  authority_level: z
    .string()
    .transform((v) => (v === "" ? null : v))
    .pipe(z.enum(AUTHORITY_LEVELS).nullable()),
  grade: z.string().trim().max(40).transform((v) => (v === "" ? null : v)),
  is_active: z.boolean(),
});

export interface TreeRow<T> {
  item: T;
  depth: number;
}

/**
 * Flatten a parent/child list into display order: roots first, each followed by its children,
 * siblings by sort order then code. Rows whose parent is missing are shown as roots; a loop is cut.
 */
export function flattenTree<T extends { id: string; sort_order: number }>(
  items: T[],
  parentOf: (item: T) => string | null,
  codeOf: (item: T) => string,
): TreeRow<T>[] {
  const ids = new Set(items.map((i) => i.id));
  const children = new Map<string | null, T[]>();
  for (const item of items) {
    const parent = parentOf(item);
    const key = parent && ids.has(parent) && parent !== item.id ? parent : null;
    children.set(key, [...(children.get(key) ?? []), item]);
  }
  for (const list of children.values()) {
    list.sort((a, b) => a.sort_order - b.sort_order || codeOf(a).localeCompare(codeOf(b)));
  }
  const out: TreeRow<T>[] = [];
  const seen = new Set<string>();
  const walk = (parent: string | null, depth: number) => {
    for (const item of children.get(parent) ?? []) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      out.push({ item, depth });
      walk(item.id, depth + 1);
    }
  };
  walk(null, 0);
  // Anything left is in a loop: show it at the top level rather than hide it.
  for (const item of items) if (!seen.has(item.id)) out.push({ item, depth: 0 });
  return out;
}

export function departmentTree(departments: OrgDepartment[]): TreeRow<OrgDepartment>[] {
  return flattenTree(departments, (d) => d.parent_id, (d) => d.department_code);
}

export function positionTree(positions: OrgPosition[]): TreeRow<OrgPosition>[] {
  return flattenTree(positions, (p) => p.reports_to_position_id, (p) => p.position_code);
}

/** Ids of an item and everything under it: these cannot be chosen as its parent. */
export function descendantIds<T extends { id: string }>(items: T[], parentOf: (item: T) => string | null, rootId: string): Set<string> {
  const out = new Set<string>([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const item of items) {
      const parent = parentOf(item);
      if (parent && out.has(parent) && !out.has(item.id)) {
        out.add(item.id);
        grew = true;
      }
    }
  }
  return out;
}

export interface UsageCounts {
  staff: number;
  positions: number;
  children: number;
}

/** Why a department cannot be deleted (mirrors the database rule), or null when it can. */
export function departmentDeleteBlock(usage: UsageCounts): string | null {
  if (usage.staff > 0) return `${usage.staff} staff member(s) work in it`;
  if (usage.positions > 0) return `it has ${usage.positions} position(s)`;
  if (usage.children > 0) return `it has ${usage.children} sub-department(s)`;
  return null;
}

/** Why a position cannot be deleted (mirrors the database rule), or null when it can. */
export function positionDeleteBlock(usage: { staff: number; reports: number; heads: number }): string | null {
  if (usage.staff > 0) return `${usage.staff} staff member(s) hold it`;
  if (usage.reports > 0) return `${usage.reports} position(s) report to it`;
  if (usage.heads > 0) return "it heads a department";
  return null;
}
