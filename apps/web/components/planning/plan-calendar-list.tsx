"use client";

import { useCallback, useEffect, useState } from "react";
import { insertPlanCalendarReturning, listPlanCalendarsByProjectId } from "@/lib/planning/planning-queries";
import type { CalendarEdit } from "@/lib/planning/calendar-change";
import { PlanCalendarImpactDialog } from "./plan-calendar-impact-dialog";
import { Plus, Loader2, Pencil, Trash2, Search, CalendarDays, Clock3 } from "lucide-react";
import { useProject } from "@/components/dashboard/project-context";
import { PlanCalendarExceptions } from "./plan-calendar-exceptions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

const DAYS = ["monday","tuesday","wednesday","thursday","friday","saturday","sunday"];

export function PlanCalendarList() {
  const { selectedProjectId } = useProject();
  const [rows, setRows] = useState<any[]>([]);
  const [selectedCalId, setSelectedCalId] = useState("");
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [dayFlags, setDayFlags] = useState<Record<string, boolean>>({
    monday: true, tuesday: true, wednesday: true, thursday: true, friday: true,
    saturday: false, sunday: false,
  });
  const [isDefault, setIsDefault] = useState(false);
  const [hoursPerDay, setHoursPerDay] = useState("8");
  // doc 35 I2: changes to an existing calendar are previewed, then saved with a recalculation
  const [pending, setPending] = useState<CalendarEdit | null>(null);

  const load = useCallback(async () => {
    if (!selectedProjectId) { setRows([]); setSelectedCalId(""); setLoading(false); return; }
    setLoading(true);
    const { data, error } = await listPlanCalendarsByProjectId(selectedProjectId, "*");
    if (error) {
      toast.error(error.message);
      setRows([]);
      setSelectedCalId("");
    }
    else {
      const nextRows = data || [];
      setRows(nextRows);
      setSelectedCalId((current) =>
        nextRows.some((row) => row.id === current)
          ? current
          : nextRows.find((row) => row.is_default)?.id ?? nextRows[0]?.id ?? "",
      );
    }
    setLoading(false);
  }, [selectedProjectId]);

  useEffect(() => { void load(); }, [load]);

  function resetForm() {
    setName(""); setDesc(""); setIsDefault(false); setHoursPerDay("8");
    setDayFlags({ monday: true, tuesday: true, wednesday: true, thursday: true, friday: true, saturday: false, sunday: false });
    setEditing(null);
  }

  function openEdit(row: any) {
    setName(row.name); setDesc(row.description || ""); setIsDefault(row.is_default);
    setHoursPerDay(String(row.hours_per_day ?? 8));
    const flags: Record<string, boolean> = {};
    for (const d of DAYS) flags[d] = row[d] ?? false;
    setDayFlags(flags);
    setEditing(row); setShowForm(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const hours = Number(hoursPerDay);
    if (!Number.isFinite(hours) || hours <= 0 || hours > 24) {
      toast.error("Hours per day must be more than 0 and at most 24");
      return;
    }
    const payload: Record<string, any> = { name, description: desc || null, is_default: isDefault, hours_per_day: hours };
    for (const d of DAYS) payload[d] = dayFlags[d];
    if (editing) {
      setPending({ kind: "update", calendarId: editing.id, patch: payload });
      return;
    }
    setSaving(true);
    const { data, error } = await insertPlanCalendarReturning({ ...payload, project_id: selectedProjectId });
    if (error || !data) { toast.error(error?.message ?? "Could not create calendar"); setSaving(false); return; }
    toast.success("Calendar created");
    setSelectedCalId((data as { id: string }).id);
    setShowForm(false); resetForm(); void load(); setSaving(false);
  }

  function handleDelete(id: string) {
    setPending({ kind: "delete", calendarId: id });
  }

  const filtered = rows.filter(r => !search || r.name.toLowerCase().includes(search.toLowerCase()));
  const selected = rows.find((row) => row.id === selectedCalId) ?? null;

  if (loading) return <div className="flex h-40 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(260px,0.8fr)_minmax(0,2fr)]">
      {selectedProjectId && (
        <PlanCalendarImpactDialog
          projectId={selectedProjectId}
          edit={pending}
          onClose={() => setPending(null)}
          onSaved={() => { setPending(null); setShowForm(false); resetForm(); void load(); }}
        />
      )}
      <section className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <CalendarDays className="h-4 w-4 text-primary" />
          <div>
            <h2 className="text-sm font-semibold">Work calendars</h2>
            <p className="text-xs text-muted-foreground">{rows.length} calendar{rows.length === 1 ? "" : "s"}</p>
          </div>
        </div>
      </div>
      <div className="border-b border-border p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Search calendars" value={search} onChange={e => setSearch(e.target.value)} className="h-8 pl-8 text-xs" />
        </div>
        <Button size="sm" variant="outline" className="mt-2 h-8 w-full" onClick={() => { resetForm(); setShowForm(true); }}>
          <Plus className="mr-1 h-4 w-4" />New calendar
        </Button>
      </div>
      <div className="max-h-[min(60vh,680px)] space-y-1 overflow-y-auto p-2">
        {filtered.map((row) => (
          <div key={row.id} className={`group flex items-start gap-1 rounded-lg border p-2 ${row.id === selectedCalId ? "border-primary/40 bg-primary/5" : "border-transparent hover:bg-muted/50"}`}>
            <button type="button" onClick={() => { setSelectedCalId(row.id); setShowForm(false); resetForm(); }} className="min-w-0 flex-1 text-left">
              <span className="flex items-center gap-1.5">
                <span className="truncate text-sm font-medium">{row.name}</span>
                {row.is_default && <Badge variant="secondary" className="shrink-0 text-[10px]">Default</Badge>}
              </span>
              <span className="mt-1 flex flex-wrap gap-1">
                {DAYS.map((day) => row[day] ? <Badge key={day} variant="outline" className="px-1 text-[9px]">{day.slice(0, 3)}</Badge> : null)}
                <span className="ml-1 inline-flex items-center gap-1 text-[10px] text-muted-foreground"><Clock3 className="h-3 w-3" />{row.hours_per_day ?? 8}h/day</span>
              </span>
            </button>
            <Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0 opacity-70 hover:opacity-100" aria-label={`Edit ${row.name}`} onClick={() => { setSelectedCalId(row.id); openEdit(row); }}>
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive" aria-label={`Delete ${row.name}`} onClick={() => handleDelete(row.id)}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ))}
        {!filtered.length && <p className="px-2 py-6 text-center text-xs text-muted-foreground">{search ? "No calendars match your search." : "No work calendars yet."}</p>}
      </div>
      </section>

      <section className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
        {showForm ? (
          <>
            <div className="border-b border-border px-4 py-3">
              <h2 className="text-sm font-semibold">{editing ? "Edit work calendar" : "New work calendar"}</h2>
              <p className="text-xs text-muted-foreground">Define the workweek and hours used by the schedule.</p>
            </div>
            <Card className="m-3 border-0 shadow-none"><CardContent className="p-1">
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5"><Label>Name *</Label><Input value={name} onChange={e => setName(e.target.value)} required /></div>
              <div className="space-y-1.5"><Label>Description</Label><Input value={desc} onChange={e => setDesc(e.target.value)} /></div>
              <div className="col-span-2">
                <Label>Working days</Label>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {DAYS.map(d => (
                    <label key={d} className="flex cursor-pointer items-center gap-1.5 text-sm">
                      <input type="checkbox" checked={dayFlags[d]} onChange={e => setDayFlags(prev => ({ ...prev, [d]: e.target.checked }))} />
                      {d.charAt(0).toUpperCase() + d.slice(1)}
                    </label>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Hours per day *</Label>
                <Input
                  type="number" min="0.5" max="24" step="0.5"
                  value={hoursPerDay} onChange={e => setHoursPerDay(e.target.value)} required
                />
                <p className="text-[11px] text-muted-foreground">Productive hours in a working day. Used to turn man-hours into crew-days.</p>
              </div>
              <div className="flex items-center">
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input type="checkbox" checked={isDefault} onChange={e => setIsDefault(e.target.checked)} />
                  Default calendar
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => { setShowForm(false); resetForm(); }}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving ? "Saving..." : editing ? "Preview and save" : "Create"}</Button>
            </div>
          </form>
        </CardContent></Card>
          </>
        ) : selected ? (
          <>
            <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-sm font-semibold">{selected.name}</h2>
                  {selected.is_default && <Badge variant="secondary">Project default</Badge>}
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">{selected.description || "Work calendar settings and date exceptions."}</p>
              </div>
              <Button size="sm" variant="outline" className="h-8 shrink-0" onClick={() => openEdit(selected)}><Pencil className="mr-1 h-3.5 w-3.5" />Edit</Button>
            </div>
            <div className="grid gap-3 border-b border-border p-4 sm:grid-cols-[1fr_auto]">
              <div>
                <p className="mb-2 text-xs font-medium text-muted-foreground">WORKING DAYS</p>
                <div className="flex flex-wrap gap-1.5">
                  {DAYS.map((day) => (
                    <span key={day} className={`rounded-md border px-2 py-1 text-xs ${selected[day] ? "border-primary/30 bg-primary/5 font-medium text-primary" : "border-border bg-muted/30 text-muted-foreground/60"}`}>
                      {day.slice(0, 3)}
                    </span>
                  ))}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/20 px-4 py-2">
                <p className="text-xs text-muted-foreground">Hours per day</p>
                <p className="mt-0.5 text-lg font-semibold tabular-nums">{selected.hours_per_day ?? 8}<span className="ml-1 text-xs font-normal text-muted-foreground">hrs</span></p>
              </div>
            </div>
            <PlanCalendarExceptions key={selected.id} calendarId={selected.id} calendarName={selected.name} />
          </>
        ) : (
          <div className="flex min-h-64 flex-col items-center justify-center px-6 text-center">
            <CalendarDays className="mb-3 h-8 w-8 text-muted-foreground/40" />
            <p className="text-sm font-medium">{rows.length ? "Select a work calendar" : "No work calendar selected"}</p>
            <p className="mt-1 max-w-sm text-xs text-muted-foreground">{rows.length ? "Choose a calendar from the list to view its workweek and exceptions." : "Create a calendar to define working days and schedule exceptions."}</p>
          </div>
        )}
      </section>
    </div>
  );
}
