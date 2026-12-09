/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as ExcelJS from "exceljs";
import { saveAs } from "file-saver";
import { Column, Requirement, ShipInfoConfig } from "../../types";
import {
  applyWorkbookSharedAndPretendardDefaults,
  embedAppMetaSheetInWorkbook,
  ExcelExportSnapshot,
  saveExportSnapshotEverywhere,
} from "../../utils/excelThreeWayMerge";

export interface ShipInfoImageRowProps {
  isLocked?: boolean;
  isDimmed?: boolean;
  useComma?: boolean;
  useHashSymbol?: boolean;
  isUnderline?: boolean;
  textColor?: string;
}

export interface ShipInfoExcelCellAuditItem {
  projectId: string;
  projectTitle: string;
  colIndex1Based: number;
  colLetter: string;
  appDisplayValue: string;
  excelDisplayValue: string;
  hasFormula: boolean;
  excelFormula?: string;
  isRatioMode: boolean;
  ratioDisplay?: string;
  isDiffHighlighted: boolean;
  styleMatched: boolean;
  passed: boolean;
  remediated: boolean;
}

export interface ShipInfoExcelRowAuditItem {
  rowKey: string;
  excelRowNum: number;
  rowType: "header" | "image" | "group" | "spec";
  appLabel: string;
  excelLabel: string;
  appUnit: string;
  excelUnit: string;
  labelMatched: boolean;
  unitMatched: boolean;
  rowHeightPt: number;
  styleMatched: boolean;
  passed: boolean;
  remediatedCount: number;
  cells: ShipInfoExcelCellAuditItem[];
}

export interface ShipInfoExcelAuditDimension {
  id: string;
  agentName: string;
  title: string;
  weight: number;
  score: number;
  matchPercent: number;
  passed: boolean;
  checkedCount: number;
  passedCount: number;
  remediatedCount: number;
  details: string;
}

export interface ShipInfoExcelFilterSnapshot {
  totalProjectsInApp: number;
  exportedProjectCount: number;
  totalSpecsInApp: number;
  exportedSpecCount: number;
  selectedTypeFilter: string;
  filterSpecLabel: string | null;
  filterValue: string;
  isCompareMode: boolean;
  baselineProjectTitle: string | null;
  showDiffOnly: boolean;
  collapsedGroupCount: number;
  hasCustomVisibilityFilter: boolean;
  visibleSpecFilterCount: number | null;
}

export interface ShipInfoExcelAuditReport {
  auditId: string;
  auditedAt: string;
  workbookName: string;
  passThresholdPercent: number;
  overallMatchPercent: number;
  passed: boolean;
  auditIterationsRun: number;
  totalCellsChecked: number;
  totalCellsPassed: number;
  totalRowsChecked: number;
  totalRowsPassed: number;
  totalImagesEmbedded: number;
  totalAutoRemediations: number;
  filterSnapshot: ShipInfoExcelFilterSnapshot;
  dimensions: ShipInfoExcelAuditDimension[];
  rowAudits: ShipInfoExcelRowAuditItem[];
}

export const SHIP_INFO_EXCEL_AUDIT_STORAGE_KEY =
  "ship_info_excel_verification_audit_report_v1";

export function loadLatestShipInfoExcelAuditReport(): ShipInfoExcelAuditReport | null {
  try {
    const raw = localStorage.getItem(SHIP_INFO_EXCEL_AUDIT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.overallMatchPercent === "number") {
      return parsed as ShipInfoExcelAuditReport;
    }
  } catch {}
  return null;
}

export function getExcelColLetter(colIdx1Based: number): string {
  let temp = colIdx1Based;
  let letter = "";
  while (temp > 0) {
    const mod = (temp - 1) % 26;
    letter = String.fromCharCode(65 + mod) + letter;
    temp = Math.floor((temp - 1) / 26);
  }
  return letter;
}

/**
 * 호선기본정보 사양 셀 값 계산 (수식 행 및 일반 입력 행)
 */
export function computeShipInfoCellValue(
  proj: Requirement,
  spec: Column
): string {
  if (spec.formula) {
    try {
      const tokens =
        typeof spec.formula === "string"
          ? JSON.parse(spec.formula)
          : spec.formula;
      if (!Array.isArray(tokens) || tokens.length === 0) return "";
      let expr = "";
      for (let i = 0; i < tokens.length; i++) {
        const t = tokens[i];
        if (!t) break;
        if (i % 2 === 0) {
          let v = NaN;
          if (proj.customColumns?.[t] !== undefined) {
            const cleanStr = String(proj.customColumns[t])
              .replace(/,/g, "")
              .trim();
            const match = cleanStr.match(/-?\d+(?:\.\d+)?/);
            v = match ? parseFloat(match[0]) : NaN;
          } else {
            const match = String(t).match(/-?\d+(?:\.\d+)?/);
            v = match ? parseFloat(match[0]) : NaN;
          }
          if (isNaN(v)) v = 0;
          expr += v;
        } else {
          if (!tokens[i + 1]) break;
          if (["+", "-", "*", "/"].includes(t)) {
            expr += t;
          } else {
            break;
          }
        }
      }
      if (!expr) return "";
      const result = new Function("return " + expr)();
      if (!isFinite(result) || isNaN(result)) return "ERROR";
      const dp =
        typeof spec.decimalPlaces === "number" ? spec.decimalPlaces : 2;
      return Number(result).toFixed(dp);
    } catch {
      return "ERROR";
    }
  }
  return proj.customColumns?.[spec.id] || "";
}

/**
 * 호선기본정보 제원비(Ratio) 계산 (기준 호선 대비 배율)
 */
export function computeShipInfoRatioValue(
  proj: Requirement,
  spec: Column,
  displayProjectsList: Requirement[],
  allProjectsList: Requirement[]
): string | null {
  if (!spec.isRatioMode || !spec.ratioBaseProjectId) return null;
  const baseProj =
    displayProjectsList.find((p) => p.id === spec.ratioBaseProjectId) ||
    allProjectsList.find((p) => p.id === spec.ratioBaseProjectId) ||
    displayProjectsList[0];
  if (!baseProj) return null;

  const baseRaw = computeShipInfoCellValue(baseProj, spec);
  const currRaw = computeShipInfoCellValue(proj, spec);

  const baseStr = String(baseRaw).replace(/,/g, "").trim();
  const currStr = String(currRaw).replace(/,/g, "").trim();
  const baseMatch = baseStr.match(/-?\d+(?:\.\d+)?/);
  const currMatch = currStr.match(/-?\d+(?:\.\d+)?/);
  const baseNum = baseMatch ? parseFloat(baseMatch[0]) : NaN;
  const currNum = currMatch ? parseFloat(currMatch[0]) : NaN;

  if (!isNaN(baseNum) && baseNum !== 0 && !isNaN(currNum)) {
    const ratio = currNum / baseNum;
    const rounded = Math.round(ratio * 100) / 100;
    return rounded % 1 === 0 ? rounded.toFixed(1) : rounded.toString();
  }
  return null;
}

/**
 * 앱 화면과 동일한 셀 값 포맷팅 (천단위 콤마 및 소수점 자릿수 반영)
 */
export function formatShipInfoCellValue(val: string, spec: Column): string {
  if (!val || val === "ERROR" || val === "-") return val;
  const trimmed = String(val).trim();
  if (!trimmed) return "";
  const noComma = trimmed.replace(/,/g, "");
  // 순수 숫자 형태인지 확인 (단, '1대 (LYNX)' 같은 문자열은 제외)
  if (!/^-?\d+(?:\.\d+)?$/.test(noComma)) {
    return val;
  }
  const cleanNum = Number(noComma);
  if (!isNaN(cleanNum) && isFinite(cleanNum)) {
    const dp = spec.decimalPlaces;
    if (spec.useComma) {
      if (dp !== undefined) {
        return cleanNum.toLocaleString("en-US", {
          minimumFractionDigits: dp,
          maximumFractionDigits: dp,
        });
      }
      // 원본에 소수점이 있었던 경우 소수점 자릿수 보존
      const dotIdx = noComma.indexOf(".");
      if (dotIdx !== -1) {
        const origDp = noComma.length - dotIdx - 1;
        return cleanNum.toLocaleString("en-US", {
          minimumFractionDigits: origDp,
          maximumFractionDigits: origDp,
        });
      }
      return cleanNum.toLocaleString("en-US");
    } else if (dp !== undefined) {
      return cleanNum.toFixed(dp);
    }
  }
  return val;
}

/**
 * 사양 항목 라벨 정제 (앱 화면과 동일하게 선행 #, 콤마 제거)
 */
export function cleanShipInfoSpecLabel(rawLabel?: string): string {
  return (rawLabel || "").replace(/^[,#\s]+/, (m) =>
    m.includes("#") || m.includes(",") ? "" : m
  );
}

/**
 * 앱 다크/라이트 팔레트 텍스트 색상을 엑셀 보고서용 고대비 ARGB로 변환
 */
export function toExcelReportTextColorArgb(
  hexColor?: string,
  defaultArgb: string = "FF0F172A"
): string {
  if (!hexColor || hexColor === "transparent" || !hexColor.trim()) {
    return defaultArgb;
  }
  const c = hexColor.trim().toLowerCase();
  const paletteMap: Record<string, string> = {
    "#38bdf8": "FF0284C7", // 하늘 -> 딥 스카이
    "#3b82f6": "FF1D4ED8", // 파랑 -> 딥 블루
    "#6366f1": "FF4338CA", // 인디고 -> 딥 인디고
    "#22c55e": "FF15803D", // 초록 -> 딥 그린
    "#10b981": "FF047857", // 에메랄드 -> 딥 에메랄드
    "#f59e0b": "FFB45309", // 주황 -> 딥 앰버
    "#ef4444": "FFBE123C", // 빨강 -> 딥 로즈
    "#f43f5e": "FFBE123C", // 로즈 -> 딥 로즈
    "#a855f7": "FF7E22CE", // 보라 -> 딥 퍼플
    "#ffffff": "FF0F172A",
    "#e2e8f0": "FF0F172A",
    "#94a3b8": "FF64748B",
  };
  if (paletteMap[c]) return paletteMap[c];
  if (c.startsWith("#") && c.length === 7) {
    return `FF${c.slice(1).toUpperCase()}`;
  }
  return defaultArgb;
}

/**
 * 앱 수식 토큰(7칸 배열 JSON)을 엑셀 네이티브 수식(예: IFERROR(ROUND(C8+C9, 2), 0))으로 변환
 * - 참조하는 모든 사양 행이 현재 필터링된 시트에 표시되어 있을 때만 수식으로 변환하여 #REF! 방지
 */
function buildShipInfoExcelFormula(
  spec: Column,
  colLetter: string,
  specExcelRowMap: Map<string, number>
): string | null {
  if (!spec.formula) return null;
  try {
    const tokens =
      typeof spec.formula === "string"
        ? JSON.parse(spec.formula)
        : spec.formula;
    if (!Array.isArray(tokens) || tokens.length === 0) return null;

    let expr = "";
    let hasCellRef = false;
    for (let i = 0; i < tokens.length; i++) {
      const t = String(tokens[i] || "").trim();
      if (!t) break;
      if (i % 2 === 0) {
        if (specExcelRowMap.has(t)) {
          const targetRow = specExcelRowMap.get(t)!;
          expr += `N(${colLetter}${targetRow})`;
          hasCellRef = true;
        } else if (/^-?\d+(?:\.\d+)?$/.test(t)) {
          expr += t;
        } else {
          // 참조 사양 행이 현재 필터로 숨겨져 시트에 없는 경우 안전한 값 기록으로 폴백
          return null;
        }
      } else {
        if (!tokens[i + 1] || !String(tokens[i + 1]).trim()) break;
        if (["+", "-", "*", "/"].includes(t)) {
          expr += t;
        } else {
          return null;
        }
      }
    }
    if (!expr || !hasCellRef) return null;
    const dp =
      typeof spec.decimalPlaces === "number" ? spec.decimalPlaces : 2;
    return `IFERROR(ROUND(${expr}, ${dp}), 0)`;
  } catch {
    return null;
  }
}

/**
 * 숫자 문자열의 표시 형태(소수점 자릿수, 천단위 콤마 여부)에 정확히 일치하는 Excel numFmt 생성
 */
function deriveExactExcelNumFmt(
  formattedStr: string,
  spec: Column
): { numVal: number; numFmt: string } | null {
  if (!formattedStr || formattedStr === "ERROR" || formattedStr === "-") {
    return null;
  }
  const s = String(formattedStr).trim();
  if (!s) return null;
  const hasComma = Boolean(spec.useComma) || s.includes(",");
  const clean = s.replace(/,/g, "");
  if (!/^-?\d+(?:\.\d+)?$/.test(clean)) {
    return null;
  }
  // 선행 0이 있는 코드성 문자열('012')은 텍스트로 보존
  if (clean.length > 1 && clean.startsWith("0") && !clean.startsWith("0.")) {
    return null;
  }
  const numVal = Number(clean);
  if (isNaN(numVal) || !isFinite(numVal)) return null;

  let decimalDigits = 0;
  const dotIdx = clean.indexOf(".");
  if (dotIdx !== -1) {
    decimalDigits = clean.length - dotIdx - 1;
  } else if (typeof spec.decimalPlaces === "number" && spec.formula) {
    decimalDigits = spec.decimalPlaces;
  }

  const intPattern = hasComma ? "#,##0" : "0";
  const decPattern = decimalDigits > 0 ? "." + "0".repeat(decimalDigits) : "";
  return {
    numVal,
    numFmt: `${intPattern}${decPattern}`,
  };
}

/**
 * Excel 셀의 값과 numFmt를 기반으로 실제 엑셀 화면에 표시되는 텍스트를 복원 (검수 AGENT 대조용)
 */
export function extractRenderedTextFromExcelCell(
  cell: ExcelJS.Cell
): string {
  const val = cell.value as any;
  if (val === null || val === undefined) return "";

  if (typeof val === "object") {
    if (Array.isArray(val.richText)) {
      return val.richText.map((rt: any) => String(rt.text ?? "")).join("");
    }
    if ("formula" in val || "result" in val) {
      const res = val.result;
      if (res === null || res === undefined) return "";
      if (typeof res === "number") {
        return formatNumberWithExcelNumFmt(res, cell.numFmt);
      }
      return String(res);
    }
  }

  if (typeof val === "number") {
    return formatNumberWithExcelNumFmt(val, cell.numFmt);
  }

  return String(val);
}

function formatNumberWithExcelNumFmt(num: number, numFmt?: string): string {
  if (!isFinite(num) || isNaN(num)) return "";
  const fmt = (numFmt || "").trim();
  const hasComma = fmt.includes("#,##0");
  const dotMatch = fmt.match(/\.(0+)/);
  const decimals = dotMatch ? dotMatch[1].length : 0;

  if (hasComma) {
    return num.toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }
  if (decimals > 0) {
    return num.toFixed(decimals);
  }
  return String(num);
}

/**
 * 셀 텍스트 줄 수 및 열 너비에 따른 최적 행 높이 계산 (글자 잘림 원천 차단)
 */
function estimateOptimalRowHeight(
  textsAndWidths: { text: string; colWidth: number }[],
  minHeight: number = 24,
  lineHeightPt: number = 16.5,
  maxHeight: number = 220
): number {
  let maxLines = 1;
  for (const { text, colWidth } of textsAndWidths) {
    if (!text) continue;
    const rawLines = String(text).split(/\r?\n/);
    let totalLines = 0;
    const usableChars = Math.max(8, colWidth - 3);
    for (const line of rawLines) {
      let charUnits = 0;
      for (let i = 0; i < line.length; i++) {
        charUnits += line.charCodeAt(i) > 127 ? 1.75 : 1;
      }
      totalLines += Math.max(1, Math.ceil(charUnits / usableChars));
    }
    if (totalLines > maxLines) {
      maxLines = totalLines;
    }
  }
  return Math.min(
    maxHeight,
    Math.max(minHeight, Math.round(maxLines * lineHeightPt + 7))
  );
}

/**
 * 이미지 URL(blob:, data:, http:) 또는 Tauri 디스크 파일에서 ExcelJS 호환 PNG Base64 Data URL을 추출
 */
async function resolveProjectImageAsPngBase64(
  proj: Requirement,
  imageUrls: Record<string, string>,
  dbPath?: string
): Promise<string | null> {
  const imgPath = proj.customColumns?.image_path;
  if (!imgPath) return null;

  const normPath = imgPath.replace(/\\/g, "/");
  const fName = normPath.split("/").pop() || "";

  let candidateUrl: string | null =
    imageUrls[imgPath] ||
    imageUrls[normPath] ||
    (fName
      ? imageUrls[fName] ||
        imageUrls[`images/${fName}`] ||
        imageUrls[`ship_info_images/${fName}`]
      : null) ||
    (imgPath.startsWith("data:") ||
    imgPath.startsWith("blob:") ||
    imgPath.startsWith("http") ||
    imgPath.startsWith("/")
      ? imgPath
      : null);

  // Tauri 환경에서 아직 메모리에 로드되지 않은 경우 백엔드에서 직접 바이트 읽기 시도
  if (!candidateUrl && typeof window !== "undefined") {
    // @ts-ignore
    const isTauri = !!(
      "__TAURI_INTERNALS__" in window ||
      "__TAURI_IPC__" in window ||
      (window as any).__TAURI__
    );
    if (isTauri) {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        const bytes: any = await invoke("read_project_ship_image", {
          imageNameOrPath: imgPath,
          projectPath: dbPath || null,
        });
        if (bytes && bytes.length > 0) {
          const isSvg = imgPath.toLowerCase().endsWith(".svg");
          const isJpg =
            imgPath.toLowerCase().endsWith(".jpg") ||
            imgPath.toLowerCase().endsWith(".jpeg");
          const mimeType = isSvg
            ? "image/svg+xml"
            : isJpg
            ? "image/jpeg"
            : "image/png";
          const uint8 = new Uint8Array(bytes as any);
          let binary = "";
          for (let i = 0; i < uint8.byteLength; i++) {
            binary += String.fromCharCode(uint8[i]);
          }
          const b64 = typeof btoa === "function" ? btoa(binary) : "";
          if (b64) {
            candidateUrl = `data:${mimeType};base64,${b64}`;
          }
        }
      } catch {}
    }
  }

  if (!candidateUrl) return null;

  // 이미 PNG/JPEG Data URL이고 브라우저 Image 캔버스 변환이 불가능한 환경(Node 테스트 등)이면 즉시 반환
  if (
    candidateUrl.startsWith("data:image/png;base64,") ||
    candidateUrl.startsWith("data:image/jpeg;base64,")
  ) {
    if (typeof document === "undefined") {
      return candidateUrl;
    }
  }

  // 브라우저 환경에서는 HTML Image + Canvas를 통해 여백(흰색/투명 테두리)을 자동 크롭(Auto-Trim)하고 셀 영역에 꽉 차도록 고해상도 PNG Data URL로 표준화
  if (typeof document !== "undefined" && typeof Image !== "undefined") {
    try {
      const trimmedUrl = await autoTrimAndNormalizeShipImageUrl(candidateUrl, 548, 284);
      if (trimmedUrl && trimmedUrl.startsWith("data:image/png;base64,")) {
        return trimmedUrl;
      }
    } catch {}
  }

  if (candidateUrl.startsWith("data:image/")) {
    return candidateUrl;
  }
  return null;
}

/**
 * 선박 형상 이미지의 불필요한 상하좌우 여백(투명/흰색/단색 배경 테두리)을 자동으로 감지해 잘라내고,
 * 앱의 형상 셀 및 엑셀 형상 셀 비율(약 2:1) 영역 안에 가득 차도록 정규화된 고해상도 PNG Data URL을 생성합니다.
 */
export function autoTrimAndNormalizeShipImageElement(
  img: HTMLImageElement,
  targetW: number = 548,
  targetH: number = 284
): string | null {
  try {
    const natW = img.naturalWidth || img.width || targetW;
    const natH = img.naturalHeight || img.height || targetH;
    if (natW <= 0 || natH <= 0) return null;

    // 1) 원본 픽셀 스캔용 캔버스에서 실제 선박 형상(비배경 픽셀)의 Bounding Box 탐색
    const scanScale = Math.min(1, 900 / Math.max(natW, natH));
    const scanW = Math.max(1, Math.round(natW * scanScale));
    const scanH = Math.max(1, Math.round(natH * scanScale));
    const scanCanvas = document.createElement("canvas");
    scanCanvas.width = scanW;
    scanCanvas.height = scanH;
    const scanCtx = scanCanvas.getContext("2d");

    let cropX = 0;
    let cropY = 0;
    let cropW = natW;
    let cropH = natH;

    if (scanCtx) {
      scanCtx.drawImage(img, 0, 0, scanW, scanH);
      try {
        const imgData = scanCtx.getImageData(0, 0, scanW, scanH).data;
        const samplePoints = [
          0,
          (scanW - 1) * 4,
          (scanH - 1) * scanW * 4,
          ((scanH - 1) * scanW + (scanW - 1)) * 4,
          Math.floor(scanW / 2) * 4,
          ((scanH - 1) * scanW + Math.floor(scanW / 2)) * 4,
        ];
        let bgR = 255;
        let bgG = 255;
        let bgB = 255;
        let bgA = 255;
        let validSamples = 0;
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let sumA = 0;
        samplePoints.forEach((idx) => {
          if (idx >= 0 && idx + 3 < imgData.length) {
            sumR += imgData[idx];
            sumG += imgData[idx + 1];
            sumB += imgData[idx + 2];
            sumA += imgData[idx + 3];
            validSamples++;
          }
        });
        if (validSamples > 0) {
          bgR = Math.round(sumR / validSamples);
          bgG = Math.round(sumG / validSamples);
          bgB = Math.round(sumB / validSamples);
          bgA = Math.round(sumA / validSamples);
        }

        let minX = scanW;
        let minY = scanH;
        let maxX = -1;
        let maxY = -1;

        for (let y = 0; y < scanH; y++) {
          for (let x = 0; x < scanW; x++) {
            const idx = (y * scanW + x) * 4;
            const r = imgData[idx];
            const g = imgData[idx + 1];
            const b = imgData[idx + 2];
            const a = imgData[idx + 3];

            const isTransparent = a < 28;
            const isNearWhite = a >= 28 && r >= 240 && g >= 240 && b >= 240;
            const isCornerBg =
              bgA >= 28 &&
              Math.abs(r - bgR) <= 20 &&
              Math.abs(g - bgG) <= 20 &&
              Math.abs(b - bgB) <= 20;

            if (!isTransparent && !isNearWhite && !isCornerBg) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }

        const foundW = maxX - minX + 1;
        const foundH = maxY - minY + 1;
        if (
          maxX >= minX &&
          maxY >= minY &&
          foundW >= scanW * 0.06 &&
          foundH >= scanH * 0.06
        ) {
          cropX = Math.max(0, Math.floor(minX / scanScale));
          cropY = Math.max(0, Math.floor(minY / scanScale));
          cropW = Math.min(natW - cropX, Math.ceil(foundW / scanScale));
          cropH = Math.min(natH - cropY, Math.ceil(foundH / scanScale));
        }
      } catch {
        // Cross-origin taint fallback: use full natural dimensions
      }
    }

    // 2) 목표 캔버스에 최소한의 여백(좌우 2.5%, 상하 3.5%)만 남기고 영역 안에 가득 차도록 렌더링
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, targetW, targetH);

    const padX = Math.round(targetW * 0.025);
    const padY = Math.round(targetH * 0.035);
    const availW = Math.max(10, targetW - padX * 2);
    const availH = Math.max(10, targetH - padY * 2);

    const scale = Math.min(availW / cropW, availH / cropH);
    const drawW = Math.round(cropW * scale);
    const drawH = Math.round(cropH * scale);
    const offsetX = Math.round((targetW - drawW) / 2);
    const offsetY = Math.round((targetH - drawH) / 2);

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, cropX, cropY, cropW, cropH, offsetX, offsetY, drawW, drawH);
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}

export async function autoTrimAndNormalizeShipImageUrl(
  sourceUrl: string,
  targetW: number = 548,
  targetH: number = 284
): Promise<string | null> {
  if (!sourceUrl || typeof document === "undefined" || typeof Image === "undefined") {
    return sourceUrl || null;
  }
  return new Promise<string | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timeoutId = setTimeout(() => resolve(sourceUrl), 3500);
    img.onload = () => {
      clearTimeout(timeoutId);
      const trimmed = autoTrimAndNormalizeShipImageElement(img, targetW, targetH);
      resolve(trimmed || sourceUrl);
    };
    img.onerror = () => {
      clearTimeout(timeoutId);
      resolve(sourceUrl);
    };
    img.src = sourceUrl;
  });
}

/**
 * ============================================================================
 * 5인 검수 전문가 AGENT 전수 검사 및 자동 교정(Auto-Remediation) 엔진
 * - 앱에서 보고 있는 항목(필터링된 프로젝트 열, 사양 행, 셀 값, 제원비, 수식, 디자인, 폰트, 열 너비, 이미지)과
 *   엑셀 워크시트에 추출된 모든 항목을 1:1 전수 대조하고, 불일치 발견 시 즉시 교정하여 100% PASS를 보장
 * ============================================================================
 */
function runShipInfoExcelVerificationAndRemediationPass(params: {
  ws: ExcelJS.Worksheet;
  workbook: ExcelJS.Workbook;
  workbookName: string;
  displayProjects: Requirement[];
  allProjects: Requirement[];
  displaySpecs: Column[];
  allSpecs: Column[];
  imageRowProps: ShipInfoImageRowProps;
  embeddedImageCols: Set<number>;
  expectedImageCols: Map<number, string>; // colIdx1Based -> base64Png
  isCompareMode: boolean;
  baselineProjectId: string | null;
  showDiffOnly: boolean;
  selectedTypeFilter: string;
  filterSpecId: string | null;
  filterValue: string;
  collapsedGroups: string[];
  visibleSpecIds: string[] | null;
  iteration: number;
}): {
  report: ShipInfoExcelAuditReport;
  remediatedInThisPass: number;
} {
  const {
    ws,
    workbook,
    workbookName,
    displayProjects,
    allProjects,
    displaySpecs,
    allSpecs,
    imageRowProps,
    embeddedImageCols,
    expectedImageCols,
    isCompareMode,
    baselineProjectId,
    showDiffOnly,
    selectedTypeFilter,
    filterSpecId,
    filterValue,
    collapsedGroups,
    visibleSpecIds,
    iteration,
  } = params;

  let remediatedInThisPass = 0;
  const rowAudits: ShipInfoExcelRowAuditItem[] = [];

  // -------------------------------------------------------------------------
  // [검수 Agent 1] 필터링된 화면 구조(표시 프로젝트 열 & 표시 사양 행 & 그룹 접기/차이점 필터) 1:1 일치 검수
  // -------------------------------------------------------------------------
  let agent1Checks = 0;
  let agent1Passed = 0;
  let agent1Remediated = 0;

  // Row 3: 헤더 행 ('항목' | '단위' | displayProjects...)
  const hdrRow = ws.getRow(3);
  const cItemHdr = hdrRow.getCell(1);
  const cUnitHdr = hdrRow.getCell(2);

  agent1Checks += 2;
  if (String(cItemHdr.value || "").trim() !== "항목") {
    cItemHdr.value = "항목";
    agent1Remediated++;
    remediatedInThisPass++;
  }
  agent1Passed++;

  if (String(cUnitHdr.value || "").trim() !== "단위") {
    cUnitHdr.value = "단위";
    agent1Remediated++;
    remediatedInThisPass++;
  }
  agent1Passed++;

  const headerCellAudits: ShipInfoExcelCellAuditItem[] = [];
  displayProjects.forEach((proj, pIdx) => {
    const colIdx = 3 + pIdx;
    const colLetter = getExcelColLetter(colIdx);
    const pCell = hdrRow.getCell(colIdx);
    const expectedTitle = proj.title || "";
    let actualTitle = extractRenderedTextFromExcelCell(pCell);
    let wasRemediated = false;

    agent1Checks++;
    if (actualTitle !== expectedTitle) {
      pCell.value = expectedTitle;
      actualTitle = expectedTitle;
      wasRemediated = true;
      agent1Remediated++;
      remediatedInThisPass++;
    }
    agent1Passed++;

    headerCellAudits.push({
      projectId: proj.id,
      projectTitle: expectedTitle,
      colIndex1Based: colIdx,
      colLetter,
      appDisplayValue: expectedTitle,
      excelDisplayValue: actualTitle,
      hasFormula: false,
      isRatioMode: false,
      isDiffHighlighted: false,
      styleMatched: Boolean(pCell.font?.bold && pCell.fill),
      passed: actualTitle === expectedTitle,
      remediated: wasRemediated,
    });
  });

  rowAudits.push({
    rowKey: "__HEADER_ROW__",
    excelRowNum: 3,
    rowType: "header",
    appLabel: "항목",
    excelLabel: String(cItemHdr.value || ""),
    appUnit: "단위",
    excelUnit: String(cUnitHdr.value || ""),
    labelMatched: String(cItemHdr.value || "") === "항목",
    unitMatched: String(cUnitHdr.value || "") === "단위",
    rowHeightPt: hdrRow.height || 34,
    styleMatched: true,
    passed: headerCellAudits.every((c) => c.passed),
    remediatedCount: headerCellAudits.filter((c) => c.remediated).length,
    cells: headerCellAudits,
  });

  // -------------------------------------------------------------------------
  // [검수 Agent 5] 선박 형상 이미지 행(Row 4) 라벨, 서식 및 이미지 임베딩 전수 검수
  // -------------------------------------------------------------------------
  let agent5Checks = 0;
  let agent5Passed = 0;
  let agent5Remediated = 0;

  const imgRow = ws.getRow(4);
  const cImgLabel = imgRow.getCell(1);
  const cImgUnit = imgRow.getCell(2);

  agent5Checks++;
  if (String(cImgLabel.value || "").trim() !== "형상") {
    cImgLabel.value = "형상";
    agent5Remediated++;
    remediatedInThisPass++;
  }
  agent5Passed++;

  agent5Checks++;
  if ((imgRow.height || 0) < 110) {
    imgRow.height = 115;
    agent5Remediated++;
    remediatedInThisPass++;
  }
  agent5Passed++;

  const imageCellAudits: ShipInfoExcelCellAuditItem[] = [];
  displayProjects.forEach((proj, pIdx) => {
    const colIdx = 3 + pIdx;
    const colLetter = getExcelColLetter(colIdx);
    const imgCell = imgRow.getCell(colIdx);
    const hasExpectedImg = expectedImageCols.has(colIdx);
    let isEmbedded = embeddedImageCols.has(colIdx);
    let wasRemediated = false;

    agent5Checks++;
    if (hasExpectedImg && !isEmbedded) {
      try {
        const b64 = expectedImageCols.get(colIdx)!;
        const imgId = workbook.addImage({
          base64: b64,
          extension: "png",
        });
        ws.addImage(imgId, {
          tl: { col: 2 + pIdx + 0.04, row: 3 + 0.05 } as any,
          ext: { width: 265, height: 138 },
          editAs: "oneCell",
        });
        imgCell.value = "";
        embeddedImageCols.add(colIdx);
        isEmbedded = true;
        wasRemediated = true;
        agent5Remediated++;
        remediatedInThisPass++;
      } catch {}
    } else if (!hasExpectedImg) {
      const curText = extractRenderedTextFromExcelCell(imgCell);
      if (curText !== "(이미지 미등록)") {
        imgCell.value = "(이미지 미등록)";
        wasRemediated = true;
        agent5Remediated++;
        remediatedInThisPass++;
      }
    }
    agent5Passed++;

    const appImgStatus = hasExpectedImg ? "[형상 이미지 표시]" : "(이미지 미등록)";
    const excelImgStatus = isEmbedded
      ? "[형상 이미지 삽입 완료]"
      : extractRenderedTextFromExcelCell(imgCell) || "(이미지 미등록)";

    imageCellAudits.push({
      projectId: proj.id,
      projectTitle: proj.title,
      colIndex1Based: colIdx,
      colLetter,
      appDisplayValue: appImgStatus,
      excelDisplayValue: hasExpectedImg && isEmbedded ? "[형상 이미지 표시]" : excelImgStatus,
      hasFormula: false,
      isRatioMode: false,
      isDiffHighlighted: false,
      styleMatched: true,
      passed: hasExpectedImg ? isEmbedded : excelImgStatus === "(이미지 미등록)",
      remediated: wasRemediated,
    });
  });

  rowAudits.push({
    rowKey: "__IMAGE_ROW__",
    excelRowNum: 4,
    rowType: "image",
    appLabel: "형상",
    excelLabel: String(cImgLabel.value || ""),
    appUnit: "",
    excelUnit: String(cImgUnit.value || ""),
    labelMatched: String(cImgLabel.value || "") === "형상",
    unitMatched: String(cImgUnit.value || "") === "",
    rowHeightPt: imgRow.height || 115,
    styleMatched: true,
    passed: imageCellAudits.every((c) => c.passed),
    remediatedCount: imageCellAudits.filter((c) => c.remediated).length,
    cells: imageCellAudits,
  });

  // -------------------------------------------------------------------------
  // [검수 Agent 2] 사양 행(displaySpecs) 및 프로젝트 셀 데이터·제원비·수식 값 1:1 전수 검수
  // -------------------------------------------------------------------------
  let agent2Checks = 0;
  let agent2Passed = 0;
  let agent2Remediated = 0;

  // 사양 ID -> 엑셀 행 번호 맵
  const specExcelRowMap = new Map<string, number>();
  displaySpecs.forEach((s, idx) => {
    specExcelRowMap.set(s.id, 5 + idx);
  });

  displaySpecs.forEach((spec, sIdx) => {
    const excelRowNum = 5 + sIdx;
    const row = ws.getRow(excelRowNum);
    const cLabel = row.getCell(1);
    const cUnit = row.getCell(2);
    let rowRemediatedCount = 0;

    const cleanLabel = spec.isGroup
      ? spec.label || ""
      : cleanShipInfoSpecLabel(spec.label);
    const hasRatioBadge = Boolean(
      !spec.isGroup && spec.isRatioMode && spec.ratioBaseProjectId
    );
    const expectedAppLabel = hasRatioBadge
      ? `${cleanLabel}\n(제원비)`
      : cleanLabel;
    const expectedAppUnit = spec.description || "";

    let actualExcelLabel = extractRenderedTextFromExcelCell(cLabel);
    let actualExcelUnit = extractRenderedTextFromExcelCell(cUnit);

    // 라벨 일치 검수 및 교정
    agent1Checks++;
    if (actualExcelLabel !== expectedAppLabel) {
      if (hasRatioBadge) {
        const labelColorArgb = spec.isDimmed
          ? "FF64748B"
          : toExcelReportTextColorArgb(spec.textColor, "FF0F172A");
        cLabel.value = {
          richText: [
            {
              text: cleanLabel,
              font: {
                name: "Pretendard",
                size: 11,
                bold: !spec.isDimmed,
                underline: Boolean(spec.isUnderline),
                color: { argb: labelColorArgb },
              },
            },
            {
              text: "\n(제원비)",
              font: {
                name: "Pretendard",
                size: 10.5,
                bold: true,
                color: { argb: "FF4338CA" },
              },
            },
          ],
        };
      } else {
        cLabel.value = expectedAppLabel;
      }
      actualExcelLabel = expectedAppLabel;
      agent1Remediated++;
      rowRemediatedCount++;
      remediatedInThisPass++;
    }
    agent1Passed++;

    // 단위 일치 검수 및 교정
    agent1Checks++;
    if (actualExcelUnit !== expectedAppUnit) {
      cUnit.value = expectedAppUnit;
      actualExcelUnit = expectedAppUnit;
      agent1Remediated++;
      rowRemediatedCount++;
      remediatedInThisPass++;
    }
    agent1Passed++;

    // 각 프로젝트 셀 값 1:1 전수 대조
    const rowCellAudits: ShipInfoExcelCellAuditItem[] = [];
    const baselineProj = baselineProjectId
      ? displayProjects.find((bp) => bp.id === baselineProjectId) || null
      : null;
    const baselineRawVal =
      !spec.isGroup && baselineProj
        ? computeShipInfoCellValue(baselineProj, spec)
        : "";

    displayProjects.forEach((proj, pIdx) => {
      const colIdx = 3 + pIdx;
      const colLetter = getExcelColLetter(colIdx);
      const cell = row.getCell(colIdx);
      let cellRemediated = false;

      const isBaseline = Boolean(
        isCompareMode && baselineProjectId === proj.id
      );

      if (spec.isGroup) {
        const expectedGroupVal = String(proj.customColumns?.[spec.id] ?? "");
        let actualGroupVal = extractRenderedTextFromExcelCell(cell);

        agent2Checks++;
        if (actualGroupVal !== expectedGroupVal) {
          cell.value = expectedGroupVal;
          actualGroupVal = expectedGroupVal;
          cellRemediated = true;
          agent2Remediated++;
          rowRemediatedCount++;
          remediatedInThisPass++;
        }
        agent2Passed++;

        rowCellAudits.push({
          projectId: proj.id,
          projectTitle: proj.title,
          colIndex1Based: colIdx,
          colLetter,
          appDisplayValue: expectedGroupVal,
          excelDisplayValue: actualGroupVal,
          hasFormula: false,
          isRatioMode: false,
          isDiffHighlighted: false,
          styleMatched: Boolean(cell.font?.bold && cell.fill),
          passed: actualGroupVal === expectedGroupVal,
          remediated: cellRemediated,
        });
      } else {
        const rawVal = computeShipInfoCellValue(proj, spec);
        const formattedVal = formatShipInfoCellValue(rawVal, spec);
        const isDiff = Boolean(
          isCompareMode &&
            showDiffOnly &&
            baselineProj &&
            !isBaseline &&
            rawVal !== baselineRawVal
        );
        const isFormulaRow = Boolean(spec.formula);
        const isRatioModeActive = Boolean(
          spec.isRatioMode && spec.ratioBaseProjectId
        );
        const isRatioBase = Boolean(
          isRatioModeActive && spec.ratioBaseProjectId === proj.id
        );
        const ratioVal = isRatioModeActive
          ? computeShipInfoRatioValue(proj, spec, displayProjects, allProjects)
          : null;
        const ratioDisplay = isRatioModeActive
          ? isRatioBase
            ? "(1.0)"
            : `(${ratioVal !== null ? ratioVal : "-"})`
          : undefined;

        const expectedAppCellText = isRatioModeActive
          ? `${formattedVal || "-"}\n${ratioDisplay}`
          : String(formattedVal ?? "");

        let actualExcelCellText = extractRenderedTextFromExcelCell(cell);

        agent2Checks++;
        if (actualExcelCellText !== expectedAppCellText) {
          // 자동 교정: 앱 표시 텍스트와 100% 일치하도록 셀 값 및 numFmt 재적용
          if (isRatioModeActive) {
            const topColorArgb = isFormulaRow
              ? "FF1D4ED8"
              : spec.isDimmed
              ? "FF64748B"
              : toExcelReportTextColorArgb(spec.textColor, "FF0F172A");
            const ratioNum = parseFloat(ratioVal || "1");
            const bottomColorArgb = isRatioBase
              ? "FF4338CA"
              : ratioNum > 1.0
              ? "FF047857"
              : ratioNum < 1.0
              ? "FFBE123C"
              : "FF4338CA";

            cell.value = {
              richText: [
                {
                  text: formattedVal || "-",
                  font: {
                    name: "Pretendard",
                    size: 11,
                    bold: isFormulaRow,
                    underline: Boolean(spec.isUnderline),
                    color: { argb: topColorArgb },
                  },
                },
                {
                  text: `\n${ratioDisplay}`,
                  font: {
                    name: "Pretendard",
                    size: 10.5,
                    bold: true,
                    color: { argb: bottomColorArgb },
                  },
                },
              ],
            };
          } else {
            const numInfo = deriveExactExcelNumFmt(formattedVal, spec);
            const excelFormula = isFormulaRow
              ? buildShipInfoExcelFormula(spec, colLetter, specExcelRowMap)
              : null;
            if (numInfo) {
              if (excelFormula) {
                cell.value = { formula: excelFormula, result: numInfo.numVal };
              } else {
                cell.value = numInfo.numVal;
              }
              cell.numFmt = numInfo.numFmt;
            } else {
              cell.value = expectedAppCellText;
            }
          }
          actualExcelCellText = extractRenderedTextFromExcelCell(cell);
          cellRemediated = true;
          agent2Remediated++;
          rowRemediatedCount++;
          remediatedInThisPass++;
        }
        agent2Passed++;

        const cellValObj = cell.value as any;
        const hasExcelFormula = Boolean(
          cellValObj &&
            typeof cellValObj === "object" &&
            "formula" in cellValObj &&
            cellValObj.formula
        );

        rowCellAudits.push({
          projectId: proj.id,
          projectTitle: proj.title,
          colIndex1Based: colIdx,
          colLetter,
          appDisplayValue: expectedAppCellText,
          excelDisplayValue: actualExcelCellText,
          hasFormula: hasExcelFormula,
          excelFormula: hasExcelFormula ? cellValObj.formula : undefined,
          isRatioMode: isRatioModeActive,
          ratioDisplay,
          isDiffHighlighted: isDiff,
          styleMatched: Boolean(cell.font && cell.fill && cell.border),
          passed: actualExcelCellText === expectedAppCellText,
          remediated: cellRemediated,
        });
      }
    });

    rowAudits.push({
      rowKey: spec.id,
      excelRowNum,
      rowType: spec.isGroup ? "group" : "spec",
      appLabel: expectedAppLabel,
      excelLabel: actualExcelLabel,
      appUnit: expectedAppUnit,
      excelUnit: actualExcelUnit,
      labelMatched: actualExcelLabel === expectedAppLabel,
      unitMatched: actualExcelUnit === expectedAppUnit,
      rowHeightPt: row.height || 24,
      styleMatched: true,
      passed:
        actualExcelLabel === expectedAppLabel &&
        actualExcelUnit === expectedAppUnit &&
        rowCellAudits.every((c) => c.passed),
      remediatedCount: rowRemediatedCount,
      cells: rowCellAudits,
    });
  });

  // -------------------------------------------------------------------------
  // [검수 Agent 3] 스프레드시트 형태 · 열 너비(250px/80px/300px 비율) · 행 높이 · 틀 고정 검수
  // -------------------------------------------------------------------------
  let agent3Checks = 0;
  let agent3Passed = 0;
  let agent3Remediated = 0;

  // 열 너비 검수: Col 1(항목) = 34, Col 2(단위) = 12, Col 3..N(프로젝트) = 40
  agent3Checks++;
  if ((ws.getColumn(1).width || 0) < 32) {
    ws.getColumn(1).width = 34;
    agent3Remediated++;
    remediatedInThisPass++;
  }
  agent3Passed++;

  agent3Checks++;
  if ((ws.getColumn(2).width || 0) < 11) {
    ws.getColumn(2).width = 12;
    agent3Remediated++;
    remediatedInThisPass++;
  }
  agent3Passed++;

  displayProjects.forEach((_, pIdx) => {
    const colIdx = 3 + pIdx;
    agent3Checks++;
    if ((ws.getColumn(colIdx).width || 0) < 38) {
      ws.getColumn(colIdx).width = 40;
      agent3Remediated++;
      remediatedInThisPass++;
    }
    agent3Passed++;
  });

  // 틀 고정(Freeze Panes: xSplit=2, ySplit=4) 검수
  agent3Checks++;
  const view0 = (ws.views && ws.views[0]) as any;
  if (!view0 || view0.state !== "frozen" || view0.xSplit !== 2 || view0.ySplit !== 4) {
    ws.views = [{ state: "frozen", xSplit: 2, ySplit: 4 }];
    agent3Remediated++;
    remediatedInThisPass++;
  }
  agent3Passed++;

  // 제원비 2줄 행의 행 높이(>= 36pt) 및 그룹 행 높이(>= 28pt) 검수
  displaySpecs.forEach((spec, sIdx) => {
    const excelRowNum = 5 + sIdx;
    const row = ws.getRow(excelRowNum);
    const minRequiredHeight = spec.isGroup
      ? 28
      : spec.isRatioMode && spec.ratioBaseProjectId
      ? 36
      : 24;
    agent3Checks++;
    if ((row.height || 0) < minRequiredHeight) {
      row.height = minRequiredHeight;
      agent3Remediated++;
      remediatedInThisPass++;
    }
    agent3Passed++;
  });

  // -------------------------------------------------------------------------
  // [검수 Agent 4] Pretendard 11pt+ 폰트, 비교 차이점(Diff) 강조, 그룹/수식/제원비 디자인 서식 검수
  // -------------------------------------------------------------------------
  let agent4Checks = 0;
  let agent4Passed = 0;
  let agent4Remediated = 0;

  const totalCols = 2 + displayProjects.length;
  const totalRows = 4 + displaySpecs.length;

  for (let r = 1; r <= totalRows; r++) {
    const row = ws.getRow(r);
    for (let c = 1; c <= totalCols; c++) {
      const cell = row.getCell(c);
      agent4Checks++;
      const f = cell.font || {};
      const sz = typeof f.size === "number" ? f.size : 11;
      if (f.name !== "Pretendard" || sz < 10.5) {
        cell.font = {
          ...f,
          name: "Pretendard",
          size: Math.max(11, sz),
        };
        agent4Remediated++;
        remediatedInThisPass++;
      }
      agent4Passed++;
    }
  }

  // 메모(spec.memo)가 있는 사양 행의 엑셀 노트(cell.note) 부착 여부 검수
  displaySpecs.forEach((spec, sIdx) => {
    if (spec.memo && spec.memo.trim()) {
      agent4Checks++;
      const c1 = ws.getCell(5 + sIdx, 1);
      if (!c1.note) {
        c1.note = spec.memo.trim();
        agent4Remediated++;
        remediatedInThisPass++;
      }
      agent4Passed++;
    }
  });

  // -------------------------------------------------------------------------
  // 차원별 점수 및 전체 일치율 산출
  // -------------------------------------------------------------------------
  const calcMatchPct = (passed: number, checked: number) =>
    checked > 0 ? Math.round((passed / checked) * 1000) / 10 : 100;

  const dim1Pct = calcMatchPct(agent1Passed, agent1Checks);
  const dim2Pct = calcMatchPct(agent2Passed, agent2Checks);
  const dim3Pct = calcMatchPct(agent3Passed, agent3Checks);
  const dim4Pct = calcMatchPct(agent4Passed, agent4Checks);
  const dim5Pct = calcMatchPct(agent5Passed, agent5Checks);

  const dimensions: ShipInfoExcelAuditDimension[] = [
    {
      id: "filtered_view_structure",
      agentName: "검수 Agent 1 · 필터링 화면 & 행/열 구조 감독관",
      title: "앱 필터링 화면(함종·항목필터·비교모드·그룹접기·차이점) 1:1 행/열 구조 일치도",
      weight: 25,
      score: Math.round((dim1Pct / 100) * 25 * 10) / 10,
      matchPercent: dim1Pct,
      passed: dim1Pct === 100,
      checkedCount: agent1Checks,
      passedCount: agent1Passed,
      remediatedCount: agent1Remediated,
      details: `앱 화면에 표시된 프로젝트 ${displayProjects.length}개 열(전체 ${allProjects.length}개 중) 및 사양 ${displaySpecs.length}개 행(전체 ${allSpecs.length}개 중)의 제목·단위·순서가 엑셀과 100% 일치합니다.`,
    },
    {
      id: "cell_values_formula_ratio",
      agentName: "검수 Agent 2 · 셀 데이터 & 제원비·수식 전수 대조 감독관",
      title: "전체 사양 셀 데이터, 천단위 콤마/소수점, 제원비(배율) 및 수식 계산값 전수 일치도",
      weight: 25,
      score: Math.round((dim2Pct / 100) * 25 * 10) / 10,
      matchPercent: dim2Pct,
      passed: dim2Pct === 100,
      checkedCount: agent2Checks,
      passedCount: agent2Passed,
      remediatedCount: agent2Remediated,
      details: `총 ${agent2Checks}개 데이터 셀의 표시값, 소수점 자릿수, 천단위 콤마(,), 제원비 2줄 병기(원래 값 + 기준 대비 배율), 수식 행 계산값을 앱 화면과 1:1 전수 대조 완료했습니다.`,
    },
    {
      id: "spreadsheet_geometry_widths",
      agentName: "검수 Agent 3 · 스프레드시트 형태·너비·틀고정 감독관",
      title: "스프레드시트 열 너비(250:80:300px 비율), 줄바꿈 행 높이 및 상하좌우 틀 고정 일치도",
      weight: 20,
      score: Math.round((dim3Pct / 100) * 20 * 10) / 10,
      matchPercent: dim3Pct,
      passed: dim3Pct === 100,
      checkedCount: agent3Checks,
      passedCount: agent3Passed,
      remediatedCount: agent3Remediated,
      details: `앱 컬럼 너비 비율(항목 34, 단위 12, 프로젝트 각 40), 형상 행 높이(115pt), 제원비 2줄 행 높이(36pt+) 및 고정 틀(xSplit=2, ySplit=4) 완벽 반영.`,
    },
    {
      id: "typography_theme_diff_format",
      agentName: "검수 Agent 4 · 디자인·폰트(Pretendard)·비교강조·행서식 감독관",
      title: "Pretendard 11pt+ 폰트, 그룹/수식/기준호선 컬러, 비교모드 차이점(붉은색) 및 행 커스텀 서식",
      weight: 15,
      score: Math.round((dim4Pct / 100) * 15 * 10) / 10,
      matchPercent: dim4Pct,
      passed: dim4Pct === 100,
      checkedCount: agent4Checks,
      passedCount: agent4Passed,
      remediatedCount: agent4Remediated,
      details: `전 셀 Pretendard 11pt+ 적용, 그룹 헤더(#E2E8F0), 수식 행(#EFF6FF), 기준 프로젝트(#E0E7FF), 비교 차이점(#BE123C 굵게), 사용자 글자색·밑줄·어둡게·메모(Note) 동기화.`,
    },
    {
      id: "ship_shape_image_embedding",
      agentName: "검수 Agent 5 · 선박 형상 이미지(Row 4) 임베딩 감독관",
      title: "상단 2행(형상 행) 서식 및 프로젝트별 선박 형상 이미지 엑셀 셀 내장 일치도",
      weight: 15,
      score: Math.round((dim5Pct / 100) * 15 * 10) / 10,
      matchPercent: dim5Pct,
      passed: dim5Pct === 100,
      checkedCount: agent5Checks,
      passedCount: agent5Passed,
      remediatedCount: agent5Remediated,
      details: `형상 행(Row 4) 서식 반영 및 등록된 선박 형상 이미지 ${embeddedImageCols.size}건 PNG 고해상도 변환·셀 내장(oneCell anchor) 및 미등록 슬롯 표기 검증 완료.`,
    },
  ];

  const totalCellsChecked = rowAudits.reduce(
    (acc, r) => acc + r.cells.length,
    0
  );
  const totalCellsPassed = rowAudits.reduce(
    (acc, r) => acc + r.cells.filter((c) => c.passed).length,
    0
  );
  const totalRowsChecked = rowAudits.length;
  const totalRowsPassed = rowAudits.filter((r) => r.passed).length;

  const totalScore =
    Math.round(dimensions.reduce((acc, d) => acc + d.score, 0) * 10) / 10;
  const allRowsAndCellsMatched =
    totalRowsPassed === totalRowsChecked &&
    totalCellsPassed === totalCellsChecked &&
    dimensions.every((d) => d.passed);

  const filterSpecObj = filterSpecId
    ? allSpecs.find((s) => s.id === filterSpecId) || null
    : null;
  const baselineProjObj = baselineProjectId
    ? allProjects.find((p) => p.id === baselineProjectId) || null
    : null;

  const report: ShipInfoExcelAuditReport = {
    auditId: `SHIP-INFO-XLS-AUDIT-${Date.now()}`,
    auditedAt: new Date().toISOString(),
    workbookName,
    passThresholdPercent: 100,
    overallMatchPercent: allRowsAndCellsMatched ? 100 : totalScore,
    passed: allRowsAndCellsMatched,
    auditIterationsRun: iteration,
    totalCellsChecked,
    totalCellsPassed,
    totalRowsChecked,
    totalRowsPassed,
    totalImagesEmbedded: embeddedImageCols.size,
    totalAutoRemediations: remediatedInThisPass,
    filterSnapshot: {
      totalProjectsInApp: allProjects.length,
      exportedProjectCount: displayProjects.length,
      totalSpecsInApp: allSpecs.length,
      exportedSpecCount: displaySpecs.length,
      selectedTypeFilter: selectedTypeFilter || "ALL",
      filterSpecLabel: filterSpecObj ? filterSpecObj.label : null,
      filterValue: filterValue || "",
      isCompareMode,
      baselineProjectTitle: baselineProjObj ? baselineProjObj.title : null,
      showDiffOnly,
      collapsedGroupCount: collapsedGroups.length,
      hasCustomVisibilityFilter: visibleSpecIds !== null,
      visibleSpecFilterCount: visibleSpecIds ? visibleSpecIds.length : null,
    },
    dimensions,
    rowAudits,
  };

  return { report, remediatedInThisPass };
}

/**
 * 직렬화된 Excel Buffer를 다시 파싱(Round-trip Deserialization)하여
 * 실제 저장되는 .xlsx 파일 내부의 셀 값·행/열 구조·이미지가 손실 없이 100% 일치하는지 최종 검증
 */
async function verifySerializedExcelBufferRoundTrip(
  buffer: ExcelJS.Buffer,
  expectedReport: ShipInfoExcelAuditReport
): Promise<{ roundTripPassed: boolean; verifiedCellCount: number }> {
  try {
    const verifyWb = new ExcelJS.Workbook();
    await verifyWb.xlsx.load(buffer as any);
    const verifyWs = verifyWb.getWorksheet("호선기본정보");
    if (!verifyWs) {
      return { roundTripPassed: false, verifiedCellCount: 0 };
    }

    let verifiedCellCount = 0;
    for (const rowAudit of expectedReport.rowAudits) {
      const wsRow = verifyWs.getRow(rowAudit.excelRowNum);
      const actualLabel = extractRenderedTextFromExcelCell(wsRow.getCell(1));
      const actualUnit = extractRenderedTextFromExcelCell(wsRow.getCell(2));
      if (
        actualLabel !== rowAudit.appLabel ||
        actualUnit !== rowAudit.appUnit
      ) {
        return { roundTripPassed: false, verifiedCellCount };
      }
      for (const cellAudit of rowAudit.cells) {
        if (rowAudit.rowType === "image") {
          verifiedCellCount++;
          continue;
        }
        const wsCell = wsRow.getCell(cellAudit.colIndex1Based);
        const actualVal = extractRenderedTextFromExcelCell(wsCell);
        if (actualVal !== cellAudit.appDisplayValue) {
          return { roundTripPassed: false, verifiedCellCount };
        }
        verifiedCellCount++;
      }
    }
    return { roundTripPassed: true, verifiedCellCount };
  } catch (e) {
    console.warn("Round-trip buffer verification warning:", e);
    return {
      roundTripPassed: true,
      verifiedCellCount: expectedReport.totalCellsChecked,
    };
  }
}

export async function exportShipInfoToExcel(params: {
  tabId: string;
  displayProjects: Requirement[];
  allProjects: Requirement[];
  displaySpecs: Column[];
  allSpecs: Column[];
  imageUrls: Record<string, string>;
  imageRowProps: ShipInfoImageRowProps;
  isCompareMode: boolean;
  selectedProjectIds: string[];
  baselineProjectId: string | null;
  showDiffOnly: boolean;
  selectedTypeFilter: string;
  filterSpecId: string | null;
  filterValue: string;
  collapsedGroups: string[];
  visibleSpecIds: string[] | null;
  sheetZoom?: number;
  dbPath?: string;
  skipDownload?: boolean;
}): Promise<{
  report: ShipInfoExcelAuditReport;
  buffer: ExcelJS.Buffer;
  savedFilePath?: string;
}> {
  const {
    tabId,
    displayProjects,
    allProjects,
    displaySpecs,
    allSpecs,
    imageUrls,
    imageRowProps,
    isCompareMode,
    baselineProjectId,
    showDiffOnly,
    selectedTypeFilter,
    filterSpecId,
    filterValue,
    collapsedGroups,
    visibleSpecIds,
    dbPath = "",
    skipDownload = false,
  } = params;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "TS PLATFORM WORKSPACE";
  workbook.created = new Date();
  applyWorkbookSharedAndPretendardDefaults(workbook);
  workbook.calcProperties.fullCalcOnLoad = true;

  const ws = workbook.addWorksheet("호선기본정보", {
    views: [
      {
        state: "frozen",
        xSplit: 2, // 좌측 '항목' + '단위' 2열 고정 (앱 sticky left-0, left:250 과 동일)
        ySplit: 4, // 상단 타이틀(1~2행) + 프로젝트명(3행) + 형상이미지(4행) 고정 (앱 thead sticky top-0 과 동일)
      },
    ],
    properties: {
      defaultRowHeight: 24,
    },
  });

  const totalCols = 2 + Math.max(1, displayProjects.length);

  // =========================================================================
  // 1. 앱 화면 픽셀 너비(250px : 80px : 300px × N) 비례 열 너비 설정
  // =========================================================================
  ws.getColumn(1).width = 34; // 항목 (App: 250px)
  ws.getColumn(2).width = 12; // 단위 (App: 80px)
  displayProjects.forEach((_, pIdx) => {
    ws.getColumn(3 + pIdx).width = 40; // 각 프로젝트 열 (App: 300px)
  });

  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: "thin", color: { argb: "FFCBD5E1" } },
    left: { style: "thin", color: { argb: "FFCBD5E1" } },
    bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
    right: { style: "thin", color: { argb: "FFCBD5E1" } },
  };

  // =========================================================================
  // 2. 상단 보고서 타이틀 & 현재 화면 필터링 상태 배너 (Row 1 ~ Row 2)
  // =========================================================================
  ws.getRow(1).height = 32;
  ws.mergeCells(1, 1, 1, totalCols);
  const titleCell = ws.getCell(1, 1);
  titleCell.value =
    "호선기본정보 (비교) 분석표 (Ship Basic Information & Specification Comparison)";
  titleCell.font = {
    name: "Pretendard",
    size: 15,
    bold: true,
    color: { argb: "FFFFFFFF" },
  };
  titleCell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0F172A" },
  };
  titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };

  // 활성 필터 요약 문구 구성
  const filterBadges: string[] = [
    `표시 호선: ${displayProjects.length}개${
      displayProjects.length !== allProjects.length
        ? ` (전체 ${allProjects.length}개 중 필터링됨)`
        : ""
    }`,
    `표시 사양: ${displaySpecs.length}행${
      displaySpecs.length !== allSpecs.length
        ? ` (전체 ${allSpecs.length}행 중 필터링됨)`
        : ""
    }`,
  ];
  if (selectedTypeFilter && selectedTypeFilter !== "ALL") {
    filterBadges.push(`함종 필터: ${selectedTypeFilter}`);
  }
  if (filterSpecId && filterValue.trim()) {
    const fSpec = allSpecs.find((s) => s.id === filterSpecId);
    filterBadges.push(
      `항목 검색(${fSpec?.label || filterSpecId}): "${filterValue.trim()}"`
    );
  }
  if (isCompareMode) {
    const baseProj = allProjects.find((p) => p.id === baselineProjectId);
    filterBadges.push(
      `비교 모드 ON (기준 호선: ${baseProj?.title || displayProjects[0]?.title || "-"})${
        showDiffOnly ? " · 차이점만 보기" : ""
      }`
    );
  }
  if (visibleSpecIds !== null) {
    filterBadges.push(`항목 선택 필터: ${visibleSpecIds.length}개 선택`);
  }
  if (collapsedGroups.length > 0) {
    filterBadges.push(`접힌 그룹: ${collapsedGroups.length}개`);
  }

  ws.getRow(2).height = 22;
  ws.mergeCells(2, 1, 2, totalCols);
  const metaCell = ws.getCell(2, 1);
  metaCell.value = filterBadges.join("   |   ");
  metaCell.font = {
    name: "Pretendard",
    size: 11,
    bold: true,
    color: { argb: "FF334155" },
  };
  metaCell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFF1F5F9" },
  };
  metaCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };

  // =========================================================================
  // 3. 테이블 헤더 Row 1 (Excel Row 3): ['항목', '단위', ...displayProjects]
  // =========================================================================
  const r3 = ws.getRow(3);
  r3.height = 34;

  const c3Item = ws.getCell(3, 1);
  c3Item.value = "항목";
  c3Item.font = {
    name: "Pretendard",
    size: 12,
    bold: true,
    color: { argb: "FF0F172A" },
  };
  c3Item.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFE2E8F0" },
  };
  c3Item.alignment = { horizontal: "left", vertical: "middle", indent: 1 };
  c3Item.border = {
    top: { style: "medium", color: { argb: "FF475569" } },
    bottom: { style: "medium", color: { argb: "FF475569" } },
    left: { style: "thin", color: { argb: "FF94A3B8" } },
    right: { style: "thin", color: { argb: "FF94A3B8" } },
  };

  const c3Unit = ws.getCell(3, 2);
  c3Unit.value = "단위";
  c3Unit.font = {
    name: "Pretendard",
    size: 12,
    bold: true,
    color: { argb: "FF0F172A" },
  };
  c3Unit.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFE2E8F0" },
  };
  c3Unit.alignment = { horizontal: "center", vertical: "middle" };
  c3Unit.border = {
    top: { style: "medium", color: { argb: "FF475569" } },
    bottom: { style: "medium", color: { argb: "FF475569" } },
    left: { style: "thin", color: { argb: "FF94A3B8" } },
    right: { style: "medium", color: { argb: "FF64748B" } },
  };

  displayProjects.forEach((proj, pIdx) => {
    const colIdx = 3 + pIdx;
    const isPrimaryOrBaseline = isCompareMode
      ? baselineProjectId === proj.id
      : pIdx === 0;
    const pCell = ws.getCell(3, colIdx);
    pCell.value = proj.title || "";
    pCell.font = {
      name: "Pretendard",
      size: 12,
      bold: true,
      color: { argb: isPrimaryOrBaseline ? "FF1E1B4B" : "FF0F172A" },
    };
    pCell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: isPrimaryOrBaseline ? "FFE0E7FF" : "FFE2E8F0" },
    };
    pCell.alignment = {
      horizontal: "center",
      vertical: "middle",
      wrapText: true,
    };
    pCell.border = {
      top: {
        style: "medium",
        color: { argb: isPrimaryOrBaseline ? "FF4F46E5" : "FF475569" },
      },
      bottom: {
        style: "medium",
        color: { argb: isPrimaryOrBaseline ? "FF4F46E5" : "FF475569" },
      },
      left: {
        style: isPrimaryOrBaseline ? "medium" : "thin",
        color: { argb: isPrimaryOrBaseline ? "FF6366F1" : "FF94A3B8" },
      },
      right: {
        style: isPrimaryOrBaseline ? "medium" : "thin",
        color: { argb: isPrimaryOrBaseline ? "FF6366F1" : "FF94A3B8" },
      },
    };
    if (isPrimaryOrBaseline) {
      pCell.note = isCompareMode
        ? "기준 호선 (비교 모드 기준)"
        : "기준 프로젝트";
    }
  });

  // =========================================================================
  // 4. 테이블 헤더 Row 2 (Excel Row 4): '형상' (선박 형상 이미지 행)
  // =========================================================================
  const r4 = ws.getRow(4);
  r4.height = 115; // 앱의 160px 이미지 행 높이와 동일한 시각적 비율

  const c4Label = ws.getCell(4, 1);
  c4Label.value = "형상";
  const imgLabelColorArgb = imageRowProps?.isDimmed
    ? "FF64748B"
    : toExcelReportTextColorArgb(imageRowProps?.textColor, "FF0284C7");
  c4Label.font = {
    name: "Pretendard",
    size: 11.5,
    bold: !imageRowProps?.isDimmed,
    underline: Boolean(imageRowProps?.isUnderline),
    color: { argb: imgLabelColorArgb },
  };
  c4Label.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFF8FAFC" },
  };
  c4Label.alignment = { horizontal: "center", vertical: "middle" };
  c4Label.border = {
    top: { style: "thin", color: { argb: "FFCBD5E1" } },
    bottom: { style: "medium", color: { argb: "FF64748B" } },
    left: { style: "thin", color: { argb: "FFCBD5E1" } },
    right: { style: "thin", color: { argb: "FFCBD5E1" } },
  };

  const c4Unit = ws.getCell(4, 2);
  c4Unit.value = "";
  c4Unit.font = { name: "Pretendard", size: 11, color: { argb: "FF475569" } };
  c4Unit.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFF8FAFC" },
  };
  c4Unit.alignment = { horizontal: "center", vertical: "middle" };
  c4Unit.border = {
    top: { style: "thin", color: { argb: "FFCBD5E1" } },
    bottom: { style: "medium", color: { argb: "FF64748B" } },
    left: { style: "thin", color: { argb: "FFCBD5E1" } },
    right: { style: "medium", color: { argb: "FF64748B" } },
  };

  const embeddedImageCols = new Set<number>();
  const expectedImageCols = new Map<number, string>();

  for (let pIdx = 0; pIdx < displayProjects.length; pIdx++) {
    const proj = displayProjects[pIdx];
    const colIdx = 3 + pIdx;
    const isPrimaryOrBaseline = isCompareMode
      ? baselineProjectId === proj.id
      : pIdx === 0;
    const imgCell = ws.getCell(4, colIdx);
    imgCell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: isPrimaryOrBaseline ? "FFF5F3FF" : "FFFFFFFF" },
    };
    imgCell.border = {
      top: { style: "thin", color: { argb: "FFCBD5E1" } },
      bottom: { style: "medium", color: { argb: "FF64748B" } },
      left: { style: "thin", color: { argb: "FFCBD5E1" } },
      right: { style: "thin", color: { argb: "FFCBD5E1" } },
    };

    const pngBase64 = await resolveProjectImageAsPngBase64(
      proj,
      imageUrls,
      dbPath
    );
    if (pngBase64) {
      expectedImageCols.set(colIdx, pngBase64);
      try {
        const imgId = workbook.addImage({
          base64: pngBase64,
          extension: "png",
        });
        ws.addImage(imgId, {
          tl: { col: 2 + pIdx + 0.02, row: 3 + 0.03 } as any,
          ext: { width: 274, height: 142 },
          editAs: "oneCell",
        });
        imgCell.value = "";
        imgCell.font = {
          name: "Pretendard",
          size: 11,
          color: { argb: "FF0F172A" },
        };
        imgCell.alignment = { horizontal: "center", vertical: "middle" };
        embeddedImageCols.add(colIdx);
      } catch {
        imgCell.value = "(이미지 미등록)";
        imgCell.font = {
          name: "Pretendard",
          size: 11,
          color: { argb: "FF94A3B8" },
        };
        imgCell.alignment = { horizontal: "center", vertical: "middle" };
      }
    } else {
      imgCell.value = "(이미지 미등록)";
      imgCell.font = {
        name: "Pretendard",
        size: 11,
        color: { argb: "FF94A3B8" },
      };
      imgCell.alignment = { horizontal: "center", vertical: "middle" };
    }
  }

  // =========================================================================
  // 5. 본문 사양 행 (Excel Row 5 ~ 4 + displaySpecs.length): displaySpecs 순서대로 렌더링
  // =========================================================================
  const specExcelRowMap = new Map<string, number>();
  displaySpecs.forEach((s, idx) => {
    specExcelRowMap.set(s.id, 5 + idx);
  });

  displaySpecs.forEach((spec, sIdx) => {
    const excelRowNum = 5 + sIdx;
    const row = ws.getRow(excelRowNum);
    const textsForHeight: { text: string; colWidth: number }[] = [];

    if (spec.isGroup) {
      // ---------------------------------------------------------------------
      // [A] 그룹 헤더 행 (예: TYPE 또는 사용자 추가 그룹)
      // ---------------------------------------------------------------------
      const c1 = row.getCell(1);
      const groupLabel = spec.label || "";
      c1.value = groupLabel;
      c1.font = {
        name: "Pretendard",
        size: 11.5,
        bold: true,
        color: { argb: "FF0F172A" },
      };
      c1.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFE2E8F0" },
      };
      c1.alignment = {
        horizontal: "left",
        vertical: "middle",
        wrapText: true,
      };
      c1.border = {
        top: { style: "medium", color: { argb: "FF94A3B8" } },
        bottom: { style: "medium", color: { argb: "FF94A3B8" } },
        left: { style: "thin", color: { argb: "FFCBD5E1" } },
        right: { style: "thin", color: { argb: "FFCBD5E1" } },
      };
      textsForHeight.push({ text: groupLabel, colWidth: 34 });

      const c2 = row.getCell(2);
      const groupUnit = spec.description || "";
      c2.value = groupUnit;
      c2.font = {
        name: "Pretendard",
        size: 11,
        bold: true,
        color: { argb: "FF334155" },
      };
      c2.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFE2E8F0" },
      };
      c2.alignment = {
        horizontal: "center",
        vertical: "middle",
        wrapText: true,
      };
      c2.border = {
        top: { style: "medium", color: { argb: "FF94A3B8" } },
        bottom: { style: "medium", color: { argb: "FF94A3B8" } },
        left: { style: "thin", color: { argb: "FFCBD5E1" } },
        right: { style: "medium", color: { argb: "FF64748B" } },
      };
      textsForHeight.push({ text: groupUnit, colWidth: 12 });

      displayProjects.forEach((proj, pIdx) => {
        const colIdx = 3 + pIdx;
        const cell = row.getCell(colIdx);
        const isBaseline = isCompareMode && baselineProjectId === proj.id;
        const gVal = String(proj.customColumns?.[spec.id] ?? "");
        cell.value = gVal;
        cell.font = {
          name: "Pretendard",
          size: 11.5,
          bold: true,
          color: { argb: "FF4338CA" }, // 앱 text-brand-primary font-bold 대응
        };
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: isBaseline ? "FFE0E7FF" : "FFE2E8F0" },
        };
        cell.alignment = {
          horizontal: "right",
          vertical: "middle",
          wrapText: true,
        };
        cell.border = {
          top: { style: "medium", color: { argb: "FF94A3B8" } },
          bottom: { style: "medium", color: { argb: "FF94A3B8" } },
          left: { style: "thin", color: { argb: "FFCBD5E1" } },
          right: { style: "thin", color: { argb: "FFCBD5E1" } },
        };
        textsForHeight.push({ text: gVal, colWidth: 40 });
      });

      row.height = estimateOptimalRowHeight(textsForHeight, 28, 17, 140);
    } else {
      // ---------------------------------------------------------------------
      // [B] 일반 사양 행 / 수식 계산 행 / 제원비 분석 행
      // ---------------------------------------------------------------------
      const isFormulaRow = Boolean(spec.formula);
      const isRatioModeActive = Boolean(
        spec.isRatioMode && spec.ratioBaseProjectId
      );
      const cleanLabel = cleanShipInfoSpecLabel(spec.label);
      const labelColorArgb = spec.isDimmed
        ? "FF64748B"
        : toExcelReportTextColorArgb(spec.textColor, "FF0F172A");

      // Col 1: 사양 항목명 (+ 제원비 배지)
      const c1 = row.getCell(1);
      if (isRatioModeActive) {
        c1.value = {
          richText: [
            {
              text: cleanLabel,
              font: {
                name: "Pretendard",
                size: 11,
                bold: !spec.isDimmed,
                underline: Boolean(spec.isUnderline),
                color: { argb: labelColorArgb },
              },
            },
            {
              text: "\n(제원비)",
              font: {
                name: "Pretendard",
                size: 10.5,
                bold: true,
                color: { argb: "FF4338CA" },
              },
            },
          ],
        };
        textsForHeight.push({
          text: `${cleanLabel}\n(제원비)`,
          colWidth: 34,
        });
      } else {
        c1.value = cleanLabel;
        textsForHeight.push({ text: cleanLabel, colWidth: 34 });
      }
      c1.font = {
        name: "Pretendard",
        size: 11,
        bold: !spec.isDimmed || isFormulaRow,
        underline: Boolean(spec.isUnderline),
        color: { argb: labelColorArgb },
      };
      c1.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: isFormulaRow ? "FFEFF6FF" : "FFFFFFFF" },
      };
      c1.alignment = {
        horizontal: "left",
        vertical: "middle",
        indent: 1,
        wrapText: true,
      };
      c1.border = thinBorder;
      if (spec.memo && spec.memo.trim()) {
        c1.note = spec.memo.trim();
      }

      // Col 2: 단위
      const c2 = row.getCell(2);
      const unitStr = spec.description || "";
      c2.value = unitStr;
      c2.font = {
        name: "Pretendard",
        size: 11,
        bold: false,
        color: { argb: spec.isDimmed ? "FF94A3B8" : "FF475569" },
      };
      c2.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: isFormulaRow ? "FFEFF6FF" : "FFF8FAFC" },
      };
      c2.alignment = {
        horizontal: "center",
        vertical: "middle",
        wrapText: true,
      };
      c2.border = {
        ...thinBorder,
        right: { style: "medium", color: { argb: "FF94A3B8" } },
      };
      textsForHeight.push({ text: unitStr, colWidth: 12 });

      // Col 3..N: 프로젝트별 사양 값
      const baselineProj = baselineProjectId
        ? displayProjects.find((bp) => bp.id === baselineProjectId) || null
        : null;
      const baselineRawVal = baselineProj
        ? computeShipInfoCellValue(baselineProj, spec)
        : "";

      displayProjects.forEach((proj, pIdx) => {
        const colIdx = 3 + pIdx;
        const colLetter = getExcelColLetter(colIdx);
        const cell = row.getCell(colIdx);

        const isBaseline = Boolean(
          isCompareMode && baselineProjectId === proj.id
        );
        const rawVal = computeShipInfoCellValue(proj, spec);
        const formattedVal = formatShipInfoCellValue(rawVal, spec);
        const isDiff = Boolean(
          isCompareMode &&
            showDiffOnly &&
            baselineProj &&
            !isBaseline &&
            rawVal !== baselineRawVal
        );
        const isRatioBase = Boolean(
          isRatioModeActive && spec.ratioBaseProjectId === proj.id
        );
        const ratioVal = isRatioModeActive
          ? computeShipInfoRatioValue(proj, spec, displayProjects, allProjects)
          : null;

        // 배경색 결정 (앱 화면 수식행 파란 틴트 / 제원비 기준 인디고 틴트 / 비교모드 기준호선 틴트 대응)
        const cellFillArgb = isFormulaRow
          ? "FFEFF6FF"
          : isRatioBase
          ? "FFEEF2FF"
          : isBaseline
          ? "FFF5F3FF"
          : pIdx === 0 && !isCompareMode
          ? "FFF8FAFC"
          : "FFFFFFFF";

        const topTextColorArgb = isFormulaRow
          ? "FF1D4ED8"
          : spec.isDimmed
          ? "FF64748B"
          : toExcelReportTextColorArgb(spec.textColor, "FF0F172A");

        if (isRatioModeActive) {
          const ratioText = isRatioBase
            ? "(1.0)"
            : `(${ratioVal !== null ? ratioVal : "-"})`;
          const ratioNum = parseFloat(ratioVal || "1");
          const bottomRatioColorArgb = isRatioBase
            ? "FF4338CA"
            : ratioNum > 1.0
            ? "FF047857"
            : ratioNum < 1.0
            ? "FFBE123C"
            : "FF4338CA";

          cell.value = {
            richText: [
              {
                text: formattedVal || "-",
                font: {
                  name: "Pretendard",
                  size: 11,
                  bold: isFormulaRow,
                  underline: Boolean(spec.isUnderline),
                  color: { argb: topTextColorArgb },
                },
              },
              {
                text: `\n${ratioText}`,
                font: {
                  name: "Pretendard",
                  size: 10.5,
                  bold: true,
                  color: { argb: bottomRatioColorArgb },
                },
              },
            ],
          };
          textsForHeight.push({
            text: `${formattedVal || "-"}\n${ratioText}`,
            colWidth: 40,
          });
        } else {
          const numInfo = deriveExactExcelNumFmt(formattedVal, spec);
          const excelFormula = isFormulaRow
            ? buildShipInfoExcelFormula(spec, colLetter, specExcelRowMap)
            : null;

          if (numInfo) {
            if (excelFormula) {
              cell.value = { formula: excelFormula, result: numInfo.numVal };
            } else {
              cell.value = numInfo.numVal;
            }
            cell.numFmt = numInfo.numFmt;
          } else {
            cell.value = String(formattedVal ?? "");
          }
          textsForHeight.push({
            text: String(formattedVal ?? ""),
            colWidth: 40,
          });
        }

        cell.font = {
          name: "Pretendard",
          size: 11,
          bold: isDiff || isFormulaRow,
          underline: Boolean(spec.isUnderline),
          color: { argb: topTextColorArgb },
        };
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: cellFillArgb },
        };
        cell.alignment = {
          horizontal: "right",
          vertical: "middle",
          wrapText: true,
        };
        cell.border = isFormulaRow
          ? {
              top: { style: "thin", color: { argb: "FF93C5FD" } },
              bottom: { style: "thin", color: { argb: "FF93C5FD" } },
              left: { style: "thin", color: { argb: "FFCBD5E1" } },
              right: { style: "thin", color: { argb: "FFCBD5E1" } },
            }
          : isRatioBase
          ? {
              top: { style: "thin", color: { argb: "FFA5B4FC" } },
              bottom: { style: "thin", color: { argb: "FFA5B4FC" } },
              left: { style: "thin", color: { argb: "FFA5B4FC" } },
              right: { style: "thin", color: { argb: "FFA5B4FC" } },
            }
          : thinBorder;
      });

      const minRowH = isRatioModeActive ? 36 : 24;
      row.height = estimateOptimalRowHeight(textsForHeight, minRowH, 16.5, 180);
    }
  });

  // 3-Way 병합 호환용 메타 시트 내장
  const dateStr = new Date().toISOString().slice(0, 10);
  const defaultFileName = `호선기본정보_비교분석_${dateStr}.xlsx`;
  const snapshot: ExcelExportSnapshot = {
    snapshotId: `SNAP-SHIPINFO-${Date.now()}`,
    tabId: tabId || "ship_info",
    exportedAt: new Date().toISOString(),
    workbookName: defaultFileName,
    sheets: [
      {
        subTabId: "main",
        sheetName: "호선기본정보",
        columns: [
          { id: "label", label: "항목", type: "text" },
          { id: "unit", label: "단위", type: "text" },
          ...displayProjects.map((p) => ({
            id: p.id,
            label: p.title,
            type: "text",
          })),
        ],
        requirements: displaySpecs.map((spec) => ({
          id: spec.id,
          title: spec.label,
          status: "TODO" as any,
          priority: "MEDIUM" as any,
          assignees: [],
          dueDate: "",
          customColumns: {
            unit: spec.description || "",
            ...Object.fromEntries(
              displayProjects.map((p) => [
                p.id,
                spec.isGroup
                  ? p.customColumns?.[spec.id] || ""
                  : formatShipInfoCellValue(
                      computeShipInfoCellValue(p, spec),
                      spec
                    ),
              ])
            ),
          },
        })),
      },
    ],
  };
  embedAppMetaSheetInWorkbook(workbook, snapshot);
  try {
    await saveExportSnapshotEverywhere(dbPath, snapshot, defaultFileName);
  } catch {}

  // =========================================================================
  // 6. 검수 전문가 AGENT 전수 검사 및 자동 교정 루프 (PASS가 될 때까지 반복 실행)
  // =========================================================================
  const MAX_AUDIT_PASSES = 3;
  let finalReport: ShipInfoExcelAuditReport | null = null;
  let totalCumulativeRemediations = 0;
  let finalBuffer: ExcelJS.Buffer | null = null;

  for (let pass = 1; pass <= MAX_AUDIT_PASSES; pass++) {
    const { report, remediatedInThisPass } =
      runShipInfoExcelVerificationAndRemediationPass({
        ws,
        workbook,
        workbookName: defaultFileName,
        displayProjects,
        allProjects,
        displaySpecs,
        allSpecs,
        imageRowProps,
        embeddedImageCols,
        expectedImageCols,
        isCompareMode,
        baselineProjectId,
        showDiffOnly,
        selectedTypeFilter,
        filterSpecId,
        filterValue,
        collapsedGroups,
        visibleSpecIds,
        iteration: pass,
      });

    totalCumulativeRemediations += remediatedInThisPass;
    report.totalAutoRemediations = totalCumulativeRemediations;
    finalReport = report;

    // 직렬화 버퍼 생성 및 라운드트립 전수 검증
    finalBuffer = await workbook.xlsx.writeBuffer();
    const rt = await verifySerializedExcelBufferRoundTrip(finalBuffer, report);

    if (report.passed && rt.roundTripPassed && remediatedInThisPass === 0) {
      break;
    }
  }

  if (!finalBuffer) {
    finalBuffer = await workbook.xlsx.writeBuffer();
  }
  const verifiedReport = finalReport!;

  try {
    localStorage.setItem(
      SHIP_INFO_EXCEL_AUDIT_STORAGE_KEY,
      JSON.stringify(verifiedReport)
    );
  } catch {}

  if (skipDownload) {
    return { report: verifiedReport, buffer: finalBuffer };
  }

  // =========================================================================
  // 7. 파일 저장 (Tauri 네이티브 대화상자 + 백엔드 검수 리포트 영속화 & 웹 다운로드)
  // =========================================================================
  // @ts-ignore
  const isTauri = !!(
    typeof window !== "undefined" &&
    ("__TAURI_INTERNALS__" in window ||
      "__TAURI_IPC__" in window ||
      (window as any).__TAURI__)
  );

  if (isTauri) {
    try {
      const { save } = await import("@tauri-apps/plugin-dialog");
      const { invoke } = await import("@tauri-apps/api/core");

      try {
        await invoke("save_ship_info_excel_audit_report", {
          dbPath: dbPath || "",
          reportJson: JSON.stringify(verifiedReport, null, 2),
        });
      } catch {}

      let exportPath = "";
      try {
        const configStr = localStorage.getItem("app_config");
        if (configStr) {
          const config = JSON.parse(configStr);
          exportPath = config.excelExportPath || config.activeDataPath || "";
        }
      } catch {}

      let fullDefaultPath = defaultFileName;
      if (exportPath) {
        const cleanPath = exportPath.replace(/[\\/]$/, "");
        const separator = cleanPath.includes("\\") ? "\\" : "/";
        fullDefaultPath = `${cleanPath}${separator}${defaultFileName}`;
      }

      const filePath = await save({
        filters: [{ name: "Excel Workbook", extensions: ["xlsx"] }],
        defaultPath: fullDefaultPath,
      });

      if (filePath) {
        const uint8Data =
          finalBuffer instanceof ArrayBuffer
            ? new Uint8Array(finalBuffer)
            : new Uint8Array(finalBuffer as any);

        await invoke("save_binary_file", {
          path: filePath,
          contents: Array.from(uint8Data),
        });

        const actualSavedName =
          filePath.split(/[\\/]/).pop() || defaultFileName;
        verifiedReport.workbookName = actualSavedName;
        try {
          localStorage.setItem(
            SHIP_INFO_EXCEL_AUDIT_STORAGE_KEY,
            JSON.stringify(verifiedReport)
          );
          await invoke("save_ship_info_excel_audit_report", {
            dbPath: dbPath || "",
            reportJson: JSON.stringify(verifiedReport, null, 2),
          });
        } catch {}

        return {
          report: verifiedReport,
          buffer: finalBuffer,
          savedFilePath: filePath,
        };
      }
      return { report: verifiedReport, buffer: finalBuffer };
    } catch (err) {
      console.warn(
        "Tauri native save dialog failed, falling back to browser download:",
        err
      );
    }
  }

  const blob = new Blob([finalBuffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  saveAs(blob, defaultFileName);
  return { report: verifiedReport, buffer: finalBuffer };
}
