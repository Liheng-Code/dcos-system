"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Tree, type NodeApi, type TreeApi } from "react-arborist";
import { ChevronDown, ChevronRight, ExternalLink, FolderTree } from "lucide-react";
import { cn } from "@/lib/utils";
import type { WorkCalendar } from "@/lib/planning/work-calendar";
import type { WbsCodeMask } from "@/lib/planning/wbs-code-mask";
import {
  activityRollup,
  countVisible,
  openMapFor,
  shortDate,
  statusLabel,
  type WbsActivitySummary,
  type WbsBuilderNode,
  type WbsBuilderRow,
  type WbsViewPrefs,
  wbsDisplayCodes,
} from "./wbs-builder-types";
import type { UseWbsBuilderData } from "./use-wbs-builder-data";

const ROW_HEIGHT = 42;
const MIN_TABLE_WIDTH = 1160;
const GRID_COLUMNS =
  "minmax(360px, 2fr) 120px 140px 90px minmax(140px, 1fr) 110px 120px 84px";
const LEVEL_BADGE_STYLES: Record<number, string> = {
  1: "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200",
  2: "border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-800 dark:bg-violet-950/60 dark:text-violet-200",
  3: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200",
  4: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200",
  5: "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200",
  6: "border-cyan-200 bg-cyan-50 text-cyan-800 dark:border-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-200",
};

interface WbsBuilderTreeViewProps {
  data: UseWbsBuilderData;
  selectedRowId: string | null;
  onSelectedRowChange: (id: string | null) => void;
  registerTree: (api: TreeApi<WbsBuilderRow> | null) => void;
  onOpenDetails: (nodeId: string, node?: WbsBuilderNode) => void;
  onRowSelected?: (nodeId: string, node?: WbsBuilderNode) => void;
  view: WbsViewPrefs;
  activities: WbsActivitySummary[];
  codeMask: WbsCodeMask;
  calendar?: WorkCalendar;
  depthNonce: number;
}

function TreeRow({
  node,
  selected,
  code,
  activityCount,
  progress,
  finish,
  onSelect,
  onOpenDetails,
}: {
  node: NodeApi<WbsBuilderRow>;
  selected: boolean;
  code: string;
  activityCount: number;
  progress: number;
  finish: string | null;
  onSelect: (row: WbsBuilderRow) => void;
  onOpenDetails: (row: WbsBuilderRow) => void;
}) {
  const row = node.data;
  const isProject = row.node.node_type === "project";
  const isParent = node.isInternal;
  const statusClass =
    row.node.status === "active"
      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
      : row.node.status === "on_hold"
        ? "bg-amber-500/10 text-amber-700 dark:text-amber-300"
        : "bg-muted text-muted-foreground";
  const safeProgress = Math.max(0, Math.min(100, Math.round(progress)));

  return (
    <div
      onMouseDown={() => onSelect(row)}
      className={cn(
        "group grid h-full items-center border-b border-border/60 text-xs transition-colors",
        selected ? "bg-primary/10" : isParent ? "bg-muted/20 hover:bg-muted/50" : "hover:bg-muted/40",
      )}
      style={{ gridTemplateColumns: GRID_COLUMNS, minWidth: MIN_TABLE_WIDTH }}
    >
      <div className="flex min-w-0 items-center gap-2 px-2" style={{ paddingLeft: 8 + node.level * 20 }}>
        <button
          type="button"
          tabIndex={node.isInternal ? 0 : -1}
          aria-label={`${node.isOpen ? "Collapse" : "Expand"} ${row.node.wbs_name}`}
          aria-expanded={node.isInternal ? node.isOpen : undefined}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            if (node.isInternal) node.toggle();
          }}
          className={cn(
            "flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground",
            node.isInternal ? "hover:bg-muted hover:text-foreground" : "invisible",
          )}
        >
          {node.isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </button>
        <span
          aria-label={isProject ? "Project root" : `WBS level ${node.level}`}
          title={isProject ? "Project root" : `WBS level ${node.level}`}
          className={cn(
            "inline-flex min-w-7 shrink-0 justify-center rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold",
            isProject
              ? "border-primary/20 bg-primary/10 text-primary"
              : LEVEL_BADGE_STYLES[node.level] ?? "border-border bg-background text-muted-foreground",
          )}
        >
          {isProject ? "PRJ" : `L${node.level}`}
        </span>
        <FolderTree className="h-4 w-4 shrink-0 text-primary/80" aria-hidden="true" />
        <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{code}</span>
        <span className={cn("truncate text-foreground", isParent ? "font-semibold" : "font-medium")} title={row.node.wbs_name}>
          {row.node.wbs_name}
        </span>
      </div>
      <div className="truncate px-2 text-muted-foreground">
        {row.node.node_type.replace(/_/g, " ")}
      </div>
      <div className="truncate px-2 text-muted-foreground">{row.node.discipline || "—"}</div>
      <div className="px-2 tabular-nums text-muted-foreground">
        {activityCount > 0 ? activityCount : "—"}
      </div>
      <div className="flex items-center gap-2 px-2">
        <div
          className="h-2 min-w-12 flex-1 overflow-hidden rounded-full border border-slate-300 bg-slate-200 dark:border-slate-600 dark:bg-slate-700"
          aria-label="Progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={safeProgress}
          role="progressbar"
        >
          <div
            className="h-full rounded-full bg-primary transition-[width]"
            style={{ width: `${safeProgress}%`, minWidth: safeProgress > 0 ? "2px" : undefined }}
          />
        </div>
        <span className="w-9 shrink-0 text-right tabular-nums text-muted-foreground">{safeProgress}%</span>
      </div>
      <div className="px-2">
        <span className={cn("inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium capitalize", statusClass)}>
          {statusLabel(row.node.status)}
        </span>
      </div>
      <div className="px-2 tabular-nums text-muted-foreground">{finish ? shortDate(finish) : "—"}</div>
      <div className="px-2">
        {!isProject && (
          <button
            type="button"
            onMouseDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onOpenDetails(row);
            }}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`Open details for ${row.node.wbs_name}`}
          >
            <ExternalLink className="h-3 w-3" />
            Details
          </button>
        )}
      </div>
    </div>
  );
}

export function WbsBuilderTreeView({
  data,
  selectedRowId,
  onSelectedRowChange,
  registerTree,
  onOpenDetails,
  onRowSelected,
  view,
  activities,
  codeMask,
  calendar,
  depthNonce,
}: WbsBuilderTreeViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const treeRef = useRef<TreeApi<WbsBuilderRow> | null>(null);
  const [containerWidth, setContainerWidth] = useState(MIN_TABLE_WIDTH);
  const [visibleCount, setVisibleCount] = useState(() =>
    Math.max(1, countVisible(data.tree, openMapFor(data.tree, view))),
  );

  const codes = useMemo(() => wbsDisplayCodes(data.tree, codeMask), [data.tree, codeMask]);
  const rollups = useMemo(() => {
    const nodes = data.flatRows.map((row) => row.node).filter((node) => node.node_type !== "project");
    const summaries = activityRollup(nodes, activities, calendar);
    const projectRow = data.flatRows.find((row) => row.node.node_type === "project");
    if (projectRow) {
      const projectSummary = activityRollup(
        nodes.map((node) => (node.parent_id ? node : { ...node, parent_id: projectRow.node.id })),
        activities,
        calendar,
      ).get(projectRow.node.id);
      if (projectSummary) summaries.set(projectRow.node.id, projectSummary);
    }
    return summaries;
  }, [data.flatRows, activities, calendar]);
  const initialOpen = useMemo(() => openMapFor(data.tree, view), [data.tree, view]);
  const treeWidth = Math.max(MIN_TABLE_WIDTH, containerWidth);

  const syncVisibleCount = useCallback(() => {
    requestAnimationFrame(() => {
      const count = treeRef.current?.visibleNodes?.length;
      if (count != null) setVisibleCount(Math.max(1, count));
    });
  }, []);

  const setTreeApi = useCallback(
    (api: TreeApi<WbsBuilderRow> | null | undefined) => {
      treeRef.current = api ?? null;
      registerTree(api ?? null);
    },
    [registerTree],
  );

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setContainerWidth(element.clientWidth));
    observer.observe(element);
    setContainerWidth(element.clientWidth);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const api = treeRef.current;
    if (!api) return;
    const open = openMapFor(data.tree, view);
    for (const [id, isOpen] of Object.entries(open)) {
      if (isOpen) api.open(id);
      else api.close(id);
    }
    syncVisibleCount();
  }, [data.tree, view, depthNonce, syncVisibleCount]);

  useEffect(() => {
    syncVisibleCount();
  }, [data.tree, syncVisibleCount]);

  const handleSelect = useCallback(
    (row: WbsBuilderRow) => {
      if (row.node.node_type === "project") {
        onSelectedRowChange(null);
        return;
      }
      onSelectedRowChange(row.id);
      onRowSelected?.(row.node.id, row.node);
    },
    [onRowSelected, onSelectedRowChange],
  );

  const handleOpenDetails = useCallback(
    (row: WbsBuilderRow) => {
      handleSelect(row);
      onOpenDetails(row.node.id, row.node);
    },
    [handleSelect, onOpenDetails],
  );

  return (
    <div ref={containerRef} className="min-w-0 overflow-x-auto rounded-lg border border-border bg-background">
      <div className="overflow-hidden" style={{ width: treeWidth, minWidth: MIN_TABLE_WIDTH }}>
        <div
          className="grid h-9 items-center border-b border-border bg-muted/70 text-[11px] font-semibold text-muted-foreground"
          style={{ gridTemplateColumns: GRID_COLUMNS, minWidth: MIN_TABLE_WIDTH }}
        >
          <div className="px-3">WBS code &amp; work package</div>
          <div className="px-2">Type</div>
          <div className="px-2">Discipline</div>
          <div className="px-2">Tasks</div>
          <div className="px-2">Progress</div>
          <div className="px-2">Status</div>
          <div className="px-2">Planned finish</div>
          <div className="px-2">Details</div>
        </div>
        <Tree<WbsBuilderRow>
          ref={setTreeApi}
          data={data.tree}
          idAccessor="id"
          childrenAccessor={(row) => row.children}
          initialOpenState={initialOpen}
          onToggle={syncVisibleCount}
          onSelect={(selected) => {
            const row = selected[0]?.data;
            if (row) handleSelect(row);
            else onSelectedRowChange(null);
          }}
          rowHeight={ROW_HEIGHT}
          indent={0}
          padding={0}
          disableMultiSelection
          disableDrag
          disableDrop
          height={visibleCount * ROW_HEIGHT}
          width={treeWidth}
          rowClassName="outline-none"
        >
          {({ node }) => {
            const summary = rollups.get(node.data.node.id);
            return (
              <TreeRow
                node={node}
                selected={selectedRowId === node.data.id}
                code={codes.get(node.data.id) ?? node.data.node.wbs_code}
                activityCount={summary?.count ?? 0}
                progress={summary?.progress ?? node.data.node.progress_percent}
                finish={summary?.finish ?? null}
                onSelect={handleSelect}
                onOpenDetails={handleOpenDetails}
              />
            );
          }}
        </Tree>
      </div>
    </div>
  );
}
