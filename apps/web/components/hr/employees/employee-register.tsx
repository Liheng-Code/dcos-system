"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2, Plus, Search, Lock, Link2, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { useHrPermissions } from "@/hooks/use-hr-permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  EMPLOYEE_STATUSES,
  EMPLOYEE_STATUS_LABELS,
  EMPLOYMENT_TYPES,
  employeeFormSchema,
  employeePrivateFormSchema,
  filterEmployees,
  registerCounts,
  sortByEmployeeNo,
  type EmployeePrivate,
  type RegisterEmployee,
  type RegisterFilter,
} from "@/lib/hr/employee-register";
import {
  currentUserIsHr,
  getEmployeePrivate,
  insertRegisterEmployee,
  listRegisterEmployees,
  updateRegisterEmployee,
  upsertEmployeePrivate,
} from "@/lib/hr/employee-register-service";
import { listOrgDepartments, listOrgPositions } from "@/lib/organization/org-structure-service";
import type { OrgDepartment, OrgPosition } from "@/lib/organization/org-structure";

// WP4: the employee register. One row per person, with or without a login. Employee numbers (EMP-NNNN) are issued
// by the database and never reused. Personal details are shown to HR only. A person with a login is edited in
// Employee Master (profiles) for now; the register follows automatically.

const selectClass =
  "w-full rounded-lg border border-input bg-transparent px-3 py-2 text-sm outline-hidden focus:border-ring disabled:opacity-60";

const EMPTY_FORM = {
  full_name: "",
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

const EMPTY_PRIVATE = {
  gender: "",
  date_of_birth: "",
  nationality: "",
  phone: "",
  personal_email: "",
  current_address: "",
  national_id_number: "",
  passport_number: "",
  tax_identification_number: "",
  emergency_contact_name: "",
  emergency_contact_phone: "",
};

type PrivateForm = typeof EMPTY_PRIVATE;

const PRIVATE_FIELDS: { key: keyof PrivateForm; label: string; type?: string }[] = [
  { key: "phone", label: "Phone" },
  { key: "personal_email", label: "Personal email" },
  { key: "date_of_birth", label: "Date of birth", type: "date" },
  { key: "gender", label: "Gender" },
  { key: "nationality", label: "Nationality" },
  { key: "national_id_number", label: "National ID" },
  { key: "passport_number", label: "Passport" },
  { key: "tax_identification_number", label: "Tax ID" },
  { key: "emergency_contact_name", label: "Emergency contact" },
  { key: "emergency_contact_phone", label: "Emergency phone" },
  { key: "current_address", label: "Address" },
];

function toPrivateForm(p: EmployeePrivate | null): PrivateForm {
  if (!p) return EMPTY_PRIVATE;
  return Object.fromEntries(
    Object.keys(EMPTY_PRIVATE).map((k) => [k, (p[k as keyof EmployeePrivate] as string | null) ?? ""]),
  ) as PrivateForm;
}

export function EmployeeRegister() {
  const [loading, setLoading] = useState(true);
  const [employees, setEmployees] = useState<RegisterEmployee[]>([]);
  const [departments, setDepartments] = useState<OrgDepartment[]>([]);
  const [positions, setPositions] = useState<OrgPosition[]>([]);
  const [isHr, setIsHr] = useState(false);
  const { isManager } = useHrPermissions();
  const [filter, setFilter] = useState<RegisterFilter>({ search: "", status: "active", departmentId: "all", login: "all" });

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<RegisterEmployee | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [privateForm, setPrivateForm] = useState<PrivateForm>(EMPTY_PRIVATE);
  const [privateState, setPrivateState] = useState<"loading" | "shown" | "hidden">("hidden");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [e, d, p, hr] = await Promise.all([listRegisterEmployees(), listOrgDepartments(), listOrgPositions(), currentUserIsHr()]);
    if (e.error) toast.error(e.error.message);
    setEmployees(e.data ?? []);
    setDepartments(d.data ?? []);
    setPositions(p.data ?? []);
    setIsHr(hr);
    setLoading(false);
  }, []);

  useEffect(() => {
    // Fetch on mount, as the other HR list pages do.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const deptById = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);
  const posById = useMemo(() => new Map(positions.map((p) => [p.id, p])), [positions]);
  const rows = useMemo(() => sortByEmployeeNo(filterEmployees(employees, filter)), [employees, filter]);
  const counts = useMemo(() => registerCounts(employees), [employees]);

  const linked = !!editing?.profile_id;
  const canEditCore = isHr && !linked;
  // An HR officer adds an employee; later changes of manager or status are the HR Manager's.
  const managerOnly = !!editing && !isManager;

  async function openEmployee(e: RegisterEmployee | null) {
    setEditing(e);
    setForm(
      e
        ? {
            full_name: e.full_name,
            english_name: e.english_name ?? "",
            khmer_name: e.khmer_name ?? "",
            department_id: e.department_id ?? "",
            position_id: e.position_id ?? "",
            manager_employee_id: e.manager_employee_id ?? "",
            employment_type: e.employment_type,
            join_date: e.join_date ?? "",
            end_date: e.end_date ?? "",
            status: e.status,
            work_email: e.work_email ?? "",
          }
        : EMPTY_FORM,
    );
    setPrivateForm(EMPTY_PRIVATE);
    setOpen(true);
    if (!e) {
      setPrivateState(isHr ? "shown" : "hidden");
      return;
    }
    setPrivateState("loading");
    const { data } = await getEmployeePrivate(e.id);
    setPrivateForm(toPrivateForm(data ?? null));
    setPrivateState(data || isHr ? "shown" : "hidden");
  }

  async function save() {
    const core = employeeFormSchema.safeParse(form);
    if (!core.success) {
      toast.error(core.error.issues[0]?.message ?? "Check the employee");
      return;
    }
    const priv = employeePrivateFormSchema.safeParse(privateForm);
    if (!priv.success) {
      toast.error(priv.error.issues[0]?.message ?? "Check the personal details");
      return;
    }
    setSaving(true);
    let employeeId = editing?.id ?? null;
    let employeeNo = editing?.employee_no ?? "";
    if (canEditCore) {
      if (editing) {
        const { error } = await updateRegisterEmployee(editing.id, core.data);
        if (error) {
          setSaving(false);
          toast.error(error.message);
          return;
        }
      } else {
        const { data, error } = await insertRegisterEmployee(core.data);
        if (error || !data) {
          setSaving(false);
          toast.error(error?.message ?? "Could not add the employee");
          return;
        }
        employeeId = data.id;
        employeeNo = data.employee_no;
      }
    }
    if (isHr && !linked && employeeId) {
      const { error } = await upsertEmployeePrivate({ employee_id: employeeId, ...priv.data });
      if (error) toast.error(`Saved, but personal details failed: ${error.message}`);
    }
    setSaving(false);
    toast.success(editing ? `${employeeNo} updated` : `Employee ${employeeNo} added`);
    setOpen(false);
    await load();
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const activeDepartments = departments.filter((d) => d.is_active);
  const positionChoices = positions.filter((p) => p.is_active && (!form.department_id || p.department_id === form.department_id));

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          ["Employees", counts.total],
          ["Active", counts.active],
          ["On leave", counts.onLeave],
          ["Left", counts.left],
          ["Without login", counts.withoutLogin],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border border-border px-4 py-3">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="text-xl font-semibold">{value}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-64">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Number, old ID or name"
            value={filter.search}
            onChange={(e) => setFilter({ ...filter, search: e.target.value })}
          />
        </div>
        <select
          aria-label="Status"
          className={cn(selectClass, "w-36")}
          value={filter.status}
          onChange={(e) => setFilter({ ...filter, status: e.target.value as RegisterFilter["status"] })}
        >
          <option value="all">All statuses</option>
          {EMPLOYEE_STATUSES.map((s) => (
            <option key={s} value={s}>{EMPLOYEE_STATUS_LABELS[s]}</option>
          ))}
        </select>
        <select
          aria-label="Department"
          className={cn(selectClass, "w-56")}
          value={filter.departmentId}
          onChange={(e) => setFilter({ ...filter, departmentId: e.target.value })}
        >
          <option value="all">All departments</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.department_code} {d.department_name}
              {d.is_active ? "" : " (inactive)"}
            </option>
          ))}
        </select>
        <select
          aria-label="Login"
          className={cn(selectClass, "w-40")}
          value={filter.login}
          onChange={(e) => setFilter({ ...filter, login: e.target.value as RegisterFilter["login"] })}
        >
          <option value="all">With or without login</option>
          <option value="with">With login</option>
          <option value="without">Without login</option>
        </select>
        <div className="ml-auto">
          {isHr && (
            <Button onClick={() => void openEmployee(null)}>
              <Plus className="mr-1.5 h-4 w-4" />
              New employee
            </Button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/50 text-left text-xs font-mono uppercase tracking-[0.09em]r text-muted-foreground">
              <th className="px-3 py-2.5 font-medium">No.</th>
              <th className="px-3 py-2.5 font-medium">Name</th>
              <th className="px-3 py-2.5 font-medium">Department</th>
              <th className="px-3 py-2.5 font-medium">Position</th>
              <th className="px-3 py-2.5 font-medium">Joined</th>
              <th className="px-3 py-2.5 font-medium">Status</th>
              <th className="px-3 py-2.5 font-medium">Login</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-10 text-center text-muted-foreground">No employees match.</td>
              </tr>
            )}
            {rows.map((e) => {
              const dept = e.department_id ? deptById.get(e.department_id) : undefined;
              return (
                <tr key={e.id} className="cursor-pointer hover:bg-muted/30" onClick={() => void openEmployee(e)}>
                  <td className="px-3 py-2.5 font-mono text-xs">
                    {e.employee_no}
                    {e.legacy_employee_no && <span className="block text-[11px] text-muted-foreground">{e.legacy_employee_no}</span>}
                  </td>
                  <td className="px-3 py-2.5">
                    <p className="font-medium">{e.full_name}</p>
                    {e.khmer_name && <p className="text-xs text-muted-foreground">{e.khmer_name}</p>}
                  </td>
                  <td className="px-3 py-2.5">
                    {dept ? (
                      <span className={cn(!dept.is_active && "text-status-atrisk-fg")} title={dept.is_active ? undefined : "Inactive department"}>
                        <span className="font-mono text-xs">{dept.department_code}</span> {dept.department_name}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-muted-foreground">{e.position_id ? posById.get(e.position_id)?.position_name ?? "—" : "—"}</td>
                  <td className="px-3 py-2.5 text-muted-foreground">{e.join_date ?? "—"}</td>
                  <td className="px-3 py-2.5">
                    <Badge variant={e.status === "active" ? "default" : "outline"}>{EMPLOYEE_STATUS_LABELS[e.status]}</Badge>
                  </td>
                  <td className="px-3 py-2.5 text-muted-foreground">
                    {e.profile_id ? (
                      <span className="inline-flex items-center gap-1"><Link2 className="h-3.5 w-3.5" /> {e.work_email ?? "Linked"}</span>
                    ) : (
                      "No login"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserRound className="h-5 w-5" />
              {editing ? `${editing.employee_no} ${editing.full_name}` : "New Employee"}
            </DialogTitle>
            <DialogDescription>
              {!editing
                ? "The employee number (EMP-NNNN) is issued when you save. It is never changed or reused."
                : linked
                  ? "This person has a login. Change their details in Employee Master; the register follows automatically."
                  : canEditCore
                    ? "No login. Employees are never deleted: set the status to Left with an end date."
                    : "Read only."}
            </DialogDescription>
          </DialogHeader>

          <fieldset disabled={!canEditCore} className="grid grid-cols-2 gap-3">
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="full_name">Full name</Label>
              <Input id="full_name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="english_name">English name</Label>
              <Input id="english_name" value={form.english_name} onChange={(e) => setForm({ ...form, english_name: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="khmer_name">Khmer name</Label>
              <Input id="khmer_name" value={form.khmer_name} onChange={(e) => setForm({ ...form, khmer_name: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="department_id">Department</Label>
              <select
                id="department_id"
                className={selectClass}
                value={form.department_id}
                onChange={(e) => setForm({ ...form, department_id: e.target.value, position_id: "" })}
              >
                <option value="">— none —</option>
                {(canEditCore ? activeDepartments : departments).map((d) => (
                  <option key={d.id} value={d.id}>{d.department_code} {d.department_name}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="position_id">Position</Label>
              <select id="position_id" className={selectClass} value={form.position_id} onChange={(e) => setForm({ ...form, position_id: e.target.value })}>
                <option value="">— none —</option>
                {(canEditCore ? positionChoices : positions).map((p) => (
                  <option key={p.id} value={p.id}>{p.position_name}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="manager_employee_id">Manager</Label>
              <select
                id="manager_employee_id"
                disabled={managerOnly}
                className={selectClass}
                value={form.manager_employee_id}
                onChange={(e) => setForm({ ...form, manager_employee_id: e.target.value })}
              >
                <option value="">— none —</option>
                {sortByEmployeeNo(employees)
                  .filter((x) => x.id !== editing?.id && (x.status !== "left" || x.id === form.manager_employee_id))
                  .map((x) => (
                    <option key={x.id} value={x.id}>{x.employee_no} {x.full_name}</option>
                  ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="employment_type">Employment type</Label>
              <select
                id="employment_type"
                className={selectClass}
                value={form.employment_type}
                onChange={(e) => setForm({ ...form, employment_type: e.target.value })}
              >
                {[...new Set([...EMPLOYMENT_TYPES, form.employment_type])].map((t) => (
                  <option key={t} value={t}>{t.replace(/_/g, " ")}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="join_date">Join date</Label>
              <Input id="join_date" type="date" value={form.join_date} onChange={(e) => setForm({ ...form, join_date: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="status">Status</Label>
              <select id="status" disabled={managerOnly} className={selectClass} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {EMPLOYEE_STATUSES.map((s) => (
                  <option key={s} value={s}>{EMPLOYEE_STATUS_LABELS[s]}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="end_date">End date</Label>
              <Input id="end_date" type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="work_email">Work email</Label>
              <Input id="work_email" value={form.work_email} onChange={(e) => setForm({ ...form, work_email: e.target.value })} />
            </div>
          </fieldset>

          <div className="mt-2 rounded-lg border border-border p-3">
            <p className="mb-2 flex items-center gap-1.5 text-sm font-medium">
              <Lock className="h-3.5 w-3.5" /> Personal details
            </p>
            {privateState === "loading" ? (
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            ) : privateState === "hidden" ? (
              <p className="text-xs text-muted-foreground">Only HR can see personal details.</p>
            ) : (
              <fieldset disabled={!canEditCore} className="grid grid-cols-2 gap-3">
                {PRIVATE_FIELDS.map((f) => (
                  <div key={f.key} className={cn("space-y-1.5", f.key === "current_address" && "col-span-2")}>
                    <Label htmlFor={`p_${f.key}`}>{f.label}</Label>
                    <Input
                      id={`p_${f.key}`}
                      type={f.type ?? "text"}
                      value={privateForm[f.key]}
                      onChange={(e) => setPrivateForm({ ...privateForm, [f.key]: e.target.value })}
                    />
                  </div>
                ))}
              </fieldset>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>
              {canEditCore ? "Cancel" : "Close"}
            </Button>
            {canEditCore && (
              <Button onClick={() => void save()} disabled={saving}>
                {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                {editing ? "Save Changes" : "Add Employee"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
