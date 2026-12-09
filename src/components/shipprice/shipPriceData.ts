/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  ChargeRateYearItem,
  RowNoteData,
  ShipPriceAnalysisStore,
  ShipPriceComparisonSheet,
  ShipPriceCostItem,
  ShipPriceDiffColumn,
  ShipPriceProject,
  ShipPriceSimulationConfig,
} from "./shipPriceTypes";
import { resolveColumnValue } from "../Spreadsheet";

export const DEFAULT_CHARGE_RATE_TABLE: ChargeRateYearItem[] = [
  {
    year: 2023,
    prodKrwPerMh: 74500,
    designKrwPerMh: 86000,
    referenceExchangeRate: 1305,
    escalationRate: 3.2,
    note: "2023년 실적 결산 임률 기준",
  },
  {
    year: 2024,
    prodKrwPerMh: 77200,
    designKrwPerMh: 89200,
    referenceExchangeRate: 1320,
    escalationRate: 3.6,
    note: "2024년 노사 협상 타결 기준 단가",
  },
  {
    year: 2025,
    prodKrwPerMh: 80100,
    designKrwPerMh: 92500,
    referenceExchangeRate: 1350,
    escalationRate: 3.8,
    note: "2025년 표준 사업계획 임률",
  },
  {
    year: 2026,
    prodKrwPerMh: 83000,
    designKrwPerMh: 95800,
    referenceExchangeRate: 1380,
    escalationRate: 3.6,
    note: "2026년 본함 견적 기준 표준 연동비",
  },
  {
    year: 2027,
    prodKrwPerMh: 85900,
    designKrwPerMh: 99150,
    referenceExchangeRate: 1360,
    escalationRate: 3.5,
    note: "2027년 중기 임금상승률(3.5%) 반영 추정",
  },
  {
    year: 2028,
    prodKrwPerMh: 88900,
    designKrwPerMh: 102600,
    referenceExchangeRate: 1350,
    escalationRate: 3.5,
    note: "2028년 중기 임금상승률(3.5%) 반영 추정",
  },
  {
    year: 2029,
    prodKrwPerMh: 92000,
    designKrwPerMh: 106200,
    referenceExchangeRate: 1340,
    escalationRate: 3.5,
    note: "2029년 장기 선가 시뮬레이션 기준",
  },
  {
    year: 2030,
    prodKrwPerMh: 95200,
    designKrwPerMh: 109900,
    referenceExchangeRate: 1340,
    escalationRate: 3.5,
    note: "2030년 인도분 표준 연동비 추정",
  },
];

export const DEFAULT_SHIP_PRICE_ITEMS: ShipPriceCostItem[] = [
  // 1. 재료비 그룹
  {
    id: "mat_group",
    code: "1.0",
    label: "재료비",
    category: "material",
    parentId: null,
    depth: 0,
    kind: "group_sum",
    unit: "USD",
    defaultKrwSharePercent: 35,
    formulaChildrenIds: ["mat_equip", "mat_bulk", "mat_steel", "mat_sub_freight"],
    description: "장비 + 벌크 + 강재 + 부자재/운임 합산",
  },
  {
    id: "mat_equip",
    code: "1.1",
    label: "장비",
    category: "material",
    parentId: "mat_group",
    depth: 1,
    kind: "amount_input",
    unit: "USD",
    defaultKrwSharePercent: 25,
    allowExternalLink: "ce_dashboard",
    description: "본함: CE 대시보드 탭 제목열 합계금액 선택 연동 / 타 프로젝트: 수기 입력",
  },
  {
    id: "mat_bulk",
    code: "1.2",
    label: "벌크",
    category: "material",
    parentId: "mat_group",
    depth: 1,
    kind: "amount_input",
    unit: "USD",
    defaultKrwSharePercent: 55,
    allowExternalLink: "bulk_analysis",
    description: "본함: 벌크재 분석 탭 견적금액(00) 합계 연동 / 타 프로젝트: 수기 입력",
  },
  {
    id: "mat_steel",
    code: "1.3",
    label: "강재",
    category: "material",
    parentId: "mat_group",
    depth: 1,
    kind: "amount_input",
    unit: "USD",
    defaultKrwSharePercent: 70,
    description: "후판, 형강 및 특수강재 원가",
  },
  {
    id: "mat_sub_freight",
    code: "1.4",
    label: "부자재/운임",
    category: "material",
    parentId: "mat_group",
    depth: 1,
    kind: "amount_input",
    unit: "USD",
    defaultKrwSharePercent: 60,
    description: "용접재, 도료, 소모성 부자재 및 해상/육상 운임",
  },

  // 2. 노무비 그룹
  {
    id: "labor_group",
    code: "2.0",
    label: "노무비",
    category: "labor",
    parentId: null,
    depth: 0,
    kind: "labor_calc",
    unit: "USD",
    defaultKrwSharePercent: 100,
    mhItemId: "labor_mh",
    rateItemId: "labor_rate",
    description: "생산공수(M/H) × 연동비(USD/MH) 자동 산출 (수기 편집 가능)",
  },
  {
    id: "labor_mh",
    code: "2.1",
    label: "생산공수(M/H)",
    category: "labor",
    parentId: "labor_group",
    depth: 1,
    kind: "mh_input",
    unit: "MH",
    defaultKrwSharePercent: 0,
    description: "선체·의장·도장·시운전 총 생산 투입 공수 (M/H)",
  },
  {
    id: "labor_rate",
    code: "2.2",
    label: "연동비(USD/MH)",
    category: "labor",
    parentId: "labor_group",
    depth: 1,
    kind: "rate_input",
    unit: "USD_PER_MH",
    defaultKrwSharePercent: 100,
    allowChargeRatePopup: "prod",
    description: "연도별 생산 연동비 팝업 선택 연동 및 환율 기준 자동 추정",
  },

  // 3. 경비 그룹 (보증수리비, 중개수수료 제외 — 순수 설계비 외 + 설계비 합산)
  {
    id: "exp_group",
    code: "3.0",
    label: "경비",
    category: "expense",
    parentId: null,
    depth: 0,
    kind: "group_sum",
    unit: "USD",
    defaultKrwSharePercent: 65,
    formulaChildrenIds: ["exp_other", "exp_design_group"],
    description: "설계비 외 + 설계비 합산 (보증수리비·중개수수료 독립 분리)",
  },
  {
    id: "exp_other",
    code: "3.1",
    label: "설계비 외",
    category: "expense",
    parentId: "exp_group",
    depth: 1,
    kind: "amount_input",
    unit: "USD",
    defaultKrwSharePercent: 75,
    description: "선급검사비, 시운전 경비, 보험료, 특허/로열티 등 직접경비",
  },
  {
    id: "exp_design_group",
    code: "3.2",
    label: "설계비",
    category: "expense",
    parentId: "exp_group",
    depth: 1,
    kind: "labor_calc",
    unit: "USD",
    defaultKrwSharePercent: 100,
    mhItemId: "exp_design_mh",
    rateItemId: "exp_design_rate",
    description: "설계공수(MH) × 연동비(USD/MH) 자동 산출 (수기 편집 가능)",
  },
  {
    id: "exp_design_mh",
    code: "3.2.1",
    label: "설계공수(MH)",
    category: "expense",
    parentId: "exp_design_group",
    depth: 2,
    kind: "mh_input",
    unit: "MH",
    defaultKrwSharePercent: 0,
    description: "기본설계·상세설계·생산설계 총 투입 공수 (M/H)",
  },
  {
    id: "exp_design_rate",
    code: "3.2.2",
    label: "연동비(USD/MH)",
    category: "expense",
    parentId: "exp_design_group",
    depth: 2,
    kind: "rate_input",
    unit: "USD_PER_MH",
    defaultKrwSharePercent: 100,
    allowChargeRatePopup: "design",
    description: "연도별 설계 연동비 팝업 선택 연동 및 환율 기준 자동 추정",
  },

  // 3-1. 경비에서 독립 분리된 개별 원가 항목 (보증수리비, 중개수수료)
  {
    id: "exp_warranty",
    code: "4.0",
    label: "보증수리비",
    category: "summary",
    parentId: null,
    depth: 0,
    kind: "amount_input",
    unit: "USD",
    defaultKrwSharePercent: 50,
    defaultContractRatioPercent: 0.4805,
    description:
      "계약금액(추정) × 0.4805% 기본 적용 (비율 직접 편집 및 셀 수식 입력 가능)",
  },
  {
    id: "exp_brokerage",
    code: "5.0",
    label: "중개수수료",
    category: "summary",
    parentId: null,
    depth: 0,
    kind: "amount_input",
    unit: "USD",
    defaultKrwSharePercent: 0,
    defaultContractRatioPercent: 2.0,
    description:
      "계약금액(추정) × 2% 기본 적용 (비율 직접 편집 및 셀 수식 입력 가능)",
  },

  // 4. 상위 요약 및 손익 항목
  {
    id: "mfg_cost",
    code: "6.0",
    label: "제조원가",
    category: "summary",
    parentId: null,
    depth: 0,
    kind: "formula_sum",
    unit: "USD",
    defaultKrwSharePercent: 55,
    formulaChildrenIds: [
      "mat_group",
      "labor_group",
      "exp_group",
      "exp_warranty",
      "exp_brokerage",
    ],
    description: "재료비 + 노무비 + 경비 + 보증수리비 + 중개수수료 합산 제조원가",
  },
  {
    id: "fx_interest",
    code: "7.0",
    label: "환차손/자금이자",
    category: "summary",
    parentId: null,
    depth: 0,
    kind: "amount_input",
    unit: "USD",
    defaultKrwSharePercent: 80,
    description: "선물환 헤지비용, 환차손익 및 제작금융 자금이자",
  },
  {
    id: "total_cost",
    code: "8.0",
    label: "총원가",
    category: "summary",
    parentId: null,
    depth: 0,
    kind: "formula_sum",
    unit: "USD",
    defaultKrwSharePercent: 58,
    formulaChildrenIds: ["mfg_cost", "fx_interest"],
    description: "제조원가 + 환차손/자금이자 총괄 원가",
  },
  {
    id: "contract_price",
    code: "9.0",
    label: "계약금액(추정)",
    category: "summary",
    parentId: null,
    depth: 0,
    kind: "amount_input",
    unit: "USD",
    defaultKrwSharePercent: 0,
    description: "프로젝트별 목표 수주선가 또는 실적 계약금액 (USD)",
  },
  {
    id: "profit_loss",
    code: "10.0",
    label: "손익(율)",
    category: "summary",
    parentId: null,
    depth: 0,
    kind: "formula_sum",
    unit: "USD",
    defaultKrwSharePercent: 0,
    formulaChildrenIds: ["contract_price", "total_cost"],
    description: "계약금액(추정) - 총원가 (우측 비율: 계약금액 대비 영업손익률 %)",
  },
];

/**
 * 기존 저장된 costItems에서도 보증수리비(exp_warranty)와 중개수수료(exp_brokerage)를
 * 경비(exp_group)에서 제외하고 독립 항목으로 정규화하는 마이그레이션 헬퍼
 */
export function normalizeShipPriceCostItems(
  items: ShipPriceCostItem[]
): ShipPriceCostItem[] {
  if (!Array.isArray(items) || items.length === 0) {
    return JSON.parse(JSON.stringify(DEFAULT_SHIP_PRICE_ITEMS));
  }
  const matChildIds = ["mat_equip", "mat_bulk", "mat_steel", "mat_sub_freight"];
  return items.map((item) => {
    if (matChildIds.includes(item.id)) {
      return {
        ...item,
        parentId: "mat_group",
        kind: "amount_input",
        unit: "USD",
      };
    }
    if (item.id === "mat_group") {
      const existingChildren = Array.isArray(item.formulaChildrenIds)
        ? item.formulaChildrenIds
        : [];
      const mergedChildren = Array.from(
        new Set([...matChildIds, ...existingChildren])
      );
      return {
        ...item,
        kind: "group_sum",
        formulaChildrenIds: mergedChildren,
      };
    }
    if (item.id === "exp_group") {
      const nextChildren = (
        item.formulaChildrenIds || ["exp_other", "exp_design_group"]
      ).filter((cid) => cid !== "exp_warranty" && cid !== "exp_brokerage");
      return {
        ...item,
        formulaChildrenIds:
          nextChildren.length > 0
            ? nextChildren
            : ["exp_other", "exp_design_group"],
        description: "설계비 외 + 설계비 합산 (보증수리비·중개수수료 독립 분리)",
      };
    }
    if (item.id === "exp_warranty") {
      return {
        ...item,
        code: item.code === "3.3" ? "4.0" : item.code,
        category: "summary",
        parentId: null,
        depth: 0,
        defaultContractRatioPercent:
          item.defaultContractRatioPercent ?? 0.4805,
        description:
          "계약금액(추정) × 0.4805% 기본 적용 (비율 직접 편집 및 셀 수식 입력 가능)",
      };
    }
    if (item.id === "exp_brokerage") {
      return {
        ...item,
        code: item.code === "3.4" ? "5.0" : item.code,
        category: "summary",
        parentId: null,
        depth: 0,
        defaultContractRatioPercent: item.defaultContractRatioPercent ?? 2.0,
        description:
          "계약금액(추정) × 2% 기본 적용 (비율 직접 편집 및 셀 수식 입력 가능)",
      };
    }
    if (item.id === "mfg_cost") {
      const baseChildren = item.formulaChildrenIds || [
        "mat_group",
        "labor_group",
        "exp_group",
      ];
      const merged = Array.from(
        new Set([...baseChildren, "exp_warranty", "exp_brokerage"])
      );
      return {
        ...item,
        formulaChildrenIds: merged,
        description:
          "재료비 + 노무비 + 경비 + 보증수리비 + 중개수수료 합산 제조원가",
      };
    }
    return item;
  });
}

export const DEFAULT_SHIP_PRICE_PROJECTS: ShipPriceProject[] = [
  {
    id: "proj_base",
    name: "본함",
    isBaseProject: true,
    contractBasis: "",
    dimensions: "",
    exchangeRate: 1380,
    targetYear: 2026,
    cells: {},
  },
  {
    id: "proj_ref_1",
    name: "비교선 1",
    isBaseProject: false,
    contractBasis: "",
    dimensions: "",
    exchangeRate: 1380,
    targetYear: 2026,
    cells: {},
  },
  {
    id: "proj_ref_2",
    name: "비교선 2",
    isBaseProject: false,
    contractBasis: "",
    dimensions: "",
    exchangeRate: 1380,
    targetYear: 2026,
    cells: {},
  },
];

export const DEFAULT_SIMULATION_CONFIG: ShipPriceSimulationConfig = {
  ratioBasis: "total_cost",
  unitScale: "USD", // 기본 달러($) 단위로 표시
  isNormalizedExchangeRate: false,
  simulatedExchangeRate: 1380,
  currentEstimatedExchangeRate: 1380,
  comparisonTargetProjectId: "proj_ref_1",
  selectedItemId: "mat_equip",
  zoomPercent: 100,
  upperZoomPercent: 100,
};

export const DEFAULT_ROW_NOTES: Record<string, RowNoteData> = {};

export const CURRENT_SHIP_PRICE_DATA_VERSION = 4;

export function normalizeShipPriceSheets(
  projects: ShipPriceProject[],
  existingSheets?: ShipPriceComparisonSheet[],
  fallbackHiddenProjectIds?: Record<string, boolean>,
  fallbackDiffColumns?: ShipPriceDiffColumn[],
  fallbackRowNotes?: Record<string, RowNoteData>
): { sheets: ShipPriceComparisonSheet[]; defaultActiveSheetId: string } {
  const safeProjects =
    Array.isArray(projects) && projects.length > 0
      ? projects
      : DEFAULT_SHIP_PRICE_PROJECTS;
  const validProjIdSet = new Set(safeProjects.map((p) => p.id));
  const baseProj =
    safeProjects.find((p) => p.isBaseProject) || safeProjects[0];

  if (Array.isArray(existingSheets) && existingSheets.length > 0) {
    const hasAnySheetNotes = existingSheets.some(
      (s) => s.rowNotes && Object.keys(s.rowNotes).length > 0
    );
    const cleaned = existingSheets.map((sh, idx) => {
      const filteredIds = (sh.projectIds || []).filter((id) =>
        validProjIdSet.has(id)
      );
      const sheetName = sh.name?.trim() || `시트 ${idx + 1}`;
      const isIntegrated =
        sh.id === "sheet_all" ||
        sheetName.includes("전체 통합") ||
        sheetName.includes("전체통합");
      const defaultFirstCompareId =
        existingSheets.find(
          (s) =>
            s.id !== sh.id &&
            s.id !== "sheet_all" &&
            !(s.name || "").includes("전체 통합") &&
            !(s.name || "").includes("전체통합")
        )?.id || null;

      return {
        ...sh,
        id: sh.id || `sheet_${idx + 1}`,
        name: sheetName,
        projectIds:
          filteredIds.length > 0
            ? filteredIds
            : baseProj
            ? [baseProj.id]
            : safeProjects.slice(0, 1).map((p) => p.id),
        hiddenProjectIds: sh.hiddenProjectIds || {},
        diffColumns: Array.isArray(sh.diffColumns) ? sh.diffColumns : [],
        rowNotes:
          sh.rowNotes !== undefined
            ? sh.rowNotes
            : !hasAnySheetNotes && idx === 0 && fallbackRowNotes
            ? JSON.parse(JSON.stringify(fallbackRowNotes))
            : {},
        noteColumnTitle: sh.noteColumnTitle?.trim() || "노트",
        linkedNoteSourceSheetId:
          sh.linkedNoteSourceSheetId !== undefined
            ? sh.linkedNoteSourceSheetId
            : isIntegrated
            ? defaultFirstCompareId
            : null,
      };
    });
    return {
      sheets: cleaned,
      defaultActiveSheetId: cleaned[0].id,
    };
  }

  const others = safeProjects.filter((p) => p.id !== baseProj.id);
  const generatedSheets: ShipPriceComparisonSheet[] = [];

  if (others.length >= 1) {
    generatedSheets.push({
      id: "sheet_ab",
      name: `A-B 시트 (${baseProj.name}·${others[0].name})`,
      projectIds: [baseProj.id, others[0].id],
      hiddenProjectIds: fallbackHiddenProjectIds
        ? { ...fallbackHiddenProjectIds }
        : {},
      diffColumns: Array.isArray(fallbackDiffColumns)
        ? [...fallbackDiffColumns]
        : [],
      rowNotes: fallbackRowNotes
        ? JSON.parse(JSON.stringify(fallbackRowNotes))
        : {},
      noteColumnTitle: "노트",
      linkedNoteSourceSheetId: null,
    });
  }

  if (others.length >= 2) {
    generatedSheets.push({
      id: "sheet_ac",
      name: `A-C 시트 (${baseProj.name}·${others[1].name})`,
      projectIds: [baseProj.id, others[1].id],
      hiddenProjectIds: {},
      diffColumns: [],
      rowNotes: {},
      noteColumnTitle: "노트",
      linkedNoteSourceSheetId: null,
    });
  }

  if (others.length >= 3) {
    others.slice(2).forEach((ot, i) => {
      const letter = String.fromCharCode(68 + i); // D, E, F...
      generatedSheets.push({
        id: `sheet_a_${ot.id}`,
        name: `A-${letter} 시트 (${baseProj.name}·${ot.name})`,
        projectIds: [baseProj.id, ot.id],
        hiddenProjectIds: {},
        diffColumns: [],
        rowNotes: {},
        noteColumnTitle: "노트",
        linkedNoteSourceSheetId: null,
      });
    });
  }

  // 전체 프로젝트를 한 번에 비교할 수 있는 통합 시트도 함께 제공
  if (safeProjects.length > 2 || generatedSheets.length === 0) {
    generatedSheets.push({
      id: "sheet_all",
      name:
        generatedSheets.length === 0
          ? `A-B 시트 (${safeProjects.map((p) => p.name).join("·")})`
          : `전체 통합 시트 (${safeProjects.length}개 프로젝트)`,
      projectIds: safeProjects.map((p) => p.id),
      hiddenProjectIds: fallbackHiddenProjectIds
        ? { ...fallbackHiddenProjectIds }
        : {},
      diffColumns: Array.isArray(fallbackDiffColumns)
        ? [...fallbackDiffColumns]
        : [],
      rowNotes: {},
      noteColumnTitle: "노트",
      linkedNoteSourceSheetId: generatedSheets[0]?.id || null,
    });
  }

  return {
    sheets: generatedSheets,
    defaultActiveSheetId: generatedSheets[0]?.id || "sheet_ab",
  };
}

export function createInitialShipPriceStore(): ShipPriceAnalysisStore {
  const initProjects: ShipPriceProject[] = JSON.parse(
    JSON.stringify(DEFAULT_SHIP_PRICE_PROJECTS)
  );
  const { sheets, defaultActiveSheetId } = normalizeShipPriceSheets(
    initProjects
  );
  return {
    projects: initProjects,
    costItems: JSON.parse(JSON.stringify(DEFAULT_SHIP_PRICE_ITEMS)),
    chargeRateTable: JSON.parse(JSON.stringify(DEFAULT_CHARGE_RATE_TABLE)),
    simulationConfig: { ...DEFAULT_SIMULATION_CONFIG },
    rowNotes: {},
    sheetStyles: { headers: {}, rows: {}, cells: {} },
    customMetaRows: [],
    diffColumns: [],
    sheets,
    activeSheetId: defaultActiveSheetId,
    hiddenProjectIds: {},
    dataVersion: CURRENT_SHIP_PRICE_DATA_VERSION,
    lastUpdated: Date.now(),
  };
}


/**
 * 숫자 파싱 유틸리티
 */
export function parseSafeNum(val: any): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (!val) return 0;
  const cleaned = String(val).replace(/,/g, "").replace(/[^\d.-]/g, "");
  const parsed = parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * 수식(=123+50, 1200+350, (100+20)*1.5, =10000*2%, =[계약금액]*0.4805% 등) 및 일반 숫자를 안전하게 계산하는 유틸리티
 * 앞쪽 '=' 기호, '%', 항목 참조([계약금액], [재료비], [1.1] 등), '$', '₩', ',' 문자가 포함되어 있어도 정상적으로 사칙연산을 수행합니다.
 */
export function evaluateSafeFormulaExpression(
  expr: any,
  referenceValues?: Record<string, number>
): number {
  if (typeof expr === "number") return Number.isFinite(expr) ? expr : 0;
  const rawStr = String(expr ?? "").trim();
  if (!rawStr) return 0;

  let substituted = rawStr.replace(/^=+/, "").trim();

  // [계약금액], [계약금액(추정)], [재료비], [1.1] 등 항목 참조 치환
  if (referenceValues) {
    substituted = substituted.replace(/\[([^\]]+)\]/g, (_, token) => {
      const key = String(token || "").trim();
      if (referenceValues[key] !== undefined) {
        return String(referenceValues[key]);
      }
      return "0";
    });
    // 대괄호 없이 한글 예약어(계약금액, 재료비, 노무비, 경비, 제조원가, 총원가)를 직접 쓴 수식도 치환 지원
    const directKeywords = [
      "계약금액(추정)",
      "계약금액",
      "제조원가",
      "총원가",
      "재료비",
      "노무비",
      "경비",
      "장비",
      "벌크",
      "강재",
    ];
    for (const kw of directKeywords) {
      if (substituted.includes(kw) && referenceValues[kw] !== undefined) {
        substituted = substituted.split(kw).join(String(referenceValues[kw]));
      }
    }
  }

  // 콤마/통화기호/공백 제거 및 퍼센트(%) 기호를 *0.01로 변환
  const withoutEq = substituted
    .replace(/[,$₩원\s]/g, "")
    .replace(/(\d+(?:\.\d+)?)%/g, "($1*0.01)")
    .trim();
  if (!withoutEq) return 0;

  // 순수 숫자인 경우 즉시 반환
  if (/^[+-]?\d+(\.\d+)?$/.test(withoutEq)) {
    const n = parseFloat(withoutEq);
    return Number.isFinite(n) ? n : 0;
  }

  // 숫자와 사칙연산자(+, -, *, /), 소수점(.), 괄호((, ))만으로 구성된 수식인 경우 안전 계산
  if (/^[0-9+\-*/.()]+$/.test(withoutEq)) {
    try {
      const tokens = withoutEq.match(/(\d+(?:\.\d+)?|[+\-*/()])/g);
      if (tokens && tokens.length > 0) {
        let pos = 0;
        const parseExpr = (): number => {
          let val = parseTerm();
          while (pos < tokens.length && (tokens[pos] === "+" || tokens[pos] === "-")) {
            const op = tokens[pos++];
            const right = parseTerm();
            val = op === "+" ? val + right : val - right;
          }
          return val;
        };
        const parseTerm = (): number => {
          let val = parseFactor();
          while (pos < tokens.length && (tokens[pos] === "*" || tokens[pos] === "/")) {
            const op = tokens[pos++];
            const right = parseFactor();
            if (op === "*") val *= right;
            else val = right !== 0 ? val / right : 0;
          }
          return val;
        };
        const parseFactor = (): number => {
          if (pos >= tokens.length) return 0;
          const tok = tokens[pos];
          if (tok === "+") {
            pos++;
            return parseFactor();
          }
          if (tok === "-") {
            pos++;
            return -parseFactor();
          }
          if (tok === "(") {
            pos++;
            const val = parseExpr();
            if (tokens[pos] === ")") pos++;
            return val;
          }
          pos++;
          const num = parseFloat(tok);
          return Number.isFinite(num) ? num : 0;
        };

        const result = parseExpr();
        if (Number.isFinite(result)) {
          return result;
        }
      }
    } catch {}
  }

  return parseSafeNum(withoutEq);
}

/**
 * CE 대시보드에서 단일 행(Requirement)의 특정 컬럼 값을 안전하게 추출
 */
export function resolveCERequirementColValue(
  req: any,
  col: any,
  columns: any[],
  tabDataMap: Record<string, any>,
  quoteExchangeRates?: any
): number {
  if (!req || !col) return 0;
  const colId = typeof col === "string" ? col : col.id;
  const colLabel = typeof col === "object" ? col.label : "";

  try {
    const resolved = resolveColumnValue(
      req,
      colId,
      columns,
      tabDataMap,
      [],
      quoteExchangeRates
    );
    if (resolved !== undefined && resolved !== null && String(resolved).trim() !== "") {
      const num = parseSafeNum(resolved);
      if (num !== 0 || String(resolved).trim() === "0") {
        return num;
      }
    }
  } catch {}

  const direct =
    req.customColumns?.[colId] ??
    (colLabel ? req.customColumns?.[colLabel] : undefined) ??
    (req as any)[colId];

  if (typeof direct === "string" && direct.trim().startsWith("=")) {
    return evaluateSafeFormulaExpression(direct);
  }
  return parseSafeNum(direct);
}

/**
 * CE 대시보드 탭에서 선택 가능한 컬럼 목록과 각 컬럼의 실시간 합계를 계산
 */
export function getCEDashboardColumnSums(
  tabDataMap: Record<string, any>,
  quoteExchangeRates?: any,
  onlyAppliedItems: boolean = true
): {
  tabId: string;
  colId: string;
  label: string;
  sum: number;
  rowCount: number;
  appliedCount: number;
}[] {
  const ceTab =
    tabDataMap?.["ce_dashboard_example"] ||
    tabDataMap?.["ce_dashboard"] ||
    Object.values(tabDataMap || {}).find(
      (t: any) =>
        Array.isArray(t?.columns) &&
        t.columns.some((c: any) => c.id === "amount_quote" || c.label?.includes("견적"))
    );

  if (!ceTab || !Array.isArray(ceTab.columns)) return [];

  const requirements = Array.isArray(ceTab.requirements) ? ceTab.requirements : [];
  const columns = ceTab.columns;

  // 적용 여부(apply) 컬럼 식별
  const applyCol = columns.find(
    (c: any) => c.id === "apply" || c.label === "적용" || c.label?.includes("적용")
  );

  const results: {
    tabId: string;
    colId: string;
    label: string;
    sum: number;
    rowCount: number;
    appliedCount: number;
  }[] = [];

  columns.forEach((col: any) => {
    if (!col || col.id === "id" || col.id === "custom_index" || col.id === "checkbox") return;
    let sum = 0;
    let appliedCount = 0;
    let numericCount = 0;

    requirements.forEach((req: any) => {
      if (!req) return;
      if (onlyAppliedItems && applyCol) {
        const applyVal = String(
          req.customColumns?.[applyCol.id] ?? (req as any)[applyCol.id] ?? ""
        )
          .trim()
          .toUpperCase();
        if (
          applyVal === "X" ||
          applyVal === "N" ||
          applyVal === "미적용" ||
          applyVal === "제외" ||
          applyVal === "FALSE"
        ) {
          return;
        }
      }
      appliedCount++;
      const num = resolveCERequirementColValue(
        req,
        col,
        columns,
        tabDataMap,
        quoteExchangeRates
      );
      if (num !== 0) {
        numericCount++;
        sum += num;
      }
    });

    const isLikelyNumericCol =
      col.type === "number" ||
      col.type === "formula" ||
      col.type === "currency" ||
      col.type === "currency_usd" ||
      col.type === "inflation_pv" ||
      col.type === "partial_quote_sum" ||
      col.id.includes("amount") ||
      col.id.includes("price") ||
      col.id.includes("usd") ||
      col.id.includes("cost") ||
      col.label?.includes("금액") ||
      col.label?.includes("단가") ||
      col.label?.includes("원가") ||
      col.label?.includes("합계") ||
      numericCount > 0;

    if (isLikelyNumericCol) {
      results.push({
        tabId: "ce_dashboard_example",
        colId: col.id,
        label: col.label || col.id,
        sum,
        rowCount: requirements.length,
        appliedCount,
      });
    }
  });

  return results;
}

/**
 * 노트 내부 금액 합산 산출기에서 CE 대시보드의 개별 항목(행)을 선택하여 연동할 수 있도록 목록 반환
 */
export function getCEDashboardItemsForLinking(
  tabDataMap: Record<string, any>,
  quoteExchangeRates?: any
): {
  columns: { id: string; label: string }[];
  rows: {
    reqId: string;
    title: string;
    category: string;
    isApplied: boolean;
    valuesByCol: Record<string, number>;
  }[];
} {
  const ceTab =
    tabDataMap?.["ce_dashboard_example"] ||
    tabDataMap?.["ce_dashboard"] ||
    Object.values(tabDataMap || {}).find(
      (t: any) => Array.isArray(t?.columns) && Array.isArray(t?.requirements)
    );

  if (!ceTab || !Array.isArray(ceTab.columns)) {
    return { columns: [], rows: [] };
  }

  const columns: any[] = ceTab.columns;
  const requirements: any[] = Array.isArray(ceTab.requirements) ? ceTab.requirements : [];

  const applyCol = columns.find(
    (c: any) => c.id === "apply" || c.label === "적용" || c.label?.includes("적용")
  );
  const titleCol = columns.find(
    (c: any) =>
      c.id === "title" ||
      c.id === "equip_name" ||
      c.label?.includes("장비명") ||
      c.label?.includes("품명") ||
      c.label?.includes("항목")
  );

  // 금액/수치형 컬럼 추출
  const numericCols = columns
    .filter((col: any) => {
      if (!col || col.id === "id" || col.id === "custom_index" || col.id === "title") return false;
      return (
        col.type === "number" ||
        col.type === "formula" ||
        col.type === "currency" ||
        col.type === "currency_usd" ||
        col.type === "inflation_pv" ||
        col.type === "partial_quote_sum" ||
        col.id.includes("amount") ||
        col.id.includes("price") ||
        col.id.includes("usd") ||
        col.id.includes("cost") ||
        col.label?.includes("금액") ||
        col.label?.includes("단가") ||
        col.label?.includes("견적")
      );
    })
    .map((c: any) => ({ id: c.id, label: c.label || c.id }));

  const fallbackCols =
    numericCols.length > 0
      ? numericCols
      : columns
          .filter((c: any) => c && c.id !== "id" && c.id !== "title")
          .map((c: any) => ({ id: c.id, label: c.label || c.id }));

  const rows = requirements.map((req: any, idx: number) => {
    const rawTitle =
      (titleCol
        ? req.customColumns?.[titleCol.id] ?? (req as any)[titleCol.id]
        : undefined) ||
      req.title ||
      req.customColumns?.equip_name ||
      req.customColumns?.name ||
      req.id ||
      `항목 ${idx + 1}`;

    const applyVal = applyCol
      ? String(req.customColumns?.[applyCol.id] ?? (req as any)[applyCol.id] ?? "")
          .trim()
          .toUpperCase()
      : "O";
    const isApplied = !(
      applyVal === "X" ||
      applyVal === "N" ||
      applyVal === "미적용" ||
      applyVal === "제외" ||
      applyVal === "FALSE"
    );

    const valuesByCol: Record<string, number> = {};
    fallbackCols.forEach((nc) => {
      const colObj = columns.find((c: any) => c.id === nc.id) || nc;
      valuesByCol[nc.id] = resolveCERequirementColValue(
        req,
        colObj,
        columns,
        tabDataMap,
        quoteExchangeRates
      );
    });

    // 스프레드시트의 모든 컬럼 셀 데이터(한글, 영문, 메이커, 모델, 규격, SWBS, 비고 등)를 검색 텍스트로 통합
    const allCellTextParts: string[] = [
      String(req.id || ""),
      String(rawTitle || ""),
      String(req.title || ""),
      String(req.category || ""),
    ];
    if (req.customColumns && typeof req.customColumns === "object") {
      Object.entries(req.customColumns).forEach(([k, val]) => {
        if (val !== undefined && val !== null && String(val).trim() !== "") {
          allCellTextParts.push(String(val).trim());
        }
      });
    }
    const allSearchText = allCellTextParts.join(" ").toLowerCase();

    // 부가 식별 정보 (영문명, 메이커, SWBS, 규격 등) 요약
    const extraInfoParts: string[] = [];
    const swbsVal = req.customColumns?.swbs || req.customColumns?.swbs_code || req.category;
    if (swbsVal) extraInfoParts.push(`[${swbsVal}]`);
    const enName = req.customColumns?.equip_name_en || req.customColumns?.title_en || req.customColumns?.name_en;
    if (enName) extraInfoParts.push(String(enName));
    const makerVal = req.customColumns?.maker || req.customColumns?.supplier || req.customColumns?.vendor;
    if (makerVal) extraInfoParts.push(`제작사: ${makerVal}`);
    const specVal = req.customColumns?.spec || req.customColumns?.model;
    if (specVal) extraInfoParts.push(`규격/모델: ${specVal}`);

    return {
      reqId: String(req.id || `row_${idx}`),
      title: String(rawTitle).trim() || `항목 ${idx + 1}`,
      category: String(req.category || req.customColumns?.swbs || req.customColumns?.system || ""),
      isApplied,
      valuesByCol,
      customColumns: req.customColumns ? { ...req.customColumns } : {},
      allSearchText,
      extraDisplayInfo: extraInfoParts.join(" · "),
    };
  });

  return { columns: fallbackCols, rows };
}

const BULK_SUBTAB_IDS = [
  "hull",
  "anticorrosion",
  "outfitting",
  "hvac",
  "system",
  "accommodation",
  "mach_equip",
  "mach_pipe",
  "outfit_pipe",
  "mach_steel",
  "weapon",
  "electrical",
  "apparatus",
  "stern_bow",
];

function extractBulkQuoteIndex(colId?: string, colLabel?: string): number {
  const idStr = (colId || "").trim();
  const labelStr = (colLabel || "").trim();
  if (idStr === "quote_amount" || idStr === "amount_1") return 1;
  const m1 = idStr.match(/^(?:amount|quote_amount)_(\d+)$/i);
  if (m1) return parseInt(m1[1], 10) || 1;
  const m2 = labelStr.replace(/\s+/g, "").match(/견적금액\(?(\d+)\)?/);
  if (m2) return parseInt(m2[1], 10) || 1;
  return 1;
}

/**
 * 벌크재 분석 탭에서 견적금액(00) 컬럼 목록과 각 컬럼의 실시간 합계를 계산
 * (분석 요약 시트의 직접 저장값뿐만 아니라 14개 세부탭(subTabs)의 실시간 합산값까지 완벽하게 연동)
 */
export function getBulkAnalysisColumnSums(
  tabDataMap: Record<string, any>,
  quoteExchangeRates?: any
): {
  tabId: string;
  colId: string;
  label: string;
  sum: number;
  rowCount: number;
  isQuoteAmountCol: boolean;
}[] {
  const bulkTab = tabDataMap?.["bulk_analysis"];
  if (!bulkTab) return [];

  const bulkStore = (bulkTab as any).bulkStore || bulkTab;
  const subTabs = bulkStore?.subTabs || (bulkTab as any).subTabs || {};
  const analysisSub = subTabs?.analysis || bulkTab;
  const bulkMetricsRate = Number(bulkStore?.metrics?.usdKrw || (bulkTab as any)?.metrics?.usdKrw || 0);
  const effectiveExchangeRates =
    quoteExchangeRates?.USD_KRW || quoteExchangeRates?.USD || quoteExchangeRates?.KRW
      ? quoteExchangeRates
      : bulkMetricsRate > 0
      ? { ...(quoteExchangeRates || {}), USD_KRW: bulkMetricsRate, KRW: bulkMetricsRate, USD: bulkMetricsRate }
      : quoteExchangeRates;

  const rawColumns = Array.isArray(analysisSub?.columns) ? analysisSub.columns : [];
  const requirements = Array.isArray(analysisSub?.requirements) ? analysisSub.requirements : [];

  // 기본 견적금액(1), 견적금액(2) 컬럼이 누락되어 있더라도 보장
  const colList: any[] = [...rawColumns];
  if (!colList.some((c) => c && c.id === "amount_1")) {
    colList.unshift({ id: "amount_1", label: "견적금액(1)", type: "number" });
  }
  if (!colList.some((c) => c && c.id === "amount_2")) {
    colList.push({ id: "amount_2", label: "견적금액(2)", type: "number" });
  }

  // 세부탭 데이터를 포함한 enrichedTabDataMap 구성
  const enrichedTabDataMap: Record<string, any> = { ...(tabDataMap || {}) };
  Object.keys(subTabs).forEach((subId) => {
    enrichedTabDataMap[`bulk_${subId}`] = subTabs[subId];
  });

  const computeSubTabSumForQuoteIndex = (quoteIdx: number, targetColId: string): number => {
    let totalAcrossFields = 0;
    BULK_SUBTAB_IDS.forEach((fieldId) => {
      const st = subTabs[fieldId];
      if (!st || !Array.isArray(st.requirements) || st.requirements.length === 0) return;
      const stCols: any[] = Array.isArray(st.columns) ? st.columns : [];

      // 해당 차수(quoteIdx)에 매칭되는 세부탭 컬럼 탐색
      let matchedCol = stCols.find((c: any) => {
        if (!c) return false;
        const cleanLbl = String(c.label || "").replace(/\s+/g, "");
        if (quoteIdx === 1) {
          return (
            c.id === "quote_amount" ||
            c.id === "amount_1" ||
            cleanLbl.startsWith("견적금액(1)") ||
            cleanLbl === "견적금액"
          );
        }
        return (
          c.id === `amount_${quoteIdx}` ||
          c.id === `quote_amount_${quoteIdx}` ||
          cleanLbl.startsWith(`견적금액(${quoteIdx})`) ||
          cleanLbl.startsWith(`견적금액${quoteIdx}`)
        );
      });

      if (!matchedCol && quoteIdx === 1) {
        matchedCol = { id: "quote_amount", label: "견적금액(1)" };
      } else if (!matchedCol) {
        matchedCol = { id: targetColId, label: `견적금액(${quoteIdx})` };
      }

      st.requirements.forEach((r: any) => {
        if (!r) return;
        const val = resolveCERequirementColValue(
          r,
          matchedCol,
          stCols,
          enrichedTabDataMap,
          effectiveExchangeRates
        );
        totalAcrossFields += val;
      });
    });
    return totalAcrossFields;
  };

  const results: {
    tabId: string;
    colId: string;
    label: string;
    sum: number;
    rowCount: number;
    isQuoteAmountCol: boolean;
  }[] = [];

  const seenColIds = new Set<string>();

  colList.forEach((col: any) => {
    if (!col || !col.id || col.id === "id" || col.id === "field" || col.id.startsWith("ratio_")) return;
    if (seenColIds.has(col.id)) return;
    seenColIds.add(col.id);

    let sumFromAnalysisRows = 0;
    let numericCount = 0;

    requirements.forEach((req: any) => {
      if (!req) return;
      const num = resolveCERequirementColValue(
        req,
        col,
        colList,
        enrichedTabDataMap,
        effectiveExchangeRates
      );
      if (num !== 0) {
        numericCount++;
        sumFromAnalysisRows += num;
      }
    });

    const isQuoteAmountCol =
      col.id.startsWith("amount") ||
      col.id === "quote_amount" ||
      Boolean(col.label?.includes("견적금액")) ||
      col.id.startsWith("swbs_");

    let finalSum = sumFromAnalysisRows;
    // 분석 요약 시트 행에 직접 숫자가 없거나 0인 경우 14개 세부탭(subTabs)에서 실시간 집계
    if (
      finalSum === 0 &&
      (col.id.startsWith("amount_") ||
        col.id === "quote_amount" ||
        col.label?.includes("견적금액")) &&
      !col.id.includes("diff")
    ) {
      const qIdx = extractBulkQuoteIndex(col.id, col.label);
      const dynamicSubTabSum = computeSubTabSumForQuoteIndex(qIdx, col.id);
      if (dynamicSubTabSum !== 0) {
        finalSum = dynamicSubTabSum;
      }
    }

    if (isQuoteAmountCol || col.type === "number" || numericCount > 0) {
      results.push({
        tabId: "bulk_analysis",
        colId: col.id,
        label: col.label || col.id,
        sum: finalSum,
        rowCount: requirements.length || BULK_SUBTAB_IDS.length,
        isQuoteAmountCol,
      });
    }
  });

  return results;
}

