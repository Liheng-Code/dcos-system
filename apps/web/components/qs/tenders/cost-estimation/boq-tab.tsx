"use client";

import { useEffect, useState, useCallback, Fragment, useRef, useMemo } from "react";
import { Loader2, Plus, Trash2, Upload, ChevronDown, ChevronRight, Library, RefreshCw, Tag, Columns3, Sparkles, Blocks, Database, Layers, GitMerge, GitBranchPlus, MoreHorizontal, RotateCcw, CheckCircle2, TriangleAlert, FileCheck2, History, Link2 } from "lucide-react";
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
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useFillHeight } from "./use-fill-height";
import { TABLE_HEAD } from "./summary-ui";
import { clearSaved, isString, isStringArray, useSavedState } from "./use-saved-view";
import { BoqAlternateDialog } from "./boq-alternate-dialog";
import { AlternateSubRows, AlternateToggle, formatDelta, deltaClass } from "./boq-alternate-rows";
import { TenderCostImportDialog } from "./tender-cost-import-dialog";
import { useTenderPermissions } from "@/hooks/use-tender-permissions";
import { BoqImportTab } from "./boq-import-tab";
import { BoqRevisionsDialog } from "./boq-revisions-dialog";
import { BoqItemMappingTab } from "./boq-item-mapping-tab";
import { BoqNamedViews, type BoqViewSnapshot } from "./boq-named-views";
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
// the lines scroll and there is one scroll bar. Set apart from the lines: solid background (it covers rows scrolling under it),
// small capitals, and a rule underneath drawn as a shadow so it stays when the header sticks.
const BOQ_HEAD = TABLE_HEAD;

type ViewLevel = "main" | "detail" | "flat" | "matrix";
const isViewLevel = (v: unknown): v is ViewLevel => v === "main" || v === "detail" || v === "flat" || v === "matrix";
/** Simple shows what the line costs; Pricing shows how the rate is built (net, margin, rate). */
type DetailMode = "simple" | "pricing";
const isDetailMode = (v: unknown): v is DetailMode => v === "simple" || v === "pricing";
const SIMPLE_COLUMNS = ["description", "unit", "qty", "total_rate", "amount"];
/** Line checks the summary strip counts; clicking one shows only those lines. */
type LineIssue = "" | "uncoded" | "norate" | "zeroqty";
const UNCODED = "Unclassified";
function lineIssue(item: TenderBoqItem, issue: LineIssue, budgetCode: string): boolean {
  if (issue === "uncoded") return budgetCode === UNCODED;
  // Amount, not rate: lump-sum lines can carry an amount with no unit rate.
  if (issue === "norate") return Number(item.quantity ?? 0) > 0 && Number(item.total_amount ?? 0) === 0;
  if (issue === "zeroqty") return Number(item.quantity ?? 0) === 0;
  return true;
}

/** openMapping: open the BOQ item mapping tools straight away (links to the old Item mapping page). */
export function BoqTab({ tenderId, isLocked = false, openMapping = false }: { tenderId: string; isLocked?: boolean; openMapping?: boolean }) {
  const [grouped, setGrouped] = useState<BoqItemsGrouped | null>(null);
  const [budgetCodes, setBudgetCodes] = useState<BudgetCode[]>([]);
  const [wbsLevels, setWbsLevels] = useState<WbsProjectNode[]>([]);
  const [wbsBuildings, setWbsBuildings] = useState<WbsProjectNode[]>([]);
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
  const [viewLevel, setViewLevel] = useSavedState<ViewLevel>("boq.view", "detail", isViewLevel);
  const [detailMode, setDetailMode] = useSavedState<DetailMode>("boq.detailMode", "simple", isDetailMode);
  const [issue, setIssue] = useState<LineIssue>("");
  const [alternates, setAlternates] = useState<TenderBoqItemAlternate[]>([]);
  const [expandedAlt, setExpandedAlt] = useState<Set<string>>(new Set());
  const [altDialog, setAltDialog] = useState<{ item: TenderBoqItem; alternate: TenderBoqItemAlternate | null } | null>(null);
  const [promoteTarget, setPromoteTarget] = useState<{ item: TenderBoqItem; alt: TenderBoqItemAlternate } | null>(null);
  const [deleteAltTarget, setDeleteAltTarget] = useState<TenderBoqItemAlternate | null>(null);
  const [altBusy, setAltBusy] = useState(false);

  const allFlatColumns = useMemo(() => [
    { id: "description", label: "Description", align: "left" as const },
    { id: "unit", label: "Unit", align: "left" as const },
    { id: "qty", label: "Qty", align: "right" as const },
    { id: "labor_net", label: "Labor net($)", align: "right" as const },
    { id: "labor_margin", label: "Labor margin(%)", align: "right" as const },
    { id: "labor_rate", label: "Labor rate($)", align: "right" as const },
    { id: "material_net", label: "Material net($)", align: "right" as const },
    { id: "material_margin", label: "Material margin(%)", align: "right" as const },
    { id: "material_rate", label: "Material rate($)", align: "right" as const },
    { id: "total_rate", label: "Total rate($)", align: "right" as const },
    { id: "amount", label: "Amount", align: "right" as const },
    { id: "level", label: "Level", align: "left" as const },
    { id: "budget_code", label: "Budget Code", align: "left" as const },
    { id: "section", label: "Section", align: "left" as const },
    { id: "sub_section", label: "Sub Section", align: "left" as const },
    { id: "sub_element", label: "Sub element", align: "left" as const },
    { id: "discipline", label: "Discipline", align: "left" as const },
    { id: "item_code", label: "Item Code", align: "left" as const },
    { id: "rate_source", label: "Rate source", align: "left" as const },
    { id: "building_code", label: "Building", align: "left" as const },
  ], []);
  const columnIds = useMemo(() => allFlatColumns.map((c) => c.id), [allFlatColumns]);
  // Saved column choices; ids no longer known are dropped, new columns appear in the order.
  const [savedVisible, setSavedVisible] = useSavedState("boq.columns", columnIds.slice(0, 11), isStringArray);
  const visibleColumns = useMemo(() => new Set(savedVisible.filter((id) => columnIds.includes(id))), [savedVisible, columnIds]);
  const [showColumnPicker, setShowColumnPicker] = useState(false);

  function toggleColumn(colId: string) {
    setSavedVisible((prev) => (prev.includes(colId) ? prev.filter((id) => id !== colId) : [...prev, colId]));
  }

  const [savedOrder, setColumnOrder] = useSavedState("boq.columnOrder", columnIds, isStringArray);
  const columnOrder = useMemo(
    () => [...savedOrder.filter((id) => columnIds.includes(id)), ...columnIds.filter((id) => !savedOrder.includes(id))],
    [savedOrder, columnIds]);
  const [dragColId, setDragColId] = useState<string | null>(null);

  function handleColDragStart(e: React.DragEvent, colId: string) {
    setDragColId(colId);
    e.dataTransfer.effectAllowed = "move";
  }

  function handleColDragOver(e: React.DragEvent, targetId: string) {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (!dragColId || dragColId === targetId) return;
    setColumnOrder((prev) => {
      const next = [...prev];
      const fromIdx = next.indexOf(dragColId);
      const toIdx = next.indexOf(targetId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      next.splice(fromIdx, 1);
      next.splice(toIdx, 0, dragColId);
      return next;
    });
  }

  function handleColDragEnd() {
    setDragColId(null);
  }

  const orderedColumns = useMemo(
    () => columnOrder.map((id) => allFlatColumns.find((c) => c.id === id)).filter(Boolean) as typeof allFlatColumns,
    [columnOrder, allFlatColumns]
  );

  const flatItems = useMemo(() => grouped
    ? grouped.groups.flatMap((g) =>
        g.budgetCodes.flatMap((bc) =>
          bc.sections.flatMap((sec) =>
            sec.subSections.flatMap((ss) =>
              ss.items.map((item) => ({ ...item, _group: `${g.codeLetter} — ${g.groupName}`, _budgetCode: bc.code }))
            )
          )
        )
      )
    : [], [grouped]);

  // BOQ flat-view filters
  // Filters hold values of this tender's lines, so they are saved per tender.
  const [filterLevel, setFilterLevel] = useSavedState(`boq.filter.${tenderId}.level`, "", isString);
  const [filterSection, setFilterSection] = useSavedState(`boq.filter.${tenderId}.section`, "", isString);
  const [filterSubSection, setFilterSubSection] = useSavedState(`boq.filter.${tenderId}.subSection`, "", isString);
  const [filterSubElement, setFilterSubElement] = useSavedState(`boq.filter.${tenderId}.subElement`, "", isString);
  const [filterBudgetCode, setFilterBudgetCode] = useSavedState(`boq.filter.${tenderId}.budgetCode`, "", isString);
  const [filterMapping, setFilterMapping] = useSavedState<MappingFilter>(`boq.filter.${tenderId}.mapping`, "", isMappingFilter);

  const filterOptions = useMemo(() => {
    const levels = new Set<string>();
    const sections = new Set<string>();
    const subSections = new Set<string>();
    const subElements = new Set<string>();
    const budgetCodes = new Set<string>();
    for (const item of flatItems) {
      if (item.level) levels.add(item.level);
      if (item.section) sections.add(item.section);
      if (item.sub_section) subSections.add(item.sub_section);
      if (item.sub_element) subElements.add(item.sub_element);
      if (item._budgetCode) budgetCodes.add(item._budgetCode);
    }
    return {
      levels: Array.from(levels).sort(),
      sections: Array.from(sections).sort(),
      subSections: Array.from(subSections).sort(),
      subElements: Array.from(subElements).sort(),
      budgetCodes: Array.from(budgetCodes).sort(),
    };
  }, [flatItems]);

  const hasActiveFilters = filterLevel || filterSection || filterSubSection || filterSubElement || filterBudgetCode || filterMapping || issue;

  // Counted over every line, not the filtered ones, so the warnings don't vanish while filtering.
  const issueCounts = useMemo(() => ({
    uncoded: flatItems.filter((i) => lineIssue(i, "uncoded", i._budgetCode)).length,
    norate: flatItems.filter((i) => lineIssue(i, "norate", i._budgetCode)).length,
    zeroqty: flatItems.filter((i) => lineIssue(i, "zeroqty", i._budgetCode)).length,
  }), [flatItems]);

  function clearFilters() {
    setFilterLevel("");
    setFilterSection("");
    setFilterSubSection("");
    setFilterSubElement("");
    setFilterBudgetCode("");
    setFilterMapping("");
    setIssue("");
  }

  const filteredGrouped = useMemo(() => {
    if (!grouped) return null;
    if (!hasActiveFilters) return grouped;
    const result = { grandTotal: 0, groups: grouped.groups.map((g) => {
      const bcFiltered = g.budgetCodes.map((bc) => {
        const secFiltered = bc.sections.map((sec) => {
          const ssFiltered = sec.subSections.map((ss) => {
            const itemsFiltered = ss.items.filter((item) => {
              if (filterLevel && item.level !== filterLevel) return false;
              if (filterSection && item.section !== filterSection) return false;
              if (filterSubSection && (item.sub_section || "") !== filterSubSection) return false;
              if (filterSubElement && (item.sub_element || "") !== filterSubElement) return false;
              if (filterBudgetCode && bc.code !== filterBudgetCode) return false;
              if (issue && !lineIssue(item, issue, bc.code)) return false;
              if (filterMapping && mappingOf(item) !== filterMapping) return false;
              return true;
            });
            return { ...ss, items: itemsFiltered, subtotal: itemsFiltered.reduce((s, i) => s + (i.total_amount ?? 0), 0) };
          }).filter((ss) => ss.items.length > 0);
          return { ...sec, subSections: ssFiltered, subtotal: ssFiltered.reduce((s, ss) => s + ss.subtotal, 0) };
        }).filter((sec) => sec.subSections.length > 0);
        return { ...bc, sections: secFiltered, subtotal: secFiltered.reduce((s, sec) => s + sec.subtotal, 0) };
      }).filter((bc) => bc.sections.length > 0);
      return { ...g, budgetCodes: bcFiltered, subtotal: bcFiltered.reduce((s, bc) => s + bc.subtotal, 0) };
    }).filter((g) => g.budgetCodes.length > 0) };
    result.grandTotal = result.groups.reduce((s, g) => s + g.subtotal, 0);
    return result;
  }, [grouped, hasActiveFilters, filterLevel, filterSection, filterSubSection, filterSubElement, filterBudgetCode, filterMapping, issue]);

  const filteredFlatItems = useMemo(() => {
    if (!hasActiveFilters) return flatItems;
    return flatItems.filter((item) => {
      if (filterLevel && item.level !== filterLevel) return false;
      if (filterSection && item.section !== filterSection) return false;
      if (filterSubSection && (item.sub_section || "") !== filterSubSection) return false;
      if (filterSubElement && (item.sub_element || "") !== filterSubElement) return false;
      if (filterBudgetCode && item._budgetCode !== filterBudgetCode) return false;
      if (issue && !lineIssue(item, issue, item._budgetCode)) return false;
      if (filterMapping && mappingOf(item) !== filterMapping) return false;
      return true;
    });
  }, [flatItems, hasActiveFilters, filterLevel, filterSection, filterSubSection, filterSubElement, filterBudgetCode, filterMapping, issue]);

  // What a named view saves and brings back.
  const viewSnapshot = useMemo<BoqViewSnapshot>(() => ({
    view: viewLevel,
    detailMode,
    columns: [...visibleColumns],
    columnOrder,
    filters: {
      level: filterLevel, section: filterSection, subSection: filterSubSection, subElement: filterSubElement,
      budgetCode: filterBudgetCode, mapping: filterMapping,
    },
  }), [viewLevel, detailMode, visibleColumns, columnOrder, filterLevel, filterSection, filterSubSection, filterSubElement, filterBudgetCode, filterMapping]);

  function applyView(s: BoqViewSnapshot) {
    if (isViewLevel(s.view)) setViewLevel(s.view);
    if (isDetailMode(s.detailMode)) setDetailMode(s.detailMode);
    setSavedVisible(s.columns);
    setColumnOrder(s.columnOrder);
    const f = s.filters;
    setFilterLevel(f.level ?? "");
    setFilterSection(f.section ?? "");
    setFilterSubSection(f.subSection ?? "");
    setFilterSubElement(f.subElement ?? "");
    setFilterBudgetCode(f.budgetCode ?? "");
    setFilterMapping(isMappingFilter(f.mapping) ? f.mapping : "");
    setIssue("");
  }

  const columnPickerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!showColumnPicker) return;
    function handleClickOutside(e: MouseEvent) {
      if (columnPickerRef.current && !columnPickerRef.current.contains(e.target as Node)) {
        setShowColumnPicker(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showColumnPicker]);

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
  const canSaveDatabase = canQs("qs_cost_database", "can_create");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [g, codes, wbsNodes] = await Promise.all([getBoqItemsGrouped(tenderId), getBudgetCodes(), getWbsProjectNodes(tenderId)]);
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
      setWbsLevels(wbsNodes.levels);
      setWbsBuildings(wbsNodes.buildings);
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

  // Back to the default view, columns and no filters. Other tenders' filters are kept.
  function resetView() {
    clearSaved("boq.view");
    clearSaved("boq.column");
    clearSaved(`boq.filter.${tenderId}.`);
    clearSaved("boq.detailMode");
    setViewLevel("detail");
    setDetailMode("simple");
    setIssue("");
    setSavedVisible(columnIds.slice(0, 11));
    setColumnOrder(columnIds);
    for (const set of [setFilterLevel, setFilterSection, setFilterSubSection, setFilterSubElement, setFilterBudgetCode]) set("");
    setFilterMapping("");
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

  function toggleAltExpanded(itemId: string) {
    setExpandedAlt((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId); else next.add(itemId);
      return next;
    });
  }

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

  if (loading) return <div className="flex items-center justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

  const display = filteredGrouped ?? grouped!;
  const visibleItems = hasActiveFilters ? filteredFlatItems : flatItems;
  const altSummary = summarizeAlternates(visibleItems, alternates);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {flatItems.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground mr-1">Filter:</span>
            <select value={filterBudgetCode} onChange={(e) => setFilterBudgetCode(e.target.value)} className="rounded border border-border bg-background px-2 py-1 text-xs outline-hidden focus:border-primary">
              <option value="">All budget codes</option>
              {filterOptions.budgetCodes.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={filterLevel} onChange={(e) => setFilterLevel(e.target.value)} className="rounded border border-border bg-background px-2 py-1 text-xs outline-hidden focus:border-primary">
              <option value="">All levels</option>
              {filterOptions.levels.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
            <select value={filterSection} onChange={(e) => setFilterSection(e.target.value)} className="rounded border border-border bg-background px-2 py-1 text-xs outline-hidden focus:border-primary">
              <option value="">All sections</option>
              {filterOptions.sections.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <select value={filterSubSection} onChange={(e) => setFilterSubSection(e.target.value)} className="rounded border border-border bg-background px-2 py-1 text-xs outline-hidden focus:border-primary">
              <option value="">All sub sections</option>
              {filterOptions.subSections.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <select value={filterSubElement} onChange={(e) => setFilterSubElement(e.target.value)} className="rounded border border-border bg-background px-2 py-1 text-xs outline-hidden focus:border-primary">
              <option value="">All sub elements</option>
              {filterOptions.subElements.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <select value={filterMapping} onChange={(e) => setFilterMapping(e.target.value as MappingFilter)} aria-label="BOQ item link"
              className="rounded border border-border bg-background px-2 py-1 text-xs outline-hidden focus:border-primary">
              {MAPPING_FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>
            {hasActiveFilters && (
              <button onClick={clearFilters} className="text-xs text-muted-foreground hover:text-foreground underline ml-1">
                Clear
              </button>
            )}
        </div>
        ) : <span />}
        <div className="flex flex-wrap gap-2 items-center justify-end">
          <div className="flex rounded-md border border-border overflow-hidden mr-2">
            <button
              onClick={() => setViewLevel("main")}
              className={`px-3 py-1.5 text-xs font-medium transition-colors ${viewLevel === "main" ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-muted/50"}`}
            >Main</button>
            <button
              onClick={() => setViewLevel("detail")}
              className={`px-3 py-1.5 text-xs font-medium transition-colors ${viewLevel === "detail" ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-muted/50"}`}
            >Detail</button>
            <button
              onClick={() => setViewLevel("flat")}
              className={`px-3 py-1.5 text-xs font-medium transition-colors ${viewLevel === "flat" ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-muted/50"}`}
            >Flat</button>
            <button
              onClick={() => setViewLevel("matrix")}
              className={`px-3 py-1.5 text-xs font-medium transition-colors ${viewLevel === "matrix" ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-muted/50"}`}
            >Matrix (LBS)</button>
          </div>
          {viewLevel === "detail" && (
            <div className="flex rounded-md border border-border overflow-hidden mr-2" role="group" aria-label="Columns shown">
              <button
                onClick={() => setDetailMode("simple")}
                title="Unit, quantity, rate and amount"
                className={`px-3 py-1.5 text-xs font-medium transition-colors ${detailMode === "simple" ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-muted/50"}`}
              >Simple</button>
              <button
                onClick={() => setDetailMode("pricing")}
                title="Net cost, margin and rate for labour and material"
                className={`px-3 py-1.5 text-xs font-medium transition-colors ${detailMode === "pricing" ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-muted/50"}`}
              >Pricing</button>
            </div>
          )}
          <BoqNamedViews current={viewSnapshot} onApply={applyView} />
          {viewLevel === "flat" && (
            <div className="relative" ref={columnPickerRef}>
              <Button size="sm" variant="outline" onClick={() => setShowColumnPicker(!showColumnPicker)}>
                <Columns3 className="mr-1 h-3.5 w-3.5" /> Columns
              </Button>
              {showColumnPicker && (
                <div className="absolute right-0 top-full z-50 mt-1 w-56 rounded-lg border border-border bg-background shadow-ds-3 p-2 space-y-0.5">
                  <p className="text-[10px] text-muted-foreground px-2 pb-1">Drag to reorder · Click to toggle</p>
                  {orderedColumns.map((col) => (
                    <div
                      key={col.id}
                      draggable
                      onDragStart={(e) => handleColDragStart(e, col.id)}
                      onDragOver={(e) => handleColDragOver(e, col.id)}
                      onDragEnd={handleColDragEnd}
                      className={`flex items-center gap-2 px-2 py-1 rounded text-xs cursor-grab active:cursor-grabbing select-none transition-colors ${
                        dragColId === col.id ? "bg-primary/10 opacity-50" : "hover:bg-muted/50"
                      }`}
                    >
                      <span className="text-muted-foreground text-[10px]">⠿</span>
                      <input
                        type="checkbox"
                        checked={visibleColumns.has(col.id)}
                        onChange={() => toggleColumn(col.id)}
                        className="h-3 w-3"
                      />
                      {col.label}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          {isLocked && can("tender_boq", "can_create") && (
            <span className="text-xs text-status-atrisk-fg">Pricing locked — adding lines is disabled</span>
          )}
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
          {importCount > 0 && (
            <Button size="sm" variant="outline" onClick={() => setShowRevisions(true)}>
              <History className="mr-1 h-4 w-4" /> Revisions
              <span className="ml-1 rounded-full bg-muted px-1.5 text-[10px] font-semibold">{importCount}</span>
            </Button>
          )}
          <DropdownMenu>
              <DropdownMenuTrigger render={<Button size="sm" variant="outline" disabled={saving} aria-label="More actions" />}>
                <MoreHorizontal className="mr-1 h-4 w-4" /> More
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
                  <DropdownMenuItem onClick={() => setShowSaveDatabase(true)} disabled={!grouped || flattenBoqItemsGrouped(grouped).length === 0}>
                    <Database /> Save a copy to Cost Database
                  </DropdownMenuItem>
                )}
                {(canAdd || canSaveDatabase) && <DropdownMenuSeparator />}
                <DropdownMenuItem onClick={resetView}><RotateCcw /> Reset view</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
        </div>
      </div>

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

      {!grouped || grouped.groups.length === 0 ? (
        <div className="rounded-lg border px-6 py-8 text-center text-sm text-muted-foreground">No BOQ lines yet. Use Add lines to start, for example from a library or a CMED BoQ file.</div>
      ) : display.groups.length === 0 ? (
        <div className="rounded-lg border px-6 py-8 text-center text-sm text-muted-foreground">No items match the selected filters</div>
      ) : viewLevel === "main" ? (
        <div ref={fitTableBox} style={{ maxHeight: tableMaxHeight }} className="overflow-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className={BOQ_HEAD}>
              <tr>
                <th className="text-left px-3 py-2 font-medium">Group</th>
                <th className="text-right px-3 py-2 font-medium">Budget Codes</th>
                <th className="text-right px-3 py-2 font-medium">Items</th>
                <th className="text-right px-3 py-2 font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {display.groups.map((g) => {
                const itemCount = g.budgetCodes.reduce((m, b) => m + b.sections.reduce((k, s) => k + s.subSections.reduce((j, ss) => j + ss.items.length, 0), 0), 0);
                return (
                <tr key={`main-${g.codeLetter}`} className="bg-surface-sunken cursor-pointer" onClick={() => toggle(g.codeLetter)}>
                  <td className="px-3 py-2 font-semibold flex items-center gap-1">
                    {collapsed.has(g.codeLetter) ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    {g.codeLetter} — {g.groupName}
                  </td>
                  <td className="px-3 py-2 text-right text-xs">{g.budgetCodes.length}</td>
                  <td className="px-3 py-2 text-right text-xs">{itemCount}</td>
                  <td className="px-3 py-2 text-right font-semibold">${fmt(g.subtotal)}</td>
                </tr>
                );
              })}
              <tr className="font-semibold border-t-2 border-border">
                <td className="px-3 py-2" colSpan={3}>Grand total</td>
                <td className="px-3 py-2 text-right">${fmt(display.grandTotal)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : viewLevel === "flat" ? (
        <div ref={fitTableBox} style={{ maxHeight: tableMaxHeight }} className="overflow-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className={BOQ_HEAD}>
              <tr>
                {orderedColumns.filter((c) => visibleColumns.has(c.id)).map((col) => (
                  <th key={col.id} className={`px-3 py-2 font-medium text-xs whitespace-nowrap ${col.align === "right" ? "text-right" : "text-left"}`}>
                    {col.label}
                  </th>
                ))}
                <th className="w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredFlatItems.map((item) => {
                const isLibrarySourced = item.rate_source === "dwl_work_item" || item.rate_source === "dwl_assembly";
                const isPriceListSourced = item.rate_source === "price_list";
                const staleness = getBoqItemStaleness(item, currentRates);
                const laborNet = item.labor_net_cost ?? 0;
                const laborMargin = item.labor_margin_pct ?? 0;
                const laborRate = laborNet * (1 + laborMargin / 100);
                const materialNet = item.material_net_cost ?? 0;
                const materialMargin = item.material_margin_pct ?? 0;
                const materialRate = materialNet * (1 + materialMargin / 100);
                const totalRate = laborRate + materialRate;
                const itemAlts = altsByItem.get(item.id) ?? [];
                const altExpanded = expandedAlt.has(item.id);
                const flatColumnIds = orderedColumns.filter((c) => visibleColumns.has(c.id)).map((c) => c.id);
                return (
                  <Fragment key={item.id}>
                  <tr className="hover:bg-muted/30">
                    {orderedColumns.filter((c) => visibleColumns.has(c.id)).map((col) => {
                      if (col.id === "description") {
                        return (
                          <td key="description" className="px-3 py-1.5 text-xs max-w-[250px]">
                            <div className="flex items-center gap-1">
                              <AlternateToggle count={itemAlts.length} expanded={altExpanded} onToggle={() => toggleAltExpanded(item.id)} />
                              <span className="truncate">{item.description}</span>
                              <MappingDot item={item} />
                            </div>
                            {(staleness.rateChangedSincePriced || staleness.libraryPriceExpired || isPriceListSourced) && (
                              <div className="mt-0.5 flex flex-wrap gap-1">
                                {staleness.rateChangedSincePriced && <Badge variant="outline" className="border-status-atrisk-line bg-status-atrisk-bg text-status-atrisk-fg text-[9px]">Rate changed</Badge>}
                                {staleness.libraryPriceExpired && <Badge variant="outline" className="text-muted-foreground text-[9px]">Expired</Badge>}
                                {isPriceListSourced && <Badge variant="outline" className="border-status-complete-line bg-surface-info-soft text-tone-info-fg text-[9px]">Price list</Badge>}
                              </div>
                            )}
                          </td>
                        );
                      }
                      const valueMap: Record<string, { text: string; cls?: string }> = {
                        unit: { text: item.unit },
                        qty: { text: fmt(item.quantity), cls: "font-medium" },
                        labor_net: { text: `$${fmt(laborNet)}` },
                        labor_margin: { text: `${fmt(laborMargin)}%` },
                        labor_rate: { text: `$${fmt(laborRate)}`, cls: "font-medium" },
                        material_net: { text: `$${fmt(materialNet)}` },
                        material_margin: { text: `${fmt(materialMargin)}%` },
                        material_rate: { text: `$${fmt(materialRate)}`, cls: "font-medium" },
                        total_rate: { text: `$${fmt(totalRate)}`, cls: "font-medium" },
                        amount: { text: `$${fmt(item.total_amount)}`, cls: "font-medium" },
                        level: { text: item.level },
                        budget_code: { text: item._budgetCode },
                        section: { text: item.section },
                        sub_section: { text: item.sub_section || "" },
                        sub_element: { text: item.sub_element || "" },
                        discipline: { text: item.discipline || "" },
                        item_code: { text: item.item_code },
                        rate_source: { text: isInstalledCostSnapshot(item.rate_build_up) ? "Cost Library" : item.rate_source },
                        building_code: { text: item.building_code },
                      };
                      const v = valueMap[col.id];
                      if (!v) return null;
                      return (
                        <td key={col.id} className={`px-3 py-1.5 text-xs whitespace-nowrap ${col.align === "right" ? "text-right" : ""} ${v.cls ?? ""}`}>
                          {v.text}
                        </td>
                      );
                    })}
                    <td className="px-2 py-1.5">
                      <div className="flex items-center justify-end gap-2">
                        {/* Keep alternates reachable when the Description column is hidden. */}
                        {!visibleColumns.has("description") && (
                          <AlternateToggle count={itemAlts.length} expanded={altExpanded} onToggle={() => toggleAltExpanded(item.id)} />
                        )}
                        {canEditAlt && (
                          <button onClick={() => setAltDialog({ item, alternate: null })} className="text-muted-foreground hover:text-trade-finishes" title="Add alternate">
                            <GitBranchPlus className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {isLibrarySourced && can("tender_boq", "edit") && (
                          <button onClick={() => handleRefreshClick(item)} className="text-muted-foreground hover:text-text-link" disabled={refreshTarget?.id === item.id && loadingRefreshPreview} title="Refresh from Library">
                            {refreshTarget?.id === item.id && loadingRefreshPreview ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                          </button>
                        )}
                        {can("tender_boq", "delete") && (
                          <button onClick={() => handleDelete(item.id)} className="text-muted-foreground hover:text-status-blocked-fg" disabled={deletingId === item.id}>
                            {deletingId === item.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  {altExpanded && (
                    <AlternateSubRows
                      item={item}
                      alternates={itemAlts}
                      mode="flat"
                      flatColumnIds={flatColumnIds}
                      canEdit={canEditAlt}
                      onEdit={openAltEdit}
                      onDelete={setDeleteAltTarget}
                      onPromote={openAltPromote}
                    />
                  )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : viewLevel === "matrix" ? (
        <BoqQuantityMatrix
          boxRef={fitTableBox}
          maxHeight={tableMaxHeight}
          items={flatItems}
          isLocked={isLocked}
          onSaved={() => void load()}
        />
      ) : (
        <div ref={fitTableBox} style={{ maxHeight: tableMaxHeight }} className="overflow-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className={BOQ_HEAD}>
              <tr>
                <th className="text-left px-3 py-2 font-medium">Item</th>
                <th className="text-left px-3 py-2 font-medium">Unit</th>
                <th className="text-right px-3 py-2 font-medium">Qty</th>
                {detailMode === "pricing" && (
                  <>
                    <th className="text-right px-3 py-2 font-medium">Labor Net($)</th>
                    <th className="text-right px-3 py-2 font-medium">Labor Margin(%)</th>
                    <th className="text-right px-3 py-2 font-medium">Labor Rate($)</th>
                    <th className="text-right px-3 py-2 font-medium">Material Net($)</th>
                    <th className="text-right px-3 py-2 font-medium">Material Margin(%)</th>
                    <th className="text-right px-3 py-2 font-medium">Material Rate($)</th>
                  </>
                )}
                <th className="text-right px-3 py-2 font-medium">{detailMode === "pricing" ? "Total Rate($)" : "Rate($)"}</th>
                <th className="text-right px-3 py-2 font-medium">Amount</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {display.groups.flatMap((g) => g.budgetCodes).map((bc) => {
                const uncoded = bc.code === UNCODED;
                const bcKey = `bc:${bc.code}`;
                const lines = bc.sections.reduce((k, sec) => k + sec.subSections.reduce((j, ss) => j + ss.items.length, 0), 0);
                return (
                    <Fragment key={`bc-${bc.budgetCodeId}-${bc.code}`}>
                      <tr
                        className={`cursor-pointer ${uncoded ? "bg-status-atrisk-bg" : "bg-surface-sunken"}`}
                        onClick={() => toggle(bcKey)}
                      >
                        <td className="px-3 py-2" colSpan={detailMode === "pricing" ? 10 : 4}>
                          <div className="flex items-center gap-1.5 font-semibold">
                            {collapsed.has(bcKey) ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                            {uncoded ? <span className="text-status-atrisk-fg">No budget code</span> : <span>{bc.code} — {bc.description}</span>}
                            <span className="text-xs font-normal text-muted-foreground">· {lines} line{lines !== 1 ? "s" : ""}</span>
                            {uncoded && <span className="text-xs font-normal text-status-atrisk-fg">· To do: give these lines a budget code</span>}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right font-semibold">${fmt(bc.subtotal)}</td>
                        <td />
                      </tr>
                      {!collapsed.has(bcKey) && bc.sections.map((sec) => (
                        <Fragment key={`sec-${bc.budgetCodeId}-${sec.section}`}>
                          {sec.subSections.map((ss) => (
                            <Fragment key={`ss-${bc.budgetCodeId}-${sec.section}-${ss.subSection}`}>
                              {ss.items.map((item) => {
                                const isLibrarySourced = item.rate_source === "dwl_work_item" || item.rate_source === "dwl_assembly";
                                const isPriceListSourced = item.rate_source === "price_list";
                                const staleness = getBoqItemStaleness(item, currentRates);
                                const laborNet = item.labor_net_cost ?? 0;
                                const laborMargin = item.labor_margin_pct ?? 0;
                                const laborRate = laborNet * (1 + laborMargin / 100);
                                const materialNet = item.material_net_cost ?? 0;
                                const materialMargin = item.material_margin_pct ?? 0;
                                const materialRate = materialNet * (1 + materialMargin / 100);
                                const totalRate = laborRate + materialRate;
                                const itemAlts = altsByItem.get(item.id) ?? [];
                                const altExpanded = expandedAlt.has(item.id);
                                return (
                                <Fragment key={item.id}>
                                <tr>
                                  <td className="px-3 py-1.5 pl-8 text-xs">
                                    <div className="flex items-center gap-1">
                                      <AlternateToggle count={itemAlts.length} expanded={altExpanded} onToggle={() => toggleAltExpanded(item.id)} />
                                      <span>{item.description}</span>
                                    </div>
                                    <div className="text-[10px] text-muted-foreground">{sec.section}{ss.subSection !== "—" ? ` · ${ss.subSection}` : ""} · {item.level}</div>
                                    {(staleness.rateChangedSincePriced || staleness.libraryPriceExpired || isPriceListSourced) && (
                                      <div className="mt-1 flex flex-wrap gap-1">
                                        {staleness.rateChangedSincePriced && (
                                          <Badge variant="outline" className="border-status-atrisk-line bg-status-atrisk-bg text-status-atrisk-fg">
                                            Rate changed since priced
                                          </Badge>
                                        )}
                                        {staleness.libraryPriceExpired && (
                                          <Badge variant="outline" className="text-muted-foreground">
                                            Library price expired
                                          </Badge>
                                        )}
                                        {isPriceListSourced && (
                                          <Badge variant="outline" className="border-status-complete-line bg-surface-info-soft text-tone-info-fg">
                                            Linked to price list
                                          </Badge>
                                        )}
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-3 py-1.5 text-xs">{item.unit}</td>
                                  <td className="px-3 py-1.5 text-right text-xs">{fmt(item.quantity)}</td>
                                  {detailMode === "pricing" && (
                                    <>
                                      <td className="px-3 py-1.5 text-right text-xs">${fmt(laborNet)}</td>
                                      <td className="px-3 py-1.5 text-right text-xs">{fmt(laborMargin)}%</td>
                                      <td className="px-3 py-1.5 text-right text-xs font-medium">${fmt(laborRate)}</td>
                                      <td className="px-3 py-1.5 text-right text-xs">${fmt(materialNet)}</td>
                                      <td className="px-3 py-1.5 text-right text-xs">{fmt(materialMargin)}%</td>
                                      <td className="px-3 py-1.5 text-right text-xs font-medium">${fmt(materialRate)}</td>
                                    </>
                                  )}
                                  <td className="px-3 py-1.5 text-right text-xs font-medium">${fmt(totalRate)}</td>
                                  <td className="px-3 py-1.5 text-right text-xs font-medium">${fmt(item.total_amount)}</td>
                                  <td className="px-2 py-1.5">
                                    <div className="flex items-center justify-end gap-2">
                                      {canEditAlt && (
                                        <button onClick={() => setAltDialog({ item, alternate: null })} className="text-muted-foreground hover:text-trade-finishes" title="Add alternate">
                                          <GitBranchPlus className="h-3.5 w-3.5" />
                                        </button>
                                      )}
                                      {isLibrarySourced && can("tender_boq", "edit") && (
                                        <button
                                          onClick={() => handleRefreshClick(item)}
                                          className="text-muted-foreground hover:text-text-link"
                                          disabled={refreshTarget?.id === item.id && loadingRefreshPreview}
                                          title="Refresh from Library"
                                        >
                                          {refreshTarget?.id === item.id && loadingRefreshPreview ? (
                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                          ) : (
                                            <RefreshCw className="h-3.5 w-3.5" />
                                          )}
                                        </button>
                                      )}
                                      {can("tender_boq", "delete") && (
                                      <button onClick={() => handleDelete(item.id)} className="text-muted-foreground hover:text-status-blocked-fg" disabled={deletingId === item.id}>
                                        {deletingId === item.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                                      </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                                {altExpanded && (
                                  <AlternateSubRows
                                    item={item}
                                    alternates={itemAlts}
                                    mode={detailMode === "pricing" ? "detail" : "flat"}
                                    flatColumnIds={SIMPLE_COLUMNS}
                                    canEdit={canEditAlt}
                                    onEdit={openAltEdit}
                                    onDelete={setDeleteAltTarget}
                                    onPromote={openAltPromote}
                                  />
                                )}
                                </Fragment>
                                );
                              })}
                            </Fragment>
                          ))}
                        </Fragment>
                      ))}
                    </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {grouped && grouped.groups.length > 0 && (
        <div ref={summaryRef} className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
          <p className="text-sm font-medium">{(filteredGrouped ?? grouped)?.groups.reduce((n, g) => n + g.budgetCodes.reduce((m, b) => m + b.sections.reduce((k, s) => k + s.subSections.reduce((j, ss) => j + ss.items.length, 0), 0), 0), 0) ?? 0} item(s) · Direct Works ${fmt((filteredGrouped ?? grouped)?.grandTotal ?? 0)}</p>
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

      <BoqAlternateDialog
        open={!!altDialog}
        onOpenChange={(o) => { if (!o) setAltDialog(null); }}
        tenderId={tenderId}
        item={altDialog?.item ?? null}
        alternate={altDialog?.alternate ?? null}
        defaultLaborMarginPct={tenderMargins.labor}
        defaultMaterialMarginPct={tenderMargins.material}
        onSaved={() => {
          if (altDialog) setExpandedAlt((prev) => new Set(prev).add(altDialog.item.id));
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
