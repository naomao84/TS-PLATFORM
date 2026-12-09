/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type Priority = 'HIGH' | 'MEDIUM' | 'LOW';
export type Status = 'TODO' | 'IN_PROGRESS' | 'DONE';

export interface Assignee {
  id: string;
  name: string;
  avatarUrl: string;
  role?: string;
}

export type SemanticHighlightTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export interface TextRun {
  start?: number;
  end?: number;
  match?: string;
  bold?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;
  bg?: string;
  size?: number;
  highlight?: SemanticHighlightTone;
}

export interface TableRowMeta {
  headers: string[];           // 열 제목 (예: ['항목', '상세 요건', '비고'])
  cells: string[];             // 데이터 셀 (예: ['비상발전기', '450V 250kW...', '선급규정'])
  colWidthRatios: number[];    // 열 비율 백분율 (예: [25, 55, 20])
  rawCells?: string[];         // 원문 영문 데이터 셀
}

export interface Requirement {
  id: string;
  title: string;
  priority: Priority;
  assignees: Assignee[];
  dueDate: string;
  status: Status;
  customColumns?: Record<string, string>;
  cellColors?: Record<string, string>;
  rowColor?: string;
  richText?: Record<string, TextRun[]>;
  indent?: Record<string, number>;
  contentType?: 'text' | 'table' | 'image';
  tableData?: string[][];
  translatedTableData?: string[][];   // 번역된 2D 국문 표
  tableSummary?: string;              // 표 1줄 핵심 요약문
  colWidthRatios?: number[];          // 표 열 너비 비율 (%)
  isTableFlattened?: boolean;         // 단문화된 자식 행 여부
  parentTableId?: string;             // 소속 마스터 표 REQ-ID
  tableRowMeta?: TableRowMeta;        // 인라인 미니 그리드용 메타데이터
  caption?: string;
  assetPath?: string;
  textColor?: string;
  isUnderline?: boolean;
  useHashSymbol?: boolean;
  useComma?: boolean;
  isFormula?: boolean;
  formula?: string;
  ratioBaseProjectId?: string;
  isRatioMode?: boolean;
}

export type ColumnType = 'text' | 'number' | 'date' | 'checkbox' | 'checkbox_multi' | 'select' | 'relation' | 'rollup' | 'formula' | 'button' | 'status' | 'currency_usd' | 'lookup' | 'data_ref' | 'ship_info_data' | 'inflation_pv' | 'inflation_pv_bulk' | 'wbs' | 'partial_quote_sum' | 'spec_ratio_name' | 'spec_ratio_val' | 'cell_link';

export interface MultiCheckboxItem {
  id: string;
  text: string;
  checked: boolean;
}

export type CardConfig = 'total' | 'progress' | 'assignees' | 'high_risk' | string;

export interface CardItem {
  id: string;
  config: CardConfig;
  maxRows?: number;
  columns?: number;
  width?: number;
  height?: number;
  customTitle?: string;
  linkWithStatus?: boolean;
}

export interface TimelineConfig {
  targetColId: string;
  baseColId: string;
  titleColId: string;
  checkboxColId: string;
  manualStartDate: string | null;
  manualEndDate: string | null;
  showBaseDate: boolean;
  showBackgroundEvents: boolean;
  diffUnit: 'month' | 'year';
  extraLabelColId: string | null;
  baseDateLabels?: Record<number, string>;
}

export interface Column {
  id: string;
  label: string;
  isCustom?: boolean;
  type?: ColumnType;
  options?: string[]; // for select/status type
  groupName?: string; // LV.1 header
  description?: string; // hover description hover
  width?: number; // Added for column resizing
  rollupRelId?: string;       // Target relation column ID
  rollupTargetField?: string; // Target field in related requirement
  rollupAggType?: 'count' | 'sum' | 'avg' | 'percent_done'; // Rollup type
  formula?: string;           // Formula expression
  buttonAction?: string;      // predefined button action
  buttonLabel?: string;       // Custom label for button
  currencyAmountColId?: string; // Column ID for amount
  currencyCodeColId?: string;   // Column ID for currency code
  currencyExchangeRates?: {     // Exchange rates for KRW, USD, EUR, JPY, GBP
    KRW?: number;
    USD?: number;
    EUR?: number;
    JPY?: number;
    GBP?: number;
    USD_KRW?: number; // 원/달러 (예: 1340)
    USD_EUR?: number; // 달러/유로 (예: 1.16)
    USD_JPY?: number; // 엔화/달러 (예: 159)
    USD_GBP?: number; // 달러/파운드 (예: 1.30)
  };
  currencyDecimalPlaces?: number; // Optional decimal places for currency format
  decimalPlaces?: number; // General decimal places for number, formula, etc.
  currency?: string; // Currency unit (e.g. 'KRW', 'USD', 'EUR', 'JPY', 'CNY', 'GBP')
  currencyUnit?: 'NONE' | 'USD' | 'KRW' | '원' | string; // Currency unit: 달러 or 원화 or 직접입력
  customExchangeRate?: number; // 호선별/열별 수동 개별 적용 환율 (예: 1380원/$)
  currencyModeType?: 'label' | 'converted'; // 화폐 처리 방식: 단위표기 vs 실제변환
  isFormula?: boolean;
  isLinked?: boolean;
  showCurrency?: boolean; // Whether to display currency unit (for number type)
  inflationRate?: number; // Single annual inflation rate for inflation_pv_bulk (%)
  lookupTabId?: string;             // For cross-tab lookup: target tab id
  lookupMatchMyColId?: string;      // For cross-tab lookup: column in current tab to match
  lookupMatchTargetColId?: string;  // For cross-tab lookup: column in target tab to match against
  lookupReturnTargetColId?: string; // For cross-tab lookup: column in target tab to return
  // For data_ref type (데이터 참조)
  dataRefTabId?: string;
  dataRefTargetColId?: string;
  dataRefMatchMode?: 'index' | 'id' | 'custom';
  dataRefMatchMyColId?: string;
  dataRefMatchTargetColId?: string;
  alignment?: 'left' | 'center' | 'right'; // Added for text alignment
  isSingleLine?: boolean; // 해당 열 1줄보기 설정
  wbsLinkedColId?: string; // Column ID for WBS
  
  // For partial_quote_sum type (견적 A~E 비교 및 1~5순위 적용)
  partialBaseColId?: string; // 견적 A 금액 (기본 데이터 열)
  partialOverrideColId?: string; // 견적 B 금액 (2순위 대체 견적 열)
  partialApplyColId?: string; // 견적 B 적용(체크) 열 - 2순위
  partialSelectColId?: string; // 기준 장비 적용(체크) 열 - 1순위 (최우선 확인, 미선택 시 0 반환)
  partialQuoteCColId?: string; // 견적 C 금액 (3순위 대체 견적 열)
  partialApplyCColId?: string; // 견적 C 적용(체크) 열 - 3순위
  partialQuoteDColId?: string; // 견적 D 금액 (4순위 대체 견적 열)
  partialApplyDColId?: string; // 견적 D 적용(체크) 열 - 4순위
  partialQuoteEColId?: string; // 견적 E 금액 (5순위 대체 견적 열)
  partialApplyEColId?: string; // 견적 E 적용(체크) 열 - 5순위
  partialCompareMaxRank?: 2 | 3 | 4 | 5; // 비교 범위 최대 순위 (2: A~B, 3: A~C, 4: A~D, 5: A~E)
  cellLinkTargetColId?: string; // For cell_link type ('셀 연동'): 연동할 원본 제목열 ID

  // For inflation_pv type
  inflationAmountColId?: string;
  inflationTitleColId?: string;
  inflationRefTabId?: string;
  inflationMatchColId?: string;
  inflationRefMatchColId?: string;
  inflationBaseDateColId?: string;
  inflationTargetDateColId?: string;
  inflationRates?: { word: string; rate: number; baseShip?: string; note?: string }[];
  sourceAmountColId?: string; // For bulk analysis comparison column: target column to aggregate from each field subtab
  sourceAmountColLabel?: string; // Optional friendly label of linked column
  linkageMode?: 'auto_field' | 'custom';
  singleLineView?: boolean; // For single-line compact view on specific column
  truncateText?: boolean; // For limiting text to 2 lines
  wordWrap?: boolean; // For wrapping text to multiple lines
  backgroundColor?: string; // Custom column background color
  borderColor?: string; // Custom column border color (applies to whole column)
  dividerBorder?: 'none' | 'left' | 'right'; // Area boundary divider border (좌측: 작업영역 / 우측: 참고영역 구분선)
  hierarchyLinkedCols?: string[];
  hierarchyColors?: Record<number, string>;
  hierarchyColorLevel?: number;
  translationConfig?: { targetColId: string; direction: 'ENG>KOR' | 'KOR>ENG'; prompt?: string };
  keywordConfig?: { targetColId: string; prompt?: string; onlyEmpty?: boolean; concurrency?: number };
  isGroup?: boolean; // For Ship Info groups
  isLocked?: boolean; // For Ship Info row position lock
  topGroupName?: string; // LV.0 Top-level parent group header (최상위 컬럼)
  topGroupBg?: string; // LV.0 Top-level parent group header background color
  topGroupBorderColor?: string; // LV.0 Top-level parent group header border color
  topGroupMemo?: string; // LV.0 Top-level parent group memo/description shown on hover
  groupBg?: string; // LV.1 Parent group header background color
  groupBorderColor?: string; // LV.1 Parent group header border color
  groupMemo?: string; // LV.1 Parent group memo/description shown on hover
  isDimmed?: boolean; // When true, dims header text visibility for low priority columns
  memo?: string; // Row or Column memo/note
  useComma?: boolean; // When true, formats numbers with commas
  textColor?: string; // Custom row text color (e.g. '#38bdf8')
  isUnderline?: boolean; // Underline title text
  useHashSymbol?: boolean; // Prepend '#' to title text
  ratioBaseProjectId?: string; // For ratio analysis: baseline project ID
  isRatioMode?: boolean; // For ratio analysis: whether ratio display is enabled
  shipInfoTabId?: string; // For ship_info_data: Target ship info tab id
  shipInfoProjectId?: string; // For ship_info_data: Target project/column
  shipInfoGroupId?: string; // For ship_info_data: 2-step selector group id
  shipInfoGroupLabel?: string; // For ship_info_data: 2-step selector group name
  shipInfoSpecId?: string; // For ship_info_data: Target spec/row id
  shipInfoRowSpecId?: string; // For ship_info_data: Target spec/row id alias
  shipInfoSpecLabel?: string; // For ship_info_data: Target spec/row label
  excludeFromTotalRow?: boolean; // When true, excludes this column from sticky total sum row
  excludeFromSum?: boolean;
  specialType?: string;
  targetColId?: string;
  compareColId?: string;
  baseColId?: string;
  hidePropertyIndicator?: boolean; // When true, hides the header property indicator badge for this column
}

export interface ColumnPropertyTemplate {
  sourceColId: string;
  sourceTabId?: string;
  label: string;
  type?: ColumnType;
  formula?: string;
  options?: string[];
  width?: number;
  alignment?: 'left' | 'center' | 'right';
  dividerBorder?: 'none' | 'left' | 'right';
  decimalPlaces?: number;
  currency?: string;
  currencyUnit?: string;
  showCurrency?: boolean;
  inflationRate?: number;
  inflationRates?: { word: string; rate: number; baseShip?: string; note?: string }[];
  inflationAmountColId?: string;
  inflationTitleColId?: string;
  inflationRefTabId?: string;
  inflationMatchColId?: string;
  inflationRefMatchColId?: string;
  inflationBaseDateColId?: string;
  inflationTargetDateColId?: string;
  lookupTabId?: string;
  lookupMatchMyColId?: string;
  lookupMatchTargetColId?: string;
  lookupReturnTargetColId?: string;
  dataRefTabId?: string;
  dataRefTargetColId?: string;
  dataRefMatchMode?: 'index' | 'id' | 'custom';
  dataRefMatchMyColId?: string;
  dataRefMatchTargetColId?: string;
  sourceAmountColId?: string;
  sourceAmountColLabel?: string;
  linkageMode?: 'auto_field' | 'custom';
  currencyAmountColId?: string;
  currencyCodeColId?: string;
  currencyExchangeRates?: any;
  currencyDecimalPlaces?: number;
  partialBaseColId?: string;
  partialOverrideColId?: string;
  partialApplyColId?: string;
  partialSelectColId?: string;
  partialQuoteCColId?: string;
  partialApplyCColId?: string;
  partialQuoteDColId?: string;
  partialApplyDColId?: string;
  partialQuoteEColId?: string;
  partialApplyEColId?: string;
  partialCompareMaxRank?: 2 | 3 | 4 | 5;
  cellLinkTargetColId?: string;
  groupName?: string;
  groupBg?: string;
  groupBorderColor?: string;
  groupMemo?: string;
  topGroupName?: string;
  topGroupBg?: string;
  topGroupBorderColor?: string;
  topGroupMemo?: string;
  backgroundColor?: string;
  borderColor?: string;
  wordWrap?: boolean;
  truncateText?: boolean;
  buttonAction?: string;
  buttonLabel?: string;
  rollupRelId?: string;
  rollupAggType?: any;
  wbsLinkedColId?: string;
  isCustom?: boolean;
}

export interface KeywordExtractionItemStatus {
  id: string;
  title: string;
  status: 'pending' | 'processing' | 'done' | 'error';
  result?: string;
  error?: string;
  durationMs?: number;
}

export interface KeywordExtractionProgress {
  current: number;
  total: number;
  percentage: number;
  activeCount: number;
  pendingCount: number;
  doneCount: number;
  errorCount: number;
  elapsedSeconds: number;
  items: KeywordExtractionItemStatus[];
}

export interface ShipInfoConfig {
  isCompareMode?: boolean;
  selectedProjectIds?: string[];
  baselineProjectId?: string | null;
  showDiffOnly?: boolean;
  selectedTypeFilter?: string;
  filterSpecId?: string | null;
  filterValue?: string;
  collapsedGroups?: string[];
  visibleRowIds?: string[];
  hiddenRowIds?: string[];
  deletedRowIds?: string[];
  visibleColIds?: string[];
  imageRowProps?: {
    isLocked?: boolean;
    isDimmed?: boolean;
    useComma?: boolean;
    useHashSymbol?: boolean;
    isUnderline?: boolean;
    textColor?: string;
  };
}

export type DataStoragePolicyMode = 'LOCAL_ONLY' | 'SERVER_SHARED' | 'HYBRID_OVERRIDE';

export interface DataPolicyRule {
  itemId: string;
  policy: DataStoragePolicyMode;
  syncEnabled: boolean;
  updatedAt: number;
  updatedBy?: string;
}

export interface SharedUiConfigs {
  dashboardWidgets?: Record<string, string[]>;
  shipInfoVisibleRows?: Record<string, string[]>;
  statsCardConfigs?: Record<string, CardItem[]>;
  gridColWidths?: Record<string, Record<string, number>>;
  minimizedCols?: Record<string, Record<string, boolean>>;
  singleLineView?: Record<string, boolean>;
  summarySumColId?: Record<string, string>;
  currencyDisplayMode?: 'KRW' | 'USD' | 'DUAL';
  copiedColumnTemplates?: ColumnPropertyTemplate[];
  spcColWidths?: Record<string, Record<string, number>>;
  spcRowHeights?: Record<string, Record<string, number>>;
  bulkUiStates?: {
    activeSubTab?: Record<string, string>;
    guideOpen?: boolean;
    analyticsPanelOpen?: boolean;
    subtabWrap?: boolean;
  };
  gaViewportStates?: Record<string, { scale: number; pan: { x: number; y: number } }>;
  zoomLevels?: {
    sheetZoom?: number;
    headerZoom?: number;
  };
  lastPromotedAt?: number;
  lastPromotedBy?: string;
}

export interface DataGovernanceState {
  policies: Record<string, DataPolicyRule>;
  sharedUiConfigs: SharedUiConfigs;
  lastAuditTimestamp?: number;
}

export type SidebarGroupId = 'ship_price_analysis' | 'outfitting';

export interface OutfittingContactPerson {
  id: string;
  name: string;
  department: string;
  position: string;
  phone: string;
  mobile: string;
  email: string;
  isPrimary: boolean;
  note?: string;
}

export type OutfittingRfqActionType =
  | 'RFQ_SENT'
  | 'QUOTE_RECEIVED'
  | 'TECH_CLARIFICATION'
  | 'RE_QUOTE_SENT'
  | 'FINAL_QUOTE'
  | 'DECLINED';

export interface OutfittingRfqHistoryEntry {
  id: string;
  projectId: string;
  date: string;
  actionType: OutfittingRfqActionType;
  senderName: string;
  vendorContactName: string;
  currency?: 'USD' | 'KRW' | 'EUR' | 'JPY';
  quoteAmount?: string;
  specSummary?: string;
  note?: string;
}

export type OutfittingQuoteStatus =
  | '미발신'
  | 'RFQ 발신'
  | '사양협의중'
  | '견적 수신'
  | '최종접수'
  | '미참여';

export interface OutfittingProjectSummary {
  projectId: string;
  status: OutfittingQuoteStatus;
  sentDate?: string;
  receivedDate?: string;
  senderName?: string;
  vendorContactName?: string;
  currency: 'USD' | 'KRW' | 'EUR' | 'JPY';
  quoteAmount: string;
  specNote?: string;
}

export interface OutfittingProjectMeta {
  id: string;
  code: string;
  name: string;
  shipType?: string;
  targetDate?: string;
}


