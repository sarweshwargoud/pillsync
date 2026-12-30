import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Loader2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { AuthLayout } from "@/layouts/AuthLayout";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { authService } from "@/services/authService";
import { extractErrorMessage } from "@/services/api";

import { clearRecoveryToken, getRecoveryToken } from "@/services/authCallback";

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = getRecoveryToken() || searchParams.get("token");
  const navigate = useNavigate();
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (pw.length < 8 || !/[A-Z]/.test(pw) || !/[0-9]/.test(pw)) {
      setError("Use at least 8 characters with an uppercase letter and a number.");
      return;
    }
    if (pw !== confirm) {
      setError("Passwords don't match.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await authService.resetPassword(token, pw);
      clearRecoveryToken();
      toast.success("Password updated. Please sign in with your new password.");
      navigate("/login", { replace: true });
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout>
      {!token ? (
        <div className="rounded-2xl border bg-card p-8 text-center shadow-card">
          <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-warning-soft text-warning-foreground">
            <ShieldAlert className="size-7" />
          </span>
          <h1 className="mt-5 text-2xl font-bold">This link isn't valid</h1>
          <p className="mt-2 text-muted-foreground">Open the latest reset link from your email, or request a new one.</p>
          <Button asChild className="mt-6">
            <Link to="/forgot-password">Request a new link</Link>
          </Button>
        </div>
      ) : (
        <>
          <h1 className="text-3xl font-bold tracking-tight">Choose a new password</h1>
          <form onSubmit={submit} className="mt-6 space-y-4 rounded-2xl border bg-card p-6 shadow-card" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="pw">New password</Label>
              <PasswordInput id="pw" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirm">Confirm new password</Label>
              <PasswordInput id="confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" className="w-full" disabled={busy}>
              {busy && <Loader2 className="size-4 animate-spin" />} Update password
            </Button>
          </form>
        </>
      )}
    </AuthLayout>
  );
}
