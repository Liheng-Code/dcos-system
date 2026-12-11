"use client";

import { Suspense, useEffect, useState, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { getProjectPrecontractDetailByProjectId, getTenderRegisterById, listTenderRegister, tenderIsLocked } from "@/lib/qs/qs-queries";
import { useProject } from "@/components/dashboard/project-context";
import { useTenderPermissions } from "@/hooks/use-tender-permissions";
import { Loader2, Calculator } from "lucide-react";
import { cn } from "@/lib/utils";
import { BoqTab } from "@/components/qs/tenders/cost-estimation/boq-tab";
import { PriceListTab } from "@/components/qs/tenders/cost-estimation/price-list-tab";
import { PreliminariesTab } from "@/components/qs/tenders/cost-estimation/preliminaries-tab";
import { BidSummaryTab } from "@/components/qs/tenders/cost-estimation/bid-summary-tab";
import { CoverSummaryTab } from "@/components/qs/tenders/cost-estimation/cover-summary-tab";
import { SubQuotesTab } from "@/components/qs/tenders/cost-estimation/sub-quotes-tab";
import { RisksTab } from "@/components/qs/tenders/cost-estimation/risks-tab";
import { CostSummaryTab } from "@/components/qs/tenders/cost-estimation/cost-summary-tab";
import { ProjectBudgetTab } from "@/components/qs/tenders/cost-estimation/project-budget-tab";
import { CostPerM2Tab } from "@/components/qs/tenders/cost-estimation/cost-per-m2-tab";
import { ExcludeItemsTab } from "@/components/qs/tenders/cost-estimation/exclude-items-tab";
import { useSavedState } from "@/components/qs/tenders/cost-estimation/use-saved-view";

type Tab = "bid" | "boq" | "price_list" | "preliminaries" | "cover" | "subquotes" | "risks" | "cost_summary" | "project_budget" | "cost_per_m2" | "exclude_items";

type Stage = "build" | "price" | "summary";

// In work order: build the BOQ, price it, then summarise and bid.
const STAGES: { key: Stage; label: string }[] = [
  { key: "build", label: "Build BOQ" },
  { key: "price", label: "Price" },
  { key: "summary", label: "Summary" },
];

const TABS: { key: Tab; stage: Stage; label: string; permissionAction?: string }[] = [
  { key: "boq", stage: "build", label: "BOQ", permissionAction: "tender_boq" },
  { key: "price_list", stage: "price", label: "Price list", permissionAction: "tender_price_list" },
  { key: "subquotes", stage: "price", label: "Sub quotes", permissionAction: "tender_sub_quotes" },
  { key: "preliminaries", stage: "price", label: "Prelims", permissionAction: "tender_preliminaries" },
  { key: "risks", stage: "price", label: "Risks", permissionAction: "tender_risks" },
  { key: "exclude_items", stage: "price", label: "Exclusions", permissionAction: "tender_exclude_items" },
  { key: "cost_summary", stage: "summary", label: "Cost summary", permissionAction: "tender_cost_summary" },
  { key: "cost_per_m2", stage: "summary", label: "Cost/m²", permissionAction: "tender_cost_per_m2" },
  { key: "project_budget", stage: "summary", label: "Budget", permissionAction: "tender_budget" },
  { key: "bid", stage: "summary", label: "Bid", permissionAction: "tender_bid_summary" },
  { key: "cover", stage: "summary", label: "Cover", permissionAction: "tender_cover" },
];

const isTab = (v: unknown): v is Tab => TABS.some((t) => t.key === v);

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
  // The old Item mapping page now opens as a panel on the BOQ page; links to it (from Planning) still work.
  const mappingLink = tabParam === "boq_mapping";
  const [linkTab] = useState(() => (mappingLink ? "boq" : isTab(tabParam) ? tabParam : null));
  const [linkUsed, setLinkUsed] = useState(false);
  const tab = linkTab && !linkUsed ? linkTab : savedTab;
  const [loading, setLoading] = useState(true);
  const [pickedTenderId, setPickedTenderId] = useState<string | null>(null);

  const visibleTabs = useMemo(() => {
    if (!permsLoaded) return [];
    return TABS.filter((t) => !t.permissionAction || can(t.permissionAction, "view"));
  }, [permsLoaded, can]);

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


  const visibleStages = STAGES.filter((s) => visibleTabs.some((t) => t.stage === s.key));

  if (loading) return <div className="flex items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Cost Estimation</h1>
        <p className="text-sm text-muted-foreground">
          {selectedTender ? `${selectedTender.tender_no} · ${selectedTender.title}` : "Build the tender BOQ, price it, then prepare the bid"}
        </p>
      </div>

      {!projectTender && (
      <div className="flex items-center gap-3">
        <label className="text-xs font-medium shrink-0">Select tender:</label>
        <select value={selectedTenderId} onChange={(e) => setPickedTenderId(e.target.value)}
          className="flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm max-w-md">
          <option value="">Choose a tender...</option>
          {tenders.map((t) => (<option key={t.id} value={t.id}>{t.tender_no} — {t.title}</option>))}
        </select>
      </div>
      )}

      {selectedTenderId ? (
        <>
          {isLocked && (
            <div className="rounded-lg border border-status-atrisk-line bg-status-atrisk-bg px-4 py-3 text-sm text-status-atrisk-fg">
              {isClosedOut ? (
                <>
                  Pricing for this tender is locked — the tender is {lockedStage === "awarded" ? "Awarded" : lockedStage === "unsuccessful" ? "Unsuccessful" : "Closed"},
                  so its bid is a frozen record. {lockedStage === "awarded" ? "Price changes now belong in the post-contract project's BOQ and Variations." : ""}
                </>
              ) : (
                <>
                  Pricing for this tender is locked — it is under internal review, approved or submitted. Return the bid to
                  Tendering (project → Bid Approval) or record an addendum to change it.
                </>
              )}
            </div>
          )}
          {/* One row of pages, grouped by stage in work order; the stage is a label, not another menu. */}
          <div className="flex items-end overflow-x-auto border-b border-border" role="tablist" aria-label="Cost Estimation pages">
            {visibleStages.map((st, i) => (
              <div key={st.key} className={cn("flex shrink-0 items-end", i > 0 && "ml-3 border-l border-border pl-3")}>
                <span className="mb-2.5 mr-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground/70">
                  {i + 1}. {st.label}
                </span>
                {visibleTabs.filter((t) => t.stage === st.key).map((t) => (
                  <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => { setLinkUsed(true); setTab(t.key); }}
                    className={cn("whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors",
                      tab === t.key ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
                    )}>
                    {t.label}
                  </button>
                ))}
              </div>
            ))}
          </div>

          {tab === "bid" && <BidSummaryTab tenderId={selectedTenderId} />}
          {tab === "boq" && <BoqTab key={selectedTenderId} tenderId={selectedTenderId} isLocked={isLocked} openMapping={mappingLink && !linkUsed} />}
          {tab === "price_list" && <PriceListTab tenderId={selectedTenderId} />}
          {tab === "preliminaries" && <PreliminariesTab tenderId={selectedTenderId} />}
          {tab === "cover" && <CoverSummaryTab tenderId={selectedTenderId} />}
          {tab === "cost_summary" && <CostSummaryTab tenderId={selectedTenderId} />}
          {tab === "cost_per_m2" && <CostPerM2Tab tenderId={selectedTenderId} />}
          {tab === "project_budget" && <ProjectBudgetTab tenderId={selectedTenderId} />}
          {tab === "subquotes" && <SubQuotesTab tenderId={selectedTenderId} />}
          {tab === "risks" && <RisksTab tenderId={selectedTenderId} />}
          {tab === "exclude_items" && <ExcludeItemsTab tenderId={selectedTenderId} />}
        </>
      ) : (
        <div className="rounded-lg border border-border px-6 py-16 text-center text-sm text-muted-foreground">
          <Calculator className="mx-auto h-12 w-12 mb-3 text-muted-foreground/50" />
          <p>Choose a tender above, or pick its project in the top bar.</p>
        </div>
      )}
    </div>
  );
}
