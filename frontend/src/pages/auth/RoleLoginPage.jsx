import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { AlertCircle, ArrowLeft, FlaskConical, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AuthLayout } from "@/layouts/AuthLayout";
import { AuthOrDivider, GoogleContinueButton } from "@/components/auth/GoogleContinueButton";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { ROLE_CARD } from "@/components/auth/RoleCards";
import { DEMO_ACCOUNTS, isAppRole, ROLE_META } from "@/utils/constants";
import { browserTz } from "@/utils/time";
import { useAuth } from "@/context/AuthContext";
import { authService } from "@/services/authService";
import { extractErrorMessage } from "@/services/api";

const schema = z.object({
  email: z.string().trim().min(1, "Enter your email").email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
  remember: z.boolean(),
});

export function RoleLoginPage() {
  const { role: roleParam } = useParams();
  const [searchParams] = useSearchParams();
  const verification = searchParams.get("verification");
  const demo = searchParams.get("demo") === "true" || searchParams.get("demo") === "1";

  const validRole = isAppRole(roleParam);
  const role = validRole ? roleParam : "patient";
  const card = ROLE_CARD[role];
  const navigate = useNavigate();
  const { signIn, authOptions } = useAuth();
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);
  const autoRan = useRef(false);

  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "", remember: true },
  });

  function finish() {
    toast.success(`Welcome back! Signed in as ${ROLE_META[role].label.toLowerCase()}.`);
    navigate(ROLE_META[role].dashboard, { replace: true });
  }

  async function onSubmit(values) {
    setError(null);
    setBusy("form");
    try {
      await signIn({ email: values.email, password: values.password, role, remember: values.remember });
      finish();
    } catch (e) {
      setError(extractErrorMessage(e, "Sign-in failed. Please try again."));
    } finally {
      setBusy(null);
    }
  }

  async function demoLogin() {
    const acc = DEMO_ACCOUNTS[role];
    form.setValue("email", acc.email);
    form.setValue("password", acc.password);
    form.setValue("remember", true);
    setError(null);
    setBusy("demo");
    try {
      try {
        await signIn({ email: acc.email, password: acc.password, role, remember: true });
      } catch (e) {
        if (e?.response?.status === 403) throw e;
        toast.info("Setting up the demo account with sample data…");
        await authService.setupDemo(browserTz());
        await signIn({ email: acc.email, password: acc.password, role, remember: true });
      }
      finish();
    } catch (e) {
      setError(extractErrorMessage(e, "The demo account could not be opened. Please try again."));
    } finally {
      setBusy(null);
    }
  }

  useEffect(() => {
    if (authOptions.demo && validRole && demo && !autoRan.current) {
      autoRan.current = true;
      void demoLogin();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authOptions.demo, demo, validRole]);

  if (!validRole) return <Navigate to="/login" replace />;

  const errors = form.formState.errors;

  return (
    <AuthLayout>
      <Link to="/login" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> All sign-in options
      </Link>
      <div className="mt-5 flex items-center gap-3">
        <span className={`grid size-12 place-items-center rounded-xl ${card.tone}`}>
          <card.icon className="size-6" />
        </span>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{card.title}</h1>
          <p className="text-sm text-muted-foreground">{card.description}</p>
        </div>
      </div>

      {!error && verification && (
        <p role="status" className="mt-4 rounded-xl bg-primary-soft p-4 text-sm text-primary">
          {verification === "pending"
            ? "Check your inbox for a verification link. After you verify your email, sign in here."
            : verification === "confirmed" ? "Email verified. Sign in to continue." : "This email link expired. Request a new link."}
        </p>
      )}

      {error && (
        <Alert variant="destructive" className="mt-6">
          <AlertCircle className="size-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {authOptions.supabase_auth && (verification === "pending" || verification === "expired" || error?.includes("verify your address")) && (
        <Button variant="link" size="sm" className="mt-2" disabled={busy !== null} onClick={async () => {
          if (!await form.trigger("email")) return;
          setBusy("resend");
          try {
            await authService.resendVerification(form.getValues("email").trim(), role);
            toast.success("Check your inbox for a new verification link.");
          } catch (err) {
            toast.error(extractErrorMessage(err));
          } finally {
            setBusy(null);
          }
        }}>Resend verification email</Button>
      )}

      <div className="mt-6 rounded-2xl border bg-card p-6 shadow-card">
        <GoogleContinueButton
          role={role}
          remember={form.watch("remember")}
          disabled={busy !== null}
          onError={setError}
        />
        <AuthOrDivider />
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" aria-invalid={!!errors.email} {...form.register("email")} />
            {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">Password</Label>
              {authOptions.password_reset && <Link to="/forgot-password" className="text-xs font-medium text-primary hover:underline">
                Forgot password?
              </Link>}
            </div>
            <PasswordInput id="password" autoComplete="current-password" aria-invalid={!!errors.password} {...form.register("password")} />
            {errors.password && <p className="text-xs text-destructive">{errors.password.message}</p>}
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id="remember" checked={form.watch("remember")} onCheckedChange={(v) => form.setValue("remember", v === true)} />
            <Label htmlFor="remember" className="text-sm font-normal text-muted-foreground">
              Remember me on this device
            </Label>
          </div>
          <Button type="submit" className="w-full" size="lg" disabled={busy !== null}>
            {busy === "form" && <Loader2 className="size-4 animate-spin" />}
            Sign in as {ROLE_META[role].label.toLowerCase()}
          </Button>
        </form>
      </div>

      {authOptions.demo && <div className="mt-4 rounded-2xl border border-dashed border-primary/30 bg-primary-soft/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <FlaskConical className="size-4 text-primary" /> Try Demo Account
            </p>
            <p className="break-words text-xs text-muted-foreground">
              {DEMO_ACCOUNTS[role].email} · {DEMO_ACCOUNTS[role].password}
            </p>
          </div>
          <Button type="button" variant="soft" onClick={() => void demoLogin()} disabled={busy !== null}>
            {busy === "demo" && <Loader2 className="size-4 animate-spin" />}
            Demo {role === "admin" ? "Admin" : ROLE_META[role].label}
          </Button>
        </div>
      </div>}

      {role !== "admin" && (
        <p className="mt-6 text-center text-sm text-muted-foreground">
          Don't have an account?{" "}
          <Link to={`/signup?role=${role}`} className="font-medium text-primary hover:underline">
            Sign up as a {role}
          </Link>
        </p>
      )}
    </AuthLayout>
  );
}
