import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { PackageOpen, PackagePlus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StockDialog } from "@/components/patient/StockDialog";
import { useCaregiverOverview } from "@/components/caregiver/useOverview";
import { useMe } from "@/hooks/use-me";
import { caregiverOverviewQuery } from "@/lib/queries";
import { REFILL_STATUS } from "@/lib/med-refills";
import { formatYmd } from "@/lib/time";
import type { Medication } from "@/lib/doses";

export const Route = createFileRoute("/_authenticated/caregiver/refills")({
  loader: ({ context }) => context.queryClient.ensureQueryData(caregiverOverviewQuery(context.me.id)),
  component: CaregiverRefills,
});

function CaregiverRefills() {
  const me = useMe();
  const patients = useCaregiverOverview(me.id);
  const [filter, setFilter] = useState<"low" | "all">("low");
  const [stockMed, setStockMed] = useState<Medication | null>(null);
  const rows = patients
    .flatMap((p) => p.refills.map((r) => ({ p, r })))
    .filter(({ r }) => filter === "all" || ["low", "critical", "out"].includes(r.prediction.status))
    .sort((a, b) => (a.r.prediction.daysRemaining ?? 9999) - (b.r.prediction.daysRemaining ?? 9999));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Refill Management"
        description="Medicines running low across your patients. You can update stock only where the patient allowed it."
        actions={
          <Tabs value={filter} onValueChange={(v) => setFilter(v === "all" ? "all" : "low")}>
            <TabsList>
              <TabsTrigger value="low">Running low</TabsTrigger>
              <TabsTrigger value="all">All medicines</TabsTrigger>
            </TabsList>
          </Tabs>
        }
      />
      {rows.length === 0 ? (
        <EmptyState icon={PackageOpen} title="Nothing running low" description="All assigned patients have enough supply." />
      ) : (
        <div className="rounded-xl border bg-card shadow-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Patient</TableHead>
                <TableHead>Medicine</TableHead>
                <TableHead>Stock</TableHead>
                <TableHead>Days left</TableHead>
                <TableHead className="hidden md:table-cell">Refill by</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ p, r }) => (
                <TableRow key={r.medication.id}>
                  <TableCell>
                    <Link to="/caregiver/patients/$patientId" params={{ patientId: p.patient.id }} className="font-medium hover:text-primary">
                      {p.patient.full_name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    {r.medication.name} <span className="text-xs text-muted-foreground">{r.medication.dosage}</span>
                  </TableCell>
                  <TableCell>
                    {Number(r.medication.quantity_available)} {r.medication.unit}s
                  </TableCell>
                  <TableCell className="font-semibold">{r.prediction.daysRemaining ?? "—"}</TableCell>
                  <TableCell className="hidden md:table-cell">{r.prediction.refillDate ? formatYmd(r.prediction.refillDate) : "—"}</TableCell>
                  <TableCell>
                    <Badge variant={REFILL_STATUS[r.prediction.status].variant}>{REFILL_STATUS[r.prediction.status].label}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    {p.assignment.can_manage_stock ? (
                      <Button size="sm" variant="outline" onClick={() => setStockMed(r.medication)}>
                        <PackagePlus className="size-4" /> Update
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground">View only</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <StockDialog medication={stockMed} open={!!stockMed} onOpenChange={(o) => !o && setStockMed(null)} />
    </div>
  );
}
