import {
  DataGovernanceState,
  DataPolicyRule,
  DataStoragePolicyMode,
  SharedUiConfigs,
} from "../types";
import { loadGAStore } from "../components/ga/gaStorage";
import { loadPocketPlanStore } from "../components/pocketplan/pocketPlanStorage";
import { loadOfflineCache } from "./safeOfflineStorage";

export type TabCategoryKey =
  | "GLOBAL"
  | "SHIP_INFO"
  | "SPREADSHEET"
  | "SHIP_PRICE"
  | "BULK_ANALYSIS"
  | "GA_DRAWING"
  | "POCKET_PLAN";

export type DataItemCategoryType =
  | "CORE_BUSINESS_DATA"     // 모두가 반드시 동일하게 봐야 하는 핵심 업무 데이터
  | "SHARED_VIEW_LAYOUT"     // 표 너비, 행 숨김, 요약 카드 등 화면 일치 권장 항목
  | "USER_LOCAL_CONVENIENCE"; // 줌 배율, 임시 검색, 개인 프로필 등 로컬 편의 항목

export type SyncDriftStatus =
  | "IN_SYNC"                // 로컬과 서버가 완벽히 일치
  | "LOCAL_SHADOW_DRIFT"     // 서버 공유 항목인데 로컬 값이 서버와 달라 착오 유발 가능
  | "SERVER_MISSING"         // 로컬에만 데이터가 있고 서버 JSON에는 아직 반영되지 않음
  | "HYBRID_CUSTOMIZED"      // 서버 기본값이 존재하며 로컬에서 개인화 오버라이드 중
  | "LOCAL_ONLY_ISOLATED";   // 로컬 전용 정책으로 격리 운영 중

export interface DataGovernanceCatalogItem {
  id: string;
  tabCategory: TabCategoryKey;
  tabLabel: string;
  featureName: string;
  description: string;
  categoryType: DataItemCategoryType;
  storageKeysDesc: string;
  storageLayerBadge: "MAIN_JSON" | "SIDECAR_JSON" | "LOCAL_STORAGE" | "INDEXED_DB_HYBRID";
  defaultPolicy: DataStoragePolicyMode;
  lockedPolicy?: boolean; // e.g., user_profile must remain LOCAL_ONLY
  riskNote: string;
}

export interface AuditedGovernanceItem extends DataGovernanceCatalogItem {
  currentPolicy: DataStoragePolicyMode;
  syncEnabled: boolean;
  driftStatus: SyncDriftStatus;
  localBytes: number;
  serverBytes: number;
  localSummary: string;
  serverSummary: string;
  localRawPreview: any;
  serverRawPreview: any;
  canPushToServer: boolean;
  canPullFromServer: boolean;
  driftExplanation?: string;
}

export interface MultiUserSimulationResult {
  timestamp: number;
  overallScore: number; // 0 ~ 100%
  totalChecked: number;
  identicalCount: number;
  mismatchCount: number;
  localIsolatedCount: number;
  tabResults: {
    tabCategory: TabCategoryKey;
    tabLabel: string;
    status: "PASS" | "WARN" | "FAIL";
    userAViewSummary: string;
    userBViewSummary: string;
    discrepancies: {
      itemId: string;
      featureName: string;
      reason: string;
      fixActionLabel: string;
    }[];
  }[];
}

export interface StorageTopologyMetrics {
  mainJsonBytes: number;
  gaSidecarBytes: number;
  pocketPlanSidecarBytes: number;
  localStorageTotalBytes: number;
  sharedCount: number;
  hybridCount: number;
  localOnlyCount: number;
  driftCount: number;
  serverDrawingsCount?: number;
}

const LOCAL_POLICY_CACHE_KEY = "app_data_governance_policies_v1";

export const TAB_CATEGORY_META: Record<
  TabCategoryKey,
  { label: string; badgeColor: string; order: number }
> = {
  GLOBAL: { label: "공통 / 전역 인프라", badgeColor: "bg-slate-500/15 text-slate-300 border-slate-500/30", order: 0 },
  SHIP_INFO: { label: "호선기본정보", badgeColor: "bg-sky-500/15 text-sky-300 border-sky-500/30", order: 1 },
  SPREADSHEET: { label: "주요항목 및 비교 (시트)", badgeColor: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30", order: 2 },
  SHIP_PRICE: { label: "선가 비교 분석", badgeColor: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30", order: 3 },
  BULK_ANALYSIS: { label: "벌크(대량) 분석", badgeColor: "bg-amber-500/15 text-amber-300 border-amber-500/30", order: 4 },
  GA_DRAWING: { label: "호선 일반배치 (G/A)", badgeColor: "bg-purple-500/15 text-purple-300 border-purple-500/30", order: 5 },
  POCKET_PLAN: { label: "POCKET PLAN", badgeColor: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30", order: 6 },
};

export const DATA_GOVERNANCE_CATALOG: DataGovernanceCatalogItem[] = [
  // 0. GLOBAL (공통 / 전역)
  {
    id: "global_exchange_rates",
    tabCategory: "GLOBAL",
    tabLabel: "공통 / 전역",
    featureName: "견적 및 시트 기준 환율 (KRW/USD/EUR/JPY/GBP)",
    description: "전 시트의 달러 환산 및 선가 비교에 적용되는 기준 환율 테이블입니다.",
    categoryType: "CORE_BUSINESS_DATA",
    storageKeysDesc: "LocalStorage(app_quote_exchange_rates) ↔ Server JSON(quoteExchangeRates)",
    storageLayerBadge: "MAIN_JSON",
    defaultPolicy: "SERVER_SHARED",
    riskNote: "로컬에만 저장될 경우 사용자마다 달러($)/원화(₩) 환산 금액이 다르게 계산됩니다.",
  },
  {
    id: "global_dashboard_widgets",
    tabCategory: "GLOBAL",
    tabLabel: "공통 / 전역",
    featureName: "탭별 상단 대시보드 위젯 표시 구성 (W/G/S 토글)",
    description: "각 탭 진입 시 상단에 펼쳐지는 통계 카드, 차트, 스토리보드 위젯의 활성 목록입니다.",
    categoryType: "SHARED_VIEW_LAYOUT",
    storageKeysDesc: "LocalStorage(app_user_dashboard_widgets) ↔ Server JSON(tabs[].dashboardWidgets)",
    storageLayerBadge: "LOCAL_STORAGE",
    defaultPolicy: "HYBRID_OVERRIDE",
    riskNote: "로컬 오버라이드가 켜져 있으면 관리자가 탭 기본 위젯을 변경해도 기존 접속자 화면에 즉시 반영되지 않을 수 있습니다.",
  },
  {
    id: "global_assignees_pool",
    tabCategory: "GLOBAL",
    tabLabel: "공통 / 전역",
    featureName: "담당자 및 협업자 마스터 풀 (Assignees)",
    description: "요구조건 시트 및 업무 배정에 사용되는 전체 담당자 목록입니다.",
    categoryType: "CORE_BUSINESS_DATA",
    storageKeysDesc: "Server JSON(assigneesPool)",
    storageLayerBadge: "MAIN_JSON",
    defaultPolicy: "SERVER_SHARED",
    riskNote: "공용 서버 JSON을 통해 전 사용자가 동일한 담당자 풀을 공유합니다.",
  },
  {
    id: "global_board_tips",
    tabCategory: "GLOBAL",
    tabLabel: "공통 / 전역",
    featureName: "공지사항 및 활용 팁 게시판 데이터",
    description: "팀 공지사항(boardItems) 및 시스템 활용 팁(tipsItems) 게시물입니다.",
    categoryType: "CORE_BUSINESS_DATA",
    storageKeysDesc: "Server JSON(boardItems, tipsItems)",
    storageLayerBadge: "MAIN_JSON",
    defaultPolicy: "SERVER_SHARED",
    riskNote: "모든 접속자에게 동일하게 공지되어야 하는 공유 데이터입니다.",
  },
  {
    id: "global_zoom_levels",
    tabCategory: "GLOBAL",
    tabLabel: "공통 / 전역",
    featureName: "상단 헤더 및 스프레드시트 화면 배율 (Zoom)",
    description: "Ctrl+마우스 휠로 조절하는 개인 모니터 맞춤형 화면/표 확대·축소 배율입니다.",
    categoryType: "USER_LOCAL_CONVENIENCE",
    storageKeysDesc: "LocalStorage(spreadsheet_zoom_level, header_zoom_level)",
    storageLayerBadge: "LOCAL_STORAGE",
    defaultPolicy: "LOCAL_ONLY",
    riskNote: "모니터 해상도(FHD/QHD/4K)가 사용자마다 다르므로 로컬 전용 또는 하이브리드 유지를 권장합니다.",
  },
  {
    id: "global_user_profile",
    tabCategory: "GLOBAL",
    tabLabel: "공통 / 전역",
    featureName: "접속 사용자 식별 프로필 (ID / 성명 / PC명)",
    description: "셀 잠금(Lock) 및 변경 이력(Delta/Changelog) 기록에 사용되는 개별 사용자 계정 식별자입니다.",
    categoryType: "USER_LOCAL_CONVENIENCE",
    storageKeysDesc: "LocalStorage(app_user_profile) + Tauri(user_config.json)",
    storageLayerBadge: "LOCAL_STORAGE",
    defaultPolicy: "LOCAL_ONLY",
    lockedPolicy: true,
    riskNote: "다중 사용자 잠금 충돌 방지를 위해 반드시 각 PC 로컬 전용으로 격리되어야 합니다.",
  },

  // 1. SHIP_INFO (호선기본정보)
  {
    id: "ship_info_master_data",
    tabCategory: "SHIP_INFO",
    tabLabel: "호선기본정보",
    featureName: "본함 및 비교함 주요 제원 데이터 (Projects & Specs)",
    description: "호선기본정보의 프로젝트 열, 제원 항목 행, 치수/스펙 값 및 제원비(Ratio) 설정입니다.",
    categoryType: "CORE_BUSINESS_DATA",
    storageKeysDesc: "Server JSON(tabDataMap.ship_info.requirements & columns)",
    storageLayerBadge: "MAIN_JSON",
    defaultPolicy: "SERVER_SHARED",
    riskNote: "타 시트(데이터 참조) 및 일반배치(G/A), POCKET PLAN의 기준 제원과 직결되는 핵심 서버 데이터입니다.",
  },
  {
    id: "ship_info_view_config",
    tabCategory: "SHIP_INFO",
    tabLabel: "호선기본정보",
    featureName: "비교 모드 · 기준함(Baseline) · 그룹 접기 설정",
    description: "호선기본정보의 비교 모드 활성 여부, 기준 호선 선택, 차이점만 보기 및 그룹 접기 상태입니다.",
    categoryType: "SHARED_VIEW_LAYOUT",
    storageKeysDesc: "Server JSON(tabDataMap.ship_info.shipInfoConfig)",
    storageLayerBadge: "MAIN_JSON",
    defaultPolicy: "SERVER_SHARED",
    riskNote: "서버 JSON에 자동 동기화되어 브리핑 시 동일한 기준함 구성을 제공합니다.",
  },
  {
    id: "ship_info_visible_rows",
    tabCategory: "SHIP_INFO",
    tabLabel: "호선기본정보",
    featureName: "호선기본정보 표시/숨김 행 필터 구성",
    description: "호선기본정보 표에서 특정 제원 행만 선택하여 표시하거나 숨긴 구성입니다.",
    categoryType: "SHARED_VIEW_LAYOUT",
    storageKeysDesc: "LocalStorage(ship_info_visible_rows_*) ↔ Server JSON(shipInfoConfig.visibleRowIds)",
    storageLayerBadge: "LOCAL_STORAGE",
    defaultPolicy: "SERVER_SHARED",
    riskNote: "기존에 로컬 스토리지에만 남아있을 경우 다른 사용자 화면에서는 숨긴 행이 그대로 노출되는 착오가 발생합니다.",
  },

  // 2. SPREADSHEET (주요항목 및 비교 / 요구조건·호선일정·CE 시트)
  {
    id: "sheet_requirements_data",
    tabCategory: "SPREADSHEET",
    tabLabel: "주요항목 및 비교 (시트)",
    featureName: "시트별 행(Row) · 열(Column) · 수식 · 코멘트 데이터",
    description: "요구조건 분석, CE 대시보드, 호선일정 등 모든 일반 시트의 본문 셀 데이터와 열 정의입니다.",
    categoryType: "CORE_BUSINESS_DATA",
    storageKeysDesc: "Server JSON(tabDataMap[tabId].requirements & columns)",
    storageLayerBadge: "MAIN_JSON",
    defaultPolicy: "SERVER_SHARED",
    riskNote: "셀 단위 잠금(Lock) 및 3-Way 자동 병합으로 보호되는 핵심 다중 사용자 공유 데이터입니다.",
  },
  {
    id: "sheet_stats_cards",
    tabCategory: "SPREADSHEET",
    tabLabel: "주요항목 및 비교 (시트)",
    featureName: "시트 상단 요약 통계 카드 (KPI Cards) 구성",
    description: "각 시트 상단에 배치된 진행률, 담당자별 현황, 리스크 등 요약 카드의 종류와 레이아웃입니다.",
    categoryType: "SHARED_VIEW_LAYOUT",
    storageKeysDesc: "Server JSON(tabDataMap[tabId].statsCardConfigs & sharedUiConfigs.statsCardConfigs)",
    storageLayerBadge: "MAIN_JSON",
    defaultPolicy: "SERVER_SHARED",
    riskNote: "서버 공유 활성화 시 모든 사용자가 시트 상단에서 동일한 KPI 요약 카드를 확인합니다.",
  },
  {
    id: "sheet_col_widths",
    tabCategory: "SPREADSHEET",
    tabLabel: "주요항목 및 비교 (시트)",
    featureName: "시트별 열 너비 (Column Widths) 설정",
    description: "사용자가 마우스 드래그로 조절한 각 시트별 컬럼의 가로 폭(px)입니다.",
    categoryType: "SHARED_VIEW_LAYOUT",
    storageKeysDesc: "LocalStorage(app_grid_col_widths_*) ↔ Server JSON(columns[].width & sharedUiConfigs.gridColWidths)",
    storageLayerBadge: "LOCAL_STORAGE",
    defaultPolicy: "HYBRID_OVERRIDE",
    riskNote: "로컬 스토리지 값이 우선 적용되면 관리자가 맞춘 표준 열 너비가 타 사용자에게 반영되지 않을 수 있습니다. 필요시 '서버 공유'로 전환하거나 Push 하세요.",
  },
  {
    id: "sheet_minimized_cols",
    tabCategory: "SPREADSHEET",
    tabLabel: "주요항목 및 비교 (시트)",
    featureName: "시트별 열 최소화 / 그룹 접기 상태",
    description: "시트에서 특정 열이나 상위 그룹 헤더(LV.1)를 접어둔(Minimized) 상태입니다.",
    categoryType: "SHARED_VIEW_LAYOUT",
    storageKeysDesc: "LocalStorage(minimizedCols_*) ↔ Server JSON(sharedUiConfigs.minimizedCols)",
    storageLayerBadge: "LOCAL_STORAGE",
    defaultPolicy: "HYBRID_OVERRIDE",
    riskNote: "회의/브리핑 시 모든 참석자가 동일한 열 접기 상태를 보려면 '서버 공유'로 전환 후 승격(Push)하세요.",
  },
  {
    id: "sheet_single_line_view",
    tabCategory: "SPREADSHEET",
    tabLabel: "주요항목 및 비교 (시트)",
    featureName: "시트 1줄(단문) / 다중줄 표시 모드",
    description: "시트 전체 셀 텍스트를 1줄로 압축 표시할지 여러 줄로 펼쳐서 표시할지 결정합니다.",
    categoryType: "USER_LOCAL_CONVENIENCE",
    storageKeysDesc: "LocalStorage(singleLineView_*) ↔ Server JSON(sharedUiConfigs.singleLineView)",
    storageLayerBadge: "LOCAL_STORAGE",
    defaultPolicy: "HYBRID_OVERRIDE",
    riskNote: "기본적으로 개인 편의 설정이나, 표준 뷰 배포가 필요할 때 서버 기본값으로 지정할 수 있습니다.",
  },
  {
    id: "sheet_currency_mode",
    tabCategory: "SPREADSHEET",
    tabLabel: "주요항목 및 비교 (시트)",
    featureName: "시트 합계 금액 통화 표시 모드 (KRW / USD / 병기)",
    description: "상단/하단 합계 바에서 원화(KRW), 달러(USD), 또는 동시 병기(DUAL) 중 어떤 모드로 표시할지 설정합니다.",
    categoryType: "SHARED_VIEW_LAYOUT",
    storageKeysDesc: "LocalStorage(spreadsheet_currency_display_mode) ↔ Server JSON(sharedUiConfigs.currencyDisplayMode)",
    storageLayerBadge: "LOCAL_STORAGE",
    defaultPolicy: "SERVER_SHARED",
    riskNote: "로컬에만 저장될 경우 사용자마다 상단 총 합계 금액의 통화 단위가 다르게 보일 수 있습니다.",
  },
  {
    id: "sheet_col_templates",
    tabCategory: "SPREADSHEET",
    tabLabel: "주요항목 및 비교 (시트)",
    featureName: "열 속성 복사 템플릿 보관함 (Column Templates)",
    description: "다른 탭이나 시트로 열 구조와 수식을 복제할 때 사용하는 열 템플릿 목록입니다.",
    categoryType: "SHARED_VIEW_LAYOUT",
    storageKeysDesc: "LocalStorage(spreadsheet_copied_column_templates) ↔ Server JSON(sharedUiConfigs.copiedColumnTemplates)",
    storageLayerBadge: "LOCAL_STORAGE",
    defaultPolicy: "SERVER_SHARED",
    riskNote: "서버 공유 시 한 사용자가 만든 표준 열 템플릿을 다른 사용자도 즉시 붙여넣어 사용할 수 있습니다.",
  },

  // 3. SHIP_PRICE (선가 비교 분석)
  {
    id: "spc_master_store",
    tabCategory: "SHIP_PRICE",
    tabLabel: "선가 비교 분석",
    featureName: "선가 비교 마스터 데이터 · 셀 단가 · 증감사유 · 스토리보드",
    description: "선가 비교 분석 탭의 비교 호선 목록, SWBS/계층별 금액, 증감사유, 외부 탭 연동 링크 및 브리핑 데이터입니다.",
    categoryType: "CORE_BUSINESS_DATA",
    storageKeysDesc: "LocalStorage(ship_price_comparison_store_v1) ↔ Server JSON(tabDataMap.ship_price_comparison.shipPriceStore)",
    storageLayerBadge: "MAIN_JSON",
    defaultPolicy: "SERVER_SHARED",
    riskNote: "로컬 캐시(ship_price_comparison_store_v1)와 서버 JSON 간 타임스탬프 차이 발생 시 즉각 동기화가 필수입니다.",
  },
  {
    id: "spc_col_row_layout",
    tabCategory: "SHIP_PRICE",
    tabLabel: "선가 비교 분석",
    featureName: "선가 비교 표 열 너비 및 행 높이 레이아웃",
    description: "선가 비교 분석 시트의 항목열, 단가열, 증감사유열 너비 및 행 높이 설정입니다.",
    categoryType: "SHARED_VIEW_LAYOUT",
    storageKeysDesc: "LocalStorage(spc_col_widths_v5_*, spc_row_heights_v1_*) ↔ Server JSON(sharedUiConfigs.spcColWidths)",
    storageLayerBadge: "LOCAL_STORAGE",
    defaultPolicy: "HYBRID_OVERRIDE",
    riskNote: "표준 브리핑 레이아웃을 모든 사용자에게 맞추려면 '서버 공유'로 전환 후 로컬 값을 서버로 승격(Push)하세요.",
  },

  // 4. BULK_ANALYSIS (벌크 대량 분석)
  {
    id: "bulk_master_data",
    tabCategory: "BULK_ANALYSIS",
    tabLabel: "벌크(대량) 분석",
    featureName: "벌크재 14개 분야 세부탭 및 종합 분석 데이터",
    description: "선체, 방식, 선장, 공조, 전장 등 14개 분야별 벌크재 데이터와 자동 집계 요약 테이블입니다.",
    categoryType: "CORE_BUSINESS_DATA",
    storageKeysDesc: "Server JSON(tabDataMap.bulk_analysis)",
    storageLayerBadge: "MAIN_JSON",
    defaultPolicy: "SERVER_SHARED",
    riskNote: "세부탭 단위 3-Way 정밀 병합이 적용되어 다중 사용자가 서로 다른 분야를 동시에 편집할 수 있습니다.",
  },
  {
    id: "bulk_ui_preferences",
    tabCategory: "BULK_ANALYSIS",
    tabLabel: "벌크(대량) 분석",
    featureName: "벌크 분석 활성 서브탭 · 분석 패널 · 가이드 표시 상태",
    description: "벌크 분석 탭 내 마지막으로 열어본 세부 분야 탭, 우측 분석 패널 열림 여부, 서브탭 줄바꿈 설정입니다.",
    categoryType: "USER_LOCAL_CONVENIENCE",
    storageKeysDesc: "LocalStorage(bulk_active_subtab_*, bulk_analytics_panel_open, bulk_subtab_wrap)",
    storageLayerBadge: "LOCAL_STORAGE",
    defaultPolicy: "LOCAL_ONLY",
    riskNote: "각 담당자가 본인 담당 분야(예: 전장, 선장)를 열어두고 작업하므로 로컬 전용 유지를 권장합니다.",
  },

  // 5. GA_DRAWING (호선 일반배치 G/A)
  {
    id: "ga_sidecar_store",
    tabCategory: "GA_DRAWING",
    tabLabel: "호선 일반배치 (G/A)",
    featureName: "G/A 도면 이미지 · 구역(Zone) 박스 · 치수 보정 · 마크업",
    description: "호선 일반배치(G/A) 탭의 도면 시트 이미지, 공간 구역 폴리곤/박스, 호선제원 연동 스펙 및 주석입니다.",
    categoryType: "CORE_BUSINESS_DATA",
    storageKeysDesc: "IndexedDB(GA_Drawing_DB) + LocalStorage(ga_drawing_store_v1) ↔ Server Sidecar(_ga.json & data/drawings/*)",
    storageLayerBadge: "SIDECAR_JSON",
    defaultPolicy: "SERVER_SHARED",
    riskNote: "도면 이미지 교체 시 로컬 IndexedDB에만 머물지 않고 서버(data/drawings/ 및 _ga.json)에 업로드되어야 타 사용자도 볼 수 있습니다.",
  },
  {
    id: "ga_viewport_state",
    tabCategory: "GA_DRAWING",
    tabLabel: "호선 일반배치 (G/A)",
    featureName: "G/A 도면 캔버스 줌(Scale) 및 패닝(Pan) 뷰포트 위치",
    description: "일반배치 도면 뷰어에서 사용자가 마지막으로 확대/이동해 둔 카메라 좌표입니다.",
    categoryType: "USER_LOCAL_CONVENIENCE",
    storageKeysDesc: "LocalStorage(ga_viewport_*) ↔ Server JSON(sharedUiConfigs.gaViewportStates)",
    storageLayerBadge: "LOCAL_STORAGE",
    defaultPolicy: "LOCAL_ONLY",
    riskNote: "개인 도면 탐색 위치이므로 로컬 전용이 기본이며, 브리핑 초기 화면 고정이 필요할 때만 서버 기본값을 사용합니다.",
  },

  // 6. POCKET_PLAN (POCKET PLAN)
  {
    id: "pocket_plan_sidecar_store",
    tabCategory: "POCKET_PLAN",
    tabLabel: "POCKET PLAN",
    featureName: "POCKET PLAN 3D ISO 이미지 · 입체 장비 카드 · CAD 지시선",
    description: "POCKET PLAN 탭의 선박 ISO 렌더링 이미지, 3D 볼륨 장비 콜아웃 박스, 무번호 CAD 지시선 및 좌측 상단 주요제원 연동 표입니다.",
    categoryType: "CORE_BUSINESS_DATA",
    storageKeysDesc: "IndexedDB(PocketPlan_Ship_DB) + LocalStorage(ship_pocket_plan_store_v2) ↔ Server Sidecar(_pocket_plan.json & data/drawings/*)",
    storageLayerBadge: "SIDECAR_JSON",
    defaultPolicy: "SERVER_SHARED",
    riskNote: "이미지 교체 후 탭 이동 또는 타 사용자 접속 시 유실되지 않도록 서버 사이드카(_pocket_plan.json)와 상시 동기화됩니다.",
  },
];

export function loadLocalGovernancePolicies(): Record<string, DataPolicyRule> {
  try {
    const raw = localStorage.getItem(LOCAL_POLICY_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") return parsed;
    }
  } catch {}
  return {};
}

export function saveLocalGovernancePolicies(policies: Record<string, DataPolicyRule>): void {
  try {
    localStorage.setItem(LOCAL_POLICY_CACHE_KEY, JSON.stringify(policies));
  } catch {}
}

export function getEffectivePolicyRule(
  item: DataGovernanceCatalogItem,
  serverGovernance?: DataGovernanceState | null,
  localPolicies?: Record<string, DataPolicyRule>
): { policy: DataStoragePolicyMode; syncEnabled: boolean } {
  if (item.lockedPolicy) {
    return {
      policy: item.defaultPolicy,
      syncEnabled: item.defaultPolicy !== "LOCAL_ONLY",
    };
  }
  const sRule = serverGovernance?.policies?.[item.id];
  const lRule = localPolicies?.[item.id];
  const activeRule =
    sRule && lRule
      ? (sRule.updatedAt || 0) >= (lRule.updatedAt || 0)
        ? sRule
        : lRule
      : sRule || lRule;

  if (activeRule) {
    return {
      policy: activeRule.policy,
      syncEnabled: activeRule.policy !== "LOCAL_ONLY" && activeRule.syncEnabled !== false,
    };
  }

  return {
    policy: item.defaultPolicy,
    syncEnabled: item.defaultPolicy !== "LOCAL_ONLY",
  };
}

function byteSizeOf(val: any): number {
  if (val === undefined || val === null) return 0;
  try {
    const str = typeof val === "string" ? val : JSON.stringify(val);
    return new Blob([str]).size;
  } catch {
    return 0;
  }
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function collectMatchingLocalStorageMap(prefix: string): Record<string, any> {
  const result: Record<string, any> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) {
        const subKey = k.slice(prefix.length);
        const raw = localStorage.getItem(k);
        if (raw !== null) {
          try {
            result[subKey] = JSON.parse(raw);
          } catch {
            result[subKey] = raw;
          }
        }
      }
    }
  } catch {}
  return result;
}

/**
 * Collects all current local UI & storage values into a structured SharedUiConfigs object
 * so they can be inspected or promoted (pushed) to the server JSON.
 */
export function snapshotCurrentLocalUiConfigs(
  tabDataMap?: Record<string, any>,
  tabs?: any[]
): SharedUiConfigs {
  const dashboardWidgets = (() => {
    try {
      const raw = localStorage.getItem("app_user_dashboard_widgets");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  })();

  const shipInfoVisibleRows = collectMatchingLocalStorageMap("ship_info_visible_rows_");
  const gridColWidths = collectMatchingLocalStorageMap("app_grid_col_widths_");
  const minimizedCols = collectMatchingLocalStorageMap("minimizedCols_");
  const singleLineRaw = collectMatchingLocalStorageMap("singleLineView_");
  const singleLineView: Record<string, boolean> = {};
  Object.keys(singleLineRaw).forEach((k) => {
    singleLineView[k] = singleLineRaw[k] === true || singleLineRaw[k] === "true";
  });

  const summarySumColId: Record<string, string> = {};
  const rawSummary = collectMatchingLocalStorageMap("summary_sum_col_id_");
  Object.keys(rawSummary).forEach((k) => {
    if (rawSummary[k]) summarySumColId[k] = String(rawSummary[k]);
  });

  const currencyDisplayMode =
    (localStorage.getItem("spreadsheet_currency_display_mode") as "KRW" | "USD" | "DUAL") ||
    "DUAL";

  const copiedColumnTemplates = (() => {
    try {
      const raw = localStorage.getItem("spreadsheet_copied_column_templates");
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  })();

  const spcColWidths = collectMatchingLocalStorageMap("spc_col_widths_v5_");
  const spcRowHeights = collectMatchingLocalStorageMap("spc_row_heights_v1_");

  const activeSubTab = collectMatchingLocalStorageMap("bulk_active_subtab_");
  const bulkUiStates = {
    activeSubTab,
    guideOpen: localStorage.getItem("bulk_guide_open") === "true",
    analyticsPanelOpen: localStorage.getItem("bulk_analytics_panel_open") !== "false",
    subtabWrap: localStorage.getItem("bulk_subtab_wrap") === "true",
  };

  const statsCardConfigs: Record<string, any[]> = {};
  if (tabDataMap) {
    Object.keys(tabDataMap).forEach((tid) => {
      if (Array.isArray(tabDataMap[tid]?.statsCardConfigs)) {
        statsCardConfigs[tid] = tabDataMap[tid].statsCardConfigs;
      }
    });
  }

  const sheetZoom = parseFloat(localStorage.getItem("spreadsheet_zoom_level") || "1") || 1;
  const headerZoom = parseFloat(localStorage.getItem("header_zoom_level") || "1") || 1;

  return {
    dashboardWidgets,
    shipInfoVisibleRows,
    statsCardConfigs,
    gridColWidths,
    minimizedCols,
    singleLineView,
    summarySumColId,
    currencyDisplayMode,
    copiedColumnTemplates,
    spcColWidths,
    spcRowHeights,
    bulkUiStates,
    zoomLevels: {
      sheetZoom,
      headerZoom,
    },
    lastPromotedAt: Date.now(),
  };
}

export interface GovernanceAuditContext {
  dbPath?: string;
  tabDataMap: Record<string, any>;
  tabs: any[];
  assigneesPool: any[];
  boardItems: any[];
  tipsItems: any[];
  quoteExchangeRates: any;
  dataGovernance?: DataGovernanceState;
}

/**
 * Full diagnostic scan across LocalStorage, IndexedDB, Main Server JSON, and Sidecar JSONs
 */
export async function runFullDataGovernanceAudit(
  ctx: GovernanceAuditContext
): Promise<{
  items: AuditedGovernanceItem[];
  topology: StorageTopologyMetrics;
  simulation: MultiUserSimulationResult;
}> {
  const localPolicies = loadLocalGovernancePolicies();
  const localUi = snapshotCurrentLocalUiConfigs(ctx.tabDataMap, ctx.tabs);
  const serverUi: SharedUiConfigs = ctx.dataGovernance?.sharedUiConfigs || {};

  // Load sidecar stores for GA & Pocket Plan
  let gaStoreServer: any = null;
  let gaStoreLocal: any = null;
  try {
    const rawLocalGa = localStorage.getItem("ga_drawing_store_v1");
    if (rawLocalGa) gaStoreLocal = JSON.parse(rawLocalGa);
  } catch {}
  try {
    gaStoreServer = await loadGAStore(ctx.dbPath);
  } catch {}

  let ppStoreServer: any = null;
  let ppStoreLocal: any = null;
  try {
    const rawLocalPp = localStorage.getItem("ship_pocket_plan_store_v2");
    if (rawLocalPp) ppStoreLocal = JSON.parse(rawLocalPp);
  } catch {}
  try {
    ppStoreServer = await loadPocketPlanStore(ctx.dbPath);
  } catch {}

  let offlineDbLocal: any = null;
  try {
    const rawOffline = await loadOfflineCache("offline_db");
    if (rawOffline) offlineDbLocal = JSON.parse(rawOffline);
  } catch {}

  const auditedItems: AuditedGovernanceItem[] = [];

  for (const item of DATA_GOVERNANCE_CATALOG) {
    const { policy, syncEnabled } = getEffectivePolicyRule(
      item,
      ctx.dataGovernance,
      localPolicies
    );

    let localVal: any = null;
    let serverVal: any = null;
    let localSummary = "없음";
    let serverSummary = "없음";
    let driftStatus: SyncDriftStatus = "IN_SYNC";
    let driftExplanation: string | undefined;

    switch (item.id) {
      case "global_exchange_rates": {
        try {
          const raw =
            localStorage.getItem("app_quote_exchange_rates") ||
            localStorage.getItem("app_exchange_rates");
          localVal = raw ? JSON.parse(raw) : null;
        } catch {}
        serverVal = ctx.quoteExchangeRates || null;
        localSummary = localVal
          ? `1$ = ${localVal.USD_KRW || localVal.KRW || 1340}원 외 3종`
          : "미설정";
        serverSummary = serverVal
          ? `1$ = ${serverVal.USD_KRW || serverVal.KRW || 1340}원 외 3종`
          : "미설정";
        break;
      }

      case "global_dashboard_widgets": {
        localVal = localUi.dashboardWidgets || {};
        const tabWidgetsMap: Record<string, string[]> = {};
        (ctx.tabs || []).forEach((t: any) => {
          if (t && t.id && Array.isArray(t.dashboardWidgets)) {
            tabWidgetsMap[t.id] = t.dashboardWidgets;
          }
        });
        serverVal =
          serverUi.dashboardWidgets && Object.keys(serverUi.dashboardWidgets).length > 0
            ? serverUi.dashboardWidgets
            : tabWidgetsMap;
        const lCount = Object.keys(localVal).length;
        const sCount = Object.keys(serverVal || {}).length;
        localSummary = lCount > 0 ? `${lCount}개 탭 커스텀 위젯` : "서버 기본값 사용";
        serverSummary = `${sCount}개 탭 기본 위젯`;
        break;
      }

      case "global_assignees_pool": {
        localVal = offlineDbLocal?.assigneesPool || ctx.assigneesPool || [];
        serverVal = ctx.assigneesPool || [];
        localSummary = `담당자 ${(localVal || []).length}명`;
        serverSummary = `담당자 ${(serverVal || []).length}명`;
        break;
      }

      case "global_board_tips": {
        localVal = {
          boardItems: offlineDbLocal?.boardItems || ctx.boardItems || [],
          tipsItems: offlineDbLocal?.tipsItems || ctx.tipsItems || [],
        };
        serverVal = {
          boardItems: ctx.boardItems || [],
          tipsItems: ctx.tipsItems || [],
        };
        localSummary = `공지 ${localVal.boardItems.length}건 / 팁 ${localVal.tipsItems.length}건`;
        serverSummary = `공지 ${serverVal.boardItems.length}건 / 팁 ${serverVal.tipsItems.length}건`;
        break;
      }

      case "global_zoom_levels": {
        localVal = localUi.zoomLevels;
        serverVal = serverUi.zoomLevels || null;
        localSummary = `표 ${Math.round((localVal?.sheetZoom || 1) * 100)}% / 헤더 ${Math.round((localVal?.headerZoom || 1) * 100)}%`;
        serverSummary = serverVal
          ? `표 ${Math.round((serverVal.sheetZoom || 1) * 100)}% / 헤더 ${Math.round((serverVal.headerZoom || 1) * 100)}%`
          : "서버 기본값 미지정 (100%)";
        break;
      }

      case "global_user_profile": {
        try {
          const raw = localStorage.getItem("app_user_profile");
          localVal = raw ? JSON.parse(raw) : null;
        } catch {}
        serverVal = null;
        localSummary = localVal ? `${localVal.name} (${localVal.id})` : "미지정";
        serverSummary = "로컬 전용 (서버 미저장)";
        break;
      }

      case "ship_info_master_data": {
        const sInfo = ctx.tabDataMap?.ship_info;
        const lInfo = offlineDbLocal?.tabDataMap?.ship_info || sInfo;
        localVal = lInfo
          ? { projects: lInfo.requirements?.length || 0, specs: lInfo.columns?.length || 0 }
          : null;
        serverVal = sInfo
          ? { projects: sInfo.requirements?.length || 0, specs: sInfo.columns?.length || 0 }
          : null;
        localSummary = lInfo
          ? `호선 ${lInfo.requirements?.length || 0}척 × 제원 ${lInfo.columns?.length || 0}항목`
          : "없음";
        serverSummary = sInfo
          ? `호선 ${sInfo.requirements?.length || 0}척 × 제원 ${sInfo.columns?.length || 0}항목`
          : "없음";
        break;
      }

      case "ship_info_view_config": {
        const sCfg = ctx.tabDataMap?.ship_info?.shipInfoConfig || {};
        const lCfg = offlineDbLocal?.tabDataMap?.ship_info?.shipInfoConfig || sCfg;
        localVal = lCfg;
        serverVal = sCfg;
        localSummary = `기준함: ${lCfg.baselineProjectId || "자동"} / 비교함 ${(lCfg.selectedProjectIds || []).length}척`;
        serverSummary = `기준함: ${sCfg.baselineProjectId || "자동"} / 비교함 ${(sCfg.selectedProjectIds || []).length}척`;
        break;
      }

      case "ship_info_visible_rows": {
        localVal = localUi.shipInfoVisibleRows || {};
        const sRows = ctx.tabDataMap?.ship_info?.shipInfoConfig?.visibleRowIds;
        serverVal =
          serverUi.shipInfoVisibleRows ||
          (Array.isArray(sRows) && sRows.length > 0 ? { ship_info: sRows } : {});
        const lKeys = Object.keys(localVal);
        const sKeys = Object.keys(serverVal || {});
        localSummary =
          lKeys.length > 0
            ? `선택 표시 행 ${(localVal[lKeys[0]] || []).length}개`
            : "전체 행 표시 중";
        serverSummary =
          sKeys.length > 0
            ? `선택 표시 행 ${(serverVal[sKeys[0]] || []).length}개`
            : "전체 행 표시 (서버 기본)";
        break;
      }

      case "sheet_requirements_data": {
        const sheetIds = Object.keys(ctx.tabDataMap || {}).filter(
          (k) => k !== "ship_info" && k !== "bulk_analysis" && k !== "ship_price_comparison"
        );
        let totalRows = 0;
        let totalCols = 0;
        sheetIds.forEach((tid) => {
          totalRows += ctx.tabDataMap[tid]?.requirements?.length || 0;
          totalCols += ctx.tabDataMap[tid]?.columns?.length || 0;
        });
        localVal = { sheets: sheetIds.length, totalRows, totalCols };
        serverVal = { sheets: sheetIds.length, totalRows, totalCols };
        localSummary = `${sheetIds.length}개 시트 / 총 ${totalRows.toLocaleString()}행`;
        serverSummary = `${sheetIds.length}개 시트 / 총 ${totalRows.toLocaleString()}행`;
        break;
      }

      case "sheet_stats_cards": {
        localVal = localUi.statsCardConfigs || {};
        serverVal = serverUi.statsCardConfigs || localUi.statsCardConfigs || {};
        const tabCount = Object.keys(localVal).length;
        localSummary = `${tabCount}개 시트 통계 카드 설정됨`;
        serverSummary = `${Object.keys(serverVal).length}개 시트 서버 공유됨`;
        break;
      }

      case "sheet_col_widths": {
        localVal = localUi.gridColWidths || {};
        // Also extract widths stored directly in server columns[]
        const colWidthsFromTabs: Record<string, Record<string, number>> = {};
        Object.keys(ctx.tabDataMap || {}).forEach((tid) => {
          const cols = ctx.tabDataMap[tid]?.columns || [];
          const wMap: Record<string, number> = {};
          cols.forEach((c: any) => {
            if (c && c.id && typeof c.width === "number") wMap[c.id] = c.width;
          });
          if (Object.keys(wMap).length > 0) colWidthsFromTabs[tid] = wMap;
        });
        serverVal =
          serverUi.gridColWidths && Object.keys(serverUi.gridColWidths).length > 0
            ? serverUi.gridColWidths
            : colWidthsFromTabs;
        const lTabs = Object.keys(localVal).length;
        const sTabs = Object.keys(serverVal || {}).length;
        localSummary = lTabs > 0 ? `${lTabs}개 시트 로컬 열 너비 보유` : "기본 열 너비 사용";
        serverSummary = sTabs > 0 ? `${sTabs}개 시트 서버 표준 열 너비` : "미지정";
        break;
      }

      case "sheet_minimized_cols": {
        localVal = localUi.minimizedCols || {};
        serverVal = serverUi.minimizedCols || {};
        const lCount = Object.keys(localVal).length;
        const sCount = Object.keys(serverVal).length;
        localSummary = lCount > 0 ? `${lCount}개 시트 열 접기 설정됨` : "접힌 열 없음";
        serverSummary = sCount > 0 ? `${sCount}개 시트 서버 공유됨` : "서버 기본(전체 펼침)";
        break;
      }

      case "sheet_single_line_view": {
        localVal = localUi.singleLineView || {};
        serverVal = serverUi.singleLineView || {};
        const activeCount = Object.values(localVal).filter(Boolean).length;
        const sActiveCount = Object.values(serverVal).filter(Boolean).length;
        localSummary = activeCount > 0 ? `${activeCount}개 시트 1줄 보기 켜짐` : "기본(다중줄) 모드";
        serverSummary =
          Object.keys(serverVal).length > 0
            ? `${sActiveCount}개 시트 1줄 보기 공유됨`
            : "서버 기본(다중줄)";
        break;
      }

      case "sheet_currency_mode": {
        localVal = localUi.currencyDisplayMode || "DUAL";
        serverVal = serverUi.currencyDisplayMode || null;
        localSummary = `표시 모드: ${localVal}`;
        serverSummary = serverVal ? `표시 모드: ${serverVal}` : "서버 미지정 (기본 DUAL)";
        break;
      }

      case "sheet_col_templates": {
        localVal = localUi.copiedColumnTemplates || [];
        serverVal = serverUi.copiedColumnTemplates || [];
        localSummary = `보관된 열 템플릿 ${localVal.length}개`;
        serverSummary = `서버 공유 열 템플릿 ${serverVal.length}개`;
        break;
      }

      case "spc_master_store": {
        let localSpc: any = null;
        try {
          const raw = localStorage.getItem("ship_price_comparison_store_v1");
          if (raw) localSpc = JSON.parse(raw);
        } catch {}
        const serverSpc = ctx.tabDataMap?.ship_price_comparison?.shipPriceStore || null;
        localVal = localSpc
          ? {
              projects: (localSpc.projects || []).map((p: any) => p.name),
              itemCount: (localSpc.items || []).length,
              lastUpdated: localSpc.lastUpdated,
            }
          : null;
        serverVal = serverSpc
          ? {
              projects: (serverSpc.projects || []).map((p: any) => p.name),
              itemCount: (serverSpc.items || []).length,
              lastUpdated: serverSpc.lastUpdated,
            }
          : null;
        localSummary = localSpc
          ? `호선 ${(localSpc.projects || []).length}척 / 항목 ${(localSpc.items || []).length}개`
          : "로컬 캐시 없음";
        serverSummary = serverSpc
          ? `호선 ${(serverSpc.projects || []).length}척 / 항목 ${(serverSpc.items || []).length}개`
          : "서버 스토어 없음";
        break;
      }

      case "spc_col_row_layout": {
        localVal = {
          colWidths: localUi.spcColWidths || {},
          rowHeights: localUi.spcRowHeights || {},
        };
        serverVal = {
          colWidths: serverUi.spcColWidths || {},
          rowHeights: serverUi.spcRowHeights || {},
        };
        const lHas =
          Object.keys(localVal.colWidths).length > 0 ||
          Object.keys(localVal.rowHeights).length > 0;
        const sHas =
          Object.keys(serverVal.colWidths).length > 0 ||
          Object.keys(serverVal.rowHeights).length > 0;
        localSummary = lHas ? "커스텀 열 너비/행 높이 적용 중" : "기본 레이아웃";
        serverSummary = sHas ? "서버 공유 레이아웃 등록됨" : "서버 기본 레이아웃";
        break;
      }

      case "bulk_master_data": {
        const bData = ctx.tabDataMap?.bulk_analysis;
        const subCount = Object.keys(bData?.subTabs || {}).length;
        const sumRows = bData?.requirements?.length || 0;
        localVal = { subCount, sumRows };
        serverVal = { subCount, sumRows };
        localSummary = `세부 분야 ${subCount}개 / 요약 ${sumRows}행`;
        serverSummary = `세부 분야 ${subCount}개 / 요약 ${sumRows}행`;
        break;
      }

      case "bulk_ui_preferences": {
        localVal = localUi.bulkUiStates || {};
        serverVal = serverUi.bulkUiStates || null;
        const subTabsCount = Object.keys(localVal.activeSubTab || {}).length;
        localSummary = `기억된 활성 서브탭 ${subTabsCount}개 / 분석패널 ${localVal.analyticsPanelOpen ? "열림" : "닫힘"}`;
        serverSummary = serverVal ? "서버 공유 상태 있음" : "로컬 전용 (개인별 작업 탭 유지)";
        break;
      }

      case "ga_sidecar_store": {
        const sSheets = gaStoreServer?.sheets || [];
        const lSheets = gaStoreLocal?.sheets || sSheets;
        const sCustomImg = sSheets.filter(
          (s: any) =>
            (s.filePath && String(s.filePath).trim().length > 0) ||
            (s.sharedDataUrl && String(s.sharedDataUrl).startsWith("data:")) ||
            (s.imageUrl && !String(s.imageUrl).startsWith("data:image/svg+xml"))
        ).length;
        localVal = {
          sheetsCount: lSheets.length,
          annotationsCount: (gaStoreLocal?.annotations || gaStoreServer?.annotations || []).length,
        };
        serverVal = {
          sheetsCount: sSheets.length,
          annotationsCount: (gaStoreServer?.annotations || []).length,
          sharedCustomImages: sCustomImg,
        };
        localSummary = `도면 ${lSheets.length}장 / 구역·주석 ${(gaStoreLocal?.annotations || gaStoreServer?.annotations || []).length}개`;
        serverSummary = `도면 ${sSheets.length}장 (공용 이미지 ${sCustomImg}장) / 구역 ${(gaStoreServer?.annotations || []).length}개`;
        break;
      }

      case "ga_viewport_state": {
        const vpKeys = collectMatchingLocalStorageMap("ga_viewport_");
        localVal = vpKeys;
        serverVal = serverUi.gaViewportStates || null;
        localSummary =
          Object.keys(vpKeys).length > 0
            ? `${Object.keys(vpKeys).length}개 뷰포트 좌표 캐시됨`
            : "기본 배율(100%)";
        serverSummary = serverVal ? "서버 기본 뷰포트 등록됨" : "로컬 전용";
        break;
      }

      case "pocket_plan_sidecar_store": {
        const sSheets = ppStoreServer?.sheets || [];
        const lSheets = ppStoreLocal?.sheets || sSheets;
        const sBoxes = (ppStoreServer?.boxes || []).length;
        const lBoxes = (ppStoreLocal?.boxes || ppStoreServer?.boxes || []).length;
        const hasSharedImg = sSheets.some(
          (s: any) =>
            (s.filePath && String(s.filePath).trim().length > 0) ||
            (s.sharedDataUrl && String(s.sharedDataUrl).startsWith("data:")) ||
            (s.imageUrl && !String(s.imageUrl).startsWith("data:image/svg+xml"))
        );
        localVal = { sheets: lSheets.length, boxes: lBoxes };
        serverVal = { sheets: sSheets.length, boxes: sBoxes, hasSharedImg };
        localSummary = `시트 ${lSheets.length}장 / 장비 박스 ${lBoxes}개`;
        serverSummary = `시트 ${sSheets.length}장 (${hasSharedImg ? "커스텀 이미지 공유됨" : "기본 ISO SVG"}) / 박스 ${sBoxes}개`;
        break;
      }
    }

    const lBytes = byteSizeOf(localVal);
    const sBytes = byteSizeOf(serverVal);

    const localStr = JSON.stringify(localVal ?? null);
    const serverStr = JSON.stringify(serverVal ?? null);
    const isDifferent = localStr !== serverStr;

    if (policy === "LOCAL_ONLY" || !syncEnabled) {
      driftStatus = "LOCAL_ONLY_ISOLATED";
    } else if (policy === "HYBRID_OVERRIDE") {
      if (sBytes === 0 && lBytes > 2) {
        driftStatus = "SERVER_MISSING";
        driftExplanation =
          "서버에 기본값이 아직 등록되지 않았습니다. [로컬 → 서버 승격(Push)]을 실행하면 현재 로컬 설정이 모든 사용자의 기본값으로 배포됩니다.";
      } else if (isDifferent && lBytes > 2) {
        driftStatus = "HYBRID_CUSTOMIZED";
        driftExplanation =
          "서버 표준 기본값 위에 현재 PC의 로컬 오버라이드 설정이 적용되어 있습니다. 타 사용자와 100% 동일한 화면을 맞추려면 서버로 승격(Push)하거나 서버 값을 가져오세요(Pull).";
      } else {
        driftStatus = "IN_SYNC";
      }
    } else {
      // SERVER_SHARED
      if (sBytes === 0 && lBytes > 2) {
        driftStatus = "SERVER_MISSING";
        driftExplanation =
          "서버 공유 항목이지만 데이터가 로컬 스토리지에만 존재합니다! 다른 사용자는 이 설정을 볼 수 없으므로 즉시 [로컬 → 서버 승격(Push)]이 필요합니다.";
      } else if (isDifferent && lBytes > 2) {
        driftStatus = "LOCAL_SHADOW_DRIFT";
        driftExplanation =
          "로컬 저장소 값과 서버 JSON 값이 서로 다릅니다! 사용자 간 화면 착오가 발생할 수 있으므로 서버로 승격(Push)하거나 서버 표준값으로 동기화(Pull)하세요.";
      } else {
        driftStatus = "IN_SYNC";
      }
    }

    auditedItems.push({
      ...item,
      currentPolicy: policy,
      syncEnabled,
      driftStatus,
      localBytes: lBytes,
      serverBytes: sBytes,
      localSummary,
      serverSummary,
      localRawPreview: localVal,
      serverRawPreview: serverVal,
      canPushToServer: !item.lockedPolicy && lBytes > 0,
      canPullFromServer: !item.lockedPolicy && sBytes > 0,
      driftExplanation,
    });
  }

  // Compute topology metrics
  let totalLocalStorageBytes = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k) {
        const v = localStorage.getItem(k) || "";
        totalLocalStorageBytes += (k.length + v.length) * 2;
      }
    }
  } catch {}

  let mainJsonBytes = byteSizeOf({
    tabDataMap: ctx.tabDataMap,
    tabs: ctx.tabs,
    assigneesPool: ctx.assigneesPool,
    boardItems: ctx.boardItems,
    tipsItems: ctx.tipsItems,
    quoteExchangeRates: ctx.quoteExchangeRates,
    dataGovernance: ctx.dataGovernance,
  });

  let gaSidecarBytes = byteSizeOf(gaStoreServer);
  let pocketPlanSidecarBytes = byteSizeOf(ppStoreServer);
  let serverDrawingsCount: number | undefined;

  try {
    // @ts-ignore
    const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
    if (isTauri) {
      // @ts-ignore
      const { invoke } = await import("@tauri-apps/api/core");
      const diag: any = await invoke("get_storage_diagnostics", {
        path: ctx.dbPath || "data/workspace_active.json",
      });
      if (diag) {
        if (diag.mainJson?.size > 0) mainJsonBytes = diag.mainJson.size;
        if (diag.gaSidecar?.size > 0) gaSidecarBytes = diag.gaSidecar.size;
        if (diag.pocketPlanSidecar?.size > 0) pocketPlanSidecarBytes = diag.pocketPlanSidecar.size;
        if (typeof diag.drawingsCount === "number") serverDrawingsCount = diag.drawingsCount;
      }
    } else {
      const q = ctx.dbPath ? `?path=${encodeURIComponent(ctx.dbPath)}` : "";
      const res = await fetch(`/api/storage-diagnostics${q}`, { cache: "no-store" });
      if (res.ok) {
        const diag = await res.json();
        if (diag.mainJson?.size > 0) mainJsonBytes = diag.mainJson.size;
        if (diag.gaSidecar?.size > 0) gaSidecarBytes = diag.gaSidecar.size;
        if (diag.pocketPlanSidecar?.size > 0) pocketPlanSidecarBytes = diag.pocketPlanSidecar.size;
        if (typeof diag.drawingsCount === "number") serverDrawingsCount = diag.drawingsCount;
      }
    }
  } catch {}

  const topology: StorageTopologyMetrics = {
    mainJsonBytes,
    gaSidecarBytes,
    pocketPlanSidecarBytes,
    localStorageTotalBytes: totalLocalStorageBytes,
    sharedCount: auditedItems.filter((i) => i.currentPolicy === "SERVER_SHARED").length,
    hybridCount: auditedItems.filter((i) => i.currentPolicy === "HYBRID_OVERRIDE").length,
    localOnlyCount: auditedItems.filter((i) => i.currentPolicy === "LOCAL_ONLY").length,
    driftCount: auditedItems.filter(
      (i) => i.driftStatus === "LOCAL_SHADOW_DRIFT" || i.driftStatus === "SERVER_MISSING"
    ).length,
    serverDrawingsCount,
  };

  const simulation = buildMultiUserSimulationReport(auditedItems);

  return {
    items: auditedItems,
    topology,
    simulation,
  };
}

/**
 * Simulates User A (current local PC) vs User B (a clean client connecting to the shared server JSON)
 */
export function buildMultiUserSimulationReport(
  items: AuditedGovernanceItem[]
): MultiUserSimulationResult {
  const categories = Object.keys(TAB_CATEGORY_META) as TabCategoryKey[];
  let identicalCount = 0;
  let mismatchCount = 0;
  let localIsolatedCount = 0;

  const tabResults = categories.map((cat) => {
    const catItems = items.filter((i) => i.tabCategory === cat);
    const discrepancies: {
      itemId: string;
      featureName: string;
      reason: string;
      fixActionLabel: string;
    }[] = [];

    catItems.forEach((item) => {
      if (item.driftStatus === "IN_SYNC") {
        identicalCount++;
      } else if (item.driftStatus === "LOCAL_ONLY_ISOLATED") {
        localIsolatedCount++;
        if (item.categoryType === "SHARED_VIEW_LAYOUT" || item.categoryType === "CORE_BUSINESS_DATA") {
          discrepancies.push({
            itemId: item.id,
            featureName: item.featureName,
            reason: `현재 '로컬 전용'으로 설정되어 있어 User A(${item.localSummary})와 신규 접속자 User B(${item.serverSummary})의 화면이 다릅니다.`,
            fixActionLabel: "서버 공유로 전환 및 승격(Push)",
          });
          mismatchCount++;
        }
      } else if (
        item.driftStatus === "LOCAL_SHADOW_DRIFT" ||
        item.driftStatus === "SERVER_MISSING" ||
        item.driftStatus === "HYBRID_CUSTOMIZED"
      ) {
        mismatchCount++;
        discrepancies.push({
          itemId: item.id,
          featureName: item.featureName,
          reason: `User A 로컬(${item.localSummary}) ≠ 서버 JSON(${item.serverSummary}) 불일치 감지`,
          fixActionLabel: "로컬 → 서버 즉시 승격(Push)",
        });
      }
    });

    const hasFail = catItems.some(
      (i) =>
        (i.driftStatus === "LOCAL_SHADOW_DRIFT" || i.driftStatus === "SERVER_MISSING") &&
        i.categoryType === "CORE_BUSINESS_DATA"
    );
    const status: "PASS" | "WARN" | "FAIL" = hasFail
      ? "FAIL"
      : discrepancies.length > 0
      ? "WARN"
      : "PASS";

    const primaryItem = catItems[0];
    return {
      tabCategory: cat,
      tabLabel: TAB_CATEGORY_META[cat].label,
      status,
      userAViewSummary: primaryItem ? primaryItem.localSummary : "정상",
      userBViewSummary: primaryItem ? primaryItem.serverSummary : "정상",
      discrepancies,
    };
  });

  const totalChecked = items.length;
  const effectiveComparable = Math.max(1, totalChecked - localIsolatedCount);
  const overallScore = Math.max(
    0,
    Math.min(100, Math.round(((effectiveComparable - mismatchCount) / effectiveComparable) * 100))
  );

  return {
    timestamp: Date.now(),
    overallScore,
    totalChecked,
    identicalCount,
    mismatchCount,
    localIsolatedCount,
    tabResults,
  };
}

/**
 * Applies server-shared governance configs to local storage when loading or syncing from server,
 * respecting each item's 3-stage policy (SERVER_SHARED vs HYBRID_OVERRIDE vs LOCAL_ONLY).
 */
export function applyServerGovernanceToLocal(
  dataGovernance?: DataGovernanceState | null,
  tabDataMap?: Record<string, any>
): void {
  if (!dataGovernance || !dataGovernance.sharedUiConfigs) return;

  const shared = dataGovernance.sharedUiConfigs;
  const localPolicies = loadLocalGovernancePolicies();

  const shouldApply = (itemId: string): boolean => {
    const catItem = DATA_GOVERNANCE_CATALOG.find((c) => c.id === itemId);
    if (!catItem) return false;
    const { policy, syncEnabled } = getEffectivePolicyRule(
      catItem,
      dataGovernance,
      localPolicies
    );
    if (!syncEnabled || policy === "LOCAL_ONLY") return false;
    return true;
  };

  const isForceServer = (itemId: string): boolean => {
    const catItem = DATA_GOVERNANCE_CATALOG.find((c) => c.id === itemId);
    if (!catItem) return false;
    const { policy, syncEnabled } = getEffectivePolicyRule(
      catItem,
      dataGovernance,
      localPolicies
    );
    return syncEnabled && policy === "SERVER_SHARED";
  };

  try {
    // 1. Dashboard widgets
    if (shared.dashboardWidgets && shouldApply("global_dashboard_widgets")) {
      const existing = localStorage.getItem("app_user_dashboard_widgets");
      if (isForceServer("global_dashboard_widgets") || !existing) {
        localStorage.setItem(
          "app_user_dashboard_widgets",
          JSON.stringify(shared.dashboardWidgets)
        );
      }
    }

    // 2. Ship Info Visible Rows
    if (shared.shipInfoVisibleRows && shouldApply("ship_info_visible_rows")) {
      Object.entries(shared.shipInfoVisibleRows).forEach(([tid, rows]) => {
        const key = `ship_info_visible_rows_${tid}`;
        if (isForceServer("ship_info_visible_rows") || !localStorage.getItem(key)) {
          localStorage.setItem(key, JSON.stringify(rows));
        }
      });
    }

    // 3. Sheet Column Widths
    if (shared.gridColWidths && shouldApply("sheet_col_widths")) {
      Object.entries(shared.gridColWidths).forEach(([tid, widths]) => {
        const key = `app_grid_col_widths_${tid}`;
        if (isForceServer("sheet_col_widths") || !localStorage.getItem(key)) {
          localStorage.setItem(key, JSON.stringify(widths));
        }
      });
    }

    // 4. Minimized Columns
    if (shared.minimizedCols && shouldApply("sheet_minimized_cols")) {
      Object.entries(shared.minimizedCols).forEach(([tid, cols]) => {
        const key = `minimizedCols_${tid}`;
        if (isForceServer("sheet_minimized_cols") || !localStorage.getItem(key)) {
          localStorage.setItem(key, JSON.stringify(cols));
        }
      });
    }

    // 5. Single Line View
    if (shared.singleLineView && shouldApply("sheet_single_line_view")) {
      Object.entries(shared.singleLineView).forEach(([tid, val]) => {
        const key = `singleLineView_${tid}`;
        if (isForceServer("sheet_single_line_view") || !localStorage.getItem(key)) {
          localStorage.setItem(key, String(val));
        }
      });
    }

    // 6. Currency Display Mode
    if (shared.currencyDisplayMode && shouldApply("sheet_currency_mode")) {
      if (
        isForceServer("sheet_currency_mode") ||
        !localStorage.getItem("spreadsheet_currency_display_mode")
      ) {
        localStorage.setItem("spreadsheet_currency_display_mode", shared.currencyDisplayMode);
      }
    }

    // 7. Copied Column Templates
    if (shared.copiedColumnTemplates && shouldApply("sheet_col_templates")) {
      if (
        isForceServer("sheet_col_templates") ||
        !localStorage.getItem("spreadsheet_copied_column_templates")
      ) {
        localStorage.setItem(
          "spreadsheet_copied_column_templates",
          JSON.stringify(shared.copiedColumnTemplates)
        );
        window.dispatchEvent(new CustomEvent("spreadsheet-column-templates-updated"));
      }
    }

    // 8. SPC Layout
    if (shared.spcColWidths && shouldApply("spc_col_row_layout")) {
      Object.entries(shared.spcColWidths).forEach(([tid, w]) => {
        const key = `spc_col_widths_v5_${tid}`;
        if (isForceServer("spc_col_row_layout") || !localStorage.getItem(key)) {
          localStorage.setItem(key, JSON.stringify(w));
        }
      });
    }
    if (shared.spcRowHeights && shouldApply("spc_col_row_layout")) {
      Object.entries(shared.spcRowHeights).forEach(([tid, h]) => {
        const key = `spc_row_heights_v1_${tid}`;
        if (isForceServer("spc_col_row_layout") || !localStorage.getItem(key)) {
          localStorage.setItem(key, JSON.stringify(h));
        }
      });
    }

    // 9. Zoom Levels
    if (shared.zoomLevels && shouldApply("global_zoom_levels")) {
      if (
        shared.zoomLevels.sheetZoom &&
        (isForceServer("global_zoom_levels") || !localStorage.getItem("spreadsheet_zoom_level"))
      ) {
        localStorage.setItem("spreadsheet_zoom_level", String(shared.zoomLevels.sheetZoom));
        document.documentElement.style.setProperty(
          "--sheet-zoom",
          String(shared.zoomLevels.sheetZoom)
        );
      }
      if (
        shared.zoomLevels.headerZoom &&
        (isForceServer("global_zoom_levels") || !localStorage.getItem("header_zoom_level"))
      ) {
        localStorage.setItem("header_zoom_level", String(shared.zoomLevels.headerZoom));
        document.documentElement.style.setProperty(
          "--header-zoom",
          String(shared.zoomLevels.headerZoom)
        );
      }
    }

    // 10. Ship Price Comparison Store sync if SERVER_SHARED
    if (
      tabDataMap?.ship_price_comparison?.shipPriceStore &&
      isForceServer("spc_master_store")
    ) {
      localStorage.setItem(
        "ship_price_comparison_store_v1",
        JSON.stringify(tabDataMap.ship_price_comparison.shipPriceStore)
      );
    }

    window.dispatchEvent(new CustomEvent("data-governance-local-synced"));
  } catch (e) {
    console.warn("[DataGovernance] applyServerGovernanceToLocal warning:", e);
  }
}
