import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Loader2, Mail, MessageSquare, MonitorSmartphone, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/app/PageHeader";
import { SectionCard } from "@/components/app/SectionCard";
import { NotificationsInbox } from "@/components/shared/NotificationsInbox";
import { useMe } from "@/hooks/use-me";
import { deliveryLogsQuery, notificationsQuery, systemSettingsQuery } from "@/lib/queries";
import { supabase } from "@/integrations/supabase/client";
import { formatDateTime } from "@/lib/time";

export const Route = createFileRoute("/_authenticated/admin/notifications")({
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(systemSettingsQuery()),
      context.queryClient.ensureQueryData(deliveryLogsQuery()),
      context.queryClient.ensureQueryData(notificationsQuery(context.me.id)),
    ]),
  component: NotificationConfig,
});

const CHANNELS = [
  { name: "In-app notifications", icon: MonitorSmartphone, connected: true, note: "Built in. Delivered by the reminder engine every 5 minutes." },
  { name: "Browser push (Firebase Cloud Messaging)", icon: Smartphone, connected: false, note: "Needs a Firebase project and server key." },
  { name: "Email (SendGrid)", icon: Mail, connected: false, note: "Needs a SendGrid API key and verified sender." },
  { name: "SMS (Twilio)", icon: MessageSquare, connected: false, note: "Needs a Twilio account SID, auth token and phone number." },
];

const STATUS_BADGE: Record<string, "success" | "warning" | "danger" | "muted"> = { delivered: "success", not_configured: "warning", failed: "danger", suppressed: "muted" };

function NotificationConfig() {
  const me = useMe();
  const qc = useQueryClient();
  const { data: settings } = useSuspenseQuery(systemSettingsQuery());
  const { data: deliveries } = useSuspenseQuery(deliveryLogsQuery());
  const [form, setForm] = useState({
    missed_dose_grace_minutes: String(settings?.missed_dose_grace_minutes ?? 60),
    reminder_window_minutes: String(settings?.reminder_window_minutes ?? 30),
    low_stock_alerts_enabled: settings?.low_stock_alerts_enabled ?? true,
    expiry_alerts_enabled: settings?.expiry_alerts_enabled ?? true,
    caregiver_missed_alerts_enabled: settings?.caregiver_missed_alerts_enabled ?? true,
  });
  const [saving, setSaving] = useState(false);

  async function save() {
    const grace = Number(form.missed_dose_grace_minutes);
    const win = Number(form.reminder_window_minutes);
    if (!Number.isInteger(grace) || grace < 15 || grace > 720) {
      toast.error("Grace period must be between 15 and 720 minutes");
      return;
    }
    if (!Number.isInteger(win) || win < 5 || win > 180) {
      toast.error("Reminder window must be between 5 and 180 minutes");
      return;
    }
    setSaving(true);
    const patch = {
      missed_dose_grace_minutes: grace,
      reminder_window_minutes: win,
      low_stock_alerts_enabled: form.low_stock_alerts_enabled,
      expiry_alerts_enabled: form.expiry_alerts_enabled,
      caregiver_missed_alerts_enabled: form.caregiver_missed_alerts_enabled,
      updated_by: me.id,
    };
    const { error } = await supabase.from("system_settings").update(patch).eq("id", 1);
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Reminder settings saved");
    await qc.invalidateQueries({ queryKey: ["admin", "settings"] });
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Notification Configuration" description="Reminder engine settings, delivery channels and delivery logs." />
      <Tabs defaultValue="settings">
        <TabsList>
          <TabsTrigger value="settings">Reminder settings</TabsTrigger>
          <TabsTrigger value="logs">Delivery logs</TabsTrigger>
          <TabsTrigger value="inbox">My inbox</TabsTrigger>
        </TabsList>
        <TabsContent value="settings" className="mt-4 grid gap-6 lg:grid-cols-2">
          <SectionCard title="Reminder engine" description={settings?.updated_at ? `Last changed ${formatDateTime(settings.updated_at)}` : undefined}>
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="grace">Missed-dose grace period (minutes)</Label>
                  <Input id="grace" type="number" min={15} max={720} value={form.missed_dose_grace_minutes} onChange={(e) => setForm({ ...form, missed_dose_grace_minutes: e.target.value })} />
                  <p className="text-xs text-muted-foreground">Unrecorded doses are marked missed after this long.</p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="window">Reminder window (minutes)</Label>
                  <Input id="window" type="number" min={5} max={180} value={form.reminder_window_minutes} onChange={(e) => setForm({ ...form, reminder_window_minutes: e.target.value })} />
                  <p className="text-xs text-muted-foreground">How late a reminder may still be sent.</p>
                </div>
              </div>
              {(
                [
                  ["low_stock_alerts_enabled", "Low-stock alerts"],
                  ["expiry_alerts_enabled", "Prescription ending alerts"],
                  ["caregiver_missed_alerts_enabled", "Notify caregivers about missed doses"],
                ] as const
              ).map(([k, l]) => (
                <label key={k} className="flex items-center justify-between gap-4 text-sm font-medium">
                  {l}
                  <Switch checked={form[k]} onCheckedChange={(v) => setForm({ ...form, [k]: v })} aria-label={l} />
                </label>
              ))}
              <Button onClick={() => void save()} disabled={saving}>
                {saving && <Loader2 className="size-4 animate-spin" />} Save settings
              </Button>
            </div>
          </SectionCard>
          <SectionCard title="Delivery channels">
            <ul className="space-y-4">
              {CHANNELS.map((c) => (
                <li key={c.name} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3">
                  <span className="grid size-9 place-items-center rounded-lg bg-primary-soft text-primary">
                    <c.icon className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{c.name}</p>
                    <p className="text-xs text-muted-foreground">{c.note}</p>
                  </div>
                  {c.connected ? <Badge variant="success">Connected</Badge> : <Badge variant="warning">Setup required</Badge>}
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-muted-foreground">While a channel is not connected, messages for users who turned it on are logged as "provider not connected" and are not sent.</p>
          </SectionCard>
        </TabsContent>
        <TabsContent value="logs" className="mt-4">
          <SectionCard title="Notification delivery logs" description="Latest 300 delivery attempts" bodyClassName="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Time</TableHead>
                  <TableHead>Recipient</TableHead>
                  <TableHead>Channel</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden md:table-cell">Detail</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {deliveries.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell className="whitespace-nowrap">{formatDateTime(d.created_at)}</TableCell>
                    <TableCell>{d.user?.full_name ?? "—"}</TableCell>
                    <TableCell className="capitalize">{d.channel.replace("_", "-")}</TableCell>
                    <TableCell>
                      <Badge variant={STATUS_BADGE[d.status] ?? "muted"}>{d.status.replace("_", " ")}</Badge>
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground md:table-cell">{d.detail ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </SectionCard>
        </TabsContent>
        <TabsContent value="inbox" className="mt-4">
          <NotificationsInbox userId={me.id} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
