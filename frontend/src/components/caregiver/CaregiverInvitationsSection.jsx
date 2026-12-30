import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clock, Loader2, RefreshCw, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/app/SectionCard";
import { invitationService } from "@/services/invitationService";
import { extractErrorMessage } from "@/services/api";
import { formatDateTime } from "@/utils/time";
import { maskEmail, PERMISSION_LABEL } from "@/utils/permissions";

const STATUS_BADGE = {
  pending: { label: "Pending", variant: "warning" },
  accepted: { label: "Accepted", variant: "success" },
  rejected: { label: "Rejected", variant: "danger" },
  expired: { label: "Expired", variant: "muted" },
  cancelled: { label: "Cancelled", variant: "muted" },
  revoked: { label: "Revoked", variant: "danger" },
};

export function CaregiverInvitationsSection({ compact = false, refreshTrigger = 0, onChanged }) {
  const [data, setData] = useState({ incoming: [], outgoing: [] });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await invitationService.list();
      setData(res || { incoming: [], outgoing: [] });
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshTrigger]);

  async function respond(inv, accept) {
    setBusyId(inv.id);
    try {
      if (accept) {
        await invitationService.acceptById(inv.id);
        toast.success(`Accepted invitation from ${inv.inviter_name || "patient"}`);
      } else {
        await invitationService.rejectById(inv.id);
        toast.success("Invitation declined");
      }
      await load();
      onChanged?.();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Failed to update invitation."));
    } finally {
      setBusyId(null);
    }
  }

  async function cancelInvite(inv) {
    setBusyId(inv.id);
    try {
      await invitationService.cancel(inv.id);
      toast.success("Invitation cancelled");
      await load();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Failed to cancel invitation."));
    } finally {
      setBusyId(null);
    }
  }

  async function resendInvite(inv) {
    setBusyId(inv.id);
    try {
      const res = await invitationService.resend(inv.id);
      if (res.invite_url) {
        await navigator.clipboard.writeText(res.invite_url).catch(() => {});
      }
      toast.success(res.email_sent ? "Invitation resent by email" : "Fresh invite link generated & copied");
      await load();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Failed to resend invitation."));
    } finally {
      setBusyId(null);
    }
  }

  const incomingPending = (data.incoming || []).filter((i) => i.invitation_status === "pending");
  const outgoing = data.outgoing || [];

  if (!loading && incomingPending.length === 0 && outgoing.length === 0) {
    return null;
  }

  return (
    <SectionCard
      title="Pending & Sent Invitations"
      description="Connections become active only after explicit acceptance by the recipient."
    >
      <div className="space-y-4">
        {incomingPending.length > 0 && (
          <div className="space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-warning-foreground">
              Invitations From Patients ({incomingPending.length})
            </p>
            {incomingPending.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning-soft/30 p-3.5"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm">{inv.inviter_name || "Patient"}</span>
                    {inv.relationship && <Badge variant="outline">{inv.relationship}</Badge>}
                    <Badge variant="warning">Pending your acceptance</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {inv.inviter_email ? maskEmail(inv.inviter_email) : ""}
                    {inv.message ? ` · “${inv.message}”` : ""}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {(inv.requested_permissions || []).slice(0, 4).map((p) => (
                      <Badge key={p} variant="secondary" className="text-[11px] font-normal">
                        {PERMISSION_LABEL[p] || p}
                      </Badge>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" disabled={busyId === inv.id} onClick={() => void respond(inv, true)}>
                    {busyId === inv.id ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />}
                    Accept
                  </Button>
                  <Button size="sm" variant="outline" disabled={busyId === inv.id} onClick={() => void respond(inv, false)}>
                    <XCircle className="size-3.5" /> Reject
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {outgoing.length > 0 && (
          <div className="space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Patient Invitations You Sent ({outgoing.length})
            </p>
            <ul className="divide-y rounded-xl border">
              {(compact ? outgoing.slice(0, 5) : outgoing).map((inv) => {
                const st = STATUS_BADGE[inv.invitation_status] || { label: inv.invitation_status, variant: "muted" };
                return (
                  <li key={inv.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{inv.invitee_name || inv.invitee_email || inv.invitee_phone}</span>
                        {inv.relationship && <Badge variant="outline">{inv.relationship}</Badge>}
                        <Badge variant={st.variant}>{st.label}</Badge>
                      </div>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Clock className="size-3" />
                        {[inv.invitee_email, inv.invitee_phone, `Expires ${formatDateTime(inv.expires_at)}`].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    {(inv.invitation_status === "pending" || inv.invitation_status === "expired") && (
                      <div className="flex items-center gap-2">
                        <Button size="sm" variant="outline" disabled={busyId === inv.id} onClick={() => void resendInvite(inv)}>
                          <RefreshCw className="size-3.5" /> Resend
                        </Button>
                        {inv.invitation_status === "pending" && (
                          <Button size="sm" variant="ghost" disabled={busyId === inv.id} onClick={() => void cancelInvite(inv)}>
                            Cancel
                          </Button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </SectionCard>
  );
}
