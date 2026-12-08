"use client";

import { useEffect, useState } from "react";
import { insertDocumentTypes, listDocumentTypes } from "@/lib/naming/naming-queries";
import { Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

interface DocType {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
}

const CONVENTION_DOC_TYPES = [
  // Construction Site Documents
  { code: "MCL", name: "Main contractor letter", category: "Site" },
  { code: "CL", name: "Client letter", category: "Site" },
  { code: "RFI", name: "Request for information", category: "Site" },
  { code: "AFI", name: "Available for inspection", category: "Site" },
  { code: "ITP", name: "Inspection & test plan", category: "Site" },
  { code: "DR", name: "Daily report", category: "Site" },
  { code: "WR", name: "Weekly report", category: "Site" },
  { code: "MR", name: "Monthly report", category: "Site" },
  { code: "SCH", name: "Schedule", category: "Site" },
  { code: "NCR", name: "Non-conformance report", category: "Site" },
  { code: "MOM", name: "Minutes of meeting", category: "Site" },
  { code: "MSRA", name: "Method statement — request for approval", category: "Site" },
  { code: "MRA", name: "Material request for approval", category: "Site" },
  { code: "NOD", name: "Notice of delay", category: "Site" },
  { code: "NOC", name: "Notice of claim", category: "Site" },
  { code: "CVI", name: "Confirmation of verbal instruction", category: "Site" },
  { code: "AI", name: "Architect instruction", category: "Site" },
  { code: "NPCC", name: "Notice of potential contra charge", category: "Site" },
  // Commercial & Financial
  { code: "IPC", name: "Interim payment certificate", category: "Commercial" },
  { code: "BQ", name: "Bill of quantities", category: "Commercial" },
  { code: "PR", name: "Purchase requisition", category: "Commercial" },
  { code: "PO", name: "Purchase order", category: "Commercial" },
  { code: "INV", name: "Invoice", category: "Commercial" },
  { code: "PAY", name: "Payment certificate", category: "Commercial" },
  { code: "VO", name: "Variation order", category: "Commercial" },
  { code: "FA", name: "Final Account", category: "Commercial" },
  { code: "RET", name: "Retention statement", category: "Commercial" },
  // Procurement
  { code: "EOI", name: "Expression of interest", category: "Procurement" },
  { code: "PQ", name: "Prequalification", category: "Procurement" },
  { code: "TDP", name: "Tender package", category: "Procurement" },
  { code: "TDO", name: "Tender opening", category: "Procurement" },
  { code: "TDI", name: "Tender interview", category: "Procurement" },
  { code: "SV", name: "Site visit", category: "Procurement" },
  { code: "TER", name: "Tender evaluation report", category: "Procurement" },
  { code: "TDA", name: "Tender committee approval", category: "Procurement" },
  { code: "SCA", name: "Subcontract agreement", category: "Procurement" },
  { code: "MSA", name: "Master service agreement", category: "Procurement" },
  { code: "KOMI", name: "Kickoff meeting — internal", category: "Procurement" },
  { code: "KOMX", name: "Kickoff meeting — external", category: "Procurement" },
];

export function NamingDocumentTypesSync() {
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [existing, setExisting] = useState<DocType[]>([]);
  const [diff, setDiff] = useState<{ code: string; name: string; action: "add" | "exists" }[]>([]);

  useEffect(() => {
    listDocumentTypes().then(({ data, error }) => {
      if (data) {
        setExisting(data as DocType[]);
        computeDiff(data as DocType[]);
      }
      if (error) toast.error("Failed to load document types");
      setLoading(false);
    });
  }, []);

  function computeDiff(existingTypes: DocType[]) {
    const existingCodes = new Set(existingTypes.map((d) => d.code));
    const d = CONVENTION_DOC_TYPES.map((ct) => ({
      code: ct.code,
      name: ct.name,
      action: existingCodes.has(ct.code) ? "exists" as const : "add" as const,
    }));
    setDiff(d);
  }

  async function handleSync() {
    const toAdd = CONVENTION_DOC_TYPES.filter(
      (ct) => !existing.some((e) => e.code === ct.code)
    );
    if (toAdd.length === 0) {
      toast.info("All convention document types already exist");
      return;
    }
    setSyncing(true);
    const { error } = await insertDocumentTypes(toAdd.map((t) => ({ code: t.code, name: t.name })));
    if (error) {
      toast.error(error.message);
    } else {
      toast.success(`${toAdd.length} document type(s) added`);
      const { data } = await listDocumentTypes();
      if (data) {
        setExisting(data as DocType[]);
        computeDiff(data as DocType[]);
      }
    }
    setSyncing(false);
  }

  if (loading) {
    return <div className="flex items-center justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }

  const addCount = diff.filter((d) => d.action === "add").length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {addCount > 0
            ? `${addCount} convention document type(s) not yet in the database`
            : "All convention document types are present"}
        </p>
        <Button onClick={handleSync} disabled={syncing || addCount === 0}>
          <RefreshCw className={`mr-1.5 h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
          {syncing ? "Syncing..." : addCount > 0 ? `Add ${addCount} missing` : "Up to date"}
        </Button>
      </div>
      <div className="rounded-lg border border-border overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-muted/50">
              <th className="text-left px-4 py-2.5 font-medium text-muted-foreground text-xs font-mono uppercase tracking-[0.09em]r">Status</th>
              <th className="text-left px-4 py-2.5 font-medium text-muted-foreground text-xs font-mono uppercase tracking-[0.09em]r">Code</th>
              <th className="text-left px-4 py-2.5 font-medium text-muted-foreground text-xs font-mono uppercase tracking-[0.09em]r">Name</th>
            </tr>
          </thead>
          <tbody>
            {diff.map((d) => (
              <tr key={d.code} className="border-t border-border hover:bg-muted/30">
                <td className="px-4 py-2">
                  {d.action === "add" ? (
                    <span className="inline-flex items-center rounded-sm bg-status-atrisk-bg text-status-atrisk-fg px-2 py-0.5 text-xs font-medium">
                      Missing
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-sm bg-status-ontrack-bg text-status-ontrack-fg px-2 py-0.5 text-xs font-medium">
                      Synced
                    </span>
                  )}
                </td>
                <td className="px-4 py-2 font-mono text-sm">{d.code}</td>
                <td className="px-4 py-2 text-sm">{d.name}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
