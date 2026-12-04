import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { AppShell } from "@/components/app/AppShell";
import { ROLE_META } from "@/lib/constants";

export const Route = createFileRoute("/_authenticated/admin")({
  beforeLoad: ({ context }) => {
    if (!context.me.roles.includes("admin")) {
      const own = context.me.roles[0];
      throw redirect({ to: own ? ROLE_META[own].dashboard : "/login" });
    }
  },
  component: AdminLayout,
});

function AdminLayout() {
  return (
    <AppShell role="admin">
      <Outlet />
    </AppShell>
  );
}
