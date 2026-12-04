import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Download, FileBarChart, FileText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/app/PageHeader";
import { SectionCard } from "@/components/app/SectionCard";
import { EmptyState } from "@/components/app/EmptyState";
import { useMe } from "@/hooks/use-me";
import { caregiverOverviewQuery } from "@/lib/queries";
import { summarizePatients } from "@/lib/caregiver";
import { summarizeAdherence } from "@/lib/adherence";
import { addDaysYmd, formatDateTime, formatYmd, ymdInTz } from "@/lib/time";
import { downloadText, toCsv } from "@/lib/csv";

export const Route = createFileRoute("/_authenticated/caregiver/reports")({
  loader: ({ context }) => context.queryClient.ensureQueryData(caregiverOverviewQuery(context.me.id, 35)),
  component: Reports,
});

type Kind = "adherence" | "missed";
type Period = "weekly" | "monthly";

function Reports() {
  const me = useMe();
  const { data } = useSuspenseQuery(caregiverOverviewQuery(me.id, 35));
  const patients = useMemo(() => summarizePatients(data), [data]);
  const [patientId, setPatientId] = useState("all");
  const [kind, setKind] = useState<Kind>("adherence");
  const [period, setPeriod] = useState<Period>("weekly");
  const days = period === "weekly" ? 7 : 30;
  const selected = patients.filter((p) => patientId === "all" || p.patient.id === patientId);

  const rows = useMemo(() => {
    if (kind === "adherence") {
      return selected.flatMap((p) => {
        const from = addDaysYmd(ymdInTz(new Date(), p.tz), -(days - 1));
        const logs = p.logs.filter((l) => ymdInTz(new Date(l.scheduled_for), p.tz) >= from);
        return p.medications.map((m) => {
          const s = summarizeAdherence(logs.filter((l) => l.medication_id === m.id));
          return [p.patient.full_name, `${m.name} ${m.dosage}`, s.taken, s.missed, s.snoozed, s.rate === null ? "—" : `${s.rate}%`];
        });
      });
    }
    return selected.flatMap((p) => {
      const from = addDaysYmd(ymdInTz(new Date(), p.tz), -(days - 1));
      const med = new Map(p.medications.map((m) => [m.id, m]));
      return p.logs
        .filter((l) => l.status === "missed" && ymdInTz(new Date(l.scheduled_for), p.tz) >= from)
        .map((l) => [p.patient.full_name, `${med.get(l.medication_id)?.name ?? ""} ${med.get(l.medication_id)?.dosage ?? ""}`, formatDateTime(l.scheduled_for, p.tz), l.source === "system" ? "Not recorded" : "Marked missed"]);
    });
  }, [selected, kind, days]);

  const header = kind === "adherence" ? ["Patient", "Medicine", "Taken", "Missed", "Snoozed", "Adherence"] : ["Patient", "Medicine", "Scheduled", "Reason"];
  const totals = selected.map((p) => {
    const from = addDaysYmd(ymdInTz(new Date(), p.tz), -(days - 1));
    return { p, s: summarizeAdherence(p.logs.filter((l) => ymdInTz(new Date(l.scheduled_for), p.tz) >= from)) };
  });
  const title = `${period === "weekly" ? "Weekly" : "Monthly"} ${kind === "adherence" ? "adherence" : "missed-dose"} report`;
  const fileBase = `pillsync-${kind}-${period}-${ymdInTz(new Date(), "UTC")}`;

  function csv() {
    downloadText(`${fileBase}.csv`, toCsv([header, ...rows]));
  }

  async function pdf() {
    try {
      const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
      const doc = new jsPDF();
      doc.setFontSize(16);
      doc.text(`PillSync — ${title}`, 14, 18);
      doc.setFontSize(10);
      doc.text(`Prepared for ${me.profile?.full_name ?? "caregiver"} on ${formatDateTime(new Date())}. Period: last ${days} days.`, 14, 25);
      autoTable(doc, {
        startY: 31,
        head: [["Patient", "Taken", "Missed", "Adherence"]],
        body: totals.map(({ p, s }) => [p.patient.full_name, s.taken, s.missed, s.rate === null ? "—" : `${s.rate}%`]),
        headStyles: { fillColor: [37, 99, 235] },
      });
      const y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 60;
      autoTable(doc, { startY: y + 8, head: [header], body: rows.map((r) => r.map(String)), headStyles: { fillColor: [13, 148, 136] }, styles: { fontSize: 8 } });
      doc.setFontSize(8);
      doc.text("Adherence = taken ÷ (taken + missed) for doses already due. Not medical advice.", 14, doc.internal.pageSize.getHeight() - 10);
      doc.save(`${fileBase}.pdf`);
    } catch (e) {
      console.error(e);
      toast.error("Could not create the PDF. Try the CSV download instead.");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        description="Patient-wise adherence and missed-dose reports."
        actions={
          <>
            <Button variant="outline" onClick={csv} disabled={rows.length === 0}>
              <Download className="size-4" /> CSV
            </Button>
            <Button onClick={() => void pdf()} disabled={selected.length === 0}>
              <FileText className="size-4" /> Download PDF
            </Button>
          </>
        }
      />
      <div className="grid gap-4 rounded-xl border bg-card p-4 shadow-card sm:grid-cols-3">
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
          <Label>Report</Label>
          <Select value={kind} onValueChange={(v) => setKind(v === "missed" ? "missed" : "adherence")}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="adherence">Adherence by medicine</SelectItem>
              <SelectItem value="missed">Missed doses</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Period</Label>
          <Select value={period} onValueChange={(v) => setPeriod(v === "monthly" ? "monthly" : "weekly")}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="weekly">Weekly (last 7 days)</SelectItem>
              <SelectItem value="monthly">Monthly (last 30 days)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {totals.map(({ p, s }) => (
          <div key={p.patient.id} className="rounded-xl border bg-card p-4 shadow-card">
            <p className="font-semibold">{p.patient.full_name}</p>
            <p className="mt-1 font-display text-2xl font-bold">{s.rate === null ? "—" : `${s.rate}%`}</p>
            <p className="text-xs text-muted-foreground">
              {s.taken} taken · {s.missed} missed · {formatYmd(addDaysYmd(ymdInTz(new Date(), p.tz), -(days - 1)))} – today
            </p>
          </div>
        ))}
      </div>

      <SectionCard title={title} bodyClassName="p-0">
        {rows.length === 0 ? (
          <div className="p-5">
            <EmptyState icon={FileBarChart} title="Nothing to report for this period" className="border-0" />
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                {header.map((h) => (
                  <TableHead key={h}>{h}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r, i) => (
                <TableRow key={i}>
                  {r.map((c, j) => (
                    <TableCell key={j} className={j === 0 ? "font-medium" : undefined}>
                      {c}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </SectionCard>
    </div>
  );
}
