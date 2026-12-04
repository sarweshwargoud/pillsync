import { useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Download, History as HistoryIcon, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { DoseStatusBadge } from "@/components/app/DoseStatusBadge";
import { Pager, paginate } from "@/components/app/Pager";
import { StatCard } from "@/components/app/StatCard";
import { ensurePatientData, usePatientData } from "@/components/patient/hooks";
import { useMe, useMyTz } from "@/hooks/use-me";
import { summarizeAdherence } from "@/lib/adherence";
import { addDaysYmd, formatClock, formatDateTime, formatYmd, ymdInTz } from "@/lib/time";
import { toCsv, downloadText } from "@/lib/csv";
import type { DoseStatus } from "@/lib/doses";
import { AlarmClock, CheckCircle2, TrendingUp, XCircle } from "lucide-react";

type Range = "today" | "7d" | "30d" | "custom";
interface Search {
  range?: Range | undefined;
  from?: string | undefined;
  to?: string | undefined;
  status?: string | undefined;
  med?: string | undefined;
  q?: string | undefined;
  page?: number | undefined;
}
const isYmd = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export const Route = createFileRoute("/_authenticated/patient/history")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const out: Search = {};
    if (s["range"] === "today" || s["range"] === "7d" || s["range"] === "30d" || s["range"] === "custom") out.range = s["range"];
    if (isYmd(s["from"])) out.from = s["from"];
    if (isYmd(s["to"])) out.to = s["to"];
    if (typeof s["status"] === "string") out.status = s["status"];
    if (typeof s["med"] === "string") out.med = s["med"];
    if (typeof s["q"] === "string" && s["q"]) out.q = s["q"];
    const p = Number(s["page"]);
    if (Number.isFinite(p) && p > 1) out.page = Math.floor(p);
    return out;
  },
  loader: ({ context }) => ensurePatientData(context.queryClient, context.me.id, 365),
  component: HistoryPage,
});

function HistoryPage() {
  const me = useMe();
  const tz = useMyTz();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { medications, logs } = usePatientData(me.id, 365);
  const today = ymdInTz(new Date(), tz);
  const range = search.range ?? "7d";
  const from = range === "today" ? today : range === "7d" ? addDaysYmd(today, -6) : range === "30d" ? addDaysYmd(today, -29) : (search.from ?? addDaysYmd(today, -29));
  const to = range === "custom" ? (search.to ?? today) : today;
  const medById = useMemo(() => new Map(medications.map((m) => [m.id, m])), [medications]);

  const rows = useMemo(() => {
    const term = (search.q ?? "").toLowerCase();
    return logs.filter((l) => {
      const ymd = ymdInTz(new Date(l.scheduled_for), tz);
      if (ymd < from || ymd > to) return false;
      if (search.status && search.status !== "all" && l.status !== search.status) return false;
      if (search.med && search.med !== "all" && l.medication_id !== search.med) return false;
      if (term && !(medById.get(l.medication_id)?.name.toLowerCase().includes(term) ?? false)) return false;
      return true;
    });
  }, [logs, from, to, search.status, search.med, search.q, medById, tz]);

  const summary = summarizeAdherence(rows);
  const { items, page, pageCount } = paginate(rows, search.page ?? 1, 15);

  function exportCsv() {
    downloadText(
      `pillsync-history-${from}-to-${to}.csv`,
      toCsv([
        ["Date", "Scheduled time", "Medicine", "Dosage", "Status", "Recorded at"],
        ...rows.map((l) => {
          const m = medById.get(l.medication_id);
          return [
            ymdInTz(new Date(l.scheduled_for), tz),
            formatClock(l.scheduled_for, tz),
            m?.name ?? "",
            m?.dosage ?? "",
            l.status,
            l.actual_time ? formatDateTime(l.actual_time, tz) : l.status === "snoozed" && l.snoozed_until ? `snoozed until ${formatClock(l.snoozed_until, tz)}` : "",
          ];
        }),
      ]),
    );
  }

  const set = (patch: Partial<Search>) => void navigate({ search: (prev) => ({ ...prev, ...patch, page: undefined }) });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Medication History"
        description={`${formatYmd(from, { month: "short", day: "numeric", year: "numeric" })} – ${formatYmd(to, { month: "short", day: "numeric", year: "numeric" })}`}
        actions={
          <Button variant="outline" onClick={exportCsv} disabled={rows.length === 0}>
            <Download className="size-4" /> Export CSV
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Taken" value={summary.taken} icon={CheckCircle2} tone="success" />
        <StatCard label="Missed" value={summary.missed} icon={XCircle} tone="danger" />
        <StatCard label="Snoozed" value={summary.snoozed} icon={AlarmClock} tone="violet" />
        <StatCard label="Adherence" value={summary.rate === null ? "—" : `${summary.rate}%`} icon={TrendingUp} tone="primary" />
      </div>

      <div className="grid gap-3 rounded-xl border bg-card p-3 shadow-card lg:grid-cols-[auto_minmax(0,1fr)_180px_200px]">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Date range">
          {(
            [
              ["today", "Today"],
              ["7d", "Last 7 days"],
              ["30d", "Last 30 days"],
              ["custom", "Custom"],
            ] as const
          ).map(([v, l]) => (
            <Button key={v} size="sm" variant={range === v ? "default" : "ghost"} onClick={() => set({ range: v })}>
              {l}
            </Button>
          ))}
        </div>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search medicine…" defaultValue={search.q ?? ""} onChange={(e) => set({ q: e.target.value || undefined })} aria-label="Search medicine" />
        </div>
        <Select value={search.status ?? "all"} onValueChange={(v) => set({ status: v === "all" ? undefined : v })}>
          <SelectTrigger aria-label="Status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="taken">Taken</SelectItem>
            <SelectItem value="missed">Missed</SelectItem>
            <SelectItem value="snoozed">Snoozed</SelectItem>
          </SelectContent>
        </Select>
        <Select value={search.med ?? "all"} onValueChange={(v) => set({ med: v === "all" ? undefined : v })}>
          <SelectTrigger aria-label="Medicine">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All medicines</SelectItem>
            {medications.map((m) => (
              <SelectItem key={m.id} value={m.id}>
                {m.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {range === "custom" && (
          <div className="flex flex-wrap items-center gap-2 lg:col-span-4">
            <label className="text-sm text-muted-foreground" htmlFor="from">
              From
            </label>
            <Input id="from" type="date" className="w-44" value={from} max={to} onChange={(e) => set({ from: e.target.value || undefined })} />
            <label className="text-sm text-muted-foreground" htmlFor="to">
              To
            </label>
            <Input id="to" type="date" className="w-44" value={to} min={from} max={today} onChange={(e) => set({ to: e.target.value || undefined })} />
          </div>
        )}
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={HistoryIcon} title="No doses in this period" description="Try a wider date range or clear the filters." />
      ) : (
        <div className="rounded-xl border bg-card shadow-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Scheduled</TableHead>
                <TableHead>Medicine</TableHead>
                <TableHead className="hidden md:table-cell">Dosage</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">Recorded</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((l) => {
                const m = medById.get(l.medication_id);
                return (
                  <TableRow key={l.id}>
                    <TableCell className="whitespace-nowrap">{formatYmd(ymdInTz(new Date(l.scheduled_for), tz), { weekday: "short", month: "short", day: "numeric" })}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatClock(l.scheduled_for, tz)}</TableCell>
                    <TableCell className="font-medium">{m?.name ?? "—"}</TableCell>
                    <TableCell className="hidden text-muted-foreground md:table-cell">{m?.dosage}</TableCell>
                    <TableCell>
                      <DoseStatusBadge status={l.status as DoseStatus} />
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground md:table-cell">
                      {l.actual_time ? formatClock(l.actual_time, tz) : l.source === "system" ? "Auto-marked" : "—"}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <div className="border-t px-4 pb-4">
            <Pager page={page} pageCount={pageCount} total={rows.length} label="records" onPage={(p) => void navigate({ search: (prev) => ({ ...prev, page: p > 1 ? p : undefined }) })} />
          </div>
        </div>
      )}
    </div>
  );
}
