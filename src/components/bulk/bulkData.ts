/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Column, Requirement } from "../../types";
import { BulkMetrics } from "./bulkTypes";

export const BULK_FIELDS = [
  { id: "hull", name: "선체", desc: "외판, 갑판, 격벽, 종횡늑골 등 강재 및 선체 구조물", sampleItem: "AH36 고장력 후판" },
  { id: "anticorrosion", name: "방식", desc: "하도, 중도, 방오도료, 희생양극 등 도장 및 부식방지재", sampleItem: "에폭시 방청도료" },
  { id: "outfitting", name: "선장", desc: "계선/계류장치, 양묘기, 구명설비, 하역설비 등 선체 의장품", sampleItem: "전동식 양묘 윈치" },
  { id: "hvac", name: "공조", desc: "공기조화기, 냉동기, 송풍기, 덕트 및 댐퍼류", sampleItem: "공기조화기 (AHU)" },
  { id: "system", name: "시스템", desc: "통합제어시스템, 자동화 제어반, 네트워크 및 통신 소프트웨어", sampleItem: "통합제어 플랫폼 모듈" },
  { id: "accommodation", name: "선실", desc: "거주구 내장재, 단열재, 선실 가구 및 위생설비", sampleItem: "불연 단열재 패널" },
  { id: "mach_equip", name: "기장장비", desc: "주기관, 추진축계, 발전기, 타기 및 기관실 주요 기기", sampleItem: "주기관 냉각수 펌프" },
  { id: "mach_pipe", name: "기장배관", desc: "기관실 연료유, 윤활유, 해수/청수 배관 및 밸브류", sampleItem: "연료유 공급 배관재" },
  { id: "outfit_pipe", name: "선장배관", desc: "갑판 빌지, 평형수(Ballast), 소화배관 및 통기관류", sampleItem: "발라스트 배관 파이프" },
  { id: "mach_steel", name: "기장철의장", desc: "기관실 바닥판(Floor Plate), 사다리, 발판 및 장비 지지대", sampleItem: "기관실 발판 및 사다리" },
  { id: "weapon", name: "무장", desc: "함포, 유도탄 발사체계, 탄약고 설비 및 사격통제 연동품", sampleItem: "무장 인터페이스 콘솔" },
  { id: "electrical", name: "전장", desc: "주배전반, 전력케이블, 조명설비, 변압기 및 전동기", sampleItem: "주 배전반 (MSBD)" },
  { id: "apparatus", name: "장치", desc: "특수 임무장치, 인양장치, 소화장치 및 특수보기류", sampleItem: "갑판 특수 인양장치" },
  { id: "stern_bow", name: "함수품", desc: "함수/함미 구조물, 구상선수, 스템 및 특수 선체 부착품", sampleItem: "구상선수 모듈 및 스템재" },
] as const;

export const BULK_SUB_TABS = [
  { id: "analysis", name: "분석", isSummary: true },
  ...BULK_FIELDS.map((f) => ({ id: f.id, name: f.name, isSummary: false })),
];

export const BULK_ANALYSIS_COLUMNS: Column[] = [
  { id: "id", label: "Req.ID", width: 90 },
  { id: "field", label: "분야", width: 130, isCustom: true },
  { id: "amount_1", label: "견적금액(1)", width: 140, isCustom: true, type: "number", currencyUnit: "KRW" },
  { id: "amount_2", label: "견적금액(2)", width: 140, isCustom: true, type: "number", currencyUnit: "KRW" },
  { id: "remarks", label: "장비수량", width: 80, isCustom: true },
  { id: "swbs_100", label: "SWBS(100)", width: 125, isCustom: true, type: "number", currencyUnit: "KRW" },
  { id: "swbs_200", label: "SWBS(200)", width: 125, isCustom: true, type: "number", currencyUnit: "KRW" },
  { id: "swbs_300", label: "SWBS(300)", width: 125, isCustom: true, type: "number", currencyUnit: "KRW" },
  { id: "swbs_400", label: "SWBS(400)", width: 125, isCustom: true, type: "number", currencyUnit: "KRW" },
  { id: "swbs_500", label: "SWBS(500)", width: 125, isCustom: true, type: "number", currencyUnit: "KRW" },
  { id: "swbs_600", label: "SWBS(600)", width: 125, isCustom: true, type: "number", currencyUnit: "KRW" },
  { id: "swbs_700", label: "SWBS(700)", width: 125, isCustom: true, type: "number", currencyUnit: "KRW" },
];

export const BULK_FIELD_COLUMNS: Column[] = [
  { id: "id", label: "Req.ID", width: 90 },
  { id: "custom_index", label: "순번", width: 65, isCustom: true },
  { id: "quantity_type", label: "물량 구분", width: 120, isCustom: true },
  { id: "quantity_sub_type", label: "세부 물량 구분", width: 140, isCustom: true },
  { id: "budget_code", label: "예산코드", width: 110, isCustom: true },
  { id: "budget_name", label: "예산코드명", width: 150, isCustom: true },
  { id: "unit", label: "단위", width: 75, isCustom: true },
  { id: "quantity", label: "물량", width: 95, isCustom: true, type: "number" },
  { id: "material_unit", label: "단위(재료비)", width: 95, isCustom: true },
  { id: "material_qty", label: "물량(재료비)", width: 95, isCustom: true, type: "number" },
  { id: "qty_rationale", label: "물량추정 근거", width: 160, isCustom: true },
  { id: "base_price", label: "기준단가", width: 120, isCustom: true, type: "number" },
  { id: "base_price_date", label: "기준단가 기준일", width: 125, isCustom: true, type: "date" },
  { id: "order_date_estimate", label: "발주 시점(예상)", width: 130, isCustom: true, type: "date" },
  { id: "quote_price", label: "견적 단가", width: 120, isCustom: true, type: "number" },
  { id: "price_rationale", label: "단가 추정근거", width: 160, isCustom: true },
  { id: "quote_amount", label: "견적금액(1)", width: 140, isCustom: true, type: "number" },
  { id: "amount_2", label: "견적금액(2) (비교견적)", width: 140, isCustom: true, type: "number" },
  { id: "swbs_code", label: "swbs code", width: 110, isCustom: true },
];

export const DEFAULT_SHIP_INFLATION_RATES = [
  { word: "선체", rate: 3.0, baseShip: "H1001", note: "선체구조용 고장력강재 물가지수" },
  { word: "방식", rate: 2.8, baseShip: "H1002", note: "도장 및 부식방지재 물가지수" },
  { word: "선장", rate: 3.1, baseShip: "H1003", note: "계류/양묘 및 선체의장품 물가지수" },
  { word: "공조", rate: 3.0, baseShip: "H1004", note: "공조기 및 덕트류 물가지수" },
  { word: "시스템", rate: 3.5, baseShip: "H1005", note: "통합제어시스템 및 소프트웨어" },
  { word: "선실", rate: 2.7, baseShip: "H1006", note: "선실 내장재 및 단열재" },
  { word: "기장장비", rate: 3.2, baseShip: "H1007", note: "주기관 및 추진축계 기자재" },
  { word: "기장배관", rate: 3.4, baseShip: "H1008", note: "기관실 연료유/윤활유 배관재" },
  { word: "선장배관", rate: 3.3, baseShip: "H1009", note: "갑판 소화/발라스트 배관재" },
  { word: "기장철의장", rate: 3.0, baseShip: "H1010", note: "기관실 발판 및 구조철의장" },
  { word: "무장", rate: 3.6, baseShip: "H1011", note: "전투체계 및 무장연동품" },
  { word: "전장", rate: 3.3, baseShip: "H1012", note: "주배전반 및 전력케이블" },
  { word: "장치", rate: 2.9, baseShip: "H1013", note: "특수보기 및 임무장치류" },
  { word: "함수품", rate: 3.1, baseShip: "H1014", note: "함수/함미 특수구조 및 부착품 물가지수" },
];

export const DEFAULT_BULK_METRICS: BulkMetrics = {
  usdKrw: 1340,
  usdEur: 1.16,
  usdJpy: 159,
  usdGbp: 1.30,
  inflationRate: 3.0,
  discountRate: 0,
  baseYear: 2024,
  targetYear: 2030,
  targetDate: "2030-06-01",
  laborRatio: 15.0,
  indirectRatio: 12.0,
  inflationRatesList: [...DEFAULT_SHIP_INFLATION_RATES],
};

// Generates sample requirements for a field
function generateSampleFieldRequirements(fieldId: string, fieldName: string, prefixCode: number): Requirement[] {
  const samples = [
    {
      subType: "기본자재",
      unit: "TON",
      qty: 120,
      basePrice: 1250000,
      swbs: `${prefixCode}10`,
      rationale: "선형 기본설계 물량 산출서 기준",
    },
    {
      subType: "가공 및 블록재",
      unit: "EA",
      qty: 45,
      basePrice: 4200000,
      swbs: `${prefixCode}20`,
      rationale: "유사 선박 실적선 투입물량 대비 105%",
    },
    {
      subType: "의장 및 조립품",
      unit: "SET",
      qty: 12,
      basePrice: 18500000,
      swbs: `${prefixCode}30`,
      rationale: "제작사 RFI 공식 견적 회신가",
    },
  ];

  return samples.map((item, idx) => {
    // Inflation factor: 3.5% for 3 years
    const inflationFactor = Math.pow(1 + 0.035, 3);
    const quotePrice = Math.round(item.basePrice * inflationFactor);
    const quoteAmount = Math.round(item.qty * quotePrice);
    const quoteAmount2 = Math.round(quoteAmount * 0.96); // 비교견적 기본 샘플값

    return {
      id: `REQ-${fieldId.toUpperCase()}-${String(idx + 1).padStart(3, "0")}`,
      title: `${fieldName} ${item.subType}`,
      priority: "MEDIUM",
      assignees: [],
      dueDate: "2027-06-30",
      status: "IN_PROGRESS",
      customColumns: {
        custom_index: String(idx + 1),
        quantity_type: "벌크재",
        quantity_sub_type: item.subType,
        budget_code: `B-${prefixCode}0${idx + 1}`,
        budget_name: `${fieldName} ${item.subType} 예산`,
        unit: item.unit,
        quantity: String(item.qty),
        material_unit: item.unit,
        material_qty: String(item.qty),
        qty_rationale: item.rationale,
        base_price: String(item.basePrice),
        base_price_date: "2024-03-15",
        order_date_estimate: "2027-02-28",
        quote_price: String(quotePrice),
        price_rationale: "기준단가 대비 연 3.5% 물가상승률 적용(3개년)",
        quote_amount: String(quoteAmount),
        amount_2: String(quoteAmount2),
        spec_ratio_name: "미적용",
        spec_ratio_val: "1.0",
        swbs_code: item.swbs,
      },
    };
  });
}

// Initial Data builder for bulk analysis
export function createInitialBulkData() {
  const subTabs: Record<string, { requirements: Requirement[]; columns: Column[] }> = {};

  // 1. Create subtab requirements for all 14 fields
  BULK_FIELDS.forEach((field, fIdx) => {
    const swbsPrefix = (fIdx % 7) + 1; // 100 ~ 700
    subTabs[field.id] = {
      columns: [...BULK_FIELD_COLUMNS],
      requirements: generateSampleFieldRequirements(field.id, field.name, swbsPrefix),
    };
  });

  // 2. Compute initial '분석' (analysis) summary rows
  let grandTotal = 0;
  const fieldSummaries = BULK_FIELDS.map((field) => {
    const reqs = subTabs[field.id]?.requirements || [];
    let fieldAmount = 0;
    let fieldAmount2 = 0;
    let fieldConverted = 0;
    let quoteItemCount = 0;
    const swbsSums: Record<string, number> = {
      swbs_100: 0,
      swbs_200: 0,
      swbs_300: 0,
      swbs_400: 0,
      swbs_500: 0,
      swbs_600: 0,
      swbs_700: 0,
    };

    reqs.forEach((r) => {
      const amt = Number(r.customColumns?.quote_amount) || 0;
      const amt2 = Number(r.customColumns?.amount_2) || 0;
      const mQty = Number(r.customColumns?.material_qty) || 0;
      const qPrice = Number(r.customColumns?.quote_price) || 0;
      const swbs = String(r.customColumns?.swbs_code || "");

      fieldAmount += amt;
      fieldAmount2 += amt2;
      fieldConverted += mQty * qPrice;
      if (amt > 0) quoteItemCount++;

      if (swbs.startsWith("1")) swbsSums.swbs_100 += amt;
      else if (swbs.startsWith("2")) swbsSums.swbs_200 += amt;
      else if (swbs.startsWith("3")) swbsSums.swbs_300 += amt;
      else if (swbs.startsWith("4")) swbsSums.swbs_400 += amt;
      else if (swbs.startsWith("5")) swbsSums.swbs_500 += amt;
      else if (swbs.startsWith("6")) swbsSums.swbs_600 += amt;
      else if (swbs.startsWith("7")) swbsSums.swbs_700 += amt;
    });

    grandTotal += fieldAmount;

    return {
      fieldId: field.id,
      fieldName: field.name,
      amount: fieldAmount,
      amount2: fieldAmount2,
      converted: fieldConverted,
      quoteItemCount,
      swbsSums,
    };
  });

  const analysisRequirements: Requirement[] = fieldSummaries.map((f, idx) => {
    return {
      id: `REQ-${String(idx + 1).padStart(3, "0")}`,
      title: f.fieldName,
      priority: "MEDIUM",
      assignees: [],
      dueDate: "",
      status: "TODO",
      customColumns: {
        field: f.fieldName,
        amount_1: String(f.amount),
        amount_2: String(f.amount2),
        remarks: `${f.quoteItemCount}개`,
        swbs_100: String(f.swbsSums.swbs_100),
        swbs_200: String(f.swbsSums.swbs_200),
        swbs_300: String(f.swbsSums.swbs_300),
        swbs_400: String(f.swbsSums.swbs_400),
        swbs_500: String(f.swbsSums.swbs_500),
        swbs_600: String(f.swbsSums.swbs_600),
        swbs_700: String(f.swbsSums.swbs_700),
      },
    };
  });

  subTabs["analysis"] = {
    columns: [...BULK_ANALYSIS_COLUMNS],
    requirements: analysisRequirements,
  };

  return {
    activeSubTab: "analysis",
    metrics: { ...DEFAULT_BULK_METRICS },
    notes: {
      common: "# 벌크재 분석 공통 노트\n\n- 본 시트는 선체, 기장, 배관 등 14개 주요 분야별 벌크재 견적금액과 물량을 종합 관리합니다.\n- 상단 **지표** 패널에서 환율, 물가상승률(3.5%), 현가화 할인율(5.0%)을 설정할 수 있습니다.\n- 엑셀에서 제목열을 포함한 데이터를 복사하여 **'엑셀 붙여넣기(제목열 포함)'** 기능을 실행하면 시트가 자동으로 재구성됩니다.\n- **'자동 집계 동기화'** 버튼을 누르면 14개 분야 시트의 합계와 SWBS별 금액이 '분석' 시트에 실시간 반영됩니다.",
      analysis: "## 종합 분석 검토의견\n\n1. 선체 및 배관 분야의 고장력강/특수합금재 비중이 전선 대비 약 35% 차지.\n2. 2027년 발주 시점 기준 인플레이션 보정 후 예산 한도 내 적합 여부 지속 검토 필요.",
    },
    subTabs,
    // Top-level requirements and columns match the 'analysis' sheet for CEDashboard
    requirements: analysisRequirements,
    columns: [...BULK_ANALYSIS_COLUMNS],
  };
}
