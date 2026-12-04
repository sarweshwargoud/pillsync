import { createFileRoute, Link } from "@tanstack/react-router";
import { HeartPulse, Lock, Scale, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PublicLayout } from "@/components/landing/PublicLayout";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About — PillSync" },
      { name: "description", content: "PillSync is an intelligent medication reminder and tracking platform for patients, caregivers and care teams." },
      { property: "og:title", content: "About PillSync" },
      { property: "og:description", content: "Why we built PillSync and the principles behind it." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: About,
});

const VALUES = [
  { icon: HeartPulse, t: "Patients first", d: "Every screen is designed to make following your treatment plan easier, not more complicated." },
  { icon: Lock, t: "Privacy by default", d: "Medical records are only visible to you and caregivers explicitly assigned to you." },
  { icon: Scale, t: "Honest technology", d: "Refill predictions are clear arithmetic, and AI suggestions always wait for your confirmation." },
  { icon: Sparkles, t: "Never medical advice", d: "PillSync helps you follow your doctor's plan. It never prescribes, diagnoses or changes doses." },
];

function About() {
  return (
    <PublicLayout>
      <section className="bg-hero-glow">
        <div className="mx-auto max-w-3xl px-4 pb-12 pt-16 text-center sm:px-6">
          <p className="text-sm font-semibold uppercase tracking-wider text-teal">About</p>
          <h1 className="mt-2 text-4xl font-extrabold tracking-tight sm:text-5xl">Smarter Medication. Healthier Living.</h1>
          <p className="mt-4 text-lg text-muted-foreground">
            Around half of people with long-term conditions don't take their medicines as prescribed. Forgotten doses, confusing
            schedules and surprise empty bottles all add up. PillSync brings reminders, records and refills into one calm place — and
            keeps the people who care about you in the loop.
          </p>
        </div>
      </section>
      <section className="mx-auto grid max-w-5xl gap-5 px-4 pb-20 sm:grid-cols-2 sm:px-6">
        {VALUES.map((v) => (
          <div key={v.t} className="rounded-2xl border bg-card p-6 shadow-card">
            <span className="grid size-11 place-items-center rounded-xl bg-primary-soft text-primary">
              <v.icon className="size-5" />
            </span>
            <h2 className="mt-4 text-lg font-semibold">{v.t}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{v.d}</p>
          </div>
        ))}
      </section>
      <section className="pb-20 text-center">
        <Button asChild size="lg">
          <Link to="/signup">Join PillSync</Link>
        </Button>
      </section>
    </PublicLayout>
  );
}
