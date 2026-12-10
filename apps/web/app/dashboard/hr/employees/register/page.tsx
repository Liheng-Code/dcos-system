"use client";

import { EmployeeRegister } from "@/components/hr/employees/employee-register";

// WP4 (Construction-DCOS v1.0): the employee register. One row per person, with or without a login.
export default function EmployeeRegisterPage() {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Employee register</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Every employee once, with an EMP number that is never reused. People without a login can be added here.
        </p>
      </div>
      <EmployeeRegister />
    </div>
  );
}
