import { useMemo, useState } from "react";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft, CalendarDays, CheckCircle2, Lock, Mail, PackagePlus, Phone, TrendingUp, XCircle } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SectionCard } from "@/components/app/SectionCard";
import { StatCard } from "@/components/app/StatCard";
import { MedIcon } from "@/components/app/MedIcon";
import { EmptyState } from "@/components/app/EmptyState";
import { DoseStatusBadge } from "@/components/app/DoseStatusBadge";
import { AdherenceLineChart, TakenMissedChart } from "@/components/app/charts";
import { DoseCard } from "@/components/patient/DoseCard";
import { StockDialog } from "@/components/patient/StockDialog";
import { ensurePatientData, usePatientData } from "@/components/patient/hooks";
import { initials } from "@/components/caregiver/PatientCard";
import { useMe } from "@/hooks/use-me";
import { caregiverOverviewQuery } from "@/lib/queries";
import { expandDoses, type DoseStatus, type Medication } from "@/lib/doses";
import { summarizeAdherence } from "@/lib/adherence";
import { buildAnalytics } from "@/lib/analytics";
import { computeRefills, REFILL_STATUS } from "@/lib/med-refills";
import { CATEGORY_LABEL, FOOD_LABEL, WEEKDAYS } from "@/lib/constants";
import { addDaysYmd, ageFrom, formatDateTime, formatTimeOfDay, formatYmd, ymdInTz } from "@/lib/time";

export const Route = createFileRoute("/_authenticated/caregiver/patients/$patientId")({
  loader: async ({ context, params }) => {
    const overview = await context.queryClient.ensureQueryData(caregiverOverviewQuery(context.me.id));
    if (!overview.assignments.some((a) => a.patient_id === params.patientId)) throw notFound();
    await ensurePatientData(context.queryClient, params.patientId, 35);
  },
  notFoundComponent: () => (
    <EmptyState
      icon={Lock}
      title="Patient not available"
      description="This patient isn't assigned to you, so their records can't be shown."
      action={
        <Button asChild>
          <Link to="/caregiver/patients">Back to my patients</Link>
        </Button>
      }
    />
  ),
  component: PatientMonitor,
});

function PatientMonitor() {
  const { patientId } = Route.useParams();
  const me = useMe();
  const { data: overview } = useSuspenseQuery(caregiverOverviewQuery(me.id));
  const assignment = overview.assignments.find((a) => a.patient_id === patientId);
  const patient = assignment?.patient;
  const tz = patient?.timezone || "UTC";
  const { medications, schedules, logs } = usePatientData(patientId, 35);
  const today = ymdInTz(new Date(), tz);
  const [stockMed, setStockMed] = useState<Medication | null>(null);

  const todayDoses = useMemo(() => expandDoses({ medications, schedules, logs, fromYmd: today, toYmd: today, tz }), [medications, schedules, logs, today, tz]);
  const analytics = useMemo(() => buildAnalytics(logs, tz), [logs, tz]);
  const week = summarizeAdherence(logs.filter((l) => ymdInTz(new Date(l.scheduled_for), tz) >= addDaysYmd(today, -6)));
  const refills = useMemo(() => computeRefills(medications, schedules, logs, today), [medications, schedules, logs, today]);
  const canStock = assignment?.can_manage_stock ?? false;
  const medName = new Map(medications.map((m) => [m.id, m.name]));
  const missed = logs.filter((l) => l.status === "missed").slice(0, 15);

  if (!patient || !assignment) return null;
  const age = ageFrom(patient.date_of_birth);

  return (
    <div className="space-y-6">
      <Link to="/caregiver/patients" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> My patients
      </Link>
      <div className="grid gap-4 rounded-2xl border bg-card p-6 shadow-card md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-center">
        <Avatar className="size-16">
          <AvatarFallback className="bg-gradient-brand text-lg font-semibold text-primary-foreground">{initials(patient.full_name)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">{patient.full_name}</h1>
          <p className="text-sm text-muted-foreground">
            {age !== null ? `${age} years` : "Age not set"} · {assignment.relationship ?? "Patient"} · assigned {formatYmd(assignment.assigned_at.slice(0, 10), { month: "short", day: "numeric", year: "numeric" })}
          </p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span className="flex items-center gap-1">
              <Mail className="size-3.5" /> {patient.email}
            </span>
            {patient.phone && (
              <span className="flex items-center gap-1">
                <Phone className="size-3.5" /> {patient.phone}
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-col items-start gap-1.5 md:items-end">
          <Badge variant={canStock ? "teal" : "muted"}>{canStock ? "You can update stock" : "View only"}</Badge>
          <p className="max-w-56 text-xs text-muted-foreground md:text-right">Prescriptions and doses can only be changed by the patient.</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Active medicines" value={medications.filter((m) => m.is_active).length} icon={CalendarDays} tone="primary" />
        <StatCard label="Taken today" value={todayDoses.filter((d) => d.status === "taken").length} icon={CheckCircle2} tone="success" hint={`of ${todayDoses.length} doses`} />
        <StatCard label="Missed today" value={todayDoses.filter((d) => d.status === "missed").length} icon={XCircle} tone="danger" />
        <StatCard label="7-day adherence" value={week.rate === null ? "—" : `${week.rate}%`} icon={TrendingUp} tone="violet" />
      </div>

      <Tabs defaultValue="today">
        <TabsList className="flex-wrap">
          <TabsTrigger value="today">Daily dose status</TabsTrigger>
          <TabsTrigger value="medicines">Medicines & schedule</TabsTrigger>
          <TabsTrigger value="adherence">Adherence history</TabsTrigger>
          <TabsTrigger value="activity">Activity timeline</TabsTrigger>
          <TabsTrigger value="stock">Refills</TabsTrigger>
        </TabsList>

        <TabsContent value="today" className="mt-4 space-y-3">
          {todayDoses.length === 0 ? (
            <EmptyState icon={CalendarDays} title="No doses scheduled today" />
          ) : (
            todayDoses.map((d) => <DoseCard key={d.key} dose={d} patientId={patientId} tz={tz} readOnly />)
          )}
        </TabsContent>

        <TabsContent value="medicines" className="mt-4">
          <div className="grid gap-4 md:grid-cols-2">
            {medications.map((m) => (
              <div key={m.id} className="rounded-xl border bg-card p-4 shadow-card">
                <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
                  <MedIcon category={m.category} />
                  <div className="min-w-0">
                    <div className="truncate font-semibold">
                      {m.name} {!m.is_active && <Badge variant="muted">Paused</Badge>}
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {m.dosage} · {m.dose_quantity} {m.unit} · {CATEGORY_LABEL[m.category]}
                    </p>
                  </div>
                </div>
                <ul className="mt-3 space-y-1 text-sm">
                  {schedules
                    .filter((s) => s.medication_id === m.id)
                    .map((s) => (
                      <li key={s.id} className="text-muted-foreground">
                        {formatTimeOfDay(s.time_of_day)} · {s.days_of_week.length === 7 ? "every day" : s.days_of_week.map((d) => WEEKDAYS[d]).join(", ")}
                      </li>
                    ))}
                </ul>
                <p className="mt-2 text-xs text-muted-foreground">{FOOD_LABEL[m.food_instructions]}</p>
              </div>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="adherence" className="mt-4 grid gap-6 lg:grid-cols-2">
          <SectionCard title="Weekly adherence" description="Taken vs missed, last 8 weeks">
            <TakenMissedChart data={analytics.weekly} />
          </SectionCard>
          <SectionCard title="Daily adherence" description="Last 14 days">
            <AdherenceLineChart data={analytics.daily} />
          </SectionCard>
          <SectionCard title="Missed-dose tracking" className="lg:col-span-2">
            {missed.length === 0 ? (
              <p className="text-sm text-muted-foreground">No missed doses recorded.</p>
            ) : (
              <ul className="divide-y">
                {missed.map((l) => (
                  <li key={l.id} className="flex items-center justify-between py-2 text-sm">
                    <span>
                      {medName.get(l.medication_id)} <span className="text-muted-foreground">· {formatDateTime(l.scheduled_for, tz)}</span>
                    </span>
                    <DoseStatusBadge status="missed" />
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </TabsContent>

        <TabsContent value="activity" className="mt-4">
          <SectionCard title="Medication activity timeline">
            <ol className="relative space-y-4 border-l pl-5">
              {logs.slice(0, 30).map((l) => (
                <li key={l.id} className="relative">
                  <span className="absolute -left-[1.6rem] top-1 size-2.5 rounded-full bg-primary ring-4 ring-card" />
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium">{medName.get(l.medication_id)}</p>
                    <DoseStatusBadge status={l.status as DoseStatus} />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Scheduled {formatDateTime(l.scheduled_for, tz)}
                    {l.actual_time && ` · taken ${formatDateTime(l.actual_time, tz)}`}
                  </p>
                </li>
              ))}
              {logs.length === 0 && <li className="text-sm text-muted-foreground">No activity yet.</li>}
            </ol>
          </SectionCard>
        </TabsContent>

        <TabsContent value="stock" className="mt-4">
          <div className="grid gap-4 md:grid-cols-2">
            {refills.map(({ medication: m, prediction: p }) => (
              <div key={m.id} className="rounded-xl border bg-card p-4 shadow-card">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{m.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {Number(m.quantity_available)} {m.unit}s · {p.daysRemaining ?? "—"} days left
                    </p>
                  </div>
                  <Badge variant={REFILL_STATUS[p.status].variant}>{REFILL_STATUS[p.status].label}</Badge>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  Runs out {p.depletionDate ? formatYmd(p.depletionDate) : "—"} · refill by {p.refillDate ? formatYmd(p.refillDate) : "—"}
                </p>
                {canStock && (
                  <Button size="sm" variant="outline" className="mt-3" onClick={() => setStockMed(m)}>
                    <PackagePlus className="size-4" /> Update stock
                  </Button>
                )}
              </div>
            ))}
          </div>
        </TabsContent>
      </Tabs>

      <StockDialog medication={stockMed} open={!!stockMed} onOpenChange={(o) => !o && setStockMed(null)} />
    </div>
  );
}
