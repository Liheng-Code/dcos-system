"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2, Plus, Search, ShieldAlert, ShieldCheck } from "lucide-react";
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
  ASSIGNMENT_STATUS_LABELS,
  SCOPE_LABELS,
  SCOPE_TYPES,
  assignmentFormSchema,
  assignmentStatus,
  cambodiaToday,
  endPatch,
  filterAssignments,
  roleCannotApprove,
  type AssignmentFilter,
  type RoleAssignment,
  type ScopeType,
} from "@/lib/organization/role-assignments";
import {
  currentUserCanAssignRoles,
  insertRoleAssignment,
  listAssignableDepartments,
  listAssignablePeople,
  listAssignableProjects,
  listAssignableRoles,
  listRoleAssignments,
  updateRoleAssignment,
} from "@/lib/organization/role-assignments-service";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

type Person = { id: string; full_name: string | null; email: string | null; status: string | null };
type Project = { id: string; project_code: string | null; project_name: string | null };
type Department = { id: string; department_code: string; department_name: string; is_active: boolean };
type Role = { code: string; name: string; type: string };

const emptyForm = (today: string) => ({
  user_id: "",
  role_code: "",
  scope_type: "company" as ScopeType,
  department_id: "",
  project_id: "",
  valid_from: today,
  valid_to: "",
  reason: "",
});

const STATUS_VARIANT = { active: "default", future: "secondary", ended: "outline", revoked: "outline" } as const;

// WP5: Administration > Roles & Permissions > Role assignments.
// Who holds which role, for the whole company, one department or one project, and between which dates.
export function RoleAssignmentsTab() {
  const today = cambodiaToday();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<RoleAssignment[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [canAssign, setCanAssign] = useState(false);
  const [filter, setFilter] = useState<AssignmentFilter>({ search: "", roleCode: "all", scope: "all", showEnded: false });

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(() => emptyForm(today));
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [a, p, pr, d, r, can] = await Promise.all([
      listRoleAssignments(),
      listAssignablePeople(),
      listAssignableProjects(),
      listAssignableDepartments(),
      listAssignableRoles(),
      currentUserCanAssignRoles(),
    ]);
    if (a.error) toast.error(a.error.message);
    setRows(a.data ?? []);
    setPeople(p.data ?? []);
    setProjects(pr.data ?? []);
    setDepartments(d.data ?? []);
    setRoles(r.data ?? []);
    setCanAssign(can);
    setLoading(false);
  }, []);

  useEffect(() => {
    // Fetch on mount, as the other administration pages do.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const personById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const projectById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const deptById = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);
  const roleByCode = useMemo(() => new Map(roles.map((r) => [r.code, r])), [roles]);

  const personText = useCallback(
    (id: string) => {
      const p = personById.get(id);
      return `${p?.full_name ?? ""} ${p?.email ?? ""}`;
    },
    [personById],
  );
  const shown = useMemo(() => filterAssignments(rows, filter, today, personText), [rows, filter, today, personText]);
  const counts = useMemo(() => {
    const c = { active: 0, project: 0, department: 0, future: 0 };
    for (const a of rows) {
      const s = assignmentStatus(a, today);
      if (s === "active") c.active += 1;
      if (s === "future") c.future += 1;
      if (s === "active" && a.scope_type === "project") c.project += 1;
      if (s === "active" && a.scope_type === "department") c.department += 1;
    }
    return c;
  }, [rows, today]);

  function scopeText(a: RoleAssignment) {
    if (a.scope_type === "project") {
      const p = a.project_id ? projectById.get(a.project_id) : undefined;
      return p ? `${p.project_code ?? ""} ${p.project_name ?? ""}`.trim() : "Project";
    }
    if (a.scope_type === "department") {
      const d = a.department_id ? deptById.get(a.department_id) : undefined;
      return d ? `${d.department_code} ${d.department_name}` : "Department";
    }
    return "Whole company";
  }

  async function save() {
    const parsed = assignmentFormSchema.safeParse(form);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Check the form");
      return;
    }
    setSaving(true);
    const { error } = await insertRoleAssignment(parsed.data);
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Role assigned");
    setOpen(false);
    await load();
  }

  async function end(a: RoleAssignment) {
    const p = personById.get(a.user_id);
    if (!window.confirm(`End ${a.role_code} for ${p?.full_name ?? "this person"} (${scopeText(a)})? Access stops today.`)) return;
    const { error } = await updateRoleAssignment(a.id, endPatch(a, today));
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Assignment ended");
    await load();
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const cards = [
    { label: "Active assignments", value: counts.active },
    { label: "On one project", value: counts.project },
    { label: "On one department", value: counts.department },
    { label: "Starting later", value: counts.future },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-lg border bg-card p-3">
            <p className="text-xs text-muted-foreground">{c.label}</p>
            <p className="text-2xl font-semibold">{c.value}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-64">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Search person or role"
            value={filter.search}
            onChange={(e) => setFilter({ ...filter, search: e.target.value })}
          />
        </div>
        <select
          aria-label="Role"
          className={`${selectClass} w-56`}
          value={filter.roleCode}
          onChange={(e) => setFilter({ ...filter, roleCode: e.target.value })}
        >
          <option value="all">All roles</option>
          {roles.map((r) => (
            <option key={r.code} value={r.code}>
              {r.code} {r.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Scope"
          className={`${selectClass} w-40`}
          value={filter.scope}
          onChange={(e) => setFilter({ ...filter, scope: e.target.value as AssignmentFilter["scope"] })}
        >
          <option value="all">All scopes</option>
          {SCOPE_TYPES.map((s) => (
            <option key={s} value={s}>
              {SCOPE_LABELS[s]}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <input
            type="checkbox"
            checked={filter.showEnded}
            onChange={(e) => setFilter({ ...filter, showEnded: e.target.checked })}
          />
          Show ended
        </label>
        {canAssign && (
          <Button
            size="sm"
            className="ml-auto"
            onClick={() => {
              setForm(emptyForm(today));
              setOpen(true);
            }}
          >
            <Plus className="mr-1.5 h-4 w-4" />
            Assign role
          </Button>
        )}
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Person</th>
              <th className="px-3 py-2 font-medium">Role</th>
              <th className="px-3 py-2 font-medium">Scope</th>
              <th className="px-3 py-2 font-medium">From</th>
              <th className="px-3 py-2 font-medium">To</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Reason</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-10 text-center text-muted-foreground">
                  No assignments match.
                </td>
              </tr>
            )}
            {shown.map((a) => {
              const p = personById.get(a.user_id);
              const status = assignmentStatus(a, today);
              return (
                <tr key={a.id} className="border-t">
                  <td className="px-3 py-2">
                    <div className="font-medium">{p?.full_name ?? "Unknown"}</div>
                    <div className="text-xs text-muted-foreground">{p?.email}</div>
                  </td>
                  <td className="px-3 py-2">
                    <span className="font-mono text-xs">{a.role_code}</span>{" "}
                    <span>{roleByCode.get(a.role_code)?.name}</span>
                    {roleCannotApprove(a.role_code) && (
                      <span className="ml-1.5 inline-flex items-center gap-1 text-xs text-status-atrisk-fg" title="Configures only; cannot submit or approve">
                        <ShieldAlert className="h-3.5 w-3.5" />
                        no approve
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <Badge variant="outline" className="mr-1.5">
                      {SCOPE_LABELS[a.scope_type]}
                    </Badge>
                    {a.scope_type !== "company" && <span className="text-xs">{scopeText(a)}</span>}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">{a.valid_from}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{a.valid_to ?? "—"}</td>
                  <td className="px-3 py-2">
                    <Badge variant={STATUS_VARIANT[status]}>{ASSIGNMENT_STATUS_LABELS[status]}</Badge>
                  </td>
                  <td className="max-w-56 truncate px-3 py-2 text-xs text-muted-foreground" title={a.reason ?? undefined}>
                    {a.reason}
                  </td>
                  <td className="px-3 py-2 text-right">
                    {canAssign && (status === "active" || status === "future") && (
                      <Button variant="ghost" size="sm" onClick={() => void end(a)}>
                        End
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        Roles given in Administration &gt; Users appear here as whole-company assignments. A project role also makes the
        person a member of that project. Assignments are never deleted; ending one keeps the history.
      </p>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5" />
              Assign a role
            </DialogTitle>
            <DialogDescription>Give one role for the whole company, one department or one project.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="ra_user">Person</Label>
              <select id="ra_user" className={selectClass} value={form.user_id} onChange={(e) => setForm({ ...form, user_id: e.target.value })}>
                <option value="">— choose —</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name ?? p.email} {p.email && p.full_name ? `(${p.email})` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ra_role">Role</Label>
              <select id="ra_role" className={selectClass} value={form.role_code} onChange={(e) => setForm({ ...form, role_code: e.target.value })}>
                <option value="">— choose —</option>
                {roles
                  .filter((r) => r.type !== "external")
                  .map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.code} {r.name}
                    </option>
                  ))}
              </select>
              {roleCannotApprove(form.role_code) && (
                <p className="text-xs text-status-atrisk-fg">A System Administrator configures the system but can never submit or approve.</p>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ra_scope">Scope</Label>
              <select
                id="ra_scope"
                className={selectClass}
                value={form.scope_type}
                onChange={(e) => setForm({ ...form, scope_type: e.target.value as ScopeType })}
              >
                {SCOPE_TYPES.map((s) => (
                  <option key={s} value={s}>
                    {SCOPE_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
            {form.scope_type === "department" && (
              <div className="grid gap-1.5">
                <Label htmlFor="ra_dept">Department</Label>
                <select id="ra_dept" className={selectClass} value={form.department_id} onChange={(e) => setForm({ ...form, department_id: e.target.value })}>
                  <option value="">— choose —</option>
                  {departments
                    .filter((d) => d.is_active)
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.department_code} {d.department_name}
                      </option>
                    ))}
                </select>
              </div>
            )}
            {form.scope_type === "project" && (
              <div className="grid gap-1.5">
                <Label htmlFor="ra_project">Project</Label>
                <select id="ra_project" className={selectClass} value={form.project_id} onChange={(e) => setForm({ ...form, project_id: e.target.value })}>
                  <option value="">— choose —</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.project_code} {p.project_name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="ra_from">From</Label>
                <Input id="ra_from" type="date" value={form.valid_from} onChange={(e) => setForm({ ...form, valid_from: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ra_to">To (optional)</Label>
                <Input id="ra_to" type="date" value={form.valid_to} onChange={(e) => setForm({ ...form, valid_to: e.target.value })} />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ra_reason">Reason</Label>
              <Input id="ra_reason" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="For example: QS for the tender stage" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => void save()} disabled={saving}>
              {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              Assign
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
