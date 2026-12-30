import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CalendarClock, CheckCircle2, HeartHandshake, Loader2, ShieldCheck, XCircle } from "lucide-react";
import { toast } from "sonner";
import { AuthLayout } from "@/layouts/AuthLayout";
import { AuthOrDivider, GoogleContinueButton } from "@/components/auth/GoogleContinueButton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { useAuth } from "@/context/AuthContext";
import { invitationService } from "@/services/invitationService";
import { extractErrorMessage } from "@/services/api";
import { PERMISSION_LABEL } from "@/utils/permissions";
import { browserTz, formatDateTime } from "@/utils/time";

export function PatientInvitePage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";
  const navigate = useNavigate();
  const { user, signIn, signUp } = useAuth();

  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [rejectedDone, setRejectedDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const [authTab, setAuthTab] = useState("signin");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");

  useEffect(() => {
    let active = true;
    if (!token) {
      setError("Invitation token is missing or invalid.");
      setLoading(false);
      return;
    }
    invitationService
      .preview(token)
      .then((res) => {
        if (!active) return;
        setPreview(res);
        setEmail(res.invitee_email || res.patient_email || "");
        setPhone(res.invitee_phone || "");
        setAuthTab(res.existing_account ? "signin" : "signup");
      })
      .catch((err) => {
        if (!active) return;
        setError(extractErrorMessage(err, "This invitation link is invalid or has expired."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const targetRole = preview?.direction === "patient_to_caregiver" ? "caregiver" : "patient";
  const dashboardPath = targetRole === "caregiver" ? "/caregiver/dashboard" : "/patient/dashboard";
  const hasMatchingRole = Boolean(user && user.roles?.includes(targetRole));

  async function acceptNow() {
    setError(null);
    setBusy(true);
    try {
      await invitationService.acceptByToken(token);
      toast.success(`Connected with ${preview?.inviter_name || "user"}!`);
      navigate(dashboardPath, { replace: true });
    } catch (err) {
      setError(extractErrorMessage(err, "Could not accept invitation."));
    } finally {
      setBusy(false);
    }
  }

  async function rejectNow() {
    setError(null);
    setBusy(true);
    try {
      await invitationService.rejectByToken(token);
      setRejectedDone(true);
      toast.success("Invitation rejected");
    } catch (err) {
      setError(extractErrorMessage(err, "Could not reject invitation."));
    } finally {
      setBusy(false);
    }
  }

  async function handleSignIn(e) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await signIn({ email: email.trim(), password, role: targetRole, remember: true });
      toast.success("Signed in. Review the requested permissions below and choose Accept or Reject.");
    } catch (err) {
      setError(extractErrorMessage(err, "Could not sign in."));
    } finally {
      setBusy(false);
    }
  }

  async function handleSignUp(e) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      // Security requirement: registration never auto-connects; explicit acceptance click is required next.
      const account = await signUp({
        full_name: fullName.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        password,
        role: targetRole,
        timezone: browserTz(),
      });
      if (!account) {
        setPassword("");
        setAuthTab("signin");
        toast.info("Verify your email, then return to this invitation to sign in.");
        return;
      }
      toast.success("Account created! Please click Accept or Reject below to respond to the invitation.");
    } catch (err) {
      setError(extractErrorMessage(err, "Could not create account."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout>
      <div className="space-y-6">
        <div className="flex items-start gap-3">
          <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
            <HeartHandshake className="size-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">PillSync Connection Invitation</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Review who invited you and the exact permissions requested before connecting.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 rounded-xl border p-6 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Verifying invitation…
          </div>
        ) : error && !preview ? (
          <Alert variant="destructive">
            <AlertDescription className="space-y-3">
              <p>{error}</p>
              <Button asChild size="sm" variant="outline">
                <Link to="/login">Go to sign in</Link>
              </Button>
            </AlertDescription>
          </Alert>
        ) : rejectedDone ? (
          <Alert>
            <AlertDescription className="space-y-3">
              <p className="font-medium">You declined this invitation. No medical access was granted.</p>
              <Button asChild size="sm" variant="outline">
                <Link to={dashboardPath}>Go to Dashboard</Link>
              </Button>
            </AlertDescription>
          </Alert>
        ) : (
          preview && (
            <>
              <div className="space-y-3 rounded-xl border bg-primary-soft/25 p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-foreground">{preview.inviter_name}</p>
                  <Badge variant="outline" className="capitalize">
                    {preview.inviter_role}
                  </Badge>
                </div>
                <div className="grid gap-1 text-xs text-muted-foreground">
                  {preview.relationship && (
                    <p>
                      Relationship: <span className="font-medium text-foreground">{preview.relationship}</span>
                    </p>
                  )}
                  {preview.patient_name && preview.direction === "patient_to_caregiver" && (
                    <p>
                      Patient: <span className="font-medium text-foreground">{preview.patient_name}</span>
                    </p>
                  )}
                  {(preview.invitee_email || preview.invitee_phone) && (
                    <p>
                      Recipient: <span className="font-medium text-foreground">{preview.invitee_email || preview.invitee_phone}</span>
                    </p>
                  )}
                  {preview.expires_at && (
                    <p className="flex items-center gap-1">
                      <CalendarClock className="size-3.5" /> Expires {formatDateTime(preview.expires_at)} · Status:{" "}
                      <span className="font-medium capitalize text-foreground">{preview.invitation_status}</span>
                    </p>
                  )}
                </div>
                {preview.message && <p className="rounded-lg bg-background/80 p-2.5 text-xs italic">“{preview.message}”</p>}

                <div className="space-y-1.5 pt-1">
                  <p className="flex items-center gap-1 text-xs font-semibold text-foreground">
                    <ShieldCheck className="size-3.5 text-primary" /> Requested Permissions
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(preview.requested_permissions || []).map((p) => (
                      <Badge key={p} variant="secondary" className="text-[11px] font-normal">
                        {PERMISSION_LABEL[p] || p}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>

              {preview.invitation_status !== "pending" ? (
                <Alert variant="destructive">
                  <AlertDescription className="space-y-2">
                    <p>This invitation is no longer pending (status: {preview.invitation_status}).</p>
                    <Button asChild size="sm" variant="outline">
                      <Link to={dashboardPath}>Go to Dashboard</Link>
                    </Button>
                  </AlertDescription>
                </Alert>
              ) : (
                <>
                  {error && (
                    <Alert variant="destructive">
                      <AlertDescription>{error}</AlertDescription>
                    </Alert>
                  )}

                  {hasMatchingRole ? (
                    <div className="space-y-4">
                      <p className="text-sm text-muted-foreground">
                        Signed in as <span className="font-medium text-foreground">{user.email}</span> ({targetRole}).
                      </p>
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <Button type="button" disabled={busy} onClick={() => void acceptNow()}>
                          {busy ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <CheckCircle2 className="mr-1.5 size-4" />}
                          Accept Invitation
                        </Button>
                        <Button type="button" variant="outline" disabled={busy} onClick={() => void rejectNow()}>
                          <XCircle className="mr-1.5 size-4" /> Reject Invitation
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <GoogleContinueButton
                        role={targetRole}
                        nextPath={`/invite?token=${encodeURIComponent(token)}`}
                        label={`Continue with Google (${targetRole})`}
                        disabled={busy}
                        onError={setError}
                      />
                      <AuthOrDivider />
                      <Tabs value={authTab} onValueChange={setAuthTab}>
                        <TabsList className="grid w-full grid-cols-2">
                          <TabsTrigger value="signin">Sign in ({targetRole})</TabsTrigger>
                          <TabsTrigger value="signup">New {targetRole} account</TabsTrigger>
                        </TabsList>

                      <TabsContent value="signin" className="mt-4">
                        <form onSubmit={handleSignIn} className="space-y-4">
                          <div className="space-y-1.5">
                            <Label htmlFor="invite-signin-email">Email</Label>
                            <Input
                              id="invite-signin-email"
                              type="email"
                              required
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label htmlFor="invite-signin-pw">Password</Label>
                            <PasswordInput
                              id="invite-signin-pw"
                              required
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                            />
                          </div>
                          <Button type="submit" className="w-full" disabled={busy}>
                            {busy && <Loader2 className="mr-1.5 size-4 animate-spin" />}
                            Sign in to Review &amp; Respond
                          </Button>
                        </form>
                      </TabsContent>

                      <TabsContent value="signup" className="mt-4">
                        <form onSubmit={handleSignUp} className="space-y-4">
                          <div className="space-y-1.5">
                            <Label htmlFor="invite-signup-name">Full name</Label>
                            <Input
                              id="invite-signup-name"
                              required
                              minLength={2}
                              value={fullName}
                              onChange={(e) => setFullName(e.target.value)}
                              placeholder="Your full name"
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label htmlFor="invite-signup-email">Email</Label>
                            <Input
                              id="invite-signup-email"
                              type="email"
                              required
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label htmlFor="invite-signup-phone">Phone (optional)</Label>
                            <Input
                              id="invite-signup-phone"
                              value={phone}
                              onChange={(e) => setPhone(e.target.value)}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label htmlFor="invite-signup-pw">Create password</Label>
                            <PasswordInput
                              id="invite-signup-pw"
                              required
                              minLength={8}
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                            />
                          </div>
                          <Button type="submit" className="w-full" disabled={busy}>
                            {busy && <Loader2 className="mr-1.5 size-4 animate-spin" />}
                            Create {targetRole} account
                          </Button>
                        </form>
                        </TabsContent>
                      </Tabs>
                    </div>
                  )}
                </>
              )}
            </>
          )
        )}
      </div>
    </AuthLayout>
  );
}
