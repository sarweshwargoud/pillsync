import { PageHeader } from "@/components/app/PageHeader";
import { AccountSettings } from "@/components/shared/AccountSettings";

export function CaregiverSettingsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Caregiver settings" description="Manage your account details and timezone." />
      <AccountSettings />
    </div>
  );
}
