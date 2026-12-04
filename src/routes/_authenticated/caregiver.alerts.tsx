import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/app/PageHeader";
import { NotificationsInbox } from "@/components/shared/NotificationsInbox";
import { NotificationPreferences } from "@/components/shared/NotificationPreferences";
import { useMe } from "@/hooks/use-me";
import { notificationsQuery, preferencesQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/caregiver/alerts")({
  loader: ({ context }) =>
    Promise.all([context.queryClient.ensureQueryData(notificationsQuery(context.me.id)), context.queryClient.ensureQueryData(preferencesQuery(context.me.id))]),
  component: () => {
    const me = useMe();
    return (
      <div className="space-y-6">
        <PageHeader title="Alerts & Notifications" description="Missed doses, low stock, refill reminders, emergency and assignment updates for your patients." />
        <NotificationsInbox userId={me.id} types={["missed_dose", "refill", "prescription_expiry", "emergency", "caregiver", "system", "reminder"]} />
        <h2 className="pt-2 text-lg font-semibold">Alert preferences</h2>
        <NotificationPreferences
          userId={me.id}
          alertTypes={[
            { key: "missed_dose_alerts", label: "Missed-dose alerts" },
            { key: "refill_alerts", label: "Low-stock and refill alerts" },
            { key: "caregiver_alerts", label: "Assignment updates" },
          ]}
        />
      </div>
    );
  },
});
