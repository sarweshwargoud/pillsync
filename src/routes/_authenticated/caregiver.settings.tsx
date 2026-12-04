import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/app/PageHeader";
import { AccountSettings } from "@/components/shared/AccountSettings";

export const Route = createFileRoute("/_authenticated/caregiver/settings")({
  component: () => (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Your profile and password." />
      <AccountSettings />
    </div>
  ),
});
