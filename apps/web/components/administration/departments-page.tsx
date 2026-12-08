"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2, Plus, Pencil, Trash2, Building2, Power } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog";
import {
  departmentDeleteBlock,
  departmentFormSchema,
  departmentTree,
  descendantIds,
  type OrgDepartment,
} from "@/lib/organization/org-structure";
import {
  deleteOrgDepartment,
  insertOrgDepartment,
  updateOrgDepartment,
} from "@/lib/organization/org-structure-service";
import type { OrgData } from "@/components/administration/organization/use-org-data";

// WP3: departments with company, M-codes, head position and active flag. A department in use is never deleted,
// only set inactive (enforced by the database; the screen offers the right action).

const EMPTY_FORM = {
  id: null as string | null,
  department_code: "",
  department_name: "",
  description: "",
  parent_id: "",
  department_head: "",
  head_position_id: "",
  mcodes: "",
  is_active: true,
};

const selectClass =
  "w-full rounded-lg border border-input bg-transparent px-3 py-2 text-sm outline-hidden focus:border-ring";

export function DepartmentsPage({ data }: { data: OrgData }) {
  const { departments, positions, people, staffByDepartment, reload } = data;
  const [showInactive, setShowInactive] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [deleteTarget, setDeleteTarget] = useState<OrgDepartment | null>(null);
  const [deleting, setDeleting] = useState(false);

  const positionById = useMemo(() => new Map(positions.map((p) => [p.id, p])), [positions]);
  const personById = useMemo(() => new Map(people.map((p) => [p.id, p.full_name ?? "—"])), [people]);
  const rows = useMemo(
    () => departmentTree(departments).filter((r) => showInactive || r.item.is_active),
    [departments, showInactive],
  );
  const inactiveCount = departments.filter((d) => !d.is_active).length;

  function usage(d: OrgDepartment) {
    return {
      staff: staffByDepartment.get(d.id) ?? 0,
      positions: positions.filter((p) => p.department_id === d.id).length,
      children: departments.filter((c) => c.parent_id === d.id).length,
    };
  }

  function openCreate() {
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  }

  function openEdit(d: OrgDepartment) {
    setForm({
      id: d.id,
      department_code: d.department_code,
      department_name: d.department_name,
      description: d.description ?? "",
      parent_id: d.parent_id ?? "",
      department_head: d.department_head ?? "",
      head_position_id: d.head_position_id ?? "",
      mcodes: d.mcodes.join(", "),
      is_active: d.is_active,
    });
    setDialogOpen(true);
  }

  async function handleSave() {
    const parsed = departmentFormSchema.safeParse(form);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Check the department");
      return;
    }
    setSaving(true);
    const { error } = form.id
      ? await updateOrgDepartment(form.id, parsed.data)
      : await insertOrgDepartment({ ...parsed.data, head_position_id: null });
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(form.id ? "Department updated" : "Department created");
    setDialogOpen(false);
    await reload();
  }

  async function setActive(d: OrgDepartment, active: boolean) {
    const { error } = await updateOrgDepartment(d.id, { is_active: active });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(active ? `${d.department_name} is active again` : `${d.department_name} set inactive`);
    setDeleteTarget(null);
    await reload();
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    const { error } = await deleteOrgDepartment(deleteTarget.id);
    setDeleting(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Department deleted");
    setDeleteTarget(null);
    await reload();
  }

  const parentChoices = useMemo(() => {
    const blocked = form.id ? descendantIds(departments, (d) => d.parent_id, form.id) : new Set<string>();
    return departmentTree(departments).filter((r) => !blocked.has(r.item.id) && r.item.is_active);
  }, [departments, form.id]);
  const headChoices = positions.filter((p) => p.department_id === form.id);
  const deleteBlock = deleteTarget ? departmentDeleteBlock(usage(deleteTarget)) : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <Checkbox checked={showInactive} onCheckedChange={(v) => setShowInactive(v === true)} />
          Show inactive ({inactiveCount})
        </label>
        <Button onClick={openCreate}>
          <Plus className="mr-1.5 h-4 w-4" />
          New department
        </Button>
      </div>

      {rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border py-20 text-center">
          <Building2 className="h-8 w-8 text-muted-foreground" />
          <p className="text-sm font-medium">No departments yet</p>
          <Button size="sm" onClick={openCreate}>
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            New department
          </Button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50 text-left text-xs font-mono uppercase tracking-[0.09em]r text-muted-foreground">
                <th className="px-3 py-2.5 font-medium">Code</th>
                <th className="px-3 py-2.5 font-medium">Department</th>
                <th className="px-3 py-2.5 font-medium">Modules</th>
                <th className="px-3 py-2.5 font-medium">Head position</th>
                <th className="px-3 py-2.5 font-medium">Head (person)</th>
                <th className="px-3 py-2.5 font-medium">Staff</th>
                <th className="px-3 py-2.5 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map(({ item: d, depth }) => (
                <tr key={d.id} className={cn("hover:bg-muted/30", !d.is_active && "opacity-60")}>
                  <td className="px-3 py-2.5 font-mono text-xs text-muted-foreground">{d.department_code}</td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2" style={{ paddingLeft: depth * 16 }}>
                      {depth > 0 && <span className="text-muted-foreground">└</span>}
                      <div>
                        <p className="font-medium text-foreground">
                          {d.department_name}
                          {!d.is_active && <Badge variant="outline" className="ml-2">Inactive</Badge>}
                        </p>
                        {d.description && <p className="text-xs text-muted-foreground line-clamp-1">{d.description}</p>}
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-xs">{d.mcodes.join(", ") || "—"}</td>
                  <td className="px-3 py-2.5 text-muted-foreground">
                    {d.head_position_id ? positionById.get(d.head_position_id)?.position_name ?? "—" : "—"}
                  </td>
                  <td className="px-3 py-2.5 text-muted-foreground">
                    {d.department_head ? personById.get(d.department_head) ?? "—" : "—"}
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={cn(
                        "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium",
                        (staffByDepartment.get(d.id) ?? 0) > 0
                          ? "border-status-complete-line bg-blueprint-50/10 text-text-link"
                          : "border-border bg-muted text-muted-foreground",
                      )}
                    >
                      {staffByDepartment.get(d.id) ?? 0}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(d)}
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                        aria-label={`Edit ${d.department_name}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {d.is_active ? (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(d)}
                          className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                          aria-label={`Remove ${d.department_name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setActive(d, true)}
                          className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                          aria-label={`Reactivate ${d.department_name}`}
                        >
                          <Power className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{form.id ? "Edit Department" : "New Department"}</DialogTitle>
            <DialogDescription>Codes are unique in the company and stored in capitals.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="department_code">Code</Label>
                <Input
                  id="department_code"
                  value={form.department_code}
                  onChange={(e) => setForm({ ...form, department_code: e.target.value.toUpperCase() })}
                  placeholder="QS"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="department_name">Name</Label>
                <Input
                  id="department_name"
                  value={form.department_name}
                  onChange={(e) => setForm({ ...form, department_name: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="description">Description</Label>
              <Input id="description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="parent_id">Reports to</Label>
                <select id="parent_id" value={form.parent_id} onChange={(e) => setForm({ ...form, parent_id: e.target.value })} className={selectClass}>
                  <option value="">— None (top) —</option>
                  {parentChoices.map(({ item, depth }) => (
                    <option key={item.id} value={item.id}>
                      {"  ".repeat(depth)}
                      {item.department_code} {item.department_name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="mcodes">Modules owned</Label>
                <Input id="mcodes" value={form.mcodes} onChange={(e) => setForm({ ...form, mcodes: e.target.value })} placeholder="M03, M04" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="head_position_id">Head position</Label>
                <select
                  id="head_position_id"
                  value={form.head_position_id}
                  onChange={(e) => setForm({ ...form, head_position_id: e.target.value })}
                  className={selectClass}
                  disabled={!form.id}
                >
                  <option value="">{form.id ? "— None —" : "Add positions after saving"}</option>
                  {headChoices.map((p) => (
                    <option key={p.id} value={p.id}>{p.position_name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="department_head">Head (person)</Label>
                <select
                  id="department_head"
                  value={form.department_head}
                  onChange={(e) => setForm({ ...form, department_head: e.target.value })}
                  className={selectClass}
                >
                  <option value="">— unassigned —</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>{p.full_name ?? p.id}</option>
                  ))}
                </select>
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v === true })} />
              Active
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              {form.id ? "Save Changes" : "Create Department"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove &ldquo;{deleteTarget?.department_name}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteBlock
                ? `This department cannot be deleted because ${deleteBlock}. Set it inactive instead: it stays in the records and drops out of the lists.`
                : "Nothing uses this department. You can delete it, or set it inactive to keep it in the records."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <Button variant="outline" onClick={() => deleteTarget && setActive(deleteTarget, false)} disabled={deleting}>
              Set inactive
            </Button>
            {!deleteBlock && (
              <AlertDialogAction
                className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
                onClick={handleDelete}
                disabled={deleting}
              >
                {deleting && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                Delete
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
