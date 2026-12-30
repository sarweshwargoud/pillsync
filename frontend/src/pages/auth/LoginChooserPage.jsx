import { useAuth } from "@/context/AuthContext";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AuthLayout } from "@/layouts/AuthLayout";
import { ROLE_CARD } from "@/components/auth/RoleCards";
import { DEMO_ACCOUNTS, ROLE_META } from "@/utils/constants";

const ROLES = ["patient", "caregiver", "admin"];

export function LoginChooserPage() {
  const { authOptions } = useAuth();
  const [params] = useSearchParams();
  const verification = params.get("verification");
  return (
    <AuthLayout>
      <h1 className="text-3xl font-bold tracking-tight">Welcome to PillSync</h1>
      <p className="mt-2 text-muted-foreground">Choose how you'd like to sign in.</p>

      {verification && (
        <p role="status" className="mt-4 rounded-xl bg-primary-soft p-4 text-sm text-primary">
          {verification === "confirmed" ? "Email verified. Sign in to continue." : "This link expired. Choose your role to request another."}
        </p>
      )}
      <div className="mt-8 grid gap-3">
        {ROLES.map((role) => {
          const c = ROLE_CARD[role];
          return (
            <Link
              key={role}
              to={`/login/${role}${verification === "expired" ? "?verification=expired" : ""}`}
              className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 rounded-2xl border bg-card p-5 shadow-card transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-elevated"
            >
              <span className={`grid size-12 place-items-center rounded-xl ${c.tone}`}>
                <c.icon className="size-6" />
              </span>
              <span className="min-w-0">
                <span className="block font-semibold text-foreground">{c.title}</span>
                <span className="block text-sm text-muted-foreground">{c.description}</span>
              </span>
              <ArrowRight className="size-5 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-primary" />
            </Link>
          );
        })}
      </div>

      {authOptions.demo && <section className="mt-8 rounded-2xl border border-dashed border-primary/30 bg-primary-soft/50 p-5" aria-labelledby="demo-heading">
        <div className="flex items-center gap-2">
          <FlaskConical className="size-5 text-primary" />
          <h2 id="demo-heading" className="font-semibold">
            Try a demo account
          </h2>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">Explore PillSync with sample records.</p>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          {ROLES.map((role) => (
            <Button key={role} asChild variant={role === "patient" ? "default" : role === "caregiver" ? "teal" : "outline"} className="h-auto whitespace-normal rounded-full px-2 py-2.5">
              <Link to={`/login/${role}?demo=true`}>
                Demo {ROLE_META[role].label === "Administrator" ? "Admin" : ROLE_META[role].label}
              </Link>
            </Button>
          ))}
        </div>
        <details className="mt-4 text-xs text-muted-foreground">
          <summary className="cursor-pointer font-medium text-primary">Demo credentials</summary>
          <dl className="mt-2 grid gap-1">
            {ROLES.map((role) => (
              <div key={role} className="flex flex-wrap gap-x-2">
                <dt className="font-medium text-foreground">{ROLE_META[role].label}:</dt>
                <dd>
                  {DEMO_ACCOUNTS[role].email} · {DEMO_ACCOUNTS[role].password}
                </dd>
              </div>
            ))}
          </dl>
        </details>
      </section>}

      <p className="mt-6 text-center text-sm text-muted-foreground">
        New to PillSync?{" "}
        <Link to="/signup" className="font-medium text-primary hover:underline">
          Create an account
        </Link>
      </p>
    </AuthLayout>
  );
}
