import { dowOfYmd, periodOf, ymdInTz, ymdRange, zonedToUtc } from "./time";

export function isMedicationActiveOn(med, ymd) {
  if (!med.is_active) return false;
  if (ymd < med.start_date) return false;
  if (med.end_date && ymd > med.end_date) return false;
  return true;
}

function deriveStatus(log, at, now, dueWindowMs) {
  if (log) return log.status;
  const diff = now.getTime() - at.getTime();
  if (diff < 0) return "upcoming";
  if (diff <= dueWindowMs) return "due";
  return "overdue";
}

export function expandDoses({
  medications,
  schedules,
  logs,
  fromYmd,
  toYmd,
  tz,
  now = new Date(),
  dueWindowMinutes = 60,
}) {
  const medById = new Map(medications.map((m) => [m.id, m]));
  const logByKey = new Map();
  for (const l of logs) logByKey.set(`${l.medication_id}|${new Date(l.scheduled_for).getTime()}`, l);
  const used = new Set();
  const out = [];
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
      status: log.status,
    });
  }

  return out.sort((a, b) => a.scheduledFor.getTime() - b.scheduledFor.getTime());
}

export function scheduledDosesPerDay(schedules) {
  return schedules.filter((s) => s.is_active).reduce((sum, s) => sum + s.days_of_week.length / 7, 0);
}
