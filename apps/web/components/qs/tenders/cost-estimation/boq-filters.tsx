"use client";

import { ListFilter, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export interface FilterDef {
  key: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}

const optionLabel = (f: FilterDef) => f.options.find((o) => o.value === f.value)?.label ?? f.value;

/** One Filter button: every filter in one panel, so the toolbar stays a single row. */
export function BoqFilterButton({ filters, onClear }: { filters: FilterDef[]; onClear: () => void }) {
  const active = filters.filter((f) => f.value).length;
  return (
    <Popover>
      <PopoverTrigger render={<Button size="sm" variant="outline" aria-label="Filter lines" />}>
        <ListFilter className="mr-1 h-3.5 w-3.5" /> Filter
        {active > 0 && <span className="ml-1 rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">{active}</span>}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-3">
        <div className="space-y-2.5">
          {filters.map((f) => (
            <label key={f.key} className="grid grid-cols-[7.5rem_1fr] items-center gap-2 text-xs">
              <span className="font-medium text-muted-foreground">{f.label}</span>
              <select
                value={f.value}
                onChange={(e) => f.onChange(e.target.value)}
                className="w-full min-w-0 rounded-md border border-border bg-background px-2 py-1.5 text-xs outline-hidden focus:border-primary"
              >
                <option value="">Any</option>
                {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
          ))}
        </div>
        {active > 0 && (
          <div className="mt-3 flex justify-end border-t border-border pt-2">
            <Button size="sm" variant="ghost" onClick={onClear}>Clear all</Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** The filters in use, as chips under the toolbar; nothing shows when no filter is set. */
export function BoqFilterChips({ filters, onClear }: { filters: FilterDef[]; onClear: () => void }) {
  const active = filters.filter((f) => f.value);
  if (active.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5" aria-label="Filters in use">
      {active.map((f) => (
        <span key={f.key} className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 py-0.5 pl-2.5 pr-1 text-xs">
          <span className="text-muted-foreground">{f.label}:</span>
          <span className="max-w-[14rem] truncate font-medium">{optionLabel(f)}</span>
          <button
            type="button"
            onClick={() => f.onChange("")}
            aria-label={`Remove filter ${f.label}`}
            className="rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
      {active.length > 1 && (
        <button type="button" onClick={onClear} className="ml-1 text-xs text-muted-foreground underline hover:text-foreground">
          Clear all
        </button>
      )}
    </div>
  );
}
