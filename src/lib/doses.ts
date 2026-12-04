import type { Tables } from "@/integrations/supabase/types";
import { dowOfYmd, periodOf, ymdInTz, ymdRange, zonedToUtc, type DayPeriod } from "./time";

export type Medication = Tables<"medications">;
export type Schedule = Tables<"medication_schedules">;
export type DoseLog = Tables<"dose_logs">;

/** taken / missed / snoozed come from a record; the rest are derived for doses without one. */
export type DoseStatus = "taken" | "missed" | "snoozed" | "due" | "upcoming" | "overdue";

export interface DoseInstance {
  key: string;
  medication: Medication;
  scheduleId: string | null;
  scheduledFor: Date;
  ymd: string;
  timeOfDay: string;
  period: DayPeriod;
  log: DoseLog | null;
  status: DoseStatus;
}

interface ExpandArgs {
  medications: Medication[];
  schedules: Schedule[];
  logs: DoseLog[];
  fromYmd: string;
  toYmd: string;
  tz: string;
  now?: Date;
  /** Minutes after the scheduled time before an unrecorded dose counts as overdue. */
  dueWindowMinutes?: number;
}

export function isMedicationActiveOn(med: Medication, ymd: string): boolean {
  if (!med.is_active) return false;
  if (ymd < med.start_date) return false;
  if (med.end_date && ymd > med.end_date) return false;
  return true;
}

function deriveStatus(log: DoseLog | null, at: Date, now: Date, dueWindowMs: number): DoseStatus {
  if (log) return log.status as DoseStatus;
  const diff = now.getTime() - at.getTime();
  if (diff < 0) return "upcoming";
  if (diff <= dueWindowMs) return "due";
  return "overdue";
}

/**
 * Expands active schedules into dose instances for each local day in the range and attaches
 * any recorded dose. Recorded doses whose schedule no longer exists are kept so history stays whole.
 */
export function expandDoses({
  medications,
  schedules,
  logs,
  fromYmd,
  toYmd,
  tz,
  now = new Date(),
  dueWindowMinutes = 60,
}: ExpandArgs): DoseInstance[] {
  const medById = new Map(medications.map((m) => [m.id, m]));
  const logByKey = new Map<string, DoseLog>();
  for (const l of logs) logByKey.set(`${l.medication_id}|${new Date(l.scheduled_for).getTime()}`, l);
  const used = new Set<string>();
  const out: DoseInstance[] = [];
  const dueWindowMs = dueWindowMinutes * 60_000;

  for (const ymd of ymdRange(fromYmd, toYmd)) {
    const dow = dowOfYmd(ymd);
    for (const s of schedules) {
      if (!s.is_active) continue;
      const med = medById.get(s.medication_id);
      if (!med || !isMedicationActiveOn(med, ymd)) continue;
      if (!s.days_of_week.includes(dow)) continue;
      const hhmm = s.time_of_day.slice(0, 5);
      const at = zonedToUtc(ymd, hhmm, s.timezone || tz);
      const key = `${med.id}|${at.getTime()}`;
      if (used.has(key)) continue;
      const log = logByKey.get(key) ?? null;
      used.add(key);
      out.push({
        key,
        medication: med,
        scheduleId: s.id,
        scheduledFor: at,
        ymd,
        timeOfDay: hhmm,
        period: periodOf(hhmm),
        log,
        status: deriveStatus(log, at, now, dueWindowMs),
      });
    }
  }

  for (const [key, log] of logByKey) {
    if (used.has(key)) continue;
    const med = medById.get(log.medication_id);
    if (!med) continue;
    const at = new Date(log.scheduled_for);
    const ymd = ymdInTz(at, tz);
    if (ymd < fromYmd || ymd > toYmd) continue;
    const hhmm = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }).format(at);
    out.push({
      key,
      medication: med,
      scheduleId: log.schedule_id,
      scheduledFor: at,
      ymd,
      timeOfDay: hhmm,
      period: periodOf(hhmm),
      log,
      status: log.status as DoseStatus,
    });
  }

  return out.sort((a, b) => a.scheduledFor.getTime() - b.scheduledFor.getTime());
}

export function scheduledDosesPerDay(schedules: Pick<Schedule, "days_of_week" | "is_active">[]): number {
  return schedules.filter((s) => s.is_active).reduce((sum, s) => sum + s.days_of_week.length / 7, 0);
}
