import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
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
import { AuthLayout } from "@/components/auth/AuthLayout";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { ROLE_CARD } from "@/components/auth/RoleCards";
import { DEMO_ACCOUNTS, ROLE_META, isAppRole, type AppRole } from "@/lib/constants";
import { RoleMismatchError, signInForRole } from "@/lib/auth";
import { ensureDemoAccountsFn } from "@/lib/demo.functions";
import { browserTz } from "@/lib/time";

export const Route = createFileRoute("/login/$role")({
  validateSearch: (s: Record<string, unknown>): { demo?: boolean } =>
    s["demo"] === true || s["demo"] === "true" || s["demo"] === "1" ? { demo: true } : {},
  beforeLoad: ({ params }) => {
    if (!isAppRole(params.role)) throw notFound();
  },
  head: ({ params }) => {
    const label = isAppRole(params.role) ? ROLE_META[params.role].label : "Account";
    return {
      meta: [
        { title: `${label} sign in — PillSync` },
        { name: "description", content: `Sign in to your PillSync ${label.toLowerCase()} account.` },
        { property: "og:title", content: `${label} sign in — PillSync` },
        { property: "og:description", content: `Sign in to your PillSync ${label.toLowerCase()} account.` },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
      ],
    };
  },
  component: RoleLogin,
});

const schema = z.object({
  email: z.string().trim().min(1, "Enter your email").email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
  remember: z.boolean(),
});
type Values = z.infer<typeof schema>;

function RoleLogin() {
  const { role: roleParam } = Route.useParams();
  const { demo } = Route.useSearch();
  const role: AppRole = isAppRole(roleParam) ? roleParam : "patient";
  const card = ROLE_CARD[role];
  const navigate = useNavigate();
  const ensureDemo = useServerFn(ensureDemoAccountsFn);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"form" | "demo" | null>(null);
  const autoRan = useRef(false);

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "", remember: true },
  });

  async function finish() {
    toast.success(`Welcome back! Signed in as ${ROLE_META[role].label.toLowerCase()}.`);
    await navigate({ to: ROLE_META[role].dashboard, replace: true });
  }

  async function onSubmit(values: Values) {
    setError(null);
    setBusy("form");
    try {
      await signInForRole(values.email, values.password, role, values.remember);
      await finish();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-in failed. Please try again.");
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
        await signInForRole(acc.email, acc.password, role, true);
      } catch (e) {
        if (e instanceof RoleMismatchError) throw e;
        // First run (or someone changed the demo password): set the demo accounts up, then retry.
        toast.info("Setting up the demo account with sample data…");
        await ensureDemo({ data: { timezone: browserTz() } });
        await signInForRole(acc.email, acc.password, role, true);
      }
      await finish();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The demo account could not be opened. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  useEffect(() => {
    if (demo && !autoRan.current) {
      autoRan.current = true;
      void demoLogin();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo]);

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

      {error && (
        <Alert variant="destructive" className="mt-6">
          <AlertCircle className="size-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <form onSubmit={form.handleSubmit(onSubmit)} className="mt-6 space-y-4 rounded-2xl border bg-card p-6 shadow-card" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" aria-invalid={!!errors.email} {...form.register("email")} />
          {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link to="/forgot-password" className="text-xs font-medium text-primary hover:underline">
              Forgot password?
            </Link>
          </div>
          <PasswordInput id="password" autoComplete="current-password" aria-invalid={!!errors.password} {...form.register("password")} />
          {errors.password && <p className="text-xs text-destructive">{errors.password.message}</p>}
        </div>
        <div className="flex items-center gap-2">
          <Checkbox
            id="remember"
            checked={form.watch("remember")}
            onCheckedChange={(v) => form.setValue("remember", v === true)}
          />
          <Label htmlFor="remember" className="text-sm font-normal text-muted-foreground">
            Remember me on this device
          </Label>
        </div>
        <Button type="submit" className="w-full" size="lg" disabled={busy !== null}>
          {busy === "form" && <Loader2 className="size-4 animate-spin" />}
          Sign in as {ROLE_META[role].label.toLowerCase()}
        </Button>
      </form>

      <div className="mt-4 rounded-2xl border border-dashed border-primary/30 bg-primary-soft/50 p-4">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <FlaskConical className="size-4 text-primary" /> Try Demo Account
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {DEMO_ACCOUNTS[role].email} · {DEMO_ACCOUNTS[role].password}
            </p>
          </div>
          <Button type="button" variant="soft" onClick={() => void demoLogin()} disabled={busy !== null}>
            {busy === "demo" && <Loader2 className="size-4 animate-spin" />}
            Login as Demo {role === "admin" ? "Admin" : ROLE_META[role].label}
          </Button>
        </div>
      </div>

      {role !== "admin" && (
        <p className="mt-6 text-center text-sm text-muted-foreground">
          Don't have an account?{" "}
          <Link to="/signup" search={{ role }} className="font-medium text-primary hover:underline">
            Sign up as a {role}
          </Link>
        </p>
      )}
    </AuthLayout>
  );
}
