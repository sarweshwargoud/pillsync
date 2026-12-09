import { useMemo, useState } from "react";
import {
  AlarmClock,
  AlertOctagon,
  Bell,
  BellOff,
  CalendarPlus,
  CheckCheck,
  FileWarning,
  HeartHandshake,
  Info,
  PackageOpen,
  Trash2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/app/EmptyState";
import { Pager, paginate } from "@/components/app/Pager";
import { useNotifications } from "@/context/NotificationContext";
import { usePreferences } from "@/context/PreferencesContext";
import { buildGoogleCalendarUrl } from "@/utils/calendar";
import { NOTIFICATION_TYPE_LABEL } from "@/utils/constants";
import { formatDateTime, timeAgo } from "@/utils/time";
import { cn } from "@/utils/cn";
import { extractErrorMessage } from "@/services/api";

const ICON = {
  reminder: { icon: AlarmClock, tone: "bg-primary-soft text-primary" },
  missed_dose: { icon: XCircle, tone: "bg-danger-soft text-destructive" },
  refill: { icon: PackageOpen, tone: "bg-warning-soft text-warning-foreground" },
  prescription_expiry: { icon: FileWarning, tone: "bg-violet-soft text-violet" },
  caregiver: { icon: HeartHandshake, tone: "bg-teal-soft text-teal" },
  system: { icon: Info, tone: "bg-muted text-muted-foreground" },
  emergency: { icon: AlertOctagon, tone: "bg-destructive text-destructive-foreground" },
};

export function NotificationsInbox({ types }) {
  const { notifications, markRead, markAllRead, removeNotification } = useNotifications();
  const [tab, setTab] = useState("all");
  const [type, setType] = useState("all");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);

  const list = useMemo(
    () =>
      notifications.filter(
        (n) => (tab === "all" || !n.is_read) && (type === "all" || n.notification_type === type) && (!types || types.includes(n.notification_type)),
      ),
    [notifications, tab, type, types],
  );
  const pg = paginate(list, page, 12);
  const unread = notifications.filter((n) => !n.is_read).length;
  const typeOptions = Object.keys(NOTIFICATION_TYPE_LABEL).filter((t) => !types || types.includes(t));

  async function handleToggle(n) {
    try {
      await markRead(n.id, !n.is_read);
    } catch (e) {
      toast.error(extractErrorMessage(e, "Could not update"));
    }
  }

  async function handleMarkAll() {
    setBusy(true);
    try {
      await markAllRead();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Could not update"));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id) {
    try {
      await removeNotification(id);
      toast.success("Notification removed");
    } catch (e) {
      toast.error(extractErrorMessage(e, "Could not remove"));
    }
  }

  return (
    <div className="rounded-xl border bg-card shadow-card">
      <div className="grid gap-3 border-b p-4 md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-center">
        <Tabs value={tab} onValueChange={(v) => { setTab(v === "unread" ? "unread" : "all"); setPage(1); }}>
          <TabsList>
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="unread">Unread {unread > 0 && <Badge className="ml-1.5 h-5 rounded-full px-1.5">{unread}</Badge>}</TabsTrigger>
          </TabsList>
        </Tabs>
        <Select value={type} onValueChange={(v) => { setType(v); setPage(1); }}>
          <SelectTrigger className="md:w-52" aria-label="Filter by type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            {typeOptions.map((t) => (
              <SelectItem key={t} value={t}>
                {NOTIFICATION_TYPE_LABEL[t]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="outline" size="sm" disabled={unread === 0 || busy} onClick={() => void handleMarkAll()}>
          <CheckCheck className="size-4" /> Mark all as read
        </Button>
      </div>
      {list.length === 0 ? (
        <div className="p-6">
          <EmptyState
            icon={tab === "unread" ? BellOff : Bell}
            title={tab === "unread" ? "No unread notifications" : "No notifications yet"}
            description="Reminders and alerts will appear here."
            className="border-0"
          />
        </div>
      ) : (
        <ul className="divide-y">
          {pg.items.map((n) => (
            <Row key={n.id} n={n} onToggle={() => void handleToggle(n)} onDelete={() => void handleDelete(n.id)} />
          ))}
        </ul>
      )}
      <div className="border-t px-4 pb-4">
        <Pager page={pg.page} pageCount={pg.pageCount} total={list.length} label="notifications" onPage={setPage} />
      </div>
    </div>
  );
}

function Row({ n, onToggle, onDelete }) {
  const { t } = usePreferences();
  const meta = ICON[n.notification_type] ?? { icon: Bell, tone: "bg-muted text-muted-foreground" };
  const Icon = meta.icon;
  const calendarUrl = buildGoogleCalendarUrl(n);
  return (
    <li className={cn("grid grid-cols-[auto_minmax(0,1fr)] gap-3 p-4 sm:grid-cols-[auto_minmax(0,1fr)_auto]", !n.is_read && "bg-primary-soft/30")}>
      <span className={cn("grid size-10 place-items-center rounded-xl", meta.tone)}>
        <Icon className="size-5" />
      </span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className={cn("text-sm", n.is_read ? "font-medium" : "font-semibold")}>{n.title}</p>
          <Badge variant="muted" className="text-[10px]">
            {NOTIFICATION_TYPE_LABEL[n.notification_type] ?? n.notification_type}
          </Badge>
          {!n.is_read && <span className="size-2 rounded-full bg-primary" aria-label="Unread" />}
        </div>
        <p className="mt-0.5 text-sm text-muted-foreground">{n.message}</p>
        <p className="mt-1 text-xs text-muted-foreground" title={formatDateTime(n.created_at)}>
          {timeAgo(n.created_at)}
        </p>
      </div>
      <div className="col-span-2 flex flex-wrap items-center gap-1 sm:col-span-1 sm:justify-end">
        <Button asChild variant="outline" size="sm">
          <a href={calendarUrl} target="_blank" rel="noopener noreferrer" aria-label={`Add ${n.title} to Google Calendar`}>
            <CalendarPlus className="size-4" /> {t("app.addToCalendar", "Add to Calendar")}
          </a>
        </Button>
        <Button variant="ghost" size="sm" onClick={onToggle}>
          {n.is_read ? "Mark unread" : "Mark read"}
        </Button>
        <Button variant="ghost" size="icon" aria-label="Delete notification" onClick={onDelete}>
          <Trash2 className="size-4" />
        </Button>
      </div>
    </li>
  );
}
