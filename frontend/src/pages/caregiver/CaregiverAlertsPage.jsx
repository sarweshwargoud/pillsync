import { PageHeader } from "@/components/app/PageHeader";
import { NotificationsInbox } from "@/components/shared/NotificationsInbox";
import { NotificationPreferences } from "@/components/shared/NotificationPreferences";

export function CaregiverAlertsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Alerts & notifications" description="Missed-dose and low-stock notifications across your assigned patients." />
      <NotificationsInbox types={["missed_dose", "refill", "prescription_expiry", "emergency", "caregiver", "system", "reminder"]} />
      <NotificationPreferences
        alertTypes={[
          { key: "missed_dose_alerts", label: "Missed-dose alerts", description: "Notify when a patient misses a scheduled dose" },
          { key: "refill_alerts", label: "Low-stock alerts", description: "Notify when a patient's medicine stock runs low" },
          { key: "caregiver_alerts", label: "Assignment notices", description: "Caregiver assignment updates and changes" },
        ]}
      />
    </div>
  );
}
