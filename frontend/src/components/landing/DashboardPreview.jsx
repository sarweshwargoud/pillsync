import { Bell, CheckCircle2, Clock, PackageOpen, Pill, TrendingUp } from "lucide-react";
import { usePreferences } from "@/context/PreferencesContext";

const BARS = [72, 88, 64, 92, 100, 84, 96];
const DAYS = ["M", "T", "W", "T", "F", "S", "S"];

export function DashboardPreview() {
  const { t } = usePreferences();

  return (
    <div className="relative" aria-label="Illustration of the PillSync dashboard" role="img">
      <div className="absolute -inset-6 rounded-[2rem] bg-gradient-brand opacity-15 blur-2xl" aria-hidden="true" />
      <div className="relative overflow-hidden rounded-2xl border bg-card shadow-elevated">
        <div className="flex items-center gap-1.5 border-b bg-muted/60 px-4 py-2.5">
          <span className="size-2.5 rounded-full bg-destructive/70" />
          <span className="size-2.5 rounded-full bg-warning/80" />
          <span className="size-2.5 rounded-full bg-success/70" />
          <span className="ml-3 h-4 w-40 rounded bg-background/80" />
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-[1.3fr_1fr]">
          <div className="space-y-4">
            <div>
              <p className="text-xs text-muted-foreground">{t("greeting.morning", "Good morning")},</p>
              <p className="font-display text-lg font-bold">Alex 👋</p>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { l: t("preview.taken", "Taken"), v: "3/5", c: "bg-success-soft text-success", i: CheckCircle2 },
                { l: t("preview.adherence", "Adherence"), v: "94%", c: "bg-primary-soft text-primary", i: TrendingUp },
                { l: t("preview.lowStock", "Low stock"), v: "2", c: "bg-warning-soft text-warning-foreground", i: PackageOpen },
              ].map((s) => (
                <div key={s.l} className="rounded-lg border p-2.5">
                  <span className={`grid size-6 place-items-center rounded-md ${s.c}`}>
                    <s.i className="size-3.5" />
                  </span>
                  <p className="mt-1.5 font-display text-base font-bold">{s.v}</p>
                  <p className="text-[10px] text-muted-foreground">{s.l}</p>
                </div>
              ))}
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs font-semibold">{t("preview.weekly", "Weekly adherence")}</p>
              <div className="mt-3 flex h-24 items-end gap-2">
                {BARS.map((b, i) => (
                  <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                    <div className="w-full rounded-t-md bg-gradient-brand" style={{ height: `${b * 0.8}%`, opacity: 0.55 + b / 250 }} />
                    <span className="text-[9px] text-muted-foreground">{DAYS[i]}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="space-y-2.5">
            <p className="text-xs font-semibold">{t("preview.today", "Today's schedule")}</p>
            {[
              { n: "Levothyroxine", d: "50 mcg · 6:30 AM", s: t("preview.taken", "Taken"), c: "bg-success-soft text-success" },
              { n: "Amlodipine", d: "5 mg · 8:00 AM", s: t("preview.taken", "Taken"), c: "bg-success-soft text-success" },
              { n: "Vitamin D3", d: "1000 IU · 1:00 PM", s: t("preview.due", "Due"), c: "bg-warning-soft text-warning-foreground" },
              { n: "Metformin", d: "500 mg · 8:00 PM", s: t("preview.later", "Later"), c: "bg-primary-soft text-primary" },
            ].map((m) => (
              <div key={m.n} className="flex items-center gap-2.5 rounded-lg border p-2.5">
                <span className="grid size-8 place-items-center rounded-lg bg-primary-soft text-primary">
                  <Pill className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold">{m.n}</p>
                  <p className="truncate text-[10px] text-muted-foreground">{m.d}</p>
                </div>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${m.c}`}>{m.s}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="absolute -bottom-5 -left-4 hidden items-center gap-2.5 rounded-xl border bg-card px-3.5 py-2.5 shadow-elevated sm:flex">
        <span className="grid size-8 place-items-center rounded-lg bg-teal-soft text-teal">
          <Bell className="size-4" />
        </span>
        <div>
          <p className="text-xs font-semibold">{t("preview.remTitle", "Time for Vitamin D3")}</p>
          <p className="text-[10px] text-muted-foreground">{t("preview.remSub", "1 capsule · with food")}</p>
        </div>
      </div>
      <div className="absolute -right-3 -top-4 hidden items-center gap-2 rounded-xl border bg-card px-3 py-2 shadow-elevated sm:flex">
        <Clock className="size-4 text-primary" />
        <p className="text-[11px] font-medium">{t("preview.refill", "Refill Metformin by Friday")}</p>
      </div>
    </div>
  );
}
