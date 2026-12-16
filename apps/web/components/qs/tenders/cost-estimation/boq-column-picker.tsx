"use client";

import { useState } from "react";
import { GripVertical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BOQ_COLUMNS, type BoqColumnId } from "./boq-columns";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Every column, in display order. */
  order: BoqColumnId[];
  visible: Set<BoqColumnId>;
  onToggle: (id: BoqColumnId) => void;
  onReorder: (order: BoqColumnId[]) => void;
}

/** Tick the columns to show; drag to change their order. Description always shows. */
export function BoqColumnPicker({ open, onOpenChange, order, visible, onToggle, onReorder }: Props) {
  const [dragId, setDragId] = useState<BoqColumnId | null>(null);

  function dragOver(e: React.DragEvent, target: BoqColumnId) {
    e.preventDefault();
    if (!dragId || dragId === target) return;
    const next = order.filter((id) => id !== dragId);
    next.splice(next.indexOf(target), 0, dragId);
    onReorder(next);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Choose columns</DialogTitle>
          <DialogDescription>Tick to show, drag to reorder.</DialogDescription>
        </DialogHeader>
        <div className="max-h-[60vh] space-y-0.5 overflow-y-auto">
          {order.map((id) => {
            const col = BOQ_COLUMNS.find((c) => c.id === id);
            if (!col) return null;
            const fixed = id === "description";
            return (
              <div
                key={id}
                draggable
                onDragStart={(e) => { setDragId(id); e.dataTransfer.effectAllowed = "move"; }}
                onDragOver={(e) => dragOver(e, id)}
                onDragEnd={() => setDragId(null)}
                className={`flex cursor-grab items-center gap-2 rounded px-2 py-1.5 text-sm select-none active:cursor-grabbing ${dragId === id ? "bg-primary/10 opacity-50" : "hover:bg-muted/50"}`}
              >
                <GripVertical className="h-3.5 w-3.5 text-muted-foreground" />
                <input
                  type="checkbox"
                  id={`col-${id}`}
                  checked={visible.has(id)}
                  disabled={fixed}
                  onChange={() => onToggle(id)}
                  className="h-3.5 w-3.5"
                />
                <label htmlFor={`col-${id}`} className="flex-1 cursor-pointer">{col.label}</label>
                {fixed && <span className="text-[11px] text-muted-foreground">always shown</span>}
              </div>
            );
          })}
        </div>
        <DialogFooter>
          <Button size="sm" onClick={() => onOpenChange(false)}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
