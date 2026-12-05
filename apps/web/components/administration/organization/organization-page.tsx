"use client";

import { Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DepartmentsPage } from "@/components/administration/departments-page";
import { OrgChart } from "./org-chart";
import { PositionsTab } from "./positions-tab";
import { useOrgData } from "./use-org-data";

// WP3: Administration > Departments. One load feeds the chart, the departments list and the positions list.
export function OrganizationPage() {
  const data = useOrgData();

  if (data.loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (data.error) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border py-20 text-center">
        <p className="text-sm text-destructive">{data.error}</p>
        <Button variant="outline" size="sm" onClick={() => void data.reload()}>
          <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
          Retry
        </Button>
      </div>
    );
  }

  return (
    <Tabs defaultValue="chart">
      <TabsList>
        <TabsTrigger value="chart">Organisation chart</TabsTrigger>
        <TabsTrigger value="departments">Departments ({data.departments.filter((d) => d.is_active).length})</TabsTrigger>
        <TabsTrigger value="positions">Positions ({data.positions.filter((p) => p.is_active).length})</TabsTrigger>
      </TabsList>
      <TabsContent value="chart" className="pt-2">
        <OrgChart data={data} />
      </TabsContent>
      <TabsContent value="departments" className="pt-2">
        <DepartmentsPage data={data} />
      </TabsContent>
      <TabsContent value="positions" className="pt-2">
        <PositionsTab data={data} />
      </TabsContent>
    </Tabs>
  );
}
