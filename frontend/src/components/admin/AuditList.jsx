import { KeyRound, LogIn, LogOut, Settings, ShieldCheck, UserMinus, UserPlus, Users } from "lucide-react";
import { formatDateTime, timeAgo } from "@/utils/time";

export const ACTION_META = {
  login: { label: "Signed in", icon: LogIn },
  logout: { label: "Signed out", icon: LogOut },
  user_created: { label: "Account created", icon: UserPlus },
  role_assigned: { label: "Role assigned", icon: ShieldCheck },
  role_removed: { label: "Role removed", icon: ShieldCheck },
  caregiver_assigned: { label: "Caregiver assigned", icon: Users },
  caregiver_unassigned: { label: "Caregiver unassigned", icon: UserMinus },
  stock_permission_changed: { label: "Stock permission changed", icon: KeyRound },
  account_activated: { label: "Account activated", icon: UserPlus },
  account_deactivated: { label: "Account deactivated", icon: UserMinus },
  settings_updated: { label: "Settings updated", icon: Settings },
};

export function describeAudit(r) {
  const d = r.details ?? {};
  const parts = [];
  if (typeof d.role === "string") parts.push(`role: ${d.role}`);
  if (typeof d.caregiver === "string") parts.push(`${d.caregiver} → ${String(d.patient ?? "")}`);
  if (typeof d.email === "string" && !parts.length) parts.push(d.email);
  if (typeof d.can_manage_stock === "boolean") parts.push(d.can_manage_stock ? "can update stock" : "view only");
  if (typeof d.note === "string") parts.push(d.note);
  return parts.join(" · ");
}

export function AuditList({ rows }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">No activity yet.</p>;
  return (
    <ul className="divide-y">
      {rows.map((r) => {
        const m = ACTION_META[r.action] ?? { label: r.action, icon: Settings };
        const Icon = m.icon;
        return (
          <li key={r.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-2.5">
            <span className="grid size-8 place-items-center rounded-lg bg-primary-soft text-primary">
              <Icon className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm">
                <span className="font-medium">{m.label}</span> <span className="text-muted-foreground">by {r.actor?.full_name || "System"}</span>
              </p>
              <p className="truncate text-xs text-muted-foreground">{describeAudit(r)}</p>
            </div>
            <span className="text-xs text-muted-foreground" title={formatDateTime(r.created_at)}>
              {timeAgo(r.created_at)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
