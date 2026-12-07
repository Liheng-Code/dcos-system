"use client";

import { useEffect, useState } from "react";
import { deactivateSupplierById, listSuppliersByName } from "@/lib/procurement/procurement-queries";
import { procErrorMessage } from "@/lib/procurement/procurement-transitions";
import { useProcurementPermissions } from "@/components/procurement/use-procurement-permissions";
import { Search, Plus, Loader2, Pencil, UserX, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { SupplierForm } from "@/components/procurement/supplier-form";

interface Supplier {
  id: string;
  supplier_code: string;
  supplier_name: string;
  supplier_type: string | null;
  contact_person: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  tax_id: string | null;
  bank_name: string | null;
  bank_account: string | null;
  currency: string;
  payment_terms: string | null;
  status: string;
  notes: string | null;
  pq_status: string;
  pq_score: number | null;
  pq_expires_at: string | null;
}

const STATUS_COLORS: Record<string, string> = {
  active: "bg-status-ontrack-dot/10 text-status-ontrack-fg border-status-ontrack-line",
  inactive: "bg-status-draft-bg text-status-draft-fg border-status-draft-line",
  blacklisted: "bg-status-blocked-dot/10 text-status-blocked-fg border-status-blocked-line",
  suspended: "bg-status-atrisk-dot/10 text-status-atrisk-fg border-status-atrisk-line",
};

const PQ_COLORS: Record<string, string> = {
  not_started: "bg-status-draft-bg text-status-draft-fg border-status-draft-line",
  draft: "bg-status-draft-dot/10 text-status-draft-fg border-status-draft-line",
  submitted: "bg-status-live-dot/10 text-status-live-fg border-status-live-line",
  under_review: "bg-status-live-bg text-status-live-fg border-status-live-line",
  approved: "bg-status-complete-dot/10 text-status-complete-fg border-status-complete-line",
  rejected: "bg-status-blocked-dot/10 text-status-blocked-fg border-status-blocked-line",
  expired: "bg-status-blocked-dot/10 text-status-blocked-fg border-status-blocked-line",
  suspended: "bg-status-atrisk-dot/10 text-status-atrisk-fg border-status-atrisk-line",
  blacklisted: "bg-status-blocked-dot/10 text-status-blocked-fg border-status-blocked-line",
};

function formatExpiry(date: string | null) {
  return date ? new Date(date).toLocaleDateString() : "No expiry";
}

export function SupplierList() {
  const { can } = useProcurementPermissions(["supplier"]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);

  function fetchSuppliers() {
    listSuppliersByName().then(({ data }) => {
      if (data) setSuppliers(data as Supplier[]);
      setLoading(false);
    });
  }

  useEffect(() => { fetchSuppliers(); }, []);

  const filtered = suppliers.filter(s =>
    !search || s.supplier_name.toLowerCase().includes(search.toLowerCase()) ||
    s.supplier_code.toLowerCase().includes(search.toLowerCase())
  );

  function handleDeactivate(id: string) {
    if (!confirm("Deactivate this supplier? It will no longer be selectable on new documents. Existing documents are unaffected.")) return;
    deactivateSupplierById(id).then(({ data, error }) => {
      if (error) { toast.error(procErrorMessage(error)); return; }
      if (!data || data.length === 0) { toast.error("You don't have permission to deactivate this supplier."); return; }
      toast.success("Supplier deactivated");
      setSuppliers(prev => prev.map(s => s.id === id ? { ...s, status: "inactive" } : s));
    });
  }

  if (loading) return <div className="flex items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;

  if (showForm || editing) {
    return (
      <SupplierForm
        supplier={editing}
        onClose={() => { setShowForm(false); setEditing(null); }}
        onSave={() => { setShowForm(false); setEditing(null); fetchSuppliers(); }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="relative w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search suppliers..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <Button onClick={() => setShowForm(true)} className="gap-2"><Plus className="h-4 w-4" /> Add supplier</Button>
      </div>

      <div className="rounded-lg border">
        <table className="w-full">
          <thead>
            <tr className="border-b bg-muted/50">
              <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground font-mono uppercase tracking-[0.09em]r">Code</th>
              <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground font-mono uppercase tracking-[0.09em]r">Name</th>
              <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground font-mono uppercase tracking-[0.09em]r">Type</th>
              <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground font-mono uppercase tracking-[0.09em]r">Contact</th>
              <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground font-mono uppercase tracking-[0.09em]r">Email</th>
              <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground font-mono uppercase tracking-[0.09em]r">Status</th>
              <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground font-mono uppercase tracking-[0.09em]r">PQ</th>
              <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground font-mono uppercase tracking-[0.09em]r">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan={8} className="text-center py-12 text-muted-foreground">No suppliers found.</td></tr>
            ) : filtered.map(s => (
              <tr key={s.id} className="border-b last:border-0 hover:bg-muted/50 transition-colors">
                <td className="px-4 py-3 text-sm font-medium">{s.supplier_code}</td>
                <td className="px-4 py-3 text-sm">{s.supplier_name}</td>
                <td className="px-4 py-3 text-sm text-muted-foreground">{s.supplier_type ?? "—"}</td>
                <td className="px-4 py-3 text-sm">{s.contact_person ?? "—"}</td>
                <td className="px-4 py-3 text-sm text-muted-foreground">{s.email ?? "—"}</td>
                <td className="px-4 py-3"><Badge className={STATUS_COLORS[s.status] ?? ""} variant="outline">{s.status}</Badge></td>
                <td className="px-4 py-3">
                  <div className="flex flex-col gap-1">
                    <Badge className={PQ_COLORS[s.pq_status] ?? ""} variant="outline">
                      <ShieldCheck className="mr-1 h-3 w-3" />
                      {(s.pq_status ?? "not_started").replaceAll("_", " ")}
                    </Badge>
                    <span className="text-xs text-muted-foreground">{s.pq_score ?? "-"} / 100 | {formatExpiry(s.pq_expires_at)}</span>
                  </div>
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="flex items-center justify-end gap-1">
                    <Button variant="ghost" size="sm" onClick={() => setEditing(s)}><Pencil className="h-4 w-4" /></Button>
                    {can("supplier", "edit") && s.status !== "inactive" && (
                      <Button variant="ghost" size="sm" title="Deactivate" onClick={() => handleDeactivate(s.id)}><UserX className="h-4 w-4 text-status-blocked-fg" /></Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
