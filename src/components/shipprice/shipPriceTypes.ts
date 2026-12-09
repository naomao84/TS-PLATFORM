/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type RatioBasisType = "total_cost" | "mfg_cost" | "contract_price";
export type AmountUnitScale = "USD" | "K_USD" | "M_USD";

export interface ChargeRateYearItem {
  year: number;
  prodKrwPerMh: number; // 생산직 원화 연동비 (KRW/MH)
  designKrwPerMh: number; // 설계직 원화 연동비 (KRW/MH)
  referenceExchangeRate: number; // 해당 연도 기준환율 (KRW/USD)
  escalationRate: number; // 전년 대비 상승률 (%)
  prodEscalationRate?: number; // 생산 연동비 독립 상승률 (%)
  designEscalationRate?: number; // 설계 연동비 독립 상승률 (%)
  note: string;
  prodNote?: string;
  designNote?: string;
}

export interface ExternalLinkConfig {
  enabled: boolean;
  sourceType: "ce_dashboard" | "bulk_analysis";
  sourceTabId: string;
  sourceColumnId: string;
  sourceColumnLabel?: string;
  onlyAppliedItems?: boolean; // CE 대시보드에서 적용(O) 필터만 합산할지 여부
  sourceCurrencyMode?: "USD" | "KRW_TO_USD"; // 원본 금액이 원화일 경우 프로젝트 환율로 나눌지 여부
  scaleDivisor?: number; // 단위 보정 계수 (기본 1)
}

export interface ProjectCellData {
  rawValue: number; // 수기 입력값 (USD 기준, 공수는 M/H, 연동비는 USD/MH)
  formulaExpr?: string; // 셀 수식 문자열 (예: "=1200+350", "=[계약금액]*2%", "=[재료비]*1.05")
  contractRatioPercent?: number | null; // 계약금액(추정) 대비 자동 적용 비율 (%) (예: 보증수리비 0.4805%, 중개수수료 2%)
  useContractRatioFormula?: boolean; // 계약금액 대비 비율 산출식 사용 여부 (기본: 보증수리비/중개수수료 true)
  isManualOverride?: boolean; // 그룹/산출식 행을 수기로 덮어쓸지 여부
  reason?: string; // 항목별 증감 사유 및 분석 메모
  krwSharePercent?: number; // 해당 원가 항목 내 원화(KRW) 연동 비중 (0~100%, 환율 민감도 분석용)
  linkedChargeRateYear?: number | null; // 연동비(USD/MH) 항목일 때 참조하는 연도
  useProjectExchangeRateForCharge?: boolean; // true면 연도별 원화단가 / 프로젝트 적용환율로 USD/MH 산출
  externalLink?: ExternalLinkConfig; // 본함 전용 외부 탭(CE/벌크) 연동 설정
}

export interface ShipPriceProject {
  id: string;
  name: string;
  isBaseProject: boolean; // 본함 여부 (모든 프로젝트가 필요시 CE 대시보드 및 벌크재 분석 탭 연동 가능)
  syncCeExchangeRate?: boolean; // 본함 외 비교 프로젝트도 필요시 CE 대시보드 환율과 실시간 연동할지 여부
  contractBasis: string; // 계약 기준(추정)
  dimensions: string; // 제원 (LxBxD, m)
  exchangeRate: number; // 프로젝트 적용 환율 (KRW/USD)
  targetYear: number; // 기준 연도
  cells: Record<string, ProjectCellData>;
  customMetaValues?: Record<string, string>; // 비교항목 ~ 적용환율 사이에 추가된 커스텀 행의 프로젝트별 입력값
}

export interface ShipPriceCustomMetaRow {
  id: string;
  label: string;
}

export interface ShipPriceDiffColumn {
  id: string;
  name: string;
  baseProjectId: string; // 기준 프로젝트 A (예: 본함)
  targetProjectId: string; // 비교 대상 프로젝트 B (예: 비교선 1)
  direction: "B_MINUS_A" | "A_MINUS_B"; // B - A 또는 A - B
  isHidden?: boolean;
}

export type CostItemKind =
  | "group_sum" // 하위 항목 합산 그룹 (재료비, 경비)
  | "labor_calc" // 공수 × 연동비 산출 그룹 (노무비, 설계비)
  | "formula_sum" // 상위 그룹 합산 (제조원가, 총원가, 손익)
  | "amount_input" // 일반 금액 입력 항목 (장비, 벌크, 강재, 부자재/운임 등)
  | "mh_input" // 공수(M/H) 입력 항목
  | "rate_input" // 연동비(USD/MH) 입력 항목
  | "input";

export interface ShipPriceCostItem {
  id: string;
  code: string;
  label: string;
  category: "material" | "labor" | "expense" | "summary";
  parentId?: string | null;
  depth: number; // 0: 최상위 그룹/요약, 1: 1단계 항목, 2: 2단계 세부항목(설계공수 등)
  kind: CostItemKind;
  unit: "USD" | "MH" | "USD_PER_MH";
  defaultKrwSharePercent: number; // 기본 원화 연동 비중 (%)
  defaultContractRatioPercent?: number; // 계약금액(추정) 대비 기본 적용 비율 (%) (보증수리비 0.4805%, 중개수수료 2%)
  fxApplicationRatio?: number;
  isKrwSensitive?: boolean;
  formulaChildrenIds?: string[]; // 합산 대상 하위 항목 ID 목록 (편집 가능)
  mhItemId?: string; // labor_calc 일 때 참조할 공수 항목 ID
  rateItemId?: string; // labor_calc 일 때 참조할 연동비 항목 ID
  allowExternalLink?: "ce_dashboard" | "bulk_analysis" | null;
  allowChargeRatePopup?: "prod" | "design" | null;
  description?: string;
  isCustom?: boolean;
}

export interface ShipPriceSimulationConfig {
  ratioBasis: RatioBasisType;
  unitScale: AmountUnitScale;
  isNormalizedExchangeRate: boolean; // 동일 환율 보정 시뮬레이션 활성화 여부
  simulatedExchangeRate: number; // 시뮬레이션 기준 환율 (KRW/USD)
  currentEstimatedExchangeRate: number; // 연동비 팝업에서 사용하는 현재 추정 환율 (KRW/USD)
  comparisonTargetProjectId: string; // 차트 등에서 본함과 비교할 대상 프로젝트 ID
  selectedItemId: string; // 현재 클릭/선택되어 추세 및 증감사유 카드에 표시할 항목 ID
  zoomPercent?: number; // 스프레드시트 영역 확대/축소 배율 (기본 100%)
  upperZoomPercent?: number; // 상단 기능항목 영역 확대/축소 배율 (기본 100%)
  tableFontSize?: number; // 스프레드시트 전체 기준 폰트 크기 (기본 12px, 상대적 크기 차이 유지하며 일괄 증감)
}

export type NoteBreakdownCategory = "additional" | "unreflected" | "other";

export interface NoteAmountEntry {
  id: string;
  title: string; // 항목/내역명
  amountUsd: number; // USD 기준 금액 (단위 스케일에 맞춰 표시/입력)
  formulaExpr?: string; // 수식 문자열 (예: "=123+50" 또는 "1200+350")
  remark?: string; // 비고/산출근거
  ceLinkedReqId?: string; // CE 대시보드에서 선택 연동한 행 ID
  ceLinkedColId?: string; // CE 대시보드에서 선택 연동한 컬럼 ID
  ceLinkedColLabel?: string; // CE 대시보드에서 선택 연동한 컬럼 라벨
}

export interface RowNoteData {
  noteText: string; // 자유 서술형 멀티라인 노트 (행 높이 자동 연동)
  fontSize?: number; // 노트 열 폰트 크기 (px, 예: 10, 11, 12, 13, 14, 15, 16)
  additionalItems: NoteAmountEntry[]; // 추가금액 팝업 내역 리스트
  unreflectedItems: NoteAmountEntry[]; // 미반영금액 팝업 내역 리스트
  otherItems: NoteAmountEntry[]; // 기타금액 팝업 내역 리스트
  visibleCategories?: NoteBreakdownCategory[]; // 우클릭으로 활성화한 내부 항목 목록 (기본값: [] 안보임)
  categoryLabels?: Partial<Record<NoteBreakdownCategory, string>>; // 추가금액/미반영금액/기타금액 사용자 편집 타이틀
  collapsedCategories?: Partial<Record<NoteBreakdownCategory, boolean>>; // 추가금액/미반영금액/기타금액 세부 내역 접기(숨김) 여부
}

export interface CellOrHeaderStyle {
  backgroundColor?: string;
  borderColor?: string;
  textColor?: string;
  fontSize?: number; // 폰트 크기 (px, 예: 10, 11, 12, 13, 14, 15, 16)
  isUnderline?: boolean;
  isDarkenedText?: boolean; // 열 전체 또는 행 전체 텍스트 어둡게 처리 여부
  textAlign?: "left" | "center" | "right"; // 우클릭 글자 정렬 (좌, 가운데, 우)
}

export interface ShipPriceSheetStyles {
  headers?: Record<string, CellOrHeaderStyle>; // colKey -> 스타일 (hdr_proj_${p.id} 등)
  rows?: Record<string, CellOrHeaderStyle>; // rowId (item.id 또는 meta key) -> 행 전체/제목열 스타일
  cells?: Record<string, CellOrHeaderStyle>; // `${rowId}__${colKey}` -> 개별 셀 스타일
}

export type BriefingCardCategory =
  | "equip_add" // 장비 추가
  | "spec_change" // 사양 변경
  | "qty_price" // 물량·단가 변동
  | "cost_saving"; // 원가 절감 / 효율화

export interface ShipPriceBriefingCard {
  id: string;
  category: BriefingCardCategory;
  title: string; // 예: "신규 복합통신체계 및 무장 통제 콘솔 추가"
  description: string; // 상세 사양 변경 / 추가 배경 및 설득 논리
  impactUsd: number; // 영향 금액 (USD 기준, +면 증가, -면 절감)
  relatedItemId?: string; // 연결된 원가 항목 ID (예: mat_equip)
  targetProjectId?: string; // 특정 비교 프로젝트 ID (비어있으면 공통 표시)
}

export interface ShipPriceComparisonSheet {
  id: string;
  name: string; // 예: "A-B 시트", "A-C 시트"
  projectIds: string[]; // 해당 시트에 배치된 프로젝트 ID 목록 (store.projects와 실시간 데이터 연동)
  hiddenProjectIds?: Record<string, boolean>; // 시트별 프로젝트 숨김 상태
  diffColumns?: ShipPriceDiffColumn[]; // 시트별 차이금액 분석 열 목록
  rowNotes?: Record<string, RowNoteData>; // 비교 시트별 독립 노트열 데이터 (A-B 시트, A-C 시트 등 각 시트마다 독립 반영)
  noteColumnTitle?: string; // 노트 제목열 사용자 편집 타이틀 (기본값: "노트")
  linkedNoteSourceSheetId?: string | null; // 전체 통합 시트 등에서 타 비교 시트의 노트 제목열을 선택하여 가져와 보여줄 시트 ID (null/"" 이면 해당 시트 자체 노트 표시)
}

export interface ShipPriceAnalysisStore {
  projects: ShipPriceProject[];
  costItems: ShipPriceCostItem[];
  chargeRateTable: ChargeRateYearItem[];
  simulationConfig: ShipPriceSimulationConfig;
  rowNotes?: Record<string, RowNoteData>;
  sheetStyles?: ShipPriceSheetStyles;
  customMetaRows?: ShipPriceCustomMetaRow[]; // 비교항목 ~ 적용환율 사이 사용자 추가 행 목록
  diffColumns?: ShipPriceDiffColumn[]; // 프로젝트별 차이금액 분석 열 목록
  briefingCards?: ShipPriceBriefingCard[]; // 상단 접이식 선가 비교 브리핑(장비 추가·사양 변경 등) 카드 목록
  sheets?: ShipPriceComparisonSheet[]; // 다중 비교 시트 목록 (A-B 시트, A-C 시트 등)
  activeSheetId?: string; // 현재 선택된 비교 시트 ID
  hiddenProjectIds?: Record<string, boolean>; // 탭 전환 시에도 유지되는 프로젝트 숨김 상태
  dataVersion?: number;
  lastUpdated?: number;
}



