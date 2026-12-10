"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  Loader2,
  PlayCircle,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  ChevronRight,
  ChevronLeft,
  X,
  Lock,
  Send,
  ArrowRight,
  DollarSign,
  Users,
  Clock,
  XCircle,
} from "lucide-react";
import { format, getDaysInMonth, eachDayOfInterval, isWeekend } from "date-fns";
import { toast } from "sonner";
import { attendanceDeduction, summariseMonth, type AttendanceDeductionSetting, type AttendanceMonthSummary, type LeaveInfo, type MonthDayRow } from "@/lib/hr/payroll-attendance";
import Link from "next/link";
import { usePayrollAccess } from "@/components/hr/payroll/payroll-access-context";
import { canTransition, transitionOwner } from "@/lib/hr/payroll-access";
import {
  calculatePIT,
  calculateNSSF_EE,
  calculateNSSF_ER,
  calculateTOS_KHR,
  calculateNonResidentTOS,
  calculateNSSF,
  type TOSBracket,
  type DependentRelief,
  type NSSFRuleSimple,
} from "@/components/hr/payroll/pit-calculator";
import { deletePayrollEntryLinesByEntryId, getPayrollSettingWithKeyWorkingTime, getTosExchangeRateByPeriodYearAndPeriodMonth, insertPayrollAuditLog, insertPayrollEntryLines, listEmployeePayrollProfilesOrderedByEffectiveDate, listEmployeeSalaryStructuresWithEffectiveTo, listEmployeeTaxProfiles, listNssfRulesWithStatusActive, listPayrollComponentTypeCodes, listPayrollPeriods, listProfiles, listActiveOvertimeRates, listAttendanceDailyByDateRange, getPayrollSettingByKey, listTosBracketsWithStatusActive, listTosDependentReliefWithStatusActive, updatePayrollPeriodById, upsertPayrollEntry } from "@/lib/hr/hr-queries";

// ─── Types ───────────────────────────────────────────────────────────────────

interface Period {
  id: string;
  label: string;
  status: string;
  period_year: number;
  period_month: number;
  start_date: string;
  end_date: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  verified_by: string | null;
  verified_at: string | null;
  director_approved_by: string | null;
  director_approved_at: string | null;
  locked_by: string | null;
  locked_at: string | null;
  rejection_comment: string | null;
}

interface WorkingTimeSettings {
  days_per_month?: number;
  hours_per_day?: number;
}

interface PreviewRow {
  employee_id: string;
  full_name: string;
  department: string;
  basic: number;
  otEarnings: number;
  otHours: number;
  totalEarnings: number;
  nssfEE: number;
  nssfER: number;
  tos: number;
  taxReliefKHR: number;
  taxableIncome: number;
  exchangeRate: number;
  otherDeductions: number;
  totalDeductions: number;
  netSalary: number;
  workingDays: number;
  presentDays: number;
  leaveDays: number;
  unpaidLeaveDays: number;
  absentDays: number;
  attendanceDeductionDays: number;
  attendanceDeduction: number;
  taxResidency: string;
  validationIssues: ValidationIssue[];
  lines: { component_type_id: string; amount: number; note: string }[];
  // Detail breakdown
  earningsBreakdown: { label: string; amount: number }[];
  deductionsBreakdown: { label: string; amount: number }[];
  attendanceSummary: { working: number; present: number; leave: number; ot: number };
}

interface ValidationIssue {
  severity: "critical" | "warning";
  message: string;
  field: string;
}

// ─── Workflow steps ────────────────────────────────────────────────────────

const WORKFLOW_STEPS = [
  { key: "open",               label: "Open",              shortLabel: "Open" },
  { key: "calculated",         label: "Calculated",        shortLabel: "Calc'd" },
  { key: "hr_reviewed",        label: "HR reviewed",       shortLabel: "HR Rev" },
  { key: "finance_verified",   label: "Finance verified",  shortLabel: "Finance" },
  { key: "director_approved",  label: "Dir. approved",     shortLabel: "Dir." },
  { key: "locked",             label: "Locked",            shortLabel: "Locked" },
  { key: "exported",           label: "Exported",          shortLabel: "Exp'd" },
  { key: "paid",               label: "Paid",              shortLabel: "Paid" },
];

const STATUS_ORDER = WORKFLOW_STEPS.map((s) => s.key);

function getStepIndex(status: string) {
  const idx = STATUS_ORDER.indexOf(status);
  return idx === -1 ? 0 : idx;
}

// ─── Guided-stepper groups (4 macro steps built from the 8 detailed statuses) ─

const STEP_GROUPS = [
  { key: "calculate",   label: "Calculate",       statuses: ["open", "draft"] },
  { key: "review",      label: "Review & submit", statuses: ["calculated", "hr_reviewed", "finance_verified"] },
  { key: "lock_export", label: "Lock & export",   statuses: ["director_approved", "locked"] },
  { key: "mark_paid",   label: "Mark paid",       statuses: ["exported", "paid"] },
] as const;

type StepGroupKey = typeof STEP_GROUPS[number]["key"];

function getGroupIndex(status: string): number {
  const idx = STEP_GROUPS.findIndex((g) => (g.statuses as readonly string[]).includes(status));
  return idx === -1 ? 0 : idx;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function fmt(n: number) {
  return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const STATUS_COLORS: Record<string, string> = {
  open: "bg-status-ontrack-bg text-status-ontrack-fg",
  draft: "bg-status-draft-bg text-status-draft-fg",
  calculated: "bg-status-complete-bg text-status-complete-fg",
  hr_reviewed: "bg-status-complete-bg text-status-complete-fg",
  finance_verified: "bg-status-complete-bg text-status-complete-fg",
  director_approved: "bg-status-complete-bg text-status-complete-fg",
  locked: "bg-status-live-bg text-status-live-fg",
  exported: "bg-status-complete-bg text-status-complete-fg",
  paid: "bg-status-complete-bg text-status-complete-fg",
  processing: "bg-status-live-bg text-status-live-fg",
  approved: "bg-status-complete-bg text-status-complete-fg",
};

// ─── Workflow status bar ───────────────────────────────────────────────────────

function WorkflowBar({ status }: { status: string }) {
  const currentIdx = getStepIndex(status);
  return (
    <div className="flex items-center gap-0 overflow-x-auto pb-1">
      {WORKFLOW_STEPS.map((step, idx) => {
        const done = idx < currentIdx;
        const current = idx === currentIdx;
        return (
          <div key={step.key} className="flex items-center">
            <div className={cn(
              "flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors",
              done && "bg-status-ontrack-bg text-status-ontrack-fg",
              current && "bg-primary text-primary-foreground shadow-ds-1",
              !done && !current && "bg-muted/50 text-muted-foreground",
            )}>
              {done ? <CheckCircle2 className="h-3 w-3" /> : null}
              <span className="hidden md:inline">{step.label}</span>
              <span className="md:hidden">{step.shortLabel}</span>
            </div>
            {idx < WORKFLOW_STEPS.length - 1 && (
              <ChevronRight className="h-3 w-3 text-muted-foreground mx-0.5 shrink-0" />
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─── Guided step indicator (4-group overview above the detailed WorkflowBar) ──

function StepIndicator({ status }: { status: string }) {
  const currentIdx = getGroupIndex(status);
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {STEP_GROUPS.map((step, idx) => {
        const done = idx < currentIdx;
        const current = idx === currentIdx;
        return (
          <div key={step.key} className="flex items-center gap-1.5">
            <div className={cn(
              "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap",
              done && "bg-status-ontrack-dot text-white",
              current && "bg-primary text-primary-foreground",
              !done && !current && "bg-muted text-muted-foreground",
            )}>
              <span className={cn(
                "flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold",
                (done || current) ? "bg-white/25" : "bg-background",
              )}>
                {done ? <CheckCircle2 className="h-3 w-3" /> : idx + 1}
              </span>
              {step.label}
            </div>
            {idx < STEP_GROUPS.length - 1 && (
              <div className={cn("h-px w-4 shrink-0", done ? "bg-status-ontrack-dot" : "bg-border")} />
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─── Validation panel ─────────────────────────────────────────────────────────

function ValidationPanel({ issues }: { issues: ValidationIssue[] }) {
  if (issues.length === 0) return null;
  const criticals = issues.filter((i) => i.severity === "critical");
  const warnings = issues.filter((i) => i.severity === "warning");
  return (
    <Card className={cn("border", criticals.length > 0 ? "border-status-blocked-line bg-status-blocked-bg/30" : "border-status-atrisk-line bg-status-atrisk-bg/30")}>
      <CardHeader className="pb-2">
        <CardTitle className={cn("text-sm font-semibold flex items-center gap-2", criticals.length > 0 ? "text-status-blocked-fg" : "text-status-atrisk-fg")}>
          {criticals.length > 0 ? <AlertCircle className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
          Payroll Validation — {criticals.length > 0 ? `${criticals.length} critical issue${criticals.length > 1 ? "s" : ""}` : `${warnings.length} warning${warnings.length > 1 ? "s" : ""}`}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-1.5">
        {criticals.map((issue, i) => (
          <div key={i} className="flex items-start gap-2 text-sm text-status-blocked-fg">
            <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            <span>{issue.message}</span>
          </div>
        ))}
        {warnings.map((issue, i) => (
          <div key={i} className="flex items-start gap-2 text-sm text-status-atrisk-fg">
            <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            <span>{issue.message}</span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

// ─── Guided-step panels (module scope — only the current step's controls render) ─

interface CalculatePanelProps {
  calculating: boolean;
  canCalculate: boolean;
  onCalculate: () => void;
  hasPreview: boolean;
  saving: boolean;
  onSave: () => void;
}

function CalculatePanel({ calculating, canCalculate, onCalculate, hasPreview, saving, onSave }: CalculatePanelProps) {
  return (
    <Card>
      <CardContent className="pt-5 pb-5">
        <div className="flex items-center gap-2 flex-wrap">
          <Button onClick={onCalculate} disabled={calculating || !canCalculate} variant="outline" className="gap-2">
            {calculating ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlayCircle className="h-4 w-4" />}
            {calculating ? "Calculating…" : "Calculate All"}
          </Button>
          {hasPreview && (
            <Button onClick={onSave} disabled={saving} variant="outline" className="gap-2">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              {saving ? "Saving…" : "Confirm & Save"}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

const REVIEW_STAGE_MAP: Record<string, { label: string; toStatus: string; action: string }> = {
  calculated:       { label: "Submit for HR review", toStatus: "hr_reviewed",       action: "submitted_for_hr_review" },
  hr_reviewed:      { label: "Submit to finance",    toStatus: "finance_verified",  action: "submitted_to_finance" },
  finance_verified: { label: "Submit to director",   toStatus: "director_approved", action: "submitted_to_director" },
};

interface ReviewPanelProps {
  periodStatus: string;
  rejectionComment: string | null;
  transitioning: boolean;
  criticalCount: number;
  showRejectForm: boolean;
  rejectComment: string;
  onRejectCommentChange: (v: string) => void;
  onAdvance: (toStatus: string, action: string) => void;
  onOpenReject: () => void;
  onCancelReject: () => void;
  onConfirmReject: () => void;
}

function ReviewPanel({
  periodStatus, rejectionComment, transitioning, criticalCount,
  showRejectForm, rejectComment, onRejectCommentChange,
  onAdvance, onOpenReject, onCancelReject, onConfirmReject,
}: ReviewPanelProps) {
  const access = usePayrollAccess();
  const stage = REVIEW_STAGE_MAP[periodStatus];
  if (!stage) return null;
  const mayAdvance = canTransition(access, periodStatus, stage.toStatus);
  const mayReject = periodStatus !== "calculated" && canTransition(access, periodStatus, "calculated");

  return (
    <Card>
      <CardContent className="pt-5 pb-5 space-y-4">
        {periodStatus === "calculated" && rejectionComment && (
          <div className="flex items-start gap-2 rounded-lg border border-status-blocked-line bg-status-blocked-bg px-4 py-3 text-sm text-status-blocked-fg">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold">Payroll was rejected and returned for correction</p>
              <p className="mt-0.5">{rejectionComment}</p>
            </div>
          </div>
        )}

        {showRejectForm ? (
          <div className="space-y-2 rounded-lg border border-status-blocked-line bg-status-blocked-bg/50 p-3">
            <p className="text-sm font-medium text-status-blocked-fg">Reason for rejection</p>
            <textarea
              className="w-full rounded-md border border-status-blocked-line bg-surface-card px-3 py-2 text-sm resize-none"
              rows={3}
              value={rejectComment}
              onChange={(e) => onRejectCommentChange(e.target.value)}
              placeholder="Required — explain why this payroll is being sent back"
              autoFocus
            />
            <div className="flex gap-2">
              <Button variant="destructive"
                size="sm"
                onClick={onConfirmReject}
                disabled={transitioning || !rejectComment.trim()}
                className="gap-2"
              >
                {transitioning ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
                Confirm Rejection
              </Button>
              <Button size="sm" variant="outline" onClick={onCancelReject} disabled={transitioning}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 flex-wrap">
            {!mayAdvance && (
              <p className="text-sm text-muted-foreground">Waiting for the {transitionOwner(periodStatus, stage.toStatus)}</p>
            )}
            {mayAdvance && <Button
              onClick={() => onAdvance(stage.toStatus, stage.action)}
              disabled={transitioning || (periodStatus === "calculated" && criticalCount > 0)}
              className="gap-2"
            >
              {transitioning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {stage.label}
              {periodStatus === "calculated" && criticalCount > 0 && (
                <Badge className="bg-status-blocked-dot text-white ml-1">{criticalCount} issues</Badge>
              )}
            </Button>}
            {mayReject && <Button
              variant="outline"
              onClick={onOpenReject}
              disabled={transitioning}
              className="gap-2 text-status-blocked-fg border-status-blocked-line hover:bg-status-blocked-bg"
            >
              <XCircle className="h-4 w-4" />
              Reject
            </Button>}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

interface LockExportPanelProps {
  periodStatus: string;
  transitioning: boolean;
  onAdvance: (toStatus: string, action: string) => void;
}

function LockExportPanel({ periodStatus, transitioning, onAdvance }: LockExportPanelProps) {
  const access = usePayrollAccess();
  const toStatus = periodStatus === "locked" ? "exported" : "locked";
  if (!canTransition(access, periodStatus, toStatus)) {
    return <p className="text-sm text-muted-foreground">Waiting for the {transitionOwner(periodStatus, toStatus)}</p>;
  }
  return (
    <Card>
      <CardContent className="pt-5 pb-5">
        <div className="flex items-center gap-2 flex-wrap">
          {periodStatus === "director_approved" && (
            <Button onClick={() => onAdvance("locked", "payroll_locked")} disabled={transitioning} className="gap-2">
              {transitioning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
              Lock Payroll
            </Button>
          )}
          {periodStatus === "locked" && (
            <Button onClick={() => onAdvance("exported", "payroll_exported")} disabled={transitioning} className="gap-2">
              {transitioning ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
              Export to Finance
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

interface MarkPaidPanelProps {
  periodStatus: string;
  transitioning: boolean;
  onAdvance: (toStatus: string, action: string) => void;
}

function MarkPaidPanel({ periodStatus, transitioning, onAdvance }: MarkPaidPanelProps) {
  const access = usePayrollAccess();
  if (periodStatus !== "exported") return null;
  if (!canTransition(access, "exported", "paid")) {
    return <p className="text-sm text-muted-foreground">Waiting for the {transitionOwner("exported", "paid")}</p>;
  }
  return (
    <Card>
      <CardContent className="pt-5 pb-5">
        <Button onClick={() => onAdvance("paid", "payroll_marked_paid")} disabled={transitioning} className="gap-2">
          {transitioning ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
          Mark as Paid
        </Button>
      </CardContent>
    </Card>
  );
}

// ─── Employee detail drawer ───────────────────────────────────────────────────

function EmployeeDrawer({ row, onClose }: { row: PreviewRow; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button type="button" className="absolute inset-0 bg-black/30" onClick={onClose} aria-label="Close" />
      <aside className="relative flex h-full w-full max-w-md flex-col overflow-y-auto bg-background border-l border-border shadow-ds-3">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-background px-5 py-4">
          <div>
            <h3 className="font-semibold">{row.full_name}</h3>
            <p className="text-xs text-muted-foreground capitalize">{row.department}</p>
          </div>
          <button onClick={onClose} className="rounded-md p-2 text-muted-foreground hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Net summary */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: "Gross", value: fmt(row.totalEarnings), color: "text-foreground" },
              { label: "Deductions", value: fmt(row.totalDeductions), color: "text-status-blocked-fg" },
              { label: "Net pay", value: fmt(row.netSalary), color: "text-status-ontrack-fg" },
            ].map((kpi) => (
              <div key={kpi.label} className="rounded-lg border border-border p-3 text-center">
                <p className="text-[10px] text-muted-foreground">{kpi.label}</p>
                <p className={cn("text-sm font-bold tabular-nums", kpi.color)}>{kpi.value}</p>
              </div>
            ))}
          </div>

          {/* Attendance */}
          <section className="rounded-lg border border-border p-3">
            <h4 className="text-xs font-medium text-muted-foreground font-mono uppercase tracking-[0.09em] flex items-center gap-1 mb-2">
              <Users className="h-3 w-3" /> Attendance
            </h4>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div><p className="text-muted-foreground">Working days</p><p className="font-semibold">{row.attendanceSummary.working}</p></div>
              <div><p className="text-muted-foreground">Present</p><p className="font-semibold">{row.attendanceSummary.present}</p></div>
              <div><p className="text-muted-foreground">Leave days</p><p className="font-semibold">{row.attendanceSummary.leave}</p></div>
            </div>
            {row.attendanceSummary.ot > 0 && (
              <div className="mt-2 text-xs">
                <p className="text-muted-foreground">OT hours</p>
                <p className="font-semibold">{row.attendanceSummary.ot.toFixed(1)} hrs</p>
              </div>
            )}
          </section>

          {/* Earnings */}
          <section className="rounded-lg border border-border p-3">
            <h4 className="text-xs font-medium text-muted-foreground font-mono uppercase tracking-[0.09em] flex items-center gap-1 mb-2">
              <DollarSign className="h-3 w-3" /> Earnings
            </h4>
            <div className="space-y-1">
              {row.earningsBreakdown.map((e, i) => (
                <div key={i} className="flex justify-between text-xs">
                  <span className="text-muted-foreground">{e.label}</span>
                  <span className="tabular-nums font-medium">{fmt(e.amount)}</span>
                </div>
              ))}
              <div className="flex justify-between text-xs font-bold border-t border-border pt-1 mt-1">
                <span>Gross total</span>
                <span className="tabular-nums">{fmt(row.totalEarnings)}</span>
              </div>
            </div>
          </section>

          {/* TOS Calculation */}
          <section className="rounded-lg border border-border p-3">
            <h4 className="text-xs font-medium text-muted-foreground font-mono uppercase tracking-[0.09em] mb-2">Tax on Salary (TOS)</h4>
            <div className="space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Residency</span>
                <span className="capitalize font-medium">{row.taxResidency === "non_resident" ? "Non-Resident (flat 20%)" : "Resident"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Gross income</span>
                <span className="tabular-nums">{fmt(row.totalEarnings)}</span>
              </div>
              {row.taxReliefKHR > 0 && (
                <div className="flex justify-between text-status-ontrack-fg">
                  <span>Dependent relief</span>
                  <span className="tabular-nums">-{row.taxReliefKHR.toLocaleString()} KHR</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-muted-foreground">Taxable income</span>
                <span className="tabular-nums">{fmt(row.taxableIncome)}</span>
              </div>
              <div className="flex justify-between font-bold border-t border-border pt-1">
                <span>TOS</span>
                <span className="tabular-nums text-status-blocked-fg">-{fmt(row.tos)}</span>
              </div>
            </div>
          </section>

          {/* NSSF */}
          <section className="rounded-lg border border-border p-3">
            <h4 className="text-xs font-medium text-muted-foreground font-mono uppercase tracking-[0.09em] mb-2">NSSF</h4>
            <div className="space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Employee contribution</span>
                <span className="tabular-nums text-status-blocked-fg">-{fmt(row.nssfEE)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Employer contribution</span>
                <span className="tabular-nums text-status-atrisk-fg">{fmt(row.nssfER)}</span>
              </div>
            </div>
          </section>

          {/* Deductions */}
          <section className="rounded-lg border border-border p-3">
            <h4 className="text-xs font-medium text-muted-foreground font-mono uppercase tracking-[0.09em] mb-2">All deductions</h4>
            <div className="space-y-1">
              {row.deductionsBreakdown.map((d, i) => (
                <div key={i} className="flex justify-between text-xs">
                  <span className="text-muted-foreground">{d.label}</span>
                  <span className="tabular-nums text-status-blocked-fg">-{fmt(d.amount)}</span>
                </div>
              ))}
              <div className="flex justify-between text-xs font-bold border-t border-border pt-1">
                <span>Total deductions</span>
                <span className="tabular-nums text-status-blocked-fg">-{fmt(row.totalDeductions)}</span>
              </div>
            </div>
          </section>

          {/* Net */}
          <div className="rounded-lg bg-status-ontrack-bg border border-status-ontrack-line p-3 flex items-center justify-between">
            <span className="text-sm font-semibold text-status-ontrack-fg">Net salary</span>
            <span className="text-lg font-bold text-status-ontrack-fg tabular-nums">{fmt(row.netSalary)}</span>
          </div>

          {/* Validation issues for this employee */}
          {row.validationIssues.length > 0 && (
            <section className="rounded-lg border border-status-atrisk-line bg-status-atrisk-bg/40 p-3">
              <h4 className="text-xs font-semibold text-status-atrisk-fg mb-2 flex items-center gap-1">
                <AlertTriangle className="h-3 w-3" /> Issues ({row.validationIssues.length})
              </h4>
              <div className="space-y-1">
                {row.validationIssues.map((issue, i) => (
                  <p key={i} className={cn("text-xs", issue.severity === "critical" ? "text-status-blocked-fg" : "text-status-atrisk-fg")}>
                    {issue.severity === "critical" ? "⚠ " : "• "}{issue.message}
                  </p>
                ))}
              </div>
            </section>
          )}
        </div>
      </aside>
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

function RunPayrollInner() {
  const access = usePayrollAccess();
  const searchParams = useSearchParams();
  const preselectedPeriodId = searchParams.get("period");

  const [periods, setPeriods] = useState<Period[]>([]);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>("");
  const [selectedPeriod, setSelectedPeriod] = useState<Period | null>(null);
  const [loadingPeriods, setLoadingPeriods] = useState(true);
  const [calculating, setCalculating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const [preview, setPreview] = useState<PreviewRow[]>([]);
  const [componentTypeMap, setComponentTypeMap] = useState<Record<string, { id: string; code: string; category: string; is_system: boolean }>>({});
  const [selectedEmployee, setSelectedEmployee] = useState<PreviewRow | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string>("");
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [rejectComment, setRejectComment] = useState("");

  // DB-driven tax/NSSF rules
  const [tosBrackets, setTosBrackets] = useState<TOSBracket[]>([]);
  const [tosRelief, setTosRelief] = useState<{ spouse: number; child: number }>({ spouse: 150000, child: 150000 });
  const [exchangeRate, setExchangeRate] = useState<number>(4000);
  const [nssfRules, setNssfRules] = useState<NSSFRuleSimple[]>([]);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => { if (data.user) setCurrentUserId(data.user.id); });

    const today = new Date();
    const yr = today.getFullYear();
    const mo = today.getMonth() + 1;

    Promise.all([
      listPayrollPeriods("*"),
      listPayrollComponentTypeCodes(),
      // Fetch active TOS brackets
      listTosBracketsWithStatusActive(),
      // Fetch active dependent relief
      listTosDependentReliefWithStatusActive(),
      // Fetch exchange rate for current/most-recent period
      getTosExchangeRateByPeriodYearAndPeriodMonth(yr, mo, "rate_khr_per_usd"),
      // Fetch active NSSF rules
      listNssfRulesWithStatusActive(),
    ]).then(([pRes, ctRes, tosRes, reliefRes, erRes, nssfRes]) => {
      const ps = (pRes.data ?? []) as Period[];
      setPeriods(ps);

      const map: Record<string, { id: string; code: string; category: string; is_system: boolean }> = {};
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      for (const ct of (ctRes.data ?? []) as any[]) map[ct.code] = ct;
      setComponentTypeMap(map);

      // Set TOS brackets
      if (tosRes.data && tosRes.data.length > 0) {
        setTosBrackets(tosRes.data as TOSBracket[]);
      }
      // Set relief amounts
      if (reliefRes.data) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const spouseRow = (reliefRes.data as any[]).find((r) => r.relief_type === "spouse");
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const childRow = (reliefRes.data as any[]).find((r) => r.relief_type === "child");
        setTosRelief({ spouse: spouseRow?.amount_khr ?? 150000, child: childRow?.amount_khr ?? 150000 });
      }
      // Set exchange rate
      if (erRes.data) setExchangeRate(Number(erRes.data.rate_khr_per_usd));
      // Set NSSF rules
      if (nssfRes.data) setNssfRules(nssfRes.data as NSSFRuleSimple[]);

      const pid = preselectedPeriodId ?? (ps[0]?.id ?? "");
      setSelectedPeriodId(pid);
      setSelectedPeriod(ps.find((p) => p.id === pid) ?? ps[0] ?? null);
      setLoadingPeriods(false);
    });
  }, [preselectedPeriodId]);

  function onPeriodChange(id: string) {
    setSelectedPeriodId(id);
    setSelectedPeriod(periods.find((p) => p.id === id) ?? null);
    setPreview([]);
    setShowRejectForm(false);
    setRejectComment("");
  }

  // ── Calculate payroll ──────────────────────────────────────────────────────

  async function calculate() {
    if (!selectedPeriod) return;
    setCalculating(true);
    setPreview([]);

    const supabase = createClient();
    const year = selectedPeriod.period_year;
    const month = selectedPeriod.period_month;

    // Update exchange rate for this period if available in DB
    const erRes = await getTosExchangeRateByPeriodYearAndPeriodMonth(year, month, "rate_khr_per_usd");
    const periodExchangeRate = erRes.data ? Number(erRes.data.rate_khr_per_usd) : exchangeRate;

    const daysInMonth = getDaysInMonth(new Date(year, month - 1));
    const allDays = eachDayOfInterval({ start: new Date(year, month - 1, 1), end: new Date(year, month - 1, daysInMonth) });
    const totalWorkingDays = allDays.filter((d) => !isWeekend(d)).length;
    const monthStart = format(new Date(year, month - 1, 1), "yyyy-MM-dd");
    const monthEnd   = format(new Date(year, month - 1, daysInMonth), "yyyy-MM-dd");

    // Bring the month's daily attendance up to date (logs, leave, holidays, approved OT) before reading it.
    const refresh = await fetch("/api/hr/attendance-daily", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ from: monthStart, to: monthEnd }),
    }).catch(() => null);
    if (!refresh?.ok) toast.warning("Could not refresh daily attendance; using what is already stored.");

    const [empRes, structRes, dailyRes, dedSettingRes, otRatesRes, taxProfileRes, payrollProfileRes, settingsRes] = await Promise.all([
      listProfiles("id, full_name, department, job_title"),
      listEmployeeSalaryStructuresWithEffectiveTo("employee_id, component_type_id, amount, payroll_component_types(code, category, is_taxable, is_system)"),
      // One source for days worked, leave, absence and matched OT: the daily attendance table
      listAttendanceDailyByDateRange(monthStart, monthEnd),
      // HR switch for deducting unpaid leave / absence (off by default)
      getPayrollSettingByKey("attendance_deduction"),
      // OT multipliers are HR-configured (OT Management > Rates), never hard-coded
      listActiveOvertimeRates(),
      // Fetch tax profiles for all employees
      listEmployeeTaxProfiles("employee_id, tax_residency, marital_status, spouse_dependent, num_children"),
      // Fetch payroll profiles for currency awareness
      listEmployeePayrollProfilesOrderedByEffectiveDate(),
      // Fetch configured working days/hours per month (falls back to 26 days / 8 hours)
      getPayrollSettingWithKeyWorkingTime(),
    ]);

    const workingTime = (settingsRes.data?.value ?? {}) as WorkingTimeSettings;
    const workingDaysInMonth = workingTime.days_per_month ?? 26;
    const hoursPerDay = workingTime.hours_per_day ?? 8;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const employees = (empRes.data || []) as any[];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const structures = (structRes.data || []) as any[];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const taxProfiles = (taxProfileRes.data || []) as any[];

    // Build lookup maps
    const structByEmp: Record<string, typeof structures> = {};
    for (const s of structures) {
      if (!structByEmp[s.employee_id]) structByEmp[s.employee_id] = [];
      structByEmp[s.employee_id].push(s);
    }
    // Latest active multiplier per OT type that is effective by month end
    const otMultiplier: Record<string, number> = {};
    const otComponent: Record<string, string | null> = {};
    for (const r of (otRatesRes.data || []) as { ot_type: string; multiplier: number | string; effective_date: string; payroll_component_code: string | null }[]) {
      if (r.effective_date <= monthEnd && otMultiplier[r.ot_type] === undefined) { otMultiplier[r.ot_type] = Number(r.multiplier); otComponent[r.ot_type] = r.payroll_component_code; }
    }
    // Month summary per employee from the daily attendance rows
    type DailyDbRow = {
      employee_id: string; status: string; ot_hours_actual: number | string; is_holiday: boolean; is_rest_day: boolean;
      needs_review: boolean; review_resolved_at: string | null; leave_request_id: string | null;
      ot: { ot_type: string } | null;
      leave: { is_half_day: boolean | null; leave_types: { is_paid: boolean | null } | null } | null;
    };
    const dailyByEmp = new Map<string, MonthDayRow[]>();
    const leaveById = new Map<string, LeaveInfo>();
    for (const d of (dailyRes.data || []) as unknown as DailyDbRow[]) {
      if (d.leave_request_id && d.leave) {
        leaveById.set(d.leave_request_id, { is_paid: d.leave.leave_types?.is_paid !== false, is_half_day: !!d.leave.is_half_day });
      }
      const list = dailyByEmp.get(d.employee_id) ?? [];
      list.push({
        status: d.status, ot_hours_actual: Number(d.ot_hours_actual), is_holiday: d.is_holiday, is_rest_day: d.is_rest_day,
        needs_review: d.needs_review, review_resolved_at: d.review_resolved_at, leave_request_id: d.leave_request_id,
        ot_type: d.ot?.ot_type ?? null,
      });
      dailyByEmp.set(d.employee_id, list);
    }
    const summaryByEmp = new Map<string, AttendanceMonthSummary>();
    for (const [eid, list] of dailyByEmp) summaryByEmp.set(eid, summariseMonth(list, leaveById));
    const deductionSetting = (dedSettingRes.data?.value ?? null) as Partial<AttendanceDeductionSetting> | null;

    // Latest tax profile per employee
    const taxProfileByEmp: Record<string, typeof taxProfiles[0]> = {};
    for (const tp of taxProfiles) {
      if (!taxProfileByEmp[tp.employee_id]) taxProfileByEmp[tp.employee_id] = tp;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const payrollProfiles = (payrollProfileRes.data || []) as any[];
    const currencyByEmp: Record<string, string> = {};
    for (const pp of payrollProfiles) {
      if (!currencyByEmp[pp.employee_id]) currencyByEmp[pp.employee_id] = pp.currency;
    }

    const employeesWithStructure = employees.filter((e) => structByEmp[e.id]?.length > 0);

    const rows: PreviewRow[] = employeesWithStructure.map((emp) => {
      const empStructure = structByEmp[emp.id] ?? [];
      const summary = summaryByEmp.get(emp.id) ?? summariseMonth([], leaveById);
      const ot = summary.otHoursByType;
      const leaveDays = summary.leaveDays;
      const presentDays = summary.presentDays;
      const workingDays = summary.rows > 0 ? summary.workingDays : totalWorkingDays;
      const taxProfile = taxProfileByEmp[emp.id];

      const basic = empStructure.filter((s: { payroll_component_types: { code: string } }) => s.payroll_component_types?.code === "BASIC").reduce((sum: number, s: { amount: number }) => sum + Number(s.amount), 0);
      const hourlyRate = basic / workingDaysInMonth / hoursPerDay;

      // One line per approved OT type; multiplier comes from HR's OT rates. Types with no
      // active rate are not paid and are flagged below.
      const otLines: { code: string; type: string; hours: number; multiplier: number; amount: number }[] = [];
      const unratedOtTypes: string[] = [];
      for (const [type, hours] of Object.entries(ot)) {
        const multiplier = otMultiplier[type];
        if (multiplier === undefined) { unratedOtTypes.push(type); continue; }
        const code = otComponent[type] ?? "OT_150";
        otLines.push({ code, type, hours, multiplier, amount: hours * hourlyRate * multiplier });
      }
      const otEarnings = otLines.reduce((sum, l) => sum + l.amount, 0);
      const otHours    = otLines.reduce((sum, l) => sum + l.hours, 0);

      const structureEarnings = empStructure
        .filter((s: { payroll_component_types: { category: string; is_system: boolean } }) => s.payroll_component_types?.category === "earning" && !s.payroll_component_types?.is_system)
        .reduce((sum: number, s: { amount: number }) => sum + Number(s.amount), 0);

      const structureDeductions = empStructure
        .filter((s: { payroll_component_types: { category: string; is_system: boolean } }) => s.payroll_component_types?.category === "deduction" && !s.payroll_component_types?.is_system)
        .reduce((sum: number, s: { amount: number }) => sum + Number(s.amount), 0);

      const totalEarnings = structureEarnings + otEarnings;
      const currency = currencyByEmp[emp.id] ?? "USD";
      const totalEarningsUSD = currency === "KHR" ? totalEarnings / periodExchangeRate : totalEarnings;

      // Unpaid leave / absence deduction (only when HR has switched it on). Per-day rate is basic / days per month.
      const deduction = attendanceDeduction(summary, deductionSetting, basic / workingDaysInMonth);
      const deductionUSD = currency === "KHR" ? deduction.amount / periodExchangeRate : deduction.amount;
      // Tax and NSSF are computed on what is actually payable, after the deduction.
      const payable = Math.max(0, totalEarnings - deduction.amount);
      const payableUSD = Math.max(0, totalEarningsUSD - deductionUSD);

      // Cambodia TOS calculation
      let tos = 0;
      let taxReliefKHR = 0;
      let taxableIncome = payableUSD;
      const taxResidency = taxProfile?.tax_residency ?? "resident";

      if (taxResidency === "non_resident") {
        tos = calculateNonResidentTOS(payableUSD);
        taxableIncome = payableUSD;
      } else if (tosBrackets.length > 0) {
        // DB-driven KHR calculation
        const spouseRelief = (taxProfile?.spouse_dependent && taxProfile?.marital_status === "married") ? tosRelief.spouse : 0;
        const childRelief = (taxProfile?.num_children ?? 0) * tosRelief.child;
        taxReliefKHR = spouseRelief + childRelief;
        const relief: DependentRelief = { spouse: spouseRelief, children: childRelief };
        const totalEarningsKHR = currency === "KHR" ? payable : payableUSD * periodExchangeRate;
        const tosKHR = calculateTOS_KHR(totalEarningsKHR, tosBrackets, relief);
        tos = Math.round((tosKHR / periodExchangeRate) * 100) / 100;
        taxableIncome = Math.max(0, payableUSD - taxReliefKHR / periodExchangeRate);
      } else {
        // Legacy fallback
        tos = calculatePIT(payableUSD);
        taxableIncome = payableUSD;
      }

      // NSSF calculation
      let nssfEE: number;
      let nssfER: number;
      if (nssfRules.length > 0) {
        nssfEE = calculateNSSF(payableUSD, nssfRules, "employee");
        nssfER = calculateNSSF(payableUSD, nssfRules, "employer");
      } else {
        nssfEE = calculateNSSF_EE(payableUSD);
        nssfER = calculateNSSF_ER(payableUSD);
      }

      const totalDeductions = nssfEE + tos + structureDeductions + deductionUSD;
      const netSalary = Math.max(0, totalEarningsUSD - totalDeductions);

      // Build validation issues for this employee
      const validationIssues: ValidationIssue[] = [];
      if (!taxProfile) {
        validationIssues.push({ severity: "critical", message: "No tax profile configured", field: "tax_profile" });
      }
      if (unratedOtTypes.length > 0) {
        validationIssues.push({ severity: "critical", message: `Approved OT not paid: no active OT rate for ${unratedOtTypes.join(", ")}`, field: "ot_rate" });
      }
      if (summary.rows === 0) {
        validationIssues.push({ severity: "warning", message: "No daily attendance for this month", field: "attendance" });
      }
      if (summary.reviewDays > 0) {
        validationIssues.push({ severity: "critical", message: `${summary.reviewDays} attendance day(s) still need review: resolve them in HR > Needs Attention`, field: "attendance_review" });
      }
      if (deduction.days === 0 && (summary.unpaidLeaveDays > 0 || summary.absentDays > 0)) {
        validationIssues.push({ severity: "warning", message: `${summary.unpaidLeaveDays} unpaid-leave and ${summary.absentDays} absent day(s) are not deducted (attendance deduction is off)`, field: "attendance_deduction" });
      }
      if (netSalary < 0) {
        validationIssues.push({ severity: "critical", message: "Net salary is negative", field: "net_salary" });
      }

      // Build entry lines
      const lines: { component_type_id: string; amount: number; note: string }[] = [];
      for (const s of empStructure.filter((s: { payroll_component_types: { is_system: boolean } }) => !s.payroll_component_types?.is_system)) {
        lines.push({ component_type_id: s.component_type_id, amount: Number(s.amount), note: "" });
      }
      for (const l of otLines) {
        if (l.amount > 0 && componentTypeMap[l.code]) lines.push({ component_type_id: componentTypeMap[l.code].id, amount: Math.round(l.amount * 100) / 100, note: `${l.hours.toFixed(1)} hrs ${l.type} × $${hourlyRate.toFixed(2)} × ${l.multiplier}` });
      }
      if (deduction.amount > 0 && componentTypeMap["UNPAID_LEAVE"]) lines.push({ component_type_id: componentTypeMap["UNPAID_LEAVE"].id, amount: deduction.amount, note: `${deduction.days} day(s): ${summary.unpaidLeaveDays} unpaid leave, ${summary.absentDays} absent` });
      if (nssfEE > 0 && componentTypeMap["NSSF_EE"]) lines.push({ component_type_id: componentTypeMap["NSSF_EE"].id, amount: nssfEE, note: "NSSF Employee contribution" });
      if (tos > 0 && componentTypeMap["PIT"]) lines.push({ component_type_id: componentTypeMap["PIT"].id, amount: tos, note: "Cambodia TOS" });

      // Build breakdown arrays for drawer
      const earningsBreakdown = empStructure
        .filter((s: { payroll_component_types: { category: string; is_system: boolean } }) => s.payroll_component_types?.category === "earning" && !s.payroll_component_types?.is_system)
        .map((s: { payroll_component_types: { name: string }; amount: number }) => ({ label: s.payroll_component_types?.name ?? "—", amount: Number(s.amount) }));
      if (otEarnings > 0) earningsBreakdown.push({ label: "Overtime", amount: Math.round(otEarnings * 100) / 100 });

      const deductionsBreakdown = [
        ...(tos > 0 ? [{ label: "Tax on salary (TOS)", amount: tos }] : []),
        ...(nssfEE > 0 ? [{ label: "NSSF employee", amount: nssfEE }] : []),
        ...(deductionUSD > 0 ? [{ label: "Unpaid leave / absence", amount: Math.round(deductionUSD * 100) / 100 }] : []),
        ...empStructure
          .filter((s: { payroll_component_types: { category: string; is_system: boolean } }) => s.payroll_component_types?.category === "deduction" && !s.payroll_component_types?.is_system)
          .map((s: { payroll_component_types: { name: string }; amount: number }) => ({ label: s.payroll_component_types?.name ?? "Deduction", amount: Number(s.amount) })),
      ];

      const basicUSD = currency === "KHR" ? basic / periodExchangeRate : basic;
      const otEarningsUSD = currency === "KHR" ? otEarnings / periodExchangeRate : otEarnings;

      return {
        employee_id: emp.id,
        full_name: emp.full_name,
        department: emp.department ?? "",
        basic: Math.round(basicUSD * 100) / 100,
        otEarnings: Math.round(otEarningsUSD * 100) / 100,
        otHours,
        totalEarnings: Math.round(totalEarningsUSD * 100) / 100,
        nssfEE,
        nssfER,
        tos,
        taxReliefKHR,
        taxableIncome: Math.round(taxableIncome * 100) / 100,
        exchangeRate: periodExchangeRate,
        otherDeductions: structureDeductions,
        totalDeductions: Math.round(totalDeductions * 100) / 100,
        netSalary: Math.round(netSalary * 100) / 100,
        workingDays,
        presentDays,
        leaveDays,
        unpaidLeaveDays: summary.unpaidLeaveDays,
        absentDays: summary.absentDays,
        attendanceDeductionDays: deduction.days,
        attendanceDeduction: Math.round(deductionUSD * 100) / 100,
        taxResidency,
        validationIssues,
        lines,
        earningsBreakdown,
        deductionsBreakdown,
        attendanceSummary: { working: workingDays, present: presentDays, leave: leaveDays, ot: otHours },
      };
    });

    setPreview(rows);
    setCalculating(false);
  }

  // ── Save payroll entries ───────────────────────────────────────────────────

  async function savePayroll() {
    if (!selectedPeriod || preview.length === 0) return;
    setSaving(true);
    const supabase = createClient();

    for (const row of preview) {
      const { data: entry, error: entryErr } = await upsertPayrollEntry({
          period_id: selectedPeriod.id,
          employee_id: row.employee_id,
          gross_salary: row.totalEarnings,
          total_deductions: row.totalDeductions,
          employer_contributions: row.nssfER,
          net_salary: row.netSalary,
          total_tos: row.tos,
          total_nssf_ee: row.nssfEE,
          total_nssf_er: row.nssfER,
          tax_relief_khr: row.taxReliefKHR,
          taxable_income: row.taxableIncome,
          exchange_rate: row.exchangeRate,
          working_days: row.workingDays,
          present_days: row.presentDays,
          leave_days: row.leaveDays,
          // unpaid leave days as recorded; the deduction also covers absence when HR has enabled that
          unpaid_leave_days: row.unpaidLeaveDays,
          unpaid_leave_deduction: row.attendanceDeduction,
          ot_hours: row.otHours,
          status: "draft",
          calculated_at: new Date().toISOString(),
          calculated_by: currentUserId,
        });

      if (entryErr || !entry) continue;

      await deletePayrollEntryLinesByEntryId(entry.id);
      if (row.lines.length > 0) {
        await insertPayrollEntryLines(row.lines.map((l) => ({ entry_id: entry.id, ...l })));
      }
    }

    // Advance period to "calculated"
    await updatePayrollPeriodById({ status: "calculated" }, selectedPeriod.id);

    // Log audit event
    await insertPayrollAuditLog({
      period_id: selectedPeriod.id,
      user_id: currentUserId,
      action: "payroll_calculated",
      record_type: "period",
      record_id: selectedPeriod.id,
      new_value: { employees: preview.length, status: "calculated" },
    });

    toast.success(`Payroll calculated for ${selectedPeriod.label} — ${preview.length} employees`);
    setSelectedPeriod((p) => p ? { ...p, status: "calculated" } : p);
    setPeriods((ps) => ps.map((p) => p.id === selectedPeriod.id ? { ...p, status: "calculated" } : p));
    setSaving(false);
  }

  // ── Workflow transitions ───────────────────────────────────────────────────

  interface AdvanceResponse {
    success: boolean;
    status?: string;
    message?: string;
  }

  /** POSTs to the payroll advance API route and reconciles local state on success. */
  async function callAdvance(toStatus: string, action: string, comment?: string): Promise<boolean> {
    if (!selectedPeriod) return false;
    setTransitioning(true);
    try {
      const res = await fetch(`/api/hr/payroll/${selectedPeriod.id}/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toStatus, action, ...(comment ? { comment } : {}) }),
      });
      const body = await res.json().catch(() => ({ success: false, message: "Unexpected server response" })) as AdvanceResponse;

      if (!res.ok || !body.success || !body.status) {
        toast.error(body.message || "Failed to update payroll status");
        return false;
      }

      const newStatus = body.status;
      toast.success(`Payroll ${newStatus.replace(/_/g, " ")}`);

      setSelectedPeriod((p) => {
        if (!p) return p;
        const next: Period = { ...p, status: newStatus };
        if (newStatus === "calculated") next.rejection_comment = comment ?? null;
        if (newStatus === "hr_reviewed") next.rejection_comment = null;
        return next;
      });
      setPeriods((ps) => ps.map((p) => p.id === selectedPeriod.id ? { ...p, status: newStatus } : p));
      return true;
    } finally {
      setTransitioning(false);
    }
  }

  async function advanceWorkflow(toStatus: string, action: string) {
    if (!selectedPeriod) return;

    // Confirm for irreversible actions
    if (toStatus === "locked") {
      const totalNet = preview.reduce((s, r) => s + r.netSalary, 0);
      const confirmed = window.confirm(`Lock payroll ${selectedPeriod.label}?\n\nTotal Net: $${totalNet.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n${preview.length} employees\n\nThis cannot be undone.`);
      if (!confirmed) return;
    }
    if (toStatus === "paid") {
      const confirmed = window.confirm(`Mark payroll ${selectedPeriod.label} as PAID? This is the final state.`);
      if (!confirmed) return;
    }

    await callAdvance(toStatus, action);
  }

  async function rejectWorkflow(comment: string) {
    if (!selectedPeriod) return;
    if (!comment.trim()) { toast.error("A comment is required to reject payroll"); return; }
    const ok = await callAdvance("calculated", "payroll_rejected", comment.trim());
    if (ok) { setShowRejectForm(false); setRejectComment(""); }
  }

  // ── Derived step state — only the current step's controls render ──────────

  const allIssues = preview.flatMap((r) => r.validationIssues);
  const criticalCount = allIssues.filter((i) => i.severity === "critical").length;
  const periodStatus = selectedPeriod?.status ?? "open";
  const stepGroupIdx = getGroupIndex(periodStatus);
  const stepKey: StepGroupKey = STEP_GROUPS[stepGroupIdx].key;

  // ─────────────────────────────────────────────────────────────────────────

  if (loadingPeriods) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="-ml-56">
          <h2 className="text-2xl font-bold tracking-tight">Run payroll</h2>
          <p className="text-muted-foreground text-sm">Calculate and process monthly salary</p>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard/hr/payroll/runs"><ChevronLeft className="h-4 w-4 mr-1" />All runs</Link>
          </Button>
        </div>
      </div>

      {periods.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center space-y-3">
            <AlertCircle className="h-8 w-8 mx-auto text-status-atrisk-fg" />
            <p className="text-sm text-muted-foreground">No open periods available. Create a period first.</p>
            <Button asChild size="sm" variant="outline">
              <Link href="/dashboard/hr/payroll/periods">Create period</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Period selector + workflow status */}
          <Card>
            <CardContent className="pt-5 pb-5 space-y-4">
              <div className="flex items-end gap-4 flex-wrap">
                <div className="flex-1 min-w-48">
                  <label className="text-xs font-medium text-muted-foreground block mb-1.5">Payroll period</label>
                  <select
                    value={selectedPeriodId}
                    onChange={(e) => onPeriodChange(e.target.value)}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    {periods.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label ?? `${p.period_year}-${String(p.period_month).padStart(2, "0")}`}
                      </option>
                    ))}
                  </select>
                </div>
                {selectedPeriod && (
                  <div className="flex items-center gap-2">
                    <span className={cn("rounded-full px-2.5 py-1 text-xs font-medium capitalize", STATUS_COLORS[periodStatus] ?? "bg-surface-sunken text-text-body")}>
                      {periodStatus.replace(/_/g, " ")}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {format(new Date(selectedPeriod.start_date), "d MMM")} – {format(new Date(selectedPeriod.end_date), "d MMM yyyy")}
                    </span>
                  </div>
                )}
              </div>

              {/* Guided 4-step overview + detailed 8-status workflow bar */}
              {selectedPeriod && (
                <div className="space-y-3">
                  <StepIndicator status={periodStatus} />
                  <WorkflowBar status={periodStatus} />
                </div>
              )}
            </CardContent>
          </Card>

          {/* Step panel — only the current step's controls are shown */}
          {stepKey === "calculate" && !access.manage && (
            <p className="text-sm text-muted-foreground">Waiting for the HR Manager to calculate this payroll</p>
          )}
          {stepKey === "calculate" && access.manage && (
            <CalculatePanel
              calculating={calculating}
              canCalculate={!!selectedPeriodId}
              onCalculate={calculate}
              hasPreview={preview.length > 0}
              saving={saving}
              onSave={savePayroll}
            />
          )}
          {stepKey === "review" && (
            <ReviewPanel
              periodStatus={periodStatus}
              rejectionComment={selectedPeriod?.rejection_comment ?? null}
              transitioning={transitioning}
              criticalCount={criticalCount}
              showRejectForm={showRejectForm}
              rejectComment={rejectComment}
              onRejectCommentChange={setRejectComment}
              onAdvance={advanceWorkflow}
              onOpenReject={() => { setShowRejectForm(true); setRejectComment(""); }}
              onCancelReject={() => { setShowRejectForm(false); setRejectComment(""); }}
              onConfirmReject={() => rejectWorkflow(rejectComment)}
            />
          )}
          {stepKey === "lock_export" && (
            <LockExportPanel periodStatus={periodStatus} transitioning={transitioning} onAdvance={advanceWorkflow} />
          )}
          {stepKey === "mark_paid" && (
            <MarkPaidPanel periodStatus={periodStatus} transitioning={transitioning} onAdvance={advanceWorkflow} />
          )}

          {/* Validation panel — only relevant while still in the Calculate step */}
          {stepKey === "calculate" && allIssues.length > 0 && <ValidationPanel issues={allIssues} />}

          {/* Preview table */}
          {preview.length > 0 && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-3">
                <CardTitle className="text-sm font-semibold">
                  Payroll Entries — {preview.length} employees
                </CardTitle>
                <div className="flex items-center gap-4 text-xs text-muted-foreground">
                  <span>Net: <span className="font-semibold text-status-ontrack-fg">{fmt(preview.reduce((s, r) => s + r.netSalary, 0))}</span></span>
                  <span>TOS: <span className="font-semibold text-status-blocked-fg">{fmt(preview.reduce((s, r) => s + r.tos, 0))}</span></span>
                  <span>NSSF EE: <span className="font-semibold text-status-blocked-fg">{fmt(preview.reduce((s, r) => s + r.nssfEE, 0))}</span></span>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/30">
                        <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Employee</th>
                        <th className="px-4 py-2.5 text-right font-medium text-muted-foreground">Gross</th>
                        <th className="px-4 py-2.5 text-right font-medium text-muted-foreground">OT</th>
                        <th className="px-4 py-2.5 text-right font-medium text-muted-foreground">TOS</th>
                        <th className="px-4 py-2.5 text-right font-medium text-muted-foreground">NSSF EE</th>
                        <th className="px-4 py-2.5 text-right font-medium text-muted-foreground">NSSF ER</th>
                        <th className="px-4 py-2.5 text-right font-medium text-muted-foreground">Net pay</th>
                        <th className="px-4 py-2.5 text-center font-medium text-muted-foreground">Issues</th>
                        <th className="px-4 py-2.5" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {preview.map((r) => (
                        <tr
                          key={r.employee_id}
                          className="hover:bg-muted/20 transition-colors cursor-pointer"
                          onClick={() => setSelectedEmployee(r)}
                        >
                          <td className="px-4 py-3">
                            <p className="font-medium">{r.full_name}</p>
                            <p className="text-xs text-muted-foreground capitalize">{r.department}</p>
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">{fmt(r.totalEarnings)}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-text-link">
                            {r.otEarnings > 0 ? fmt(r.otEarnings) : "—"}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-status-blocked-fg">
                            {r.tos > 0 ? `-${fmt(r.tos)}` : "—"}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-status-blocked-fg">
                            {r.nssfEE > 0 ? `-${fmt(r.nssfEE)}` : "—"}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-status-atrisk-fg">
                            {r.nssfER > 0 ? fmt(r.nssfER) : "—"}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums font-semibold text-status-ontrack-fg">
                            {fmt(r.netSalary)}
                          </td>
                          <td className="px-4 py-3 text-center">
                            {r.validationIssues.length > 0 ? (
                              <span className={cn("inline-flex items-center gap-1 text-xs font-medium",
                                r.validationIssues.some((i) => i.severity === "critical") ? "text-status-blocked-fg" : "text-status-atrisk-fg"
                              )}>
                                <AlertTriangle className="h-3.5 w-3.5" />
                                {r.validationIssues.length}
                              </span>
                            ) : (
                              <CheckCircle2 className="h-4 w-4 text-status-ontrack-fg mx-auto" />
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <ChevronRight className="h-4 w-4 text-muted-foreground" />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-border bg-muted/30 font-semibold">
                        <td className="px-4 py-2.5 text-sm">Total ({preview.length})</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{fmt(preview.reduce((s, r) => s + r.totalEarnings, 0))}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-text-link">{fmt(preview.reduce((s, r) => s + r.otEarnings, 0))}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-status-blocked-fg">-{fmt(preview.reduce((s, r) => s + r.tos, 0))}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-status-blocked-fg">-{fmt(preview.reduce((s, r) => s + r.nssfEE, 0))}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-status-atrisk-fg">{fmt(preview.reduce((s, r) => s + r.nssfER, 0))}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-status-ontrack-fg">{fmt(preview.reduce((s, r) => s + r.netSalary, 0))}</td>
                        <td className="px-4 py-2.5 text-center text-xs text-muted-foreground">
                          {criticalCount > 0 ? <span className="text-status-blocked-fg">{criticalCount} critical</span> : "✓ All clear"}
                        </td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Read-only message once past the Calculate step and nothing is loaded in this session */}
          {stepKey !== "calculate" && preview.length === 0 && (
            <Card className="border-status-atrisk-line bg-status-atrisk-bg/20">
              <CardContent className="py-8 text-center">
                <Lock className="h-8 w-8 mx-auto text-status-atrisk-fg mb-2" />
                <p className="text-sm text-muted-foreground">
                  This payroll is <strong>{periodStatus.replace(/_/g, " ")}</strong> and cannot be recalculated.
                </p>
                <Button asChild size="sm" variant="outline" className="mt-3">
                  <Link href={`/dashboard/hr/payroll?period=${selectedPeriod?.id}`}>
                    View payroll dashboard
                  </Link>
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Clock info (exchange rate used) */}
          {tosBrackets.length > 0 && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Clock className="h-3.5 w-3.5" />
              TOS calculated using {tosBrackets.length} KHR brackets · Exchange rate: {exchangeRate.toLocaleString()} KHR/USD
            </div>
          )}
        </>
      )}

      {/* Employee detail drawer */}
      {selectedEmployee && <EmployeeDrawer row={selectedEmployee} onClose={() => setSelectedEmployee(null)} />}
    </div>
  );
}

export default function RunPayrollPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center py-20"><Loader2 className="h-7 w-7 animate-spin text-muted-foreground" /></div>}>
      <RunPayrollInner />
    </Suspense>
  );
}
