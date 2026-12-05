"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { OrgDepartment, OrgPosition } from "@/lib/organization/org-structure";
import { listOrgDepartments, listOrgPeople, listOrgPositions } from "@/lib/organization/org-structure-service";

export interface OrgPerson {
  id: string;
  full_name: string | null;
  department_id: string | null;
  position_id: string | null;
}

export interface OrgData {
  departments: OrgDepartment[];
  positions: OrgPosition[];
  people: OrgPerson[];
  staffByDepartment: Map<string, number>;
  staffByPosition: Map<string, number>;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

function countBy(people: OrgPerson[], key: "department_id" | "position_id"): Map<string, number> {
  const out = new Map<string, number>();
  for (const p of people) {
    const id = p[key];
    if (id) out.set(id, (out.get(id) ?? 0) + 1);
  }
  return out;
}

/** Departments, positions and people, loaded together in one round. */
export function useOrgData(): OrgData {
  const [departments, setDepartments] = useState<OrgDepartment[]>([]);
  const [positions, setPositions] = useState<OrgPosition[]>([]);
  const [people, setPeople] = useState<OrgPerson[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setError(null);
    const [d, p, s] = await Promise.all([listOrgDepartments(), listOrgPositions(), listOrgPeople()]);
    const err = d.error ?? p.error ?? s.error;
    if (err) {
      setError(err.message);
    } else {
      setDepartments(d.data ?? []);
      setPositions(p.data ?? []);
      setPeople(s.data ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    // Fetch on mount, as the other administration list pages do.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
  }, [reload]);

  const staffByDepartment = useMemo(() => countBy(people, "department_id"), [people]);
  const staffByPosition = useMemo(() => countBy(people, "position_id"), [people]);

  return { departments, positions, people, staffByDepartment, staffByPosition, loading, error, reload };
}
