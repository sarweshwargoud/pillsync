import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Eye, Loader2, MoreVertical, Search, UserCheck, UserX, Users } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { Pager, paginate } from "@/components/app/Pager";
import { AuditList } from "@/components/admin/AuditList";
import { useMe } from "@/hooks/use-me";
import { adminAssignmentsQuery, adminUsersQuery, auditLogsQuery, type AdminUser } from "@/lib/queries";
import { setUserActiveFn } from "@/lib/admin.functions";
import { supabase } from "@/integrations/supabase/client";
import { ROLE_META, type AppRole } from "@/lib/constants";
import { formatYmd } from "@/lib/time";

export const Route = createFileRoute("/_authenticated/admin/users")({
  loader: ({ context }) => context.queryClient.ensureQueryData(adminUsersQuery()),
  component: UsersPage,
});

type UserRow = AdminUser;

const ROLE_BADGE: Record<AppRole, "info" | "teal" | "violet"> = { patient: "info", caregiver: "teal", admin: "violet" };

function UsersPage() {
  const me = useMe();
  const qc = useQueryClient();
  const setActive = useServerFn(setUserActiveFn);
  const { data: users } = useSuspenseQuery(adminUsersQuery());
  const [q, setQ] = useState("");
  const [role, setRole] = useState("all");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [viewing, setViewing] = useState<UserRow | null>(null);
  const [toggling, setToggling] = useState<UserRow | null>(null);
  const [busy, setBusy] = useState(false);

  const list = useMemo(
    () =>
      users.filter((u) => {
        const roles = u.user_roles.map((r) => r.role);
        const term = q.toLowerCase();
        return (
          (!term || u.full_name.toLowerCase().includes(term) || u.email.toLowerCase().includes(term)) &&
          (role === "all" || roles.includes(role as AppRole)) &&
          (status === "all" || (status === "active" ? u.is_active : !u.is_active))
        );
      }),
    [users, q, role, status],
  );
  const pg = paginate(list, page, 12);

  async function confirmToggle() {
    if (!toggling) return;
    setBusy(true);
    try {
      await setActive({ data: { userId: toggling.id, active: !toggling.is_active } });
      toast.success(`${toggling.full_name} ${toggling.is_active ? "deactivated" : "activated"}`);
      await qc.invalidateQueries({ queryKey: ["admin"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update the account");
    } finally {
      setBusy(false);
      setToggling(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="User Management" description="All registered accounts, their roles and status." />
      <div className="grid gap-3 rounded-xl border bg-card p-3 shadow-card md:grid-cols-[minmax(0,1fr)_180px_180px]">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search name or email…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search users" />
        </div>
        <Select value={role} onValueChange={(v) => { setRole(v); setPage(1); }}>
          <SelectTrigger aria-label="Filter by role">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All roles</SelectItem>
            <SelectItem value="patient">Patients</SelectItem>
            <SelectItem value="caregiver">Caregivers</SelectItem>
            <SelectItem value="admin">Administrators</SelectItem>
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
          <SelectTrigger aria-label="Filter by status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any status</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="inactive">Deactivated</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {list.length === 0 ? (
        <EmptyState icon={Users} title="No users match these filters" />
      ) : (
        <div className="rounded-xl border bg-card shadow-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="hidden md:table-cell">Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden lg:table-cell">Joined</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pg.items.map((u) => (
                <TableRow key={u.id}>
                  <TableCell>
                    <p className="font-medium">{u.full_name || "—"}</p>
                    {u.is_demo && <span className="text-[11px] text-warning-foreground">Demo data</span>}
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">{u.email}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {u.user_roles.map((r) => (
                        <Badge key={r.role} variant={ROLE_BADGE[r.role]}>
                          {ROLE_META[r.role].label}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell>{u.is_active ? <Badge variant="success">Active</Badge> : <Badge variant="danger">Deactivated</Badge>}</TableCell>
                  <TableCell className="hidden text-muted-foreground lg:table-cell">{formatYmd(u.created_at.slice(0, 10), { month: "short", day: "numeric", year: "numeric" })}</TableCell>
                  <TableCell className="text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Actions for ${u.full_name}`}>
                          <MoreVertical className="size-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setViewing(u)}>
                          <Eye className="size-4" /> View & edit
                        </DropdownMenuItem>
                        <DropdownMenuItem disabled={u.id === me.id} onSelect={() => setToggling(u)} className={u.is_active ? "text-destructive focus:text-destructive" : ""}>
                          {u.is_active ? <UserX className="size-4" /> : <UserCheck className="size-4" />} {u.is_active ? "Deactivate" : "Activate"}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="border-t px-4 pb-4">
            <Pager page={pg.page} pageCount={pg.pageCount} total={list.length} label="users" onPage={setPage} />
          </div>
        </div>
      )}

      <UserSheet user={viewing} onClose={() => setViewing(null)} />

      <AlertDialog open={!!toggling} onOpenChange={(o) => !o && setToggling(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{toggling?.is_active ? "Deactivate" : "Activate"} {toggling?.full_name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {toggling?.is_active
                ? "They will be signed out and can't sign in until reactivated. Their records are kept. This action is recorded in the audit log."
                : "They will be able to sign in again. This action is recorded in the audit log."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); void confirmToggle(); }} disabled={busy}>
              {busy && <Loader2 className="size-4 animate-spin" />} {toggling?.is_active ? "Deactivate" : "Activate"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function UserSheet({ user, onClose }: { user: UserRow | null; onClose: () => void }) {
  const qc = useQueryClient();
  const me = useMe();
  const { data: assignments = [] } = useQuery(adminAssignmentsQuery());
  const { data: audit = [] } = useQuery(auditLogsQuery(500));
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [newRole, setNewRole] = useState<AppRole>("patient");
  const [saving, setSaving] = useState(false);
  const [lastId, setLastId] = useState<string | null>(null);
  if (user && user.id !== lastId) {
    setLastId(user.id);
    setName(user.full_name);
    setPhone(user.phone ?? "");
    setNewRole(user.user_roles[0]?.role ?? "patient");
  }

  if (!user) return null;
  const roles = user.user_roles.map((r) => r.role);
  const mine = assignments.filter((a) => a.caregiver_id === user.id || a.patient_id === user.id);
  const activity = audit.filter((a) => a.target_id === user.id || a.actor_id === user.id).slice(0, 8);

  async function saveProfile() {
    if (!user) return;
    if (name.trim().length < 2) {
      toast.error("Enter a full name");
      return;
    }
    setSaving(true);
    const { error } = await supabase.from("profiles").update({ full_name: name.trim(), phone: phone.trim() || null }).eq("id", user.id);
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Profile updated");
    await qc.invalidateQueries({ queryKey: ["admin"] });
  }

  async function changeRole() {
    if (!user || roles.includes(newRole)) return;
    if (user.id === me.id) {
      toast.error("You can't change your own role.");
      return;
    }
    const { error: insErr } = await supabase.from("user_roles").insert({ user_id: user.id, role: newRole });
    if (insErr) {
      toast.error(insErr.message);
      return;
    }
    const { error: delErr } = await supabase.from("user_roles").delete().eq("user_id", user.id).neq("role", newRole);
    if (delErr) {
      toast.error(delErr.message);
      return;
    }
    toast.success(`Role changed to ${ROLE_META[newRole].label}`);
    await qc.invalidateQueries({ queryKey: ["admin"] });
    onClose();
  }

  return (
    <Sheet open={!!user} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{user.full_name}</SheetTitle>
          <SheetDescription>{user.email}</SheetDescription>
        </SheetHeader>
        <div className="space-y-6 px-4 pb-6">
          <div className="flex flex-wrap gap-1.5">
            {roles.map((r) => (
              <Badge key={r} variant={ROLE_BADGE[r]}>
                {ROLE_META[r].label}
              </Badge>
            ))}
            {user.is_active ? <Badge variant="success">Active</Badge> : <Badge variant="danger">Deactivated</Badge>}
            {user.is_demo && <Badge variant="warning">Demo data</Badge>}
          </div>
          <section className="space-y-3">
            <h3 className="text-sm font-semibold">Profile</h3>
            <div className="space-y-1.5">
              <Label htmlFor="u-name">Full name</Label>
              <Input id="u-name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="u-phone">Phone</Label>
              <Input id="u-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <Button size="sm" onClick={() => void saveProfile()} disabled={saving}>
              Save profile
            </Button>
          </section>
          <section className="space-y-3">
            <h3 className="text-sm font-semibold">Role</h3>
            <div className="flex gap-2">
              <Select value={newRole} onValueChange={(v) => setNewRole(v as AppRole)}>
                <SelectTrigger className="flex-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="patient">Patient</SelectItem>
                  <SelectItem value="caregiver">Caregiver</SelectItem>
                  <SelectItem value="admin">Administrator</SelectItem>
                </SelectContent>
              </Select>
              <Button size="sm" variant="outline" disabled={roles.includes(newRole) || user.id === me.id} onClick={() => void changeRole()}>
                Change role
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">Role changes are recorded in the audit log.</p>
          </section>
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Caregiver assignments</h3>
            {mine.length === 0 ? (
              <p className="text-sm text-muted-foreground">None.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {mine.map((a) => (
                  <li key={a.id} className="flex items-center justify-between">
                    <span>
                      {a.caregiver?.full_name} → {a.patient?.full_name}
                    </span>
                    <Badge variant={a.status === "active" ? "success" : "muted"}>{a.status}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Recent activity</h3>
            <AuditList rows={activity} />
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}
