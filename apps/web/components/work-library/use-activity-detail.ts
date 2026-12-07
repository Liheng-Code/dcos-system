"use client";

// One activity's Work Library details (name, unit, CSI, crew, image…) with its edit form and save. Shared by the
// Work Library dialog (activity-detail-dialog.tsx) and the "What it needs" tab of the activity page
// (activity-needs-panel.tsx), so both load and save the same way.

import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import {
  getMasterDetail, getMasterImageUrl, updateMasterDetails, uploadMasterImage,
  type MasterDetail, type MasterDetailsPatch,
} from "@/lib/work-library/work-library-service";
import type { ActivityType } from "@/lib/work-library/activity-database-import";
import { detailsSchema, type DetailsValues } from "./activity-details-tab";
import { errorMessage } from "./work-library-shared";

const num = (s: string): number | null => (s.trim() === "" ? null : Number(s));
const str = (v: number | null): string => (v === null ? "" : String(v));

function toValues(d: MasterDetail): DetailsValues {
  const m = d.master;
  return {
    name: m.name, description: m.description ?? "", default_unit: m.default_unit ?? "", activity_type: m.activity_type ?? "",
    visible_code: m.visible_code ?? "", trade: m.trade ?? "", csi_division_code: m.csi_division_code ?? "", csi_section_code: m.csi_section_code ?? "",
    min_pct: str(m.min_duration_pct), max_pct: str(m.max_duration_pct), crew_size: str(m.crew_size), hours_per_day: str(m.hours_per_day),
    self_performed: m.self_performed ?? false,
  };
}

const EMPTY: DetailsValues = {
  name: "", description: "", default_unit: "", activity_type: "", visible_code: "", trade: "", csi_division_code: "", csi_section_code: "",
  min_pct: "", max_pct: "", crew_size: "", hours_per_day: "8", self_performed: false,
};

/** onChanged: something was saved, so lists behind the view should refresh. */
export function useActivityDetail(db: SupabaseClient, activityId: string, onChanged: () => void) {
  const [detail, setDetail] = useState<MasterDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageLoading, setImageLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  const form = useForm<DetailsValues>({ resolver: zodResolver(detailsSchema), defaultValues: EMPTY });

  const load = useCallback(async () => {
    try {
      const d = await getMasterDetail(db, activityId);
      if (!d) { setLoadError("Activity not found. It may have been deleted."); return; }
      setDetail(d);
      setLoadError(null);
      form.reset(toValues(d));
      setImageLoading(!!d.master.image_path);
      try { setImageUrl(await getMasterImageUrl(db, d.master.image_path)); } finally { setImageLoading(false); }
    } catch (e) { setLoadError(errorMessage(e, "Failed to load the activity")); }
  }, [db, activityId, form]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- load() sets state after awaiting
  useEffect(() => { void load(); }, [load]);

  const editable = detail?.versionedFieldsEditable ?? false;

  async function save(v: DetailsValues) {
    if (!detail) return;
    const patch: MasterDetailsPatch = {
      csi_division_code: v.csi_division_code || null,
      csi_section_code: v.csi_division_code ? v.csi_section_code || null : null,
      visible_code: v.visible_code.trim().toUpperCase() || null,
      trade: v.trade,
      // crew and working hours are planning inputs, editable at any status
      crew_size: num(v.crew_size),
      hours_per_day: num(v.hours_per_day),
      // procurement: self-performed work needs no package (not versioned)
      self_performed: v.self_performed,
    };
    if (editable) {
      patch.name = v.name;
      patch.description = v.description;
      patch.default_unit = v.default_unit;
      patch.activity_type = (v.activity_type || null) as ActivityType | null;
      patch.min_duration_pct = num(v.min_pct);
      patch.max_duration_pct = num(v.max_pct);
    }
    setSaving(true);
    try {
      await updateMasterDetails(db, detail.master.id, patch);
      toast.success("Changes saved");
      setEditing(false);
      await load();
      onChanged();
    } catch (e) {
      const msg = errorMessage(e, "Could not save");
      if (/visible code/i.test(msg)) form.setError("visible_code", { message: msg });
      else if (/section/i.test(msg)) form.setError("csi_section_code", { message: msg });
      else if (/duration/i.test(msg)) form.setError("max_pct", { message: msg });
      else if (/name/i.test(msg)) form.setError("name", { message: msg });
      toast.error(msg);
    } finally { setSaving(false); }
  }

  async function uploadImage(file: File) {
    if (!detail) return;
    try {
      await uploadMasterImage(db, detail.master.id, file);
      toast.success("Image uploaded");
      setImageLoading(true);
      try { setImageUrl(await getMasterImageUrl(db, (await getMasterDetail(db, detail.master.id))?.master.image_path ?? null)); } finally { setImageLoading(false); }
      onChanged();
    } catch (e) { toast.error(errorMessage(e, "Could not upload the image")); }
  }

  /** Re-reads the detail without resetting the form (e.g. after BOQ links change the count). */
  async function refreshCounts() {
    const d = await getMasterDetail(db, activityId);
    if (d) setDetail(d);
  }

  return { detail, loadError, load, form, editing, setEditing, saving, save, editable, imageUrl, imageLoading, uploadImage, refreshCounts };
}
