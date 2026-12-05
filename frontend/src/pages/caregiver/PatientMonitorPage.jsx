import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, CalendarClock, Mail, Phone, Pill } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { StatCard } from "@/components/app/StatCard";
import { SectionCard } from "@/components/app/SectionCard";
import { DoseStatusBadge } from "@/components/app/DoseStatusBadge";
import { MedIcon } from "@/components/app/MedIcon";
import { EmptyState } from "@/components/app/EmptyState";
import { PageSkeleton } from "@/components/app/PageSkeleton";
import { AdherenceLineChart, TakenMissedChart } from "@/components/app/charts";
import { DoseCard } from "@/components/patient/DoseCard";
import { StockDialog } from "@/components/patient/StockDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { caregiverService } from "@/services/caregiverService";
import { extractErrorMessage } from "@/services/api";
import { summarizeAdherence } from "@/utils/adherence";
import { computeRefills, REFILL_STATUS } from "@/utils/medRefills";
import { expandDoses } from "@/utils/doses";
import { buildAnalytics } from "@/utils/analytics";
import { addDaysYmd, ageFrom, formatClock, formatDateTime, formatTimeOfDay, ymdInTz } from "@/utils/time";

export function PatientMonitorPage() {
  const { patientId } = useParams();
  const [assignment, setAssignment] = useState(null);
  const [medications, setMedications] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [stockMed, setStockMed] = useState(null);

  const load = useCallback(async () => {
    if (!patientId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await caregiverService.getPatientDetail(patientId, 35);
      setAssignment(data.assignment ?? null);
      setMedications(data.medications ?? []);
      setSchedules(data.schedules ?? []);
      setLogs(data.dose_logs ?? []);
    } catch (e) {
      setError(extractErrorMessage(e, "Failed to load patient details."));
      setAssignment(null);
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  useEffect(() => {
    load();
  }, [load]);

  const patient = assignment?.patient;
  const tz = patient?.timezone || "UTC";
  const today = useMemo(() => ymdInTz(new Date(), tz), [tz]);
  const todayDoses = useMemo(
    () => expandDoses({ medications, schedules, logs, fromYmd: today, toYmd: today, tz }),
    [medications, schedules, logs, today, tz],
  );
  const weekLogs = useMemo(() => {
    const start = addDaysYmd(today, -6);
    return logs.filter((l) => ymdInTz(new Date(l.scheduled_for), tz) >= start);
  }, [logs, today, tz]);
  const week = useMemo(() => summarizeAdherence(weekLogs), [weekLogs]);
  const refills = useMemo(() => computeRefills(medications, schedules, logs, today), [medications, schedules, logs, today]);
  const analytics = useMemo(() => buildAnalytics(logs, tz), [logs, tz]);

  if (loading) return <PageSkeleton />;

  if (error || !assignment || !patient) {
    return (
      <div className="space-y-4">
        <Link to="/caregiver/patients" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Back to patients
        </Link>
        <EmptyState
          icon={AlertTriangle}
          title="Patient not available"
          description={error || "This patient is not assigned to you or the assignment is inactive."}
        />
      </div>
    );
  }

  const age = ageFrom(patient.date_of_birth);
  const canStock = assignment.can_manage_stock;

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Link to="/caregiver/patients" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" /> Assigned patients
        </Link>
        <PageHeader
          title={patient.full_name}
          description={[assignment.relationship, age !== null ? `${age} yrs` : null, patient.phone, `Timezone: ${tz}`].filter(Boolean).join(" · ")}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {patient.phone && (
                <Button asChild size="sm" variant="outline">
                  <a href={`tel:${patient.phone}`}>
                    <Phone className="size-3.5" /> Call
                  </a>
                </Button>
              )}
              {patient.email && (
                <Button asChild size="sm" variant="outline">
                  <a href={`mailto:${patient.email}`}>
                    <Mail className="size-3.5" /> Email
                  </a>
                </Button>
              )}
              <Badge variant="outline">{canStock ? "Monitor + stock access" : "Monitor only"}</Badge>
            </div>
          }
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="7d adherence" value={week.rate === null ? "—" : `${week.rate}%`} tone={week.rate !== null && week.rate >= 85 ? "success" : "warning"} />
        <StatCard label="7d taken" value={week.taken} tone="success" />
        <StatCard label="7d missed" value={week.missed} tone={week.missed > 0 ? "danger" : "default"} />
        <StatCard label="Active medicines" value={medications.filter((m) => m.is_active).length} />
      </div>

      <Tabs defaultValue="today" className="space-y-4">
        <TabsList className="flex-wrap">
          <TabsTrigger value="today">Today&apos;s schedule</TabsTrigger>
          <TabsTrigger value="medicines">Medicines ({medications.length})</TabsTrigger>
          <TabsTrigger value="adherence">Adherence</TabsTrigger>
          <TabsTrigger value="activity">Recent activity</TabsTrigger>
          <TabsTrigger value="stock">Refill status</TabsTrigger>
        </TabsList>

        <TabsContent value="today">
          <SectionCard title="Today's doses" description="Read-only schedule view in patient's local timezone">
            {todayDoses.length === 0 ? (
              <EmptyState icon={CalendarClock} title="No doses scheduled today" description="This patient has no doses scheduled for today." />
            ) : (
              <div className="space-y-2.5">
                {todayDoses.map((d) => (
                  <DoseCard key={d.key} dose={d} tz={tz} readOnly onChanged={load} />
                ))}
              </div>
            )}
          </SectionCard>
        </TabsContent>

        <TabsContent value="medicines">
          {medications.length === 0 ? (
            <EmptyState icon={Pill} title="No medicines recorded" description="The patient has not added any medications yet." />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {medications.map((m) => {
                const ms = schedules.filter((s) => s.medication_id === m.id && s.is_active);
                return (
                  <div key={m.id} className="rounded-xl border border-border/70 bg-card p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <MedIcon category={m.category} unit={m.unit} />
                        <div>
                          <div className="font-semibold text-sm">{m.name}</div>
                          <div className="text-xs text-muted-foreground">
                            {[m.dosage, `${m.dose_quantity} ${m.unit} / dose`].filter(Boolean).join(" · ")}
                          </div>
                        </div>
                      </div>
                      <Badge variant={m.is_active ? "secondary" : "outline"}>{m.is_active ? "Active" : "Paused"}</Badge>
                    </div>
                    {m.instructions && <p className="text-xs text-muted-foreground">{m.instructions}</p>}
                    <div className="flex flex-wrap gap-1.5">
                      {ms.map((s) => (
                        <Badge key={s.id} variant="outline" className="text-xs font-normal">
                          {formatTimeOfDay(s.time_of_day)}
                        </Badge>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="adherence" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <SectionCard title="14-day adherence %">
              <AdherenceLineChart data={analytics.daily} />
            </SectionCard>
            <SectionCard title="Taken vs missed (daily)">
              <TakenMissedChart data={analytics.daily} />
            </SectionCard>
          </div>
        </TabsContent>

        <TabsContent value="activity">
          <SectionCard title="Recent dose activity" description="Latest 50 logged doses">
            {logs.length === 0 ? (
              <p className="text-sm text-muted-foreground">No logged doses yet.</p>
            ) : (
              <div className="divide-y divide-border/60">
                {logs.slice(0, 50).map((l) => {
                  const m = medications.find((x) => x.id === l.medication_id);
                  return (
                    <div key={l.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <div className="min-w-0">
                        <div className="font-medium truncate">{m?.name ?? "Medication"}</div>
                        <div className="text-xs text-muted-foreground">
                          Scheduled {formatDateTime(l.scheduled_for, tz)}
                          {l.actual_time && ` · Logged ${formatClock(l.actual_time, tz)}`}
                        </div>
                      </div>
                      <DoseStatusBadge status={l.status} />
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>
        </TabsContent>

        <TabsContent value="stock">
          <SectionCard
            title="Refill outlook"
            description={
              canStock
                ? "You have stock-management access for this patient. Dosage and schedule edits remain patient-only."
                : "Read-only stock view."
            }
          >
            <div className="divide-y divide-border/60">
              {refills.map(({ medication: m, prediction }) => {
                const badge = REFILL_STATUS[prediction.status];
                return (
                  <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <div className="flex items-center gap-2.5">
                      <MedIcon category={m.category} unit={m.unit} />
                      <div>
                        <div className="font-medium">{m.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {m.quantity_available} {m.unit} left ·{" "}
                          {prediction.daysRemaining === null ? "No active schedule" : `${prediction.daysRemaining}d remaining`}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={badge.variant}>{badge.label}</Badge>
                      {canStock && (
                        <Button size="sm" variant="outline" onClick={() => setStockMed(m)}>
                          Update stock
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </SectionCard>
        </TabsContent>
      </Tabs>

      {stockMed && <StockDialog medication={stockMed} open={!!stockMed} onOpenChange={(o) => !o && setStockMed(null)} onDone={load} />}
    </div>
  );
}
