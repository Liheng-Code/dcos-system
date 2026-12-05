// WP4 employee register: types, form schemas and list helpers. Pure functions only.
// Database rules: supabase/migrations/20261205120500_core_employee_register.sql.

import { z } from "zod";

export const EMPLOYEE_STATUSES = ["active", "on_leave", "left"] as const;
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];

export const EMPLOYEE_STATUS_LABELS: Record<EmployeeStatus, string> = {
  active: "Active",
  on_leave: "On leave",
  left: "Left",
};

export const EMPLOYMENT_TYPES = ["permanent", "contract", "probation", "daily_worker", "intern", "consultant"] as const;

export interface RegisterEmployee {
  id: string;
  company_id: string;
  employee_no: string;
  legacy_employee_no: string | null;
  full_name: string;
  english_name: string | null;
  khmer_name: string | null;
  department_id: string | null;
  position_id: string | null;
  manager_employee_id: string | null;
  employment_type: string;
  join_date: string | null;
  end_date: string | null;
  status: EmployeeStatus;
  work_email: string | null;
  profile_id: string | null;
}

export interface EmployeePrivate {
  employee_id: string;
  gender: string | null;
  date_of_birth: string | null;
  nationality: string | null;
  phone: string | null;
  personal_email: string | null;
  current_address: string | null;
  national_id_number: string | null;
  passport_number: string | null;
  tax_identification_number: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
}

const blankToNull = z.string().trim().transform((v) => (v === "" ? null : v));
const optionalDate = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), { message: "Dates are YYYY-MM-DD" });

/** The register form. Mirrors the database checks so the user gets a readable message first. */
export const employeeFormSchema = z
  .object({
    full_name: z.string().trim().min(1, "Full name is required").max(200),
    english_name: blankToNull,
    khmer_name: blankToNull,
    department_id: blankToNull,
    position_id: blankToNull,
    manager_employee_id: blankToNull,
    employment_type: z.enum(EMPLOYMENT_TYPES),
    join_date: optionalDate,
    end_date: optionalDate,
    status: z.enum(EMPLOYEE_STATUSES),
    work_email: blankToNull.refine((v) => v === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), { message: "Work email is not valid" }),
  })
  .superRefine((v, ctx) => {
    if (v.status === "left" && !v.end_date) {
      ctx.addIssue({ code: "custom", path: ["end_date"], message: "An employee who has left needs an end date" });
    }
    if (v.join_date && v.end_date && v.end_date < v.join_date) {
      ctx.addIssue({ code: "custom", path: ["end_date"], message: "End date is before the join date" });
    }
  });

export const employeePrivateFormSchema = z.object({
  gender: blankToNull,
  date_of_birth: optionalDate,
  nationality: blankToNull,
  phone: blankToNull,
  personal_email: blankToNull,
  current_address: blankToNull,
  national_id_number: blankToNull,
  passport_number: blankToNull,
  tax_identification_number: blankToNull,
  emergency_contact_name: blankToNull,
  emergency_contact_phone: blankToNull,
});

export interface RegisterFilter {
  search: string;
  status: EmployeeStatus | "all";
  departmentId: string | "all";
  login: "all" | "with" | "without";
}

/** Filter by text (number, old ID, any name), status, department and login. */
export function filterEmployees(rows: RegisterEmployee[], f: RegisterFilter): RegisterEmployee[] {
  const q = f.search.trim().toLowerCase();
  return rows.filter((e) => {
    if (f.status !== "all" && e.status !== f.status) return false;
    if (f.departmentId !== "all" && e.department_id !== f.departmentId) return false;
    if (f.login === "with" && !e.profile_id) return false;
    if (f.login === "without" && e.profile_id) return false;
    if (!q) return true;
    return [e.employee_no, e.legacy_employee_no, e.full_name, e.english_name, e.khmer_name, e.work_email]
      .some((v) => v?.toLowerCase().includes(q));
  });
}

/** Sort by employee number, numerically (EMP-0002 before EMP-0010, EMP-10000 last). */
export function sortByEmployeeNo(rows: RegisterEmployee[]): RegisterEmployee[] {
  const num = (s: string) => Number(/(\d+)$/.exec(s)?.[1] ?? Number.MAX_SAFE_INTEGER);
  return [...rows].sort((a, b) => num(a.employee_no) - num(b.employee_no) || a.employee_no.localeCompare(b.employee_no));
}

export function registerCounts(rows: RegisterEmployee[]) {
  return {
    total: rows.length,
    active: rows.filter((e) => e.status === "active").length,
    onLeave: rows.filter((e) => e.status === "on_leave").length,
    left: rows.filter((e) => e.status === "left").length,
    withoutLogin: rows.filter((e) => !e.profile_id).length,
  };
}
