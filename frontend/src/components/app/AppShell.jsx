import { useEffect, useMemo } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  Accessibility,
  Activity,
  BarChart3,
  Bell,
  BellRing,
  Bot,
  CalendarDays,
  CalendarPlus,
  ClipboardList,
  FileBarChart,
  FileScan,
  History,
  LayoutDashboard,
  LogOut,
  PackageOpen,
  Pill,
  RefreshCw,
  ScrollText,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  UserCog,
  Users,
  WifiOff,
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
  useSidebar,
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
import { Logo, LogoMark } from "@/components/app/Logo";
import { useAuth } from "@/context/AuthContext";
import { useOffline } from "@/context/OfflineContext";
import { usePreferences } from "@/context/PreferencesContext";
import { useNotifications } from "@/context/NotificationContext";
import { PatientOnboardingDialog } from "@/components/patient/PatientOnboardingDialog";
import { VoiceFloatingButton } from "@/components/patient/VoiceFloatingButton";
import { LanguageSelector } from "@/components/patient/LanguageSelector";
import { authService } from "@/services/authService";
import { ROLE_META } from "@/utils/constants";
import { buildGoogleCalendarUrl } from "@/utils/calendar";
import { browserTz, timeAgo } from "@/utils/time";
import { cn } from "@/utils/cn";

const NAV = {
  patient: [
    {
      groupKey: "nav.groupOverview",
      items: [
        { titleKey: "nav.dashboard", to: "/patient/dashboard", icon: LayoutDashboard },
        { titleKey: "nav.medicines", to: "/patient/medicines", icon: Pill },
        { titleKey: "nav.scan", to: "/patient/scan-prescription", icon: FileScan },
        { titleKey: "nav.schedule", to: "/patient/schedule", icon: CalendarDays },
      ],
    },
    {
      groupKey: "nav.groupInsights",
      items: [
        { titleKey: "nav.history", to: "/patient/history", icon: History },
        { titleKey: "nav.analytics", to: "/patient/analytics", icon: BarChart3 },
        { titleKey: "nav.refills", to: "/patient/refills", icon: PackageOpen },
        { titleKey: "nav.assistant", to: "/patient/assistant", icon: Bot },
      ],
    },
    {
      groupKey: "nav.groupAccount",
      items: [
        { titleKey: "nav.notifications", to: "/patient/notifications", icon: Bell, badge: "unread" },
        { titleKey: "nav.settings", to: "/patient/settings", icon: Settings },
      ],
    },
  ],
  caregiver: [
    {
      groupKey: "nav.groupMonitoring",
      items: [
        { titleKey: "nav.dashboard", to: "/caregiver/dashboard", icon: LayoutDashboard },
        { titleKey: "nav.myPatients", to: "/caregiver/patients", icon: Users },
        { titleKey: "nav.caregiverAssistant", to: "/caregiver/assistant", icon: Bot },
        { titleKey: "nav.alerts", to: "/caregiver/alerts", icon: BellRing, badge: "unread" },
        { titleKey: "nav.refills", to: "/caregiver/refills", icon: PackageOpen },
        { titleKey: "nav.reports", to: "/caregiver/reports", icon: FileBarChart },
      ],
    },
    { groupKey: "nav.groupAccount", items: [{ titleKey: "nav.settings", to: "/caregiver/settings", icon: Settings }] },
  ],
  admin: [
    {
      groupKey: "nav.groupPlatform",
      items: [
        { titleKey: "nav.dashboard", to: "/admin/dashboard", icon: LayoutDashboard },
        { titleKey: "nav.users", to: "/admin/users", icon: UserCog },
        { titleKey: "nav.caregiverAssignments", to: "/admin/caregivers", icon: Users },
        { titleKey: "nav.monitoring", to: "/admin/monitoring", icon: Activity },
        { titleKey: "nav.analytics", to: "/admin/analytics", icon: BarChart3 },
      ],
    },
    {
      groupKey: "nav.groupConfig",
      items: [
        { titleKey: "nav.notifications", to: "/admin/notifications", icon: SlidersHorizontal },
        { titleKey: "nav.auditLogs", to: "/admin/audit-logs", icon: ScrollText },
        { titleKey: "nav.settings", to: "/admin/settings", icon: Settings },
      ],
    },
  ],
};

const INBOX = {
  patient: "/patient/notifications",
  caregiver: "/caregiver/alerts",
  admin: "/admin/notifications",
};

const SETTINGS = {
  patient: "/patient/settings",
  caregiver: "/caregiver/settings",
  admin: "/admin/settings",
};

function initials(name) {
  return (
    (name || "")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join("") || "U"
  );
}

function useTimezoneSync() {
  const { user, refreshMe } = useAuth();
  useEffect(() => {
    const tz = browserTz();
    if (!user?.profile || user.profile.is_demo || user.profile.timezone === tz) return;
    void (async () => {
      try {
        await authService.updateProfile({ timezone: tz });
        await refreshMe();
      } catch {
        // ignore background timezone sync error
      }
    })();
  }, [user?.id, user?.profile, refreshMe]);
}

function CloseMobileNavOnRouteChange() {
  const { pathname } = useLocation();
  const { setOpenMobile } = useSidebar();
  useEffect(() => {
    setOpenMobile(false);
  }, [pathname, setOpenMobile]);
  return null;
}

export function AppShell({ role, children }) {
  const { user } = useAuth();
  const { isOnline, pendingCount, syncing, lastSyncedAt, syncNow } = useOffline();
  const { language, seniorMode, t, updatePreferences } = usePreferences();
  const location = useLocation();
  const { unreadCount } = useNotifications();
  useTimezoneSync();

  const inAssistant = location.pathname.endsWith("/assistant");
  const name = user?.profile?.full_name || user?.email || "";
  const navGroups = useMemo(() => {
    if (role !== "patient" || !seniorMode) {
      return NAV[role].map((section) => ({
        group: t(section.groupKey),
        items: section.items.map((item) => ({ ...item, title: t(item.titleKey) })),
      }));
    }
    return [
      {
        group: t("senior.badge"),
        items: [
          { title: t("nav.homeToday"), to: "/patient/dashboard", icon: LayoutDashboard },
          { title: t("nav.medicines"), to: "/patient/medicines", icon: Pill },
          { title: t("nav.assistant"), to: "/patient/assistant", icon: Bot },
          { title: t("nav.refills"), to: "/patient/refills", icon: PackageOpen },
          { title: t("nav.settings"), to: "/patient/settings", icon: Settings },
        ],
      },
    ];
  }, [role, seniorMode, t]);

  return (
    <SidebarProvider>
      <CloseMobileNavOnRouteChange />
      <Sidebar collapsible="icon" className="border-r">
        <SidebarHeader className="px-5 py-5 group-data-[collapsible=icon]:px-2">
          <Link aria-label="PillSync dashboard" to={ROLE_META[role].dashboard} className="flex items-center gap-2 group-data-[collapsible=icon]:justify-center">
            <span className="group-data-[collapsible=icon]:hidden">
              <Logo />
            </span>
            <span className="hidden group-data-[collapsible=icon]:inline">
              <LogoMark className="size-7" />
            </span>
          </Link>
        </SidebarHeader>
        <SidebarContent>
          {navGroups.map((section) => (
            <SidebarGroup key={section.group}>
              <SidebarGroupLabel className="text-[0.68rem] font-bold uppercase tracking-[0.13em] text-muted-foreground">{section.group}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {section.items.map((item) => {
                    const active = location.pathname === item.to || location.pathname.startsWith(item.to + "/");
                    return (
                      <SidebarMenuItem key={item.to}>
                        <SidebarMenuButton
                          asChild
                          isActive={active}
                          tooltip={item.title}
                          className="h-10 gap-3 rounded-xl px-3 font-medium transition-colors data-[active=true]:bg-primary data-[active=true]:text-primary-foreground"
                        >
                          <Link to={item.to} aria-current={active ? "page" : undefined}>
                            <item.icon />
                            <span>{item.title}</span>
                          </Link>
                        </SidebarMenuButton>
                        {item.badge === "unread" && unreadCount > 0 && (
                          <SidebarMenuBadge className="rounded-full bg-primary-soft text-[10px] text-primary peer-data-[size=default]/menu-button:top-2.5">
                            {unreadCount > 99 ? "99+" : unreadCount}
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
      <SidebarInset className={cn("min-w-0 bg-background", inAssistant && "h-dvh min-h-0 overflow-hidden")}>
        <header className="sticky top-0 z-30 flex min-h-16 flex-wrap items-center gap-1 border-b bg-background/95 px-2 py-2 sm:gap-2 backdrop-blur md:px-5 no-print">
          <SidebarTrigger aria-label="Toggle sidebar" />
          <Separator orientation="vertical" className="mx-1 h-5" />
          <span className="hidden items-center gap-1.5 text-sm text-muted-foreground lg:flex">
            <ShieldCheck className="size-4 text-teal" />
            {ROLE_META[role].label} {t("app.workspace")}
          </span>
          <div className="flex-1" />
          <LanguageSelector
            compact
            className="max-sm:px-2 max-sm:[&>span]:hidden"
            align="end"
            value={language}
            onChange={(code) => void updatePreferences({ preferred_language: code }).then(() => toast.success("Language updated"))}
          />
          {role === "patient" && (
            <Button
              type="button"
              size="sm"
              variant={seniorMode ? "default" : "outline"}
              onClick={() => void updatePreferences({ senior_mode_enabled: !seniorMode })}
              className="rounded-full px-2 text-xs sm:px-3"
              aria-pressed={seniorMode}
            >
              <Accessibility className="sm:hidden" />
              <span className="max-[420px]:sr-only">{seniorMode ? t("senior.switchStandard") : t("senior.switchSenior")}</span>
            </Button>
          )}
          {user?.profile?.is_demo && (
            <Badge variant="warning" className="hidden rounded-full xl:inline-flex">
              {t("app.demoBadge")}
            </Badge>
          )}
          <NotificationBell role={role} />
          <ProfileMenu role={role} name={name} email={user?.email || ""} />
        </header>
        <main key={location.pathname} className={inAssistant
          ? "flex min-h-0 flex-1 flex-col"
          : "animate-page-in mx-auto w-full max-w-[1400px] px-4 pt-4 pb-24 md:px-6 md:pt-6 lg:px-8 lg:pt-8"}>
          {(!isOnline || pendingCount > 0) && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/50 bg-warning-soft px-4 py-2.5 text-xs text-warning-foreground no-print">
              <div className="flex items-center gap-2 font-medium">
                {!isOnline ? <WifiOff className="size-4 shrink-0" /> : <RefreshCw className={cn("size-4 shrink-0", syncing && "animate-spin")} />}
                <span>
                  {!isOnline ? t("offline.offlineNotice") : `${t("offline.pendingSync")}: ${pendingCount}`}
                  {lastSyncedAt && ` · ${t("offline.syncedAt")}: ${timeAgo(lastSyncedAt)}`}
                </span>
              </div>
              {isOnline && pendingCount > 0 && (
                <Button type="button" size="sm" variant="outline" disabled={syncing} onClick={() => void syncNow()}>
                  {syncing ? "Syncing…" : "Sync now"}
                </Button>
              )}
            </div>
          )}
          {children}
        </main>
        {role === "patient" && (
          <>
            <PatientOnboardingDialog />
            {!inAssistant && <VoiceFloatingButton />}
          </>
        )}
      </SidebarInset>
    </SidebarProvider>
  );
}

function NotificationBell({ role }) {
  const { notifications, unreadCount, markAllRead } = useNotifications();
  const { t } = usePreferences();
  const latest = useMemo(() => notifications.slice(0, 6), [notifications]);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={`${t("app.notifications")}, ${unreadCount}`}>
          <Bell className="size-5" />
          {unreadCount > 0 && (
            <span className="absolute right-1.5 top-1.5 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-4 text-destructive-foreground">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-1rem))] p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="text-sm font-semibold">{t("app.notifications")}</p>
          <Button variant="link" size="sm" className="h-auto p-0 text-xs" disabled={unreadCount === 0} onClick={() => void markAllRead()}>
            {t("app.markAllRead")}
          </Button>
        </div>
        <ul className="max-h-80 overflow-y-auto">
          {latest.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted-foreground">{t("app.allCaughtUp")}</li>}
          {latest.map((n) => (
            <li key={n.id} className={cn("border-b px-4 py-3 last:border-0", !n.is_read && "bg-primary-soft/40")}>
              <div className="flex items-start gap-2">
                {!n.is_read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground">{n.title}</p>
                  <p className="line-clamp-2 text-xs text-muted-foreground">{n.message}</p>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-muted-foreground">{timeAgo(n.created_at)}</span>
                    <a
                      href={buildGoogleCalendarUrl(n)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                      aria-label={`Add ${n.title} to Google Calendar`}
                    >
                      <CalendarPlus className="size-3" /> {t("app.addToCalendar", "Add to Calendar")}
                    </a>
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
        <div className="border-t p-2">
          <Button asChild variant="ghost" size="sm" className="w-full">
            <Link to={INBOX[role]}>{t("app.viewAllNotifications")}</Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function ProfileMenu({ role, name, email }) {
  const { signOut } = useAuth();
  const { t } = usePreferences();
  const navigate = useNavigate();

  async function handleSignOut() {
    await signOut();
    navigate("/login", { replace: true });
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
            <Settings className="size-4" /> {t("app.accountSettings")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to={INBOX[role]}>
            <ClipboardList className="size-4" /> {t("app.notifications")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void handleSignOut()} className="text-destructive focus:text-destructive">
          <LogOut className="size-4" /> {t("app.signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
