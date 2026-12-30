import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  CheckCircle2,
  Clock,
  Copy,
  HeartHandshake,
  Loader2,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  UserPlus,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SectionCard } from "@/components/app/SectionCard";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { invitationService } from "@/services/invitationService";
import { patientService } from "@/services/patientService";
import { extractErrorMessage } from "@/services/api";
import { formatDateTime, timeAgo } from "@/utils/time";
import {
  DEFAULT_ASSISTED_PERMISSIONS,
  DEFAULT_VIEW_ONLY_PERMISSIONS,
  maskEmail,
  PERMISSION_LABEL,
  PERMISSION_OPTIONS,
  RELATIONSHIP_OPTIONS,
} from "@/utils/permissions";

const STATUS_BADGE = {
  pending: { label: "Pending", variant: "warning" },
  accepted: { label: "Accepted", variant: "success" },
  rejected: { label: "Rejected", variant: "danger" },
  expired: { label: "Expired", variant: "muted" },
  cancelled: { label: "Cancelled", variant: "muted" },
  revoked: { label: "Revoked", variant: "danger" },
};

export function FamilyCaregiverAccessSection({ compact = false, onChanged }) {
  const [caregivers, setCaregivers] = useState([]);
  const [consents, setConsents] = useState([]);
  const [invitations, setInvitations] = useState({ incoming: [], outgoing: [] });
  const [loading, setLoading] = useState(true);

  // Invite caregiver modal
  const [inviteOpen, setInviteOpen] = useState(false);
  const [cgName, setCgName] = useState("");
  const [cgEmail, setCgEmail] = useState("");
  const [cgPhone, setCgPhone] = useState("");
  const [relationship, setRelationship] = useState("Daughter");
  const [customRelationship, setCustomRelationship] = useState("");
  const [selectedPerms, setSelectedPerms] = useState(DEFAULT_VIEW_ONLY_PERMISSIONS);
  const [message, setMessage] = useState("");
  const [inviteSubmitting, setInviteSubmitting] = useState(false);
  const [inviteResult, setInviteResult] = useState(null);

  // Manage Access modal
  const [manageTarget, setManageTarget] = useState(null);
  const [managePerms, setManagePerms] = useState([]);
  const [manageSaving, setManageSaving] = useState(false);
  const [actionBusyId, setActionBusyId] = useState(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cgRows, consentRows, invData] = await Promise.all([
        patientService.getCaregivers(),
        patientService.listConsents().catch(() => []),
        invitationService.list().catch(() => ({ incoming: [], outgoing: [] })),
      ]);
      setCaregivers(cgRows || []);
      setConsents(consentRows || []);
      setInvitations(invData || { incoming: [], outgoing: [] });
    } catch {
      // keep existing UI usable
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  function hasEscalationConsent(caregiverId) {
    const latest = consents.find(
      (c) => c.caregiver_id === caregiverId && c.consent_type === "missed_dose_escalation",
    );
    return !latest || latest.status === "granted";
  }

  async function toggleEscalationConsent(caregiverId, granted) {
    try {
      await patientService.updateConsent({
        caregiver_id: caregiverId,
        consent_type: "missed_dose_escalation",
        status: granted ? "granted" : "revoked",
      });
      toast.success(granted ? "Missed-dose alert consent enabled" : "Missed-dose alert consent revoked");
      await loadAll();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Failed to update alert consent."));
    }
  }

  async function handleRemoveCaregiver(assignment) {
    try {
      await patientService.updateCaregiver(assignment.id, { status: "removed" });
      toast.success(`Removed caregiver access for ${assignment.caregiver?.full_name || "caregiver"}`);
      await loadAll();
      onChanged?.();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Failed to remove caregiver."));
    }
  }

  function openManageModal(assignment) {
    setManageTarget(assignment);
    setManagePerms(
      Array.isArray(assignment.permissions) && assignment.permissions.length > 0
        ? [...assignment.permissions]
        : [...DEFAULT_VIEW_ONLY_PERMISSIONS],
    );
  }

  async function saveManagedPermissions() {
    if (!manageTarget) return;
    setManageSaving(true);
    try {
      await patientService.updateCaregiverPermissions(manageTarget.id, { permissions: managePerms });
      toast.success(`Updated access permissions for ${manageTarget.caregiver?.full_name || "caregiver"}`);
      setManageTarget(null);
      await loadAll();
      onChanged?.();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Failed to save permissions."));
    } finally {
      setManageSaving(false);
    }
  }

  function togglePerm(list, setList, key) {
    if (key === "view_profile") return;
    setList((prev) => (prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]));
  }

  function resetInviteForm() {
    setCgName("");
    setCgEmail("");
    setCgPhone("");
    setRelationship("Daughter");
    setCustomRelationship("");
    setSelectedPerms([...DEFAULT_VIEW_ONLY_PERMISSIONS]);
    setMessage("");
    setInviteResult(null);
  }

  async function submitInvite(e) {
    e.preventDefault();
    if (!cgEmail.trim() && !cgPhone.trim()) {
      toast.error("Please enter the caregiver's email address or phone number.");
      return;
    }
    setInviteSubmitting(true);
    try {
      const rel = relationship === "Other" && customRelationship.trim() ? customRelationship.trim() : relationship;
      const res = await invitationService.create({
        direction: "patient_to_caregiver",
        invitee_name: cgName.trim() || undefined,
        invitee_email: cgEmail.trim() || undefined,
        invitee_phone: cgPhone.trim() || undefined,
        relationship: rel,
        requested_permissions: selectedPerms,
        can_manage_stock: selectedPerms.includes("manage_refills"),
        message: message.trim() || undefined,
      });
      setInviteResult(res);
      toast.success(
        res.email_sent
          ? `Invitation emailed to ${res.invitation.invitee_email}`
          : "Caregiver invitation created (share the invite link below if needed).",
      );
      await loadAll();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Could not create caregiver invitation."));
    } finally {
      setInviteSubmitting(false);
    }
  }

  async function handleIncomingAction(inv, accept) {
    setActionBusyId(inv.id);
    try {
      if (accept) {
        await invitationService.acceptById(inv.id);
        toast.success(`Accepted invitation from ${inv.inviter_name || "caregiver"}`);
      } else {
        await invitationService.rejectById(inv.id);
        toast.success("Invitation rejected");
      }
      await loadAll();
      onChanged?.();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Failed to respond to invitation."));
    } finally {
      setActionBusyId(null);
    }
  }

  async function handleCancelOutgoing(inv) {
    setActionBusyId(inv.id);
    try {
      await invitationService.cancel(inv.id);
      toast.success("Invitation cancelled");
      await loadAll();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Failed to cancel invitation."));
    } finally {
      setActionBusyId(null);
    }
  }

  async function handleResendOutgoing(inv) {
    setActionBusyId(inv.id);
    try {
      const res = await invitationService.resend(inv.id);
      if (res.invite_url) {
        await navigator.clipboard.writeText(res.invite_url).catch(() => {});
      }
      toast.success(res.email_sent ? "Invitation resent by email" : "Fresh invite link generated and copied");
      await loadAll();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Failed to resend invitation."));
    } finally {
      setActionBusyId(null);
    }
  }

  const pendingIncoming = (invitations.incoming || []).filter((i) => i.invitation_status === "pending");
  const outgoingList = invitations.outgoing || [];
  const pastIncoming = (invitations.incoming || []).filter((i) => i.invitation_status !== "pending");
  const allHistory = [...outgoingList, ...pastIncoming].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );

  return (
    <div className="space-y-6">
      <SectionCard
        title="Family & Caregiver Access"
        description="You control who can view or assist with your medications. Caregivers only get access after an invitation is explicitly accepted."
        action={
          <div className="flex flex-wrap gap-2">
            {compact && (
              <Button asChild variant="outline" size="sm">
                <Link to="/patient/settings">Manage all</Link>
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              onClick={() => {
                resetInviteForm();
                setInviteOpen(true);
              }}
            >
              <UserPlus className="size-4" /> Invite Caregiver
            </Button>
          </div>
        }
      >
        {pendingIncoming.length > 0 && (
          <div className="mb-5 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-warning-foreground">
              Incoming Caregiver Requests ({pendingIncoming.length})
            </p>
            <div className="space-y-2.5">
              {pendingIncoming.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning-soft/30 p-3.5"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-sm">{inv.inviter_name || "Caregiver"}</p>
                      {inv.relationship && <Badge variant="outline">{inv.relationship}</Badge>}
                      <Badge variant="warning">Awaiting your approval</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {inv.inviter_email ? maskEmail(inv.inviter_email) : ""}
                      {inv.message ? ` · “${inv.message}”` : ""}
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {(inv.requested_permissions || []).slice(0, 5).map((p) => (
                        <Badge key={p} variant="secondary" className="text-[11px] font-normal">
                          {PERMISSION_LABEL[p] || p}
                        </Badge>
                      ))}
                      {(inv.requested_permissions || []).length > 5 && (
                        <Badge variant="secondary" className="text-[11px] font-normal">
                          +{inv.requested_permissions.length - 5} more
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      disabled={actionBusyId === inv.id}
                      onClick={() => void handleIncomingAction(inv, true)}
                    >
                      {actionBusyId === inv.id ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />}
                      Accept Invitation
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={actionBusyId === inv.id}
                      onClick={() => void handleIncomingAction(inv, false)}
                    >
                      <XCircle className="size-3.5" /> Reject
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Assigned Caregivers ({caregivers.length})
          </p>
          {loading && caregivers.length === 0 ? (
            <p className="text-sm text-muted-foreground">Loading caregivers…</p>
          ) : caregivers.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed p-4">
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <HeartHandshake className="size-4 text-primary" /> No caregivers are connected yet.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  resetInviteForm();
                  setInviteOpen(true);
                }}
              >
                <UserPlus className="size-3.5" /> Invite a family member
              </Button>
            </div>
          ) : (
            <ul className="divide-y rounded-xl border">
              {caregivers.map((c) => (
                <li key={c.id} className="space-y-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold">{c.caregiver?.full_name}</p>
                        {c.relationship && <Badge variant="outline">{c.relationship}</Badge>}
                        <Badge variant="success">Active</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {maskEmail(c.caregiver?.email)}
                        {` · Connected ${formatDateTime(c.assigned_at)}`}
                        {c.last_activity ? ` · Last activity ${timeAgo(c.last_activity)}` : " · No clinical activity logged"}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button type="button" size="sm" variant="outline" onClick={() => openManageModal(c)}>
                        <SlidersHorizontal className="size-3.5" /> Manage Access
                      </Button>
                      <ConfirmDialog
                        trigger={
                          <Button type="button" size="sm" variant="outline">
                            Remove Caregiver
                          </Button>
                        }
                        title={`Remove ${c.caregiver?.full_name ?? "this caregiver"}?`}
                        description="Revoking access takes effect immediately. They will no longer see your medications or prescriptions."
                        confirmLabel="Revoke Access"
                        destructive
                        onConfirm={() => void handleRemoveCaregiver(c)}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap gap-1.5">
                      {(c.permissions || []).map((p) => (
                        <Badge key={p} variant="secondary" className="text-[11px] font-normal">
                          {PERMISSION_LABEL[p] || p}
                        </Badge>
                      ))}
                    </div>
                    {!compact && (
                      <label className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Switch
                          checked={hasEscalationConsent(c.caregiver_id)}
                          onCheckedChange={(v) => void toggleEscalationConsent(c.caregiver_id, v)}
                          aria-label="Allow missed-dose escalation alerts"
                        />
                        Missed-dose escalation alerts
                      </label>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {(!compact || allHistory.length > 0) && (
          <div className="mt-6 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Invitation History ({allHistory.length})
            </p>
            {allHistory.length === 0 ? (
              <p className="text-sm text-muted-foreground">No invitations sent yet.</p>
            ) : (
              <ul className="divide-y rounded-xl border">
                {(compact ? allHistory.slice(0, 4) : allHistory).map((inv) => {
                  const st = STATUS_BADGE[inv.invitation_status] || { label: inv.invitation_status, variant: "muted" };
                  const isOutgoing = inv.direction === "patient_to_caregiver";
                  const personLabel = isOutgoing
                    ? inv.invitee_name || inv.invitee_email || inv.invitee_phone || "Invited Caregiver"
                    : inv.inviter_name || inv.inviter_email || "Caregiver";
                  return (
                    <li key={inv.id} className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-sm">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{personLabel}</span>
                          {inv.relationship && <Badge variant="outline">{inv.relationship}</Badge>}
                          <Badge variant={st.variant}>{st.label}</Badge>
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {isOutgoing ? "Sent by you" : "Sent to you"}
                          {inv.invitee_email ? ` · ${inv.invitee_email}` : ""}
                          {inv.invitee_phone ? ` · ${inv.invitee_phone}` : ""}
                          {` · Expires ${formatDateTime(inv.expires_at)}`}
                        </p>
                      </div>
                      {isOutgoing && (inv.invitation_status === "pending" || inv.invitation_status === "expired") && (
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={actionBusyId === inv.id}
                            onClick={() => void handleResendOutgoing(inv)}
                          >
                            <RefreshCw className="size-3.5" /> Resend
                          </Button>
                          {inv.invitation_status === "pending" && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={actionBusyId === inv.id}
                              onClick={() => void handleCancelOutgoing(inv)}
                            >
                              Cancel
                            </Button>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </SectionCard>

      {/* Invite Caregiver Dialog */}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Invite a Family Member or Caregiver</DialogTitle>
            <DialogDescription>
              Send a secure 7-day invitation. Your caregiver only gets access after they explicitly accept.
            </DialogDescription>
          </DialogHeader>

          {inviteResult ? (
            <div className="space-y-4 py-2">
              <div className="rounded-xl border border-success/40 bg-success-soft/30 p-4 text-sm">
                <p className="flex items-center gap-2 font-semibold text-success">
                  <CheckCircle2 className="size-4" /> Invitation is now Pending
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {inviteResult.email_sent
                    ? `Invitation email dispatched to ${inviteResult.invitation.invitee_email}.`
                    : "Email delivery is not configured in this environment, so share the secure link below directly with your caregiver."}
                </p>
              </div>
              <div className="space-y-1.5">
                <Label>Secure Invitation Link</Label>
                <div className="flex gap-2">
                  <Input readOnly value={inviteResult.invite_url} className="font-mono text-xs" />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      void navigator.clipboard.writeText(inviteResult.invite_url);
                      toast.success("Invite link copied");
                    }}
                  >
                    <Copy className="size-4" /> Copy
                  </Button>
                </div>
              </div>
              <DialogFooter>
                <Button type="button" onClick={() => setInviteOpen(false)}>
                  Done
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={submitInvite} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="cg-inv-name">Caregiver&apos;s full name (optional)</Label>
                  <Input
                    id="cg-inv-name"
                    value={cgName}
                    onChange={(e) => setCgName(e.target.value)}
                    placeholder="e.g. Ananya Rao"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cg-inv-rel">Relationship</Label>
                  <Select value={relationship} onValueChange={setRelationship}>
                    <SelectTrigger id="cg-inv-rel">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {RELATIONSHIP_OPTIONS.map((r) => (
                        <SelectItem key={r} value={r}>
                          {r}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {relationship === "Other" && (
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="cg-inv-rel-other">Specify relationship</Label>
                    <Input
                      id="cg-inv-rel-other"
                      value={customRelationship}
                      onChange={(e) => setCustomRelationship(e.target.value)}
                      placeholder="e.g. Neighbour, Home Nurse"
                    />
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="cg-inv-email">Caregiver&apos;s registered email</Label>
                  <Input
                    id="cg-inv-email"
                    type="email"
                    value={cgEmail}
                    onChange={(e) => setCgEmail(e.target.value)}
                    placeholder="caregiver@example.com"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cg-inv-phone">Phone number (optional)</Label>
                  <Input
                    id="cg-inv-phone"
                    value={cgPhone}
                    onChange={(e) => setCgPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label className="flex items-center gap-1.5">
                    <ShieldCheck className="size-4 text-primary" /> Access Permissions
                  </Label>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs"
                      onClick={() => setSelectedPerms([...DEFAULT_VIEW_ONLY_PERMISSIONS])}
                    >
                      Monitor &amp; alerts
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs"
                      onClick={() => setSelectedPerms([...DEFAULT_ASSISTED_PERMISSIONS])}
                    >
                      Full assistance
                    </Button>
                  </div>
                </div>
                <div className="grid gap-2 rounded-xl border bg-muted/20 p-3 sm:grid-cols-2">
                  {PERMISSION_OPTIONS.map((perm) => (
                    <label key={perm.key} className="flex cursor-pointer items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={selectedPerms.includes(perm.key)}
                        disabled={perm.locked}
                        onChange={() => togglePerm(selectedPerms, setSelectedPerms, perm.key)}
                        className="size-3.5 accent-primary"
                      />
                      <span>{perm.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="cg-inv-msg">Personal message (optional)</Label>
                <Textarea
                  id="cg-inv-msg"
                  rows={2}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Hi! Please connect on PillSync to help keep track of my daily medicines."
                />
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setInviteOpen(false)} disabled={inviteSubmitting}>
                  Cancel
                </Button>
                <Button type="submit" disabled={inviteSubmitting}>
                  {inviteSubmitting && <Loader2 className="size-4 animate-spin" />}
                  Send Invitation
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Manage Access Modal */}
      <Dialog open={!!manageTarget} onOpenChange={(o) => !o && setManageTarget(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Manage Caregiver Access — {manageTarget?.caregiver?.full_name}</DialogTitle>
            <DialogDescription>
              Choose exactly which actions this caregiver can perform. Prescribed dosages always require your approval or a verified prescription.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 rounded-xl border bg-muted/20 p-3.5">
            {PERMISSION_OPTIONS.map((perm) => (
              <label key={perm.key} className="flex cursor-pointer items-center justify-between gap-3 py-1 text-sm">
                <span>{perm.label}</span>
                <input
                  type="checkbox"
                  checked={managePerms.includes(perm.key)}
                  disabled={perm.locked}
                  onChange={() => togglePerm(managePerms, setManagePerms, perm.key)}
                  className="size-4 accent-primary"
                />
              </label>
            ))}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setManageTarget(null)} disabled={manageSaving}>
              Cancel
            </Button>
            <Button type="button" disabled={manageSaving} onClick={() => void saveManagedPermissions()}>
              {manageSaving && <Loader2 className="size-4 animate-spin" />}
              Save Permissions
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
