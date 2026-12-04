import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery, type QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { doseLogsQuery, medicationsQuery, schedulesQuery } from "@/lib/queries";
import { expandDoses, type DoseInstance } from "@/lib/doses";
import { addDaysYmd, ymdInTz } from "@/lib/time";

export function ensurePatientData(qc: QueryClient, patientId: string, days = 35) {
  return Promise.all([
    qc.ensureQueryData(medicationsQuery(patientId)),
    qc.ensureQueryData(schedulesQuery(patientId)),
    qc.ensureQueryData(doseLogsQuery(patientId, days)),
  ]);
}

export function usePatientData(patientId: string, days = 35) {
  const { data: medications } = useSuspenseQuery(medicationsQuery(patientId));
  const { data: schedules } = useSuspenseQuery(schedulesQuery(patientId));
  const { data: logs } = useSuspenseQuery(doseLogsQuery(patientId, days));
  return { medications, schedules, logs };
}

export function useDoses(patientId: string, tz: string, fromOffset: number, toOffset: number, days = 35) {
  const { medications, schedules, logs } = usePatientData(patientId, days);
  const today = ymdInTz(new Date(), tz);
  const doses = useMemo(
    () =>
      expandDoses({
        medications,
        schedules,
        logs,
        fromYmd: addDaysYmd(today, fromOffset),
        toYmd: addDaysYmd(today, toOffset),
        tz,
      }),
    [medications, schedules, logs, today, fromOffset, toOffset, tz],
  );
  return { doses, medications, schedules, logs, today };
}

export function invalidatePatient(qc: QueryClient, patientId: string) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: ["logs", patientId] }),
    qc.invalidateQueries({ queryKey: ["meds", patientId] }),
    qc.invalidateQueries({ queryKey: ["schedules", patientId] }),
    qc.invalidateQueries({ queryKey: ["stock", patientId] }),
    qc.invalidateQueries({ queryKey: ["notifications", patientId] }),
  ]);
}

type DoseAction = "taken" | "missed" | "snoozed";

export function useRecordDose(patientId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ dose, status, snoozeMinutes = 15 }: { dose: DoseInstance; status: DoseAction; snoozeMinutes?: number }) => {
      const { error } = await supabase.from("dose_logs").upsert(
        {
          medication_id: dose.medication.id,
          schedule_id: dose.scheduleId,
          patient_id: patientId,
          scheduled_for: dose.scheduledFor.toISOString(),
          status,
          snoozed_until: status === "snoozed" ? new Date(Date.now() + snoozeMinutes * 60_000).toISOString() : null,
        },
        { onConflict: "medication_id,scheduled_for" },
      );
      if (error) throw new Error(error.message);
      return { dose, status, snoozeMinutes };
    },
    onSuccess: async ({ dose, status, snoozeMinutes }) => {
      const name = dose.medication.name;
      if (status === "taken") toast.success(`${name} marked as taken`);
      else if (status === "missed") toast(`${name} marked as missed`);
      else toast(`${name} snoozed for ${snoozeMinutes} minutes`);
      await invalidatePatient(qc, patientId);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save this dose"),
  });
}

export function useSignedUrl(path: string | null | undefined) {
  return useQuery({
    queryKey: ["signed-url", path],
    enabled: !!path,
    staleTime: 50 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from("patient-files").createSignedUrl(path ?? "", 3600);
      if (error) throw error;
      return data.signedUrl;
    },
  });
}
