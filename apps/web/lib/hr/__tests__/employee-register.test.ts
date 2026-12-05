import { describe, expect, it } from "vitest";
import {
  employeeFormSchema,
  employeePrivateFormSchema,
  filterEmployees,
  registerCounts,
  sortByEmployeeNo,
  type RegisterEmployee,
} from "../employee-register";

const emp = (over: Partial<RegisterEmployee>): RegisterEmployee => ({
  id: over.employee_no ?? "x",
  company_id: "c1",
  employee_no: "EMP-0001",
  legacy_employee_no: null,
  full_name: "Sok Dara",
  english_name: null,
  khmer_name: null,
  department_id: "d1",
  position_id: null,
  manager_employee_id: null,
  employment_type: "permanent",
  join_date: null,
  end_date: null,
  status: "active",
  work_email: null,
  profile_id: null,
  ...over,
});

const form = {
  full_name: "Sok Dara",
  english_name: "",
  khmer_name: "",
  department_id: "",
  position_id: "",
  manager_employee_id: "",
  employment_type: "permanent",
  join_date: "",
  end_date: "",
  status: "active",
  work_email: "",
};

describe("employeeFormSchema", () => {
  it("turns blanks into null", () => {
    const r = employeeFormSchema.parse(form);
    expect(r.department_id).toBeNull();
    expect(r.join_date).toBeNull();
  });
  it("needs a full name", () => {
    expect(employeeFormSchema.safeParse({ ...form, full_name: "  " }).success).toBe(false);
  });
  it("needs an end date when the employee has left", () => {
    expect(employeeFormSchema.safeParse({ ...form, status: "left" }).success).toBe(false);
    expect(employeeFormSchema.safeParse({ ...form, status: "left", end_date: "2026-11-30" }).success).toBe(true);
  });
  it("rejects an end date before the join date", () => {
    expect(employeeFormSchema.safeParse({ ...form, join_date: "2026-05-01", end_date: "2026-04-01" }).success).toBe(false);
  });
  it("checks date and email format", () => {
    expect(employeeFormSchema.safeParse({ ...form, join_date: "05/01/2026" }).success).toBe(false);
    expect(employeeFormSchema.safeParse({ ...form, work_email: "not-an-email" }).success).toBe(false);
  });
});

describe("employeePrivateFormSchema", () => {
  it("keeps values and blanks become null", () => {
    const r = employeePrivateFormSchema.parse({
      gender: "", date_of_birth: "1990-01-02", nationality: "Cambodian", phone: "", personal_email: "",
      current_address: "", national_id_number: "", passport_number: "", tax_identification_number: "",
      emergency_contact_name: "", emergency_contact_phone: "",
    });
    expect(r.date_of_birth).toBe("1990-01-02");
    expect(r.phone).toBeNull();
  });
});

describe("register list helpers", () => {
  const rows = [
    emp({ employee_no: "EMP-0010", full_name: "Chan Vuthy", status: "left", profile_id: "p1" }),
    emp({ employee_no: "EMP-0002", full_name: "Sok Dara", legacy_employee_no: "EMP-2024-0002", department_id: "d2" }),
    emp({ employee_no: "EMP-0003", full_name: "Lim Sreyneang", status: "on_leave" }),
  ];
  const all = { search: "", status: "all", departmentId: "all", login: "all" } as const;

  it("filters by status, department, login and text", () => {
    expect(filterEmployees(rows, { ...all, status: "active" }).map((e) => e.employee_no)).toEqual(["EMP-0002"]);
    expect(filterEmployees(rows, { ...all, departmentId: "d2" })).toHaveLength(1);
    expect(filterEmployees(rows, { ...all, login: "with" })).toHaveLength(1);
    expect(filterEmployees(rows, { ...all, login: "without" })).toHaveLength(2);
    expect(filterEmployees(rows, { ...all, search: "2024-0002" })[0].full_name).toBe("Sok Dara");
    expect(filterEmployees(rows, { ...all, search: "vuthy" })).toHaveLength(1);
  });
  it("sorts by number numerically", () => {
    expect(sortByEmployeeNo(rows).map((e) => e.employee_no)).toEqual(["EMP-0002", "EMP-0003", "EMP-0010"]);
  });
  it("counts", () => {
    expect(registerCounts(rows)).toEqual({ total: 3, active: 1, onLeave: 1, left: 1, withoutLogin: 2 });
  });
});
