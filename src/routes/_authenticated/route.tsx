import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { currentUserQuery, enforceSessionOnly } from "@/lib/auth";
import { FullScreenLoader } from "@/components/app/PageSkeleton";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ context }) => {
    await enforceSessionOnly();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw redirect({ to: "/login" });
    const me = await context.queryClient.ensureQueryData(currentUserQuery(user.id));
    if (me.profile && !me.profile.is_active) {
      await supabase.auth.signOut();
      throw redirect({ to: "/login" });
    }
    return { me };
  },
  pendingComponent: FullScreenLoader,
  component: () => <Outlet />,
});
