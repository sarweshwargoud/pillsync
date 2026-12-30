import { useState } from "react";
import { Link } from "react-router-dom";
import {
  AlarmClock,
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Mic,
  PackageOpen,
  Square,
  Utensils,
  Volume2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { MedIcon } from "@/components/app/MedIcon";
import { DoseStatusBadge } from "@/components/app/DoseStatusBadge";
import { usePreferences } from "@/context/PreferencesContext";
import { useProtectedUrl } from "@/hooks/useProtectedUrl";
import { doseService } from "@/services/medicationService";
import { extractErrorMessage } from "@/services/api";
import { formatClock, formatTimeOfDay, formatYmd } from "@/utils/time";
import { enqueueOfflineDoseAction } from "@/utils/offlineDb";
import { cn } from "@/utils/cn";

function SeniorMedCard({ dose, tz, isNext = false, onChanged }) {
  const { t, speak, stopSpeaking, speaking, language } = usePreferences();
  const imgUrl = useProtectedUrl(dose.medication.image_path);
  const [pending, setPending] = useState(false);

  const m = dose.medication;
  const future = dose.scheduledFor.getTime() > Date.now() + 3 * 3600_000;
  const foodLabel = t(`food.${m.food_instructions}`, m.food_instructions);
  const timeText = formatTimeOfDay(dose.timeOfDay);

  async function handleAction(status, snoozeMinutes = 15) {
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
      toast.info(t("offline.offlineNotice"));
      setPending(false);
      await onChanged?.();
      return;
    }

    try {
      if (status === "taken") {
        await doseService.markTaken(doseId, payload);
        toast.success(`${m.name}: ${t("status.taken")}`);
      } else if (status === "missed") {
        await doseService.markMissed(doseId, payload);
        toast(`${m.name}: ${t("status.missed")}`);
      } else {
        await doseService.snooze(doseId, payload);
        toast(`${m.name}: ${t("status.snoozed")} (${snoozeMinutes} min)`);
      }
      await onChanged?.();
    } catch (e) {
      if (!navigator.onLine || e?.code === "ERR_NETWORK") {
        await enqueueOfflineDoseAction({ patientId: m.patient_id, doseId, status, payload, medicationName: m.name });
        toast.info(t("offline.offlineNotice"));
      } else {
        toast.error(extractErrorMessage(e, "Could not update dose"));
      }
    } finally {
      setPending(false);
    }
  }

  function readInstructions() {
    if (speaking) {
      stopSpeaking();
      return;
    }
    const sentence =
      language === "te"
        ? `${m.name} ${m.dosage}. సమయం ${timeText}. సూచన: ${foodLabel}. ${m.notes || ""}`
        : language === "hi"
          ? `${m.name} ${m.dosage}। समय ${timeText}। निर्देश: ${foodLabel}। ${m.notes || ""}`
          : `${m.name} ${m.dosage || ""}. Scheduled at ${timeText}. Instruction: ${foodLabel}. ${m.notes || ""}`;
    speak(sentence, { language });
  }

  return (
    <div
      className={cn(
        "rounded-2xl border-2 bg-card p-5 shadow-card space-y-4",
        isNext && "border-primary bg-primary-soft/20",
        dose.status === "taken" && "border-success/50 bg-success-soft/20",
      )}
    >
      <div className="flex items-start gap-4">
        <MedIcon category={m.category} imageUrl={imgUrl} unit={m.unit} className="size-14 rounded-xl" />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xl font-bold text-foreground">{m.name}</h3>
            <Button
              type="button"
              size="icon"
              variant={speaking ? "default" : "outline"}
              onClick={readInstructions}
              aria-label={speaking ? t("action.stopSpeaking") : `${t("senior.readAloud")}: ${m.name}`}
              title={speaking ? t("action.stopSpeaking") : t("action.listenInstructions")}
              className="size-10 shrink-0 rounded-full border-primary/40 text-primary hover:bg-primary-soft"
            >
              {speaking ? <Square className="size-4" /> : <Volume2 className="size-5" />}
            </Button>
            <DoseStatusBadge status={dose.status} />
          </div>
          <p className="text-base font-medium text-foreground/90">
            {m.dosage ? `${m.dosage} · ` : ""}
            {m.dose_quantity} {m.unit}
            {m.dose_quantity === 1 ? "" : "s"}
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-base text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
              <Clock className="size-4 text-primary" /> {timeText}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Utensils className="size-4 text-teal" /> {foodLabel}
            </span>
          </div>
          {m.notes && <p className="text-sm text-muted-foreground">{m.notes}</p>}
          {dose.log?.status === "taken" && dose.log.actual_time && (
            <p className="text-sm font-medium text-success">
              {t("status.taken")} at {formatClock(dose.log.actual_time, tz)}
            </p>
          )}
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        {dose.status !== "taken" ? (
          <Button
            type="button"
            variant="success"
            disabled={pending || future}
            onClick={() => void handleAction("taken")}
            className="senior-touch-btn w-full"
          >
            <Check className="size-5" /> {t("action.medicineTaken")}
          </Button>
        ) : (
          <div className="flex items-center justify-center gap-2 rounded-xl bg-success-soft px-4 py-3 text-base font-bold text-success">
            <CheckCircle2 className="size-5" /> {t("status.taken")}
          </div>
        )}

        <Button
          type="button"
          variant="secondary"
          onClick={readInstructions}
          className="senior-touch-btn w-full"
        >
          {speaking ? <Square className="size-5" /> : <Volume2 className="size-5" />}
          {speaking ? t("action.stopSpeaking") : t("action.listenInstructions")}
        </Button>

        {dose.status !== "taken" && dose.status !== "missed" && (
          <>
            <Button
              type="button"
              variant="outline"
              disabled={pending || future}
              onClick={() => void handleAction("missed")}
              className="senior-touch-btn w-full"
            >
              <X className="size-5" /> {t("action.notTaken")}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={pending || future}
              onClick={() => void handleAction("snoozed", 15)}
              className="senior-touch-btn w-full"
            >
              <AlarmClock className="size-5" /> {t("action.remindLater")}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

export function SeniorDashboard({
  firstName,
  today,
  tz,
  todayDoses,
  upcoming,
  lowStock,
  onReload,
  onOpenVoice,
  onToggleStandard,
}) {
  const { t, speak, language } = usePreferences();

  const nextDose =
    todayDoses.find((d) => d.status === "due" || d.status === "overdue" || d.status === "snoozed") ||
    todayDoses.find((d) => d.status === "upcoming") ||
    null;

  const takenDoses = todayDoses.filter((d) => d.status === "taken");
  const pendingDoses = todayDoses.filter((d) => d.status !== "taken");

  const localHour = Number(
    new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(new Date()),
  ) % 24;
  const greetingKey = localHour < 12 ? "greeting.morning" : localHour < 17 ? "greeting.afternoon" : "greeting.evening";

  function readSummary() {
    const summaryText =
      language === "te"
        ? `${t(greetingKey)}, ${firstName}. ఈరోజు ${todayDoses.length} మందులు ఉన్నాయి. ${takenDoses.length} తీసుకున్నారు. ఇంకా ${pendingDoses.length} మిగిలి ఉన్నాయి.`
        : language === "hi"
          ? `${t(greetingKey)}, ${firstName}। आज ${todayDoses.length} दवाइयाँ हैं। ${takenDoses.length} ले ली गई हैं, ${pendingDoses.length} बाकी हैं।`
          : `${t(greetingKey)}, ${firstName}. You have ${todayDoses.length} scheduled medicines today. ${takenDoses.length} taken and ${pendingDoses.length} remaining.`;
    speak(summaryText, { language });
  }

  return (
    <div className="space-y-6">
      {/* Greeting & Quick Actions */}
      <div className="rounded-2xl border-2 bg-card p-6 shadow-card space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Badge variant="secondary" className="mb-2 text-sm">
              {t("senior.badge")}
            </Badge>
            <p className="text-base text-muted-foreground">
              {formatYmd(today, { weekday: "long", month: "long", day: "numeric" })}
            </p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight">
              {t(greetingKey)}, {firstName}!
            </h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="lg" onClick={readSummary}>
              <Volume2 className="size-5" /> {t("senior.listenDashboard")}
            </Button>
            <Button type="button" variant="ghost" size="lg" onClick={onToggleStandard}>
              {t("senior.switchStandard")}
            </Button>
          </div>
        </div>

        {/* Big Voice Assistant CTA */}
        <Button
          type="button"
          onClick={onOpenVoice}
          className="h-auto w-full justify-start gap-4 whitespace-normal rounded-2xl bg-gradient-brand p-5 text-left text-primary-foreground shadow-elevated hover:opacity-95"
        >
          <span className="grid size-14 shrink-0 place-items-center rounded-full bg-white/20">
            <Mic className="size-7" />
          </span>
          <span className="min-w-0">
            <span className="block text-xl font-bold">{t("senior.talkToAssistant")}</span>
            <span className="mt-0.5 block text-sm font-normal text-primary-foreground/90">
              {t("senior.talkSubtitle")}
            </span>
          </span>
        </Button>
      </div>

      {/* Next Scheduled Medicine */}
      <section className="space-y-3">
        <h2 className="text-xl font-bold">{t("senior.nextMedicine")}</h2>
        {todayDoses.length === 0 ? (
          <div className="rounded-2xl border bg-card p-6 text-lg text-muted-foreground">{t("senior.noScheduled")}</div>
        ) : !nextDose ? (
          <div className="flex items-center gap-3 rounded-2xl border-2 border-success/50 bg-success-soft/30 p-6 text-xl font-bold text-success">
            <CheckCircle2 className="size-7 shrink-0" /> {t("senior.allDone")}
          </div>
        ) : (
          <SeniorMedCard dose={nextDose} tz={tz} isNext onChanged={onReload} />
        )}
      </section>

      {/* Low Stock Warnings */}
      {lowStock.length > 0 && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-xl font-bold text-warning-foreground">
            <AlertTriangle className="size-6 text-warning" /> {t("senior.lowStockWarnings")}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {lowStock.map(({ medication: m, prediction }) => (
              <div key={m.id} className="flex items-center justify-between gap-3 rounded-2xl border-2 border-warning/50 bg-warning-soft/30 p-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-lg font-bold truncate">{m.name}</p>
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      onClick={() => speak(`${m.name}. ${m.quantity_available} ${m.unit} ${t("dash.left")}.`, { language })}
                      aria-label={`${t("senior.readAloud")}: ${m.name}`}
                      className="size-9 shrink-0 rounded-full"
                    >
                      <Volume2 className="size-4" />
                    </Button>
                  </div>
                  <p className="text-base text-muted-foreground">
                    {m.quantity_available} {m.unit} {t("dash.left")} ({prediction.daysRemaining ?? 0} {t("dash.days")})
                  </p>
                </div>
                <Button asChild size="lg" variant="outline">
                  <Link to="/patient/refills">
                    <PackageOpen className="size-5" /> {t("nav.refills")}
                  </Link>
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Remaining Today's Medicines */}
      {pendingDoses.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-bold">
            {t("senior.todaysMedicines")} ({pendingDoses.length})
          </h2>
          <div className="grid gap-4 lg:grid-cols-2">
            {pendingDoses.map((d) => (
              <SeniorMedCard key={d.key} dose={d} tz={tz} onChanged={onReload} />
            ))}
          </div>
        </section>
      )}

      {/* Already Taken Today */}
      {takenDoses.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-bold text-success">
            {t("senior.alreadyTaken")} ({takenDoses.length})
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {takenDoses.map((d) => (
              <SeniorMedCard key={d.key} dose={d} tz={tz} onChanged={onReload} />
            ))}
          </div>
        </section>
      )}

      {/* Upcoming Reminders */}
      {upcoming.length > 0 && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-xl font-bold">
            <Bell className="size-5 text-primary" /> {t("senior.upcomingReminders")}
          </h2>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {upcoming.map((d) => {
              const medTime = formatTimeOfDay(d.timeOfDay);
              const dayText = d.ymd === today ? t("dash.today") : formatYmd(d.ymd);
              return (
                <div key={d.key} className="flex items-center justify-between gap-2 rounded-xl border bg-card p-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-lg font-semibold truncate">{d.medication.name}</p>
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        onClick={() => speak(`${d.medication.name}, ${medTime}, ${dayText}`, { language })}
                        aria-label={`${t("senior.readAloud")}: ${d.medication.name}`}
                        className="size-9 shrink-0 rounded-full"
                      >
                        <Volume2 className="size-4" />
                      </Button>
                    </div>
                    <p className="text-base text-muted-foreground">
                      {medTime} · {dayText}
                    </p>
                  </div>
                  <DoseStatusBadge status={d.status} />
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
