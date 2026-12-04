import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { AlertTriangle, Calculator, CalendarClock, PackageCheck, PackageOpen, PackagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/app/PageHeader";
import { SectionCard } from "@/components/app/SectionCard";
import { StatCard } from "@/components/app/StatCard";
import { EmptyState } from "@/components/app/EmptyState";
import { MedIcon } from "@/components/app/MedIcon";
import { StockDialog } from "@/components/patient/StockDialog";
import { ensurePatientData, usePatientData } from "@/components/patient/hooks";
import { computeRefills, HISTORY_WINDOW_DAYS, REFILL_STATUS } from "@/lib/med-refills";
import { useMe, useMyTz } from "@/hooks/use-me";
import { stockAdjustmentsQuery } from "@/lib/queries";
import { formatDateTime, formatYmd, ymdInTz } from "@/lib/time";
import type { Medication } from "@/lib/doses";

export const Route = createFileRoute("/_authenticated/patient/refills")({
  loader: ({ context }) =>
    Promise.all([ensurePatientData(context.queryClient, context.me.id), context.queryClient.ensureQueryData(stockAdjustmentsQuery(context.me.id))]),
  component: RefillsPage,
});

function RefillsPage() {
  const me = useMe();
  const tz = useMyTz();
  const { medications, schedules, logs } = usePatientData(me.id);
  const { data: adjustments } = useSuspenseQuery(stockAdjustmentsQuery(me.id));
  const today = ymdInTz(new Date(), tz);
  const refills = useMemo(
    () =>
      computeRefills(medications, schedules, logs, today).sort(
        (a, b) => (a.prediction.daysRemaining ?? 9999) - (b.prediction.daysRemaining ?? 9999),
      ),
    [medications, schedules, logs, today],
  );
  const [stockMed, setStockMed] = useState<Medication | null>(null);
  const medName = new Map(medications.map((m) => [m.id, m]));
  const low = refills.filter((r) => r.prediction.status === "low").length;
  const critical = refills.filter((r) => r.prediction.status === "critical" || r.prediction.status === "out").length;
  const nextRefill = refills.filter((r) => r.prediction.refillDate).sort((a, b) => (a.prediction.refillDate ?? "").localeCompare(b.prediction.refillDate ?? ""))[0];
  const example = refills.find((r) => r.prediction.daysRemaining !== null);

  return (
    <div className="space-y-6">
      <PageHeader title="Refill Prediction" description="Know when each medicine runs out — before it does." />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Tracked medicines" value={refills.length} icon={PackageCheck} tone="primary" />
        <StatCard label="Running low" value={low} icon={PackageOpen} tone="warning" />
        <StatCard label="Refill now" value={critical} icon={AlertTriangle} tone="danger" />
        <StatCard
          label="Next refill"
          value={nextRefill?.prediction.refillDate ? formatYmd(nextRefill.prediction.refillDate) : "—"}
          icon={CalendarClock}
          tone="teal"
          hint={nextRefill?.medication.name}
        />
      </div>

      {refills.length === 0 ? (
        <EmptyState icon={PackageOpen} title="No active medicines" description="Add medicines with a starting quantity to see refill predictions." />
      ) : (
        <SectionCard title="Refill prediction dashboard" bodyClassName="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Medicine</TableHead>
                <TableHead>Stock</TableHead>
                <TableHead className="hidden lg:table-cell">Daily use</TableHead>
                <TableHead>Supply left</TableHead>
                <TableHead className="hidden md:table-cell">Runs out</TableHead>
                <TableHead>Refill by</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {refills.map(({ medication: m, prediction: p }) => {
                const pct = Number(m.initial_quantity) > 0 ? Math.min(100, (Number(m.quantity_available) / Number(m.initial_quantity)) * 100) : 0;
                return (
                  <TableRow key={m.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <MedIcon category={m.category} className="size-9" />
                        <div className="min-w-0">
                          <p className="font-medium">{m.name}</p>
                          <Badge variant={REFILL_STATUS[p.status].variant} className="mt-0.5">
                            {REFILL_STATUS[p.status].label}
                          </Badge>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="min-w-28">
                      <p className="font-medium">
                        {Number(m.quantity_available)} <span className="text-xs text-muted-foreground">{m.unit}s</span>
                      </p>
                      <Progress value={pct} className="mt-1 h-1.5" />
                    </TableCell>
                    <TableCell className="hidden text-sm lg:table-cell">
                      <p>{p.dailyUse || "—"}/day</p>
                      <p className="text-xs text-muted-foreground">
                        {p.basis === "observed" ? `observed over ${HISTORY_WINDOW_DAYS} days` : p.basis === "scheduled" ? "from your schedule" : "no schedule"}
                      </p>
                    </TableCell>
                    <TableCell className="font-semibold">{p.daysRemaining === null ? "—" : `${p.daysRemaining} days`}</TableCell>
                    <TableCell className="hidden md:table-cell">{p.depletionDate ? formatYmd(p.depletionDate) : "—"}</TableCell>
                    <TableCell className="font-medium">{p.refillDate ? formatYmd(p.refillDate) : "—"}</TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="outline" onClick={() => setStockMed(m)}>
                        <PackagePlus className="size-4" /> Update stock
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </SectionCard>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="How the prediction works" description="Transparent arithmetic — no guesswork">
          <div className="flex gap-3 text-sm">
            <Calculator className="mt-0.5 size-4 shrink-0 text-primary" />
            <div className="space-y-2 text-muted-foreground">
              <p>
                <span className="font-medium text-foreground">Daily use</span> = units actually taken over the last {HISTORY_WINDOW_DAYS} days ÷ {HISTORY_WINDOW_DAYS} (once there's a week of
                history), otherwise units per dose × scheduled doses per day. Missed doses therefore stretch your supply.
              </p>
              <p>
                <span className="font-medium text-foreground">Days left</span> = current stock ÷ daily use. <span className="font-medium text-foreground">Refill by</span> = run-out date minus
                each medicine's refill lead time.
              </p>
              <p className="rounded-lg bg-muted p-3 text-foreground">
                Example: 60 tablets at 2 tablets per day = 30 days of supply.
                {example && example.prediction.daysRemaining !== null && (
                  <>
                    {" "}
                    Your {example.medication.name}: {Number(example.medication.quantity_available)} ÷ {example.prediction.dailyUse} = {example.prediction.daysRemaining} days.
                  </>
                )}
              </p>
              <p>Low-stock alerts are sent when the remaining supply at your scheduled rate drops to a medicine's alert threshold.</p>
            </div>
          </div>
        </SectionCard>
        <SectionCard title="Refill & stock history">
          {adjustments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No stock changes yet.</p>
          ) : (
            <ul className="max-h-80 divide-y overflow-y-auto">
              {adjustments.slice(0, 40).map((a) => (
                <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{medName.get(a.medication_id)?.name ?? "Medicine"}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {a.reason === "initial" ? "Starting stock" : a.reason === "refill" ? "Refill" : "Manual adjustment"} · {formatDateTime(a.created_at, tz)}
                      {a.note ? ` · ${a.note}` : ""}
                    </p>
                  </div>
                  <span className={Number(a.change_amount) > 0 ? "font-semibold text-success" : "font-semibold text-destructive"}>
                    {Number(a.change_amount) > 0 ? "+" : ""}
                    {Number(a.change_amount)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>

      <StockDialog medication={stockMed} open={!!stockMed} onOpenChange={(o) => !o && setStockMed(null)} />
    </div>
  );
}
