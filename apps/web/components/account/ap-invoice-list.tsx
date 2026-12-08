"use client";

import { useEffect, useState } from "react";
import { listApInvoices } from "@/lib/account/account-service";
import { Search, Plus, Loader2, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { ApInvoiceForm } from "./ap-invoice-form";

interface ApInvoice {
  id: string;
  project_id: string | null;
  supplier_id: string;
  invoice_no: string;
  invoice_date: string;
  due_date: string;
  amount: number;
  tax_amount: number;
  net_amount: number;
  description: string | null;
  status: string;
  po_id: string | null;
  approved_by: string | null;
  notes: string | null;
}

const STATUS_COLORS: Record<string, string> = {
  draft: "bg-status-draft-bg text-status-draft-fg",
  submitted: "bg-status-live-bg text-status-live-fg",
  approved: "bg-status-complete-bg text-status-complete-fg",
  rejected: "bg-status-blocked-bg text-status-blocked-fg",
  paid: "bg-status-complete-bg text-status-complete-fg",
};

export function ApInvoiceList() {
  const [invoices, setInvoices] = useState<ApInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ApInvoice | null>(null);

  useEffect(() => {
    listApInvoices().then(({ data }) => {
      if (data) setInvoices(data as ApInvoice[]);
      setLoading(false);
    });
  }, []);

  const filtered = invoices.filter(i =>
    i.invoice_no.toLowerCase().includes(search.toLowerCase()) ||
    (i.description || "").toLowerCase().includes(search.toLowerCase())
  );

  const statusColor = (s: string) => STATUS_COLORS[s] ?? "bg-surface-sunken text-text-body";

  if (showForm) {
    return (
      <ApInvoiceForm
        invoice={editing}
        onSaved={() => { setShowForm(false); setEditing(null); }}
        onCancel={() => { setShowForm(false); setEditing(null); }}
      />
    );
  }

  if (loading) return <div className="flex items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="relative w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search invoices..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <Button size="sm" onClick={() => { setEditing(null); setShowForm(true); }} className="gap-2">
          <Plus className="h-4 w-4" /> New AP Invoice
        </Button>
      </div>

      <div className="rounded-lg border">
        <table className="w-full">
          <thead>
            <tr className="border-b bg-muted/20 text-xs font-medium text-muted-foreground font-mono uppercase tracking-[0.09em]r">
              <th className="text-left px-4 py-2">Invoice No</th>
              <th className="text-left px-4 py-2">Date</th>
              <th className="text-left px-4 py-2">Due date</th>
              <th className="text-right px-4 py-2">Amount</th>
              <th className="text-right px-4 py-2">Net</th>
              <th className="text-center px-4 py-2">Status</th>
              <th className="text-right px-4 py-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan={7} className="text-center py-8 text-sm text-muted-foreground">No AP invoices found.</td></tr>
            ) : filtered.map(inv => (
              <tr key={inv.id} className="border-b last:border-0 hover:bg-muted/20 transition-colors text-sm">
                <td className="px-4 py-2 font-medium">{inv.invoice_no}</td>
                <td className="px-4 py-2 text-muted-foreground">{inv.invoice_date}</td>
                <td className="px-4 py-2 text-muted-foreground">{inv.due_date}</td>
                <td className="px-4 py-2 text-right">${Number(inv.amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                <td className="px-4 py-2 text-right font-semibold">${Number(inv.net_amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                <td className="px-4 py-2 text-center">
                  <Badge className={`${statusColor(inv.status)} border-0 text-[10px]`}>{inv.status}</Badge>
                </td>
                <td className="px-4 py-2 text-right">
                  <Button variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={() => { setEditing(inv); setShowForm(true); }}>
                    <Eye className="h-3 w-3" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
