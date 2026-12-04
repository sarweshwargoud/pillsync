import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/app/PageHeader";
import { SectionCard } from "@/components/app/SectionCard";
import { AdherenceLineChart, SimpleBarChart, TakenMissedChart } from "@/components/app/charts";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { platformStatsQuery } from "@/lib/queries";
import { formatYmd } from "@/lib/time";

export const Route = createFileRoute("/_authenticated/admin/analytics")({
  loader: ({ context }) => context.queryClient.ensureQueryData(platformStatsQuery()),
  component: AdminAnalytics,
});

const CHANNEL: Record<string, string> = { in_app: "In-app", push: "Push", email: "Email", sms: "SMS" };
const STATUS: Record<string, string> = { delivered: "Delivered", not_configured: "Provider not connected", failed: "Failed", suppressed: "Turned off by user" };

function AdminAnalytics() {
  const { data: s } = useSuspenseQuery(platformStatsQuery());
  const regs = s.registrations.map((d) => ({ label: formatYmd(d.day), count: d.count }));
  const trend = s.adherence_trend.map((d) => ({ label: formatYmd(d.day), taken: d.taken, missed: d.missed, rate: d.taken + d.missed ? Math.round((d.taken / (d.taken + d.missed)) * 1000) / 10 : null }));
  return (
    <div className="space-y-6">
      <PageHeader title="Analytics" description="Aggregated, platform-wide trends. No individual patient records are shown." />
      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="User registration trend" description="Last 30 days">
          <SimpleBarChart data={regs} dataKey="count" name="New users" color="var(--primary)" />
        </SectionCard>
        <SectionCard title="Platform-wide adherence" description="Last 14 days">
          <AdherenceLineChart data={trend} color="var(--teal)" />
        </SectionCard>
        <SectionCard title="Patient activity" description="Doses recorded per day, last 14 days">
          <TakenMissedChart data={trend} />
        </SectionCard>
        <SectionCard title="Reminder delivery statistics">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Channel</TableHead>
                <TableHead>Outcome</TableHead>
                <TableHead className="text-right">Count</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {s.deliveries_by_status.length === 0 && (
                <TableRow>
                  <TableCell colSpan={3} className="text-muted-foreground">
                    No deliveries yet.
                  </TableCell>
                </TableRow>
              )}
              {s.deliveries_by_status.map((d) => (
                <TableRow key={`${d.channel}-${d.status}`}>
                  <TableCell>{CHANNEL[d.channel] ?? d.channel}</TableCell>
                  <TableCell>{STATUS[d.status] ?? d.status}</TableCell>
                  <TableCell className="text-right font-medium">{d.count}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="mt-4 grid grid-cols-3 gap-3 text-center">
            <div className="rounded-lg bg-muted p-3">
              <p className="text-xs text-muted-foreground">Refill alerts</p>
              <p className="font-display text-xl font-bold">{s.refill_alerts}</p>
            </div>
            <div className="rounded-lg bg-muted p-3">
              <p className="text-xs text-muted-foreground">Refills (30 d)</p>
              <p className="font-display text-xl font-bold">{s.refills_30d}</p>
            </div>
            <div className="rounded-lg bg-muted p-3">
              <p className="text-xs text-muted-foreground">Sign-ins (7 d)</p>
              <p className="font-display text-xl font-bold">{s.logins_7d}</p>
            </div>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
