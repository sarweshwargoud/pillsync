import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, CalendarClock, Mail, Pencil, Phone, Pill, Plus, ScanLine, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { StatCard } from "@/components/app/StatCard";
import { SectionCard } from "@/components/app/SectionCard";
import { DoseStatusBadge } from "@/components/app/DoseStatusBadge";
import { MedIcon } from "@/components/app/MedIcon";
import { EmptyState } from "@/components/app/EmptyState";
import { PageSkeleton } from "@/components/app/PageSkeleton";
import { AdherenceLineChart, TakenMissedChart } from "@/components/app/charts";
import { DoseCard } from "@/components/patient/DoseCard";
import { MedicationFormDialog } from "@/components/patient/MedicationFormDialog";
import { StockDialog } from "@/components/patient/StockDialog";
import { ScanPrescriptionPage } from "@/pages/patient/ScanPrescriptionPage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { caregiverService } from "@/services/caregiverService";
import { extractErrorMessage } from "@/services/api";
import { summarizeAdherence } from "@/utils/adherence";
import { computeRefills, REFILL_STATUS } from "@/utils/medRefills";
import { expandDoses } from "@/utils/doses";
import { buildAnalytics } from "@/utils/analytics";
import { hasCaregiverPermission, PERMISSION_LABEL } from "@/utils/permissions";
import { addDaysYmd, ageFrom, formatClock, formatDateTime, formatTimeOfDay, ymdInTz } from "@/utils/time";

export function PatientMonitorPage() {
  const { patientId } = useParams();
  const [assignment, setAssignment] = useState(null);
  const [medications, setMedications] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState("today");
  const [stockMed, setStockMed] = useState(null);
  const [medDialog, setMedDialog] = useState({ open: false, med: null });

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
    void load();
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
        <Link to="/caregiver/dashboard" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Back to Caregiver Dashboard
        </Link>
        <EmptyState
          icon={AlertTriangle}
          title="Patient not available"
          description={error || "This patient is not assigned to you or access was revoked."}
        />
      </div>
    );
  }

  const age = ageFrom(patient.date_of_birth);
  const canAddMed = hasCaregiverPermission(assignment, "add_medications");
  const canEditMed = hasCaregiverPermission(assignment, "edit_medications");
  const canUploadRx = hasCaregiverPermission(assignment, "upload_prescriptions");
  const canScanRx = hasCaregiverPermission(assignment, "scan_medicines");
  const canLogDoses = hasCaregiverPermission(assignment, "log_doses");
  const canViewHistory = hasCaregiverPermission(assignment, "view_history");
  const canViewAnalytics = hasCaregiverPermission(assignment, "view_analytics");
  const canStock = hasCaregiverPermission(assignment, "manage_refills");
  const showScanTab = canUploadRx || canScanRx || canAddMed;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/40 bg-primary-soft/50 px-4 py-3">
        <div className="space-y-0.5">
          <p className="text-sm font-semibold text-foreground">
            Managing medicines for: <span className="text-primary">{patient.full_name}</span>
          </p>
          <p className="text-xs text-muted-foreground">
            Any medicines, prescriptions, or dose actions recorded here belong exclusively to {patient.full_name}.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to="/caregiver/dashboard">
            <ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Back to Caregiver Dashboard
          </Link>
        </Button>
      </div>

      <div className="space-y-2">
        <Link to="/caregiver/patients" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" /> Assigned patients
        </Link>
        <PageHeader
          title={patient.full_name}
          description={[assignment.relationship, age !== null ? `${age} yrs` : null, patient.phone, `Timezone: ${tz}`].filter(Boolean).join(" · ")}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {canAddMed && (
                <Button size="sm" onClick={() => setMedDialog({ open: true, med: null })}>
                  <Plus className="size-3.5" /> Add Medicine
                </Button>
              )}
              {(canUploadRx || canScanRx) && (
                <Button size="sm" variant="outline" onClick={() => setActiveTab("scan")}>
                  <ScanLine className="size-3.5" /> Scan / Upload Rx
                </Button>
              )}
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
            </div>
          }
        />
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5 text-primary" /> Granted:
          </span>
          {(assignment.permissions || []).slice(0, 6).map((p) => (
            <Badge key={p} variant="secondary" className="text-[11px] font-normal">
              {PERMISSION_LABEL[p] || p}
            </Badge>
          ))}
          {(assignment.permissions || []).length > 6 && (
            <Badge variant="outline" className="text-[11px] font-normal">
              +{assignment.permissions.length - 6} more
            </Badge>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="7d adherence" value={week.rate === null ? "—" : `${week.rate}%`} tone={week.rate !== null && week.rate >= 85 ? "success" : "warning"} />
        <StatCard label="7d taken" value={week.taken} tone="success" />
        <StatCard label="7d missed" value={week.missed} tone={week.missed > 0 ? "danger" : "default"} />
        <StatCard label="Active medicines" value={medications.filter((m) => m.is_active).length} />
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="flex-wrap">
          <TabsTrigger value="today">Today&apos;s schedule</TabsTrigger>
          <TabsTrigger value="medicines">Medicines ({medications.length})</TabsTrigger>
          {showScanTab && <TabsTrigger value="scan">Scan &amp; Upload Rx</TabsTrigger>}
          {canViewAnalytics && <TabsTrigger value="adherence">Adherence</TabsTrigger>}
          {canViewHistory && <TabsTrigger value="activity">Recent activity</TabsTrigger>}
          <TabsTrigger value="stock">Refill status</TabsTrigger>
        </TabsList>

        <TabsContent value="today">
          <SectionCard
            title="Today's doses"
            description={
              canLogDoses
                ? `Schedule in ${patient.full_name}'s local timezone — you can mark doses as Taken, Missed, or Snoozed.`
                : "Read-only schedule view in patient's local timezone"
            }
          >
            {todayDoses.length === 0 ? (
              <EmptyState icon={CalendarClock} title="No doses scheduled today" description="This patient has no doses scheduled for today." />
            ) : (
              <div className="space-y-2.5">
                {todayDoses.map((d) => (
                  <DoseCard key={d.key} dose={d} tz={tz} readOnly={!canLogDoses} onChanged={load} />
                ))}
              </div>
            )}
          </SectionCard>
        </TabsContent>

        <TabsContent value="medicines">
          {medications.length === 0 ? (
            <EmptyState
              icon={Pill}
              title="No medicines recorded"
              description={canAddMed ? `Add or scan a prescription to set up ${patient.full_name}'s medicines.` : "The patient has not added any medications yet."}
              action={
                canAddMed ? (
                  <Button onClick={() => setMedDialog({ open: true, med: null })}>
                    <Plus className="mr-1.5 size-4" /> Add Medicine for {patient.full_name}
                  </Button>
                ) : null
              }
            />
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
                      <div className="flex items-center gap-1.5">
                        <Badge variant={m.is_active ? "secondary" : "outline"}>{m.is_active ? "Active" : "Paused"}</Badge>
                        {canEditMed && (
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Edit ${m.name}`}
                            onClick={() => setMedDialog({ open: true, med: m })}
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                    {m.notes && <p className="text-xs text-muted-foreground">{m.notes}</p>}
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

        {showScanTab && (
          <TabsContent value="scan">
            <ScanPrescriptionPage
              embedded
              patientId={patient.id}
              patientName={patient.full_name}
              canUpload={canUploadRx}
              canScan={canScanRx}
              canAddMed={canAddMed}
              onMedicationSaved={load}
            />
          </TabsContent>
        )}

        {canViewAnalytics && (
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
        )}

        {canViewHistory && (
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
        )}

        <TabsContent value="stock">
          <SectionCard
            title="Refill outlook"
            description={
              canStock
                ? "You have refill & stock management permission for this patient. Prescribed dosages remain patient-only."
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

      <MedicationFormDialog
        open={medDialog.open}
        onOpenChange={(o) => setMedDialog((s) => ({ ...s, open: o }))}
        patientId={patient.id}
        patientName={patient.full_name}
        medication={medDialog.med}
        schedules={medDialog.med ? schedules.filter((s) => s.medication_id === medDialog.med.id) : []}
        onSaved={load}
      />

      {stockMed && <StockDialog medication={stockMed} open={!!stockMed} onOpenChange={(o) => !o && setStockMed(null)} onDone={load} />}
    </div>
  );
}
