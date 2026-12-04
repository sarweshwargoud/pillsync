import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8 shrink-0", className)} aria-hidden="true">
      <defs>
        <linearGradient id="ps-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--primary)" />
          <stop offset="1" stopColor="var(--teal)" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#ps-g)" />
      <g transform="rotate(-45 16 16)">
        <rect x="7" y="11.5" width="18" height="9" rx="4.5" fill="var(--primary-foreground)" opacity="0.95" />
        <rect x="16" y="11.5" width="9" height="9" rx="4.5" fill="var(--primary-foreground)" opacity="0.55" />
        <rect x="15.4" y="11.5" width="1.2" height="9" fill="var(--teal)" opacity="0.6" />
      </g>
    </svg>
  );
}

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      {!compact && (
        <span className="font-display text-lg font-bold tracking-tight text-foreground">
          Pill<span className="text-primary">Sync</span>
        </span>
      )}
    </span>
  );
}
