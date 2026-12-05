import { PageHeader } from "@/components/app/PageHeader";
import { AccountSettings } from "@/components/shared/AccountSettings";

export function AdminSettingsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Admin account" description="Update your administrator profile and timezone." />
      <AccountSettings />
    </div>
  );
}
