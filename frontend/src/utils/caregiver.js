import { expandDoses } from "./doses";
import { summarizeAdherence } from "./adherence";
import { computeRefills } from "./medRefills";
import { addDaysYmd, ymdInTz } from "./time";

export function summarizePatients(data, now = new Date()) {
  const assignments = data.assignments || [];
  const allMeds = data.medications || [];
  const allScheds = data.schedules || [];
  const allLogs = data.dose_logs || data.logs || [];

  return assignments
    .filter((a) => a.patient)
    .map((a) => {
      const patient = a.patient;
      const tz = patient.timezone || "UTC";
      const medications = allMeds.filter((m) => m.patient_id === patient.id);
      const schedules = allScheds.filter((s) => s.patient_id === patient.id);
      const logs = allLogs.filter((l) => l.patient_id === patient.id);
      const todayYmd = ymdInTz(now, tz);
      const todayDoses = expandDoses({ medications, schedules, logs, fromYmd: todayYmd, toYmd: todayYmd, tz, now });
      const todayLogs = logs.filter((l) => ymdInTz(new Date(l.scheduled_for), tz) === todayYmd);
      const weekStart = addDaysYmd(todayYmd, -6);
      const week = summarizeAdherence(logs.filter((l) => ymdInTz(new Date(l.scheduled_for), tz) >= weekStart), now);
      const today = summarizeAdherence(todayLogs, now);
      const refills = computeRefills(medications, schedules, logs, todayYmd);
      const lowStock = refills.filter((r) => ["low", "critical", "out"].includes(r.prediction.status));
      const last = logs.reduce((acc, l) => {
        const t = l.actual_time ?? l.updated_at;
        return !acc || t > acc ? t : acc;
      }, null);
      return {
        assignment: a,
        patient,
        tz,
        medications,
        schedules,
        logs,
        activeMeds: medications.filter((m) => m.is_active).length,
        todayDoses,
        today,
        week,
        missedToday: today.missed,
        lowStock,
        refills,
        lastActivity: last,
        needsAttention: today.missed > 0 || lowStock.some((r) => r.prediction.status !== "low") || (week.rate !== null && week.rate < 80),
      };
    });
}
