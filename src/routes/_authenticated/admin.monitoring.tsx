import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { BellRing, FileScan, PackageOpen, Pill, RefreshCw, CheckCircle2 } from "lucide-react";
import { StatCard } from "@/components/app/StatCard";
import { PageHeader } from "@/components/app/PageHeader";
import { SectionCard } from "@/components/app/SectionCard";
import { DonutChart } from "@/components/app/charts";
import { AuditList } from "@/components/admin/AuditList";
import { auditLogsQuery, platformStatsQuery } from "@/lib/queries";
import { NOTIFICATION_TYPE_LABEL } from "@/lib/constants";

export const Route = createFileRoute("/_authenticated/admin/monitoring")({
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(platformStatsQuery()), context.queryClient.ensureQueryData(auditLogsQuery(500))]),
  component: Monitoring,
});

const COLORS = ["var(--primary)", "var(--destructive)", "var(--warning)", "var(--violet)", "var(--teal)", "var(--muted-foreground)", "var(--success)"];

function Monitoring() {
  const { data: s } = useSuspenseQuery(platformStatsQuery());
  const { data: audit } = useSuspenseQuery(auditLogsQuery(500));
  const byType = Object.entries(s.notifications_by_type).map(([k, v], i) => ({ name: NOTIFICATION_TYPE_LABEL[k] ?? k, value: v, color: COLORS[i % COLORS.length] ?? "var(--primary)" }));
  return (
    <div className="space-y-6">
      <PageHeader title="Platform Monitoring" description="Volume and health of medication records, reminders and refills across the platform." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="Medication records" value={s.total_medications} icon={Pill} tone="primary" hint={`${s.active_medications} active`} />
        <StatCard label="Prescriptions uploaded" value={s.prescriptions_uploaded} icon={FileScan} tone="teal" />
        <StatCard label="Reminders sent (in-app)" value={s.total_reminders} icon={BellRing} tone="violet" />
        <StatCard label="Refill alerts" value={s.refill_alerts} icon={PackageOpen} tone="warning" />
        <StatCard label="Refills recorded (30 days)" value={s.refills_30d} icon={RefreshCw} tone="success" />
        <StatCard label="Doses recorded" value={s.taken_events + s.missed_events} icon={CheckCircle2} tone="muted" hint={`${s.taken_events} taken · ${s.missed_events} missed`} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <SectionCard title="Notifications by type">
          <DonutChart data={byType} height={260} />
        </SectionCard>
        <SectionCard title="Recent platform events">
          <AuditList rows={audit.slice(0, 12)} />
        </SectionCard>
      </div>
    </div>
  );
}
