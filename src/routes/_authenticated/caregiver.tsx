import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { AppShell } from "@/components/app/AppShell";
import { ROLE_META } from "@/lib/constants";

export const Route = createFileRoute("/_authenticated/caregiver")({
  beforeLoad: ({ context }) => {
    if (!context.me.roles.includes("caregiver")) {
      const own = context.me.roles[0];
      throw redirect({ to: own ? ROLE_META[own].dashboard : "/login" });
    }
  },
  component: CaregiverLayout,
});

function CaregiverLayout() {
  return (
    <AppShell role="caregiver">
      <Outlet />
    </AppShell>
  );
}
