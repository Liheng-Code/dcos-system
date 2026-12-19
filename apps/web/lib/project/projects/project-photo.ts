import { createClient } from "@/lib/supabase/client";
import { getProjectPhotoPaths, updateProjectByIdReturning } from "./projects-queries";
import type { Project } from "./project-types";

// The optional photos of a project (projects.cover_photo_paths, private bucket project-photos). Every photo is framed
// to the card's 16:9 picture area before it is uploaded, so the card never cuts it, and converted to one size:
// large photos are shrunk and small ones enlarged, so any photo can be used.

const BUCKET = "project-photos";
const URL_TTL_SECONDS = 60 * 60;
export const MAX_PHOTOS = 5;
const RATIO = 16 / 9;
const OUT_WIDTH = 1200;
/** Narrowest part of a photo that still looks sharp on a card. */
const SHARP_WIDTH = 640;

export interface Frame {
  /** 1 = as much of the photo as the frame can hold. */
  zoom: number;
  /** Centre of the frame on the photo, 0 to 1. */
  x: number;
  y: number;
}
export interface Rect { x: number; y: number; width: number; height: number }

/** The part of the photo the frame shows, in photo pixels, always 16:9 and inside the photo. */
export function frameRect(width: number, height: number, frame: Frame): Rect {
  const w = Math.min(width, height * RATIO) / frame.zoom;
  const h = w / RATIO;
  const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), max);
  return { x: clamp(frame.x * width - w / 2, width - w), y: clamp(frame.y * height - h / 2, height - h), width: w, height: h };
}

/** How far a photo can be zoomed before it gets blurry. */
export function maxZoom(width: number, height: number): number {
  return Math.min(3, Math.max(1, Math.min(width, height * RATIO) / SHARP_WIDTH));
}

/** The 16:9 JPEG to upload: the framed part, or (frame null) the whole photo over a blurred copy of itself. */
export async function renderPhoto(photo: ImageBitmap, frame: Frame | null): Promise<Blob> {
  const part = frameRect(photo.width, photo.height, frame ?? { zoom: 1, x: 0.5, y: 0.5 });
  const canvas = document.createElement("canvas");
  canvas.width = OUT_WIDTH;
  canvas.height = Math.round(canvas.width / RATIO);
  const { width, height } = canvas;
  const g = canvas.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  // JPEG has no transparency; without this a clear PNG background turns black.
  g.fillStyle = "white";
  g.fillRect(0, 0, width, height);
  if (frame) {
    g.drawImage(photo, part.x, part.y, part.width, part.height, 0, 0, width, height);
  } else {
    g.filter = "blur(24px) brightness(0.7)";
    g.drawImage(photo, part.x, part.y, part.width, part.height, -48, -27, width + 96, height + 54);
    g.filter = "none";
    const scale = Math.min(width / photo.width, height / photo.height);
    const w = photo.width * scale, h = photo.height * scale;
    g.drawImage(photo, (width - w) / 2, (height - h) / 2, w, h);
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
  if (!blob) throw new Error("The photo could not be prepared for upload.");
  return blob;
}

/** A stored photo's file, to frame it again. */
export async function downloadPhoto(path: string): Promise<Blob> {
  const { data, error } = await createClient().storage.from(BUCKET).download(path);
  if (error) throw new Error(error.message);
  return data;
}

// Starts from the stored list, not the page's copy, so photos a colleague added meanwhile are kept.
async function changePaths(projectId: string, change: (paths: string[]) => string[]): Promise<Project> {
  const current = await getProjectPhotoPaths(projectId);
  if (current.error) throw new Error(current.error.message);
  const before: string[] = current.data.cover_photo_paths;
  const after = change(before);
  if (after.length > MAX_PHOTOS) throw new Error(`A project can have up to ${MAX_PHOTOS} photos.`);
  const { data, error } = await updateProjectByIdReturning({ cover_photo_paths: after, updated_at: new Date().toISOString() }, projectId);
  if (error) throw new Error(error.message);
  const dropped = before.filter((p) => !after.includes(p));
  if (dropped.length) await createClient().storage.from(BUCKET).remove(dropped);
  return data as Project;
}

/** Adds a photo at the end, or puts it in the place of `replace`. */
export async function savePhoto(projectId: string, photo: Blob, replace: string | null): Promise<Project> {
  const bucket = createClient().storage.from(BUCKET);
  const path = `${projectId}/${crypto.randomUUID()}.jpg`;
  const { error } = await bucket.upload(path, photo, { contentType: "image/jpeg" });
  if (error) throw new Error(error.message);
  try {
    return await changePaths(projectId, (paths) =>
      replace && paths.includes(replace) ? paths.map((p) => (p === replace ? path : p)) : [...paths, path]);
  } catch (e) {
    await bucket.remove([path]);
    throw e;
  }
}

export const removePhoto = (projectId: string, path: string) => changePaths(projectId, (paths) => paths.filter((p) => p !== path));

export const makePhotoFirst = (projectId: string, path: string) =>
  changePaths(projectId, (paths) => (paths.includes(path) ? [path, ...paths.filter((p) => p !== path)] : paths));

/** Temporary links for the given photo paths, in one request. */
export async function projectPhotoUrls(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data } = await createClient().storage.from(BUCKET).createSignedUrls(paths, URL_TTL_SECONDS);
  return Object.fromEntries((data ?? []).flatMap((d) => (d.path && d.signedUrl ? [[d.path, d.signedUrl]] : [])));
}
