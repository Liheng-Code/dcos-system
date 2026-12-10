// Payroll duties. The database enforces them (payroll_period_guard and RLS);
// this mirrors the rule so the screens only offer what will be accepted.

export interface PayrollAccess {
  /** HR Manager: salaries and setup, calculate, HR review, lock. */
  manage: boolean;
  /** Finance Manager: verify, export, mark paid. */
  finance: boolean;
  /** General Manager / Managing Director: approve, lock. */
  approve: boolean;
}

export const NO_PAYROLL_ACCESS: PayrollAccess = { manage: false, finance: false, approve: false };

export function canViewPayrollAdmin(access: PayrollAccess): boolean {
  return access.manage || access.finance || access.approve;
}

type Duty = keyof PayrollAccess;

const TRANSITIONS: Record<string, Duty[]> = {
  "open>calculated": ["manage"],
  "draft>calculated": ["manage"],
  "calculated>hr_reviewed": ["manage"],
  "hr_reviewed>finance_verified": ["finance"],
  "finance_verified>director_approved": ["approve"],
  "director_approved>locked": ["manage", "approve"],
  "locked>exported": ["finance"],
  "exported>paid": ["finance"],
  "paid>closed": ["manage", "finance"],
  "hr_reviewed>calculated": ["manage", "finance"],
  "finance_verified>calculated": ["approve"],
  "director_approved>calculated": ["manage", "approve"],
};

const DUTY_NAMES: Record<Duty, string> = {
  manage: "HR Manager",
  finance: "Finance Manager",
  approve: "General Manager or Managing Director",
};

export function canTransition(access: PayrollAccess, from: string, to: string): boolean {
  return (TRANSITIONS[`${from}>${to}`] ?? []).some((duty) => access[duty]);
}

/** The duties that own the step after a run arrives at `status`; empty when nothing is left to do. */
export function dutiesToAct(status: string): (keyof PayrollAccess)[] {
  const forward: Record<string, string> = {
    calculated: "hr_reviewed",
    hr_reviewed: "finance_verified",
    finance_verified: "director_approved",
    director_approved: "locked",
    locked: "exported",
    exported: "paid",
  };
  return forward[status] ? TRANSITIONS[`${status}>${forward[status]}`] : [];
}

/** Who a step is waiting for, e.g. "Finance Manager". */
export function transitionOwner(from: string, to: string): string {
  return (TRANSITIONS[`${from}>${to}`] ?? []).map((duty) => DUTY_NAMES[duty]).join(" or ");
}
