/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import ExcelJS from "exceljs";
import { saveAs } from "file-saver";
import { Column, Requirement } from "../../types";
import { BulkAnalysisStore } from "./bulkTypes";
import { BULK_SUB_TABS } from "./bulkData";
import {
  ExcelExportSnapshot,
  embedAppMetaSheetInWorkbook,
  saveExportSnapshotEverywhere,
} from "../../utils/excelThreeWayMerge";

function getExcelColumnLetter(colIndex1Based: number): string {
  let temp = colIndex1Based;
  let letter = "";
  while (temp > 0) {
    const mod = (temp - 1) % 26;
    letter = String.fromCharCode(65 + mod) + letter;
    temp = Math.floor((temp - 1) / 26);
  }
  return letter;
}

/**
 * [Agent 1 검수] 날짜/시간 문자열 여부 정밀 판별
 * - YYYY-MM-DD, YYYY.MM.DD, YYYY/MM/DD, YY-MM-DD, YYYY년 MM월 DD일 등
 */
export function isDateLikeValue(val: any): boolean {
  if (val === null || val === undefined) return false;
  const s = String(val).trim();
  if (!s) return false;
  if (/^\d{4}\s*[-./]\s*\d{1,2}(\s*[-./]\s*\d{1,2})?$/.test(s)) return true;
  if (/^\d{2}\s*[-./]\s*\d{1,2}\s*[-./]\s*\d{1,2}$/.test(s)) return true;
  if (/^\d{4}년\s*\d{1,2}월(\s*\d{1,2}일)?$/.test(s)) return true;
  return false;
}

/**
 * [Agent 1 검수] 해당 열이 날짜/단위/코드/근거/텍스트 열인지 정밀 판별
 * - 'base_price_date'('price' 포함), 'qty_rationale'/'price_rationale'('ratio' 포함) 등이
 *   숫자열이나 비율(%)열로 오탐되어 0 또는 0.0%로 변환되는 문제를 원천 차단
 */
export function isDefinitelyNonNumericBulkColumn(col: Column): boolean {
  if (!col) return true;
  const id = String(col.id || "").trim();
  const idLower = id.toLowerCase();
  const label = String(col.label || "").trim();
  const labelNoSpace = label.replace(/\s+/g, "").toLowerCase();

  // 1. 명시적 비수치 타입
  if (
    col.type === "date" ||
    col.type === "select" ||
    col.type === "checkbox" ||
    col.type === "checkbox_multi" ||
    col.type === "wbs" ||
    col.type === "status" ||
    col.type === "button" ||
    (col.type as string) === "index"
  ) {
    return true;
  }

  // 2. 명시적 비수치 표준 ID 목록
  const nonNumericIds = new Set([
    "id",
    "title",
    "field",
    "custom_index",
    "quantity_type",
    "quantity_sub_type",
    "budget_code",
    "budget_name",
    "unit",
    "material_unit",
    "qty_rationale",
    "base_price_date",
    "order_date_estimate",
    "price_rationale",
    "swbs_code",
    "remarks",
    "spec_ratio_name",
    "serial_number",
    "wbs",
    "source",
  ]);
  if (nonNumericIds.has(id) || nonNumericIds.has(idLower)) {
    return true;
  }

  // 3. ID 패턴 기반 비수치 판별 (date, unit, rationale, code, name, type, remark, note)
  if (
    idLower.includes("date") ||
    idLower.includes("rationale") ||
    idLower.endsWith("_unit") ||
    idLower === "unit" ||
    idLower.includes("budget_code") ||
    idLower.includes("budget_name") ||
    idLower.includes("swbs_code") ||
    idLower.includes("quantity_type") ||
    idLower.includes("sub_type")
  ) {
    return true;
  }

  // 4. 제목열(Label) 의미 기반 비수치 판별 (사용자가 열 제목을 수정하거나 엑셀 붙여넣기한 경우까지 완벽 방어)
  // 단, '견적금액', '기준단가', '견적단가', '금액(재료비)', '물량', '물량(재료비)'는 수치열이므로 제외
  const isExplicitPriceOrQtyLabel =
    labelNoSpace === "기준단가" ||
    labelNoSpace === "견적단가" ||
    labelNoSpace.startsWith("견적금액") ||
    labelNoSpace === "금액(재료비)" ||
    labelNoSpace === "물량" ||
    labelNoSpace === "물량(재료비)" ||
    labelNoSpace.startsWith("swbs(");

  if (!isExplicitPriceOrQtyLabel) {
    // 날짜 관련 제목열 ("기준단가 기준일", "기준 단가 기준일", "발주 시점(예상)", "발주예상일" 등)
    if (
      /기준일|발주시점|발주예상|날짜|일자|연도|일정|기한|date/i.test(labelNoSpace)
    ) {
      return true;
    }
    // 단위 관련 제목열 ("단위", "단위(재료비)", "단위재료비", "화폐단위", "통화단위" 등)
    if (
      /^단위$|^단위\(|단위재료비|재료비단위|화폐단위|통화단위|^unit$/i.test(labelNoSpace)
    ) {
      return true;
    }
    // 근거/코드/구분/명칭/비고 관련 제목열
    if (
      /추정근거|근거|예산코드|코드명|물량구분|세부물량구분|swbscode|비고|특이사항|장비수량|분야|품명|항목명|일련번호|serial/i.test(
        labelNoSpace
      )
    ) {
      return true;
    }
  }

  return false;
}

/**
 * [Agent 1 & Agent 3 교차검수] 해당 열이 비율(%) 열인지 엄격 판별
 * - 'qty_rationale'이나 'price_rationale'이 'ratio' 부분문자열 때문에 비율열로 오인식되는 현상 완전 제거
 */
export function isStrictRatioBulkColumn(col: Column): boolean {
  if (!col || isDefinitelyNonNumericBulkColumn(col)) return false;
  const id = String(col.id || "").trim();
  const label = String(col.label || "").trim();

  if (col.specialType === "ratio" || col.specialType === "ratio_diff") {
    return true;
  }
  if (
    id === "ratio" ||
    id === "ratio_diff" ||
    id === "diff_rate" ||
    /^ratio_\d+$/i.test(id)
  ) {
    return true;
  }
  if (
    label.includes("비율") ||
    label.includes("증감율") ||
    label.includes("점유율") ||
    label.includes("%")
  ) {
    return true;
  }
  return false;
}

/**
 * 숫자/통화/퍼센트 문자열에서 순수 숫자 추출
 * - 날짜 문자열("2024-03-15")이나 단위 문자열("kg", "TON")은 절대 숫자로 변환하지 않고 isValid: false 반환
 */
export function parseCleanNumeric(val: any): { num: number; isValid: boolean } {
  if (typeof val === "number") {
    return { num: isFinite(val) ? val : 0, isValid: isFinite(val) };
  }
  if (val === null || val === undefined) return { num: 0, isValid: false };
  const s = String(val).trim();
  if (!s || s === "-" || s === "—" || s === "N/A" || s.startsWith("Error")) {
    return { num: 0, isValid: false };
  }
  // 날짜 형식이면 숫자가 아님!
  if (isDateLikeValue(s)) {
    return { num: 0, isValid: false };
  }
  // 영문 단위나 한글 설명문("kg", "TON", "EA", "3개", "B-101")이 포함된 경우(화폐단위 제외) 숫자가 아님!
  const isNegativeTriangle = s.includes("▼") || s.includes("▽");
  const cleaned = s
    .replace(/[₩￦$€£¥,\s%▲▼△▽+]/g, "")
    .replace(/^(KRW|USD|EUR|JPY|GBP)/i, "")
    .replace(/(원|달러|유로|엔|파운드)$/i, "")
    .replace(/^\((.*)\)$/, "-$1")
    .trim();

  if (!cleaned || !/^[-+]?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(cleaned)) {
    return { num: 0, isValid: false };
  }
  const num = Number(cleaned) * (isNegativeTriangle && Number(cleaned) > 0 ? -1 : 1);
  return { num: isFinite(num) ? num : 0, isValid: isFinite(num) };
}

/**
 * [Agent 1 & Agent 2 교차검수] 컬럼 정의와 실제 행 데이터를 교차 검증하여 수치형 열 여부 판별
 */
export function isStrictNumericBulkColumn(
  col: Column,
  requirements: Requirement[]
): boolean {
  if (!col || isDefinitelyNonNumericBulkColumn(col)) {
    return false;
  }
  if (isStrictRatioBulkColumn(col)) {
    return true;
  }

  const id = String(col.id || "").trim();
  const labelNoSpace = String(col.label || "")
    .replace(/\s+/g, "")
    .toLowerCase();

  // 명시적 수량/물량/중량/단가/금액/수식 열은 일부 행에 텍스트('일식', 'SET' 등)가 섞여 있어도 반드시 수치형 열로 판정!
  // (셀 단위 보호 가드가 텍스트 셀은 원문 그대로 보존하고 숫자 셀은 Number로 기록함)
  if (
    col.type === "number" ||
    col.type === "formula" ||
    Boolean(col.formula) ||
    Boolean(col.isFormula) ||
    col.specialType === "amount_diff" ||
    col.specialType === "currency_usd" ||
    col.specialType === "partial_quote_sum" ||
    col.specialType === "inflation_pv_bulk" ||
    id === "quantity" ||
    id === "material_qty" ||
    id === "base_price" ||
    id === "quote_price" ||
    id === "quote_amount" ||
    id === "converted_amount" ||
    id.startsWith("amount_") ||
    id.startsWith("swbs_1") ||
    id.startsWith("swbs_2") ||
    id.startsWith("swbs_3") ||
    id.startsWith("swbs_4") ||
    id.startsWith("swbs_5") ||
    id.startsWith("swbs_6") ||
    id.startsWith("swbs_7") ||
    id.startsWith("proj_") ||
    labelNoSpace === "물량" ||
    labelNoSpace === "물량(재료비)" ||
    labelNoSpace.includes("물량") ||
    labelNoSpace === "수량" ||
    labelNoSpace.includes("중량") ||
    labelNoSpace.includes("단가") ||
    labelNoSpace.includes("금액")
  ) {
    return true;
  }

  // 그 외 일반 커스텀 열은 실제 셀 데이터 분포 확인
  let numCount = 0;
  let textOrDateCount = 0;
  let nonEmptyCount = 0;

  requirements.forEach((r) => {
    const raw =
      col.id === "id"
        ? r.id
        : col.id === "title"
          ? r.title
          : r.customColumns?.[col.id];
    if (raw !== undefined && raw !== null) {
      const s = String(raw).trim();
      if (s !== "" && s !== "-" && s !== "—") {
        nonEmptyCount++;
        if (isDateLikeValue(s)) {
          textOrDateCount++;
        } else if (parseCleanNumeric(s).isValid) {
          numCount++;
        } else {
          textOrDateCount++;
        }
      }
    }
  });

  if (nonEmptyCount > 0 && textOrDateCount > numCount) {
    return false;
  }

  return nonEmptyCount > 0 && numCount >= nonEmptyCount * 0.7;
}

/**
 * 세부탭(01.선체 ~ 14.함수품) 내에서 N번째 견적금액 열(targetIdx: 1, 2, 3...)과 매칭되는 컬럼 탐색
 */
function findSubTabColumnForIndex(subCols: Column[], targetIdx: number): Column | undefined {
  if (!subCols || subCols.length === 0) return undefined;

  const exactRegex = new RegExp(`\\(${targetIdx}\\)|\\[${targetIdx}\\]|${targetIdx}차`);
  const exactMatch = subCols.find(
    (c) =>
      exactRegex.test(c.label || "") &&
      !c.id.startsWith("ratio") &&
      c.id !== "amount_diff" &&
      c.id !== "ratio_diff" &&
      c.id !== "custom_index"
  );
  if (exactMatch) return exactMatch;

  if (targetIdx === 1) {
    const stdFirst =
      subCols.find((c) => c.id === "quote_amount") ||
      subCols.find((c) => c.id === "inflated_price") ||
      subCols.find((c) => c.id === "amount_1") ||
      subCols.find((c) => c.type === "inflation_pv_bulk");
    if (stdFirst) return stdFirst;
  }

  const idMatch = subCols.find(
    (c) => c.id === `amount_${targetIdx}` || c.id === `quote_amount_${targetIdx}`
  );
  if (idMatch) return idMatch;

  const candidateCols = subCols.filter(
    (c) =>
      c.id !== "id" &&
      c.id !== "custom_index" &&
      c.id !== "apply" &&
      c.id !== "quantity" &&
      c.id !== "material_qty" &&
      c.id !== "swbs_code" &&
      !c.id.startsWith("ratio") &&
      c.id !== "amount_diff" &&
      c.id !== "ratio_diff" &&
      (c.type === "number" ||
        c.type === "currency_usd" ||
        c.type === "inflation_pv_bulk" ||
        c.type === "partial_quote_sum" ||
        c.type === "formula" ||
        (c.label || "").includes("금액") ||
        (c.label || "").includes("환산") ||
        (c.label || "").includes("현가") ||
        (c.label || "").includes("단가"))
  );
  if (candidateCols.length >= targetIdx) {
    return candidateCols[targetIdx - 1];
  }
  return candidateCols[candidateCols.length - 1];
}

/**
 * 스프레드시트 커스텀 수식(제목열[열이름], [열이름], DAYS[A],[B], =SUM 등)을 엑셀 네이티브 수식으로 변환
 */
function convertBulkFormulaToExcel(
  rawFormula: string,
  rowNumber: number,
  columns: Column[],
  colLetterMap: Record<string, string>
): string | null {
  if (!rawFormula || typeof rawFormula !== "string") return null;
  let expr = rawFormula.trim();
  if (expr.startsWith("=")) expr = expr.slice(1).trim();
  if (!expr) return null;

  expr = expr
    .replace(
      /\b(days|months)\s*(\[[^\]]+\])\s*,\s*(\[[^\]]+\])/gi,
      (_, fn, a, b) => `${fn.toUpperCase()}(${a}, ${b})`
    )
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/(\d+(?:\.\d+)?)\s*%/g, "(($1)*0.01)")
    .replace(/(\])\s*%/g, "$1*0.01")
    .replace(/(\))\s*%/g, "$1*0.01");

  const normKey = (s: string) =>
    String(s || "")
      .replace(/\s+/g, "")
      .replace(/（/g, "(")
      .replace(/）/g, ")")
      .replace(/^제목열/, "")
      .toLowerCase();

  let canConvert = true;
  expr = expr.replace(/(?:제목열)?\[([^\]]+)\]/g, (_, token) => {
    const rawToken = String(token || "").trim();
    const extracted =
      rawToken.startsWith("@") && rawToken.includes(":")
        ? rawToken.split(":")[0].slice(1)
        : rawToken;
    const key = normKey(extracted);
    let matchedCol = columns.find(
      (c) =>
        normKey(c.id) === key ||
        normKey(c.label) === key ||
        normKey((c.label || "").split("\n")[0]) === key
    );
    if (!matchedCol && key) {
      matchedCol = columns.find(
        (c) => normKey(c.label).includes(key) || key.includes(normKey(c.label))
      );
    }
    if (matchedCol && colLetterMap[matchedCol.id]) {
      const cellRef = `${colLetterMap[matchedCol.id]}${rowNumber}`;
      return `IFERROR(VALUE(${cellRef}),N(${cellRef}))`;
    }
    canConvert = false;
    return "0";
  });

  if (!canConvert) return null;

  const toDateSerial = (cellExpr: string) => {
    const cleanRef = cellExpr
      .trim()
      .replace(/^IFERROR\(VALUE\(([A-Z]+\d+)\),\s*N\([A-Z]+\d+\)\)$/i, "$1")
      .replace(/^N\(([A-Z]+\d+)\)$/i, "$1");
    if (/^[A-Z]+\d+$/i.test(cleanRef)) {
      return `IF(ISNUMBER(${cleanRef}), ${cleanRef}, IFERROR(DATEVALUE(SUBSTITUTE(SUBSTITUTE(TRIM(${cleanRef}), ".", "-"), "/", "-")), DATEVALUE(SUBSTITUTE(SUBSTITUTE(TRIM(${cleanRef}), ".", "-"), "/", "-")&"-01")))`;
    }
    return cleanRef;
  };

  expr = expr
    .replace(/\bdays\s*\(/gi, "DAYS(")
    .replace(/\bmonths\s*\(/gi, "MONTHS(")
    .replace(/\bedate\s*\(/gi, "EDATE(")
    .replace(/\beomonth\s*\(/gi, "EOMONTH(")
    .replace(
      /\bDAYS\s*\(\s*(IFERROR\(VALUE\([A-Z]+\d+\),\s*N\([A-Z]+\d+\)\)|N\([A-Z]+\d+\)|[A-Z]+\d+)\s*,\s*(IFERROR\(VALUE\([A-Z]+\d+\),\s*N\([A-Z]+\d+\)\)|N\([A-Z]+\d+\)|[A-Z]+\d+)\s*\)/gi,
      (_, a1, a2) => `ROUND((${toDateSerial(a1)})-(${toDateSerial(a2)}), 0)`
    )
    .replace(
      /\bMONTHS\s*\(\s*(IFERROR\(VALUE\([A-Z]+\d+\),\s*N\([A-Z]+\d+\)\)|N\([A-Z]+\d+\)|[A-Z]+\d+)\s*,\s*(IFERROR\(VALUE\([A-Z]+\d+\),\s*N\([A-Z]+\d+\)\)|N\([A-Z]+\d+\)|[A-Z]+\d+)\s*\)/gi,
      (_, a1, a2) => {
        const d1 = toDateSerial(a1);
        const d2 = toDateSerial(a2);
        return `((YEAR(${d1})-YEAR(${d2}))*12+(MONTH(${d1})-MONTH(${d2})))`;
      }
    );

  if (/[가-힣]/.test(expr)) return null;
  return expr;
}

export interface BulkExportAuditReport {
  totalSheetsAudited: number;
  totalRowsAudited: number;
  totalCellsAudited: number;
  dateCellsPreserved: number;
  unitAndTextCellsPreserved: number;
  numericAndFormulaCellsVerified: number;
  summarySheetVerified: boolean;
}

interface SubTabSheetMeta {
  subTabId: string;
  sheetName: string;
  columns: Column[];
  requirements: Requirement[];
  colLetterMap: Record<string, string>;
  colObjMap: Record<string, Column>;
  colTotals: Record<string, number>;
  sumRowIdx: number;
  firstDataRow: number;
  lastDataRow: number;
  swbsColLetter?: string;
  applyColLetter?: string;
}

export async function exportBulkAnalysisToExcel(
  bulkStore: BulkAnalysisStore,
  projectName: string = "벌크재_분석",
  dbPath?: string
): Promise<BulkExportAuditReport | undefined> {
  try {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "TS PLATFORM WORKSPACE";
    workbook.created = new Date();
    workbook.calcProperties.fullCalcOnLoad = true;

    const metrics = bulkStore.metrics;
    const subTabs = bulkStore.subTabs;

    const auditReport: BulkExportAuditReport = {
      totalSheetsAudited: 0,
      totalRowsAudited: 0,
      totalCellsAudited: 0,
      dateCellsPreserved: 0,
      unitAndTextCellsPreserved: 0,
      numericAndFormulaCellsVerified: 0,
      summarySheetVerified: false,
    };

    const headerFill: ExcelJS.Fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFE2E8F0" },
    };
    const groupHeaderFill: ExcelJS.Fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFCBD5E1" },
    };
    const headerFont: Partial<ExcelJS.Font> = {
      name: "Pretendard",
      size: 11,
      bold: true,
      color: { argb: "FF1E293B" },
    };
    const cellBorder: Partial<ExcelJS.Borders> = {
      top: { style: "thin", color: { argb: "FFCBD5E1" } },
      left: { style: "thin", color: { argb: "FFCBD5E1" } },
      bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
      right: { style: "thin", color: { argb: "FFCBD5E1" } },
    };

    const subTabMetaMap: Record<string, SubTabSheetMeta> = {};
    const detailSubTabs = BULK_SUB_TABS.filter((t) => !t.isSummary);

    BULK_SUB_TABS.forEach((tab, tabIdx) => {
      const sheetName = `${String(tabIdx).padStart(2, "0")}.${tab.name}`.slice(0, 31);
      const tabData = subTabs[tab.id] || { columns: [], requirements: [] };
      const cols = (tabData.columns || []).filter(
        (c) =>
          c.id !== "source_overrides" &&
          c.id !== "source_formulas" &&
          !c.id.startsWith("_") &&
          c.id !== "spec_ratio_proj_id" &&
          c.id !== "spec_ratio_col_id" &&
          c.id !== "sepc_ratio_col_id" &&
          !c.id.startsWith("spec_ratio_proj_") &&
          !c.id.startsWith("spec_ratio_col_") &&
          (!tab.isSummary ? !c.id.startsWith("ratio_") : true)
      );
      const reqs = tabData.requirements || [];
      const colLetterMap: Record<string, string> = {};
      const colObjMap: Record<string, Column> = {};
      const colTotals: Record<string, number> = {};

      let swbsColLetter: string | undefined;
      let applyColLetter: string | undefined;

      const applyCol = cols.find(
        (c) => c.id === "apply" || c.type === "checkbox" || (c.label || "").trim() === "적용"
      );

      cols.forEach((col, cIdx) => {
        const letter = getExcelColumnLetter(cIdx + 1);
        colLetterMap[col.id] = letter;
        colObjMap[col.id] = col;
        if (
          col.id === "swbs_code" ||
          col.type === "wbs" ||
          (col.label || "").toUpperCase().includes("SWBS") ||
          (col.label || "").trim().toUpperCase() === "WBS"
        ) {
          swbsColLetter = letter;
        }
        if (applyCol && col.id === applyCol.id) {
          applyColLetter = letter;
        }

        let sum = 0;
        reqs.forEach((r) => {
          if (applyCol) {
            const rawAp = r.customColumns?.[applyCol.id] ?? (r as any)[applyCol.id];
            const isChecked =
              rawAp === undefined ||
              rawAp === true ||
              rawAp === "true" ||
              rawAp === "O" ||
              rawAp === "o" ||
              rawAp === "Y";
            if (!isChecked) return;
          }
          sum += parseCleanNumeric(r.customColumns?.[col.id]).num;
        });
        colTotals[col.id] = sum;
      });

      const firstDataRow = 6;
      const lastDataRow = Math.max(firstDataRow, firstDataRow + reqs.length - 1);

      subTabMetaMap[tab.id] = {
        subTabId: tab.id,
        sheetName,
        columns: cols,
        requirements: reqs,
        colLetterMap,
        colObjMap,
        colTotals,
        sumRowIdx: 5,
        firstDataRow,
        lastDataRow,
        swbsColLetter,
        applyColLetter,
      };
    });

    const snapshotSheetsData: ExcelExportSnapshot["sheets"] = [];

    BULK_SUB_TABS.forEach((tab) => {
      const meta = subTabMetaMap[tab.id];
      const { sheetName, columns, requirements, colLetterMap, firstDataRow, lastDataRow } = meta;

      const ws = workbook.addWorksheet(sheetName, {
        views: [{ state: "frozen", xSplit: 2, ySplit: 5 }],
      });

      auditReport.totalSheetsAudited++;
      auditReport.totalRowsAudited += requirements.length;
      if (tab.id === "analysis" && requirements.length > 0) {
        auditReport.summarySheetVerified = true;
      }

      // Row 1: 보고서 타이틀 배너
      ws.getRow(1).height = 30;
      const lastColIndex = Math.max(columns.length, 6);
      ws.mergeCells(1, 1, 1, lastColIndex);
      const titleCell = ws.getCell(1, 1);
      titleCell.value = `[${tab.name}] ${
        tab.isSummary ? "벌크재 종합 분석 매트릭스 (14개 분야 통합 집계)" : "분야별 상세 물량 및 견적 내역"
      }`;
      titleCell.font = {
        name: "Pretendard",
        size: 15,
        bold: true,
        color: { argb: "FF0F172A" },
      };
      titleCell.alignment = { vertical: "middle", indent: 1 };
      titleCell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: tab.isSummary ? "FFE0E7FF" : "FFCCFBF1" },
      };

      // Row 2: 지표 안내 바
      ws.getRow(2).height = 20;
      ws.mergeCells(2, 1, 2, lastColIndex);
      const metaCell = ws.getCell(2, 1);
      metaCell.value = `적용 지표: USD/KRW: ${metrics.usdKrw.toLocaleString()}원 | 연간 물가상승률: ${
        metrics.inflationRate
      }% | 발주 시점(예상): ${
        metrics.targetDate || `${metrics.targetYear}년`
      } (${metrics.baseYear}년 기준 → ${metrics.targetYear}년 목표, ${Math.max(
        0,
        metrics.targetYear - metrics.baseYear
      )}개년 보정) | 시트 간 수식 연동 및 수식열 자동 잠금 보호 적용`;
      metaCell.font = {
        name: "Pretendard",
        size: 11,
        color: { argb: "FF475569" },
      };
      metaCell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFF8FAFC" },
      };
      metaCell.alignment = { vertical: "middle", indent: 1 };

      // Row 3 & Row 4: 상위 그룹 헤더(존재 시 Row 3 병합 표시) + 제목열 헤더(Row 4)
      const hasGroupHeader = columns.some((c) => Boolean(c.groupName));
      ws.getRow(3).height = hasGroupHeader ? 22 : 6;
      ws.getRow(4).height = 25;

      columns.forEach((col, cIdx) => {
        const cell3 = ws.getCell(3, cIdx + 1);
        const cell4 = ws.getCell(4, cIdx + 1);

        const colBgArgb =
          col.backgroundColor && col.backgroundColor !== "transparent" && col.backgroundColor.startsWith("#")
            ? `FF${col.backgroundColor.replace("#", "").toUpperCase()}`
            : undefined;
        const activeHeaderFill: ExcelJS.Fill = colBgArgb
          ? { type: "pattern", pattern: "solid", fgColor: { argb: colBgArgb } }
          : headerFill;

        if (hasGroupHeader) {
          cell3.value = col.groupName || col.label;
          cell3.fill = col.groupName ? groupHeaderFill : activeHeaderFill;
          cell3.font = headerFont;
          cell3.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
          cell3.border = cellBorder;
          cell3.protection = { locked: true };
        }

        cell4.value = col.label;
        cell4.fill = activeHeaderFill;
        cell4.font = headerFont;
        cell4.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
        cell4.border = cellBorder;
        cell4.protection = { locked: true };
      });

      if (hasGroupHeader) {
        let curGroup: string | undefined;
        let grpStartIdx = -1;
        columns.forEach((col, cIdx) => {
          if (col.groupName) {
            if (col.groupName !== curGroup) {
              if (curGroup && grpStartIdx !== -1 && grpStartIdx + 1 < cIdx) {
                try {
                  ws.mergeCells(3, grpStartIdx + 1, 3, cIdx);
                } catch {}
              }
              curGroup = col.groupName;
              grpStartIdx = cIdx;
            }
          } else {
            if (curGroup && grpStartIdx !== -1 && grpStartIdx + 1 < cIdx) {
              try {
                ws.mergeCells(3, grpStartIdx + 1, 3, cIdx);
              } catch {}
            }
            curGroup = undefined;
            grpStartIdx = -1;
            try {
              ws.mergeCells(3, cIdx + 1, 4, cIdx + 1);
            } catch {}
          }
        });
        if (curGroup && grpStartIdx !== -1 && grpStartIdx + 1 < columns.length) {
          try {
            ws.mergeCells(3, grpStartIdx + 1, 3, columns.length);
          } catch {}
        }
      }

      const isNumericColMap: Record<string, boolean> = {};
      const isRatioColMap: Record<string, boolean> = {};
      columns.forEach((col) => {
        isRatioColMap[col.id] = isStrictRatioBulkColumn(col);
        isNumericColMap[col.id] = isStrictNumericBulkColumn(col, requirements);
      });

      const quoteAmountColsInSheet = columns.filter(
        (c) =>
          (c.id.startsWith("amount_") && c.id !== "amount_diff") ||
          Boolean(c.sourceAmountColId) ||
          Boolean((c as any).fieldSourceCols && Object.keys((c as any).fieldSourceCols).length > 0)
      );
      const quoteColOrderMap: Record<string, number> = {};
      quoteAmountColsInSheet.forEach((c, idx) => {
        const m = c.id.match(/^amount_(\d+)$/);
        quoteColOrderMap[c.id] = m ? parseInt(m[1], 10) : idx + 1;
      });

      // Row 5: 상단 ∑ 합계 요약 행
      ws.getRow(5).height = 22;
      columns.forEach((col, cIdx) => {
        const sumCell = ws.getCell(5, cIdx + 1);
        const colLetter = colLetterMap[col.id];
        const isRatioCol = isRatioColMap[col.id];
        const isUnitPriceCol =
          col.id === "quote_price" ||
          (col.label || "").replace(/\s+/g, "").includes("단가");

        if (cIdx === 0) {
          sumCell.value = "∑ 합계";
          sumCell.alignment = { horizontal: "center", vertical: "middle" };
        } else if (cIdx === 1 && !isNumericColMap[col.id]) {
          sumCell.value = `전체 ${requirements.length}개 항목 합계`;
          sumCell.alignment = { horizontal: "left", vertical: "middle" };
        } else if (
          (col.id === "ratio_diff" || col.id === "diff_rate" || col.specialType === "ratio_diff") &&
          requirements.length > 0
        ) {
          const bId = (col as any).diffBaseColId || col.baseColId || col.targetColId || "amount_1";
          const cId = (col as any).diffCompareColId || col.compareColId || "amount_2";
          const bLet = colLetterMap[bId];
          const cLet = colLetterMap[cId];
          const bTotal = meta.colTotals[bId] || 0;
          const cTotal = meta.colTotals[cId] || 0;
          const diffTotal =
            (col as any).diffDirection === "base_minus_compare" ? bTotal - cTotal : cTotal - bTotal;
          const ratioDiffRes = bTotal !== 0 ? Number(((diffTotal / bTotal) * 100).toFixed(2)) : 0;
          if (bLet && cLet) {
            const diffExpr =
              (col as any).diffDirection === "base_minus_compare"
                ? `(N(${bLet}5)-N(${cLet}5))`
                : `(N(${cLet}5)-N(${bLet}5))`;
            sumCell.value = {
              formula: `IF(N(${bLet}5)<>0, (${diffExpr}/N(${bLet}5))*100, 0)`,
              result: ratioDiffRes,
            };
          } else {
            sumCell.value = ratioDiffRes;
          }
          sumCell.numFmt = '0.0"%"';
          sumCell.alignment = { horizontal: "right", vertical: "middle" };
        } else if (
          isRatioCol &&
          (col.id.startsWith("ratio_") || col.specialType === "ratio") &&
          requirements.length > 0
        ) {
          sumCell.value = {
            formula: `SUM(${colLetter}${firstDataRow}:${colLetter}${lastDataRow})`,
            result: 100,
          };
          sumCell.numFmt = '0.0"%"';
          sumCell.alignment = { horizontal: "right", vertical: "middle" };
        } else if (
          isNumericColMap[col.id] &&
          !isRatioCol &&
          !isUnitPriceCol &&
          !(col as any).excludeFromTotalRow &&
          requirements.length > 0
        ) {
          const totalVal = meta.colTotals[col.id] || 0;
          const roundedTotal = Number.isInteger(totalVal)
            ? totalVal
            : Number(totalVal.toFixed(2));
          const sumFormula = meta.applyColLetter
            ? `SUMIF(${meta.applyColLetter}${firstDataRow}:${meta.applyColLetter}${lastDataRow}, "O", ${colLetter}${firstDataRow}:${colLetter}${lastDataRow})`
            : `SUM(${colLetter}${firstDataRow}:${colLetter}${lastDataRow})`;
          sumCell.value = {
            formula: sumFormula,
            result: roundedTotal,
          };
          sumCell.numFmt = Number.isInteger(roundedTotal) ? "#,##0" : "#,##0.##";
          sumCell.alignment = { horizontal: "right", vertical: "middle" };
        } else {
          sumCell.value = null;
        }

        sumCell.font = {
          name: "Pretendard",
          size: 11,
          bold: true,
          color: { argb: "FF1E1B4B" },
        };
        sumCell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFEEF2FF" },
        };
        sumCell.border = {
          ...cellBorder,
          bottom: { style: "medium", color: { argb: "FF6366F1" } },
        };
        sumCell.protection = { locked: true };
      });

      const snapshotReqs: Requirement[] = [];

      const resolveAnalysisRowSources = (
        req: Requirement,
        rIdx: number,
        targetCol: Column
      ): Array<{ subTabId: string; colId: string }> => {
        const fieldName = String(req.customColumns?.field || req.title || "").trim();
        const linkedDetailTab =
          detailSubTabs.find((t) => t.name === fieldName || t.id === fieldName) ||
          detailSubTabs[rIdx] ||
          null;
        const quoteIdx = quoteColOrderMap[targetCol.id] || 1;

        const rawOverrides = req.customColumns?.source_overrides;
        if (rawOverrides) {
          try {
            const parsed =
              typeof rawOverrides === "string" ? JSON.parse(rawOverrides) : rawOverrides;
            const ov = parsed?.[targetCol.id];
            if (ov) {
              if (Array.isArray(ov.sources) && ov.sources.length > 0) {
                const valid = ov.sources.filter(
                  (s: any) => s && s.subTabId && s.colId && subTabMetaMap[s.subTabId]
                );
                if (valid.length > 0) return valid;
              }
              if (ov.subTabId && ov.colId && subTabMetaMap[ov.subTabId]) {
                return [{ subTabId: ov.subTabId, colId: ov.colId }];
              }
            }
          } catch {}
        }

        const fieldSrcMap = (targetCol as any).fieldSourceCols;
        if (linkedDetailTab && fieldSrcMap?.[linkedDetailTab.id]) {
          const mappedColId = fieldSrcMap[linkedDetailTab.id];
          const detailMeta = subTabMetaMap[linkedDetailTab.id];
          if (detailMeta && detailMeta.colLetterMap[mappedColId]) {
            return [{ subTabId: linkedDetailTab.id, colId: mappedColId }];
          }
        }

        const targetSubId = (targetCol as any).sourceSubTabId || linkedDetailTab?.id;
        if (targetSubId && subTabMetaMap[targetSubId]) {
          const detailMeta = subTabMetaMap[targetSubId];
          if (
            targetCol.sourceAmountColId &&
            detailMeta.colLetterMap[targetCol.sourceAmountColId]
          ) {
            return [{ subTabId: targetSubId, colId: targetCol.sourceAmountColId }];
          }
          const autoCol = findSubTabColumnForIndex(detailMeta.columns, quoteIdx);
          if (autoCol && detailMeta.colLetterMap[autoCol.id]) {
            return [{ subTabId: targetSubId, colId: autoCol.id }];
          }
        }

        return [];
      };

      // Rows 6+: 데이터 행 및 수식 치환
      requirements.forEach((req, rIdx) => {
        const rowNum = firstDataRow + rIdx;
        const rowObj = ws.getRow(rowNum);
        rowObj.height = 20;

        const snapCustomCols: Record<string, any> = {
          ...(req.customColumns || {}),
        };

        columns.forEach((col, cIdx) => {
          auditReport.totalCellsAudited++;
          const cell = ws.getCell(rowNum, cIdx + 1);
          let rawVal: any = "";
          if (col.id === "id") rawVal = req.id;
          else if (col.id === "title") rawVal = req.title;
          else if (req.customColumns && req.customColumns[col.id] !== undefined) {
            rawVal = req.customColumns[col.id];
          } else if ((req as any)[col.id] !== undefined) {
            rawVal = (req as any)[col.id];
          }

          if (col.type === "checkbox" || col.id === "apply") {
            const isChecked =
              rawVal === undefined ||
              rawVal === true ||
              rawVal === "true" ||
              rawVal === "O" ||
              rawVal === "o" ||
              rawVal === "Y";
            rawVal = isChecked ? "O" : "";
          }

          const rawStr = String(rawVal ?? "").trim();
          const isRatioCol = isRatioColMap[col.id];
          const isNonNumericCol = isDefinitelyNonNumericBulkColumn(col);

          let rowCellFormula: string | undefined;
          const rawFormulas = req.customColumns?.source_formulas;
          if (rawFormulas) {
            try {
              const parsedF =
                typeof rawFormulas === "string" ? JSON.parse(rawFormulas) : rawFormulas;
              if (parsedF && typeof parsedF[col.id] === "string") {
                rowCellFormula = parsedF[col.id];
              }
            } catch {}
          }
          let excelFormula: string | null = null;

          if (!isNonNumericCol) {
            if (rowCellFormula) {
              excelFormula = convertBulkFormulaToExcel(
                rowCellFormula,
                rowNum,
                columns,
                colLetterMap
              );
            } else if (col.formula) {
              excelFormula = convertBulkFormulaToExcel(
                col.formula,
                rowNum,
                columns,
                colLetterMap
              );
            } else if (
              col.specialType === "amount_diff" ||
              col.id === "amount_diff" ||
              (col.type as string) === "amount_diff"
            ) {
              const bId =
                col.baseColId || (col as any).diffBaseColId || col.targetColId || "amount_1";
              const cId =
                col.compareColId || (col as any).diffCompareColId || "amount_2";
              const bLet = colLetterMap[bId];
              const cLet = colLetterMap[cId];
              if (bLet && cLet) {
                excelFormula =
                  (col as any).diffDirection === "base_minus_compare"
                    ? `N(${bLet}${rowNum})-N(${cLet}${rowNum})`
                    : `N(${cLet}${rowNum})-N(${bLet}${rowNum})`;
              }
            } else if (
              col.specialType === "ratio_diff" ||
              col.id === "ratio_diff" ||
              col.id === "diff_rate" ||
              (col.type as string) === "ratio_diff"
            ) {
              const bId =
                (col as any).diffBaseColId || col.baseColId || col.targetColId || "amount_1";
              const cId =
                (col as any).diffCompareColId || col.compareColId || "amount_2";
              const bLet = colLetterMap[bId];
              const cLet = colLetterMap[cId];
              if (bLet && cLet) {
                const diffExpr =
                  (col as any).diffDirection === "base_minus_compare"
                    ? `(N(${bLet}${rowNum})-N(${cLet}${rowNum}))`
                    : `(N(${cLet}${rowNum})-N(${bLet}${rowNum}))`;
                excelFormula = `IF(N(${bLet}${rowNum})<>0, (${diffExpr}/N(${bLet}${rowNum}))*100, 0)`;
              }
            } else if (
              col.specialType === "ratio" ||
              (col.id.startsWith("ratio_") && col.id !== "ratio_diff")
            ) {
              const targetAmtId =
                col.targetColId || col.baseColId || col.id.replace("ratio_", "amount_");
              const tLet = colLetterMap[targetAmtId];
              if (tLet) {
                excelFormula = `IF(N($${tLet}$5)<>0, (N(${tLet}${rowNum})/N($${tLet}$5))*100, 0)`;
              }
            } else if (
              tab.isSummary &&
              ((col.id.startsWith("amount_") && col.id !== "amount_diff") ||
                Boolean(col.sourceAmountColId) ||
                Boolean((col as any).fieldSourceCols && Object.keys((col as any).fieldSourceCols).length > 0))
            ) {
              const linkedSources = resolveAnalysisRowSources(req, rIdx, col);
              if (linkedSources.length > 0) {
                const cellNum = parseCleanNumeric(rawVal).num;
                let rawLinkedTotal = 0;
                const exprParts: string[] = [];

                linkedSources.forEach((src) => {
                  const tMeta = subTabMetaMap[src.subTabId];
                  const tLet = tMeta?.colLetterMap[src.colId];
                  const tCol = tMeta?.colObjMap[src.colId];
                  if (!tMeta || !tLet) return;
                  rawLinkedTotal += tMeta.colTotals[src.colId] || 0;

                  const isUnitPriceInTarget =
                    src.colId === "quote_price" ||
                    (tCol?.label || "").replace(/\s+/g, "").includes("단가");
                  const refExpr =
                    !isUnitPriceInTarget && tMeta.requirements.length > 0
                      ? `'${tMeta.sheetName}'!${tLet}${tMeta.sumRowIdx}`
                      : `SUM('${tMeta.sheetName}'!${tLet}${tMeta.firstDataRow}:${tLet}${tMeta.lastDataRow})`;
                  exprParts.push(refExpr);
                });

                if (exprParts.length > 0) {
                  const joinedExpr =
                    exprParts.length === 1 ? exprParts[0] : `(${exprParts.join("+")})`;
                  const usdRate = metrics.usdKrw || 1340;
                  if (
                    rawLinkedTotal > 0 &&
                    cellNum > 0 &&
                    usdRate > 0 &&
                    Math.abs(cellNum - rawLinkedTotal / usdRate) <= Math.max(5, cellNum * 0.02) &&
                    Math.abs(cellNum - rawLinkedTotal) > Math.max(5, cellNum * 0.05)
                  ) {
                    excelFormula = `ROUND(${joinedExpr}/${usdRate}, 0)`;
                  } else if (
                    rawLinkedTotal > 0 &&
                    cellNum > 0 &&
                    usdRate > 0 &&
                    Math.abs(cellNum - rawLinkedTotal * usdRate) <= Math.max(5, cellNum * 0.02) &&
                    Math.abs(cellNum - rawLinkedTotal) > Math.max(5, cellNum * 0.05)
                  ) {
                    excelFormula = `ROUND(${joinedExpr}*${usdRate}, 0)`;
                  } else {
                    excelFormula = joinedExpr;
                  }
                }
              }
            } else if (tab.isSummary && /^swbs_[1-7]00$/i.test(col.id)) {
              const baseQuoteCol =
                columns.find((c) => c.id === "amount_1") || quoteAmountColsInSheet[0];
              if (baseQuoteCol) {
                const linkedSources = resolveAnalysisRowSources(req, rIdx, baseQuoteCol);
                const primarySrc = linkedSources[0];
                const tMeta = primarySrc ? subTabMetaMap[primarySrc.subTabId] : undefined;
                const amtLet =
                  primarySrc && tMeta ? tMeta.colLetterMap[primarySrc.colId] : undefined;
                const swbsLet = tMeta?.swbsColLetter;
                if (tMeta && amtLet && swbsLet && tMeta.requirements.length > 0) {
                  const prefix = col.id.replace(/swbs_/i, "").charAt(0);
                  const sRange = `'${tMeta.sheetName}'!$${swbsLet}$${tMeta.firstDataRow}:$${swbsLet}$${tMeta.lastDataRow}`;
                  const aRange = `'${tMeta.sheetName}'!$${amtLet}$${tMeta.firstDataRow}:$${amtLet}$${tMeta.lastDataRow}`;
                  const baseSumProduct = tMeta.applyColLetter
                    ? `SUMPRODUCT(--('${tMeta.sheetName}'!$${tMeta.applyColLetter}$${tMeta.firstDataRow}:$${tMeta.applyColLetter}$${tMeta.lastDataRow}="O"), --(LEFT(TRIM(${sRange}),1)="${prefix}"), ${aRange})`
                    : `SUMPRODUCT(--(LEFT(TRIM(${sRange}),1)="${prefix}"), ${aRange})`;

                  const amt1Num = parseCleanNumeric(req.customColumns?.[baseQuoteCol.id]).num;
                  const rawTargetTotal = tMeta.colTotals[primarySrc.colId] || 0;
                  const usdRate = metrics.usdKrw || 1340;
                  if (
                    rawTargetTotal > 0 &&
                    amt1Num > 0 &&
                    usdRate > 0 &&
                    Math.abs(amt1Num - rawTargetTotal / usdRate) <= Math.max(5, amt1Num * 0.02) &&
                    Math.abs(amt1Num - rawTargetTotal) > Math.max(5, amt1Num * 0.05)
                  ) {
                    excelFormula = `ROUND((${baseSumProduct})/${usdRate}, 0)`;
                  } else {
                    excelFormula = baseSumProduct;
                  }
                }
              }
            } else if (col.type === "currency_usd" || col.specialType === "currency_usd") {
              const srcColId =
                col.currencyAmountColId ||
                (col as any).currencySourceColId ||
                columns.find((c) => (c.label || "").includes("금액"))?.id ||
                "quote_amount";
              const srcL = colLetterMap[srcColId];
              const currCol = col.currencyCodeColId
                ? columns.find((c) => c.id === col.currencyCodeColId)
                : columns.find(
                    (c) =>
                      c.id === "currency" ||
                      (c.label || "").includes("화폐") ||
                      (c.label || "").includes("통화")
                  );
              const currL = currCol ? colLetterMap[currCol.id] : undefined;
              const usdRate = metrics.usdKrw || 1340;
              const eurRate = metrics.usdEur || 1.16;
              const jpyRate = metrics.usdJpy || 159;
              const gbpRate = metrics.usdGbp || 1.3;
              const dp = col.currencyDecimalPlaces !== undefined ? col.currencyDecimalPlaces : 0;
              if (srcL && currL) {
                excelFormula = `ROUND(IF(UPPER(TRIM(${currL}${rowNum}))="USD", N(${srcL}${rowNum}), IF(UPPER(TRIM(${currL}${rowNum}))="EUR", N(${srcL}${rowNum})*${eurRate}, IF(UPPER(TRIM(${currL}${rowNum}))="JPY", N(${srcL}${rowNum})/${jpyRate}, IF(UPPER(TRIM(${currL}${rowNum}))="GBP", N(${srcL}${rowNum})*${gbpRate}, N(${srcL}${rowNum})/${usdRate})))), ${dp})`;
              } else if (srcL) {
                excelFormula = `ROUND(N(${srcL}${rowNum})/${usdRate}, ${dp})`;
              }
            } else if (
              col.type === "partial_quote_sum" ||
              col.specialType === "partial_quote_sum"
            ) {
              if (col.partialBaseColId && colLetterMap[col.partialBaseColId]) {
                const baseL = colLetterMap[col.partialBaseColId];
                const selL = col.partialSelectColId
                  ? colLetterMap[col.partialSelectColId]
                  : undefined;
                let expr = `IFERROR(VALUE(${baseL}${rowNum}), N(${baseL}${rowNum}))`;
                const maxRank = col.partialCompareMaxRank || 5;
                const allPairs = [
                  { rank: 2, q: col.partialOverrideColId, a: col.partialApplyColId },
                  { rank: 3, q: col.partialQuoteCColId, a: col.partialApplyCColId },
                  { rank: 4, q: col.partialQuoteDColId, a: col.partialApplyDColId },
                  { rank: 5, q: col.partialQuoteEColId, a: col.partialApplyEColId },
                ].filter((p) => p.rank <= maxRank);
                allPairs.forEach((p) => {
                  const qL = p.q ? colLetterMap[p.q] : undefined;
                  const aL = p.a ? colLetterMap[p.a] : undefined;
                  if (qL && aL) {
                    const qRef = `IFERROR(VALUE(${qL}${rowNum}), N(${qL}${rowNum}))`;
                    expr = `IF(${aL}${rowNum}="O", ${qRef}, ${expr})`;
                  }
                });
                if (selL) {
                  expr = `IF(${selL}${rowNum}="O", ${expr}, 0)`;
                }
                excelFormula = expr;
              } else if (
                Array.isArray((col as any).partialQuoteSourceColIds) &&
                (col as any).partialQuoteSourceColIds.length > 0
              ) {
                const refs = ((col as any).partialQuoteSourceColIds as string[])
                  .map((sid) => (colLetterMap[sid] ? `N(${colLetterMap[sid]}${rowNum})` : null))
                  .filter(Boolean);
                if (refs.length > 0) {
                  excelFormula = refs.join("+");
                }
              }
            } else if (col.type === "cell_link" && col.cellLinkTargetColId) {
              const linkedL = colLetterMap[col.cellLinkTargetColId];
              if (linkedL) {
                excelFormula = `${linkedL}${rowNum}`;
              }
            } else if (
              col.type === "inflation_pv" ||
              col.type === "inflation_pv_bulk" ||
              col.specialType === "inflation_pv_bulk"
            ) {
              const amountColKey =
                col.inflationAmountColId ||
                (col.type === "inflation_pv_bulk" || col.specialType === "inflation_pv_bulk"
                  ? "base_price"
                  : "amount_1");
              const baseAmtCol = columns.find(
                (c) => c.id === amountColKey || c.label === amountColKey
              );
              const baseAmtL = baseAmtCol
                ? colLetterMap[baseAmtCol.id]
                : colLetterMap[amountColKey];

              const baseColKey = col.inflationBaseDateColId || "base_price_date";
              const targetColKey = col.inflationTargetDateColId || "order_date_estimate";
              const baseDateCol = columns.find(
                (c) => c.id === baseColKey || c.label === baseColKey
              );
              const targetDateCol = columns.find(
                (c) => c.id === targetColKey || c.label === targetColKey
              );
              const baseDateL = baseDateCol
                ? colLetterMap[baseDateCol.id]
                : colLetterMap[baseColKey];
              const targetDateL = targetDateCol
                ? colLetterMap[targetDateCol.id]
                : colLetterMap[targetColKey];

              const rawRateVal =
                typeof col.inflationRate === "number"
                  ? col.inflationRate
                  : metrics.inflationRate || 0;
              const rateDecimal = Number(
                ((rawRateVal >= 50 ? rawRateVal - 100 : rawRateVal) / 100).toFixed(6)
              );
              const dp = col.decimalPlaces !== undefined ? col.decimalPlaces : 0;
              const yearDivisor = col.type === "inflation_pv" ? "365" : "365.25";

              if (baseAmtL && baseDateL && targetDateL) {
                const amtExpr = `IFERROR(VALUE(${baseAmtL}${rowNum}), N(${baseAmtL}${rowNum}))`;
                const baseDateExpr = `IF(ISNUMBER(${baseDateL}${rowNum}), ${baseDateL}${rowNum}, DATEVALUE(SUBSTITUTE(TRIM(${baseDateL}${rowNum}), ".", "-")))`;
                const targetDateExpr = `IF(ISNUMBER(${targetDateL}${rowNum}), ${targetDateL}${rowNum}, DATEVALUE(SUBSTITUTE(TRIM(${targetDateL}${rowNum}), ".", "-")))`;
                const yearDiffExpr =
                  col.type === "inflation_pv"
                    ? `((${targetDateExpr})-(${baseDateExpr}))/${yearDivisor}`
                    : `MAX(0, ((${targetDateExpr})-(${baseDateExpr}))/${yearDivisor})`;
                excelFormula = `IFERROR(ROUND((${amtExpr})*POWER(1+${rateDecimal}, ${yearDiffExpr}), ${dp}), ${amtExpr})`;
              } else if (baseAmtL && rateDecimal !== 0) {
                const amtExpr = `IFERROR(VALUE(${baseAmtL}${rowNum}), N(${baseAmtL}${rowNum}))`;
                const yearDiff = Math.max(0, (metrics.targetYear || 0) - (metrics.baseYear || 0));
                excelFormula = `IFERROR(ROUND((${amtExpr})*POWER(1+${rateDecimal}, ${yearDiff}), ${dp}), ${amtExpr})`;
              }
            }
          } else if (col.type === "wbs" && col.wbsLinkedColId && colLetterMap[col.wbsLinkedColId]) {
            excelFormula = `LEFT(TRIM(${colLetterMap[col.wbsLinkedColId]}${rowNum}), 3)`;
          }

          const isFormulaProtectedCell =
            Boolean(excelFormula) ||
            col.type === "formula" ||
            col.type === "inflation_pv" ||
            col.type === "inflation_pv_bulk" ||
            Boolean(col.formula) ||
            Boolean(col.isFormula) ||
            col.specialType === "amount_diff" ||
            col.specialType === "ratio" ||
            col.specialType === "ratio_diff" ||
            col.specialType === "currency_usd" ||
            col.specialType === "partial_quote_sum" ||
            col.specialType === "inflation_pv_bulk";

          if (col.type === "date" || isDateLikeValue(rawStr)) {
            const cleanDateStr = rawStr === "-" ? "" : rawStr;
            cell.value = cleanDateStr;
            cell.numFmt = "@";
            cell.alignment = { horizontal: "center", vertical: "middle" };
            snapCustomCols[col.id] = cleanDateStr;
            auditReport.dateCellsPreserved++;
          } else if (
            isNumericColMap[col.id] ||
            (!isNonNumericCol &&
              col.id !== "id" &&
              col.id !== "title" &&
              col.id !== "custom_index" &&
              parseCleanNumeric(rawVal).isValid)
          ) {
            const parsed = parseCleanNumeric(rawVal);
            const isEmptyOrDash = rawStr === "" || rawStr === "-" || rawStr === "—";

            if (parsed.isValid || isEmptyOrDash || excelFormula) {
              const numVal = parsed.isValid
                ? isRatioCol
                  ? Number(parsed.num.toFixed(2))
                  : Math.abs(parsed.num - Math.round(parsed.num)) < 1e-6
                    ? Math.round(parsed.num)
                    : Number(parsed.num.toFixed(4))
                : 0;

              if (excelFormula) {
                cell.value = {
                  formula: excelFormula,
                  result: numVal,
                };
              } else {
                cell.value = numVal;
              }
              cell.numFmt = isRatioCol
                ? '0.0"%"'
                : Number.isInteger(numVal)
                  ? "#,##0"
                  : "#,##0.##";
              cell.alignment = { horizontal: "right", vertical: "middle" };
              snapCustomCols[col.id] = isEmptyOrDash
                ? ""
                : isRatioCol
                  ? `${numVal}%`
                  : String(numVal);
              auditReport.numericAndFormulaCellsVerified++;
            } else {
              cell.value = rawStr;
              cell.numFmt = "@";
              cell.alignment = { horizontal: "center", vertical: "middle" };
              snapCustomCols[col.id] = rawStr;
              auditReport.unitAndTextCellsPreserved++;
            }
          } else {
            const cleanText = rawStr === "-" ? "" : rawStr;
            if (excelFormula) {
              cell.value = { formula: excelFormula, result: cleanText };
            } else {
              cell.value = cleanText;
            }
            cell.numFmt = "@";
            const isCenterCol =
              cIdx === 0 ||
              col.id === "custom_index" ||
              col.id === "apply" ||
              col.type === "checkbox" ||
              col.id === "unit" ||
              col.id === "material_unit" ||
              col.id === "swbs_code" ||
              col.id === "budget_code" ||
              col.id === "quantity_type";
            cell.alignment = {
              horizontal: isCenterCol ? "center" : "left",
              vertical: "middle",
            };
            if (col.id !== "id" && col.id !== "title") {
              snapCustomCols[col.id] = cleanText;
            }
            auditReport.unitAndTextCellsPreserved++;
          }

          if (!(col as any).isHidden) {
            const cWidth = Math.max(
              13,
              Math.min(col.width ? Math.round(col.width / 7.5) : 16, 45)
            );
            const lines = rawStr.split(/\r?\n/);
            let totalLines = 0;
            lines.forEach((ln) => {
              let units = 0;
              for (let k = 0; k < ln.length; k++) {
                units += ln.charCodeAt(k) > 127 ? 1.42 : 0.9;
              }
              totalLines += Math.max(1, Math.ceil(units / Math.max(10, cWidth - 1.2)));
            });
            const neededH =
              totalLines <= 1 ? 20 : Math.min(200, Math.round(totalLines * 14.2 + 4));
            if ((rowObj.height || 20) < neededH) {
              rowObj.height = neededH;
            }
          }

          cell.protection = {
            locked: isFormulaProtectedCell || col.id === "id",
          };

          const customBgHex = req.cellColors?.[col.id];
          const firstRun = req.richText?.[col.id]?.[0];

          cell.font = {
            name: "Pretendard",
            size: 11,
            bold: Boolean(firstRun?.bold) || (cIdx <= 1 && tab.isSummary),
            strike: Boolean(firstRun?.strike),
            color: {
              argb: firstRun?.color
                ? `FF${firstRun.color.replace("#", "").toUpperCase()}`
                : "FF1E293B",
            },
          };
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: {
              argb: customBgHex
                ? `FF${customBgHex.replace("#", "").toUpperCase()}`
                : rIdx % 2 === 1
                  ? "FFF8FAFC"
                  : "FFFFFFFF",
            },
          };
          cell.border = cellBorder;
        });

        snapshotReqs.push({
          ...req,
          customColumns: snapCustomCols,
        });
      });

      columns.forEach((col, cIdx) => {
        const colLetter = ws.getColumn(cIdx + 1);
        const colWidth = Math.max(
          13,
          Math.min(col.width ? Math.round(col.width / 7.5) : 16, 45)
        );
        colLetter.width = colWidth;
        if ((col as any).isHidden) {
          colLetter.hidden = true;
        }
      });

      ws.protect("", {
        selectLockedCells: true,
        selectUnlockedCells: true,
        formatCells: true,
        formatColumns: true,
        formatRows: true,
        insertRows: true,
        deleteRows: true,
        sort: true,
        autoFilter: true,
      });

      snapshotSheetsData.push({
        subTabId: tab.id,
        sheetName,
        columns: columns.map((c) => ({
          id: c.id,
          label: c.label,
          type: c.type,
          isCustom: c.isCustom,
          isFormula:
            c.isFormula ||
            c.type === "formula" ||
            Boolean(c.formula) ||
            c.specialType === "amount_diff" ||
            c.specialType === "ratio" ||
            c.specialType === "ratio_diff" ||
            c.specialType === "currency_usd" ||
            c.specialType === "partial_quote_sum" ||
            c.specialType === "inflation_pv_bulk",
        })),
        requirements: snapshotReqs,
      });
    });

    // 2. 노트 및 특이사항 워크시트
    const noteWs = workbook.addWorksheet("노트 및 특이사항");
    noteWs.views = [{ state: "frozen", xSplit: 0, ySplit: 2 }];
    noteWs.getRow(1).height = 30;
    noteWs.mergeCells("A1:D1");
    const nTitle = noteWs.getCell("A1");
    nTitle.value = "벌크재 분석 공통 노트 및 분야별 특이사항";
    nTitle.font = {
      name: "Pretendard",
      size: 15,
      bold: true,
      color: { argb: "FF0F172A" },
    };
    nTitle.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFE2E8F0" },
    };
    noteWs.getCell("A1").alignment = { vertical: "middle", indent: 1 };

    let nRow = 3;
    noteWs.getCell(nRow, 1).value = "【벌크재 전체 공통 노트】";
    noteWs.getCell(nRow, 1).font = {
      name: "Pretendard",
      size: 12,
      bold: true,
      color: { argb: "FF1E293B" },
    };
    nRow++;

    const commonLines = (bulkStore.notes.common || "").split("\n");
    commonLines.forEach((line) => {
      noteWs.getCell(nRow, 1).value = line;
      noteWs.getCell(nRow, 1).font = { name: "Pretendard", size: 11 };
      nRow++;
    });
    nRow += 2;

    BULK_SUB_TABS.forEach((tab) => {
      const tabNote = bulkStore.notes[tab.id];
      if (tabNote && tabNote.trim()) {
        noteWs.getCell(nRow, 1).value = `【${tab.name} 분야 노트】`;
        noteWs.getCell(nRow, 1).font = {
          name: "Pretendard",
          size: 12,
          bold: true,
          color: { argb: "FF0F766E" },
        };
        nRow++;
        tabNote.split("\n").forEach((line) => {
          noteWs.getCell(nRow, 1).value = line;
          noteWs.getCell(nRow, 1).font = { name: "Pretendard", size: 11 };
          nRow++;
        });
        nRow += 1;
      }
    });

    noteWs.getColumn(1).width = 120;

    // 3. 파일 저장 및 3-Way 병합용 원본 스냅샷(_APP_META) 내장
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const filename = `${projectName}_종합보고서_${dateStr}.xlsx`;

    const bulkSnapshot: ExcelExportSnapshot = {
      snapshotId: `SNAP-BULK-${Date.now()}`,
      tabId: "bulk_analysis",
      exportedAt: new Date().toISOString(),
      workbookName: filename,
      sheets: snapshotSheetsData,
    };

    embedAppMetaSheetInWorkbook(workbook, bulkSnapshot);
    await saveExportSnapshotEverywhere(dbPath, bulkSnapshot, filename);

    try {
      localStorage.setItem(
        "bulk_excel_five_agent_audit_report",
        JSON.stringify({
          ...auditReport,
          auditedAt: new Date().toISOString(),
          workbookName: filename,
        })
      );
    } catch {}

    const buffer = await workbook.xlsx.writeBuffer();

    // @ts-ignore
    const isTauri = !!(window.__TAURI_INTERNALS__ || window.__TAURI_IPC__ || window.__TAURI__);

    if (isTauri) {
      try {
        let defaultPath = filename;
        try {
          const savedConfig = localStorage.getItem("app_config");
          if (savedConfig) {
            const config = JSON.parse(savedConfig);
            if (config.excelExportPath) {
              const sep = config.excelExportPath.includes("\\") ? "\\" : "/";
              const cleanDir = config.excelExportPath.replace(/[\\/]+$/, "");
              defaultPath = `${cleanDir}${sep}${filename}`;
            }
          }
        } catch {}

        const { save } = await import("@tauri-apps/plugin-dialog");
        const { invoke } = await import("@tauri-apps/api/core");
        const filePath = await save({
          filters: [{ name: "Excel Workbook", extensions: ["xlsx"] }],
          defaultPath,
        });

        if (filePath) {
          const uint8Data = new Uint8Array(buffer);
          await invoke("save_binary_file", {
            path: filePath,
            contents: Array.from(uint8Data),
          });
          const actualSavedName =
            filePath.split(/[\\/]/).pop() || filename;
          await saveExportSnapshotEverywhere(
            dbPath,
            { ...bulkSnapshot, workbookName: actualSavedName },
            actualSavedName,
            filePath
          );
          return auditReport;
        }
      } catch (err) {
        console.warn("Tauri native save failed, falling back to browser download", err);
      }
    }

    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    saveAs(blob, filename);
    return auditReport;
  } catch (error: any) {
    console.error("Excel Multi-Sheet export error:", error);
    return undefined;
  }
}
