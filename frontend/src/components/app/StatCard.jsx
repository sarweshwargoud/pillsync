import { Link } from "react-router-dom";
import { cn } from "@/utils/cn";

const TONES = {
  primary: "bg-primary-soft text-primary",
  teal: "bg-teal-soft text-teal",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning-foreground",
  danger: "bg-danger-soft text-destructive",
  violet: "bg-violet-soft text-violet",
  muted: "bg-muted text-muted-foreground",
};

export function StatCard({ label, value, icon: Icon, tone = "primary", hint, interactive = false }) {
  return (
    <div
      className={cn(
        "group h-full min-w-0 rounded-xl border bg-card p-3 shadow-card transition duration-200 sm:p-4",
        interactive && "motion-safe:hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-elevated",
      )}
    >
      <div className="flex min-h-9 items-start justify-between gap-1.5">
        <p className="text-[0.81rem] leading-snug font-medium text-muted-foreground [overflow-wrap:anywhere]">{label}</p>
        {Icon && (
          <span className={cn("grid size-7 shrink-0 place-items-center rounded-full sm:size-9", TONES[tone] ?? TONES.primary, interactive && "transition-transform motion-safe:group-hover:rotate-6")}>
            <Icon className="size-4 sm:size-[18px]" />
          </span>
        )}
      </div>
      <p className="mt-1 text-[1.65rem] font-semibold tracking-tight text-foreground tabular-nums sm:text-3xl">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function StatLink({ to, ...props }) {
  return (
    <Link to={to} className="block rounded-xl focus-visible:outline-2 focus-visible:outline-ring">
      <StatCard {...props} interactive />
    </Link>
  );
}
