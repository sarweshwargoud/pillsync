import { Link } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";
import { Logo } from "@/components/app/Logo";

export function AuthLayout({ children, aside }) {
  return (
    <div className="grid min-h-svh bg-background lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
      <div className="flex min-w-0 flex-col">
        <header className="flex h-20 items-center px-5 sm:px-8">
          <Link to="/" aria-label="PillSync home">
            <Logo />
          </Link>
        </header>
        <div className="flex flex-1 items-start justify-center px-4 pb-12 pt-4 sm:items-center sm:px-6">
          <div className="auth-form w-full min-w-0 max-w-[32rem] animate-page-in">{children}</div>
        </div>
      </div>
      <aside className="sticky top-0 hidden h-svh flex-col items-center justify-center gap-10 overflow-y-auto bg-primary-soft bg-hero-glow p-10 lg:flex">
        {aside ?? (
          <>
            <img className="min-h-0 w-4/5 max-w-md animate-page-in object-contain drop-shadow-xl" src="/medication.webp" alt="" />
            <div>
              <p className="font-serif text-5xl font-medium leading-tight tracking-tight">
                Smarter medication.<br />
                <em className="text-clay">Healthier living.</em>
              </p>
              <ul className="mt-6 space-y-3 text-foreground/85">
                {["Get reminders when a dose is due", "Share progress with your caregiver", "Plan refills before you run out"].map((text) => (
                  <li key={text} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" /> {text}
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
