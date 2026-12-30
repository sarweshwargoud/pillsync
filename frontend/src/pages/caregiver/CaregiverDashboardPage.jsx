import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { TrendingUp, AlertTriangle, Bell, Bot, CalendarClock, CalendarPlus, ChevronRight, Package, Sparkles, UserPlus, Users } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { StatCard } from "@/components/app/StatCard";
import { SectionCard } from "@/components/app/SectionCard";
import { EmptyState } from "@/components/app/EmptyState";
import { PageSkeleton } from "@/components/app/PageSkeleton";
import { DoseStatusBadge } from "@/components/app/DoseStatusBadge";
import { AddPatientDialog } from "@/components/caregiver/AddPatientDialog";
import { CaregiverInvitationsSection } from "@/components/caregiver/CaregiverInvitationsSection";
import { PatientCard } from "@/components/caregiver/PatientCard";
import { Button } from "@/components/ui/button";
import { useCaregiverOverview } from "@/hooks/useCaregiverOverview";
import { useNotifications } from "@/context/NotificationContext";
import { caregiverService } from "@/services/caregiverService";
import { buildGoogleCalendarUrl } from "@/utils/calendar";
import { formatClock, timeAgo } from "@/utils/time";

export function CaregiverDashboardPage() {
  const { patients, loading, error, reload } = useCaregiverOverview(14);
  const { notifications: notifRows } = useNotifications();
  const [summary, setSummary] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [inviteTick, setInviteTick] = useState(0);

  useEffect(() => {
    void caregiverService.getSummary().then(setSummary).catch(() => {});
  }, []);

  const stats = useMemo(() => {
    const rates = patients.map((p) => p.week.rate).filter((r) => r !== null);
    const avg = rates.length ? Math.round((rates.reduce((a, b) => a + b, 0) / rates.length) * 10) / 10 : null;
    const missedToday = patients.reduce((a, p) => a + p.missedToday, 0);
    const lowStock = patients.reduce((a, p) => a + p.lowStock.length, 0);
    return { avg, missedToday, lowStock };
  }, [patients]);

  const upcoming = useMemo(() => {
    const now = Date.now();
    return patients
      .flatMap((p) =>
        p.todayDoses
          .filter(
            (d) =>
              d.scheduledFor.getTime() >= now - 30 * 60_000 &&
              ["upcoming", "due", "overdue", "snoozed", "unconfirmed"].includes(d.status),
          )
          .map((d) => ({ patient: p.patient, tz: p.tz, dose: d })),
      )
      .sort((a, b) => a.dose.scheduledFor.getTime() - b.dose.scheduledFor.getTime())
      .slice(0, 6);
  }, [patients]);

  const recentAlerts = useMemo(
    () => (notifRows ?? []).filter((n) => n.notification_type === "missed_dose" || n.notification_type === "refill").slice(0, 5),
    [notifRows],
  );

  if (loading) return <PageSkeleton />;

  if (error) {
    return (
      <div>
        <PageHeader title="Caregiver Dashboard" />
        <EmptyState icon={Users} title="Could not load patients" description={error} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Caregiver Dashboard"
        description="Monitor adherence, unconfirmed doses, and refill risk across your assigned patients."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={() => setAddOpen(true)}>
              <UserPlus className="mr-1.5 h-3.5 w-3.5" /> Invite Patient
            </Button>
            <Link to="/caregiver/assistant">
              <Button variant="outline" size="sm">
                <Bot className="mr-1.5 h-3.5 w-3.5" /> Caregiver Assistant
              </Button>
            </Link>
            <Link to="/caregiver/alerts">
              <Button variant="outline" size="sm">
                <Bell className="mr-1.5 h-3.5 w-3.5" /> Alerts
              </Button>
            </Link>
          </div>
        }
      />

      {summary && (
        <div className="rounded-xl border bg-primary-soft/25 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Sparkles className="size-4 text-primary" /> {summary.summary_text}
            </p>
            <Link to="/caregiver/assistant" className="text-xs font-semibold text-primary hover:underline">
              Ask Caregiver AI →
            </Link>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Assigned patients" value={patients.length} icon={Users} />
        <StatCard label="Avg 7d adherence" icon={TrendingUp} value={stats.avg === null ? "—" : `${stats.avg}%`} tone={stats.avg !== null && stats.avg >= 85 ? "success" : "default"} />
        <StatCard label="Missed today" value={stats.missedToday} tone={stats.missedToday > 0 ? "danger" : "success"} icon={AlertTriangle} />
        <StatCard label="Low-stock medicines" value={stats.lowStock} tone={stats.lowStock > 0 ? "warning" : "default"} icon={Package} />
      </div>

      {patients.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No assigned patients yet"
          description="Send a patient invitation link by email or phone to connect."
          action={
            <Button type="button" onClick={() => setAddOpen(true)}>
              <UserPlus className="mr-1.5 size-4" /> Invite Patient
            </Button>
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Patients</h2>
              <Link to="/caregiver/patients" className="text-xs font-medium text-primary hover:underline">
                View all
              </Link>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-1 xl:grid-cols-2">
              {patients.map((p) => (
                <PatientCard key={p.patient.id} s={p} />
              ))}
            </div>
          </div>

          <div className="space-y-6">
            <SectionCard title="Upcoming doses" description="Next due across patients">
              {upcoming.length === 0 ? (
                <p className="text-xs text-muted-foreground">No upcoming doses remaining today.</p>
              ) : (
                <div className="space-y-2">
                  {upcoming.map((u) => (
                    <Link
                      key={u.dose.key}
                      to={`/caregiver/patients/${u.patient.id}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border/60 p-2.5 text-xs hover:bg-muted/40"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium">
                          {u.dose.medication.name} · {u.patient.full_name}
                        </div>
                        <div className="flex items-center gap-1.5 text-muted-foreground">
                          <CalendarClock className="h-3 w-3" /> {formatClock(u.dose.scheduledFor, u.tz)}
                        </div>
                      </div>
                      <DoseStatusBadge status={u.dose.status} />
                    </Link>
                  ))}
                </div>
              )}
            </SectionCard>

            <SectionCard
              title="Recent alerts"
              action={
                <Link to="/caregiver/alerts" className="inline-flex items-center text-xs font-medium text-primary hover:underline">
                  All alerts <ChevronRight className="ml-0.5 h-3.5 w-3.5" />
                </Link>
              }
            >
              {recentAlerts.length === 0 ? (
                <p className="text-xs text-muted-foreground">No missed-dose or refill alerts yet.</p>
              ) : (
                <div className="space-y-2">
                  {recentAlerts.map((n) => (
                    <div key={n.id} className="rounded-lg border border-border/60 p-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2 font-medium">
                        <span className="truncate">{n.title}</span>
                        <span className="shrink-0 text-muted-foreground">{timeAgo(n.created_at)}</span>
                      </div>
                      <p className="mt-0.5 text-muted-foreground">{n.message}</p>
                      <div className="mt-2">
                        <Button asChild variant="outline" size="sm" className="h-7 px-2.5 text-[11px]">
                          <a
                            href={buildGoogleCalendarUrl(n)}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Add ${n.title} to Google Calendar`}
                          >
                            <CalendarPlus className="size-3" /> Add to Calendar
                          </a>
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          </div>
        </div>
      )}

      <CaregiverInvitationsSection
        compact
        refreshTrigger={inviteTick}
        onChanged={async () => {
          await reload();
          void caregiverService.getSummary().then(setSummary).catch(() => {});
        }}
      />

      <AddPatientDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        onAssigned={async () => {
          setInviteTick((n) => n + 1);
          await reload();
          void caregiverService.getSummary().then(setSummary).catch(() => {});
        }}
      />
    </div>
  );
}
