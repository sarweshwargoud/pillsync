import { useMemo, useState } from "react";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { SectionCard } from "@/components/app/SectionCard";
import { StatCard } from "@/components/app/StatCard";
import { EmptyState } from "@/components/app/EmptyState";
import { PageSkeleton } from "@/components/app/PageSkeleton";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCaregiverOverview } from "@/hooks/useCaregiverOverview";
import { summarizeAdherence } from "@/utils/adherence";
import { downloadText, toCsv } from "@/utils/csv";
import { addDaysYmd, formatDateTime, ymdInTz } from "@/utils/time";

export function CaregiverReportsPage() {
  const { patients, loading } = useCaregiverOverview(30);
  const [patientId, setPatientId] = useState("all");
  const [kind, setKind] = useState("adherence");
  const [period, setPeriod] = useState("weekly");

  const selected = useMemo(() => patients.filter((p) => patientId === "all" || p.patient.id === patientId), [patients, patientId]);
  const windowDays = period === "weekly" ? 7 : 30;

  const adherenceRows = useMemo(() => {
    const now = new Date();
    return selected.map((s) => {
      const start = addDaysYmd(ymdInTz(now, s.tz), -(windowDays - 1));
      const logs = s.logs.filter((l) => ymdInTz(new Date(l.scheduled_for), s.tz) >= start);
      const a = summarizeAdherence(logs, now);
      return {
        patient: s.patient.full_name,
        taken: a.taken,
        missed: a.missed,
        snoozed: a.snoozed,
        rate: a.rate === null ? "—" : `${a.rate}%`,
        lowStock: s.lowStock.length,
      };
    });
  }, [selected, windowDays]);

  const missedRows = useMemo(() => {
    const now = new Date();
    return selected
      .flatMap((s) => {
        const start = addDaysYmd(ymdInTz(now, s.tz), -(windowDays - 1));
        return s.logs
          .filter((l) => l.status === "missed" && ymdInTz(new Date(l.scheduled_for), s.tz) >= start)
          .map((l) => {
            const med = s.medications.find((m) => m.id === l.medication_id);
            return {
              patient: s.patient.full_name,
              medicine: med?.name ?? "Medication",
              scheduled: formatDateTime(l.scheduled_for, s.tz),
              tz: s.tz,
            };
          });
      })
      .slice(0, 200);
  }, [selected, windowDays]);

  const totals = useMemo(() => {
    const taken = adherenceRows.reduce((a, r) => a + r.taken, 0);
    const missed = adherenceRows.reduce((a, r) => a + r.missed, 0);
    const rate = taken + missed === 0 ? null : Math.round((taken / (taken + missed)) * 1000) / 10;
    return { taken, missed, rate };
  }, [adherenceRows]);

  function downloadCsv() {
    if (kind === "adherence") {
      const csv = toCsv([
        ["Patient", "Taken", "Missed", "Snoozed", "Adherence", "Low stock meds"],
        ...adherenceRows.map((r) => [r.patient, r.taken, r.missed, r.snoozed, r.rate, r.lowStock]),
      ]);
      downloadText(`pillsync-caregiver-adherence-${period}.csv`, csv);
    } else {
      const csv = toCsv([
        ["Patient", "Medicine", "Scheduled at", "Timezone"],
        ...missedRows.map((r) => [r.patient, r.medicine, r.scheduled, r.tz]),
      ]);
      downloadText(`pillsync-caregiver-missed-${period}.csv`, csv);
    }
  }

  async function downloadPdf() {
    const { jsPDF } = await import("jspdf");
    const autoTable = (await import("jspdf-autotable")).default;
    const doc = new jsPDF();
    doc.setFontSize(15);
    doc.text("PillSync Caregiver Report", 14, 18);
    doc.setFontSize(10);
    doc.setTextColor(90);
    doc.text(
      `${kind === "adherence" ? "Adherence summary" : "Missed doses"} · Last ${windowDays} days · Generated ${new Date().toLocaleDateString()}`,
      14,
      25,
    );
    autoTable(doc, {
      startY: 32,
      head: kind === "adherence" ? [["Patient", "Taken", "Missed", "Snoozed", "Adherence", "Low stock"]] : [["Patient", "Medicine", "Scheduled at"]],
      body:
        kind === "adherence"
          ? adherenceRows.map((r) => [r.patient, r.taken, r.missed, r.snoozed, r.rate, r.lowStock])
          : missedRows.map((r) => [r.patient, r.medicine, r.scheduled]),
      styles: { fontSize: 9 },
      headStyles: { fillColor: [13, 148, 136] },
    });
    doc.save(`pillsync-caregiver-${kind}-${period}.pdf`);
  }

  if (loading) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        description="Weekly and monthly adherence or missed-dose reports for your patients."
        actions={
          <div className="flex gap-2">
            <Button variant="outline" onClick={downloadCsv}>
              <FileSpreadsheet className="mr-1.5 h-4 w-4" /> CSV
            </Button>
            <Button onClick={downloadPdf}>
              <Download className="mr-1.5 h-4 w-4" /> PDF
            </Button>
          </div>
        }
      />

      <SectionCard>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label>Patient</Label>
            <Select value={patientId} onValueChange={setPatientId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All assigned patients</SelectItem>
                {patients.map((p) => (
                  <SelectItem key={p.patient.id} value={p.patient.id}>
                    {p.patient.full_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Report type</Label>
            <Select value={kind} onValueChange={setKind}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="adherence">Adherence summary</SelectItem>
                <SelectItem value="missed">Missed-dose report</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Period</Label>
            <Select value={period} onValueChange={setPeriod}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="weekly">Weekly (7 days)</SelectItem>
                <SelectItem value="monthly">Monthly (30 days)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </SectionCard>

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Overall adherence" value={totals.rate === null ? "—" : `${totals.rate}%`} />
        <StatCard label="Doses taken" value={totals.taken} tone="success" />
        <StatCard label="Doses missed" value={totals.missed} tone={totals.missed > 0 ? "danger" : "default"} />
      </div>

      {selected.length === 0 ? (
        <EmptyState icon={FileText} title="No patients selected" description="Assign a patient to generate reports." />
      ) : kind === "adherence" ? (
        <SectionCard title={`Adherence summary (${windowDays} days)`}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Patient</TableHead>
                <TableHead>Taken</TableHead>
                <TableHead>Missed</TableHead>
                <TableHead>Snoozed</TableHead>
                <TableHead>Adherence</TableHead>
                <TableHead>Low stock</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {adherenceRows.map((r) => (
                <TableRow key={r.patient}>
                  <TableCell className="font-medium">{r.patient}</TableCell>
                  <TableCell>{r.taken}</TableCell>
                  <TableCell>{r.missed}</TableCell>
                  <TableCell>{r.snoozed}</TableCell>
                  <TableCell className="font-semibold">{r.rate}</TableCell>
                  <TableCell>{r.lowStock}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </SectionCard>
      ) : missedRows.length === 0 ? (
        <EmptyState icon={FileText} title="No missed doses in this period" description="All scheduled doses were taken on time." />
      ) : (
        <SectionCard title={`Missed doses (${windowDays} days)`}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Patient</TableHead>
                <TableHead>Medicine</TableHead>
                <TableHead>Scheduled time</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {missedRows.map((r, i) => (
                <TableRow key={i}>
                  <TableCell className="font-medium">{r.patient}</TableCell>
                  <TableCell>{r.medicine}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{r.scheduled}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </SectionCard>
      )}
    </div>
  );
}
