import { AlarmClock, BellRing, CheckCircle2, Clock, HelpCircle, Hourglass, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { usePreferences } from "@/context/PreferencesContext";

const MAP = {
  taken: { labelKey: "status.taken", label: "Taken", variant: "success", icon: CheckCircle2 },
  missed: { labelKey: "status.missed", label: "Missed", variant: "danger", icon: XCircle },
  unconfirmed: { labelKey: "status.unconfirmed", label: "Unconfirmed", variant: "warning", icon: HelpCircle },
  snoozed: { labelKey: "status.snoozed", label: "Snoozed", variant: "violet", icon: AlarmClock },
  due: { labelKey: "status.due", label: "Due now", variant: "warning", icon: BellRing },
  upcoming: { labelKey: "status.upcoming", label: "Upcoming", variant: "info", icon: Clock },
  overdue: { labelKey: "status.overdue", label: "Overdue", variant: "danger", icon: Hourglass },
};

export function DoseStatusBadge({ status }) {
  const { t } = usePreferences();
  const m = MAP[status] ?? MAP.upcoming;
  const Icon = m.icon;
  return (
    <Badge variant={m.variant} className="gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold">
      <Icon className="size-3" />
      {t(m.labelKey, m.label)}
    </Badge>
  );
}
