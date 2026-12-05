import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/PageHeader";
import { Pager, paginate } from "@/components/app/Pager";
import { PageSkeleton } from "@/components/app/PageSkeleton";
import { SectionCard } from "@/components/app/SectionCard";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/context/AuthContext";
import { extractErrorMessage } from "@/services/api";
import { adminService } from "@/services/caregiverService";
import { formatDateTime } from "@/utils/time";

export function AdminUsersPage() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [audits, setAudits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const [confirmToggle, setConfirmToggle] = useState(null);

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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "all" && !u.roles.includes(roleFilter)) return false;
      if (statusFilter === "active" && !u.is_active) return false;
      if (statusFilter === "inactive" && u.is_active) return false;
      if (!q) return true;
      return `${u.full_name} ${u.email}`.toLowerCase().includes(q);
    });
  }, [users, search, roleFilter, statusFilter]);

  useEffect(() => {
    setPage(1);
  }, [search, roleFilter, statusFilter]);

  const paged = paginate(filtered, page, 12);

  async function toggleActive(u) {
    try {
      await adminService.updateUser(u.id, { is_active: !u.is_active });
      toast.success(u.is_active ? `${u.full_name} deactivated` : `${u.full_name} activated`);
      setConfirmToggle(null);
      load();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Failed to update account."));
    }
  }

  if (loading) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader title="Users & roles" description="Manage patient, caregiver, and administrator accounts. Patient medical records are hidden by design." />
      <SectionCard>
        <div className="mb-4 flex flex-wrap gap-2">
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or email…" className="max-w-xs" />
          <Select value={roleFilter} onValueChange={setRoleFilter}>
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All roles</SelectItem>
              <SelectItem value="patient">Patient</SelectItem>
              <SelectItem value="caregiver">Caregiver</SelectItem>
              <SelectItem value="admin">Admin</SelectItem>
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="inactive">Inactive</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead>Roles</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Joined</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {paged.items.map((u) => (
              <TableRow key={u.id}>
                <TableCell>
                  <div className="flex items-center gap-2 font-medium">
                    {u.full_name}
                    {u.is_demo && (
                      <Badge variant="outline" className="text-[10px]">
                        Demo
                      </Badge>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">{u.email}</div>
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    {u.roles.map((r) => (
                      <Badge key={r} variant="secondary" className="capitalize">
                        {r}
                      </Badge>
                    ))}
                  </div>
                </TableCell>
                <TableCell>
                  <Badge variant={u.is_active ? "success" : "muted"}>{u.is_active ? "Active" : "Inactive"}</Badge>
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">{formatDateTime(u.created_at)}</TableCell>
                <TableCell className="text-right">
                  <div className="inline-flex gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => setEditing(u)}>
                      Edit
                    </Button>
                    {u.id !== me?.id && (
                      <Button size="sm" variant="ghost" onClick={() => setConfirmToggle(u)}>
                        {u.is_active ? "Deactivate" : "Activate"}
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <Pager page={paged.page} pageCount={paged.pageCount} onPage={setPage} total={filtered.length} label="users" />
      </SectionCard>

      <UserSheet
        user={editing}
        assignments={assignments}
        audits={audits}
        selfId={me?.id ?? ""}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          load();
        }}
      />

      <AlertDialog open={!!confirmToggle} onOpenChange={(o) => !o && setConfirmToggle(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmToggle?.is_active ? "Deactivate account?" : "Activate account?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmToggle?.is_active
                ? `${confirmToggle.full_name} will be marked inactive and unable to sign in.`
                : `${confirmToggle?.full_name} will regain access to their account.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirmToggle && toggleActive(confirmToggle)}>Confirm</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function UserSheet({ user, assignments, audits, selfId, onClose, onSaved }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState("patient");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    setName(user.full_name);
    setPhone(user.phone ?? "");
    setRole(user.roles[0] ?? "patient");
  }, [user]);

  const links = useMemo(
    () => (user ? assignments.filter((a) => a.is_active && (a.patient_id === user.id || a.caregiver_id === user.id)) : []),
    [user, assignments],
  );
  const recent = useMemo(() => (user ? audits.filter((a) => a.actor_id === user.id || a.target_id === user.id).slice(0, 6) : []), [user, audits]);

  async function save(e) {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    try {
      const payload = { full_name: name.trim(), phone: phone.trim() || null };
      const currentRole = user.roles[0] ?? "patient";
      if (role !== currentRole && user.id !== selfId) {
        payload.role = role;
      }
      await adminService.updateUser(user.id, payload);
      toast.success("User updated");
      onSaved();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to update user."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet open={!!user} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{user?.full_name}</SheetTitle>
          <SheetDescription>{user?.email}</SheetDescription>
        </SheetHeader>
        <form onSubmit={save} className="mt-5 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="u-name">Full name</Label>
            <Input id="u-name" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="u-phone">Phone</Label>
            <Input id="u-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+1 555 0100" />
          </div>
          <div className="space-y-1.5">
            <Label>Role</Label>
            <Select value={role} onValueChange={setRole} disabled={user?.id === selfId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="patient">Patient</SelectItem>
                <SelectItem value="caregiver">Caregiver</SelectItem>
                <SelectItem value="admin">Admin</SelectItem>
              </SelectContent>
            </Select>
            {user?.id === selfId && <p className="text-xs text-muted-foreground">You cannot change your own role.</p>}
          </div>

          <div className="space-y-1.5 border-t pt-4">
            <p className="text-xs font-medium text-muted-foreground">Caregiver links ({links.length})</p>
            {links.length === 0 ? (
              <p className="text-xs text-muted-foreground">None</p>
            ) : (
              links.map((a) => (
                <p key={a.id} className="text-xs">
                  {a.caregiver?.full_name} → {a.patient?.full_name} ({a.relationship ?? "caregiver"})
                </p>
              ))
            )}
          </div>

          <div className="space-y-1.5 border-t pt-4">
            <p className="text-xs font-medium text-muted-foreground">Recent audit events</p>
            {recent.length === 0 ? (
              <p className="text-xs text-muted-foreground">None</p>
            ) : (
              recent.map((r) => (
                <p key={r.id} className="text-xs text-muted-foreground">
                  {r.action} · {formatDateTime(r.created_at)}
                </p>
              ))
            )}
          </div>

          <SheetFooter className="pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Close
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save changes"}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
