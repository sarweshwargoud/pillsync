import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { CheckCircle2 } from "lucide-react";
import { Logo } from "@/components/app/Logo";

export function AuthLayout({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-[1fr_minmax(0,0.85fr)]">
      <div className="flex flex-col bg-hero-glow">
        <header className="flex h-16 items-center px-6">
          <Link to="/" aria-label="PillSync home">
            <Logo />
          </Link>
        </header>
        <div className="flex flex-1 items-start justify-center px-4 pb-12 pt-4 sm:items-center sm:px-6">
          <div className="w-full max-w-[34rem]">{children}</div>
        </div>
      </div>
      <aside className="relative hidden overflow-hidden bg-gradient-brand p-12 text-primary-foreground lg:flex lg:flex-col lg:justify-end">
        <div className="absolute -right-24 -top-24 size-96 rounded-full bg-primary-foreground/10 blur-2xl" aria-hidden="true" />
        <div className="absolute -bottom-32 -left-20 size-96 rounded-full bg-primary-foreground/10 blur-2xl" aria-hidden="true" />
        {aside ?? (
          <div className="relative">
            <p className="font-display text-3xl font-bold leading-tight">Smarter Medication.<br />Healthier Living.</p>
            <ul className="mt-8 space-y-3 text-primary-foreground/90">
              {["Reminders that work even when the browser is closed", "Adherence you can see and share", "Refills predicted before you run out"].map((t) => (
                <li key={t} className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 size-5 shrink-0" /> {t}
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>
    </div>
  );
}
