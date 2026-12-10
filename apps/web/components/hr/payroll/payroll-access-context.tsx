"use client";

import { createContext, useContext } from "react";
import { NO_PAYROLL_ACCESS, type PayrollAccess } from "@/lib/hr/payroll-access";

// Provided by the HR layout, which loads it once for every payroll page.
export const PayrollAccessContext = createContext<PayrollAccess>(NO_PAYROLL_ACCESS);

export function usePayrollAccess(): PayrollAccess {
  return useContext(PayrollAccessContext);
}
