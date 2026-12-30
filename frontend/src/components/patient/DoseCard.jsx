import { useState } from "react";
import { AlarmClock, Check, ChevronDown, Utensils, Volume2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { MedIcon } from "@/components/app/MedIcon";
import { DoseStatusBadge } from "@/components/app/DoseStatusBadge";
import { FOOD_LABEL } from "@/utils/constants";
import { formatClock, formatTimeOfDay } from "@/utils/time";
import { useProtectedUrl } from "@/hooks/useProtectedUrl";
import { useOffline } from "@/context/OfflineContext";
import { usePreferences } from "@/context/PreferencesContext";
import { doseService } from "@/services/medicationService";
import { extractErrorMessage } from "@/services/api";
import { enqueueOfflineDoseAction } from "@/utils/offlineDb";
import { cn } from "@/utils/cn";

export function DoseCard({ dose, tz, readOnly = false, onChanged }) {
  const imgUrl = useProtectedUrl(dose.medication.image_path);
  const { refreshQueue } = useOffline();
  const { t, speak, language, voiceEnabled } = usePreferences();
  const [pending, setPending] = useState(false);
  const m = dose.medication;
  const future = dose.scheduledFor.getTime() > Date.now() + 3 * 3600_000;

  async function record(status, snoozeMinutes = 15) {
    setPending(true);
    const payload = {
      medication_id: m.id,
      schedule_id: dose.scheduleId,
      scheduled_for: dose.scheduledFor.toISOString(),
      snooze_minutes: snoozeMinutes,
    };
    const doseId = dose.log?.id || "new";

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      await enqueueOfflineDoseAction({ patientId: m.patient_id, doseId, status, payload, medicationName: m.name });
      await refreshQueue();
      toast.info(t("offline.offlineNotice"));
      setPending(false);
      await onChanged?.();
      return;
    }

    try {
      if (status === "taken") {
        await doseService.markTaken(doseId, payload);
        toast.success(`${m.name} marked as taken`);
      } else if (status === "missed") {
        await doseService.markMissed(doseId, payload);
        toast(`${m.name} marked as missed`);
      } else {
        await doseService.snooze(doseId, payload);
        toast(`${m.name} snoozed for ${snoozeMinutes} minutes`);
      }
      await onChanged?.();
    } catch (e) {
      if (!navigator.onLine || e?.code === "ERR_NETWORK") {
        await enqueueOfflineDoseAction({ patientId: m.patient_id, doseId, status, payload, medicationName: m.name });
        await refreshQueue();
        toast.info(t("offline.offlineNotice"));
      } else {
        toast.error(extractErrorMessage(e, "Could not save this dose"));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <div
      className={cn(
        "grid gap-3 rounded-xl border bg-card p-4 transition-colors",
        dose.status === "taken" && "bg-success-soft/30",
        (dose.status === "due" || dose.status === "overdue") && "border-warning/50",
      )}
    >
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
        <MedIcon category={m.category} imageUrl={imgUrl} unit={m.unit} />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-semibold text-foreground">{m.name}</p>
            {voiceEnabled && (
              <button
                type="button"
                onClick={() => speak(`${m.name} ${m.dosage || ""}, ${formatTimeOfDay(dose.timeOfDay)}, ${t(`food.${m.food_instructions}`, FOOD_LABEL[m.food_instructions] ?? "")}`, { language })}
                aria-label={`${t("senior.readAloud")}: ${m.name}`}
                className="inline-flex size-7 items-center justify-center rounded-full border border-border text-primary hover:bg-primary-soft"
              >
                <Volume2 className="size-3.5" />
              </button>
            )}
            <DoseStatusBadge status={dose.status} />
          </div>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {m.dosage ? `${m.dosage} · ` : ""}
            {m.dose_quantity} {m.unit}
            {m.dose_quantity === 1 ? "" : "s"} · {formatTimeOfDay(dose.timeOfDay)}
          </p>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
            <Utensils className="size-3" /> {t(`food.${m.food_instructions}`, FOOD_LABEL[m.food_instructions] ?? "Any time")}
            {dose.log?.status === "taken" && dose.log.actual_time && <span>· {t("dose.takenAt")} {formatClock(dose.log.actual_time, tz)}</span>}
            {dose.log?.status === "snoozed" && dose.log.snoozed_until && <span>· {t("dose.until")} {formatClock(dose.log.snoozed_until, tz)}</span>}
          </p>
        </div>
      </div>
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-2 sm:pl-14">
          {dose.status !== "taken" && (
            <Button size="sm" variant="success" disabled={pending || future} onClick={() => void record("taken")} title={future ? "This dose isn't due yet" : undefined}>
              <Check className="size-4" /> {t("dose.markTaken")}
            </Button>
          )}
          {dose.status !== "missed" && dose.status !== "taken" && (
            <Button size="sm" variant="outline" disabled={pending || future} onClick={() => void record("missed")}>
              <X className="size-4" /> {t("dose.missed")}
            </Button>
          )}
          {dose.status !== "taken" && dose.status !== "missed" && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="ghost" disabled={pending || future}>
                  <AlarmClock className="size-4" /> {t("dose.snooze")} <ChevronDown className="size-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {[10, 15, 30, 60].map((min) => (
                  <DropdownMenuItem key={min} onSelect={() => void record("snoozed", min)}>
                    {min < 60 ? `${min} min` : "1 h"}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {(dose.status === "taken" || dose.status === "missed") && (
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => void record(dose.status === "taken" ? "missed" : "taken")}>
              {dose.status === "taken" ? t("dose.undoMissed") : t("dose.iTookIt")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
