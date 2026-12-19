"use client";

import { useEffect, useState } from "react";
import { countTenderBidSummariesByTenderId, countTenderBoqItemsByTenderId, countTenderPreliminariesItemsByTenderId, countTenderPriceListByTenderId, countTenderRiskItemsByTenderId, countWbsTasksByProjectId, getStakeholderById, listTenderCommercialItemsByTenderId } from "@/lib/project/projects/projects-queries";
import { X, Loader2, ArrowRight, CheckCircle2, Package, FileText, AlertTriangle, GanttChartSquare, FileSignature } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { Project } from "@/lib/project/projects/project-types";
import { useRouter } from "next/navigation";
import { ensureSetupDefaults } from "@/lib/project/projects/create-project";
import { projectHref } from "@/lib/project/projects/project-routes";
import { listBaselines, setBaseline } from "@/lib/planning/baseline-service";
import { commitBoqProgramme, previewBoqProgramme } from "@/lib/planning/boq-programme/boq-programme-service";
import { createClient } from "@/lib/supabase/client";
import { awardTender, COMMERCIAL_TOPICS, type HeadContractDraft, type TenderStage } from "@/lib/qs/tender-lifecycle";

// Award → Post-Contract, in place (master flow step 16: "Do not create a completely new project").
// The same project changes from project_type 'tender' to 'awarded'. Tender-keyed records (documents,
// clarifications, addenda, technical / commercial registers, quotes) stay attached; priced data is
// carried into the post-contract QS tables as a locked baseline and the tender programme becomes the
// contract baseline. Projects awarded before this change keep their separate "-PC" project.

interface AwardConversionDialogProps {
  project: Project;
  tenderId: string;
  stage: TenderStage;
  bidPrice: number | null;
  onClose: () => void;
  onConvert: (project: Project) => void;
}

interface Counts {
  boqItems: number;
  prelims: number;
  priceList: number;
  risks: number;
  bidSummaries: number;
  tasks: number;
  /** Tender BOQ lines mapped to a BOQ item (dwl_work_item_id): the ones that can drive the programme. */
  boqMapped: number;
}

/** What the tender BOQ would do to the programme now (the contract BOQ is the same lines once carried over). */
interface ProgrammeOutlook {
  create: number;
  update: number;
  kept: number;
  value: number;
}

export function AwardConversionDialog({ project, tenderId, stage, bidPrice, onClose, onConvert }: AwardConversionDialogProps) {
  const [counts, setCounts] = useState<Counts | null>(null);
  const [awardDate, setAwardDate] = useState(new Date().toISOString().slice(0, 10));
  const [contractNo, setContractNo] = useState(`HC-${project.project_code}`);
  const [copyBoq, setCopyBoq] = useState(true);
  const [copyPrelims, setCopyPrelims] = useState(true);
  const [copyPriceList, setCopyPriceList] = useState(true);
  const [copyRisks, setCopyRisks] = useState(true);
  const [baselineProgramme, setBaselineProgramme] = useState(true);
  const [refreshProgramme, setRefreshProgramme] = useState(true);
  const [outlook, setOutlook] = useState<ProgrammeOutlook | "error" | null>(null);
  const [createContract, setCreateContract] = useState(true);
  const [converting, setConverting] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [failures, setFailures] = useState<string[]>([]);
  const [converted, setConverted] = useState<Project | null>(null);
  const router = useRouter();
  const [openingSetup, setOpeningSetup] = useState(false);

  // After the award: give the project the default setup it lacks, then open the short guided setup.
  async function continueToSetup(project: Project) {
    setOpeningSetup(true);
    try {
      await ensureSetupDefaults(project.id);
    } catch (err) {
      toast.error(`Default setup not added: ${err instanceof Error ? err.message : "unknown error"}`);
    }
    onConvert(project);
    router.push(projectHref(project.project_code, "setup"));
  }

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      countTenderBoqItemsByTenderId(tenderId),
      countTenderPreliminariesItemsByTenderId(tenderId),
      countTenderPriceListByTenderId(tenderId),
      countTenderRiskItemsByTenderId(tenderId),
      countTenderBidSummariesByTenderId(tenderId),
      countWbsTasksByProjectId(project.id),
      createClient().from("tender_boq_items").select("id", { count: "exact", head: true }).eq("tender_id", tenderId).not("dwl_work_item_id", "is", null),
    ]).then(([boq, pre, pl, risk, bs, tasks, mapped]) => {
      if (cancelled) return;
      setCounts({
        boqItems: boq.count ?? 0,
        prelims: pre.count ?? 0,
        priceList: pl.count ?? 0,
        risks: risk.count ?? 0,
        bidSummaries: bs.count ?? 0,
        tasks: tasks.count ?? 0,
        boqMapped: mapped.count ?? 0,
      });
      // Preview first: show what the BOQ would do to the programme before the user awards (nothing is written).
      if ((mapped.count ?? 0) > 0) {
        previewBoqProgramme(createClient(), project.id, { source: "tender" })
          .then((p) => {
            if (cancelled) return;
            const c = p.totals.counts;
            setOutlook({ create: c.create, update: c.update + c.unchanged, kept: c.skip_started + c.skip_locked, value: p.totals.valueDriven });
          })
          .catch(() => { if (!cancelled) setOutlook("error"); });
      }
    });
    return () => { cancelled = true; };
  }, [project.id, tenderId]);

  const add = (msg: string) => setLog((prev) => [...prev, msg]);

  async function buildHeadContract(): Promise<HeadContractDraft> {
    const [{ data: client }, { data: terms }] = await Promise.all([
      project.client_id
        ? getStakeholderById(project.client_id)
        : Promise.resolve({ data: null }),
      listTenderCommercialItemsByTenderId(tenderId),
    ]);
    const label = (t: string) => COMMERCIAL_TOPICS.find((c) => c.topic === t)?.label ?? t;
    const rows = (terms ?? []) as { topic: string; client_requirement: string | null; assessment: string; qualification: string | null }[];
    const payment = rows.find((r) => r.topic === "payment_terms")?.client_requirement ?? null;
    const notes = rows
      .filter((r) => r.client_requirement || r.qualification)
      .map((r) => `${label(r.topic)}: ${r.client_requirement ?? "—"}${r.qualification ? ` (qualified: ${r.qualification})` : ""}`)
      .join("\n");
    return {
      contract_no: contractNo.trim(),
      title: project.project_name,
      party_name: (client as { organization_name: string } | null)?.organization_name ?? "Client",
      currency: project.currency ?? "USD",
      start_date: project.start_date,
      end_date: project.end_date,
      payment_terms: payment,
      notes: notes ? `Commercial terms from the tender review:\n${notes}` : null,
    };
  }

  async function handleConvert() {
    if (!contractNo.trim() && createContract) {
      toast.error("Enter the head contract number");
      return;
    }
    setConverting(true);
    setLog([]);
    const c = counts!;

    // 1. The award and all commercial carry-over run in ONE database transaction (G8): the stage,
    //    the project type, contract BOQ, preliminaries, price list, risks, price snapshot and head
    //    contract either all happen or none do, so a failure leaves the tender as it was to try again.
    let headContract: HeadContractDraft | null = null;
    if (createContract) {
      try {
        headContract = await buildHeadContract();
      } catch (e) {
        toast.error(`Head contract details could not be read: ${(e as Error).message}`);
        setConverting(false);
        return;
      }
    }
    const award = await awardTender(project.id, tenderId, stage, {
      awardDate,
      bidPrice,
      boq: copyBoq,
      prelims: copyPrelims,
      priceList: copyPriceList,
      risks: copyRisks,
      headContract,
    });
    if (award.error || !award.data) {
      toast.error(`Award not recorded, nothing was changed: ${award.error ?? "unknown error"}`);
      setConverting(false);
      return;
    }
    const r = award.data;
    add(`Tender recorded as awarded on ${new Date(awardDate).toLocaleDateString()}`);
    add("Project converted to post-contract (same project, same code)");
    if (r.boq_items) add(`Carried ${r.boq_items} BOQ items into a locked baseline`);
    if (r.prelims_items) add(`Carried ${r.prelims_items} preliminaries items into a locked baseline`);
    if (r.price_list) add(`Carried ${r.price_list} price list rates`);
    if (r.risks) add(`Carried ${r.risks} risks into the post-contract risk register`);
    if (r.snapshot) add("Recorded the tender price snapshot");
    if (r.head_contract) add(`Created head contract ${contractNo.trim()} (draft) with the commercial terms`);

    const { data: updated } = await createClient().from("projects").select("*").eq("id", project.id).single();
    const convertedProject = (updated ?? { ...project, project_type: "awarded", contract_value: bidPrice }) as Project;

    // 2. Programme steps (Planning). Separate on purpose: each can be re-run from Planning if it fails.
    const steps: [boolean, string, () => Promise<void>][] = [
      // Before the baseline, so it captures BOQ-based quantities, budgets and hours (doc 24 phase 4). Needs the
      // contract BOQ, so it only runs when the BOQ was carried over. Started and locked activities are never changed.
      [refreshProgramme && copyBoq && r.boq_items > 0 && c.boqMapped > 0, "Programme from contract BOQ", async () => {
        const db = createClient();
        const preview = await previewBoqProgramme(db, project.id, { source: "contract" });
        if (preview.tasks.length === 0) {
          add("Contract BOQ gave no activities to refresh");
          return;
        }
        const r = await commitBoqProgramme(db, project.id, preview);
        const kept = r.commit.skippedStarted + r.commit.skippedLocked;
        add(`Programme refreshed from the contract BOQ: ${r.commit.created} activities added, ${r.commit.updated} updated${kept ? `, ${kept} started or locked kept as they were` : ""}`);
        add(r.schedule.ran ? `Dates calculated: ${r.schedule.start} to ${r.schedule.finish}` : r.schedule.note);
      }],
      [baselineProgramme && (c.tasks > 0 || (refreshProgramme && c.boqMapped > 0)), "Programme baseline", async () => {
        // A project with no programme at the start only has one if the BOQ refresh above created it.
        if (c.tasks === 0 && ((await countWbsTasksByProjectId(project.id)).count ?? 0) === 0) {
          add("No programme activities to baseline");
          return;
        }
        const existing = await listBaselines(project.id);
        const n = existing.length ? Math.max(...existing.map((b) => b.baseline_number)) + 1 : 0;
        if (n > 10) throw new Error("No free baseline slot (0–10)");
        // Baselines take effect only after a second planner approves them (doc 35 R3).
        await setBaseline(project.id, n, null, { name: "Tender programme", type: "contract", reason: "Tender programme at award" });
        add(`Tender programme saved as contract baseline ${n}, waiting for approval in Planning > Set Baseline`);
      }],
    ];
    const failed: string[] = [];
    for (const [run, name, fn] of steps) {
      if (!run) continue;
      try {
        await fn();
      } catch (e) {
        failed.push(`${name}: ${(e as Error).message}`);
      }
    }

    setConverted(convertedProject);
    setFailures(failed);
    setConverting(false);
    if (failed.length) {
      // Stay on the dialog so the gaps are seen before moving on to post-contract setup.
      toast.error(`${project.project_code} is post-contract, but ${failed.length} programme step(s) failed. Redo them from Planning.`);
    } else {
      toast.success(`${project.project_code} is now a post-contract project.`);
      void continueToSetup(convertedProject);
    }
  }

  const option = (checked: boolean, set: (v: boolean) => void, icon: React.ReactNode, title: string, detail: string) => (
    <label className="flex items-start gap-2 text-sm rounded-lg border border-border p-3 cursor-pointer">
      <input type="checkbox" checked={checked} onChange={(e) => set(e.target.checked)} className="mt-0.5 h-3.5 w-3.5" />
      <span className="flex items-start gap-2">
        {icon}
        <span>{title}<span className="block text-xs text-muted-foreground">{detail}</span></span>
      </span>
    </label>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-border bg-background shadow-ds-3 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b px-6 py-4 sticky top-0 bg-background z-10">
          <div>
            <h2 className="text-lg font-semibold">Tender awarded</h2>
            <p className="text-sm text-muted-foreground">Convert {project.project_code} to post-contract, in place.</p>
          </div>
          <button type="button" onClick={() => (converted ? onConvert(converted) : onClose())} disabled={converting}
            className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors">
            <X className="h-5 w-5" />
          </button>
        </div>

        {!counts ? (
          <div className="flex items-center justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        ) : (
          <>
            <div className="px-6 py-5 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs text-muted-foreground">Award date
                  <input type="date" value={awardDate} onChange={(e) => setAwardDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground" />
                </label>
                <div className="text-xs text-muted-foreground">Contract value (approved bid)
                  <p className="mt-2 text-sm font-medium text-foreground">
                    {bidPrice != null ? `${project.currency ?? "USD"} ${Number(bidPrice).toLocaleString()}` : "—"}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground font-mono uppercase tracking-[0.09em]r">Carry forward</p>
                {counts.boqItems > 0 && option(copyBoq, setCopyBoq, <Package className="h-4 w-4 mt-0.5 shrink-0 text-status-ontrack-fg" />,
                  "Tender BOQ → locked BOQ baseline", `${counts.boqItems} items, read-only baseline for progress claims`)}
                {counts.prelims > 0 && option(copyPrelims, setCopyPrelims, <FileText className="h-4 w-4 mt-0.5 shrink-0 text-text-link" />,
                  "Preliminaries → locked baseline", `${counts.prelims} items`)}
                {counts.priceList > 0 && option(copyPriceList, setCopyPriceList, <Package className="h-4 w-4 mt-0.5 shrink-0 text-status-atrisk-fg" />,
                  "Price list", `${counts.priceList} rates`)}
                {counts.risks > 0 && option(copyRisks, setCopyRisks, <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-status-blocked-fg" />,
                  "Risk register", `${counts.risks} risks & opportunities`)}
                {counts.boqMapped > 0 && copyBoq && option(refreshProgramme, setRefreshProgramme, <GanttChartSquare className="h-4 w-4 mt-0.5 shrink-0 text-text-link" />,
                  "Refresh programme from contract BOQ",
                  outlook === null ? `${counts.boqMapped} mapped BOQ lines · checking what changes…`
                    : outlook === "error" ? `${counts.boqMapped} mapped BOQ lines · preview not available, open Planning › Generate from BOQ to check`
                    : `${outlook.create} activities added, ${outlook.update} updated${outlook.kept ? `, ${outlook.kept} started kept` : ""} · budget ${project.currency ?? "USD"} ${Math.round(outlook.value).toLocaleString()} · before the baseline`)}
                {(counts.tasks > 0 || (refreshProgramme && copyBoq && counts.boqMapped > 0)) && option(baselineProgramme, setBaselineProgramme, <GanttChartSquare className="h-4 w-4 mt-0.5 shrink-0 text-text-link" />,
                  "Tender programme → contract baseline", `${counts.tasks} activities`)}
                {option(createContract, setCreateContract, <FileSignature className="h-4 w-4 mt-0.5 shrink-0 text-trade-finishes" />,
                  "Head contract in the contract register", "Draft, with the commercial review terms")}
                {createContract && (
                  <input value={contractNo} onChange={(e) => setContractNo(e.target.value)} placeholder="Head contract no."
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono" />
                )}
              </div>

              <div className="rounded-lg border border-status-complete-line bg-surface-info-soft p-3 text-xs text-tone-info-fg">
                The project keeps its code and id. Tender documents, clarifications, addenda, technical and commercial
                reviews and quotations stay attached as the tender record. The post-contract setup wizard opens next.
              </div>

              {failures.length > 0 && (
                <div className="rounded-lg border border-status-blocked-line bg-status-blocked-bg p-4 space-y-1">
                  <p className="text-xs font-medium text-status-blocked-fg">Not carried forward — redo these by hand or ask an administrator:</p>
                  {failures.map((msg) => (
                    <div key={msg} className="flex items-start gap-2 text-xs text-status-blocked-fg">
                      <AlertTriangle className="h-3 w-3 mt-0.5 shrink-0" /> {msg}
                    </div>
                  ))}
                </div>
              )}

              {log.length > 0 && (
                <div className="rounded-lg border border-status-ontrack-line bg-status-ontrack-bg p-4 space-y-1">
                  {log.map((msg, i) => (
                    <div key={i} className="flex items-start gap-2 text-xs text-status-ontrack-fg">
                      <CheckCircle2 className="h-3 w-3 mt-0.5 shrink-0" /> {msg}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t px-6 py-4 sticky bottom-0 bg-background">
              {converted ? (
                <Button onClick={() => continueToSetup(converted)} disabled={openingSetup}>
                  {openingSetup ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <ArrowRight className="h-4 w-4 mr-1.5" />} Continue to Post-Contract Setup
                </Button>
              ) : (
                <>
                  <Button variant="outline" onClick={onClose} disabled={converting}>Cancel</Button>
                  <Button onClick={handleConvert} disabled={converting}>
                    {converting ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <ArrowRight className="h-4 w-4 mr-1.5" />}
                    Award & Convert
                  </Button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
