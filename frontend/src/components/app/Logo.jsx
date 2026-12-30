import { cn } from "@/utils/cn";

export function LogoMark({ className }) {
  return (
    <img src="/favicon.svg" alt="" width="40" height="40" className={cn("size-9 shrink-0", className)} />
  );
}

export function Logo({ className, compact = false }) {
  return (
    <span className={cn("inline-flex items-center gap-2 align-middle", className)}>
      <LogoMark />
      {!compact && (
        <span className="text-[1.55rem] font-bold tracking-[-0.055em] text-foreground">
          PillSync
        </span>
      )}
    </span>
  );
}
