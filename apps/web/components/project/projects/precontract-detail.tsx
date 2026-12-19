"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, ChevronLeft, Loader2, PauseCircle, Pencil, PlayCircle } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Project } from "@/lib/project/projects/project-types";
import { useProject } from "@/components/dashboard/project-context";
import { useTenderPermissions } from "@/hooks/use-tender-permissions";
import { closedReasonText, isSubmittedOrLater, stageLabel, type Workstream } from "@/lib/qs/tender-lifecycle";
import type { PrecontractCtx, PrecontractDetails, StaffOption, TenderRecord } from "@/components/project/projects/precontract/shared";
import { GoNoGoSection, RegistrationSection, TenderManagementSection } from "@/components/project/projects/precontract/setup-sections";
import {
  CommercialSection,
  DocumentsSection,
  HseQaqcSection,
  PlanningSection,
  ProcurementSection,
  QsSection,
  RiskSection,
  TechnicalSection,
} from "@/components/project/projects/precontract/workstream-sections";
import {
  BidApprovalSection,
  ClarificationsSection,
  CompilationSection,
  OutcomeSection,
  SubmissionSection,
} from "@/components/project/projects/precontract/control-sections";
import { TENDER_SECTIONS, type TenderSectionId } from "@/lib/project/projects/project-tabs";
import { tenderNextStep, tenderPreparationReached } from "@/lib/project/projects/tender-progress";
import { TenderNavBar } from "@/components/project/projects/precontract/tender-nav-bar";
import { TenderStatusMenu } from "@/components/project/projects/precontract/tender-status-menu";
import {
  getProjectPrecontractDetailByProjectId,
  getTenderRegisterById,
  listProfilesWithPosition,
  listTenderWorkstreamsByTenderId,
  updateProjectByIdReturning,
} from "@/lib/project/projects/projects-queries";

interface PrecontractDetailProps {
  project: Project;
  onBack: () => void;
  onUpdate: (project: Project) => void;
  /** Rendered inside another view (post-contract "Tender Record" tab): no page header. */
  embedded?: boolean;
  /** Section from the URL. With onSectionChange the section is controlled by the page; otherwise kept here. */
  section?: string | null;
  onSectionChange?: (section: string) => void;
  /** Open with the Registration editor showing (?edit=1, e.g. from an old /edit link). */
  startEditing?: boolean;
}

export function PrecontractDetail({ project: initialProject, onBack, onUpdate, embedded = false, section, onSectionChange, startEditing = false }: PrecontractDetailProps) {
  const router = useRouter();
  const { setSelectedProjectId, refreshProjects } = useProject();
  const { can } = useTenderPermissions();
  const [project, setProject] = useState(initialProject);
  const [details, setDetails] = useState<PrecontractDetails | null>(null);
  const [tender, setTender] = useState<TenderRecord | null>(null);
  const [workstreams, setWorkstreams] = useState<Workstream[]>([]);
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [editingRegistration, setEditingRegistration] = useState(startEditing);
  const [localActive, setLocalActive] = useState<TenderSectionId | null>(null);
  const urlSection = TENDER_SECTIONS.find((s) => s.id === section)?.id ?? null;
  const active = onSectionChange ? urlSection : localActive;
  const setActive = (id: TenderSectionId) => (onSectionChange ? onSectionChange(id) : setLocalActive(id));
  // Edit = the Registration section in edit mode.
  const startEdit = useCallback(() => {
    if (onSectionChange) onSectionChange("registration");
    else setLocalActive("registration");
    setEditingRegistration(true);
  }, [onSectionChange]);

  const load = useCallback(async () => {
    const supabase = createClient();
    const [{ data: pc }, { data: people }, { data: { user } }] = await Promise.all([
      getProjectPrecontractDetailByProjectId(project.id, "*"),
      listProfilesWithPosition(),
      supabase.auth.getUser(),
    ]);
    // One position per person; the untyped client reads the join as a list.
    setStaff((people ?? []) as unknown as StaffOption[]);
    setUserId(user?.id ?? null);
    const d = (pc as PrecontractDetails | null) ?? null;
    setDetails(d);
    if (d?.tender_register_id) {
      const [{ data: t }, { data: ws }] = await Promise.all([
        getTenderRegisterById(d.tender_register_id, "id, tender_no, title, status, issue_date, budget_range"),
        listTenderWorkstreamsByTenderId(d.tender_register_id),
      ]);
      setTender((t as TenderRecord | null) ?? null);
      setWorkstreams((ws ?? []) as Workstream[]);
    } else {
      setTender(null);
      setWorkstreams([]);
    }
    setLoading(false);
  }, [project.id]);

  useEffect(() => {
    // Loading from Supabase is asynchronous; state is only set after the awaits resolve.
    void load(); // eslint-disable-line react-hooks/set-state-in-effect
  }, [load]);

  const ctx = useMemo<PrecontractCtx | null>(() => details && {
    project,
    details,
    tender,
    workstreams,
    staff,
    userId,
    can,
    refresh: load,
    patchWorkstream: (id: string, patch: Partial<Workstream>) =>
      setWorkstreams((prev) => prev.map((w) => (w.id === id ? { ...w, ...patch } : w))),
    // Planning, QTO and Cost Estimation read the project from ProjectContext, so select this tender first.
    openInModule: (href: string) => {
      setSelectedProjectId(project.id);
      router.push(href);
    },
    onEdit: startEdit,
    editingRegistration,
    setEditingRegistration,
    onProjectUpdate: (p: Project) => {
      setProject(p);
      refreshProjects();
      onUpdate(p);
    },
  }, [project, details, tender, workstreams, staff, userId, can, load, setSelectedProjectId, router, refreshProjects, onUpdate, startEdit, editingRegistration]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }


  if (!ctx) {
    return (
      <div className="py-4">
        <Button variant="ghost" size="sm" onClick={onBack}><ChevronLeft className="h-4 w-4 mr-1" /> Back</Button>
        <p className="mt-6 text-sm text-muted-foreground">
          This project has no pre-contract details yet. Open <strong>Edit</strong> in the project list to complete the tender registration.
        </p>
      </div>
    );
  }

  // Opens where the tender needs attention.
  const current = active ?? tenderNextStep(ctx.details, workstreams)?.section
    ?? (tenderPreparationReached(ctx.details) ? "outcome" : "go-no-go");
  const stage = ctx.details.tender_stage;

  function renderSection() {
    const c = ctx!;
    switch (current) {
      case "registration": return <RegistrationSection ctx={c} />;
      case "management": return <TenderManagementSection ctx={c} onOpenSection={setActive} />;
      case "go-no-go": return <GoNoGoSection ctx={c} />;
      case "documents": return <DocumentsSection ctx={c} />;
      case "technical": return <TechnicalSection ctx={c} />;
      case "qs": return <QsSection ctx={c} />;
      case "planning": return <PlanningSection ctx={c} />;
      case "procurement": return <ProcurementSection ctx={c} />;
      case "commercial": return <CommercialSection ctx={c} />;
      case "risk": return <RiskSection ctx={c} />;
      case "hse-qaqc": return <HseQaqcSection ctx={c} />;
      case "clarifications": return <ClarificationsSection ctx={c} />;
      case "compilation": return <CompilationSection ctx={c} />;
      case "approval": return <BidApprovalSection ctx={c} />;
      case "submission": return <SubmissionSection ctx={c} />;
      case "outcome": return <OutcomeSection ctx={c} />;
    }
  }

  async function changeProjectStatus(nextStatus: string) {
    const { data, error } = await updateProjectByIdReturning(
      { project_status: nextStatus, updated_at: new Date().toISOString() },
      project.id,
    );
    if (error) {
      toast.error(error.message);
      return;
    }
    if (data) {
      const updated = data as Project;
      setProject(updated);
      refreshProjects();
      onUpdate(updated);
      toast.success(
        nextStatus === "on_hold"
          ? "Opportunity placed on hold"
          : nextStatus === "archived"
            ? "Opportunity archived"
            : "Opportunity resumed to active pipeline",
      );
    }
  }

  return (
    <div className={cn("flex min-h-0 flex-col", embedded ? "rounded-xl border" : "h-full")}>
      {/* Header */}
      {!embedded && <div className="flex flex-wrap items-center gap-3 border-b py-4">
        <Button variant="ghost" size="sm" className="-ml-2.5 rounded-lg" onClick={onBack}>
          <ChevronLeft className="h-4 w-4 mr-1" /> Back
        </Button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-lg font-semibold">{project.project_name}</h2>
            <span className="inline-flex items-center rounded-sm border border-status-complete-line bg-surface-info-soft px-2 py-0.5 text-[10px] font-medium text-tone-info-fg">
              {project.project_type === "awarded" ? "Post-Contract" : "Pre-Contract"}
            </span>
            <TenderStatusMenu ctx={ctx} />
            {project.project_status === "on_hold" && (
              <span className="inline-flex items-center rounded-sm border border-status-atrisk-line bg-status-atrisk-bg px-2 py-0.5 text-[10px] font-medium text-status-atrisk-fg">
                On hold
              </span>
            )}
            {project.project_status === "archived" && (
              <span className="inline-flex items-center rounded-full border border-line-strong bg-surface-sunken px-2 py-0.5 text-[10px] font-medium text-text-body">
                Archived
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {project.project_code}
            {tender && tender.tender_no !== project.project_code.toUpperCase() && ` · Tender ref ${tender.tender_no}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {can("tender_register", "edit") && (
            <>
              {project.project_status === "on_hold" || project.project_status === "archived" ? (
                <Button variant="outline" size="sm" onClick={() => void changeProjectStatus("active")}>
                  <PlayCircle className="h-3.5 w-3.5 mr-1.5 text-status-ontrack-fg" /> Resume
                </Button>
              ) : (
                <Button variant="outline" size="sm" onClick={() => void changeProjectStatus("on_hold")}>
                  <PauseCircle className="h-3.5 w-3.5 mr-1.5 text-status-atrisk-fg" /> Put On Hold
                </Button>
              )}
              {project.project_status !== "archived" && (
                <Button variant="outline" size="sm" onClick={() => void changeProjectStatus("archived")}>
                  <Archive className="h-3.5 w-3.5 mr-1.5" /> Archive
                </Button>
              )}
            </>
          )}
          {can("tender_register", "edit") && !isSubmittedOrLater(stage) && (
            <Button variant="outline" size="sm" onClick={startEdit}>
              <Pencil className="h-3.5 w-3.5 mr-1.5" /> Edit
            </Button>
          )}
        </div>
      </div>}

      <TenderNavBar ctx={ctx} current={current} onSelect={setActive} className={embedded ? "px-4 sm:px-6" : undefined} />

      {/* <main> gives the standard 17px gap; the scroller reaches the window edge so its scrollbar stays outside that gap.
          Keyed by page, so each page opens at its top. */}
      <div key={current} className={cn("min-w-0 flex-1 overflow-y-auto py-5", embedded ? "px-4 sm:px-6" : "-mr-[17px] pr-[17px]")}>
        {stage === "closed" && ctx.details.closed_reason && (
          <p className="mb-4 rounded-lg border border-status-blocked-line bg-status-blocked-bg px-3 py-2 text-sm text-status-blocked-fg">
            <strong className="font-medium">{stageLabel("closed", ctx.details.closed_outcome)}:</strong> {closedReasonText(ctx.details.closed_reason)}
          </p>
        )}
        {renderSection()}
      </div>
    </div>
  );
}
