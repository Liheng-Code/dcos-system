"use client";

import { useState } from "react";
import { Check, ChevronDown, Loader2, Undo2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  CLOSE_CHOICES,
  closeTender,
  isSubmittedOrLater,
  isTerminalStage,
  moveBackPermission,
  moveBackTargets,
  moveTenderBack,
  reopenTender,
  STAGE_LABELS,
  STAGE_PATH,
  stageIndex,
  stageLabel,
  type ClosedOutcome,
  type TenderStage,
} from "@/lib/qs/tender-lifecycle";
import { fieldClass, toastResult, type PrecontractCtx } from "./shared";

/** Earlier stages this user may move the tender back to now. */
export function moveBackOptions(ctx: PrecontractCtx): TenderStage[] {
  const stage = ctx.details.tender_stage;
  const need = moveBackPermission(stage);
  return ctx.can(need.action, need.field) ? moveBackTargets(stage) : [];
}

/** Confirms moving the tender back to `to`, with the reason that goes to the audit log. */
export function MoveBackForm({ ctx, to, onDone }: { ctx: PrecontractCtx; to: TenderStage; onDone: () => void }) {
  const stage = ctx.details.tender_stage;
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    const r = await moveTenderBack(ctx.project.id, stage, to, reason);
    if (toastResult(r, `Tender moved back to ${STAGE_LABELS[to]}`)) {
      onDone();
      await ctx.refresh();
    }
    setBusy(false);
  }

  return (
    <div className="space-y-2 rounded-lg border border-status-atrisk-line bg-status-atrisk-bg p-3">
      <p className="text-sm font-medium">Move back to {STAGE_LABELS[to]}?</p>
      <p className="text-xs text-muted-foreground">
        {stage === "tendering" && "The Go decision is withdrawn and has to be made again. Until then the workstreams are read-only. "}
        Scores, BOQ, workstreams and documents are kept.
      </p>
      <textarea aria-label="Reason for moving back" className={fieldClass} rows={2} placeholder="Reason for moving back (required)"
        value={reason} onChange={(e) => setReason(e.target.value)} />
      <div className="flex gap-2">
        <Button size="sm" disabled={busy || !reason.trim()} onClick={confirm}>
          {busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Undo2 className="mr-1.5 h-3.5 w-3.5" />} Move back
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={onDone}>Cancel</Button>
      </div>
    </div>
  );
}

/** A closed tender can be reopened by someone who may decide Go / No-Go. */
export const canReopen = (ctx: PrecontractCtx) => ctx.details.tender_stage === "closed" && ctx.can("tender_go_no_go", "approve");

/** Confirms reopening a closed tender, with the reason that goes to the audit log. */
export function ReopenForm({ ctx, onDone }: { ctx: PrecontractCtx; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    const r = await reopenTender(ctx.project.id, reason);
    if (toastResult(r, "Tender reopened at Go / No-Go")) {
      onDone();
      await ctx.refresh();
    }
    setBusy(false);
  }

  return (
    <div className="space-y-2 rounded-lg border border-status-atrisk-line bg-status-atrisk-bg p-3 text-foreground">
      <p className="text-sm font-medium">Reopen this tender?</p>
      <p className="text-xs text-muted-foreground">
        It goes back to Go / No-Go, where the decision has to be made again. Scores, BOQ, workstreams and documents are kept.
      </p>
      <textarea aria-label="Reason for reopening" className={fieldClass} rows={2} placeholder="Reason for reopening (required)"
        value={reason} onChange={(e) => setReason(e.target.value)} />
      <div className="flex gap-2">
        <Button size="sm" disabled={busy || !reason.trim()} onClick={confirm}>
          {busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Undo2 className="mr-1.5 h-3.5 w-3.5" />} Reopen
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={onDone}>Cancel</Button>
      </div>
    </div>
  );
}

function CloseForm({ ctx, onDone }: { ctx: PrecontractCtx; onDone: () => void }) {
  const [outcome, setOutcome] = useState<ClosedOutcome | "">("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function close() {
    if (!outcome) return;
    setBusy(true);
    const r = await closeTender(ctx.project.id, ctx.details.tender_stage, outcome, reason);
    if (toastResult(r, "Tender closed")) {
      onDone();
      await ctx.refresh();
    }
    setBusy(false);
  }

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Withdraw / close this tender?</p>
      <p className="text-xs text-muted-foreground">It moves to the Archived tab. Someone who may decide Go / No-Go can reopen it.</p>
      <select aria-label="Why is it closed?" className={fieldClass} value={outcome} onChange={(e) => setOutcome(e.target.value as ClosedOutcome | "")}>
        <option value="">Why is it closed?</option>
        {CLOSE_CHOICES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
      </select>
      <textarea aria-label="Reason for closing" className={fieldClass} rows={2} placeholder="Explain in a few words (required)"
        value={reason} onChange={(e) => setReason(e.target.value)} />
      <div className="flex gap-2">
        <Button size="sm" variant="destructive" disabled={busy || !outcome || !reason.trim()} onClick={close}>Close tender</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={onDone}>Cancel</Button>
      </div>
    </div>
  );
}

/** The tender's status as a small tag beside the project name. Opening it shows the whole path, with Move back and Withdraw / close. */
export function TenderStatusMenu({ ctx }: { ctx: PrecontractCtx }) {
  const stage = ctx.details.tender_stage;
  const [open, setOpen] = useState(false);
  const [backTo, setBackTo] = useState<TenderStage | null>(null);
  const [closing, setClosing] = useState(false);
  const [reopening, setReopening] = useState(false);
  const backOptions = moveBackOptions(ctx);
  const canClose = !isTerminalStage(stage) && !isSubmittedOrLater(stage) && ctx.can("tender_lifecycle", "approve");

  function onOpenChange(next: boolean) {
    setOpen(next);
    setBackTo(null);
    setClosing(false);
    setReopening(false);
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger className="inline-flex h-6 items-center gap-1 rounded-sm border border-border bg-card px-2 text-xs transition-colors hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="sr-only">Tender status:</span>
        <span className={cn("font-medium",
          stage === "awarded" && "text-status-ontrack-fg",
          (stage === "closed" || stage === "unsuccessful") && "text-status-blocked-fg")}>
          {stageLabel(stage, ctx.details.closed_outcome)}
        </span>
        <ChevronDown className="h-3 w-3 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)] space-y-3">
        <PopoverTitle>Tender status</PopoverTitle>
        {backTo ? <MoveBackForm ctx={ctx} to={backTo} onDone={() => onOpenChange(false)} />
          : reopening ? <ReopenForm ctx={ctx} onDone={() => onOpenChange(false)} />
          : closing ? <CloseForm ctx={ctx} onDone={() => onOpenChange(false)} />
          : (
            <>
              <ol>
                {STAGE_PATH.map((s, i) => {
                  const current = s.stage === stage;
                  const passed = stage !== "closed" && stageIndex(stage) > i;
                  return (
                    <li key={s.stage} aria-current={current ? "step" : undefined}
                      className={cn("flex h-8 items-center gap-2 rounded-md px-2 text-sm",
                        current ? "bg-accent font-medium" : !passed && "text-muted-foreground")}>
                      <span className="flex w-4 shrink-0 justify-center">
                        {passed ? <Check className="h-3.5 w-3.5 text-status-ontrack-fg" />
                          : <span className={cn("h-2 w-2 rounded-full", current ? "bg-primary" : "border border-line-strong")} />}
                      </span>
                      <span className="flex-1">{s.label}</span>
                      {current && <span className="text-xs font-normal text-muted-foreground">Now</span>}
                      {backOptions.includes(s.stage) && (
                        <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" aria-label={`Move back to ${s.label}`} onClick={() => setBackTo(s.stage)}>
                          Move back
                        </Button>
                      )}
                    </li>
                  );
                })}
                {isTerminalStage(stage) && (
                  <li aria-current="step" className="flex h-8 items-center gap-2 rounded-md bg-accent px-2 text-sm font-medium">
                    <span className="flex w-4 shrink-0 justify-center"><span className="h-2 w-2 rounded-full bg-primary" /></span>
                    {stageLabel(stage, ctx.details.closed_outcome)}
                  </li>
                )}
              </ol>
              {canReopen(ctx) && (
                <div className="border-t pt-2">
                  <Button size="sm" variant="ghost" onClick={() => setReopening(true)}>
                    <Undo2 className="mr-1.5 h-3.5 w-3.5" /> Reopen tender
                  </Button>
                </div>
              )}
              {canClose && (
                <div className="border-t pt-2">
                  <Button size="sm" variant="ghost" onClick={() => setClosing(true)}>
                    <XCircle className="mr-1.5 h-3.5 w-3.5" /> Withdraw / close tender
                  </Button>
                </div>
              )}
            </>
          )}
      </PopoverContent>
    </Popover>
  );
}
