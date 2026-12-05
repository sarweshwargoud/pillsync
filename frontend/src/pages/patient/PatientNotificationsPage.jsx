import { PageHeader } from "@/components/app/PageHeader";
import { NotificationsInbox } from "@/components/shared/NotificationsInbox";
import { NotificationPreferences } from "@/components/shared/NotificationPreferences";
import { usePreferences } from "@/context/PreferencesContext";

export function PatientNotificationsPage() {
  const { t } = usePreferences();
  return (
    <div className="space-y-6">
      <PageHeader title={t("page.notificationsTitle")} description={t("page.notificationsDesc")} />
      <NotificationsInbox />
      <h2 className="pt-2 text-lg font-semibold">Notification preferences</h2>
      <NotificationPreferences
        alertTypes={[
          { key: "reminder_alerts", label: "Medicine reminders" },
          { key: "missed_dose_alerts", label: "Missed-dose alerts" },
          { key: "refill_alerts", label: "Refill and low-stock alerts" },
          { key: "caregiver_alerts", label: "Caregiver updates" },
        ]}
      />
    </div>
  );
}
