import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2, HeartHandshake, Lock, ShieldCheck, Stethoscope, UserCog, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PublicLayout } from "@/components/landing/PublicLayout";
import { DashboardPreview } from "@/components/landing/DashboardPreview";
import { FEATURES, STEPS } from "@/components/landing/content";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "PillSync — Never Miss a Dose. Take Control of Your Health." },
      {
        name: "description",
        content: "Manage prescriptions, track medication adherence, receive smart reminders and stay connected with your caregivers.",
      },
      { property: "og:title", content: "PillSync — Never Miss a Dose" },
      { property: "og:description", content: "Your intelligent medication companion. Smarter Medication. Healthier Living." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <PublicLayout>
      <section className="relative overflow-hidden bg-hero-glow">
        <div className="mx-auto grid max-w-7xl items-center gap-14 px-4 pb-20 pt-14 sm:px-6 md:pt-20 lg:grid-cols-[1.05fr_1fr] lg:pb-28">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground shadow-card">
              <span className="size-1.5 rounded-full bg-teal" /> Smarter Medication. Healthier Living.
            </span>
            <h1 className="mt-5 text-4xl font-extrabold leading-[1.08] tracking-tight text-foreground sm:text-5xl lg:text-[3.6rem]">
              Never Miss a Dose. <span className="text-gradient-brand">Take Control of Your Health.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground">
              Your intelligent medication companion. Manage prescriptions, track medication adherence, receive smart reminders, and stay
              connected with your caregivers.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg" variant="hero" className="h-12 px-6 text-base">
                <Link to="/signup">
                  Get Started <ArrowRight className="size-4" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="h-12 px-6 text-base">
                <Link to="/features">Explore Features</Link>
              </Button>
            </div>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
              {["Free to start", "Private by design", "Works on any device"].map((t) => (
                <li key={t} className="flex items-center gap-1.5">
                  <CheckCircle2 className="size-4 text-success" /> {t}
                </li>
              ))}
            </ul>
          </div>
          <DashboardPreview />
        </div>
      </section>

      <section className="border-y bg-card">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 sm:grid-cols-3 sm:px-6">
          {[
            { icon: Lock, t: "Your data stays yours", d: "Only you and caregivers you're connected with can see your records." },
            { icon: ShieldCheck, t: "You confirm everything", d: "Scanned prescriptions are never added without your review." },
            { icon: HeartHandshake, t: "Built for families", d: "Caregivers get alerts when a dose is missed or stock runs low." },
          ].map((x) => (
            <div key={x.t} className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
                <x.icon className="size-5" />
              </span>
              <div>
                <p className="text-sm font-semibold">{x.t}</p>
                <p className="text-sm text-muted-foreground">{x.d}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold uppercase tracking-wider text-teal">Features</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Everything you need to stay on track</h2>
          <p className="mt-3 text-muted-foreground">From the moment you receive a prescription to the day you need a refill.</p>
        </div>
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <article key={f.title} className="group rounded-2xl border bg-card p-6 shadow-card transition-all hover:-translate-y-1 hover:shadow-elevated">
              <span className={`grid size-11 place-items-center rounded-xl ${f.tone}`}>
                <f.icon className="size-5" />
              </span>
              <h3 className="mt-4 text-lg font-semibold">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.description}</p>
            </article>
          ))}
        </div>
        <div className="mt-10 text-center">
          <Button asChild variant="outline">
            <Link to="/features">
              See all features <ArrowRight className="size-4" />
            </Link>
          </Button>
        </div>
      </section>

      <section className="bg-card">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
          <div className="grid gap-12 lg:grid-cols-[1fr_1.3fr]">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wider text-teal">How it works</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Five steps to a calmer routine</h2>
              <p className="mt-3 text-muted-foreground">Set things up once and PillSync takes care of the reminders, records and refill planning.</p>
              <Button asChild className="mt-6">
                <Link to="/how-it-works">Learn more</Link>
              </Button>
            </div>
            <ol className="relative space-y-4">
              {STEPS.map((s, i) => (
                <li key={s.title} className="flex gap-4 rounded-xl border bg-background p-4">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-gradient-brand font-display text-sm font-bold text-primary-foreground">
                    {i + 1}
                  </span>
                  <div>
                    <p className="font-semibold">{s.title}</p>
                    <p className="text-sm text-muted-foreground">{s.description}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">One platform, three experiences</h2>
          <p className="mt-3 text-muted-foreground">Each role gets its own sign-in, dashboard and permissions.</p>
        </div>
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {[
            { icon: Stethoscope, t: "Patients", d: "Medicines, reminders, dose tracking, refills and analytics.", role: "patient" as const, tone: "bg-primary-soft text-primary" },
            { icon: Users, t: "Caregivers", d: "Monitor assigned patients, get missed-dose alerts and reports.", role: "caregiver" as const, tone: "bg-teal-soft text-teal" },
            { icon: UserCog, t: "Administrators", d: "Manage users, caregiver assignments, settings and audit logs.", role: "admin" as const, tone: "bg-violet-soft text-violet" },
          ].map((r) => (
            <Link key={r.t} to="/login/$role" params={{ role: r.role }} className="group rounded-2xl border bg-card p-6 shadow-card transition-all hover:-translate-y-1 hover:border-primary/30 hover:shadow-elevated">
              <span className={`grid size-11 place-items-center rounded-xl ${r.tone}`}>
                <r.icon className="size-5" />
              </span>
              <h3 className="mt-4 text-lg font-semibold">{r.t}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{r.d}</p>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-primary">
                Sign in <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="px-4 pb-20 sm:px-6">
        <div className="mx-auto max-w-5xl overflow-hidden rounded-3xl bg-gradient-brand p-10 text-center text-primary-foreground shadow-elevated sm:p-14">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Start your healthier routine today</h2>
          <p className="mx-auto mt-3 max-w-xl text-primary-foreground/85">
            Create a free account, or explore PillSync instantly with a demo patient, caregiver or administrator account.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Button asChild size="lg" variant="secondary" className="h-12 px-6">
              <Link to="/signup">Create free account</Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="h-12 border-primary-foreground/40 bg-transparent px-6 text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground">
              <Link to="/login">Try a demo account</Link>
            </Button>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
