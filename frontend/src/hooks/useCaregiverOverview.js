import { useCallback, useEffect, useMemo, useState } from "react";
import { caregiverService } from "@/services/caregiverService";
import { summarizePatients } from "@/utils/caregiver";
import { extractErrorMessage } from "@/services/api";

export function useCaregiverOverview(days = 14) {
  const [raw, setRaw] = useState({ assignments: [], medications: [], schedules: [], dose_logs: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await caregiverService.getPatients(days);
      setRaw(
        data && typeof data === "object"
          ? {
              assignments: Array.isArray(data.assignments) ? data.assignments : [],
              medications: Array.isArray(data.medications) ? data.medications : [],
              schedules: Array.isArray(data.schedules) ? data.schedules : [],
              dose_logs: Array.isArray(data.dose_logs) ? data.dose_logs : [],
            }
          : { assignments: [], medications: [], schedules: [], dose_logs: [] },
      );
    } catch (e) {
      setError(extractErrorMessage(e, "Failed to load patient overview"));
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const patients = useMemo(() => summarizePatients(raw), [raw]);

  return { raw, patients, loading, error, reload };
}
