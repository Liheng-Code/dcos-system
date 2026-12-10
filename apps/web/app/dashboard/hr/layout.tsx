"use client";

import { ReactNode, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { PayrollAccessContext } from "@/components/hr/payroll/payroll-access-context";
import { canViewPayrollAdmin, NO_PAYROLL_ACCESS, type PayrollAccess } from "@/lib/hr/payroll-access";
import { createClient } from "@/lib/supabase/client";
import { checkHrPermissions, type HrPermissions } from "@/lib/hr/permissions";
import { cn } from "@/lib/utils";
import { ModulePageLayout } from "@/components/dashboard/module-page-layout";
import { ModuleHeaderTabs } from "@/components/dashboard/module-header-tabs";
import { getActiveHrGroup } from "@/lib/hr/hr-nav";
import { useHrPermissions } from "@/hooks/use-hr-permissions";
import {
  LogOut,
  CheckSquare,
  FileText,
  LayoutDashboard,
  Settings,
  ArrowLeft,
  Bell,
  CalendarDays,
  Globe,
  Users,
  Users2,
  RefreshCw,
  GitBranch,
  BarChart2,
  DollarSign,
  ScrollText,
  Calculator,
  Shield,
  ListChecks,
  ClipboardList,
  Clock,
  LogIn,
  QrCode,
  Settings2,
  History,
} from "lucide-react";
import { countLeaveRequestsByEmployeeIdWithStatusSubmitted, countOvertimeApprovalsByApproverIdWithStatusPending, countOvertimeNotificationsByRecipientIdWithIsRead, countPayrollNotificationsByRecipientIdWithSentAt, listLeaveRequestsByFilterWithStatusSubmittedPendingCancellation } from "@/lib/hr/hr-queries";

// ── Payroll sub-nav (shown only when inside /hr/payroll) ─────────────────────
const PAYROLL_ALL_GROUPS = [
  {
    label: null,
    items: [
      { href: "/dashboard/hr/payroll/my-payslip",    label: "My Payslip",   icon: ScrollText, description: "View and download your monthly payslips" },
      { href: "/dashboard/hr/payroll/notifications", label: "Notifications", icon: Bell,      description: "Payroll workflow activity and status updates" },
    ],
  },
];

const PAYROLL_ADMIN_GROUPS = [
  {
    label: "HR ADMIN",
    items: [
      { href: "/dashboard/hr/payroll",          label: "Payroll dashboard", icon: LayoutDashboard, description: "Manage salary runs, payslips and reports" },
      { href: "/dashboard/hr/payroll/runs",     label: "Payroll runs",      icon: ListChecks,      description: "View and manage all monthly payroll runs" },
      { href: "/dashboard/hr/payroll/periods",  label: "Payroll periods",   icon: CalendarDays,    description: "Manage monthly payroll periods and their status" },
      { href: "/dashboard/hr/payroll/run",      label: "Run payroll",       icon: Calculator,      description: "Calculate salary for a payroll period" },
      { href: "/dashboard/hr/payroll/reports",  label: "Payroll reports",   icon: BarChart2,       description: "Summary and export for each payroll period" },
      { href: "/dashboard/hr/payroll/audit",    label: "Audit Log",         icon: ClipboardList,   description: "Full payroll workflow audit trail" },
    ],
  },
  {
    label: "APPROVAL",
    items: [
      { href: "/dashboard/hr/payroll/approvals", label: "Payroll approvals", icon: CheckSquare, description: "Review payrolls awaiting HR, finance or director sign-off" },
    ],
  },
  {
    label: "CONFIGURATION",
    items: [
      { href: "/dashboard/hr/payroll/config", label: "Payroll config", icon: Settings2, description: "Salary, tax, NSSF, seniority and cost-allocation setup" },
    ],
  },
];

// ── OT sub-nav (shown only when inside /hr/overtime) ──────────────────────────
const OT_GROUPS = [
  {
    label: null,
    items: [
      { href: "/dashboard/hr/overtime",             label: "OT dashboard",      icon: LayoutDashboard },
      { href: "/dashboard/hr/overtime/apply",        label: "Apply for OT",     icon: Clock },
      { href: "/dashboard/hr/overtime/my-requests",  label: "My Requests",      icon: FileText },
      { href: "/dashboard/hr/overtime/notifications",label: "Notifications",    icon: Bell },
      { href: "/dashboard/hr/overtime/approval-chain",label: "Approval chain", icon: GitBranch },
    ],
  },
  {
    label: "APPROVAL",
    items: [
      { href: "/dashboard/hr/overtime/approvals",   label: "Approvals",        icon: CheckSquare },
    ],
  },
  {
    label: "ADMIN CONFIG",
    items: [
      { href: "/dashboard/hr/overtime/analytics",    label: "Analytics",       icon: BarChart2 },
      { href: "/dashboard/hr/overtime/audit",         label: "Audit Log",      icon: ClipboardList },
      { href: "/dashboard/hr/overtime/approval-chains",label: "All chains",    icon: GitBranch },
      { href: "/dashboard/hr/overtime/rates",        label: "OT rates",        icon: DollarSign },
      { href: "/dashboard/hr/overtime/limits",       label: "OT limits",       icon: Shield },
      { href: "/dashboard/hr/overtime/level-config", label: "Level eligibility", icon: Users2 },
    ],
  },
];

// ── Attendance sub-nav (shown only when inside /hr/attendance) ───────────────
const ATTENDANCE_GROUPS = [
  {
    label: null,
    items: [
      { href: "/dashboard/hr/attendance",           label: "Overview",      icon: LayoutDashboard },
      { href: "/dashboard/hr/attendance/checkin",    label: "Check-in",      icon: LogIn },
      { href: "/dashboard/hr/attendance/my",         label: "My attendance", icon: CalendarDays },
      { href: "/dashboard/hr/attendance/supervisor", label: "Supervisor",    icon: Users },
    ],
  },
  {
    label: "ADMIN CONFIG",
    items: [
      { href: "/dashboard/hr/attendance/shifts",  label: "Shifts",     icon: Settings },
      { href: "/dashboard/hr/attendance/sites",   label: "Sites & QR", icon: QrCode },
      { href: "/dashboard/hr/attendance/reports", label: "Reports",    icon: BarChart2 },
    ],
  },
];

// ── Leave sub-nav (shown only when inside /hr/leave) ─────────────────────────

const LEAVE_GROUPS = [
  {
    label: null,
    items: [
      { href: "/dashboard/hr/leave",               label: "Leave dashboard",    icon: LayoutDashboard },
      { href: "/dashboard/hr/leave/apply",          label: "Apply for leave",   icon: LogOut },
      { href: "/dashboard/hr/leave/my-requests",    label: "My Requests",       icon: FileText },
      { href: "/dashboard/hr/leave/history",        label: "Leave history",     icon: History },
      { href: "/dashboard/hr/leave/team-calendar",  label: "Team calendar",     icon: CalendarDays },
      { href: "/dashboard/hr/leave/public-holidays",label: "Public holidays",   icon: Globe },
      { href: "/dashboard/hr/leave/who-is-on-leave",label: "Who's on Leave",    icon: Users2 },
      { href: "/dashboard/hr/leave/replacement",    label: "Replacement leave", icon: RefreshCw },
      { href: "/dashboard/hr/leave/notifications",  label: "Notifications",     icon: Bell },
      { href: "/dashboard/hr/leave/approval-chain", label: "Approval chain", icon: GitBranch },
    ],
  },
  {
    label: "SUPERVISOR",
    items: [
      { href: "/dashboard/hr/leave/approvals", label: "Approvals", icon: CheckSquare },
    ],
  },
  {
    label: "ADMIN",
    items: [
      { href: "/dashboard/hr/leave/admin",          label: "HR config",         icon: Settings },
      { href: "/dashboard/hr/leave/approval-chains",label: "All chains",   icon: GitBranch },
      { href: "/dashboard/hr/leave/probation-policy",label: "Probation policy", icon: Shield },
      { href: "/dashboard/hr/leave/reports",        label: "Leave reports",     icon: BarChart2 },
      { href: "/dashboard/administration/year-end", label: "Year-end run",      icon: RefreshCw },
    ],
  },
];

interface ApprovalNavRow {
  approver_1_id: string | null;
  approver_1_status: string | null;
  approver_2_id: string | null;
  approver_2_status: string | null;
  status: string;
}

const PAYROLL_SETUP_PAGES = ["config", "setup", "tax-config", "nssf-config", "seniority-config"];

// Attendance pages not everyone may open (the database enforces the same rules).
const ATTENDANCE_PAGE_ACCESS: Record<string, keyof HrPermissions> = {
  "/dashboard/hr/attendance/supervisor": "canAdmin",
  "/dashboard/hr/attendance/shifts": "canAdmin",
  "/dashboard/hr/attendance/sites": "canAdmin",
  "/dashboard/hr/attendance/reports": "canViewAttendanceReports",
};

const HR_ADMIN_ONLY_PAGES = ["/dashboard/hr/employees/classify"];

function visibleHrGroup(pathname: string, canHrAdmin: boolean) {
  const group = getActiveHrGroup(pathname);
  if (!group || canHrAdmin) return group;
  return {
    ...group,
    items: group.items.map((item) => item.children
      ? { ...item, children: item.children.filter((child) => !HR_ADMIN_ONLY_PAGES.includes(child.href)) }
      : item),
  };
}

export default function HRLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const inLeave = pathname.startsWith("/dashboard/hr/leave");
  const inPayroll = pathname.startsWith("/dashboard/hr/payroll");
  const inOvertime = pathname.startsWith("/dashboard/hr/overtime");
  const inAttendance = pathname.startsWith("/dashboard/hr/attendance");
  const router = useRouter();
  const [perms, setPerms] = useState<HrPermissions | null>(null);
  // Payroll duties are narrower than HR administration (see lib/hr/payroll-access.ts). null = still checking.
  const [payrollAccess, setPayrollAccess] = useState<PayrollAccess | null>(null);
  const payrollAdmin = payrollAccess === null ? null : canViewPayrollAdmin(payrollAccess);
  const [approvalCount, setApprovalCount] = useState(0);
  const [myPendingCount, setMyPendingCount] = useState(0);
  const [otNotifCount, setOtNotifCount] = useState(0);
  const [otApprovalCount, setOtApprovalCount] = useState(0);
  const [payrollNotifCount, setPayrollNotifCount] = useState(0);
  // Classifying employees is for HR administrators, so others do not see it in the menu.
  const { loaded: hrPermsLoaded, canAdmin: canHrAdmin } = useHrPermissions();

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) {
        const uid = data.user.id;
        checkHrPermissions(supabase, uid).then(setPerms);
        supabase.rpc("payroll_access").then(({ data: access }) => setPayrollAccess((access as PayrollAccess | null) ?? NO_PAYROLL_ACCESS));
        listLeaveRequestsByFilterWithStatusSubmittedPendingCancellation(`approver_1_id.eq."${uid}",approver_2_id.eq."${uid}"`)
          .then(({ data: rows }) => {
            if (!rows) return;
            const count = (rows as ApprovalNavRow[]).filter((req) => {
              if (req.status === "pending_cancellation") return true;
              if (req.approver_1_id === uid) return req.approver_1_status === "pending";
              if (req.approver_2_id === uid) return req.approver_1_status === "approved" && req.approver_2_status === "pending";
              return false;
            }).length;
            setApprovalCount(count);
          });
        countLeaveRequestsByEmployeeIdWithStatusSubmitted(uid)
          .then(({ count }) => {
            if (count !== null) setMyPendingCount(count);
          });
        countOvertimeNotificationsByRecipientIdWithIsRead(uid)
          .then(({ count }) => {
            if (count !== null) setOtNotifCount(count);
          });
        countOvertimeApprovalsByApproverIdWithStatusPending(uid)
          .then(({ count }) => {
            if (count !== null) setOtApprovalCount(count);
          });
        // payroll_notifications has no is_read column — sent_at IS NULL is the unread marker
        // (see supabase/migrations/20260618000004_payroll_enhancements.sql §4).
        countPayrollNotificationsByRecipientIdWithSentAt(uid)
          .then(({ count }) => {
            if (count !== null) setPayrollNotifCount(count);
          });
      }
    });
  }, []);

  // Everyone has their own payslip and notifications; every other payroll page is administration.
  const payrollPageIsOwn = PAYROLL_ALL_GROUPS.some((group) => group.items.some((item) => pathname.startsWith(item.href)));
  const payrollBlocked = inPayroll && !payrollPageIsOwn && payrollAdmin !== true;
  const sendToPayslip = payrollAdmin === false && pathname === "/dashboard/hr/payroll";
  const payrollViewOnly = payrollAccess !== null && !payrollAccess.manage
    && PAYROLL_SETUP_PAGES.some((page) => pathname.startsWith(`/dashboard/hr/payroll/${page}`));
  useEffect(() => {
    if (sendToPayslip) router.replace("/dashboard/hr/payroll/my-payslip");
  }, [router, sendToPayslip]);

  // Outside leave/payroll/overtime/attendance sections, the main sidebar's HR Management
  // folder provides navigation — just the shared header tab bar, no second sidebar needed.
  if (!inLeave && !inPayroll && !inOvertime && !inAttendance) {
    return (
      <ModulePageLayout headerTabs={<ModuleHeaderTabs activeGroup={visibleHrGroup(pathname, hrPermsLoaded && canHrAdmin)} />}>
        {children}
      </ModulePageLayout>
    );
  }

  // ── Attendance sub-nav ───────────────────────────────────────────────────
  if (inAttendance) {
    const mayOpen = (href: string) => {
      const needed = ATTENDANCE_PAGE_ACCESS[href];
      return !needed || perms?.[needed] === true;
    };
    const attendanceGroups = ATTENDANCE_GROUPS
      .map((group) => ({ ...group, items: group.items.filter((item) => mayOpen(item.href)) }))
      .filter((group) => group.items.length > 0);
    const allAttendanceItems = attendanceGroups.flatMap((g) => g.items);
    const activeItem = allAttendanceItems.find((item) => pathname === item.href);

    return (
      <div className="flex flex-col gap-4">
        <ModuleHeaderTabs activeGroup={getActiveHrGroup(pathname)} />
        <div className="flex items-start gap-4 p-0">
          <aside className="w-52 flex-shrink-0">
            <div className="sticky mt-[5rem] top-[calc(1.5rem+5rem)]">
              <div className="relative overflow-hidden rounded-xl border border-border bg-card p-4 shadow-ds-1">
                <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-blueprint-50" />
                <div className="mb-1 flex items-center gap-2">
                  <Link href="/dashboard/hr/dashboard" className="text-muted-foreground hover:text-foreground transition-colors shrink-0">
                    <ArrowLeft className="h-4 w-4" />
                  </Link>
                  <span className="text-xs text-muted-foreground font-medium">Attendance</span>
                </div>
                {activeItem && (
                  <p className="text-sm font-semibold text-foreground mb-4 leading-snug">{activeItem.label}</p>
                )}
                {!activeItem && <div className="mb-4" />}
                <nav className="flex flex-col gap-0.5">
                  {attendanceGroups.map((group, gi) => (
                    <div key={gi} className={gi > 0 ? "mt-4" : ""}>
                      {group.label && (
                        <p className="px-3 pb-1 pt-0.5 text-xs font-medium font-mono uppercase tracking-[0.09em]r text-muted-foreground/60">
                          {group.label}
                        </p>
                      )}
                      {group.items.map((item) => {
                        const isActive = pathname === item.href;
                        const Icon = item.icon;
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            className={cn(
                              "flex items-center gap-2 rounded px-3 py-2 text-sm font-medium transition-colors",
                              isActive
                                ? "bg-primary/10 text-primary"
                                : "text-muted-foreground hover:bg-muted hover:text-foreground",
                            )}
                          >
                            <Icon className="h-4 w-4 shrink-0" />
                            <span className="truncate">{item.label}</span>
                          </Link>
                        );
                      })}
                    </div>
                  ))}
                </nav>
              </div>
            </div>
          </aside>
          <main className="flex-1 min-w-0">
            {mayOpen(pathname) ? children : perms === null ? (
              <p className="py-12 text-center text-muted-foreground">Checking access...</p>
            ) : (
              <div className="rounded-lg border border-border bg-card p-8 text-center">
                <p className="font-semibold">This page is for HR</p>
                <p className="mt-1 text-sm text-muted-foreground">Attendance setup and entry for other people are handled by HR &amp; Administration.</p>
              </div>
            )}
          </main>
        </div>
      </div>
    );
  }

  // ── Payroll sub-nav ──────────────────────────────────────────────────────
  if (inPayroll) {
    const payrollGroups = [
      ...PAYROLL_ALL_GROUPS,
      ...(payrollAdmin ? PAYROLL_ADMIN_GROUPS : []),
    ];

    // Find active page metadata for the panel header
    const allPayrollItems = payrollGroups.flatMap((g) => g.items);
    const activeItem = allPayrollItems.find((item) => pathname === item.href);

    return (
      <div className="flex flex-col gap-4">
        <ModuleHeaderTabs activeGroup={getActiveHrGroup(pathname)} />
        <div className="flex items-start gap-4 p-0">
          <aside className="w-52 flex-shrink-0">
            {/* Page titles are pulled left over this column, so the card starts below them
                (and below the view-only notice when that is showing). */}
            <div className={cn("sticky top-[calc(1.5rem+4.75rem)]", payrollViewOnly ? "mt-[8.375rem]" : "mt-[4.75rem]")}>
              {/* Nav card — starts flush with the right panel */}
              <div className="relative overflow-hidden rounded-xl border border-border bg-card p-4 shadow-ds-1">
                <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-blueprint-50" />
                {/* Back link + current page title */}
                <div className="mb-1 flex items-center gap-2">
                  <Link href="/dashboard/hr/attendance" className="text-muted-foreground hover:text-foreground transition-colors shrink-0">
                    <ArrowLeft className="h-4 w-4" />
                  </Link>
                  <span className="text-xs text-muted-foreground font-medium">Payroll</span>
                </div>
                {activeItem && (
                  <p className="text-sm font-semibold text-foreground mb-4 leading-snug">{activeItem.label}</p>
                )}
                {!activeItem && <div className="mb-4" />}
                <nav className="flex flex-col gap-0.5">
                {payrollGroups.map((group, gi) => (
                  <div key={gi} className={gi > 0 ? "mt-4" : ""}>
                    {group.label && (
                      <p className="px-3 pb-1 pt-0.5 text-xs font-medium font-mono uppercase tracking-[0.09em]r text-muted-foreground/60">
                        {group.label}
                      </p>
                    )}
                    {group.items.map((item) => {
                      const isActive = pathname === item.href;
                      const Icon = item.icon;
                      const count = item.label === "Notifications" ? payrollNotifCount : 0;
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          className={cn(
                            "flex items-center gap-2 rounded px-3 py-2 text-sm font-medium transition-colors",
                            isActive
                              ? "bg-primary/10 text-primary"
                              : "text-muted-foreground hover:bg-muted hover:text-foreground",
                          )}
                        >
                          <Icon className="h-4 w-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                          {count > 0 && (
                            <span className="ml-auto flex h-4 min-w-4 items-center justify-center rounded-sm bg-status-blocked-dot px-1 text-[9px] font-bold text-white leading-none">
                              {count}
                            </span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                ))}
                </nav>
              </div>{/* end nav card */}
            </div>{/* end sticky */}
          </aside>
          <main className="flex-1 min-w-0">
            {!payrollBlocked ? (
              <PayrollAccessContext.Provider value={payrollAccess ?? NO_PAYROLL_ACCESS}>
                {payrollViewOnly && (
                  <p className="-ml-56 mb-4 rounded-lg border border-border bg-muted/40 px-4 py-2.5 text-sm text-muted-foreground">
                    View only. Salaries and payroll setup are changed by the HR Manager.
                  </p>
                )}
                {children}
              </PayrollAccessContext.Provider>
            ) : payrollAdmin === null || sendToPayslip ? (
              <p className="py-12 text-center text-muted-foreground">Checking access...</p>
            ) : (
              <div className="rounded-lg border border-border bg-card p-8 text-center">
                <p className="font-semibold">Payroll administration is restricted</p>
                <p className="mt-1 text-sm text-muted-foreground">Only the HR Manager, Finance Manager, General Manager and Managing Director can open this page.</p>
              </div>
            )}
          </main>
        </div>
      </div>
    );
  }

  // ── OT sub-nav ────────────────────────────────────────────────────────────
  if (inOvertime) {
    const visibleOtGroups = OT_GROUPS
      .map((group) => {
        if (group.label === "APPROVAL" && !perms?.isApprover) return null;
        if (group.label === "ADMIN CONFIG" && !perms?.canAdmin) return null;
        return group;
      })
      .filter(Boolean) as typeof OT_GROUPS;
    const allOtItems = visibleOtGroups.flatMap((g) => g.items);
    const activeItem = allOtItems.find((item) => pathname === item.href);

    return (
      <div className="flex flex-col gap-4">
        <ModuleHeaderTabs activeGroup={getActiveHrGroup(pathname)} />
        <div className="flex items-start gap-4 p-0">
          <aside className="w-52 flex-shrink-0">
            <div className="sticky mt-[5rem] top-[calc(1.5rem+5rem)]">
              <div className="relative overflow-hidden rounded-xl border border-border bg-card p-4 shadow-ds-1">
                <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-blueprint-50" />
                <div className="mb-1 flex items-center gap-2">
                  <Link href="/dashboard/hr/attendance" className="text-muted-foreground hover:text-foreground transition-colors shrink-0">
                    <ArrowLeft className="h-4 w-4" />
                  </Link>
                  <span className="text-xs text-muted-foreground font-medium">OT Management</span>
                </div>
                {activeItem && (
                  <p className="text-sm font-semibold text-foreground mb-4 leading-snug">{activeItem.label}</p>
                )}
                {!activeItem && <div className="mb-4" />}
                <nav className="flex flex-col gap-0.5">
                  {visibleOtGroups.map((group, gi) => (
                    <div key={gi} className={gi > 0 ? "mt-4" : ""}>
                      {group.label && (
                        <p className="px-3 pb-1 pt-0.5 text-xs font-medium font-mono uppercase tracking-[0.09em]r text-muted-foreground/60">
                          {group.label}
                        </p>
                      )}
                      {group.items.map((item) => {
                        const isActive = pathname === item.href;
                        const Icon = item.icon;
                        const count = item.label === "Notifications" ? otNotifCount : item.label === "Approvals" ? otApprovalCount : 0;
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            className={cn(
                              "flex items-center gap-2 rounded px-3 py-2 text-sm font-medium transition-colors",
                              isActive
                                ? "bg-primary/10 text-primary"
                                : "text-muted-foreground hover:bg-muted hover:text-foreground",
                            )}
                          >
                            <Icon className="h-4 w-4 shrink-0" />
                            <span className="truncate">{item.label}</span>
                            {count > 0 && (
                              <span className="ml-auto flex h-4 min-w-4 items-center justify-center rounded-sm bg-status-blocked-dot px-1 text-[9px] font-bold text-white leading-none">
                                {count}
                              </span>
                            )}
                          </Link>
                        );
                      })}
                    </div>
                  ))}
                </nav>
              </div>
            </div>
          </aside>
          <main className="flex-1 min-w-0">{children}</main>
        </div>
      </div>
    );
  }

  const visibleGroups = LEAVE_GROUPS
    .map((group) => {
      // ADMIN group: only if user canAdmin
      if (group.label === "ADMIN" && !perms?.canAdmin) {
        return null;
      }
      // SUPERVISOR group (Approvals): only if user isApprover
      if (group.label === "SUPERVISOR" && !perms?.isApprover) {
        return null;
      }
      return group;
    })
    .filter(Boolean) as typeof LEAVE_GROUPS;
  return (
    <div className="flex flex-col gap-4">
      <ModuleHeaderTabs activeGroup={getActiveHrGroup(pathname)} />
      <div className="flex items-start gap-4 p-0">
        {/* Leave sub-nav sidebar */}
        <aside className="w-52 flex-shrink-0">
          <div className="sticky mt-[5rem] top-[calc(1.5rem+5rem)] relative overflow-hidden rounded-xl border border-border bg-card p-4 shadow-ds-1">
            <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-blueprint-50" />
            <div className="mb-4 flex items-center gap-2">
              <Link
                href="/dashboard/hr/attendance"
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                <ArrowLeft className="h-4 w-4" />
              </Link>
              <h2 className="text-sm font-semibold text-foreground">E-Leave</h2>
            </div>

            <nav className="flex flex-col gap-0.5">
              {visibleGroups.map((group, gi) => (
                <div key={gi} className={gi > 0 ? "mt-4" : ""}>
                  {group.label && (
                    <p className="px-3 pb-1 pt-0.5 text-xs font-medium font-mono uppercase tracking-[0.09em]r text-muted-foreground/60">
                      {group.label}
                    </p>
                  )}
                  {group.items.map((section) => {
                    const isActive = pathname === section.href;
                    const Icon = section.icon;
                    return (
                      <Link
                        key={`${section.href}-${section.label}`}
                        href={section.href}
                        className={cn(
                          "flex items-center gap-2 rounded px-3 py-2 text-sm font-medium transition-colors",
                          isActive
                            ? "bg-primary/10 text-primary"
                            : "text-muted-foreground hover:bg-muted hover:text-foreground",
                        )}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{section.label}</span>
                        {section.label === "Approvals" && approvalCount > 0 && (
                          <span className="ml-auto flex h-4 min-w-4 items-center justify-center rounded-sm bg-status-blocked-dot px-1 text-[9px] font-bold text-white leading-none">
                            {approvalCount}
                          </span>
                        )}
                        {section.label === "My Requests" && myPendingCount > 0 && (
                          <span className="ml-auto flex h-4 min-w-4 items-center justify-center rounded-sm bg-status-atrisk-dot px-1 text-[9px] font-bold text-white leading-none">
                            {myPendingCount}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              ))}
            </nav>
          </div>
        </aside>

        {/* Content */}
        <main className="flex-1 min-w-0">{children}</main>
      </div>
    </div>
  );
}
