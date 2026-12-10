// Zoom and pan arithmetic for the HR organization chart canvas.

export const MIN_ZOOM = 0.15;
export const MAX_ZOOM = 1.5;

export interface View {
  zoom: number;
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export function clampZoom(zoom: number, min = MIN_ZOOM, max = MAX_ZOOM) {
  return Math.min(max, Math.max(min, zoom));
}

/** Zooms while the content under `point` (relative to the viewport) stays where it is. */
export function zoomAt(view: View, point: { x: number; y: number }, nextZoom: number): View {
  const zoom = clampZoom(nextZoom);
  const ratio = zoom / view.zoom;
  return { zoom, x: point.x - (point.x - view.x) * ratio, y: point.y - (point.y - view.y) * ratio };
}

/** Centres the content horizontally at the top, as large as fits between `minZoom` and 100%. */
export function fitView(viewport: Size, content: Size, minZoom = MIN_ZOOM, padding = 16): View {
  if (content.width <= 0 || content.height <= 0) return { zoom: 1, x: padding, y: padding };
  const fit = Math.min((viewport.width - padding * 2) / content.width, (viewport.height - padding * 2) / content.height);
  const zoom = clampZoom(fit, minZoom, 1);
  return { zoom, x: (viewport.width - content.width * zoom) / 2, y: padding };
}

/** Landscape sheet sizes in CSS pixels (96 per inch), for the printed chart. */
export const PRINT_PAPERS = {
  A3: { width: 1587, height: 1122 },
  A4: { width: 1122, height: 793 },
} as const;

export type PrintPaper = keyof typeof PRINT_PAPERS;

/** Shrinks the chart until all of it fits the printable area; never enlarges it. */
export function printScale(area: Size, content: Size) {
  if (content.width <= 0 || content.height <= 0) return 1;
  return Math.min(1, area.width / content.width, area.height / content.height);
}

const FORMER_STATUSES = new Set(["inactive", "disabled", "resigned", "terminated", "retired", "deceased", "archived"]);

export function isFormerStaff(status: string | null) {
  return FORMER_STATUSES.has(status ?? "");
}

/** Current staff, plus anyone who has left but still sits in one of their reporting lines. */
export function withoutFormerStaff<T extends { id: string; report_to: string | null; status: string | null }>(people: T[]): T[] {
  const byId = new Map(people.map((person) => [person.id, person]));
  const keep = new Set<string>();
  for (const person of people) {
    if (isFormerStaff(person.status)) continue;
    let cursor: T | undefined = person;
    while (cursor && !keep.has(cursor.id)) {
      keep.add(cursor.id);
      cursor = cursor.report_to ? byId.get(cursor.report_to) : undefined;
    }
  }
  return people.filter((person) => keep.has(person.id));
}
