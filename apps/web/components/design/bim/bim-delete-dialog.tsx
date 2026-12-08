"use client";

import { useState } from "react";
import { Loader2, AlertTriangle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { BimModel } from "@/lib/design/bim/bim-types";

export function BimDeleteDialog({
  open,
  onOpenChange,
  model,
  onComplete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  model: BimModel;
  onComplete: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDelete = async () => {
    setDeleting(true);
    setError(null);

    try {
      const res = await fetch(`/api/bim/models/${model.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to delete model");
      onComplete();
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete model");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-status-blocked-fg">
            <AlertTriangle className="h-5 w-5" />
            Delete model
          </DialogTitle>
          <DialogDescription>
            This action cannot be undone.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          {error && (
            <div className="rounded-md bg-status-blocked-bg border border-status-blocked-line px-3 py-2 text-sm text-status-blocked-fg">
              {error}
            </div>
          )}

          <div className="rounded-lg border border-status-blocked-line bg-status-blocked-bg p-4">
            <p className="text-sm text-status-blocked-fg">
              You are about to permanently delete:
            </p>
            <p className="mt-1 font-medium text-status-blocked-fg">
              {model.model_name} ({model.revision})
            </p>
            <ul className="mt-2 space-y-1 text-sm text-status-blocked-fg">
              <li>- IFC model file and all revisions will be removed</li>
              <li>- {model.element_count.toLocaleString()} element records will be lost</li>
              <li>- All saved viewpoints will be deleted</li>
              <li>- All WBS element mappings will be removed</li>
            </ul>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
            {deleting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Deleting...
              </>
            ) : (
              <>
                <Trash2 className="mr-2 h-4 w-4" />
                Delete permanently
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
