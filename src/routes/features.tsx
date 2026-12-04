import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PublicLayout } from "@/components/landing/PublicLayout";
import { FEATURES } from "@/components/landing/content";

export const Route = createFileRoute("/features")({
  head: () => ({
    meta: [
      { title: "Features — PillSync" },
      { name: "description", content: "Smart reminders, prescription recognition, adherence tracking, refill prediction, caregiver monitoring and health analytics." },
      { property: "og:title", content: "PillSync features" },
      { property: "og:description", content: "Everything you need to take medicines on time and stay on track." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: FeaturesPage,
});

function FeaturesPage() {
  return (
    <PublicLayout>
      <section className="bg-hero-glow">
        <div className="mx-auto max-w-3xl px-4 pb-10 pt-16 text-center sm:px-6">
          <p className="text-sm font-semibold uppercase tracking-wider text-teal">Features</p>
          <h1 className="mt-2 text-4xl font-extrabold tracking-tight sm:text-5xl">Built around how you really take medicine</h1>
          <p className="mt-4 text-lg text-muted-foreground">Six tools that work together, from the prescription to the refill.</p>
        </div>
      </section>
      <section className="mx-auto grid max-w-6xl gap-6 px-4 pb-20 sm:px-6 md:grid-cols-2">
        {FEATURES.map((f) => (
          <article key={f.title} className="rounded-2xl border bg-card p-7 shadow-card">
            <span className={`grid size-12 place-items-center rounded-xl ${f.tone}`}>
              <f.icon className="size-6" />
            </span>
            <h2 className="mt-5 text-xl font-semibold">{f.title}</h2>
            <p className="mt-2 text-muted-foreground">{f.description}</p>
            <ul className="mt-4 space-y-2">
              {f.points.map((p) => (
                <li key={p} className="flex items-center gap-2 text-sm">
                  <CheckCircle2 className="size-4 text-success" /> {p}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </section>
      <section className="pb-20 text-center">
        <Button asChild size="lg">
          <Link to="/signup">Get Started</Link>
        </Button>
      </section>
    </PublicLayout>
  );
}
