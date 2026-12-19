"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Check, CheckCircle, Loader2, Pencil, ThumbsDown, ThumbsUp, Play, Send, Undo2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { sectorLabel } from "@/lib/project-categories";
import {
  criteriaAverage,
  criteriaRecommendation,
  GO_NO_GO_CRITERIA,
  isSubmittedOrLater,
  isTerminalStage,
  setTenderStage,
  setUpTenderPreparation,
  setWorkstreamRequired,
  stageIndex,
  workstreamLabel,
  type GoNoGoCriteria,
  type Workstream,
} from "@/lib/qs/tender-lifecycle";
import { RegistrationEditor } from "./registration-editor";
import { registrationFormFrom, saveTenderRegistration } from "@/lib/project/projects/tender-registration";
import {
  canEditRegistration,
  Card,
  EmptyState,
  Field,
  fieldClass,
  formatDate,
  formatDateTime,
  formatMoney,
  Pill,
  smallFieldClass,
  staffName,
  toastResult,
  type PrecontractCtx,
  type StaffOption,
} from "./shared";
import { canReopen, MoveBackForm, moveBackOptions, ReopenForm } from "./tender-status-menu";
import { tenderValue, tenderValueCaption, type LatestBidRevision } from "@/lib/qs/tender-value";
import { TENDER_SECTIONS, type TenderSectionId } from "@/lib/project/projects/project-tabs";
import { canOwnWork, matchEmptyOwners, suggestedOwners } from "@/lib/project/projects/tender-team-match";
import { teamAssigned, teamStep, tenderNextStep, type TeamStep } from "@/lib/project/projects/tender-progress";
import { assignEmptyTenderWorkstreams, getLatestBidSummaryByTenderId, listStakeholdersByIds, updateProjectPrecontractDetailsByProjectId, updateTenderWorkstreamById } from "@/lib/project/projects/projects-queries";

const label = (v: string | null | undefined) => (v ? v.replace(/_/g, " ") : "—");

// ─── 01 Registration ─────────────────────────────────────────────────────────

export function RegistrationSection({ ctx }: { ctx: PrecontractCtx }) {
  const { project, details, tender } = ctx;
  const [names, setNames] = useState<Record<string, string>>({});
  const [latestRev, setLatestRev] = useState<LatestBidRevision | null>(null);

  useEffect(() => {
    if (!details.tender_register_id) return;
    getLatestBidSummaryByTenderId(details.tender_register_id)
      .then(({ data }) => setLatestRev((data as LatestBidRevision | null) ?? null));
  }, [details.tender_register_id, details.bid_price]);
  const value = tenderValue(details, latestRev);

  useEffect(() => {
    const ids = [project.client_id, project.consultant_id].filter((v): v is string => !!v);
    if (!ids.length) return;
    listStakeholdersByIds(ids)
      .then(({ data }) => setNames(Object.fromEntries((data ?? []).map((s) => [s.id, s.organization_name]))));
  }, [project.client_id, project.consultant_id]);

  const [activating, setActivating] = useState(false);
  const canEdit = canEditRegistration(ctx);

  // Activation (draft → active) saves the registration as it stands, so the required fields are checked.
  async function activate() {
    setActivating(true);
    try {
      const updated = await saveTenderRegistration(project, registrationFormFrom({ project, details, tender }), { activate: true });
      ctx.onProjectUpdate(updated);
      toast.success("Pre-contract project activated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Not activated");
    } finally {
      setActivating(false);
    }
  }

  if (ctx.editingRegistration && canEdit) {
    return (
      <Card title="Edit registration" description="The opportunity, the tender schedule and who is in charge.">
        <RegistrationEditor ctx={ctx} onDone={() => ctx.setEditingRegistration(false)} />
      </Card>
    );
  }

  const cur = details.bid_currency;
  return (
    <Card
      title="Project / tender registration"
      description={canEdit ? "The opportunity as registered." : "The opportunity as registered. It is frozen once the bid is submitted."}
      actions={canEdit && (
        <div className="flex gap-2">
          {project.project_status === "draft" && (
            <Button size="sm" variant="outline" onClick={activate} disabled={activating}>
              {activating && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />} Activate
            </Button>
          )}
          <Button size="sm" onClick={() => ctx.setEditingRegistration(true)}>
            <Pencil className="mr-1.5 h-3.5 w-3.5" /> Edit
          </Button>
        </div>
      )}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Project name" value={project.project_name} />
        <Field label="Project code" value={project.project_code} />
        <Field label="Tender reference" value={tender?.tender_no ?? "—"} />
        <Field label="Client / owner" value={(project.client_id && names[project.client_id]) || "—"} />
        <Field label="Consultant" value={(project.consultant_id && names[project.consultant_id]) || "—"} />
        <Field label="Location" value={project.location ?? "—"} />
        <Field label="Category" value={`${project.category ? sectorLabel(project.category) : "—"}${project.building_type ? ` · ${label(project.building_type)}` : ""}`} />
        <Field label="Contract type" className="capitalize" value={label(project.contract_type)} />
        <Field label="Tender type" className="capitalize" value={label(details.tender_type)} />
        <Field label="Procurement method" className="capitalize" value={label(details.procurement_method)} />
        <Field
          label="Estimated value"
          value={
            <>
              {formatMoney(value.amount, cur)}
              <span className="block text-xs font-normal text-muted-foreground">{tenderValueCaption(value)}</span>
            </>
          }
        />
        <Field label="Client Budget" value={formatMoney(tender?.budget_range, cur)} />
        <Field label="Estimated duration" value={project.duration ? `${project.duration} months` : "—"} />
        <Field label="Invitation date" value={formatDate(tender?.issue_date)} />
        <Field label="Submission deadline" value={formatDateTime(details.submission_deadline)} />
        <Field label="Person in charge" value={staffName(ctx, project.project_manager_id)} />
      </div>
    </Card>
  );
}

// ─── 02 Tender Management ────────────────────────────────────────────────────

function PersonOption({ person }: { person: StaffOption }) {
  return <option value={person.id}>{person.full_name}{person.position && ` (${person.position.position_name})`}</option>;
}

/** People whose position fits the work come first. Someone who has left stays listed only where they are the owner. */
function OwnerOptions({ code, staff, ownerId }: { code: Workstream["code"]; staff: StaffOption[]; ownerId: string | null }) {
  const suggested = suggestedOwners(code, staff);
  const others = staff.filter((p) => !suggested.includes(p) && (canOwnWork(p) || p.id === ownerId));
  if (!suggested.length) return others.map((p) => <PersonOption key={p.id} person={p} />);
  return (
    <>
      <optgroup label="Suggested">{suggested.map((p) => <PersonOption key={p.id} person={p} />)}</optgroup>
      <optgroup label="Everyone else">{others.map((p) => <PersonOption key={p.id} person={p} />)}</optgroup>
    </>
  );
}

/** The three things to do in the team table, in order; the one to do now is highlighted. */
function TeamSteps({ workstreams }: { workstreams: Workstream[] }) {
  const required = workstreams.filter((w) => w.required);
  const current = teamStep(workstreams);
  const order: TeamStep[] = ["required", "owner", "due"];
  const at = current ? order.indexOf(current) : order.length;
  const steps = [
    { title: "Required", text: "Tick the work this tender needs", count: `${required.length} of ${workstreams.length} ticked` },
    { title: "Owner", text: "Choose a person for each ticked row", count: `${required.filter((w) => w.owner_id).length} of ${required.length} chosen` },
    { title: "Due date", text: "Change a date if needed", count: `${required.filter((w) => w.due_date).length} of ${required.length} set` },
  ];
  return (
    <ol className="mb-4 grid gap-2 sm:grid-cols-3">
      {steps.map((s, i) => (
        <li key={s.title} aria-current={i === at ? "step" : undefined}
          className={cn("flex items-start gap-2.5 rounded-lg border p-3", i === at ? "border-primary bg-accent" : "border-border")}>
          <span className={cn(
            "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium tabular-nums",
            i < at ? "border-status-ontrack-line bg-status-ontrack-bg text-status-ontrack-fg"
              : i === at ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground",
          )}>
            {i < at ? <Check className="h-3.5 w-3.5" aria-label="Done" /> : i + 1}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-baseline justify-between gap-x-2">
              <span className="text-sm font-medium">{i + 1}. {s.title}</span>
              <span className="text-xs tabular-nums text-muted-foreground">{s.count}</span>
            </span>
            <span className="block text-xs text-muted-foreground">{s.text}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

export function TenderManagementSection({ ctx, onOpenSection }: { ctx: PrecontractCtx; onOpenSection: (id: TenderSectionId) => void }) {
  const { details } = ctx;
  const stage = details.tender_stage;
  const [openedAt] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [bulkOwner, setBulkOwner] = useState("");

  const deadline = details.submission_deadline ? new Date(details.submission_deadline) : null;
  const daysLeft = deadline ? Math.ceil((deadline.getTime() - openedAt) / 86_400_000) : null;
  const required = ctx.workstreams.filter((w) => w.required);
  const done = required.filter((w) => w.status === "completed").length;
  const owned = required.filter((w) => w.owner_id).length;
  const canEditMatrix = ctx.can("tender_workstreams", "edit") && !isTerminalStage(stage) && !isSubmittedOrLater(stage);
  const empty = required.filter((w) => !w.owner_id);
  const matched = matchEmptyOwners(ctx.workstreams, ctx.staff);
  const showSteps = stage === "tendering" && canEditMatrix && ctx.workstreams.length > 0;
  const nextId = stage === "tendering" && teamAssigned(ctx.workstreams) ? tenderNextStep(details, ctx.workstreams)?.section : undefined;
  const next = TENDER_SECTIONS.find((s) => s.id === nextId);
  const pastGo = stageIndex(stage) >= stageIndex("tendering") && stage !== "closed";

  // Shown at once; only a failed save reloads (which puts the saved value back).
  async function updateWorkstream(w: Workstream, patch: Partial<Workstream>) {
    ctx.patchWorkstream(w.id, patch);
    const r = patch.required !== undefined
      ? await setWorkstreamRequired(w, patch.required)
      : await updateTenderWorkstreamById({ ...patch, updated_at: new Date().toISOString() }, w.id)
          .then(({ error }) => ({ error: error?.message ?? null }));
    if (r.error) {
      toast.error(r.error);
      await ctx.refresh();
    }
  }

  /** Fills empty rows only: workstream id → owner id. */
  async function assignOwners(owners: Map<string, string>, success: (saved: number) => string) {
    const people = [...new Set(owners.values())];
    setBusy(true);
    const results = await Promise.all(people.map((ownerId) =>
      assignEmptyTenderWorkstreams([...owners].filter(([, o]) => o === ownerId).map(([id]) => id), ownerId)));
    setBusy(false);
    const saved = results.flatMap((r) => (r.data ?? []) as { id: string }[]);
    saved.forEach((r) => ctx.patchWorkstream(r.id, { owner_id: owners.get(r.id)! }));
    setBulkOwner("");
    if (saved.length) toast.success(success(saved.length));
    if (saved.length < owners.size) {
      const failed = results.find((r) => r.error)?.error?.message;
      toast.error(`${owners.size - saved.length} not changed. ${failed ?? "Someone else may have just assigned them."}`);
      await ctx.refresh();
    }
  }

  const assignEmpty = () => assignOwners(new Map(empty.map((w) => [w.id, bulkOwner])),
    (n) => `${staffName(ctx, bulkOwner)} assigned to ${n} workstream${n === 1 ? "" : "s"}`);
  const autoMatch = () => assignOwners(matched, (n) => {
    const left = empty.length - n;
    return `${n} owner${n === 1 ? "" : "s"} matched by position${left ? `. ${left} left for you to choose` : ""}`;
  });

  async function setUp() {
    if (!ctx.tender) return;
    setBusy(true);
    const r = await setUpTenderPreparation(ctx.tender.id, details.submission_deadline?.slice(0, 10) ?? null);
    setBusy(false);
    if (toastResult(r, "Tender preparation set up")) await ctx.refresh();
  }

  return (
    <div className="space-y-4">
      <Card
        title="Tender team & responsibility matrix"
        description={showSteps ? "Choose who does each part of this tender."
          : !required.length ? undefined
          : stage === "tendering" && owned < required.length ? `Choose an owner for each required workstream: ${owned} of ${required.length} chosen.`
            : `${done} of ${required.length} required workstreams completed`}
      >
        {showSteps && <TeamSteps workstreams={ctx.workstreams} />}
        {showSteps && empty.length > 0 && (
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={busy || !matched.size} onClick={autoMatch}>
              <Wand2 className="mr-1.5 h-3.5 w-3.5" />
              {matched.size ? `Auto-match ${matched.size} by position` : "No position match for the empty rows"}
            </Button>
            <label htmlFor="bulk-owner" className="text-sm text-muted-foreground sm:ml-2">or assign one person to all empty:</label>
            <select id="bulk-owner" className={cn(smallFieldClass, "w-64")} value={bulkOwner} disabled={busy} onChange={(e) => setBulkOwner(e.target.value)}>
              <option value="">Choose a person</option>
              {ctx.staff.filter(canOwnWork).map((p) => <PersonOption key={p.id} person={p} />)}
            </select>
            <Button size="sm" variant="outline" disabled={busy || !bulkOwner} onClick={assignEmpty}>
              Assign to {empty.length} empty
            </Button>
          </div>
        )}
        {!ctx.workstreams.length ? (
          pastGo && ctx.tender && ctx.can("tender_workstreams", "can_create") ? (
            <EmptyState>
              <p>This tender has no workstreams yet.</p>
              <Button size="sm" className="mt-3" disabled={busy} onClick={setUp}>Set up tender preparation</Button>
            </EmptyState>
          ) : (
            <EmptyState>Workstreams, owners and due dates are created when the Go decision is made.</EmptyState>
          )
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Workstream</th>
                  <th className="py-2 pr-3 font-medium">{showSteps && "1. "}Required</th>
                  <th className="py-2 pr-3 font-medium">{showSteps && "2. "}Owner</th>
                  <th className="py-2 pr-3 font-medium">{showSteps ? "3. Due date" : "Due"}</th>
                  <th className="py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {ctx.workstreams.map((w) => (
                  <tr key={w.id} className={cn(!w.required && "text-muted-foreground")}>
                    <td className="py-2 pr-3">{workstreamLabel(w.code)}</td>
                    <td className="py-2 pr-3">
                      <input type="checkbox" className="h-4 w-4" checked={w.required} disabled={!canEditMatrix}
                        onChange={(e) => updateWorkstream(w, { required: e.target.checked })} />
                    </td>
                    <td className="py-2 pr-3">
                      <select className={cn(smallFieldClass, "w-64")} value={w.owner_id ?? ""} aria-label={`Owner of ${workstreamLabel(w.code)}`} disabled={!canEditMatrix || !w.required}
                        onChange={(e) => updateWorkstream(w, { owner_id: e.target.value || null })}>
                        <option value="">— unassigned —</option>
                        <OwnerOptions code={w.code} staff={ctx.staff} ownerId={w.owner_id} />
                      </select>
                    </td>
                    <td className="py-2 pr-3">
                      <input type="date" className={smallFieldClass} value={w.due_date ?? ""} disabled={!canEditMatrix || !w.required}
                        onChange={(e) => updateWorkstream(w, { due_date: e.target.value || null })} />
                    </td>
                    <td className="py-2">
                      {w.required ? (
                        <Pill tone={w.status === "completed" ? "green" : w.status === "in_progress" ? "blue" : "muted"}>
                          {w.status.replace(/_/g, " ")}
                        </Pill>
                      ) : <span className="text-xs">n/a</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {next && (
          // Sticky, so it is seen wherever the last owner was chosen.
          <div role="status" className="sticky bottom-0 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-status-ontrack-line bg-card p-3">
            <p className="flex items-center gap-2 text-sm font-medium">
              <CheckCircle className="h-4 w-4 shrink-0 text-status-ontrack-fg" /> Step 3 is done. Next: {next.label}
            </p>
            <Button size="sm" onClick={() => onOpenSection(next.id)}>
              Open {next.label} <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
            </Button>
          </div>
        )}
      </Card>

      <Card title="Key dates" description="Change dates through Registration → Edit.">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="Invitation" value={formatDate(ctx.tender?.issue_date)} />
          <Field label="Site visit" value={formatDate(details.site_visit_date)} />
          <Field label="Query deadline" value={formatDateTime(details.query_deadline)} />
          <Field label="Submission deadline" value={formatDateTime(details.submission_deadline)} />
          <Field
            label="Time remaining"
            className={cn(daysLeft != null && daysLeft < 0 && "text-status-blocked-fg", daysLeft != null && daysLeft >= 0 && daysLeft <= 7 && "text-status-atrisk-fg")}
            value={isSubmittedOrLater(stage) || isTerminalStage(stage) ? "—" : daysLeft == null ? "—" : daysLeft < 0 ? `${-daysLeft} days overdue` : `${daysLeft} days`}
          />
        </div>
      </Card>
    </div>
  );
}

// ─── 03 Go / No-Go ───────────────────────────────────────────────────────────

export function GoNoGoSection({ ctx }: { ctx: PrecontractCtx }) {
  const { details } = ctx;
  const stage = details.tender_stage;
  const [criteria, setCriteria] = useState<GoNoGoCriteria>(details.go_no_go_criteria ?? {});
  const [rationale, setRationale] = useState(details.go_no_go_rationale ?? "");
  const [busy, setBusy] = useState(false);

  const scoringOpen = stage === "review" || stage === "go_no_go";
  const canScore = scoringOpen && ctx.can("tender_lifecycle", "submit");
  const canDecide = stage === "go_no_go" && ctx.can("tender_go_no_go", "approve");
  const [changing, setChanging] = useState(false);
  const canChangeDecision = stage === "tendering" && moveBackOptions(ctx).includes("go_no_go");
  const avg = criteriaAverage(criteria);
  const rec = criteriaRecommendation(avg);

  function setScore(key: string, score: number) {
    setCriteria((prev) => ({ ...prev, [key]: { ...(prev as Record<string, { score: number; note?: string }>)[key], score } }));
  }
  function setNote(key: string, note: string) {
    setCriteria((prev) => ({ ...prev, [key]: { score: (prev as Record<string, { score: number }>)[key]?.score ?? 0, note } }));
  }

  async function saveCriteria() {
    const { error } = await updateProjectPrecontractDetailsByProjectId({ go_no_go_criteria: criteria, updated_at: new Date().toISOString() }, ctx.project.id);
    if (error) toast.error(error.message);
    else toast.success("Review saved");
    return !error;
  }

  async function move(to: "review" | "go_no_go") {
    setBusy(true);
    if (to === "go_no_go" && !(await saveCriteria())) { setBusy(false); return; }
    const r = await setTenderStage(ctx.project.id, stage, to);
    setBusy(false);
    if (toastResult(r, to === "review" ? "Initial review started" : "Submitted for Go / No-Go decision")) await ctx.refresh();
  }

  async function decide(decision: "go" | "no_go") {
    if (decision === "no_go" && !rationale.trim()) {
      toast.error("Record the reason for No-Go.");
      return;
    }
    setBusy(true);
    const { data: { user } } = await createClient().auth.getUser();
    const record = {
      go_no_go_decision: decision,
      go_no_go_date: new Date().toISOString().slice(0, 10),
      go_no_go_by: user?.id ?? null,
      go_no_go_rationale: rationale.trim() || null,
      go_no_go_criteria: criteria,
    };
    const r = decision === "go"
      ? await setTenderStage(ctx.project.id, "go_no_go", "tendering", record)
      : await setTenderStage(ctx.project.id, "go_no_go", "closed", { ...record, closed_outcome: "no_go", closed_reason: rationale.trim() });
    if (!r.error && decision === "go" && ctx.tender) {
      const setup = await setUpTenderPreparation(ctx.tender.id, details.submission_deadline?.slice(0, 10) ?? null);
      if (setup.error) toast.error(`Go recorded, but tender preparation set-up failed: ${setup.error}`);
    }
    setBusy(false);
    if (toastResult(r, decision === "go" ? "Go — tender preparation started" : "No-Go — tender closed")) await ctx.refresh();
  }

  const decided = details.go_no_go_decision != null;
  return (
    <div className="space-y-4">
      {stage === "opportunity" && (
        <Card title="Initial review" description="Review the opportunity against the criteria below before committing estimating effort.">
          {ctx.can("tender_lifecycle", "submit") ? (
            <Button size="sm" disabled={busy} onClick={() => move("review")}>
              <Play className="h-3.5 w-3.5 mr-1.5" /> Start Initial Review
            </Button>
          ) : <p className="text-xs text-muted-foreground">Waiting for the tender manager to start the review.</p>}
        </Card>
      )}

      <Card
        title="Go / No-go review"
        description="Score each criterion 1 (poor) to 5 (strong)."
        actions={rec && <Pill tone={rec.tone === "go" ? "green" : rec.tone === "marginal" ? "amber" : "red"}>{rec.label} · {avg!.toFixed(1)}</Pill>}
      >
        <div className="divide-y divide-border">
          {GO_NO_GO_CRITERIA.map((c) => {
            const entry = (criteria as Record<string, { score: number; note?: string } | undefined>)[c.key];
            return (
              <div key={c.key} className="grid gap-2 py-2 sm:grid-cols-[140px_auto_1fr] sm:items-center">
                <span className="text-sm font-medium">{c.label}</span>
                <div className="flex gap-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} type="button" disabled={!canScore}
                      onClick={() => setScore(c.key, n)}
                      className={cn(
                        "h-7 w-7 rounded-md border text-xs font-medium transition-colors disabled:cursor-default",
                        entry?.score === n ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground",
                        canScore && entry?.score !== n && "hover:bg-muted",
                      )}>
                      {n}
                    </button>
                  ))}
                </div>
                <input className={cn(smallFieldClass, "w-full")} placeholder="Note" disabled={!canScore}
                  value={entry?.note ?? ""} onChange={(e) => setNote(c.key, e.target.value)} />
              </div>
            );
          })}
        </div>
        {canScore && (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={busy} onClick={saveCriteria}>Save review</Button>
            {stage === "review" && (
              <Button size="sm" disabled={busy || avg == null} onClick={() => move("go_no_go")}>
                <Send className="h-3.5 w-3.5 mr-1.5" /> Submit for Decision
              </Button>
            )}
          </div>
        )}
      </Card>

      <Card title="Decision">
        {decided ? (
          <div className="space-y-1">
            <Pill tone={details.go_no_go_decision === "go" ? "green" : "red"}>
              {details.go_no_go_decision === "go" ? "Go — bid" : "No-Go — do not bid"}
            </Pill>
            <p className="text-xs text-muted-foreground">
              {staffName(ctx, details.go_no_go_by)} · {formatDate(details.go_no_go_date)}
            </p>
            {details.go_no_go_rationale && <p className="text-sm">{details.go_no_go_rationale}</p>}
            {canReopen(ctx) && (
              <div className="pt-2">
                {changing ? <ReopenForm ctx={ctx} onDone={() => setChanging(false)} /> : (
                  <Button size="sm" variant="outline" onClick={() => setChanging(true)}>
                    <Undo2 className="mr-1.5 h-3.5 w-3.5" /> Reopen tender
                  </Button>
                )}
              </div>
            )}
            {canChangeDecision && (
              <div className="pt-2">
                {changing ? <MoveBackForm ctx={ctx} to="go_no_go" onDone={() => setChanging(false)} /> : (
                  <Button size="sm" variant="outline" onClick={() => setChanging(true)}>
                    <Undo2 className="mr-1.5 h-3.5 w-3.5" /> Change decision
                  </Button>
                )}
              </div>
            )}
          </div>
        ) : stage === "go_no_go" ? (
          canDecide ? (
            <div className="space-y-2">
              <textarea className={fieldClass} rows={2} placeholder="Rationale (required for No-Go)"
                value={rationale} onChange={(e) => setRationale(e.target.value)} />
              <div className="flex gap-2">
                <Button size="sm" disabled={busy} onClick={() => decide("go")}><ThumbsUp className="h-3.5 w-3.5 mr-1.5" /> Go</Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => decide("no_go")}><ThumbsDown className="h-3.5 w-3.5 mr-1.5" /> No-Go</Button>
              </div>
            </div>
          ) : <p className="text-xs text-muted-foreground">Awaiting the management decision (directors).</p>
        ) : (
          <p className="text-xs text-muted-foreground">Not yet decided.</p>
        )}
      </Card>
    </div>
  );
}
