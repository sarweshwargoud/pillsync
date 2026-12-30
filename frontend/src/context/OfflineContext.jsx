import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { toast } from "sonner";
import api from "@/services/api";
import { useAuth } from "@/context/AuthContext";
import {
  getLastSyncedTimestamp,
  listOfflineQueue,
  removeOfflineQueueItems,
  setLastSyncedTimestamp,
} from "@/utils/offlineDb";

const OfflineContext = createContext(null);

export function OfflineProvider({ children }) {
  const { user, isAuthenticated } = useAuth();
  const patientId = user?.id;
  const [isOnline, setIsOnline] = useState(typeof navigator !== "undefined" ? navigator.onLine : true);
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(getLastSyncedTimestamp);

  const refreshQueue = useCallback(async () => {
    const items = await listOfflineQueue(patientId);
    setPendingCount(items.length);
    return items;
  }, [patientId]);

  const syncNow = useCallback(async () => {
    if (!isAuthenticated) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    const items = await listOfflineQueue(patientId);
    setPendingCount(items.length);
    if (items.length === 0) return;

    setSyncing(true);
    try {
      const { data } = await api.post("/sync/push", { events: items });
      const failedIds = new Set((data?.errors || []).map((e) => e.client_event_id));
      const syncedIds = items
        .map((i) => i.client_event_id)
        .filter((id) => !failedIds.has(id));
      if (syncedIds.length > 0) {
        await removeOfflineQueueItems(syncedIds);
        const ts = setLastSyncedTimestamp(data?.synced_at || new Date().toISOString());
        setLastSyncedAt(ts);
        toast.success(`Synced ${syncedIds.length} offline medication update${syncedIds.length === 1 ? "" : "s"}`);
        window.dispatchEvent(new CustomEvent("pillsync:refresh"));
      }
      const remaining = await listOfflineQueue(patientId);
      setPendingCount(remaining.length);
    } catch {
      // Keep items safely in IndexedDB until backend is reachable
    } finally {
      setSyncing(false);
    }
  }, [isAuthenticated, patientId]);

  useEffect(() => {
    void refreshQueue();
    const onOnline = () => {
      setIsOnline(true);
      void syncNow();
    };
    const onOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [refreshQueue, syncNow]);

  useEffect(() => {
    if (isOnline && isAuthenticated) {
      void syncNow();
    }
  }, [isOnline, isAuthenticated, syncNow]);

  return (
    <OfflineContext.Provider
      value={{
        isOnline,
        pendingCount,
        syncing,
        lastSyncedAt,
        refreshQueue,
        syncNow,
      }}
    >
      {children}
    </OfflineContext.Provider>
  );
}

export function useOffline() {
  const ctx = useContext(OfflineContext);
  if (!ctx) throw new Error("useOffline must be used inside OfflineProvider");
  return ctx;
}
