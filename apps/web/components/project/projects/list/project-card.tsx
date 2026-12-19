"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, Building2, Camera, PauseCircle, PlayCircle, Users } from "lucide-react";
import { StatusPill, type DsStatus } from "@/components/ui/status-pill";
import { cn } from "@/lib/utils";
import { buildingTypeLabel, sectorLabel } from "@/lib/project-categories";
import type { Project } from "@/lib/project/projects/project-types";
import { projectHref } from "@/lib/project/projects/project-routes";
import type { ProjectSignals, TenderSignalInput } from "@/lib/project/projects/list-signals";
import { STAGE_PATH, stageIndex, stageLabel, type TenderStage } from "@/lib/qs/tender-lifecycle";
import { ProjectMapThumb } from "@/components/project/projects/project-map-thumb";
import { ProjectPhotoSlides } from "./project-photo-slides";
import { formatDay, TONE_TEXT } from "./project-table";

// Working stages are "on track", stages waiting on someone else's answer are "live" (design rules 00-25).
const STAGE_STATUS: Record<TenderStage, DsStatus> = {
  opportunity: "draft",
  review: "ontrack",
  go_no_go: "live",
  tendering: "ontrack",
  internal_review: "live",
  approval: "live",
  submitted: "live",
  awaiting_result: "live",
  awarded: "complete",
  unsuccessful: "blocked",
  closed: "draft",
};

const PROJECT_STATUS: Record<string, { status: DsStatus; label: string }> = {
  draft: { status: "draft", label: "Draft" },
  pending_approval: { status: "live", label: "Pending approval" },
  active: { status: "ontrack", label: "Active" },
  on_hold: { status: "atrisk", label: "On hold" },
  completed: { status: "complete", label: "Completed" },
  archived: { status: "draft", label: "Archived" },
};

const TOP_BORDER: Record<DsStatus, string> = {
  ontrack: "border-t-status-ontrack-dot",
  atrisk: "border-t-status-atrisk-dot",
  blocked: "border-t-status-blocked-dot",
  complete: "border-t-status-complete-dot",
  draft: "border-t-status-draft-dot",
  live: "border-t-status-live-dot",
};

interface ProjectCardProps {
  project: Project;
  signals?: ProjectSignals;
  /** The tender's lifecycle details; null when it has none, undefined while they load. */
  tender?: TenderSignalInput | null;
  managerName?: string;
  /** The post-contract project this tender became, if any. */
  awardedAs?: Project;
  /** The tender this project came from, if any. */
  fromTender?: Project;
  /** Show the picture area: the photos, else the map, else an icon. On for all cards when any card has a photo, so rows line up. */
  showPicture: boolean;
  /** Links to the project photos, once loaded. */
  photoUrls: string[];
  onStatusChange: (project: Project, nextStatus: string) => void;
  onEditPhotos: (project: Project) => void;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate text-right">{children}</dd>
    </div>
  );
}

const notSet = <span className="text-muted-foreground">Not set</span>;

/** One project in the Projects card view: its status first, then labelled facts. The whole card opens the project. */
export function ProjectCard({ project: p, signals, tender, managerName, awardedAs, fromTender, showPicture, photoUrls, onStatusChange, onEditPhotos }: ProjectCardProps) {
  const router = useRouter();
  const isTender = p.project_type === "tender";
  const own = PROJECT_STATUS[p.project_status] ?? { status: "draft" as DsStatus, label: p.project_status.replace(/_/g, " ") };
  const stage = isTender ? tender?.tender_stage : undefined;
  const paused = ["on_hold", "completed", "archived"].includes(p.project_status);
  const main = !isTender || paused ? own
    : stage ? { status: STAGE_STATUS[stage], label: stageLabel(stage, tender?.closed_outcome) }
      : tender === null ? { status: "atrisk" as DsStatus, label: "Not registered" }
        : null;
  const hasMap = p.latitude != null && p.longitude != null;
  const step = stage && STAGE_PATH.some((s) => s.stage === stage) ? stageIndex(stage) + 1 : null;

  // Actions sit inside the card link, so they act without following it.
  const act = (fn: () => void) => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    fn();
  };
  const actionClass = "cursor-pointer rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground";

  return (
    <Link
      href={projectHref(p.project_code)}
      className={cn(
        "group flex flex-col overflow-hidden rounded-xl border border-t-4 border-border bg-card p-4 text-left transition-all hover:shadow-ds-2",
        TOP_BORDER[main?.status ?? "draft"],
      )}
    >
      {showPicture && (
        <div className="-mx-4 -mt-4 mb-4 aspect-video overflow-hidden border-b border-border bg-muted">
          {p.cover_photo_paths.length ? (
            <ProjectPhotoSlides urls={photoUrls} />
          ) : hasMap ? (
            <ProjectMapThumb lat={p.latitude!} lng={p.longitude!} className="h-full w-full rounded-none border-0" />
          ) : (
            <div className="flex h-full items-center justify-center text-muted-foreground/40"><Building2 className="h-12 w-12" strokeWidth={1.25} /></div>
          )}
        </div>
      )}
      <h3 className="truncate text-base font-semibold leading-tight transition-colors group-hover:text-primary" title={p.project_name}>
        {p.project_name}
      </h3>
      <p className="mt-1 font-mono text-[13px] text-muted-foreground">{p.project_code}</p>

      <div className="mt-3 flex min-h-[22px] flex-wrap items-center gap-2">
        {main && <StatusPill status={main.status} label={main.label} />}
        {isTender && paused && stage && <span className="text-[13px] text-muted-foreground">{stage === "closed" ? "" : "at "}{stageLabel(stage, tender?.closed_outcome)}</span>}
        {isTender && !paused && step && <span className="text-[13px] text-muted-foreground">Step {step} of {STAGE_PATH.length}</span>}
        {!isTender && p.project_type === "internal" && <span className="text-[13px] text-muted-foreground">Internal</span>}
      </div>

      {awardedAs && (
        <span role="button" onClick={act(() => router.push(projectHref(awardedAs.project_code)))}
          className="mt-2 w-fit cursor-pointer text-[13px] font-medium text-text-link hover:underline">
          Awarded as {awardedAs.project_code}
        </span>
      )}
      {fromTender && <p className="mt-2 text-[13px] text-muted-foreground">From tender {fromTender.project_code}</p>}

      {p.description && <p className="mt-3 line-clamp-2 text-[13px] text-text-body">{p.description}</p>}

      {!showPicture && hasMap && (
        <ProjectMapThumb lat={p.latitude!} lng={p.longitude!} className="mt-3 h-28 w-full" />
      )}

      <dl className="mb-3 mt-4 space-y-1.5 text-[13px]">
        {isTender ? (
          <>
            <Row label="Submission deadline">
              {tender?.submission_deadline ? <span className="font-medium">{formatDay(tender.submission_deadline)}</span> : tender === undefined ? "…" : notSet}
            </Row>
            {signals?.deadline && !paused && (
              <div className={cn("text-right font-medium", TONE_TEXT[signals.health.tone])}>{signals.health.label}</div>
            )}
            <Row label="Planned start">{p.start_date ? formatDay(p.start_date) : notSet}</Row>
          </>
        ) : (
          <>
            <Row label="Start date">{p.start_date ? formatDay(p.start_date) : notSet}</Row>
            <Row label="Finish date">{p.end_date ? formatDay(p.end_date) : notSet}</Row>
          </>
        )}
        {p.contract_value != null && <Row label="Value"><span className="tabular-nums">{p.currency} {p.contract_value.toLocaleString()}</span></Row>}
        {p.category && (
          <Row label="Sector">{sectorLabel(p.category)}{p.building_type ? ` › ${buildingTypeLabel(p.building_type)}` : ""}</Row>
        )}
        {p.location && <Row label="Location">{p.location}</Row>}
        {p.project_manager_id && <Row label="In charge">{managerName ?? "Unassigned"}</Row>}
      </dl>

      <div className="mt-auto flex items-center justify-between border-t border-border pt-2">
        <span className="text-xs text-muted-foreground">
          {isTender && p.project_status === "draft" ? "Registration not activated" : ""}
        </span>
        <div className="-mr-1.5 flex items-center gap-0.5">
          <div role="button" title="Project photos" onClick={act(() => onEditPhotos(p))} className={actionClass}>
            <Camera className="h-4 w-4" />
          </div>
          {paused ? (
            <div role="button" title="Resume project" onClick={act(() => onStatusChange(p, "active"))}
              className="cursor-pointer rounded-md p-1.5 text-status-ontrack-fg transition-colors hover:bg-status-ontrack-bg">
              <PlayCircle className="h-4 w-4" />
            </div>
          ) : (
            <div role="button" title="Put on hold" onClick={act(() => onStatusChange(p, "on_hold"))} className={actionClass}>
              <PauseCircle className="h-4 w-4" />
            </div>
          )}
          {p.project_status !== "archived" && (
            <div role="button" title="Archive project" onClick={act(() => onStatusChange(p, "archived"))} className={actionClass}>
              <Archive className="h-4 w-4" />
            </div>
          )}
          <div role="button" title="Manage team" onClick={act(() => router.push(projectHref(p.project_code, "team")))} className={actionClass}>
            <Users className="h-4 w-4" />
          </div>
        </div>
      </div>
    </Link>
  );
}
