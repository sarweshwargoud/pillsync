import { useCallback, useEffect, useState } from "react";
import { Bell, Globe, Mail, MessageCircle, MessageSquare, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/PageHeader";
import { PageSkeleton } from "@/components/app/PageSkeleton";
import { SectionCard } from "@/components/app/SectionCard";
import { NotificationsInbox } from "@/components/shared/NotificationsInbox";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { extractErrorMessage } from "@/services/api";
import { adminService } from "@/services/caregiverService";
import { formatDateTime } from "@/utils/time";

const CHANNEL_ICONS = {
  in_app: Bell,
  push: Smartphone,
  email: Mail,
  sms: MessageSquare,
  whatsapp: MessageCircle,
};

export function AdminNotificationsPage() {
  const [settings, setSettings] = useState(null);
  const [logs, setLogs] = useState([]);
  const [channels, setChannels] = useState([]);
  const [langStatus, setLangStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [s, d, c, ls] = await Promise.all([
        adminService.getSettings(),
        adminService.listDeliveries(),
        adminService.getChannels(),
        adminService.getLanguageServices().catch(() => null),
      ]);
      if (s) setSettings(s);
      setLogs(d ?? []);
      setChannels(c ?? []);
      setLangStatus(ls);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function save(e) {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      await adminService.updateSettings({
        missed_dose_grace_minutes: Number(settings.missed_dose_grace_minutes),
        reminder_window_minutes: Number(settings.reminder_window_minutes),
        low_stock_alerts_enabled: settings.low_stock_alerts_enabled,
        expiry_alerts_enabled: settings.expiry_alerts_enabled,
        caregiver_missed_alerts_enabled: settings.caregiver_missed_alerts_enabled,
      });
      toast.success("Notification settings saved");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to update settings."));
    } finally {
      setSaving(false);
    }
  }

  if (loading || !settings) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader title="Notification control" description="Reminder timing defaults, delivery channel status, and delivery logs." />

      <Tabs defaultValue="settings">
        <TabsList>
          <TabsTrigger value="settings">Global settings</TabsTrigger>
          <TabsTrigger value="logs">Delivery logs ({logs.length})</TabsTrigger>
          <TabsTrigger value="languages">Language & Voice Services</TabsTrigger>
          <TabsTrigger value="inbox">Admin inbox</TabsTrigger>
        </TabsList>

        <TabsContent value="settings" className="mt-4 grid gap-4 lg:grid-cols-2">
          <SectionCard title="Reminder engine defaults" description="Used by the background reminder scheduler every 5 minutes">
            <form onSubmit={save} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="rem-win">Reminder window (min)</Label>
                  <Input
                    id="rem-win"
                    type="number"
                    min={1}
                    max={60}
                    value={settings.reminder_window_minutes}
                    onChange={(e) => setSettings({ ...settings, reminder_window_minutes: Number(e.target.value) })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="grace">Missed-dose grace (min)</Label>
                  <Input
                    id="grace"
                    type="number"
                    min={5}
                    max={240}
                    value={settings.missed_dose_grace_minutes}
                    onChange={(e) => setSettings({ ...settings, missed_dose_grace_minutes: Number(e.target.value) })}
                  />
                </div>
              </div>
              <div className="flex items-center justify-between border-t pt-3">
                <span className="text-sm">Low-stock alerts enabled</span>
                <Switch
                  checked={settings.low_stock_alerts_enabled}
                  onCheckedChange={(v) => setSettings({ ...settings, low_stock_alerts_enabled: v })}
                />
              </div>
              <div className="flex items-center justify-between border-t pt-3">
                <span className="text-sm">Prescription expiry alerts enabled</span>
                <Switch checked={settings.expiry_alerts_enabled} onCheckedChange={(v) => setSettings({ ...settings, expiry_alerts_enabled: v })} />
              </div>
              <div className="flex items-center justify-between border-t pt-3">
                <span className="text-sm">Notify caregivers on missed doses</span>
                <Switch
                  checked={settings.caregiver_missed_alerts_enabled}
                  onCheckedChange={(v) => setSettings({ ...settings, caregiver_missed_alerts_enabled: v })}
                />
              </div>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving…" : "Save settings"}
              </Button>
            </form>
          </SectionCard>

          <SectionCard title="Delivery channels" description="External push, email, and SMS channels require backend environment configuration.">
            <ul className="divide-y">
              {channels.map((c) => {
                const Icon = CHANNEL_ICONS[c.channel] ?? Bell;
                return (
                  <li key={c.channel} className="flex items-center justify-between gap-3 py-3">
                    <div className="flex items-center gap-3">
                      <span className="grid size-9 place-items-center rounded-lg bg-muted">
                        <Icon className="size-4" />
                      </span>
                      <div>
                        <p className="text-sm font-medium">{c.name}</p>
                        <p className="text-xs text-muted-foreground">{c.note}</p>
                      </div>
                    </div>
                    <Badge variant={c.connected ? "success" : "muted"}>{c.connected ? "Active" : "Not configured"}</Badge>
                  </li>
                );
              })}
            </ul>
          </SectionCard>
        </TabsContent>

        <TabsContent value="logs" className="mt-4">
          <SectionCard>
            {logs.length === 0 ? (
              <p className="text-sm text-muted-foreground">No notification deliveries logged yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Channel</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Detail</TableHead>
                    <TableHead>Time</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {logs.map((l) => (
                    <TableRow key={l.id}>
                      <TableCell className="font-medium capitalize">{l.channel}</TableCell>
                      <TableCell>
                        <Badge variant={l.status === "delivered" ? "success" : l.status === "failed" ? "danger" : "muted"}>{l.status}</Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{l.detail ?? "—"}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{formatDateTime(l.created_at)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </SectionCard>
        </TabsContent>

        <TabsContent value="languages" className="mt-4 space-y-4">
          {langStatus ? (
            <SectionCard title="Language & Speech Service Availability" description="Speech, translation and AI configuration">
              <div className="grid gap-3 sm:grid-cols-4 mb-4">
                <div className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">BHASHINI API</p>
                  <Badge className="mt-1" variant={langStatus.bhashini_configured ? "success" : "muted"}>
                    {langStatus.bhashini_configured ? "Configured" : "Not configured"}
                  </Badge>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">{langStatus.gemini_configured ? "Gemini AI" : "OpenAI NLG"}</p>
                  <Badge className="mt-1" variant={langStatus.gemini_configured || langStatus.openai_configured ? "success" : "muted"}>
                    {langStatus.gemini_configured || langStatus.openai_configured ? "Configured" : "Not configured"}
                  </Badge>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">Voice Interactions</p>
                  <p className="mt-1 text-lg font-bold">{langStatus.voice_interactions_count ?? 0}</p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">Languages Cataloged</p>
                  <p className="mt-1 text-lg font-bold">{langStatus.total_languages_cataloged ?? 23}</p>
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-3 md:grid-cols-4">
                {(langStatus.languages || []).map((l) => (
                  <div key={l.code} className="flex items-center justify-between rounded-lg border px-2.5 py-2 text-xs">
                    <span className="flex items-center gap-1.5 font-medium">
                      <Globe className="size-3.5 text-primary" /> {l.name} ({l.native_name})
                    </span>
                    <Badge variant={l.speech_tested ? "success" : l.ui_supported ? "secondary" : "outline"} className="text-[10px]">
                      {l.speech_tested ? "Voice" : l.ui_supported ? "UI" : "Beta"}
                    </Badge>
                  </div>
                ))}
              </div>
            </SectionCard>
          ) : (
            <SectionCard>
              <p className="text-sm text-muted-foreground">Language service diagnostics unavailable.</p>
            </SectionCard>
          )}
        </TabsContent>

        <TabsContent value="inbox" className="mt-4">
          <NotificationsInbox />
        </TabsContent>
      </Tabs>
    </div>
  );
}
