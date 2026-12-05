"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { getCompany } from "@/lib/settings/settings-queries";
import {
  NUMBERING_ENTITIES,
  NUMBERING_ENTITY_LABELS,
  REFERENCE_LIST_KEYS,
  REFERENCE_LIST_LABELS,
  groupReferenceLists,
  numberingExample,
  type CompanyPrefixes,
  type NumberingRuleRow,
  type ReferenceListKey,
  type ReferenceListRow,
} from "@/lib/organization/reference-data";
import { listNumberingRules, listReferenceLists } from "@/lib/organization/reference-data-service";

// WP2: read-only view of the approved filing structure and numbering rules (OPC-MGT-STD-001).
// Changes go through a database migration or seed for now; every change is in the audit log.

const SHOW_OWNER: ReferenceListKey[] = ["company_folder", "project_section"];

export function FilingNumberingPage() {
  const [loading, setLoading] = useState(true);
  const [company, setCompany] = useState<(CompanyPrefixes & { id: string; timezone: string }) | null>(null);
  const [lists, setLists] = useState<ReferenceListRow[]>([]);
  const [rules, setRules] = useState<NumberingRuleRow[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: c, error } = await getCompany();
      if (error || !c) {
        if (!cancelled) {
          toast.error("Failed to load the company");
          setLoading(false);
        }
        return;
      }
      const [l, r] = await Promise.all([listReferenceLists(c.id), listNumberingRules(c.id)]);
      if (cancelled) return;
      if (l.error || r.error) toast.error("Failed to load the reference lists");
      setCompany(c);
      setLists(l.data ?? []);
      setRules(r.data ?? []);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const grouped = useMemo(() => groupReferenceLists(lists), [lists]);
  const year = useMemo(() => {
    const tz = company?.timezone ?? "Asia/Phnom_Penh";
    return Number(new Intl.DateTimeFormat("en", { year: "numeric", timeZone: tz }).format(new Date()));
  }, [company]);
  const sortedRules = useMemo(
    () => [...rules].sort((a, b) => NUMBERING_ENTITIES.indexOf(a.entity) - NUMBERING_ENTITIES.indexOf(b.entity)),
    [rules],
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!company) return <p className="text-sm text-muted-foreground">No company record found.</p>;

  if (lists.length === 0 && rules.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No filing structure is loaded for this company. Load it with <code>seed_company_reference()</code>.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-muted-foreground">
        The approved folders, codes and numbering from OPC-MGT-STD-001. Read-only here; every change is recorded in
        Administration &gt; Audit Logs.
      </p>

      <Section title="Numbering rules" hint={`Examples for ${year}. A number is never reused.`}>
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Item</th>
              <th className="px-3 py-2 font-medium">Pattern</th>
              <th className="px-3 py-2 font-medium">Example</th>
              <th className="px-3 py-2 font-medium">Counter</th>
            </tr>
          </thead>
          <tbody>
            {sortedRules.map((r) => (
              <tr key={r.id} className="border-t border-border">
                <td className="px-3 py-2">{NUMBERING_ENTITY_LABELS[r.entity] ?? r.entity}</td>
                <td className="px-3 py-2 font-mono text-xs">{r.pattern}</td>
                <td className="px-3 py-2 font-mono text-xs">{numberingExample(r, company, year)}</td>
                <td className="px-3 py-2 text-muted-foreground">
                  {r.reset === "yearly" ? "Restarts each year" : "Never restarts"}
                  {!r.is_active && <Badge variant="outline" className="ml-2">Inactive</Badge>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      {REFERENCE_LIST_KEYS.map((key) => {
        const rows = grouped[key];
        if (rows.length === 0) return null;
        const showOwner = SHOW_OWNER.includes(key);
        return (
          <Section key={key} title={`${REFERENCE_LIST_LABELS[key].title} (${rows.length})`} hint={REFERENCE_LIST_LABELS[key].hint}>
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="w-56 px-3 py-2 font-medium">Code</th>
                  <th className="px-3 py-2 font-medium">What goes here</th>
                  {showOwner && <th className="w-28 px-3 py-2 font-medium">Department</th>}
                  {showOwner && <th className="w-36 px-3 py-2 font-medium">Module</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-t border-border">
                    <td className="px-3 py-2 font-mono text-xs">
                      {row.code}
                      {!row.is_active && <Badge variant="outline" className="ml-2">Inactive</Badge>}
                    </td>
                    <td className="px-3 py-2">
                      {row.label}
                      {row.description && <span className="block text-xs text-muted-foreground">{row.description}</span>}
                    </td>
                    {showOwner && <td className="px-3 py-2 font-mono text-xs">{row.department_code ?? "-"}</td>}
                    {showOwner && <td className="px-3 py-2 text-xs text-muted-foreground">{row.module_key ?? "-"}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        );
      })}
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-border">
      <div className="border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <div className="overflow-x-auto">{children}</div>
    </section>
  );
}
