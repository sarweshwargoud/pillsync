import { useCallback, useEffect, useMemo, useState } from "react";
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
import { PageSkeleton } from "@/components/app/PageSkeleton";
import { StockDialog } from "@/components/patient/StockDialog";
import { usePatientData } from "@/hooks/usePatientData";
import { usePreferences } from "@/context/PreferencesContext";
import { useMe, useMyTz } from "@/hooks/useMe";
import { refillService } from "@/services/medicationService";
import { computeRefills, HISTORY_WINDOW_DAYS, REFILL_STATUS } from "@/utils/medRefills";
import { formatDateTime, formatYmd, ymdInTz } from "@/utils/time";

export function RefillsPage() {
  const me = useMe();
  const tz = useMyTz();
  const { t } = usePreferences();
  const { medications, schedules, logs, loading, reload } = usePatientData(me?.id, 35);
  const [adjustments, setAdjustments] = useState([]);
  const [stockMed, setStockMed] = useState(null);

  const loadHistory = useCallback(async () => {
    if (!me?.id) return;
    try {
      const h = await refillService.history(me.id);
      setAdjustments(h);
    } catch {
      // ignore
    }
  }, [me?.id]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const today = ymdInTz(new Date(), tz);
  const refills = useMemo(
    () =>
      computeRefills(medications, schedules, logs, today).sort(
        (a, b) => (a.prediction.daysRemaining ?? 9999) - (b.prediction.daysRemaining ?? 9999),
      ),
    [medications, schedules, logs, today],
  );

  if (loading && medications.length === 0) return <PageSkeleton />;

  const medName = new Map(medications.map((m) => [m.id, m]));
  const low = refills.filter((r) => r.prediction.status === "low").length;
  const critical = refills.filter((r) => r.prediction.status === "critical" || r.prediction.status === "out").length;
  const nextRefill = refills.filter((r) => r.prediction.refillDate).sort((a, b) => (a.prediction.refillDate ?? "").localeCompare(b.prediction.refillDate ?? ""))[0];
  const example = refills.find((r) => r.prediction.daysRemaining !== null);

  return (
    <div className="space-y-6">
      <PageHeader title={t("page.refillsTitle")} description={t("page.refillsDesc")} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={t("dash.activeMeds")} value={refills.length} icon={PackageCheck} tone="primary" />
        <StatCard label={t("refill.low")} value={low} icon={PackageOpen} tone="warning" />
        <StatCard label={t("refill.critical")} value={critical} icon={AlertTriangle} tone="danger" />
        <StatCard
          label={t("dash.refillBy")}
          value={nextRefill?.prediction.refillDate ? formatYmd(nextRefill.prediction.refillDate) : "—"}
          icon={CalendarClock}
          tone="teal"
          hint={nextRefill?.medication.name}
        />
      </div>

      {refills.length === 0 ? (
        <EmptyState icon={PackageOpen} title="No active medicines" description="Add medicines with a starting quantity to see refill predictions." />
      ) : (
        <SectionCard title={t("refills.tableTitle")} bodyClassName="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("refills.colMedicine")}</TableHead>
                <TableHead>{t("refills.colStock")}</TableHead>
                <TableHead className="hidden lg:table-cell">{t("refills.colDailyUse")}</TableHead>
                <TableHead>{t("refills.colSupplyLeft")}</TableHead>
                <TableHead className="hidden md:table-cell">{t("refills.colRunsOut")}</TableHead>
                <TableHead>{t("refills.colRefillBy")}</TableHead>
                <TableHead className="text-right">{t("refills.colAction")}</TableHead>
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
                            {t(`refill.${p.status}`, REFILL_STATUS[p.status].label)}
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
                        {p.confidence && ` · ${p.confidence} confidence`}
                      </p>
                    </TableCell>
                    <TableCell className="font-semibold">{p.daysRemaining === null ? "—" : `${p.daysRemaining} ${t("dash.days")}`}</TableCell>
                    <TableCell className="hidden md:table-cell">{p.depletionDate ? formatYmd(p.depletionDate) : "—"}</TableCell>
                    <TableCell className="font-medium">{p.refillDate ? formatYmd(p.refillDate) : "—"}</TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="outline" onClick={() => setStockMed(m)}>
                        <PackagePlus className="size-4" /> {t("refills.updateStock")}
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
        <SectionCard title={t("refills.howItWorks")} description={t("refills.howItWorksDesc")}>
          <div className="flex gap-3 text-sm">
            <Calculator className="mt-0.5 size-4 shrink-0 text-primary" />
            <div className="space-y-2 text-muted-foreground">
              <p>
                <span className="font-medium text-foreground">Daily use</span> = units actually taken over the last {HISTORY_WINDOW_DAYS} days ÷ {HISTORY_WINDOW_DAYS} (once there's a week of history), otherwise units per dose × scheduled doses per day. Missed doses therefore stretch your supply.
              </p>
              <p>
                <span className="font-medium text-foreground">Days left</span> = current stock ÷ daily use. <span className="font-medium text-foreground">Refill by</span> = run-out date minus each medicine's refill lead time.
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
        <SectionCard title={t("refills.historyTitle")}>
          {adjustments.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("refills.noHistory")}</p>
          ) : (
            <ul className="max-h-80 divide-y overflow-y-auto">
              {adjustments.slice(0, 40).map((a) => (
                <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{medName.get(a.medication_id)?.name ?? t("refills.colMedicine")}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {a.reason === "initial" ? t("refills.reasonInitial") : a.reason === "refill" ? t("refills.reasonRefill") : t("refills.reasonManual")} · {formatDateTime(a.created_at, tz)}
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

      <StockDialog
        medication={stockMed}
        open={!!stockMed}
        onOpenChange={(o) => !o && setStockMed(null)}
        onDone={async () => {
          await reload();
          await loadHistory();
        }}
      />
    </div>
  );
}
