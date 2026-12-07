"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2, Plus, Pencil, Trash2, Power, BriefcaseBusiness } from "lucide-react";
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
  AUTHORITY_LEVELS,
  AUTHORITY_LEVEL_LABELS,
  departmentTree,
  descendantIds,
  positionDeleteBlock,
  positionFormSchema,
  positionTree,
  type OrgPosition,
} from "@/lib/organization/org-structure";
import {
  deleteOrgPosition,
  insertOrgPosition,
  updateOrgPosition,
} from "@/lib/organization/org-structure-service";
import type { OrgData } from "./use-org-data";

// WP3: positions and their reporting lines. Reporting lines belong to positions, so they survive staff changes.

const EMPTY_FORM = {
  id: null as string | null,
  position_code: "",
  position_name: "",
  description: "",
  department_id: "",
  reports_to_position_id: "",
  authority_level: "",
  grade: "",
  is_active: true,
};

const selectClass =
  "w-full rounded-lg border border-input bg-transparent px-3 py-2 text-sm outline-hidden focus:border-ring";

export function PositionsTab({ data }: { data: OrgData }) {
  const { departments, positions, staffByPosition, reload } = data;
  const [showInactive, setShowInactive] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const deptById = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);
  const positionById = useMemo(() => new Map(positions.map((p) => [p.id, p])), [positions]);
  const rows = useMemo(
    () => positionTree(positions).filter((r) => showInactive || r.item.is_active),
    [positions, showInactive],
  );

  function usage(p: OrgPosition) {
    return {
      staff: staffByPosition.get(p.id) ?? 0,
      reports: positions.filter((x) => x.reports_to_position_id === p.id).length,
      heads: departments.filter((d) => d.head_position_id === p.id).length,
    };
  }

  function openCreate() {
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  }

  function openEdit(p: OrgPosition) {
    setForm({
      id: p.id,
      position_code: p.position_code,
      position_name: p.position_name,
      description: p.description ?? "",
      department_id: p.department_id,
      reports_to_position_id: p.reports_to_position_id ?? "",
      authority_level: p.authority_level ?? "",
      grade: p.grade ?? "",
      is_active: p.is_active,
    });
    setDialogOpen(true);
  }

  async function handleSave() {
    const parsed = positionFormSchema.safeParse(form);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Check the position");
      return;
    }
    setSaving(true);
    const { error } = form.id ? await updateOrgPosition(form.id, parsed.data) : await insertOrgPosition(parsed.data);
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(form.id ? "Position updated" : "Position created");
    setDialogOpen(false);
    await reload();
  }

  async function setActive(p: OrgPosition, active: boolean) {
    const { error } = await updateOrgPosition(p.id, { is_active: active });
    if (error) toast.error(error.message);
    else {
      toast.success(active ? `${p.position_name} is active again` : `${p.position_name} set inactive`);
      await reload();
    }
  }

  async function remove(p: OrgPosition) {
    const block = positionDeleteBlock(usage(p));
    if (block) {
      toast.error(`${p.position_name} cannot be deleted because ${block}. Set it inactive instead.`);
      return;
    }
    if (!window.confirm(`Delete ${p.position_name}? Nothing uses it.`)) return;
    const { error } = await deleteOrgPosition(p.id);
    if (error) toast.error(error.message);
    else {
      toast.success("Position deleted");
      await reload();
    }
  }

  const managerChoices = useMemo(() => {
    const blocked = form.id ? descendantIds(positions, (p) => p.reports_to_position_id, form.id) : new Set<string>();
    return positionTree(positions).filter((r) => !blocked.has(r.item.id) && r.item.is_active);
  }, [positions, form.id]);
  const departmentChoices = useMemo(() => departmentTree(departments).filter((r) => r.item.is_active), [departments]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <Checkbox checked={showInactive} onCheckedChange={(v) => setShowInactive(v === true)} />
          Show inactive ({positions.filter((p) => !p.is_active).length})
        </label>
        <Button onClick={openCreate} disabled={departments.length === 0}>
          <Plus className="mr-1.5 h-4 w-4" />
          New position
        </Button>
      </div>

      {rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border py-20 text-center">
          <BriefcaseBusiness className="h-8 w-8 text-muted-foreground" />
          <p className="text-sm font-medium">No positions yet</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50 text-left text-xs font-mono uppercase tracking-[0.09em]r text-muted-foreground">
                <th className="px-3 py-2.5 font-medium">Position</th>
                <th className="px-3 py-2.5 font-medium">Code</th>
                <th className="px-3 py-2.5 font-medium">Department</th>
                <th className="px-3 py-2.5 font-medium">Reports to</th>
                <th className="px-3 py-2.5 font-medium">Level</th>
                <th className="px-3 py-2.5 font-medium">Staff</th>
                <th className="px-3 py-2.5 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map(({ item: p, depth }) => (
                <tr key={p.id} className={cn("hover:bg-muted/30", !p.is_active && "opacity-60")}>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2" style={{ paddingLeft: depth * 16 }}>
                      {depth > 0 && <span className="text-muted-foreground">└</span>}
                      <span className="font-medium">{p.position_name}</span>
                      {!p.is_active && <Badge variant="outline">Inactive</Badge>}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-xs text-muted-foreground">{p.position_code}</td>
                  <td className="px-3 py-2.5 font-mono text-xs">{deptById.get(p.department_id)?.department_code ?? "—"}</td>
                  <td className="px-3 py-2.5 text-muted-foreground">
                    {p.reports_to_position_id ? positionById.get(p.reports_to_position_id)?.position_name ?? "—" : "—"}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-xs">{p.authority_level ?? "—"}</td>
                  <td className="px-3 py-2.5 text-muted-foreground">{staffByPosition.get(p.id) ?? 0}</td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                        aria-label={`Edit ${p.position_name}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setActive(p, !p.is_active)}
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                        aria-label={p.is_active ? `Set ${p.position_name} inactive` : `Reactivate ${p.position_name}`}
                        title={p.is_active ? "Set inactive" : "Reactivate"}
                      >
                        <Power className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(p)}
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                        aria-label={`Delete ${p.position_name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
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
            <DialogTitle>{form.id ? "Edit Position" : "New Position"}</DialogTitle>
            <DialogDescription>A position reports to another position, so reporting lines stay when people change.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="position_code">Code</Label>
                <Input
                  id="position_code"
                  value={form.position_code}
                  onChange={(e) => setForm({ ...form, position_code: e.target.value.toUpperCase() })}
                  placeholder="QS-SNR"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="position_name">Name</Label>
                <Input id="position_name" value={form.position_name} onChange={(e) => setForm({ ...form, position_name: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="department_id">Department</Label>
                <select id="department_id" value={form.department_id} onChange={(e) => setForm({ ...form, department_id: e.target.value })} className={selectClass}>
                  <option value="">— choose —</option>
                  {departmentChoices.map(({ item, depth }) => (
                    <option key={item.id} value={item.id}>
                      {"  ".repeat(depth)}
                      {item.department_code} {item.department_name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="reports_to_position_id">Reports to</Label>
                <select
                  id="reports_to_position_id"
                  value={form.reports_to_position_id}
                  onChange={(e) => setForm({ ...form, reports_to_position_id: e.target.value })}
                  className={selectClass}
                >
                  <option value="">— None (top) —</option>
                  {managerChoices.map(({ item, depth }) => (
                    <option key={item.id} value={item.id}>
                      {"  ".repeat(depth)}
                      {item.position_name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="authority_level">Authority level</Label>
                <select
                  id="authority_level"
                  value={form.authority_level}
                  onChange={(e) => setForm({ ...form, authority_level: e.target.value })}
                  className={selectClass}
                >
                  <option value="">— Not set —</option>
                  {AUTHORITY_LEVELS.map((l) => (
                    <option key={l} value={l}>{AUTHORITY_LEVEL_LABELS[l]}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="grade">Grade</Label>
                <Input id="grade" value={form.grade} onChange={(e) => setForm({ ...form, grade: e.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pos_description">Description</Label>
              <Input id="pos_description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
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
              {form.id ? "Save Changes" : "Create Position"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
