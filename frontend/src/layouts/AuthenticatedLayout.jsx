import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { FullScreenLoader } from "@/components/app/PageSkeleton";
import { AppShell } from "@/components/app/AppShell";
import { ROLE_META } from "@/utils/constants";

export function AuthenticatedLayout() {
  const { user, loading } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.profile && !user.profile.is_active) return <Navigate to="/login" replace />;
  return <Outlet />;
}

export function RoleLayout({ role }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (!user.roles?.includes(role)) {
    const own = user.roles?.[0];
    return <Navigate to={own && ROLE_META[own] ? ROLE_META[own].dashboard : "/login"} replace />;
  }
  return (
    <AppShell role={role}>
      <Outlet />
    </AppShell>
  );
}
