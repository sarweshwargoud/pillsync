import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { AlertCircle, Loader2, MailCheck, Stethoscope, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { supabase } from "@/integrations/supabase/client";
import { browserTz } from "@/lib/time";
import { cn } from "@/lib/utils";

type SignupRole = "patient" | "caregiver";

export const Route = createFileRoute("/signup")({
  validateSearch: (s: Record<string, unknown>): { role?: SignupRole } =>
    s["role"] === "caregiver" ? { role: "caregiver" } : s["role"] === "patient" ? { role: "patient" } : {},
  head: () => ({
    meta: [
      { title: "Create your account — PillSync" },
      { name: "description", content: "Create a free PillSync account as a patient or caregiver." },
      { property: "og:title", content: "Get started with PillSync" },
      { property: "og:description", content: "Create a free account as a patient or caregiver." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Signup,
});

const schema = z
  .object({
    full_name: z.string().trim().min(2, "Enter your full name").max(100),
    email: z.string().trim().email("Enter a valid email address").max(255),
    password: z
      .string()
      .min(8, "Use at least 8 characters")
      .regex(/[A-Z]/, "Include an uppercase letter")
      .regex(/[0-9]/, "Include a number"),
    confirm: z.string(),
    terms: z.boolean().refine((v) => v, "Please accept the terms to continue"),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords don't match" });
type Values = z.infer<typeof schema>;

function Signup() {
  const search = Route.useSearch();
  const [role, setRole] = useState<SignupRole>(search.role ?? "patient");
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { full_name: "", email: "", password: "", confirm: "", terms: false },
  });
  const errors = form.formState.errors;

  async function onSubmit(v: Values) {
    setError(null);
    const { data, error: err } = await supabase.auth.signUp({
      email: v.email,
      password: v.password,
      options: {
        emailRedirectTo: `${window.location.origin}/login/${role}`,
        data: { full_name: v.full_name, requested_role: role, timezone: browserTz() },
      },
    });
    if (err) {
      setError(err.message.includes("registered") ? "An account with this email already exists. Try signing in." : err.message);
      return;
    }
    if (data.user && data.user.identities && data.user.identities.length === 0) {
      setError("An account with this email already exists. Try signing in.");
      return;
    }
    setSentTo(v.email);
  }

  if (sentTo) {
    return (
      <AuthLayout>
        <div className="rounded-2xl border bg-card p-8 text-center shadow-card">
          <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-success-soft text-success">
            <MailCheck className="size-7" />
          </span>
          <h1 className="mt-5 text-2xl font-bold">Check your email</h1>
          <p className="mt-2 text-muted-foreground">
            We sent a confirmation link to <span className="font-medium text-foreground">{sentTo}</span>. Open it to activate your account, then
            sign in.
          </p>
          <Button asChild className="mt-6">
            <Link to="/login/$role" params={{ role }}>
              Go to {role} sign in
            </Link>
          </Button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <h1 className="text-3xl font-bold tracking-tight">Create your account</h1>
      <p className="mt-2 text-muted-foreground">Start managing medicines with confidence.</p>

      <div className="mt-6 grid grid-cols-2 gap-3" role="radiogroup" aria-label="Account type">
        {(
          [
            { v: "patient", t: "I'm a patient", d: "Track my own medicines", i: Stethoscope },
            { v: "caregiver", t: "I'm a caregiver", d: "Support someone else", i: Users },
          ] as const
        ).map((o) => (
          <button
            key={o.v}
            type="button"
            role="radio"
            aria-checked={role === o.v}
            onClick={() => setRole(o.v)}
            className={cn(
              "rounded-xl border bg-card p-4 text-left transition-all",
              role === o.v ? "border-primary ring-2 ring-primary/20" : "hover:border-primary/40",
            )}
          >
            <o.i className={cn("size-5", role === o.v ? "text-primary" : "text-muted-foreground")} />
            <p className="mt-2 text-sm font-semibold">{o.t}</p>
            <p className="text-xs text-muted-foreground">{o.d}</p>
          </button>
        ))}
      </div>

      {error && (
        <Alert variant="destructive" className="mt-5">
          <AlertCircle className="size-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <form onSubmit={form.handleSubmit(onSubmit)} className="mt-5 space-y-4 rounded-2xl border bg-card p-6 shadow-card" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="full_name">Full name</Label>
          <Input id="full_name" autoComplete="name" {...form.register("full_name")} aria-invalid={!!errors.full_name} />
          {errors.full_name && <p className="text-xs text-destructive">{errors.full_name.message}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" autoComplete="email" {...form.register("email")} aria-invalid={!!errors.email} />
          {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <PasswordInput id="password" autoComplete="new-password" {...form.register("password")} aria-invalid={!!errors.password} />
            {errors.password && <p className="text-xs text-destructive">{errors.password.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="confirm">Confirm password</Label>
            <PasswordInput id="confirm" autoComplete="new-password" {...form.register("confirm")} aria-invalid={!!errors.confirm} />
            {errors.confirm && <p className="text-xs text-destructive">{errors.confirm.message}</p>}
          </div>
        </div>
        <div className="flex items-start gap-2">
          <Checkbox id="terms" checked={form.watch("terms")} onCheckedChange={(v) => form.setValue("terms", v === true, { shouldValidate: true })} />
          <Label htmlFor="terms" className="text-sm font-normal leading-snug text-muted-foreground">
            I agree to the{" "}
            <Link to="/terms" className="text-primary hover:underline">
              Terms
            </Link>{" "}
            and{" "}
            <Link to="/privacy" className="text-primary hover:underline">
              Privacy Policy
            </Link>
            , and understand PillSync is not medical advice.
          </Label>
        </div>
        {errors.terms && <p className="text-xs text-destructive">{errors.terms.message}</p>}
        <Button type="submit" className="w-full" size="lg" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting && <Loader2 className="size-4 animate-spin" />}
          Create {role} account
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link to="/login" className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
