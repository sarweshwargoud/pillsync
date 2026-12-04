import { createFileRoute, Link } from "@tanstack/react-router";
import { Bell, CalendarCog, ClipboardCheck, FileUp, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PublicLayout } from "@/components/landing/PublicLayout";
import { STEPS } from "@/components/landing/content";

const ICONS = [UserPlus, FileUp, CalendarCog, Bell, ClipboardCheck];

export const Route = createFileRoute("/how-it-works")({
  head: () => ({
    meta: [
      { title: "How It Works — PillSync" },
      { name: "description", content: "Create an account, add medicines, set schedules, get reminders and track every dose." },
      { property: "og:title", content: "How PillSync works" },
      { property: "og:description", content: "Five simple steps to never miss a dose." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: HowItWorks,
});

function HowItWorks() {
  return (
    <PublicLayout>
      <section className="bg-hero-glow">
        <div className="mx-auto max-w-3xl px-4 pb-10 pt-16 text-center sm:px-6">
          <p className="text-sm font-semibold uppercase tracking-wider text-teal">How it works</p>
          <h1 className="mt-2 text-4xl font-extrabold tracking-tight sm:text-5xl">From prescription to progress</h1>
          <p className="mt-4 text-lg text-muted-foreground">Set up once. PillSync handles reminders, records and refill planning.</p>
        </div>
      </section>
      <section className="mx-auto max-w-3xl px-4 pb-20 sm:px-6">
        <ol className="relative space-y-6 border-l-2 border-dashed border-primary/25 pl-8">
          {STEPS.map((s, i) => {
            const Icon = ICONS[i] ?? Bell;
            return (
              <li key={s.title} className="relative rounded-2xl border bg-card p-6 shadow-card">
                <span className="absolute -left-[3.15rem] top-6 grid size-10 place-items-center rounded-full bg-gradient-brand text-primary-foreground ring-4 ring-background">
                  <Icon className="size-5" />
                </span>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Step {i + 1}</p>
                <h2 className="mt-1 text-xl font-semibold">{s.title}</h2>
                <p className="mt-1 text-muted-foreground">{s.description}</p>
              </li>
            );
          })}
        </ol>
        <div className="mt-12 text-center">
          <Button asChild size="lg">
            <Link to="/signup">Create your account</Link>
          </Button>
        </div>
      </section>
    </PublicLayout>
  );
}
