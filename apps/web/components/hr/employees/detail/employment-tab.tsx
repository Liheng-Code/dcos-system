"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { TabsContent } from "@/components/ui/tabs";
import { Loader2, Save, CheckCircle2 } from "lucide-react";
import { Field, NativeSelect } from "./fields";
import { labelize, fmtDate } from "./format";
import type { LoadedEmployeeDetail } from "./use-employee-detail";

export function EmploymentTab({ c }: { c: LoadedEmployeeDetail }) {
  const { id, saving, isArchived, allProfiles, departments, positions, profileForm, setProfileForm, setShowConfirmDialog, saveEmployment, isHrStaff, isHrManager } = c;
  // Active departments, plus the employee's current one if it has since been made inactive.
  const departmentOptions = departments.filter((d) => d.is_active || d.id === profileForm.department_id);
  // A name typed earlier that matches no department: shown so it is not silently lost.
  const unlinkedDepartment = profileForm.department_id ? null : profileForm.department;

  // Job titles come from the positions of the chosen department (Organization Setup).
  const positionOptions = positions.filter(
    (p) => p.department_id === profileForm.department_id && (p.is_active || p.id === profileForm.position_id),
  );
  const unlinkedTitle = profileForm.position_id ? null : profileForm.job_title;

  function selectPosition(positionId: string) {
    const title = positions.find((p) => p.id === positionId)?.position_name ?? null;
    setProfileForm((p) => ({ ...p, position_id: positionId || null, job_title: title }));
  }

  function selectDepartment(departmentId: string) {
    const name = departments.find((d) => d.id === departmentId)?.department_name ?? null;
    setProfileForm((p) => ({
      ...p,
      department_id: departmentId || null,
      department: name,
      // A position belongs to one department, so a new department needs a new position.
      ...(departmentId !== (p.department_id ?? "") ? { position_id: null, job_title: null } : {}),
    }));
  }

  return (
    <TabsContent value="employment" className="mt-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">Employment information</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="md:col-span-2">
            <Field label="Employee ID (HR assigned)">
              <Input value={profileForm.employee_id ?? ""} disabled placeholder="Generated after join date is saved" />
            </Field>
          </div>
          <Field label="Department">
            <NativeSelect
              value={profileForm.department_id ?? ""}
              onChange={selectDepartment}
              placeholder={unlinkedDepartment ? `${unlinkedDepartment} (not linked)` : "Select department"}
            >
              {departmentOptions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.department_name}{d.is_active ? "" : " (inactive)"}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Job title / position">
            <NativeSelect
              value={profileForm.position_id ?? ""}
              onChange={selectPosition}
              disabled={!profileForm.department_id}
              placeholder={
                unlinkedTitle ? `${unlinkedTitle} (not linked)` : profileForm.department_id ? "Select position" : "Select a department first"
              }
            >
              {positionOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.position_name}{p.is_active ? "" : " (inactive)"}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <div className="md:col-span-2">
            <Field label="Email">
              <Input type="email" value={profileForm.email ?? ""} onChange={(e) => setProfileForm((p) => ({ ...p, email: e.target.value }))} />
            </Field>
          </div>
          <fieldset disabled={!isHrManager} className="min-w-0">
          <Field label="Line manager">
            <NativeSelect value={profileForm.report_to ?? ""} onChange={(v) => setProfileForm((p) => ({ ...p, report_to: v }))} placeholder="—">
              {allProfiles.filter((p) => p.id !== id).map((p) => (
                <option key={p.id} value={p.id}>{p.full_name}</option>
              ))}
            </NativeSelect>
          </Field>
          </fieldset>
          <Field label="Employment type">
            <NativeSelect value={profileForm.employment_type ?? ""} onChange={(v) => setProfileForm((p) => ({ ...p, employment_type: v }))} placeholder="—">
              {["permanent", "contract", "temporary", "intern"].map((t) => (
                <option key={t} value={t}>{labelize(t)}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Grade">
            <NativeSelect value={profileForm.grade ?? ""} onChange={(v) => setProfileForm((p) => ({ ...p, grade: v }))} placeholder="—">
              {["L1", "L2", "L3", "L4", "L5", "L6"].map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Join date">
            <Input type="date" value={profileForm.join_date ?? ""} onChange={(e) => setProfileForm((p) => ({ ...p, join_date: e.target.value }))} />
          </Field>
          <Field label="Work location">
            <NativeSelect value={(profileForm as Record<string, unknown>).work_location as string ?? ""} onChange={(v) => setProfileForm((p) => ({ ...p, work_location: v }))} placeholder="—">
              {["office", "site", "hybrid"].map((l) => <option key={l} value={l}>{labelize(l)}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Company">
            <Input value={profileForm.company ?? ""} onChange={(e) => setProfileForm((p) => ({ ...p, company: e.target.value }))} />
          </Field>
          <Field label="Division">
            <Input value={profileForm.division ?? ""} onChange={(e) => setProfileForm((p) => ({ ...p, division: e.target.value }))} />
          </Field>
          <Field label="Section">
            <Input value={profileForm.section ?? ""} onChange={(e) => setProfileForm((p) => ({ ...p, section: e.target.value }))} />
          </Field>
          <Field label="Cost center">
            <Input value={profileForm.cost_center ?? ""} onChange={(e) => setProfileForm((p) => ({ ...p, cost_center: e.target.value }))} />
          </Field>
          <Field label="Employment category">
            <NativeSelect value={profileForm.employment_category ?? ""} onChange={(v) => setProfileForm((p) => ({ ...p, employment_category: v }))} placeholder="Select category">
              {["executive", "management", "professional", "technical", "administration", "site_staff", "labor", "intern"].map((c) => <option key={c} value={c}>{labelize(c)}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Labor category">
            <Input value={profileForm.labor_category ?? ""} onChange={(e) => setProfileForm((p) => ({ ...p, labor_category: e.target.value }))} />
          </Field>
          <Field label="Contract start date">
            <Input type="date" value={profileForm.contract_start_date ?? ""} onChange={(e) => setProfileForm((p) => ({ ...p, contract_start_date: e.target.value }))} />
          </Field>
          <Field label="Contract end date">
            <Input type="date" value={profileForm.contract_end_date ?? ""} onChange={(e) => setProfileForm((p) => ({ ...p, contract_end_date: e.target.value }))} />
          </Field>
          <Field label="Seniority start date">
            <Input type="date" value={profileForm.seniority_start_date ?? ""} onChange={(e) => setProfileForm((p) => ({ ...p, seniority_start_date: e.target.value }))} />
          </Field>
          <Field label="Probation status">
            <NativeSelect value={profileForm.probation_status ?? "not_applicable"} onChange={(v) => setProfileForm((p) => ({ ...p, probation_status: v }))}>
              {["not_applicable", "active", "completed", "extended", "failed"].map((s) => <option key={s} value={s}>{labelize(s)}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Probation end date">
            <Input type="date" value={profileForm.probation_end_date ?? ""} onChange={(e) => setProfileForm((p) => ({ ...p, probation_end_date: e.target.value }))} />
          </Field>
          {profileForm.probation_status === "active" && (
            <div className="md:col-span-2">
              <div className="rounded-lg border border-status-atrisk-line bg-status-atrisk-bg px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-status-atrisk-fg">Probation in progress</p>
                    <p className="text-xs text-status-atrisk-fg mt-0.5">
                      {profileForm.probation_end_date
                        ? `Probation ends ${fmtDate(profileForm.probation_end_date)}`
                        : "No probation end date set"}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setShowConfirmDialog(true)}
                    className="shrink-0 gap-1.5"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Confirm probation
                  </Button>
                </div>
              </div>
            </div>
          )}
          <fieldset disabled={!isHrManager} className="min-w-0">
          <Field label="Status">
            <NativeSelect value={profileForm.status ?? "active"} onChange={(v) => setProfileForm((p) => ({ ...p, status: v }))}>
              {["active", "inactive", "resigned", "terminated"].map((s) => <option key={s} value={s}>{labelize(s)}</option>)}
            </NativeSelect>
          </Field>
          </fieldset>
          {isHrStaff && (
          <div className="md:col-span-2 flex justify-end">
            <Button onClick={saveEmployment} disabled={saving || isArchived} className="gap-2">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save
            </Button>
          </div>
          )}
        </CardContent>
      </Card>
    </TabsContent>
  );
}
