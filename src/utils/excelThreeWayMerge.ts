/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import ExcelJS from "exceljs";
import { Column, Requirement, Assignee, TextRun } from "../types";

export interface SheetSnapshotData {
  subTabId: string; // e.g., "main" for single-sheet tabs, or "analysis", "hull", etc. for bulk_analysis
  sheetName: string;
  columns: { id: string; label: string; type?: string; isCustom?: boolean; isFormula?: boolean }[];
  requirements: Requirement[];
}

export interface ExcelExportSnapshot {
  snapshotId: string;
  tabId: string; // "requirements" | "ce_dashboard_example" | "bulk_analysis"
  exportedAt: string;
  workbookName?: string;
  sheets: SheetSnapshotData[];
}

export interface ComCellStyle {
  bgColor?: string;
  textColor?: string;
  bold?: boolean;
  strike?: boolean;
}

export interface ComExtractedSheet {
  sheetName: string;
  startRow: number;
  startCol: number;
  rows: (string | number)[][];
  cellStyles?: Record<string, ComCellStyle>; // "${rIdx}_${cIdx}" -> style
}

export interface ComExtractedWorkbook {
  status: "success" | "error";
  workbookName: string;
  fullName?: string;
  metaSnapshot?: ExcelExportSnapshot | null;
  sheets: ComExtractedSheet[];
  message?: string;
}

export interface OpenExcelWorkbookInfo {
  name: string;
  fullName: string;
  sheetNames: string[];
  hasMetaSheet: boolean;
  metaPreview?: {
    snapshotId?: string;
    tabId?: string;
    exportedAt?: string;
  } | null;
  isSimulatedMemory?: boolean;
}

export type DiffItemCategory =
  | "CLEAN_UPDATE" // Base == App && Base != Excel (Safe auto-update from Excel)
  | "CONFLICT" // Base != App && Base != Excel && App != Excel (Multi-user conflict!)
  | "FORMAT_UPDATE" // Value unchanged or updated, with Excel cell background/font format change
  | "ADDED_ROW" // New row added in Excel
  | "DELETED_ROW" // Row existed in Base, deleted in Excel
  | "APP_PROTECTED"; // Base != App && Base == Excel (Another user edited in App, untouched in Excel -> Keep App!)

export interface CellDiffItem {
  id: string;
  subTabId: string;
  sheetName: string;
  category: DiffItemCategory;
  rowId: string;
  rowTitle: string;
  colId: string;
  colLabel: string;
  baseValue: string;
  appValue: string;
  excelValue: string;
  baseStyle?: ComCellStyle;
  appStyle?: ComCellStyle;
  excelStyle?: ComCellStyle;
  hasStyleChange?: boolean;
  // Resolution state
  selected: boolean;
  isFormulaColumn?: boolean;
  conflictChoice?: "excel" | "app" | "custom";
  customMergedValue?: string;
  isLockedByOtherUser?: boolean;
  lockedByUserName?: string;
}

export interface AddedRowDiffItem {
  id: string;
  subTabId: string;
  sheetName: string;
  excelRowIndex: number;
  newRequirement: Requirement;
  previewTitle: string;
  nonEmptyCellCount: number;
  selected: boolean;
}

export interface DeletedRowDiffItem {
  id: string;
  subTabId: string;
  sheetName: string;
  rowId: string;
  rowTitle: string;
  modifiedInAppSinceBase: boolean;
  modifiedFieldsInApp: string[];
  selected: boolean; // False by default if modifiedInAppSinceBase is true!
}

export interface SheetThreeWayDiffResult {
  subTabId: string;
  sheetName: string;
  hasBaseSnapshot: boolean;
  cellDiffs: CellDiffItem[];
  addedRows: AddedRowDiffItem[];
  deletedRows: DeletedRowDiffItem[];
}

export interface WorkbookThreeWayDiffSummary {
  tabId: string;
  workbookName: string;
  snapshotId?: string;
  exportedAt?: string;
  hasBaseSnapshot: boolean;
  sheets: SheetThreeWayDiffResult[];
  totals: {
    cleanUpdates: number;
    conflicts: number;
    formatUpdates: number;
    addedRows: number;
    deletedRows: number;
    appProtected: number;
  };
}

/**
 * Strips legacy placeholder text that was previously auto-inserted on row creation
 */
export function stripLegacyPlaceholderText(val: any): string {
  if (val === null || val === undefined) return "";
  return String(val)
    .replace(/새로 추가된 요구사항 내용을 입력하세요\.?/g, "")
    .trim();
}

/**
 * Normalizes a requirement's cell value into a canonical string for reliable 3-Way comparison
 */
export function getCanonicalCellValue(req: Requirement | undefined, col: Column): string {
  if (!req) return "";
  if (col.id === "id") return String(req.id || "").trim();
  if (col.id === "title") return stripLegacyPlaceholderText(req.title);
  if (col.id === "dueDate") return String(req.dueDate || "").trim();
  if (col.id === "priority") {
    const p = String(req.priority || "").trim().toUpperCase();
    if (p === "HIGH" || p === "높음") return "높음";
    if (p === "MEDIUM" || p === "중간") return "중간";
    if (p === "LOW" || p === "낮음") return "낮음";
    return String(req.priority || "").trim();
  }
  if (col.id === "status") {
    const s = String(req.status || "").trim().toUpperCase();
    if (s === "TODO" || s === "대기중") return "대기중";
    if (s === "IN_PROGRESS" || s === "진행중" || s === "검토중") return "진행중";
    if (s === "DONE" || s === "완료" || s === "검토완료") return "완료";
    return String(req.status || "").trim();
  }
  if (col.id === "assignees") {
    return (req.assignees || [])
      .map((a) => a.name.trim())
      .filter(Boolean)
      .join(", ");
  }

  let raw =
    req.customColumns?.[col.id] !== undefined
      ? req.customColumns?.[col.id]
      : col.label && req.customColumns?.[col.label] !== undefined
        ? req.customColumns?.[col.label]
        : (req as any)[col.id];

  // Fallback for 순번 (custom_index) stored under alternate key
  if (
    (raw === undefined || raw === null || String(raw).trim() === "") &&
    (col.id === "custom_index" || (col.label && col.label.replace(/\s+/g, "") === "순번"))
  ) {
    raw =
      req.customColumns?.custom_index ??
      req.customColumns?.["순번"] ??
      (req as any).custom_index;
  }

  // Fallback for WBS auto-extraction column (col.type === "wbs")
  if (
    (raw === undefined || raw === null || String(raw).trim() === "") &&
    col.type === "wbs" &&
    col.wbsLinkedColId
  ) {
    const linkedRaw =
      req.customColumns?.[col.wbsLinkedColId] ?? (req as any)[col.wbsLinkedColId] ?? "";
    const linkedStr = String(linkedRaw).trim();
    if (linkedStr) {
      raw = linkedStr.slice(0, 3);
    }
  }

  if (raw === undefined || raw === null) return "";
  if (typeof raw === "object") return "";
  const str = stripLegacyPlaceholderText(raw);

  if (col.type === "checkbox" || col.id === "apply" || col.id === "checkbox") {
    const upper = str.toUpperCase();
    return upper === "O" ||
      upper === "[O]" ||
      upper === "[X]" ||
      upper === "TRUE" ||
      upper === "1" ||
      upper === "Y" ||
      upper === "CHECKED" ||
      upper === "선택"
      ? "O"
      : "";
  }
  return str;
}

/**
 * Normalizes numeric/currency/date/ratio/checkbox strings so "₩1,200,000" and "1200000",
 * "[X]" and "[O]", "2024.03.15" and "2024-03-15", or "12.5%" and "0.125" compare equal without false-positive diffs
 */
export function areCellValuesEquivalent(valA: string, valB: string, col?: Column): boolean {
  const normalizeChecklistTokens = (s: string) =>
    stripLegacyPlaceholderText(s)
      .replace(/\r\n/g, "\n")
      .replace(/\[\s*[xXoO✓✔]\s*\]/g, "[O]")
      .trim();

  const a = normalizeChecklistTokens(String(valA ?? ""));
  const b = normalizeChecklistTokens(String(valB ?? ""));
  if (a === b) return true;

  // Checkbox equivalence: App may store "X", "[X]", "false", "" while Excel has "O", "[O]", ""
  const colId = (col?.id || "").toLowerCase();
  const colLabel = (col?.label || "").replace(/\s+/g, "").toLowerCase();
  if (
    col?.type === "checkbox" ||
    colId === "apply" ||
    colId === "checkbox" ||
    colLabel === "적용" ||
    colLabel === "선택"
  ) {
    const isCheckedToken = (s: string) => {
      const u = s.toUpperCase();
      return (
        u === "O" ||
        u === "[O]" ||
        u === "TRUE" ||
        u === "1" ||
        u === "Y" ||
        u === "CHECKED" ||
        u === "선택" ||
        u === "☑" ||
        u === "✓"
      );
    };
    const isUncheckedToken = (s: string) => {
      const u = s.toUpperCase();
      return (
        u === "" ||
        u === "-" ||
        u === "—" ||
        u === "X" ||
        u === "FALSE" ||
        u === "0" ||
        u === "N" ||
        u === "미적용" ||
        u === "☐"
      );
    };
    if ((isCheckedToken(a) && isCheckedToken(b)) || (isUncheckedToken(a) && isUncheckedToken(b))) {
      return true;
    }
  }

  const isEmptyOrDash = (s: string) => s === "" || s === "-" || s === "—";
  if (isEmptyOrDash(a) && isEmptyOrDash(b)) return true;

  const isZeroStr = (s: string) => {
    const stripped = s.replace(/[₩$€£¥원,\s%▲▼△▽+]/g, "");
    return stripped !== "" && !isNaN(Number(stripped)) && Math.abs(Number(stripped)) < 0.0001;
  };

  // In numeric/amount columns (or when Excel exports empty numeric cells as 0), treat empty/dash and "0" / "0.0" as equivalent
  const isIdentifierCol =
    colId === "id" ||
    colId === "custom_index" ||
    colId === "serial_number" ||
    colLabel === "순번" ||
    colLabel === "req.id";

  if (!isIdentifierCol && ((isEmptyOrDash(a) && isZeroStr(b)) || (isZeroStr(a) && isEmptyOrDash(b)))) {
    return true;
  }

  // Date equivalence: "2024. 03. 15", "2024/3/15", "2024-03-15 00:00:00" -> "2024-03-15"
  const normalizeDateStr = (s: string): string | null => {
    const clean = s.replace(/\s+\d{1,2}:\d{2}(:\d{2})?.*$/, "").trim();
    const m1 = clean.match(/^(\d{4})[-./년\s]+(\d{1,2})(?:[-./월\s]+(\d{1,2})일?)?$/);
    if (m1) {
      const yyyy = m1[1];
      const mm = m1[2].padStart(2, "0");
      const dd = m1[3] ? m1[3].padStart(2, "0") : "01";
      return `${yyyy}-${mm}-${dd}`;
    }
    return null;
  };

  const dateA = normalizeDateStr(a);
  const dateB = normalizeDateStr(b);
  if (dateA && dateB && dateA === dateB) {
    return true;
  }

  // Strip currency, triangle arrows, and formatting symbols for numeric / percentage comparison
  const parseSignedNum = (s: string): number => {
    const isNeg = s.includes("▼") || s.includes("▽") || s.startsWith("-");
    const clean = s
      .replace(/[₩$€£¥원달러,\s%▲▼△▽+]/g, "")
      .replace(/^(USD|KRW|EUR|JPY|GBP)/i, "")
      .trim();
    if (clean === "" || isNaN(Number(clean)) || /^\d{4}-\d{2}(-\d{2})?$/.test(clean)) {
      return NaN;
    }
    const n = Number(clean);
    return isNeg && n > 0 ? -n : n;
  };

  const numA = parseSignedNum(a);
  const numB = parseSignedNum(b);

  if (!isNaN(numA) && !isNaN(numB)) {
    if (Math.abs(numA - numB) < 0.01) {
      return true;
    }
    // Ratio / percentage scale equivalence (e.g. Excel COM returns 0.125 for 12.5% while App stores "12.5%" or "12.5")
    const isRatioLike =
      a.includes("%") ||
      b.includes("%") ||
      colId === "ratio" ||
      colId.startsWith("ratio_") ||
      colId === "diff_rate";
    if (isRatioLike) {
      if (Math.abs(numA * 100 - numB) < 0.15 || Math.abs(numA - numB * 100) < 0.15) {
        return true;
      }
    }

    // Integer vs Decimal display/formula rounding equivalence:
    // - Case A: App displays integer (285829) while Excel formula yields decimal (285829.11)
    // - Case B: App stores decimal (1486.4) while Excel displays/exports rounded integer (1486)
    if (!isIdentifierCol && !isRatioLike) {
      const oneIsInteger = Number.isInteger(numA) || Number.isInteger(numB);
      if (
        (oneIsInteger && Math.round(numA) === Math.round(numB)) ||
        (oneIsInteger && Math.abs(numA - numB) <= 0.55) ||
        (Math.max(Math.abs(numA), Math.abs(numB)) >= 100 && Math.abs(numA - numB) < 1.0)
      ) {
        return true;
      }
    }
  }

  return false;
}

const DEFAULT_TEMPLATE_BG_HEX = new Set([
  "",
  "#FFFFFF",
  "#F8FAFC",
  "#F1F5F9",
  "#E2E8F0",
  "#CBD5E1",
  "#EFF6FF",
  "#EEF2FF",
  "#E0E7FF",
  "#CCFBF1",
  "#DCE6F2",
  "#000000",
]);

const DEFAULT_TEMPLATE_FONT_HEX = new Set([
  "",
  "#000000",
  "#1E293B",
  "#0F172A",
  "#334155",
  "#475569",
  "#64748B",
  "#94A3B8",
  "#1E1B4B",
]);

function softBlendHexWithWhite(hexColor?: string, blendRatio: number = 0.82): string {
  if (!hexColor) return "";
  const clean = hexColor.replace("#", "").trim();
  if (clean.length !== 6) return hexColor.toUpperCase();
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (isNaN(r) || isNaN(g) || isNaN(b)) return hexColor.toUpperCase();
  const nr = Math.round(r * (1 - blendRatio) + 255 * blendRatio);
  const ng = Math.round(g * (1 - blendRatio) + 255 * blendRatio);
  const nb = Math.round(b * (1 - blendRatio) + 255 * blendRatio);
  const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, "0").toUpperCase();
  return `#${toHex(nr)}${toHex(ng)}${toHex(nb)}`;
}

/**
 * Filters out default export template styles (zebra striping, dimmed row gray font,
 * summary col bold, LV.1 row bold, soft-blended column fill) so only genuine user
 * formatting edits in Excel trigger FORMAT_UPDATE diffs.
 */
export function sanitizeExtractedExcelStyle(
  excelStyle: ComCellStyle | undefined,
  appReq: Requirement | undefined,
  col: Column,
  subTabId: string
): ComCellStyle | undefined {
  if (!excelStyle) return undefined;
  const appStyle = getRequirementCellStyle(appReq, col.id);

  let bgColor = (excelStyle.bgColor || "").toUpperCase();
  if (DEFAULT_TEMPLATE_BG_HEX.has(bgColor)) {
    bgColor = "";
  } else if (col.backgroundColor && col.backgroundColor !== "transparent") {
    const colSoft88 = softBlendHexWithWhite(col.backgroundColor, 0.88);
    const colSoft76 = softBlendHexWithWhite(col.backgroundColor, 0.76);
    if (
      bgColor === col.backgroundColor.toUpperCase() ||
      bgColor === colSoft88 ||
      bgColor === colSoft76
    ) {
      bgColor = "";
    }
  }
  if (bgColor && appStyle.bgColor) {
    const appSoft82 = softBlendHexWithWhite(appStyle.bgColor, 0.82);
    if (bgColor === appSoft82) {
      bgColor = appStyle.bgColor.toUpperCase();
    }
  }

  let textColor = (excelStyle.textColor || "").toUpperCase();
  if (DEFAULT_TEMPLATE_FONT_HEX.has(textColor)) {
    textColor = "";
  }

  // 사용자 요청: 엑셀의 굵기(bold)는 원본/추출 엑셀 간 폰트 렌더링 및 템플릿(LV.1 등) 기본 적용으로 인해
  // 불필요한 차이로 오탐되므로, 차이 식별에서 완전히 제외합니다.
  const strike = Boolean(excelStyle.strike);

  if (!bgColor && !textColor && !strike) {
    return undefined;
  }

  return {
    bgColor: bgColor || undefined,
    textColor: textColor || undefined,
    strike: strike || undefined,
  };
}

/**
 * Extracts cell style from Requirement for a given column
 */
export function getRequirementCellStyle(req: Requirement | undefined, colId: string): ComCellStyle {
  if (!req) return {};
  const bgColor = req.cellColors?.[colId] || undefined;
  const runs = req.richText?.[colId] || [];
  // Check if there is a full-cell run (start === undefined or covers whole text)
  const fullRun = runs.find((r) => r.start === undefined && r.end === undefined) || runs[0];
  return {
    bgColor: bgColor ? bgColor.toUpperCase() : undefined,
    textColor: fullRun?.color ? fullRun.color.toUpperCase() : undefined,
    strike: fullRun?.strike ? true : undefined,
  };
}

export function areCellStylesEquivalent(styleA?: ComCellStyle, styleB?: ComCellStyle): boolean {
  const bgA = (styleA?.bgColor || "").toUpperCase();
  const bgB = (styleB?.bgColor || "").toUpperCase();
  const tcA = (styleA?.textColor || "").toUpperCase();
  const tcB = (styleB?.textColor || "").toUpperCase();
  const strikeA = Boolean(styleA?.strike);
  const strikeB = Boolean(styleB?.strike);

  // 굵기(bold)는 엑셀 템플릿(LV.1 행 등) 서식 차이로 인한 오탐 방지를 위해 비교에서 완전히 제외
  return bgA === bgB && tcA === tcB && strikeA === strikeB;
}

/**
 * Applies Shared Workbook ('통합 문서 공유') properties and enforces Pretendard font (>= 11pt)
 * across all visible worksheets in an ExcelJS Workbook.
 */
export function applyWorkbookSharedAndPretendardDefaults(workbook: ExcelJS.Workbook): void {
  try {
    workbook.calcProperties.fullCalcOnLoad = false;
    (workbook as any).properties = {
      ...(workbook.properties || {}),
      shared: true,
      trackChanges: true,
    };
    workbook.company = "통합 문서 공유 (Shared Workbook)";

    workbook.eachSheet((ws) => {
      if (ws.name === "_APP_META") return;
      ws.eachRow({ includeEmpty: false }, (row) => {
        row.eachCell({ includeEmpty: false }, (cell) => {
          const curFont = cell.font || {};
          const curSize = typeof curFont.size === "number" ? curFont.size : 11;
          cell.font = {
            ...curFont,
            name: "Pretendard",
            size: Math.max(11, curSize),
          };
        });
      });
    });
  } catch (err) {
    console.warn("Failed to apply shared workbook and Pretendard defaults:", err);
  }
}

/**
 * Compacts a snapshot before embedding into _APP_META so the hidden metadata sheet stays lightweight and fast in Excel
 */
function compactSnapshotForMetaSheet(snapshot: ExcelExportSnapshot): ExcelExportSnapshot {
  return {
    snapshotId: snapshot.snapshotId,
    tabId: snapshot.tabId,
    exportedAt: snapshot.exportedAt,
    workbookName: snapshot.workbookName,
    sheets: (snapshot.sheets || []).map((sh) => ({
      subTabId: sh.subTabId,
      sheetName: sh.sheetName,
      columns: (sh.columns || []).map((c) => ({
        id: c.id,
        label: c.label,
        type: c.type,
        isCustom: c.isCustom,
        isFormula: c.isFormula || Boolean((c as any).formula),
        formula: (c as any).formula,
      })),
      requirements: (sh.requirements || []).map((r) => ({
        id: r.id,
        title: stripLegacyPlaceholderText(r.title),
        priority: r.priority,
        status: r.status,
        dueDate: r.dueDate,
        assignees: (r.assignees || []).map((a) => ({ id: a.id, name: a.name, avatarUrl: "" })),
        indent: r.indent,
        customColumns: r.customColumns ? { ...r.customColumns } : {},
        cellColors: r.cellColors,
        richText: r.richText,
      })),
    })),
  };
}

/**
 * Embeds the hidden _APP_META worksheet into an ExcelJS Workbook during export
 * so that pywin32 COM extraction can always recover the exact Base Snapshot from the Excel file itself.
 */
export function embedAppMetaSheetInWorkbook(
  workbook: ExcelJS.Workbook,
  snapshot: ExcelExportSnapshot
): void {
  try {
    applyWorkbookSharedAndPretendardDefaults(workbook);

    const existing = workbook.getWorksheet("_APP_META");
    if (existing) {
      workbook.removeWorksheet(existing.id);
    }

    const metaSheet = workbook.addWorksheet("_APP_META", {
      state: "veryHidden",
    });

    metaSheet.getCell("A1").value = "CHUNK_INDEX";
    metaSheet.getCell("B1").value = "JSON_PAYLOAD";
    metaSheet.getCell("C1").value = "WORKBOOK_SHARED_MODE";
    metaSheet.getCell("C2").value = "SHARED_WORKBOOK_ENABLED";

    const compactSnap = compactSnapshotForMetaSheet(snapshot);
    const jsonStr = JSON.stringify(compactSnap);
    const chunkSize = 28000; // Safe below Excel's 32,767 char per cell limit
    const totalChunks = Math.ceil(jsonStr.length / chunkSize);

    for (let i = 0; i < totalChunks; i++) {
      const chunk = jsonStr.slice(i * chunkSize, (i + 1) * chunkSize);
      const row = metaSheet.getRow(i + 2);
      row.getCell(1).value = i;
      row.getCell(2).value = chunk;
    }
  } catch (err) {
    console.warn("Failed to embed _APP_META worksheet:", err);
  }
}

/**
 * Builds a simulated ComExtractedWorkbook from an ExcelExportSnapshot for the interactive simulator
 */
export function buildComWorkbookFromSnapshot(
  snapshot: ExcelExportSnapshot,
  workbookName: string
): ComExtractedWorkbook {
  const sheets: ComExtractedSheet[] = snapshot.sheets.map((sh) => {
    const cols = sh.columns;
    const headerRow0 = [sh.sheetName, ...Array(Math.max(0, cols.length - 1)).fill("")];
    const headerRow1 = [`출력일자: ${snapshot.exportedAt.slice(0, 10)}`, ...Array(Math.max(0, cols.length - 1)).fill("")];
    const headerRow2 = Array(cols.length).fill("");
    const sumRow3 = ["∑ 합계", ...Array(Math.max(0, cols.length - 1)).fill("")];
    const groupRow4 = cols.map((c) => c.label);
    const colHeaderRow5 = cols.map((c) => c.label);

    const rows: (string | number)[][] = [
      headerRow0,
      headerRow1,
      headerRow2,
      sumRow3,
      groupRow4,
      colHeaderRow5,
    ];

    const cellStyles: Record<string, ComCellStyle> = {};

    sh.requirements.forEach((req, rIdx) => {
      const gridRowIdx = 6 + rIdx;
      const rowVals = cols.map((col, cIdx) => {
        const st = getRequirementCellStyle(req, col.id);
        if (st.bgColor || st.textColor || st.bold || st.strike) {
          cellStyles[`${gridRowIdx}_${cIdx}`] = st;
        }
        return getCanonicalCellValue(req, col as Column);
      });
      rows.push(rowVals);
    });

    return {
      sheetName: sh.sheetName,
      startRow: 1,
      startCol: 1,
      rows,
      cellStyles,
    };
  });

  return {
    status: "success",
    workbookName,
    fullName: `C:\\Users\\Engineer\\Desktop\\${workbookName}`,
    metaSnapshot: snapshot,
    sheets,
  };
}

/**
 * Parses an .xlsx binary buffer (from disk or file input) directly into a ComExtractedWorkbook
 * using ExcelJS, recovering both cell edits and embedded _APP_META snapshot.
 */
export async function parseExcelFileBufferToComWorkbook(
  buffer: ArrayBuffer | Uint8Array,
  workbookName: string,
  fullPath?: string
): Promise<ComExtractedWorkbook> {
  try {
    const workbook = new ExcelJS.Workbook();
    const arrayBuf: ArrayBuffer =
      buffer instanceof Uint8Array
        ? (buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer)
        : buffer;
    await workbook.xlsx.load(arrayBuf);

    let metaSnapshot: ExcelExportSnapshot | null = null;
    const metaSheet = workbook.getWorksheet("_APP_META");
    if (metaSheet) {
      const chunks: string[] = [];
      metaSheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
        if (rowNumber === 1) return;
        const val = row.getCell(2).value;
        if (val !== null && val !== undefined) {
          chunks.push(String(val));
        }
      });
      if (chunks.length > 0) {
        try {
          metaSnapshot = JSON.parse(chunks.join(""));
        } catch {}
      }
    }

    const extractCellText = (cellVal: any): string | number => {
      if (cellVal === null || cellVal === undefined) return "";
      if (cellVal instanceof Date) {
        return cellVal.toISOString().slice(0, 10);
      }
      if (typeof cellVal === "boolean") {
        return cellVal ? "O" : "";
      }
      if (typeof cellVal === "number") {
        return Number.isInteger(cellVal) ? cellVal : Number(cellVal.toFixed(6));
      }
      if (typeof cellVal === "object") {
        if ("result" in cellVal && cellVal.result !== undefined && cellVal.result !== null) {
          if (typeof cellVal.result === "object" && "error" in cellVal.result) {
            return "";
          }
          return extractCellText(cellVal.result);
        }
        if ("richText" in cellVal && Array.isArray(cellVal.richText)) {
          return cellVal.richText.map((t: any) => String(t.text || "")).join("");
        }
        if ("text" in cellVal) {
          return String(cellVal.text || "");
        }
        if ("formula" in cellVal) {
          return "";
        }
        return "";
      }
      return String(cellVal);
    };

    const sheets: ComExtractedSheet[] = [];
    workbook.eachSheet((ws) => {
      const sName = String(ws.name || "");
      if (sName === "_APP_META" || sName.includes("노트")) return;

      const rowCount = Math.min(ws.rowCount || 0, 2500);
      const colCount = Math.min(ws.columnCount || 0, 60);
      if (rowCount === 0 || colCount === 0) return;

      const rows: (string | number)[][] = [];
      const cellStyles: Record<string, ComCellStyle> = {};
      let lastNonEmptyRowIdx = -1;

      for (let r = 1; r <= rowCount; r++) {
        const rowObj = ws.getRow(r);
        const rowVals: (string | number)[] = [];
        let hasVal = false;
        for (let c = 1; c <= colCount; c++) {
          const cell = rowObj.getCell(c);
          // For vertically or horizontally merged cells, ExcelJS copies the master value into all merged cells.
          // To match Excel COM behavior (where only the top-left master cell holds the value),
          // if cell.isMerged and cell.address !== cell.master.address, treat subordinate merged header cells appropriately:
          let v: string | number = "";
          if (cell.isMerged && cell.master && cell.address !== cell.master.address) {
            // Keep column label in header rows 5 & 6 so both rows have the label for 100% reliable column mapping!
            if (r === 5 || r === 6) {
              v = extractCellText(cell.master.value);
            } else {
              v = "";
            }
          } else {
            v = extractCellText(cell.value);
          }
          if (v !== "") hasVal = true;
          rowVals.push(v);

          if (r >= 5) {
            const fill = cell.fill as any;
            let bgColor: string | undefined;
            if (fill && fill.type === "pattern" && fill.pattern === "solid" && fill.fgColor?.argb) {
              const argb = String(fill.fgColor.argb).toUpperCase();
              const hex = `#${argb.length === 8 ? argb.slice(2) : argb}`;
              if (!DEFAULT_TEMPLATE_BG_HEX.has(hex)) {
                bgColor = hex;
              }
            }
            const font = cell.font;
            let textColor: string | undefined;
            if (font?.color?.argb) {
              const argb = String(font.color.argb).toUpperCase();
              const hex = `#${argb.length === 8 ? argb.slice(2) : argb}`;
              if (!DEFAULT_TEMPLATE_FONT_HEX.has(hex)) {
                textColor = hex;
              }
            }
            const strike = Boolean(font?.strike);
            // 사용자 요청: 굵기(bold)는 차이 식별에서 완전히 제외하므로 추출하지 않음
            if (bgColor || textColor || strike) {
              cellStyles[`${r - 1}_${c - 1}`] = {
                bgColor,
                textColor,
                strike: strike || undefined,
              };
            }
          }
        }
        if (hasVal) lastNonEmptyRowIdx = r - 1;
        rows.push(rowVals);
      }

      const trimmedRows = lastNonEmptyRowIdx >= 0 ? rows.slice(0, lastNonEmptyRowIdx + 1) : [];
      sheets.push({
        sheetName: sName,
        startRow: 1,
        startCol: 1,
        rows: trimmedRows,
        cellStyles,
      });
    });

    return {
      status: "success",
      workbookName,
      fullName: fullPath || workbookName,
      metaSnapshot,
      sheets,
    };
  } catch (err: any) {
    return {
      status: "error",
      workbookName,
      sheets: [],
      message: `엑셀 파일 파싱 실패: ${err?.message || String(err)}`,
    };
  }
}

/**
 * Reads a saved .xlsx file directly from disk via Tauri native fs and parses it into ComExtractedWorkbook
 */
export async function tryReadSavedExcelFileFromDisk(
  filePath: string
): Promise<ComExtractedWorkbook | null> {
  if (!filePath || !filePath.trim()) return null;
  // @ts-ignore
  const isTauri = Boolean(window.__TAURI_INTERNALS__ || window.__TAURI_IPC__ || window.__TAURI__);
  if (!isTauri) return null;

  try {
    const { invoke } = await import("@tauri-apps/api/core");
    const exists: boolean = await invoke("check_file_exists_native", { path: filePath });
    if (!exists) return null;
    const rawBytes: number[] = await invoke("read_file_direct", { path: filePath });
    if (!rawBytes || rawBytes.length === 0) return null;
    const uint8 = new Uint8Array(rawBytes);
    const wbName = filePath.split(/[\\/]/).pop() || filePath;
    const parsed = await parseExcelFileBufferToComWorkbook(uint8, wbName, filePath);
    if (parsed.status === "success" && parsed.sheets.length > 0) {
      return parsed;
    }
  } catch (e) {
    console.warn("tryReadSavedExcelFileFromDisk error:", e);
  }
  return null;
}

/**
 * Saves the export snapshot to Tauri backend, Express backend, and localStorage.
 * IMPORTANT: Never writes an unedited snapshot into 'excel_open_com_*' so unedited export data
 * can never shadow or overwrite live user edits in MS Excel!
 */
export async function saveExportSnapshotEverywhere(
  dbPath: string | undefined,
  snapshot: ExcelExportSnapshot,
  workbookName: string,
  savedFilePath?: string
): Promise<void> {
  const compactSnap = compactSnapshotForMetaSheet(snapshot);
  const snapshotJson = JSON.stringify(compactSnap);
  try {
    localStorage.setItem(`excel_export_snapshot_${snapshot.tabId}_latest`, snapshotJson);
    localStorage.setItem(
      `excel_export_snapshot_${snapshot.tabId}_${snapshot.snapshotId}`,
      snapshotJson
    );
    // Clean up any legacy unedited COM cache that could shadow real Excel files
    localStorage.removeItem(`excel_open_com_${workbookName}`);
    const listRaw = localStorage.getItem("excel_open_com_list");
    if (listRaw) {
      const list: string[] = JSON.parse(listRaw);
      const filtered = list.filter((item) => item.startsWith("[시뮬레이터]"));
      localStorage.setItem("excel_open_com_list", JSON.stringify(filtered));
    }
    if (savedFilePath && savedFilePath.trim()) {
      localStorage.setItem(`excel_last_exported_path_${snapshot.tabId}`, savedFilePath.trim());
      localStorage.setItem(`excel_last_exported_path_by_name_${workbookName}`, savedFilePath.trim());
    }
  } catch {}

  // @ts-ignore
  const isTauri = Boolean(window.__TAURI_INTERNALS__ || window.__TAURI_IPC__ || window.__TAURI__);
  if (isTauri) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("save_excel_export_snapshot", {
        dbPath: dbPath || "",
        tabId: snapshot.tabId,
        snapshotId: snapshot.snapshotId,
        snapshotJson,
      });
      return;
    } catch (e) {
      console.warn("Tauri save_excel_export_snapshot fallback:", e);
    }
  }

  try {
    await fetch("/api/excel-com/save-snapshot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tabId: snapshot.tabId,
        snapshotId: snapshot.snapshotId,
        snapshot: compactSnap,
      }),
    });
  } catch {}
}

/**
 * Loads the Base Snapshot for a given tabId and optional snapshotId
 */
export async function loadExportSnapshotFromBackend(
  dbPath: string | undefined,
  tabId: string,
  snapshotId?: string
): Promise<ExcelExportSnapshot | null> {
  // @ts-ignore
  const isTauri = Boolean(window.__TAURI_INTERNALS__ || window.__TAURI_IPC__ || window.__TAURI__);
  if (isTauri) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const raw: string = await invoke("load_excel_export_snapshot", {
        dbPath: dbPath || "",
        tabId,
        snapshotId: snapshotId || null,
      });
      if (raw && raw !== "null") {
        return JSON.parse(raw);
      }
    } catch {}
  }

  try {
    const res = await fetch("/api/excel-com/load-snapshot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tabId, snapshotId }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.snapshot) return data.snapshot;
    }
  } catch {}

  try {
    if (snapshotId) {
      const byId = localStorage.getItem(`excel_export_snapshot_${tabId}_${snapshotId}`);
      if (byId) return JSON.parse(byId);
    }
    const latest = localStorage.getItem(`excel_export_snapshot_${tabId}_latest`);
    if (latest) return JSON.parse(latest);
  } catch {}

  return null;
}

/**
 * Lists currently open Excel workbooks from Windows COM (pywin32 / PowerShell) + saved disk file + simulator
 */
export async function listOpenExcelWorkbooks(
  currentTabId: string,
  currentSheetLabel: string,
  currentSheetsData: SheetSnapshotData[]
): Promise<{
  comAvailable: boolean;
  excelRunning: boolean;
  workbooks: OpenExcelWorkbookInfo[];
  message?: string;
}> {
  let nativeWorkbooks: OpenExcelWorkbookInfo[] = [];
  let comAvailable = false;
  let excelRunning = false;
  let message = "";

  // @ts-ignore
  const isTauri = Boolean(window.__TAURI_INTERNALS__ || window.__TAURI_IPC__ || window.__TAURI__);
  if (isTauri) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const rawStr: string = await invoke("list_open_excel_workbooks");
      const parsed = JSON.parse(rawStr);
      if (parsed.status === "success" && Array.isArray(parsed.workbooks)) {
        nativeWorkbooks = parsed.workbooks.map((wb: any) => ({
          ...wb,
          isSimulatedMemory: false,
        }));
        comAvailable = Boolean(parsed.comAvailable);
        excelRunning = Boolean(parsed.excelRunning);
        message = parsed.message || "";
      }
    } catch (e) {
      message = String(e);
    }

    // Also check if the last exported .xlsx file for this tab exists on disk (in case user saved & closed Excel)
    try {
      const lastDiskPath = localStorage.getItem(`excel_last_exported_path_${currentTabId}`);
      if (lastDiskPath) {
        const { invoke } = await import("@tauri-apps/api/core");
        const exists: boolean = await invoke("check_file_exists_native", { path: lastDiskPath });
        if (exists) {
          const diskFileName = lastDiskPath.split(/[\\/]/).pop() || lastDiskPath;
          const alreadyListed = nativeWorkbooks.some(
            (w) =>
              w.name.toLowerCase() === diskFileName.toLowerCase() ||
              (w.fullName && w.fullName.toLowerCase() === lastDiskPath.toLowerCase())
          );
          if (!alreadyListed) {
            nativeWorkbooks.push({
              name: diskFileName,
              fullName: lastDiskPath,
              sheetNames: currentSheetsData.map((s) => s.sheetName),
              hasMetaSheet: true,
              metaPreview: {
                tabId: currentTabId,
              },
              isSimulatedMemory: false,
            });
          } else {
            // Remember full disk path for this workbook name
            localStorage.setItem(`excel_last_exported_path_by_name_${diskFileName}`, lastDiskPath);
          }
        }
      }
    } catch {}
  } else {
    try {
      const res = await fetch("/api/excel-com/list-workbooks");
      if (res.ok) {
        const parsed = await res.json();
        if (Array.isArray(parsed.workbooks)) {
          nativeWorkbooks = parsed.workbooks.map((wb: any) => ({
            ...wb,
            isSimulatedMemory: Boolean(wb.isSimulatedMemory),
          }));
          comAvailable = true;
          excelRunning = nativeWorkbooks.length > 0;
        }
      }
    } catch {}
  }

  // Only include dedicated simulator sandbox workbooks (prefixed with [시뮬레이터])
  const dateStr = new Date().toISOString().slice(0, 10);
  const simWbName = `[시뮬레이터]_${currentSheetLabel}_DRM작업본_${dateStr}.xlsx`;
  if (currentSheetsData.length > 0) {
    let simWb: ComExtractedWorkbook | null = null;
    try {
      const existingSimRaw = localStorage.getItem(`excel_open_com_${simWbName}`);
      if (existingSimRaw) {
        simWb = JSON.parse(existingSimRaw);
      }
    } catch {}

    if (!simWb) {
      const baseSnap: ExcelExportSnapshot = {
        snapshotId: `SNAP-SIM-${Date.now()}`,
        tabId: currentTabId,
        exportedAt: new Date(Date.now() - 3600 * 1000).toISOString(),
        workbookName: simWbName,
        sheets: JSON.parse(JSON.stringify(currentSheetsData)),
      };
      simWb = buildComWorkbookFromSnapshot(baseSnap, simWbName);
      if (simWb.sheets.length > 0 && simWb.sheets[0].rows.length > 6) {
        const firstSheet = simWb.sheets[0];
        const headerRow = firstSheet.rows[5] || [];
        const titleColIdx = headerRow.findIndex(
          (h) =>
            String(h).includes("제목") ||
            String(h).includes("품명") ||
            String(h).includes("항목") ||
            String(h).includes("내용")
        );
        const targetCol = titleColIdx >= 0 ? titleColIdx : Math.min(1, headerRow.length - 1);
        if (targetCol >= 0 && firstSheet.rows[6]) {
          const origVal = String(firstSheet.rows[6][targetCol] || "");
          if (!origVal.includes("[외부엑셀 검토완료]")) {
            firstSheet.rows[6][targetCol] = `${origVal} [외부엑셀 검토완료]`.trim();
          }
          firstSheet.cellStyles = firstSheet.cellStyles || {};
          firstSheet.cellStyles[`6_${targetCol}`] = {
            bgColor: "#FEF08A",
            textColor: "#1D4ED8",
          };
        }
      }
      try {
        localStorage.setItem(`excel_open_com_${simWbName}`, JSON.stringify(simWb));
      } catch {}
    }

    nativeWorkbooks.push({
      name: simWbName,
      fullName: `C:\\Users\\Engineer\\Desktop\\${simWbName} (MS Excel COM 가상 시뮬레이터)`,
      sheetNames: (simWb.sheets || []).map((s) => s.sheetName),
      hasMetaSheet: true,
      metaPreview: simWb.metaSnapshot
        ? {
            snapshotId: simWb.metaSnapshot.snapshotId,
            tabId: simWb.metaSnapshot.tabId,
            exportedAt: simWb.metaSnapshot.exportedAt,
          }
        : null,
      isSimulatedMemory: true,
    });
  }

  return {
    comAvailable: true,
    excelRunning: nativeWorkbooks.some((w) => !w.isSimulatedMemory) || excelRunning,
    workbooks: nativeWorkbooks,
    message,
  };
}

/**
 * Extracts the full workbook content from MS Excel COM (RAM), saved .xlsx disk file, or simulator store
 */
export async function extractOpenExcelWorkbookCom(
  workbookName: string,
  forceSimulated?: boolean,
  knownFullPath?: string,
  currentTabId?: string
): Promise<ComExtractedWorkbook> {
  const isSimName = workbookName.startsWith("[시뮬레이터]") || Boolean(forceSimulated);

  // 1. If it's a real Excel workbook in Tauri on Windows, query native COM bridge FIRST (< 20ms bulk Value read)
  // @ts-ignore
  const isTauri = Boolean(window.__TAURI_INTERNALS__ || window.__TAURI_IPC__ || window.__TAURI__);
  let comErrorMsg = "";

  if (!isSimName && isTauri) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const rawStr: string = await invoke("extract_open_excel_com", {
        workbookName,
      });
      const parsed = JSON.parse(rawStr);
      if (
        parsed &&
        parsed.status === "success" &&
        Array.isArray(parsed.sheets) &&
        parsed.sheets.length > 0
      ) {
        if (parsed.fullName) {
          try {
            localStorage.setItem(`excel_last_exported_path_by_name_${workbookName}`, parsed.fullName);
          } catch {}
        }
        return parsed;
      } else if (parsed?.message) {
        comErrorMsg = parsed.message;
      }
    } catch (e) {
      comErrorMsg = String(e);
      console.warn("Native extract_open_excel_com error:", e);
    }

    // 2. If COM failed (e.g., user saved & closed Excel, or COM unavailable), read the saved .xlsx file from disk!
    const candidatePaths = [
      knownFullPath,
      localStorage.getItem(`excel_last_exported_path_by_name_${workbookName}`) || undefined,
      currentTabId ? localStorage.getItem(`excel_last_exported_path_${currentTabId}`) || undefined : undefined,
    ].filter((p): p is string => Boolean(p && p.trim() && !p.includes("가상 시뮬레이터")));

    for (const diskPath of candidatePaths) {
      const diskWb = await tryReadSavedExcelFileFromDisk(diskPath);
      if (diskWb && diskWb.status === "success" && diskWb.sheets.length > 0) {
        return diskWb;
      }
    }
  }

  // 3. Fallback to Express server endpoint (Web preview environment)
  if (!isSimName && !isTauri) {
    try {
      const res = await fetch("/api/excel-com/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workbookName }),
      });
      if (res.ok) {
        const parsed = await res.json();
        if (
          parsed &&
          parsed.status === "success" &&
          Array.isArray(parsed.sheets) &&
          parsed.sheets.length > 0
        ) {
          return parsed;
        }
      }
    } catch {}
  }

  // 4. Simulator store ONLY for simulator workbooks (or web preview)
  if (isSimName || !isTauri) {
    try {
      const localRaw = localStorage.getItem(`excel_open_com_${workbookName}`);
      if (localRaw) {
        const parsed = JSON.parse(localRaw);
        if (parsed && Array.isArray(parsed.sheets)) {
          return parsed;
        }
      }
    } catch {}
  }

  return {
    status: "error",
    workbookName,
    sheets: [],
    message:
      comErrorMsg ||
      "열려 있는 Excel 워크북 메모리에 접근할 수 없습니다. MS Excel에서 해당 파일이 열려 있는지 확인하거나 [엑셀 파일 직접 선택] 버튼을 눌러주세요.",
  };
}

/**
 * Computes the 3-Way Smart Diff for a single sheet (Base Snapshot vs Current App vs Excel COM)
 */
export function computeSingleSheetThreeWayDiff(params: {
  subTabId: string;
  sheetName: string;
  currentColumns: Column[];
  currentRequirements: Requirement[];
  baseSheetSnapshot: SheetSnapshotData | null;
  comSheet: ComExtractedSheet;
  activeLocks?: Record<string, any>;
  activeTabLockPrefix?: string;
}): SheetThreeWayDiffResult {
  const {
    subTabId,
    sheetName,
    currentColumns,
    currentRequirements,
    baseSheetSnapshot,
    comSheet,
    activeLocks = {},
    activeTabLockPrefix = "",
  } = params;

  const cellDiffs: CellDiffItem[] = [];
  const addedRows: AddedRowDiffItem[] = [];
  const deletedRows: DeletedRowDiffItem[] = [];

  const gridRows = comSheet.rows || [];
  if (gridRows.length === 0) {
    return {
      subTabId,
      sheetName,
      hasBaseSnapshot: Boolean(baseSheetSnapshot),
      cellDiffs,
      addedRows,
      deletedRows,
    };
  }

  // Helper to normalize column labels and IDs for robust cross-matching
  const normalizeKey = (str: any) =>
    String(str ?? "")
      .replace(/[\s_\-/\.()\[\]\r\n]+/g, "")
      .toLowerCase();

  const isSerialColKey = (key: string) => {
    return (
      key === "serialnumber" ||
      key === "serialno" ||
      key === "serial" ||
      key === "sn" ||
      key === "일련번호" ||
      key === "시리얼번호" ||
      key === "시리얼"
    );
  };

  const isIndexColKey = (key: string) => {
    return (
      key === "customindex" ||
      key === "순번" ||
      key === "no" ||
      key === "index" ||
      key === "구분순번"
    );
  };

  // Domain-specific header alias matching to prevent positional mis-mapping in Bulk Analysis & CE Dashboard
  const isDomainAliasMatch = (excelClean: string, colIdClean: string, colLabelClean: string): boolean => {
    if (!excelClean) return false;
    if (isSerialColKey(excelClean) && (isSerialColKey(colLabelClean) || isSerialColKey(colIdClean))) {
      return true;
    }
    if (isIndexColKey(excelClean) && (isIndexColKey(colLabelClean) || isIndexColKey(colIdClean))) {
      return true;
    }
    if (
      (excelClean === "swbscode" || excelClean === "swbs코드" || excelClean === "swbs") &&
      (colIdClean === "swbscode" || colLabelClean === "swbscode" || colLabelClean === "swbs코드")
    ) {
      return true;
    }
    if (
      (excelClean === "견적단가" || excelClean === "quoteprice") &&
      (colIdClean === "quoteprice" || colLabelClean === "견적단가")
    ) {
      return true;
    }
    if (
      (excelClean === "견적금액" || excelClean === "quoteamount") &&
      (colIdClean === "quoteamount" || colLabelClean === "견적금액")
    ) {
      return true;
    }
    return false;
  };

  const matchesColDefinition = (cleanHeader: string, col: Column): boolean => {
    if (!cleanHeader) return false;
    const normLabel = normalizeKey(col.label);
    const normId = normalizeKey(col.id);
    return (
      normLabel === cleanHeader ||
      normId === cleanHeader ||
      isDomainAliasMatch(cleanHeader, normId, normLabel)
    );
  };

  // 1. Detect header row index in COM grid:
  // - In Spreadsheet.tsx export: Row 4 (r=3) is "∑ 합계", Row 5 (r=4) & Row 6 (r=5) are a 2-row merged header, data starts at Row 7 (r=6).
  // - In bulkExcelExport.ts export: Row 4 (r=3) is the single header row, Row 5 (r=4) is "∑ 합계", data starts at Row 6 (r=5).
  let headerRowIdx = 5;
  let bestMatchScore = -1;
  for (let r = 0; r < Math.min(12, gridRows.length); r++) {
    const candidateRow = gridRows[r] || [];
    const firstCell = String(candidateRow[0] ?? "").trim();
    if (firstCell.includes("∑") || firstCell === "합계" || firstCell === "총계") continue;

    let score = 0;
    candidateRow.forEach((cellText) => {
      const clean = normalizeKey(cellText);
      if (!clean) return;
      if (currentColumns.some((c) => matchesColDefinition(clean, c))) {
        score++;
      }
    });
    if (score > bestMatchScore && score > 0) {
      bestMatchScore = score;
      headerRowIdx = r;
    }
  }

  // Determine whether headerRowIdx is the top row of a 2-row merged header (Rows 5 & 6 in Spreadsheet.tsx)
  let secondaryHeaderRowIdx = -1;
  let dataStartRowIdx = headerRowIdx + 1;

  if (headerRowIdx === 4 && gridRows.length > 5) {
    const row3First = String(gridRows[3]?.[0] ?? "").trim();
    const row5Cells = gridRows[5] || [];
    const row5First = String(row5Cells[0] ?? "").trim();
    const row5MatchesAnyHeader = row5Cells.some((cellText) =>
      currentColumns.some((c) => matchesColDefinition(normalizeKey(cellText), c))
    );
    const row5FirstIsKnownReqId =
      row5First !== "" &&
      (currentRequirements.some((r) => String(r.id).trim() === row5First) ||
        Boolean(baseSheetSnapshot?.requirements?.some((r) => String(r.id).trim() === row5First)));

    // In Spreadsheet.tsx, Row 4 (r=3) is "∑ 합계", Row 5 (r=4) & Row 6 (r=5) are merged vertically (so row5First is "" or header label),
    // and actual data rows start at Row 7 (r=6).
    if (
      !row5FirstIsKnownReqId &&
      (row3First.includes("∑") || row5First === "" || row5MatchesAnyHeader)
    ) {
      secondaryHeaderRowIdx = 5;
      dataStartRowIdx = 6;
    }
  } else if (headerRowIdx === 5 && gridRows.length > 5) {
    // Row 6 (r=5) scored highest (e.g. many grouped columns), so Row 5 (r=4) is the top half of the 2-row merged header
    secondaryHeaderRowIdx = 4;
    dataStartRowIdx = 6;
  }

  // Map Excel column index -> App Column using strict 1-to-1 multi-pass matching
  const excelColIdxToAppCol = new Map<number, Column>();
  const usedAppColIds = new Set<string>();
  let idExcelColIdx = -1;
  let titleExcelColIdx = -1;
  let fieldExcelColIdx = -1;

  const totalCols = Math.max(...gridRows.map((r) => r.length), 0);
  const excelColHeaders: string[][] = [];

  for (let cIdx = 0; cIdx < totalCols; cIdx++) {
    const rawCandidates: any[] = [];
    if (secondaryHeaderRowIdx === 5 || secondaryHeaderRowIdx === 4) {
      const bottomHeader = String(gridRows[5]?.[cIdx] ?? "").trim();
      const topHeader = String(gridRows[4]?.[cIdx] ?? "").trim();
      if (bottomHeader) {
        // Bottom row (Row 6) has the specific column header; also add combined Group+Column header if distinct,
        // but DO NOT add bare topHeader (Group name like "접수") alone when bottomHeader exists,
        // otherwise group name "접수" can substring-match "화폐(접수)" onto the wrong column!
        rawCandidates.push(bottomHeader);
        if (topHeader && topHeader !== bottomHeader) {
          rawCandidates.push(`${topHeader}${bottomHeader}`);
        }
      } else if (topHeader) {
        // Vertically merged ungrouped column where only Row 5 holds the label
        rawCandidates.push(topHeader);
      }
    } else {
      const mainH = String(gridRows[headerRowIdx]?.[cIdx] ?? "").trim();
      const prevH = headerRowIdx > 0 ? String(gridRows[headerRowIdx - 1]?.[cIdx] ?? "").trim() : "";
      if (mainH) {
        rawCandidates.push(mainH);
        if (prevH && prevH !== mainH) {
          rawCandidates.push(`${prevH}${mainH}`);
        }
      } else if (prevH) {
        rawCandidates.push(prevH);
      }
    }

    const candidateTexts = Array.from(
      new Set(
        rawCandidates
          .filter((v) => v !== null && v !== undefined && String(v).trim().length > 0)
          .map(normalizeKey)
          .filter(Boolean)
      )
    );
    excelColHeaders[cIdx] = candidateTexts;
  }

  const isCurrencyCodeOnlyCol = (col: Column): boolean => {
    const lbl = (col.label || "").replace(/\s+/g, "").toLowerCase();
    const cid = (col.id || "").toLowerCase();
    const hasNumericPriceKeyword =
      lbl.includes("단가") ||
      lbl.includes("금액") ||
      lbl.includes("원가") ||
      lbl.includes("비용") ||
      lbl.includes("가격") ||
      lbl.includes("합계") ||
      lbl.includes("총액") ||
      lbl.includes("환산") ||
      lbl.includes("추정") ||
      lbl.includes("기준");
    if (hasNumericPriceKeyword) return false;
    return (
      lbl.includes("화폐") ||
      lbl.includes("통화") ||
      cid.includes("currency") ||
      cid === "curr"
    );
  };

  const isCompatiblePartialHeaderMatch = (cleanExcelHeader: string, col: Column): boolean => {
    const normLabel = normalizeKey(col.label);
    if (!cleanExcelHeader || !normLabel) return false;
    // Prevent a currency-code column ("화폐(접수)") from substring-matching a price/amount column ("단가(접수)", "견적단가(접수화폐기준)") or vice-versa
    const excelHasPriceKeyword =
      cleanExcelHeader.includes("단가") ||
      cleanExcelHeader.includes("금액") ||
      cleanExcelHeader.includes("원가") ||
      cleanExcelHeader.includes("합계") ||
      cleanExcelHeader.includes("수량");
    const colIsCurrencyCode = isCurrencyCodeOnlyCol(col);
    if (colIsCurrencyCode && excelHasPriceKeyword) return false;
    if (
      !colIsCurrencyCode &&
      (cleanExcelHeader.startsWith("화폐") || cleanExcelHeader.startsWith("통화")) &&
      !excelHasPriceKeyword
    ) {
      return false;
    }
    return true;
  };

  const registerColMapping = (cIdx: number, col: Column) => {
    excelColIdxToAppCol.set(cIdx, col);
    usedAppColIds.add(col.id);
    if (col.id === "id" && idExcelColIdx === -1) idExcelColIdx = cIdx;
    if (col.id === "title" && titleExcelColIdx === -1) titleExcelColIdx = cIdx;
    if (col.id === "field" && fieldExcelColIdx === -1) fieldExcelColIdx = cIdx;
  };

  // Pass 1A: Exact Same-Index Match FIRST!
  // Exported Excel files write currentColumns in exact index order 0..N-1.
  // Checking currentColumns[cIdx] first prevents duplicate column names (e.g. multiple "단가", "금액", "비고") from cross-stealing each other!
  for (let cIdx = 0; cIdx < totalCols; cIdx++) {
    const samePosCol = currentColumns[cIdx];
    if (!samePosCol || usedAppColIds.has(samePosCol.id)) continue;
    const candidateTexts = excelColHeaders[cIdx] || [];
    if (candidateTexts.some((clean) => matchesColDefinition(clean, samePosCol))) {
      registerColMapping(cIdx, samePosCol);
    }
  }

  // Pass 1B: Exact / Alias Match across any remaining unused columns
  for (let cIdx = 0; cIdx < totalCols; cIdx++) {
    if (excelColIdxToAppCol.has(cIdx)) continue;
    const candidateTexts = excelColHeaders[cIdx] || [];
    for (const clean of candidateTexts) {
      if (!clean) continue;
      const matched = currentColumns.find(
        (c) => !usedAppColIds.has(c.id) && matchesColDefinition(clean, c)
      );
      if (matched) {
        registerColMapping(cIdx, matched);
        break;
      }
    }
  }

  // Pass 2: Partial / substring header match against unused App columns (checking same-index first)
  for (let cIdx = 0; cIdx < totalCols; cIdx++) {
    if (excelColIdxToAppCol.has(cIdx)) continue;
    const candidateTexts = excelColHeaders[cIdx] || [];
    for (const clean of candidateTexts) {
      if (!clean || clean.length < 2) continue;
      const samePosCol = currentColumns[cIdx];
      if (samePosCol && !usedAppColIds.has(samePosCol.id)) {
        const normLabel = normalizeKey(samePosCol.label);
        if (
          normLabel.length >= 2 &&
          isCompatiblePartialHeaderMatch(clean, samePosCol) &&
          (normLabel.includes(clean) || clean.includes(normLabel))
        ) {
          registerColMapping(cIdx, samePosCol);
          break;
        }
      }
      if (clean.length < 3) continue;
      const matched = currentColumns.find((c) => {
        if (usedAppColIds.has(c.id)) return false;
        if (!isCompatiblePartialHeaderMatch(clean, c)) return false;
        const normLabel = normalizeKey(c.label);
        const normId = normalizeKey(c.id);
        return (
          (normLabel.length >= 3 && (normLabel.includes(clean) || clean.includes(normLabel))) ||
          (normId.length >= 2 && normId === clean)
        );
      });
      if (matched) {
        registerColMapping(cIdx, matched);
        break;
      }
    }
  }

  // Pass 3: Safe positional fallback for remaining unmapped columns at index cIdx
  // (e.g. when a header cell was merged in Excel and appeared blank in COM, or user renamed the header label in Excel)
  currentColumns.forEach((col, cIdx) => {
    if (excelColIdxToAppCol.has(cIdx) || usedAppColIds.has(col.id) || cIdx >= totalCols) return;
    const candidateTexts = excelColHeaders[cIdx] || [];
    const matchesSomeOtherAppCol = candidateTexts.some((clean) =>
      currentColumns.some((otherCol) => otherCol.id !== col.id && matchesColDefinition(clean, otherCol))
    );
    if (!matchesSomeOtherAppCol) {
      registerColMapping(cIdx, col);
    }
  });

  // Build lookup maps for Base Snapshot and Current App Requirements
  const baseReqById = new Map<string, Requirement>();
  if (baseSheetSnapshot?.requirements) {
    baseSheetSnapshot.requirements.forEach((r) => {
      baseReqById.set(String(r.id).trim(), r);
      if (r.customColumns?.field) {
        baseReqById.set(`FIELD:${String(r.customColumns.field).trim()}`, r);
      }
      if (r.customColumns?.custom_index) {
        baseReqById.set(`CIDX:${String(r.customColumns.custom_index).trim()}`, r);
      }
    });
  }

  const appReqById = new Map<string, Requirement>();
  currentRequirements.forEach((r) => {
    appReqById.set(String(r.id).trim(), r);
    if (r.customColumns?.field) {
      appReqById.set(`FIELD:${String(r.customColumns.field).trim()}`, r);
    }
    if (r.customColumns?.custom_index) {
      appReqById.set(`CIDX:${String(r.customColumns.custom_index).trim()}`, r);
    }
  });

  // Identify custom_index column if present
  let customIdxExcelColIdx = -1;
  excelColIdxToAppCol.forEach((col, cIdx) => {
    if (col.id === "custom_index" && customIdxExcelColIdx === -1) {
      customIdxExcelColIdx = cIdx;
    }
  });

  // Build reverse lookup: App column ID -> Excel column index
  const appColIdToExcelColIdx = new Map<string, number>();
  excelColIdxToAppCol.forEach((col, cIdx) => {
    if (!appColIdToExcelColIdx.has(col.id)) {
      appColIdToExcelColIdx.set(col.id, cIdx);
    }
  });

  // Identify equipment / item name columns from currentColumns so row titles show 장비명 (e.g. "디젤엔진") instead of 순번 ("233")
  const equipmentNameColumns = currentColumns.filter((c) => {
    const lbl = (c.label || "").replace(/\s+/g, "").toLowerCase();
    const cid = (c.id || "").toLowerCase();
    if (
      cid === "id" ||
      cid === "custom_index" ||
      cid === "serial_number" ||
      lbl.includes("순번") ||
      lbl.includes("일련번호") ||
      lbl.includes("단가") ||
      lbl.includes("금액") ||
      lbl.includes("화폐") ||
      lbl.includes("통화") ||
      lbl.includes("수량") ||
      lbl.includes("비고") ||
      lbl.includes("코드")
    ) {
      return false;
    }
    return (
      lbl === "장비명" ||
      lbl.includes("장비명") ||
      lbl === "품명" ||
      lbl.includes("품명") ||
      lbl === "품목명" ||
      lbl.includes("항목명") ||
      lbl.includes("기자재명") ||
      lbl.includes("명칭") ||
      cid === "equip_name" ||
      cid === "item_name" ||
      cid === "part_name"
    );
  });

  const isPureNumericIndex = (s: string) => /^\d+(\.\d+)?$/.test(s.trim());
  const isGenericAutoRowTitle = (s: string) => /^(CE\s*항목|항목|ROW|REQ)\s*[-_]?\s*\d+$/i.test(s.trim());

  const getCleanRowDisplayTitle = (req: Requirement, excelRowCells?: (string | number)[]): string => {
    // 1. Prioritize explicit Equipment / Item Name columns (장비명, 품명, 항목명) from App or Excel row
    for (const eqCol of equipmentNameColumns) {
      const valFromApp = getCanonicalCellValue(req, eqCol);
      if (valFromApp && !isPureNumericIndex(valFromApp)) {
        return valFromApp;
      }
      const exIdx = appColIdToExcelColIdx.get(eqCol.id);
      if (exIdx !== undefined && excelRowCells) {
        const valFromEx = stripLegacyPlaceholderText(excelRowCells[exIdx]);
        if (valFromEx && !isPureNumericIndex(valFromEx)) {
          return valFromEx;
        }
      }
    }

    // 2. Check well-known custom column keys for equipment / item name (excluding numeric 순번)
    const directCandidates = [
      req.customColumns?.equip_name,
      req.customColumns?.item_name,
      req.customColumns?.part_name,
      req.customColumns?.["장비명"],
      req.customColumns?.["품명"],
      req.customColumns?.["항목명"],
      req.title,
      req.customColumns?.field,
      req.customColumns?.category_2,
      req.customColumns?.category_1,
    ]
      .map((v) => stripLegacyPlaceholderText(v))
      .filter((v) => Boolean(v) && !isPureNumericIndex(v));

    const nonGeneric = directCandidates.find((v) => !isGenericAutoRowTitle(v));
    if (nonGeneric) return nonGeneric;
    if (directCandidates.length > 0) return directCandidates[0];

    // 3. Fallback: scan any text column in currentColumns that has a non-numeric descriptive string
    for (const col of currentColumns) {
      if (
        col.id === "id" ||
        col.id === "custom_index" ||
        col.id === "serial_number" ||
        isCurrencyCodeOnlyCol(col) ||
        col.type === "number" ||
        col.type === "formula" ||
        col.type === "checkbox" ||
        col.type === "button"
      ) {
        continue;
      }
      const lbl = (col.label || "").replace(/\s+/g, "");
      if (lbl.includes("순번") || lbl.includes("번호") || lbl.includes("단가") || lbl.includes("금액")) {
        continue;
      }
      const v = getCanonicalCellValue(req, col);
      if (v && !isPureNumericIndex(v) && v.length >= 2) {
        return v;
      }
    }

    return req.id;
  };

  // Evaluates an App column formula (supporting both 제목열[열이름] and [열이름], SUM, AVERAGE, MIN, MAX, IFERROR, and arithmetic)
  // directly against a row's cell values (either from Excel rowCells or App Requirement) so Excel N(W8) text-omission bugs are healed
  const evaluateColumnFormulaForRow = (
    formulaStr: string | undefined,
    getCellValForCol: (refCol: Column) => string
  ): string | null => {
    if (!formulaStr || !formulaStr.trim()) return null;
    let expr = formulaStr.trim();
    if (expr.startsWith("=")) expr = expr.slice(1).trim();
    if (!expr) return null;

    const findRefCol = (rawName: string): Column | undefined => {
      const cleanName = rawName.trim();
      const normName = normalizeKey(cleanName);
      return (
        currentColumns.find((c) => c.id === cleanName || c.label === cleanName) ||
        currentColumns.find(
          (c) => normalizeKey(c.label) === normName || normalizeKey(c.id) === normName
        )
      );
    };

    const parseNumericVal = (rawVal: string): number => {
      const cleaned = String(rawVal ?? "")
        .replace(/[₩$€£¥원달러,\s%▲▼△▽+]/g, "")
        .replace(/^(USD|KRW|EUR|JPY|GBP)/i, "")
        .trim();
      if (!cleaned || isNaN(Number(cleaned))) return 0;
      return Number(cleaned);
    };

    // Case 1: Pure single-column reference (e.g. "제목열[화폐]" or "[화폐(접수)]")
    const singleRefMatch = expr.match(/^(?:[^\[]*)?\[([^\]]+)\]$/);
    if (singleRefMatch) {
      const refCol = findRefCol(singleRefMatch[1]);
      if (!refCol) return null;
      return getCellValForCol(refCol);
    }

    // Replace all 제목열[열이름] or [열이름] references with their numeric values from the row
    let hasResolvedAnyRef = false;
    const resolvedExpr = expr.replace(/(?:[^\+\-\*\/\(\)\,\s\[\]]+)?\[([^\]]+)\]/g, (_match, colName) => {
      const refCol = findRefCol(colName);
      if (!refCol) return "0";
      hasResolvedAnyRef = true;
      const valStr = getCellValForCol(refCol);
      const num = parseNumericVal(valStr);
      return String(num);
    });

    if (!hasResolvedAnyRef) return null;

    // Iteratively resolve SUM(...), AVERAGE(...), MAX(...), MIN(...), N(...), VALUE(...), IFERROR(...)
    let work = resolvedExpr;
    const fnRegex = /\b(SUM|AVERAGE|AVG|MIN|MAX|N|VALUE|IFERROR)\s*\(([^()]*)\)/i;
    let safety = 0;
    while (fnRegex.test(work) && safety < 30) {
      safety++;
      work = work.replace(fnRegex, (_m, fnNameRaw, argsStr) => {
        const fnName = String(fnNameRaw).toUpperCase();
        const parts = String(argsStr)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const evalPart = (p: string): number => {
          if (!/^[0-9.\-+*/\s]+$/.test(p)) return parseNumericVal(p);
          try {
            // eslint-disable-next-line no-new-func
            const r = Function(`"use strict"; return (${p});`)();
            return typeof r === "number" && isFinite(r) ? r : 0;
          } catch {
            return 0;
          }
        };
        const nums = parts.map(evalPart);
        if (fnName === "SUM") {
          return String(nums.reduce((a, b) => a + b, 0));
        }
        if (fnName === "AVERAGE" || fnName === "AVG") {
          return String(nums.length > 0 ? nums.reduce((a, b) => a + b, 0) / nums.length : 0);
        }
        if (fnName === "MIN") {
          return String(nums.length > 0 ? Math.min(...nums) : 0);
        }
        if (fnName === "MAX") {
          return String(nums.length > 0 ? Math.max(...nums) : 0);
        }
        if (fnName === "N" || fnName === "VALUE") {
          return String(nums[0] ?? 0);
        }
        if (fnName === "IFERROR") {
          return String(nums[0] ?? nums[1] ?? 0);
        }
        return "0";
      });
    }

    if (!/^[0-9.\-+*/()\s]+$/.test(work)) {
      return null;
    }

    try {
      // eslint-disable-next-line no-new-func
      const result = Function(`"use strict"; return (${work});`)();
      if (typeof result === "number" && isFinite(result)) {
        const rounded = Math.abs(result - Math.round(result)) < 1e-6 ? Math.round(result) : Number(result.toFixed(4));
        return String(rounded);
      }
    } catch {}
    return null;
  };

  const seenAppRowIds = new Set<string>();
  let dataRowCounter = -1;

  for (let rIdx = dataStartRowIdx; rIdx < gridRows.length; rIdx++) {
    const rowCells = gridRows[rIdx] || [];
    const firstCellStr = String(rowCells[0] ?? "").trim();

    // Skip summary/total rows or completely blank rows
    if (
      firstCellStr.includes("∑") ||
      firstCellStr === "합계" ||
      firstCellStr === "총계" ||
      rowCells.every((v) => String(v ?? "").trim() === "")
    ) {
      continue;
    }

    dataRowCounter++;

    const rawId = idExcelColIdx >= 0 ? String(rowCells[idExcelColIdx] ?? "").trim() : "";
    const rawField = fieldExcelColIdx >= 0 ? String(rowCells[fieldExcelColIdx] ?? "").trim() : "";
    const rawTitle = titleExcelColIdx >= 0 ? stripLegacyPlaceholderText(rowCells[titleExcelColIdx]) : "";
    const rawCustomIdx =
      customIdxExcelColIdx >= 0 ? String(rowCells[customIdxExcelColIdx] ?? "").trim() : "";

    let appReq: Requirement | undefined = rawId ? appReqById.get(rawId) : undefined;
    let baseReq: Requirement | undefined = rawId ? baseReqById.get(rawId) : undefined;

    if (!appReq && rawField) {
      appReq = appReqById.get(`FIELD:${rawField}`);
      baseReq = baseReq || baseReqById.get(`FIELD:${rawField}`);
    }

    if (!appReq && rawCustomIdx) {
      const byCidx = appReqById.get(`CIDX:${rawCustomIdx}`);
      if (byCidx && !seenAppRowIds.has(byCidx.id) && (!rawId || byCidx.id === rawId)) {
        appReq = byCidx;
        baseReq = baseReq || baseReqById.get(`CIDX:${rawCustomIdx}`);
      }
    }

    // Fallback match by exact title if no ID match yet
    if (!appReq && rawTitle) {
      const byTitle = currentRequirements.find(
        (r) => !seenAppRowIds.has(r.id) && stripLegacyPlaceholderText(r.title) === rawTitle
      );
      if (byTitle && (!rawId || byTitle.id === rawId)) {
        appReq = byTitle;
        baseReq =
          baseReq ||
          baseSheetSnapshot?.requirements?.find(
            (r) => stripLegacyPlaceholderText(r.title) === rawTitle
          );
      }
    }

    // Positional Row Fallback: When user modified the title/field/custom_index cell itself in Excel (or sheet has no ID column),
    // check if the row at the exact same dataRowCounter position aligns with this Excel row!
    if (!appReq && dataRowCounter >= 0 && dataRowCounter < currentRequirements.length) {
      const posAppReq = currentRequirements[dataRowCounter];
      if (posAppReq && !seenAppRowIds.has(posAppReq.id)) {
        const idMatchesOrMissing =
          !rawId || String(posAppReq.id).trim().toLowerCase() === rawId.toLowerCase();
        if (idMatchesOrMissing) {
          let matchingCells = 0;
          let comparedCells = 0;
          excelColIdxToAppCol.forEach((col, cIdx) => {
            if (col.id === "id" || col.type === "button") return;
            const exVal = stripLegacyPlaceholderText(rowCells[cIdx]);
            const apVal = getCanonicalCellValue(posAppReq, col);
            if (exVal === "" && apVal === "") return;
            comparedCells++;
            if (areCellValuesEquivalent(apVal, exVal, col)) {
              matchingCells++;
            }
          });
          if (
            idExcelColIdx >= 0 && rawId
              ? String(posAppReq.id).trim().toLowerCase() === rawId.toLowerCase()
              : comparedCells === 0 || matchingCells >= Math.max(1, Math.floor(comparedCells * 0.35))
          ) {
            appReq = posAppReq;
            baseReq =
              baseReq ||
              baseReqById.get(posAppReq.id) ||
              baseSheetSnapshot?.requirements?.[dataRowCounter];
          }
        }
      }
    }

    if (appReq) {
      seenAppRowIds.add(appReq.id);
      if (!baseReq && baseSheetSnapshot?.requirements) {
        baseReq = baseReqById.get(appReq.id);
      }
      const rowDisplayTitle = getCleanRowDisplayTitle(appReq, rowCells);

      const getExcelCellForCol = (refCol: Column): string => {
        const refIdx = appColIdToExcelColIdx.get(refCol.id);
        if (refIdx !== undefined) {
          const exStr = stripLegacyPlaceholderText(rowCells[refIdx]);
          // If refCol is a currency-code/select column and Excel has "0" from N(), fall back to App value
          if (
            (exStr === "0" || exStr === "0.0") &&
            (isCurrencyCodeOnlyCol(refCol) || refCol.type === "select")
          ) {
            return getCanonicalCellValue(appReq, refCol);
          }
          return exStr;
        }
        return getCanonicalCellValue(appReq, refCol);
      };

      // Check whether any non-formula input cell in this row was genuinely modified in Excel compared to Base/App
      let hasAnyInputCellChangedInExcelRow = false;
      excelColIdxToAppCol.forEach((chkCol, chkIdx) => {
        if (
          chkCol.id === "id" ||
          chkCol.id === "hierarchy_level" ||
          chkCol.type === "button" ||
          chkCol.type === "rollup" ||
          chkCol.type === "formula" ||
          chkCol.type === "partial_quote_sum" ||
          chkCol.type === "currency_usd" ||
          chkCol.type === "inflation_pv" ||
          chkCol.type === "inflation_pv_bulk" ||
          Boolean(chkCol.formula) ||
          chkCol.isFormula
        ) {
          return;
        }
        const exV = stripLegacyPlaceholderText(rowCells[chkIdx]);
        const apV = getCanonicalCellValue(appReq, chkCol);
        const bsV = baseReq ? getCanonicalCellValue(baseReq, chkCol) : apV;
        if (
          (exV === "0" || exV === "0.0") &&
          (isCurrencyCodeOnlyCol(chkCol) || chkCol.type === "select") &&
          bsV !== "" &&
          isNaN(Number(bsV))
        ) {
          return;
        }
        if (!areCellValuesEquivalent(bsV, exV, chkCol)) {
          hasAnyInputCellChangedInExcelRow = true;
        }
      });

      // Compare every mapped column cell
      excelColIdxToAppCol.forEach((col, cIdx) => {
        if (
          col.id === "id" ||
          col.id === "hierarchy_level" ||
          col.type === "button" ||
          col.type === "rollup"
        ) {
          return;
        }
        // Skip only pure auto-computed summary ratio/diff columns; ALLOW formula/amount columns (e.g., amount_1, amount_2 in 00.분석)
        // so that user manual edits to 견적금액(1) in Excel are accurately detected in 3-Way comparison!
        if (
          col.id === "amount_diff" ||
          col.id === "ratio_diff" ||
          col.id === "diff_rate" ||
          col.id === "ratio" ||
          col.id.startsWith("ratio_")
        ) {
          return;
        }

        let excelVal = stripLegacyPlaceholderText(rowCells[cIdx]);
        let appVal = getCanonicalCellValue(appReq, col);
        let baseVal = baseReq ? getCanonicalCellValue(baseReq, col) : appVal;

        // 1. Protect currency-code / select columns (e.g. "화폐(접수)" with "KRW", "USD") from bogus "0" in Excel
        // caused by legacy IFERROR(N(...), 0) formulas or empty numeric mapping in Excel
        const isCurrencyOrSelectCol =
          isCurrencyCodeOnlyCol(col) ||
          col.type === "select" ||
          /^(KRW|USD|EUR|JPY|CNY|GBP|CHF|CAD|AUD|SGD|원|달러)$/i.test(appVal.trim()) ||
          /^(KRW|USD|EUR|JPY|CNY|GBP|CHF|CAD|AUD|SGD|원|달러)$/i.test(baseVal.trim());

        if (
          isCurrencyOrSelectCol &&
          (excelVal === "0" || excelVal === "0.0" || excelVal === "-" || excelVal === "") &&
          (appVal !== "" || baseVal !== "") &&
          isNaN(Number(appVal || baseVal))
        ) {
          const formulaEval = col.formula
            ? evaluateColumnFormulaForRow(col.formula, getExcelCellForCol)
            : null;
          excelVal =
            formulaEval && formulaEval !== "0" && isNaN(Number(formulaEval))
              ? formulaEval
              : baseVal || appVal;
        }

        // 2. Heal multi-column formula cells (e.g. "견적/추정단가(접수화폐기준)" with SUM(제목열[V], 제목열[W], 제목열[X]))
        // where Excel's N(W8) returned 0 for a text-formatted numeric cell (producing 9820600 instead of 10110600)
        const isFormulaBackedCol =
          col.type === "formula" ||
          col.type === "partial_quote_sum" ||
          col.type === "currency_usd" ||
          col.type === "inflation_pv" ||
          col.type === "inflation_pv_bulk" ||
          Boolean(col.formula) ||
          Boolean(col.isFormula) ||
          (col.label || "").replace(/\s+/g, "").includes("견적/추정단가") ||
          (col.label || "").replace(/\s+/g, "").includes("추정단가");

        if (isFormulaBackedCol) {
          if (col.formula) {
            const evalApp = evaluateColumnFormulaForRow(col.formula, (refCol) =>
              getCanonicalCellValue(appReq, refCol)
            );
            if (evalApp !== null && (appVal === "" || appVal === "0")) {
              appVal = evalApp;
            }
            if (baseReq) {
              const evalBase = evaluateColumnFormulaForRow(col.formula, (refCol) =>
                getCanonicalCellValue(baseReq, refCol)
              );
              if (evalBase !== null && (baseVal === "" || baseVal === "0")) {
                baseVal = evalBase;
              }
            }
            const evalExcel = evaluateColumnFormulaForRow(col.formula, getExcelCellForCol);
            if (evalExcel !== null && !areCellValuesEquivalent(evalExcel, excelVal, col)) {
              // If no input cells changed in the Excel row, or if Excel's formula evaluation matches App,
              // heal any Excel N() / rounding discrepancy automatically
              if (!hasAnyInputCellChangedInExcelRow || areCellValuesEquivalent(evalExcel, appVal, col)) {
                excelVal = evalExcel;
              }
            } else if (evalExcel !== null && hasAnyInputCellChangedInExcelRow && areCellValuesEquivalent(evalExcel, excelVal, col)) {
              // The formula cell in Excel merely reflects the changed input cells in the same row;
              // since the App recalculates col.formula automatically from the merged input cells,
              // treat the formula column as already consistent with App's formula engine!
              excelVal = appVal;
            }
          } else if (!hasAnyInputCellChangedInExcelRow && areCellValuesEquivalent(baseVal, appVal, col)) {
            // Formula column without explicit formula string where NO input cells in the row were modified in Excel
            excelVal = appVal;
          }
        }

        // Normalize baseVal to appVal when they are equivalent (e.g. legacy snapshot rounded 1486.4 -> 1486)
        // so UI always displays "[1] 원본 = [2] 최신값 (변경 없음)" instead of a false in-app edit warning
        if (areCellValuesEquivalent(baseVal, appVal, col)) {
          baseVal = appVal;
        }

        const excelStyle = sanitizeExtractedExcelStyle(
          comSheet.cellStyles?.[`${rIdx}_${cIdx}`],
          appReq,
          col,
          subTabId
        );
        const appStyle = getRequirementCellStyle(appReq, col.id);
        const baseStyle = baseReq ? getRequirementCellStyle(baseReq, col.id) : appStyle;

        const valChangedBaseToExcel = !areCellValuesEquivalent(baseVal, excelVal, col);
        const valChangedBaseToApp = !areCellValuesEquivalent(baseVal, appVal, col);
        const valChangedAppToExcel = !areCellValuesEquivalent(appVal, excelVal, col);

        const styleChangedBaseToExcel =
          Boolean(excelStyle) && !areCellStylesEquivalent(baseStyle, excelStyle);
        const styleChangedAppToExcel =
          Boolean(excelStyle) && !areCellStylesEquivalent(appStyle, excelStyle);

        // Check active cell lock
        const lockKey1 = `${activeTabLockPrefix}:${appReq.id}:${col.id}`;
        const lockKey2 = `${appReq.id}-${col.id}`;
        const lockInfo = activeLocks[lockKey1] || activeLocks[lockKey2];

        if (!valChangedAppToExcel && !styleChangedAppToExcel) {
          // App and Excel already agree
          return;
        }

        // 수식/함수 열에서 엑셀 수식을 임의의 정적 숫자로 덮어쓴 경우 앱 수식 파괴 방지를 위해 기본 미선택(selected: false)으로 보호
        const isStrictFormulaProtectedCol =
          isFormulaBackedCol &&
          (Boolean(col.formula) ||
            col.type === "formula" ||
            Boolean(col.isFormula) ||
            col.type === "currency_usd" ||
            col.type === "partial_quote_sum" ||
            col.type === "inflation_pv" ||
            col.type === "inflation_pv_bulk");

        if (baseReq) {
          // True 3-Way Decision Matrix
          if (!valChangedBaseToApp && valChangedBaseToExcel) {
            // Case 1: Only Excel modified this cell -> Clean Auto Update (or Formula Protected if formula col)
            cellDiffs.push({
              id: `${subTabId}_${appReq.id}_${col.id}`,
              subTabId,
              sheetName,
              category: "CLEAN_UPDATE",
              rowId: appReq.id,
              rowTitle: rowDisplayTitle,
              colId: col.id,
              colLabel: col.label || col.id,
              baseValue: baseVal,
              appValue: appVal,
              excelValue: excelVal,
              baseStyle,
              appStyle,
              excelStyle,
              hasStyleChange: styleChangedAppToExcel,
              isFormulaColumn: isStrictFormulaProtectedCol,
              selected: !lockInfo && !isStrictFormulaProtectedCol,
              conflictChoice: isStrictFormulaProtectedCol ? "app" : "excel",
              isLockedByOtherUser: Boolean(lockInfo),
              lockedByUserName: lockInfo?.userName || lockInfo?.user,
            });
          } else if (valChangedBaseToApp && !valChangedBaseToExcel && !styleChangedBaseToExcel) {
            // Case 2: App was modified by another user after export, Excel remained at Base -> Protect App!
            cellDiffs.push({
              id: `${subTabId}_${appReq.id}_${col.id}`,
              subTabId,
              sheetName,
              category: "APP_PROTECTED",
              rowId: appReq.id,
              rowTitle: rowDisplayTitle,
              colId: col.id,
              colLabel: col.label || col.id,
              baseValue: baseVal,
              appValue: appVal,
              excelValue: excelVal,
              baseStyle,
              appStyle,
              excelStyle,
              hasStyleChange: false,
              isFormulaColumn: isStrictFormulaProtectedCol,
              selected: false, // Never overwrite App's newer edit with stale Excel value by default
              conflictChoice: "app",
            });
          } else if (valChangedBaseToApp && valChangedBaseToExcel && valChangedAppToExcel) {
            // Case 3: Both App user and Excel user edited the same cell differently -> 3-Way Conflict!
            cellDiffs.push({
              id: `${subTabId}_${appReq.id}_${col.id}`,
              subTabId,
              sheetName,
              category: "CONFLICT",
              rowId: appReq.id,
              rowTitle: rowDisplayTitle,
              colId: col.id,
              colLabel: col.label || col.id,
              baseValue: baseVal,
              appValue: appVal,
              excelValue: excelVal,
              baseStyle,
              appStyle,
              excelStyle,
              hasStyleChange: styleChangedAppToExcel,
              isFormulaColumn: isStrictFormulaProtectedCol,
              selected: !isStrictFormulaProtectedCol,
              conflictChoice: isStrictFormulaProtectedCol ? "app" : "excel",
              isLockedByOtherUser: Boolean(lockInfo),
              lockedByUserName: lockInfo?.userName || lockInfo?.user,
            });
          } else if (!valChangedBaseToExcel && styleChangedAppToExcel) {
            // Case 4: Only cell background color or font style changed in Excel
            cellDiffs.push({
              id: `${subTabId}_${appReq.id}_${col.id}_fmt`,
              subTabId,
              sheetName,
              category: "FORMAT_UPDATE",
              rowId: appReq.id,
              rowTitle: rowDisplayTitle,
              colId: col.id,
              colLabel: col.label || col.id,
              baseValue: baseVal,
              appValue: appVal,
              excelValue: excelVal,
              baseStyle,
              appStyle,
              excelStyle,
              hasStyleChange: true,
              isFormulaColumn: isStrictFormulaProtectedCol,
              selected: true,
              conflictChoice: "excel",
            });
          }
        } else {
          // 2-Way Fallback (Row did not exist in Base Snapshot, or no Base Snapshot available)
          if (valChangedAppToExcel) {
            cellDiffs.push({
              id: `${subTabId}_${appReq.id}_${col.id}`,
              subTabId,
              sheetName,
              category: "CLEAN_UPDATE",
              rowId: appReq.id,
              rowTitle: rowDisplayTitle,
              colId: col.id,
              colLabel: col.label || col.id,
              baseValue: appVal,
              appValue: appVal,
              excelValue: excelVal,
              appStyle,
              excelStyle,
              hasStyleChange: styleChangedAppToExcel,
              isFormulaColumn: isStrictFormulaProtectedCol,
              selected: !lockInfo && !isStrictFormulaProtectedCol,
              conflictChoice: isStrictFormulaProtectedCol ? "app" : "excel",
              isLockedByOtherUser: Boolean(lockInfo),
              lockedByUserName: lockInfo?.userName || lockInfo?.user,
            });
          } else if (styleChangedAppToExcel) {
            cellDiffs.push({
              id: `${subTabId}_${appReq.id}_${col.id}_fmt`,
              subTabId,
              sheetName,
              category: "FORMAT_UPDATE",
              rowId: appReq.id,
              rowTitle: rowDisplayTitle,
              colId: col.id,
              colLabel: col.label || col.id,
              baseValue: appVal,
              appValue: appVal,
              excelValue: excelVal,
              appStyle,
              excelStyle,
              hasStyleChange: true,
              isFormulaColumn: isStrictFormulaProtectedCol,
              selected: true,
              conflictChoice: "excel",
            });
          }
        }
      });
    } else {
      // Row in Excel does not exist in App!
      // Check if it existed in Base Snapshot (meaning another user deleted it in App) or if it's newly added in Excel
      const existedInBase = rawId && baseReqById.has(rawId);
      if (!existedInBase) {
        const newId =
          rawId ||
          `REQ-EXL-${String(currentRequirements.length + addedRows.length + 1).padStart(3, "0")}`;
        const customCols: Record<string, string> = {};
        const cellColors: Record<string, string> = {};
        const richText: Record<string, TextRun[]> = {};
        let newTitle = rawTitle || "";
        let newPriority: "HIGH" | "MEDIUM" | "LOW" = "MEDIUM";
        let newStatus: "TODO" | "IN_PROGRESS" | "DONE" = "TODO";
        let newDueDate = new Date().toISOString().slice(0, 10);
        let nonEmptyCount = 0;

        excelColIdxToAppCol.forEach((col, cIdx) => {
          const cellVal = stripLegacyPlaceholderText(rowCells[cIdx]);
          if (cellVal !== "") nonEmptyCount++;

          const st = sanitizeExtractedExcelStyle(
            comSheet.cellStyles?.[`${rIdx}_${cIdx}`],
            undefined,
            col,
            subTabId
          );
          if (st?.bgColor) {
            cellColors[col.id] = st.bgColor;
          }
          if (st?.textColor || st?.strike) {
            richText[col.id] = [
              {
                color: st.textColor,
                strike: st.strike,
              },
            ];
          }

          if (col.id === "id") return;
          if (col.id === "title") {
            newTitle = cellVal;
          } else if (col.id === "priority") {
            if (cellVal === "높음" || cellVal.toUpperCase() === "HIGH") newPriority = "HIGH";
            else if (cellVal === "낮음" || cellVal.toUpperCase() === "LOW") newPriority = "LOW";
            else newPriority = "MEDIUM";
          } else if (col.id === "status") {
            if (cellVal === "완료" || cellVal.toUpperCase() === "DONE") newStatus = "DONE";
            else if (cellVal === "진행중" || cellVal.toUpperCase() === "IN_PROGRESS")
              newStatus = "IN_PROGRESS";
            else newStatus = "TODO";
          } else if (col.id === "dueDate") {
            if (cellVal) newDueDate = cellVal;
          } else {
            customCols[col.id] = cellVal;
          }
        });

        if (nonEmptyCount > 0) {
          const tempAddedReq: Requirement = {
            id: newId,
            title: newTitle,
            priority: newPriority,
            assignees: [],
            dueDate: newDueDate,
            status: newStatus,
            customColumns: customCols,
          };
          const previewTitle = getCleanRowDisplayTitle(tempAddedReq, rowCells);

          addedRows.push({
            id: `ADD_${subTabId}_${rIdx}`,
            subTabId,
            sheetName,
            excelRowIndex: rIdx + 1,
            newRequirement: {
              id: newId,
              title: newTitle,
              priority: newPriority,
              assignees: [],
              dueDate: newDueDate,
              status: newStatus,
              customColumns: customCols,
              cellColors: Object.keys(cellColors).length > 0 ? cellColors : undefined,
              richText: Object.keys(richText).length > 0 ? richText : undefined,
            },
            previewTitle,
            nonEmptyCellCount: nonEmptyCount,
            selected: true,
          });
        }
      }
    }
  }

  // Detect Deleted Rows: Rows that existed in Base Snapshot (or Current App if 2-Way) and are missing from Excel
  currentRequirements.forEach((appReq) => {
    if (seenAppRowIds.has(appReq.id)) return;
    const baseReq = baseReqById.get(appReq.id);
    // If we have a Base Snapshot, only flag as Deleted in Excel if the row was already present in Base Snapshot!
    // (If a row was newly created in the App by another user AFTER the Excel export, it was NOT in Base Snapshot, so we must NOT delete it!)
    if (baseSheetSnapshot && !baseReq) {
      return;
    }

    const modifiedFieldsInApp: string[] = [];
    if (baseReq) {
      currentColumns.forEach((col) => {
        if (col.id === "id" || col.type === "formula" || col.type === "button") return;
        const bVal = getCanonicalCellValue(baseReq, col);
        const aVal = getCanonicalCellValue(appReq, col);
        if (!areCellValuesEquivalent(bVal, aVal, col)) {
          modifiedFieldsInApp.push(col.label || col.id);
        }
      });
    }

    const modifiedInAppSinceBase = modifiedFieldsInApp.length > 0;
    const rowDisplayTitle = getCleanRowDisplayTitle(appReq);

    deletedRows.push({
      id: `DEL_${subTabId}_${appReq.id}`,
      subTabId,
      sheetName,
      rowId: appReq.id,
      rowTitle: rowDisplayTitle,
      modifiedInAppSinceBase,
      modifiedFieldsInApp,
      // Safety Guard: If another user edited this row in the App after export, uncheck deletion by default!
      selected: !modifiedInAppSinceBase,
    });
  });

  return {
    subTabId,
    sheetName,
    hasBaseSnapshot: Boolean(baseSheetSnapshot),
    cellDiffs,
    addedRows,
    deletedRows,
  };
}

/**
 * Applies the user's selected 3-Way Merge decisions to a sheet's requirements array
 */
export function applySheetThreeWayMerge(
  currentRequirements: Requirement[],
  currentColumns: Column[],
  sheetDiff: SheetThreeWayDiffResult,
  assigneesPool: Assignee[] = []
): Requirement[] {
  const deletedRowIds = new Set(
    sheetDiff.deletedRows.filter((d) => d.selected).map((d) => d.rowId)
  );

  // 1. Filter out deleted rows and clone existing requirements
  const nextRequirements: Requirement[] = currentRequirements
    .filter((req) => !deletedRowIds.has(req.id))
    .map((req) => ({
      ...req,
      customColumns: { ...(req.customColumns || {}) },
      cellColors: { ...(req.cellColors || {}) },
      richText: { ...(req.richText || {}) },
    }));

  const reqMap = new Map<string, Requirement>();
  nextRequirements.forEach((r) => reqMap.set(r.id, r));

  const colMap = new Map<string, Column>();
  currentColumns.forEach((c) => colMap.set(c.id, c));

  // 2. Apply selected cell updates, conflict resolutions, and format updates
  sheetDiff.cellDiffs.forEach((diff) => {
    if (!diff.selected) return;
    if (diff.category === "APP_PROTECTED") return;

    const targetReq = reqMap.get(diff.rowId);
    const col = colMap.get(diff.colId);
    if (!targetReq || !col) return;

    let finalValue = diff.excelValue;
    if (diff.category === "CONFLICT") {
      if (diff.conflictChoice === "app") {
        finalValue = diff.appValue;
      } else if (diff.conflictChoice === "custom" && diff.customMergedValue !== undefined) {
        finalValue = diff.customMergedValue;
      }
    }

    // Apply value if not purely a format update or if value differs
    if (diff.category !== "FORMAT_UPDATE" || diff.conflictChoice === "excel") {
      if (col.id === "title") {
        targetReq.title = finalValue;
      } else if (col.id === "dueDate") {
        targetReq.dueDate = finalValue;
      } else if (col.id === "priority") {
        const up = finalValue.toUpperCase();
        if (finalValue === "높음" || up === "HIGH") targetReq.priority = "HIGH";
        else if (finalValue === "낮음" || up === "LOW") targetReq.priority = "LOW";
        else targetReq.priority = "MEDIUM";
      } else if (col.id === "status") {
        const us = finalValue.toUpperCase();
        if (finalValue === "완료" || us === "DONE") targetReq.status = "DONE";
        else if (finalValue === "진행중" || us === "IN_PROGRESS")
          targetReq.status = "IN_PROGRESS";
        else targetReq.status = "TODO";
      } else if (col.id === "assignees") {
        const names = finalValue
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        targetReq.assignees = names.map((name, idx) => {
          const found = assigneesPool.find((a) => a.name === name);
          return (
            found || {
              id: `usr-${Date.now()}-${idx}`,
              name,
              avatarUrl: "",
            }
          );
        });
      } else {
        targetReq.customColumns = targetReq.customColumns || {};
        // Clean numeric formatting if column is number/currency
        if (
          col.type === "number" ||
          col.type === "currency_usd" ||
          col.showCurrency ||
          col.id.startsWith("amount_") ||
          col.id === "quote_amount"
        ) {
          const cleaned = finalValue.replace(/[₩$€£¥원,\s]/g, "").trim();
          targetReq.customColumns[col.id] =
            cleaned !== "" && !isNaN(Number(cleaned)) ? cleaned : finalValue;
        } else {
          targetReq.customColumns[col.id] = finalValue;
        }
      }
    }

    // Apply cell formatting (background color & font styles) from Excel if present
    if (diff.excelStyle && diff.conflictChoice !== "app") {
      if (diff.excelStyle.bgColor) {
        targetReq.cellColors = targetReq.cellColors || {};
        targetReq.cellColors[col.id] = diff.excelStyle.bgColor;
      }
      if (diff.excelStyle.textColor || diff.excelStyle.strike) {
        targetReq.richText = targetReq.richText || {};
        targetReq.richText[col.id] = [
          {
            color: diff.excelStyle.textColor,
            strike: diff.excelStyle.strike,
          },
        ];
      }
    }
  });

  // 3. Append newly added rows from Excel
  sheetDiff.addedRows.forEach((added) => {
    if (!added.selected) return;
    nextRequirements.push({
      ...added.newRequirement,
      customColumns: { ...(added.newRequirement.customColumns || {}) },
    });
  });

  return nextRequirements;
}
