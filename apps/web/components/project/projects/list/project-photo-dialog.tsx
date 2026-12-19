"use client";

import { useEffect, useRef, useState } from "react";
import { Crop, ImagePlus, Loader2, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { Project } from "@/lib/project/projects/project-types";
import {
  downloadPhoto,
  frameRect,
  makePhotoFirst,
  MAX_PHOTOS,
  maxZoom,
  removePhoto,
  renderPhoto,
  savePhoto,
  type Frame,
} from "@/lib/project/projects/project-photo";

const CENTRED: Frame = { zoom: 1, x: 0.5, y: 0.5 };

interface Draft {
  bitmap: ImageBitmap;
  url: string;
  /** The stored photo this one takes the place of; null adds a new one. */
  replace: string | null;
}

/** Lets the user choose which part of the photo the card shows, and previews it exactly. */
function PhotoFramer({ draft, busy, onSave, onCancel }: { draft: Draft; busy: boolean; onSave: (frame: Frame | null) => void; onCancel: () => void }) {
  const { bitmap, url } = draft;
  const [frame, setFrame] = useState(CENTRED);
  const [whole, setWhole] = useState(false);
  const rect = frameRect(bitmap.width, bitmap.height, frame);
  const zoomLimit = maxZoom(bitmap.width, bitmap.height);

  /** Moves the frame by a share of its own size. */
  function move(dx: number, dy: number) {
    setFrame((f) => {
      const r = frameRect(bitmap.width, bitmap.height, f);
      const next = frameRect(bitmap.width, bitmap.height, {
        ...f,
        x: (r.x + r.width * (0.5 + dx)) / bitmap.width,
        y: (r.y + r.height * (0.5 + dy)) / bitmap.height,
      });
      return { ...f, x: (next.x + next.width / 2) / bitmap.width, y: (next.y + next.height / 2) / bitmap.height };
    });
  }

  const arrows: Record<string, [number, number]> = { ArrowLeft: [-0.05, 0], ArrowRight: [0.05, 0], ArrowUp: [0, -0.05], ArrowDown: [0, 0.05] };

  return (
    <div className="space-y-4">
      <div className="inline-flex rounded-lg border border-border p-0.5" role="group" aria-label="How the photo fits">
        {[{ value: false, label: "Fill the space" }, { value: true, label: "Show whole photo" }].map((o) => (
          <button key={o.label} type="button" aria-pressed={whole === o.value} onClick={() => setWhole(o.value)}
            className={cn("rounded-md px-3 py-1.5 text-sm transition-colors", whole === o.value ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}>
            {o.label}
          </button>
        ))}
      </div>

      {/* eslint-disable @next/next/no-img-element -- a local preview of the chosen file */}
      {whole ? (
        <div className="relative aspect-video overflow-hidden rounded-lg border border-border bg-muted">
          <img src={url} alt="" className="absolute inset-0 h-full w-full scale-110 object-cover blur-lg brightness-[0.7]" />
          <img src={url} alt="Preview" className="absolute inset-0 h-full w-full object-contain" />
        </div>
      ) : (
        <div role="application" tabIndex={0} aria-label="Photo position. Drag, or use the arrow keys, to choose the part to show."
          className="relative aspect-video cursor-grab touch-none select-none overflow-hidden rounded-lg border border-border bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const size = e.currentTarget.getBoundingClientRect();
            move(-e.movementX / size.width, -e.movementY / size.height);
          }}
          onKeyDown={(e) => {
            const step = arrows[e.key];
            if (step) { e.preventDefault(); move(...step); }
          }}>
          <img src={url} alt="Preview" draggable={false} className="pointer-events-none absolute max-w-none"
            style={{
              width: `${(bitmap.width / rect.width) * 100}%`,
              height: `${(bitmap.height / rect.height) * 100}%`,
              left: `${(-rect.x / rect.width) * 100}%`,
              top: `${(-rect.y / rect.height) * 100}%`,
            }} />
        </div>
      )}
      {/* eslint-enable @next/next/no-img-element */}

      {whole ? (
        <p className="text-[13px] text-muted-foreground">Nothing is cut. The empty sides are filled with a soft copy of the photo.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-muted-foreground">
          <span>Drag the photo to choose what shows.</span>
          {zoomLimit > 1.01 && (
            <label className="ml-auto flex items-center gap-2">Zoom
              <input type="range" min={1} max={zoomLimit} step={0.01} value={frame.zoom} className="w-40 accent-primary"
                onChange={(e) => setFrame((f) => ({ ...f, zoom: Number(e.target.value) }))} />
            </label>
          )}
        </div>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={busy} onClick={onCancel}>Cancel</Button>
        <Button disabled={busy} onClick={() => onSave(whole ? null : frame)}>
          {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Save photo
        </Button>
      </div>
    </div>
  );
}

/** The photos of one project: add (up to five), frame, choose the first, remove. Every change is saved at once. */
export function ProjectPhotoDialog({ project, urls, onSaved, onClose }: {
  project: Project;
  urls: Record<string, string>;
  onSaved: (project: Project) => Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const paths = project.cover_photo_paths;

  useEffect(() => () => {
    if (!draft) return;
    URL.revokeObjectURL(draft.url);
    draft.bitmap.close();
  }, [draft]);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    try {
      await work();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The photo was not saved");
    }
    setBusy(false);
  }

  async function open(photo: Blob, replace: string | null) {
    const bitmap = await createImageBitmap(photo).catch(() => null);
    if (!bitmap) throw new Error("This file can't be read as a photo. Use a JPG, PNG or WebP image.");
    setDraft({ bitmap, url: URL.createObjectURL(photo), replace });
  }

  const save = (frame: Frame | null) => run(async () => {
    if (!draft) return;
    await onSaved(await savePhoto(project.id, await renderPhoto(draft.bitmap, frame), draft.replace));
    setDraft(null);
    toast.success("Photo saved");
  });

  const iconButton = "rounded-md bg-black/55 p-1.5 text-white transition-colors hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50";

  return (
    <Dialog open onOpenChange={(next) => { if (!next && !busy) onClose(); }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{draft ? "Fit the photo to the card" : "Project photos"}</DialogTitle>
          <DialogDescription>
            {draft ? "This is exactly how it will look on the card."
              : `${project.project_name} · ${paths.length} of ${MAX_PHOTOS} photos. The card shows them one after another.`}
          </DialogDescription>
        </DialogHeader>

        {draft ? <PhotoFramer key={draft.url} draft={draft} busy={busy} onSave={save} onCancel={() => setDraft(null)} /> : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {paths.map((path, i) => (
                <div key={path} className="relative aspect-video overflow-hidden rounded-lg border border-border bg-muted">
                  {/* eslint-disable-next-line @next/next/no-img-element -- private image behind a temporary link */}
                  {urls[path] && <img src={urls[path]} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />}
                  {i === 0 && <span className="absolute left-1.5 top-1.5 rounded-md bg-black/55 px-1.5 py-0.5 text-xs font-medium text-white">First</span>}
                  <div className="absolute bottom-1.5 right-1.5 flex gap-1">
                    {i > 0 && (
                      <button type="button" title="Show first" aria-label={`Show photo ${i + 1} first`} disabled={busy} className={iconButton}
                        onClick={() => void run(async () => onSaved(await makePhotoFirst(project.id, path)))}><Star className="h-3.5 w-3.5" /></button>
                    )}
                    <button type="button" title="Adjust" aria-label={`Adjust photo ${i + 1}`} disabled={busy} className={iconButton}
                      onClick={() => void run(async () => open(await downloadPhoto(path), path))}><Crop className="h-3.5 w-3.5" /></button>
                    <button type="button" title="Remove" aria-label={`Remove photo ${i + 1}`} disabled={busy} className={iconButton}
                      onClick={() => void run(async () => onSaved(await removePhoto(project.id, path)))}><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              ))}
              {paths.length < MAX_PHOTOS && (
                <button type="button" disabled={busy} onClick={() => picker.current?.click()}
                  className="flex aspect-video flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-line-strong text-sm text-muted-foreground transition-colors hover:border-primary hover:text-foreground disabled:opacity-50">
                  {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />} Add photo
                </button>
              )}
            </div>
            <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-label="Choose a photo"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void run(() => open(file, null));
              }} />
            <p className="text-[13px] text-muted-foreground">Any JPG, PNG or WebP photo. Its size is converted to fit the card for you.</p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
