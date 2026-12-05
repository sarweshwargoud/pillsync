import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { AlarmClock, CheckCircle2, Download, History as HistoryIcon, Search, TrendingUp, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { DoseStatusBadge } from "@/components/app/DoseStatusBadge";
import { Pager, paginate } from "@/components/app/Pager";
import { StatCard } from "@/components/app/StatCard";
import { PageSkeleton } from "@/components/app/PageSkeleton";
import { usePatientData } from "@/hooks/usePatientData";
import { usePreferences } from "@/context/PreferencesContext";
import { useMe, useMyTz } from "@/hooks/useMe";
import { summarizeAdherence } from "@/utils/adherence";
import { addDaysYmd, formatClock, formatDateTime, formatYmd, ymdInTz } from "@/utils/time";
import { downloadText, toCsv } from "@/utils/csv";

const isYmd = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export function HistoryPage() {
  const me = useMe();
  const tz = useMyTz();
  const { t } = usePreferences();
  const [searchParams, setSearchParams] = useSearchParams();
  const { medications, logs, loading } = usePatientData(me?.id, 365);

  const today = ymdInTz(new Date(), tz);
  const rangeParam = searchParams.get("range");
  const range = rangeParam === "today" || rangeParam === "30d" || rangeParam === "custom" ? rangeParam : "7d";
  const fromParam = searchParams.get("from");
  const toParam = searchParams.get("to");
  const statusParam = searchParams.get("status") || "all";
  const medParam = searchParams.get("med") || "all";
  const qParam = searchParams.get("q") || "";
  const pageParam = Math.max(1, Number(searchParams.get("page") || 1));

  const from =
    range === "today"
      ? today
      : range === "7d"
        ? addDaysYmd(today, -6)
        : range === "30d"
          ? addDaysYmd(today, -29)
          : isYmd(fromParam)
            ? fromParam
            : addDaysYmd(today, -29);
  const to = range === "custom" && isYmd(toParam) ? toParam : today;

  const medById = useMemo(() => new Map(medications.map((m) => [m.id, m])), [medications]);

  const rows = useMemo(() => {
    const term = qParam.toLowerCase();
    return logs.filter((l) => {
      const ymd = ymdInTz(new Date(l.scheduled_for), tz);
      if (ymd < from || ymd > to) return false;
      if (statusParam !== "all" && l.status !== statusParam) return false;
      if (medParam !== "all" && l.medication_id !== medParam) return false;
      if (term && !(medById.get(l.medication_id)?.name.toLowerCase().includes(term) ?? false)) return false;
      return true;
    });
  }, [logs, from, to, statusParam, medParam, qParam, medById, tz]);

  const summary = summarizeAdherence(rows);
  const { items, page, pageCount } = paginate(rows, pageParam, 15);

  function setSearch(patch) {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (!v) next.delete(k);
      else next.set(k, String(v));
    }
    if (!("page" in patch)) next.delete("page");
    setSearchParams(next, { replace: true });
  }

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
            l.actual_time
              ? formatDateTime(l.actual_time, tz)
              : l.status === "snoozed" && l.snoozed_until
                ? `snoozed until ${formatClock(l.snoozed_until, tz)}`
                : "",
          ];
        }),
      ]),
    );
  }

  if (loading && logs.length === 0) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("page.historyTitle")}
        description={`${formatYmd(from, { month: "short", day: "numeric", year: "numeric" })} – ${formatYmd(to, { month: "short", day: "numeric", year: "numeric" })}`}
        actions={
          <Button variant="outline" onClick={exportCsv} disabled={rows.length === 0}>
            <Download className="size-4" /> Export CSV
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={t("status.taken")} value={summary.taken} icon={CheckCircle2} tone="success" />
        <StatCard label={t("status.missed")} value={summary.missed} icon={XCircle} tone="danger" />
        <StatCard label={t("status.snoozed")} value={summary.snoozed} icon={AlarmClock} tone="violet" />
        <StatCard label={t("nav.analytics")} value={summary.rate === null ? "—" : `${summary.rate}%`} icon={TrendingUp} tone="primary" />
      </div>

      <div className="grid gap-3 rounded-xl border bg-card p-3 shadow-card lg:grid-cols-[auto_minmax(0,1fr)_180px_200px]">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Date range">
          {[
            ["today", "Today"],
            ["7d", "Last 7 days"],
            ["30d", "Last 30 days"],
            ["custom", "Custom"],
          ].map(([v, l]) => (
            <Button key={v} size="sm" variant={range === v ? "default" : "ghost"} onClick={() => setSearch({ range: v })}>
              {l}
            </Button>
          ))}
        </div>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search medicine…" value={qParam} onChange={(e) => setSearch({ q: e.target.value || null })} aria-label="Search medicine" />
        </div>
        <Select value={statusParam} onValueChange={(v) => setSearch({ status: v === "all" ? null : v })}>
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
        <Select value={medParam} onValueChange={(v) => setSearch({ med: v === "all" ? null : v })}>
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
            <Input id="from" type="date" className="w-44" value={from} max={to} onChange={(e) => setSearch({ from: e.target.value || null })} />
            <label className="text-sm text-muted-foreground" htmlFor="to">
              To
            </label>
            <Input id="to" type="date" className="w-44" value={to} min={from} max={today} onChange={(e) => setSearch({ to: e.target.value || null })} />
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
                      <DoseStatusBadge status={l.status} />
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
            <Pager page={page} pageCount={pageCount} total={rows.length} label="records" onPage={(p) => setSearch({ page: p > 1 ? p : null })} />
          </div>
        </div>
      )}
    </div>
  );
}
