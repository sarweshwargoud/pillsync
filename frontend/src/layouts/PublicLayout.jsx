import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { ArrowRight, Mail, Menu, MapPin, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Logo } from "@/components/app/Logo";
import { LanguageSelector } from "@/components/patient/LanguageSelector";
import { usePreferences } from "@/context/PreferencesContext";

const LINKS = [
  { to: "/", key: "pub.nav.home", fallback: "Home" },
  { to: "/features", key: "pub.nav.features", fallback: "Features" },
  { to: "/how-it-works", key: "pub.nav.howItWorks", fallback: "How It Works" },
  { to: "/about", key: "pub.nav.about", fallback: "About" },
];

export function PublicLayout({ children }) {
  const [open, setOpen] = useState(false);
  const { language, updatePreferences, t } = usePreferences();
  return (
    <div className="public-site flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/95 backdrop-blur-md">
        <div className="mx-auto flex h-18 max-w-7xl items-center gap-5 px-5 sm:px-8 lg:h-21 lg:px-12">
          <Link to="/" aria-label="PillSync home">
            <Logo />
          </Link>
          <nav className="hidden flex-1 items-center justify-center gap-2 lg:flex xl:gap-5" aria-label="Main">
            {LINKS.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.to === "/"}
                className={({ isActive }) =>
                  `public-nav-link px-2 py-2 text-[0.96rem] font-medium transition-colors hover:text-primary ${isActive ? "text-primary" : "text-foreground/85"}`
                }
              >
                {t(l.key, l.fallback)}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto hidden items-center gap-2 lg:flex">
            <LanguageSelector
              compact
              className="border-transparent bg-transparent px-2 text-sm shadow-none"
              align="end"
              value={language}
              onChange={(code) => void updatePreferences({ preferred_language: code })}
            />
            <Button asChild variant="ghost" className="rounded-full text-[0.96rem]">
              <Link to="/login">{t("pub.nav.login", "Login")}</Link>
            </Button>
            <Button asChild className="h-11 rounded-full px-5 text-[0.94rem]">
              <Link to="/signup">{t("pub.nav.getStarted", "Get Started")} <ArrowRight /></Link>
            </Button>
          </div>
          <div className="ml-auto flex items-center gap-1 lg:hidden">
            <LanguageSelector
              compact
              align="end"
              value={language}
              onChange={(code) => void updatePreferences({ preferred_language: code })}
            />
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Open menu">
                  <Menu className="size-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-72 overflow-y-auto" aria-describedby={undefined}>
                <SheetHeader>
                  <SheetTitle>
                    <Logo />
                  </SheetTitle>
                </SheetHeader>
                <nav className="mt-6 flex flex-col gap-1 px-4" aria-label="Mobile">
                  {LINKS.map((l) => (
                    <Link key={l.to} to={l.to} onClick={() => setOpen(false)} className="rounded-md px-3 py-2.5 text-sm font-medium hover:bg-accent">
                      {t(l.key, l.fallback)}
                    </Link>
                  ))}
                  <div className="mt-4 grid gap-2">
                    <Button asChild variant="outline">
                      <Link to="/login" onClick={() => setOpen(false)}>{t("pub.nav.login", "Login")}</Link>
                    </Button>
                    <Button asChild>
                      <Link to="/signup" onClick={() => setOpen(false)}>{t("pub.nav.getStarted", "Get Started")}</Link>
                    </Button>
                  </div>
                </nav>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>
      <main className="flex-1 animate-page-in">{children}</main>
      <Footer t={t} />
    </div>
  );
}

function Footer({ t }) {
  return (
    <footer className="border-t bg-card">
      <div className="mx-auto grid max-w-7xl gap-8 px-5 py-12 sm:grid-cols-2 sm:px-8 lg:px-12 lg:grid-cols-[1.4fr_1fr_1fr_1.2fr]">
        <div>
          <Logo />
          <p className="mt-3 max-w-xs text-sm text-muted-foreground">{t("pub.footer.tagline", "Smarter Medication. Healthier Living.")}</p>
          <p className="mt-4 max-w-xs text-xs text-muted-foreground">
            {t("pub.footer.disclaimer", "PillSync helps you follow the plan your doctor gave you. It does not provide medical advice, diagnosis or treatment.")}
          </p>
        </div>
        <div>
          <h3 className="text-sm font-semibold">{t("pub.footer.product", "Product")}</h3>
          <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
            <li><Link to="/features" className="hover:text-foreground">{t("pub.nav.features", "Features")}</Link></li>
            <li><Link to="/how-it-works" className="hover:text-foreground">{t("pub.nav.howItWorks", "How It Works")}</Link></li>
            <li><Link to="/login" className="hover:text-foreground">{t("pub.nav.login", "Login")}</Link></li>
          </ul>
        </div>
        <div>
          <h3 className="text-sm font-semibold">{t("pub.footer.company", "Company")}</h3>
          <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
            <li><Link to="/about" className="hover:text-foreground">{t("pub.nav.about", "About")}</Link></li>
            <li><Link to="/privacy" className="hover:text-foreground">{t("pub.footer.privacy", "Privacy policy")}</Link></li>
            <li><Link to="/terms" className="hover:text-foreground">{t("pub.footer.terms", "Terms of service")}</Link></li>
          </ul>
        </div>
        <div>
          <h3 className="text-sm font-semibold">{t("pub.footer.contact", "Contact")}</h3>
          <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
            <li className="flex items-center gap-2"><Mail className="size-4 shrink-0" /> support@pillsync.app</li>
            <li className="flex items-center gap-2"><Phone className="size-4 shrink-0" /> +1 (555) 010-7788</li>
            <li className="flex items-start gap-2"><MapPin className="mt-0.5 size-4 shrink-0" /> 221 Health Avenue, Suite 400, Boston, MA</li>
          </ul>
        </div>
      </div>
      <div className="border-t">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>© {new Date().getFullYear()} PillSync. {t("pub.footer.rights", "All rights reserved.")}</p>
          <p>{t("pub.footer.madeFor", "Made for patients, families and care teams.")}</p>
        </div>
      </div>
    </footer>
  );
}
