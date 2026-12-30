import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { AlertCircle, Loader2, Stethoscope, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AuthLayout } from "@/layouts/AuthLayout";
import { AuthOrDivider, GoogleContinueButton } from "@/components/auth/GoogleContinueButton";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { useAuth } from "@/context/AuthContext";
import { patientService } from "@/services/patientService";
import { extractErrorMessage } from "@/services/api";
import { MANAGEMENT_MODE_OPTIONS } from "@/utils/permissions";
import { ROLE_META } from "@/utils/constants";
import { browserTz } from "@/utils/time";
import { cn } from "@/utils/cn";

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

export function SignupPage() {
  const [searchParams] = useSearchParams();
  const initialRole = searchParams.get("role") === "caregiver" ? "caregiver" : "patient";
  const [role, setRole] = useState(initialRole);
  const [managementPref, setManagementPref] = useState("independent");
  const [error, setError] = useState(null);
  const { signUp } = useAuth();
  const navigate = useNavigate();

  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: { full_name: "", email: "", password: "", confirm: "", terms: false },
  });
  const errors = form.formState.errors;

  async function onSubmit(v) {
    setError(null);
    try {
      const account = await signUp({
        full_name: v.full_name,
        email: v.email,
        password: v.password,
        role,
        timezone: browserTz(),
        management_preference: managementPref,
      });
      if (!account) {
        navigate(`/login/${role}?verification=pending`, { replace: true });
        return;
      }
      if (role === "patient" && managementPref) {
        await patientService.updatePreferences({ management_preference: managementPref }).catch(() => {});
      }
      toast.success(`Welcome to PillSync! Signed up as ${role}.`);
      navigate(ROLE_META[role].dashboard, { replace: true });
    } catch (err) {
      setError(extractErrorMessage(err, "Could not create account. Please try again."));
    }
  }

  return (
    <AuthLayout>
      <h1 className="text-3xl font-bold tracking-tight">Create your account</h1>
      <p className="mt-2 text-muted-foreground">Start managing medicines with confidence.</p>

      <div className="mt-6 grid grid-cols-2 gap-3" role="radiogroup" aria-label="Account type">
        {[
          { v: "patient", t: "I'm a patient", d: "Track my own medicines", i: Stethoscope },
          { v: "caregiver", t: "I'm a caregiver", d: "Support someone else", i: Users },
        ].map((o) => (
          <button
            key={o.v}
            type="button"
            role="radio"
            aria-checked={role === o.v}
            onClick={() => setRole(o.v)}
            className={cn(
              "cursor-pointer rounded-xl border p-4 text-left transition",
              role === o.v ? "border-primary bg-primary-soft ring-2 ring-primary/15" : "bg-card hover:border-primary/40",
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

      <div className="mt-5 rounded-2xl border bg-card p-6 shadow-card">
        <GoogleContinueButton
          role={role}
          managementPreference={role === "patient" ? managementPref : undefined}
          label={`Continue with Google as ${role}`}
          onError={setError}
        />
        <AuthOrDivider />
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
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
        {role === "patient" && (
          <div className="space-y-1.5">
            <Label>How would you prefer to manage your medicines? (optional)</Label>
            <div className="grid gap-1.5">
              {MANAGEMENT_MODE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setManagementPref(opt.value)}
                  className={cn(
                    "rounded-lg border px-3 py-2 text-left text-xs transition-colors",
                    managementPref === opt.value
                      ? "border-primary bg-primary-soft/50 font-medium text-foreground"
                      : "bg-background text-muted-foreground hover:border-primary/40",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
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
      </div>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link to="/login" className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
