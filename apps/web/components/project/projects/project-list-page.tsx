"use client";

import { useCallback, useEffect, useState, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { listProfilesOfIdAndFullName, listProjects, updateProjectByIdReturning } from "@/lib/project/projects/projects-queries";
import {
  Search,
  Loader2,
  Filter,
  X,
  Plus,
  LayoutGrid,
  List,
  SquareKanban,
  ClipboardList,
  Briefcase,
  Archive,
  PauseCircle,
  CircleCheck,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { type Project } from "@/lib/project/projects/project-types";
import {
  parseCreateKind,
  parseProjectListParams,
  projectHref,
  projectListQuery,
  projectViewBucket,
  type ProjectCreateKind,
  type ProjectListState,
  type ProjectListView,
} from "@/lib/project/projects/project-routes";
import { readStoredView, rememberList } from "@/components/project/projects/project-list-memory";
import { NewProjectForm } from "@/components/project/projects/new-project-form";
import { ProjectTable } from "@/components/project/projects/list/project-table";
import { ProjectCard } from "@/components/project/projects/list/project-card";
import { ProjectPhotoDialog } from "@/components/project/projects/list/project-photo-dialog";
import { STAGE_PATH } from "@/lib/qs/tender-lifecycle";
import { TenderBoard } from "@/components/project/projects/list/tender-board";
import { loadListSignalInputs } from "@/lib/project/projects/overview-queries";
import { liveSignals, tenderSignals, type ProjectSignals, type TenderSignalInput } from "@/lib/project/projects/list-signals";
import { isoDay } from "@/lib/project/projects/attention";
import { projectPhotoUrls } from "@/lib/project/projects/project-photo";
import { useProject } from "@/components/dashboard/project-context";
import { PROJECT_SECTORS } from "@/lib/project-categories";

const TYPE_LABELS: Record<string, string> = {
  tender: "Tender",
  awarded: "Awarded",
  internal: "Internal",
};

const STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  pending_approval: "Pending Approval",
  active: "Active",
  on_hold: "On Hold",
  completed: "Completed",
  archived: "Archived",
};

const TENDER_STATUS_LABELS: Record<string, string> = Object.fromEntries(STAGE_PATH.map((s) => [s.stage, s.label]));

// The portfolio filter, in workflow order. Every project is in exactly one view
// (projectViewBucket in lib/project/projects/project-routes.ts).
const VIEW_BUCKETS: {
  view: ProjectListView;
  title: string;
  description: string;
  icon: LucideIcon;
  /** Icon colour when not selected. */
  iconClass: string;
  /** Count badge when selected. */
  activeBadgeClass: string;
}[] = [
  {
    view: "pipeline",
    title: "Tenders",
    description: "Registered, in progress, submitted and under evaluation",
    icon: ClipboardList,
    iconClass: "text-text-link",
    activeBadgeClass: "bg-blueprint-50 text-white",
  },
  {
    view: "live",
    title: "Awarded",
    description: "Award review, contract preparation and active execution",
    icon: Briefcase,
    iconClass: "text-status-ontrack-fg",
    activeBadgeClass: "bg-status-ontrack-dot text-white",
  },
  {
    view: "on_hold",
    title: "On hold",
    description: "Temporarily paused, awaiting a decision",
    icon: PauseCircle,
    iconClass: "text-status-atrisk-fg",
    activeBadgeClass: "bg-status-atrisk-dot text-white",
  },
  {
    view: "completed",
    title: "Completed",
    description: "Finished projects",
    icon: CircleCheck,
    iconClass: "text-status-ontrack-fg",
    activeBadgeClass: "bg-status-ontrack-dot text-white",
  },
  {
    view: "archived",
    title: "Archived",
    description: "Archived records, and lost, cancelled, withdrawn or no-bid tenders",
    icon: Archive,
    iconClass: "text-text-muted",
    activeBadgeClass: "bg-surface-inverse-2 text-white",
  },
];

// The list's view, filters and layout live in the URL (see lib/project/projects/project-routes.ts);
// opening a project goes to /dashboard/projects/[code], and ?new=<kind> opens a create flow.
export function ProjectListPage() {
  const { refreshProjects } = useProject();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [projects, setProjects] = useState<Project[]>([]);
  const [staffMap, setStaffMap] = useState<Record<string, string>>({});
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [photoProjectId, setPhotoProjectId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [signalsLoaded, setSignalsLoaded] = useState(false);
  const [signalInputs, setSignalInputs] = useState<{ tenders: Record<string, TenderSignalInput>; overdueTasks: Record<string, number> }>({ tenders: {}, overdueTasks: {} });

  const [fallbackView] = useState(() => readStoredView() ?? "pipeline");
  const list = useMemo(() => parseProjectListParams(searchParams, fallbackView), [searchParams, fallbackView]);
  const createKind = parseCreateKind(searchParams.get("new"));

  const setList = useCallback((patch: Partial<ProjectListState>) => {
    router.replace(`${pathname}?${projectListQuery({ ...list, ...patch })}`, { scroll: false });
  }, [router, pathname, list]);

  useEffect(() => {
    rememberList(list.view, projectListQuery(list));
  }, [list]);

  // Typing filters locally; the URL follows after a short pause.
  const [search, setSearch] = useState(list.q);
  useEffect(() => {
    if (search === list.q) return;
    const timer = setTimeout(() => setList({ q: search }), 250);
    return () => clearTimeout(timer);
  }, [search, list.q, setList]);

  const activeView = list.view;
  const setView = (view: ProjectListView) =>
    setList({
      view,
      // Tenders filter by tender status, the other views by project status.
      status: view === list.view ? list.status : "",
      type: view === "pipeline" ? "" : list.type,
      layout: view !== "pipeline" && list.layout === "board" ? "card" : list.layout,
    });
  const typeFilter = list.type;
  const statusOptions = activeView === "pipeline" ? TENDER_STATUS_LABELS : STATUS_LABELS;
  const statusFilter = Object.hasOwn(statusOptions, list.status) ? list.status : "";
  const sectorFilter = list.sector;
  const viewMode = list.layout;
  const setTypeFilter = (type: string) => setList({ type });
  const setStatusFilter = (status: string) => setList({ status });
  const setSectorFilter = (sector: string) => setList({ sector });
  const setViewMode = (layout: ProjectListState["layout"]) => setList({ layout });

  function fetchProjects() {
    listProjects()
      .then(({ data }) => {
        if (data) {
          setProjects(data as Project[]);
          // The cards show first; their photos follow.
          void projectPhotoUrls((data as Project[]).flatMap((p) => p.cover_photo_paths)).then(setPhotoUrls);
        }
        setLoading(false);
      });

    loadListSignalInputs(isoDay(new Date())).then((s) => { setSignalInputs(s); setSignalsLoaded(true); }).catch(() => {});

    listProfilesOfIdAndFullName("id, full_name").then(({ data }) => {
      if (data) {
        const map: Record<string, string> = {};
        for (const p of data) map[p.id] = p.full_name;
        setStaffMap(map);
      }
    });
  }

  useEffect(() => {
    fetchProjects();
  }, []);

  // Forward/reverse link maps between a tender row and the post-contract project
  // it was assigned to (source_tender_project_id), built from the single fetch
  // above rather than a per-card query.
  const awardedByTenderId = useMemo(() => {
    const map: Record<string, Project> = {};
    for (const p of projects) {
      if (p.source_tender_project_id) map[p.source_tender_project_id] = p;
    }
    return map;
  }, [projects]);
  const projectById = useMemo(() => {
    const map: Record<string, Project> = {};
    for (const p of projects) map[p.id] = p;
    return map;
  }, [projects]);

  // Classify every project into one of the five views: pipeline, live, on_hold, completed, archived.
  const projectsByBucket = useMemo(() => {
    const buckets: Record<ProjectListView, Project[]> = {
      pipeline: [],
      live: [],
      on_hold: [],
      completed: [],
      archived: [],
    };
    for (const p of projects) {
      const stage = signalInputs.tenders[p.id]?.tender_stage ?? null;
      // Legacy tender already converted to a separate post-contract project belongs in archived.
      const effectiveStage = p.project_type === "tender" && stage === "awarded" && awardedByTenderId[p.id]
        ? "closed"
        : stage;
      const bucket = projectViewBucket(p, effectiveStage);
      buckets[bucket].push(p);
    }
    return buckets;
  }, [projects, signalInputs.tenders, awardedByTenderId]);

  // Stage, health and next deadline per project (lib/project/projects/list-signals.ts).
  const signals = useMemo(() => {
    const today = isoDay(new Date());
    const out: Record<string, ProjectSignals> = {};
    for (const p of projects) {
      out[p.id] = p.project_type === "tender"
        ? tenderSignals(signalInputs.tenders[p.id] ?? null, today, p.project_status)
        : liveSignals(p, signalInputs.overdueTasks[p.id] ?? 0, today);
    }
    return out;
  }, [projects, signalInputs]);

  const scopedProjects = projectsByBucket[activeView];

  const filtered = useMemo(() => {
    const q = list.q.toLowerCase();
    return scopedProjects.filter((p) => {
      if (q && !p.project_name.toLowerCase().includes(q) && !p.project_code.toLowerCase().includes(q)) {
        return false;
      }
      if (typeFilter && p.project_type !== typeFilter) return false;
      if (statusFilter && (activeView === "pipeline" ? signalInputs.tenders[p.id]?.tender_stage : p.project_status) !== statusFilter) return false;
      if (sectorFilter && p.category !== sectorFilter) return false;
      return true;
    });
  }, [scopedProjects, list.q, typeFilter, statusFilter, sectorFilter, activeView, signalInputs.tenders]);

  // Tenders by nearest deadline (none last); other views keep newest first.
  const ordered = useMemo(() => {
    if (activeView !== "pipeline") return filtered;
    const key = (p: Project) => signals[p.id]?.deadline?.date ?? "9999";
    return [...filtered].sort((a, b) => key(a).localeCompare(key(b)));
  }, [filtered, activeView, signals]);

  // Create flows are pushed, so Back closes them.
  const openCreate = (kind: ProjectCreateKind) => router.push(`${pathname}?${projectListQuery(list, { new: kind })}`);
  const closeCreate = () => router.replace(`${pathname}?${projectListQuery(list)}`);

  // A new project opens straight away: a tender at its first section, an awarded project in the
  // short guided setup.
  function handleCreated(created: Project) {
    refreshProjects();
    router.push(projectHref(created.project_code, created.project_type === "tender" ? null : "setup"));
  }

  async function handleStatusChange(project: Project, nextStatus: string) {
    const prev = project.project_status;
    setProjects((cur) => cur.map((p) => (p.id === project.id ? { ...p, project_status: nextStatus } : p)));
    const { data, error } = await updateProjectByIdReturning(
      { project_status: nextStatus, updated_at: new Date().toISOString() },
      project.id,
    );
    if (error) {
      setProjects((cur) => cur.map((p) => (p.id === project.id ? { ...p, project_status: prev } : p)));
      toast.error(error.message);
      return;
    }
    if (data) {
      setProjects((cur) => cur.map((p) => (p.id === project.id ? (data as Project) : p)));
    }
    refreshProjects();
    const label = STATUS_LABELS[nextStatus] ?? nextStatus;
    toast.success(`${project.project_code} moved to ${label}`);
  }

  async function handlePhotosSaved(saved: Project) {
    const urls = await projectPhotoUrls(saved.cover_photo_paths);
    setPhotoUrls((cur) => ({ ...cur, ...urls }));
    setProjects((cur) => cur.map((p) => (p.id === saved.id ? saved : p)));
  }

  if (createKind) {
    return <NewProjectForm initialKind={createKind} onCancel={closeCreate} onCreated={handleCreated} />;
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="flex flex-col" style={{ height: '100%' }}>
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="group"
              aria-label="Filter projects by stage"
              className="-mx-1 flex max-w-full items-center gap-1 overflow-x-auto px-1 sm:mx-0 sm:rounded-xl sm:border sm:border-border sm:bg-card sm:p-1"
            >
              {VIEW_BUCKETS.map((bucket) => {
                const Icon = bucket.icon;
                const isSelected = activeView === bucket.view;
                const count = projectsByBucket[bucket.view].length;
                return (
                  <button
                    key={bucket.view}
                    type="button"
                    onClick={() => setView(bucket.view)}
                    aria-pressed={isSelected}
                    title={bucket.description}
                    className={cn(
                      "flex shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
                      isSelected
                        ? "bg-foreground/[0.06] text-foreground shadow-xs ring-1 ring-border"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <Icon className={cn("h-4 w-4 shrink-0", isSelected ? bucket.iconClass : "opacity-70")} />
                    {bucket.title}
                    <span
                      className={cn(
                        "inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums",
                        isSelected ? bucket.activeBadgeClass : "bg-muted text-muted-foreground",
                      )}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
            <Button
              onClick={() => openCreate(activeView === "live" ? "awarded" : "tender")}
              size="default"
              className="rounded-xl font-medium"
            >
              <Plus className="mr-1.5 h-4 w-4" />
              New project
            </Button>
          </div>
          <p className="-mt-2 text-xs text-muted-foreground">
            {VIEW_BUCKETS.find((b) => b.view === activeView)?.description}
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
              <input
                placeholder="Search by name or code..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-lg border border-border bg-card py-2 pl-8 pr-3 text-sm outline-hidden placeholder:text-muted-foreground focus:border-primary"
              />
            </div>
            {activeView !== "pipeline" && (
              <div className="relative">
                <Filter className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="rounded-lg border border-border bg-card py-2 pl-7 pr-8 text-sm appearance-none outline-hidden focus:border-primary"
                >
                  <option value="">All types</option>
                  {Object.entries(TYPE_LABELS)
                    .filter(([k]) => activeView !== "live" || k !== "tender")
                    .map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                </select>
              </div>
            )}
            <select
              aria-label={activeView === "pipeline" ? "Tender status" : "Project status"}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-border bg-card py-2 px-3 text-sm appearance-none outline-hidden focus:border-primary"
            >
              <option value="">{activeView === "pipeline" ? "All tender statuses" : "All statuses"}</option>
              {Object.entries(statusOptions).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <select
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value)}
              className="rounded-lg border border-border bg-card py-2 px-3 text-sm appearance-none outline-hidden focus:border-primary"
            >
              <option value="">All sectors</option>
              {PROJECT_SECTORS.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
            {(search || typeFilter || statusFilter || sectorFilter) && (
              <button
                type="button"
                onClick={() => { setSearch(""); setList({ q: "", type: "", status: "", sector: "" }); }}
                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                <X className="h-3 w-3" />
                Clear
              </button>
            )}
            <div className="ml-auto flex items-center gap-0.5 rounded-lg border border-border bg-card p-0.5" role="group" aria-label="Layout">
              {([
                { value: "card", title: "Cards", icon: LayoutGrid },
                { value: "list", title: "Table", icon: List },
                ...(activeView === "pipeline" ? [{ value: "board", title: "Board by stage", icon: SquareKanban }] : []),
              ] as { value: ProjectListState["layout"]; title: string; icon: typeof List }[]).map((o) => (
                <button
                  key={o.value}
                  type="button"
                  title={o.title}
                  aria-label={o.title}
                  aria-pressed={viewMode === o.value}
                  onClick={() => setViewMode(o.value)}
                  className={cn(
                    "rounded-md p-1.5 transition-colors",
                    viewMode === o.value ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <o.icon className="h-4 w-4" />
                </button>
              ))}
            </div>
          </div>

          {viewMode === "board" ? (
            <TenderBoard projects={ordered} tenders={signalInputs.tenders} signals={signals} staffMap={staffMap} />
          ) : viewMode === "card" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filtered.length === 0 ? (
                <div className="col-span-full py-16 text-center text-sm text-muted-foreground">
                  No projects found
                </div>
              ) : (
                ordered.map((p) => (
                  <ProjectCard
                    key={p.id}
                    project={p}
                    signals={signals[p.id]}
                    tender={signalInputs.tenders[p.id] ?? (signalsLoaded ? null : undefined)}
                    managerName={p.project_manager_id ? staffMap[p.project_manager_id] : undefined}
                    awardedAs={p.project_type === "tender" ? awardedByTenderId[p.id] : undefined}
                    fromTender={p.project_type !== "tender" && p.source_tender_project_id ? projectById[p.source_tender_project_id] : undefined}
                    showPicture={ordered.some((o) => o.cover_photo_paths.length > 0)}
                    photoUrls={p.cover_photo_paths.flatMap((path) => photoUrls[path] ?? [])}
                    onStatusChange={handleStatusChange}
                    onEditPhotos={(o) => setPhotoProjectId(o.id)}
                  />
                ))
              )}
            </div>
          ) : (
            <ProjectTable
              projects={ordered}
              signals={signals}
              staffMap={staffMap}
              awardedByTenderId={awardedByTenderId}
              projectById={projectById}
              onStatusChange={handleStatusChange}
            />
          )}
          <p className="text-xs text-muted-foreground">
            Showing {filtered.length} of {scopedProjects.length} projects
          </p>
          {photoProjectId && projectById[photoProjectId] && (
            <ProjectPhotoDialog project={projectById[photoProjectId]} urls={photoUrls} onSaved={handlePhotosSaved} onClose={() => setPhotoProjectId(null)} />
          )}
        </div>
    </div>
  );
}
