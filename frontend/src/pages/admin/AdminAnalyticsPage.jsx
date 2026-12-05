import { useEffect, useState } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { PageSkeleton } from "@/components/app/PageSkeleton";
import { SectionCard } from "@/components/app/SectionCard";
import { AdherenceLineChart, SimpleBarChart, TakenMissedChart } from "@/components/app/charts";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { adminService } from "@/services/caregiverService";
import { formatYmd } from "@/utils/time";

export function AdminAnalyticsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    adminService
      .getAnalytics()
      .then((res) => setData(res))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) return <PageSkeleton />;

  const s = data.stats;
  const reg = (data.daily_registrations ?? []).map((d) => ({ label: formatYmd(d.ymd), count: d.count }));
  const adh = (data.daily_adherence ?? []).map((d) => ({
    label: formatYmd(d.ymd),
    rate: d.rate,
    taken: d.taken,
    missed: d.missed,
  }));
  const channels = data.delivery_stats ?? [];

  return (
    <div className="space-y-6">
      <PageHeader title="Platform analytics" description="Registration, adherence, and notification trends across the platform." />

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="Registrations (30 days)">
          <SimpleBarChart data={reg} dataKey="count" name="Sign-ups" />
        </SectionCard>
        <SectionCard title="Daily adherence % (14 days)">
          <AdherenceLineChart data={adh} />
        </SectionCard>
      </div>

      <SectionCard title="Daily doses: taken vs missed (14 days)">
        <TakenMissedChart data={adh} />
      </SectionCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="Notification delivery statistics">
          {channels.length === 0 ? (
            <p className="text-sm text-muted-foreground">No notification deliveries recorded yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Channel</TableHead>
                  <TableHead>Sent</TableHead>
                  <TableHead>Failed</TableHead>
                  <TableHead>Skipped</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {channels.map((c) => (
                  <TableRow key={c.channel}>
                    <TableCell className="font-medium capitalize">{c.channel}</TableCell>
                    <TableCell>{c.sent}</TableCell>
                    <TableCell>{c.failed}</TableCell>
                    <TableCell>{c.skipped}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </SectionCard>

        <SectionCard title="Refill & activity summary">
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Refill alerts</p>
              <p className="mt-1 font-display text-xl font-bold">{s.low_stock_alerts}</p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Refills (30d)</p>
              <p className="mt-1 font-display text-xl font-bold">{s.refills_logged_30d}</p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Logins (7d)</p>
              <p className="mt-1 font-display text-xl font-bold">{s.logins_7d}</p>
            </div>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
