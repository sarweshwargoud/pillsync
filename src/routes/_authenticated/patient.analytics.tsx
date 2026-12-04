import { useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Info, TrendingUp } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { PageHeader } from "@/components/app/PageHeader";
import { SectionCard } from "@/components/app/SectionCard";
import { StatCard } from "@/components/app/StatCard";
import { EmptyState } from "@/components/app/EmptyState";
import { AdherenceLineChart, DonutChart, TakenMissedChart } from "@/components/app/charts";
import { ensurePatientData, usePatientData } from "@/components/patient/hooks";
import { useMe, useMyTz } from "@/hooks/use-me";
import { adherenceTone, summarizeAdherence } from "@/lib/adherence";
import { buildAnalytics } from "@/lib/analytics";
import { periodOf, PERIOD_LABEL, type DayPeriod } from "@/lib/time";
import { Activity, CalendarRange, CheckCircle2, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/patient/analytics")({
  loader: ({ context }) => ensurePatientData(context.queryClient, context.me.id, 365),
  component: AnalyticsPage,
});

function AnalyticsPage() {
  const me = useMe();
  const tz = useMyTz();
  const { medications, logs } = usePatientData(me.id, 365);
  const { daily, weekly, monthly } = useMemo(() => buildAnalytics(logs, tz), [logs, tz]);
  const last30 = useMemo(() => summarizeAdherence(logs.filter((l) => new Date(l.scheduled_for).getTime() > Date.now() - 30 * 86_400_000)), [logs]);

  const perMed = useMemo(
    () =>
      medications
        .map((m) => ({ m, s: summarizeAdherence(logs.filter((l) => l.medication_id === m.id && new Date(l.scheduled_for).getTime() > Date.now() - 30 * 86_400_000)) }))
        .filter((x) => x.s.taken + x.s.missed > 0)
        .sort((a, b) => (a.s.rate ?? 0) - (b.s.rate ?? 0)),
    [medications, logs],
  );

  const perPeriod = useMemo(() => {
    const periods: DayPeriod[] = ["morning", "afternoon", "evening", "night"];
    const recent = logs.filter((l) => new Date(l.scheduled_for).getTime() > Date.now() - 30 * 86_400_000);
    return periods.map((p) => ({
      p,
      s: summarizeAdherence(recent.filter((l) => periodOf(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }).format(new Date(l.scheduled_for))) === p)),
    }));
  }, [logs, tz]);

  const lateness = useMemo(() => {
    const taken = logs.filter((l) => l.status === "taken" && l.actual_time && new Date(l.scheduled_for).getTime() > Date.now() - 30 * 86_400_000);
    if (!taken.length) return null;
    const mins = taken.map((l) => (new Date(l.actual_time ?? l.scheduled_for).getTime() - new Date(l.scheduled_for).getTime()) / 60_000);
    const onTime = mins.filter((x) => Math.abs(x) <= 30).length;
    return { avg: Math.round(mins.reduce((a, b) => a + b, 0) / mins.length), onTimePct: Math.round((onTime / mins.length) * 100) };
  }, [logs]);

  const best = perMed.at(-1);
  const worst = perMed[0];
  const insights: string[] = [];
  if (last30.rate !== null) insights.push(`Over the last 30 days you took ${last30.taken} of ${last30.taken + last30.missed} recorded doses (${last30.rate}%).`);
  const weakest = [...perPeriod].filter((x) => x.s.rate !== null).sort((a, b) => (a.s.rate ?? 0) - (b.s.rate ?? 0))[0];
  if (weakest && weakest.s.rate !== null && weakest.s.rate < 90) insights.push(`${PERIOD_LABEL[weakest.p]} doses are missed most often (${weakest.s.rate}% taken). A reminder at a routine moment may help.`);
  if (best && worst && best.m.id !== worst.m.id) insights.push(`${best.m.name} is your most consistent medicine; ${worst.m.name} is the one most often missed.`);
  if (lateness) insights.push(`${lateness.onTimePct}% of doses were taken within 30 minutes of the scheduled time.`);

  if (logs.length === 0) {
    return (
      <div>
        <PageHeader title="Adherence Analytics" />
        <EmptyState icon={TrendingUp} title="No dose records yet" description="Once you start marking doses as taken or missed, your charts appear here." />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Adherence Analytics" description="How consistently you follow your medication plan." />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Adherence (30 days)" value={last30.rate === null ? "—" : `${last30.rate}%`} icon={TrendingUp} tone="primary" />
        <StatCard label="Doses taken" value={last30.taken} icon={CheckCircle2} tone="success" hint="last 30 days" />
        <StatCard label="Doses missed" value={last30.missed} icon={XCircle} tone="danger" hint="last 30 days" />
        <StatCard label="On-time rate" value={lateness ? `${lateness.onTimePct}%` : "—"} icon={Activity} tone="teal" hint="within 30 min of schedule" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <SectionCard title="Adherence trends">
          <Tabs defaultValue="daily">
            <TabsList>
              <TabsTrigger value="daily">Daily</TabsTrigger>
              <TabsTrigger value="weekly">Weekly</TabsTrigger>
              <TabsTrigger value="monthly">Monthly</TabsTrigger>
            </TabsList>
            <TabsContent value="daily" className="mt-4">
              <AdherenceLineChart data={daily} />
            </TabsContent>
            <TabsContent value="weekly" className="mt-4">
              <TakenMissedChart data={weekly} />
            </TabsContent>
            <TabsContent value="monthly" className="mt-4">
              <TakenMissedChart data={monthly} />
            </TabsContent>
          </Tabs>
        </SectionCard>
        <SectionCard title="Taken vs missed" description="Last 30 days">
          <DonutChart
            data={[
              { name: "Taken", value: last30.taken, color: "var(--success)" },
              { name: "Missed", value: last30.missed, color: "var(--destructive)" },
              { name: "Snoozed", value: last30.snoozed, color: "var(--violet)" },
            ]}
          />
        </SectionCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Consistency by medicine" description="Last 30 days">
          <ul className="space-y-4">
            {perMed.map(({ m, s }) => {
              const tone = adherenceTone(s.rate);
              return (
                <li key={m.id}>
                  <div className="mb-1.5 flex items-center justify-between text-sm">
                    <span className="font-medium">{m.name}</span>
                    <span className={cn("font-semibold", tone === "success" && "text-success", tone === "warning" && "text-warning-foreground", tone === "danger" && "text-destructive")}>
                      {s.rate}%
                    </span>
                  </div>
                  <Progress value={s.rate ?? 0} className="h-2" />
                </li>
              );
            })}
          </ul>
        </SectionCard>
        <SectionCard title="Consistency by time of day" description="Last 30 days">
          <div className="grid grid-cols-2 gap-3">
            {perPeriod.map(({ p, s }) => (
              <div key={p} className="rounded-xl border p-4">
                <p className="text-xs font-medium text-muted-foreground">{PERIOD_LABEL[p]}</p>
                <p className="mt-1 font-display text-2xl font-bold">{s.rate === null ? "—" : `${s.rate}%`}</p>
                <p className="text-xs text-muted-foreground">
                  {s.taken} taken · {s.missed} missed
                </p>
              </div>
            ))}
          </div>
        </SectionCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Insights">
          {insights.length === 0 ? (
            <p className="text-sm text-muted-foreground">Not enough data yet.</p>
          ) : (
            <ul className="space-y-3">
              {insights.map((t) => (
                <li key={t} className="flex gap-2 text-sm">
                  <CalendarRange className="mt-0.5 size-4 shrink-0 text-primary" /> {t}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-xs text-muted-foreground">These insights describe your records only. Talk to your doctor or pharmacist before changing how you take any medicine.</p>
        </SectionCard>
        <SectionCard title="How adherence is calculated">
          <div className="flex gap-3 text-sm text-muted-foreground">
            <Info className="mt-0.5 size-4 shrink-0 text-primary" />
            <div className="space-y-2">
              <p>
                <span className="font-semibold text-foreground">Adherence = doses taken ÷ (doses taken + doses missed)</span>, counting only doses whose scheduled time has
                already passed.
              </p>
              <p>Future doses and doses that aren't due yet are excluded. Snoozed doses are left out until you take them or they're marked as missed.</p>
              <p>A dose you don't record within the grace period (set by your provider, 60 minutes by default) is automatically marked as missed.</p>
              <p>Days and times use your time zone ({tz}).</p>
            </div>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
