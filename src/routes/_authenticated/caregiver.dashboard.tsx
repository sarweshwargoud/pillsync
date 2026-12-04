import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CalendarClock, CheckCircle2, PackageOpen, Users, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatLink } from "@/components/app/StatCard";
import { SectionCard } from "@/components/app/SectionCard";
import { EmptyState } from "@/components/app/EmptyState";
import { DoseStatusBadge } from "@/components/app/DoseStatusBadge";
import { PatientCard } from "@/components/caregiver/PatientCard";
import { useCaregiverOverview } from "@/components/caregiver/useOverview";
import { useMe } from "@/hooks/use-me";
import { caregiverOverviewQuery, notificationsQuery } from "@/lib/queries";
import { addDaysYmd, formatClock, formatYmd, timeAgo, ymdInTz } from "@/lib/time";

export const Route = createFileRoute("/_authenticated/caregiver/dashboard")({
  loader: ({ context }) => context.queryClient.ensureQueryData(caregiverOverviewQuery(context.me.id)),
  component: CaregiverDashboard,
});

function CaregiverDashboard() {
  const me = useMe();
  const patients = useCaregiverOverview(me.id);
  const { data: notifications = [] } = useQuery(notificationsQuery(me.id));
  const first = (me.profile?.full_name || "there").split(" ")[0];
  const following = patients.filter((p) => p.week.rate !== null && p.week.rate >= 80).length;
  const missed = patients.reduce((s, p) => s + p.missedToday, 0);
  const low = patients.reduce((s, p) => s + p.lowStock.length, 0);
  const upcoming = patients.flatMap((p) =>
    p.refills.filter((r) => r.prediction.refillDate && r.prediction.refillDate <= addDaysYmd(ymdInTz(new Date(), p.tz), 7)).map((r) => ({ p, r })),
  );
  const nextDoses = patients
    .flatMap((p) => p.todayDoses.filter((d) => d.status === "upcoming" || d.status === "due" || d.status === "overdue").map((d) => ({ p, d })))
    .sort((a, b) => a.d.scheduledFor.getTime() - b.d.scheduledFor.getTime())
    .slice(0, 6);
  const alerts = notifications.filter((n) => n.notification_type === "missed_dose" || n.notification_type === "refill").slice(0, 6);

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-2xl border bg-card p-6 shadow-card">
        <div className="absolute inset-y-0 right-0 w-1/2 bg-hero-glow" aria-hidden="true" />
        <div className="relative">
          <p className="text-sm text-muted-foreground">{formatYmd(ymdInTz(new Date(), me.profile?.timezone ?? "UTC"), { weekday: "long", month: "long", day: "numeric" })}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight md:text-3xl">Welcome back, {first}!</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            You're caring for {patients.length} patient{patients.length === 1 ? "" : "s"}.{" "}
            {missed > 0 ? `${missed} dose${missed === 1 ? " was" : "s were"} missed today.` : "No missed doses today."} {low > 0 && `${low} medicine${low === 1 ? " is" : "s are"} running low.`}
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatLink to="/caregiver/patients" label="Assigned patients" value={patients.length} icon={Users} tone="primary" />
        <StatLink to="/caregiver/patients" label="Following schedule" value={following} icon={CheckCircle2} tone="success" hint="≥ 80% adherence in 7 days" />
        <StatLink to="/caregiver/alerts" label="Missed doses today" value={missed} icon={XCircle} tone="danger" />
        <StatLink to="/caregiver/refills" label="Low stock alerts" value={low} icon={PackageOpen} tone="warning" />
        <StatLink to="/caregiver/refills" label="Upcoming refills" value={upcoming.length} icon={CalendarClock} tone="teal" hint="within 7 days" />
      </div>

      <SectionCard
        title="Patient monitoring"
        action={
          <Button asChild variant="ghost" size="sm">
            <Link to="/caregiver/patients">
              All patients <ArrowRight className="size-4" />
            </Link>
          </Button>
        }
      >
        {patients.length === 0 ? (
          <EmptyState icon={Users} title="No patients assigned yet" description="An administrator will assign patients to you." />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {patients.map((p) => (
              <PatientCard key={p.patient.id} s={p} />
            ))}
          </div>
        )}
      </SectionCard>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Upcoming doses today">
          {nextDoses.length === 0 ? (
            <p className="text-sm text-muted-foreground">No more doses due today.</p>
          ) : (
            <ul className="divide-y">
              {nextDoses.map(({ p, d }) => (
                <li key={d.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {p.patient.full_name} · {d.medication.name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {d.medication.dosage} at {formatClock(d.scheduledFor, p.tz)}
                    </p>
                  </div>
                  <DoseStatusBadge status={d.status} />
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
        <SectionCard
          title="Recent alerts"
          action={
            <Button asChild variant="ghost" size="sm">
              <Link to="/caregiver/alerts">View all</Link>
            </Button>
          }
        >
          {alerts.length === 0 ? (
            <p className="text-sm text-muted-foreground">No missed-dose or stock alerts.</p>
          ) : (
            <ul className="divide-y">
              {alerts.map((n) => (
                <li key={n.id} className="py-2.5">
                  <p className="text-sm font-medium">{n.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {n.message} · {timeAgo(n.created_at)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
