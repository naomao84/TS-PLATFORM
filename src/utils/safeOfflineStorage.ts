/**
 * Safe offline cache manager utilizing IndexedDB (with in-memory & safe localStorage fallbacks)
 * to avoid browser localStorage 5MB quota exceeded errors on large projects (e.g. 10MB~100MB+ JSON).
 */

const DB_NAME = "b2b_management_offline_store";
const STORE_NAME = "key_value_cache";
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;
let memoryCache: Record<string, string> = {};

function getIDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      return reject(new Error("IndexedDB is not available in this environment"));
    }

    const req = window.indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (e: any) => {
      const db = e.target.result as IDBDatabase;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    req.onsuccess = (e: any) => {
      resolve(e.target.result as IDBDatabase);
    };

    req.onerror = (e: any) => {
      console.warn("IndexedDB open error:", e);
      reject(e);
    };
  });

  return dbPromise;
}

/**
 * Save large data payload safely into IndexedDB, and also mirror to Tauri local file if in Tauri desktop.
 * Never throws QuotaExceededError that crashes the save pipeline.
 */
export async function saveOfflineCache(key: string, data: string): Promise<boolean> {
  memoryCache[key] = data;

  // 1. Try Tauri native local app_data_dir storage if available (no 5MB limit!)
  // @ts-ignore
  const isTauri = typeof window !== "undefined" && !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
  if (isTauri) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("save_local_data", {
        filename: `${key}.json`,
        data: data,
      });
    } catch (tErr) {
      // ignore or continue to indexedDB
    }
  }

  // 2. Try IndexedDB (supports gigabytes of offline storage without 5MB quota limit)
  try {
    const db = await getIDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(data, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    return true;
  } catch (idbErr) {
    // 3. Fallback to localStorage only if data size is small (< 2MB)
    try {
      if (data.length < 2 * 1024 * 1024) {
        localStorage.setItem(key, data);
        return true;
      } else {
        // If too large, remove old item to free up localStorage for other configs
        localStorage.removeItem(key);
      }
    } catch (lsErr) {
      // Clean up localStorage item if quota exceeded
      try { localStorage.removeItem(key); } catch {}
    }
    return false;
  }
}

/**
 * Load offline cached data from Tauri native file, IndexedDB, or localStorage fallback.
 */
export async function loadOfflineCache(key: string): Promise<string | null> {
  // In-memory cache first
  if (memoryCache[key]) {
    return memoryCache[key];
  }

  // 1. Try Tauri native local app_data_dir file
  // @ts-ignore
  const isTauri = typeof window !== "undefined" && !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
  if (isTauri) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const nativeData: string = await invoke("load_local_data", {
        filename: `${key}.json`,
      });
      if (nativeData && nativeData.trim().length > 0) {
        memoryCache[key] = nativeData;
        return nativeData;
      }
    } catch {}
  }

  // 2. Try IndexedDB
  try {
    const db = await getIDB();
    const val = await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    if (val) {
      memoryCache[key] = val;
      return val;
    }
  } catch {}

  // 3. Try localStorage fallback
  try {
    const lsVal = localStorage.getItem(key);
    if (lsVal) {
      memoryCache[key] = lsVal;
      return lsVal;
    }
  } catch {}

  return null;
}

/**
 * Safely clean up obsolete or large items from localStorage to prevent QuotaExceededError
 */
export function purgeOversizedLocalStorage() {
  try {
    if (typeof localStorage === "undefined") return;
    const dangerousKeys = ["offline_db"];
    for (const k of dangerousKeys) {
      try {
        const item = localStorage.getItem(k);
        if (item && item.length > 1024 * 1024) {
          // If larger than 1MB, migrate to IndexedDB/memory and remove from localStorage
          memoryCache[k] = item;
          saveOfflineCache(k, item).catch(() => null);
          localStorage.removeItem(k);
          console.info(`[Storage Optimization] Migrated oversized key '${k}' (${(item.length / 1024).toFixed(1)} KB) from localStorage to IndexedDB.`);
        }
      } catch {}
    }
  } catch {}
}
