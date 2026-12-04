import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/app/PageHeader";
import { NotificationsInbox } from "@/components/shared/NotificationsInbox";
import { NotificationPreferences } from "@/components/shared/NotificationPreferences";
import { useMe } from "@/hooks/use-me";
import { notificationsQuery, preferencesQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/patient/notifications")({
  loader: ({ context }) =>
    Promise.all([context.queryClient.ensureQueryData(notificationsQuery(context.me.id)), context.queryClient.ensureQueryData(preferencesQuery(context.me.id))]),
  component: () => {
    const me = useMe();
    return (
      <div className="space-y-6">
        <PageHeader title="Notifications" description="Medicine reminders, missed-dose and refill alerts, prescription and caregiver updates." />
        <NotificationsInbox userId={me.id} />
        <h2 className="pt-2 text-lg font-semibold">Notification preferences</h2>
        <NotificationPreferences
          userId={me.id}
          alertTypes={[
            { key: "reminder_alerts", label: "Medicine reminders" },
            { key: "missed_dose_alerts", label: "Missed-dose alerts" },
            { key: "refill_alerts", label: "Refill and low-stock alerts" },
            { key: "caregiver_alerts", label: "Caregiver updates" },
          ]}
        />
      </div>
    );
  },
});
