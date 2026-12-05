import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Package } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { SectionCard } from "@/components/app/SectionCard";
import { EmptyState } from "@/components/app/EmptyState";
import { PageSkeleton } from "@/components/app/PageSkeleton";
import { MedIcon } from "@/components/app/MedIcon";
import { StockDialog } from "@/components/patient/StockDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCaregiverOverview } from "@/hooks/useCaregiverOverview";
import { REFILL_STATUS } from "@/utils/medRefills";
import { formatYmd } from "@/utils/time";

export function CaregiverRefillsPage() {
  const { patients, loading, error, reload } = useCaregiverOverview(14);
  const [filter, setFilter] = useState("low");
  const [stockMed, setStockMed] = useState(null);

  const rows = useMemo(() => {
    const out = patients.flatMap((p) =>
      p.refills.map((r) => ({ patient: p.patient, canStock: p.assignment.can_manage_stock, ...r })),
    );
    return out
      .filter((r) => filter === "all" || ["low", "critical", "out"].includes(r.prediction.status))
      .sort((a, b) => (a.prediction.daysRemaining ?? 9999) - (b.prediction.daysRemaining ?? 9999));
  }, [patients, filter]);

  if (loading) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader title="Patient refills" description="Refill readiness across all assigned patients." />

      <Tabs value={filter} onValueChange={setFilter}>
        <TabsList>
          <TabsTrigger value="low">Attention needed</TabsTrigger>
          <TabsTrigger value="all">All medicines</TabsTrigger>
        </TabsList>
      </Tabs>

      {error ? (
        <EmptyState icon={Package} title="Could not load refills" description={error} />
      ) : rows.length === 0 ? (
        <EmptyState icon={Package} title="All stocked" description="No patients are currently running low on medicines." />
      ) : (
        <SectionCard>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Patient</TableHead>
                <TableHead>Medicine</TableHead>
                <TableHead>Stock</TableHead>
                <TableHead>Days left</TableHead>
                <TableHead>Refill by</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const badge = REFILL_STATUS[r.prediction.status];
                return (
                  <TableRow key={r.medication.id}>
                    <TableCell className="font-medium">
                      <Link to={`/caregiver/patients/${r.patient.id}`} className="hover:underline">
                        {r.patient.full_name}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <MedIcon category={r.medication.category} unit={r.medication.unit} className="size-8" />
                        <span>{r.medication.name}</span>
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {r.medication.quantity_available} {r.medication.unit}
                    </TableCell>
                    <TableCell className="text-xs">{r.prediction.daysRemaining ?? "—"}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {r.prediction.refillDate ? formatYmd(r.prediction.refillDate) : "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant={badge.variant}>{badge.label}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      {r.canStock ? (
                        <Button size="sm" variant="outline" onClick={() => setStockMed(r.medication)}>
                          Record refill
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">View only</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </SectionCard>
      )}

      {stockMed && <StockDialog medication={stockMed} open={!!stockMed} onOpenChange={(o) => !o && setStockMed(null)} onDone={reload} />}
    </div>
  );
}
