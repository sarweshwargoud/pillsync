import { useMemo } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Activity, AlertTriangle, ArrowRight, CalendarCheck, CheckCircle2, Clock, PackageOpen, Pill, Plus, TrendingUp, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatLink } from "@/components/app/StatCard";
import { SectionCard } from "@/components/app/SectionCard";
import { EmptyState } from "@/components/app/EmptyState";
import { MedIcon } from "@/components/app/MedIcon";
import { TakenMissedChart } from "@/components/app/charts";
import { DoseCard } from "@/components/patient/DoseCard";
import { ensurePatientData, useDoses } from "@/components/patient/hooks";
import { computeRefills, REFILL_STATUS } from "@/lib/med-refills";
import { useMe, useMyTz } from "@/hooks/use-me";
import { dailyAdherence, summarizeAdherence } from "@/lib/adherence";
import { addDaysYmd, formatClock, formatYmd, greetingFor, PERIOD_LABEL, timeAgo, ymdInTz, ymdRange, type DayPeriod } from "@/lib/time";

export const Route = createFileRoute("/_authenticated/patient/dashboard")({
  loader: ({ context }) => ensurePatientData(context.queryClient, context.me.id),
  component: PatientDashboard,
});

const PERIODS: DayPeriod[] = ["morning", "afternoon", "evening", "night"];

function PatientDashboard() {
  const me = useMe();
  const tz = useMyTz();
  const { doses, medications, schedules, logs, today } = useDoses(me.id, tz, 0, 1);
  const todayDoses = doses.filter((d) => d.ymd === today);
  const firstName = (me.profile?.full_name || "there").split(" ")[0];

  const stats = useMemo(() => {
    const active = medications.filter((m) => m.is_active).length;
    const taken = todayDoses.filter((d) => d.status === "taken").length;
    const missed = todayDoses.filter((d) => d.status === "missed").length;
    const weekStart = new Date(Date.now() - 7 * 86_400_000).getTime();
    const week = summarizeAdherence(logs.filter((l) => new Date(l.scheduled_for).getTime() >= weekStart));
    return { active, taken, missed, week };
  }, [medications, todayDoses, logs]);

  const refills = useMemo(() => computeRefills(medications, schedules, logs, today), [medications, schedules, logs, today]);
  const low = refills.filter((r) => ["low", "critical", "out"].includes(r.prediction.status));
  const nextRefills = refills
    .filter((r) => r.prediction.refillDate)
    .sort((a, b) => (a.prediction.refillDate ?? "").localeCompare(b.prediction.refillDate ?? ""))
    .slice(0, 4);

  const chart = useMemo(() => {
    const days = ymdRange(addDaysYmd(today, -6), today);
    return dailyAdherence(logs, days, (iso) => ymdInTz(new Date(iso), tz)).map((d) => ({
      label: formatYmd(d.ymd, { weekday: "short" }),
      taken: d.taken,
      missed: d.missed,
      rate: d.rate,
    }));
  }, [logs, today, tz]);

  const upcoming = doses.filter((d) => d.status === "upcoming").slice(0, 5);
  const recent = logs.slice(0, 6);
  const medName = new Map(medications.map((m) => [m.id, m.name]));
  const remaining = todayDoses.filter((d) => d.status === "upcoming" || d.status === "due" || d.status === "snoozed").length;

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-2xl border bg-card p-6 shadow-card">
        <div className="absolute inset-y-0 right-0 w-1/2 bg-hero-glow" aria-hidden="true" />
        <div className="relative grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">{formatYmd(today, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight md:text-3xl">
              {greetingFor(new Date(), tz)}, {firstName}!
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
              {todayDoses.length === 0
                ? "No doses are scheduled for today."
                : remaining === 0
                  ? `All ${todayDoses.length} of today's doses are recorded. Nice work!`
                  : `You have ${remaining} dose${remaining === 1 ? "" : "s"} left today.`}{" "}
              {stats.week.rate !== null && `Your adherence over the last 7 days is ${stats.week.rate}%.`}{" "}
              {low.length > 0 && `${low.length} medicine${low.length === 1 ? " is" : "s are"} running low.`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link to="/patient/scan-prescription">Scan prescription</Link>
            </Button>
            <Button asChild>
              <Link to="/patient/medicines">
                <Plus className="size-4" /> Add medicine
              </Link>
            </Button>
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        <StatLink to="/patient/medicines" label="Active medicines" value={stats.active} icon={Pill} tone="primary" />
        <StatLink to="/patient/schedule" label="Today's scheduled doses" value={todayDoses.length} icon={CalendarCheck} tone="teal" />
        <StatLink to="/patient/history" label="Taken today" value={stats.taken} icon={CheckCircle2} tone="success" hint={todayDoses.length ? `of ${todayDoses.length} doses` : undefined} />
        <StatLink to="/patient/history" label="Missed today" value={stats.missed} icon={XCircle} tone="danger" />
        <StatLink
          to="/patient/analytics"
          label="Adherence (7 days)"
          value={stats.week.rate === null ? "—" : `${stats.week.rate}%`}
          icon={TrendingUp}
          tone="violet"
          hint={`${stats.week.taken} taken · ${stats.week.missed} missed`}
        />
        <StatLink to="/patient/refills" label="Running low" value={low.length} icon={PackageOpen} tone="warning" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <SectionCard
          title="Today's medication schedule"
          description="Mark each dose as you take it. Your history and analytics update instantly."
          action={
            <Button asChild variant="ghost" size="sm">
              <Link to="/patient/schedule">
                Full schedule <ArrowRight className="size-4" />
              </Link>
            </Button>
          }
        >
          {todayDoses.length === 0 ? (
            <EmptyState
              icon={CalendarCheck}
              title="Nothing scheduled today"
              description="Add a medicine with a schedule and it will appear here."
              action={
                <Button asChild>
                  <Link to="/patient/medicines">Add medicine</Link>
                </Button>
              }
            />
          ) : (
            <ol className="relative space-y-6 border-l border-dashed pl-6">
              {PERIODS.map((p) => {
                const items = todayDoses.filter((d) => d.period === p);
                if (!items.length) return null;
                return (
                  <li key={p} className="relative">
                    <span className="absolute -left-[1.95rem] top-0.5 grid size-4 place-items-center rounded-full bg-primary ring-4 ring-card" aria-hidden="true" />
                    <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{PERIOD_LABEL[p]}</p>
                    <div className="space-y-3">
                      {items.map((d) => (
                        <DoseCard key={d.key} dose={d} patientId={me.id} tz={tz} />
                      ))}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </SectionCard>

        <div className="space-y-6">
          <SectionCard title="Weekly adherence" description="Recorded doses over the last 7 days">
            <TakenMissedChart data={chart} height={220} />
          </SectionCard>

          <SectionCard title="Upcoming reminders">
            {upcoming.length === 0 ? (
              <p className="text-sm text-muted-foreground">No more reminders in the next day.</p>
            ) : (
              <ul className="space-y-3">
                {upcoming.map((d) => (
                  <li key={d.key} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
                    <span className="grid size-9 place-items-center rounded-lg bg-primary-soft text-primary">
                      <Clock className="size-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{d.medication.name}</p>
                      <p className="text-xs text-muted-foreground">{d.medication.dosage}</p>
                    </div>
                    <span className="text-xs font-medium text-muted-foreground">
                      {d.ymd === today ? "" : "Tomorrow "}
                      {formatClock(d.scheduledFor, tz)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <SectionCard
          title="Low-stock medicines"
          action={
            <Button asChild variant="ghost" size="sm">
              <Link to="/patient/refills">Manage</Link>
            </Button>
          }
        >
          {low.length === 0 ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <CheckCircle2 className="size-4 text-success" /> All medicines are well stocked.
            </p>
          ) : (
            <ul className="space-y-3">
              {low.map((r) => (
                <li key={r.medication.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
                  <MedIcon category={r.medication.category} className="size-9" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{r.medication.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {Number(r.medication.quantity_available)} {r.medication.unit}s left · {r.prediction.daysRemaining ?? 0} days
                    </p>
                  </div>
                  <Badge variant={REFILL_STATUS[r.prediction.status].variant}>{REFILL_STATUS[r.prediction.status].label}</Badge>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="Next refill predictions">
          {nextRefills.length === 0 ? (
            <p className="text-sm text-muted-foreground">No refill predictions yet.</p>
          ) : (
            <ul className="space-y-3">
              {nextRefills.map((r) => (
                <li key={r.medication.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{r.medication.name}</p>
                    <p className="text-xs text-muted-foreground">Runs out {r.prediction.depletionDate ? formatYmd(r.prediction.depletionDate) : "—"}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-muted-foreground">Refill by</p>
                    <p className="text-sm font-semibold">{r.prediction.refillDate ? formatYmd(r.prediction.refillDate) : "—"}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard
          title="Recent activity"
          action={
            <Button asChild variant="ghost" size="sm">
              <Link to="/patient/history">History</Link>
            </Button>
          }
        >
          {recent.length === 0 ? (
            <p className="text-sm text-muted-foreground">No doses recorded yet.</p>
          ) : (
            <ul className="space-y-3">
              {recent.map((l) => (
                <li key={l.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
                  {l.status === "taken" ? (
                    <CheckCircle2 className="size-4 text-success" />
                  ) : l.status === "missed" ? (
                    <AlertTriangle className="size-4 text-destructive" />
                  ) : (
                    <Activity className="size-4 text-violet" />
                  )}
                  <p className="truncate text-sm">
                    <span className="font-medium">{medName.get(l.medication_id) ?? "Medicine"}</span>{" "}
                    <span className="text-muted-foreground">{l.status}</span>
                  </p>
                  <span className="text-xs text-muted-foreground">{timeAgo(l.actual_time ?? l.updated_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
