import { BellRing } from "lucide-react";
import { usePreferences } from "@/context/PreferencesContext";

export function DashboardPreview() {
  const { t } = usePreferences();

  return (
    <div className="medicine-scene" role="img" aria-label="Example medication reminder and weekly adherence">
      <svg aria-hidden="true" className="scene-orbit" viewBox="0 0 600 480" fill="none">
        <ellipse cx="300" cy="247" rx="302" ry="189" transform="rotate(-24 300 247)" stroke="currentColor" strokeDasharray="5 8" />
        <path fill="currentColor" d="M120 46q1 17 16 18-15 1-16 18-1-17-16-18 15-1 16-18M142 35q1 9 9 10-8 1-9 10-1-9-9-10 8-1 9-10M541 287q1 15 14 16-13 1-14 16-1-15-14-16 13-1 14-16"/>
      </svg>
      <img src="/medication.webp" width="1384" height="1122" fetchPriority="high" alt="" />
      <div className="scene-card reminder-card">
        <span className="grid size-[2.9em] shrink-0 place-items-center rounded-full bg-warning-soft text-warning-foreground">
          <BellRing className="ring-bell size-[1.45em]" strokeWidth={1.8} />
        </span>
        <div>
          <p className="font-bold">{t("preview.remTitle")}</p>
          <p className="mt-0.5 text-[0.85em] text-muted-foreground">{t("preview.remSub")}</p>
        </div>
      </div>
      <div className="scene-card adherence-card">
        <svg aria-hidden="true" viewBox="0 0 48 48" className="size-[3.1em] shrink-0 text-primary" fill="none" stroke="currentColor" strokeWidth="4.5">
          <circle cx="24" cy="24" r="21" opacity=".13" />
          <circle cx="24" cy="24" r="21" pathLength="100" strokeDasharray="94 100" strokeLinecap="round" transform="rotate(-90 24 24)" className="adherence-ring" />
          <path d="m16 24 5 5 11-11" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3.5" />
        </svg>
        <div>
          <p className="text-[1.55em] font-bold leading-tight tracking-tight">94%</p>
          <p className="text-[0.85em] text-muted-foreground">{t("preview.weekly")}</p>
        </div>
      </div>
    </div>
  );
}
