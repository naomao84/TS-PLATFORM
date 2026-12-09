/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GADataStore } from './gaTypes';

const DB_NAME = 'GA_ShipDrawing_DB';
const DB_VERSION = 2;
const STORE_NAME = 'ga_stores';
const STORE_KEY = 'active_store';
const IMAGE_STORE_NAME = 'ga_images';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB not supported in this environment'));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
      if (!db.objectStoreNames.contains(IMAGE_STORE_NAME)) {
        db.createObjectStore(IMAGE_STORE_NAME);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function normalizeProjectKey(dbPath?: string): string {
  if (!dbPath || !dbPath.trim()) return 'default';
  // 경로 정규화 및 슬래시/특수문자 치환하여 고유 키 생성
  return dbPath.trim().replace(/\\/g, '/').toLowerCase().replace(/[^a-z0-9_-]/g, '_');
}

/**
 * IndexedDB에 대용량(10MB+) GADataStore 프로젝트별 격리 영구 저장
 */
export async function saveGAStoreToIndexedDB(store: GADataStore, dbPath?: string): Promise<void> {
  try {
    const db = await openDB();
    const key = `store_${normalizeProjectKey(dbPath)}`;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const os = tx.objectStore(STORE_NAME);
      const req = os.put(store, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('[GA IndexedDB] Save failed:', err);
  }
}

/**
 * IndexedDB에서 프로젝트 전용 GADataStore 읽어오기
 */
export async function loadGAStoreFromIndexedDB(dbPath?: string): Promise<GADataStore | null> {
  try {
    const db = await openDB();
    const key = `store_${normalizeProjectKey(dbPath)}`;
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const os = tx.objectStore(STORE_NAME);
      const req = os.get(key);
      req.onsuccess = () => {
        resolve(req.result || null);
      };
      req.onerror = () => {
        resolve(null);
      };
    });
  } catch (err) {
    console.warn('[GA IndexedDB] Load failed:', err);
    return null;
  }
}

/**
 * 10MB 이상의 고해상도 도면 원본 이미지 바이너리(Blob)를 프로젝트별로 격리하여 영구 저장
 */
export async function saveGAImageBlobToIndexedDB(sheetId: string, blob: Blob, dbPath?: string): Promise<void> {
  try {
    const db = await openDB();
    const key = `img_${normalizeProjectKey(dbPath)}_${sheetId}`;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IMAGE_STORE_NAME, 'readwrite');
      const os = tx.objectStore(IMAGE_STORE_NAME);
      const req = os.put(blob, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('[GA IndexedDB] Image Blob save failed:', err);
  }
}

/**
 * IndexedDB에서 특정 프로젝트/시트의 도면 이미지 바이너리(Blob) 불러오기
 */
export async function getGAImageBlobFromIndexedDB(sheetId: string, dbPath?: string): Promise<Blob | null> {
  try {
    const db = await openDB();
    const key = `img_${normalizeProjectKey(dbPath)}_${sheetId}`;
    return new Promise((resolve) => {
      const tx = db.transaction(IMAGE_STORE_NAME, 'readonly');
      const os = tx.objectStore(IMAGE_STORE_NAME);
      const req = os.get(key);
      req.onsuccess = () => {
        if (req.result) {
          resolve(req.result);
        } else {
          // 레거시 키(sheetId, img_default_sheetId, img_sheetId) 확인 (이전 버전에서 저장된 데이터 마이그레이션)
          const isDefaultOrActive = !dbPath || normalizeProjectKey(dbPath) === 'default' || dbPath.includes('workspace_active');
          if (isDefaultOrActive) {
            const fallbackKeys = [
              `img_default_${sheetId}`,
              sheetId,
              `img_${sheetId}`
            ];

            const tryNextFallback = (idx: number) => {
              if (idx >= fallbackKeys.length) {
                resolve(null);
                return;
              }
              const fbKey = fallbackKeys[idx];
              const fbReq = os.get(fbKey);
              fbReq.onsuccess = () => {
                if (fbReq.result) {
                  // 현재 프로젝트 키로 비동기 마이그레이션 저장
                  saveGAImageBlobToIndexedDB(sheetId, fbReq.result, dbPath).catch(() => {});
                  resolve(fbReq.result);
                } else {
                  tryNextFallback(idx + 1);
                }
              };
              fbReq.onerror = () => tryNextFallback(idx + 1);
            };

            tryNextFallback(0);
          } else {
            resolve(null);
          }
        }
      };
      req.onerror = () => resolve(null);
    });
  } catch (err) {
    console.warn('[GA IndexedDB] Image Blob get failed:', err);
    return null;
  }
}

/**
 * 특정 프로젝트의 로컬 IndexedDB 캐시 삭제 (신규 프로젝트 생성 또는 완전 초기화 시 사용)
 */
export async function clearGAProjectIndexedDB(dbPath?: string): Promise<void> {
  try {
    const db = await openDB();
    const pKey = normalizeProjectKey(dbPath);
    const storeKey = `store_${pKey}`;
    return new Promise((resolve) => {
      const tx = db.transaction([STORE_NAME, IMAGE_STORE_NAME], 'readwrite');
      tx.objectStore(STORE_NAME).delete(storeKey);
      resolve();
    });
  } catch (err) {
    console.warn('[GA IndexedDB] Clear project failed:', err);
  }
}
