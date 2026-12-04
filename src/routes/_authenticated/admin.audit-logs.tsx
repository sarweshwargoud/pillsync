import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Download, ScrollText, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { Pager, paginate } from "@/components/app/Pager";
import { ACTION_META, describeAudit } from "@/components/admin/AuditList";
import { auditLogsQuery } from "@/lib/queries";
import { formatDateTime } from "@/lib/time";
import { downloadText, toCsv } from "@/lib/csv";

export const Route = createFileRoute("/_authenticated/admin/audit-logs")({
  loader: ({ context }) => context.queryClient.ensureQueryData(auditLogsQuery(1000)),
  component: AuditLogs,
});

const GROUPS: Record<string, string[]> = {
  all: [],
  login: ["login", "logout"],
  users: ["user_created", "account_activated", "account_deactivated"],
  roles: ["role_assigned", "role_removed"],
  caregivers: ["caregiver_assigned", "caregiver_unassigned", "stock_permission_changed"],
  admin: ["settings_updated", "account_activated", "account_deactivated", "role_assigned", "role_removed", "caregiver_assigned", "caregiver_unassigned"],
};

function AuditLogs() {
  const { data } = useSuspenseQuery(auditLogsQuery(1000));
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("all");
  const [page, setPage] = useState(1);
  const rows = useMemo(() => {
    const term = q.toLowerCase();
    const actions = GROUPS[group] ?? [];
    return data.filter(
      (r) =>
        (actions.length === 0 || actions.includes(r.action)) &&
        (!term || `${r.actor?.full_name ?? ""} ${r.actor?.email ?? ""} ${r.action} ${describeAudit(r)}`.toLowerCase().includes(term)),
    );
  }, [data, q, group]);
  const pg = paginate(rows, page, 20);

  function exportCsv() {
    downloadText(
      `pillsync-audit-log.csv`,
      toCsv([["Time", "Action", "Actor", "Actor email", "Details"], ...rows.map((r) => [r.created_at, r.action, r.actor?.full_name ?? "System", r.actor?.email ?? "", describeAudit(r)])]),
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Logs"
        description="Every sign-in, account change, role change, caregiver assignment and settings change."
        actions={
          <Button variant="outline" onClick={exportCsv} disabled={!rows.length}>
            <Download className="size-4" /> Export CSV
          </Button>
        }
      />
      <div className="grid gap-3 rounded-xl border bg-card p-3 shadow-card md:grid-cols-[minmax(0,1fr)_240px]">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search actor, action or details…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search audit log" />
        </div>
        <Select value={group} onValueChange={(v) => { setGroup(v); setPage(1); }}>
          <SelectTrigger aria-label="Event type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All events</SelectItem>
            <SelectItem value="login">Login activity</SelectItem>
            <SelectItem value="users">User creation & status</SelectItem>
            <SelectItem value="roles">Role changes</SelectItem>
            <SelectItem value="caregivers">Caregiver assignments</SelectItem>
            <SelectItem value="admin">Administrative actions</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {rows.length === 0 ? (
        <EmptyState icon={ScrollText} title="No matching events" />
      ) : (
        <div className="rounded-xl border bg-card shadow-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Time</TableHead>
                <TableHead>Event</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead className="hidden md:table-cell">Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pg.items.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(r.created_at)}</TableCell>
                  <TableCell>
                    <Badge variant="info">{ACTION_META[r.action]?.label ?? r.action}</Badge>
                  </TableCell>
                  <TableCell>
                    <p className="font-medium">{r.actor?.full_name || "System"}</p>
                    <p className="text-xs text-muted-foreground">{r.actor?.email}</p>
                  </TableCell>
                  <TableCell className="hidden max-w-md truncate text-muted-foreground md:table-cell">{describeAudit(r) || "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="border-t px-4 pb-4">
            <Pager page={pg.page} pageCount={pg.pageCount} total={rows.length} label="events" onPage={setPage} />
          </div>
        </div>
      )}
    </div>
  );
}
