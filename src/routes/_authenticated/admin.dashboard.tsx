import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Activity, ArrowRight, BellRing, CalendarCheck, HeartHandshake, Stethoscope, Users, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatLink } from "@/components/app/StatCard";
import { SectionCard } from "@/components/app/SectionCard";
import { AdherenceLineChart, SimpleBarChart } from "@/components/app/charts";
import { AuditList } from "@/components/admin/AuditList";
import { useMe } from "@/hooks/use-me";
import { auditLogsQuery, platformStatsQuery } from "@/lib/queries";
import { formatYmd } from "@/lib/time";

export const Route = createFileRoute("/_authenticated/admin/dashboard")({
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(platformStatsQuery()), context.queryClient.ensureQueryData(auditLogsQuery(50))]),
  component: AdminDashboard,
});

function AdminDashboard() {
  const me = useMe();
  const { data: s } = useSuspenseQuery(platformStatsQuery());
  const { data: audit } = useSuspenseQuery(auditLogsQuery(50));
  const trend = s.adherence_trend.map((d) => ({
    label: formatYmd(d.day),
    rate: d.taken + d.missed > 0 ? Math.round((d.taken / (d.taken + d.missed)) * 1000) / 10 : null,
  }));
  const regs = s.registrations.slice(-14).map((d) => ({ label: formatYmd(d.day), count: d.count }));

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border bg-card p-6 shadow-card">
        <p className="text-sm text-muted-foreground">Platform administration</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight md:text-3xl">Welcome, {me.profile?.full_name ?? "Administrator"}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {s.total_users} users · {s.active_assignments} active caregiver assignments · {s.events_24h} platform events in the last 24 hours. You see platform totals only — individual medical records stay private.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatLink to="/admin/users" label="Registered users" value={s.total_users} icon={Users} tone="primary" hint={`${s.active_users} active`} />
        <StatLink to="/admin/users" label="Patients" value={s.total_patients} icon={Stethoscope} tone="teal" />
        <StatLink to="/admin/caregivers" label="Caregivers" value={s.total_caregivers} icon={HeartHandshake} tone="violet" />
        <StatLink to="/admin/monitoring" label="Active schedules" value={s.active_schedules} icon={CalendarCheck} tone="success" />
        <StatLink to="/admin/notifications" label="Total reminders" value={s.total_reminders} icon={BellRing} tone="warning" />
        <StatLink to="/admin/analytics" label="Missed dose events" value={s.missed_events} icon={XCircle} tone="danger" />
        <StatLink to="/admin/audit-logs" label="System activity (24 h)" value={s.events_24h} icon={Activity} tone="muted" hint={`${s.logins_7d} sign-ins this week`} />
        <StatLink to="/admin/monitoring" label="Prescriptions uploaded" value={s.prescriptions_uploaded} icon={CalendarCheck} tone="primary" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Platform-wide adherence" description="All patients, last 14 days">
          <AdherenceLineChart data={trend} />
        </SectionCard>
        <SectionCard title="New registrations" description="Last 14 days">
          <SimpleBarChart data={regs} dataKey="count" name="Registrations" color="var(--teal)" />
        </SectionCard>
      </div>
      <SectionCard
        title="Recent administrative activity"
        action={
          <Button asChild variant="ghost" size="sm">
            <Link to="/admin/audit-logs">
              Audit logs <ArrowRight className="size-4" />
            </Link>
          </Button>
        }
      >
        <AuditList rows={audit.slice(0, 8)} />
      </SectionCard>
    </div>
  );
}
