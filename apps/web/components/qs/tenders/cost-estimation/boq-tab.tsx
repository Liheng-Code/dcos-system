"use client";

import { useEffect, useState, useCallback, Fragment, useRef, useMemo } from "react";
import { Loader2, Plus, Trash2, Upload, ChevronDown, ChevronRight, Library, Tag, Sparkles, Blocks, Database, Layers, GitMerge, GitBranchPlus, MoreHorizontal, CheckCircle2, TriangleAlert, FileCheck2, History, Link2, Search, Rows3, ChevronsDownUp, ChevronsUpDown } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  getBoqItemsGrouped, createBoqItem, deleteBoqItem, getBudgetCodes,
  flattenBoqItemsGrouped, getBoqLibraryCurrentRates, getBoqItemStaleness,
  buildBoqLibraryRefreshPreview, commitBoqLibraryRefresh,
  EQUIPMENT_SUBCON_GUARDRAIL_PCT, getWbsProjectNodes,   getQsElementLibrary,
  getQsDescriptionLibrary, getPriceList, getTenderMargins, isInstalledCostSnapshot,
  type BoqItemsGrouped, type BudgetCode, type TenderBoqItem,
  type BoqLibraryCurrentRates, type BoqLibraryRefreshPreview, type WbsProjectNode,
  type QsElementLibraryItem, type QsDescriptionLibraryItem, type TenderPriceListItem,
} from "@/lib/qs/tender-cost-service";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  getBoqAlternates, deleteBoqAlternate, promoteBoqAlternate, getBidSummaries,
} from "@/lib/qs/tender-cost-service";
import {
  alternateAmount, groupAlternatesByItem, summarizeAlternates, type TenderBoqItemAlternate,
} from "@/lib/qs/boq-alternates";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator,
  DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useFillHeight } from "@/hooks/use-fill-height";
import { TABLE_HEAD } from "./summary-ui";
import { clearSaved, isString, isStringArray, readSaved, useSavedState } from "./use-saved-view";
import { BoqAlternateDialog } from "./boq-alternate-dialog";
import { formatDelta, deltaClass } from "./boq-alternate-rows";
import { TenderCostImportDialog } from "./tender-cost-import-dialog";
import { useTenderPermissions } from "@/hooks/use-tender-permissions";
import { BoqImportTab } from "./boq-import-tab";
import { BoqRevisionsDialog } from "./boq-revisions-dialog";
import { BoqItemMappingTab } from "./boq-item-mapping-tab";
import { BoqViewMenu, type BoqViewSnapshot } from "./boq-named-views";
import { BoqFilterButton, BoqFilterChips, type FilterDef } from "./boq-filters";
import { BoqColumnPicker } from "./boq-column-picker";
import { BoqLinePanel } from "./boq-line-panel";
import {
  BOQ_COLUMNS, BOQ_COLUMN_IDS, COLUMN_PRESETS, LAYOUTS, UNCODED, elementOf, groupLines, isLayout, layoutFromLegacy,
  locationOf, matchesSearch, normaliseColumns, presetOf, rateParts,
  type BoqColumnId, type BoqGrouping, type BoqLayout, type BoqLine, type ColumnPreset,
} from "./boq-columns";
import { listBoqImports } from "@/lib/qs/boq-import/boq-import-service";
import { BoqElementLibraryPickerDialog, type BoqElementLibrarySelection } from "./boq-element-library-picker-dialog";
import { PriceListPickerDialog } from "./price-list-picker-dialog";
import { AiBoqDraftDialog } from "./ai-boq-draft-dialog";
import { ApplyWbsTemplateDialog } from "./apply-wbs-template-dialog";
import { BoqQuantityMatrix } from "./boq-quantity-matrix";
import { TenderPlanningBridgeDialog } from "./tender-planning-bridge-dialog";
import { AssignLibraryToBoqDialog } from "./assign-library-to-boq-dialog";
import { AssignCostDatabaseDialog } from "./assign-cost-database-dialog";
import { SaveToCostDatabaseDialog } from "./save-to-cost-database-dialog";
import { useQsPermissions } from "@/hooks/use-qs-permissions";

import { BOQ_UNITS } from "@/lib/qs/boq-units";

const emptyForm = {
  budget_code: "", section: "", sub_section: "", sub_element: "", level: "All", building_code: "", discipline: "", description: "", unit: "m",
  quantity: "0", labor_net_cost: "0", labor_margin_pct: "20", material_net_cost: "0", material_margin_pct: "12",
};

/** Small BOQ-item mapping indicator (doc 24): green linked, amber needs review, grey unmapped, blue assembly. */
/** How a line stands against the BOQ item list (dwl_work_items), which the programme is generated from. */
type MappingFilter = "" | "unlinked" | "review" | "linked";
const MAPPING_FILTERS: { value: MappingFilter; label: string }[] = [
  { value: "", label: "All BOQ item links" },
  { value: "unlinked", label: "Not linked to a BOQ item" },
  { value: "review", label: "BOQ item needs review" },
  { value: "linked", label: "Linked to a BOQ item" },
];
const isMappingFilter = (v: unknown): v is MappingFilter => MAPPING_FILTERS.some((f) => f.value === v);
function mappingOf(item: TenderBoqItem): Exclude<MappingFilter, ""> {
  if (!item.dwl_work_item_id) return "unlinked";
  return item.dwl_match_status === "auto" ? "review" : "linked";
}

function MappingDot({ item }: { item: TenderBoqItem }) {
  const linked = !!item.dwl_work_item_id;
  const review = linked && item.dwl_match_status === "auto";
  const label = review ? "BOQ item: needs review" : linked ? "BOQ item: linked" : item.dwl_assembly_id ? "Priced from assembly" : "BOQ item: unmapped";
  const color = review ? "bg-status-atrisk-dot" : linked ? "bg-status-ontrack-dot" : item.dwl_assembly_id ? "bg-blueprint-40" : "bg-muted-foreground/30";
  return <span title={label} aria-label={label} className={`ml-1 inline-block h-1.5 w-1.5 shrink-0 rounded-full ${color}`} />;
}

const fmt = (n: number) => Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Header row frozen at the top of the table box. The box fills the rest of the screen (useFillHeight), so only
// the lines scroll and there is one scroll bar.
const BOQ_HEAD = TABLE_HEAD;

/** Line checks the summary strip counts; clicking one shows only those lines. */
type LineIssue = "" | "uncoded" | "norate" | "zeroqty";
const isLineIssue = (v: string): v is LineIssue => v === "" || v === "uncoded" || v === "norate" || v === "zeroqty";
const LINE_ISSUES: { value: Exclude<LineIssue, "">; label: string }[] = [
  { value: "uncoded", label: "No budget code" },
  { value: "norate", label: "No price" },
  { value: "zeroqty", label: "Quantity 0" },
];
function lineIssue(item: TenderBoqItem, issue: LineIssue, budgetCode: string): boolean {
  if (issue === "uncoded") return budgetCode === UNCODED;
  // Amount, not rate: lump-sum lines can carry an amount with no unit rate.
  if (issue === "norate") return Number(item.quantity ?? 0) > 0 && Number(item.total_amount ?? 0) === 0;
  if (issue === "zeroqty") return Number(item.quantity ?? 0) === 0;
  return true;
}

/** Columns shown before Simple / Pricing became column sets: the Detail view's choice. */
const initialColumns = (): string[] => COLUMN_PRESETS[readSaved("boq.detailMode", isString) === "pricing" ? "pricing" : "simple"];
/** Shown in the line panel, so hidden from the table while it is open. */
const PANEL_COLUMNS = new Set<BoqColumnId>(["location", "element", "budget_code", "discipline", "item_code", "rate_source"]);
const fullOrder = (first: BoqColumnId[]): BoqColumnId[] => [...first, ...BOQ_COLUMN_IDS.filter((id) => !first.includes(id))];

/** openMapping: open the BOQ item mapping tools straight away (links to the old Item mapping page). */
export function BoqTab({ tenderId, isLocked = false, openMapping = false }: { tenderId: string; isLocked?: boolean; openMapping?: boolean }) {
  const [grouped, setGrouped] = useState<BoqItemsGrouped | null>(null);
  const [budgetCodes, setBudgetCodes] = useState<BudgetCode[]>([]);
  const [wbsLevels, setWbsLevels] = useState<WbsProjectNode[]>([]);
  const [wbsBuildings, setWbsBuildings] = useState<WbsProjectNode[]>([]);
  const [wbsNodes, setWbsNodes] = useState<WbsProjectNode[]>([]);
  const [elementLibrary, setElementLibrary] = useState<QsElementLibraryItem[]>([]);
  const [descriptionLibrary, setDescriptionLibrary] = useState<QsDescriptionLibraryItem[]>([]);
  const [priceList, setPriceList] = useState<TenderPriceListItem[]>([]);
  const [tenderMargins, setTenderMargins] = useState({ labor: 0, material: 0 });
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showAiDraft, setShowAiDraft] = useState(false);
  const [showBoqImport, setShowBoqImport] = useState(false);
  const [showRevisions, setShowRevisions] = useState(false);
  const [showMapping, setShowMapping] = useState(openMapping);
  // How many CMED BoQ files this tender has; the Revisions button shows only when there are some.
  const [importCount, setImportCount] = useState(0);
  const [showWbsTemplate, setShowWbsTemplate] = useState(false);
  const [showPlanningBridge, setShowPlanningBridge] = useState(false);
  const [showCostLibrary, setShowCostLibrary] = useState(false);
  const [showCostDatabase, setShowCostDatabase] = useState(false);
  const [showSaveDatabase, setShowSaveDatabase] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const summaryRef = useRef<HTMLDivElement>(null);
  const [fitTableBox, tableMaxHeight] = useFillHeight(summaryRef);
  // Grouping, or the quantity matrix. The old Main / Detail / Flat choice is converted the first time.
  const [layout, setLayout] = useSavedState<BoqLayout>("boq.layout", layoutFromLegacy(readSaved("boq.view", isString) ?? "detail"), isLayout);
  const grouping: BoqGrouping = layout === "matrix" ? "none" : layout;
  const [issue, setIssue] = useState<LineIssue>("");
  const [search, setSearch] = useState("");
  // The line whose details show in the side panel.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [alternates, setAlternates] = useState<TenderBoqItemAlternate[]>([]);
  const [altDialog, setAltDialog] = useState<{ item: TenderBoqItem; alternate: TenderBoqItemAlternate | null } | null>(null);
  const [promoteTarget, setPromoteTarget] = useState<{ item: TenderBoqItem; alt: TenderBoqItemAlternate } | null>(null);
  const [deleteAltTarget, setDeleteAltTarget] = useState<TenderBoqItemAlternate | null>(null);
  const [altBusy, setAltBusy] = useState(false);

  // Columns: the visible ones, and the order of all. Saved ids from before Location / Element were merged are converted.
  const [savedVisible, setSavedVisible] = useSavedState("boq.table.columns", initialColumns(), isStringArray);
  const visibleList = useMemo(() => normaliseColumns(savedVisible), [savedVisible]);
  const visibleColumns = useMemo(() => new Set(visibleList), [visibleList]);
  const [savedOrder, setColumnOrder] = useSavedState<string[]>("boq.table.order", fullOrder(normaliseColumns(initialColumns())), isStringArray);
  const columnOrder = useMemo(() => fullOrder(normaliseColumns(savedOrder)), [savedOrder]);
  const shownColumns = useMemo(
    () => columnOrder.filter((id) => visibleColumns.has(id)).map((id) => BOQ_COLUMNS.find((c) => c.id === id)!),
    [columnOrder, visibleColumns]);
  const preset = presetOf(shownColumns.map((c) => c.id));
  const [showColumnPicker, setShowColumnPicker] = useState(false);

  function applyPreset(p: ColumnPreset) {
    setSavedVisible(COLUMN_PRESETS[p]);
    setColumnOrder(fullOrder(COLUMN_PRESETS[p]));
  }

  function toggleColumn(id: BoqColumnId) {
    if (id === "description") return;
    setSavedVisible((prev) => {
      const cur = normaliseColumns(prev);
      return cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    });
  }

  const flatItems = useMemo<BoqLine[]>(() => grouped
    ? grouped.groups.flatMap((g) =>
        g.budgetCodes.flatMap((bc) =>
          bc.sections.flatMap((sec) =>
            sec.subSections.flatMap((ss) =>
              ss.items.map((item) => ({ ...item, _budgetCode: bc.code, _budgetName: bc.description }))
            )
          )
        )
      )
    : [], [grouped]);

  // Filters hold values of this tender's lines, so they are saved per tender.
  const [filterLevel, setFilterLevel] = useSavedState(`boq.filter.${tenderId}.level`, "", isString);
  const [filterBuilding, setFilterBuilding] = useSavedState(`boq.filter.${tenderId}.building`, "", isString);
  const [filterSection, setFilterSection] = useSavedState(`boq.filter.${tenderId}.section`, "", isString);
  const [filterSubSection, setFilterSubSection] = useSavedState(`boq.filter.${tenderId}.subSection`, "", isString);
  const [filterSubElement, setFilterSubElement] = useSavedState(`boq.filter.${tenderId}.subElement`, "", isString);
  const [filterBudgetCode, setFilterBudgetCode] = useSavedState(`boq.filter.${tenderId}.budgetCode`, "", isString);
  const [filterMapping, setFilterMapping] = useSavedState<MappingFilter>(`boq.filter.${tenderId}.mapping`, "", isMappingFilter);

  const filterOptions = useMemo(() => {
    const sets = { levels: new Set<string>(), buildings: new Set<string>(), sections: new Set<string>(), subSections: new Set<string>(), subElements: new Set<string>() };
    const codes = new Map<string, string>();
    for (const item of flatItems) {
      if (item.level) sets.levels.add(item.level);
      if (item.building_code) sets.buildings.add(item.building_code);
      if (item.section) sets.sections.add(item.section);
      if (item.sub_section) sets.subSections.add(item.sub_section);
      if (item.sub_element) sets.subElements.add(item.sub_element);
      codes.set(item._budgetCode, item._budgetCode === UNCODED ? "No budget code" : `${item._budgetCode} — ${item._budgetName}`);
    }
    const sorted = (s: Set<string>) => Array.from(s).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map((v) => ({ value: v, label: v }));
    return {
      levels: sorted(sets.levels), buildings: sorted(sets.buildings), sections: sorted(sets.sections),
      subSections: sorted(sets.subSections), subElements: sorted(sets.subElements),
      budgetCodes: [...codes].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true })).map(([value, label]) => ({ value, label })),
    };
  }, [flatItems]);

  // Counted over every line, not the filtered ones, so the warnings don't vanish while filtering.
  const issueCounts = useMemo(() => ({
    uncoded: flatItems.filter((i) => lineIssue(i, "uncoded", i._budgetCode)).length,
    norate: flatItems.filter((i) => lineIssue(i, "norate", i._budgetCode)).length,
    zeroqty: flatItems.filter((i) => lineIssue(i, "zeroqty", i._budgetCode)).length,
  }), [flatItems]);

  function clearFilters() {
    for (const set of [setFilterLevel, setFilterBuilding, setFilterSection, setFilterSubSection, setFilterSubElement, setFilterBudgetCode]) set("");
    setFilterMapping("");
    setIssue("");
  }

  const filteredFlatItems = useMemo(() => flatItems.filter((item) => {
    if (filterLevel && item.level !== filterLevel) return false;
    if (filterBuilding && item.building_code !== filterBuilding) return false;
    if (filterSection && item.section !== filterSection) return false;
    if (filterSubSection && (item.sub_section || "") !== filterSubSection) return false;
    if (filterSubElement && (item.sub_element || "") !== filterSubElement) return false;
    if (filterBudgetCode && item._budgetCode !== filterBudgetCode) return false;
    if (issue && !lineIssue(item, issue, item._budgetCode)) return false;
    if (filterMapping && mappingOf(item) !== filterMapping) return false;
    return matchesSearch(item, search);
  }), [flatItems, filterLevel, filterBuilding, filterSection, filterSubSection, filterSubElement, filterBudgetCode, filterMapping, issue, search]);

  const lineGroups = useMemo(() => groupLines(filteredFlatItems, grouping), [filteredFlatItems, grouping]);
  const groupKey = (key: string) => `${grouping}:${key}`;
  const allCollapsed = lineGroups.length > 0 && lineGroups.every((g) => collapsed.has(groupKey(g.key)));

  function toggleCollapseAll() {
    setCollapsed(allCollapsed ? new Set() : new Set(lineGroups.map((g) => groupKey(g.key))));
  }

  // What a named view saves and brings back.
  const viewSnapshot = useMemo<BoqViewSnapshot>(() => ({
    view: layout,
    detailMode: presetOf(columnOrder.filter((id) => visibleColumns.has(id))),
    columns: visibleList,
    columnOrder,
    filters: {
      level: filterLevel, building: filterBuilding, section: filterSection, subSection: filterSubSection, subElement: filterSubElement,
      budgetCode: filterBudgetCode, mapping: filterMapping,
    },
  }), [layout, visibleList, visibleColumns, columnOrder, filterLevel, filterBuilding, filterSection, filterSubSection, filterSubElement, filterBudgetCode, filterMapping]);

  function applyView(s: BoqViewSnapshot) {
    setLayout(layoutFromLegacy(s.view));
    if (s.view === "main" || s.view === "detail") {
      // Saved before the merge: the Detail view showed Simple or Pricing, not the chosen columns.
      applyPreset(s.detailMode === "pricing" ? "pricing" : "simple");
    } else {
      setSavedVisible(normaliseColumns(s.columns));
      setColumnOrder(fullOrder(normaliseColumns(s.columnOrder)));
    }
    const f = s.filters;
    setFilterLevel(f.level ?? "");
    setFilterBuilding(f.building ?? "");
    setFilterSection(f.section ?? "");
    setFilterSubSection(f.subSection ?? "");
    setFilterSubElement(f.subElement ?? "");
    setFilterBudgetCode(f.budgetCode ?? "");
    setFilterMapping(isMappingFilter(f.mapping) ? f.mapping : "");
    setIssue("");
  }

  const selectedLine = selectedId ? flatItems.find((i) => i.id === selectedId) ?? null : null;
  // With the line panel open, the columns it already shows step aside so quantity, rate and amount stay in view.
  const tableColumns = selectedLine ? shownColumns.filter((c) => !PANEL_COLUMNS.has(c.id)) : shownColumns;
  // Escape closes the line panel (unless a dialog is open, which handles Escape itself).
  useEffect(() => {
    if (!selectedId) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !document.querySelector("[role=dialog], [role=alertdialog]")) setSelectedId(null);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [selectedId]);

  const [form, setForm] = useState(emptyForm);

  // Element Library picker dialog
  const [showElementPicker, setShowElementPicker] = useState(false);

  // Price List picker dialog
  const [showPriceListPicker, setShowPriceListPicker] = useState(false);

  // Intermediate step: pending selections waiting for level/building assignment
  const [pendingElementSelections, setPendingElementSelections] = useState<BoqElementLibrarySelection[] | null>(null);
  const [pendingPriceListSelections, setPendingPriceListSelections] = useState<TenderPriceListItem[] | null>(null);
  const [elementAssignForm, setElementAssignForm] = useState({
    level: "All",
    building_code: "",
    budget_code: "",
    quantity: "0",
    labor_margin_pct: "0",
    material_margin_pct: "0",
  });

  // SOP-QS-003 §7.1/§7.2 (BR6) — current live library rates for every
  // dwl_work_item_id/dwl_assembly_id on the loaded page, batch-fetched once
  // per load() and merged client-side per row to compute both staleness
  // badges. Empty maps render zero badges, never an error.
  const [currentRates, setCurrentRates] = useState<BoqLibraryCurrentRates>({
    workItemRates: new Map(),
    assemblyRates: new Map(),
    installedRates: new Map(),
  });

  // "Refresh from Library" (§7.3, BR7) — preview-then-confirm flow. Opening
  // the dialog builds a preview (no write); confirming commits exactly that
  // preview; cancelling (closing the dialog) never writes anything.
  const [refreshTarget, setRefreshTarget] = useState<TenderBoqItem | null>(null);
  const [refreshPreview, setRefreshPreview] = useState<BoqLibraryRefreshPreview | null>(null);
  const [loadingRefreshPreview, setLoadingRefreshPreview] = useState(false);
  const [committingRefresh, setCommittingRefresh] = useState(false);

  const { can } = useTenderPermissions();
  // Pricing is frozen from Internal Review onward (tender_lock_guard); hide the add actions.
  const canAdd = can("tender_boq", "can_create") && !isLocked;
  // Saving only reads the BOQ, so it stays available on locked (submitted / awarded) tenders.
  const { can: canQs } = useQsPermissions();
  const canEditAlt = can("tender_boq", "edit") && !isLocked;
  const canEditLine = can("tender_boq", "edit") && !isLocked;
  // Placing a line on a WBS node is not pricing: allowed on a locked tender too (the DB lock guard lets it through).
  const canPlaceLine = can("tender_boq", "edit");
  const canDeleteLine = can("tender_boq", "delete") && !isLocked;
  const canSaveDatabase = canQs("qs_cost_database", "can_create");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [g, codes, wbs] = await Promise.all([getBoqItemsGrouped(tenderId), getBudgetCodes(), getWbsProjectNodes(tenderId)]);
      setGrouped(g);
      try {
        setAlternates(await getBoqAlternates(tenderId));
      } catch (altErr) {
        // Non-fatal: alternates are memo-only; the base BOQ is unaffected. Clear them so
        // stale pre-swap rows never show deltas against a new base.
        console.warn("Failed to load BOQ alternates", altErr);
        setAlternates([]);
      }
      setBudgetCodes(codes);
      setWbsLevels(wbs.levels);
      setWbsBuildings(wbs.buildings);
      setWbsNodes(wbs.all);
      try {
        const rates = await getBoqLibraryCurrentRates(flattenBoqItemsGrouped(g));
        setCurrentRates(rates);
      } catch (rateErr) {
        // Non-fatal — the BOQ itself loaded fine, only the staleness badges
        // are affected. Don't block the whole screen on this.
        console.warn("Failed to load current library rates for staleness badges", rateErr);
      }
      try {
        const [elements, descriptions] = await Promise.all([
          getQsElementLibrary(),
          getQsDescriptionLibrary(),
        ]);
        setElementLibrary(elements);
        setDescriptionLibrary(descriptions);
      } catch (libErr) {
        // Non-fatal — the qs_element_library / qs_description_library tables
        // may not be seeded/live yet in every environment; the BOQ itself
        // loaded fine, only the Discipline/Section/Sub Section/Sub Element/
        // Description pickers are affected.
        console.warn("Failed to load QS element/description library", libErr);
      }
      try {
        setPriceList(await getPriceList(tenderId));
      } catch (plErr) {
        // Non-fatal — only the "Add from Price List" picker is affected.
        console.warn("Failed to load tender price list", plErr);
      }
      try {
        const margins = await getTenderMargins(tenderId);
        setTenderMargins({ labor: margins.defaultLaborMarginPct, material: margins.defaultMaterialMarginPct });
      } catch (mErr) {
        console.warn("Failed to load tender default margins", mErr);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load BOQ");
    } finally {
      setLoading(false);
    }
  }, [tenderId]);

  useEffect(() => { load(); }, [load]);

  const countImports = useCallback(() => {
    listBoqImports(tenderId).then((rows) => setImportCount(rows.length)).catch(() => setImportCount(0));
  }, [tenderId]);
  useEffect(() => { countImports(); }, [countImports]);

  async function handleCreate() {
    setSaving(true);
    try {
      const bc = budgetCodes.find((c) => c.code === form.budget_code);
      await createBoqItem({
        tender_id: tenderId,
        section: form.section,
        item_code: `${form.budget_code || "MISC"}.${Date.now().toString().slice(-6)}`,
        description: form.description,
        unit: form.unit,
        quantity: parseFloat(form.quantity) || 0,
        budget_code_id: bc?.id ?? null,
        level: form.level,
        building_code: form.building_code || "",
        discipline: form.discipline || null,
        sub_section: form.sub_section || null,
        sub_element: form.sub_element || null,
        labor_net_cost: parseFloat(form.labor_net_cost) || 0,
        labor_margin_pct: parseFloat(form.labor_margin_pct) || 0,
        material_net_cost: parseFloat(form.material_net_cost) || 0,
        material_margin_pct: parseFloat(form.material_margin_pct) || 0,
      });
      toast.success("BOQ item added");
      closeForm();
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to add item");
    } finally {
      setSaving(false);
    }
  }

  function closeForm() {
    setShowForm(false);
    setForm(emptyForm);
  }

  // Back to the default grouping, columns and no filters. Other tenders' filters are kept.
  function resetView() {
    clearSaved("boq.view");
    clearSaved("boq.layout");
    clearSaved("boq.column");
    clearSaved("boq.table.");
    clearSaved(`boq.filter.${tenderId}.`);
    clearSaved("boq.detailMode");
    setLayout("budget_code");
    applyPreset("simple");
    setSearch("");
    clearFilters();
    setCollapsed(new Set());
  }

  function openManualForm() {
    if (!showForm) {
      setForm(emptyForm);
    }
    setShowForm(!showForm);
  }

  // Element Library selection — store selections, open assign form for level/building
  function handleElementLibrarySelect(selections: BoqElementLibrarySelection[]) {
    setShowElementPicker(false);
    if (selections.length === 0) return;
    // Auto-fill budget_code from first element if available
    const firstBc = selections[0].element.budget_codes;
    setElementAssignForm({
      level: "All",
      building_code: "",
      budget_code: firstBc?.code ?? "",
      quantity: "0",
      labor_margin_pct: String(tenderMargins.labor),
      material_margin_pct: String(tenderMargins.material),
    });
    setPendingElementSelections(selections);
  }

  // Price List selection — store selections, open assign form for level/building.
  // Rates (labor/material net cost + margins) are NOT copied here — createBoqItem()
  // resolves them from price_list_item_id server-side so the BOQ line stays linked
  // to (and refreshable from) the source Price List row, via rate_source: 'price_list'.
  function handlePriceListSelect(selections: TenderPriceListItem[]) {
    setShowPriceListPicker(false);
    if (selections.length === 0) return;
    const firstBc = selections[0].budget_codes;
    setElementAssignForm({
      level: "All",
      building_code: "",
      budget_code: firstBc?.code ?? "",
      quantity: "0",
      labor_margin_pct: String(tenderMargins.labor),
      material_margin_pct: String(tenderMargins.material),
    });
    setPendingPriceListSelections(selections);
  }

  // Submit the assign form for Price List selections.
  async function handleSubmitPriceListAssign() {
    if (!pendingPriceListSelections || pendingPriceListSelections.length === 0) return;
    setSaving(true);
    try {
      const qty = parseFloat(elementAssignForm.quantity) || 0;
      let budgetCodeId: string | null = null;
      if (elementAssignForm.budget_code) {
        const match = budgetCodes.find((c) => c.code === elementAssignForm.budget_code);
        if (match) budgetCodeId = match.id;
      }
      let created = 0;
      for (const pl of pendingPriceListSelections) {
        await createBoqItem({
          tender_id: tenderId,
          section: pl.section || "Direct Works",
          item_code: `${elementAssignForm.budget_code || pl.budget_codes?.code || "MISC"}.${Date.now().toString().slice(-6)}${created > 0 ? `-${created}` : ""}`,
          description: pl.description,
          unit: pl.unit,
          quantity: qty,
          budget_code_id: budgetCodeId ?? pl.budget_code_id ?? null,
          level: elementAssignForm.level,
          building_code: elementAssignForm.building_code,
          sub_section: pl.sub_section || null,
          sub_element: pl.sub_element || null,
          price_list_item_id: pl.id,
        });
        created++;
      }
      toast.success(`${created} BOQ item${created !== 1 ? "s" : ""} added from Price List`);
      setPendingPriceListSelections(null);
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to add items from Price List");
    } finally {
      setSaving(false);
    }
  }

  // Submit the assign form — create BOQ items with user-specified level/building/etc.
  async function handleSubmitElementAssign() {
    if (!pendingElementSelections || pendingElementSelections.length === 0) return;
    setSaving(true);
    try {
      const qty = parseFloat(elementAssignForm.quantity) || 0;
      // Resolve budget_code_id from code
      let budgetCodeId: string | null = null;
      if (elementAssignForm.budget_code) {
        const match = budgetCodes.find((c) => c.code === elementAssignForm.budget_code);
        if (match) budgetCodeId = match.id;
      }
      const laborMargin = parseFloat(elementAssignForm.labor_margin_pct) || 0;
      const materialMargin = parseFloat(elementAssignForm.material_margin_pct) || 0;
      let created = 0;
      for (const sel of pendingElementSelections) {
        const bc = sel.element.budget_codes;
        await createBoqItem({
          tender_id: tenderId,
          section: sel.element.section,
          item_code: `${elementAssignForm.budget_code || bc?.code || "MISC"}.${Date.now().toString().slice(-6)}${created > 0 ? `-${created}` : ""}`,
          description: sel.description.description,
          unit: sel.element.typical_unit ?? "ea",
          quantity: qty,
          budget_code_id: budgetCodeId ?? sel.element.budget_code_id ?? null,
          level: elementAssignForm.level,
          building_code: elementAssignForm.building_code,
          discipline: sel.element.discipline || null,
          sub_section: sel.element.sub_section || null,
          sub_element: sel.element.sub_element || null,
          labor_net_cost: sel.description.labor_rate ?? 0,
          labor_margin_pct: laborMargin,
          material_net_cost: sel.description.material_rate ?? 0,
          material_margin_pct: materialMargin,
        });
        created++;
      }
      toast.success(`${created} BOQ item${created !== 1 ? "s" : ""} added from Element Library`);
      setPendingElementSelections(null);
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to add items from Element Library");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    try {
      await deleteBoqItem(id);
      toast.success("Item deleted");
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to delete item");
    } finally {
      setDeletingId(null);
    }
  }

  // "Refresh from Library" (§7.3, BR7) — opening the dialog only builds a
  // preview (no write happens yet). Available only from rows whose
  // rate_source is library-sourced (enforced again inside
  // buildBoqLibraryRefreshPreview itself, not just at the button gate).
  async function handleRefreshClick(item: TenderBoqItem) {
    setRefreshTarget(item);
    setRefreshPreview(null);
    setLoadingRefreshPreview(true);
    try {
      const preview = await buildBoqLibraryRefreshPreview(item);
      setRefreshPreview(preview);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to build refresh preview");
      setRefreshTarget(null);
    } finally {
      setLoadingRefreshPreview(false);
    }
  }

  function closeRefreshDialog() {
    setRefreshTarget(null);
    setRefreshPreview(null);
  }

  // Explicit confirm — cancelling/closing the dialog above never calls this,
  // so "cancel = no write at all" (§7.3 BR7) holds.
  async function handleConfirmRefresh() {
    if (!refreshTarget || !refreshPreview) return;
    setCommittingRefresh(true);
    try {
      await commitBoqLibraryRefresh(refreshTarget, refreshPreview);
      toast.success("Rate refreshed from library");
      // §6.4/BR9 — re-run the guardrail check against the NEW snapshot,
      // since a refresh can shift the resource mix. Non-blocking.
      if (refreshPreview.equipmentSubconShare > EQUIPMENT_SUBCON_GUARDRAIL_PCT / 100) {
        toast.warning(
          `This rate is now ${(refreshPreview.equipmentSubconShare * 100).toFixed(0)}% equipment/subcontract — material_margin_pct will apply to that amount too. Review the margin before finalizing.`
        );
      }
      closeRefreshDialog();
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to refresh from library");
    } finally {
      setCommittingRefresh(false);
    }
  }

  const altsByItem = useMemo(() => groupAlternatesByItem(alternates), [alternates]);

  function findItem(id: string): TenderBoqItem | undefined {
    return flatItems.find((i) => i.id === id);
  }

  function openAltEdit(alt: TenderBoqItemAlternate) {
    const item = findItem(alt.boq_item_id);
    if (item) setAltDialog({ item, alternate: alt });
  }

  function openAltPromote(alt: TenderBoqItemAlternate) {
    const item = findItem(alt.boq_item_id);
    if (item) setPromoteTarget({ item, alt });
  }

  async function handleConfirmDeleteAlt() {
    if (!deleteAltTarget) return;
    setAltBusy(true);
    try {
      await deleteBoqAlternate(deleteAltTarget.id);
      toast.success(`Alt ${deleteAltTarget.alt_no} deleted`);
      setDeleteAltTarget(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to delete alternate");
    } finally {
      setAltBusy(false);
    }
  }

  async function handleConfirmPromote() {
    if (!promoteTarget) return;
    setAltBusy(true);
    try {
      await promoteBoqAlternate(promoteTarget.alt.id);
      toast.success(`Alt ${promoteTarget.alt.alt_no} is now the base rate`);
      setPromoteTarget(null);
      await load();
      try {
        const summaries = await getBidSummaries(tenderId);
        if (summaries.length > 0) {
          const latest = Math.max(...summaries.map((s) => s.revision_no));
          toast.warning(`Direct Works changed — bid summary Rev ${latest} is now out of date. Recalculate it or create a new revision on the Bid Summary tab.`);
        }
      } catch (bidErr) {
        console.warn("Failed to check bid summaries after promote", bidErr);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to make alternate the base rate");
    } finally {
      setAltBusy(false);
    }
  }

  function toggle(key: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  // QS Element Library cascade (Discipline → Section → Sub Section → Sub
  // Element → Description) — options at each level are derived from whatever
  // was picked at the level above, so the estimator can only pick valid
  // combinations.
  const disciplineOptions = Array.from(new Set(elementLibrary.map((e) => e.discipline))).sort();
  const sectionOptions = form.discipline
    ? Array.from(new Set(elementLibrary.filter((e) => e.discipline === form.discipline).map((e) => e.section))).sort()
    : [];
  const subSectionOptions = form.discipline && form.section
    ? Array.from(
        new Set(
          elementLibrary
            .filter((e) => e.discipline === form.discipline && e.section === form.section)
            .map((e) => e.sub_section)
        )
      ).sort()
    : [];
  const subElementRows = form.discipline && form.section && form.sub_section
    ? elementLibrary.filter(
        (e) => e.discipline === form.discipline && e.section === form.section && e.sub_section === form.sub_section
      )
    : [];
  const subElementOptions = Array.from(new Set(subElementRows.map((e) => e.sub_element))).sort();

  const selectedElementRow = form.sub_element
    ? subElementRows.find((e) => e.sub_element === form.sub_element)
    : null;
  const descriptionOptions = selectedElementRow
    ? descriptionLibrary
        .filter((d) => d.element_library_id === selectedElementRow.id)
        .sort((a, b) => a.sort_order - b.sort_order)
    : [];

  function handleSubElementSelect(value: string) {
    const row = subElementRows.find((e) => e.sub_element === value);
    setForm((prev) => ({
      ...prev,
      sub_element: value,
      description: "",
      unit: row?.typical_unit ?? prev.unit,
      budget_code: row?.budget_codes?.code ?? prev.budget_code,
    }));
  }

  function handleDescriptionSelect(value: string) {
    const matchedDesc = selectedElementRow
      ? descriptionLibrary.find((d) => d.element_library_id === selectedElementRow.id && d.description === value)
      : null;
    setForm((prev) => ({
      ...prev,
      description: value,
      ...(selectedElementRow ? {
        unit: selectedElementRow.typical_unit ?? prev.unit,
        budget_code: selectedElementRow.budget_codes?.code ?? prev.budget_code,
      } : {}),
      ...(matchedDesc ? {
        labor_net_cost: String(matchedDesc.labor_rate ?? 0),
        material_net_cost: String(matchedDesc.material_rate ?? 0),
      } : {}),
    }));
  }

  // One BOQ line. Clicking it opens its details beside the list; the row's own buttons show on hover.
  function renderLine(line: BoqLine) {
    const r = rateParts(line);
    const staleness = getBoqItemStaleness(line, currentRates);
    const altCount = altsByItem.get(line.id)?.length ?? 0;
    const selected = selectedId === line.id;
    const el = elementOf(line);
    const money = (n: number) => `$${fmt(n)}`;
    const numbers: Partial<Record<BoqColumnId, string>> = {
      qty: fmt(line.quantity),
      labor_net: money(r.laborNet), labor_margin: `${fmt(r.laborMargin)}%`, labor_rate: money(r.laborRate),
      material_net: money(r.materialNet), material_margin: `${fmt(r.materialMargin)}%`, material_rate: money(r.materialRate),
      total_rate: money(r.totalRate), amount: money(line.total_amount ?? 0),
    };
    const texts: Partial<Record<BoqColumnId, string>> = {
      location: locationOf(line),
      unit: line.unit,
      budget_code: line._budgetCode === UNCODED ? "—" : line._budgetCode,
      discipline: line.discipline ?? "",
      item_code: line.item_code,
      rate_source: isInstalledCostSnapshot(line.rate_build_up) ? "Cost Library" : line.rate_source,
    };
    const open = () => setSelectedId(selected ? null : line.id);
    return (
      <tr
        key={line.id}
        tabIndex={0}
        aria-selected={selected}
        onClick={open}
        onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); open(); } }}
        className={`group cursor-pointer outline-hidden focus-visible:bg-muted/40 ${selected ? "bg-primary/10" : "hover:bg-muted/30"}`}
      >
        {tableColumns.map((col) => {
          if (col.id === "description") {
            return (
              <td key="description" className="min-w-[260px] px-3 py-1.5 text-xs">
                <div className="flex items-start gap-1">
                  <span className="line-clamp-2">{line.description}</span>
                  <MappingDot item={line} />
                </div>
                {(altCount > 0 || staleness.rateChangedSincePriced || staleness.libraryPriceExpired || line.rate_source === "price_list") && (
                  <div className="mt-0.5 flex flex-wrap gap-1">
                    {altCount > 0 && <Badge variant="outline" className="border-trade-finishes/40 bg-trade-finishes/10 text-[9px] text-trade-finishes">Alt {altCount}</Badge>}
                    {staleness.rateChangedSincePriced && <Badge variant="outline" className="border-status-atrisk-line bg-status-atrisk-bg text-[9px] text-status-atrisk-fg">Rate changed</Badge>}
                    {staleness.libraryPriceExpired && <Badge variant="outline" className="text-[9px] text-muted-foreground">Expired</Badge>}
                    {line.rate_source === "price_list" && <Badge variant="outline" className="border-status-complete-line bg-surface-info-soft text-[9px] text-tone-info-fg">Price list</Badge>}
                  </div>
                )}
              </td>
            );
          }
          if (col.id === "element") {
            return (
              <td key="element" className="max-w-[240px] px-3 py-1.5 text-xs">
                <div className="truncate" title={el.main}>{el.main || "—"}</div>
                {el.sub && <div className="truncate text-[11px] text-muted-foreground" title={el.sub}>{el.sub}</div>}
              </td>
            );
          }
          const n = numbers[col.id];
          if (n !== undefined) {
            return <td key={col.id} className={`whitespace-nowrap px-3 py-1.5 text-right text-xs tabular-nums ${col.id === "amount" || col.id === "total_rate" ? "font-medium" : ""}`}>{n}</td>;
          }
          return <td key={col.id} className="whitespace-nowrap px-3 py-1.5 text-xs">{texts[col.id] ?? ""}</td>;
        })}
        <td className="px-2 py-1.5">
          <div className="flex items-center justify-end gap-2 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
            {canEditAlt && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setAltDialog({ item: line, alternate: null }); }}
                className="text-muted-foreground hover:text-trade-finishes"
                title="Add alternate"
                aria-label="Add alternate"
              >
                <GitBranchPlus className="h-3.5 w-3.5" />
              </button>
            )}
            {canDeleteLine && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); void handleDelete(line.id); }}
                className="text-muted-foreground hover:text-status-blocked-fg"
                disabled={deletingId === line.id}
                title="Delete line"
                aria-label="Delete line"
              >
                {deletingId === line.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              </button>
            )}
          </div>
        </td>
      </tr>
    );
  }

  if (loading) return <div className="flex items-center justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

  const altSummary = summarizeAlternates(filteredFlatItems, alternates);
  const shownTotal = filteredFlatItems.reduce((s, i) => s + (i.total_amount ?? 0), 0);
  const narrowed = filteredFlatItems.length !== flatItems.length;
  const layoutLabel = LAYOUTS.find((l) => l.value === layout)?.label ?? "";
  const filterDefs: FilterDef[] = [
    { key: "budgetCode", label: "Budget code", value: filterBudgetCode, options: filterOptions.budgetCodes, onChange: setFilterBudgetCode },
    { key: "building", label: "Building", value: filterBuilding, options: filterOptions.buildings, onChange: setFilterBuilding },
    { key: "level", label: "Level", value: filterLevel, options: filterOptions.levels, onChange: setFilterLevel },
    { key: "section", label: "Section", value: filterSection, options: filterOptions.sections, onChange: setFilterSection },
    { key: "subSection", label: "Sub section", value: filterSubSection, options: filterOptions.subSections, onChange: setFilterSubSection },
    { key: "subElement", label: "Sub element", value: filterSubElement, options: filterOptions.subElements, onChange: setFilterSubElement },
    {
      key: "mapping", label: "BOQ item link", value: filterMapping, options: MAPPING_FILTERS.filter((f) => f.value),
      onChange: (v) => setFilterMapping(isMappingFilter(v) ? v : ""),
    },
    { key: "issue", label: "Line check", value: issue, options: LINE_ISSUES, onChange: (v) => setIssue(isLineIssue(v) ? v : "") },
  ];

  return (
    <div className="space-y-3">
      {/* One toolbar: find and shape the list on the left, actions on the right with Add lines last. */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-56">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search lines…"
            aria-label="Search lines"
            className="h-8 w-full rounded-md border border-border bg-background pl-8 pr-2 text-xs outline-hidden focus:border-primary"
          />
        </div>
        <BoqFilterButton filters={filterDefs} onClear={clearFilters} />
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button size="sm" variant="outline" aria-label="Group lines by" />}>
            <Rows3 className="mr-1 h-3.5 w-3.5" />
            <span className="text-muted-foreground">{layout === "matrix" ? "Layout:" : "Group:"}</span>
            <span className="ml-1">{layoutLabel}</span>
            <ChevronDown className="ml-1 h-3.5 w-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-72">
            <DropdownMenuRadioGroup value={layout} onValueChange={(v) => { if (isLayout(v)) setLayout(v); }}>
              <DropdownMenuGroup>
                <DropdownMenuLabel>Group lines by</DropdownMenuLabel>
                {LAYOUTS.filter((l) => l.value !== "matrix").map((l) => (
                  <DropdownMenuRadioItem key={l.value} value={l.value} closeOnClick>
                    {l.label}<span className="ml-auto text-[11px] text-muted-foreground">{l.hint}</span>
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>Other layout</DropdownMenuLabel>
                <DropdownMenuRadioItem value="matrix" closeOnClick>
                  Quantity matrix<span className="ml-auto text-[11px] text-muted-foreground">by building and level</span>
                </DropdownMenuRadioItem>
              </DropdownMenuGroup>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        {layout !== "matrix" && grouping !== "none" && lineGroups.length > 0 && (
          <Button
            size="icon-sm"
            variant="ghost"
            onClick={toggleCollapseAll}
            aria-label={allCollapsed ? "Expand all" : "Collapse all"}
            title={allCollapsed ? "Expand all groups" : "Collapse all groups: subtotals only"}
          >
            {allCollapsed ? <ChevronsUpDown className="h-4 w-4" /> : <ChevronsDownUp className="h-4 w-4" />}
          </Button>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <BoqViewMenu
            current={viewSnapshot}
            onApply={applyView}
            preset={preset}
            onPreset={applyPreset}
            onChooseColumns={() => setShowColumnPicker(true)}
            onReset={resetView}
          />
          {importCount > 0 && (
            <Button size="sm" variant="outline" onClick={() => setShowRevisions(true)}>
              <History className="mr-1 h-4 w-4" /> Revisions
              <span className="ml-1 rounded-full bg-muted px-1.5 text-[10px] font-semibold">{importCount}</span>
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button size="icon-sm" variant="outline" disabled={saving} aria-label="More actions" title="More actions" />}>
              <MoreHorizontal className="h-4 w-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              {canAdd && (
                <>
                  <DropdownMenuItem onClick={() => setShowPlanningBridge(true)}><GitMerge /> Sync to Schedule</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setShowWbsTemplate(true)}><Layers /> Apply WBS Template</DropdownMenuItem>
                </>
              )}
              <DropdownMenuItem onClick={() => setShowMapping(true)}><Link2 /> Map lines to BOQ items</DropdownMenuItem>
              {canSaveDatabase && (
                <DropdownMenuItem onClick={() => setShowSaveDatabase(true)} disabled={flatItems.length === 0}>
                  <Database /> Save a copy to Cost Database
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          {canAdd && (
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button size="sm" disabled={saving} />}>
                {saving ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Plus className="mr-1 h-4 w-4" />} Add lines
                <ChevronDown className="ml-1 h-3.5 w-3.5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>From a library</DropdownMenuLabel>
                  <DropdownMenuItem onClick={() => setShowCostLibrary(true)}><Blocks /> Cost Library</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setShowElementPicker(true)}><Library /> Element Library</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setShowPriceListPicker(true)}><Tag /> Price list</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setShowCostDatabase(true)}><Database /> Cost Database</DropdownMenuItem>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel>From a file or drawing</DropdownMenuLabel>
                  <DropdownMenuItem onClick={() => setShowBoqImport(true)}><FileCheck2 /> CMED BoQ file (checked)</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setShowImport(true)}><Upload /> Import spreadsheet</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setShowAiDraft(true)}><Sparkles /> AI draft from drawing</DropdownMenuItem>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={openManualForm}><Plus /> Add one line by hand</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
      <BoqFilterChips filters={filterDefs} onClear={clearFilters} />

      {showForm && (
        <Card>
          <CardContent className="p-4 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">Budget code *</label>
                <select value={form.budget_code} onChange={(e) => setForm({ ...form, budget_code: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
                  <option value="">Select...</option>
                  {budgetCodes.map((c) => <option key={c.id} value={c.code}>{c.code} — {c.description}</option>)}
                </select>
              </div>
              <div className="space-y-1"><label className="text-xs font-medium">Level</label>
                <select value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
                  <option value="All">All — unallocated</option>
                  {wbsLevels.map((l) => <option key={l.id} value={l.wbs_code}>{l.wbs_code} — {l.wbs_name}</option>)}
                </select>
              </div>
              <div className="space-y-1"><label className="text-xs font-medium">Building</label>
                <select value={form.building_code} onChange={(e) => setForm({ ...form, building_code: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
                  <option value="">Select...</option>
                  {wbsBuildings.map((b) => <option key={b.id} value={b.wbs_code}>{b.wbs_code} — {b.wbs_name}</option>)}
                </select>
              </div>
              <div className="space-y-1"><label className="text-xs font-medium">Discipline</label>
                <select
                  value={form.discipline}
                  onChange={(e) => setForm({ ...form, discipline: e.target.value, section: "", sub_section: "", sub_element: "" })}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                >
                  <option value="">Select...</option>
                  {disciplineOptions.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div className="space-y-1"><label className="text-xs font-medium">Section</label>
                <select
                  value={form.section}
                  onChange={(e) => setForm({ ...form, section: e.target.value, sub_section: "", sub_element: "" })}
                  disabled={!form.discipline}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <option value="">{form.discipline ? "Select..." : "Select Discipline first"}</option>
                  {sectionOptions.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div className="space-y-1"><label className="text-xs font-medium">Sub Section</label>
                <select
                  value={form.sub_section}
                  onChange={(e) => setForm({ ...form, sub_section: e.target.value, sub_element: "" })}
                  disabled={!form.section}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <option value="">{form.section ? "Select..." : "Select Section first"}</option>
                  {subSectionOptions.map((ss) => <option key={ss} value={ss}>{ss}</option>)}
                </select>
              </div>
              <div className="space-y-1"><label className="text-xs font-medium">Sub element</label>
                <select
                  value={form.sub_element}
                  onChange={(e) => handleSubElementSelect(e.target.value)}
                  disabled={!form.sub_section}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <option value="">{form.sub_section ? "Select..." : "Select Sub Section first"}</option>
                  {subElementOptions.map((se) => <option key={se} value={se}>{se}</option>)}
                </select>
              </div>
              <div className="col-span-2 space-y-1"><label className="text-xs font-medium">Description *</label>
                {descriptionOptions.length > 0 ? (
                  <select
                    value={form.description}
                    onChange={(e) => handleDescriptionSelect(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                  >
                    <option value="">Select description...</option>
                    {descriptionOptions.map((d) => (
                      <option key={d.id} value={d.description}>
                        {d.description}{d.in_price_list ? " ✓" : ""}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" placeholder={form.sub_element ? "Enter description..." : "Select Sub Element first"} />
                )}
              </div>
              <div className="space-y-1"><label className="text-xs font-medium">Unit</label>
                <select value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
                  {BOQ_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
              <div className="space-y-1"><label className="text-xs font-medium">Quantity</label><input type="number" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" /></div>
              <div className="space-y-1"><label className="text-xs font-medium">Labor net cost</label><input type="number" value={form.labor_net_cost} onChange={(e) => setForm({ ...form, labor_net_cost: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" /></div>
              <div className="space-y-1"><label className="text-xs font-medium">Labor Margin %</label><input type="number" value={form.labor_margin_pct} onChange={(e) => setForm({ ...form, labor_margin_pct: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" /></div>
              <div className="space-y-1"><label className="text-xs font-medium">Material net cost</label><input type="number" value={form.material_net_cost} onChange={(e) => setForm({ ...form, material_net_cost: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" /></div>
              <div className="space-y-1"><label className="text-xs font-medium">Material Margin %</label><input type="number" value={form.material_margin_pct} onChange={(e) => setForm({ ...form, material_margin_pct: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" /></div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" size="sm" onClick={closeForm}>Cancel</Button>
              <Button size="sm" onClick={handleCreate} disabled={saving || !form.description.trim() || !form.budget_code}>
                {saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Add
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {!grouped || flatItems.length === 0 ? (
        <div className="rounded-lg border px-6 py-8 text-center text-sm text-muted-foreground">No BOQ lines yet. Use Add lines to start, for example from a library or a CMED BoQ file.</div>
      ) : filteredFlatItems.length === 0 ? (
        <div className="rounded-lg border px-6 py-8 text-center text-sm text-muted-foreground">
          No lines match{search.trim() ? ` "${search.trim()}"` : " the filters"}.{" "}
          <button type="button" onClick={() => { setSearch(""); clearFilters(); }} className="underline hover:text-foreground">Clear search and filters</button>
        </div>
      ) : layout === "matrix" ? (
        <BoqQuantityMatrix
          boxRef={fitTableBox}
          maxHeight={tableMaxHeight}
          items={filteredFlatItems}
          isLocked={isLocked}
          onSaved={() => void load()}
        />
      ) : (
        <div className="flex items-start gap-3">
          <div ref={fitTableBox} style={{ maxHeight: tableMaxHeight }} className="min-w-0 flex-1 overflow-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className={BOQ_HEAD}>
                <tr>
                  {tableColumns.map((col) => (
                    <th key={col.id} className={`whitespace-nowrap px-3 py-2 font-medium ${col.align === "right" ? "text-right" : "text-left"}`}>{col.label}</th>
                  ))}
                  <th className="w-14"><span className="sr-only">Line actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {lineGroups.map((g) => {
                  const key = groupKey(g.key);
                  const closed = collapsed.has(key);
                  const amountIdx = tableColumns.findIndex((c) => c.id === "amount");
                  const heading = (
                    <div className="flex items-center gap-1.5 font-semibold">
                      {closed ? <ChevronRight className="h-3.5 w-3.5 shrink-0" /> : <ChevronDown className="h-3.5 w-3.5 shrink-0" />}
                      <span className={g.todo ? "text-status-atrisk-fg" : ""}>{g.label}</span>
                      <span className="text-xs font-normal text-muted-foreground">· {g.lines.length} line{g.lines.length !== 1 ? "s" : ""}</span>
                      {g.todo && <span className="text-xs font-normal text-status-atrisk-fg">· To do: give these lines a budget code</span>}
                    </div>
                  );
                  return (
                    <Fragment key={key}>
                      {grouping !== "none" && (
                        <tr
                          className={`cursor-pointer ${g.todo ? "bg-status-atrisk-bg" : "bg-surface-sunken"}`}
                          onClick={() => toggle(key)}
                          aria-expanded={!closed}
                        >
                          {amountIdx > 0 ? (
                            <>
                              <td className="px-3 py-2" colSpan={amountIdx}>{heading}</td>
                              <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums">${fmt(g.subtotal)}</td>
                              <td colSpan={tableColumns.length - amountIdx} />
                            </>
                          ) : (
                            <td className="px-3 py-2" colSpan={tableColumns.length + 1}>
                              <div className="flex items-center justify-between gap-3">{heading}<span className="font-semibold tabular-nums">${fmt(g.subtotal)}</span></div>
                            </td>
                          )}
                        </tr>
                      )}
                      {!closed && g.lines.map((line) => renderLine(line))}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          {selectedLine && (
            <BoqLinePanel
              key={selectedLine.id}
              line={selectedLine}
              alternates={altsByItem.get(selectedLine.id) ?? []}
              staleness={getBoqItemStaleness(selectedLine, currentRates)}
              budgetCodes={budgetCodes}
              wbsNodes={wbsNodes}
              canEdit={canEditLine}
              canPlace={canPlaceLine}
              canDelete={canDeleteLine}
              canEditAlt={canEditAlt}
              canRefresh={(selectedLine.rate_source === "dwl_work_item" || selectedLine.rate_source === "dwl_assembly") && canEditLine}
              refreshing={refreshTarget?.id === selectedLine.id && loadingRefreshPreview}
              maxHeight={tableMaxHeight}
              onClose={() => setSelectedId(null)}
              onSaved={() => void load()}
              onDelete={() => handleDelete(selectedLine.id)}
              onRefresh={() => handleRefreshClick(selectedLine)}
              onAddAlt={() => setAltDialog({ item: selectedLine, alternate: null })}
              onEditAlt={openAltEdit}
              onDeleteAlt={setDeleteAltTarget}
              onPromoteAlt={openAltPromote}
              onOpenMapping={() => setShowMapping(true)}
            />
          )}
        </div>
      )}

      {flatItems.length > 0 && (
        <div ref={summaryRef} className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
          <p className="text-sm font-medium">
            {filteredFlatItems.length} line{filteredFlatItems.length !== 1 ? "s" : ""}{narrowed ? ` of ${flatItems.length}` : ""} · Direct Works ${fmt(shownTotal)}
          </p>
          <div className="flex flex-wrap items-center gap-1.5" aria-label="Line checks">
            {issueCounts.uncoded + issueCounts.norate + issueCounts.zeroqty === 0 ? (
              <span className="flex items-center gap-1 rounded-full border border-status-ontrack-line bg-status-ontrack-bg px-2.5 py-0.5 text-xs font-medium text-status-ontrack-fg">
                <CheckCircle2 className="h-3.5 w-3.5" /> Every line has a budget code, a rate and a quantity
              </span>
            ) : (
              ([
                ["uncoded", "no budget code"],
                ["norate", "no price"],
                ["zeroqty", "quantity 0"],
              ] as const).filter(([key]) => issueCounts[key] > 0).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={issue === key}
                  onClick={() => setIssue(issue === key ? "" : key)}
                  title={issue === key ? "Show all lines again" : "Show only these lines"}
                  className={`flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors ${issue === key ? "border-status-atrisk-fg bg-background text-status-atrisk-fg ring-2 ring-status-atrisk-line" : "border-status-atrisk-line bg-status-atrisk-bg text-status-atrisk-fg hover:border-status-atrisk-fg"}`}
                >
                  <TriangleAlert className="h-3.5 w-3.5" />
                  {issueCounts[key]} line{issueCounts[key] !== 1 ? "s" : ""}: {label}
                  {issue === key && <span className="font-normal">· showing only these, click to show all</span>}
                </button>
              ))
            )}
          </div>
          {altSummary.length > 0 && (
            <p className="basis-full text-xs text-muted-foreground">
              Alternates (memo, not in tender total):{" "}
              {altSummary.map((r, i) => (
                <span key={r.altNo}>
                  {i > 0 && "; "}
                  Alt {r.altNo} — {r.lines} line{r.lines !== 1 ? "s" : ""}, value ${fmt(r.value)}, Δ <span className={deltaClass(r.delta)}>{formatDelta(r.delta)}</span>
                </span>
              ))}
            </p>
          )}
        </div>
      )}

      <BoqColumnPicker
        open={showColumnPicker}
        onOpenChange={setShowColumnPicker}
        order={columnOrder}
        visible={visibleColumns}
        onToggle={toggleColumn}
        onReorder={setColumnOrder}
      />

      <BoqAlternateDialog
        open={!!altDialog}
        onOpenChange={(o) => { if (!o) setAltDialog(null); }}
        tenderId={tenderId}
        item={altDialog?.item ?? null}
        alternate={altDialog?.alternate ?? null}
        defaultLaborMarginPct={tenderMargins.labor}
        defaultMaterialMarginPct={tenderMargins.material}
        onSaved={() => {
          if (altDialog) setSelectedId(altDialog.item.id);
          void load();
        }}
      />

      <AlertDialog open={!!deleteAltTarget} onOpenChange={(o) => { if (!o && !altBusy) setDeleteAltTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Alt {deleteAltTarget?.alt_no}?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteAltTarget?.description} will be removed. This does not affect the tender total.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={altBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={altBusy} onClick={(e) => { e.preventDefault(); void handleConfirmDeleteAlt(); }}>
              {altBusy && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {(() => {
        const t = promoteTarget;
        const newAmount = t ? alternateAmount(t.item.quantity, t.alt.unit_rate) : 0;
        const change = t ? newAmount - (t.item.total_amount ?? 0) : 0;
        return (
          <AlertDialog open={!!t} onOpenChange={(o) => { if (!o && !altBusy) setPromoteTarget(null); }}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Make Alt {t?.alt.alt_no} the base rate?</AlertDialogTitle>
                <AlertDialogDescription>
                  {t?.item.item_code} — {t?.item.description}
                </AlertDialogDescription>
              </AlertDialogHeader>
              {t && (
                <div className="space-y-2 text-sm">
                  <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs space-y-1">
                    <div className="flex justify-between"><span className="text-muted-foreground">Rate</span><span className="font-mono">${fmt(t.item.unit_rate)} → ${fmt(t.alt.unit_rate)}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Line amount</span><span className="font-mono">${fmt(t.item.total_amount ?? 0)} → ${fmt(newAmount)}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Change</span><span className={`font-mono font-medium ${deltaClass(change)}`}>{formatDelta(change)}</span></div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    This changes the tender total (Direct Works) by {change < 0 ? "−" : "+"}${fmt(Math.abs(change))}. The current base will be kept as Alt {t.alt.alt_no}.
                  </p>
                </div>
              )}
              <AlertDialogFooter>
                <AlertDialogCancel disabled={altBusy}>Cancel</AlertDialogCancel>
                <AlertDialogAction disabled={altBusy} onClick={(e) => { e.preventDefault(); void handleConfirmPromote(); }}>
                  {altBusy && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}Make base rate
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        );
      })()}

      {showImport && (
        <TenderCostImportDialog tenderId={tenderId} initialMode="boq" onClose={() => setShowImport(false)} onImported={load} />
      )}

      <BoqElementLibraryPickerDialog
        open={showElementPicker}
        onClose={() => setShowElementPicker(false)}
        elements={elementLibrary}
        descriptions={descriptionLibrary}
        onConfirm={handleElementLibrarySelect}
      />

      <PriceListPickerDialog
        open={showPriceListPicker}
        onClose={() => setShowPriceListPicker(false)}
        priceList={priceList}
        onConfirm={handlePriceListSelect}
      />

      <AssignLibraryToBoqDialog
        open={showCostLibrary}
        onOpenChange={setShowCostLibrary}
        tenderId={tenderId}
        onAssigned={() => void load()}
      />

      <AssignCostDatabaseDialog
        open={showCostDatabase}
        onOpenChange={setShowCostDatabase}
        tenderId={tenderId}
        onAssigned={() => void load()}
      />

      <SaveToCostDatabaseDialog
        open={showSaveDatabase}
        onOpenChange={setShowSaveDatabase}
        tenderId={tenderId}
        itemCount={grouped ? flattenBoqItemsGrouped(grouped).length : 0}
        total={grouped?.grandTotal ?? 0}
      />

      <Dialog open={showBoqImport} onOpenChange={(o) => { setShowBoqImport(o); if (!o) countImports(); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>Add lines from a CMED BoQ file</DialogTitle>
          </DialogHeader>
          <BoqImportTab tenderId={tenderId} onAccepted={() => { void load(); countImports(); }} />
        </DialogContent>
      </Dialog>
      <Dialog open={showMapping} onOpenChange={(o) => { setShowMapping(o); if (!o) void load(); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-6xl">
          <DialogHeader>
            <DialogTitle>Map lines to BOQ items</DialogTitle>
          </DialogHeader>
          {showMapping && <BoqItemMappingTab tenderId={tenderId} isLocked={isLocked} />}
        </DialogContent>
      </Dialog>
      <BoqRevisionsDialog
        tenderId={tenderId}
        open={showRevisions}
        onOpenChange={setShowRevisions}
        onOpenImport={() => { setShowRevisions(false); setShowBoqImport(true); }}
      />

      {showAiDraft && (
        <AiBoqDraftDialog
          tenderId={tenderId}
          budgetCodes={budgetCodes}
          onClose={() => setShowAiDraft(false)}
          onAccepted={() => void load()}
        />
      )}

      {showPlanningBridge && (
        <TenderPlanningBridgeDialog
          tenderId={tenderId}
          open={showPlanningBridge}
          onOpenChange={setShowPlanningBridge}
          onSuccess={() => void load()}
        />
      )}

      {showWbsTemplate && (
        <ApplyWbsTemplateDialog
          tenderId={tenderId}
          open={showWbsTemplate}
          onOpenChange={setShowWbsTemplate}
          onSuccess={() => void load()}
        />
      )}

      {/* Assign form — intermediate step after Element Library or Price List selection */}
      {(() => {
        const pendingUnits = pendingElementSelections
          ? [...new Set(pendingElementSelections.map((s) => s.element.typical_unit ?? "ea"))]
          : pendingPriceListSelections
            ? [...new Set(pendingPriceListSelections.map((s) => s.unit ?? "ea"))]
            : [];
        const unitLabel = pendingUnits.length === 0 ? "" : pendingUnits.length === 1 ? pendingUnits[0] : pendingUnits.join(", ");
        return (
      <Dialog
        open={!!pendingElementSelections || !!pendingPriceListSelections}
        onOpenChange={(open) => {
          if (!open) {
            setPendingElementSelections(null);
            setPendingPriceListSelections(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Assign Level & Settings</DialogTitle>
            <DialogDescription>
              {(pendingElementSelections?.length ?? pendingPriceListSelections?.length ?? 0)} item(s) selected from {pendingPriceListSelections ? "the Price List" : "Element Library"}.
              Set the WBS Level, Building, Budget Code, and Quantity before adding to BOQ.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-2">
            <div className="space-y-1">
              <label className="text-xs font-medium">Level</label>
              <select
                value={elementAssignForm.level}
                onChange={(e) => setElementAssignForm({ ...elementAssignForm, level: e.target.value })}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              >
                <option value="All">All — unallocated</option>
                {wbsLevels.map((l) => <option key={l.id} value={l.wbs_code}>{l.wbs_code} — {l.wbs_name}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Building</label>
              <select
                value={elementAssignForm.building_code}
                onChange={(e) => setElementAssignForm({ ...elementAssignForm, building_code: e.target.value })}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              >
                <option value="">Select...</option>
                {wbsBuildings.map((b) => <option key={b.id} value={b.wbs_code}>{b.wbs_code} — {b.wbs_name}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Budget Code</label>
              <select
                value={elementAssignForm.budget_code}
                onChange={(e) => setElementAssignForm({ ...elementAssignForm, budget_code: e.target.value })}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              >
                <option value="">Select...</option>
                {budgetCodes.map((c) => <option key={c.id} value={c.code}>{c.code} — {c.description}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Quantity{unitLabel ? ` (${unitLabel})` : ""}</label>
              <input
                type="number"
                step="any"
                value={elementAssignForm.quantity}
                onChange={(e) => setElementAssignForm({ ...elementAssignForm, quantity: e.target.value })}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Labor Margin %</label>
              <input
                type="number"
                step="any"
                value={elementAssignForm.labor_margin_pct}
                onChange={(e) => setElementAssignForm({ ...elementAssignForm, labor_margin_pct: e.target.value })}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Material Margin %</label>
              <input
                type="number"
                step="any"
                value={elementAssignForm.material_margin_pct}
                onChange={(e) => setElementAssignForm({ ...elementAssignForm, material_margin_pct: e.target.value })}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => { setPendingElementSelections(null); setPendingPriceListSelections(null); }}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button onClick={pendingPriceListSelections ? handleSubmitPriceListAssign : handleSubmitElementAssign} disabled={saving}>
              {saving ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Plus className="mr-1 h-4 w-4" />}
              Add {pendingElementSelections?.length ?? pendingPriceListSelections?.length ?? 0} Item(s)
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
        );
      })()}

      {/* SOP-QS-003 §7.3 BR7 — Refresh confirmation. Opening this dialog has
          already built a preview (no write); closing it (Cancel/backdrop)
          discards that preview and writes nothing. Only "Confirm Refresh"
          commits. */}
      <Dialog
        open={!!refreshTarget}
        onOpenChange={(open) => {
          if (!open) closeRefreshDialog();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Refresh from Library</DialogTitle>
            <DialogDescription>
              {refreshTarget?.description} — this overwrites the rate build-up and net costs from the
              current library data. Your margins are not changed.
            </DialogDescription>
          </DialogHeader>

          {loadingRefreshPreview ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : refreshPreview ? (
            <div className="space-y-3">
              <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs">
                <div className="grid grid-cols-3 gap-2 font-medium text-muted-foreground">
                  <span />
                  <span className="text-right">Before</span>
                  <span className="text-right">After</span>
                </div>
                <div className="mt-1 grid grid-cols-3 gap-2">
                  <span className="text-muted-foreground">Net direct rate</span>
                  <span className="text-right font-mono">${fmt(refreshPreview.before.snapshot_net_direct_rate)}</span>
                  <span className="text-right font-mono">${fmt(refreshPreview.after.snapshot_net_direct_rate)}</span>
                </div>
                <div className="mt-1 grid grid-cols-3 gap-2 border-t border-border pt-1">
                  <span className="text-muted-foreground">% change</span>
                  <span className="col-span-2 text-right font-mono">
                    {refreshPreview.before.snapshot_net_direct_rate !== 0
                      ? `${(((refreshPreview.after.snapshot_net_direct_rate - refreshPreview.before.snapshot_net_direct_rate) / refreshPreview.before.snapshot_net_direct_rate) * 100).toFixed(1)}%`
                      : "—"}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 border-t border-border pt-2 font-medium">
                  <span>Unit rate</span>
                  <span className="text-right font-mono">${fmt(refreshPreview.before.unit_rate)}</span>
                  <span className="text-right font-mono">${fmt(refreshPreview.after.unit_rate)}</span>
                </div>
              </div>

              {!refreshPreview.reconciles && (
                <p className="text-xs text-status-atrisk-fg">
                  Library recipe lines don&apos;t fully reconcile with the header rate — review before confirming.
                </p>
              )}

              {refreshPreview.equipmentSubconShare > EQUIPMENT_SUBCON_GUARDRAIL_PCT / 100 && (
                <p className="text-xs text-status-atrisk-fg">
                  This rate is {(refreshPreview.equipmentSubconShare * 100).toFixed(0)}% equipment/subcontract —
                  material_margin_pct will apply to that amount too. Review the margin before confirming.
                </p>
              )}
            </div>
          ) : null}

          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={closeRefreshDialog} disabled={committingRefresh}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleConfirmRefresh}
              disabled={!refreshPreview || loadingRefreshPreview || committingRefresh}
            >
              {committingRefresh && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
              Confirm Refresh
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
