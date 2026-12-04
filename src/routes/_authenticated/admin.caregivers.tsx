import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link2, Loader2, UserMinus, Users } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/app/PageHeader";
import { SectionCard } from "@/components/app/SectionCard";
import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { EmptyState } from "@/components/app/EmptyState";
import { AuditList } from "@/components/admin/AuditList";
import { adminAssignmentsQuery, adminUsersQuery, auditLogsQuery } from "@/lib/queries";
import { supabase } from "@/integrations/supabase/client";
import { formatDateTime } from "@/lib/time";

export const Route = createFileRoute("/_authenticated/admin/caregivers")({
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(adminUsersQuery()),
      context.queryClient.ensureQueryData(adminAssignmentsQuery()),
      context.queryClient.ensureQueryData(auditLogsQuery(500)),
    ]),
  component: CaregiverAssignments,
});

function CaregiverAssignments() {
  const qc = useQueryClient();
  const { data: users } = useSuspenseQuery(adminUsersQuery());
  const { data: assignments } = useSuspenseQuery(adminAssignmentsQuery());
  const { data: audit } = useSuspenseQuery(auditLogsQuery(500));
  const caregivers = users.filter((u) => u.user_roles.some((r) => r.role === "caregiver"));
  const patients = users.filter((u) => u.user_roles.some((r) => r.role === "patient"));
  const [cg, setCg] = useState("");
  const [pt, setPt] = useState("");
  const [rel, setRel] = useState("");
  const [stock, setStock] = useState(false);
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState<"active" | "all">("active");

  const rows = useMemo(() => assignments.filter((a) => view === "all" || a.status === "active"), [assignments, view]);
  const history = audit.filter((a) => a.action.startsWith("caregiver_") || a.action === "stock_permission_changed");

  const refresh = () => qc.invalidateQueries({ queryKey: ["admin"] });

  async function assign() {
    if (!cg || !pt) {
      toast.error("Choose a caregiver and a patient");
      return;
    }
    setSaving(true);
    const existing = assignments.find((a) => a.caregiver_id === cg && a.patient_id === pt);
    const { error } = existing
      ? await supabase.from("caregiver_assignments").update({ status: "active", relationship: rel || existing.relationship, can_manage_stock: stock }).eq("id", existing.id)
      : await supabase.from("caregiver_assignments").insert({ caregiver_id: cg, patient_id: pt, relationship: rel || null, can_manage_stock: stock });
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    if (existing?.status === "active") toast.info("This caregiver was already assigned — details updated.");
    else toast.success("Caregiver assigned");
    setPt("");
    setRel("");
    setStock(false);
    await refresh();
  }

  async function unassign(id: string) {
    const { error } = await supabase.from("caregiver_assignments").update({ status: "removed" }).eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Assignment removed");
    await refresh();
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Caregiver Management" description="Assign caregivers to patients. Caregivers only ever see patients assigned here." />

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border bg-card p-4 shadow-card">
          <p className="text-xs text-muted-foreground">Caregivers</p>
          <p className="font-display text-2xl font-bold">{caregivers.length}</p>
        </div>
        <div className="rounded-xl border bg-card p-4 shadow-card">
          <p className="text-xs text-muted-foreground">Active assignments</p>
          <p className="font-display text-2xl font-bold">{assignments.filter((a) => a.status === "active").length}</p>
        </div>
        <div className="rounded-xl border bg-card p-4 shadow-card">
          <p className="text-xs text-muted-foreground">Patients without a caregiver</p>
          <p className="font-display text-2xl font-bold">{patients.filter((p) => !assignments.some((a) => a.patient_id === p.id && a.status === "active")).length}</p>
        </div>
      </div>

      <SectionCard title="Assign a caregiver" description="Stock permission can be changed later by the patient.">
        <div className="grid gap-4 md:grid-cols-[1fr_1fr_1fr_auto_auto] md:items-end">
          <div className="space-y-1.5">
            <Label>Caregiver</Label>
            <Select value={cg} onValueChange={setCg}>
              <SelectTrigger aria-label="Caregiver">
                <SelectValue placeholder="Choose caregiver" />
              </SelectTrigger>
              <SelectContent>
                {caregivers.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.full_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Patient</Label>
            <Select value={pt} onValueChange={setPt}>
              <SelectTrigger aria-label="Patient">
                <SelectValue placeholder="Choose patient" />
              </SelectTrigger>
              <SelectContent>
                {patients.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.full_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rel">Relationship</Label>
            <Input id="rel" value={rel} onChange={(e) => setRel(e.target.value)} placeholder="e.g. Daughter, Home nurse" maxLength={60} />
          </div>
          <label className="flex h-9 items-center gap-2 text-sm">
            <Switch checked={stock} onCheckedChange={setStock} aria-label="Can update stock" /> Can update stock
          </label>
          <Button onClick={() => void assign()} disabled={saving}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />} Assign
          </Button>
        </div>
      </SectionCard>

      <SectionCard
        title="Assignments"
        bodyClassName="p-0"
        action={
          <Tabs value={view} onValueChange={(v) => setView(v === "all" ? "all" : "active")}>
            <TabsList>
              <TabsTrigger value="active">Active</TabsTrigger>
              <TabsTrigger value="all">All history</TabsTrigger>
            </TabsList>
          </Tabs>
        }
      >
        {rows.length === 0 ? (
          <div className="p-5">
            <EmptyState icon={Users} title="No assignments" className="border-0" />
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Caregiver</TableHead>
                <TableHead>Patient</TableHead>
                <TableHead className="hidden md:table-cell">Relationship</TableHead>
                <TableHead>Stock access</TableHead>
                <TableHead className="hidden lg:table-cell">Assigned</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((a) => (
                <TableRow key={a.id}>
                  <TableCell className="font-medium">{a.caregiver?.full_name}</TableCell>
                  <TableCell>{a.patient?.full_name}</TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">{a.relationship ?? "—"}</TableCell>
                  <TableCell>{a.can_manage_stock ? <Badge variant="teal">Allowed</Badge> : <Badge variant="muted">View only</Badge>}</TableCell>
                  <TableCell className="hidden text-muted-foreground lg:table-cell">{formatDateTime(a.assigned_at)}</TableCell>
                  <TableCell>{a.status === "active" ? <Badge variant="success">Active</Badge> : <Badge variant="muted">Removed {a.removed_at ? formatDateTime(a.removed_at) : ""}</Badge>}</TableCell>
                  <TableCell className="text-right">
                    {a.status === "active" && (
                      <ConfirmDialog
                        trigger={
                          <Button variant="ghost" size="sm">
                            <UserMinus className="size-4" /> Remove
                          </Button>
                        }
                        title="Remove this assignment?"
                        description={`${a.caregiver?.full_name} will immediately lose access to ${a.patient?.full_name}'s records.`}
                        confirmLabel="Remove"
                        destructive
                        onConfirm={() => void unassign(a.id)}
                      />
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </SectionCard>

      <SectionCard title="Assignment history">
        <AuditList rows={history.slice(0, 20)} />
      </SectionCard>
    </div>
  );
}
