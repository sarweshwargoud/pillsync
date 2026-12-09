import { useState } from "react";
import { CheckCircle2, Copy, Loader2, Mail, ShieldCheck, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { invitationService } from "@/services/invitationService";
import { extractErrorMessage } from "@/services/api";
import {
  DEFAULT_ASSISTED_PERMISSIONS,
  DEFAULT_VIEW_ONLY_PERMISSIONS,
  PERMISSION_OPTIONS,
  RELATIONSHIP_OPTIONS,
} from "@/utils/permissions";

export function AddPatientDialog({ open, onOpenChange, onAssigned }) {
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [relationship, setRelationship] = useState("Parent");
  const [customRel, setCustomRel] = useState("");
  const [message, setMessage] = useState("");
  const [perms, setPerms] = useState([...DEFAULT_ASSISTED_PERMISSIONS]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [inviteResult, setInviteResult] = useState(null);

  function resetState() {
    setEmail("");
    setPhone("");
    setRelationship("Parent");
    setCustomRel("");
    setMessage("");
    setPerms([...DEFAULT_ASSISTED_PERMISSIONS]);
    setError("");
    setInviteResult(null);
  }

  function handleOpenChange(next) {
    if (!next) resetState();
    onOpenChange(next);
  }

  function togglePerm(key) {
    if (key === "view_profile") return;
    setPerms((prev) => (prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]));
  }

  async function handleInvite(e) {
    e.preventDefault();
    setError("");
    if (!email.trim() && !phone.trim()) {
      setError("Please enter the patient's email address or phone number.");
      return;
    }
    setSubmitting(true);
    try {
      const rel = relationship === "Other" && customRel.trim() ? customRel.trim() : relationship;
      const res = await invitationService.create({
        direction: "caregiver_to_patient",
        invitee_email: email.trim() || undefined,
        invitee_phone: phone.trim() || undefined,
        relationship: rel,
        requested_permissions: perms,
        can_manage_stock: perms.includes("manage_refills"),
        message: message.trim() || undefined,
      });
      setInviteResult(res);
      toast.success(
        res.email_sent
          ? `Invitation sent to ${res.invitation.invitee_email}`
          : "Pending invitation created. Wait for the patient to accept.",
      );
      await onAssigned?.();
    } catch (err) {
      setError(extractErrorMessage(err, "Could not send patient invitation."));
    } finally {
      setSubmitting(false);
    }
  }

  async function copyLink() {
    if (!inviteResult?.invite_url) return;
    try {
      await navigator.clipboard.writeText(inviteResult.invite_url);
      toast.success("Invite link copied to clipboard");
    } catch {
      toast.error("Copy failed — select and copy the link manually.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserPlus className="size-5 text-primary" /> Invite Patient to Connect
          </DialogTitle>
          <DialogDescription>
            Send a patient connection request. For privacy, the patient must explicitly accept before you can view or manage their medicines.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </div>
        )}

        {inviteResult ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-primary/30 bg-primary-soft/40 p-3.5 text-sm">
              <div className="flex items-center gap-2 font-semibold text-foreground">
                <CheckCircle2 className="size-4 text-success" />
                Invitation Pending Approval ({inviteResult.invitation.invitee_email || inviteResult.invitation.invitee_phone})
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {inviteResult.existing_account
                  ? "This patient already has a PillSync account and received an in-app notification. Once they accept, they will appear under My Patients."
                  : "If they do not have an account yet, share this link so they can register and choose whether to accept."}
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="invite-url-box">Shareable invitation link (7-day expiry)</Label>
              <div className="flex gap-2">
                <Input id="invite-url-box" readOnly value={inviteResult.invite_url} className="font-mono text-xs" />
                <Button type="button" variant="outline" size="sm" onClick={copyLink}>
                  <Copy className="mr-1 size-3.5" /> Copy
                </Button>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setInviteResult(null)}>
                Send another
              </Button>
              <Button type="button" onClick={() => handleOpenChange(false)}>
                Done
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={handleInvite} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="invite-patient-email">Patient email</Label>
                <Input
                  id="invite-patient-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="patient@example.com"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="invite-patient-phone">Patient phone (optional)</Label>
                <Input
                  id="invite-patient-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="invite-patient-rel">Your relationship to the patient</Label>
                <Select value={relationship} onValueChange={setRelationship}>
                  <SelectTrigger id="invite-patient-rel">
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
                  <Label htmlFor="invite-patient-rel-other">Specify relationship</Label>
                  <Input
                    id="invite-patient-rel-other"
                    value={customRel}
                    onChange={(e) => setCustomRel(e.target.value)}
                    placeholder="e.g. Neighbour, Family Doctor"
                  />
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="flex items-center gap-1.5">
                  <ShieldCheck className="size-4 text-primary" /> Requested Access Permissions
                </Label>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs"
                    onClick={() => setPerms([...DEFAULT_VIEW_ONLY_PERMISSIONS])}
                  >
                    Monitor only
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs"
                    onClick={() => setPerms([...DEFAULT_ASSISTED_PERMISSIONS])}
                  >
                    Caregiver assisted
                  </Button>
                </div>
              </div>
              <div className="grid gap-1.5 rounded-xl border bg-muted/20 p-3 sm:grid-cols-2">
                {PERMISSION_OPTIONS.map((perm) => (
                  <label key={perm.key} className="flex cursor-pointer items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={perms.includes(perm.key)}
                      disabled={perm.locked}
                      onChange={() => togglePerm(perm.key)}
                      className="size-3.5 accent-primary"
                    />
                    <span>{perm.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="invite-patient-msg">Message (optional)</Label>
              <Textarea
                id="invite-patient-msg"
                rows={2}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="I'd like to help organize your daily medicines and refill reminders."
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <Mail className="mr-1.5 size-4" />}
                Send Patient Invitation
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
