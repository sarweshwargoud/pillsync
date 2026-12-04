import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Loader2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Choose a new password — PillSync" },
      { name: "description", content: "Set a new password for your PillSync account." },
      { property: "og:title", content: "Choose a new password — PillSync" },
      { property: "og:description", content: "Set a new password for your PillSync account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPassword,
});

function ResetPassword() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [checked, setChecked] = useState(false);
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const isRecovery = window.location.hash.includes("type=recovery");
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setReady(true);
    });
    void supabase.auth.getSession().then(({ data: s }) => {
      if (s.session && isRecovery) setReady(true);
      setChecked(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  async function submit(e: React.FormEvent) {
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
    const { error: err } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    await supabase.auth.signOut();
    toast.success("Password updated. Please sign in with your new password.");
    await navigate({ to: "/login", replace: true });
  }

  return (
    <AuthLayout>
      {!ready && checked ? (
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
            <Button type="submit" className="w-full" disabled={busy || !ready}>
              {busy && <Loader2 className="size-4 animate-spin" />} Update password
            </Button>
          </form>
        </>
      )}
    </AuthLayout>
  );
}
