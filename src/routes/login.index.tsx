import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { ROLE_CARD } from "@/components/auth/RoleCards";
import { DEMO_ACCOUNTS, ROLE_META, type AppRole } from "@/lib/constants";

export const Route = createFileRoute("/login/")({
  head: () => ({
    meta: [
      { title: "Sign in — PillSync" },
      { name: "description", content: "Choose how you want to sign in to PillSync: patient, caregiver or administrator." },
      { property: "og:title", content: "Sign in to PillSync" },
      { property: "og:description", content: "Separate sign-in for patients, caregivers and administrators." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LoginChooser,
});

const ROLES: AppRole[] = ["patient", "caregiver", "admin"];

function LoginChooser() {
  return (
    <AuthLayout>
      <h1 className="text-3xl font-bold tracking-tight">Welcome to PillSync</h1>
      <p className="mt-2 text-muted-foreground">Choose how you'd like to sign in.</p>

      <div className="mt-8 grid gap-3">
        {ROLES.map((role) => {
          const c = ROLE_CARD[role];
          return (
            <Link
              key={role}
              to="/login/$role"
              params={{ role }}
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

      <section className="mt-8 rounded-2xl border border-dashed border-primary/30 bg-primary-soft/50 p-5" aria-labelledby="demo-heading">
        <div className="flex items-center gap-2">
          <FlaskConical className="size-5 text-primary" />
          <h2 id="demo-heading" className="font-semibold">Try Demo Account</h2>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">Explore PillSync with sample data. Demo accounts contain demonstration records only.</p>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          {ROLES.map((role) => (
            <Button key={role} asChild variant={role === "patient" ? "default" : role === "caregiver" ? "teal" : "outline"} className="h-auto py-2.5">
              <Link to="/login/$role" params={{ role }} search={{ demo: true }}>
                Login as Demo {ROLE_META[role].label === "Administrator" ? "Admin" : ROLE_META[role].label}
              </Link>
            </Button>
          ))}
        </div>
        <dl className="mt-4 grid gap-1 text-xs text-muted-foreground">
          {ROLES.map((role) => (
            <div key={role} className="flex flex-wrap gap-x-2">
              <dt className="font-medium text-foreground">{ROLE_META[role].label}:</dt>
              <dd>
                {DEMO_ACCOUNTS[role].email} · {DEMO_ACCOUNTS[role].password}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        New to PillSync?{" "}
        <Link to="/signup" className="font-medium text-primary hover:underline">
          Create an account
        </Link>
      </p>
    </AuthLayout>
  );
}
