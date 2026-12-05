"use client";

import { useMemo } from "react";
import { Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { AUTHORITY_LEVEL_LABELS, type OrgDepartment, type OrgPosition } from "@/lib/organization/org-structure";
import type { OrgData } from "./use-org-data";

// WP3: organisation chart. Departments as a tree (who reports to whom), each card showing its head position,
// the modules it owns, its positions and staff. Active records only.

interface CardContext {
  positionById: Map<string, OrgPosition>;
  positionsByDept: Map<string, OrgPosition[]>;
  peopleByPosition: Map<string, string[]>;
  staffByDepartment: Map<string, number>;
}

interface Node {
  dept: OrgDepartment;
  children: Node[];
}

export function OrgChart({ data }: { data: OrgData }) {
  const { departments, positions, people, staffByDepartment } = data;

  const roots = useMemo(() => {
    const active = departments.filter((d) => d.is_active);
    const ids = new Set(active.map((d) => d.id));
    const byParent = new Map<string | null, OrgDepartment[]>();
    for (const d of active) {
      const key = d.parent_id && ids.has(d.parent_id) ? d.parent_id : null;
      byParent.set(key, [...(byParent.get(key) ?? []), d]);
    }
    const build = (parent: string | null, seen: Set<string>): Node[] =>
      (byParent.get(parent) ?? [])
        .filter((d) => !seen.has(d.id))
        .sort((a, b) => a.sort_order - b.sort_order || a.department_code.localeCompare(b.department_code))
        .map((d) => ({ dept: d, children: build(d.id, new Set([...seen, d.id])) }));
    return build(null, new Set());
  }, [departments]);

  const positionsByDept = useMemo(() => {
    const out = new Map<string, OrgPosition[]>();
    for (const p of positions.filter((x) => x.is_active)) out.set(p.department_id, [...(out.get(p.department_id) ?? []), p]);
    return out;
  }, [positions]);
  const positionById = useMemo(() => new Map(positions.map((p) => [p.id, p])), [positions]);
  const peopleByPosition = useMemo(() => {
    const out = new Map<string, string[]>();
    for (const p of people) if (p.position_id) out.set(p.position_id, [...(out.get(p.position_id) ?? []), p.full_name ?? "—"]);
    return out;
  }, [people]);

  const activeCount = departments.filter((d) => d.is_active).length;
  const ctx: CardContext = { positionById, positionsByDept, peopleByPosition, staffByDepartment };

  if (roots.length === 0) return <p className="text-sm text-muted-foreground">No active departments.</p>;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        {`${activeCount} active departments.`} Each line shows who the department reports to; the head position&apos;s holder is named
        when one is assigned.
      </p>
      <ul className="flex max-w-4xl flex-col gap-2">
        {roots.map((n) => (
          <Card key={n.dept.id} node={n} depth={0} ctx={ctx} />
        ))}
      </ul>
    </div>
  );
}

function Card({ node, depth, ctx }: { node: Node; depth: number; ctx: CardContext }) {
  const { positionById, positionsByDept, peopleByPosition, staffByDepartment } = ctx;
  const d = node.dept;
  const head = d.head_position_id ? positionById.get(d.head_position_id) : undefined;
  const others = (positionsByDept.get(d.id) ?? []).filter((p) => p.id !== d.head_position_id);
  const holders = head ? peopleByPosition.get(head.id) ?? [] : [];
  return (
    <li className="relative">
      <div className={cn("rounded-lg border border-border bg-card p-3", depth === 0 && "border-primary/40")}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold">
              <span className="mr-2 font-mono text-xs text-muted-foreground">{d.department_code}</span>
              {d.department_name}
            </p>
            {head && (
              <p className="text-xs text-muted-foreground">
                Head: <span className="text-foreground">{head.position_name}</span>
                {head.authority_level && ` (${AUTHORITY_LEVEL_LABELS[head.authority_level].split(" ")[0]})`}
                {" · "}
                {holders.length ? holders.join(", ") : "vacant"}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {d.mcodes.map((m) => (
              <Badge key={m} variant="outline" className="font-mono">{m}</Badge>
            ))}
            <span className="flex items-center gap-1 text-xs text-muted-foreground" title="Staff">
              <Users className="h-3.5 w-3.5" />
              {staffByDepartment.get(d.id) ?? 0}
            </span>
          </div>
        </div>
        {others.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {others.map((p) => (
              <li key={p.id} className="rounded-md bg-muted px-2 py-0.5 text-xs">
                {p.position_name}
                {p.reports_to_position_id && positionById.get(p.reports_to_position_id) && (
                  <span className="text-muted-foreground"> → {positionById.get(p.reports_to_position_id)?.position_name}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {node.children.length > 0 && (
        <ul className="ml-5 mt-2 flex flex-col gap-2 border-l border-border pl-4">
          {node.children.map((c) => (
            <Card key={c.dept.id} node={c} depth={depth + 1} ctx={ctx} />
          ))}
        </ul>
      )}
    </li>
  );
}
