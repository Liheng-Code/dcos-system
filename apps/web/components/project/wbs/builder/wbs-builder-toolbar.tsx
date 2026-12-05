"use client";

import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronsDownUp,
  ChevronsUpDown,
  BookmarkPlus,
  CalendarClock,
  FileSpreadsheet,
  History,
  LayoutTemplate,
  IndentDecrease,
  IndentIncrease,
  Layers,
  Ruler,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { WbsBuilderLayout } from "./wbs-builder-types";

interface WbsBuilderToolbarProps {
  nodeCount: number;
  selectedRowId: string | null;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onIndent: () => void;
  onOutdent: () => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
  onOpenVersions: () => void;
  /** Set when the selected row is a building: opens "Add levels from template". */
  onAddLevels?: () => void;
  /** Opens "Chainage sections" (road / pipeline routes split into sections). */
  onAddChainage?: () => void;
  onApplyWbsTemplate: () => void;
  onSaveWbsTemplate: () => void;
  /** Import WBS + activities from an Excel / CSV file. */
  onImportFile: () => void;
  /** Calculate activity dates from the project start (durations + links). */
  onSchedule: () => void;
  /** View menu (depth, activities, columns). */
  viewMenu?: React.ReactNode;
  layout: WbsBuilderLayout;
  onLayoutChange: (layout: WbsBuilderLayout) => void;
  structureReadOnly?: boolean;
}

export function WbsBuilderToolbar({
  nodeCount,
  selectedRowId,
  onMoveUp,
  onMoveDown,
  onIndent,
  onOutdent,
  onExpandAll,
  onCollapseAll,
  onOpenVersions,
  onAddLevels,
  onAddChainage,
  onApplyWbsTemplate,
  onSaveWbsTemplate,
  onImportFile,
  onSchedule,
  viewMenu,
  layout,
  onLayoutChange,
  structureReadOnly = false,
}: WbsBuilderToolbarProps) {
  const noSelection = !selectedRowId;
  const [expansionAction, setExpansionAction] = useState<"expand" | "collapse" | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-card px-2 py-1.5">
      <Button
        size="sm"
        variant="outline"
        className="h-7 gap-1 text-[11px]"
        onClick={onAddLevels}
        disabled={!onAddLevels || structureReadOnly}
        title={structureReadOnly ? "Create an amendment to change the WBS" : onAddLevels ? "Add levels from a level template" : "Add a Building / Area row first"}
      >
        <Layers className="h-3.5 w-3.5" /> Levels from template
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="h-7 gap-1 text-[11px]"
        onClick={onAddChainage}
        disabled={!onAddChainage || structureReadOnly}
        title={structureReadOnly ? "Create an amendment to change the WBS" : onAddChainage ? "Split a road / pipeline route into chainage sections" : "Add a route row first"}
      >
        <Ruler className="h-3.5 w-3.5" /> Chainage sections
      </Button>

      <span className="mx-1 h-4 w-px bg-border" />

      <Button
        size="sm"
        variant="outline"
        className="h-7 w-7 p-0"
        onClick={onMoveUp}
        disabled={noSelection || structureReadOnly}
        title="Move up (Alt+Up)"
        aria-label="Move row up"
      >
        <ArrowUp className="h-3.5 w-3.5" />
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="h-7 w-7 p-0"
        onClick={onMoveDown}
        disabled={noSelection || structureReadOnly}
        title="Move down (Alt+Down)"
        aria-label="Move row down"
      >
        <ArrowDown className="h-3.5 w-3.5" />
      </Button>

      <span className="mx-1 h-4 w-px bg-border" />

      <Button
        size="sm"
        variant="outline"
        className="h-7 gap-1 text-[11px]"
        onClick={onOutdent}
        disabled={noSelection || structureReadOnly}
        title="Outdent (Shift+Tab on the selected row)"
      >
        <IndentDecrease className="h-3.5 w-3.5" /> Outdent
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="h-7 gap-1 text-[11px]"
        onClick={onIndent}
        disabled={noSelection || structureReadOnly}
        title="Indent (Tab on the selected row)"
      >
        <IndentIncrease className="h-3.5 w-3.5" /> Indent
      </Button>

      <span className="mx-1 h-4 w-px bg-border" />

      <div
        role="group"
        aria-label="Tree expansion controls"
        className="flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50/70 p-1 dark:border-blue-900 dark:bg-blue-950/30"
      >
        <Button
          size="sm"
          variant="outline"
          aria-pressed={expansionAction === "expand"}
          className={`h-7 gap-1 px-2 text-[11px] ${
            expansionAction === "expand"
              ? "border-blue-600 bg-blue-600 text-white shadow-sm hover:bg-blue-700 dark:border-blue-500 dark:bg-blue-500 dark:hover:bg-blue-600"
              : "border-blue-300 bg-blue-100 text-blue-800 hover:bg-blue-200 dark:border-blue-800 dark:bg-blue-900/50 dark:text-blue-200 dark:hover:bg-blue-900"
          }`}
          onClick={() => {
            onExpandAll();
            setExpansionAction("expand");
          }}
          title="Expand all WBS levels"
        >
          <ChevronsUpDown className="h-3.5 w-3.5" />
          Expand all
        </Button>
        <Button
          size="sm"
          variant="outline"
          aria-pressed={expansionAction === "collapse"}
          className={`h-7 gap-1 px-2 text-[11px] ${
            expansionAction === "collapse"
              ? "border-slate-700 bg-slate-700 text-white shadow-sm hover:bg-slate-800 dark:border-slate-400 dark:bg-slate-600 dark:hover:bg-slate-700"
              : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          }`}
          onClick={() => {
            onCollapseAll();
            setExpansionAction("collapse");
          }}
          title="Collapse all WBS levels"
        >
          <ChevronsDownUp className="h-3.5 w-3.5" />
          Collapse all
        </Button>
      </div>

      <span className="mx-1 h-4 w-px bg-border" />

      <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px]" onClick={onOpenVersions} title="Save a snapshot of the WBS, or restore a saved one">
        <History className="h-3.5 w-3.5" /> Versions
      </Button>

      <span className="mx-1 h-4 w-px bg-border" />

      <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px]" onClick={onApplyWbsTemplate} disabled={structureReadOnly} title={structureReadOnly ? "Create an amendment to apply a template" : "Copy a company WBS template into this project"}>
        <LayoutTemplate className="h-3.5 w-3.5" /> Apply WBS template
      </Button>
      <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px]" onClick={onSaveWbsTemplate} title="Save this WBS as a company template">
        <BookmarkPlus className="h-3.5 w-3.5" /> Save as template
      </Button>
      <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px]" onClick={onImportFile} disabled={structureReadOnly} title={structureReadOnly ? "Create an amendment to import WBS structure" : "Import WBS and activities from an Excel or CSV file"}>
        <FileSpreadsheet className="h-3.5 w-3.5" /> Import Excel / CSV
      </Button>
      <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px]" onClick={onSchedule} title="Calculate start and finish dates from durations and links">
        <CalendarClock className="h-3.5 w-3.5" /> Schedule
      </Button>

      <div className="ml-auto flex items-center gap-2 text-[11px] text-muted-foreground">
        <div role="group" aria-label="WBS layout" className="inline-flex items-center rounded-md border border-border bg-muted/60 p-0.5">
          <button
            type="button"
            aria-pressed={layout === "builder"}
            onClick={() => onLayoutChange("builder")}
            className={`rounded px-2 py-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              layout === "builder" ? "bg-primary text-primary-foreground shadow-sm" : "hover:bg-background hover:text-foreground"
            }`}
          >
            Builder
          </button>
          <button
            type="button"
            aria-pressed={layout === "tree"}
            onClick={() => onLayoutChange("tree")}
            className={`rounded px-2 py-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              layout === "tree" ? "bg-primary text-primary-foreground shadow-sm" : "hover:bg-background hover:text-foreground"
            }`}
          >
            Tree
          </button>
        </div>
        {viewMenu}
        {nodeCount} node{nodeCount === 1 ? "" : "s"}
      </div>
    </div>
  );
}
