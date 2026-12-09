/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { isTauri } from '../../lib/isTauri';
import {
  PocketPlanStore,
  PocketPlanSheet,
  PocketPlanBox,
  ParticularRowItem,
  POCKET_CATEGORY_META,
  HIGHLIGHT_BADGE_META,
  createSampleIsoLngVesselSvg,
} from './pocketPlanTypes';

const LOCAL_STORAGE_KEY = 'pocket_plan_store_v4';
const IDB_NAME = 'PocketPlan_Ship_DB';
const IDB_VERSION = 1;
const IDB_STORE_NAME = 'pocket_plan_stores';
const IDB_IMAGE_STORE = 'pocket_plan_images';

// Legacy sample box IDs that should be removed so only 1 default example (pp-box-1) remains
const LEGACY_SAMPLE_BOX_IDS = new Set([
  'pp-box-2',
  'pp-box-3',
  'pp-box-4',
  'pp-box-5',
  'pp-box-6',
  'pp-box-7',
  'pp-box-8',
  'cnt-box-1',
  'cnt-box-2',
]);

// In-memory session cache so switching tabs in React restores store & replaced image in 0ms
const sessionStoreCache = new Map<string, PocketPlanStore>();
const sessionImageBlobCache = new Map<string, string>();
const sessionImageSigCache = new Map<string, string>();

function normalizeProjectKey(dbPath?: string): string {
  if (!dbPath || !dbPath.trim()) return 'default';
  return dbPath.trim().replace(/\\/g, '/').toLowerCase().replace(/[^a-z0-9_-]/g, '_');
}

function getSheetImageSignature(sheet: {
  filePath?: string;
  fileName?: string;
  uploadedAt?: string;
  fileSize?: number;
}): string {
  return `${sheet.filePath || ''}::${sheet.fileName || ''}::${sheet.uploadedAt || ''}::${sheet.fileSize || 0}`;
}

export function setSessionPocketPlanImageUrl(
  sheetId: string,
  url: string,
  dbPath?: string,
  sig?: string
): void {
  const key = `${normalizeProjectKey(dbPath)}::${sheetId}`;
  sessionImageBlobCache.set(key, url);
  if (sig) {
    sessionImageSigCache.set(key, sig);
  }
}

export function getSessionPocketPlanImageUrl(
  sheetId: string,
  dbPath?: string,
  expectedSig?: string
): string | undefined {
  const key = `${normalizeProjectKey(dbPath)}::${sheetId}`;
  if (expectedSig) {
    const cachedSig = sessionImageSigCache.get(key);
    if (cachedSig && cachedSig !== expectedSig) {
      sessionImageBlobCache.delete(key);
      sessionImageSigCache.delete(key);
      return undefined;
    }
  }
  return sessionImageBlobCache.get(key);
}

// IndexedDB Helpers for Large Images & Store Persistence (Singleton connection to prevent handle leaks over long sessions)
let cachedIdbPromise: Promise<IDBDatabase> | null = null;

function openPocketPlanIDB(): Promise<IDBDatabase> {
  if (cachedIdbPromise) {
    return cachedIdbPromise;
  }
  cachedIdbPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      cachedIdbPromise = null;
      reject(new Error('IndexedDB not supported'));
      return;
    }
    const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
        db.createObjectStore(IDB_STORE_NAME);
      }
      if (!db.objectStoreNames.contains(IDB_IMAGE_STORE)) {
        db.createObjectStore(IDB_IMAGE_STORE);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => {
        cachedIdbPromise = null;
      };
      db.onversionchange = () => {
        db.close();
        cachedIdbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      cachedIdbPromise = null;
      reject(req.error);
    };
  });
  return cachedIdbPromise;
}

async function saveStoreToIDB(store: PocketPlanStore, dbPath?: string): Promise<void> {
  try {
    const db = await openPocketPlanIDB();
    const key = `store_${normalizeProjectKey(dbPath)}`;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const req = tx.objectStore(IDB_STORE_NAME).put(store, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (e) {
    console.warn('[PocketPlan IDB] Save store warning:', e);
  }
}

async function loadStoreFromIDB(dbPath?: string): Promise<PocketPlanStore | null> {
  try {
    const db = await openPocketPlanIDB();
    const key = `store_${normalizeProjectKey(dbPath)}`;
    return await new Promise<PocketPlanStore | null>((resolve) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const req = tx.objectStore(IDB_STORE_NAME).get(key);
      req.onsuccess = () => {
        if (req.result) {
          resolve(req.result);
        } else if (key !== 'store_default') {
          const fbReq = tx.objectStore(IDB_STORE_NAME).get('store_default');
          fbReq.onsuccess = () => resolve(fbReq.result || null);
          fbReq.onerror = () => resolve(null);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function saveImageBlobToIDB(sheetId: string, blob: Blob, dbPath?: string): Promise<void> {
  try {
    const db = await openPocketPlanIDB();
    const key = `img_${normalizeProjectKey(dbPath)}_${sheetId}`;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_IMAGE_STORE, 'readwrite');
      const req = tx.objectStore(IDB_IMAGE_STORE).put(blob, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (e) {
    console.warn('[PocketPlan IDB] Save image blob warning:', e);
  }
}

async function getImageBlobFromIDB(sheetId: string, dbPath?: string): Promise<Blob | null> {
  try {
    const db = await openPocketPlanIDB();
    const key = `img_${normalizeProjectKey(dbPath)}_${sheetId}`;
    return await new Promise<Blob | null>((resolve) => {
      const tx = db.transaction(IDB_IMAGE_STORE, 'readonly');
      const os = tx.objectStore(IDB_IMAGE_STORE);
      const req = os.get(key);
      req.onsuccess = () => {
        if (req.result) {
          resolve(req.result);
        } else {
          const fbReq = os.get(`img_default_${sheetId}`);
          fbReq.onsuccess = () => resolve(fbReq.result || null);
          fbReq.onerror = () => resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

/**
 * Generates a high-clarity compressed Data URL for multi-user JSON synchronization
 */
async function createSharedIsoDataUrl(file: File): Promise<string | undefined> {
  try {
    if (file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg')) {
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
    }
    const bitmapUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = bitmapUrl;
      });
      const maxDim = 2200;
      const w = img.naturalWidth || img.width || 1800;
      const h = img.naturalHeight || img.height || 1000;
      const scale = Math.min(1, maxDim / Math.max(w, h));
      const targetW = Math.max(1, Math.round(w * scale));
      const targetH = Math.max(1, Math.round(h * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return undefined;
      ctx.drawImage(img, 0, 0, targetW, targetH);
      return canvas.toDataURL('image/jpeg', 0.86);
    } finally {
      URL.revokeObjectURL(bitmapUrl);
    }
  } catch {
    return undefined;
  }
}

/**
 * Uploads and persists a replaced ISO image across Session Cache, IndexedDB, Tauri Shared Folder, and Web Server
 */
export async function uploadPocketPlanImage(
  sheetId: string,
  file: File,
  dbPath?: string
): Promise<{
  imageUrl: string;
  sharedDataUrl?: string;
  filePath: string;
  fileName: string;
  fileSize: number;
  uploadedAt: string;
}> {
  const uploadedAt = new Date().toISOString();
  const localBlobUrl = URL.createObjectURL(file);
  const sharedDataUrl = await createSharedIsoDataUrl(file);

  // 1. Save raw Blob in IndexedDB immediately so tab switches & page reloads never lose it
  await saveImageBlobToIDB(sheetId, file, dbPath);

  // 2. Tauri Native Shared Folder Save (drawings/)
  if (isTauri()) {
    try {
      const tauriCore: any = await import('@tauri-apps/api/core');
      let savedResult: any = null;
      const CHUNK_SIZE = 1024 * 1024;
      if (file.size > CHUNK_SIZE) {
        try {
          const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
          for (let i = 0; i < totalChunks; i++) {
            const slice = file.slice(i * CHUNK_SIZE, Math.min(file.size, (i + 1) * CHUNK_SIZE));
            const chunkB64 = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result || ''));
              reader.onerror = reject;
              reader.readAsDataURL(slice);
            });
            savedResult = await tauriCore.invoke('save_ga_image_chunk', {
              sheetId: `pocket_${sheetId}`,
              fileName: file.name,
              chunkIndex: i,
              totalChunks,
              chunkBase64: chunkB64,
              projectPath: dbPath || null,
            });
          }
        } catch (chunkErr) {
          console.warn('[PocketPlan] Chunk upload fallback:', chunkErr);
        }
      }

      if (!savedResult || typeof savedResult !== 'string' || (!savedResult.includes('/') && !savedResult.includes('\\'))) {
        try {
          const ab = await file.arrayBuffer();
          savedResult = await tauriCore.invoke('save_ga_image_file', {
            sheetId: `pocket_${sheetId}`,
            fileName: file.name,
            contents: Array.from(new Uint8Array(ab)),
            projectPath: dbPath || null,
          });
        } catch {
          const b64 =
            sharedDataUrl ||
            (await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result || ''));
              reader.onerror = reject;
              reader.readAsDataURL(file);
            }));
          savedResult = await tauriCore.invoke('save_ga_image_base64', {
            sheetId: `pocket_${sheetId}`,
            fileName: file.name,
            base64Data: b64,
            projectPath: dbPath || null,
          });
        }
      }

      const actualPath =
        typeof savedResult === 'string'
          ? savedResult
          : savedResult?.filePath || `data/drawings/pocket_${sheetId}_${file.name}`;

      const sig = getSheetImageSignature({
        filePath: actualPath,
        fileName: file.name,
        uploadedAt,
        fileSize: file.size,
      });
      setSessionPocketPlanImageUrl(sheetId, localBlobUrl, dbPath, sig);

      return {
        imageUrl: localBlobUrl,
        sharedDataUrl,
        filePath: actualPath,
        fileName: file.name,
        fileSize: file.size,
        uploadedAt,
      };
    } catch (err) {
      console.warn('[PocketPlan] Tauri image save fallback:', err);
    }
  }

  // 3. Web / Express Server Upload (/api/ga/upload-image -> data/drawings/)
  try {
    const url = `/api/ga/upload-image?sheetId=${encodeURIComponent(`pocket_${sheetId}`)}&fileName=${encodeURIComponent(file.name)}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      body: file,
    });
    if (response.ok) {
      const result = await response.json();
      if (result && result.success) {
        const sig = getSheetImageSignature({
          filePath: result.filePath,
          fileName: result.fileName || file.name,
          uploadedAt,
          fileSize: result.fileSize || file.size,
        });
        setSessionPocketPlanImageUrl(sheetId, localBlobUrl, dbPath, sig);
        return {
          imageUrl: result.imageUrl || `/api/drawings/${result.fileName || file.name}`,
          sharedDataUrl,
          filePath: result.filePath,
          fileName: result.fileName || file.name,
          fileSize: result.fileSize || file.size,
          uploadedAt,
        };
      }
    }
  } catch (err) {
    console.warn('[PocketPlan] Web server image upload fallback:', err);
  }

  const fallbackPath = `data/drawings/pocket_${sheetId}_${file.name}`;
  const sig = getSheetImageSignature({
    filePath: fallbackPath,
    fileName: file.name,
    uploadedAt,
    fileSize: file.size,
  });
  setSessionPocketPlanImageUrl(sheetId, localBlobUrl, dbPath, sig);

  return {
    imageUrl: sharedDataUrl || localBlobUrl,
    sharedDataUrl,
    filePath: fallbackPath,
    fileName: file.name,
    fileSize: file.size,
    uploadedAt,
  };
}

/**
 * Resolves a PocketPlan sheet's image URL across Session Cache, Tauri Shared Folder, Web Server, IndexedDB, and sharedDataUrl
 */
export async function resolvePocketPlanImageUrl(
  sheet: PocketPlanSheet,
  dbPath?: string
): Promise<string> {
  const sig = getSheetImageSignature(sheet);
  const sessionUrl = getSessionPocketPlanImageUrl(sheet.id, dbPath, sig);
  if (sessionUrl) return sessionUrl;

  const isCustomUploaded =
    Boolean(sheet.filePath && sheet.filePath.trim().length > 0) ||
    Boolean(sheet.fileName && sheet.fileName !== '174K_LNGC_ISO_Cutaway.svg' && sheet.fileName !== '16K_TEU_Methanol_ISO.svg') ||
    Boolean(sheet.sharedDataUrl);

  if (!isCustomUploaded && sheet.imageUrl && sheet.imageUrl.startsWith('data:')) {
    return sheet.imageUrl;
  }

  const diskNameFromPath = sheet.filePath ? sheet.filePath.split(/[/\\]/).pop() : '';
  const diskNameFromUrl =
    sheet.imageUrl &&
    sheet.imageUrl.includes('/') &&
    !sheet.imageUrl.startsWith('blob:') &&
    !sheet.imageUrl.startsWith('data:')
      ? sheet.imageUrl.split(/[/\\]/).pop()
      : '';
  const diskFileName = diskNameFromPath || diskNameFromUrl || sheet.fileName || '';

  // 1. Tauri Native Shared Folder Recovery
  if (isTauri() && isCustomUploaded) {
    try {
      const tauriCore: any = await import('@tauri-apps/api/core');
      const queryCandidates = [
        diskFileName,
        sheet.filePath,
        `pocket_${sheet.id}`,
        sheet.fileName,
      ].filter((q): q is string => !!q && typeof q === 'string' && q.trim().length > 0 && !q.startsWith('data:') && !q.startsWith('blob:'));

      for (const query of queryCandidates) {
        try {
          const dataUrl: string = await tauriCore.invoke('read_ga_image_data_url', {
            pathOrFilename: query,
            projectPath: dbPath || null,
          });
          if (dataUrl && dataUrl.startsWith('data:')) {
            setSessionPocketPlanImageUrl(sheet.id, dataUrl, dbPath, sig);
            return dataUrl;
          }
        } catch {
          try {
            const bytes: any = await tauriCore.invoke('read_ga_image_file', {
              pathOrFilename: query,
              projectPath: dbPath || null,
            });
            if (bytes && bytes.length > 0) {
              const lower = query.toLowerCase();
              const mime = lower.endsWith('.svg')
                ? 'image/svg+xml'
                : lower.endsWith('.jpg') || lower.endsWith('.jpeg')
                ? 'image/jpeg'
                : 'image/png';
              const blob = new Blob([new Uint8Array(bytes)], { type: mime });
              const url = URL.createObjectURL(blob);
              setSessionPocketPlanImageUrl(sheet.id, url, dbPath, sig);
              saveImageBlobToIDB(sheet.id, blob, dbPath).catch(() => {});
              return url;
            }
          } catch {}
        }
      }
    } catch {}
  }

  // 2. Web Server File Check (/api/drawings/...)
  if (!isTauri() && diskFileName && isCustomUploaded) {
    const serverUrl = `/api/drawings/${decodeURIComponent(diskFileName)}`;
    try {
      const headRes = await fetch(serverUrl, { method: 'HEAD', cache: 'no-store' });
      if (headRes.ok) {
        setSessionPocketPlanImageUrl(sheet.id, serverUrl, dbPath, sig);
        return serverUrl;
      }
    } catch {}
  }

  // 3. IndexedDB Blob Recovery (preserves exact uploaded file across tab switches & reloads)
  try {
    const blob = await getImageBlobFromIDB(sheet.id, dbPath);
    if (blob) {
      const url = URL.createObjectURL(blob);
      setSessionPocketPlanImageUrl(sheet.id, url, dbPath, sig);
      return url;
    }
  } catch {}

  // 4. Shared Data URL Recovery
  if (sheet.sharedDataUrl && sheet.sharedDataUrl.startsWith('data:')) {
    setSessionPocketPlanImageUrl(sheet.id, sheet.sharedDataUrl, dbPath, sig);
    return sheet.sharedDataUrl;
  }

  // 5. Inline data: URL or valid non-blob URL
  if (sheet.imageUrl && !sheet.imageUrl.startsWith('blob:')) {
    return sheet.imageUrl;
  }

  return createSampleIsoLngVesselSvg();
}

export function getDefaultParticularRowsForLng(): ParticularRowItem[] {
  return [
    { id: 'pr-1', label: '전장 (L.O.A)', value: '299.0', unit: 'm', shipInfoColId: 'spec_1' },
    { id: 'pr-2', label: '수선간장 (L.B.P)', value: '290.0', unit: 'm', shipInfoColId: 'spec_2' },
    { id: 'pr-3', label: '형폭 (Breadth)', value: '46.4', unit: 'm', shipInfoColId: 'spec_3' },
    { id: 'pr-4', label: '형깊이 (Depth)', value: '26.5', unit: 'm', shipInfoColId: 'spec_4' },
    { id: 'pr-5', label: '설계흘수 (Draft)', value: '11.5', unit: 'm', shipInfoColId: 'spec_5' },
    { id: 'pr-6', label: '화물창 용적', value: '174,000', unit: 'm³', shipInfoColId: 'spec_12' },
    { id: 'pr-7', label: '추진체계', value: '2 × ME-GI DF', unit: '', shipInfoColId: 'spec_17' },
    { id: 'pr-8', label: '서비스 선속', value: '19.5', unit: 'kts', shipInfoColId: 'spec_20' },
  ];
}

/**
 * Default PocketPlan Store:
 * Per user requirement, displays ONLY 1 example box ('pp-box-1') on 1 default sheet and removes all other default examples.
 */
export function getDefaultPocketPlanStore(): PocketPlanStore {
  const lngIsoUrl = createSampleIsoLngVesselSvg();

  const defaultLngBoxes: PocketPlanBox[] = [
    {
      id: 'pp-box-1',
      indexNumber: 1,
      title: 'GTT Mark III Flex+ 화물창',
      subtitle: 'CARGO CONTAINMENT (NO.1 ~ NO.4 TK)',
      category: 'eco',
      dockZone: 'top',
      position: { x: 43.5, y: 3.0, width: 265 },
      targets: [
        { id: 't-1a', label: 'TK #1', x: 71.5, y: 38.5, leaderStyle: 'cad', shoulderLength: 26 },
        { id: 't-1b', label: 'TK #2', x: 62.5, y: 42.5, leaderStyle: 'cad', shoulderLength: 26 },
        { id: 't-1c', label: 'TK #3', x: 52.5, y: 46.5, leaderStyle: 'cad', shoulderLength: 26 },
        { id: 't-1d', label: 'TK #4', x: 42.8, y: 50.8, leaderStyle: 'cad', shoulderLength: 26 },
      ],
      specs: [
        { id: 's-1', label: '총 화물용적', value: '174,000', unit: 'm³' },
        { id: 's-2', label: '보일오프율(BOR)', value: '0.070', unit: '%/day' },
        { id: 's-3', label: '단열시스템', value: '480mm 2중 멤브레인' },
      ],
      summary: '극저온 증발가스 최소화 4개 화물창 통합 단열 시스템',
      highlightBadge: 'CORE_TECH',
      linkedData: {
        shipInfoKey: 'CARGO CAPACITY',
        requirementId: 'REQ-CARGO-01',
        requirementCount: 4,
        shipPriceItemName: '화물창 보냉재 (Mark III Flex+)',
        shipPriceDeltaText: 'BOR 0.070% 고사양',
      },
      style: { accentColor: '#ec4899', bgOpacity: 0.96, fontSize: 'lg' },
    },
  ];

  const sheets: PocketPlanSheet[] = [
    {
      id: 'pocket-sheet-lng-174k',
      title: '174K LNG 운반선 (ISO VIEW)',
      vesselClass: '174K_LNGC',
      imageUrl: lngIsoUrl,
      fileName: '174K_LNGC_ISO_Cutaway.svg',
      imageScale: 92,
      showGrid: true,
      showBottomParticulars: false,
      linkedShipInfoProjectId: 'PROJ-002',
      particularRows: getDefaultParticularRowsForLng(),
      particularTableWidth: 280,
      principalParticulars: {
        vesselName: '174,000 CBM DUAL-FUEL LNG CARRIER',
        vesselTypeLabel: '174K CBM Membrane Type LNG Carrier',
        loa: '299.0 m',
        lbp: '290.0 m',
        breadth: '46.4 m',
        depth: '26.5 m',
        designDraft: '11.5 m',
        scantlingDraft: '12.5 m',
        deadweight: '95,200 MT',
        cargoCapacity: '174,000 m³',
        mainEngine: '2 × MAN B&W 5G70ME-C10.5-GI',
        serviceSpeed: '19.5 knots',
        classification: 'DNV / KR Dual Class',
        notation: '+1A Tanker for Liquefied Gas, Gas Fuelled, E0, SmartShip',
      },
      boxes: defaultLngBoxes,
      uploadedAt: new Date().toISOString(),
    },
  ];

  return {
    version: 4,
    activeSheetId: sheets[0].id,
    sheets,
  };
}

function hasCustomPocketPlanImage(sheet: PocketPlanSheet | undefined): boolean {
  if (!sheet) return false;
  if (sheet.filePath && sheet.filePath.trim().length > 0) return true;
  if (sheet.sharedDataUrl && sheet.sharedDataUrl.startsWith('data:')) return true;
  if (
    sheet.fileName &&
    sheet.fileName !== '174K_LNGC_ISO_Cutaway.svg' &&
    sheet.fileName !== '16K_TEU_Methanol_ISO.svg'
  ) {
    return true;
  }
  if (
    sheet.imageUrl &&
    !sheet.imageUrl.startsWith('data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%201800%201000')
  ) {
    return true;
  }
  return false;
}

function normalizeLoadedStore(rawStore: PocketPlanStore): PocketPlanStore {
  const defaultRows = getDefaultParticularRowsForLng();
  // Remove the legacy 2nd sample sheet ('pocket-sheet-cnt-16k') unless it was customized with an uploaded image
  const filteredSheets = (rawStore.sheets || []).filter(
    (s) => s.id !== 'pocket-sheet-cnt-16k' || hasCustomPocketPlanImage(s)
  );
  const baseSheets = filteredSheets.length > 0 ? filteredSheets : getDefaultPocketPlanStore().sheets;

  return {
    ...rawStore,
    activeSheetId: baseSheets.some((s) => s.id === rawStore.activeSheetId)
      ? rawStore.activeSheetId
      : baseSheets[0].id,
    sheets: baseSheets.map((sheet) => {
      const rows =
        Array.isArray(sheet.particularRows) && sheet.particularRows.length > 0
          ? sheet.particularRows
          : defaultRows;

      // Strip legacy sample boxes (pp-box-2 .. pp-box-8) so only 1 default example (pp-box-1) and user-added boxes remain
      const cleanedBoxes = (sheet.boxes || []).filter(
        (b) => !LEGACY_SAMPLE_BOX_IDS.has(b.id)
      );

      const normalizedBoxes = cleanedBoxes.map((b, idx) => {
        const nextX = Number.isFinite(b.position?.x) ? b.position.x : 25;
        const nextY = Number.isFinite(b.position?.y) ? b.position.y : 25;
        return {
          ...b,
          indexNumber: idx + 1,
          position: {
            ...b.position,
            x: nextX,
            y: nextY,
            width: Math.max(260, b.position?.width || 270),
          },
          style: {
            ...b.style,
            fontSize: 'lg' as const,
          },
        };
      });

      return {
        ...sheet,
        linkedShipInfoProjectId: sheet.linkedShipInfoProjectId || 'PROJ-002',
        particularRows: rows,
        boxes: normalizedBoxes,
      };
    }),
  };
}

function resolvePocketPlanPath(dbPath?: string): string {
  if (!dbPath || !dbPath.trim()) {
    return 'data/pocket_plan.json';
  }
  const normalized = dbPath.replace(/\\/g, '/');
  const lastSlash = normalized.lastIndexOf('/');
  if (lastSlash >= 0) {
    return `${normalized.slice(0, lastSlash)}/pocket_plan.json`;
  }
  return 'data/pocket_plan.json';
}

/**
 * Picks the best PocketPlanStore across candidates, prioritizing any candidate with a custom uploaded image
 */
function pickBestPocketPlanStore(candidates: (PocketPlanStore | null | undefined)[]): PocketPlanStore | null {
  const valid = candidates.filter(
    (c): c is PocketPlanStore => !!c && Array.isArray(c.sheets) && c.sheets.length > 0
  );
  if (valid.length === 0) return null;

  const withCustomImg = valid.filter((c) => c.sheets.some((s) => hasCustomPocketPlanImage(s)));
  if (withCustomImg.length > 0) {
    return withCustomImg.sort((a, b) => (b.version || 0) - (a.version || 0))[0];
  }
  return valid.sort((a, b) => (b.version || 0) - (a.version || 0))[0];
}

/**
 * 메인 서버(JSON) 내장용 경량 PocketPlan 스토어 생성 (마커/박스/제원표/구역 100% 보존, 대용량 인라인 Base64만 파일경로 참조로 경량화)
 */
export function compactPocketPlanStoreForServerJson(store: PocketPlanStore): PocketPlanStore {
  return {
    ...store,
    sheets: (store.sheets || []).map((s) => {
      let safeUrl = s.imageUrl || '';
      if (safeUrl.startsWith('blob:')) {
        const fileName = (s.filePath ? s.filePath.split(/[/\\]/).pop() : '') || '';
        safeUrl = fileName ? `/api/drawings/${fileName}` : '';
      } else if (safeUrl.startsWith('data:image/') && safeUrl.length > 250_000 && s.filePath) {
        const fileName = s.filePath.split(/[/\\]/).pop() || '';
        if (fileName) safeUrl = `/api/drawings/${fileName}`;
      }
      return {
        ...s,
        imageUrl: safeUrl,
        sharedDataUrl:
          s.sharedDataUrl && s.sharedDataUrl.length > 250_000 && s.filePath ? undefined : s.sharedDataUrl,
      };
    }),
  };
}

/**
 * 메인 서버(JSON) 또는 백업(JSON) 파일 로드 시 로컬 PocketPlan 캐시를 서버/백업 시점 데이터로 동기화
 */
export function syncPocketPlanStoreFromServerJson(
  serverStore: PocketPlanStore | null | undefined,
  dbPath?: string
): void {
  if (!serverStore || !Array.isArray(serverStore.sheets) || serverStore.sheets.length === 0) return;
  const pKey = normalizeProjectKey(dbPath);
  const normalized = normalizeLoadedStore(serverStore);
  sessionStoreCache.set(pKey, normalized);
  sessionStoreCache.set('default', normalized);
  try {
    const compactStr = JSON.stringify(compactPocketPlanStoreForServerJson(normalized));
    localStorage.setItem(`${LOCAL_STORAGE_KEY}_${pKey}`, compactStr);
    localStorage.setItem(LOCAL_STORAGE_KEY, compactStr);
  } catch {}
}

export async function loadPocketPlanStore(
  dbPath?: string,
  serverEmbeddedStore?: PocketPlanStore | null
): Promise<PocketPlanStore> {
  const pKey = normalizeProjectKey(dbPath);
  const serverCandidates: (PocketPlanStore | null)[] = [];
  const localCandidates: (PocketPlanStore | null)[] = [];

  // 0. 메인 서버(JSON) / 백업(JSON)에 내장된 pocketPlanStore 확인
  if (serverEmbeddedStore && Array.isArray(serverEmbeddedStore.sheets) && serverEmbeddedStore.sheets.length > 0) {
    serverCandidates.push(serverEmbeddedStore);
  }

  // 1. Tauri Native Shared File (pocket_plan.json)
  if (isTauri()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const targetPath = resolvePocketPlanPath(dbPath);
      const res: any = await invoke('read_pocket_plan_data', { path: targetPath });
      const data = res?.data;
      if (data && Array.isArray(data.sheets) && data.sheets.length > 0) {
        serverCandidates.push({
          version: Math.max(Number(data.version || 0), Number(res.lastModified || 4)),
          activeSheetId: data.activeSheetId || data.sheets[0].id,
          sheets: data.sheets,
        });
      }
    } catch (err) {
      console.warn('Tauri read_pocket_plan_data warning:', err);
    }
  }

  // 2. Web / Express Server (/api/pocket-plan/data)
  if (!isTauri()) {
    try {
      const pathParam = dbPath ? `?path=${encodeURIComponent(dbPath)}` : '';
      const res = await fetch(`/api/pocket-plan/data${pathParam}`, { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        if (json?.data && Array.isArray(json.data.sheets) && json.data.sheets.length > 0) {
          serverCandidates.push({
            version: Math.max(Number(json.data.version || 0), Number(json.lastModified || 4)),
            activeSheetId: json.data.activeSheetId || json.data.sheets[0].id,
            sheets: json.data.sheets,
          });
        }
      }
    } catch {}
  }

  // 3. Local Session Cache / IndexedDB / LocalStorage Fallback (서버 후보가 없을 때만 폴백으로 사용)
  const memCached = sessionStoreCache.get(pKey) || sessionStoreCache.get('default');
  if (memCached) {
    localCandidates.push(memCached);
  }

  const idbStore = await loadStoreFromIDB(dbPath);
  if (idbStore && Array.isArray(idbStore.sheets) && idbStore.sheets.length > 0) {
    localCandidates.push(idbStore);
  }

  for (const key of [`${LOCAL_STORAGE_KEY}_${pKey}`, LOCAL_STORAGE_KEY, 'pocket_plan_store_v3']) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.sheets) && parsed.sheets.length > 0) {
          localCandidates.push(parsed);
        }
      }
    } catch {}
  }

  const chosen =
    serverCandidates.length > 0
      ? pickBestPocketPlanStore(serverCandidates)
      : pickBestPocketPlanStore(localCandidates);
  const normalized = chosen ? normalizeLoadedStore(chosen) : getDefaultPocketPlanStore();

  // Resolve image URLs for every sheet so replaced images always appear after tab switches or reloads
  for (const sheet of normalized.sheets) {
    const resolvedUrl = await resolvePocketPlanImageUrl(sheet, dbPath);
    if (resolvedUrl) {
      sheet.imageUrl = resolvedUrl;
    }
  }

  sessionStoreCache.set(pKey, normalized);
  saveStoreToIDB(normalized, dbPath).catch(() => {});

  return normalized;
}

export async function savePocketPlanStore(
  store: PocketPlanStore,
  dbPath?: string,
  expectedVersion: number = 0
): Promise<{ version: number; conflict?: boolean }> {
  const pKey = normalizeProjectKey(dbPath);
  const stampedVersion = Math.max(Date.now(), Number(store.version || 0) + 1);
  const stampedStore: PocketPlanStore = {
    ...store,
    version: stampedVersion,
  };

  // Keep live store in session memory immediately for 0ms tab-switch restoration
  sessionStoreCache.set(pKey, stampedStore);
  sessionStoreCache.set('default', stampedStore);

  // Build persistable store (replace ephemeral blob: URLs with persistent /api/drawings/ or sharedDataUrl)
  const persistableStore: PocketPlanStore = {
    ...stampedStore,
    sheets: (stampedStore.sheets || []).map((s) => {
      let persistentUrl = s.imageUrl;
      if (persistentUrl && persistentUrl.startsWith('blob:')) {
        const fileName = (s.filePath ? s.filePath.split(/[/\\]/).pop() : '') || '';
        if (fileName) {
          persistentUrl = `/api/drawings/${fileName}`;
        } else if (s.sharedDataUrl) {
          persistentUrl = s.sharedDataUrl;
        }
      }
      return {
        ...s,
        imageUrl: persistentUrl,
        sharedDataUrl: s.sharedDataUrl,
      };
    }),
  };

  // 1. Save full store to IndexedDB (unlimited size, never fails on large images)
  await saveStoreToIDB(persistableStore, dbPath);

  // 2. Save to LocalStorage safely (if QuotaExceededError occurs due to large base64, save lightweight metadata)
  try {
    const jsonStr = JSON.stringify(persistableStore);
    localStorage.setItem(`${LOCAL_STORAGE_KEY}_${pKey}`, jsonStr);
    localStorage.setItem(LOCAL_STORAGE_KEY, jsonStr);
  } catch {
    try {
      const compactStore: PocketPlanStore = {
        ...persistableStore,
        sheets: persistableStore.sheets.map((s) => ({
          ...s,
          imageUrl:
            s.imageUrl && s.imageUrl.startsWith('data:image/') && s.imageUrl.length > 200_000
              ? s.filePath
                ? `/api/drawings/${s.filePath.split(/[/\\]/).pop()}`
                : ''
              : s.imageUrl,
          sharedDataUrl:
            s.sharedDataUrl && s.sharedDataUrl.length > 250_000 ? undefined : s.sharedDataUrl,
        })),
      };
      const compactStr = JSON.stringify(compactStore);
      localStorage.setItem(`${LOCAL_STORAGE_KEY}_${pKey}`, compactStr);
      localStorage.setItem(LOCAL_STORAGE_KEY, compactStr);
    } catch {}
  }

  // 3. Web / Express Server Persistence (/api/pocket-plan/data)
  if (!isTauri()) {
    try {
      const pathParam = dbPath ? `?path=${encodeURIComponent(dbPath)}` : '';
      const res = await fetch(`/api/pocket-plan/data${pathParam}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: persistableStore, path: dbPath }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.lastModified) {
          return { version: Number(json.lastModified) };
        }
      }
    } catch {}
  }

  // 4. Tauri Native Shared Folder Persistence
  if (isTauri()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const targetPath = resolvePocketPlanPath(dbPath);
      const newVersion: number = await invoke('save_pocket_plan_data', {
        path: targetPath,
        data: JSON.stringify(persistableStore),
        expectedVersion: expectedVersion >= 1_000_000_000 ? expectedVersion : 0,
      });
      return { version: Number(newVersion) };
    } catch (err: any) {
      const msg = String(err || '');
      if (msg.includes('VERSION_CONFLICT')) {
        return { version: store.version, conflict: true };
      }
      console.warn('Tauri save_pocket_plan_data error:', err);
    }
  }

  return { version: Date.now() };
}

export async function acquirePocketPlanBoxLock(
  boxId: string,
  user: { id: string; name: string; department?: string },
  dbPath?: string
): Promise<boolean> {
  if (!isTauri() || !dbPath) return true;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('acquire_item_lock', {
      projectPath: dbPath,
      itemId: `pocket_plan_${boxId}`,
      userId: user.id,
      userName: user.name,
    });
    return true;
  } catch {
    return false;
  }
}

export async function releasePocketPlanBoxLock(
  boxId: string,
  user: { id: string; name: string; department?: string },
  dbPath?: string
): Promise<void> {
  if (!isTauri() || !dbPath) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('release_item_lock', {
      projectPath: dbPath,
      itemId: `pocket_plan_${boxId}`,
      userId: user.id,
    });
  } catch {
    // Ignore unlock errors
  }
}

/**
 * High-Resolution PNG Brochure Exporter (2560 x 1600)
 * Renders Top-Left Independent Principal Particulars Table, 3D Volumetric Callout Boxes (KEY Info only),
 * Dual-Glow CAD Leader Lines, and Numberless Precision Target Nodes on the ship.
 */
export async function exportPocketPlanToHighResPng(
  sheet: PocketPlanSheet,
  isLightTheme: boolean = false
): Promise<void> {
  const width = 2560;
  const height = 1600;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // 1. Background & Blueprint Grid
  ctx.fillStyle = isLightTheme ? '#f1f5f9' : '#050912';
  ctx.fillRect(0, 0, width, height);

  if (sheet.showGrid) {
    ctx.strokeStyle = isLightTheme ? 'rgba(148, 163, 184, 0.25)' : 'rgba(30, 41, 59, 0.55)';
    ctx.lineWidth = 1;
    const step = 48;
    for (let x = 0; x < width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y < height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  }

  // 2. Top Header Banner
  const headerH = 84;
  ctx.fillStyle = isLightTheme ? '#ffffff' : '#0b1120';
  ctx.fillRect(0, 0, width, headerH);
  ctx.strokeStyle = isLightTheme ? '#cbd5e1' : '#1e293b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, headerH);
  ctx.lineTo(width, headerH);
  ctx.stroke();

  ctx.fillStyle = isLightTheme ? '#0369a1' : '#38bdf8';
  ctx.font = 'bold 15px Pretendard, sans-serif';
  ctx.fillText('POCKET PLAN · KEY EQUIPMENT & SPECIFICATION OVERVIEW', 44, 30);

  ctx.fillStyle = isLightTheme ? '#0f172a' : '#f8fafc';
  ctx.font = '800 28px Pretendard, sans-serif';
  ctx.fillText(sheet.principalParticulars.vesselName || sheet.title, 44, 64);

  const workTop = headerH;
  const workH = height - headerH;
  const workW = width;

  // 3. Draw Central ISO Vessel Image
  const resolvedImgUrl = await resolvePocketPlanImageUrl(sheet);
  await new Promise<void>((resolve) => {
    const img = new Image();
    if (!resolvedImgUrl.startsWith('data:') && !resolvedImgUrl.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      const scaleRatio = (sheet.imageScale || 92) / 100;
      const maxImgW = workW * scaleRatio;
      const maxImgH = workH * scaleRatio;
      const imgAspect = img.width / Math.max(1, img.height);
      let drawW = maxImgW;
      let drawH = drawW / imgAspect;
      if (drawH > maxImgH) {
        drawH = maxImgH;
        drawW = drawH * imgAspect;
      }
      const drawX = (workW - drawW) / 2;
      const drawY = workTop + (workH - drawH) / 2;
      ctx.drawImage(img, drawX, drawY, drawW, drawH);
      resolve();
    };
    img.onerror = () => resolve();
    img.src = resolvedImgUrl;
  });

  // 4. Draw Top-Left Independent Principal Particulars Table
  const rows = sheet.particularRows || getDefaultParticularRowsForLng();
  const ptX = 36;
  const ptY = workTop + 32;
  const ptW = 430;
  const rowH = 38;
  const ptH = 66 + rows.length * rowH + 14;

  ctx.save();
  ctx.shadowColor = isLightTheme ? 'rgba(15, 23, 42, 0.16)' : 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = isLightTheme ? 24 : 28;
  ctx.shadowOffsetY = isLightTheme ? 10 : 12;
  ctx.fillStyle = isLightTheme ? 'rgba(255, 255, 255, 0.98)' : 'rgba(11, 18, 34, 0.96)';
  ctx.strokeStyle = isLightTheme ? '#0284c7' : '#38bdf8';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(ptX, ptY, ptW, ptH, 14);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Header of Top-Left Particulars Table
  ctx.fillStyle = isLightTheme ? '#e0f2fe' : 'rgba(56, 189, 248, 0.16)';
  ctx.beginPath();
  ctx.roundRect(ptX + 2, ptY + 2, ptW - 4, 52, [12, 12, 0, 0]);
  ctx.fill();

  ctx.fillStyle = isLightTheme ? '#0369a1' : '#38bdf8';
  ctx.font = '800 18px Pretendard, sans-serif';
  ctx.fillText('본함 주요 제원 (PRINCIPAL PARTICULARS)', ptX + 20, ptY + 34);

  rows.forEach((r, idx) => {
    const ry = ptY + 62 + idx * rowH;
    if (idx > 0) {
      ctx.strokeStyle = isLightTheme ? '#e2e8f0' : 'rgba(51, 65, 85, 0.65)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(ptX + 16, ry - 8);
      ctx.lineTo(ptX + ptW - 16, ry - 8);
      ctx.stroke();
    }
    ctx.fillStyle = isLightTheme ? '#334155' : '#cbd5e1';
    ctx.font = '700 16px Pretendard, sans-serif';
    ctx.fillText(r.label, ptX + 20, ry + 18);

    ctx.textAlign = 'right';
    ctx.fillStyle = isLightTheme ? '#0f172a' : '#ffffff';
    ctx.font = '800 18px monospace';
    ctx.fillText(`${r.value}${r.unit ? ' ' + r.unit : ''}`, ptX + ptW - 20, ry + 18);
    ctx.textAlign = 'left';
  });

  // 5. Compute Callout Box Geometry
  const boxGeometryMap = new Map<
    string,
    { bx: number; by: number; bw: number; bh: number }
  >();

  sheet.boxes.forEach((box) => {
    const bw = Math.round((box.position.width || 255) * 1.48);
    const specRows = box.specs?.length || 0;
    const bh = 84 + specRows * 42 + 16;
    const bx = (box.position.x / 100) * workW;
    const by = workTop + (box.position.y / 100) * workH;
    boxGeometryMap.set(box.id, { bx, by, bw, bh });
  });

  // 6. Render 4-Way Smart Port CAD Leader Lines, Box Socket Flanges & Minimalist Target Nodes
  sheet.boxes.forEach((box) => {
    const geom = boxGeometryMap.get(box.id);
    if (!geom) return;
    const { bx, by, bw, bh } = geom;
    const catMeta = POCKET_CATEGORY_META[box.category] || POCKET_CATEGORY_META.hull;
    const catColor = isLightTheme
      ? catMeta.lightColor
      : box.style?.accentColor || catMeta.color || '#38bdf8';

    const totalTargets = box.targets.length;
    box.targets.forEach((target, tIdx) => {
      const tx = (target.x / 100) * workW;
      const ty = workTop + (target.y / 100) * workH;
      const boxCenterX = bx + bw / 2;
      const boxCenterY = by + bh / 2;

      const dx = tx - boxCenterX;
      const dy = ty - boxCenterY;
      const fanOffset = (tIdx - (totalTargets - 1) / 2) * 22;

      // 4-Way Smart Port Selection (Top, Bottom, Left, Right)
      const normX = Math.abs(dx) / Math.max(1, bw * 0.55);
      const normY = Math.abs(dy) / Math.max(1, bh * 0.55);
      const useVerticalPort = normY > normX * 1.15;

      let startX = boxCenterX;
      let startY = boxCenterY;
      let kneeX = boxCenterX;
      let kneeY = boxCenterY;

      if (useVerticalPort) {
        const isBottom = dy >= 0;
        startX = Math.min(bx + bw - 28, Math.max(bx + 28, boxCenterX + fanOffset));
        startY = isBottom ? by + bh : by;
        const rawShoulder = (target.shoulderLength || 26) * 1.35;
        const adaptiveShoulder = Math.min(rawShoulder, Math.max(14, Math.abs(dy - (isBottom ? bh / 2 : -bh / 2)) * 0.42));
        kneeX = startX;
        kneeY = startY + (isBottom ? 1 : -1) * adaptiveShoulder;
      } else {
        const isRightSide = dx >= 0;
        startX = isRightSide ? bx + bw : bx;
        startY = Math.min(by + bh - 24, Math.max(by + 34, boxCenterY + fanOffset));
        const rawShoulder = (target.shoulderLength || 26) * 1.45;
        const adaptiveShoulder = Math.min(rawShoulder, Math.max(14, Math.abs(dx - (isRightSide ? bw / 2 : -bw / 2)) * 0.42));
        kneeX = startX + (isRightSide ? 1 : -1) * adaptiveShoulder;
        kneeY = startY;
      }

      ctx.save();
      ctx.strokeStyle = isLightTheme ? 'rgba(255, 255, 255, 0.92)' : 'rgba(2, 6, 23, 0.88)';
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      if (target.leaderStyle === 'straight') {
        ctx.moveTo(startX, startY);
        ctx.lineTo(tx, ty);
      } else if (target.leaderStyle === 'elbow') {
        ctx.moveTo(startX, startY);
        if (useVerticalPort) {
          ctx.lineTo(startX, ty);
        } else {
          ctx.lineTo(tx, startY);
        }
        ctx.lineTo(tx, ty);
      } else {
        ctx.moveTo(startX, startY);
        ctx.lineTo(kneeX, kneeY);
        ctx.lineTo(tx, ty);
      }
      ctx.stroke();

      ctx.strokeStyle = catColor;
      ctx.lineWidth = 3.0;
      ctx.stroke();

      // Box Edge Metallic Connector Socket Flange
      ctx.fillStyle = isLightTheme ? '#ffffff' : '#0f172a';
      ctx.beginPath();
      ctx.arc(startX, startY, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = catColor;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = isLightTheme ? catColor : '#ffffff';
      ctx.beginPath();
      ctx.arc(startX, startY, 2.2, 0, Math.PI * 2);
      ctx.fill();

      // Precision Knee Joint
      if (target.leaderStyle === 'cad') {
        ctx.fillStyle = isLightTheme ? '#ffffff' : '#0f172a';
        ctx.beginPath();
        ctx.arc(kneeX, kneeY, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = catColor;
        ctx.lineWidth = 2.0;
        ctx.stroke();
      }

      // Ship Connection Point: Minimalist Numberless Precision Node
      ctx.fillStyle = isLightTheme ? 'rgba(255, 255, 255, 0.92)' : 'rgba(15, 23, 42, 0.55)';
      ctx.beginPath();
      ctx.arc(tx, ty, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = catColor;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.fillStyle = catColor;
      ctx.beginPath();
      ctx.arc(tx, ty, 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(tx, ty, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  });

  // 7. Render 3D Volumetric Callout Boxes with Recessed Spec Slots (KEY Info Only)
  sheet.boxes.forEach((box) => {
    const geom = boxGeometryMap.get(box.id);
    if (!geom) return;
    const { bx, by, bw, bh } = geom;
    const catMeta = POCKET_CATEGORY_META[box.category] || POCKET_CATEGORY_META.hull;
    const accent = isLightTheme ? catMeta.lightColor : box.style?.accentColor || catMeta.color;
    const textInk = isLightTheme ? catMeta.lightTextColor : accent;

    ctx.save();
    ctx.shadowColor = isLightTheme ? 'rgba(15, 23, 42, 0.16)' : 'rgba(0, 0, 0, 0.68)';
    ctx.shadowBlur = isLightTheme ? 24 : 30;
    ctx.shadowOffsetY = isLightTheme ? 10 : 14;

    ctx.fillStyle = isLightTheme ? 'rgba(255, 255, 255, 0.98)' : 'rgba(13, 21, 38, 0.97)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 14);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = isLightTheme ? catMeta.lightHeaderStart : catMeta.bgSoft;
    ctx.beginPath();
    ctx.roundRect(bx + 2, by + 2, bw - 4, 68, [12, 12, 0, 0]);
    ctx.fill();

    ctx.fillStyle = textInk;
    ctx.font = '800 13px Pretendard, sans-serif';
    ctx.fillText(catMeta.shortLabel, bx + 18, by + 25);

    if (box.highlightBadge && box.highlightBadge !== 'NONE') {
      const badgeMeta = HIGHLIGHT_BADGE_META[box.highlightBadge];
      ctx.textAlign = 'right';
      ctx.fillStyle = isLightTheme ? badgeMeta.lightTextColor : badgeMeta.color;
      ctx.font = '800 13px Pretendard, sans-serif';
      ctx.fillText(badgeMeta.label, bx + bw - 18, by + 25);
      ctx.textAlign = 'left';
    }

    ctx.fillStyle = isLightTheme ? '#0f172a' : '#ffffff';
    ctx.font = '800 20px Pretendard, sans-serif';
    ctx.fillText(box.title.slice(0, 24), bx + 18, by + 54);

    let curY = by + 80;
    box.specs.forEach((sp) => {
      ctx.fillStyle = isLightTheme ? '#f1f5f9' : 'rgba(2, 6, 23, 0.65)';
      ctx.strokeStyle = isLightTheme ? '#cbd5e1' : 'rgba(51, 65, 85, 0.65)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(bx + 14, curY, bw - 28, 34, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isLightTheme ? '#334155' : '#cbd5e1';
      ctx.font = '700 15px Pretendard, sans-serif';
      ctx.fillText(sp.label, bx + 26, curY + 23);

      ctx.textAlign = 'right';
      ctx.fillStyle = isLightTheme ? '#0f172a' : '#f8fafc';
      ctx.font = '800 17px monospace';
      ctx.fillText(`${sp.value}${sp.unit ? ' ' + sp.unit : ''}`, bx + bw - 26, curY + 23);
      ctx.textAlign = 'left';
      curY += 42;
    });
    ctx.restore();
  });

  const dataUrl = canvas.toDataURL('image/png', 1.0);
  const cleanTitle = (sheet.title || 'PocketPlan').replace(/[^a-zA-Z0-9가-힣_-]/g, '_');
  const exportFileName = `POCKET_PLAN_${cleanTitle}_${new Date().toISOString().slice(0, 10)}.png`;

  if (isTauri()) {
    try {
      const base64Data = dataUrl.replace(/^data:image\/png;base64,/, '');
      const binaryStr = atob(base64Data);
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }

      let defaultDir = '';
      try {
        const savedConfig = localStorage.getItem('app_config');
        if (savedConfig) {
          const parsed = JSON.parse(savedConfig);
          if (parsed.excelExportPath && typeof parsed.excelExportPath === 'string' && parsed.excelExportPath.trim() !== '') {
            defaultDir = parsed.excelExportPath.trim();
          }
        }
      } catch (cfgErr) {
        console.warn('[PocketPlan PNG Export] Failed to read app_config excelExportPath:', cfgErr);
      }

      let defaultPath = exportFileName;
      if (defaultDir) {
        const cleanDir = defaultDir.replace(/[\\/]+$/, '');
        const sep = cleanDir.includes('\\') ? '\\' : '/';
        defaultPath = `${cleanDir}${sep}${exportFileName}`;
      }

      const { save } = await import('@tauri-apps/plugin-dialog');
      const { invoke } = await import('@tauri-apps/api/core');
      const filePath = await save({
        filters: [{ name: 'PNG Image', extensions: ['png'] }],
        defaultPath,
      });
      if (filePath) {
        await invoke('save_binary_file', {
          path: filePath,
          contents: Array.from(bytes),
        });
      }
      return;
    } catch (err) {
      console.warn('[PocketPlan PNG Export] Tauri save fallback to browser download:', err);
    }
  }

  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = exportFileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
