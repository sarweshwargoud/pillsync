import { AlarmClock, Check, ChevronDown, Utensils, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { MedIcon } from "@/components/app/MedIcon";
import { DoseStatusBadge } from "@/components/app/DoseStatusBadge";
import type { DoseInstance } from "@/lib/doses";
import { FOOD_LABEL } from "@/lib/constants";
import { formatClock, formatTimeOfDay } from "@/lib/time";
import { useRecordDose, useSignedUrl } from "./hooks";
import { cn } from "@/lib/utils";

export function DoseCard({ dose, patientId, tz, readOnly = false }: { dose: DoseInstance; patientId: string; tz: string; readOnly?: boolean }) {
  const record = useRecordDose(patientId);
  const img = useSignedUrl(dose.medication.image_path);
  const m = dose.medication;
  const future = dose.scheduledFor.getTime() > Date.now() + 3 * 3600_000;
  const pending = record.isPending;

  return (
    <div
      className={cn(
        "grid gap-3 rounded-xl border bg-card p-4 transition-colors",
        dose.status === "taken" && "bg-success-soft/30",
        (dose.status === "due" || dose.status === "overdue") && "border-warning/50",
      )}
    >
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
        <MedIcon category={m.category} imageUrl={img.data ?? null} unit={m.unit} />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-semibold text-foreground">{m.name}</p>
            <DoseStatusBadge status={dose.status} />
          </div>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {m.dosage ? `${m.dosage} · ` : ""}
            {m.dose_quantity} {m.unit}
            {m.dose_quantity === 1 ? "" : "s"} · {formatTimeOfDay(dose.timeOfDay)}
          </p>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
            <Utensils className="size-3" /> {FOOD_LABEL[m.food_instructions] ?? "Any time"}
            {dose.log?.status === "taken" && dose.log.actual_time && <span>· taken at {formatClock(dose.log.actual_time, tz)}</span>}
            {dose.log?.status === "snoozed" && dose.log.snoozed_until && <span>· until {formatClock(dose.log.snoozed_until, tz)}</span>}
          </p>
        </div>
      </div>
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-2 sm:pl-14">
          {dose.status !== "taken" && (
            <Button
              size="sm"
              variant="success"
              disabled={pending || future}
              onClick={() => record.mutate({ dose, status: "taken" })}
              title={future ? "This dose isn't due yet" : undefined}
            >
              <Check className="size-4" /> Mark as Taken
            </Button>
          )}
          {dose.status !== "missed" && dose.status !== "taken" && (
            <Button size="sm" variant="outline" disabled={pending || future} onClick={() => record.mutate({ dose, status: "missed" })}>
              <X className="size-4" /> Missed
            </Button>
          )}
          {dose.status !== "taken" && dose.status !== "missed" && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="ghost" disabled={pending || future}>
                  <AlarmClock className="size-4" /> Snooze <ChevronDown className="size-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {[10, 15, 30, 60].map((min) => (
                  <DropdownMenuItem key={min} onSelect={() => record.mutate({ dose, status: "snoozed", snoozeMinutes: min })}>
                    {min < 60 ? `${min} minutes` : "1 hour"}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {(dose.status === "taken" || dose.status === "missed") && (
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => record.mutate({ dose, status: dose.status === "taken" ? "missed" : "taken" })}
            >
              {dose.status === "taken" ? "Undo — mark missed" : "I took it"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
