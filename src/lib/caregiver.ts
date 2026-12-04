import type { Tables } from "@/integrations/supabase/types";
import { expandDoses, type DoseInstance, type DoseLog, type Medication, type Schedule } from "./doses";
import { summarizeAdherence, type AdherenceSummary } from "./adherence";
import { computeRefills, type MedRefill } from "./med-refills";
import { addDaysYmd, ymdInTz } from "./time";

export interface PatientSummary {
  assignment: Tables<"caregiver_assignments">;
  patient: Tables<"profiles">;
  tz: string;
  medications: Medication[];
  schedules: Schedule[];
  logs: DoseLog[];
  activeMeds: number;
  todayDoses: DoseInstance[];
  today: AdherenceSummary;
  week: AdherenceSummary;
  missedToday: number;
  lowStock: MedRefill[];
  refills: MedRefill[];
  lastActivity: string | null;
  needsAttention: boolean;
}

export function summarizePatients(data: {
  assignments: (Tables<"caregiver_assignments"> & { patient: Tables<"profiles"> | null })[];
  medications: Medication[];
  schedules: Schedule[];
  logs: DoseLog[];
}, now = new Date()): PatientSummary[] {
  return data.assignments
    .filter((a) => a.patient)
    .map((a) => {
      const patient = a.patient as Tables<"profiles">;
      const tz = patient.timezone || "UTC";
      const medications = data.medications.filter((m) => m.patient_id === patient.id);
      const schedules = data.schedules.filter((s) => s.patient_id === patient.id);
      const logs = data.logs.filter((l) => l.patient_id === patient.id);
      const todayYmd = ymdInTz(now, tz);
      const todayDoses = expandDoses({ medications, schedules, logs, fromYmd: todayYmd, toYmd: todayYmd, tz, now });
      const todayLogs = logs.filter((l) => ymdInTz(new Date(l.scheduled_for), tz) === todayYmd);
      const weekStart = addDaysYmd(todayYmd, -6);
      const week = summarizeAdherence(logs.filter((l) => ymdInTz(new Date(l.scheduled_for), tz) >= weekStart), now);
      const today = summarizeAdherence(todayLogs, now);
      const refills = computeRefills(medications, schedules, logs, todayYmd);
      const lowStock = refills.filter((r) => ["low", "critical", "out"].includes(r.prediction.status));
      const last = logs.reduce<string | null>((acc, l) => {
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
