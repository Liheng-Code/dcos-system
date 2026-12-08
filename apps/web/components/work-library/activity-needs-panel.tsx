"use client";

// "What it needs" on the activity page (Planning › Work Library › activity): the Work Library side of one
// activity: its details, the method statements, materials, coordination, shop drawings, resources, T&C and
// procurement package it needs, and the BOQ items it covers. Same data and editing as the Work Library dialog
// (shared through use-activity-detail.ts). Core: Planning imports it, it never imports Planning internals.

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { createClient } from "@/lib/supabase/client";
import { listCsiDivisions, listCsiSections, type CsiDivision, type CsiSection } from "@/lib/csi-divisions";
import { canManageLibraries } from "@/lib/work-library/work-library-service";
import { ActivityDetailsTab } from "./activity-details-tab";
import { ActivityBoqsTab } from "./activity-boqs-tab";
import { useActivityDetail } from "./use-activity-detail";

export function ActivityNeedsPanel({ activityId, onChanged }: { activityId: string; onChanged?: () => void }) {
  const db = useMemo(() => createClient(), []);
  const [canManage, setCanManage] = useState(false);
  const [divisions, setDivisions] = useState<CsiDivision[]>([]);
  const [sections, setSections] = useState<CsiSection[]>([]);
  const [tab, setTab] = useState("details");
  const changed = onChanged ?? (() => {});
  const { detail, loadError, load, form, editing, setEditing, saving, save, editable, imageUrl, imageLoading, uploadImage, refreshCounts } =
    useActivityDetail(db, activityId, changed);

  useEffect(() => {
    void canManageLibraries(db).then(setCanManage);
    listCsiDivisions(db).then(setDivisions).catch(() => setDivisions([]));
    listCsiSections(db).then(setSections).catch(() => setSections([]));
  }, [db]);

  if (loadError) {
    return (
      <div className="space-y-2 rounded-md border border-dashed border-border p-8 text-center text-sm">
        <p className="text-destructive">{loadError}</p>
        <Button size="sm" variant="outline" onClick={() => void load()}>Retry</Button>
      </div>
    );
  }
  if (!detail) return <div className="space-y-3"><Skeleton className="h-9 w-full" /><Skeleton className="h-40 w-full" /></div>;

  return (
    <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TabsList className="w-fit">
          <TabsTrigger value="details">Details and requirements</TabsTrigger>
          <TabsTrigger value="boqs">BOQ items ({detail.workItemCount})</TabsTrigger>
        </TabsList>
        {canManage && tab === "details" && (
          <Button type="submit" form="activity-needs-form" size="sm" disabled={!form.formState.isDirty || saving}>
            {saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Save changes
          </Button>
        )}
      </div>
      <TabsContent value="details" className="pt-3">
        <form id="activity-needs-form" onSubmit={form.handleSubmit(save)} noValidate>
          <ActivityDetailsTab
            db={db} masterId={detail.master.id} imageLoading={imageLoading} editing={editing} onToggleEdit={() => setEditing((e) => !e)}
            form={form} divisions={divisions} sections={sections} status={detail.master.status} versionedEditable={editable}
            canEdit={canManage} imageUrl={imageUrl} onUploadImage={uploadImage}
          />
        </form>
      </TabsContent>
      <TabsContent value="boqs" className="pt-3">
        <ActivityBoqsTab
          db={db} masterId={detail.master.id} editable={editable} canManage={canManage}
          onLinksChanged={() => { void refreshCounts(); changed(); }}
        />
      </TabsContent>
    </Tabs>
  );
}
