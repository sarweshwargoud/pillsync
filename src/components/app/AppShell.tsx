import { useEffect, useMemo, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  Bell,
  BellRing,
  Bot,
  CalendarDays,
  ClipboardList,
  FileBarChart,
  FileScan,
  History,
  LayoutDashboard,
  LogOut,
  PackageOpen,
  Pill,
  ScrollText,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  UserCog,
  Users,
  type LucideIcon,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Logo, LogoMark } from "./Logo";
import { useMe } from "@/hooks/use-me";
import { notificationsQuery } from "@/lib/queries";
import { ROLE_META, type AppRole } from "@/lib/constants";
import { signOutEverywhere } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { browserTz, timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";

type NavTo =
  | "/patient/dashboard"
  | "/patient/medicines"
  | "/patient/scan-prescription"
  | "/patient/schedule"
  | "/patient/history"
  | "/patient/analytics"
  | "/patient/refills"
  | "/patient/notifications"
  | "/patient/assistant"
  | "/patient/settings"
  | "/caregiver/dashboard"
  | "/caregiver/patients"
  | "/caregiver/alerts"
  | "/caregiver/refills"
  | "/caregiver/reports"
  | "/caregiver/settings"
  | "/admin/dashboard"
  | "/admin/users"
  | "/admin/caregivers"
  | "/admin/monitoring"
  | "/admin/analytics"
  | "/admin/notifications"
  | "/admin/audit-logs"
  | "/admin/settings";

interface NavItem {
  title: string;
  to: NavTo;
  icon: LucideIcon;
  badge?: "unread";
}

const NAV: Record<AppRole, { group: string; items: NavItem[] }[]> = {
  patient: [
    {
      group: "Overview",
      items: [
        { title: "Dashboard", to: "/patient/dashboard", icon: LayoutDashboard },
        { title: "My Medicines", to: "/patient/medicines", icon: Pill },
        { title: "Scan Prescription", to: "/patient/scan-prescription", icon: FileScan },
        { title: "Schedule", to: "/patient/schedule", icon: CalendarDays },
      ],
    },
    {
      group: "Insights",
      items: [
        { title: "History", to: "/patient/history", icon: History },
        { title: "Analytics", to: "/patient/analytics", icon: BarChart3 },
        { title: "Refills", to: "/patient/refills", icon: PackageOpen },
        { title: "Health Assistant", to: "/patient/assistant", icon: Bot },
      ],
    },
    {
      group: "Account",
      items: [
        { title: "Notifications", to: "/patient/notifications", icon: Bell, badge: "unread" },
        { title: "Settings", to: "/patient/settings", icon: Settings },
      ],
    },
  ],
  caregiver: [
    {
      group: "Monitoring",
      items: [
        { title: "Dashboard", to: "/caregiver/dashboard", icon: LayoutDashboard },
        { title: "My Patients", to: "/caregiver/patients", icon: Users },
        { title: "Alerts", to: "/caregiver/alerts", icon: BellRing, badge: "unread" },
        { title: "Refills", to: "/caregiver/refills", icon: PackageOpen },
        { title: "Reports", to: "/caregiver/reports", icon: FileBarChart },
      ],
    },
    { group: "Account", items: [{ title: "Settings", to: "/caregiver/settings", icon: Settings }] },
  ],
  admin: [
    {
      group: "Platform",
      items: [
        { title: "Dashboard", to: "/admin/dashboard", icon: LayoutDashboard },
        { title: "Users", to: "/admin/users", icon: UserCog },
        { title: "Caregiver Assignments", to: "/admin/caregivers", icon: Users },
        { title: "Monitoring", to: "/admin/monitoring", icon: Activity },
        { title: "Analytics", to: "/admin/analytics", icon: BarChart3 },
      ],
    },
    {
      group: "Configuration",
      items: [
        { title: "Notifications", to: "/admin/notifications", icon: SlidersHorizontal },
        { title: "Audit Logs", to: "/admin/audit-logs", icon: ScrollText },
        { title: "Settings", to: "/admin/settings", icon: Settings },
      ],
    },
  ],
};

const INBOX: Record<AppRole, NavTo> = {
  patient: "/patient/notifications",
  caregiver: "/caregiver/alerts",
  admin: "/admin/notifications",
};

const SETTINGS: Record<AppRole, NavTo> = {
  patient: "/patient/settings",
  caregiver: "/caregiver/settings",
  admin: "/admin/settings",
};

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join("") || "U"
  );
}

function useTimezoneSync(role: AppRole) {
  const me = useMe();
  const qc = useQueryClient();
  useEffect(() => {
    const tz = browserTz();
    // Demo accounts keep the time zone their sample data was created in.
    if (!me.profile || me.profile.is_demo || me.profile.timezone === tz) return;
    void (async () => {
      await supabase.from("profiles").update({ timezone: tz }).eq("id", me.id);
      if (role === "patient") {
        await supabase.from("medication_schedules").update({ timezone: tz }).eq("patient_id", me.id);
        await qc.invalidateQueries({ queryKey: ["schedules", me.id] });
      }
      await qc.invalidateQueries({ queryKey: ["me", me.id] });
    })();
  }, [me.id, me.profile, role, qc]);
}

export function AppShell({ role, children }: { role: AppRole; children: ReactNode }) {
  const me = useMe();
  const location = useLocation();
  const { data: notifications = [] } = useQuery(notificationsQuery(me.id));
  const unread = notifications.filter((n) => !n.is_read).length;
  useTimezoneSync(role);

  const name = me.profile?.full_name || me.email;

  return (
    <SidebarProvider>
      <Sidebar collapsible="icon" className="border-r">
        <SidebarHeader className="px-3 py-4">
          <Link to={ROLE_META[role].dashboard} className="flex items-center gap-2 group-data-[collapsible=icon]:justify-center">
            <span className="group-data-[collapsible=icon]:hidden">
              <Logo />
            </span>
            <span className="hidden group-data-[collapsible=icon]:inline">
              <LogoMark className="size-7" />
            </span>
          </Link>
        </SidebarHeader>
        <SidebarContent>
          {NAV[role].map((section) => (
            <SidebarGroup key={section.group}>
              <SidebarGroupLabel>{section.group}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {section.items.map((item) => {
                    const active = location.pathname === item.to || location.pathname.startsWith(item.to + "/");
                    return (
                      <SidebarMenuItem key={item.to}>
                        <SidebarMenuButton asChild isActive={active} tooltip={item.title}>
                          <Link to={item.to}>
                            <item.icon />
                            <span>{item.title}</span>
                          </Link>
                        </SidebarMenuButton>
                        {item.badge === "unread" && unread > 0 && (
                          <SidebarMenuBadge className="rounded-full bg-primary text-[10px] text-primary-foreground">
                            {unread > 99 ? "99+" : unread}
                          </SidebarMenuBadge>
                        )}
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
        </SidebarContent>
        <SidebarFooter className="p-3">
          <div className="flex items-center gap-2.5 rounded-lg border bg-background/60 p-2 group-data-[collapsible=icon]:border-0 group-data-[collapsible=icon]:p-0">
            <Avatar className="size-8">
              <AvatarFallback className="bg-primary-soft text-xs font-semibold text-primary">{initials(name)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 group-data-[collapsible=icon]:hidden">
              <p className="truncate text-sm font-medium text-foreground">{name}</p>
              <p className="truncate text-xs text-muted-foreground">{ROLE_META[role].label}</p>
            </div>
          </div>
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>
      <SidebarInset className="min-w-0 bg-background">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur md:px-5 no-print">
          <SidebarTrigger aria-label="Toggle sidebar" />
          <Separator orientation="vertical" className="mx-1 h-5" />
          <span className="hidden items-center gap-1.5 text-sm text-muted-foreground sm:flex">
            <ShieldCheck className="size-4 text-teal" />
            {ROLE_META[role].label} workspace
          </span>
          <div className="flex-1" />
          {me.profile?.is_demo && (
            <Badge variant="warning" className="hidden rounded-full md:inline-flex">
              Demo account · sample data
            </Badge>
          )}
          <NotificationBell role={role} />
          <ProfileMenu role={role} name={name} email={me.email} />
        </header>
        <main key={location.pathname} className="animate-page-in mx-auto w-full max-w-[1400px] p-4 md:p-6 lg:p-8">
          {children}
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}

function NotificationBell({ role }: { role: AppRole }) {
  const me = useMe();
  const qc = useQueryClient();
  const { data: notifications = [] } = useQuery(notificationsQuery(me.id));
  const unread = notifications.filter((n) => !n.is_read);
  const latest = useMemo(() => notifications.slice(0, 6), [notifications]);

  const markAll = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("notifications").update({ is_read: true }).eq("user_id", me.id).eq("is_read", false);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications", me.id] }),
  });

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={`Notifications, ${unread.length} unread`}>
          <Bell className="size-5" />
          {unread.length > 0 && (
            <span className="absolute right-1.5 top-1.5 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-4 text-destructive-foreground">
              {unread.length > 9 ? "9+" : unread.length}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[22rem] p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="text-sm font-semibold">Notifications</p>
          <Button variant="link" size="sm" className="h-auto p-0 text-xs" disabled={unread.length === 0 || markAll.isPending} onClick={() => markAll.mutate()}>
            Mark all as read
          </Button>
        </div>
        <ul className="max-h-80 overflow-y-auto">
          {latest.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted-foreground">You're all caught up.</li>}
          {latest.map((n) => (
            <li key={n.id} className={cn("border-b px-4 py-3 last:border-0", !n.is_read && "bg-primary-soft/40")}>
              <div className="flex items-start gap-2">
                {!n.is_read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">{n.title}</p>
                  <p className="line-clamp-2 text-xs text-muted-foreground">{n.message}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">{timeAgo(n.created_at)}</p>
                </div>
              </div>
            </li>
          ))}
        </ul>
        <div className="border-t p-2">
          <Button asChild variant="ghost" size="sm" className="w-full">
            <Link to={INBOX[role]}>View all notifications</Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function ProfileMenu({ role, name, email }: { role: AppRole; name: string; email: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const me = useMe();

  async function handleSignOut() {
    await supabase.from("audit_logs").insert({ actor_id: me.id, action: "logout", target_type: "user", target_id: me.id });
    await signOutEverywhere(qc);
    await navigate({ to: "/login", replace: true });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-9 gap-2 px-1.5" aria-label="Open profile menu">
          <Avatar className="size-8">
            <AvatarFallback className="bg-gradient-brand text-xs font-semibold text-primary-foreground">{initials(name)}</AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <p className="truncate text-sm font-semibold">{name}</p>
          <p className="truncate text-xs text-muted-foreground">{email}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to={SETTINGS[role]}>
            <Settings className="size-4" /> Profile & settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to={INBOX[role]}>
            <ClipboardList className="size-4" /> Notifications
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void handleSignOut()} className="text-destructive focus:text-destructive">
          <LogOut className="size-4" /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
