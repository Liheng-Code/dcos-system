"use client";

import { useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import {
  AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Loader2, Package, Upload, Zap,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { downloadCsv } from "@/lib/csv-export";
import {
  parseSimpleMaterialSheet, type SimpleMaterialExtras, type SimpleMaterialRow, type ImportIssue,
} from "@/components/qs/dwl-import-lib";
import {
  ATTRIBUTE_FIELDS, STATUS_LABEL, cellId, classifyMaterialRows, isCellSelectedByDefault, isRowSelectable,
  isRowSelectedByDefault, loadMaterialCatalogSnapshot, resolveBudgetCodeId, resolveCategory,
  type CellChange, type ClassifiedMaterialRow, type MaterialRowStatus,
} from "@/components/qs/dwl-material-import-compare";
import { dwlCreateMaterial, insertDwlMaterialAttribute, insertDwlResourcePrice, updateDwlMaterialAttributesByResourceId, updateDwlResourceById } from "@/lib/qs/qs-queries";

const STATUS_CLASS: Record<MaterialRowStatus, string> = {
  new: "border-status-draft-line bg-status-draft-bg text-status-draft-fg",
  update: "border-line-hairline bg-tone-neutral-bg text-tone-neutral-fg",
  incomplete: "border-status-complete-line bg-status-complete-bg text-status-complete-fg",
  possible_duplicate: "border-status-atrisk-line bg-status-atrisk-bg text-status-atrisk-fg",
  unchanged: "border-border bg-muted text-muted-foreground",
  invalid: "border-status-blocked-line bg-status-blocked-bg text-status-blocked-fg",
};

const CHANGE_KIND_LABEL: Record<CellChange["kind"], string> = { fill: "fills empty", change: "overwrites", price: "new price" };

// Column order = the Material Register (docs/.../16-Material Register.md). Code
// may be left blank for a new material: the system assigns it. Supplier and
// price belong to the price record, so only an Effective Cost is imported.
const TEMPLATE_COLUMNS = [
  "Code", "Name", "Category", "Type", "Specification", "Standard", "Grade", "Size", "Thickness", "Density",
  "Compressive Strength", "Colour / Finish", "Unit", "Effective Date", "Cost Code", "Brand", "Manufacturer",
  "Discipline", "Application", "Effective Cost",
];

type SimpleMaterialSeed = Omit<SimpleMaterialRow, "_row" | keyof SimpleMaterialExtras> & Partial<SimpleMaterialExtras>;
const NO_EXTRAS: SimpleMaterialExtras = {
  material_type: null, dimension: null, thickness: null, density: null, compressive_strength: null,
  color_finish: null, manufacturer: null, effective_date: null,
};

// The 25-material ceiling systems reference set (same materials already
// seeded as M-CLG-001..025 by 20260910000010_dwl_seed_ceiling_materials.sql)
// — shown here in the Material Master template's own column shape so it
// doubles as both a downloadable worked example and the "Instant 1-Click
// Load" dataset. Cost Code values are the CSI-style codes from the source
// export; they only apply if they happen to match an existing
// public.budget_codes.code — this repo's budget codes use a different
// lettered scheme, so in practice they are carried on the row but not
// linked (see importSimpleMaterials()).
const CEILING_MATRIX: SimpleMaterialSeed[] = [
  { code: "MAT-CEIL-001", legacy_code: "MAT-CL-001", material_name: "Gypsum Board Suspended Ceiling", category_text: "Finishes - Ceiling", tech_spec_summary: null, standard: "ASTM C1396 / EN 520", grade: "Standard Commercial", brand: "Gyproc / Knauf", discipline: "Architectural", unit: "m2", cost_code_text: "09.51.13", application_scope: null, effective_cost: null },
  { code: "MAT-CEIL-002", legacy_code: "MAT-CL-002", material_name: "Gypsum Board Direct-Fixed Ceiling", category_text: "Finishes - Ceiling", tech_spec_summary: null, standard: "ASTM C1396 / EN 520", grade: "Standard Residential", brand: "Gyproc / USG Boral", discipline: "Architectural", unit: "m2", cost_code_text: "09.51.14", application_scope: null, effective_cost: null },
  { code: "MAT-CEIL-003", legacy_code: "MAT-CL-003", material_name: "Moisture-Resistant Gypsum Ceiling", category_text: "Finishes - Ceiling", tech_spec_summary: null, standard: "ASTM C1396 Type H / EN 520 Type H2", grade: "Moisture-Resistant (Green Board)", brand: "Gyproc AquaROC / Knauf Hydro", discipline: "Architectural", unit: "m2", cost_code_text: "09.51.15", application_scope: null, effective_cost: null },
  { code: "MAT-CEIL-004", legacy_code: "MAT-CL-004", material_name: "Fire-Rated Gypsum Ceiling", category_text: "Finishes - Ceiling", tech_spec_summary: null, standard: "ASTM E119 / BS 476 Part 22 / EN 520 Type F", grade: "Fire-Shield Type X (1hr/2hr FR)", brand: "Gyproc FireLine / Promat Masterboard", discipline: "Architectural", unit: "m2", cost_code_text: "09.51.16", application_scope: null, effective_cost: null },
  { code: "MAT-CEIL-005", legacy_code: "MAT-CL-005", material_name: "Cement Board Ceiling", category_text: "Finishes - Ceiling", tech_spec_summary: null, standard: "ASTM C1186 / EN 12467 Class 1", grade: "Grade 1 Exterior / Wet Duty", brand: "SCG SmartBoard / James Hardie HardieBacker", discipline: "Architectural", unit: "m2", cost_code_text: "09.51.17", application_scope: null, effective_cost: null },
  { code: "MAT-CEIL-006", legacy_code: "MAT-CL-006", material_name: "Mineral Fiber Acoustic Tile", category_text: "Finishes - Ceiling", tech_spec_summary: null, standard: "ASTM E1264 Type III / EN 13964", grade: "Acoustic Commercial Grade (NRC 0.70)", brand: "Armstrong Fine Fissured / USG Radar", discipline: "Architectural", unit: "m2", cost_code_text: "09.51.23", application_scope: null, effective_cost: null },
  { code: "MAT-CEIL-007", legacy_code: "MAT-CL-007", material_name: "Metal Lay-In Ceiling", category_text: "Finishes - Ceiling", tech_spec_summary: null, standard: "EN 13964 / ASTM C635", grade: "Architectural Grade Aluminum 3003-H14", brand: "Hunter Douglas / Durlum", discipline: "Architectural", unit: "m2", cost_code_text: "09.51.33", application_scope: null, effective_cost: null },
  { code: "MAT-CEIL-008", legacy_code: "MAT-CL-008", material_name: "Metal Clip-In Ceiling", category_text: "Finishes - Ceiling", tech_spec_summary: null, standard: "EN 13964 Class A1 Fire Safe", grade: "Concealed Carrier System", brand: "Armstrong MetalClip / SAS International", discipline: "Architectural", unit: "m2", cost_code_text: "09.51.34", application_scope: null, effective_cost: null },
  { code: "MAT-CEIL-009", legacy_code: "MAT-CL-009", material_name: "Metal Hook-On Ceiling", category_text: "Finishes - Ceiling", tech_spec_summary: null, standard: "EN 13964 / BS 8290", grade: "High-Traffic Heavy Commercial", brand: "Hunter Douglas / Lindner Group", discipline: "Architectural", unit: "m2", cost_code_text: "09.51.35", application_scope: null, effective_cost: null },
  { code: "MAT-CEIL-010", legacy_code: "MAT-CL-010", material_name: "Aluminium Linear Ceiling", category_text: "Finishes - Ceiling", tech_spec_summary: null, standard: "ASTM B209 / EN 13964", grade: "Roll-Formed Aluminum Alloy 3005", brand: "Hunter Douglas Luxalon / Alucobond", discipline: "Architectural", unit: "m2", cost_code_text: "09.51.36", application_scope: null, effective_cost: null },
  { code: "MAT-CEIL-011", legacy_code: "MAT-CL-011", material_name: "Aluminium Strip Ceiling", category_text: "Finishes - Ceiling", tech_spec_summary: null, standard: "AAMA 2605 / EN 13964 Wind Load Tested", grade: "Exterior Wind-Load Tested PVDF", brand: "Hunter Douglas Luxalon Exterior", discipline: "Architectural", unit: "m2", cost_code_text: "09.51.37", application_scope: null, effective_cost: null },
  { code: "MAT-CEIL-012", legacy_code: "MAT-CL-012", material_name: "Aluminium Baffle Ceiling", category_text: "Finishes - Ceiling", tech_spec_summary: null, standard: "ASTM B221 / EN 13964", grade: "Architectural Extrusion 6063-T5", brand: "Armstrong Metal Baffles / Hunter Douglas", discipline: "Architectural", unit: "m2", cost_code_text: "09.51.38", application_scope: null, effective_cost: null },
  { code: "MAT-CEIL-013", legacy_code: "MAT-CL-013", material_name: "Metal Baffle Ceiling", category_text: "Finishes - Ceiling", tech_spec_summary: null, standard: "ASTM C423 / ISO 354 Sound Absorption", grade: "Sound Absorption NRC >= 0.85", brand: "Ecophon / SAS Baffle 500", discipline: "Architectural", unit: "m2", cost_code_text: "09.51.39", application_scope: null, effective_cost: null },
  { code: "MAT-CEIL-014", legacy_code: "MAT-CL-014", material_name: "Open Cell / Open Grid Ceiling", category_text: "Finishes - Ceiling", tech_spec_summary: null, standard: "EN 13964 Class A1 Fire Safe", grade: "Open Cell Monolithic Grid", brand: "Durlum Open Sky / Hunter Douglas Cell", discipline: "Architectural", unit: "m2", cost_code_text: "09.51.40", application_scope: null, effective_cost: null },
  { code: "MAT-CEIL-015", legacy_code: "MAT-CL-015", material_name: "Expanded Metal Ceiling", category_text: "Finishes - Ceiling", tech_spec_summary: null, standard: "DIN 791 / EN 13964", grade: "Architectural Mesh Grade", brand: "Lindner Mesh / Durlum Rhomboid", discipline: "Architectural", unit: "m2", cost_code_text: "09.51.41", application_scope: null, effective_cost: null },
  { code: "MAT-CEIL-016", legacy_code: "MAT-CL-016", material_name: "PVC Panel Ceiling", category_text: "Finishes - Ceiling", tech_spec_summary: null, standard: "ASTM D1784 / ISO 9001", grade: "Waterproof Rigid PVC Class 1", brand: "Plastik Ceiling / Everbuild", discipline: "Architectural", unit: "m2", cost_code_text: "09.51.42", application_scope: null, effective_cost: null },
  { code: "MAT-CEIL-017", legacy_code: "MAT-CL-017", material_name: "Wood Panel Ceiling", category_text: "Finishes - Ceiling", tech_spec_summary: null, standard: "EN 13986 / ASTM E84 Class A Flame Spread", grade: "Architectural Premium Wood Veneer", brand: "Armstrong WoodWorks / Decoustics", discipline: "Architectural", unit: "m2", cost_code_text: "09.51.43", application_scope: null, effective_cost: null },
  { code: "MAT-CEIL-018", legacy_code: "MAT-CL-018", material_name: "Wood Slat Ceiling", category_text: "Finishes - Ceiling", tech_spec_summary: null, standard: "FSC Certified 100% / ASTM E84", grade: "Select Grade Solid Hardwood Slats", brand: "Gustafs Linear Rib / AcousticWood", discipline: "Architectural", unit: "m2", cost_code_text: "09.51.44", application_scope: null, effective_cost: null },
  { code: "MAT-CEIL-019", legacy_code: "MAT-CL-019", material_name: "Acoustic Wood Ceiling", category_text: "Finishes - Ceiling", tech_spec_summary: null, standard: "ISO 354 / EN 13964 / ASTM C423", grade: "High Acoustic Performance (NRC 0.80+)", brand: "Topakustik / Decoustics Quadrillo", discipline: "Architectural", unit: "m2", cost_code_text: "09.51.45", application_scope: null, effective_cost: null },
  { code: "MAT-CEIL-020", legacy_code: "MAT-CL-020", material_name: "Acoustic Fabric Ceiling", category_text: "Finishes - Ceiling", tech_spec_summary: null, standard: "ASTM C423 NRC 0.90 / BS 476 Part 7 Class 1", grade: "Seamless Architectural Fabric System", brand: "BASWA Acoustic / Clipso Acoustic", discipline: "Architectural", unit: "m2", cost_code_text: "09.51.46", application_scope: null, effective_cost: null },
  { code: "MAT-CEIL-021", legacy_code: "MAT-CL-021", material_name: "Stretch Ceiling", category_text: "Finishes - Ceiling", tech_spec_summary: null, standard: "EN 14716 / NF P 92-507 (M1 Fire Rating)", grade: "Flame Retardant M1 / Class 0", brand: "Barrisol / Newmat", discipline: "Architectural", unit: "m2", cost_code_text: "09.51.47", application_scope: null, effective_cost: null },
  { code: "MAT-CEIL-022", legacy_code: "MAT-CL-022", material_name: "Decorative Feature Ceiling", category_text: "Finishes - Ceiling", tech_spec_summary: null, standard: "ASTM C1381 / BS 8212", grade: "Custom Fabricated Architectural GRG", brand: "Formglas / Architectural Precast Co.", discipline: "Architectural", unit: "m2", cost_code_text: "09.51.48", application_scope: null, effective_cost: null },
  { code: "MAT-CEIL-023", legacy_code: "MAT-CL-023", material_name: "Acoustic Cloud Ceiling", category_text: "Finishes - Ceiling", tech_spec_summary: null, standard: "ASTM E1264 / ISO 354 Sabin Absorption", grade: "Free-Hanging Cloud Absorber (High Sabin)", brand: "Armstrong SoundScapes / Ecophon Solo", discipline: "Architectural", unit: "m2", cost_code_text: "09.51.49", application_scope: null, effective_cost: null },
  { code: "MAT-CEIL-024", legacy_code: "MAT-CL-024", material_name: "Exposed Structure Ceiling", category_text: "Finishes - Ceiling", tech_spec_summary: null, standard: "ASTM E84 / SSPC-SP 13 Concrete Preparation", grade: "Industrial Loft Architectural Finish", brand: "K-13 Acoustic Thermal / PPG Architectural", discipline: "Architectural", unit: "m2", cost_code_text: "09.51.50", application_scope: null, effective_cost: null },
  { code: "MAT-CEIL-025", legacy_code: "MAT-CL-025", material_name: "Exposed MEP Ceiling", category_text: "Finishes - Ceiling", tech_spec_summary: null, standard: "SMACNA / ASHRAE 90.1 Architectural Exposed Ductwork", grade: "Coordinated Architectural MEP Plenum", brand: "System Coordinated MEP Specification", discipline: "Architectural", unit: "m2", cost_code_text: "09.51.51", application_scope: null, effective_cost: null },
];

function rowsToAoa(rows: SimpleMaterialSeed[]): (string | number)[][] {
  return [
    TEMPLATE_COLUMNS,
    ...rows.map((s) => {
      const r = { ...NO_EXTRAS, ...s };
      return [
        r.legacy_code ?? r.code, r.material_name, r.category_text ?? "", r.material_type ?? "", r.tech_spec_summary ?? "",
        r.standard ?? "", r.grade ?? "", r.dimension ?? "", r.thickness ?? "", r.density ?? "", r.compressive_strength ?? "",
        r.color_finish ?? "", r.unit, r.effective_date ?? "", r.cost_code_text ?? "", r.brand ?? "", r.manufacturer ?? "",
        r.discipline ?? "", r.application_scope ?? "", r.effective_cost ?? "",
      ];
    }),
  ];
}

function downloadXlsx(filename: string, aoa: (string | number)[][]) {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = TEMPLATE_COLUMNS.map((c) => ({ wch: Math.max(c.length + 2, 14) }));
  XLSX.utils.book_append_sheet(wb, ws, "Material Master");
  XLSX.writeFile(wb, filename);
}

// Code is blank on purpose: a new material gets its code from the system.
const EXAMPLE_ROW: SimpleMaterialSeed = {
  code: "", legacy_code: null, material_name: "Red Clay Hollow Bricks (4-Hole 80×80×180 mm)",
  category_text: "Masonry & Plaster",
  material_type: "Hollow Clay Brick – 4 Hole",
  tech_spec_summary: "Machine-made fired red clay hollow brick; 4 vertical holes; suitable for non-load-bearing masonry",
  standard: "Project Specification / Manufacturer Technical Data", grade: null,
  dimension: "80 × 80 × 180 mm", thickness: null, density: "~1,000–1,400 kg/m³", compressive_strength: "~5–10 MPa",
  color_finish: "Natural Red Clay / Fired Finish", effective_date: new Date().toISOString().slice(0, 10),
  brand: null, manufacturer: null, discipline: "Architectural", unit: "pcs", cost_code_text: null,
  application_scope: "Internal / external partitions", effective_cost: null,
};

interface ImportResult { resourcesInserted: number; resourcesSkipped: number; attrsInserted: number; attrsSkipped: number; pricesInserted: number; failed: number; errors: string[]; }

async function importSimpleMaterials(
  supabase: ReturnType<typeof createClient>,
  rows: SimpleMaterialRow[],
  tenantId: string,
  userId: string | null
): Promise<ImportResult> {
  // Re-read the catalog at write time (not the preview's snapshot) so a
  // material added by someone else since the preview is still skipped.
  const snapshot = await loadMaterialCatalogSnapshot(supabase);
  const codeToId = new Map<string, string>();
  for (const m of snapshot.materials) codeToId.set(m.code, m.id);
  // Match on legacy_code too, not just the current code — the code column
  // was standardized 2026-09-15 (20260910000030_dwl_material_code_
  // standardize.sql), so a template/matrix row's `code` value may no
  // longer be a resource's *current* code even though the material
  // already exists; without this, re-running an import (or "Instant
  // 1-Click Load") would create a duplicate resource under a stale code.
  const legacyToId = new Map<string, string>();
  const attrSet = new Set<string>();
  for (const m of snapshot.materials) {
    if (m.hasAttributes) attrSet.add(m.id);
    if (m.legacy_code) legacyToId.set(m.legacy_code, m.id);
  }

  const result: ImportResult = { resourcesInserted: 0, resourcesSkipped: 0, attrsInserted: 0, attrsSkipped: 0, pricesInserted: 0, failed: 0, errors: [] };

  for (const row of rows) {
    const label = row.code || row.material_name;
    const existing = (row.code ? codeToId.get(row.code) ?? legacyToId.get(row.code) : undefined)
      ?? (row.legacy_code ? legacyToId.get(row.legacy_code) : undefined);
    const cat = resolveCategory(snapshot, row.category_text);
    const budgetCodeId = resolveBudgetCodeId(snapshot, row.cost_code_text);
    const description = row.standard ? `${row.material_name} (${row.standard})` : row.material_name;
    let rid = existing;

    if (!rid) {
      // New material: the database assigns the code and refuses an exact-spec
      // duplicate (dwl_create_material). A code in the file is kept only as legacy_code.
      if (!cat) { result.failed++; result.errors.push(`${label}: Category is required to generate a code`); continue; }
      const { data, error } = await dwlCreateMaterial({
        material_name: row.material_name, description, unit: row.unit, category_id: cat.id,
        application_element: cat.specific_element, discipline: row.discipline, standard: row.standard, grade: row.grade,
        material_type: row.material_type, dimension: row.dimension, thickness: row.thickness, density: row.density,
        compressive_strength: row.compressive_strength, color_finish: row.color_finish, brand: row.brand,
        manufacturer: row.manufacturer, effective_date: row.effective_date, tech_spec_summary: row.tech_spec_summary,
        application_scope: row.application_scope, budget_code_id: budgetCodeId, lifecycle_status: "active",
      });
      if (error || !data) {
        result.failed++;
        result.errors.push(`${label}: ${error?.message.replace(/^DUPLICATE_MATERIAL: /, "already exists as ") ?? "create failed"}`);
        continue;
      }
      const created = data as { resource_id: string; code: string };
      rid = created.resource_id;
      codeToId.set(created.code, rid); attrSet.add(rid);
      result.resourcesInserted++; result.attrsInserted++;
      const legacy = row.legacy_code ?? (row.code && row.code !== created.code ? row.code : null);
      if (legacy) await updateDwlMaterialAttributesByResourceId({ legacy_code: legacy }, rid);
    } else {
      result.resourcesSkipped++;
      if (attrSet.has(rid)) { result.attrsSkipped++; continue; }
      // Resource exists without a Material Master record ("incomplete"): add the record.
      const { error: attrErr } = await insertDwlMaterialAttribute({
        resource_id: rid, tenant_id: tenantId, material_name: row.material_name,
        discipline: row.discipline, standard: row.standard, grade: row.grade, brand: row.brand,
        manufacturer: row.manufacturer, material_type: row.material_type, dimension: row.dimension,
        thickness: row.thickness, density: row.density, compressive_strength: row.compressive_strength,
        color_finish: row.color_finish, effective_date: row.effective_date,
        tech_spec_summary: row.tech_spec_summary,
        category_id: cat?.id ?? null, application_element: cat?.specific_element ?? null,
        application_scope: row.application_scope, budget_code_id: budgetCodeId,
        legacy_code: row.legacy_code, lifecycle_status: "active", created_by: userId,
      });
      if (attrErr) { result.failed++; result.errors.push(`${label}: ${attrErr.message}`); continue; }
      attrSet.add(rid); result.attrsInserted++;
    }

    if (row.effective_cost != null && row.effective_cost > 0) {
      const { error: priceErr } = await insertDwlResourcePrice({
        tenant_id: tenantId, resource_id: rid, unit_price: row.effective_cost, currency: "USD",
        valid_from: new Date().toISOString().slice(0, 10), source_type: "market_survey", price_status: "approved",
        notes: `Imported via Material Master Excel/CSV template — Effective Cost column.`, created_by: userId,
      });
      if (priceErr) { result.failed++; result.errors.push(`${label}: price — ${priceErr.message}`); }
      else result.pricesInserted++;
    }
  }

  return result;
}

interface MaterialUpdate { resourceId: string; row: SimpleMaterialRow; changes: CellChange[]; }
interface UpdateResult { materialsUpdated: number; cellsUpdated: number; pricesInserted: number; failed: number; errors: string[]; }

// Applies the cells the QS ticked on existing materials. Text cells update
// dwl_material_attributes in place; an Effective Cost is recorded as a new
// dwl_resource_prices row, so the price history is kept.
export async function applyMaterialUpdates(
  supabase: ReturnType<typeof createClient>,
  updates: MaterialUpdate[],
  tenantId: string,
  userId: string | null
): Promise<UpdateResult> {
  const snapshot = await loadMaterialCatalogSnapshot(supabase);
  const byId = new Map(snapshot.materials.map((m) => [m.id, m]));
  const result: UpdateResult = { materialsUpdated: 0, cellsUpdated: 0, pricesInserted: 0, failed: 0, errors: [] };
  const today = new Date().toISOString().slice(0, 10);

  for (const { resourceId, row, changes } of updates) {
    const current = byId.get(resourceId);
    if (!current) { result.failed++; result.errors.push(`${row.code}: material no longer exists`); continue; }
    const keys = new Set(changes.map((c) => c.key));
    let touched = false;

    const patch: Record<string, string | null> = {};
    for (const f of ATTRIBUTE_FIELDS) if (keys.has(f.key)) patch[f.key] = row[f.key];
    if (keys.has("category")) {
      const cat = resolveCategory(snapshot, row.category_text);
      if (cat) { patch.category_id = cat.id; patch.application_element = cat.specific_element; }
    }
    if (keys.has("cost_code")) {
      const bc = resolveBudgetCodeId(snapshot, row.cost_code_text);
      if (bc) patch.budget_code_id = bc;
    }
    if (Object.keys(patch).length > 0) {
      const { error } = await updateDwlMaterialAttributesByResourceId({ ...patch, updated_by: userId, updated_at: new Date().toISOString() }, resourceId);
      if (error) { result.failed++; result.errors.push(`${row.code}: ${error.message}`); continue; }
      result.cellsUpdated += Object.keys(patch).filter((k) => k !== "application_element").length;
      touched = true;
      // Keep the resource description ("Name (Standard)") in step with the record.
      if (keys.has("material_name") || keys.has("standard")) {
        const name = keys.has("material_name") ? row.material_name : current.material_name ?? row.material_name;
        const standard = keys.has("standard") ? row.standard : current.standard;
        await updateDwlResourceById({ description: standard ? `${name} (${standard})` : name, ...(keys.has("standard") ? { spec_reference: standard } : {}) }, resourceId);
      }
    }

    if (keys.has("effective_cost") && row.effective_cost != null && row.effective_cost > 0) {
      const { error } = await insertDwlResourcePrice({
        tenant_id: tenantId, resource_id: resourceId, unit_price: row.effective_cost, currency: "USD",
        valid_from: today, source_type: "market_survey", price_status: "approved",
        notes: `Imported via Material Master Excel/CSV template — Effective Cost column (update).`, created_by: userId,
      });
      if (error) { result.failed++; result.errors.push(`${row.code}: price — ${error.message}`); }
      else { result.pricesInserted++; touched = true; }
    }
    if (touched) result.materialsUpdated++;
  }
  return result;
}

interface DwlMaterialImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tenantId: string;
  userId: string | null;
  onImported: () => void;
}

export function DwlMaterialImportDialog({ open, onOpenChange, tenantId, userId, onImported }: DwlMaterialImportDialogProps) {
  const supabase = useMemo(() => createClient(), []);
  const fileInput = useRef<HTMLInputElement>(null);

  const [fileName, setFileName] = useState("");
  const [issues, setIssues] = useState<ImportIssue[]>([]);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [updateResult, setUpdateResult] = useState<UpdateResult | null>(null);
  const [matrixLoading, setMatrixLoading] = useState(false);
  const [classified, setClassified] = useState<ClassifiedMaterialRow[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [selectedCells, setSelectedCells] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<MaterialRowStatus | "all">("all");

  const errorCount = issues.filter((i) => i.level === "error").length;
  const warnCount = issues.filter((i) => i.level === "warn").length;
  // Rows that failed validation never reach `rows`; count them by row number.
  const invalidRowCount = new Set(issues.filter((i) => i.level === "error" && i.row != null).map((i) => i.row)).size;
  const fileLevelError = issues.some((i) => i.level === "error" && i.row == null);

  const counts = useMemo(() => {
    const c: Record<MaterialRowStatus, number> = { new: 0, update: 0, incomplete: 0, possible_duplicate: 0, unchanged: 0, invalid: invalidRowCount };
    for (const r of classified) c[r.status]++;
    return c;
  }, [classified, invalidRowCount]);
  const updateRows = classified.filter((r) => r.status === "update");
  const changedCellCount = updateRows.reduce((n, r) => n + r.changes.filter((c) => c.applicable).length, 0);
  const priceChangeCount = updateRows.reduce((n, r) => n + r.changes.filter((c) => c.kind === "price").length, 0);
  const visible = filter === "all" ? classified : classified.filter((r) => r.status === filter);
  const toImport = classified.filter((r) => selected.has(r.row._row));
  const toUpdate: MaterialUpdate[] = updateRows
    .map((r) => ({ resourceId: r.match!.id, row: r.row, changes: r.changes.filter((c) => c.applicable && selectedCells.has(cellId(r.row._row, c.key))) }))
    .filter((u) => u.changes.length > 0);
  const selectedCellCount = toUpdate.reduce((n, u) => n + u.changes.length, 0);

  function reset() {
    setFileName(""); setIssues([]); setResult(null); setUpdateResult(null);
    setClassified([]); setSelected(new Set()); setSelectedCells(new Set()); setFilter("all");
    if (fileInput.current) fileInput.current.value = "";
  }

  async function onFile(file: File) {
    reset();
    setFileName(file.name);
    setParsing(true);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array", cellDates: true });
      const { rows: parsedRows, issues: parsedIssues } = parseSimpleMaterialSheet(wb);
      setIssues(parsedIssues);
      if (parsedRows.length === 0 && parsedIssues.length === 0) {
        setIssues([{ sheet: wb.SheetNames[0] ?? "(none)", row: null, level: "error", message: "No recognisable rows found." }]);
      }
      if (parsedRows.length > 0) {
        const snapshot = await loadMaterialCatalogSnapshot(supabase);
        const cls = classifyMaterialRows(parsedRows, snapshot);
        setClassified(cls);
        setSelected(new Set(cls.filter((r) => isRowSelectedByDefault(r.status)).map((r) => r.row._row)));
        setSelectedCells(new Set(cls.flatMap((r) =>
          r.status === "update" ? r.changes.filter(isCellSelectedByDefault).map((c) => cellId(r.row._row, c.key)) : [])));
      }
    } catch (e) {
      setIssues([{ sheet: file.name, row: null, level: "error", message: e instanceof Error ? e.message : "Failed to read the file." }]);
    } finally {
      setParsing(false);
    }
  }

  function toggleRow(rowNo: number, on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(rowNo); else next.delete(rowNo);
      return next;
    });
  }

  function toggleCell(id: string, on: boolean) {
    setSelectedCells((prev) => {
      const next = new Set(prev);
      if (on) next.add(id); else next.delete(id);
      return next;
    });
  }

  // Row checkbox on an update row = all of its applicable cells.
  function toggleUpdateRow(r: ClassifiedMaterialRow, on: boolean) {
    setSelectedCells((prev) => {
      const next = new Set(prev);
      for (const c of r.changes) if (c.applicable) { const id = cellId(r.row._row, c.key); if (on) next.add(id); else next.delete(id); }
      return next;
    });
  }

  function rowChecked(r: ClassifiedMaterialRow): boolean {
    if (r.status === "update") return r.changes.some((c) => c.applicable && selectedCells.has(cellId(r.row._row, c.key)));
    return selected.has(r.row._row);
  }

  function setRowChecked(r: ClassifiedMaterialRow, on: boolean) {
    if (r.status === "update") toggleUpdateRow(r, on);
    else if (isRowSelectable(r.status)) toggleRow(r.row._row, on);
  }

  const rowSelectable = (r: ClassifiedMaterialRow) => r.status === "update" || isRowSelectable(r.status);

  function downloadComparison() {
    const header = ["Row", "Code", "Name", "Unit", "Status", "Note", "Will import", "Matched code", "Matched name", "Cell", "Existing", "File", "Change type", "Apply"];
    const body: string[][] = [];
    for (const r of classified) {
      const base = [String(r.row._row), r.row.code, r.row.material_name, r.row.unit, STATUS_LABEL[r.status], r.note ?? "", rowChecked(r) ? "Yes" : "No", r.match?.code ?? "", r.match?.name ?? ""];
      if (r.changes.length === 0) { body.push([...base, "", "", "", "", ""]); continue; }
      for (const c of r.changes) {
        const apply = r.status === "update" && c.applicable && selectedCells.has(cellId(r.row._row, c.key));
        body.push([...base, c.label, c.existing, c.file, c.applicable ? c.kind : `info (${c.note ?? "not applied"})`, apply ? "Yes" : "No"]);
      }
    }
    const invalid = issues.filter((i) => i.level === "error").map((i) => [String(i.row ?? ""), "", "", "", "Invalid", "", "No", "", "", "", "", i.message, "", ""]);
    downloadCsv(`material-import-comparison-${new Date().toISOString().slice(0, 10)}.csv`, [header, ...body, ...invalid]);
  }

  async function confirmImport() {
    if (!tenantId) { toast.error("No tenant assigned to your profile — cannot import."); return; }
    if (toImport.length === 0 && toUpdate.length === 0) return;
    setImporting(true);
    try {
      const res = toImport.length > 0
        ? await importSimpleMaterials(supabase, toImport.map((r) => r.row), tenantId, userId)
        : { resourcesInserted: 0, resourcesSkipped: 0, attrsInserted: 0, attrsSkipped: 0, pricesInserted: 0, failed: 0, errors: [] };
      const upd = toUpdate.length > 0
        ? await applyMaterialUpdates(supabase, toUpdate, tenantId, userId)
        : { materialsUpdated: 0, cellsUpdated: 0, pricesInserted: 0, failed: 0, errors: [] };
      setResult(res);
      setUpdateResult(upd);
      const failed = res.failed + upd.failed;
      if (failed > 0) toast.warning(`Import finished with ${failed} failure(s). See the report.`);
      else toast.success(`Import complete — ${res.resourcesInserted} new material(s), ${upd.materialsUpdated} updated, ${res.pricesInserted + upd.pricesInserted} price(s) recorded.`);
      onImported();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Import failed.");
    } finally {
      setImporting(false);
    }
  }

  async function instantLoadMatrix() {
    if (!tenantId) { toast.error("No tenant assigned to your profile — cannot import."); return; }
    setMatrixLoading(true);
    try {
      const matrixRows: SimpleMaterialRow[] = CEILING_MATRIX.map((r, i) => ({ ...NO_EXTRAS, ...r, _row: i + 2 }));
      const res = await importSimpleMaterials(supabase, matrixRows, tenantId, userId);
      if (res.resourcesInserted === 0 && res.attrsInserted === 0) {
        toast.info("All 25 ceiling reference materials are already in your Material Master catalog.");
      } else {
        toast.success(`Ceiling reference matrix loaded — ${res.resourcesInserted} new material(s), ${res.attrsInserted} record(s) enriched.`);
      }
      if (res.failed > 0) toast.warning(`${res.failed} row(s) failed — see console.`);
      onImported();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load the reference matrix.");
    } finally {
      setMatrixLoading(false);
    }
  }

  // Invalid rows are skipped, not blocking; a file-level error (wrong template) still blocks.
  const canConfirm = (toImport.length > 0 || toUpdate.length > 0) && !fileLevelError && !importing && !parsing && !result;
  const confirmLabel = [
    toImport.length > 0 ? `${toImport.length} new` : null,
    toUpdate.length > 0 ? `${selectedCellCount} update${selectedCellCount === 1 ? "" : "s"} on ${toUpdate.length} material${toUpdate.length === 1 ? "" : "s"}` : null,
  ].filter(Boolean).join(" + ") || "nothing selected";

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) reset(); }}>
      <DialogContent className={cn("max-h-[90vh] overflow-y-auto", classified.length > 0 ? "sm:max-w-5xl" : "sm:max-w-2xl")}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-muted-foreground" /> Controlled Material Master Import (Excel / CSV)
          </DialogTitle>
          <DialogDescription>
            Upload → Validate → Compare with the catalog → Import. Leave Code blank: new materials get their code from the
            system, and a row whose spec already exists (same Category, Type, Size, Thickness, Grade, Strength, Standard and Unit)
            updates that material instead of creating a second code. Nothing is written until you confirm.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-lg border border-border p-3">
            <p className="text-sm font-medium">Download standardized template</p>
            <p className="text-xs text-muted-foreground">
              Material Register columns: {TEMPLATE_COLUMNS.join(", ")}. Code is optional (auto-assigned); Category is required for a new material.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => downloadCsv("material-master-template.csv", rowsToAoa([EXAMPLE_ROW]).map((r) => r.map(String)))}
              >
                <Upload className="h-3.5 w-3.5 rotate-180" /> Download CSV
              </Button>
              <Button variant="outline" size="sm" onClick={() => downloadXlsx("material-master-template.xlsx", rowsToAoa([EXAMPLE_ROW]))}>
                <Upload className="h-3.5 w-3.5 rotate-180" /> Download .XLSX
              </Button>
            </div>
          </div>

          <div className="rounded-lg border border-trade-finishes/40 bg-trade-finishes/60 p-3">
            <div className="flex items-start gap-3">
              <Badge className="mt-0.5 shrink-0 bg-trade-finishes text-white">CL-001 – CL-025</Badge>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-trade-finishes">Ceiling Systems Reference Matrix (25 Assemblies)</p>
                <p className="text-xs text-trade-finishes/80">
                  Pre-mapped with Gypsum, Acoustic Tiles, Metal Lay-In/Clip-In, Baffles, Wood Slats, Stretch Ceilings & Exposed MEP.
                </p>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => downloadCsv("ceiling-systems-matrix.csv", rowsToAoa(CEILING_MATRIX).map((r) => r.map(String)))}>
                Matrix CSV
              </Button>
              <Button variant="outline" size="sm" onClick={() => downloadXlsx("ceiling-systems-matrix.xlsx", rowsToAoa(CEILING_MATRIX))}>
                Matrix .XLSX
              </Button>
              <Button
                size="sm"
                
                disabled={matrixLoading || !tenantId}
                onClick={() => void instantLoadMatrix()}
              >
                {matrixLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5" />}
                Instant 1-Click Load
              </Button>
            </div>
          </div>

          <div className="rounded-lg border border-dashed border-border p-4 text-center">
            <input
              ref={fileInput}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); }}
            />
            <Package className="mx-auto h-6 w-6 text-muted-foreground/60" />
            <p className="mt-1.5 text-sm font-medium">Select an Excel (.xlsx, .xls) or CSV (.csv) file</p>
            <p className="text-xs text-muted-foreground">Both comma-delimited CSV and multi-sheet Excel files are automatically validated</p>
            <div className="mt-2.5 flex items-center justify-center gap-2">
              <Button size="sm" onClick={() => fileInput.current?.click()} disabled={parsing}>
                {parsing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                Choose File
              </Button>
              <span className="text-xs text-muted-foreground">{fileName || "No file chosen"}</span>
            </div>
          </div>

          {classified.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">Comparison with the Material Master catalog</p>
                <Button variant="outline" size="sm" onClick={downloadComparison}>
                  <Download className="h-3.5 w-3.5" /> Download comparison
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-7">
                {([
                  ["all", "Rows in file", classified.length + invalidRowCount, "text-foreground", "All valid rows"],
                  ["new", "New", counts.new, "text-status-ontrack-fg", "Not in the catalog — will be created with an auto-assigned code"],
                  ["update", "Has updates", counts.update, "text-trade-finishes", `${changedCellCount} changed cell(s), ${priceChangeCount} new price(s) — tick the cells to apply`],
                  ["incomplete", "Record missing", counts.incomplete, "text-tone-info-fg", "Code exists, Material Master record will be added"],
                  ["possible_duplicate", "Possible duplicate", counts.possible_duplicate, "text-status-atrisk-fg", "Same name under another code — skipped unless ticked"],
                  ["unchanged", "Unchanged", counts.unchanged, "text-muted-foreground", "Every filled cell already matches the catalog"],
                  ["invalid", "Invalid", counts.invalid, "text-destructive", "Failed validation, no usable Category, or a repeat of an earlier row — skipped"],
                ] as const).map(([key, label, n, color, hint]) => (
                  <button
                    key={key}
                    type="button"
                    title={hint}
                    onClick={() => setFilter(key)}
                    className={cn("rounded-lg border p-2 text-left transition-colors hover:bg-muted/50", filter === key ? "border-primary ring-1 ring-primary" : "border-border")}
                  >
                    <p className={cn("text-lg font-semibold tabular-nums", color)}>{n}</p>
                    <p className="text-[11px] text-muted-foreground">{label}</p>
                  </button>
                ))}
              </div>

              {filter !== "invalid" && (
                <div className="max-h-80 overflow-y-auto rounded-lg border border-border">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-muted/80 backdrop-blur">
                      <tr className="text-left">
                        <th className="w-8 px-2 py-1.5">
                          <input
                            type="checkbox"
                            aria-label="Select all importable rows shown"
                            disabled={!!result}
                            checked={visible.some(rowSelectable) && visible.filter(rowSelectable).every(rowChecked)}
                            onChange={(e) => visible.filter(rowSelectable).forEach((r) => setRowChecked(r, e.target.checked))}
                          />
                        </th>
                        <th className="px-2 py-1.5">Row</th>
                        <th className="px-2 py-1.5">Code</th>
                        <th className="px-2 py-1.5">Name</th>
                        <th className="px-2 py-1.5">Unit</th>
                        <th className="px-2 py-1.5">Status</th>
                        <th className="px-2 py-1.5">Existing item</th>
                        <th className="px-2 py-1.5">Changed cells (existing → file)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((r) => (
                        <tr key={r.row._row} className={cn("border-t border-border align-top", !rowChecked(r) && "text-muted-foreground")}>
                          <td className="px-2 py-1.5">
                            <input
                              type="checkbox"
                              disabled={!rowSelectable(r) || !!result}
                              checked={rowChecked(r)}
                              onChange={(e) => setRowChecked(r, e.target.checked)}
                            />
                          </td>
                          <td className="px-2 py-1.5 tabular-nums">{r.row._row}</td>
                          <td className="px-2 py-1.5 font-mono">{r.row.code || <span className="font-sans text-muted-foreground">auto</span>}</td>
                          <td className="px-2 py-1.5">{r.row.material_name}{r.note && <span className="block text-[10px] text-destructive">{r.note}</span>}</td>
                          <td className="px-2 py-1.5">{r.row.unit}</td>
                          <td className="px-2 py-1.5"><Badge variant="outline" className={cn("whitespace-nowrap text-[10px]", STATUS_CLASS[r.status])}>{STATUS_LABEL[r.status]}</Badge></td>
                          <td className="px-2 py-1.5">
                            {r.match ? (
                              <span>
                                <span className="font-mono">{r.match.code}</span>
                                {r.match.name && <span className="block text-muted-foreground">{r.match.name}</span>}
                                <span className="block text-[10px] text-muted-foreground">matched by {r.matchedBy === "legacy_code" ? "legacy code" : r.matchedBy === "spec" ? "same spec" : r.matchedBy}</span>
                              </span>
                            ) : "—"}
                          </td>
                          <td className="px-2 py-1.5">
                            {r.changes.length === 0
                              ? (r.status === "unchanged" ? <span className="text-muted-foreground">Identical</span> : "—")
                              : r.changes.map((c) => {
                                const id = cellId(r.row._row, c.key);
                                const editable = r.status === "update" && c.applicable;
                                return (
                                  <label key={c.key} className={cn("flex items-start gap-1.5 py-0.5", !editable && "opacity-70")} title={c.note}>
                                    {editable && (
                                      <input
                                        type="checkbox"
                                        className="mt-0.5"
                                        disabled={!!result}
                                        checked={selectedCells.has(id)}
                                        onChange={(e) => toggleCell(id, e.target.checked)}
                                      />
                                    )}
                                    <span>
                                      <span className="font-medium">{c.label}:</span>{" "}
                                      <span className={cn(c.kind !== "fill" && "line-through opacity-70")}>{c.existing}</span> → <span className="font-medium text-foreground">{c.file}</span>
                                      <span className="ml-1 text-[10px] text-muted-foreground">
                                        {c.applicable ? CHANGE_KIND_LABEL[c.kind] : c.note ?? "info only"}
                                      </span>
                                    </span>
                                  </label>
                                );
                              })}
                          </td>
                        </tr>
                      ))}
                      {visible.length === 0 && (
                        <tr><td colSpan={8} className="px-2 py-4 text-center text-muted-foreground">No rows in this group.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
              {counts.update > 0 && (
                <p className="text-[11px] text-muted-foreground">
                  On existing materials only the ticked cells are applied. New prices and empty cells are ticked by default;
                  overwriting a value already in the catalog must be ticked explicitly. A new Effective Cost is added to the
                  price history (dated today) — earlier prices are kept. Unit changes are not applied here.
                </p>
              )}
            </div>
          )}

          {issues.length > 0 && (filter === "all" || filter === "invalid" || classified.length === 0) && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={errorCount > 0 ? "destructive" : "outline"}>{errorCount} error{errorCount === 1 ? "" : "s"}</Badge>
                <Badge variant="secondary">{warnCount} warning{warnCount === 1 ? "" : "s"}</Badge>
              </div>
              <div className="max-h-40 overflow-y-auto rounded-lg border border-border">
                {issues.slice(0, 100).map((i, idx) => (
                  <div key={idx} className={cn("flex items-start gap-2 border-b border-border px-2.5 py-1.5 text-xs last:border-b-0", i.level === "error" ? "text-destructive" : "text-muted-foreground")}>
                    <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                    <span>{i.row ? `Row ${i.row}: ` : ""}{i.message}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {result && (
            <div className="rounded-lg border border-border p-3 text-sm">
              <p className="flex items-center gap-1.5 font-medium">
                <CheckCircle2 className="h-3.5 w-3.5 text-status-ontrack-fg" /> Import report
              </p>
              <p className="mt-1 text-muted-foreground">
                {result.resourcesInserted} new material{result.resourcesInserted === 1 ? "" : "s"}, {result.attrsInserted} record{result.attrsInserted === 1 ? "" : "s"} enriched,{" "}
                {result.pricesInserted} price{result.pricesInserted === 1 ? "" : "s"} recorded,{" "}
                {result.failed} failed.
              </p>
              {updateResult && (updateResult.materialsUpdated > 0 || updateResult.failed > 0) && (
                <p className="text-muted-foreground">
                  {updateResult.materialsUpdated} existing material{updateResult.materialsUpdated === 1 ? "" : "s"} updated:{" "}
                  {updateResult.cellsUpdated} cell{updateResult.cellsUpdated === 1 ? "" : "s"} changed,{" "}
                  {updateResult.pricesInserted} new price{updateResult.pricesInserted === 1 ? "" : "s"} recorded, {updateResult.failed} failed.
                </p>
              )}
              {[...result.errors, ...(updateResult?.errors ?? [])].length > 0 && (
                <div className="mt-1.5 space-y-0.5 text-xs text-destructive">
                  {[...result.errors, ...(updateResult?.errors ?? [])].slice(0, 5).map((e, i) => <div key={i}>{e}</div>)}
                  {[...result.errors, ...(updateResult?.errors ?? [])].length > 5 && <div>+{[...result.errors, ...(updateResult?.errors ?? [])].length - 5} more…</div>}
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="pt-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button"  disabled={!canConfirm} onClick={() => void confirmImport()}>
            {importing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Import ({confirmLabel})
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

