"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { TabsContent } from "@/components/ui/tabs";
import { Loader2, Save } from "lucide-react";
import { Field, NativeSelect } from "./fields";
import { usePayrollAccess } from "@/components/hr/payroll/payroll-access-context";
import type { LoadedEmployeeDetail } from "./use-employee-detail";

export function BankInfoTab({ c }: { c: LoadedEmployeeDetail }) {
  const { saving, bankAccount, setBankAccount, hasBankAccount, saveBankAccount } = c;
  const { manage } = usePayrollAccess();
  // People may keep their own bank account; everyone else's is the HR Manager's to change.
  const canEdit = manage || c.isOwnProfile;
  return (
    <TabsContent value="bank" className="mt-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            Bank Account & Payment
            {!hasBankAccount && <Badge variant="outline" className="border-status-atrisk-line bg-status-atrisk-bg text-status-atrisk-fg text-xs">Not set</Badge>}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <fieldset disabled={!canEdit} className="grid gap-4 md:grid-cols-2 min-w-0">
            <Field label="Payment method">
              <NativeSelect value={bankAccount.payment_method} onChange={(v) => setBankAccount((p) => ({ ...p, payment_method: v }))}>
                <option value="bank_transfer">Bank transfer</option>
                <option value="cash">Cash</option>
                <option value="cheque">Cheque</option>
              </NativeSelect>
            </Field>
            <Field label="Bank name">
              <Input value={bankAccount.bank_name} onChange={(e) => setBankAccount((p) => ({ ...p, bank_name: e.target.value }))} placeholder="e.g. ABA Bank" disabled={bankAccount.payment_method !== "bank_transfer"} />
            </Field>
            <Field label="Account name">
              <Input value={bankAccount.account_name} onChange={(e) => setBankAccount((p) => ({ ...p, account_name: e.target.value }))} disabled={bankAccount.payment_method !== "bank_transfer"} />
            </Field>
            <Field label="Account number">
              <Input value={bankAccount.account_number} onChange={(e) => setBankAccount((p) => ({ ...p, account_number: e.target.value }))} disabled={bankAccount.payment_method !== "bank_transfer"} />
            </Field>
            <Field label="Branch">
              <Input value={bankAccount.branch} onChange={(e) => setBankAccount((p) => ({ ...p, branch: e.target.value }))} placeholder="Optional" disabled={bankAccount.payment_method !== "bank_transfer"} />
            </Field>
            <div className="md:col-span-2 flex justify-end">
              {canEdit ? (
                <Button onClick={saveBankAccount} disabled={saving} className="gap-2">
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save Bank Info
                </Button>
              ) : (
                <p className="text-xs text-muted-foreground">Only the HR Manager can change this.</p>
              )}
            </div>
          </fieldset>
        </CardContent>
      </Card>
    </TabsContent>
  );
}
