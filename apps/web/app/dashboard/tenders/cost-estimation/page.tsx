"use client";

import { Suspense, useEffect, useState, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { countTenderPriceParts, getProjectPrecontractDetailByProjectId, getTenderRegisterById, listTenderRegister, tenderIsLocked, type TenderPricePart } from "@/lib/qs/qs-queries";
import { useProject } from "@/components/dashboard/project-context";
import { useTenderPermissions } from "@/hooks/use-tender-permissions";
import { Loader2, Calculator, Lock } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { BoqTab } from "@/components/qs/tenders/cost-estimation/boq-tab";
import { PriceListTab } from "@/components/qs/tenders/cost-estimation/price-list-tab";
import { SubQuotesTab } from "@/components/qs/tenders/cost-estimation/sub-quotes-tab";
import { PreliminariesTab } from "@/components/qs/tenders/cost-estimation/preliminaries-tab";
import { RisksTab } from "@/components/qs/tenders/cost-estimation/risks-tab";
import { ExcludeItemsTab } from "@/components/qs/tenders/cost-estimation/exclude-items-tab";
import { BidSummaryTab } from "@/components/qs/tenders/cost-estimation/bid-summary-tab";
import { CoverSummaryTab } from "@/components/qs/tenders/cost-estimation/cover-summary-tab";
import { CostSummaryTab } from "@/components/qs/tenders/cost-estimation/cost-summary-tab";
import { CostPerM2Tab } from "@/components/qs/tenders/cost-estimation/cost-per-m2-tab";
import { ProjectBudgetTab } from "@/components/qs/tenders/cost-estimation/project-budget-tab";
import { CostEstimationSteps, type StepDef } from "@/components/qs/tenders/cost-estimation/cost-estimation-steps";
import { useSavedState } from "@/components/qs/tenders/cost-estimation/use-saved-view";

type Tab = "bid" | "boq" | "price_list" | "preliminaries" | "cover" | "subquotes" | "risks" | "cost_summary" | "project_budget" | "cost_per_m2" | "exclude_items";

type Step = "build" | "price" | "summary";

// Three steps in work order: build the BOQ, price it, then the bid. Each step is one page.
const STEPS: { key: Step; label: string }[] = [
  { key: "build", label: "BOQ" },
  { key: "price", label: "Price" },
  { key: "summary", label: "Bid" },
];

// The pages each step is made of. Price and Bid show one part at a time, picked from the step's hover menu.
// The keys stay the old page names, so links such as ?tab=cover or ?tab=risks keep working.
const TABS: { key: Tab; stage: Step; label: string; hint?: string; permissionAction?: string }[] = [
  { key: "boq", stage: "build", label: "BOQ", permissionAction: "tender_boq" },
  { key: "price_list", stage: "price", label: "Price list", hint: "Rates the BOQ lines are priced from", permissionAction: "tender_price_list" },
  { key: "subquotes", stage: "price", label: "Sub quotes", hint: "Quotes from subcontractors", permissionAction: "tender_sub_quotes" },
  { key: "preliminaries", stage: "price", label: "Prelims", hint: "Site set-up, staff, insurance…", permissionAction: "tender_preliminaries" },
  { key: "risks", stage: "price", label: "Risks", hint: "Risks and their allowances", permissionAction: "tender_risks" },
  { key: "exclude_items", stage: "price", label: "Exclusions", hint: "What the price leaves out", permissionAction: "tender_exclude_items" },
  { key: "bid", stage: "summary", label: "Bid price", hint: "Revisions and the price build-up", permissionAction: "tender_bid_summary" },
  { key: "cover", stage: "summary", label: "Cover", hint: "The cost summary as printed", permissionAction: "tender_cover" },
  { key: "cost_summary", stage: "summary", label: "Cost summary", hint: "By level, section and budget code", permissionAction: "tender_cost_summary" },
  { key: "cost_per_m2", stage: "summary", label: "Cost/m²", hint: "Cost over the gross floor area", permissionAction: "tender_cost_per_m2" },
  { key: "project_budget", stage: "summary", label: "Budget", hint: "Net cost, price and margin", permissionAction: "tender_budget" },
];

const isTab = (v: unknown): v is Tab => TABS.some((t) => t.key === v);
const stageOf = (tab: Tab): Step => TABS.find((t) => t.key === tab)?.stage ?? "build";
const isPricePart = (v: unknown): v is TenderPricePart => TABS.some((t) => t.key === v && t.stage === "price");
type BidPart = "bid" | "cover" | "cost_summary" | "cost_per_m2" | "project_budget";
const isBidPart = (v: unknown): v is BidPart => TABS.some((t) => t.key === v && t.stage === "summary");

export default function CostEstimationPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>}>
      <CostEstimationContent />
    </Suspense>
  );
}

function CostEstimationContent() {
  const searchParams = useSearchParams();
  const tenderParam = searchParams.get("tender");
  const { selectedProjectId } = useProject();
  const { can, loaded: permsLoaded } = useTenderPermissions();
  const [tenders, setTenders] = useState<{ id: string; tender_no: string; title: string }[]>([]);
  const tabParam = searchParams.get("tab");
  // A page in the link wins; otherwise the page the user was last on.
  const [savedTab, setTab] = useSavedState<Tab>("tab", "boq", isTab);
  // The Price part last looked at, so going back to Price lands there.
  const [savedPart, setSavedPart] = useSavedState<TenderPricePart>("pricePart", "price_list", isPricePart);
  const [savedBidPart, setSavedBidPart] = useSavedState<BidPart>("bidPart", "bid", isBidPart);
  // The old Item mapping page now opens as a panel on the BOQ page; links to it (from Planning) still work.
  const mappingLink = tabParam === "boq_mapping";
  const [linkTab] = useState(() => (mappingLink ? "boq" : isTab(tabParam) ? tabParam : null));
  const [linkUsed, setLinkUsed] = useState(false);
  const tab = linkTab && !linkUsed ? linkTab : savedTab;
  const step = stageOf(tab);
  const [loading, setLoading] = useState(true);
  const [pickedTenderId, setPickedTenderId] = useState<string | null>(null);
  // Row counts per Price part, refreshed each time the Price menu opens.
  const [priceCounts, setPriceCounts] = useState<{ tenderId: string; counts: Record<TenderPricePart, number> } | null>(null);

  const visibleTabs = useMemo(() => {
    if (!permsLoaded) return [];
    return TABS.filter((t) => !t.permissionAction || can(t.permissionAction, "view"));
  }, [permsLoaded, can]);
  const visibleSteps = STEPS.filter((s) => visibleTabs.some((t) => t.stage === s.key));
  const priceParts = visibleTabs.map((t) => t.key).filter(isPricePart);
  const bidParts = visibleTabs.map((t) => t.key).filter(isBidPart);
  const wantedPart = isPricePart(tab) ? tab : savedPart;
  const pricePart = priceParts.includes(wantedPart) ? wantedPart : priceParts[0];
  const wantedBidPart = isBidPart(tab) ? tab : savedBidPart;
  const bidPart = bidParts.includes(wantedBidPart) ? wantedBidPart : bidParts[0];
  const activePart = step === "price" ? pricePart : step === "summary" ? bidPart : undefined;

  useEffect(() => {
    let query = listTenderRegister("id,tender_no,title");
    if (selectedProjectId) query = query.eq("project_id", selectedProjectId);
    query.then(({ data }) => {
      if (data) setTenders(data);
      setLoading(false);
    });
  }, [selectedProjectId]);

  // A project has at most one tender: with a project chosen in the top bar, that tender is the one.
  // Otherwise the tender picked here, or the one in the link; only tenders in the list count.
  const projectTender = selectedProjectId && tenders.length === 1 ? tenders[0] : null;
  const wantedTenderId = pickedTenderId ?? tenderParam ?? "";
  const selectedTenderId = projectTender?.id ?? (tenders.some((t) => t.id === wantedTenderId) ? wantedTenderId : "");
  const selectedTender = tenders.find((t) => t.id === selectedTenderId);

  // Pricing is frozen by the DB from Internal Review onward (tender_is_locked, migration
  // 20260928000002_tender_gates.sql); say so up front rather than failing on every save.
  const [locked, setLocked] = useState<{ tenderId: string; locked: boolean; stage: string | null } | null>(null);
  useEffect(() => {
    if (!selectedTenderId) return;
    void (async () => {
      const [{ data }, { data: tender }] = await Promise.all([
        tenderIsLocked({ p_tender_id: selectedTenderId }),
        getTenderRegisterById(selectedTenderId, "project_id"),
      ]);
      let stage: string | null = null;
      if (tender?.project_id) {
        const { data: pd } = await getProjectPrecontractDetailByProjectId(tender.project_id);
        stage = pd?.tender_stage ?? null;
      }
      setLocked({ tenderId: selectedTenderId, locked: data === true, stage });
    })();
  }, [selectedTenderId]);
  const isLocked = locked?.tenderId === selectedTenderId && locked.locked;
  const lockedStage = isLocked ? locked?.stage ?? null : null;
  const isClosedOut = lockedStage === "awarded" || lockedStage === "unsuccessful" || lockedStage === "closed";

  const counts = priceCounts?.tenderId === selectedTenderId ? priceCounts.counts : null;

  const stepDefs: StepDef[] = visibleSteps.map((s) => ({
    key: s.key,
    label: s.label,
    parts: s.key === "build" ? undefined : visibleTabs.filter((t) => t.stage === s.key).map((t) => ({
      key: t.key, label: t.label, hint: t.hint, count: isPricePart(t.key) ? counts?.[t.key] : undefined,
    })),
  }));

  // A step opens on the part last looked at in it.
  function goStep(s: string) {
    setLinkUsed(true);
    setTab(s === "price" ? (pricePart ?? "price_list") : s === "summary" ? (bidPart ?? "bid") : "boq");
  }

  function goPart(p: string) {
    if (!isTab(p)) return;
    setLinkUsed(true);
    setTab(p);
    if (isPricePart(p)) setSavedPart(p);
    if (isBidPart(p)) setSavedBidPart(p);
  }

  function refreshCounts(stepKey: string) {
    if (stepKey !== "price" || !selectedTenderId) return;
    const id = selectedTenderId;
    countTenderPriceParts(id).then((c) => setPriceCounts({ tenderId: id, counts: c })).catch(() => {});
  }

  if (loading) return <div className="flex items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="flex flex-col gap-4">
      {/* One header row: the page, its tender (switch + lock state) and the three steps. No second row of tabs. */}
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">Cost Estimation</h1>
          {projectTender ? (
            <span className="rounded-md border border-border bg-muted/40 px-2.5 py-1 text-sm font-medium" title="The tender of the project chosen in the top bar">
              {projectTender.tender_no} · {projectTender.title}
            </span>
          ) : (
            <select
              aria-label="Tender"
              value={selectedTenderId}
              onChange={(e) => setPickedTenderId(e.target.value)}
              className="max-w-sm rounded-md border border-border bg-background px-2.5 py-1 text-sm font-medium"
            >
              <option value="">Choose a tender…</option>
              {tenders.map((t) => (<option key={t.id} value={t.id}>{t.tender_no} · {t.title}</option>))}
            </select>
          )}
          {selectedTenderId && isLocked && (
            <Popover>
              <PopoverTrigger
                render={<button type="button" />}
                className="inline-flex items-center gap-1 rounded-full border border-status-atrisk-line bg-status-atrisk-bg px-2.5 py-0.5 text-xs font-medium text-status-atrisk-fg hover:border-status-atrisk-fg"
              >
                <Lock className="h-3.5 w-3.5" /> Pricing locked
              </PopoverTrigger>
              <PopoverContent align="start" className="w-80 text-sm">
                {isClosedOut ? (
                  <>
                    The tender is {lockedStage === "awarded" ? "Awarded" : lockedStage === "unsuccessful" ? "Unsuccessful" : "Closed"}, so its bid is a frozen record.
                    {lockedStage === "awarded" ? " Price changes now belong in the post-contract project's BOQ and Variations." : ""}
                  </>
                ) : (
                  <>
                    The tender is under internal review, approved or submitted, so lines can&apos;t be added or changed. Return the bid to
                    Tendering (project → Bid Approval) or record an addendum to change it.
                  </>
                )}
              </PopoverContent>
            </Popover>
          )}
          {selectedTenderId && stepDefs.length > 0 && (
            <div className="ml-auto">
              <CostEstimationSteps
                steps={stepDefs}
                activeStep={step}
                activePart={activePart}
                onStep={goStep}
                onPart={(_, part) => goPart(part)}
                onOpen={refreshCounts}
              />
            </div>
          )}
        </div>
        {!selectedTender && <p className="text-sm text-muted-foreground">Build the tender BOQ, price it, then prepare the bid</p>}
      </div>

      {selectedTenderId ? (
        <>
          {step === "build" && <BoqTab key={selectedTenderId} tenderId={selectedTenderId} isLocked={isLocked} openMapping={mappingLink && !linkUsed} />}
          {step === "price" && pricePart === "price_list" && <PriceListTab tenderId={selectedTenderId} />}
          {step === "price" && pricePart === "subquotes" && <SubQuotesTab tenderId={selectedTenderId} />}
          {step === "price" && pricePart === "preliminaries" && <PreliminariesTab tenderId={selectedTenderId} />}
          {step === "price" && pricePart === "risks" && <RisksTab tenderId={selectedTenderId} />}
          {step === "price" && pricePart === "exclude_items" && <ExcludeItemsTab tenderId={selectedTenderId} />}
          {step === "summary" && bidPart === "bid" && <BidSummaryTab tenderId={selectedTenderId} />}
          {step === "summary" && bidPart === "cover" && <CoverSummaryTab tenderId={selectedTenderId} />}
          {step === "summary" && bidPart === "cost_summary" && <CostSummaryTab tenderId={selectedTenderId} />}
          {step === "summary" && bidPart === "cost_per_m2" && <CostPerM2Tab tenderId={selectedTenderId} />}
          {step === "summary" && bidPart === "project_budget" && <ProjectBudgetTab tenderId={selectedTenderId} />}
        </>
      ) : (
        <div className="rounded-lg border border-border px-6 py-16 text-center text-sm text-muted-foreground">
          <Calculator className="mx-auto h-12 w-12 mb-3 text-muted-foreground/50" />
          <p>Choose a tender next to the title, or pick its project in the top bar.</p>
        </div>
      )}
    </div>
  );
}
