import { Link } from "@tanstack/react-router";
import { AlertTriangle, Clock, PackageOpen, Pill, XCircle } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import type { PatientSummary } from "@/lib/caregiver";
import { adherenceTone } from "@/lib/adherence";
import { ageFrom, timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "P";
}

export function PatientCard({ s }: { s: PatientSummary }) {
  const age = ageFrom(s.patient.date_of_birth);
  const rate = s.today.rate;
  const tone = adherenceTone(rate);
  return (
    <Link
      to="/caregiver/patients/$patientId"
      params={{ patientId: s.patient.id }}
      className="group block rounded-xl border bg-card p-5 shadow-card transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-elevated"
    >
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
        <Avatar className="size-12">
          <AvatarFallback className="bg-gradient-brand font-semibold text-primary-foreground">{initials(s.patient.full_name)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="truncate font-semibold group-hover:text-primary">{s.patient.full_name}</p>
          <p className="text-xs text-muted-foreground">
            {age !== null ? `${age} years` : "Age not set"} · {s.assignment.relationship ?? "Patient"}
          </p>
        </div>
        {s.needsAttention ? (
          <Badge variant="danger" className="gap-1">
            <AlertTriangle className="size-3" /> Attention
          </Badge>
        ) : (
          <Badge variant="success">On track</Badge>
        )}
      </div>
      <div className="mt-4">
        <div className="mb-1.5 flex justify-between text-xs">
          <span className="text-muted-foreground">Today's adherence</span>
          <span className={cn("font-semibold", tone === "success" && "text-success", tone === "warning" && "text-warning-foreground", tone === "danger" && "text-destructive")}>
            {rate === null ? "No doses due yet" : `${rate}%`}
          </span>
        </div>
        <Progress value={rate ?? 0} className="h-2" />
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-muted/60 p-2">
          <dt className="flex items-center justify-center gap-1 text-[11px] text-muted-foreground">
            <Pill className="size-3" /> Medicines
          </dt>
          <dd className="font-display text-lg font-bold">{s.activeMeds}</dd>
        </div>
        <div className="rounded-lg bg-muted/60 p-2">
          <dt className="flex items-center justify-center gap-1 text-[11px] text-muted-foreground">
            <XCircle className="size-3" /> Missed
          </dt>
          <dd className={cn("font-display text-lg font-bold", s.missedToday > 0 && "text-destructive")}>{s.missedToday}</dd>
        </div>
        <div className="rounded-lg bg-muted/60 p-2">
          <dt className="flex items-center justify-center gap-1 text-[11px] text-muted-foreground">
            <PackageOpen className="size-3" /> Low stock
          </dt>
          <dd className={cn("font-display text-lg font-bold", s.lowStock.length > 0 && "text-warning-foreground")}>{s.lowStock.length}</dd>
        </div>
      </dl>
      <p className="mt-3 flex items-center gap-1 text-xs text-muted-foreground">
        <Clock className="size-3" /> Last activity {s.lastActivity ? timeAgo(s.lastActivity) : "—"} · 7-day adherence {s.week.rate ?? "—"}%
      </p>
    </Link>
  );
}
