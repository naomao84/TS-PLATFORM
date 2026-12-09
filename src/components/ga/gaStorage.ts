/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { isTauri } from '../../lib/isTauri';
import { GADataStore, GASheet, GAAnnotation, DEFAULT_GA_LAYOUTS } from './gaTypes';
import { worldToImage, worldSizeToImage } from './gaCoordinates';
import {
  saveGAStoreToIndexedDB,
  loadGAStoreFromIndexedDB,
  saveGAImageBlobToIndexedDB,
  getGAImageBlobFromIndexedDB,
} from './gaIndexedDB';
import ExcelJS from 'exceljs';

const LOCAL_STORAGE_KEY = 'ga_drawing_store_v1';

// 기본 샘플 선박 G/A 도면 (SVG Data URL)
function createSampleShipGADrawing(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2400 900" width="2400" height="900">
    <defs>
      <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
        <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#1e293b" stroke-width="0.7"/>
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="#0a0f1d"/>
    <rect width="100%" height="100%" fill="url(#grid)" />
    
    <!-- Title Block -->
    <rect x="1800" y="700" width="550" height="170" fill="#0f172a" stroke="#38bdf8" stroke-width="2"/>
    <text x="1820" y="740" fill="#38bdf8" font-family="sans-serif" font-size="22" font-weight="bold">GENERAL ARRANGEMENT PLAN</text>
    <text x="1820" y="775" fill="#94a3b8" font-family="sans-serif" font-size="16">PROJECT: 174,000 CBM LNG CARRIER</text>
    <text x="1820" y="805" fill="#94a3b8" font-family="sans-serif" font-size="14">DWG NO: GA-174K-001 | REV. 1</text>
    <text x="1820" y="835" fill="#cbd5e1" font-family="sans-serif" font-size="13">SCALE: 1:200 | YARD: NAVAL SHIPBUILDING CO.</text>
    <text x="1820" y="855" fill="#64748b" font-family="sans-serif" font-size="11">DATE: 2026.09.22 | STATUS: ESTIMATION REVIEW</text>

    <!-- Base Line & Center Line -->
    <line x1="150" y1="580" x2="2250" y2="580" stroke="#f43f5e" stroke-dasharray="8 4" stroke-width="1.5"/>
    <text x="80" y="585" fill="#f43f5e" font-family="monospace" font-size="14" font-weight="bold">B.L. (0.00m)</text>

    <!-- Hull Outlines (174K LNG Profile) -->
    <!-- Keel Line -->
    <path d="M 280,580 L 2100,580 L 2220,530 L 2230,480 L 2180,320 L 2050,320 L 320,320 L 240,420 L 240,540 Z" 
          fill="#131d33" stroke="#38bdf8" stroke-width="3"/>
    
    <!-- Upper Deck Line -->
    <line x1="320" y1="320" x2="2050" y2="320" stroke="#60a5fa" stroke-width="2.5"/>
    <text x="1100" y="310" fill="#93c5fd" font-family="sans-serif" font-size="14" font-weight="bold">UPPER DECK</text>

    <!-- A.P. (After Perpendicular) Line -->
    <line x1="350" y1="200" x2="350" y2="640" stroke="#fbbf24" stroke-dasharray="6 3" stroke-width="2"/>
    <text x="325" y="660" fill="#fbbf24" font-family="monospace" font-size="14" font-weight="bold">A.P. (Fr.0)</text>

    <!-- Midship Section Line -->
    <line x1="1200" y1="250" x2="1200" y2="640" stroke="#a78bfa" stroke-dasharray="6 3" stroke-width="1.5"/>
    <text x="1185" y="660" fill="#a78bfa" font-family="monospace" font-size="14" font-weight="bold">MIDSHIP (Fr.60)</text>

    <!-- F.P. (Forward Perpendicular) Line -->
    <line x1="2050" y1="200" x2="2050" y2="640" stroke="#34d399" stroke-dasharray="6 3" stroke-width="2"/>
    <text x="2025" y="660" fill="#34d399" font-family="monospace" font-size="14" font-weight="bold">F.P. (Fr.120)</text>

    <!-- Accommodation / Deckhouse -->
    <rect x="360" y="170" width="220" height="150" fill="#1e293b" stroke="#cbd5e1" stroke-width="2"/>
    <rect x="390" y="130" width="160" height="40" fill="#1e293b" stroke="#cbd5e1" stroke-width="1.5"/>
    <!-- Wheelhouse / Nav Bridge -->
    <rect x="420" y="90" width="120" height="40" fill="#334155" stroke="#38bdf8" stroke-width="2"/>
    <text x="435" y="115" fill="#38bdf8" font-family="sans-serif" font-size="13" font-weight="bold">NAV. BRIDGE</text>
    <text x="430" y="250" fill="#94a3b8" font-family="sans-serif" font-size="15" font-weight="bold">LIVING QUARTER</text>

    <!-- Funnel / Engine Casing -->
    <path d="M 380,140 L 430,140 L 410,260 L 370,260 Z" fill="#334155" stroke="#94a3b8" stroke-width="1.5"/>
    <text x="375" y="200" fill="#f1f5f9" font-family="sans-serif" font-size="12">FUNNEL</text>

    <!-- Cargo Tanks (LNG Membrane Tanks) -->
    <!-- No.4 Cargo Tank -->
    <rect x="710" y="270" width="280" height="270" rx="8" fill="#1e293b" fill-opacity="0.8" stroke="#38bdf8" stroke-width="2"/>
    <text x="780" y="410" fill="#e2e8f0" font-family="sans-serif" font-size="18" font-weight="bold">NO.4 TANK</text>
    <text x="770" y="435" fill="#94a3b8" font-family="sans-serif" font-size="13">VOL: 42,500 m³</text>

    <!-- No.3 Cargo Tank -->
    <rect x="1050" y="270" width="280" height="270" rx="8" fill="#1e293b" fill-opacity="0.8" stroke="#38bdf8" stroke-width="2"/>
    <text x="1120" y="410" fill="#e2e8f0" font-family="sans-serif" font-size="18" font-weight="bold">NO.3 TANK</text>
    <text x="1110" y="435" fill="#94a3b8" font-family="sans-serif" font-size="13">VOL: 44,200 m³</text>

    <!-- No.2 Cargo Tank -->
    <rect x="1390" y="270" width="280" height="270" rx="8" fill="#1e293b" fill-opacity="0.8" stroke="#38bdf8" stroke-width="2"/>
    <text x="1460" y="410" fill="#e2e8f0" font-family="sans-serif" font-size="18" font-weight="bold">NO.2 TANK</text>
    <text x="1450" y="435" fill="#94a3b8" font-family="sans-serif" font-size="13">VOL: 44,200 m³</text>

    <!-- No.1 Cargo Tank -->
    <path d="M 1730,270 L 1980,270 L 1950,540 L 1730,540 Z" fill="#1e293b" fill-opacity="0.8" stroke="#38bdf8" stroke-width="2"/>
    <text x="1800" y="410" fill="#e2e8f0" font-family="sans-serif" font-size="18" font-weight="bold">NO.1 TANK</text>
    <text x="1790" y="435" fill="#94a3b8" font-family="sans-serif" font-size="13">VOL: 43,100 m³</text>

    <!-- Engine Room -->
    <rect x="350" y="380" width="330" height="180" fill="#0f172a" stroke="#cbd5e1" stroke-dasharray="4 2" stroke-width="1.5"/>
    <text x="440" y="470" fill="#f8fafc" font-family="sans-serif" font-size="16" font-weight="bold">ENGINE ROOM</text>
    <text x="450" y="495" fill="#94a3b8" font-family="sans-serif" font-size="13">ME-GA DUAL FUEL</text>

    <!-- Propeller & Rudder -->
    <polygon points="180,510 230,540 230,480" fill="#fbbf24"/>
    <rect x="235" y="460" width="20" height="90" fill="#94a3b8"/>
    <text x="160" y="560" fill="#fbbf24" font-family="sans-serif" font-size="12">PROPELLER</text>

    <!-- Forecastle & Bulbous Bow -->
    <circle cx="2160" cy="540" r="35" fill="none" stroke="#60a5fa" stroke-width="2.5"/>
    <text x="2120" y="600" fill="#60a5fa" font-family="sans-serif" font-size="13">BULBOUS BOW</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function getDefaultGAStore(): GADataStore {
  const sampleUrl = createSampleShipGADrawing();
  return {
    version: 1,
    activeSheetId: 'sheet-1',
    activeLayoutId: 'all',
    layouts: DEFAULT_GA_LAYOUTS,
    sheets: [
      {
        id: 'sheet-1',
        title: '도면-1',
        imageUrl: sampleUrl,
        fileName: 'GA_174K_Profile_UpperDeck.svg',
        width: 2400,
        height: 900,
        uploadedAt: new Date().toISOString(),
        uploadedBy: {
          id: 'admin',
          name: '설계담당자',
          department: '선체기본설계팀',
        },
        calibration: {
          isCalibrated: true,
          pt1: {
            imgX: 350,
            imgY: 580,
            worldX: 0,
            worldY: 0,
            label: 'A.P. (Fr.0)',
          },
          pt2: {
            imgX: 2050,
            imgY: 580,
            worldX: 285000,
            worldY: 0,
            label: 'F.P. (Fr.120)',
          },
        },
      },
    ],
    annotations: [
      {
        id: 'sample-note-1',
        sheetId: 'sheet-1',
        type: 'note',
        layoutId: 'layout-hull',
        category: '선체',
        worldCoord: {
          x: 120000,
          y: -22000,
        },
        style: {
          strokeColor: '#38bdf8',
          strokeWidth: 2,
        },
        noteData: {
          title: 'No.3 카고탱크 돔 개구부 간섭 검토',
          content: 'No.3 탱크 액화질소 배관 및 돔(Dome) 관통 부위가 매니폴드 크레인 선회 반경과 간섭될 우려가 있어 위치 재검토 필요.',
          status: 'OPEN',
          priority: 'HIGH',
          author: {
            id: 'user-01',
            name: '김선체',
            department: '선체기본설계팀',
          },
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      },
      {
        id: 'sample-shape-cloud',
        sheetId: 'sheet-1',
        type: 'cloud',
        layoutId: 'layout-outfitting',
        category: '선장',
        worldCoord: {
          x: 100000,
          y: -40000,
          width: 50000,
          height: 35000,
        },
        style: {
          strokeColor: '#f43f5e',
          strokeWidth: 3,
          fillColor: '#f43f5e',
          opacity: 0.15,
        },
        textLabel: 'Rev.1 수정 구역 (크레인 작업 반경)',
      },
      {
        id: 'sample-note-2',
        sheetId: 'sheet-1',
        type: 'note',
        layoutId: 'layout-machinery',
        category: '기관',
        worldCoord: {
          x: 25000,
          y: -15000,
        },
        style: {
          strokeColor: '#10b981',
          strokeWidth: 2,
        },
        noteData: {
          title: '기관실 ME-GA 보조기기 배치 확인',
          content: '가스 공급 시스템(FGSS) 구역 방벽 추가 설치 완료. 선급(Class) 승인 규격 만족함.',
          status: 'RESOLVED',
          priority: 'MEDIUM',
          author: {
            id: 'user-02',
            name: '이기관',
            department: '기관설계팀',
          },
          createdAt: new Date(Date.now() - 86400000).toISOString(),
          updatedAt: new Date().toISOString(),
        },
      },
    ],
  };
}

// 프로젝트별 격리 키 생성 헬퍼
function normalizeProjectKey(dbPath?: string): string {
  if (!dbPath || !dbPath.trim()) return 'default';
  return dbPath.trim().replace(/\\/g, '/').toLowerCase().replace(/[^a-z0-9_-]/g, '_');
}

// 브라우저 세션 동안 유효한 즉시 렌더링 Blob URL 및 Store 메모리 캐시 (탭 전환 시 0ms 복원 및 데이터 유실 원천 차단)
const sessionBlobCache = new Map<string, string>();
const sessionVersionCache = new Map<string, string>();
const sessionStoreCache = new Map<string, GADataStore>();

const SAMPLE_ANNOTATION_IDS = new Set(['sample-note-1', 'sample-shape-cloud', 'sample-note-2']);

function getSessionCacheKey(sheetId: string, dbPath?: string): string {
  return `${normalizeProjectKey(dbPath)}::${sheetId}`;
}

export function getSheetVersionSignature(sheet: {
  filePath?: string;
  fileName?: string;
  uploadedAt?: string;
  fileSize?: number;
}): string {
  return `${sheet.filePath || ''}::${sheet.fileName || ''}::${sheet.uploadedAt || ''}::${sheet.fileSize || 0}`;
}

export function setSessionDrawingBlobUrl(
  sheetId: string,
  url: string,
  dbPath?: string,
  versionSignature?: string
): void {
  if (!url) return;
  const key = getSessionCacheKey(sheetId, dbPath);
  sessionBlobCache.set(key, url);
  sessionBlobCache.set(`default::${sheetId}`, url);
  if (versionSignature) {
    sessionVersionCache.set(key, versionSignature);
    sessionVersionCache.set(`default::${sheetId}`, versionSignature);
  }
}

export function getSessionDrawingBlobUrl(
  sheetId: string,
  dbPath?: string,
  expectedVersionSignature?: string
): string | undefined {
  const key = getSessionCacheKey(sheetId, dbPath);
  if (expectedVersionSignature) {
    const cachedSig = sessionVersionCache.get(key);
    if (cachedSig && cachedSig !== expectedVersionSignature) {
      sessionBlobCache.delete(key);
      sessionVersionCache.delete(key);
      return undefined;
    }
  }
  return sessionBlobCache.get(key) || sessionBlobCache.get(`default::${sheetId}`);
}

export function clearSessionDrawingBlobCache(dbPath?: string): void {
  if (!dbPath) {
    sessionBlobCache.clear();
    sessionVersionCache.clear();
    return;
  }
  const prefix = `${normalizeProjectKey(dbPath)}::`;
  for (const key of Array.from(sessionBlobCache.keys())) {
    if (key.startsWith(prefix)) {
      sessionBlobCache.delete(key);
      sessionVersionCache.delete(key);
    }
  }
}

/**
 * 시트가 기본 샘플 SVG가 아닌 사용자 업로드 도면인지 판별
 */
export function isSheetCustomUploaded(sheet: Partial<GASheet> | null | undefined): boolean {
  if (!sheet) return false;
  if (sheet.sharedDataUrl && String(sheet.sharedDataUrl).startsWith('data:')) return true;
  if (sheet.fileSize && Number(sheet.fileSize) > 50_000) return true;
  if (sheet.filePath && String(sheet.filePath).trim().length > 0) return true;
  if (sheet.fileName && String(sheet.fileName) !== 'GA_174K_Profile_UpperDeck.svg') return true;
  if (sheet.imageUrl && !String(sheet.imageUrl).startsWith('data:image/svg+xml')) return true;
  return false;
}

/**
 * 다중 사용자 공유 폴더(_ga.json) 및 웹 서버 간 도면 완벽 동기화를 위한 고화질 압축 Data URL 생성
 */
async function createSharedDrawingDataUrl(file: Blob, fileName?: string): Promise<string | undefined> {
  try {
    const lowerName = (fileName || '').toLowerCase();
    if (file.type === 'image/svg+xml' || lowerName.endsWith('.svg')) {
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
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
      const w = img.naturalWidth || img.width || 1600;
      const h = img.naturalHeight || img.height || 900;
      const scale = Math.min(1, maxDim / Math.max(w, h));
      const targetW = Math.max(1, Math.round(w * scale));
      const targetH = Math.max(1, Math.round(h * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return undefined;
      ctx.fillStyle = '#0a0f1d';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);
      return canvas.toDataURL('image/jpeg', 0.84);
    } finally {
      URL.revokeObjectURL(bitmapUrl);
    }
  } catch (e) {
    console.warn('[GA Storage] Shared data URL generation skipped:', e);
    return undefined;
  }
}

/**
 * 도면 이미지의 유효한 표시 URL 목록 (다단계 장애 극복 Fallback 리스트) 생성
 */
export function getDrawingImageUrlCandidates(
  sheet: {
    id: string;
    imageUrl?: string;
    sharedDataUrl?: string;
    filePath?: string;
    fileName?: string;
    uploadedAt?: string;
    fileSize?: number;
  },
  dbPath?: string
): string[] {
  const candidates: string[] = [];
  const sig = getSheetVersionSignature(sheet);
  const tauriEnv = isTauri();

  // 1. 현재 세션의 프로젝트 격리 고속 인메모리 Blob URL (동일 버전일 때 0ms 즉시 렌더링)
  const sessionUrl = getSessionDrawingBlobUrl(sheet.id, dbPath, sig);
  if (sessionUrl) {
    candidates.push(sessionUrl);
  }

  // 2. 다중 사용자 공유 데이터 URL (sharedDataUrl) — Tauri 데스크톱 환경에서 죽은 /api/drawings URL보다 우선!
  if (tauriEnv && sheet.sharedDataUrl && sheet.sharedDataUrl.startsWith('data:')) {
    if (!candidates.includes(sheet.sharedDataUrl)) {
      candidates.push(sheet.sharedDataUrl);
    }
  }

  // 3. data: URL (SVG/Base64 인라인) 또는 유효한 blob: URL
  if (sheet.imageUrl && (sheet.imageUrl.startsWith('data:') || sheet.imageUrl.startsWith('blob:'))) {
    if (!sheet.imageUrl.startsWith('blob:null') && !candidates.includes(sheet.imageUrl)) {
      candidates.push(sheet.imageUrl);
    }
  }

  // 4. Web 브라우저 환경 전용 정적 경로 (/api/drawings/xxx 우선)
  if (!tauriEnv) {
    const rawFileName = sheet.filePath
      ? sheet.filePath.split(/[/\\]/).pop()
      : sheet.imageUrl?.includes('/')
      ? sheet.imageUrl.split(/[/\\]/).pop()
      : sheet.fileName;
    if (rawFileName && rawFileName !== 'GA_174K_Profile_UpperDeck.svg') {
      const cleanFileName = decodeURIComponent(rawFileName);
      const apiDrawingsUrl = `/api/drawings/${cleanFileName}`;
      const dataDrawingsUrl = `/data/drawings/${cleanFileName}`;
      if (!candidates.includes(apiDrawingsUrl)) candidates.push(apiDrawingsUrl);
      if (!candidates.includes(dataDrawingsUrl)) candidates.push(dataDrawingsUrl);
    }
    if (sheet.imageUrl && !candidates.includes(sheet.imageUrl)) {
      candidates.push(sheet.imageUrl);
    }
  } else {
    // Tauri 환경에서는 /api/drawings/ 상대 경로는 로컬 웹서버가 없으므로 제외하고, asset:// 또는 http://만 허용
    if (
      sheet.imageUrl &&
      !sheet.imageUrl.startsWith('/api/') &&
      !sheet.imageUrl.startsWith('/data/') &&
      !candidates.includes(sheet.imageUrl)
    ) {
      candidates.push(sheet.imageUrl);
    }
  }

  // 5. 다중 사용자 공유 데이터 URL (sharedDataUrl) 보조 후보
  if (sheet.sharedDataUrl && sheet.sharedDataUrl.startsWith('data:') && !candidates.includes(sheet.sharedDataUrl)) {
    candidates.push(sheet.sharedDataUrl);
  }

  return candidates.filter(Boolean);
}

/**
 * 도면 이미지를 비동기로 복원 (Tauri 네이티브 공유폴더 직접 읽기 -> 서버 공유 파일 -> IndexedDB -> sharedDataUrl Fallback)
 */
export async function resolveDrawingImageUrl(
  sheet: {
    id: string;
    imageUrl?: string;
    sharedDataUrl?: string;
    filePath?: string;
    fileName?: string;
    uploadedAt?: string;
    fileSize?: number;
  },
  dbPath?: string
): Promise<string> {
  const sig = getSheetVersionSignature(sheet);

  // 1. 세션 캐시 확인 (프로젝트 격리 + 도면 버전 일치 확인)
  const sessionUrl = getSessionDrawingBlobUrl(sheet.id, dbPath, sig);
  if (sessionUrl) return sessionUrl;

  // 2. 기본 SVG 샘플 도면인 경우 바로 반환
  const isCustomUploadedSheet = isSheetCustomUploaded(sheet);
  if (!isCustomUploadedSheet && sheet.imageUrl && sheet.imageUrl.startsWith('data:')) {
    return sheet.imageUrl;
  }

  // 3. 실제 물리 디스크 파일명 정확하게 추출 (filePath -> imageUrl -> fileName 순)
  const diskNameFromPath = sheet.filePath ? sheet.filePath.split(/[/\\]/).pop() : '';
  const diskNameFromUrl =
    sheet.imageUrl &&
    sheet.imageUrl.includes('/') &&
    !sheet.imageUrl.startsWith('blob:') &&
    !sheet.imageUrl.startsWith('data:')
      ? sheet.imageUrl.split(/[/\\]/).pop()
      : '';
  const diskFileName = diskNameFromPath || diskNameFromUrl || sheet.fileName || '';

  // 4. Tauri 네이티브 환경: 타 사용자가 공유 폴더(drawings/)에 업로드한 최신 도면을 최우선으로 직접 읽어 복원
  if (isTauri()) {
    try {
      const tauriCore: any = await import('@tauri-apps/api/core');

      // 탐색 쿼리 우선순위: 실제 디스크 파일명(sheet-1_xxx.png) -> filePath -> imageUrl -> sheet ID -> fileName
      const queryCandidates = [
        diskFileName,
        sheet.filePath,
        sheet.imageUrl,
        sheet.id,
        sheet.fileName,
      ].filter(
        (q): q is string =>
          !!q &&
          typeof q === 'string' &&
          q.trim().length > 0 &&
          !q.startsWith('data:') &&
          !q.startsWith('blob:')
      );

      for (const query of queryCandidates) {
        // 4-A. 고속 Base64 Data URL IPC 명령 우선 시도 (대용량 JSON 정수 배열 직렬화 병목 제거)
        try {
          const dataUrl: any = await tauriCore.invoke('read_ga_image_data_url', {
            pathOrFilename: query,
            projectPath: dbPath || null,
          });
          if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
            const res = await fetch(dataUrl);
            const blob = await res.blob();
            const blobUrl = URL.createObjectURL(blob);
            setSessionDrawingBlobUrl(sheet.id, blobUrl, dbPath, sig);
            saveGAImageBlobToIndexedDB(sheet.id, blob, dbPath).catch(() => {});
            return blobUrl;
          }
        } catch {}

        // 4-B. 기존 바이트 배열 읽기 폴백
        let bytes: any = null;
        try {
          bytes = await tauriCore.invoke('read_ga_image_file', {
            pathOrFilename: query,
            projectPath: dbPath || null,
          });
        } catch {
          if (sheet.filePath && query === diskFileName) {
            try {
              bytes = await tauriCore.invoke('read_file_direct', { path: sheet.filePath });
            } catch {}
          }
        }

        if (bytes && bytes.length > 0) {
          const lowerName = (query || sheet.fileName || '').toLowerCase();
          const mimeType = lowerName.endsWith('.svg')
            ? 'image/svg+xml'
            : lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')
            ? 'image/jpeg'
            : 'image/png';
          const blob = new Blob([new Uint8Array(bytes)], { type: mimeType });
          const url = URL.createObjectURL(blob);
          setSessionDrawingBlobUrl(sheet.id, url, dbPath, sig);
          saveGAImageBlobToIndexedDB(sheet.id, blob, dbPath).catch(() => {});
          return url;
        }
      }

      // 보조 fallback: convertFileSrc (절대 경로 존재 시)
      if (sheet.filePath && typeof tauriCore.convertFileSrc === 'function') {
        try {
          const assetUrl = tauriCore.convertFileSrc(sheet.filePath);
          if (assetUrl && !assetUrl.startsWith('/api/')) {
            return assetUrl;
          }
        } catch {}
      }
    } catch (e) {
      console.warn('[GA Storage] Tauri native read recovery warning:', e);
    }
  }

  // 5. Web 환경: 서버에 업로드된 도면 파일(/api/drawings/...)이 존재하면 우선 확인
  if (!isTauri() && diskFileName && diskFileName !== 'GA_174K_Profile_UpperDeck.svg') {
    const serverDrawingUrl = `/api/drawings/${decodeURIComponent(diskFileName)}`;
    try {
      const headRes = await fetch(serverDrawingUrl, { method: 'HEAD', cache: 'no-store' });
      if (headRes.ok) {
        setSessionDrawingBlobUrl(sheet.id, serverDrawingUrl, dbPath, sig);
        return serverDrawingUrl;
      }
    } catch {}
  }

  // 6. 다중 사용자 공유 데이터 URL(sharedDataUrl)이 있으면 즉시 반환 (타 사용자 PC에서 100% 동일 도면 표시 보장)
  if (sheet.sharedDataUrl && sheet.sharedDataUrl.startsWith('data:')) {
    setSessionDrawingBlobUrl(sheet.id, sheet.sharedDataUrl, dbPath, sig);
    return sheet.sharedDataUrl;
  }

  // 7. IndexedDB Blob 확인 (로컬 오프라인 복원)
  try {
    const blob = await getGAImageBlobFromIndexedDB(sheet.id, dbPath);
    if (blob) {
      const url = URL.createObjectURL(blob);
      setSessionDrawingBlobUrl(sheet.id, url, dbPath, sig);
      return url;
    }
  } catch (e) {
    console.warn('[GA Storage] IndexedDB blob recovery warning:', e);
  }

  // 8. Web 환경 서버 정적 URL fallback
  if (!isTauri()) {
    const rawFileName = diskFileName || sheet.fileName;
    if (rawFileName && rawFileName !== 'GA_174K_Profile_UpperDeck.svg') {
      return `/api/drawings/${decodeURIComponent(rawFileName)}`;
    }
  }

  return sheet.imageUrl || sheet.sharedDataUrl || '';
}

/**
 * 10MB 이상의 고해상도 도면 이미지를 실제 디스크 경로 및 IndexedDB에 저장
 */
export async function uploadGAImage(
  sheetId: string,
  file: File,
  dbPath?: string
): Promise<{ imageUrl: string; filePath: string; fileName: string; fileSize: number; sharedDataUrl?: string }> {
  // 즉시 렌더링 가능한 메모리 Blob URL 생성 및 세션 캐시에 등록 (0ms 지연, 100% 렌더링 보장)
  const localBlobUrl = URL.createObjectURL(file);
  setSessionDrawingBlobUrl(sheetId, localBlobUrl, dbPath);

  // 다중 사용자 공유용 압축 Data URL 생성 (타 사용자 PC에서 경로 차이/네트워크 지연 시에도 100% 동일 도면 렌더링)
  const sharedDataUrl = await createSharedDrawingDataUrl(file, file.name);

  // 1. IndexedDB에 원본 바이너리(Blob) 항상 안전 백업 (오프라인 / 새로고침 대비 - 프로젝트 격리)
  try {
    await saveGAImageBlobToIndexedDB(sheetId, file, dbPath);
  } catch (err) {
    console.warn('[GA Storage] IndexedDB image backup warning:', err);
  }

  // 2. Tauri 데스크톱 환경 (네이티브 Rust 커맨드 호출 -> 공유 폴더 drawings/ 또는 data/drawings/ 파일 기록)
  if (isTauri()) {
    try {
      const tauriCore: any = await import('@tauri-apps/api/core');
      let savedResult: any = null;

      // 1MB 이상 대용량 파일(20MB+)은 청크 분할 전송으로 Tauri IPC 메모리 한도 초과 및 OOM 완벽 방지
      const CHUNK_SIZE = 1024 * 1024; // 1MB chunks
      if (file.size > CHUNK_SIZE) {
        try {
          const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
          for (let i = 0; i < totalChunks; i++) {
            const start = i * CHUNK_SIZE;
            const end = Math.min(file.size, start + CHUNK_SIZE);
            const slice = file.slice(start, end);
            const chunkB64 = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result as string);
              reader.onerror = reject;
              reader.readAsDataURL(slice);
            });
            savedResult = await tauriCore.invoke('save_ga_image_chunk', {
              sheetId,
              fileName: file.name,
              chunkIndex: i,
              totalChunks,
              chunkBase64: chunkB64,
              projectPath: dbPath || null,
            });
          }
        } catch (chunkErr) {
          console.warn('[GA Storage] Chunked save warning, falling back to direct save:', chunkErr);
        }
      }

      if (!savedResult || typeof savedResult !== 'string' || (!savedResult.includes('/') && !savedResult.includes('\\'))) {
        try {
          const arrayBuffer = await file.arrayBuffer();
          const uint8Array = new Uint8Array(arrayBuffer);
          const contentsPayload = Array.from(uint8Array);
          savedResult = await tauriCore.invoke('save_ga_image_file', {
            sheetId,
            fileName: file.name,
            contents: contentsPayload,
            projectPath: dbPath || null,
          });
        } catch (binaryErr) {
          console.warn('[GA Storage] Binary save failed, trying base64 fallback:', binaryErr);
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });
          savedResult = await tauriCore.invoke('save_ga_image_base64', {
            sheetId,
            fileName: file.name,
            base64Data: base64,
            projectPath: dbPath || null,
          });
        }
      }

      const actualPath =
        typeof savedResult === 'string'
          ? savedResult
          : savedResult?.filePath || `data/drawings/${sheetId}_${file.name}`;

      return {
        imageUrl: localBlobUrl,
        filePath: actualPath,
        fileName: file.name,
        fileSize: file.size,
        sharedDataUrl,
      };
    } catch (err) {
      console.warn('[GA Storage] Tauri image save failed, falling back to Web API:', err);
    }
  }

  // 3. Web / Express 서버 환경 (경로: data/drawings/xxx)
  try {
    const pathQuery = dbPath ? `&path=${encodeURIComponent(dbPath)}` : '';
    const url = `/api/ga/upload-image?sheetId=${encodeURIComponent(sheetId)}&fileName=${encodeURIComponent(file.name)}${pathQuery}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
      },
      body: file,
    });

    if (response.ok) {
      const result = await response.json();
      if (result && result.success) {
        return {
          imageUrl: result.imageUrl || `/api/drawings/${result.fileName || file.name}`,
          filePath: result.filePath, // e.g. data/drawings/sheet-1_20260922123456.png (서버 물리 경로)
          fileName: result.fileName || file.name,
          fileSize: result.fileSize || file.size,
          sharedDataUrl,
        };
      }
    }
  } catch (err) {
    console.warn('[GA Storage] Server image upload failed, falling back to local object URL:', err);
  }

  // 4. 단독 브라우저/오프라인 환경 Fallback
  return {
    imageUrl: localBlobUrl,
    filePath: `data/drawings/${sheetId}_${file.name}`,
    fileName: file.name,
    fileSize: file.size,
    sharedDataUrl,
  };
}

/**
 * 스토어에 기본 샘플 SVG가 아닌 실제 사용자 데이터(업로드 도면 또는 사용자 작성 마크업/노트)가 있는지 판별
 * 주의: 기본 샘플(getDefaultGAStore)에는 3개의 샘플 주석(sample-note-1, sample-shape-cloud, sample-note-2)이 있으므로
 * 단순히 annotations.length > 2로 검사하면 기본 샘플이 실제 데이터로 오판되어 실제 업로드 도면을 덮어쓰는 버그가 발생함!
 */
export function isRealGAStore(store: GADataStore | null | undefined): boolean {
  if (!store || !Array.isArray(store.sheets) || store.sheets.length === 0) return false;
  if (store.updatedAt && String(store.updatedAt).trim().length > 0) return true;
  if ((store.version || 0) > 1) return true;
  if (store.sheets.length > 1) return true;
  if (store.sheets.some((s) => isSheetCustomUploaded(s))) return true;
  if (
    store.sheets.some(
      (s) =>
        (s.title && s.title !== '도면-1' && s.title !== '도면-2') ||
        (s.lineEnhancement &&
          (s.lineEnhancement.enabled ||
            s.lineEnhancement.darkness > 0 ||
            s.lineEnhancement.thickness > 0 ||
            (s.lineEnhancement.sharpness || 0) > 0))
    )
  ) {
    return true;
  }
  if (Array.isArray(store.annotations)) {
    if (store.annotations.length !== 3) return true;
    const hasCustomAnno = store.annotations.some((a) => a && a.id && !SAMPLE_ANNOTATION_IDS.has(a.id));
    if (hasCustomAnno) return true;
  }
  return false;
}

function getStoreTimestampMs(store: GADataStore | null | undefined): number {
  if (!store || !store.updatedAt) return 0;
  const t = new Date(store.updatedAt).getTime();
  return Number.isFinite(t) ? t : 0;
}

/**
 * 다중 소스(세션 캐시, 로컬 스토리지, IndexedDB, 공유 폴더, 서버 파일)의 GADataStore를 최신 편집 우선으로 병합
 * - 사용자가 편집한 최신 스토어(updatedAt / version 최우선)의 시트 순서, 시트 이름, 삭제 상태, 주석 편집/삭제 상태를 100% 보존
 * - 동일 시트 ID에서 최신 스토어가 샘플 이미지이고 이전 후보에 실제 업로드된 도면 이미지가 있을 때만 이미지 경로를 보강
 */
export function mergeGAStoresNonDestructive(candidates: GADataStore[]): GADataStore | null {
  const valid = candidates.filter((c) => c && Array.isArray(c.sheets) && c.sheets.length > 0);
  if (valid.length === 0) return null;

  // 최신 편집 스토어를 최우선(sorted[0])으로 정렬: 실제 편집 여부 > updatedAt 타임스탬프 > version > 커스텀 도면 보유
  const sorted = [...valid].sort((a, b) => {
    const aReal = isRealGAStore(a) ? 1 : 0;
    const bReal = isRealGAStore(b) ? 1 : 0;
    if (aReal !== bReal) return bReal - aReal;

    const aTime = getStoreTimestampMs(a);
    const bTime = getStoreTimestampMs(b);
    if (aTime !== bTime && (aTime > 0 || bTime > 0)) {
      return bTime - aTime;
    }

    const aVer = a.version || 0;
    const bVer = b.version || 0;
    if (aVer !== bVer) return bVer - aVer;

    const aHasCustomImg = a.sheets.some((s) => isSheetCustomUploaded(s)) ? 1 : 0;
    const bHasCustomImg = b.sheets.some((s) => isSheetCustomUploaded(s)) ? 1 : 0;
    return bHasCustomImg - aHasCustomImg;
  });

  const base = JSON.parse(JSON.stringify(sorted[0])) as GADataStore;

  // 최신 스토어(base)의 시트 목록과 순서를 그대로 유지하되, 각 시트의 업로드 도면 이미지/sharedDataUrl만 하위 후보에서 무손실 보강
  base.sheets = base.sheets.map((baseSheet) => {
    let enriched = { ...baseSheet };
    for (const cand of sorted.slice(1)) {
      const cs = (cand.sheets || []).find((s) => s && s.id === enriched.id);
      if (!cs) continue;
      if (!isSheetCustomUploaded(enriched) && isSheetCustomUploaded(cs)) {
        enriched = {
          ...cs,
          title: enriched.title || cs.title,
          lineEnhancement: enriched.lineEnhancement || cs.lineEnhancement,
          calibration: enriched.calibration || cs.calibration,
        };
      } else {
        if (!enriched.sharedDataUrl && cs.sharedDataUrl) {
          enriched.sharedDataUrl = cs.sharedDataUrl;
        }
        if (!enriched.lineEnhancement && cs.lineEnhancement) {
          enriched.lineEnhancement = cs.lineEnhancement;
        }
      }
    }
    return enriched;
  });

  // 최신 스토어(base)의 주석(annotations) 목록을 그대로 신뢰 (삭제하거나 수정한 텍스트/노트가 구버전 후보에 의해 되살아나지 않도록 보장)
  if (!Array.isArray(base.annotations)) {
    base.annotations = [];
  }

  // 레이아웃 보강
  if (!base.layouts || base.layouts.length === 0) {
    const withLayouts = sorted.find((c) => c.layouts && c.layouts.length > 0);
    base.layouts = withLayouts?.layouts || DEFAULT_GA_LAYOUTS;
  }

  return base;
}

/**
 * 메인 서버(JSON) 내장용 경량 G/A 스토어 생성 (마크업/시트메타/레이아웃 100% 보존, 대용량 인라인 Base64만 파일경로 참조로 경량화)
 */
export function compactGAStoreForServerJson(store: GADataStore): GADataStore {
  return {
    ...store,
    annotations: Array.isArray(store.annotations) ? store.annotations : [],
    layouts: Array.isArray(store.layouts) ? store.layouts : DEFAULT_GA_LAYOUTS,
    sheets: (store.sheets || []).map((s) => {
      let safeUrl = s.imageUrl || '';
      if (safeUrl.startsWith('blob:')) {
        const fileName = (s.filePath ? s.filePath.split(/[/\\]/).pop() : s.fileName) || '';
        safeUrl = fileName && fileName !== 'GA_174K_Profile_UpperDeck.svg' ? `/api/drawings/${fileName}` : '';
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
 * 메인 서버(JSON) 또는 백업(JSON) 파일 로드 시 로컬 G/A 캐시를 서버/백업 시점 데이터로 동기화
 * 단, 현재 세션에서 사용자가 방금 편집한 더 최신 버전이 메모리에 존재하면 덮어쓰지 않고 병합함
 */
export function syncGAStoreFromServerJson(serverStore: GADataStore | null | undefined, dbPath?: string): void {
  if (!serverStore || !Array.isArray(serverStore.sheets) || serverStore.sheets.length === 0) return;
  const projectKey = normalizeProjectKey(dbPath);
  const existingMem = sessionStoreCache.get(projectKey) || sessionStoreCache.get('default');
  const merged = existingMem
    ? mergeGAStoresNonDestructive([existingMem, serverStore]) || serverStore
    : serverStore;

  sessionStoreCache.set(projectKey, merged);
  sessionStoreCache.set('default', merged);
  try {
    const scopedKey = `${LOCAL_STORAGE_KEY}_${projectKey}`;
    const compact = JSON.stringify(compactGAStoreForServerJson(merged));
    localStorage.setItem(scopedKey, compact);
    localStorage.setItem(LOCAL_STORAGE_KEY, compact);
  } catch {}
}

/**
 * G/A 데이터 로드 (현재 세션 최신 편집본 + 서버/공유폴더 + IndexedDB + LocalStorage 통합 최신 버전 채택)
 */
export async function loadGAStore(
  dbPath?: string,
  serverEmbeddedStore?: GADataStore | null
): Promise<GADataStore> {
  const projectKey = normalizeProjectKey(dbPath);
  const allCandidates: GADataStore[] = [];

  // 0. 현재 브라우저 세션의 인메모리 캐시 최우선 확인 (탭 이동 후 복귀 시 방금 수정한 내용 100% 즉시 보존)
  const memCached = sessionStoreCache.get(projectKey) || sessionStoreCache.get('default');
  if (memCached && Array.isArray(memCached.sheets) && memCached.sheets.length > 0) {
    allCandidates.push(memCached);
  }

  // 1. LocalStorage 동기 백업 확인
  try {
    const scopedKey = `${LOCAL_STORAGE_KEY}_${projectKey}`;
    const rawScoped = localStorage.getItem(scopedKey);
    if (rawScoped) {
      const parsed = JSON.parse(rawScoped);
      if (parsed && Array.isArray(parsed.sheets) && parsed.sheets.length > 0) {
        allCandidates.push(parsed);
      }
    }
    const rawDefault = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (rawDefault && rawDefault !== rawScoped) {
      const parsedDef = JSON.parse(rawDefault);
      if (parsedDef && Array.isArray(parsedDef.sheets) && parsedDef.sheets.length > 0) {
        allCandidates.push(parsedDef);
      }
    }
  } catch (e) {
    console.warn('LocalStorage parse error for GA:', e);
  }

  // 2. IndexedDB 확인
  try {
    const idbStore = await loadGAStoreFromIndexedDB(dbPath);
    if (idbStore && Array.isArray(idbStore.sheets) && idbStore.sheets.length > 0) {
      allCandidates.push(idbStore);
    }
  } catch (e) {
    console.warn('IndexedDB load failed:', e);
  }

  // 3. Tauri 환경인 경우 네이티브 공유 폴더 파일(_ga.json 및 data/ga_drawing.json) 수집
  if (isTauri()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const gaPath = dbPath ? `${dbPath.replace(/\.json$/i, '')}_ga.json` : 'data/ga_drawing.json';
      const res: any = await invoke('read_ga_data', { path: gaPath }).catch(() => null);
      if (res && res.data && Array.isArray(res.data.sheets) && res.data.sheets.length > 0) {
        allCandidates.push(res.data);
      }
      if (gaPath !== 'data/ga_drawing.json') {
        const fallbackRes: any = await invoke('read_ga_data', { path: 'data/ga_drawing.json' }).catch(() => null);
        if (fallbackRes && fallbackRes.data && Array.isArray(fallbackRes.data.sheets) && fallbackRes.data.sheets.length > 0) {
          allCandidates.push(fallbackRes.data);
        }
      }
    } catch (e) {
      console.warn('Failed to load GA data from Tauri backend, using local fallback:', e);
    }
  }

  // 4. Web/서버 환경: /api/ga/data?path=... 및 /api/ga/data 확인
  if (!isTauri()) {
    if (dbPath) {
      try {
        const pathParam = `?path=${encodeURIComponent(dbPath)}`;
        const res = await fetch(`/api/ga/data${pathParam}`, { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          if (json && json.data && Array.isArray(json.data.sheets) && json.data.sheets.length > 0) {
            allCandidates.push(json.data);
          }
        }
      } catch {}
    }

    try {
      const resRoot = await fetch('/api/ga/data', { cache: 'no-store' });
      if (resRoot.ok) {
        const jsonRoot = await resRoot.json();
        if (jsonRoot && jsonRoot.data && Array.isArray(jsonRoot.data.sheets) && jsonRoot.data.sheets.length > 0) {
          allCandidates.push(jsonRoot.data);
        }
      }
    } catch {}
  }

  // 5. 메인 서버(JSON) / 백업(JSON)에 내장된 gaStore 확인
  if (serverEmbeddedStore && Array.isArray(serverEmbeddedStore.sheets) && serverEmbeddedStore.sheets.length > 0) {
    allCandidates.push(serverEmbeddedStore);
  }

  // 6. 모든 후보 중 최신 updatedAt / version을 가진 스토어를 기준으로 무손실 병합
  let loadedStore = mergeGAStoresNonDestructive(allCandidates);

  if (!loadedStore) {
    loadedStore = getDefaultGAStore();
  }

  if (!loadedStore.layouts || loadedStore.layouts.length === 0) {
    loadedStore.layouts = DEFAULT_GA_LAYOUTS;
  }
  if (!loadedStore.activeLayoutId) {
    loadedStore.activeLayoutId = 'all';
  }

  // 7. 각 시트의 이미지 복원 및 유효화 (버전 일치 Session Blob -> 공유 폴더/서버 원본 -> sharedDataUrl -> IndexedDB)
  let needsSharedBackfill = false;
  for (const sheet of loadedStore.sheets) {
    const sig = getSheetVersionSignature(sheet);
    const sessionBlob = getSessionDrawingBlobUrl(sheet.id, dbPath, sig);
    if (sessionBlob) {
      sheet.imageUrl = sessionBlob;
      continue;
    }

    const resolved = await resolveDrawingImageUrl(sheet, dbPath);
    if (resolved) {
      sheet.imageUrl = resolved;
      setSessionDrawingBlobUrl(sheet.id, resolved, dbPath, sig);

      if (isSheetCustomUploaded(sheet) && !sheet.sharedDataUrl && !resolved.startsWith('data:image/svg')) {
        try {
          const resp = await fetch(resolved);
          if (resp.ok) {
            const blob = await resp.blob();
            const generatedShared = await createSharedDrawingDataUrl(blob, sheet.fileName);
            if (generatedShared) {
              sheet.sharedDataUrl = generatedShared;
              needsSharedBackfill = true;
            }
          }
        } catch {}
      }
    }
  }

  sessionStoreCache.set(projectKey, loadedStore);
  sessionStoreCache.set('default', loadedStore);

  if (needsSharedBackfill) {
    saveGAStore(loadedStore, dbPath, 0).catch(() => {});
  }

  return loadedStore;
}

/**
 * G/A 데이터 저장 (0ms 동기 메모리/LocalStorage 기록 + IndexedDB + Tauri invoke + Server API)
 */
export async function saveGAStore(
  store: GADataStore,
  dbPath?: string,
  expectedVersion: number = 0
): Promise<number> {
  const projectKey = normalizeProjectKey(dbPath);
  const prevCached = sessionStoreCache.get(projectKey) || sessionStoreCache.get('default');
  const nowIso = new Date().toISOString();

  // 0. 시트 보호: 실수로 기본 샘플 SVG 시트가 기존 커스텀 업로드 시트를 덮어쓰지 않도록 보호하되, 시트 순서/이름/보정값은 최신 상태 100% 유지
  const safeSheets: GASheet[] = (store.sheets || []).map((s) => {
    const prevSheet = prevCached?.sheets?.find((ps) => ps.id === s.id);
    const mergedSheet =
      prevSheet && isSheetCustomUploaded(prevSheet) && !isSheetCustomUploaded(s)
        ? {
            ...prevSheet,
            title: s.title || prevSheet.title,
            lineEnhancement: s.lineEnhancement || prevSheet.lineEnhancement,
            calibration: s.calibration || prevSheet.calibration,
          }
        : {
            ...s,
            sharedDataUrl: s.sharedDataUrl || prevSheet?.sharedDataUrl,
            lineEnhancement: s.lineEnhancement || prevSheet?.lineEnhancement,
          };

    const sig = getSheetVersionSignature(mergedSheet);
    if (mergedSheet.imageUrl && (mergedSheet.imageUrl.startsWith('blob:') || mergedSheet.imageUrl.startsWith('data:'))) {
      setSessionDrawingBlobUrl(mergedSheet.id, mergedSheet.imageUrl, dbPath, sig);
    }
    return mergedSheet;
  });

  const baseVer = Math.max(store.version || 1, prevCached?.version || 1);
  const nextLogicalVersion = baseVer < 1_000_000_000 ? baseVer + 1 : 2;

  const inMemoryStore: GADataStore = {
    ...store,
    version: nextLogicalVersion,
    updatedAt: nowIso,
    annotations: Array.isArray(store.annotations) ? store.annotations : [],
    sheets: safeSheets,
  };

  // 1. 0ms 동기 인메모리 캐시 즉시 갱신 (다른 탭으로 즉시 이동해도 절대 초기화되지 않도록 보장)
  sessionStoreCache.set(projectKey, inMemoryStore);
  sessionStoreCache.set('default', inMemoryStore);

  // 2. 서버 및 디스크 영구 저장용: 일회성 메모리 blob: URL 대신 영구 URL(/api/drawings/xxx) 및 sharedDataUrl 유지
  const persistableStore: GADataStore = {
    ...inMemoryStore,
    sheets: safeSheets.map((s) => {
      let persistentUrl = s.imageUrl;
      if (persistentUrl && persistentUrl.startsWith('blob:')) {
        const fileName = (s.filePath ? s.filePath.split(/[/\\]/).pop() : s.fileName) || '';
        if (fileName && fileName !== 'GA_174K_Profile_UpperDeck.svg') {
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

  // 3. 0ms 동기 LocalStorage 즉시 백업 (비동기 네트워크/IDB 완료 전 탭 전환/새로고침 시에도 100% 보존)
  try {
    const scopedKey = `${LOCAL_STORAGE_KEY}_${projectKey}`;
    const payloadStr = JSON.stringify(persistableStore);
    localStorage.setItem(scopedKey, payloadStr);
    localStorage.setItem(LOCAL_STORAGE_KEY, payloadStr);
  } catch {
    try {
      const scopedKey = `${LOCAL_STORAGE_KEY}_${projectKey}`;
      const lightStore: GADataStore = {
        ...persistableStore,
        sheets: persistableStore.sheets.map((s) => ({
          ...s,
          sharedDataUrl: undefined,
          previewUrl: undefined,
        })),
      };
      const lightStr = JSON.stringify(lightStore);
      localStorage.setItem(scopedKey, lightStr);
      localStorage.setItem(LOCAL_STORAGE_KEY, lightStr);
    } catch {}
  }

  // 4. 브라우저 IndexedDB 비동기 영구 저장 (프로젝트 격리)
  try {
    await saveGAStoreToIndexedDB(persistableStore, dbPath);
  } catch (e) {
    console.warn('[GA Storage] IndexedDB save warning:', e);
  }

  // 5. Web/Express 서버 파일 시스템(data/ga_drawing.json 및 프로젝트 _ga.json) 영구 저장 (웹 환경 전용)
  if (!isTauri()) {
    try {
      const pathParam = dbPath ? `?path=${encodeURIComponent(dbPath)}` : '';
      const res = await fetch(`/api/ga/data${pathParam}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: persistableStore, path: dbPath }),
      });
      if (!res.ok) {
        console.warn('[GA Storage] Server save responded with non-ok status:', res.status);
      }
    } catch (e) {
      console.warn('[GA Storage] Server save network warning (offline?):', e);
    }
  }

  // 6. Tauri 백엔드 환경 연동
  if (isTauri()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const gaPath = dbPath ? `${dbPath.replace(/\.json$/i, '')}_ga.json` : 'data/ga_drawing.json';
      const payloadStr = JSON.stringify(persistableStore);
      const newVersion: any = await invoke('save_ga_data', {
        path: gaPath,
        data: payloadStr,
        expectedVersion: expectedVersion >= 1_000_000_000 ? 0 : 0,
      });
      return Number(newVersion) || persistableStore.version;
    } catch (e) {
      console.error('Failed to save GA data via Tauri backend:', e);
      throw e;
    }
  }

  return persistableStore.version;
}

/**
 * 3x3 Unsharp Mask (라플라시안 고주파 엣지 샤프닝) 픽셀 버퍼 필터
 * 저해상도 PNG/JPG 도면의 흐릿한 문자 및 세선 경계를 선명하게 복원합니다.
 */
function applySharpenConvolutionToImageData(imgData: ImageData, strengthLevel: number = 1.5): void {
  const w = imgData.width;
  const h = imgData.height;
  const src = new Uint8ClampedArray(imgData.data);
  const dst = imgData.data;
  const alpha = Math.max(0.3, Math.min(2.8, strengthLevel * 0.65));

  for (let y = 1; y < h - 1; y++) {
    const rowOffset = y * w;
    const prevRow = (y - 1) * w;
    const nextRow = (y + 1) * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = (rowOffset + x) * 4;
      const top = (prevRow + x) * 4;
      const bottom = (nextRow + x) * 4;
      const left = (rowOffset + x - 1) * 4;
      const right = (rowOffset + x + 1) * 4;

      for (let c = 0; c < 3; c++) {
        const center = src[idx + c];
        const laplacian = 4 * center - src[top + c] - src[bottom + c] - src[left + c] - src[right + c];
        const val = center + alpha * laplacian;
        dst[idx + c] = val < 0 ? 0 : val > 255 ? 255 : Math.round(val);
      }
    }
  }
}

/**
 * 저해상도 도면(PNG/JPG) 2x 초해상도 업스케일링 & 샤프닝 리마스터
 * - 흐릿한 일반 도면 이미지의 해상도를 최대 2배(최대 4800px 안전 한도)로 확장하고
 * - 고주파 엣지 샤프닝(Unsharp Mask) + 미세 노이즈 클리닝을 적용하여 선과 글자의 가독성을 대폭 향상합니다.
 * - 기존에 찍어둔 좌표 보정(Calibration) 픽셀 기준점도 배율에 맞춰 자동 변환하여 마크업 위치를 100% 유지합니다.
 */
export async function upscaleAndSharpenGADrawingImage(
  sheet: GASheet,
  dbPath?: string,
  requestedMultiplier: number = 2
): Promise<GASheet> {
  const resolvedUrl = await resolveDrawingImageUrl(sheet, dbPath);
  if (!resolvedUrl) {
    throw new Error('도면 이미지를 불러올 수 없습니다.');
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    if (!resolvedUrl.startsWith('data:') && !resolvedUrl.startsWith('blob:')) {
      el.crossOrigin = 'anonymous';
    }
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('도면 이미지 디코딩에 실패했습니다.'));
    el.src = resolvedUrl;
  });

  const origW = img.naturalWidth || sheet.width || 1600;
  const origH = img.naturalHeight || sheet.height || 900;
  const maxSafeDim = 4800;
  const maxCurrent = Math.max(origW, origH);

  // 이미 4800px 이상이면 1.0배(동일 해상도 초고선명 샤프닝 리마스터), 그 미만이면 최대 2배까지 업스케일
  const effectiveScale =
    maxCurrent >= maxSafeDim
      ? 1
      : Math.min(requestedMultiplier, maxSafeDim / Math.max(1, maxCurrent));

  const targetW = Math.max(1, Math.round(origW * effectiveScale));
  const targetH = Math.max(1, Math.round(origH * effectiveScale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D 컨텍스트를 생성할 수 없습니다.');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetW, targetH);

  // 엣지 샤프닝(Unsharp Mask) 및 배경 노이즈 정제 패스 수행
  try {
    const imgData = ctx.getImageData(0, 0, targetW, targetH);
    applySharpenConvolutionToImageData(imgData, 1.8);

    // 흰색 배경 주변의 미세한 JPEG 압축 회색 노이즈(휘도 242 이상)를 깨끗한 순백색(255)으로 정제하고 어두운 선의 대비를 보강
    const data = imgData.data;
    for (let p = 0; p < data.length; p += 4) {
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (lum >= 244) {
        data[p] = 255;
        data[p + 1] = 255;
        data[p + 2] = 255;
      } else if (lum < 200) {
        // 선과 텍스트 픽셀의 선명도 강화
        const boost = 0.82;
        data[p] = Math.max(0, Math.round(r * boost));
        data[p + 1] = Math.max(0, Math.round(g * boost));
        data[p + 2] = Math.max(0, Math.round(b * boost));
      }
    }
    ctx.putImageData(imgData, 0, 0);
  } catch (err) {
    console.warn('[GA SuperRes] Pixel convolution skipped:', err);
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('고해상도 PNG 변환에 실패했습니다.'));
    }, 'image/png');
  });

  const baseName = (sheet.fileName || 'drawing.png').replace(/\.(png|jpg|jpeg|svg|webp)$/i, '');
  const newFileName = `${baseName}_HD_${targetW}x${targetH}.png`;
  const upscaledFile = new File([blob], newFileName, { type: 'image/png' });

  const saveRes = await uploadGAImage(sheet.id, upscaledFile, dbPath);

  // 기존 시트 대비 픽셀 좌표 비율 계산 (기존 마크업/노트/치수선 절대좌표 100% 보존)
  const ratioX = targetW / Math.max(1, sheet.width || origW);
  const ratioY = targetH / Math.max(1, sheet.height || origH);
  const prevCal = sheet.calibration;

  const updatedCalibration = prevCal
    ? {
        ...prevCal,
        scaleX: prevCal.scaleX ? prevCal.scaleX * ratioX : undefined,
        scaleY: prevCal.scaleY ? prevCal.scaleY * ratioY : undefined,
        pt1: {
          ...prevCal.pt1,
          imgX: Math.round(prevCal.pt1.imgX * ratioX),
          imgY: Math.round(prevCal.pt1.imgY * ratioY),
        },
        pt2: {
          ...prevCal.pt2,
          imgX: Math.round(prevCal.pt2.imgX * ratioX),
          imgY: Math.round(prevCal.pt2.imgY * ratioY),
        },
        pt3: prevCal.pt3
          ? {
              ...prevCal.pt3,
              imgX: Math.round(prevCal.pt3.imgX * ratioX),
              imgY: Math.round(prevCal.pt3.imgY * ratioY),
            }
          : undefined,
        pt4: prevCal.pt4
          ? {
              ...prevCal.pt4,
              imgX: Math.round(prevCal.pt4.imgX * ratioX),
              imgY: Math.round(prevCal.pt4.imgY * ratioY),
            }
          : undefined,
      }
    : sheet.calibration;

  return {
    ...sheet,
    imageUrl: saveRes.imageUrl,
    filePath: saveRes.filePath,
    fileName: saveRes.fileName,
    fileSize: saveRes.fileSize,
    sharedDataUrl: saveRes.sharedDataUrl || sheet.sharedDataUrl,
    width: targetW,
    height: targetH,
    uploadedAt: new Date().toISOString(),
    calibration: updatedCalibration,
    lineEnhancement: {
      ...(sheet.lineEnhancement || {
        enabled: true,
        darkness: 45,
        thickness: 0,
        sharpness: 1,
        lineColor: '#000000',
        bgMode: 'white',
      }),
      enabled: true,
      sharpness: Math.max(1, sheet.lineEnhancement?.sharpness || 1),
    },
  };
}

/**
 * 브라우저 파일 다운로드 헬퍼
 */
function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.style.display = 'none';
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 300);
}

/**
 * 환경설정의 추출 경로(excelExportPath) 조회 헬퍼
 */
function getConfiguredExportDir(): string {
  try {
    const savedConfig = localStorage.getItem('app_config');
    if (savedConfig) {
      const parsed = JSON.parse(savedConfig);
      if (parsed.excelExportPath && typeof parsed.excelExportPath === 'string' && parsed.excelExportPath.trim() !== '') {
        return parsed.excelExportPath.trim();
      }
    }
  } catch (err) {
    console.warn('[GA Export] Failed to read app_config excelExportPath:', err);
  }
  return '';
}

/**
 * 시트 도면 및 주석(Markup)을 오프스크린 캔버스에 고해상도로 렌더링
 */
async function renderGASheetWithMarkupToCanvas(
  sheet: GASheet,
  annotations: GAAnnotation[],
  dbPath?: string
): Promise<HTMLCanvasElement> {
  const resolvedUrl = await resolveDrawingImageUrl(sheet, dbPath);

  return new Promise((resolve, reject) => {
    const img = new Image();
    // data: URL 또는 blob: URL인 경우 crossOrigin 설정 시 오류가 날 수 있으므로 생략
    if (!resolvedUrl.startsWith('data:') && !resolvedUrl.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }

    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = sheet.width || img.naturalWidth || 2400;
        canvas.height = sheet.height || img.naturalHeight || 900;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context not available'));
          return;
        }

        // 1. 원본 도면 이미지 그리기
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        // 1-2. 도면 검은선 진하기/선명도/해상도 샤프닝 보정(lineEnhancement) 설정이 활성화된 경우 픽셀 보정 적용
        const enh = sheet.lineEnhancement;
        if (
          enh &&
          enh.enabled &&
          (enh.darkness > 0 ||
            enh.thickness > 0 ||
            (enh.sharpness || 0) > 0 ||
            (enh.lineColor && enh.lineColor !== '#000000'))
        ) {
          try {
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            if ((enh.sharpness || 0) > 0) {
              applySharpenConvolutionToImageData(imgData, enh.sharpness || 1);
            }
            const data = imgData.data;
            const dNorm = Math.max(0, Math.min(1, (enh.darkness || 0) / 100));
            const gammaExp = 1 + dNorm * 4.2;
            const amp = 1 + dNorm * 0.12;
            const off = -dNorm * 0.05;

            const hex = (enh.lineColor || '#000000').replace('#', '');
            const rL = hex.length === 6 ? parseInt(hex.slice(0, 2), 16) : 0;
            const gL = hex.length === 6 ? parseInt(hex.slice(2, 4), 16) : 0;
            const bL = hex.length === 6 ? parseInt(hex.slice(4, 6), 16) : 0;

            // 256-entry LUT for ultra-fast pixel remap
            const lutR = new Uint8ClampedArray(256);
            const lutG = new Uint8ClampedArray(256);
            const lutB = new Uint8ClampedArray(256);
            for (let i = 0; i < 256; i++) {
              const norm = i / 255;
              const y = Math.max(0, Math.min(1, amp * Math.pow(norm, gammaExp) + off));
              lutR[i] = Math.round(rL + y * (255 - rL));
              lutG[i] = Math.round(gL + y * (255 - gL));
              lutB[i] = Math.round(bL + y * (255 - bL));
            }

            for (let p = 0; p < data.length; p += 4) {
              const lum = Math.round(0.2126 * data[p] + 0.7152 * data[p + 1] + 0.0722 * data[p + 2]);
              data[p] = lutR[lum];
              data[p + 1] = lutG[lum];
              data[p + 2] = lutB[lum];
            }
            ctx.putImageData(imgData, 0, 0);
          } catch (filterErr) {
            console.warn('[GA Export] Line enhancement pixel pass skipped:', filterErr);
          }
        }

        // 2. 해당 시트에 속한 주석 및 도형 그리기
        const sheetAnnos = annotations.filter((a) => a.sheetId === sheet.id);

        sheetAnnos.forEach((anno) => {
          const { x, y } = worldToImage(
            anno.worldCoord.x,
            anno.worldCoord.y,
            sheet.calibration,
            canvas.width,
            canvas.height
          );
          const w = worldSizeToImage(
            anno.worldCoord.width || 0,
            sheet.calibration,
            canvas.width
          );
          const h = worldSizeToImage(
            anno.worldCoord.height || 0,
            sheet.calibration,
            canvas.width
          );

          ctx.save();
          ctx.strokeStyle = anno.style.strokeColor || '#38bdf8';
          ctx.lineWidth = (anno.style.strokeWidth || 2) * 1.5;
          if (anno.style.fillColor && anno.style.opacity) {
            ctx.fillStyle = anno.style.fillColor;
            ctx.globalAlpha = anno.style.opacity;
          }

          switch (anno.type) {
            case 'rect':
              ctx.beginPath();
              ctx.rect(x, y, w, h);
              if (anno.style.fillColor) ctx.fill();
              ctx.globalAlpha = 1;
              ctx.stroke();
              break;

            case 'circle':
              ctx.beginPath();
              ctx.ellipse(x + w / 2, y + h / 2, Math.abs(w / 2), Math.abs(h / 2), 0, 0, Math.PI * 2);
              if (anno.style.fillColor) ctx.fill();
              ctx.globalAlpha = 1;
              ctx.stroke();
              break;

            case 'arrow': {
              let startX = x;
              let startY = y;
              let endX = x + w;
              let endY = y + h;

              // points 벡터가 존재하면 정확한 시작점/끝점 사용 (360도 회전 반영)
              if (anno.worldCoord.points && anno.worldCoord.points.length >= 2) {
                const pt1 = worldToImage(
                  anno.worldCoord.points[0].x,
                  anno.worldCoord.points[0].y,
                  sheet.calibration,
                  canvas.width,
                  canvas.height
                );
                const pt2 = worldToImage(
                  anno.worldCoord.points[1].x,
                  anno.worldCoord.points[1].y,
                  sheet.calibration,
                  canvas.width,
                  canvas.height
                );
                startX = pt1.x;
                startY = pt1.y;
                endX = pt2.x;
                endY = pt2.y;
              }

              ctx.beginPath();
              ctx.moveTo(startX, startY);
              ctx.lineTo(endX, endY);
              ctx.stroke();

              // 화살표 머리 (선 각도에 맞추어 360도 정확히 회전)
              const angle = Math.atan2(endY - startY, endX - startX);
              const headLen = 18;
              ctx.beginPath();
              ctx.moveTo(endX, endY);
              ctx.lineTo(
                endX - headLen * Math.cos(angle - Math.PI / 6),
                endY - headLen * Math.sin(angle - Math.PI / 6)
              );
              ctx.lineTo(
                endX - headLen * Math.cos(angle + Math.PI / 6),
                endY - headLen * Math.sin(angle + Math.PI / 6)
              );
              ctx.closePath();
              ctx.fillStyle = anno.style.strokeColor || '#38bdf8';
              ctx.fill();
              break;
            }

            case 'cloud': {
              ctx.beginPath();
              const segmentsX = Math.max(3, Math.floor(Math.abs(w) / 40));
              const segmentsY = Math.max(2, Math.floor(Math.abs(h) / 40));
              const segW = w / segmentsX;
              const segH = h / segmentsY;

              for (let i = 0; i < segmentsX; i++) {
                ctx.arc(x + (i + 0.5) * segW, y, Math.abs(segW / 1.7), Math.PI, 0, false);
              }
              for (let i = 0; i < segmentsY; i++) {
                ctx.arc(x + w, y + (i + 0.5) * segH, Math.abs(segH / 1.7), -Math.PI / 2, Math.PI / 2, false);
              }
              for (let i = segmentsX - 1; i >= 0; i--) {
                ctx.arc(x + (i + 0.5) * segW, y + h, Math.abs(segW / 1.7), 0, Math.PI, false);
              }
              for (let i = segmentsY - 1; i >= 0; i--) {
                ctx.arc(x, y + (i + 0.5) * segH, Math.abs(segH / 1.7), Math.PI / 2, -Math.PI / 2, false);
              }
              ctx.closePath();
              if (anno.style.fillColor) ctx.fill();
              ctx.globalAlpha = 1;
              ctx.stroke();
              break;
            }

            case 'text':
              ctx.font = `bold ${anno.style.fontSize || 18}px sans-serif`;
              ctx.fillStyle = anno.style.strokeColor || '#ffffff';
              ctx.fillText(anno.textLabel || '', x, y);
              break;

            case 'note':
              // 스마트 노트 핀 마커 그리기
              ctx.globalAlpha = 1;
              ctx.fillStyle =
                anno.noteData?.status === 'RESOLVED'
                  ? '#10b981'
                  : anno.noteData?.status === 'IN_PROGRESS'
                  ? '#f59e0b'
                  : '#ef4444';
              ctx.beginPath();
              ctx.arc(x, y, 14, 0, Math.PI * 2);
              ctx.fill();
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = 2.5;
              ctx.stroke();

              // 핀 중앙 텍스트
              ctx.fillStyle = '#ffffff';
              ctx.font = 'bold 12px sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText('N', x, y);

              // 라벨 카드
              if (anno.noteData) {
                const labelText = `[${anno.noteData.author.name}] ${anno.noteData.title}`;
                ctx.font = 'bold 13px sans-serif';
                const textWidth = ctx.measureText(labelText).width;
                ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
                ctx.fillRect(x + 18, y - 14, textWidth + 16, 26);
                ctx.strokeStyle = '#38bdf8';
                ctx.lineWidth = 1;
                ctx.strokeRect(x + 18, y - 14, textWidth + 16, 26);
                ctx.fillStyle = '#f8fafc';
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                ctx.fillText(labelText, x + 26, y);
              }
              break;
          }

          if (anno.textLabel && anno.type !== 'text') {
            ctx.font = '12px sans-serif';
            ctx.fillStyle = '#f8fafc';
            ctx.fillText(anno.textLabel, x + 4, y - 6);
          }

          ctx.restore();
        });

        resolve(canvas);
      } catch (err) {
        reject(err);
      }
    };

    img.onerror = () => {
      reject(new Error('Failed to load drawing image for export.'));
    };

    img.src = resolvedUrl;
  });
}

/**
 * 고해상도 합성 이미지(PNG) 내보내기
 */
export async function exportHighResolutionGAImage(
  sheet: GASheet,
  annotations: GAAnnotation[],
  dbPath?: string
): Promise<void> {
  const canvas = await renderGASheetWithMarkupToCanvas(sheet, annotations, dbPath);
  const exportName = `${sheet.title.replace(/[^a-zA-Z0-9가-힣_-]/g, '_')}_Markup_${new Date().toISOString().slice(0, 10)}.png`;

  if (isTauri()) {
    try {
      const dataUrl = canvas.toDataURL('image/png', 1.0);
      const base64Data = dataUrl.replace(/^data:image\/png;base64,/, '');
      const binaryStr = atob(base64Data);
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }

      const defaultDir = getConfiguredExportDir();
      let defaultPath = exportName;
      if (defaultDir) {
        const cleanDir = defaultDir.replace(/[\\/]+$/, '');
        const sep = cleanDir.includes('\\') ? '\\' : '/';
        defaultPath = `${cleanDir}${sep}${exportName}`;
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
      console.warn('[GA Export] Tauri PNG save fallback to browser download:', err);
    }
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        downloadBlob(blob, exportName);
        resolve();
      } else {
        reject(new Error('Failed to create Blob from canvas'));
      }
    }, 'image/png');
  });
}

/**
 * 시트별 도면 및 검토 의견 목록을 실무용 엑셀(.xlsx) 파일로 서식화하여 내보내기
 * - 모든 시트(allSheets) 각각을 엑셀 시트로 생성하고 해당 시트의 첨부 도면을 상단에 삽입
 * - 환경설정의 추출 경로(excelExportPath)를 기본 저장 경로로 적용
 */
export async function exportGANotesToExcel(
  sheet: GASheet,
  annotations: GAAnnotation[],
  allSheets?: GASheet[],
  dbPath?: string
): Promise<void> {
  const sheetsToExport = allSheets && allSheets.length > 0 ? allSheets : [sheet];

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Naval CAD/GA Review System';
  workbook.lastModifiedBy = '설계자';
  workbook.created = new Date();
  workbook.modified = new Date();

  const usedSheetNames = new Set<string>();

  for (let sIdx = 0; sIdx < sheetsToExport.length; sIdx++) {
    const targetSheet = sheetsToExport[sIdx];
    const sheetNotes = annotations.filter((a) => a.sheetId === targetSheet.id && a.type === 'note');

    // 엑셀 시트 이름 생성 (최대 31자, 특수문자 제거 및 중복 방지)
    const rawTitle = (targetSheet.title || `도면-${sIdx + 1}`).replace(/[:\\/?*[\]]/g, '_').trim();
    let baseSheetName = `${String(sIdx + 1).padStart(2, '0')}.${rawTitle}`.slice(0, 31);
    if (!baseSheetName) baseSheetName = `도면_${sIdx + 1}`;
    let finalSheetName = baseSheetName;
    let dupCounter = 2;
    while (usedSheetNames.has(finalSheetName)) {
      const suffix = `_${dupCounter++}`;
      finalSheetName = `${baseSheetName.slice(0, 31 - suffix.length)}${suffix}`;
    }
    usedSheetNames.add(finalSheetName);

    const worksheet = workbook.addWorksheet(finalSheetName, {
      properties: { defaultRowHeight: 22 },
      views: [{ showGridLines: true }],
    });

    // 열 너비 먼저 지정
    worksheet.columns = [
      { width: 8 },  // A: No
      { width: 14 }, // B: 진행상태
      { width: 14 }, // C: 우선순위
      { width: 32 }, // D: 검토 제목
      { width: 50 }, // E: 상세 검토내용
      { width: 14 }, // F: 작성자
      { width: 18 }, // G: 소속 부서
      { width: 22 }, // H: 작성일시
      { width: 22 }, // I: 최종 수정일시
    ];

    // 1. 타이틀 행
    worksheet.mergeCells('A1:I1');
    const titleCell = worksheet.getCell('A1');
    titleCell.value = `호선일반배치 (G/A) 도면 및 검토 의견서 - ${targetSheet.title || `도면-${sIdx + 1}`}`;
    titleCell.font = { name: '맑은 고딕', size: 16, bold: true, color: { argb: 'FF1E293B' } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
    worksheet.getRow(1).height = 34;

    // 2. 메타 정보 행
    worksheet.mergeCells('A2:I2');
    const metaCell = worksheet.getCell('A2');
    metaCell.value = `도면 파일명: ${targetSheet.fileName || 'GA_Drawing'} | 추출 일시: ${new Date().toLocaleString('ko-KR')} | 검토 건수: 총 ${sheetNotes.length}건`;
    metaCell.font = { name: '맑은 고딕', size: 11, italic: true, color: { argb: 'FF64748B' } };
    metaCell.alignment = { vertical: 'middle', horizontal: 'left' };
    worksheet.getRow(2).height = 22;

    // 3. 빈 여백 행
    worksheet.getRow(3).height = 10;

    // 4. 해당 시트의 첨부 도면 이미지 렌더링 및 엑셀 시트 내 삽입
    let tableHeaderRowNum = 4;
    try {
      const renderedCanvas = await renderGASheetWithMarkupToCanvas(targetSheet, annotations, dbPath);
      // 엑셀 파일 용량 및 렌더링 최적화를 위해 가로 최대 2000px로 리사이즈한 PNG DataURL 생성
      const maxExportWidth = 2000;
      let exportCanvas = renderedCanvas;
      if (renderedCanvas.width > maxExportWidth) {
        const scale = maxExportWidth / renderedCanvas.width;
        const scaledCanvas = document.createElement('canvas');
        scaledCanvas.width = maxExportWidth;
        scaledCanvas.height = Math.max(1, Math.round(renderedCanvas.height * scale));
        const sCtx = scaledCanvas.getContext('2d');
        if (sCtx) {
          sCtx.imageSmoothingEnabled = true;
          sCtx.imageSmoothingQuality = 'high';
          sCtx.drawImage(renderedCanvas, 0, 0, scaledCanvas.width, scaledCanvas.height);
          exportCanvas = scaledCanvas;
        }
      }

      const pngDataUrl = exportCanvas.toDataURL('image/png', 0.92);
      const imgAspect = exportCanvas.height / Math.max(1, exportCanvas.width);
      const displayWidthPx = 1120;
      const displayHeightPx = Math.max(300, Math.min(620, Math.round(displayWidthPx * imgAspect)));

      // 도면이 들어갈 행 범위 확보 (Row 4 ~ Row 25: 총 22개 행)
      const drawingRowStart = 4;
      const drawingRowCount = 22;
      const rowHeightPt = Math.max(16, Math.ceil((displayHeightPx * 0.75 + 16) / drawingRowCount));
      for (let r = drawingRowStart; r < drawingRowStart + drawingRowCount; r++) {
        worksheet.getRow(r).height = rowHeightPt;
      }

      const imageId = workbook.addImage({
        base64: pngDataUrl,
        extension: 'png',
      });

      worksheet.addImage(imageId, {
        tl: { col: 0.1, row: drawingRowStart - 1 + 0.15 } as any,
        ext: { width: displayWidthPx, height: displayHeightPx },
        editAs: 'oneCell',
      });

      const spacerRowNum = drawingRowStart + drawingRowCount;
      worksheet.getRow(spacerRowNum).height = 12;
      tableHeaderRowNum = spacerRowNum + 1;
    } catch (imgErr) {
      console.warn(`[GA Excel Export] Failed to embed drawing for sheet "${targetSheet.title}":`, imgErr);
    }

    // 5. 검토 의견 테이블 헤더 행
    const headers = ['No.', '진행상태', '우선순위', '검토 제목', '상세 검토내용', '작성자', '소속 부서', '작성일시', '최종 수정일시'];
    const headerRow = worksheet.getRow(tableHeaderRowNum);
    headerRow.values = headers;
    headerRow.height = 28;

    headerRow.eachCell((cell) => {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF1E293B' }, // 다크 네이비
      };
      cell.font = { name: '맑은 고딕', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = {
        top: { style: 'medium', color: { argb: 'FF0F172A' } },
        bottom: { style: 'medium', color: { argb: 'FF0F172A' } },
        left: { style: 'thin', color: { argb: 'FF334155' } },
        right: { style: 'thin', color: { argb: 'FF334155' } },
      };
    });

    // 6. 검토 의견 데이터 행 추가
    sheetNotes.forEach((note, idx) => {
      const rowNum = tableHeaderRowNum + 1 + idx;
      const row = worksheet.getRow(rowNum);

      const statusKorean =
        note.noteData?.status === 'RESOLVED'
          ? '조치 완료'
          : note.noteData?.status === 'IN_PROGRESS'
          ? '검토 중'
          : '조치 필요';

      const priorityKorean =
        note.noteData?.priority === 'HIGH'
          ? '긴급(High)'
          : note.noteData?.priority === 'LOW'
          ? '낮음(Low)'
          : '보통(Med)';

      row.values = [
        idx + 1,
        statusKorean,
        priorityKorean,
        note.noteData?.title || '',
        note.noteData?.content || '',
        note.noteData?.author?.name || '',
        note.noteData?.author?.department || '',
        note.noteData?.createdAt ? new Date(note.noteData.createdAt).toLocaleString('ko-KR') : '',
        note.noteData?.updatedAt ? new Date(note.noteData.updatedAt).toLocaleString('ko-KR') : '',
      ];

      row.height = 24;

      row.eachCell((cell, colNumber) => {
        cell.font = { name: '맑은 고딕', size: 10 };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        };

        if (colNumber === 1 || colNumber === 2 || colNumber === 3 || colNumber === 6 || colNumber === 7 || colNumber === 8 || colNumber === 9) {
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
        } else {
          cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
        }

        // 상태별 조건부 배경색 강조
        if (colNumber === 2) {
          if (note.noteData?.status === 'RESOLVED') {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } };
            cell.font = { name: '맑은 고딕', size: 10, bold: true, color: { argb: 'FF065F46' } };
          } else if (note.noteData?.status === 'IN_PROGRESS') {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
            cell.font = { name: '맑은 고딕', size: 10, bold: true, color: { argb: 'FF92400E' } };
          } else {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
            cell.font = { name: '맑은 고딕', size: 10, bold: true, color: { argb: 'FF991B1B' } };
          }
        }
      });
    });
  }

  // 7. 버퍼 생성 및 저장 (Tauri 환경에서는 환경설정의 추출 경로 적용)
  const buffer = await workbook.xlsx.writeBuffer();
  const exportFileName = `GA_도면및검토의견서_${sheet.title.replace(/[^a-zA-Z0-9가-힣_-]/g, '_')}_${new Date().toISOString().slice(0, 10)}.xlsx`;

  if (isTauri()) {
    try {
      const defaultDir = getConfiguredExportDir();
      let defaultPath = exportFileName;
      if (defaultDir) {
        const cleanDir = defaultDir.replace(/[\\/]+$/, '');
        const sep = cleanDir.includes('\\') ? '\\' : '/';
        defaultPath = `${cleanDir}${sep}${exportFileName}`;
      }

      const { save } = await import('@tauri-apps/plugin-dialog');
      const { invoke } = await import('@tauri-apps/api/core');
      const filePath = await save({
        filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }],
        defaultPath,
      });
      if (filePath) {
        await invoke('save_binary_file', {
          path: filePath,
          contents: Array.from(new Uint8Array(buffer as ArrayBuffer)),
        });
      }
      return;
    } catch (err) {
      console.warn('[GA Excel Export] Tauri save fallback to browser download:', err);
    }
  }

  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  downloadBlob(blob, exportFileName);
}
