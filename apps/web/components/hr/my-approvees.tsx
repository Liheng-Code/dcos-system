"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { listMyApprovees, type Approvee } from "@/lib/hr/approval-chain";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/** Whose leave and overtime requests come to the signed-in user. Hidden when nobody's do. */
export function MyApprovees() {
  const [people, setPeople] = useState<Approvee[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listMyApprovees(createClient()).then(setPeople).catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <p className="text-sm text-status-blocked-fg">Could not load the people you approve: {error}</p>;
  if (people.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>People I approve ({people.length})</CardTitle>
        <p className="text-sm text-muted-foreground">
          Their leave and overtime requests come to you. Contact HR if someone is missing or should not be here.
        </p>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-border text-left text-muted-foreground">
            <tr>
              <th className="py-2 pr-4 font-medium">Employee</th>
              <th className="py-2 pr-4 font-medium">Position</th>
              <th className="py-2 pr-4 font-medium">Department</th>
              <th className="py-2 font-medium">My step</th>
            </tr>
          </thead>
          <tbody>
            {people.map((person) => (
              <tr key={person.employee_id} className="border-b border-border last:border-0">
                <td className="py-2 pr-4 font-medium">{person.full_name}</td>
                <td className="py-2 pr-4">{person.position_name ?? "—"}</td>
                <td className="py-2 pr-4">{person.department_name ?? "—"}</td>
                <td className="py-2">
                  <Badge variant="outline">{person.step === "first" ? "First approval" : "Final approval"}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}
