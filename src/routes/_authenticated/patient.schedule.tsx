import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarDays, ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/app/PageHeader";
import { SectionCard } from "@/components/app/SectionCard";
import { EmptyState } from "@/components/app/EmptyState";
import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { MedIcon } from "@/components/app/MedIcon";
import { DoseCard } from "@/components/patient/DoseCard";
import { ScheduleDialog } from "@/components/patient/ScheduleDialog";
import { ensurePatientData, invalidatePatient, usePatientData } from "@/components/patient/hooks";
import { useMe, useMyTz } from "@/hooks/use-me";
import { expandDoses, type DoseInstance, type Schedule } from "@/lib/doses";
import { WEEKDAYS } from "@/lib/constants";
import { addDaysYmd, dowOfYmd, formatTimeOfDay, formatYmd, PERIOD_LABEL, ymdInTz, ymdRange, type DayPeriod } from "@/lib/time";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

type View = "day" | "week" | "month";

export const Route = createFileRoute("/_authenticated/patient/schedule")({
  validateSearch: (s: Record<string, unknown>): { view?: View | undefined; date?: string | undefined } => {
    const out: { view?: View; date?: string } = {};
    if (s["view"] === "week" || s["view"] === "month" || s["view"] === "day") out.view = s["view"];
    if (typeof s["date"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s["date"])) out.date = s["date"];
    return out;
  },
  loader: ({ context }) => ensurePatientData(context.queryClient, context.me.id, 100),
  component: SchedulePage,
});

const STATUS_DOT: Record<string, string> = {
  taken: "bg-success",
  missed: "bg-destructive",
  snoozed: "bg-violet",
  due: "bg-warning",
  overdue: "bg-destructive/60",
  upcoming: "bg-primary/50",
};

function SchedulePage() {
  const me = useMe();
  const tz = useMyTz();
  const qc = useQueryClient();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const view: View = search.view ?? "day";
  const today = ymdInTz(new Date(), tz);
  const cursor = search.date ?? today;
  const { medications, schedules, logs } = usePatientData(me.id, 100);
  const [dialog, setDialog] = useState<{ open: boolean; schedule: Schedule | null }>({ open: false, schedule: null });

  const range = useMemo(() => {
    if (view === "day") return { from: cursor, to: cursor };
    if (view === "week") {
      const start = addDaysYmd(cursor, -dowOfYmd(cursor));
      return { from: start, to: addDaysYmd(start, 6) };
    }
    const first = `${cursor.slice(0, 7)}-01`;
    const start = addDaysYmd(first, -dowOfYmd(first));
    return { from: start, to: addDaysYmd(start, 41) };
  }, [view, cursor]);

  const doses = useMemo(
    () => expandDoses({ medications, schedules, logs, fromYmd: range.from, toYmd: range.to, tz }),
    [medications, schedules, logs, range, tz],
  );
  const byDay = useMemo(() => {
    const m = new Map<string, DoseInstance[]>();
    for (const d of doses) m.set(d.ymd, [...(m.get(d.ymd) ?? []), d]);
    return m;
  }, [doses]);

  function shift(n: number) {
    let next = cursor;
    if (view === "day") next = addDaysYmd(cursor, n);
    else if (view === "week") next = addDaysYmd(cursor, 7 * n);
    else {
      const [y, m] = cursor.split("-").map(Number);
      const d = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1 + n, 1));
      next = d.toISOString().slice(0, 10);
    }
    void navigate({ search: (prev) => ({ ...prev, date: next }) });
  }

  async function deleteSchedule(s: Schedule) {
    const { error } = await supabase.from("medication_schedules").delete().eq("id", s.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Schedule removed. Past dose records are kept.");
    await invalidatePatient(qc, me.id);
  }

  const title =
    view === "day"
      ? formatYmd(cursor, { weekday: "long", month: "long", day: "numeric" })
      : view === "week"
        ? `${formatYmd(range.from)} – ${formatYmd(range.to, { month: "short", day: "numeric", year: "numeric" })}`
        : formatYmd(`${cursor.slice(0, 7)}-01`, { month: "long", year: "numeric" });

  const medById = new Map(medications.map((m) => [m.id, m]));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Medication Schedule"
        description="See every dose by day, week or month, and manage repeat times."
        actions={
          <Button onClick={() => setDialog({ open: true, schedule: null })} disabled={medications.length === 0}>
            <Plus className="size-4" /> Add schedule
          </Button>
        }
      />

      <div className="grid gap-3 rounded-xl border bg-card p-3 shadow-card sm:flex sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={() => shift(-1)} aria-label="Previous">
            <ChevronLeft className="size-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => void navigate({ search: (prev) => ({ ...prev, date: undefined }) })}>
            Today
          </Button>
          <Button variant="outline" size="icon" onClick={() => shift(1)} aria-label="Next">
            <ChevronRight className="size-4" />
          </Button>
          <p className="ml-2 truncate font-semibold">{title}</p>
        </div>
        <Tabs value={view} onValueChange={(v) => void navigate({ search: (prev) => ({ ...prev, view: v as View }) })}>
          <TabsList>
            <TabsTrigger value="day">Daily</TabsTrigger>
            <TabsTrigger value="week">Weekly</TabsTrigger>
            <TabsTrigger value="month">Monthly</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {view === "day" && <DayView doses={byDay.get(cursor) ?? []} patientId={me.id} tz={tz} />}

      {view === "week" && (
        <div className="grid gap-3 md:grid-cols-7">
          {ymdRange(range.from, range.to).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => void navigate({ search: { view: "day", date: d } })}
              className={cn("min-h-40 rounded-xl border bg-card p-3 text-left shadow-card transition-colors hover:border-primary/40", d === today && "border-primary ring-2 ring-primary/15")}
            >
              <p className="text-xs font-semibold uppercase text-muted-foreground">{formatYmd(d, { weekday: "short" })}</p>
              <p className="font-display text-lg font-bold">{formatYmd(d, { day: "numeric" })}</p>
              <ul className="mt-2 space-y-1">
                {(byDay.get(d) ?? []).map((x) => (
                  <li key={x.key} className="flex items-center gap-1.5 text-xs">
                    <span className={cn("size-2 shrink-0 rounded-full", STATUS_DOT[x.status])} />
                    <span className="truncate">
                      {formatTimeOfDay(x.timeOfDay).replace(":00", "")} {x.medication.name}
                    </span>
                  </li>
                ))}
                {(byDay.get(d) ?? []).length === 0 && <li className="text-xs text-muted-foreground">No doses</li>}
              </ul>
            </button>
          ))}
        </div>
      )}

      {view === "month" && (
        <div className="rounded-xl border bg-card p-3 shadow-card">
          <div className="grid grid-cols-7 gap-1 pb-2 text-center text-xs font-semibold text-muted-foreground">
            {WEEKDAYS.map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {ymdRange(range.from, range.to).map((d) => {
              const items = byDay.get(d) ?? [];
              const taken = items.filter((x) => x.status === "taken").length;
              const missed = items.filter((x) => x.status === "missed").length;
              const inMonth = d.slice(0, 7) === cursor.slice(0, 7);
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => void navigate({ search: { view: "day", date: d } })}
                  className={cn(
                    "flex aspect-square flex-col rounded-lg border p-1.5 text-left transition-colors hover:border-primary/40 sm:aspect-[4/3]",
                    !inMonth && "opacity-40",
                    d === today && "border-primary bg-primary-soft/40",
                  )}
                  aria-label={`${formatYmd(d, { month: "long", day: "numeric" })}: ${items.length} doses`}
                >
                  <span className="text-xs font-semibold">{Number(d.slice(8))}</span>
                  {items.length > 0 && (
                    <span className="mt-auto hidden flex-wrap gap-0.5 sm:flex">
                      {items.slice(0, 8).map((x) => (
                        <span key={x.key} className={cn("size-1.5 rounded-full", STATUS_DOT[x.status])} />
                      ))}
                    </span>
                  )}
                  {items.length > 0 && (
                    <span className="mt-auto text-[10px] text-muted-foreground sm:mt-1">
                      {taken + missed > 0 ? `${taken}/${taken + missed}` : `${items.length} doses`}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
            {[
              ["taken", "Taken"],
              ["missed", "Missed"],
              ["snoozed", "Snoozed"],
              ["upcoming", "Upcoming"],
            ].map(([k, l]) => (
              <span key={k} className="flex items-center gap-1.5">
                <span className={cn("size-2 rounded-full", STATUS_DOT[k ?? ""])} /> {l}
              </span>
            ))}
          </div>
        </div>
      )}

      <SectionCard title="Repeat schedules" description="Each row is a dose time. Changing a time keeps your past records.">
        {schedules.length === 0 ? (
          <EmptyState icon={CalendarDays} title="No schedules yet" description="Add a medicine or a schedule to start getting reminders." />
        ) : (
          <ul className="divide-y">
            {schedules.map((s) => {
              const m = medById.get(s.medication_id);
              if (!m) return null;
              return (
                <li key={s.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-3">
                  <MedIcon category={m.category} className="size-9" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">
                      {m.name} <span className="font-normal text-muted-foreground">· {m.dosage}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatTimeOfDay(s.time_of_day)} · {s.days_of_week.length === 7 ? "Every day" : s.days_of_week.map((d) => WEEKDAYS[d]).join(", ")}
                      {!m.is_active && " · paused"}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon" aria-label="Edit schedule" onClick={() => setDialog({ open: true, schedule: s })}>
                      <Pencil className="size-4" />
                    </Button>
                    <ConfirmDialog
                      trigger={
                        <Button variant="ghost" size="icon" aria-label="Delete schedule">
                          <Trash2 className="size-4" />
                        </Button>
                      }
                      title="Remove this dose time?"
                      description={`${m.name} at ${formatTimeOfDay(s.time_of_day)} will no longer be scheduled. Past dose records are kept.`}
                      confirmLabel="Remove"
                      destructive
                      onConfirm={() => void deleteSchedule(s)}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>

      <ScheduleDialog open={dialog.open} onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))} patientId={me.id} medications={medications} schedule={dialog.schedule} />
    </div>
  );
}

function DayView({ doses, patientId, tz }: { doses: DoseInstance[]; patientId: string; tz: string }) {
  const periods: DayPeriod[] = ["morning", "afternoon", "evening", "night"];
  if (doses.length === 0) return <EmptyState icon={CalendarDays} title="No doses on this day" />;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {periods.map((p) => {
        const items = doses.filter((d) => d.period === p);
        return (
          <SectionCard key={p} title={PERIOD_LABEL[p]} description={`${items.length} dose${items.length === 1 ? "" : "s"}`}>
            {items.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing scheduled.</p>
            ) : (
              <div className="space-y-3">
                {items.map((d) => (
                  <DoseCard key={d.key} dose={d} patientId={patientId} tz={tz} />
                ))}
              </div>
            )}
          </SectionCard>
        );
      })}
    </div>
  );
}
