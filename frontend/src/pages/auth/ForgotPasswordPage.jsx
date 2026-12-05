import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Loader2, MailCheck } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthLayout } from "@/layouts/AuthLayout";
import { authService } from "@/services/authService";
import { extractErrorMessage } from "@/services/api";

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState(null);
  const [sent, setSent] = useState(false);
  const [resetToken, setResetToken] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const parsed = z.string().trim().email().safeParse(email);
    if (!parsed.success) {
      setError("Enter a valid email address");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await authService.forgotPassword(parsed.data);
      setResetToken(res.reset_token || null);
      setSent(true);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout>
      <Link to="/login" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Back to sign in
      </Link>
      {sent ? (
        <div className="mt-6 rounded-2xl border bg-card p-8 text-center shadow-card">
          <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-success-soft text-success">
            <MailCheck className="size-7" />
          </span>
          <h1 className="mt-5 text-2xl font-bold">Check your inbox</h1>
          <p className="mt-2 text-muted-foreground">If an account exists for {email}, a reset link has been prepared.</p>
          {resetToken && (
            <Button asChild className="mt-5">
              <Link to={`/reset-password?token=${encodeURIComponent(resetToken)}`}>Continue to reset password</Link>
            </Button>
          )}
        </div>
      ) : (
        <>
          <h1 className="mt-5 text-3xl font-bold tracking-tight">Forgot your password?</h1>
          <p className="mt-2 text-muted-foreground">Enter your email and we'll send you a reset link.</p>
          <form onSubmit={submit} className="mt-6 space-y-4 rounded-2xl border bg-card p-6 shadow-card" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!error} />
              {error && <p className="text-xs text-destructive">{error}</p>}
            </div>
            <Button type="submit" className="w-full" disabled={busy}>
              {busy && <Loader2 className="size-4 animate-spin" />} Send reset link
            </Button>
          </form>
        </>
      )}
    </AuthLayout>
  );
}
