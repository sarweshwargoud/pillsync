import { useEffect, useState } from "react";
import { Activity, AlertTriangle, Bell, FileText, Package, Users } from "lucide-react";
import { AuditList } from "@/components/admin/AuditList";
import { PageHeader } from "@/components/app/PageHeader";
import { PageSkeleton } from "@/components/app/PageSkeleton";
import { SectionCard } from "@/components/app/SectionCard";
import { StatCard } from "@/components/app/StatCard";
import { DonutChart } from "@/components/app/charts";
import { adminService } from "@/services/caregiverService";

const TYPE_COLORS = {
  reminder: "var(--primary)",
  missed_dose: "var(--destructive)",
  refill: "var(--warning)",
  prescription_expiry: "var(--violet)",
  caregiver: "var(--teal)",
  system: "var(--muted-foreground)",
};

export function AdminMonitoringPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    adminService
      .getDashboard()
      .then((res) => setData(res))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) return <PageSkeleton />;

  const s = data.stats;
  const byType = (data.notifications_by_type ?? []).map((n) => ({
    name: n.type.replace("_", " "),
    value: n.count,
    color: TYPE_COLORS[n.type] ?? "var(--primary)",
  }));

  return (
    <div className="space-y-6">
      <PageHeader title="System monitoring" description="Aggregate service counts and operational activity. Individual medical records are excluded." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="Doses logged (7d)" value={s.doses_taken_7d + s.doses_missed_7d} icon={Activity} tone="primary" />
        <StatCard label="Prescriptions uploaded" value={s.prescriptions_total} icon={FileText} tone="violet" />
        <StatCard label="Caregiver links active" value={s.active_caregiver_links} icon={Users} tone="teal" />
        <StatCard label="Notifications generated" value={s.notifications_total} icon={Bell} tone="primary" />
        <StatCard label="Missed-dose alerts" value={s.missed_dose_alerts} icon={AlertTriangle} tone={s.missed_dose_alerts ? "danger" : "muted"} />
        <StatCard label="Low-stock alerts" value={s.low_stock_alerts} icon={Package} tone={s.low_stock_alerts ? "warning" : "muted"} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="Notifications by type">
          <DonutChart data={byType} />
        </SectionCard>
        <SectionCard title="Recent system & access activity">
          <AuditList rows={(data.recent_audit ?? []).slice(0, 12)} />
        </SectionCard>
      </div>
    </div>
  );
}
