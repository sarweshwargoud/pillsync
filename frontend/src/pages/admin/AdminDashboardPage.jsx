import { useEffect, useState } from "react";
import { Activity, AlertTriangle, Bell, HeartHandshake, Package, Pill, TrendingUp, Users } from "lucide-react";
import { AuditList } from "@/components/admin/AuditList";
import { PageHeader } from "@/components/app/PageHeader";
import { PageSkeleton } from "@/components/app/PageSkeleton";
import { SectionCard } from "@/components/app/SectionCard";
import { StatLink } from "@/components/app/StatCard";
import { AdherenceLineChart, SimpleBarChart } from "@/components/app/charts";
import { adminService } from "@/services/caregiverService";
import { formatYmd } from "@/utils/time";

export function AdminDashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    adminService
      .getDashboard()
      .then((res) => active && setData(res))
      .catch(() => active && setData(null))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  if (loading || !data) return <PageSkeleton />;

  const s = data.stats;
  const adh = (data.daily_adherence ?? []).map((d) => ({ label: formatYmd(d.ymd), rate: d.rate }));
  const reg = (data.daily_registrations ?? []).slice(-14).map((d) => ({ label: formatYmd(d.ymd), count: d.count }));

  return (
    <div className="space-y-6">
      <PageHeader title="Admin overview" description="Platform health, user counts, and recent security activity." />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatLink to="/admin/users" label="Total users" value={s.total_users} hint={`${s.active_users} active`} icon={Users} tone="primary" />
        <StatLink to="/admin/users" label="Patients / caregivers" value={`${s.patients} / ${s.caregivers}`} icon={HeartHandshake} tone="teal" />
        <StatLink to="/admin/monitoring" label="Active medications" value={s.active_medications} icon={Pill} tone="violet" />
        <StatLink to="/admin/analytics" label="Adherence (7d)" value={s.adherence_rate_7d === null ? "—" : `${s.adherence_rate_7d}%`} icon={TrendingUp} tone="success" />
        <StatLink to="/admin/analytics" label="Doses logged (7d)" value={s.doses_taken_7d + s.doses_missed_7d} hint={`${s.doses_missed_7d} missed`} icon={Activity} tone="primary" />
        <StatLink to="/admin/notifications" label="Notifications sent" value={s.notifications_total} icon={Bell} tone="teal" />
        <StatLink to="/admin/monitoring" label="Low-stock alerts" value={s.low_stock_alerts} icon={Package} tone={s.low_stock_alerts ? "warning" : "muted"} />
        <StatLink to="/admin/audit-logs" label="Missed-dose alerts" value={s.missed_dose_alerts} icon={AlertTriangle} tone={s.missed_dose_alerts ? "danger" : "muted"} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="Platform adherence (14 days)" description="Share of scheduled doses marked taken across all active patients">
          <AdherenceLineChart data={adh} />
        </SectionCard>
        <SectionCard title="New registrations (14 days)" description="Daily account sign-ups">
          <SimpleBarChart data={reg} dataKey="count" name="Sign-ups" />
        </SectionCard>
      </div>

      <SectionCard title="Recent audit events" description="Latest administrative and sign-in actions">
        <AuditList rows={data.recent_audit ?? []} />
      </SectionCard>
    </div>
  );
}
