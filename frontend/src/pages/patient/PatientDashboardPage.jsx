import { useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Accessibility, Activity, AlertTriangle, ArrowRight, CalendarCheck, CheckCircle2, Clock, PackageOpen, Pill, Plus, TrendingUp, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatLink } from "@/components/app/StatCard";
import { SectionCard } from "@/components/app/SectionCard";
import { EmptyState } from "@/components/app/EmptyState";
import { MedIcon } from "@/components/app/MedIcon";
import { PageSkeleton } from "@/components/app/PageSkeleton";
import { TakenMissedChart } from "@/components/app/charts";
import { DoseCard } from "@/components/patient/DoseCard";
import { SeniorDashboard } from "@/components/patient/SeniorDashboard";
import { FamilyCaregiverAccessSection } from "@/components/shared/FamilyCaregiverAccessSection";
import { usePreferences } from "@/context/PreferencesContext";
import { usePatientData } from "@/hooks/usePatientData";
import { useMe, useMyTz } from "@/hooks/useMe";
import { expandDoses } from "@/utils/doses";
import { computeRefills, REFILL_STATUS } from "@/utils/medRefills";
import { dailyAdherence, summarizeAdherence } from "@/utils/adherence";
import { addDaysYmd, formatClock, formatYmd, greetingFor, PERIOD_LABEL, timeAgo, ymdInTz, ymdRange } from "@/utils/time";

const PERIODS = ["morning", "afternoon", "evening", "night"];

export function PatientDashboardPage() {
  const navigate = useNavigate();
  const me = useMe();
  const tz = useMyTz();
  const { seniorMode, updatePreferences, t } = usePreferences();
  const { medications, schedules, logs, loading, error, reload } = usePatientData(me?.id, 35);
  const today = ymdInTz(new Date(), tz);

  const doses = useMemo(
    () =>
      expandDoses({
        medications,
        schedules,
        logs,
        fromYmd: today,
        toYmd: addDaysYmd(today, 1),
        tz,
      }),
    [medications, schedules, logs, today, tz],
  );
  const todayDoses = useMemo(() => doses.filter((d) => d.ymd === today), [doses, today]);
  const firstName = (me?.profile?.full_name || "there").split(" ")[0];

  const stats = useMemo(() => {
    const active = medications.filter((m) => m.is_active).length;
    const taken = todayDoses.filter((d) => d.status === "taken").length;
    const missed = todayDoses.filter((d) => d.status === "missed").length;
    const weekStart = Date.now() - 7 * 86_400_000;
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

  if (loading && medications.length === 0) return <PageSkeleton />;
  if (error) {
    return (
      <EmptyState
        icon={AlertTriangle}
        title="Could not load dashboard"
        description={error}
        action={<Button onClick={() => void reload()}>Try again</Button>}
      />
    );
  }

  const upcoming = doses.filter((d) => d.status === "upcoming").slice(0, 5);
  const recent = logs.slice(0, 6);
  const medName = new Map(medications.map((m) => [m.id, m.name]));
  const remaining = todayDoses.filter((d) => d.status === "upcoming" || d.status === "due" || d.status === "snoozed").length;
  const hourNow = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(new Date())) % 24;
  const greetingText = t(hourNow < 12 ? "greeting.morning" : hourNow < 17 ? "greeting.afternoon" : "greeting.evening");

  if (seniorMode) {
    return (
      <SeniorDashboard
        firstName={firstName}
        today={today}
        tz={tz}
        todayDoses={todayDoses}
        upcoming={upcoming}
        lowStock={low}
        onReload={() => void reload()}
        onOpenVoice={() => navigate("/patient/assistant")}
        onToggleStandard={() => void updatePreferences({ senior_mode_enabled: false })}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-2xl border bg-card p-6 shadow-card">
        <div className="absolute inset-y-0 right-0 w-1/2 bg-hero-glow" aria-hidden="true" />
        <div className="relative grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">{formatYmd(today, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight md:text-3xl">
              {greetingText}, {firstName}!
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
              {todayDoses.length === 0
                ? t("dash.noDoses")
                : remaining === 0
                  ? t("dash.allDone", { count: todayDoses.length })
                  : t("dash.dosesLeft", { count: remaining })}{" "}
              {stats.week.rate !== null && t("dash.adherenceRate", { rate: stats.week.rate })}{" "}
              {low.length > 0 && t("dash.lowStockCount", { count: low.length })}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => void updatePreferences({ senior_mode_enabled: true })}>
              <Accessibility className="size-4" /> {t("senior.switchSenior")}
            </Button>
            <Button asChild variant="outline">
              <Link to="/patient/scan-prescription">{t("dash.scanRx")}</Link>
            </Button>
            <Button asChild>
              <Link to="/patient/medicines">
                <Plus className="size-4" /> {t("dash.addMedicine")}
              </Link>
            </Button>
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        <StatLink to="/patient/medicines" label={t("dash.activeMeds")} value={stats.active} icon={Pill} tone="primary" />
        <StatLink to="/patient/schedule" label={t("dash.scheduledToday")} value={todayDoses.length} icon={CalendarCheck} tone="teal" />
        <StatLink to="/patient/history" label={t("dash.takenToday")} value={stats.taken} icon={CheckCircle2} tone="success" hint={todayDoses.length ? t("dash.ofDoses", { count: todayDoses.length }) : undefined} />
        <StatLink to="/patient/history" label={t("dash.missedToday")} value={stats.missed} icon={XCircle} tone="danger" />
        <StatLink
          to="/patient/analytics"
          label={t("dash.adherence7d")}
          value={stats.week.rate === null ? "—" : `${stats.week.rate}%`}
          icon={TrendingUp}
          tone="violet"
          hint={t("dash.takenMissedHint", { taken: stats.week.taken, missed: stats.week.missed })}
        />
        <StatLink to="/patient/refills" label={t("dash.runningLow")} value={low.length} icon={PackageOpen} tone="warning" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <SectionCard
          title={t("dash.todaySchedule")}
          description={t("dash.todayScheduleDesc")}
          action={
            <Button asChild variant="ghost" size="sm">
              <Link to="/patient/schedule">
                {t("dash.fullSchedule")} <ArrowRight className="size-4" />
              </Link>
            </Button>
          }
        >
          {todayDoses.length === 0 ? (
            <EmptyState
              icon={CalendarCheck}
              title={t("dash.nothingScheduled")}
              description={t("dash.nothingScheduledDesc")}
              action={
                <Button asChild>
                  <Link to="/patient/medicines">{t("dash.addMedicine")}</Link>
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
                    <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t(`period.${p}`, PERIOD_LABEL[p])}</p>
                    <div className="space-y-3">
                      {items.map((d) => (
                        <DoseCard key={d.key} dose={d} tz={tz} onChanged={reload} />
                      ))}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </SectionCard>

        <div className="space-y-6">
          <SectionCard title={t("dash.weeklyAdherence")} description={t("dash.weeklyAdherenceDesc")}>
            <TakenMissedChart data={chart} height={220} />
          </SectionCard>

          <SectionCard title={t("dash.upcomingReminders")}>
            {upcoming.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("dash.noMoreReminders")}</p>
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
                      {d.ymd === today ? "" : `${t("dash.tomorrow")} `}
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
          title={t("dash.lowStockMeds")}
          action={
            <Button asChild variant="ghost" size="sm">
              <Link to="/patient/refills">{t("dash.manage")}</Link>
            </Button>
          }
        >
          {low.length === 0 ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <CheckCircle2 className="size-4 text-success" /> {t("dash.allStocked")}
            </p>
          ) : (
            <ul className="space-y-3">
              {low.map((r) => (
                <li key={r.medication.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
                  <MedIcon category={r.medication.category} className="size-9" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{r.medication.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {Number(r.medication.quantity_available)} {r.medication.unit} {t("dash.left")} · {r.prediction.daysRemaining ?? 0} {t("dash.days")}
                    </p>
                  </div>
                  <Badge variant={REFILL_STATUS[r.prediction.status].variant}>{t(`refill.${r.prediction.status}`, REFILL_STATUS[r.prediction.status].label)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title={t("dash.nextRefillPreds")}>
          {nextRefills.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("dash.noRefillPreds")}</p>
          ) : (
            <ul className="space-y-3">
              {nextRefills.map((r) => (
                <li key={r.medication.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{r.medication.name}</p>
                    <p className="text-xs text-muted-foreground">{t("dash.runsOut")} {r.prediction.depletionDate ? formatYmd(r.prediction.depletionDate) : "—"}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-muted-foreground">{t("dash.refillBy")}</p>
                    <p className="text-sm font-semibold">{r.prediction.refillDate ? formatYmd(r.prediction.refillDate) : "—"}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard
          title={t("dash.recentActivity")}
          action={
            <Button asChild variant="ghost" size="sm">
              <Link to="/patient/history">{t("nav.history")}</Link>
            </Button>
          }
        >
          {recent.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("dash.noDosesRecorded")}</p>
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
                    <span className="text-muted-foreground">{t(`status.${l.status}`, l.status)}</span>
                  </p>
                  <span className="text-xs text-muted-foreground">{timeAgo(l.actual_time ?? l.updated_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>

      <FamilyCaregiverAccessSection compact onChanged={() => void reload()} />
    </div>
  );
}
