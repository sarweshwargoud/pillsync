import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Link, type LinkProps } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

const TONES = {
  primary: "bg-primary-soft text-primary",
  teal: "bg-teal-soft text-teal",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning-foreground",
  danger: "bg-danger-soft text-destructive",
  violet: "bg-violet-soft text-violet",
  muted: "bg-muted text-muted-foreground",
} as const;

export type Tone = keyof typeof TONES;

interface StatCardProps {
  label: string;
  value: ReactNode;
  icon: LucideIcon;
  tone?: Tone;
  hint?: ReactNode;
  interactive?: boolean;
}

export function StatCard({ label, value, icon: Icon, tone = "primary", hint, interactive = false }: StatCardProps) {
  return (
    <div
      className={cn(
        "h-full rounded-xl border bg-card p-4 shadow-card transition-all",
        interactive && "hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-elevated",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-[13px] font-medium text-muted-foreground">{label}</p>
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", TONES[tone])}>
          <Icon className="size-[18px]" />
        </span>
      </div>
      <p className="mt-2 font-display text-2xl font-bold tracking-tight text-foreground">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function StatLink({ to, ...props }: StatCardProps & { to: NonNullable<LinkProps["to"]> }) {
  return (
    <Link to={to} className="block rounded-xl focus-visible:outline-2 focus-visible:outline-ring">
      <StatCard {...props} interactive />
    </Link>
  );
}
