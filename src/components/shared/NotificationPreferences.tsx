import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { SectionCard } from "@/components/app/SectionCard";
import { supabase } from "@/integrations/supabase/client";
import { preferencesQuery } from "@/lib/queries";
import type { Tables } from "@/integrations/supabase/types";

type Prefs = Tables<"notification_preferences">;
type Key = keyof Omit<Prefs, "user_id" | "updated_at">;

const CHANNELS: { key: Key; label: string; description: string; connected: boolean }[] = [
  { key: "in_app_enabled", label: "In-app notifications", description: "Shown in your notification bell and inbox.", connected: true },
  { key: "push_enabled", label: "Browser push notifications", description: "Alerts on this device even when PillSync is closed.", connected: false },
  { key: "email_enabled", label: "Email", description: "Reminders and alerts sent to your email address.", connected: false },
  { key: "sms_enabled", label: "SMS", description: "Text messages to your phone number.", connected: false },
];

export function NotificationPreferences({ userId, alertTypes }: { userId: string; alertTypes: { key: Key; label: string }[] }) {
  const qc = useQueryClient();
  const { data: prefs } = useSuspenseQuery(preferencesQuery(userId));
  const save = useMutation({
    mutationFn: async (patch: Partial<Record<Key, boolean>>) => {
      const { error } = await supabase.from("notification_preferences").upsert({ user_id: userId, ...patch }, { onConflict: "user_id" });
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success("Preferences saved");
      await qc.invalidateQueries({ queryKey: ["prefs", userId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save"),
  });
  const value = (k: Key) => (prefs ? Boolean(prefs[k]) : k === "in_app_enabled" || k.endsWith("alerts"));

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <SectionCard title="Delivery channels" description="Where you receive reminders and alerts.">
        <ul className="space-y-4">
          {CHANNELS.map((c) => (
            <li key={c.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  {c.label}
                  {!c.connected && <Badge variant="warning">Setup required</Badge>}
                </div>
                <p className="text-xs text-muted-foreground">
                  {c.description}
                  {!c.connected && " This channel isn't connected to a provider yet, so messages are logged but not sent."}
                </p>
              </div>
              <Switch checked={value(c.key)} onCheckedChange={(v) => save.mutate({ [c.key]: v })} aria-label={c.label} />
            </li>
          ))}
        </ul>
      </SectionCard>
      <SectionCard title="Alert types" description="Choose which alerts you want.">
        <ul className="space-y-4">
          {alertTypes.map((a) => (
            <li key={a.key} className="flex items-center justify-between gap-4">
              <p className="text-sm font-medium">{a.label}</p>
              <Switch checked={value(a.key)} onCheckedChange={(v) => save.mutate({ [a.key]: v })} aria-label={a.label} />
            </li>
          ))}
        </ul>
      </SectionCard>
    </div>
  );
}
