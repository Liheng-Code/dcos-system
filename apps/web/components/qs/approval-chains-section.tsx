"use client";

// Project Settings › Commercial approval chains (QS RBAC R10). Who decides each step of a
// claim, a VO (with its amount thresholds) and a tender bid on this project. A flow left on
// the default follows qs_default_approval_chain; the database checks every decision.

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/project/projects/fields/project-fields";
import { SectionFrame, useSection, type SectionMode } from "@/components/project/projects/settings/section-frame";
import { useQsPermissions } from "@/hooks/use-qs-permissions";
import {
  getApprovalChain, getProjectChainConfig, saveProjectChainConfig,
  type ApprovalChainStep, type ApprovalFlowType,
} from "@/lib/qs/approval-chains";
import type { Project } from "@/lib/project/projects/project-types";

const FLOWS: { type: ApprovalFlowType; label: string; hint: string }[] = [
  { type: "qs_claim_approval", label: "Progress claims", hint: "Internal review before the claim goes to the client, in order." },
  { type: "qs_vo_approval", label: "Variation orders", hint: "A step applies when the VO amount is at or above its threshold." },
  { type: "tender_bid_approval", label: "Tender bid approval", hint: "The three reviews, then management approval." },
];

interface StepDraft { step: number | string; code: string; label: string; roles: string; min_amount: string }
interface FlowDraft { custom: boolean; steps: StepDraft[]; defaults: StepDraft[] }
type Value = Record<ApprovalFlowType, FlowDraft>;

const toDraft = (s: Omit<ApprovalChainStep, "can_decide">): StepDraft => ({
  step: s.step, code: s.code ?? "", label: s.label, roles: (s.roles ?? []).join(", "), min_amount: String(s.min_amount ?? 0),
});
const fromDraft = (type: ApprovalFlowType, s: StepDraft) => ({
  step: s.step,
  code: s.code.trim() || s.label.trim(),
  label: s.label.trim(),
  roles: s.roles.split(",").map((r) => r.trim()).filter(Boolean),
  ...(type === "qs_vo_approval" ? { min_amount: Number(s.min_amount) || 0 } : {}),
});

export function ApprovalChainsSection({ project, mode }: { project: Project; mode?: SectionMode }) {
  const { can } = useQsPermissions();
  const editable = can("approval_chains", "configure");

  const s = useSection<Value>(
    async () => {
      const entries = await Promise.all(FLOWS.map(async (f) => {
        const [config, defaults] = await Promise.all([getProjectChainConfig(project.id, f.type), getApprovalChain(null, f.type)]);
        return [f.type, { custom: config !== null, steps: (config ?? defaults).map(toDraft), defaults: defaults.map(toDraft) }] as const;
      }));
      return Object.fromEntries(entries) as Value;
    },
    async (v) => {
      for (const f of FLOWS) {
        const d = v[f.type];
        await saveProjectChainConfig(project.id, f.type, d.custom ? d.steps.map((x) => fromDraft(f.type, x)) : null);
      }
    },
    mode,
  );
  const v = s.value;

  const setFlow = (type: ApprovalFlowType, next: Partial<FlowDraft>) => v && s.patch({ [type]: { ...v[type], ...next } } as Partial<Value>);
  const setStep = (type: ApprovalFlowType, i: number, next: Partial<StepDraft>) =>
    v && setFlow(type, { custom: true, steps: v[type].steps.map((x, j) => (j === i ? { ...x, ...next } : x)) });

  return (
    <SectionFrame
      id="approval-chains"
      title="Commercial approval chains"
      description={editable
        ? "Who decides each step for claims, variation orders and tender bids on this project. Roles are role codes, separated by commas."
        : "Who decides each step on this project. Directors can change these."}
      mode={mode} dirty={s.dirty} saving={s.saving} loading={!v} onSave={s.submit} onReset={s.reset}
    >
      {v && (
        <div className="space-y-5">
          {FLOWS.map((f) => {
            const d = v[f.type];
            const isVo = f.type === "qs_vo_approval";
            const fixedSteps = f.type === "tender_bid_approval";
            return (
              <div key={f.type} className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium">{f.label}</p>
                    <p className="text-xs text-muted-foreground">{f.hint} {d.custom ? "Set for this project." : "Company default."}</p>
                  </div>
                  {editable && d.custom && (
                    <Button variant="ghost" size="sm" onClick={() => setFlow(f.type, { custom: false, steps: d.defaults })}>
                      Use default
                    </Button>
                  )}
                </div>
                {d.steps.map((st, i) => (
                  <div key={`${f.type}-${i}`} className={`grid items-end gap-2 ${isVo ? "md:grid-cols-[3rem_1fr_7rem_1.4fr_8rem_2rem]" : "md:grid-cols-[3rem_1fr_7rem_1.4fr_2rem]"}`}>
                    <p className="pb-2 text-xs text-muted-foreground">{fixedSteps ? "" : `Step ${i + 1}`}</p>
                    <Field label="Step" htmlFor={`${f.type}_l_${i}`}>
                      <input id={`${f.type}_l_${i}`} value={st.label} disabled={!editable} onChange={(e) => setStep(f.type, i, { label: e.target.value })} className={inputClass} />
                    </Field>
                    <Field label="Short name" htmlFor={`${f.type}_c_${i}`}>
                      <input id={`${f.type}_c_${i}`} value={st.code} disabled={!editable} onChange={(e) => setStep(f.type, i, { code: e.target.value })} className={inputClass} />
                    </Field>
                    <Field label="Decided by (role codes)" htmlFor={`${f.type}_r_${i}`}>
                      <input id={`${f.type}_r_${i}`} value={st.roles} disabled={!editable} placeholder="L3, L1" onChange={(e) => setStep(f.type, i, { roles: e.target.value })} className={inputClass} />
                    </Field>
                    {isVo && (
                      <Field label="From amount" htmlFor={`${f.type}_a_${i}`}>
                        <input id={`${f.type}_a_${i}`} type="number" min={0} value={i === 0 ? "0" : st.min_amount} disabled={!editable || i === 0}
                          onChange={(e) => setStep(f.type, i, { min_amount: e.target.value })} className={inputClass} />
                      </Field>
                    )}
                    {editable && !fixedSteps && d.steps.length > 1 ? (
                      <Button variant="ghost" size="icon" aria-label={`Remove step ${i + 1}`}
                        onClick={() => setFlow(f.type, { custom: true, steps: d.steps.filter((_, j) => j !== i) })}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    ) : <span />}
                  </div>
                ))}
                {editable && !fixedSteps && (
                  <Button variant="outline" size="sm" className="gap-1.5"
                    onClick={() => setFlow(f.type, { custom: true, steps: [...d.steps, { step: d.steps.length + 1, code: "", label: "", roles: "", min_amount: d.steps.at(-1)?.min_amount ?? "0" }] })}>
                    <Plus className="h-3.5 w-3.5" /> Add step
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </SectionFrame>
  );
}
