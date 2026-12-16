import { Link } from "react-router-dom";
import { Bell, CalendarCog, ClipboardCheck, FileUp, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PublicLayout } from "@/layouts/PublicLayout";
import { STEPS } from "@/components/landing/content";
import { usePreferences } from "@/context/PreferencesContext";

const ICONS = [UserPlus, FileUp, CalendarCog, Bell, ClipboardCheck];

export function HowItWorksPage() {
  const { t } = usePreferences();
  return (
    <PublicLayout>
      <section className="bg-hero-glow">
        <div className="mx-auto max-w-3xl px-4 pb-10 pt-16 text-center sm:px-6">
          <p className="text-sm font-semibold uppercase tracking-wider text-teal">{t("pub.nav.howItWorks", "How it works")}</p>
          <h1 className="mt-2 text-4xl font-extrabold tracking-tight sm:text-5xl">{t("home.howHeading", "Five steps to a calmer routine")}</h1>
          <p className="mt-4 text-lg text-muted-foreground">{t("home.howSub", "Set up once. PillSync handles reminders, records and refill planning.")}</p>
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
                <h2 className="mt-1 text-xl font-semibold">{t(s.titleKey, s.title)}</h2>
                <p className="mt-1 text-muted-foreground">{t(s.descKey, s.description)}</p>
              </li>
            );
          })}
        </ol>
        <div className="mt-12 text-center">
          <Button asChild size="lg">
            <Link to="/signup">{t("home.createFree", "Create your account")}</Link>
          </Button>
        </div>
      </section>
    </PublicLayout>
  );
}
