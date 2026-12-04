import { useMemo, useState } from "react";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CalendarDays, FileText, Pencil, Utensils } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SectionCard } from "@/components/app/SectionCard";
import { MedIcon } from "@/components/app/MedIcon";
import { DoseStatusBadge } from "@/components/app/DoseStatusBadge";
import { MedicationFormDialog } from "@/components/patient/MedicationFormDialog";
import { ensurePatientData, usePatientData, useSignedUrl } from "@/components/patient/hooks";
import { computeRefills, REFILL_STATUS } from "@/lib/med-refills";
import { useMe, useMyTz } from "@/hooks/use-me";
import { prescriptionsQuery, stockAdjustmentsQuery } from "@/lib/queries";
import { summarizeAdherence } from "@/lib/adherence";
import { CATEGORY_LABEL, FOOD_LABEL, FREQUENCY_LABEL, WEEKDAYS } from "@/lib/constants";
import { formatDateTime, formatTimeOfDay, formatYmd, ymdInTz } from "@/lib/time";
import type { DoseStatus } from "@/lib/doses";

export const Route = createFileRoute("/_authenticated/patient/medicines/$medicationId")({
  loader: async ({ context, params }) => {
    const [meds] = await ensurePatientData(context.queryClient, context.me.id);
    if (!meds.some((m) => m.id === params.medicationId)) throw notFound();
  },
  notFoundComponent: () => (
    <div className="py-16 text-center">
      <p className="text-lg font-semibold">Medicine not found</p>
      <Button asChild variant="link">
        <Link to="/patient/medicines">Back to my medicines</Link>
      </Button>
    </div>
  ),
  component: MedicineDetail,
});

function MedicineDetail() {
  const { medicationId } = Route.useParams();
  const me = useMe();
  const tz = useMyTz();
  const { medications, schedules, logs } = usePatientData(me.id);
  const med = medications.find((m) => m.id === medicationId);
  const [edit, setEdit] = useState(false);
  const stock = useQuery(stockAdjustmentsQuery(me.id));
  const rx = useQuery(prescriptionsQuery(me.id));
  const img = useSignedUrl(med?.image_path);
  const today = ymdInTz(new Date(), tz);
  const mySchedules = schedules.filter((s) => s.medication_id === medicationId);
  const myLogs = logs.filter((l) => l.medication_id === medicationId);
  const refill = useMemo(() => (med ? computeRefills([med], mySchedules, myLogs, today)[0] : undefined), [med, mySchedules, myLogs, today]);
  const adherence = summarizeAdherence(myLogs);
  const prescription = rx.data?.find((p) => p.id === med?.prescription_id);
  const rxUrl = useSignedUrl(prescription?.file_path);

  if (!med) return null;

  return (
    <div className="space-y-6">
      <Link to="/patient/medicines" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> My medicines
      </Link>
      <div className="grid gap-4 rounded-2xl border bg-card p-6 shadow-card md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-center">
        <MedIcon category={med.category} imageUrl={img.data ?? null} className="size-16 rounded-2xl" unit={med.unit} />
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">{med.name}</h1>
          <p className="text-muted-foreground">
            {med.dosage} · {med.dose_quantity} {med.unit} per dose · {FREQUENCY_LABEL[med.frequency]}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge variant="info">{CATEGORY_LABEL[med.category]}</Badge>
            {!med.is_active && <Badge variant="muted">Paused</Badge>}
            {refill && <Badge variant={REFILL_STATUS[refill.prediction.status].variant}>{REFILL_STATUS[refill.prediction.status].label}</Badge>}
          </div>
        </div>
        <Button onClick={() => setEdit(true)}>
          <Pencil className="size-4" /> Edit
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <SectionCard title="Details" className="lg:col-span-2">
          <dl className="grid gap-4 sm:grid-cols-3">
            <Item label="Start date" value={formatYmd(med.start_date, { month: "short", day: "numeric", year: "numeric" })} />
            <Item label="End date" value={med.end_date ? formatYmd(med.end_date, { month: "short", day: "numeric", year: "numeric" }) : "Ongoing"} />
            <Item label="Food" value={FOOD_LABEL[med.food_instructions] ?? "Any time"} icon={<Utensils className="size-3.5" />} />
            <Item label="Stock" value={`${Number(med.quantity_available)} ${med.unit}s`} />
            <Item label="Runs out" value={refill?.prediction.depletionDate ? formatYmd(refill.prediction.depletionDate) : "—"} />
            <Item label="Refill by" value={refill?.prediction.refillDate ? formatYmd(refill.prediction.refillDate) : "—"} />
            <Item label="Adherence" value={adherence.rate === null ? "—" : `${adherence.rate}%`} />
            <Item label="Taken / missed" value={`${adherence.taken} / ${adherence.missed}`} />
            <Item label="Prescription" value={prescription ? prescription.file_name ?? "Linked" : "None"} icon={<FileText className="size-3.5" />} />
          </dl>
          {med.notes && <p className="mt-5 rounded-lg bg-muted p-3 text-sm">{med.notes}</p>}
          {rxUrl.data && (
            <Button asChild variant="outline" size="sm" className="mt-4">
              <a href={rxUrl.data} target="_blank" rel="noreferrer">
                <FileText className="size-4" /> Open prescription
              </a>
            </Button>
          )}
        </SectionCard>
        <SectionCard title="Schedule">
          {mySchedules.length === 0 ? (
            <p className="text-sm text-muted-foreground">Taken as needed — no reminders.</p>
          ) : (
            <ul className="space-y-3">
              {mySchedules.map((s) => (
                <li key={s.id} className="flex items-center gap-3">
                  <span className="grid size-9 place-items-center rounded-lg bg-primary-soft text-primary">
                    <CalendarDays className="size-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold">{formatTimeOfDay(s.time_of_day)}</p>
                    <p className="text-xs text-muted-foreground">
                      {s.days_of_week.length === 7 ? "Every day" : s.days_of_week.map((d) => WEEKDAYS[d]).join(", ")}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Recent doses">
          {myLogs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No doses recorded yet.</p>
          ) : (
            <ul className="divide-y">
              {myLogs.slice(0, 10).map((l) => (
                <li key={l.id} className="flex items-center justify-between py-2.5 text-sm">
                  <span>{formatDateTime(l.scheduled_for, tz)}</span>
                  <DoseStatusBadge status={l.status as DoseStatus} />
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
        <SectionCard title="Stock history">
          {(stock.data ?? []).filter((s) => s.medication_id === med.id).length === 0 ? (
            <p className="text-sm text-muted-foreground">No stock changes recorded.</p>
          ) : (
            <ul className="divide-y">
              {(stock.data ?? [])
                .filter((s) => s.medication_id === med.id)
                .slice(0, 10)
                .map((s) => (
                  <li key={s.id} className="flex items-center justify-between py-2.5 text-sm">
                    <span>
                      {s.reason === "initial" ? "Starting stock" : s.reason === "refill" ? "Refill" : "Manual adjustment"}
                      <span className="ml-2 text-xs text-muted-foreground">{formatDateTime(s.created_at, tz)}</span>
                    </span>
                    <span className={Number(s.change_amount) > 0 ? "font-semibold text-success" : "font-semibold text-destructive"}>
                      {Number(s.change_amount) > 0 ? "+" : ""}
                      {Number(s.change_amount)}
                    </span>
                  </li>
                ))}
            </ul>
          )}
        </SectionCard>
      </div>

      <MedicationFormDialog open={edit} onOpenChange={setEdit} patientId={me.id} medication={med} schedules={mySchedules} />
    </div>
  );
}

function Item({ label, value, icon }: { label: string; value: string; icon?: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 flex items-center gap-1.5 text-sm font-medium">
        {icon}
        {value}
      </dd>
    </div>
  );
}
