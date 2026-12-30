const DB_NAME = "pillsync_offline_v1";
const DB_VERSION = 1;
const STORE_CACHE = "patient_cache";
const STORE_QUEUE = "sync_queue";

function openDb() {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_CACHE)) {
        db.createObjectStore(STORE_CACHE, { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: "client_event_id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function cachePatientSnapshot(userId, snapshot) {
  try {
    const db = await openDb();
    if (!db) return;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CACHE, "readwrite");
      tx.objectStore(STORE_CACHE).put({
        key: `snapshot:${userId}`,
        data: snapshot,
        cachedAt: new Date().toISOString(),
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore IndexedDB errors in unsupported contexts
  }
}

export async function readCachedPatientSnapshot(userId) {
  try {
    const db = await openDb();
    if (!db) return null;
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_CACHE, "readonly");
      const req = tx.objectStore(STORE_CACHE).get(`snapshot:${userId}`);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function enqueueOfflineDoseAction({ patientId, doseId, status, payload, medicationName }) {
  const client_event_id = crypto.randomUUID();
  const event = {
    patientId,
    client_event_id,
    event_type: status === "taken" ? "dose_taken" : status === "missed" ? "dose_missed" : "dose_snoozed",
    event_payload: {
      dose_id: doseId || "new",
      medication_name: medicationName,
      ...payload,
    },
    created_at: new Date().toISOString(),
  };

  try {
    const db = await openDb();
    if (db) {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_QUEUE, "readwrite");
        tx.objectStore(STORE_QUEUE).put(event);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
      return event;
    }
  } catch {
    // fallback to localStorage below
  }

  try {
    const existing = JSON.parse(localStorage.getItem("pillsync_offline_queue") || "[]");
    existing.push(event);
    localStorage.setItem("pillsync_offline_queue", JSON.stringify(existing));
  } catch {
    // ignore
  }
  return event;
}

export async function listOfflineQueue(patientId) {
  if (!patientId) return [];
  // Never send another account's event payload or unowned legacy records.
  const forPatient = (events) => events.filter((event) => event.patientId === patientId);
  const queued = [];
  try {
    const db = await openDb();
    if (db) {
      const items = await new Promise((resolve) => {
        const tx = db.transaction(STORE_QUEUE, "readonly");
        const req = tx.objectStore(STORE_QUEUE).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => resolve([]);
      });
      queued.push(...forPatient(items));
    }
  } catch {
    // fallback
  }
  try {
    queued.push(...forPatient(JSON.parse(localStorage.getItem("pillsync_offline_queue") || "[]")));
  } catch {
    // IndexedDB may still have entries when localStorage is unavailable.
  }
  return queued.sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export async function removeOfflineQueueItems(clientEventIds = []) {
  if (!clientEventIds.length) return;
  try {
    const db = await openDb();
    if (db) {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_QUEUE, "readwrite");
        const store = tx.objectStore(STORE_QUEUE);
        for (const id of clientEventIds) store.delete(id);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    }
  } catch {
    // ignore
  }
  try {
    const existing = JSON.parse(localStorage.getItem("pillsync_offline_queue") || "[]");
    const keep = existing.filter((e) => !clientEventIds.includes(e.client_event_id));
    localStorage.setItem("pillsync_offline_queue", JSON.stringify(keep));
  } catch {
    // ignore
  }
}

export function setLastSyncedTimestamp(iso = new Date().toISOString()) {
  try {
    localStorage.setItem("pillsync_last_synced_at", iso);
  } catch {
    // ignore
  }
  return iso;
}

export function getLastSyncedTimestamp() {
  try {
    return localStorage.getItem("pillsync_last_synced_at");
  } catch {
    return null;
  }
}
