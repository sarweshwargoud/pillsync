import { AlarmClock, CheckCircle2, Clock, Hourglass, XCircle, BellRing } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { DoseStatus } from "@/lib/doses";

const MAP: Record<DoseStatus, { label: string; variant: "success" | "danger" | "warning" | "info" | "muted" | "violet"; icon: typeof Clock }> = {
  taken: { label: "Taken", variant: "success", icon: CheckCircle2 },
  missed: { label: "Missed", variant: "danger", icon: XCircle },
  snoozed: { label: "Snoozed", variant: "violet", icon: AlarmClock },
  due: { label: "Due now", variant: "warning", icon: BellRing },
  upcoming: { label: "Upcoming", variant: "info", icon: Clock },
  overdue: { label: "Overdue", variant: "danger", icon: Hourglass },
};

export function DoseStatusBadge({ status }: { status: DoseStatus }) {
  const m = MAP[status];
  const Icon = m.icon;
  return (
    <Badge variant={m.variant} className="gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold">
      <Icon className="size-3" />
      {m.label}
    </Badge>
  );
}
