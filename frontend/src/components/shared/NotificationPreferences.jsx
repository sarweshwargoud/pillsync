import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { SectionCard } from "@/components/app/SectionCard";
import { notificationService } from "@/services/caregiverService";
import { extractErrorMessage } from "@/services/api";

const CHANNELS = [
  { key: "in_app_enabled", label: "In-app notifications", description: "Shown in your notification bell and inbox.", connected: true },
  { key: "push_enabled", label: "Browser push notifications", description: "Firebase Cloud Messaging alerts when enabled on the server.", connected: false },
  { key: "email_enabled", label: "Email", description: "SendGrid reminders and alerts sent to your email address.", connected: false },
  { key: "sms_enabled", label: "SMS", description: "Twilio text messages sent to your phone number.", connected: false },
  { key: "whatsapp_enabled", label: "WhatsApp", description: "WhatsApp Business Cloud notifications when configured on server.", connected: false },
];

export function NotificationPreferences({ alertTypes }) {
  const [prefs, setPrefs] = useState(null);

  useEffect(() => {
    void notificationService.getPreferences().then(setPrefs).catch(() => {});
  }, []);

  async function save(patch) {
    const prev = prefs;
    setPrefs((p) => (p ? { ...p, ...patch } : p));
    try {
      const updated = await notificationService.updatePreferences(patch);
      setPrefs(updated);
      toast.success("Preferences saved");
    } catch (e) {
      setPrefs(prev);
      toast.error(extractErrorMessage(e, "Could not save"));
    }
  }

  const value = (k) => (prefs ? Boolean(prefs[k]) : k === "in_app_enabled" || k.endsWith("alerts"));

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <SectionCard title="Delivery channels" description="Where you receive reminders and alerts.">
        <ul className="space-y-4">
          {CHANNELS.map((c) => (
            <li key={c.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  {c.label}
                  {!c.connected && <Badge variant="warning">Env config</Badge>}
                </div>
                <p className="text-xs text-muted-foreground">
                  {c.description}
                </p>
              </div>
              <Switch checked={value(c.key)} onCheckedChange={(v) => void save({ [c.key]: v })} aria-label={c.label} />
            </li>
          ))}
        </ul>
      </SectionCard>
      <SectionCard title="Alert types" description="Choose which alerts you want.">
        <ul className="space-y-4">
          {alertTypes.map((a) => (
            <li key={a.key} className="flex items-center justify-between gap-4">
              <p className="text-sm font-medium">{a.label}</p>
              <Switch checked={value(a.key)} onCheckedChange={(v) => void save({ [a.key]: v })} aria-label={a.label} />
            </li>
          ))}
        </ul>
      </SectionCard>
    </div>
  );
}
