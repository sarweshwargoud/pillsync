import { useEffect, useMemo, useState } from "react";
import { Download } from "lucide-react";
import { ACTION_META, describeAudit } from "@/components/admin/AuditList";
import { PageHeader } from "@/components/app/PageHeader";
import { Pager, paginate } from "@/components/app/Pager";
import { PageSkeleton } from "@/components/app/PageSkeleton";
import { SectionCard } from "@/components/app/SectionCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { adminService } from "@/services/caregiverService";
import { downloadText, toCsv } from "@/utils/csv";
import { formatDateTime } from "@/utils/time";

export function AdminAuditLogsPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("all");
  const [page, setPage] = useState(1);

  useEffect(() => {
    adminService
      .listAuditLogs(500)
      .then((res) => setRows(res ?? []))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (group === "login" && r.action !== "login" && r.action !== "logout") return false;
      if (group === "users" && !["user_created", "account_activated", "account_deactivated"].includes(r.action)) return false;
      if (group === "roles" && !["role_assigned", "role_removed"].includes(r.action)) return false;
      if (group === "caregivers" && !["caregiver_assigned", "caregiver_unassigned", "stock_permission_changed"].includes(r.action)) return false;
      if (group === "admin" && r.action !== "settings_updated") return false;
      if (!q) return true;
      return `${r.action} ${r.actor?.full_name ?? ""} ${describeAudit(r)}`.toLowerCase().includes(q);
    });
  }, [rows, search, group]);

  useEffect(() => {
    setPage(1);
  }, [search, group]);

  const paged = paginate(filtered, page, 20);

  function exportCsv() {
    const csv = toCsv([
      ["Timestamp", "Action", "Actor", "Actor Email", "Details"],
      ...filtered.map((r) => [r.created_at, r.action, r.actor?.full_name ?? "System", r.actor?.email ?? "", describeAudit(r)]),
    ]);
    downloadText("pillsync-audit-logs.csv", csv);
  }

  if (loading) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit logs"
        description="Security, role, caregiver-assignment, and configuration events."
        actions={
          <Button variant="outline" onClick={exportCsv}>
            <Download className="size-4" /> Export CSV
          </Button>
        }
      />

      <SectionCard>
        <div className="mb-4 flex flex-wrap gap-2">
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search actor or details…" className="max-w-xs" />
          <Select value={group} onValueChange={setGroup}>
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All events</SelectItem>
              <SelectItem value="login">Sign-ins</SelectItem>
              <SelectItem value="users">Accounts</SelectItem>
              <SelectItem value="roles">Role changes</SelectItem>
              <SelectItem value="caregivers">Caregiver links</SelectItem>
              <SelectItem value="admin">Admin actions</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Event</TableHead>
              <TableHead>Actor</TableHead>
              <TableHead>Details</TableHead>
              <TableHead>Time</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {paged.items.map((r) => (
              <TableRow key={r.id}>
                <TableCell>
                  <Badge variant="secondary">{ACTION_META[r.action]?.label ?? r.action}</Badge>
                </TableCell>
                <TableCell className="text-sm">{r.actor?.full_name ?? "System"}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{describeAudit(r) || "—"}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{formatDateTime(r.created_at)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <Pager page={paged.page} pageCount={paged.pageCount} onPage={setPage} total={filtered.length} label="events" />
      </SectionCard>
    </div>
  );
}
