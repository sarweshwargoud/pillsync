import { useCallback, useEffect, useMemo, useState } from "react";
import { UserPlus } from "lucide-react";
import { toast } from "sonner";
import { AuditList } from "@/components/admin/AuditList";
import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { PageHeader } from "@/components/app/PageHeader";
import { PageSkeleton } from "@/components/app/PageSkeleton";
import { SectionCard } from "@/components/app/SectionCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { extractErrorMessage } from "@/services/api";
import { adminService, caregiverService } from "@/services/caregiverService";
import { formatDateTime } from "@/utils/time";

export function AdminCaregiversPage() {
  const [users, setUsers] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [audits, setAudits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("active");
  const [caregiverId, setCaregiverId] = useState("");
  const [patientId, setPatientId] = useState("");
  const [relationship, setRelationship] = useState("Family caregiver");
  const [canStock, setCanStock] = useState(false);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [u, a, au] = await Promise.all([adminService.listUsers(), adminService.listAssignments(), adminService.listAuditLogs(200)]);
      setUsers(u ?? []);
      setAssignments(a ?? []);
      setAudits(au ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const caregivers = useMemo(() => users.filter((u) => u.roles.includes("caregiver") && u.is_active), [users]);
  const patients = useMemo(() => users.filter((u) => u.roles.includes("patient") && u.is_active), [users]);
  const visible = useMemo(() => assignments.filter((a) => (filter === "active" ? a.is_active : true)), [assignments, filter]);
  const history = useMemo(
    () => audits.filter((a) => ["caregiver_assigned", "caregiver_unassigned", "stock_permission_changed"].includes(a.action)).slice(0, 12),
    [audits],
  );

  async function assign(e) {
    e.preventDefault();
    if (!caregiverId || !patientId) return;
    setSaving(true);
    try {
      await caregiverService.assignPatient({
        caregiver_id: caregiverId,
        patient_id: patientId,
        relationship: relationship.trim() || "Caregiver",
        can_manage_stock: canStock,
      });
      toast.success("Caregiver assigned");
      setPatientId("");
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to assign caregiver."));
    } finally {
      setSaving(false);
    }
  }

  async function unassign() {
    if (!removing) return;
    try {
      await caregiverService.removeAssignment(removing.id);
      toast.success("Assignment deactivated");
      setRemoving(null);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to deactivate assignment."));
    }
  }

  if (loading) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader title="Caregiver assignments" description="Link caregivers to patients and control stock-management access." />

      <div className="grid gap-4 sm:grid-cols-3">
        <SectionCard>
          <p className="text-xs text-muted-foreground">Active assignments</p>
          <p className="mt-1 font-display text-2xl font-bold">{assignments.filter((a) => a.is_active).length}</p>
        </SectionCard>
        <SectionCard>
          <p className="text-xs text-muted-foreground">Active caregivers</p>
          <p className="mt-1 font-display text-2xl font-bold">{caregivers.length}</p>
        </SectionCard>
        <SectionCard>
          <p className="text-xs text-muted-foreground">Active patients</p>
          <p className="mt-1 font-display text-2xl font-bold">{patients.length}</p>
        </SectionCard>
      </div>

      <SectionCard title="Assign caregiver to patient">
        <form onSubmit={assign} className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="space-y-1.5">
            <Label>Caregiver</Label>
            <Select value={caregiverId} onValueChange={setCaregiverId}>
              <SelectTrigger>
                <SelectValue placeholder="Choose caregiver…" />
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
            <Select value={patientId} onValueChange={setPatientId}>
              <SelectTrigger>
                <SelectValue placeholder="Choose patient…" />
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
            <Input id="rel" value={relationship} onChange={(e) => setRelationship(e.target.value)} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs">
              <Checkbox checked={canStock} onCheckedChange={(v) => setCanStock(v === true)} /> Can manage stock
            </label>
            <Button type="submit" disabled={saving || !caregiverId || !patientId}>
              <UserPlus className="size-4" /> Assign
            </Button>
          </div>
        </form>
      </SectionCard>

      <SectionCard
        title="Assignments"
        action={
          <Tabs value={filter} onValueChange={setFilter}>
            <TabsList>
              <TabsTrigger value="active">Active</TabsTrigger>
              <TabsTrigger value="all">All</TabsTrigger>
            </TabsList>
          </Tabs>
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Caregiver</TableHead>
              <TableHead>Patient</TableHead>
              <TableHead>Relationship</TableHead>
              <TableHead>Access</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Created</TableHead>
              <TableHead className="text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((a) => (
              <TableRow key={a.id}>
                <TableCell className="font-medium">{a.caregiver?.full_name ?? a.caregiver_id}</TableCell>
                <TableCell>{a.patient?.full_name ?? a.patient_id}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{a.relationship ?? "—"}</TableCell>
                <TableCell>
                  <Badge variant={a.can_manage_stock ? "teal" : "muted"}>{a.can_manage_stock ? "Monitor + stock" : "Monitor only"}</Badge>
                </TableCell>
                <TableCell>
                  <Badge variant={a.is_active ? "success" : "muted"}>{a.is_active ? "Active" : "Inactive"}</Badge>
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">{formatDateTime(a.created_at)}</TableCell>
                <TableCell className="text-right">
                  {a.is_active && (
                    <Button size="sm" variant="ghost" onClick={() => setRemoving(a)}>
                      Remove
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </SectionCard>

      <SectionCard title="Assignment history">
        <AuditList rows={history} />
      </SectionCard>

      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="Remove caregiver assignment?"
        description={`${removing?.caregiver?.full_name ?? "Caregiver"} will no longer see ${removing?.patient?.full_name ?? "this patient"}'s schedule or alerts.`}
        confirmLabel="Remove"
        destructive
        onConfirm={unassign}
      />
    </div>
  );
}
