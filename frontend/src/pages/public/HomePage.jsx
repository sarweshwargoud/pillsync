import { useAuth } from "@/context/AuthContext";
import { Link } from "react-router-dom";
import { ArrowRight, Check, HeartHandshake, HeartPulse, LayoutGrid, ShieldCheck, FileCheck2, Stethoscope, UserCog, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PublicLayout } from "@/layouts/PublicLayout";
import { DashboardPreview } from "@/components/landing/DashboardPreview";
import { FEATURES, STEPS } from "@/components/landing/content";
import { usePreferences } from "@/context/PreferencesContext";

export function HomePage() {
  const { authOptions } = useAuth();
  const { t, language } = usePreferences();

  return (
    <PublicLayout>
      <section className="overflow-hidden">
        <div className="mx-auto grid max-w-7xl items-center gap-8 px-5 pt-12 pb-14 sm:px-8 lg:grid-cols-2 lg:gap-4 lg:px-12 lg:py-20 xl:py-24">
          <div className="hero-copy mx-auto min-w-0 max-w-xl text-center lg:mx-0 lg:text-left">
            <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-primary">
              <HeartPulse className="size-5 text-clay" /> {t(language === "en" ? "home.kicker" : "home.badge")}
            </p>
            <h1 className="hero-title mt-6 font-serif text-foreground">
              {t("home.hero1")}{" "}
              <span className="relative block text-clay italic">
                {t("home.hero2")}
              </span>
            </h1>
            <p className="mx-auto mt-5 max-w-[29rem] text-[1.075rem] leading-[1.65] text-muted-foreground sm:text-lg lg:mx-0">
              {t("home.heroDesc")}
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3 lg:justify-start">
              <Button asChild size="lg" variant="hero" className="h-13 px-5 text-[0.95rem] sm:px-7 sm:text-base">
                <Link to="/signup">
                  {t("pub.nav.getStarted")} <ArrowRight />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="h-13 border-primary/35 bg-transparent px-4 text-[0.95rem] text-primary shadow-none sm:px-6 sm:text-base">
                <Link to="/features"><LayoutGrid /> {t("home.exploreFeatures")}</Link>
              </Button>
            </div>
            <ul className="mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 text-[0.82rem] text-muted-foreground lg:justify-start">
              {["home.trust1", "home.trust2", "home.trust3"].map((key) => (
                <li key={key} className="flex items-center gap-1.5 max-sm:last:hidden">
                  <Check className="size-4 text-primary" strokeWidth={2.5} /> {t(key)}
                </li>
              ))}
            </ul>
          </div>
          <DashboardPreview />
        </div>
      </section>

      <section className="border-y bg-secondary/60">
        <div className="mx-auto grid max-w-7xl gap-6 px-5 py-9 sm:px-8 md:grid-cols-3 md:gap-0 md:divide-x lg:px-12 lg:py-11">
          {[
            { icon: ShieldCheck, tone: "bg-[#dfe9d7] text-[#295c43]" },
            { icon: FileCheck2, tone: "bg-[#f7dfcb] text-[#a04f2f]" },
            { icon: HeartHandshake, tone: "bg-[#f5e6bc] text-[#80591a]" },
          ].map(({ icon: Icon, tone }, i) => (
            <div key={i} className="flex items-start gap-4 md:flex-col md:px-5 md:first:pl-0 md:last:pr-0 lg:flex-row xl:px-9">
              <span className={`grid size-14 shrink-0 place-items-center rounded-full ${tone}`}>
                <Icon className="size-7" strokeWidth={1.65} />
              </span>
              <div>
                <h2 className="text-lg font-bold">{t(`home.p${i + 1}Title`)}</h2>
                <p className="mt-1 text-[0.92rem] leading-relaxed text-muted-foreground">{t(`home.p${i + 1}Desc`)}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:px-12">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold uppercase tracking-wider text-teal">{t("pub.nav.features", "Features")}</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">{t("home.featuresHeading", "Everything you need to stay on track")}</h2>
          <p className="mt-3 text-muted-foreground">{t("home.featuresSub", "From the moment you receive a prescription to the day you need a refill.")}</p>
        </div>
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <article key={f.title} className="group rounded-2xl border bg-card p-6 shadow-card transition-all hover:-translate-y-1 hover:shadow-elevated">
              <span className={`grid size-11 place-items-center rounded-xl ${f.tone}`}>
                <f.icon className="size-5" />
              </span>
              <h3 className="mt-4 text-lg font-semibold">{t(f.titleKey, f.title)}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t(f.descKey, f.description)}</p>
            </article>
          ))}
        </div>
        <div className="mt-10 text-center">
          <Button asChild variant="outline">
            <Link to="/features">
              {t("home.seeAllFeatures", "See all features")} <ArrowRight className="size-4" />
            </Link>
          </Button>
        </div>
      </section>

      <section className="bg-card">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:px-12">
          <div className="grid gap-12 lg:grid-cols-[1fr_1.3fr]">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wider text-teal">{t("pub.nav.howItWorks", "How it works")}</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">{t("home.howHeading", "Five steps to a calmer routine")}</h2>
              <p className="mt-3 text-muted-foreground">{t("home.howSub", "Set things up once and PillSync takes care of the reminders, records and refill planning.")}</p>
              <Button asChild className="mt-6">
                <Link to="/how-it-works">{t("home.learnMore", "Learn more")}</Link>
              </Button>
            </div>
            <ol className="relative space-y-4">
              {STEPS.map((s, i) => (
                <li key={s.title} className="flex gap-4 rounded-xl border bg-background p-4">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-gradient-brand font-display text-sm font-bold text-primary-foreground">
                    {i + 1}
                  </span>
                  <div>
                    <p className="font-semibold">{t(s.titleKey, s.title)}</p>
                    <p className="text-sm text-muted-foreground">{t(s.descKey, s.description)}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:px-12">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">{t("home.rolesHeading", "One platform, three experiences")}</h2>
          <p className="mt-3 text-muted-foreground">{t("home.rolesSub", "Each role gets its own sign-in, dashboard and permissions.")}</p>
        </div>
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {[
            { icon: Stethoscope, tKey: "home.rolePatient", tFb: "Patients", dKey: "home.rolePatientDesc", dFb: "Medicines, reminders, dose tracking, refills and analytics.", role: "patient", tone: "bg-primary-soft text-primary" },
            { icon: Users, tKey: "home.roleCaregiver", tFb: "Caregivers", dKey: "home.roleCaregiverDesc", dFb: "Monitor assigned patients, get missed-dose alerts and reports.", role: "caregiver", tone: "bg-teal-soft text-teal" },
            { icon: UserCog, tKey: "home.roleAdmin", tFb: "Administrators", dKey: "home.roleAdminDesc", dFb: "Manage users, caregiver assignments, settings and audit logs.", role: "admin", tone: "bg-violet-soft text-violet" },
          ].map((r) => (
            <Link key={r.role} to={`/login/${r.role}`} className="group rounded-2xl border bg-card p-6 shadow-card transition-all hover:-translate-y-1 hover:border-primary/30 hover:shadow-elevated">
              <span className={`grid size-11 place-items-center rounded-xl ${r.tone}`}>
                <r.icon className="size-5" />
              </span>
              <h3 className="mt-4 text-lg font-semibold">{t(r.tKey, r.tFb)}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{t(r.dKey, r.dFb)}</p>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-primary">
                {t("home.signIn", "Sign in")} <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="px-4 pb-20 sm:px-6">
        <div className="mx-auto max-w-5xl overflow-hidden rounded-3xl bg-gradient-brand p-10 text-center text-primary-foreground shadow-elevated sm:p-14">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">{t("home.ctaHeading", "Start your healthier routine today")}</h2>
          <p className="mx-auto mt-3 max-w-xl text-primary-foreground/85">
            {authOptions.demo ? t("home.ctaSub") : t("home.featuresSub")}
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Button asChild size="lg" variant="secondary" className="h-12 px-6">
              <Link to="/signup">{t("home.createFree", "Create free account")}</Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="h-12 border-primary-foreground/40 bg-transparent px-6 text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground">
              <Link to="/login">{t(authOptions.demo ? "home.tryDemo" : "home.signIn")}</Link>
            </Button>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
