import { useCallback, useEffect, useState } from "react";
import { doseService, medicationService, scheduleService } from "@/services/medicationService";
import { extractErrorMessage } from "@/services/api";
import { cachePatientSnapshot, readCachedPatientSnapshot, setLastSyncedTimestamp } from "@/utils/offlineDb";

export function usePatientData(patientId, days = 35) {
  const [medications, setMedications] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [fromCache, setFromCache] = useState(false);

  const reload = useCallback(async () => {
    if (!patientId) return;
    setLoading(true);
    setError(null);
    try {
      const [meds, scheds, history] = await Promise.all([
        medicationService.list(patientId),
        scheduleService.list(patientId),
        doseService.history(patientId, days),
      ]);
      setMedications(meds);
      setSchedules(scheds);
      setLogs(history);
      setFromCache(false);
      await cachePatientSnapshot(patientId, { medications: meds, schedules: scheds, logs: history });
      setLastSyncedTimestamp();
    } catch (e) {
      const cached = await readCachedPatientSnapshot(patientId);
      if (cached?.data) {
        setMedications(cached.data.medications || []);
        setSchedules(cached.data.schedules || []);
        setLogs(cached.data.logs || []);
        setFromCache(true);
        setError(null);
      } else {
        setError(extractErrorMessage(e, "Failed to load medication data"));
      }
    } finally {
      setLoading(false);
    }
  }, [patientId, days]);

  useEffect(() => {
    void reload();
    const handler = () => void reload();
    window.addEventListener("pillsync:refresh", handler);
    return () => window.removeEventListener("pillsync:refresh", handler);
  }, [reload]);

  return { medications, schedules, logs, loading, error, fromCache, reload };
}
