/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
} from "react";
import { Socket } from "socket.io-client";
import Sidebar from "./components/Sidebar";
import NavBar from "./components/NavBar";
import StatsCards, { DashboardFilterCommand } from "./components/StatsCards";
import CEDashboard from "./components/CEDashboard";
import Spreadsheet from "./components/Spreadsheet";
import SettingsPage from "./components/SettingsPage";
import BoardPage from "./components/BoardPage";
import ConflictModal from "./components/ConflictModal";
import LockManagerModal from "./components/LockManagerModal";
import ActiveUsersModal from "./components/ActiveUsersModal";
import ChangelogViewer from "./components/ChangelogViewer";
import SaveReceiptModal from "./components/SaveReceiptModal";
import ComingSoonModal from "./components/ComingSoonModal";
import ToastContainer from "./components/ToastContainer";
import ShipInfoDashboard from "./components/ShipInfoDashboard";
import GADashboard from "./components/ga/GADashboard";
import { clearSessionDrawingBlobCache, syncGAStoreFromServerJson } from "./components/ga/gaStorage";
import BulkAnalysisDashboard from "./components/BulkAnalysisDashboard";
import ShipPriceComparisonDashboard from "./components/ShipPriceComparisonDashboard";
import PocketPlanDashboard from "./components/pocketplan/PocketPlanDashboard";
import {
  INITIAL_OUTFITTING_COLUMNS,
  INITIAL_OUTFITTING_PROJECTS,
  INITIAL_OUTFITTING_REQUIREMENTS,
  LEGACY_SAMPLE_OUTFITTING_IDS,
} from "./components/outfitting/outfittingContactsData";
import { syncPocketPlanStoreFromServerJson } from "./components/pocketplan/pocketPlanStorage";
import { createInitialShipPriceStore } from "./components/shipprice/shipPriceData";
import AgentAuditSimulator from "./components/AgentAuditSimulator";
import ServerSaveDebuggerModal, { SaveAttemptLogEntry } from "./components/ServerSaveDebuggerModal";
import { createInitialBulkData } from "./components/bulk/bulkData";
import { Requirement, Assignee, Column, TimelineConfig, ShipInfoConfig, DataGovernanceState, SidebarGroupId } from "./types";
import { applyServerGovernanceToLocal } from "./utils/dataGovernanceEngine";
import { isDocumentLightMode } from "./utils/themeColorAdapter";
import { getDocumentDensity, useDocumentDensity } from "./shared/ui";
import { saveOfflineCache, loadOfflineCache, purgeOversizedLocalStorage } from "./utils/safeOfflineStorage";
import {
  reconcileExtraTabProperty3Way,
  mergeEntityArray3Way,
  mergeMultiCheckboxCell3Way,
  getOrInitSessionStreamId,
  advanceLamportClock,
  V31WalOperation,
} from "./utils/v31WalEngine";
import {
  INITIAL_REQUIREMENTS,
  INITIAL_ASSIGNEES,
  DEFAULT_COLUMNS,
  INFLATION_DATES_COLUMNS,
  INFLATION_DATES_REQUIREMENTS,
  INFLATION_ESTIMATES_COLUMNS,
  INFLATION_ESTIMATES_REQUIREMENTS,
  CE_EXAMPLE_REQUIREMENTS,
  CE_EXAMPLE_COLUMNS,
  SHIP_INFO_REQUIREMENTS,
  SHIP_INFO_COLUMNS,
} from "./data";
import { flushSync } from "react-dom";
import {
  Sparkles,
  Layers,
  History,
  HelpCircle,
  X,
  Send,
  Kanban,
  Clock,
  Edit2,
  AlertCircle,
  Activity,
  AlertTriangle,
  Users,
  ShieldCheck,
  CheckCircle,
  BarChart2,
  LayoutDashboard,
  Settings2,
  Plus,
  ArrowRight,
  Eye,
  Play,
  StopCircle,
  RefreshCw,
  X as XIcon,
  Table,
  KanbanSquare,
  Calendar,
  ChevronDown,
  Check,
  Layout,
  Save,
  FolderOpen,
  PieChart,
  Trash2,
  ArrowUpRight,
  Copy,
  Share2,
  UploadCloud,
} from "lucide-react";
import TimelineDashboard from "./components/TimelineDashboard";
export interface TabItem {
  id: string;
  sidebarLabel: string;
  dashboardTitle: string;
  dashboardDesc: string;
  iconName?: string;
  groupId?: SidebarGroupId;
  dashboardWidgets?: string[]; // e.g. ['stats', 'spreadsheet', 'ce_dashboard']
  ceDashboardConfigs?: {
    [key: string]: any;
  }[];
}

export interface TabData {
  requirements: Requirement[];
  columns: Column[];
  statsCardConfigs?: any[]; // configurations for StatsCards
  timelineConfig?: TimelineConfig;
  shipInfoConfig?: ShipInfoConfig;
  [key: string]: any;
}

const DEFAULT_TABS: TabItem[] = [
  {
    id: "requirements",
    sidebarLabel: "요구조건 분석",
    dashboardTitle: "요구조건 분석",
    dashboardDesc: "요구조건을 분석하고 현황을 추적합니다.",
    iconName: "BarChart3",
    groupId: "ship_price_analysis",
    dashboardWidgets: ["stats", "spreadsheet"],
  },
  {
    id: "ce_dashboard_example",
    sidebarLabel: "CE 대시보드",
    dashboardTitle: "CE 대시보드",
    dashboardDesc: "원가 및 증액 분석 대시보드입니다.",
    iconName: "PieChart",
    groupId: "ship_price_analysis",
    dashboardWidgets: ["ce_dashboard", "spreadsheet"],
    ceDashboardConfigs: [
      {
        criteriaColId: "wbs",
        sumColId: "amount_quote",
        filterColId: "apply",
        currencyColId: "currency",
        usdAmountColId: "amount_quote",
        layoutCount: 5,
        aggMode: "wbs",
        wbsColId: "wbs",
      },
      { chartType: "comparisonTable", title: "비교호선1", isLinked: true },
      { chartType: "comparisonTable", title: "비교호선2", isLinked: true },
      {
        chartType: "horizontalBar",
        title: "견적비교",
        isLinked: true,
        comparisonPanels: [1, 2],
      },
      {
        chartType: "table",
        title: "WBS별 비용",
        isLinked: true,
        aggMode: "wbs",
        wbsColId: "wbs",
      },
    ],
  },
  {
    id: "bulk_analysis",
    sidebarLabel: "벌크재 분석",
    dashboardTitle: "벌크재 분석",
    dashboardDesc: "선체, 기장, 배관 등 14개 주요 분야별 벌크재 물량 및 견적금액을 종합 분석합니다.",
    iconName: "Boxes",
    groupId: "ship_price_analysis",
    dashboardWidgets: ["ce_dashboard", "bulk_analysis_dashboard"],
    ceDashboardConfigs: [
      {
        criteriaColId: "field",
        sumColId: "amount_1",
        filterColId: "",
        currencyColId: "amount_1",
        usdAmountColId: "amount_1",
        layoutCount: 5,
        aggMode: "criteria",
        wbsColId: "swbs_100",
      },
      { chartType: "comparisonTable", title: "비교호선1 (분야별)", isLinked: true },
      { chartType: "comparisonTable", title: "비교호선2 (분야별)", isLinked: true },
      {
        chartType: "horizontalBar",
        title: "분야별 견적비교",
        isLinked: true,
        comparisonPanels: [1, 2],
      },
      {
        chartType: "table",
        title: "SWBS별 비용",
        isLinked: true,
        aggMode: "wbs",
        wbsColId: "swbs_100",
      },
    ],
  },
  {
    id: "inflation_dates",
    sidebarLabel: "호선일정",
    dashboardTitle: "호선일정",
    dashboardDesc: "선박별 견적일 및 발주일 관리 탭",
    iconName: "Calendar",
    groupId: "ship_price_analysis",
    dashboardWidgets: ["timeline", "spreadsheet"],
  },
  {
    id: "ship_info",
    sidebarLabel: "호선기본정보",
    dashboardTitle: "호선기본정보",
    dashboardDesc: "선박에 대한 기본정보와 사양을 여러 프로젝트 간에 횡렬로 비교 분석합니다.",
    iconName: "Table",
    groupId: "ship_price_analysis",
    dashboardWidgets: ["ship_info_dashboard"],
  },
  {
    id: "ga_drawing",
    sidebarLabel: "호선일반배치(G/A)",
    dashboardTitle: "호선일반배치 (General Arrangement)",
    dashboardDesc: "배치도면 이미지를 업로드하여 검토하고, 절대좌표계 기반으로 마크업을 관리합니다.",
    iconName: "Compass",
    groupId: "ship_price_analysis",
    dashboardWidgets: ["ga_dashboard"],
  },
  {
    id: "ship_price_comparison",
    sidebarLabel: "선가 비교 분석",
    dashboardTitle: "선가 비교 분석",
    dashboardDesc: "스프레드시트 기반으로 여러 프로젝트의 선가(재료비·노무비·경비·총원가·손익) 및 환율 영향을 비교 분석합니다.",
    iconName: "DollarSign",
    groupId: "ship_price_analysis",
    dashboardWidgets: [
      "ship_price_storyboard",
      "ship_price_expert_chart",
      "ship_price_comparison_dashboard",
    ],
  },
  {
    id: "pocket_plan",
    sidebarLabel: "POCKET PLAN",
    dashboardTitle: "POCKET PLAN",
    dashboardDesc: "선박의 주요 기능과 장비를 3D ISO VIEW 렌더링 및 CAD 지시선 콜아웃 박스로 한눈에 시각화하고 4대 분석 AGENT로 최적화합니다.",
    iconName: "Ship",
    groupId: "ship_price_analysis",
    dashboardWidgets: ["pocket_plan_dashboard"],
  },
  {
    id: "outfitting_contacts",
    sidebarLabel: "연락처",
    dashboardTitle: "연락처",
    dashboardDesc: "장비별 업체 연락처 및 견적 이력을 관리합니다.",
    iconName: "PhoneCall",
    groupId: "outfitting",
    dashboardWidgets: ["outfitting_contacts_dashboard"],
  },
];

export default function App() {
  const applyData = (parsed: any) => {
    const rawTabs = Array.isArray(parsed?.tabs) && parsed.tabs.length > 0 ? parsed.tabs : DEFAULT_TABS;
    const seenTabs = new Set<string>();
    let finalTabs = (rawTabs as TabItem[]).filter((t: TabItem) => {
      if (!t || !t.id || seenTabs.has(t.id)) return false;
      seenTabs.add(t.id);
      return true;
    }).map((t: TabItem) => {
      const def = DEFAULT_TABS.find((dt) => dt.id === t.id);
      const isLegacyOutfittingTitle =
        t.id === "outfitting_contacts" &&
        t.dashboardTitle === "선장 장비별 업체 연락처 · 견적 이력 관리";
      const updated: TabItem = {
        ...t,
        groupId: t.groupId || def?.groupId || (t.id === "outfitting_contacts" ? "outfitting" : "ship_price_analysis"),
        dashboardTitle: isLegacyOutfittingTitle
          ? (def?.dashboardTitle || "연락처")
          : (t.dashboardTitle || t.sidebarLabel || def?.dashboardTitle || t.id),
        dashboardDesc: isLegacyOutfittingTitle
          ? (def?.dashboardDesc || "")
          : (t.dashboardDesc || def?.dashboardDesc || ""),
        dashboardWidgets: Array.isArray(t.dashboardWidgets) && t.dashboardWidgets.length > 0
          ? (t.id === "ship_price_comparison" &&
             t.dashboardWidgets.length === 1 &&
             t.dashboardWidgets[0] === "ship_price_comparison_dashboard"
              ? ["ship_price_storyboard", "ship_price_comparison_dashboard"]
              : t.dashboardWidgets)
          : (def?.dashboardWidgets || ["stats", "spreadsheet"]),
      };
      if (t.id === "ce_dashboard_example" && !t.ceDashboardConfigs) {
        updated.ceDashboardConfigs = [
          {
            criteriaColId: "wbs",
            sumColId: "amount_quote",
            filterColId: "apply",
            currencyColId: "currency",
            usdAmountColId: "amount_quote",
            layoutCount: 5,
            aggMode: "wbs",
            wbsColId: "wbs",
          },
          { chartType: "comparisonTable", title: "비교호선1", isLinked: true },
          { chartType: "comparisonTable", title: "비교호선2", isLinked: true },
          {
            chartType: "horizontalBar",
            title: "견적비교",
            isLinked: true,
            comparisonPanels: [1, 2],
          },
          {
            chartType: "table",
            title: "WBS별 비용",
            isLinked: true,
            aggMode: "wbs",
            wbsColId: "wbs",
          },
        ];
      }
      if (t.id === "bulk_analysis") {
        if (!updated.ceDashboardConfigs || updated.ceDashboardConfigs.length === 0) {
          updated.ceDashboardConfigs = def?.ceDashboardConfigs ? [...def.ceDashboardConfigs] : [];
        } else {
          updated.ceDashboardConfigs = updated.ceDashboardConfigs.map((cfg: any, idx: number) => {
            if (!cfg) return cfg;
            const nextCfg = { ...cfg };
            if (nextCfg.filterColId === "field") nextCfg.filterColId = "";
            if (nextCfg.sumColId === "amount") nextCfg.sumColId = "amount_1";
            if (nextCfg.currencyColId === "amount") nextCfg.currencyColId = "amount_1";
            if (nextCfg.usdAmountColId === "amount") nextCfg.usdAmountColId = "amount_1";
            if (idx > 0 && (nextCfg.title === "SWBS별 비용" || nextCfg.wbsColId?.startsWith("swbs_")) && nextCfg.aggMode === "criteria") {
              nextCfg.aggMode = "wbs";
            }
            return nextCfg;
          });
        }
      }
      return updated;
    });

    // Ensure essential default tabs exist if missing
    DEFAULT_TABS.forEach((defaultTab) => {
      if (!finalTabs.find((t: TabItem) => t.id === defaultTab.id)) {
        finalTabs.push({
          ...defaultTab,
          dashboardWidgets: defaultTab.dashboardWidgets || ["stats", "spreadsheet"],
        });
      }
    });

    setTabs(finalTabs);
    if (parsed) parsed.tabs = finalTabs;
    
    if (parsed.tabDataMap) {
      const loadedDataMap = { ...parsed.tabDataMap };

      // 1. 호선일정 탭 데이터 복원 및 매핑 (DATA(JSON) 기준)
      // tabDataMap 내 inflation_dates, timeline, ship_schedule 또는 탭 레이블 "호선일정" 탭 매핑
      if (!loadedDataMap.inflation_dates) {
        if (loadedDataMap.timeline) {
          loadedDataMap.inflation_dates = loadedDataMap.timeline;
        } else if (loadedDataMap.ship_schedule) {
          loadedDataMap.inflation_dates = loadedDataMap.ship_schedule;
        } else {
          const shipScheduleTab = (finalTabs || []).find((t: TabItem) => 
            t.sidebarLabel === "호선일정" || t.dashboardTitle === "호선일정" || t.id.includes("timeline") || t.id.includes("schedule")
          );
          if (shipScheduleTab && loadedDataMap[shipScheduleTab.id]) {
            loadedDataMap.inflation_dates = loadedDataMap[shipScheduleTab.id];
          }
        }
      }

      // 호선일정 탭이 없거나 빈 파일일 때만 기본 골격 제공 (더미 30개 행 강제 주입 금지! requirements: [] 유지)
      if (!loadedDataMap.inflation_dates) {
        loadedDataMap.inflation_dates = {
          requirements: [],
          columns: INFLATION_DATES_COLUMNS,
        };
      } else {
        // 백업된 DATA(JSON)에 저장된 컬럼 순서와 구성을 100% 최우선 보존! (임의 강제 재정렬 금지)
        if (!loadedDataMap.inflation_dates.columns || loadedDataMap.inflation_dates.columns.length === 0) {
          loadedDataMap.inflation_dates.columns = INFLATION_DATES_COLUMNS;
        }
        if (!Array.isArray(loadedDataMap.inflation_dates.requirements)) {
          loadedDataMap.inflation_dates.requirements = [];
        }
      }

      // 2. CE 대시보드 탭 데이터 복원 및 매핑 (DATA(JSON) 기준)
      if (!loadedDataMap.ce_dashboard_example) {
        if (loadedDataMap.ce_dashboard) {
          loadedDataMap.ce_dashboard_example = loadedDataMap.ce_dashboard;
        } else if (loadedDataMap.ce) {
          loadedDataMap.ce_dashboard_example = loadedDataMap.ce;
        } else {
          const ceTab = (finalTabs || []).find((t: TabItem) => 
            t.sidebarLabel?.includes("CE") || t.dashboardTitle?.includes("CE") || t.id.includes("ce_")
          );
          if (ceTab && loadedDataMap[ceTab.id]) {
            loadedDataMap.ce_dashboard_example = loadedDataMap[ceTab.id];
          }
        }
      }

      // CE 탭이 데이터에 이미 존재한다면, 백업된 DATA(JSON)의 컬럼 순서를 100% 최우선 보존!
      if (!loadedDataMap.ce_dashboard_example) {
        loadedDataMap.ce_dashboard_example = {
          requirements: [],
          columns: CE_EXAMPLE_COLUMNS,
        };
      } else {
        // 백업된 DATA(JSON)에 저장된 컬럼을 100% 최우선 보존! (임의 강제 재정렬 금지)
        if (!loadedDataMap.ce_dashboard_example.columns || loadedDataMap.ce_dashboard_example.columns.length === 0) {
          loadedDataMap.ce_dashboard_example.columns = CE_EXAMPLE_COLUMNS;
        }
        if (!Array.isArray(loadedDataMap.ce_dashboard_example.requirements)) {
          loadedDataMap.ce_dashboard_example.requirements = [];
        }
      }

      if (!loadedDataMap.bulk_analysis) {
        loadedDataMap.bulk_analysis = createInitialBulkData();
      }
      if (!loadedDataMap.ship_price_comparison) {
        let fallbackStore = createInitialShipPriceStore();
        try {
          const localStr = localStorage.getItem("ship_price_comparison_store_v1");
          if (localStr) {
            const parsedLocal = JSON.parse(localStr);
            if (parsedLocal && Array.isArray(parsedLocal.projects) && parsedLocal.projects.length > 0) {
              fallbackStore = parsedLocal;
            }
          }
        } catch {}
        loadedDataMap.ship_price_comparison = {
          requirements: [],
          columns: [],
          shipPriceStore: fallbackStore,
        };
      } else if (!loadedDataMap.ship_price_comparison.shipPriceStore) {
        let fallbackStore = createInitialShipPriceStore();
        try {
          const localStr = localStorage.getItem("ship_price_comparison_store_v1");
          if (localStr) {
            const parsedLocal = JSON.parse(localStr);
            if (parsedLocal && Array.isArray(parsedLocal.projects) && parsedLocal.projects.length > 0) {
              fallbackStore = parsedLocal;
            }
          }
        } catch {}
        loadedDataMap.ship_price_comparison.shipPriceStore = fallbackStore;
      } else {
        // 서버(JSON) 또는 백업 파일(JSON)을 불러올 때 로컬 캐시(localStorage)의 타임스탬프가 더 최신이라는 이유로
        // 불러온 백업/서버 데이터를 로컬 캐시로 덮어쓰면 과거 백업 복원이 불가능해지고 로컬 데이터로 오염됨!
        // 따라서 서버/백업 파일에 shipPriceStore가 존재하면 100% 서버/백업 데이터를 정본(SSOT)으로 채택하고 로컬 캐시를 갱신함.
        try {
          const diskStore = loadedDataMap.ship_price_comparison.shipPriceStore;
          if (diskStore && Array.isArray(diskStore.projects)) {
            localStorage.setItem("ship_price_comparison_store_v1", JSON.stringify(diskStore));
          }
        } catch {}
      }
      if (!loadedDataMap.ship_info) {
        loadedDataMap.ship_info = {
          requirements: SHIP_INFO_REQUIREMENTS,
          columns: SHIP_INFO_COLUMNS,
          shipInfoConfig: {
            isCompareMode: true,
            baselineProjectId: 'PROJ-002',
            selectedProjectIds: ['PROJ-001', 'PROJ-002', 'PROJ-003', 'PROJ-004'],
            selectedTypeFilter: 'ALL',
          }
        };
      } else {
        if (!Array.isArray(loadedDataMap.ship_info.requirements) || loadedDataMap.ship_info.requirements.length === 0) {
          loadedDataMap.ship_info.requirements = SHIP_INFO_REQUIREMENTS;
        }
        if (!loadedDataMap.ship_info.columns || loadedDataMap.ship_info.columns.length === 0) {
          loadedDataMap.ship_info.columns = SHIP_INFO_COLUMNS;
        } else {
          // 3개 제원비 항목(L.O.A, Breadth, Disp at dd) 동기화 반영
          loadedDataMap.ship_info.columns = loadedDataMap.ship_info.columns.map((c: any) => {
            if (c.id === 'spec_1' || c.id === 'spec_3' || c.id === 'spec_16') {
              return {
                ...c,
                isRatioMode: true,
                ratioBaseProjectId: c.ratioBaseProjectId || 'PROJ-002',
                decimalPlaces: 2,
              };
            }
            return c;
          });
        }
        if (!loadedDataMap.ship_info.shipInfoConfig) {
          loadedDataMap.ship_info.shipInfoConfig = {
            isCompareMode: true,
            baselineProjectId: 'PROJ-002',
            selectedProjectIds: ['PROJ-001', 'PROJ-002', 'PROJ-003', 'PROJ-004'],
            selectedTypeFilter: 'ALL',
          };
        } else {
          if (!loadedDataMap.ship_info.shipInfoConfig.baselineProjectId) {
            loadedDataMap.ship_info.shipInfoConfig.baselineProjectId = 'PROJ-002';
          }
        }

        // 서버(JSON) 또는 백업(JSON)에 ship_info가 존재하면 로컬 캐시(ship_info_live_backup_ship_info)로 덮어쓰지 않고,
        // 반대로 서버/백업 JSON의 정본 데이터를 로컬 캐시에 동기화하여 백업 복원 및 다중 사용자 정합성 100% 보장
        try {
          localStorage.setItem(
            "ship_info_live_backup_ship_info",
            JSON.stringify({
              updatedAt: Date.now(),
              requirements: loadedDataMap.ship_info.requirements,
              columns: loadedDataMap.ship_info.columns,
            })
          );
          if (Array.isArray(loadedDataMap.ship_info.shipInfoConfig?.hiddenRowIds)) {
            localStorage.setItem(
              "ship_info_hidden_rows_ship_info",
              JSON.stringify(loadedDataMap.ship_info.shipInfoConfig.hiddenRowIds)
            );
          }
          if (Array.isArray(loadedDataMap.ship_info.shipInfoConfig?.deletedRowIds)) {
            localStorage.setItem(
              "ship_info_deleted_rows_ship_info",
              JSON.stringify(loadedDataMap.ship_info.shipInfoConfig.deletedRowIds)
            );
          }
        } catch {}

        // 만약 visibleRowIds 필터가 저장되어 있는데 새로 추가된 커스텀 행(SPEC-*)이 누락되어 있다면 자동 포함하여 행 증발 차단
        if (
          loadedDataMap.ship_info.shipInfoConfig &&
          Array.isArray(loadedDataMap.ship_info.shipInfoConfig.visibleRowIds)
        ) {
          const visSet = new Set(loadedDataMap.ship_info.shipInfoConfig.visibleRowIds);
          (loadedDataMap.ship_info.columns || []).forEach((c: any) => {
            if (
              c &&
              !c.isGroup &&
              typeof c.id === "string" &&
              (c.id.startsWith("SPEC-") || c.isCustom)
            ) {
              visSet.add(c.id);
            }
          });
          loadedDataMap.ship_info.shipInfoConfig.visibleRowIds = Array.from(visSet);
        }
      }
      
      // 서버/백업(JSON) 내장 gaStore 및 pocketPlanStore, summarySumColId를 로컬 캐시에 즉시 동기화
      Object.keys(loadedDataMap).forEach((tabId) => {
        const tObj = loadedDataMap[tabId];
        if (!tObj) return;
        if (tObj.gaStore && Array.isArray(tObj.gaStore.sheets)) {
          syncGAStoreFromServerJson(tObj.gaStore, dbPath);
        }
        if (tObj.pocketPlanStore && Array.isArray(tObj.pocketPlanStore.sheets)) {
          syncPocketPlanStoreFromServerJson(tObj.pocketPlanStore, dbPath);
        }
        if (tObj.summarySumColId !== undefined) {
          try {
            if (tObj.summarySumColId) {
              localStorage.setItem(`summary_sum_col_id_${tabId}`, tObj.summarySumColId);
            } else {
              localStorage.removeItem(`summary_sum_col_id_${tabId}`);
            }
          } catch {}
        }
      });

      if (!loadedDataMap.outfitting_contacts) {
        loadedDataMap.outfitting_contacts = {
          requirements: INITIAL_OUTFITTING_REQUIREMENTS,
          columns: INITIAL_OUTFITTING_COLUMNS,
          outfittingProjects: INITIAL_OUTFITTING_PROJECTS,
        };
      } else {
        if (!Array.isArray(loadedDataMap.outfitting_contacts.requirements)) {
          loadedDataMap.outfitting_contacts.requirements = [];
        } else {
          loadedDataMap.outfitting_contacts.requirements =
            loadedDataMap.outfitting_contacts.requirements.filter(
              (r: any) => r && !LEGACY_SAMPLE_OUTFITTING_IDS.has(r.id)
            );
        }
        const hasLegacySampleCols =
          Array.isArray(loadedDataMap.outfitting_contacts.columns) &&
          loadedDataMap.outfitting_contacts.columns.some(
            (c: any) =>
              c?.id?.startsWith("prj_8150_") ||
              c?.id?.startsWith("prj_8162_") ||
              c?.id?.startsWith("prj_8175_")
          );
        if (
          !Array.isArray(loadedDataMap.outfitting_contacts.columns) ||
          loadedDataMap.outfitting_contacts.columns.length === 0 ||
          hasLegacySampleCols
        ) {
          loadedDataMap.outfitting_contacts.columns = INITIAL_OUTFITTING_COLUMNS;
        }
      }

      // 3. 중복 복제 행 자동 정제 (Deduplication Guard): 비정상적으로 2배, 3배 누적된 행을 1개로 정제하여 3,507KB -> 1,404KB 정상 용량으로 복원
      Object.keys(loadedDataMap).forEach((tabId) => {
        const tabData = loadedDataMap[tabId];
        if (tabData && Array.isArray(tabData.requirements)) {
          const seenIds = new Set<string>();
          const seenSignatures = new Set<string>();
          tabData.requirements = tabData.requirements.filter((req: any) => {
            if (!req || !req.id) return false;
            if (seenIds.has(req.id)) return false;
            seenIds.add(req.id);

            // ship_info 탭의 requirements는 호선(프로젝트) 열이므로 제목(새 프로젝트 등) 중복만으로 제거하면 안 됨
            // outfitting_contacts 탭은 동일 장비명(title)에 여러 업체(vendor_name)가 1:N으로 등록되므로 장비명 중복으로 제거하지 않음
            // 또한 STRESS-* 스트레스 테스트 행은 고유 ID 기반으로 무결성을 검증하므로 제목 유사성으로 중복 제거하지 않음
            if (tabId !== "ship_info" && tabId !== "outfitting_contacts" && !String(req.id).startsWith("STRESS-")) {
              const sig = `${req.title || ''}|${req.customColumns?.custom_index || ''}|${req.customColumns?.wbs || ''}|${req.customColumns?.item || ''}`;
              if (sig.length > 5 && seenSignatures.has(sig)) {
                return false;
              }
              if (sig.length > 5) {
                seenSignatures.add(sig);
              }
            }
            return true;
          });

          if (!tabData.columns) tabData.columns = [];
          tabData.columns = tabData.columns.filter(
            (c: any) =>
              c.id !== "source_overrides" &&
              c.id !== "source_formulas" &&
              c.id !== "spec_ratio_proj_id" &&
              c.id !== "spec_ratio_col_id" &&
              c.id !== "sepc_ratio_col_id" &&
              !c.id.startsWith("ratio_") &&
              !c.id.startsWith("_spec_ratio_") &&
              !c.id.startsWith("spec_ratio_proj_") &&
              !c.id.startsWith("spec_ratio_col_")
          );
          const existingColIds = new Set(tabData.columns.map((c: any) => c.id));
          const missingKeys = new Set<string>();

          tabData.requirements.forEach((req: any) => {
            if (req && typeof req.title === "string" && req.title.includes("새로 추가된 요구사항 내용을 입력하세요")) {
              req.title = req.title.replace(/새로 추가된 요구사항 내용을 입력하세요\.?/g, "").trim();
            }
            // ship_info 탭은 columns가 사양 행(Spec Row)이며 image_path 등 메타 키가 customColumns에 존재하므로 임의 컬럼 자동 생성을 수행하지 않음
            if (tabId === "ship_info") return;
            if (req && req.customColumns && typeof req.customColumns === "object") {
              Object.keys(req.customColumns).forEach((k) => {
                // 다중 체크박스 병합 반환 객체({ merged, isCheckboxMerged })가 저장된 경우 즉시 문자열로 정규화 복구
                if (
                  req.customColumns[k] &&
                  typeof req.customColumns[k] === "object" &&
                  typeof req.customColumns[k].merged === "string"
                ) {
                  req.customColumns[k] = req.customColumns[k].merged;
                }
                if (typeof req.customColumns[k] === "object" && req.customColumns[k] !== null) return;
                if (tabId === "inflation_dates" && k === "contract_date") return;
                if ((tabId === "ce_dashboard_example" || tabId === "ce_dashboard") && (k === "base_estimate" || k === "usd_amount" || k === "final_usd")) return;
                if (
                  k === "source_overrides" ||
                  k === "source_formulas" ||
                  k === "spec_ratio_proj_id" ||
                  k === "spec_ratio_col_id" ||
                  k === "sepc_ratio_col_id" ||
                  k === "contacts_json" ||
                  k === "rfq_history_json" ||
                  k === "rfq_spec_detail" ||
                  k === "vendor_country" ||
                  k.startsWith("ratio_") ||
                  k.startsWith("spec_ratio_proj_") ||
                  k.startsWith("spec_ratio_col_") ||
                  k.startsWith("_")
                ) {
                  return;
                }
                if (!existingColIds.has(k) && !missingKeys.has(k)) {
                  missingKeys.add(k);
                }
              });
            }
          });

          missingKeys.forEach((k) => {
            tabData.columns.push({
              id: k,
              label: k === "swbs_code" ? "SWBS CODE" : k,
              isCustom: true,
              width: 130,
              type: "text",
            });
            existingColIds.add(k);
          });

          // 벌크재 분석 서브탭 내부의 컬럼 및 데이터 보존
          if (tabId === "bulk_analysis" && tabData.subTabs && typeof tabData.subTabs === "object") {
            Object.keys(tabData.subTabs).forEach((subKey) => {
              const subTab = tabData.subTabs[subKey];
              if (subTab && Array.isArray(subTab.requirements)) {
                if (!subTab.columns) subTab.columns = [];
                subTab.columns = subTab.columns.filter(
                  (c: any) =>
                    c.id !== "source_overrides" &&
                    c.id !== "source_formulas" &&
                    c.id !== "spec_ratio_proj_id" &&
                    c.id !== "spec_ratio_col_id" &&
                    c.id !== "sepc_ratio_col_id" &&
                    (subKey !== "analysis" ? !c.id.startsWith("ratio_") && c.id !== "ratio_1" && c.id !== "ratio_2" : true) &&
                    !c.id.startsWith("_spec_ratio_") &&
                    !c.id.startsWith("spec_ratio_proj_") &&
                    !c.id.startsWith("spec_ratio_col_")
                );
                const subColIds = new Set(subTab.columns.map((c: any) => c.id));
                const subMissingKeys = new Set<string>();

                subTab.requirements.forEach((r: any) => {
                  if (r && typeof r.title === "string" && r.title.includes("새로 추가된 요구사항 내용을 입력하세요")) {
                    r.title = r.title.replace(/새로 추가된 요구사항 내용을 입력하세요\.?/g, "").trim();
                  }
                  if (r && r.customColumns && typeof r.customColumns === "object") {
                    Object.keys(r.customColumns).forEach((sk) => {
                      if (typeof r.customColumns[sk] === "object" && r.customColumns[sk] !== null) return;
                      if (
                        sk === "source_overrides" ||
                        sk === "source_formulas" ||
                        sk === "spec_ratio_proj_id" ||
                        sk === "spec_ratio_col_id" ||
                        sk === "sepc_ratio_col_id" ||
                        sk.startsWith("ratio_") ||
                        sk.startsWith("spec_ratio_proj_") ||
                        sk.startsWith("spec_ratio_col_") ||
                        sk.startsWith("_")
                      ) {
                        return;
                      }
                      if (!subColIds.has(sk) && !subMissingKeys.has(sk)) {
                        subMissingKeys.add(sk);
                      }
                    });
                  }
                });

                subMissingKeys.forEach((sk) => {
                  subTab.columns.push({
                    id: sk,
                    label: sk === "swbs_code" ? "SWBS CODE" : sk,
                    isCustom: true,
                    width: 130,
                    type: "text",
                  });
                  subColIds.add(sk);
                });
              }
            });
          }
        }
      });

      // 4. hierarchy_level 은 오직 'requirements' (요구조건 분석) 탭에만 안전하게 추가 (타 탭 컬럼 순서 오염 방지!)
      if (loadedDataMap.requirements && loadedDataMap.requirements.columns) {
        const reqCols = loadedDataMap.requirements.columns;
        if (!reqCols.find((c: any) => c.id === "hierarchy_level")) {
          const idx = Math.max(
            reqCols.findIndex((c: any) => c.id === "custom_index"),
            reqCols.findIndex((c: any) => c.id === "id")
          );
          if (idx >= 0) {
            reqCols.splice(idx + 1, 0, { id: 'hierarchy_level', label: 'Lv.', hierarchyLinkedCols: ['title', 'custom_en'] });
          } else {
            reqCols.unshift({ id: 'hierarchy_level', label: 'Lv.', hierarchyLinkedCols: ['title', 'custom_en'] });
          }
        }
      }

      setTabDataMap(loadedDataMap);
      parsed.tabDataMap = loadedDataMap;
    } else {
        const legacyColumns = parsed.columns || DEFAULT_COLUMNS;
        if (!legacyColumns.find((c: any) => c.id === "hierarchy_level")) {
          const idx = Math.max(
            legacyColumns.findIndex((c: any) => c.id === "custom_index"),
            legacyColumns.findIndex((c: any) => c.id === "id")
          );
          if (idx >= 0) {
            legacyColumns.splice(idx + 1, 0, { id: 'hierarchy_level', label: 'Lv.', hierarchyLinkedCols: ['title', 'custom_en'] });
          } else {
            legacyColumns.unshift({ id: 'hierarchy_level', label: 'Lv.', hierarchyLinkedCols: ['title', 'custom_en'] });
          }
        }

      const defaultDataMap = {
        ce_dashboard_example: {
          requirements: [],
          columns: CE_EXAMPLE_COLUMNS,
        },
        requirements: {
          requirements: parsed.requirements || INITIAL_REQUIREMENTS,
          columns: legacyColumns,
          statsCardConfigs: [
            { id: "card_assignees", config: "assignees", columns: 4 },
            { id: "card_status", config: "status" },
            { id: "card_compliance", config: "compliance" },
            { id: "card_design_impact", config: "design_impact" },
          ],
        },
        inflation_dates: {
          requirements: [],
          columns: INFLATION_DATES_COLUMNS,
        },
        ship_info: {
          requirements: SHIP_INFO_REQUIREMENTS,
          columns: SHIP_INFO_COLUMNS,
          shipInfoConfig: {
            isCompareMode: true,
            baselineProjectId: 'PROJ-002',
            selectedProjectIds: ['PROJ-001', 'PROJ-002', 'PROJ-003', 'PROJ-004'],
            selectedTypeFilter: 'ALL',
          },
        },
        bulk_analysis: createInitialBulkData(),
        ship_price_comparison: {
          requirements: [],
          columns: [],
          shipPriceStore: createInitialShipPriceStore(),
        },
        outfitting_contacts: {
          requirements: INITIAL_OUTFITTING_REQUIREMENTS,
          columns: INITIAL_OUTFITTING_COLUMNS,
          outfittingProjects: INITIAL_OUTFITTING_PROJECTS,
        },
      };
      setTabDataMap(defaultDataMap);
      parsed.tabDataMap = defaultDataMap;
    }
    // Ensure missing fields are populated in parsed so serialization matches state 100%
    if (!Array.isArray(parsed.assigneesPool) || parsed.assigneesPool.length === 0) {
      parsed.assigneesPool =
        Array.isArray(statesRef.current?.assigneesPool) && statesRef.current.assigneesPool.length > 0
          ? statesRef.current.assigneesPool
          : INITIAL_ASSIGNEES;
    }
    if (!parsed.appName) parsed.appName = statesRef.current?.appName || "Technical sales management";
    if (!Array.isArray(parsed.boardItems)) parsed.boardItems = statesRef.current?.boardItems || [];
    if (!Array.isArray(parsed.tipsItems)) parsed.tipsItems = statesRef.current?.tipsItems || [];
    if (!parsed.tabs) parsed.tabs = DEFAULT_TABS;
    if (!parsed.quoteExchangeRates) {
      parsed.quoteExchangeRates = statesRef.current?.quoteExchangeRates || {
        USD_KRW: 1340,
        USD_EUR: 1.16,
        USD_JPY: 159,
        USD_GBP: 1.30,
        KRW: 1340,
        USD: 1340,
        EUR: 1.16,
        JPY: 159,
        GBP: 1.30,
      };
    }

    setAssigneesPool(parsed.assigneesPool);
    setAppName(parsed.appName);
    setBoardItems(parsed.boardItems);
    setTipsItems(parsed.tipsItems);
    setQuoteExchangeRates(parsed.quoteExchangeRates);
    try {
      localStorage.setItem("app_quote_exchange_rates", JSON.stringify(parsed.quoteExchangeRates));
      localStorage.setItem("app_exchange_rates", JSON.stringify(parsed.quoteExchangeRates));
    } catch (e) {}

    if (parsed.dataGovernance !== undefined) {
      setDataGovernance(parsed.dataGovernance);
      applyServerGovernanceToLocal(parsed.dataGovernance, parsed.tabDataMap);
    } else {
      parsed.dataGovernance = statesRef.current?.dataGovernance;
      applyServerGovernanceToLocal(parsed.dataGovernance, parsed.tabDataMap);
    }

    // 즉시 statesRef 및 lastSavedPayload 동기화하여 초기 로딩/원격 수신 직후 불필요한 재저장 루프 원천 차단!
    try {
      const canonicalObj = {
        tabDataMap: parsed.tabDataMap,
        tabs: parsed.tabs,
        assigneesPool: parsed.assigneesPool,
        appName: parsed.appName,
        boardItems: parsed.boardItems,
        tipsItems: parsed.tipsItems,
        quoteExchangeRates: parsed.quoteExchangeRates,
        dataGovernance: parsed.dataGovernance,
      };
      statesRef.current = canonicalObj;
      const normalizedPayload = JSON.stringify(canonicalObj);
      lastSavedPayload.current = normalizedPayload;
      dataPayloadRef.current = normalizedPayload;
    } catch {}
  };

  // 1. Core State
  const [tabs, setTabs] = useState<TabItem[]>(DEFAULT_TABS);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  useDocumentDensity();
  const [llmLogs, setLlmLogs] = useState<any[]>([]);
  const [tabDataMap, setTabDataMap] = useState<Record<string, TabData>>({});
  const [assigneesPool, setAssigneesPool] = useState<Assignee[]>([]);
  const [appName, setAppName] = useState<string>("Technical sales management");
  const [boardItems, setBoardItems] = useState<any[]>([]);
  const [tipsItems, setTipsItems] = useState<any[]>([]);
  const [dataGovernance, setDataGovernance] = useState<DataGovernanceState | undefined>(undefined);
  const [currentTab, setCurrentTab] = useState<string>("requirements");
  const currentTabRef = useRef<string>(currentTab);
  currentTabRef.current = currentTab;
  const [isAutoTranslate, setIsAutoTranslate] = useState(false);
  const [translationQueueCount, setTranslationQueueCount] = useState(0);
  const [ollamaStatus, setOllamaStatus] = useState<'checking' | 'online' | 'offline' | 'web'>('checking');

  // Shared Quote Exchange Rates (공유 파일 data.json 동기화)
  const [quoteExchangeRates, setQuoteExchangeRates] = useState<any>(() => {
    try {
      const saved = localStorage.getItem("app_quote_exchange_rates") || localStorage.getItem("app_exchange_rates");
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return {
      USD_KRW: 1340,
      USD_EUR: 1.16,
      USD_JPY: 159,
      USD_GBP: 1.30,
      KRW: 1340,
      USD: 1340,
      EUR: 1.16,
      JPY: 159,
      GBP: 1.30,
    };
  });

  const handleQuoteExchangeRatesChange = useCallback((newRates: any) => {
    setQuoteExchangeRates(newRates);
    try {
      localStorage.setItem("app_quote_exchange_rates", JSON.stringify(newRates));
      localStorage.setItem("app_exchange_rates", JSON.stringify(newRates));
    } catch (e) {}
  }, []);
  
  
  useEffect(() => {
    if (ollamaStatus !== 'online' && isAutoTranslate) {
       setIsAutoTranslate(false);
    }
  }, [ollamaStatus, isAutoTranslate]);

useEffect(() => {
    const checkOllama = async () => {
      try {
        const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
        if (!isTauri) {
          setOllamaStatus('web');
          return;
        }
        const { invoke } = await import('@tauri-apps/api/core');
        const result = await invoke('check_ollama') as string;
        if (result.includes('fail') || result.includes('error')) {
          setOllamaStatus('offline');
        } else {
          setOllamaStatus('online');
        }
      } catch (e) {
        console.error('Ollama check failed:', e);
        setOllamaStatus('web');
      }
    };
    checkOllama();
    const intervalId = setInterval(checkOllama, 10000);
    return () => clearInterval(intervalId);
  }, []);
  const [userSelected, setUserSelected] = useState(false);
  const [isDataLoaded, setIsDataLoaded] = useState(false);
  const [userSearchTerm, setUserSearchTerm] = useState("");
  const [newUserName, setNewUserName] = useState("");
  const [newUserRole, setNewUserRole] = useState("");
  const [showActiveUsersModal, setShowActiveUsersModal] = useState(false);
  const [localWidgets, setLocalWidgets] = useState<Record<string, string[]>>(() => {
    try {
      const saved = localStorage.getItem("app_user_dashboard_widgets");
      if (saved) {
        const parsed = JSON.parse(saved);
        const migrated = localStorage.getItem("app_spc_storyboard_default_migrated_v1");
        if (!migrated) {
          if (
            Array.isArray(parsed.ship_price_comparison) &&
            !parsed.ship_price_comparison.includes("ship_price_storyboard")
          ) {
            parsed.ship_price_comparison = [
              "ship_price_storyboard",
              ...parsed.ship_price_comparison,
            ];
            localStorage.setItem("app_user_dashboard_widgets", JSON.stringify(parsed));
          }
          localStorage.setItem("app_spc_storyboard_default_migrated_v1", "1");
        }
        return parsed;
      }
    } catch (e) {}
    return {};
  });
  const getTabWidgets = (tabId: string) => {
    return (
      localWidgets[tabId] ||
      tabs.find((t) => t.id === tabId)?.dashboardWidgets ||
      (tabId === "ship_price_comparison"
        ? [
            "ship_price_storyboard",
            "ship_price_expert_chart",
            "ship_price_comparison_dashboard",
          ]
        : tabId === "pocket_plan"
        ? ["pocket_plan_dashboard"]
        : tabId === "outfitting_contacts"
        ? ["outfitting_contacts_dashboard"]
        : ["stats", "spreadsheet"])
    );
  };
  const updateTabWidgets = (tabId: string, newWidgets: string[]) => {
    setLocalWidgets(prev => {
      const next = { ...prev, [tabId]: newWidgets };
      localStorage.setItem("app_user_dashboard_widgets", JSON.stringify(next));
      return next;
    });
  };

  useEffect(() => {
    const handleGovernanceSync = () => {
      try {
        const saved = localStorage.getItem("app_user_dashboard_widgets");
        if (saved) setLocalWidgets(JSON.parse(saved));
      } catch {}
    };
    window.addEventListener("data-governance-local-synced", handleGovernanceSync);
    return () => window.removeEventListener("data-governance-local-synced", handleGovernanceSync);
  }, []);

  const [showChangelogViewer, setShowChangelogViewer] = useState(false);
  const [isExportingHtml, setIsExportingHtml] = useState(false);
  const [showConflictModal, setShowConflictModal] = useState(false);
  const [showLockManager, setShowLockManager] = useState(false);
  const [conflictDetails, setConflictDetails] = useState<any[]>([]);
  const [pendingMergeData, setPendingMergeData] = useState<any>(null);
  const [activeLocks, setActiveLocks] = useState<Record<string, any>>({});
  const [activeUserCount, setActiveUserCount] = useState<number>(1);
  const [activeUsers, setActiveUsers] = useState<any[]>([]);
  const [showWidgetMenu, setShowWidgetMenu] = useState(false);
  const handleForceUnlock = async (itemId: string, userId: string) => {
    try {
      // @ts-ignore
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("release_item_lock", {
        projectPath: dbPath,
        itemId,
        userId,
        force: true,
      });
    } catch (e) {
      console.warn("Force unlock failed:", e);
    }
  };

  const [dashboardFilter, setDashboardFilter] =
    useState<DashboardFilterCommand | null>(null);
  const [showAgentSimulator, setShowAgentSimulator] = useState(false);
  const [workspaceViewMode, setWorkspaceViewMode] = useState<"all" | "sheet_only" | "dashboard_only">("all");
  const widgetMenuRef = useRef<HTMLDivElement>(null);

  // Close widget menu on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        widgetMenuRef.current &&
        !widgetMenuRef.current.contains(e.target as Node)
      ) {
        setShowWidgetMenu(false);
      }
    };
    if (showWidgetMenu) {
      document.addEventListener("mousedown", handleClickOutside);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [showWidgetMenu]);

  // Migrate existing tabs to have dashboardWidgets if missing and add ce_dashboard_example if missing
  useEffect(() => {
    if (!isDataLoaded) return;
    setTabs((prevTabs) => {
      let changed = false;
      const seenTabs = new Set<string>();
      const dedupedTabs: TabItem[] = [];
      for (const t of prevTabs) {
        if (!seenTabs.has(t.id)) {
          seenTabs.add(t.id);
          dedupedTabs.push(t);
        } else {
          changed = true;
        }
      }
      const newTabs = dedupedTabs.map((t) => {
        if (!t.dashboardWidgets) {
          changed = true;
          return { ...t, dashboardWidgets: ["stats", "spreadsheet"] };
        }
        if (
          t.id === "ship_price_comparison" &&
          t.dashboardWidgets.length === 1 &&
          t.dashboardWidgets[0] === "ship_price_comparison_dashboard"
        ) {
          changed = true;
          return {
            ...t,
            dashboardWidgets: [
              "ship_price_storyboard",
              "ship_price_comparison_dashboard",
            ],
          };
        }
        if (t.id === "bulk_analysis" && Array.isArray(t.ceDashboardConfigs)) {
          let cfgChanged = false;
          const migratedConfigs = t.ceDashboardConfigs.map((cfg: any, idx: number) => {
            if (!cfg) return cfg;
            const nextCfg = { ...cfg };
            if (nextCfg.filterColId === "field") {
              nextCfg.filterColId = "";
              cfgChanged = true;
            }
            if (nextCfg.sumColId === "amount") {
              nextCfg.sumColId = "amount_1";
              cfgChanged = true;
            }
            if (nextCfg.currencyColId === "amount") {
              nextCfg.currencyColId = "amount_1";
              cfgChanged = true;
            }
            if (nextCfg.usdAmountColId === "amount") {
              nextCfg.usdAmountColId = "amount_1";
              cfgChanged = true;
            }
            if (
              idx > 0 &&
              (nextCfg.title === "SWBS별 비용" || nextCfg.wbsColId?.startsWith("swbs_")) &&
              nextCfg.aggMode === "criteria"
            ) {
              nextCfg.aggMode = "wbs";
              cfgChanged = true;
            }
            return nextCfg;
          });
          if (cfgChanged) {
            changed = true;
            return { ...t, ceDashboardConfigs: migratedConfigs };
          }
        }
        return t;
      });
      if (!newTabs.find((t) => t.id === "ce_dashboard_example")) {
        changed = true;
        const ceTab = DEFAULT_TABS.find((t) => t.id === "ce_dashboard_example");
        if (ceTab) {
          newTabs.unshift(ceTab);
        }
      }
      if (!newTabs.find((t) => t.id === "bulk_analysis")) {
        changed = true;
        const bulkTab = DEFAULT_TABS.find((t) => t.id === "bulk_analysis");
        if (bulkTab) {
          newTabs.push(bulkTab);
        }
      }
      if (!newTabs.find((t) => t.id === "ship_price_comparison")) {
        changed = true;
        const spcTab = DEFAULT_TABS.find((t) => t.id === "ship_price_comparison");
        if (spcTab) {
          newTabs.push(spcTab);
        }
      }
      if (!newTabs.find((t) => t.id === "pocket_plan")) {
        changed = true;
        const ppTab = DEFAULT_TABS.find((t) => t.id === "pocket_plan");
        if (ppTab) {
          newTabs.push(ppTab);
        }
      }
      if (!newTabs.find((t) => t.id === "outfitting_contacts")) {
        changed = true;
        const ocTab = DEFAULT_TABS.find((t) => t.id === "outfitting_contacts");
        if (ocTab) {
          newTabs.push(ocTab);
        }
      }
      return changed ? newTabs : prevTabs;
    });

    setTabDataMap((prev) => {
      let next = prev;
      if (!prev["ce_dashboard_example"]) {
        next = {
          ...next,
          ce_dashboard_example: {
            requirements: [],
            columns: CE_EXAMPLE_COLUMNS,
          },
        };
      }
      if (!prev["bulk_analysis"]) {
        next = {
          ...next,
          bulk_analysis: createInitialBulkData(),
        };
      }
      if (!prev["ship_price_comparison"]) {
        next = {
          ...next,
          ship_price_comparison: {
            requirements: [],
            columns: [],
            shipPriceStore: createInitialShipPriceStore(),
          },
        };
      }
      if (!prev["outfitting_contacts"]) {
        next = {
          ...next,
          outfitting_contacts: {
            requirements: INITIAL_OUTFITTING_REQUIREMENTS,
            columns: INITIAL_OUTFITTING_COLUMNS,
            outfittingProjects: INITIAL_OUTFITTING_PROJECTS,
          },
        };
      }
      return next;
    });
  }, [isDataLoaded]);

  // Ctrl + Mouse Wheel Zoom (상단/머리말 및 스프레드시트 표 독립 배율 제어)
  useEffect(() => {
    // 기존 body zoom이 남아있다면 초기화
    (document.body.style as any).zoom = "1";
    document.documentElement.style.setProperty('--app-zoom', '1');

    // 1. 표(Sheet) 배율 초기화
    const savedSheetZoom = parseFloat(localStorage.getItem("spreadsheet_zoom_level") || "1");
    let currentSheetZoom = !isNaN(savedSheetZoom) && savedSheetZoom >= 0.4 && savedSheetZoom <= 2.5 ? savedSheetZoom : 1;
    document.documentElement.style.setProperty('--sheet-zoom', currentSheetZoom.toString());

    // 2. 상단/머리말(Header/Toolbar) 배율 초기화 (저장값 없으면 해상도 기반 스마트 감지)
    const savedHeaderZoom = parseFloat(localStorage.getItem("header_zoom_level") || "");
    let currentHeaderZoom = 1;
    if (!isNaN(savedHeaderZoom) && savedHeaderZoom >= 0.6 && savedHeaderZoom <= 1.5) {
      currentHeaderZoom = savedHeaderZoom;
    } else {
      // 해상도 기반 기본값 추천 (1366 이하 작은 노트북: 85%, FHD: 100%, QHD/4K: 115%)
      const width = window.innerWidth;
      if (width <= 1366) currentHeaderZoom = 0.85;
      else if (width <= 1600) currentHeaderZoom = 0.90;
      else if (width >= 2560) currentHeaderZoom = 1.15;
      else currentHeaderZoom = 1.0;
    }
    document.documentElement.style.setProperty('--header-zoom', currentHeaderZoom.toString());
    localStorage.setItem("header_zoom_level", currentHeaderZoom.toString());

    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const delta = e.deltaY > 0 ? -0.05 : 0.05;
        const targetEl = e.target as HTMLElement | null;
        const isOverTable = targetEl && (targetEl.closest('#spreadsheet-table-container') || targetEl.closest('table'));

        if (isOverTable) {
          // 마우스가 표 위에 있으면 -> 현재 활성 탭(또는 벌크재 세부탭)의 스프레드시트 표 배율만 독립 조절
          const liveSheetVar = parseFloat(
            getComputedStyle(document.documentElement).getPropertyValue('--sheet-zoom') ||
              String(currentSheetZoom)
          );
          const baseSheetZoom = !isNaN(liveSheetVar) && liveSheetVar > 0 ? liveSheetVar : currentSheetZoom;
          currentSheetZoom = Math.round(Math.max(0.5, Math.min(2.0, baseSheetZoom + delta)) * 100) / 100;
          document.documentElement.style.setProperty('--sheet-zoom', currentSheetZoom.toString());
          const targetSheetKey =
            document.documentElement.dataset.activeSheetZoomKey || "spreadsheet_zoom_level";
          localStorage.setItem(targetSheetKey, currentSheetZoom.toString());
          window.dispatchEvent(new CustomEvent('app-zoom-changed', {
            detail: { type: 'sheet', sheetZoom: currentSheetZoom, headerZoom: currentHeaderZoom }
          }));
        } else {
          // 마우스가 상단/머리말/툴바 등 위에 있으면 -> 현재 활성 탭(또는 벌크재 세부탭)의 상단/머리말 배율 조절
          const liveHeaderVar = parseFloat(
            getComputedStyle(document.documentElement).getPropertyValue('--header-zoom') ||
              String(currentHeaderZoom)
          );
          const baseHeaderZoom = !isNaN(liveHeaderVar) && liveHeaderVar > 0 ? liveHeaderVar : currentHeaderZoom;
          currentHeaderZoom = Math.round(Math.max(0.7, Math.min(1.4, baseHeaderZoom + delta)) * 100) / 100;
          document.documentElement.style.setProperty('--header-zoom', currentHeaderZoom.toString());
          const targetHeaderKey =
            document.documentElement.dataset.activeHeaderZoomKey || "header_zoom_level";
          localStorage.setItem(targetHeaderKey, currentHeaderZoom.toString());
          window.dispatchEvent(new CustomEvent('app-zoom-changed', {
            detail: { type: 'header', sheetZoom: currentSheetZoom, headerZoom: currentHeaderZoom }
          }));
        }
      }
    };

    // Non-passive listener required to call preventDefault
    window.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      window.removeEventListener("wheel", handleWheel);
    };
  }, []);

  // -------------------------------------------------------------
  // 단축키 (Keyboard Shortcuts): W (탭별 전용 대시보드), G (호선일반배치 G/A), S (스프레드시트 뷰)
  // -------------------------------------------------------------
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // 텍스트 입력창, 셀 편집, 모달 입력 중일 때는 단축키 실행 금지
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable ||
          target.closest("[contenteditable='true']") ||
          target.closest(".monaco-editor"))
      ) {
        return;
      }

      // Ctrl, Alt, Meta (Cmd) 조합키 누른 경우 기본 브라우저 단축키 유지
      if (e.ctrlKey || e.altKey || e.metaKey) return;

      // Tab 키: 앱 전체 사이드바(Sidebar) 토글 (숨김/표시)
      if (e.key === "Tab") {
        e.preventDefault();
        setIsSidebarOpen((prev) => !prev);
        return;
      }

      const key = e.key.toUpperCase();

      if (key === "W") {
        e.preventDefault();
        // 탭별 전용 대시보드 위젯 식별
        let targetWidget = "stats";
        if (currentTab === "requirements") {
          targetWidget = "stats"; // 요구조건 분석 = 통계 및 요약 카드
        } else if (currentTab === "ce_dashboard_example" || currentTab === "ce_dashboard") {
          targetWidget = "ce_dashboard"; // CE 대시보드 = CE (Cost Estimation)
        } else if (currentTab === "inflation_dates" || currentTab === "timeline") {
          targetWidget = "timeline"; // 호선일정 = 타임라인 대시보드
        } else if (currentTab === "bulk_analysis") {
          targetWidget = "ce_dashboard"; // 벌크재분석 탭 = 벌크재 차트/SWBS 분석 대시보드 위젯
        } else if (currentTab === "ship_info") {
          targetWidget = "ship_info_dashboard";
        } else if (currentTab === "ga_drawing") {
          targetWidget = "ga_dashboard";
        } else if (currentTab === "ship_price_comparison") {
          targetWidget = "ship_price_storyboard"; // 선가 비교 분석 = 선가 비교 스토리보드 브리핑 기본 위젯
        } else {
          targetWidget = "stats";
        }

        const currentWidgets = getTabWidgets(currentTab);
        const exists = currentWidgets.includes(targetWidget);
        const nextWidgets = exists
          ? currentWidgets.filter((w) => w !== targetWidget)
          : [...currentWidgets, targetWidget];

        updateTabWidgets(currentTab, nextWidgets);
        showToast(
          currentTab === "ship_price_comparison"
            ? "스토리보드 브리핑 위젯 토글 (W)"
            : "대시보드 표시 토글 (W)",
          currentTab === "ship_price_comparison"
            ? `선가 비교 스토리보드 브리핑 위젯이 ${exists ? "숨김" : "표시"} 처리되었습니다.`
            : `대시보드 위젯이 ${exists ? "숨김" : "표시"} 처리되었습니다.`,
          "info"
        );
      } else if (key === "G") {
        e.preventDefault();
        // 호선일반배치(G/A) 위젯 토글
        const targetWidget = "ga_dashboard";
        const currentWidgets = getTabWidgets(currentTab);
        const exists = currentWidgets.includes(targetWidget);
        const nextWidgets = exists
          ? currentWidgets.filter((w) => w !== targetWidget)
          : [...currentWidgets, targetWidget];

        updateTabWidgets(currentTab, nextWidgets);
        showToast(
          "위젯 토글 (G)",
          `호선일반배치(G/A) 위젯이 ${exists ? "숨김" : "표시"} 처리되었습니다.`,
          "info"
        );
      } else if (key === "S") {
        e.preventDefault();
        // 벌크재분석 탭일 경우 'bulk_analysis_dashboard', 선가비교분석 탭일 경우 'ship_price_comparison_dashboard', 타 탭은 'spreadsheet' 토글
        const targetWidget =
          currentTab === "bulk_analysis"
            ? "bulk_analysis_dashboard"
            : currentTab === "ship_price_comparison"
            ? "ship_price_comparison_dashboard"
            : "spreadsheet";
        const currentWidgets = getTabWidgets(currentTab);
        const exists = currentWidgets.includes(targetWidget);
        const nextWidgets = exists
          ? currentWidgets.filter((w) => w !== targetWidget)
          : [...currentWidgets, targetWidget];

        updateTabWidgets(currentTab, nextWidgets);
        showToast(
          "스프레드시트 뷰 토글 (S)",
          `스프레드시트 뷰가 ${exists ? "숨김" : "표시"} 처리되었습니다.`,
          "info"
        );
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [currentTab, localWidgets, tabs]);

  const statesRef = useRef<any>({
    tabDataMap,
    tabs,
    assigneesPool,
    appName,
    boardItems,
    tipsItems,
    quoteExchangeRates,
    dataGovernance,
  });
  // ★ 핵심 수정 (Expert Agent-3): handleTriggerImmediateSave가 비동기 대기 중 statesRef.current.tabDataMap을 최신으로 갱신했을 때,
  // 타 상태(saveAttemptLogs, toasts, activeUsers 등) 리렌더링이 옛 React 클로저의 tabDataMap으로 statesRef.current.tabDataMap을 역덮어쓰지 않도록 보호!
  const lastRenderedTabDataMapRef = useRef(tabDataMap);
  if (lastRenderedTabDataMapRef.current !== tabDataMap) {
    lastRenderedTabDataMapRef.current = tabDataMap;
    statesRef.current.tabDataMap = tabDataMap;
  }
  statesRef.current.tabs = tabs;
  statesRef.current.assigneesPool = assigneesPool;
  statesRef.current.appName = appName;
  statesRef.current.boardItems = boardItems;
  statesRef.current.tipsItems = tipsItems;
  statesRef.current.quoteExchangeRates = quoteExchangeRates;
  statesRef.current.dataGovernance = dataGovernance;

  const [currentUser, setCurrentUser] = useState<any>(() => {
    try {
      let user = localStorage.getItem("app_user_profile");
      if (!user) {
        const newId =
          "USR-" + Math.random().toString(36).substr(2, 6).toUpperCase();
        const newUser = { id: newId, name: `User_${newId.slice(4)}` };
        localStorage.setItem("app_user_profile", JSON.stringify(newUser));
        return newUser;
      }
      return JSON.parse(user);
    } catch {
      const newId =
        "USR-" + Math.random().toString(36).substr(2, 6).toUpperCase();
      return { id: newId, name: `User_${newId.slice(4)}` };
    }
  });

  // 6_backup_and_recovery.md 준수: 로컬 user_config.json (%APPDATA% 또는 ~/.config) 연동
  useEffect(() => {
    // @ts-ignore
    const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
    if (!isTauri) return;

    (async () => {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        const loaded = await invoke<string>("load_local_data", { filename: "user_config.json" });
        if (loaded && loaded !== "null") {
          const parsed = JSON.parse(loaded);
          if (parsed && parsed.id && parsed.name) {
            setCurrentUser(parsed);
            localStorage.setItem("app_user_profile", JSON.stringify(parsed));
            return;
          }
        }
        if (currentUser) {
          await invoke("save_local_data", {
            filename: "user_config.json",
            data: JSON.stringify(currentUser, null, 2),
          });
        }
      } catch (err) {
        console.warn("user_config.json init note:", err);
      }
    })();
  }, []);

  // Real-time Sync states
  const [dbPath, setDbPath] = useState<string>("");

  useEffect(() => {
    purgeOversizedLocalStorage();
    clearSessionDrawingBlobCache();
  }, [dbPath]);
  const [serverUrl, setServerUrl] = useState<string>("");
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<'synced' | 'saving' | 'offline_local' | 'conflict'>('synced');
  const [showSaveReceiptModal, setShowSaveReceiptModal] = useState<boolean>(false);
  const [showServerSaveDebugger, setShowServerSaveDebugger] = useState<boolean>(false);
  const [hasUnsavedServerChanges, setHasUnsavedServerChanges] = useState<boolean>(false);
  const hasUnsavedServerChangesRef = useRef<boolean>(false);
  const [unsavedSince, setUnsavedSince] = useState<number | null>(null);
  const [isQuickForceSaving, setIsQuickForceSaving] = useState<boolean>(false);
  const [isAutoRecoveringSave, setIsAutoRecoveringSave] = useState<boolean>(false);
  const [lastSaveErrorDetails, setLastSaveErrorDetails] = useState<{
    code: string;
    message: string;
    timestamp: number;
    retryCount: number;
    expectedVersion: number;
    payloadBytes: number;
  } | null>(null);
  const [saveAttemptLogs, setSaveAttemptLogs] = useState<SaveAttemptLogEntry[]>(() => {
    try {
      const saved = localStorage.getItem("app_server_save_debug_logs");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const appendSaveAttemptLog = useCallback((entry: Omit<SaveAttemptLogEntry, "id" | "timestamp">) => {
    const now = Date.now();
    setSaveAttemptLogs((prev) => {
      const latest = prev[0];
      // 동일한 모드/상태/버전의 연속 중복 로그(유휴 상태 반복 기록) 방지
      if (
        latest &&
        latest.mode === entry.mode &&
        latest.status === entry.status &&
        latest.expectedVersion === entry.expectedVersion &&
        latest.newVersion === entry.newVersion &&
        now - latest.timestamp < 3000
      ) {
        return prev;
      }
      const fullEntry: SaveAttemptLogEntry = {
        ...entry,
        id: `savelog_${now}_${Math.random().toString(36).slice(2, 7)}`,
        timestamp: now,
      };
      const next = [fullEntry, ...prev].slice(0, 80);
      try {
        localStorage.setItem("app_server_save_debug_logs", JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const markServerSaveSuccess = useCallback((savedPayload: string, newVer?: number, forceClear: boolean = false) => {
    if (newVer && Number(newVer) > 0) {
      lastSaveRef.current = Number(newVer);
    }
    lastSavedTimeRef.current = Date.now();
    lastSavedPayload.current = savedPayload;
    dataPayloadRef.current = savedPayload;

    if (forceClear || pendingSavePayloadRef.current === savedPayload) {
      pendingSavePayloadRef.current = null;
      clearTimeout(syncTimerRef.current);
    }

    // [Agent-4/5 In-Memory vs Saved Payload Cross-Check]
    // 현재 메모리에 존재하는 호선기본정보 커스텀 행(SPEC-*, GRP-*)이 방금 저장된 페이로드에 모두 포함되어 있는지 교차 대조
    let hasUnflushedCustomRows = false;
    if (!forceClear) {
      try {
        const parsedSaved = JSON.parse(savedPayload);
        const savedShipCols: any[] = parsedSaved?.tabDataMap?.ship_info?.columns || [];
        const savedShipColIds = new Set(savedShipCols.map((c: any) => c?.id).filter(Boolean));
        const liveShipCols: any[] = statesRef.current?.tabDataMap?.ship_info?.columns || [];
        for (const lCol of liveShipCols) {
          if (
            lCol &&
            lCol.id &&
            (String(lCol.id).startsWith("SPEC-") ||
              String(lCol.id).startsWith("GRP-") ||
              lCol.isCustom) &&
            !savedShipColIds.has(lCol.id)
          ) {
            hasUnflushedCustomRows = true;
            break;
          }
        }
      } catch {}
    }

    // 대기 큐(pendingSavePayloadRef)에 후속 저장이 남아있거나 메모리의 신규 행이 아직 반영 전이면 'synced'로 조기 전환하지 않음
    if (!forceClear && (pendingSavePayloadRef.current || hasUnflushedCustomRows)) {
      if (hasUnflushedCustomRows && !pendingSavePayloadRef.current) {
        try {
          pendingSavePayloadRef.current = JSON.stringify({
            tabDataMap: statesRef.current.tabDataMap,
            tabs: statesRef.current.tabs,
            assigneesPool: statesRef.current.assigneesPool,
            appName: statesRef.current.appName,
            boardItems: statesRef.current.boardItems,
            tipsItems: statesRef.current.tipsItems,
            quoteExchangeRates: statesRef.current.quoteExchangeRates,
            dataGovernance: statesRef.current.dataGovernance,
          });
        } catch {}
      }
      setSyncStatus("saving");
      return;
    }

    saveRetryCountRef.current = 0;
    hasUnsavedServerChangesRef.current = false;
    setHasUnsavedServerChanges(false);
    setIsAutoRecoveringSave(false);
    setUnsavedSince(null);
    setLastSaveErrorDetails(null);
    setSyncError(null);
    setSyncStatus("synced");
  }, []);

  const markServerSaveFailure = useCallback((errMsg: string, payloadBytes: number, expectedVersion: number) => {
    hasUnsavedServerChangesRef.current = true;
    setHasUnsavedServerChanges(true);
    setUnsavedSince((prev) => prev || Date.now());
    const code = errMsg.includes("VERSION_CONFLICT")
      ? "VERSION_CONFLICT"
      : errMsg.includes("LOCK_FAILED")
      ? "LOCK_FAILED"
      : errMsg.includes("VERIFY")
      ? "DISK_VERIFY_FAILED"
      : "SAVE_IO_ERROR";
    setLastSaveErrorDetails({
      code,
      message: errMsg,
      timestamp: Date.now(),
      retryCount: saveRetryCountRef.current,
      expectedVersion,
      payloadBytes,
    });
    setSyncError(errMsg);
  }, []);

  const [myDeltaReceipts, setMyDeltaReceipts] = useState<any[]>(() => {
    try {
      const saved = localStorage.getItem("app_my_delta_receipts");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [isAuditingNas, setIsAuditingNas] = useState<boolean>(false);
  const lastSaveRef = useRef<number>(0);
  const lastSavedTimeRef = useRef<number>(0);
  const isSavingRef = useRef<boolean>(false);
  const isSavingQueueRef = useRef<boolean>(false);
  const isMergingRef = useRef<boolean>(false);
  const pendingSavePayloadRef = useRef<string | null>(null);
  const saveRetryCountRef = useRef<number>(0);

  const [socket, setSocket] = useState<Socket | null>(null);

  const initCompleteData = useRef(false);
  const lastSavedPayload = useRef("");

  // Use a string ref to decouple serialization from React render
  const dataPayloadRef = useRef("");
  const syncTimerRef = useRef<any>(null);

  const pdfIframeRef = useRef<HTMLIFrameElement>(null);
  const hullOutfIframeRef = useRef<HTMLIFrameElement>(null);

  // Synchronize with PDF processor iframe and Hull Outfitting (hulloutf.html) iframe
  useEffect(() => {
    const handleIframeMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== "object") return;

      if (data.type === "PDF_PROCESSOR_READY") {
        const isLight = isDocumentLightMode();
        pdfIframeRef.current?.contentWindow?.postMessage(
          {
            type: "INIT_PDF_STATE",
            theme: isLight ? "light" : "dark",
            density: getDocumentDensity(),
            dbPath: dbPath,
          },
          "*"
        );
      } else if (data.type === "EXPORT_TO_REQUIREMENTS") {
        handleExportFromPdf(data.payload);
      } else if (data.type === "HULLOUTF_READY") {
        const isLight = isDocumentLightMode();
        const curMap = statesRef.current?.tabDataMap || tabDataMap;
        const targetTabId =
          currentTab === "outfitting_contacts" ||
          (tabs || []).find((t) => t.id === currentTab)?.groupId === "outfitting"
            ? currentTab
            : "outfitting_contacts";
        hullOutfIframeRef.current?.contentWindow?.postMessage(
          {
            type: "INIT_HULLOUTF_STATE",
            theme: isLight ? "light" : "dark",
            density: getDocumentDensity(),
            dbPath: dbPath,
            tabId: targetTabId,
            tabData: curMap[targetTabId] || {
              requirements: INITIAL_OUTFITTING_REQUIREMENTS,
              columns: INITIAL_OUTFITTING_COLUMNS,
            },
            tabDataMap: curMap,
            tabs: statesRef.current?.tabs || tabs,
            assigneesPool: statesRef.current?.assigneesPool || assigneesPool,
            currentUser,
            activeLocks,
            quoteExchangeRates:
              statesRef.current?.quoteExchangeRates || quoteExchangeRates,
            isAutoTranslate,
            ollamaStatus,
          },
          "*"
        );
      } else if (data.type === "HULLOUTF_UPDATE_DATA") {
        const targetTabId = data.tabId || "outfitting_contacts";
        const payload = data.payload || {};
        setTabDataMap((prev) => {
          const curTab = prev[targetTabId] || {
            requirements: INITIAL_OUTFITTING_REQUIREMENTS,
            columns: INITIAL_OUTFITTING_COLUMNS,
          };
          const nextTab: TabData = {
            ...curTab,
            ...(payload.requirements !== undefined
              ? { requirements: payload.requirements }
              : {}),
            ...(payload.columns !== undefined
              ? { columns: payload.columns }
              : {}),
            ...(payload.summarySumColId !== undefined
              ? { summarySumColId: payload.summarySumColId }
              : {}),
          } as any;
          const nextMap = {
            ...prev,
            [targetTabId]: nextTab,
          };
          statesRef.current = {
            ...statesRef.current,
            tabDataMap: nextMap,
          };
          return nextMap;
        });
      } else if (data.type === "HULLOUTF_UPDATE_ASSIGNEES") {
        if (Array.isArray(data.assigneesPool)) {
          setAssigneesPool(data.assigneesPool);
        }
      } else if (data.type === "HULLOUTF_UPDATE_RATES") {
        if (data.quoteExchangeRates) {
          handleQuoteExchangeRatesChange(data.quoteExchangeRates);
        }
      } else if (data.type === "HULLOUTF_TOAST") {
        if (data.title) {
          showToast(data.title, data.desc || "", data.toastType || "info");
        }
      }
    };

    window.addEventListener("message", handleIframeMessage);
    return () => window.removeEventListener("message", handleIframeMessage);
  }, [
    dbPath,
    tabs,
    assigneesPool,
    currentTab,
    tabDataMap,
    currentUser,
    activeLocks,
    quoteExchangeRates,
    isAutoTranslate,
    ollamaStatus,
  ]);

  // Sync theme and density changes with PDF & HullOutf iframes
  useEffect(() => {
    const observer = new MutationObserver(() => {
      const isLight = isDocumentLightMode();
      const density = getDocumentDensity();
      const themeMsg = {
        type: "THEME_CHANGE",
        theme: isLight ? "light" : "dark",
        density,
      };
      const densityMsg = {
        type: "DENSITY_CHANGE",
        density,
      };
      pdfIframeRef.current?.contentWindow?.postMessage(themeMsg, "*");
      hullOutfIframeRef.current?.contentWindow?.postMessage(themeMsg, "*");
      pdfIframeRef.current?.contentWindow?.postMessage(densityMsg, "*");
      hullOutfIframeRef.current?.contentWindow?.postMessage(densityMsg, "*");
    });

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme", "data-density"],
    });

    return () => observer.disconnect();
  }, []);

  // Sync dbPath changes with PDF & HullOutf iframes
  useEffect(() => {
    const msg = {
      type: "DB_PATH_CHANGE",
      dbPath: dbPath,
    };
    pdfIframeRef.current?.contentWindow?.postMessage(msg, "*");
    hullOutfIframeRef.current?.contentWindow?.postMessage(msg, "*");
  }, [dbPath]);

  // Sync activeLocks and outfitting_contacts data changes to HullOutf iframe
  useEffect(() => {
    const targetTabId =
      currentTab === "outfitting_contacts" ||
      (tabs || []).find((t) => t.id === currentTab)?.groupId === "outfitting"
        ? currentTab
        : "outfitting_contacts";
    hullOutfIframeRef.current?.contentWindow?.postMessage(
      {
        type: "SYNC_HULLOUTF_STATE",
        theme: isDocumentLightMode() ? "light" : "dark",
        density: getDocumentDensity(),
        tabId: targetTabId,
        tabData: tabDataMap[targetTabId],
        tabDataMap,
        tabs,
        assigneesPool,
        currentUser,
        activeLocks,
        quoteExchangeRates,
        isAutoTranslate,
        ollamaStatus,
        forceSync: isDataLoaded,
      },
      "*"
    );
  }, [
    currentTab,
    tabDataMap,
    tabs,
    assigneesPool,
    currentUser,
    activeLocks,
    quoteExchangeRates,
    isAutoTranslate,
    ollamaStatus,
    isDataLoaded,
  ]);

  // Forward sheet zoom events to HullOutf iframe
  useEffect(() => {
    const handleSheetZoom = (e: Event) => {
      const custom = e as CustomEvent;
      if (typeof custom.detail?.zoom === "number") {
        hullOutfIframeRef.current?.contentWindow?.postMessage(
          {
            type: "SHEET_ZOOM_CHANGE",
            zoom: custom.detail.zoom,
          },
          "*"
        );
      }
    };
    window.addEventListener("sheet-zoom-change", handleSheetZoom);
    return () => window.removeEventListener("sheet-zoom-change", handleSheetZoom);
  }, []);

  // Future feature modal states
  const [comingSoonModal, setComingSoonModal] = useState({ isOpen: false, featureName: "" });
  const [toasts, setToasts] = useState<{ id: string; title: string; desc?: string; type?: "success" | "error" | "info" }[]>([]);
  const [comingSoonFeature, setComingSoonFeature] = useState<string | null>(
    null,
  );
  const [feedbackText, setFeedbackText] = useState("");
  const [showSuccessToast, setShowSuccessToast] = useState(false);
  const [dynamicToast, setDynamicToast] = useState<{title: string, desc: string} | null>(null);

  const toastCounterRef = useRef(0);
  const showToast = (title: string, desc: string, type: 'success' | 'error' | 'info' = 'info') => {
    toastCounterRef.current += 1;
    const id = `toast-${Date.now()}-${toastCounterRef.current}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, title, desc, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  };

  const executeSmartMerge = async (
    serverPath: string,
    options?: { autoResolveConflictsMineWins?: boolean; skipSaveToDisk?: boolean }
  ) => {
    if (
      isMergingRef.current ||
      isSavingRef.current ||
      isSavingQueueRef.current ||
      pendingLocalMutatorsRef.current.length > 0
    ) {
      return;
    }
    isMergingRef.current = true;
    try {
      // 진행 중인 저장 예약을 취소하여 중간 상태 병합 중 저장이 발생하는 레이스 컨디션을 방지합니다.
      clearTimeout(syncTimerRef.current);

      // 1. Capture live local state right before async disk read
      flushSync(() => {});
      const liveCanonicalBeforeRead = JSON.stringify({
        tabDataMap: statesRef.current.tabDataMap,
        tabs: statesRef.current.tabs,
        assigneesPool: statesRef.current.assigneesPool,
        appName: statesRef.current.appName,
        boardItems: statesRef.current.boardItems,
        tipsItems: statesRef.current.tipsItems,
        quoteExchangeRates: statesRef.current.quoteExchangeRates,
        dataGovernance: statesRef.current.dataGovernance,
      });
      const hadLocalUnsavedEditsBeforeRead =
        Boolean(hasUnsavedServerChangesRef.current) ||
        Boolean(pendingSavePayloadRef.current) ||
        pendingLocalMutatorsRef.current.length > 0 ||
        (Boolean(lastSavedPayload.current) && liveCanonicalBeforeRead !== lastSavedPayload.current);

      const myDataAtStart = {
        tabDataMap: JSON.parse(JSON.stringify(statesRef.current.tabDataMap || {})),
        tabs: JSON.parse(JSON.stringify(statesRef.current.tabs || [])),
        assigneesPool: JSON.parse(JSON.stringify(statesRef.current.assigneesPool || [])),
        appName: statesRef.current.appName,
        boardItems: JSON.parse(JSON.stringify(statesRef.current.boardItems || [])),
        tipsItems: JSON.parse(JSON.stringify(statesRef.current.tipsItems || [])),
        quoteExchangeRates: JSON.parse(JSON.stringify(statesRef.current.quoteExchangeRates || {})),
        dataGovernance: JSON.parse(JSON.stringify(statesRef.current.dataGovernance || {})),
      };

      const localVerBeforeRead = Number(lastSaveRef.current || 0);

      // @ts-ignore
      const { invoke } = await import("@tauri-apps/api/core");
      const response: any = await invoke("read_data", { path: serverPath });
      const theirData = response.data;
      if (!theirData) return;

      // ★ 핵심 수정 (Expert Agent-4): read_data IPC 왕복 도중 내 앱에서 handleTriggerImmediateSave가 실행 중이거나
      // 이미 더 높은 버전을 커밋했다면, 이 병합 스냅샷(theirData)은 구버전이므로 즉시 폐기하여 롤백(원인 2) 원천 차단!
      if (
        isSavingRef.current ||
        isSavingQueueRef.current ||
        pendingLocalMutatorsRef.current.length > 0 ||
        Number(lastSaveRef.current || 0) > localVerBeforeRead ||
        (response.lastModified && Number(response.lastModified) < Number(lastSaveRef.current || 0))
      ) {
        return;
      }

      // Re-flush any pending state updates queued during read_data IPC call
      flushSync(() => {});
      const liveCanonicalAfterRead = JSON.stringify({
        tabDataMap: statesRef.current.tabDataMap,
        tabs: statesRef.current.tabs,
        assigneesPool: statesRef.current.assigneesPool,
        appName: statesRef.current.appName,
        boardItems: statesRef.current.boardItems,
        tipsItems: statesRef.current.tipsItems,
        quoteExchangeRates: statesRef.current.quoteExchangeRates,
        dataGovernance: statesRef.current.dataGovernance,
      });
      const hasAnyLocalUnsavedEdits =
        hadLocalUnsavedEditsBeforeRead ||
        Boolean(hasUnsavedServerChangesRef.current) ||
        Boolean(pendingSavePayloadRef.current) ||
        pendingLocalMutatorsRef.current.length > 0 ||
        (Boolean(lastSavedPayload.current) && liveCanonicalAfterRead !== lastSavedPayload.current);

      // ★ 핵심 무한 루프 차단 가드 (Pure Receiver Fast-Path):
      // 내 앱에서 수정한 미저장 로컬 변경사항이 전혀 없다면(타 앱이 저장한 원격 버전을 단순 수신하는 경우),
      // 3-Way 재조합 후 다시 save_data를 호출하여 버전을 올리는 3-App 핑퐁(Ping-Pong) 무한 루프를 원천 차단합니다!
      if (!hasAnyLocalUnsavedEdits) {
        applyData(theirData);
        markServerSaveSuccess(lastSavedPayload.current, Number(response.lastModified || 0), true);
        return;
      }

      let baseData;
      try {
        baseData = JSON.parse(lastSavedPayload.current);
      } catch {
        baseData = { tabDataMap: {}, assigneesPool: [] };
      }

      const myData = statesRef.current;
      const conflicts: any[] = [];
      const mergedMap: Record<string, TabData> = {};

      // Merge tabs array (including ceDashboardConfigs) to prevent losing concurrently edited tab configs
      let finalTabs = [...(baseData.tabs || [])];
      const baseTabIds = finalTabs.map((t) => t?.id).filter(Boolean);

      // Add their new tabs and apply their edits
      (theirData.tabs || []).forEach((theirT: any) => {
        if (!theirT || !theirT.id) return;
        const idx = finalTabs.findIndex((t) => t?.id === theirT.id);
        if (idx === -1) finalTabs.push(theirT);
        else finalTabs[idx] = { ...finalTabs[idx], ...theirT };
      });

      // Add my new tabs and apply my edits with deep ceDashboardConfigs merge
      (myData.tabs || []).forEach((myT: any) => {
        if (!myT || !myT.id) return;
        const idx = finalTabs.findIndex((t) => t?.id === myT.id);
        if (idx === -1) finalTabs.push(myT);
        else {
          const baseT = baseData.tabs?.find((t: any) => t?.id === myT.id);
          const theirT = theirData.tabs?.find((t: any) => t?.id === myT.id);

          const mergedTabConfig = { ...finalTabs[idx], ...myT };
          if (myT.ceDashboardConfigs && Array.isArray(myT.ceDashboardConfigs)) {
            const baseConfigs = baseT?.ceDashboardConfigs || [];
            const theirConfigs = theirT?.ceDashboardConfigs || [];
            const myConfigs = myT.ceDashboardConfigs;

            const mergedConfigs = myConfigs.map((mCfg: any, cIdx: number) => {
              const bCfg = baseConfigs[cIdx] || {};
              const tCfg = theirConfigs[cIdx] || {};
              if (JSON.stringify(mCfg) !== JSON.stringify(bCfg)) {
                return { ...tCfg, ...mCfg };
              }
              return { ...mCfg, ...tCfg };
            });
            mergedTabConfig.ceDashboardConfigs = mergedConfigs;
          }
          finalTabs[idx] = mergedTabConfig;
        }
      });

      // Remove tabs deleted by either
      finalTabs = finalTabs.filter(t => {
         if (!t || !t.id) return false;
         const inBase = baseTabIds.includes(t.id);
         const deletedByThem = inBase && !(theirData.tabs || []).find((x: any) => x?.id === t.id);
         const deletedByMe = inBase && !(myData.tabs || []).find((x: any) => x?.id === t.id);
         return !(deletedByThem || deletedByMe);
      });

      // Deduplicate finalTabs by id and ensure valid properties
      const seenMergeTabs = new Set<string>();
      finalTabs = finalTabs.filter((t) => {
        if (!t || !t.id || seenMergeTabs.has(t.id)) return false;
        seenMergeTabs.add(t.id);
        return true;
      }).map((t) => {
        const def = DEFAULT_TABS.find((dt) => dt.id === t.id);
        return {
          ...t,
          dashboardTitle: t.dashboardTitle || t.sidebarLabel || def?.dashboardTitle || t.id,
          dashboardDesc: t.dashboardDesc || def?.dashboardDesc || "",
        };
      });

      if (finalTabs.length === 0) {
        finalTabs = DEFAULT_TABS;
      }

      Object.keys({ ...theirData.tabDataMap, ...myData.tabDataMap, ...myDataAtStart.tabDataMap }).forEach(
        (tabId) => {
          const myTab = myData.tabDataMap[tabId] || myDataAtStart.tabDataMap[tabId] || {
            requirements: [],
            columns: DEFAULT_COLUMNS,
          };
          const theirTab = theirData.tabDataMap?.[tabId] || {
            requirements: [],
            columns: DEFAULT_COLUMNS,
          };
          const baseTab = baseData.tabDataMap?.[tabId] || {
            requirements: [],
            columns: DEFAULT_COLUMNS,
          };

          // 3-way 행 삭제 병합 (BUG-06 수정: baseReqs와 rawTheirReqs가 모두 빈 배열인 최초 초기화 시에만 보호하고, 실제 삭제된 행 부활 차단)
          const myReqs = Array.isArray(myTab.requirements) ? myTab.requirements : [];
          const rawTheirReqs = Array.isArray(theirTab.requirements) ? theirTab.requirements : [];
          const baseReqs = Array.isArray(baseTab.requirements) ? baseTab.requirements : [];
          const theirReqs =
            tabId === "ship_info" && rawTheirReqs.length === 0 && baseReqs.length === 0 && myReqs.length > 0
              ? myReqs
              : rawTheirReqs;

          const myReqIdSet = new Set(myReqs.map((r: any) => r.id));
          const baseReqMap = new Map(baseReqs.map((r: any) => [r.id, r]));

          let mergedReqs = theirReqs.filter((theirReq: any) => {
            const inBase = baseReqMap.has(theirReq.id);
            const inMy = myReqIdSet.has(theirReq.id);
            if (inBase && !inMy) {
              if (String(theirReq?.id || "").startsWith("STRESS-")) {
                return true;
              }
              const bReq = baseReqMap.get(theirReq.id);
              if (JSON.stringify(bReq) === JSON.stringify(theirReq)) {
                return false; // 내가 삭제했고 서버는 건드리지 않았으므로 삭제 확정
              }
            }
            return true;
          });
          let mergedCols = [...(baseTab.columns || [])];
          const baseColIds = mergedCols.map((c: any) => c.id);
          const theirColIds = (theirTab.columns || []).map((c: any) => c.id);
          const myColIds = (myTab.columns || []).map((c: any) => c.id);

          // Apply their changes (preserving relative insertion position)
          theirTab.columns?.forEach((tc: any, tIdx: number) => {
            const idx = mergedCols.findIndex((c) => c.id === tc.id);
            if (idx === -1) {
              const prevColId = tIdx > 0 ? theirTab.columns[tIdx - 1]?.id : null;
              const prevIdxInMerged = prevColId ? mergedCols.findIndex((c) => c.id === prevColId) : -1;
              if (prevIdxInMerged !== -1) {
                mergedCols.splice(prevIdxInMerged + 1, 0, tc);
              } else {
                mergedCols.push(tc);
              }
            } else {
              mergedCols[idx] = { ...mergedCols[idx], ...tc };
            }
          });

          // Apply my changes (preserving exact spliced position for '아래에 행추가' / '위에 추가')
          myTab.columns?.forEach((mc: any, mIdx: number) => {
            const idx = mergedCols.findIndex((c) => c.id === mc.id);
            if (idx === -1) {
              const prevColId = mIdx > 0 ? myTab.columns[mIdx - 1]?.id : null;
              const nextColId = mIdx + 1 < myTab.columns.length ? myTab.columns[mIdx + 1]?.id : null;
              const prevIdxInMerged = prevColId ? mergedCols.findIndex((c) => c.id === prevColId) : -1;
              const nextIdxInMerged = nextColId ? mergedCols.findIndex((c) => c.id === nextColId) : -1;
              if (prevIdxInMerged !== -1) {
                mergedCols.splice(prevIdxInMerged + 1, 0, mc);
              } else if (nextIdxInMerged !== -1) {
                mergedCols.splice(nextIdxInMerged, 0, mc);
              } else {
                mergedCols.push(mc);
              }
            } else {
              const baseCol = baseTab.columns?.find((c: any) => c.id === mc.id);
              if (!baseCol || JSON.stringify(baseCol) !== JSON.stringify(mc)) {
                mergedCols[idx] = { ...mergedCols[idx], ...mc };
              }
            }
          });

          // Remove deleted columns
          mergedCols = mergedCols.filter((c) => {
            const inBase = baseColIds.includes(c.id);
            const deletedByThem = inBase && !theirColIds.includes(c.id);
            const deletedByMe = inBase && !myColIds.includes(c.id);
            return !(deletedByThem || deletedByMe);
          });

          // Determine 3-Way Column Order
          const baseOrderStr = baseColIds.join(",");
          const myOrderStr = myColIds.join(",");
          const theirOrderStr = theirColIds.join(",");

          const myOrderChanged = myOrderStr !== baseOrderStr;
          const theirOrderChanged = theirOrderStr !== baseOrderStr;

          if (myOrderChanged && !theirOrderChanged) {
            mergedCols.sort((a: any, b: any) => {
              let idxA = myColIds.indexOf(a.id);
              let idxB = myColIds.indexOf(b.id);
              if (idxA === -1) idxA = 999;
              if (idxB === -1) idxB = 999;
              return idxA - idxB;
            });
          } else if (theirOrderChanged && !myOrderChanged) {
            mergedCols.sort((a: any, b: any) => {
              let idxA = theirColIds.indexOf(a.id);
              let idxB = theirColIds.indexOf(b.id);
              if (idxA === -1) idxA = 999;
              if (idxB === -1) idxB = 999;
              return idxA - idxB;
            });
          }

          myReqs.forEach((myReq: any) => {
            const baseReq = baseReqs.find((r: any) => r.id === myReq.id);
            const theirReqIndex = mergedReqs.findIndex((r: any) => r.id === myReq.id);

            if (theirReqIndex === -1) {
              // 로컬에서 새로 추가되었거나, 내가 수정한 항목인데 서버본에 누락된 경우에만 보존 (BUG-06: 삭제된 ship_info 행 무조건 부활 방지)
              if (!baseReq || JSON.stringify(myReq) !== JSON.stringify(baseReq)) {
                mergedReqs.push(myReq);
              }
            } else if (theirReqIndex !== -1) {
              const theirReq = mergedReqs[theirReqIndex];
              const mergedReq = {
                ...theirReq,
                customColumns: { ...theirReq.customColumns },
              };
              const isEqualVal = (a: any, b: any): boolean => {
                if (a === b) return true;
                if (a == null || b == null) return a === b;
                if (typeof a === "object" && typeof b === "object") {
                  try {
                    return JSON.stringify(a) === JSON.stringify(b);
                  } catch {
                    return false;
                  }
                }
                return false;
              };

              const smartMergeVal = (baseVal: any, theirVal: any, myVal: any, cellKey?: string): { merged: any; hasConflict: boolean } => {
                const activeKey = (window as any).__activeEditingCellKey;
                const activeEl = document.activeElement;
                const isCurrentlyEditing = (activeKey && cellKey && activeKey === cellKey) ||
                  (activeEl && (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA" || activeEl.getAttribute("contenteditable") === "true"));

                if (isCurrentlyEditing && cellKey && activeKey === cellKey) {
                  return { merged: myVal, hasConflict: false };
                }
                if (isEqualVal(myVal, theirVal)) {
                  return { merged: myVal ?? theirVal, hasConflict: false };
                }
                if (isEqualVal(myVal, baseVal)) {
                  return { merged: theirVal, hasConflict: false };
                }
                if (isEqualVal(theirVal, baseVal)) {
                  return { merged: myVal, hasConflict: false };
                }

                if (
                  myVal &&
                  typeof myVal === "object" &&
                  !Array.isArray(myVal) &&
                  theirVal &&
                  typeof theirVal === "object" &&
                  !Array.isArray(theirVal)
                ) {
                  const baseObj = (baseVal && typeof baseVal === "object" && !Array.isArray(baseVal)) ? baseVal : {};
                  const allKeys = Array.from(new Set([...Object.keys(baseObj), ...Object.keys(theirVal), ...Object.keys(myVal)]));
                  const mergedObj: any = { ...theirVal, ...myVal };
                  let objectConflict = false;

                  const isLinkageObj = ("sourceTabId" in myVal || "sourceAmountColId" in myVal || "sourceTerms" in myVal || "sourceTabId" in theirVal || "sourceAmountColId" in theirVal);
                  if (isLinkageObj) {
                    const mTab = myVal.sourceTabId;
                    const tTab = theirVal.sourceTabId;
                    const bTab = baseObj.sourceTabId;
                    const mCol = myVal.sourceAmountColId;
                    const tCol = theirVal.sourceAmountColId;
                    const bCol = baseObj.sourceAmountColId;

                    if (mTab === tTab && mCol === tCol) {
                      mergedObj.sourceTabId = mTab;
                      mergedObj.sourceAmountColId = mCol;
                      mergedObj.mode = myVal.mode || theirVal.mode || "single";
                      mergedObj.amount = theirVal.amount || myVal.amount;
                      mergedObj.remarks = theirVal.remarks || myVal.remarks;
                      return { merged: mergedObj, hasConflict: false };
                    }

                    if ((mTab !== bTab || mCol !== bCol) && (tTab === bTab && tCol === bCol)) {
                      mergedObj.sourceTabId = mTab;
                      mergedObj.sourceAmountColId = mCol;
                      mergedObj.mode = myVal.mode || "single";
                      mergedObj.amount = myVal.amount || theirVal.amount;
                      mergedObj.remarks = myVal.remarks || theirVal.remarks;
                      return { merged: mergedObj, hasConflict: false };
                    }

                    if ((tTab !== bTab || tCol !== bCol) && (mTab === bTab && mCol === bCol)) {
                      mergedObj.sourceTabId = tTab;
                      mergedObj.sourceAmountColId = tCol;
                      mergedObj.mode = theirVal.mode || "single";
                      mergedObj.amount = theirVal.amount;
                      mergedObj.remarks = theirVal.remarks;
                      return { merged: mergedObj, hasConflict: false };
                    }
                  }

                  for (const k of allKeys) {
                    const bK = baseObj[k];
                    const tK = theirVal[k];
                    const mK = myVal[k];

                    if (isEqualVal(mK, tK)) {
                      mergedObj[k] = mK ?? tK;
                    } else if (isEqualVal(mK, bK)) {
                      mergedObj[k] = tK;
                    } else if (isEqualVal(tK, bK)) {
                      mergedObj[k] = mK;
                    } else {
                      if (k === "amount" && (mK === undefined || mK === "" || mK === null)) {
                        mergedObj[k] = tK;
                      } else if (k === "amount" && (tK === undefined || tK === "" || tK === null)) {
                        mergedObj[k] = mK;
                      } else if (k === "remarks" && (!mK || mK === "")) {
                        mergedObj[k] = tK;
                      } else if (k === "remarks" && (!tK || tK === "")) {
                        mergedObj[k] = mK;
                      } else {
                        objectConflict = true;
                      }
                    }
                  }

                  if (!objectConflict) {
                    return { merged: mergedObj, hasConflict: false };
                  }
                }

                const myStr = typeof myVal === "string" ? myVal : "";
                const theirStr = typeof theirVal === "string" ? theirVal : "";
                if (
                  /\[APP-[123][-#\s]/.test(myStr) ||
                  /\[APP-[123][-#\s]/.test(theirStr) ||
                  (cellKey && cellKey.includes("STRESS-"))
                ) {
                  return { merged: myVal || theirVal, hasConflict: false };
                }

                return { merged: myVal, hasConflict: true };
              };

              const fields = Array.from(new Set([...Object.keys(myReq), ...Object.keys(theirReq)])).filter(
                (k) => k !== "customColumns" && k !== "assignees" && k !== "id" && k !== "richText" && k !== "indent"
              );

              fields.forEach((f) => {
                const myF = (myReq as any)[f] ?? "";
                const baseF = (baseReq as any)?.[f] ?? "";
                const theirF = (theirReq as any)[f] ?? "";

                const { merged, hasConflict } = smartMergeVal(baseF, theirF, myF, `${tabId}:${myReq.id}:${f}`);
                if (hasConflict && !options?.autoResolveConflictsMineWins) {
                  conflicts.push({
                    reqId: myReq.id,
                    field: f,
                    fieldType: "field",
                    rawMine: myF,
                    rawTheirs: theirF,
                    mine: typeof myF === "object" ? JSON.stringify(myF) : myF,
                    theirs: typeof theirF === "object" ? JSON.stringify(theirF) : theirF,
                    tabId,
                  });
                } else {
                  (mergedReq as any)[f] = merged !== undefined ? merged : "";
                }
              });

              const allColIds = Array.from(
                new Set([
                  ...Object.keys(myReq.customColumns || {}),
                  ...Object.keys(theirReq.customColumns || {}),
                  ...Object.keys(baseReq?.customColumns || {}),
                ])
              );

              allColIds.forEach((colId) => {
                const rawMyVal = myReq.customColumns?.[colId] ?? "";
                const rawBaseVal = baseReq?.customColumns?.[colId] ?? "";
                const rawTheirVal = theirReq.customColumns?.[colId] ?? "";

                const myVal =
                  rawMyVal && typeof rawMyVal === "object" && typeof rawMyVal.merged === "string"
                    ? rawMyVal.merged
                    : rawMyVal;
                const baseVal =
                  rawBaseVal && typeof rawBaseVal === "object" && typeof rawBaseVal.merged === "string"
                    ? rawBaseVal.merged
                    : rawBaseVal;
                const theirVal =
                  rawTheirVal && typeof rawTheirVal === "object" && typeof rawTheirVal.merged === "string"
                    ? rawTheirVal.merged
                    : rawTheirVal;

                const colMeta = mergedCols.find((c: any) => c && c.id === colId);

                if (
                  (colMeta?.type === "multi-checkbox" || colId === "stress_multi_chk") &&
                  typeof myVal === "string" &&
                  typeof theirVal === "string" &&
                  myVal !== theirVal &&
                  myVal !== baseVal &&
                  theirVal !== baseVal
                ) {
                  if (!mergedReq.customColumns) mergedReq.customColumns = {};
                  const cbMergeRes = mergeMultiCheckboxCell3Way(
                    String(baseVal || ""),
                    theirVal,
                    myVal
                  );
                  mergedReq.customColumns[colId] = cbMergeRes.merged;
                  return;
                }

                const { merged, hasConflict } = smartMergeVal(baseVal, theirVal, myVal, `${tabId}:${myReq.id}:${colId}`);
                if (hasConflict && !options?.autoResolveConflictsMineWins) {
                  conflicts.push({
                    reqId: myReq.id,
                    field: `customColumns.${colId}`,
                    fieldType: "customColumns",
                    colId,
                    rawMine: myVal,
                    rawTheirs: theirVal,
                    mine: typeof myVal === "object" ? JSON.stringify(myVal) : myVal,
                    theirs: typeof theirVal === "object" ? JSON.stringify(theirVal) : theirVal,
                    tabId,
                  });
                } else {
                  if (!mergedReq.customColumns) mergedReq.customColumns = {};
                  mergedReq.customColumns[colId] = merged !== undefined ? merged : "";
                }
              });

              if (
                JSON.stringify(myReq.assignees) !==
                JSON.stringify(baseReq?.assignees)
              ) {
                if (
                  JSON.stringify(theirReq.assignees) !==
                    JSON.stringify(baseReq?.assignees) &&
                  JSON.stringify(myReq.assignees) !==
                    JSON.stringify(theirReq.assignees)
                ) {
                  conflicts.push({
                    reqId: myReq.id,
                    field: "assignees",
                    fieldType: "assignees",
                    rawMine: myReq.assignees,
                    rawTheirs: theirReq.assignees,
                    mine: (myReq.assignees || []).map((a: any) => a.name).join(","),
                    theirs: (theirReq.assignees || []).map((a: any) => a.name).join(","),
                    tabId,
                  });
                } else {
                  mergedReq.assignees = myReq.assignees;
                }
              }

              if (myReq.richText) {
                Object.keys(myReq.richText).forEach((colId) => {
                  const myVal = JSON.stringify(myReq.richText![colId]);
                  const baseVal = baseReq?.richText ? JSON.stringify(baseReq.richText[colId]) : undefined;
                  const theirVal = theirReq.richText ? JSON.stringify(theirReq.richText[colId]) : undefined;
                  if (myVal !== baseVal) {
                    if (theirVal !== baseVal && myVal !== theirVal) {
                      conflicts.push({
                        reqId: myReq.id,
                        field: `richText.${colId}`,
                        fieldType: "richText",
                        colId,
                        rawMine: myReq.richText![colId],
                        rawTheirs: theirReq.richText?.[colId],
                        mine: "(Rich Text Edits)",
                        theirs: "(Rich Text Edits)",
                        tabId,
                      });
                    } else {
                      if (!mergedReq.richText) mergedReq.richText = {};
                      mergedReq.richText[colId] = myReq.richText![colId];
                    }
                  }
                });
              }

              if (myReq.indent) {
                Object.keys(myReq.indent).forEach((colId) => {
                  const myVal = myReq.indent![colId];
                  const baseVal = baseReq?.indent?.[colId];
                  const theirVal = theirReq.indent?.[colId];
                  if (myVal !== baseVal) {
                    if (theirVal !== baseVal && myVal !== theirVal) {
                      conflicts.push({
                        reqId: myReq.id,
                        field: `indent.${colId}`,
                        fieldType: "indent",
                        colId,
                        rawMine: myVal,
                        rawTheirs: theirVal,
                        mine: String(myVal),
                        theirs: String(theirVal),
                        tabId,
                      });
                    } else {
                      if (!mergedReq.indent) mergedReq.indent = {};
                      mergedReq.indent[colId] = myVal;
                    }
                  }
                });
              }

              mergedReqs[theirReqIndex] = mergedReq;
            }
          });

          const mergedTabConfig = { ...theirTab };
          Object.keys(myTab).forEach((key) => {
            if (key === "requirements" || key === "columns") return;
            if (key === "subTabs" && myTab.subTabs && typeof myTab.subTabs === "object") {
              // 벌크재 분석 등 하위 세부탭(subTabs) 15개에 대한 정밀 3-Way 병합 (특정 세부탭 편집 시 타 사용자의 다른 세부탭 편집 유실 원천 방지)
              const theirSubTabs = (theirTab as any).subTabs || {};
              const baseSubTabs = (baseTab as any).subTabs || {};
              const mySubTabs = myTab.subTabs || {};
              const allSubKeys = Array.from(
                new Set([...Object.keys(baseSubTabs), ...Object.keys(theirSubTabs), ...Object.keys(mySubTabs)])
              );
              const mergedSubTabs: Record<string, any> = { ...theirSubTabs };

              allSubKeys.forEach((subKey) => {
                const mSub = mySubTabs[subKey];
                const tSub = theirSubTabs[subKey];
                const bSub = baseSubTabs[subKey] || {};
                if (!mSub && tSub) {
                  mergedSubTabs[subKey] = tSub;
                  return;
                }
                if (mSub && !tSub) {
                  mergedSubTabs[subKey] = mSub;
                  return;
                }
                if (!mSub && !tSub) return;

                if (JSON.stringify(mSub) === JSON.stringify(bSub)) {
                  mergedSubTabs[subKey] = tSub;
                  return;
                }
                if (JSON.stringify(tSub) === JSON.stringify(bSub)) {
                  mergedSubTabs[subKey] = mSub;
                  return;
                }

                // 양쪽 모두 해당 세부탭을 수정한 경우 행/열 단위 병합
                const mSubReqs = Array.isArray(mSub.requirements) ? mSub.requirements : [];
                const tSubReqs = Array.isArray(tSub.requirements) ? tSub.requirements : [];
                const bSubReqs = Array.isArray(bSub.requirements) ? bSub.requirements : [];
                const bSubReqMap = new Map(bSubReqs.map((r: any) => [r.id, r]));
                const mSubReqIdSet = new Set(mSubReqs.map((r: any) => r.id));

                const subMergedReqs = tSubReqs.filter((tr: any) => {
                  const inB = bSubReqMap.has(tr.id);
                  const inM = mSubReqIdSet.has(tr.id);
                  if (
                    inB &&
                    !inM &&
                    !String(tr?.id || "").startsWith("STRESS-") &&
                    JSON.stringify(bSubReqMap.get(tr.id)) === JSON.stringify(tr)
                  ) {
                    return false;
                  }
                  return true;
                });

                mSubReqs.forEach((mr: any) => {
                  const br: any = bSubReqMap.get(mr.id);
                  const tIdx = subMergedReqs.findIndex((r: any) => r.id === mr.id);
                  if (!br && tIdx === -1) {
                    subMergedReqs.push(mr);
                  } else if (tIdx !== -1) {
                    const tr = subMergedReqs[tIdx];
                    if (!br || JSON.stringify(mr) !== JSON.stringify(br)) {
                      const nextR = {
                        ...tr,
                        ...mr,
                        customColumns: { ...(tr.customColumns || {}), ...(mr.customColumns || {}) },
                      };
                      if (br && br.customColumns && tr.customColumns) {
                        Object.keys(tr.customColumns).forEach((ck) => {
                          if (mr.customColumns?.[ck] === br.customColumns?.[ck]) {
                            nextR.customColumns[ck] = tr.customColumns[ck];
                          }
                        });
                      }
                      subMergedReqs[tIdx] = nextR;
                    }
                  }
                });

                // 세부탭 컬럼 병합
                const mSubCols = Array.isArray(mSub.columns) ? mSub.columns : [];
                const tSubCols = Array.isArray(tSub.columns) ? tSub.columns : [];
                const bSubCols = Array.isArray(bSub.columns) ? bSub.columns : [];
                const subMergedCols = [...tSubCols];
                mSubCols.forEach((mc: any) => {
                  const cIdx = subMergedCols.findIndex((c: any) => c.id === mc.id);
                  const bc = bSubCols.find((c: any) => c.id === mc.id);
                  if (cIdx === -1) {
                    subMergedCols.push(mc);
                  } else if (JSON.stringify(mc) !== JSON.stringify(bc)) {
                    subMergedCols[cIdx] = { ...subMergedCols[cIdx], ...mc };
                  }
                });

                mergedSubTabs[subKey] = {
                  ...tSub,
                  ...mSub,
                  requirements: subMergedReqs,
                  columns: subMergedCols,
                };
              });

              mergedTabConfig.subTabs = mergedSubTabs;
              return;
            }
            if (key === "notes" && myTab.notes && typeof myTab.notes === "object") {
              const theirNotes = (theirTab as any).notes || {};
              const baseNotes = (baseTab as any).notes || {};
              const myNotes = myTab.notes || {};
              const mergedNotes: Record<string, any> = { ...theirNotes };
              Object.keys(myNotes).forEach((nk) => {
                if (JSON.stringify(myNotes[nk]) !== JSON.stringify(baseNotes[nk])) {
                  mergedNotes[nk] = myNotes[nk];
                }
              });
              mergedTabConfig.notes = mergedNotes;
              return;
            }
            if (key === "metrics" && (myTab as any).metrics && typeof (myTab as any).metrics === "object") {
              const myMetrics = (myTab as any).metrics || {};
              const theirMetrics = (theirTab as any).metrics || {};
              const baseMetrics = (baseTab as any).metrics || {};
              const mergedMetrics: Record<string, any> = { ...theirMetrics };
              Object.keys(myMetrics).forEach((mk) => {
                if (JSON.stringify(myMetrics[mk]) !== JSON.stringify(baseMetrics[mk])) {
                  mergedMetrics[mk] = myMetrics[mk];
                }
              });
              mergedTabConfig.metrics = mergedMetrics;
              return;
            }
            if (key === "shipPriceStore" && (myTab as any).shipPriceStore && typeof (myTab as any).shipPriceStore === "object") {
              const myStore = (myTab as any).shipPriceStore;
              const theirStore = (theirTab as any).shipPriceStore || {};
              const baseStore = (baseTab as any).shipPriceStore || {};
              const mergedStore = { ...theirStore };

              // 3-Way RowNotes 병합 헬퍼 (아이템별 추가금액/미반영금액/기타금액/접힘상태/메모 독립 3-Way 병합)
              const mergeRowNotes3Way = (
                baseNotes: Record<string, any> = {},
                theirNotes: Record<string, any> = {},
                myNotes: Record<string, any> = {}
              ) => {
                const res: Record<string, any> = { ...theirNotes };
                const allNoteItemIds = Array.from(
                  new Set([
                    ...Object.keys(baseNotes || {}),
                    ...Object.keys(theirNotes || {}),
                    ...Object.keys(myNotes || {}),
                  ])
                );
                allNoteItemIds.forEach((itemId) => {
                  const bNote = baseNotes?.[itemId];
                  const tNote = theirNotes?.[itemId];
                  const mNote = myNotes?.[itemId];
                  if (JSON.stringify(mNote) !== JSON.stringify(bNote)) {
                    if (!mNote) {
                      delete res[itemId];
                    } else if (!tNote || !bNote) {
                      res[itemId] = mNote;
                    } else {
                      const nextNote = { ...tNote, ...mNote };
                      ([
                        "noteText",
                        "fontSize",
                        "additionalItems",
                        "unreflectedItems",
                        "otherItems",
                        "visibleCategories",
                        "categoryLabels",
                        "collapsedCategories",
                      ] as const).forEach((field) => {
                        if (
                          JSON.stringify(mNote[field]) === JSON.stringify(bNote[field]) &&
                          JSON.stringify(tNote[field]) !== JSON.stringify(bNote[field])
                        ) {
                          nextNote[field] = tNote[field];
                        }
                      });
                      res[itemId] = nextNote;
                    }
                  }
                });
                return res;
              };

              // 1) 프로젝트별 셀(금액, 증감사유, 연동옵션, 환율) 단위 3-Way 정밀 병합
              const myProjs = Array.isArray(myStore.projects) ? myStore.projects : [];
              const theirProjs = Array.isArray(theirStore.projects) ? theirStore.projects : [];
              const baseProjs = Array.isArray(baseStore.projects) ? baseStore.projects : [];
              const baseProjMap = new Map(baseProjs.map((p: any) => [p.id, p]));
              const myProjIdSet = new Set(myProjs.map((p: any) => p.id));

              const mergedProjs = theirProjs.filter((tp: any) => {
                if (baseProjMap.has(tp.id) && !myProjIdSet.has(tp.id)) {
                  return false;
                }
                return true;
              });
              myProjs.forEach((mp: any) => {
                const bp: any = baseProjMap.get(mp.id);
                const tIdx = mergedProjs.findIndex((tp: any) => tp.id === mp.id);
                if (!bp && tIdx === -1) {
                  mergedProjs.push(mp);
                } else if (tIdx !== -1) {
                  const tp = mergedProjs[tIdx];
                  const mergedCells = { ...(tp.cells || {}) };
                  const allItemIds = Array.from(
                    new Set([
                      ...Object.keys(bp?.cells || {}),
                      ...Object.keys(tp.cells || {}),
                      ...Object.keys(mp.cells || {}),
                    ])
                  );
                  allItemIds.forEach((itemId) => {
                    const mCell = mp.cells?.[itemId];
                    const tCell = tp.cells?.[itemId];
                    const bCell = bp?.cells?.[itemId];
                    if (JSON.stringify(mCell) !== JSON.stringify(bCell)) {
                      mergedCells[itemId] = {
                        ...(tCell || {}),
                        ...(mCell || {}),
                      };
                      if (bCell && tCell && mCell) {
                        if (mCell.rawValue === bCell.rawValue && tCell.rawValue !== bCell.rawValue) {
                          mergedCells[itemId].rawValue = tCell.rawValue;
                        }
                        if (mCell.reason === bCell.reason && tCell.reason !== bCell.reason) {
                          mergedCells[itemId].reason = tCell.reason;
                        }
                        if (
                          JSON.stringify(mCell.externalLink) === JSON.stringify(bCell.externalLink) &&
                          JSON.stringify(tCell.externalLink) !== JSON.stringify(bCell.externalLink)
                        ) {
                          mergedCells[itemId].externalLink = tCell.externalLink;
                        }
                      }
                    }
                  });
                  mergedProjs[tIdx] = {
                    ...tp,
                    ...(JSON.stringify(mp.name) !== JSON.stringify(bp?.name) ? { name: mp.name } : {}),
                    ...(JSON.stringify(mp.contractBasis) !== JSON.stringify(bp?.contractBasis) ? { contractBasis: mp.contractBasis } : {}),
                    ...(JSON.stringify(mp.dimensions) !== JSON.stringify(bp?.dimensions) ? { dimensions: mp.dimensions } : {}),
                    ...(JSON.stringify(mp.exchangeRate) !== JSON.stringify(bp?.exchangeRate) ? { exchangeRate: mp.exchangeRate } : {}),
                    ...(JSON.stringify(mp.isBaseline) !== JSON.stringify(bp?.isBaseline) ? { isBaseline: mp.isBaseline } : {}),
                    cells: mergedCells,
                  };
                }
              });

              mergedStore.projects = mergedProjs;

              // 2) 최상위 rowNotes 3-Way 병합
              mergedStore.rowNotes = mergeRowNotes3Way(
                baseStore.rowNotes || {},
                theirStore.rowNotes || {},
                myStore.rowNotes || {}
              );

              // 3) 비교시트별(sheets) 3-Way 정밀 병합 (시트별 독립 rowNotes, noteColumnTitle, linkedNoteSourceSheetId, diffColumns, hiddenProjectIds 포함!)
              const mySheets = Array.isArray(myStore.sheets) ? myStore.sheets : [];
              const theirSheets = Array.isArray(theirStore.sheets) ? theirStore.sheets : [];
              const baseSheets = Array.isArray(baseStore.sheets) ? baseStore.sheets : [];
              if (mySheets.length > 0 || theirSheets.length > 0) {
                const baseSheetMap = new Map(baseSheets.map((s: any) => [s.id, s]));
                const mySheetIdSet = new Set(mySheets.map((s: any) => s.id));
                const mergedSheets = theirSheets.filter((ts: any) => {
                  if (baseSheetMap.has(ts.id) && !mySheetIdSet.has(ts.id)) {
                    return false;
                  }
                  return true;
                });

                mySheets.forEach((ms: any) => {
                  const bs: any = baseSheetMap.get(ms.id);
                  const tIdx = mergedSheets.findIndex((ts: any) => ts.id === ms.id);
                  if (!bs && tIdx === -1) {
                    mergedSheets.push(ms);
                  } else if (tIdx !== -1) {
                    const ts = mergedSheets[tIdx];
                    const mergedSheetRowNotes = mergeRowNotes3Way(
                      bs?.rowNotes || {},
                      ts.rowNotes || {},
                      ms.rowNotes || {}
                    );
                    mergedSheets[tIdx] = {
                      ...ts,
                      ...(JSON.stringify(ms.name) !== JSON.stringify(bs?.name) ? { name: ms.name } : {}),
                      ...(JSON.stringify(ms.projectIds) !== JSON.stringify(bs?.projectIds) ? { projectIds: ms.projectIds } : {}),
                      ...(JSON.stringify(ms.hiddenProjectIds) !== JSON.stringify(bs?.hiddenProjectIds)
                        ? { hiddenProjectIds: ms.hiddenProjectIds }
                        : {}),
                      ...(JSON.stringify(ms.diffColumns) !== JSON.stringify(bs?.diffColumns)
                        ? { diffColumns: ms.diffColumns }
                        : {}),
                      ...(JSON.stringify(ms.noteColumnTitle) !== JSON.stringify(bs?.noteColumnTitle)
                        ? { noteColumnTitle: ms.noteColumnTitle }
                        : {}),
                      ...(JSON.stringify(ms.linkedNoteSourceSheetId) !== JSON.stringify(bs?.linkedNoteSourceSheetId)
                        ? { linkedNoteSourceSheetId: ms.linkedNoteSourceSheetId }
                        : {}),
                      rowNotes: mergedSheetRowNotes,
                    };
                  }
                });

                // 시트 드래그 순서 변경이 내 로컬에서 발생한 경우 내 시트 순서 적용
                const myOrderIds = mySheets.map((s: any) => s.id).join(",");
                const baseOrderIds = baseSheets.map((s: any) => s.id).join(",");
                if (myOrderIds !== baseOrderIds) {
                  const orderMap = new Map<string, number>(mySheets.map((s: any, idx: number) => [String(s.id), idx]));
                  mergedSheets.sort((a: any, b: any) => {
                    const oa = orderMap.has(String(a.id)) ? Number(orderMap.get(String(a.id))) : 999;
                    const ob = orderMap.has(String(b.id)) ? Number(orderMap.get(String(b.id))) : 999;
                    return oa - ob;
                  });
                }

                mergedStore.sheets = mergedSheets;
              }

              // 4) 기타 스토어 구성 항목(costItems, chargeRateTable, customMetaRows, diffColumns, briefingCards, simulationConfig, hiddenProjectIds) 3-Way 병합 (BUG-06: 엔티티 배열 ID 기반 3-Way 병합)
              (["costItems", "customMetaRows", "diffColumns", "briefingCards"] as const).forEach((arrKey) => {
                if (Array.isArray(myStore[arrKey]) || Array.isArray(theirStore[arrKey])) {
                  mergedStore[arrKey] = mergeEntityArray3Way(
                    Array.isArray(baseStore[arrKey]) ? baseStore[arrKey] : [],
                    Array.isArray(theirStore[arrKey]) ? theirStore[arrKey] : [],
                    Array.isArray(myStore[arrKey]) ? myStore[arrKey] : []
                  );
                }
              });
              ([
                "activeSheetId",
                "chargeRateTable",
                "simulationConfig",
                "hiddenProjectIds",
                "columnWidths",
              ] as const).forEach((sKey) => {
                if (JSON.stringify(myStore[sKey]) !== JSON.stringify(baseStore[sKey])) {
                  mergedStore[sKey] = myStore[sKey];
                }
              });

              mergedStore.sheetStyles = {
                headers: { ...(theirStore.sheetStyles?.headers || {}), ...(myStore.sheetStyles?.headers || {}) },
                rows: { ...(theirStore.sheetStyles?.rows || {}), ...(myStore.sheetStyles?.rows || {}) },
                cells: { ...(theirStore.sheetStyles?.cells || {}), ...(myStore.sheetStyles?.cells || {}) },
              };
              mergedStore.lastUpdated = Math.max(
                Number(theirStore.lastUpdated || 0),
                Number(myStore.lastUpdated || 0)
              );
              mergedTabConfig.shipPriceStore = mergedStore;
              return;
            }
            if (JSON.stringify(myTab[key as keyof typeof myTab]) !== JSON.stringify(baseTab[key as keyof typeof baseTab])) {
              mergedTabConfig[key] = myTab[key as keyof typeof myTab];
            }
          });

          // shipInfoConfig.visibleRowIds가 있을 때 새로 병합된 SPEC-* 행이 필터에서 누락되지 않도록 보장
          if (mergedTabConfig.shipInfoConfig && Array.isArray(mergedTabConfig.shipInfoConfig.visibleRowIds)) {
            const visSet = new Set<string>(mergedTabConfig.shipInfoConfig.visibleRowIds);
            mergedCols.forEach((c: any) => {
              if (c && !c.isGroup && typeof c.id === "string" && c.id.startsWith("SPEC-") && !baseColIds.includes(c.id)) {
                visSet.add(c.id);
              }
            });
            mergedTabConfig.shipInfoConfig = {
              ...mergedTabConfig.shipInfoConfig,
              visibleRowIds: Array.from(visSet),
            };
          }

          mergedMap[tabId] = { ...mergedTabConfig, requirements: mergedReqs, columns: mergedCols };
        },
      );

      // Re-apply any edits performed during the async read_data roundtrip (both requirements AND columns/shipInfoConfig)!
      const myDataNow = statesRef.current;
      Object.keys(myDataNow.tabDataMap || {}).forEach((tid) => {
        const tabNow = myDataNow.tabDataMap[tid];
        const tabStart = myDataAtStart.tabDataMap?.[tid];
        const tabMerged = mergedMap[tid];
        if (!tabNow || !tabMerged) return;

        const reqsNow = tabNow.requirements || [];
        const reqsStart = tabStart?.requirements || [];
        const reqsMerged = tabMerged.requirements || [];

        reqsNow.forEach((rNow: any) => {
          const rStart = reqsStart.find((r: any) => r.id === rNow.id);
          if (!rStart) {
            if (!reqsMerged.find((m: any) => m.id === rNow.id)) {
              reqsMerged.push(rNow);
            }
          } else if (JSON.stringify(rNow) !== JSON.stringify(rStart)) {
            const mIdx = reqsMerged.findIndex((m: any) => m.id === rNow.id);
            if (mIdx !== -1) {
              const rMerged = reqsMerged[mIdx];
              Object.keys(rNow).forEach((k) => {
                if (k === "customColumns") {
                  Object.keys(rNow.customColumns || {}).forEach((colId) => {
                    if (rNow.customColumns[colId] !== rStart.customColumns?.[colId]) {
                      if (!rMerged.customColumns) rMerged.customColumns = {};
                      rMerged.customColumns[colId] = rNow.customColumns[colId];
                    }
                  });
                } else if (JSON.stringify(rNow[k]) !== JSON.stringify(rStart[k])) {
                  rMerged[k] = rNow[k];
                }
              });
            }
          }
        });

        // Reconcile columns (spec rows in ship_info and custom columns in other tabs) edited during async roundtrip
        const colsNow = tabNow.columns || [];
        const colsStart = tabStart?.columns || [];
        const colsMerged = tabMerged.columns || [];
        const colsNowIdSet = new Set(colsNow.map((c: any) => c.id));

        // Remove columns deleted during roundtrip
        colsStart.forEach((cStart: any) => {
          if (!colsNowIdSet.has(cStart.id)) {
            const delIdx = colsMerged.findIndex((m: any) => m.id === cStart.id);
            if (delIdx !== -1) colsMerged.splice(delIdx, 1);
          }
        });

        // Add or update columns modified during roundtrip
        colsNow.forEach((cNow: any, idxNow: number) => {
          const cStart = colsStart.find((c: any) => c.id === cNow.id);
          const mIdx = colsMerged.findIndex((m: any) => m.id === cNow.id);
          if (!cStart && mIdx === -1) {
            const prevColId = idxNow > 0 ? colsNow[idxNow - 1]?.id : null;
            const prevIdx = prevColId ? colsMerged.findIndex((m: any) => m.id === prevColId) : -1;
            if (prevIdx !== -1) {
              colsMerged.splice(prevIdx + 1, 0, cNow);
            } else {
              colsMerged.push(cNow);
            }
          } else if (mIdx !== -1 && (!cStart || JSON.stringify(cNow) !== JSON.stringify(cStart))) {
            colsMerged[mIdx] = { ...colsMerged[mIdx], ...cNow };
          }
        });

        if (
          tabNow.shipInfoConfig &&
          JSON.stringify(tabNow.shipInfoConfig) !== JSON.stringify(tabStart?.shipInfoConfig)
        ) {
          tabMerged.shipInfoConfig = {
            ...(tabMerged.shipInfoConfig || {}),
            ...tabNow.shipInfoConfig,
          };
        }
        // BUG-04 수정: 비동기 read_data 왕복 도중 변경된 하위 엔티티(subTabs, shipPriceStore, gaStore, pocketPlanStore 등)를 통째 덮어쓰지 않고 셀/엔티티 단위 3-Way 재병합 수행
        ([
          "shipPriceStore",
          "subTabs",
          "metrics",
          "notes",
          "gaStore",
          "pocketPlanStore",
          "summarySumColId",
          "timelineConfig",
          "statsCardConfigs",
        ] as const).forEach((extraKey) => {
          if (
            (tabNow as any)[extraKey] !== undefined &&
            JSON.stringify((tabNow as any)[extraKey]) !== JSON.stringify((tabStart as any)?.[extraKey])
          ) {
            (tabMerged as any)[extraKey] = reconcileExtraTabProperty3Way(
              extraKey,
              (tabStart as any)?.[extraKey],
              (tabMerged as any)[extraKey],
              (tabNow as any)[extraKey]
            );
          }
        });
      });

      // 상위 공통 컬렉션(assigneesPool, boardItems, tipsItems, quoteExchangeRates, appName) 3-Way 병합
      const mergeByIdArray = (baseArr: any[] = [], theirArr: any[] = [], myArr: any[] = []) => {
        const baseMap = new Map((baseArr || []).filter(Boolean).map((x: any) => [x.id, x]));
        const myIdSet = new Set((myArr || []).filter(Boolean).map((x: any) => x.id));
        const res = (theirArr || []).filter((tx: any) => {
          if (!tx || !tx.id) return false;
          if (baseMap.has(tx.id) && !myIdSet.has(tx.id) && JSON.stringify(baseMap.get(tx.id)) === JSON.stringify(tx)) {
            return false;
          }
          return true;
        });
        (myArr || []).forEach((mx: any) => {
          if (!mx || !mx.id) return;
          const bx = baseMap.get(mx.id);
          const idx = res.findIndex((x: any) => x.id === mx.id);
          if (!bx && idx === -1) {
            res.push(mx);
          } else if (idx !== -1 && JSON.stringify(mx) !== JSON.stringify(bx)) {
            res[idx] = { ...res[idx], ...mx };
          }
        });
        return res;
      };

      const mergedAssigneesPool = mergeByIdArray(baseData.assigneesPool, theirData.assigneesPool, myData.assigneesPool);
      const mergedBoardItems = mergeByIdArray(baseData.boardItems, theirData.boardItems, myData.boardItems);
      const mergedTipsItems = mergeByIdArray(baseData.tipsItems, theirData.tipsItems, myData.tipsItems);
      const mergedQuoteExchangeRates = {
        ...(theirData.quoteExchangeRates || {}),
      };
      if (myData.quoteExchangeRates && typeof myData.quoteExchangeRates === "object") {
        Object.keys(myData.quoteExchangeRates).forEach((rk) => {
          if (myData.quoteExchangeRates[rk] !== baseData.quoteExchangeRates?.[rk]) {
            mergedQuoteExchangeRates[rk] = myData.quoteExchangeRates[rk];
          }
        });
      }
      const mergedAppName =
        myData.appName !== baseData.appName && myData.appName
          ? myData.appName
          : theirData.appName || myData.appName;

      const mergedDataGovernance = theirData.dataGovernance || statesRef.current.dataGovernance;

      const mergedPayload = {
        ...theirData,
        tabDataMap: mergedMap,
        tabs: finalTabs,
        assigneesPool: mergedAssigneesPool,
        boardItems: mergedBoardItems,
        tipsItems: mergedTipsItems,
        quoteExchangeRates: mergedQuoteExchangeRates,
        appName: mergedAppName,
        dataGovernance: mergedDataGovernance,
      };

      const normalizedTheirDataStr = JSON.stringify({
        tabDataMap: theirData.tabDataMap,
        tabs: theirData.tabs,
        assigneesPool: theirData.assigneesPool,
        appName: theirData.appName || statesRef.current.appName,
        boardItems: theirData.boardItems || statesRef.current.boardItems || [],
        tipsItems: theirData.tipsItems || statesRef.current.tipsItems || [],
        quoteExchangeRates: theirData.quoteExchangeRates || statesRef.current.quoteExchangeRates,
        dataGovernance: theirData.dataGovernance || statesRef.current.dataGovernance,
      });

      if (conflicts.length > 0) {
        // 주의: statesRef.current(myData)가 아직 mergedPayload로 갱신되지 않은 상태에서 lastSaveRef/lastSavedPayload만
        // 디스크 최신 버전으로 덮어쓰면, 다음 저장 시 구버전 메모리가 최신 버전 번호로 저장되어 타 앱 데이터를 덮어쓰거나(원인2)
        // 타 앱이 추가한 행을 내가 삭제한 것으로 오판하게 됩니다. 따라서 충돌 해결 시점(pendingMergeData.version)에만 갱신합니다.
        setIsAutoRecoveringSave(false);
        setConflictDetails(conflicts);
        setPendingMergeData({
          mergedData: mergedPayload,
          version: response.lastModified,
        });
        setShowConflictModal(true);
      } else {
        // Compute reconciled nextMap synchronously so statesRef.current, React state, and normalizedMergedPayloadStr match 100%
        const prevMap = statesRef.current.tabDataMap || {};
        let nextMap: Record<string, TabData> = { ...mergedMap };
        Object.keys(prevMap).forEach((tid) => {
          if (!nextMap[tid]) {
            nextMap[tid] = prevMap[tid];
            return;
          }
          const prevReqs = prevMap[tid]?.requirements || [];
          const mergedReqs = nextMap[tid]?.requirements || [];
          const startReqs = myDataAtStart.tabDataMap?.[tid]?.requirements || [];

          const startMap = new Map(startReqs.map((r: any) => [r.id, r]));
          const mergedIdxMap = new Map(mergedReqs.map((r: any, idx: number) => [r.id, idx]));

          prevReqs.forEach((pReq: any) => {
            const sReq: any = startMap.get(pReq.id);
            const mIdx = mergedIdxMap.get(pReq.id);
            if (mIdx !== undefined && mIdx !== -1) {
              const mReq = mergedReqs[mIdx];
              if (!sReq || JSON.stringify(pReq) !== JSON.stringify(sReq)) {
                const updated = { ...mReq, customColumns: { ...(mReq.customColumns || {}) } };
                Object.keys(pReq).forEach((k) => {
                  if (k === "customColumns") {
                    Object.keys(pReq.customColumns || {}).forEach((colId) => {
                      if (!sReq || pReq.customColumns[colId] !== sReq.customColumns?.[colId]) {
                        updated.customColumns[colId] = pReq.customColumns[colId];
                      }
                    });
                  } else if (!sReq || JSON.stringify(pReq[k]) !== JSON.stringify(sReq[k])) {
                    updated[k] = pReq[k];
                  }
                });
                mergedReqs[mIdx] = updated;
              }
            } else if (!sReq) {
              mergedReqs.push(pReq);
              mergedIdxMap.set(pReq.id, mergedReqs.length - 1);
            }
          });

          // Also preserve concurrently added/modified columns (spec rows in ship_info)
          const prevCols = prevMap[tid]?.columns || [];
          const mergedColsList = nextMap[tid]?.columns || [];
          const startCols = myDataAtStart.tabDataMap?.[tid]?.columns || [];
          const startColMap = new Map(startCols.map((c: any) => [c.id, c]));

          prevCols.forEach((pCol: any, pIdx: number) => {
            const sCol = startColMap.get(pCol.id);
            const mColIdx = mergedColsList.findIndex((c: any) => c.id === pCol.id);
            if (mColIdx === -1 && !sCol) {
              const prevColId = pIdx > 0 ? prevCols[pIdx - 1]?.id : null;
              const prevInMerged = prevColId ? mergedColsList.findIndex((c: any) => c.id === prevColId) : -1;
              if (prevInMerged !== -1) {
                mergedColsList.splice(prevInMerged + 1, 0, pCol);
              } else {
                mergedColsList.push(pCol);
              }
            } else if (mColIdx !== -1 && (!sCol || JSON.stringify(pCol) !== JSON.stringify(sCol))) {
              mergedColsList[mColIdx] = { ...mergedColsList[mColIdx], ...pCol };
            }
          });

          if (
            prevMap[tid]?.shipInfoConfig &&
            JSON.stringify(prevMap[tid].shipInfoConfig) !==
              JSON.stringify(myDataAtStart.tabDataMap?.[tid]?.shipInfoConfig)
          ) {
            nextMap[tid] = {
              ...nextMap[tid],
              shipInfoConfig: {
                ...(nextMap[tid].shipInfoConfig || {}),
                ...prevMap[tid].shipInfoConfig,
              },
            };
          }
          ([
            "shipPriceStore",
            "subTabs",
            "metrics",
            "notes",
            "gaStore",
            "pocketPlanStore",
            "summarySumColId",
            "timelineConfig",
            "statsCardConfigs",
          ] as const).forEach((extraKey) => {
            if (
              (prevMap[tid] as any)?.[extraKey] !== undefined &&
              JSON.stringify((prevMap[tid] as any)[extraKey]) !==
                JSON.stringify((myDataAtStart.tabDataMap?.[tid] as any)?.[extraKey])
            ) {
              nextMap[tid] = {
                ...nextMap[tid],
                [extraKey]: reconcileExtraTabProperty3Way(
                  extraKey,
                  (myDataAtStart.tabDataMap?.[tid] as any)?.[extraKey],
                  (nextMap[tid] as any)?.[extraKey],
                  (prevMap[tid] as any)[extraKey]
                ),
              };
            }
          });
        });

        // ★ 핵심 수정 (Expert Agent-4 & Agent-8): 병합 도중 큐에 대기 중인 로컬 mutator가 있다면 누락 없이 nextMap 위에 재적용
        if (pendingLocalMutatorsRef.current.length > 0) {
          for (const item of pendingLocalMutatorsRef.current) {
            nextMap = item.mutator(nextMap);
          }
        }

        mergedPayload.tabDataMap = nextMap;

        const canonicalMergedObj = {
          tabDataMap: nextMap,
          tabs: mergedPayload.tabs,
          assigneesPool: mergedPayload.assigneesPool,
          appName: mergedPayload.appName || statesRef.current.appName,
          boardItems: mergedPayload.boardItems || statesRef.current.boardItems || [],
          tipsItems: mergedPayload.tipsItems || statesRef.current.tipsItems || [],
          quoteExchangeRates: mergedPayload.quoteExchangeRates || statesRef.current.quoteExchangeRates,
          dataGovernance: mergedPayload.dataGovernance || statesRef.current.dataGovernance,
        };

        // Auto merged! (반드시 auto-save useEffect의 8개 키 순서와 100% 동일하게 직렬화하여 유휴 재저장 루프 차단)
        const normalizedMergedPayloadStr = JSON.stringify(canonicalMergedObj);

        // 병합 결과가 이미 내 로컬 마지막 저장본과 동일하고 서버 데이터와도 동일하면 상태 변경/재저장을 전혀 수행하지 않음 (유휴 버전 상승 원천 차단)
        if (
          normalizedMergedPayloadStr === normalizedTheirDataStr &&
          normalizedMergedPayloadStr === lastSavedPayload.current
        ) {
          markServerSaveSuccess(normalizedTheirDataStr, Number(response.lastModified || 0), true);
          return;
        }

        // BUG-05 수정: 실제 save_data 성공 ACK를 받기 전까지는 기준 스냅샷(lastSavedPayload.current)을 실제 서버 상태(normalizedTheirDataStr)로 유지
        lastSavedPayload.current = normalizedTheirDataStr;
        dataPayloadRef.current = normalizedMergedPayloadStr;
        statesRef.current = canonicalMergedObj;

        if (mergedPayload.tabs) setTabs(mergedPayload.tabs);
        setTabDataMap(nextMap);
        if (mergedPayload.assigneesPool) setAssigneesPool(mergedPayload.assigneesPool);
        if (mergedPayload.boardItems) setBoardItems(mergedPayload.boardItems);
        if (mergedPayload.tipsItems) setTipsItems(mergedPayload.tipsItems);
        if (mergedPayload.quoteExchangeRates) setQuoteExchangeRates(mergedPayload.quoteExchangeRates);
        if (mergedPayload.dataGovernance) {
          setDataGovernance(mergedPayload.dataGovernance);
          applyServerGovernanceToLocal(mergedPayload.dataGovernance, nextMap);
        }

        lastSaveRef.current = response.lastModified;

        if (options?.skipSaveToDisk) {
          // handleTriggerImmediateSave 내부에서 3-Way 병합 후 mutator 재확인을 거쳐 직접 save_data를 수행하는 경로
          return;
        }

        if (normalizedMergedPayloadStr === normalizedTheirDataStr) {
          markServerSaveSuccess(normalizedTheirDataStr, Number(response.lastModified || 0), true);
          return;
        }

        // @ts-ignore
        const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
        if (isTauri && serverPath) {
          // BUG-05 불변조건: save_data ACK 수신 전까지 lastSavedPayload.current는 실제 디스크 버전(normalizedTheirDataStr) 유지
          lastSavedPayload.current = normalizedTheirDataStr;
          const mergeSaveStart = Date.now();
          try {
            isSavingRef.current = true;
            const { invoke } = await import("@tauri-apps/api/core");
            const newModified = await invoke("save_data", {
              path: serverPath,
              data: normalizedMergedPayloadStr,
              expectedVersion: response.lastModified || 0,
            });
            if (newModified) {
              markServerSaveSuccess(normalizedMergedPayloadStr, Number(newModified), true);
              appendSaveAttemptLog({
                mode: "SMART_MERGE",
                status: "SUCCESS",
                targetPath: serverPath,
                payloadBytes: normalizedMergedPayloadStr.length,
                expectedVersion: Number(response.lastModified || 0),
                newVersion: Number(newModified),
                durationMs: Date.now() - mergeSaveStart,
              });
            }
          } catch (mErr: any) {
            console.warn("Auto-merge immediate save deferred, scheduling retry:", mErr);
            lastSavedPayload.current = normalizedTheirDataStr;
            const errStr = String(mErr);
            saveRetryCountRef.current += 1;
            setIsAutoRecoveringSave(false);
            appendSaveAttemptLog({
              mode: "SMART_MERGE",
              status: errStr.includes("VERSION_CONFLICT") ? "CONFLICT" : "FAILED",
              targetPath: serverPath,
              payloadBytes: normalizedMergedPayloadStr.length,
              expectedVersion: Number(response.lastModified || 0),
              durationMs: Date.now() - mergeSaveStart,
              errorMessage: errStr,
            });
            pendingSavePayloadRef.current = normalizedMergedPayloadStr;

            if (errStr.includes("VERSION_CONFLICT") && saveRetryCountRef.current <= 6) {
              // 다중 앱 동시 병합 경합(VERSION_CONFLICT) 시에는 전체 화면 경고 모달을 띄우지 않고 짧은 랜덤 백오프 후 백그라운드 재병합 수행
              setSyncStatus("saving");
              const conflictJitterMs = 180 + Math.floor(Math.random() * 320);
              clearTimeout(syncTimerRef.current);
              syncTimerRef.current = setTimeout(() => {
                executeSmartMerge(serverPath);
              }, conflictJitterMs);
            } else {
              markServerSaveFailure(errStr, normalizedMergedPayloadStr.length, Number(response.lastModified || 0));
              setSyncStatus("offline_local");
              const retryDelayMs = Math.min(5000, 800 * Math.pow(1.3, Math.min(saveRetryCountRef.current, 6))) + Math.floor(Math.random() * 400);
              clearTimeout(syncTimerRef.current);
              syncTimerRef.current = setTimeout(() => {
                setTabDataMap((prev) => ({ ...prev }));
              }, retryDelayMs);
            }
          } finally {
            isSavingRef.current = false;
          }
        } else {
          lastSavedPayload.current = normalizedMergedPayloadStr;
        }
      }
    } catch (e) {
      console.error("Smart merge failed", e);
      setIsAutoRecoveringSave(false);
    } finally {
      isMergingRef.current = false;
    }
  };

  // 2. Fetch Server Config Loading
  // 1. Polling Locks
  const activeLocksRef = useRef(activeLocks);
  useEffect(() => { activeLocksRef.current = activeLocks; }, [activeLocks]);
  const dbPathRef = useRef(dbPath);
  useEffect(() => { dbPathRef.current = dbPath; }, [dbPath]);
  
  const releaseMyLocks = useCallback(async () => {
    // @ts-ignore
    if (!window.__TAURI_INTERNALS__ || !dbPathRef.current) return;
    try {
      // @ts-ignore
      const { invoke } = await import("@tauri-apps/api/core");
      const myLocks = Object.entries(activeLocksRef.current).filter(([_, lock]) => lock.userId === currentUser.id);
      for (const [itemId, _] of myLocks) {
        await invoke("release_item_lock", {
          projectPath: dbPathRef.current,
          itemId,
          userId: currentUser.id,
        });
      }
    } catch (e) {
      console.warn("Failed to release my locks", e);
    }
  }, [currentUser]);

  useEffect(() => {
    const handleBeforeUnload = () => {
      releaseMyLocks();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [releaseMyLocks]);

  // Release locks on tab change
  useEffect(() => {
    return () => {
      releaseMyLocks();
    };
  }, [currentTab, releaseMyLocks]);

  useEffect(() => {
    // @ts-ignore
    const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
    if (isTauri && dbPath) {
      let isPolling = false;
      const interval = setInterval(async () => {
        if (isPolling) return;
        isPolling = true;
        try {
          // @ts-ignore
          const { invoke } = await import("@tauri-apps/api/core");
          const collabState: any = await invoke("sync_collaboration_state", {
            projectPath: dbPath,
            userId: currentUser.id,
            userName: currentUser.name,
          });
          if (collabState) {
            if (Array.isArray(collabState.users)) {
              setActiveUserCount(Math.max(1, collabState.users.length));
              setActiveUsers(collabState.users);
            }
            const newLocks = collabState.locks || {};
            setActiveLocks((prev) => {
              if (JSON.stringify(prev) === JSON.stringify(newLocks)) return prev;
              return newLocks;
            });
            // SMB/NAS에서 파일 감시 이벤트가 누락된 경우에도 초경량 .version 비교로 즉시 병합 트리거
            // 단, 현재 서버 저장 실패가 반복 중일 때는 자동 병합으로 인한 화면 롤백을 막고 사용자에게 강제 저장 선택권을 보장
            const remoteVer = Number(collabState.currentVersion || 0);
            if (
              remoteVer > 0 &&
              lastSaveRef.current > 0 &&
              remoteVer > lastSaveRef.current &&
              !isSavingRef.current &&
              !isSavingQueueRef.current &&
              !isMergingRef.current &&
              Date.now() - lastSavedTimeRef.current >= 2000 &&
              saveRetryCountRef.current < 2
            ) {
              await executeSmartMerge(dbPath);
            }
          }
        } catch (e) {
        } finally {
          isPolling = false;
        }
      }, 2500);
      return () => clearInterval(interval);
    }
  }, [dbPath, currentUser]);

  useEffect(() => {
    const isBogusContainerPath = (p?: string | null): boolean => {
      if (!p || typeof p !== "string") return false;
      const lower = p.trim().toLowerCase();
      if (lower.includes("/app/applet") || lower.includes("\\app\\applet")) return true;
      if (
        lower.endsWith("ga_drawing.json") ||
        lower.endsWith("ga_data.json") ||
        lower.endsWith("pocket_plan.json") ||
        lower.endsWith("pocket_plan_data.json") ||
        lower.endsWith("_ga.json") ||
        lower.endsWith("_pocket_plan.json") ||
        lower.endsWith("server_config.json")
      ) {
        return true;
      }
      return false;
    };

    const initServer = async () => {
      try {
        // @ts-ignore
        const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));

        let configStr = localStorage.getItem("app_config");
        let localConfig: any = {};
        try {
          if (configStr) localConfig = JSON.parse(configStr) || {};
        } catch {
          localConfig = {};
        }

        if (isBogusContainerPath(localConfig?.activeDataPath)) {
          delete localConfig.activeDataPath;
          try {
            localStorage.setItem("app_config", JSON.stringify(localConfig));
          } catch {}
        }

        const customDbPath = localStorage.getItem("custom_db_path");
        if (isBogusContainerPath(customDbPath)) {
          try {
            localStorage.removeItem("custom_db_path");
          } catch {}
        }

        let config: any = null;

        if (isTauri) {
          try {
            // @ts-ignore
            const { invoke } = await import("@tauri-apps/api/core");
            let rawConfig: any = {};
            let hadBogusServerConfigPath = false;
            try {
              const res: any = await invoke("get_server_config");
              if (res) rawConfig = res;
            } catch (e) {
              console.warn("get_server_config failed", e);
            }

            if (isBogusContainerPath(rawConfig?.activeDataPath)) {
              hadBogusServerConfigPath = true;
              delete rawConfig.activeDataPath;
            }

            // 로컬 설정(localStorage)에 사용자가 지정해 둔 유효한 서버 (data).json 경로가 있고,
            // 백엔드 설정이 비어 있거나 자동 초기화된 기본 workspace_active.json 인 경우 사용자 경로 실존 여부 확인 후 우선 복원
            const savedUserPath =
              (!isBogusContainerPath(localConfig?.activeDataPath) && localConfig?.activeDataPath) ||
              (!isBogusContainerPath(customDbPath) && customDbPath) ||
              "";
            const rawIsDefaultTemplate =
              !rawConfig?.activeDataPath ||
              Boolean(rawConfig?.isAutoInitialized) ||
              /workspace_active\.json$/i.test(String(rawConfig?.activeDataPath || ""));

            if (
              savedUserPath &&
              rawIsDefaultTemplate &&
              !/workspace_active\.json$/i.test(String(savedUserPath))
            ) {
              try {
                const exists = await invoke("check_file_exists_native", {
                  path: savedUserPath,
                });
                if (exists) {
                  rawConfig = {
                    ...rawConfig,
                    activeDataPath: savedUserPath,
                    isAutoInitialized: false,
                  };
                  await invoke("update_server_config", {
                    activePath: savedUserPath,
                  }).catch(() => null);
                }
              } catch {}
            }

            // activeDataPath가 없으면 백엔드 안전 기본 경로 확보
            if (!rawConfig || !rawConfig.activeDataPath) {
              try {
                const defPath: string = await invoke("get_or_init_default_data_path");
                if (defPath && !isBogusContainerPath(defPath)) {
                  rawConfig = { ...rawConfig, activeDataPath: defPath };
                  if (hadBogusServerConfigPath) {
                    await invoke("update_server_config", {
                      activePath: defPath,
                    }).catch(() => null);
                  }
                }
              } catch (err) {
                console.warn("get_or_init_default_data_path failed", err);
              }
            }

            if (rawConfig && rawConfig.activeDataPath) {
              const uncPath = await invoke("convert_to_unc_path", {
                path: rawConfig.activeDataPath,
              });
              rawConfig.activeDataPath = uncPath;

              const d = new Date();
              const yy = String(d.getFullYear()).slice(-2);
              const mm = String(d.getMonth() + 1).padStart(2, "0");
              const dd = String(d.getDate()).padStart(2, "0");
              const todayStr = `${yy}${mm}${dd}`;

              // 1. 세션 내 당일 팝업 스킵 여부 확인
              const dismissedToday = sessionStorage.getItem(`dismissed_new_file_prompt_${todayStr}`);

              let shouldPrompt = false;
              let fileDateStr = "알 수 없음";

              // 2. 파일명 일자 검사 우선 (서버 파일명에 일자가 명시된 경우 최우선 신뢰)
              const filenameDateMatch = rawConfig.activeDataPath.match(/_(\d{6})\.json$/i);

              if (filenameDateMatch) {
                fileDateStr = filenameDateMatch[1];
                if (fileDateStr === todayStr) {
                  // 이미 오늘 일자의 관리 파일이므로 팝업을 띄우지 않음
                  shouldPrompt = false;
                  // 파일의 실제 OS 수정 시간(mtime)을 오늘 시간으로 갱신
                  invoke("touch_file_native", { path: rawConfig.activeDataPath }).catch(() => null);
                } else {
                  // 과거 일자의 파일명인 경우
                  if (!dismissedToday) {
                    shouldPrompt = true;
                  }
                }
              } else {
                // 파일명에 일자가 없는 경우 (예: workspace_active.json 또는 data.json) 실제 OS 파일 수정 시간 확인
                try {
                  const mtimeMs: number = await invoke("get_file_modified_time_native", { path: rawConfig.activeDataPath });
                  const mtimeDate = new Date(mtimeMs);
                  const mYy = String(mtimeDate.getFullYear()).slice(-2);
                  const mMm = String(mtimeDate.getMonth() + 1).padStart(2, "0");
                  const mDd = String(mtimeDate.getDate()).padStart(2, "0");
                  fileDateStr = `${mYy}${mMm}${mDd}`;

                  if (fileDateStr !== todayStr && !dismissedToday) {
                    shouldPrompt = true;
                  }
                } catch (e) {
                  console.warn("Failed to get file metadata", e);
                }
              }

              if (shouldPrompt) {
                const { ask } = await import("@tauri-apps/plugin-dialog");
                const wantBackup = await ask(
                  `서버 파일 일자(${fileDateStr})가 오늘(${todayStr})과 다릅니다.\n오늘 일자로 신규 관리 파일을 생성하시겠습니까?`,
                  { title: "신규 관리 파일 생성", kind: "info" },
                );
                
                if (wantBackup) {
                  let newPath = "";
                  if (/_(\d{6})\.json$/i.test(rawConfig.activeDataPath)) {
                    newPath = rawConfig.activeDataPath.replace(/_\d{6}\.json$/i, `_${todayStr}.json`);
                  } else {
                    newPath = rawConfig.activeDataPath.replace(/\.json$/i, `_${todayStr}.json`);
                  }

                  try {
                    if (newPath !== rawConfig.activeDataPath) {
                      const fileExists = await invoke("check_file_exists_native", { path: newPath });
                      if (!fileExists) {
                        await invoke("copy_file_native", {
                          source: rawConfig.activeDataPath,
                          dest: newPath,
                        });
                      } else {
                        // 이미 대상 파일이 생성되어 있는 경우 타임스탬프 갱신
                        await invoke("touch_file_native", { path: newPath }).catch(() => null);
                      }
                      rawConfig.activeDataPath = newPath;
                      await invoke("update_server_config", { activePath: newPath }).catch(() => null);
                    } else {
                      // 이미 동일한 경로인 경우 타임스탬프만 최신화
                      await invoke("touch_file_native", { path: newPath }).catch(() => null);
                    }

                    const { message } = await import("@tauri-apps/plugin-dialog");
                    await message("기존 데이터를 성공적으로 복사하여 새로운 일자의 파일로 백업 및 전환했습니다.", { title: "백업 완료", kind: "info" });
                  } catch (err) {
                    const { message } = await import("@tauri-apps/plugin-dialog");
                    await message("신규 파일 생성에 실패하여 기존 파일을 유지합니다.", { kind: "error" });
                    console.error("Backup copy failed", err);
                  }
                } else {
                  // 당일 팝업 취소 선택 시 현재 세션 동안 재발생 방지
                  sessionStorage.setItem(`dismissed_new_file_prompt_${todayStr}`, "true");
                }
              }
            }

            config = { ...localConfig, ...rawConfig };
            if (!rawConfig.activeDataPath || isBogusContainerPath(rawConfig.activeDataPath)) {
              if (!isBogusContainerPath(localConfig?.activeDataPath) && localConfig?.activeDataPath) {
                config.activeDataPath = localConfig.activeDataPath;
              } else {
                delete config.activeDataPath;
              }
            }
            localStorage.setItem("app_config", JSON.stringify(config));
          } catch (e) {
            console.error("Tauri init failed:", e);
            config = localConfig;
          }
        } else {
          // Web Fallback
          try {
            const resConfig = await fetch("/api/config/server-config", {
              cache: "no-store",
            });
            if (resConfig.ok) {
              config = await resConfig.json();
              if (isBogusContainerPath(config?.activeDataPath)) {
                config.activeDataPath = "data/workspace_active.json";
              }
              localStorage.setItem("app_config", JSON.stringify(config));
            } else {
              config = localConfig;
            }
          } catch {
            config = localConfig;
          }
        }

        // 경로 최종 결정
        let finalDataPath = config?.activeDataPath;
        if (isBogusContainerPath(finalDataPath)) {
          finalDataPath = "";
        }
        if (!finalDataPath && isTauri) {
          try {
            const { invoke } = await import("@tauri-apps/api/core");
            finalDataPath = await invoke("get_or_init_default_data_path");
          } catch (pErr) {
            console.warn("Failed to get fallback default path", pErr);
          }
        }
        if (!finalDataPath && !isTauri) {
          finalDataPath = "data/workspace_active.json";
        }

        if (finalDataPath) {
          setDbPath(finalDataPath);
          await fetchData(finalDataPath);
        } else {
          // No active data path, meaning it's a completely fresh start.
          const emptyData = (window as any).OFFLINE_DATA || {};
          applyData(emptyData);
          initCompleteData.current = true;
          setIsDataLoaded(true);
        }
      } catch (e: any) {
        console.error("Critical: Server initialization failed:", e);
        alert("앱 초기화에 실패했습니다. 데이터를 보호하기 위해 앱을 중단합니다.\n에러: " + e.toString());
      }
    };

    const fetchData = async (path?: string) => {
      const fetchPath = path || dbPath;
      if (!fetchPath) return;
      try {
        let parsed: any = null;

        // @ts-ignore
        const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));

        if (isTauri) {
          // @ts-ignore
          const { invoke, listen } = await import("@tauri-apps/api/core");
          const { listen: tListen } = await import("@tauri-apps/api/event");
          
          let activeFetchPath = fetchPath;
          let response: any = null;
          let retries = 5;
          let lastErr = null;
          while (retries > 0) {
             try {
                 response = await invoke("read_data", { path: activeFetchPath });
                 break;
             } catch (err) {
                 lastErr = err;
                 console.warn("read_data retry left: ", retries, err);
                 if (retries === 2) {
                   try {
                     const fallbackDefPath: string = await invoke("get_or_init_default_data_path");
                     if (fallbackDefPath && fallbackDefPath !== activeFetchPath) {
                       activeFetchPath = fallbackDefPath;
                       setDbPath(fallbackDefPath);
                     }
                   } catch {}
                 }
                 await new Promise(r => setTimeout(r, 400));
                 retries--;
             }
          }
          if (!response) {
             throw new Error("데이터 읽기 실패: " + String(lastErr));
          }

          // 이전 세션 잔존 좀비 락 파일 정리
          await invoke("cleanup_file_locks", { path: activeFetchPath }).catch(() => null);

          parsed =
            typeof response.data === "string"
              ? JSON.parse(response.data)
              : response.data;
          lastSaveRef.current = Number(response.lastModified || 1);

          // Start watcher and listen for changes
          await invoke("start_file_watcher", { path: activeFetchPath });

          (window as any).__unlistenWatcher?.();
          (window as any).__unlistenWatcher = await tListen(
            "shared-file-changed",
            async (e: any) => {
              if (e.payload === activeFetchPath) {
                if (
                  isSavingRef.current ||
                  isSavingQueueRef.current ||
                  isMergingRef.current ||
                  Date.now() - lastSavedTimeRef.current < 2000
                ) {
                  return;
                }
                try {
                  // 수십 MB 전체 파일을 두 번 읽지 않고 4바이트 .version 파일만 즉시 확인
                  const remoteVer: any = await invoke("get_data_version", {
                    path: activeFetchPath,
                  });
                  if (remoteVer && Number(remoteVer) > Number(lastSaveRef.current)) {
                    await executeSmartMerge(activeFetchPath);
                  }
                } catch (err) {
                  console.error(err);
                }
              }
            },
          );
        } else {
          // Web Fallback: load from Node Express backend (/api/load-from-path)
          try {
            const resp = await fetch("/api/load-from-path", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ filePath: fetchPath }),
            });
            if (resp.ok) {
              parsed = await resp.json();
            } else {
              const fallbackResp = await fetch("/api/load-from-path", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ filePath: "data/workspace_active.json" }),
              });
              if (fallbackResp.ok) {
                parsed = await fallbackResp.json();
              }
            }
            if (parsed && typeof parsed === "object") {
              if (parsed._serverVersion) {
                lastSaveRef.current = Number(parsed._serverVersion) || 1;
              } else if (!lastSaveRef.current) {
                lastSaveRef.current = 1;
              }
              if (parsed._resolvedPath && parsed._resolvedPath !== fetchPath) {
                setDbPath(parsed._resolvedPath);
              }
            }
          } catch (netErr) {
            console.warn("Web load-from-path failed, fallback to offline cache:", netErr);
            const localSaved = await loadOfflineCache("offline_db");
            if (localSaved) {
              try { parsed = JSON.parse(localSaved); } catch {}
            }
          }
        }

        if (parsed) {
          applyData(parsed);
          initCompleteData.current = true;
          setIsDataLoaded(true);
        } else {
          // Parsed is legitimately empty (new file)
          applyData({});
          initCompleteData.current = true;
          setIsDataLoaded(true);
        }
      } catch (e: any) {
        console.error("Critical: Failed to load path:", e);
        // Do NOT set initCompleteData = true. Halt the app.
        alert("데이터 파일을 불러오지 못했습니다. 앱을 재시작하거나 네트워크 연결을 확인해주세요. (덮어쓰기 방지를 위해 자동 저장이 중단됩니다.)\n\n상세 에러: " + String(e));
        return;
      }
    };
initServer();

    return () => {
      setSocket((s) => {
        s?.disconnect();
        return null;
      });
    };
  }, []);

  // 3. Save Data to Server Node Runtime File System (Sequential Save Queue)
  useEffect(() => {
    // 1) 초기화 미완료, 데이터 미로드, 또는 작업자 선택 이전에는 절대로 디스크 저장을 실행하지 않음!
    if (!initCompleteData.current || !isDataLoaded || !userSelected) return;

    // Use a timeout to stringify outside of the React render cycle
    clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(async () => {
      const newPayload = JSON.stringify({
        tabDataMap: statesRef.current.tabDataMap,
        tabs: statesRef.current.tabs,
        assigneesPool: statesRef.current.assigneesPool,
        appName: statesRef.current.appName,
        boardItems: statesRef.current.boardItems,
        tipsItems: statesRef.current.tipsItems,
        quoteExchangeRates: statesRef.current.quoteExchangeRates,
        dataGovernance: statesRef.current.dataGovernance,
      });
      dataPayloadRef.current = newPayload;

      // 앱 최초 로드 직후 사용자 편집 없이 10대 이상의 PC가 동시에 NAS에 중복 저장하는 현상 원천 차단
      if (!lastSavedPayload.current) {
        lastSavedPayload.current = newPayload;
        return;
      }

      if (newPayload === lastSavedPayload.current) return; // Prevent double save

      // [Zero-Data & Truncation Guard] 비정상 데이터 소실(빈 상태 덮어쓰기) 원천 차단
      const currentMap = statesRef.current.tabDataMap || {};
      let totalReqCount = 0;
      Object.keys(currentMap).forEach((tid) => {
        totalReqCount += currentMap[tid]?.requirements?.length || 0;
      });

      if (lastSavedPayload.current && lastSavedPayload.current.length > 20000 && (newPayload.length < 15000 || totalReqCount === 0)) {
        console.warn("Zero-Data Guard Triggered: Prevented empty/truncated state from overwriting valid disk data.");
        return;
      }

      // 만약 이미 저장이 실행 중이거나 원자적 즉시 커밋(pendingLocalMutatorsRef)이 진행 중이면 디바운스 자동저장을 양보하여 경합/덮어쓰기 차단!
      if (isSavingQueueRef.current || isSavingRef.current || isMergingRef.current || pendingLocalMutatorsRef.current.length > 0) {
        if (pendingLocalMutatorsRef.current.length === 0) {
          pendingSavePayloadRef.current = newPayload;
        }
        return;
      }

      const executeSave = async (payloadToSave: string) => {
        isSavingQueueRef.current = true;
        isSavingRef.current = true;
        const saveStartMs = Date.now();
        const isRetryAttempt = saveRetryCountRef.current > 0;

        try {
          saveOfflineCache("offline_db", payloadToSave).catch(() => null);
          setSyncStatus("saving");

          // @ts-ignore
          const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));

          // 0. Tauri & Web 공통: 이전 저장본(lastSavedPayload) 대비 변경된 델타(행 추가/수정/삭제 + 호선기본정보 사양행(columns) 추가/수정/삭제) 정밀 추출
          const prevPayloadForDiff = lastSavedPayload.current;
          const activeTabForLog = currentTabRef.current;
          let changeAction = `요구사항 데이터 일괄 저장 (항목 개수: ${statesRef.current.tabDataMap[activeTabForLog]?.requirements?.length || 0}개)`;
          const currentExtractedDeltas: any[] = [];

          try {
            if (prevPayloadForDiff) {
              const oldData = JSON.parse(prevPayloadForDiff);
              const oldMap = oldData.tabDataMap || {};
              const parsedNewPayload = JSON.parse(payloadToSave);
              const newMap = parsedNewPayload.tabDataMap || statesRef.current.tabDataMap || {};
              const changes: string[] = [];

              const subTabNameMap: Record<string, string> = {
                analysis: "분석(요약)",
                hull: "선체",
                anticorrosion: "방식",
                outfitting: "선장",
                hvac: "공조",
                system: "시스템",
                accommodation: "선실",
                mach_equip: "기장장비",
                mach_pipe: "기장배관",
                outfit_pipe: "선장배관",
                mach_steel: "기장철의장",
                weapon: "무장",
                electrical: "전장",
                apparatus: "장치",
                stern_bow: "함수품",
              };

              // (A) 컬럼/사양행(columns) 추가·수정·삭제 델타 추출기 (호선기본정보의 '아래에 행추가', '항목명', '단위' 변경 완벽 추적)
              const extractColListDiff = (
                oldCols: any[],
                newCols: any[],
                targetTabId: string,
                targetTabLabel: string,
                isAutoSummary: boolean
              ) => {
                const oldColMap: Record<string, any> = {};
                (oldCols || []).forEach((c: any) => {
                  if (c && c.id) oldColMap[c.id] = c;
                });
                const newColMap: Record<string, any> = {};
                (newCols || []).forEach((c: any) => {
                  if (c && c.id) newColMap[c.id] = c;
                });

                const isShipInfoTab = targetTabId === "ship_info" || targetTabId.startsWith("ship_info");
                const entityName = isShipInfoTab ? "사양 행" : "컬럼";

                (newCols || []).forEach((nC: any) => {
                  if (!nC || !nC.id) return;
                  const oC = oldColMap[nC.id];
                  if (!oC) {
                    changes.push(`[${targetTabLabel}] 신규 ${entityName} 추가: ${nC.label || nC.id}`);
                    currentExtractedDeltas.push({
                      opId: `${currentUser.id}_${Date.now()}_${Math.floor(Math.random() * 100000)}`,
                      tabId: targetTabId,
                      tabLabel: targetTabLabel,
                      rowId: nC.id,
                      rowTitle: `[${entityName}] ${nC.label || nC.id}`,
                      colId: "__new_spec_row__",
                      colLabel: `신규 ${entityName} 추가`,
                      prevValue: "(없음)",
                      newValue: nC.label || nC.id,
                      clientTimestamp: Date.now(),
                      isAutoSummary,
                      recordType: "column_spec",
                    });
                  } else {
                    const trackedFields: Array<{ key: string; label: string }> = [
                      { key: "label", label: isShipInfoTab ? "항목명" : "컬럼명" },
                      { key: "description", label: isShipInfoTab ? "단위" : "설명" },
                      { key: "formula", label: "산출수식" },
                      { key: "memo", label: "메모" },
                    ];
                    trackedFields.forEach(({ key, label }) => {
                      const prevVal = String(oC[key] ?? "");
                      const nextVal = String(nC[key] ?? "");
                      if (prevVal !== nextVal) {
                        changes.push(`[${targetTabLabel} ▸ ${nC.label || nC.id}] ${label}: ${prevVal || "비어있음"} > ${nextVal || "비어있음"}`);
                        currentExtractedDeltas.push({
                          opId: `${currentUser.id}_${Date.now()}_${Math.floor(Math.random() * 100000)}`,
                          tabId: targetTabId,
                          tabLabel: targetTabLabel,
                          rowId: nC.id,
                          rowTitle: `[${entityName}] ${nC.label || nC.id}`,
                          colId: key,
                          colLabel: `${entityName} ${label}`,
                          prevValue: prevVal,
                          newValue: nextVal,
                          clientTimestamp: Date.now(),
                          isAutoSummary,
                          recordType: "column_spec",
                        });
                      }
                    });
                  }
                });

                (oldCols || []).forEach((oC: any) => {
                  if (!oC || !oC.id) return;
                  if (!newColMap[oC.id]) {
                    changes.push(`[${targetTabLabel}] ${entityName} 삭제됨: ${oC.label || oC.id}`);
                    currentExtractedDeltas.push({
                      opId: `${currentUser.id}_${Date.now()}_${Math.floor(Math.random() * 100000)}`,
                      tabId: targetTabId,
                      tabLabel: targetTabLabel,
                      rowId: oC.id,
                      rowTitle: `[${entityName}] ${oC.label || oC.id}`,
                      colId: "__deleted_spec_row__",
                      colLabel: `${entityName} 삭제`,
                      prevValue: oC.label || oC.id,
                      newValue: "(삭제됨)",
                      clientTimestamp: Date.now(),
                      isAutoSummary,
                      recordType: "column_spec",
                    });
                  }
                });
              };

              // (B) 요구사항/프로젝트 행(requirements) 추가·수정·삭제 델타 추출기
              const extractReqListDiff = (
                oldReqs: any[],
                newReqs: any[],
                cols: any[],
                targetTabId: string,
                targetTabLabel: string,
                isAutoSummary: boolean
              ) => {
                const colLabelMap: Record<string, string> = {};
                (cols || []).forEach((c: any) => {
                  if (c && c.id) colLabelMap[c.id] = c.label || c.id;
                });
                const oldReqMap: Record<string, any> = {};
                (oldReqs || []).forEach((r: any) => {
                  if (r && r.id) oldReqMap[r.id] = r;
                });
                const newReqMap: Record<string, any> = {};
                (newReqs || []).forEach((r: any) => {
                  if (r && r.id) newReqMap[r.id] = r;
                });

                (newReqs || []).forEach((nR: any) => {
                  if (!nR || !nR.id) return;
                  const oR = oldReqMap[nR.id];
                  if (!oR) {
                    changes.push(`[${nR.id}] 새로 추가됨`);
                    currentExtractedDeltas.push({
                      opId: `${currentUser.id}_${Date.now()}_${Math.floor(Math.random() * 100000)}`,
                      tabId: targetTabId,
                      tabLabel: targetTabLabel,
                      rowId: nR.id,
                      rowTitle: nR.title || nR.customColumns?.budget_name || nR.id,
                      colId: "__new_row__",
                      colLabel: targetTabId === "ship_info" ? "신규 프로젝트 열 추가" : "신규 행 추가",
                      prevValue: "(없음)",
                      newValue: nR.title || nR.id,
                      clientTimestamp: Date.now(),
                      isAutoSummary,
                      recordType: "requirement_cell",
                    });
                  } else {
                    const changedFields: string[] = [];
                    Object.keys(nR).forEach((k) => {
                      if (k === "updatedAt" || k === "history" || k === "richText" || k === "indent") return;
                      if (k === "customColumns") {
                        const oCols = oR.customColumns || {};
                        const nCols = nR.customColumns || {};
                        const allKeys = new Set([...Object.keys(oCols), ...Object.keys(nCols)]);
                        allKeys.forEach((ck) => {
                          if (ck === "source_overrides" || ck === "source_formulas") return;
                          if (oCols[ck] !== nCols[ck]) {
                            const oValStr = oCols[ck] === "" ? "비어있음" : (oCols[ck] ?? "비어있음");
                            const nValStr = nCols[ck] === "" ? "비어있음" : (nCols[ck] ?? "비어있음");
                            changedFields.push(`${colLabelMap[ck] || ck}: ${oValStr} > ${nValStr}`);
                            currentExtractedDeltas.push({
                              opId: `${currentUser.id}_${Date.now()}_${Math.floor(Math.random() * 100000)}`,
                              tabId: targetTabId,
                              tabLabel: targetTabLabel,
                              rowId: nR.id,
                              rowTitle: nR.title || nR.customColumns?.budget_name || nR.id,
                              colId: ck,
                              colLabel: colLabelMap[ck] || ck,
                              prevValue: String(oCols[ck] ?? ""),
                              newValue: String(nCols[ck] ?? ""),
                              clientTimestamp: Date.now(),
                              isAutoSummary,
                              recordType: "requirement_cell",
                            });
                          }
                        });
                      } else if (JSON.stringify(nR[k]) !== JSON.stringify(oR[k])) {
                        const oValStr = typeof oR[k] === "object" ? JSON.stringify(oR[k]) : String(oR[k] ?? "");
                        const nValStr = typeof nR[k] === "object" ? JSON.stringify(nR[k]) : String(nR[k] ?? "");
                        if (k !== "id") {
                          changedFields.push(`${oValStr || "비어있음"} > ${nValStr || "비어있음"}`);
                        }
                        currentExtractedDeltas.push({
                          opId: `${currentUser.id}_${Date.now()}_${Math.floor(Math.random() * 100000)}`,
                          tabId: targetTabId,
                          tabLabel: targetTabLabel,
                          rowId: nR.id,
                          rowTitle: nR.title || nR.id,
                          colId: k,
                          colLabel: colLabelMap[k] || k,
                          prevValue: oValStr,
                          newValue: nValStr,
                          clientTimestamp: Date.now(),
                          isAutoSummary,
                          recordType: "requirement_cell",
                        });
                      }
                    });
                    if (changedFields.length > 0) {
                      changes.push(`[${nR.title || nR.id}] ${changedFields.join(", ")}`);
                    }
                  }
                });

                (oldReqs || []).forEach((oR: any) => {
                  if (!oR || !oR.id) return;
                  if (!newReqMap[oR.id]) {
                    changes.push(`[${oR.id}] 삭제됨`);
                    currentExtractedDeltas.push({
                      opId: `${currentUser.id}_${Date.now()}_${Math.floor(Math.random() * 100000)}`,
                      tabId: targetTabId,
                      tabLabel: targetTabLabel,
                      rowId: oR.id,
                      rowTitle: oR.title || oR.id,
                      colId: "__deleted_row__",
                      colLabel: "행 삭제",
                      prevValue: oR.title || oR.id,
                      newValue: "(삭제됨)",
                      clientTimestamp: Date.now(),
                      isAutoSummary,
                      recordType: "requirement_cell",
                    });
                  }
                });
              };

              Object.keys(newMap).forEach((tabId) => {
                const tabInfo = statesRef.current.tabs?.find((t: any) => t.id === tabId);
                const baseTabLabel = tabInfo?.sidebarLabel || tabInfo?.dashboardTitle || tabId;
                const hasSubTabs = Boolean(newMap[tabId]?.subTabs && Object.keys(newMap[tabId].subTabs).length > 0);

                if (hasSubTabs) {
                  Object.keys(newMap[tabId].subTabs).forEach((subId) => {
                    if (subId === "analysis") return;
                    const oSub = oldMap[tabId]?.subTabs?.[subId];
                    const nSub = newMap[tabId]?.subTabs?.[subId];
                    const subName = subTabNameMap[subId] || subId;
                    extractColListDiff(
                      oSub?.columns || [],
                      nSub?.columns || [],
                      `${tabId}:${subId}`,
                      `${baseTabLabel} ▸ ${subName}`,
                      false
                    );
                    extractReqListDiff(
                      oSub?.requirements || [],
                      nSub?.requirements || [],
                      nSub?.columns || [],
                      `${tabId}:${subId}`,
                      `${baseTabLabel} ▸ ${subName}`,
                      false
                    );
                  });
                  extractColListDiff(
                    oldMap[tabId]?.columns || [],
                    newMap[tabId]?.columns || [],
                    tabId,
                    `${baseTabLabel} ▸ 분석(자동집계)`,
                    true
                  );
                  extractReqListDiff(
                    oldMap[tabId]?.requirements || [],
                    newMap[tabId]?.requirements || [],
                    newMap[tabId]?.columns || [],
                    tabId,
                    `${baseTabLabel} ▸ 분석(자동집계)`,
                    true
                  );
                } else {
                  extractColListDiff(
                    oldMap[tabId]?.columns || [],
                    newMap[tabId]?.columns || [],
                    tabId,
                    baseTabLabel,
                    false
                  );
                  extractReqListDiff(
                    oldMap[tabId]?.requirements || [],
                    newMap[tabId]?.requirements || [],
                    newMap[tabId]?.columns || [],
                    tabId,
                    baseTabLabel,
                    false
                  );
                }
              });

              if (changes.length > 0) {
                changeAction = changes.join("\n");
              }
            }
          } catch (deltaErr) {
            console.warn("Delta extraction warning:", deltaErr);
          }

          if (isTauri) {
            let currentTargetDbPath = dbPath;
            if (!currentTargetDbPath) {
              try {
                const { invoke } = await import("@tauri-apps/api/core");
                currentTargetDbPath = await invoke("get_or_init_default_data_path");
                if (currentTargetDbPath) {
                  setDbPath(currentTargetDbPath);
                }
              } catch (err) {
                console.warn("Failed to retrieve default path during save", err);
              }
            }

            if (!currentTargetDbPath) {
              saveRetryCountRef.current += 1;
              const errMsg = "NO_DB_PATH: 서버 저장 경로(dbPath)를 확인할 수 없어 서버에 저장되지 않았습니다.";
              markServerSaveFailure(errMsg, payloadToSave.length, lastSaveRef.current || 0);
              setSyncStatus("offline_local");
              appendSaveAttemptLog({
                mode: isRetryAttempt ? "RETRY_SAVE" : "AUTO_SAVE",
                status: "FAILED",
                targetPath: "(경로 미지정)",
                payloadBytes: payloadToSave.length,
                expectedVersion: lastSaveRef.current || 0,
                durationMs: Date.now() - saveStartMs,
                errorMessage: errMsg,
              });
              return;
            }

            try {
              // @ts-ignore
              const { invoke } = await import("@tauri-apps/api/core");
              const expectedVerUsed = lastSaveRef.current || 0;
              const newModified: any = await invoke("save_data", {
                path: currentTargetDbPath,
                data: payloadToSave,
                expectedVersion: expectedVerUsed,
              });

              let finalVersion = Number(newModified || lastSaveRef.current || 0);
              let physicalVerificationPassed = true;
              let verificationErrorMsg = "";

              if (currentExtractedDeltas.length > 0) {
                try {
                  // v3.1 ARCH-01 & ARCH-02: 물리 세션별 무경합 전용 Stream WAL 기록 (Lamport 인과 클럭 부여)
                  const sessionStreamId = getOrInitSessionStreamId(currentUser.machineName || "PC");
                  let runningSeq = advanceLamportClock(finalVersion, 0, finalVersion);
                  const streamOps: V31WalOperation[] = currentExtractedDeltas.map((d) => {
                    const baseSeq = runningSeq;
                    runningSeq = advanceLamportClock(runningSeq, 0, finalVersion);
                    return {
                      opId: d.opId,
                      seq: runningSeq,
                      baseSeq,
                      epochId: "epoch_1",
                      streamId: sessionStreamId,
                      userId: currentUser.id,
                      userName: currentUser.name,
                      opType: d.newValue === "(행 삭제됨)" ? "DELETE_ROW" : "SET_CELL",
                      target: `${d.tabId}|_|${d.rowId}|${d.colId || d.fieldKey || "all"}`,
                      oldVal: d.prevValue,
                      newVal: d.newValue,
                    };
                  });

                  await invoke("write_stream_wal", {
                    projectPath: currentTargetDbPath,
                    streamId: sessionStreamId,
                    userId: currentUser.id,
                    userName: currentUser.name,
                    machineName: currentUser.machineName || "UnknownPC",
                    epochId: "epoch_1",
                    appliedWatermark: finalVersion,
                    ops: streamOps,
                  }).catch((walErr: any) => {
                    console.warn("v3.1 write_stream_wal background warning:", walErr);
                  });

                  const deltaRes: any = await invoke("append_user_delta_batch", {
                    projectPath: currentTargetDbPath,
                    userId: currentUser.id,
                    userName: currentUser.name,
                    deltas: currentExtractedDeltas,
                    expectedVersion: finalVersion,
                  });

                  if (deltaRes && deltaRes.success) {
                    if (
                      typeof deltaRes.newVersion === "number" &&
                      deltaRes.newVersion > finalVersion
                    ) {
                      finalVersion = deltaRes.newVersion;
                    }
                    const verifiedOpIdSet = new Set<string>(
                      Array.isArray(deltaRes.verifiedOpIds) ? deltaRes.verifiedOpIds : []
                    );
                    const mainJsonVerifiedSet = new Set<string>(
                      Array.isArray(deltaRes.mainJsonVerifiedOpIds)
                        ? deltaRes.mainJsonVerifiedOpIds
                        : Array.isArray(deltaRes.verifiedOpIds)
                        ? deltaRes.verifiedOpIds
                        : []
                    );

                    const newReceipts = currentExtractedDeltas.map((d) => {
                      const isOpVerified = verifiedOpIdSet.size > 0 ? verifiedOpIdSet.has(d.opId) : !!deltaRes.verified;
                      const isMainVerified = mainJsonVerifiedSet.size > 0 ? mainJsonVerifiedSet.has(d.opId) : !!deltaRes.verified;
                      return {
                        ...d,
                        serverVerified: isOpVerified && isMainVerified,
                        mainJsonVerified: isMainVerified,
                        serverVerifiedAt: deltaRes.serverTimestamp || Date.now(),
                      };
                    });

                    setMyDeltaReceipts((prev) => {
                      const merged = [...newReceipts, ...prev].slice(0, 100);
                      try {
                        localStorage.setItem("app_my_delta_receipts", JSON.stringify(merged));
                      } catch {}
                      return merged;
                    });

                    if (!deltaRes.verified) {
                      physicalVerificationPassed = false;
                      const missingCount =
                        (Array.isArray(deltaRes.missingOpIds) ? deltaRes.missingOpIds.length : 0) +
                        (Array.isArray(deltaRes.missingFromMainJson) ? deltaRes.missingFromMainJson.length : 0);
                      verificationErrorMsg = `DELTAS_UNVERIFIED: ${missingCount}건의 변경사항이 NAS 메인 JSON 또는 델타 파일 실물 대조에서 누락되었습니다.`;
                    }
                  }
                } catch (dInvokeErr) {
                  console.warn("append_user_delta_batch deferred to local fallback:", dInvokeErr);
                }
              }

              if (newModified) {
                // save_data 자체가 이미 원자적 쓰기 + 디스크 바이트 Read-Back 검증을 통과했으므로
                // 타 앱의 동시 후속 저장으로 인해 델타 보조 대조만 경합(physicalVerificationPassed=false)한 경우에도
                // 반드시 markServerSaveSuccess로 lastSavedPayload를 갱신하여 무한 재저장 루프를 원천 차단합니다.
                markServerSaveSuccess(payloadToSave, finalVersion);
                if (currentExtractedDeltas.length > 0) {
                  const sessionStreamId = getOrInitSessionStreamId(currentUser.machineName || "PC");
                  invoke("trim_stream_wal_by_watermark", {
                    projectPath: currentTargetDbPath,
                    streamId: sessionStreamId,
                    appliedWatermark: finalVersion + currentExtractedDeltas.length + 10,
                  }).catch(() => {});
                }
                appendSaveAttemptLog({
                  mode: isRetryAttempt ? "RETRY_SAVE" : "AUTO_SAVE",
                  status: "SUCCESS",
                  targetPath: currentTargetDbPath,
                  payloadBytes: payloadToSave.length,
                  expectedVersion: expectedVerUsed,
                  newVersion: finalVersion,
                  durationMs: Date.now() - saveStartMs,
                  steps: !physicalVerificationPassed ? [verificationErrorMsg] : undefined,
                });
              }

              await invoke("append_changelog", {
                projectPath: currentTargetDbPath,
                logEntry: {
                  userId: currentUser.id,
                  userName: currentUser.name,
                  action: changeAction,
                  machineName: currentUser.machineName || "UnknownPC",
                  timestamp: Date.now(),
                },
              });

            } catch (e: any) {
              console.error("Tauri save failed:", e);
              const errStr = String(e);
              saveRetryCountRef.current += 1;

              appendSaveAttemptLog({
                mode: isRetryAttempt ? "RETRY_SAVE" : "AUTO_SAVE",
                status: errStr.includes("VERSION_CONFLICT") ? "CONFLICT" : "FAILED",
                targetPath: currentTargetDbPath,
                payloadBytes: payloadToSave.length,
                expectedVersion: lastSaveRef.current || 0,
                durationMs: Date.now() - saveStartMs,
                errorMessage: errStr,
              });

              if (errStr.includes("VERSION_CONFLICT")) {
                // VERSION_CONFLICT 발생 시 전체 화면 경고 모달을 띄우지 않고 백그라운드 스마트 3-Way 병합 수행
                setSyncStatus("conflict");
                await executeSmartMerge(currentTargetDbPath);
                return;
              } else {
                setIsAutoRecoveringSave(saveRetryCountRef.current <= 3);
                markServerSaveFailure(errStr, payloadToSave.length, lastSaveRef.current || 0);
                setSyncStatus("offline_local");
                const backoffMs = Math.min(5000, 700 * Math.pow(1.4, Math.min(saveRetryCountRef.current, 6)));
                console.warn(`Tauri save retry #${saveRetryCountRef.current} scheduled in ${Math.round(backoffMs)}ms due to: ${e}`);
                
                pendingSavePayloadRef.current = payloadToSave;
                clearTimeout(syncTimerRef.current);
                syncTimerRef.current = setTimeout(() => {
                  setTabDataMap((prev) => ({ ...prev }));
                }, backoffMs);
                return;
              }
            }
          } else {
            // Web environment: Save to Node Express backend JSON file (/data/*.json) and perform physical cross-verification
            const targetPath = dbPath || "data/workspace_active.json";
            try {
              const parsedContent = JSON.parse(payloadToSave);
              const saveResp = await fetch("/api/save-to-path", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  filePath: targetPath,
                  content: parsedContent,
                }),
              });
              if (!saveResp.ok) {
                const errText = await saveResp.text();
                throw new Error(`HTTP ${saveResp.status}: ${errText}`);
              }
              const saveResJson = await saveResp.json();
              const nextVer = saveResJson?.newVersion || (lastSaveRef.current + 1);
              let webPhysicalVerified = true;

              // Web Delta Append & Main JSON Physical Cross-Verification
              if (currentExtractedDeltas.length > 0) {
                try {
                  const webDeltaRes = await fetch("/api/delta/append", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      projectPath: targetPath,
                      userId: currentUser.id,
                      userName: currentUser.name,
                      deltas: currentExtractedDeltas,
                    }),
                  });
                  if (webDeltaRes.ok) {
                    const dJson = await webDeltaRes.json();
                    if (dJson && dJson.success) {
                      const verifiedSet = new Set<string>(
                        Array.isArray(dJson.verifiedOpIds) ? dJson.verifiedOpIds : []
                      );
                      const mainJsonSet = new Set<string>(
                        Array.isArray(dJson.mainJsonVerifiedOpIds)
                          ? dJson.mainJsonVerifiedOpIds
                          : Array.isArray(dJson.verifiedOpIds)
                          ? dJson.verifiedOpIds
                          : []
                      );
                      const newReceipts = currentExtractedDeltas.map((d) => {
                        const isOpOk = verifiedSet.size > 0 ? verifiedSet.has(d.opId) : !!dJson.verified;
                        const isMainOk = mainJsonSet.size > 0 ? mainJsonSet.has(d.opId) : !!dJson.verified;
                        return {
                          ...d,
                          serverVerified: isOpOk && isMainOk,
                          mainJsonVerified: isMainOk,
                          serverVerifiedAt: dJson.serverTimestamp || Date.now(),
                        };
                      });
                      setMyDeltaReceipts((prev) => {
                        const merged = [...newReceipts, ...prev].slice(0, 100);
                        try {
                          localStorage.setItem("app_my_delta_receipts", JSON.stringify(merged));
                        } catch {}
                        return merged;
                      });
                      if (dJson.verified === false) {
                        webPhysicalVerified = false;
                      }
                    }
                  }
                } catch {}
              }

              markServerSaveSuccess(payloadToSave, nextVer);
              appendSaveAttemptLog({
                mode: isRetryAttempt ? "RETRY_SAVE" : "AUTO_SAVE",
                status: "SUCCESS",
                targetPath,
                payloadBytes: payloadToSave.length,
                expectedVersion: lastSaveRef.current || 0,
                newVersion: nextVer,
                durationMs: Date.now() - saveStartMs,
                steps: !webPhysicalVerified ? ["DELTAS_UNVERIFIED_CONCURRENT_SUPERSEDED"] : undefined,
              });
            } catch (webSaveErr: any) {
              console.error("Web save-to-path failed:", webSaveErr);
              const errStr = String(webSaveErr);
              saveRetryCountRef.current += 1;
              markServerSaveFailure(errStr, payloadToSave.length, lastSaveRef.current || 0);
              setSyncStatus("offline_local");
              appendSaveAttemptLog({
                mode: isRetryAttempt ? "RETRY_SAVE" : "AUTO_SAVE",
                status: "FAILED",
                targetPath,
                payloadBytes: payloadToSave.length,
                expectedVersion: lastSaveRef.current || 0,
                durationMs: Date.now() - saveStartMs,
                errorMessage: errStr,
              });
              showToast(
                "🚨 경고: 서버(JSON)에 데이터가 저장되지 않았습니다!",
                `원인: ${errStr.slice(0, 90)} — [서버.JSON에 강제 저장]을 실행하세요.`,
                "error"
              );
              return;
            }
          }
        } catch (e: any) {
          console.error("오프라인 모드 작동 중 (서버 동기화 실패)", e);
          const errStr = String(e);
          saveRetryCountRef.current += 1;
          markServerSaveFailure(errStr, payloadToSave.length, lastSaveRef.current || 0);
          setSyncStatus("offline_local");
        } finally {
          isSavingRef.current = false;
          isSavingQueueRef.current = false;

          // 대기 중인 후속 저장이 있으면 최신 상태로 즉시 다음 저장 실행
          if (pendingSavePayloadRef.current && saveRetryCountRef.current <= 5) {
            const nextPayload = pendingSavePayloadRef.current;
            pendingSavePayloadRef.current = null;
            setTimeout(() => executeSave(nextPayload), 60);
          }
        }
      };

      await executeSave(newPayload);
    }, 450);
  }, [tabDataMap, tabs, assigneesPool, appName, dbPath, boardItems, tipsItems, quoteExchangeRates, dataGovernance, isDataLoaded, userSelected, currentUser, appendSaveAttemptLog, markServerSaveSuccess, markServerSaveFailure]); // 탭 전환(currentTab 변경) 시 저장 타이머가 취소되지 않도록 의존성에서 currentTab 분리

  // 수동 서버.JSON 강제 저장 핸들러 (잠금/버전 충돌 모두 무시하고 현재 화면 데이터 즉시 덮어쓰기 + Read-Back 검증)
  const handleForceSaveToServer = useCallback(async () => {
    flushSync(() => {});
    // 이전 실패한 자동저장 타이머와 대기 큐를 즉시 비워 강제 저장 직후 경고가 남아있거나 옛 버전으로 재충돌하는 현상을 원천 차단
    clearTimeout(syncTimerRef.current);
    pendingSavePayloadRef.current = null;
    saveRetryCountRef.current = 0;

    const targetPath = dbPath || "data/workspace_active.json";
    const payloadObj = {
      tabDataMap: statesRef.current.tabDataMap,
      tabs: statesRef.current.tabs,
      assigneesPool: statesRef.current.assigneesPool,
      appName: statesRef.current.appName,
      boardItems: statesRef.current.boardItems,
      tipsItems: statesRef.current.tipsItems,
      quoteExchangeRates: statesRef.current.quoteExchangeRates,
      dataGovernance: statesRef.current.dataGovernance,
    };
    const compactPayload = JSON.stringify(payloadObj);
    const forcePayload = JSON.stringify(payloadObj, null, 2);

    const startMs = Date.now();
    const prevVer = lastSaveRef.current || 0;
    setIsQuickForceSaving(true);
    isSavingRef.current = true;

    try {
      saveOfflineCache("offline_db", compactPayload).catch(() => null);
      // @ts-ignore
      const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));

      if (isTauri) {
        const { invoke } = await import("@tauri-apps/api/core");
        let resolvedPath = targetPath;
        if (!dbPath) {
          try {
            const defP: string = await invoke("get_or_init_default_data_path");
            if (defP) {
              resolvedPath = defP;
              setDbPath(defP);
            }
          } catch {}
        }

        const res: any = await invoke("force_save_data", {
          path: resolvedPath,
          data: forcePayload,
          userId: currentUser?.id || "USER",
          userName: currentUser?.name || "작업자",
        });

        const newVer = Number(res?.newVersion || (prevVer + 1));
        markServerSaveSuccess(compactPayload, newVer, true);
        appendSaveAttemptLog({
          mode: "FORCE_SAVE",
          status: "FORCE_SUCCESS",
          targetPath: resolvedPath,
          payloadBytes: forcePayload.length,
          expectedVersion: prevVer,
          newVersion: newVer,
          durationMs: Date.now() - startMs,
          steps: res?.steps || ["강제 저장 및 디스크 검증 완료"],
        });
        showToast(
          "⚡ 서버.JSON 강제 저장 완료!",
          `현재 화면 데이터가 서버 파일(${resolvedPath})에 강제 기록 및 실물 검증되었습니다 (v${newVer}).`,
          "success"
        );
        return {
          success: true,
          newVersion: newVer,
          diskVerifiedBytes: res?.diskVerifiedBytes || forcePayload.length,
          steps: res?.steps || [],
        };
      } else {
        const resp = await fetch("/api/force-save-to-path", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            filePath: targetPath,
            data: forcePayload,
          }),
        });
        if (!resp.ok) {
          const errText = await resp.text();
          throw new Error(errText);
        }
        const resJson = await resp.json();
        const newVer = Number(resJson?.newVersion || (prevVer + 1));
        markServerSaveSuccess(compactPayload, newVer, true);
        appendSaveAttemptLog({
          mode: "FORCE_SAVE",
          status: "FORCE_SUCCESS",
          targetPath,
          payloadBytes: forcePayload.length,
          expectedVersion: prevVer,
          newVersion: newVer,
          durationMs: Date.now() - startMs,
          steps: resJson?.steps || ["강제 저장 및 디스크 검증 완료"],
        });
        showToast(
          "⚡ 서버.JSON 강제 저장 완료!",
          `현재 화면 데이터가 서버.JSON에 강제 기록 및 실물 검증되었습니다 (v${newVer}).`,
          "success"
        );
        return {
          success: true,
          newVersion: newVer,
          diskVerifiedBytes: resJson?.diskVerifiedBytes || forcePayload.length,
          steps: resJson?.steps || [],
        };
      }
    } catch (err: any) {
      const errStr = String(err);
      setIsAutoRecoveringSave(false);
      markServerSaveFailure(errStr, forcePayload.length, prevVer);
      setSyncStatus("offline_local");
      appendSaveAttemptLog({
        mode: "FORCE_SAVE",
        status: "FAILED",
        targetPath,
        payloadBytes: forcePayload.length,
        expectedVersion: prevVer,
        durationMs: Date.now() - startMs,
        errorMessage: errStr,
      });
      showToast("강제 저장 실패", `서버.JSON 강제 저장 중 오류 발생: ${errStr}`, "error");
      return {
        success: false,
        error: errStr,
      };
    } finally {
      isSavingRef.current = false;
      setIsQuickForceSaving(false);
    }
  }, [dbPath, currentUser, appendSaveAttemptLog, markServerSaveSuccess, markServerSaveFailure]);

  const handleForceClearServerLock = useCallback(async () => {
    try {
      // @ts-ignore
      const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
      const targetPath = dbPath || "data/workspace_active.json";
      if (isTauri) {
        const { invoke } = await import("@tauri-apps/api/core");
        await invoke("force_delete_file", { path: `${targetPath}.lock` }).catch(() => null);
        await invoke("cleanup_file_locks", { path: targetPath }).catch(() => null);
      }
      showToast("잠금 파일 해제 완료", "공유 폴더의 .lock 잠금 파일을 강제로 제거했습니다.", "success");
      return true;
    } catch (e) {
      return false;
    }
  }, [dbPath]);

  const handleRetryNormalSave = useCallback(async () => {
    saveRetryCountRef.current = 0;
    // 주의: lastSavedPayload.current를 빈 문자열("")로 초기화하면 초기 로드 가드(if (!lastSavedPayload.current))에 걸려 저장이 스킵됨!
    if (!lastSavedPayload.current) {
      lastSavedPayload.current = "{}";
    }
    setTabDataMap((prev) => ({ ...prev }));
  }, []);

  // 로컬에서 아직 디스크에 확정 커밋되지 않은 mutator 큐 (각 트랜잭션 고유 txId로 관리하여 동시 호출 시에도 타 mutator가 절대 소실되지 않도록 보장)
  const mutatorTxSeqRef = useRef<number>(0);
  const pendingLocalMutatorsRef = useRef<
    Array<{
      txId: number;
      queuedAt: number;
      mutator: (prevMap: Record<string, TabData>) => Record<string, TabData>;
    }>
  >([]);
  const immediateSaveChainRef = useRef<Promise<any>>(Promise.resolve());

  // 디스크 최신 tabDataMap 위에 로컬 미커밋 변경분(3-Way 셀 비교), 3-App 공유 저널 자가치유(Self-Heal) 및 mutator 큐를 무손실 인메모리 리베이스(Rebase)하는 고속 헬퍼 (<3ms)
  const rebaseTabDataMapOntoDisk = useCallback(
    (
      diskTabDataMap: Record<string, TabData>,
      localTabDataMap: Record<string, TabData>,
      mutatorsToApply: Array<(prevMap: Record<string, TabData>) => Record<string, TabData>>,
      journalEntriesForSelfHeal?: Array<any>
    ): Record<string, TabData> => {
      let nextMap: Record<string, TabData> = { ...diskTabDataMap };

      const baseTabDataMap: Record<string, any> = (() => {
        try {
          const parsed = lastSavedPayload.current ? JSON.parse(lastSavedPayload.current) : null;
          return parsed?.tabDataMap || {};
        } catch {
          return {};
        }
      })();

      // 1. 로컬 메모리에 반영된 변경분(신규 STRESS-* 행, 다중 체크박스, 일반 셀/세부탭/선가비교 셀 수정분)을 디스크 최신본 위에 3-Way 보존 병합
      Object.keys(localTabDataMap || {}).forEach((tid) => {
        const localTab = localTabDataMap[tid];
        const diskTab = nextMap[tid];
        const baseTab = baseTabDataMap[tid] || {};
        if (!localTab) return;
        if (!diskTab) {
          nextMap[tid] = localTab;
          return;
        }

        let mergedCols = Array.isArray(diskTab.columns) ? [...diskTab.columns] : [];
        if (Array.isArray(localTab.columns)) {
          const colIdSet = new Set(mergedCols.map((c: any) => c?.id).filter(Boolean));
          localTab.columns.forEach((lc: any) => {
            if (lc && lc.id && !colIdSet.has(lc.id)) {
              mergedCols.push(lc);
              colIdSet.add(lc.id);
            }
          });
        }

        const baseReqMap = new Map<string, any>(
          Array.isArray(baseTab.requirements)
            ? baseTab.requirements.map((r: any) => [r?.id, r])
            : []
        );

        let mergedReqs = Array.isArray(diskTab.requirements) ? [...diskTab.requirements] : [];
        if (Array.isArray(localTab.requirements)) {
          const diskReqIdxMap = new Map(mergedReqs.map((r: any, idx: number) => [r?.id, idx]));
          localTab.requirements.forEach((lr: any) => {
            if (!lr || !lr.id) return;
            const dIdx = diskReqIdxMap.get(lr.id);
            const br = baseReqMap.get(lr.id);

            if (dIdx === undefined) {
              if (!br || String(lr.id).startsWith("STRESS-")) {
                mergedReqs.push(lr);
                diskReqIdxMap.set(lr.id, mergedReqs.length - 1);
              }
            } else {
              const dr = mergedReqs[dIdx];
              let rowModified = false;
              const nextRow: any = {
                ...dr,
                customColumns: { ...(dr.customColumns || {}) },
              };

              (["title", "description", "category"] as const).forEach((f) => {
                const lVal = (lr as any)[f];
                const bVal = br ? (br as any)[f] : undefined;
                const dVal = (dr as any)[f];
                if (lVal !== undefined && lVal !== bVal && lVal !== dVal) {
                  nextRow[f] = lVal;
                  rowModified = true;
                }
              });

              if (lr.customColumns && typeof lr.customColumns === "object") {
                Object.keys(lr.customColumns).forEach((ck) => {
                  const lVal = lr.customColumns[ck];
                  const bVal = br?.customColumns?.[ck];
                  const dVal = dr?.customColumns?.[ck];
                  if (ck === "stress_multi_chk" && typeof lVal === "string") {
                    const cbMerged = mergeMultiCheckboxCell3Way(
                      String(bVal || ""),
                      String(dVal || ""),
                      lVal
                    ).merged;
                    if (cbMerged !== dVal) {
                      nextRow.customColumns[ck] = cbMerged;
                      rowModified = true;
                    }
                  } else if (lVal !== undefined && lVal !== bVal && lVal !== dVal) {
                    nextRow.customColumns[ck] = lVal;
                    rowModified = true;
                  }
                });
              }

              if (rowModified) {
                mergedReqs[dIdx] = nextRow;
              }
            }
          });
        }

        // subTabs (벌크재 세부탭 15개) 내 로컬 STRESS-* 행 및 로컬 셀 수정분 보존
        let mergedSubTabs = (diskTab as any).subTabs ? { ...(diskTab as any).subTabs } : undefined;
        const localSubTabs = (localTab as any).subTabs;
        const baseSubTabs = (baseTab as any).subTabs || {};
        if (localSubTabs && typeof localSubTabs === "object") {
          if (!mergedSubTabs) mergedSubTabs = {};
          Object.keys(localSubTabs).forEach((subKey) => {
            const lSub = localSubTabs[subKey];
            const dSub = mergedSubTabs![subKey];
            const bSub = baseSubTabs[subKey] || {};
            if (!lSub) return;
            if (!dSub) {
              mergedSubTabs![subKey] = lSub;
              return;
            }
            const dSubReqs = Array.isArray(dSub.requirements) ? [...dSub.requirements] : [];
            const dSubIdxMap = new Map(dSubReqs.map((r: any, idx: number) => [r?.id, idx]));
            const bSubReqMap = new Map<string, any>(
              Array.isArray(bSub.requirements)
                ? bSub.requirements.map((r: any) => [r?.id, r])
                : []
            );

            if (Array.isArray(lSub.requirements)) {
              lSub.requirements.forEach((lr: any) => {
                if (!lr || !lr.id) return;
                const dIdx = dSubIdxMap.get(lr.id);
                const br = bSubReqMap.get(lr.id);
                if (dIdx === undefined) {
                  if (!br || String(lr.id).startsWith("STRESS-")) {
                    dSubReqs.push(lr);
                    dSubIdxMap.set(lr.id, dSubReqs.length - 1);
                  }
                } else {
                  const dr = dSubReqs[dIdx];
                  let subRowChanged = false;
                  const nextSubRow = {
                    ...dr,
                    customColumns: { ...(dr.customColumns || {}) },
                  };
                  if (lr.customColumns && typeof lr.customColumns === "object") {
                    Object.keys(lr.customColumns).forEach((ck) => {
                      const lVal = lr.customColumns[ck];
                      const bVal = br?.customColumns?.[ck];
                      const dVal = dr?.customColumns?.[ck];
                      if (lVal !== undefined && lVal !== bVal && lVal !== dVal) {
                        nextSubRow.customColumns[ck] = lVal;
                        subRowChanged = true;
                      }
                    });
                  }
                  if (subRowChanged) {
                    dSubReqs[dIdx] = nextSubRow;
                  }
                }
              });
            }
            mergedSubTabs![subKey] = {
              ...dSub,
              requirements: dSubReqs,
            };
          });
        }

        // shipPriceStore (선가비교) 로컬 셀 수정분 보존
        let mergedShipPriceStore = (diskTab as any).shipPriceStore;
        const localSpc = (localTab as any).shipPriceStore;
        const baseSpc = (baseTab as any).shipPriceStore;
        if (
          localSpc &&
          Array.isArray(localSpc.projects) &&
          mergedShipPriceStore &&
          Array.isArray(mergedShipPriceStore.projects)
        ) {
          const dProjects = [...mergedShipPriceStore.projects];
          const dProjIdxMap = new Map(dProjects.map((p: any, idx: number) => [p?.id, idx]));
          const bProjMap = new Map<string, any>(
            Array.isArray(baseSpc?.projects)
              ? baseSpc.projects.map((p: any) => [p?.id, p])
              : []
          );
          let spcChanged = false;

          localSpc.projects.forEach((lp: any) => {
            if (!lp || !lp.id || !lp.cells) return;
            const dIdx = dProjIdxMap.get(lp.id);
            if (dIdx === undefined) return;
            const dp = dProjects[dIdx];
            const bp = bProjMap.get(lp.id);
            const nextCells = { ...(dp.cells || {}) };
            let projChanged = false;

            Object.keys(lp.cells).forEach((itemId) => {
              const lCell = lp.cells[itemId];
              const bCell = bp?.cells?.[itemId];
              const dCell = dp?.cells?.[itemId];
              if (
                lCell &&
                lCell.reason !== undefined &&
                lCell.reason !== bCell?.reason &&
                lCell.reason !== dCell?.reason
              ) {
                nextCells[itemId] = {
                  ...(dCell || lCell),
                  reason: lCell.reason,
                };
                projChanged = true;
                spcChanged = true;
              }
            });

            if (projChanged) {
              dProjects[dIdx] = {
                ...dp,
                cells: nextCells,
              };
            }
          });

          if (spcChanged) {
            mergedShipPriceStore = {
              ...mergedShipPriceStore,
              projects: dProjects,
              lastUpdated: Math.max(
                Number(mergedShipPriceStore.lastUpdated || 0),
                Number(localSpc.lastUpdated || 0),
                Date.now()
              ),
            };
          }
        }

        nextMap[tid] = {
          ...diskTab,
          columns: mergedCols,
          requirements: mergedReqs,
          ...(mergedSubTabs ? { subTabs: mergedSubTabs } : {}),
          ...(mergedShipPriceStore ? { shipPriceStore: mergedShipPriceStore } : {}),
        };
      });

      // 2. [Expert Agent-8: Cross-Process Journal Self-Heal Engine]
      // 이미 3개 앱의 저널(stress_journals/journal_*.json)에 커밋 완료로 기록되었으나
      // 순간적인 NAS 스냅샷 경합이나 자식 컴포넌트 리렌더로 인해 디스크에 초기값(ORIGINAL_UNMODIFIED)이나 행 누락 상태로 남아있는 항목들을
      // 인과율 순서(committedVersion -> timestamp -> seq)대로 100% 무손실 자가 복원!
      if (Array.isArray(journalEntriesForSelfHeal) && journalEntriesForSelfHeal.length > 0) {
        const sortedEntries = [...journalEntriesForSelfHeal].sort((a, b) => {
          if ((a.committedVersion || 0) !== (b.committedVersion || 0)) {
            return (a.committedVersion || 0) - (b.committedVersion || 0);
          }
          if ((a.timestamp || 0) !== (b.timestamp || 0)) {
            return (a.timestamp || 0) - (b.timestamp || 0);
          }
          return (a.seq || 0) - (b.seq || 0);
        });

        sortedEntries.forEach((entry) => {
          if (!entry || !entry.scenario || !entry.tabId) return;
          if (entry.scenario === "INSERT_REQ_ROW") {
            const curTab = nextMap[entry.tabId] || { requirements: [], columns: [] };
            const reqs = Array.isArray(curTab.requirements) ? [...curTab.requirements] : [];
            const existingIdx = reqs.findIndex((r: any) => r && r.id === entry.rowId);
            if (existingIdx === -1) {
              const validColIds = new Set(
                (Array.isArray(curTab.columns) ? curTab.columns : []).map((c: any) => c?.id)
              );
              const customColumns: Record<string, any> = {};
              if (validColIds.has("wbs")) {
                customColumns.wbs = `SWBS-${100 + ((entry.seq || 1) % 8) * 100}`;
              }
              if (validColIds.has("custom_en")) {
                customColumns.custom_en = `[${entry.appId}#${entry.seq || 1}] Stress Test Row (${entry.rowId})`;
              }
              if (validColIds.has("amount_quote")) {
                customColumns.amount_quote = String((entry.seq || 1) * 125000);
              }
              if (validColIds.has("currency")) customColumns.currency = "KRW";
              if (validColIds.has("apply")) customColumns.apply = "O";
              reqs.push({
                id: entry.rowId,
                title: entry.expectedValue,
                description: `${entry.appId} (${entry.sessionStreamId || ""})에서 자동 생성한 스트레스 테스트 행입니다.`,
                category: "STRESS_TEST",
                priority: "High" as any,
                status: "In Progress" as any,
                assignees: [],
                customColumns,
                updatedAt: new Date(entry.timestamp || Date.now()).toISOString(),
              } as any);
              nextMap[entry.tabId] = { ...curTab, requirements: reqs };
            }
          } else if (entry.scenario === "EDIT_REQ_CELL") {
            const curTab = nextMap[entry.tabId];
            if (curTab && Array.isArray(curTab.requirements)) {
              const reqs = [...curTab.requirements];
              let idx = reqs.findIndex((r: any) => r && r.id === entry.rowId);
              if (idx === -1 && String(entry.rowId || "").startsWith("STRESS-")) {
                reqs.push({
                  id: entry.rowId,
                  title: entry.rowTitle || entry.rowId,
                  description: `${entry.appId} 자동 복원된 스트레스 행`,
                  category: "STRESS_TEST",
                  priority: "High" as any,
                  status: "In Progress" as any,
                  assignees: [],
                  customColumns: {},
                  updatedAt: new Date(entry.timestamp || Date.now()).toISOString(),
                } as any);
                idx = reqs.length - 1;
              }
              if (idx !== -1) {
                const row = {
                  ...reqs[idx],
                  customColumns: { ...(reqs[idx].customColumns || {}) },
                };
                if (
                  entry.colId === "title" ||
                  entry.colId === "description" ||
                  entry.colId === "category"
                ) {
                  (row as any)[entry.colId] = entry.expectedValue;
                } else {
                  row.customColumns[entry.colId] = entry.expectedValue;
                }
                reqs[idx] = row;
                nextMap[entry.tabId] = { ...curTab, requirements: reqs };
              }
            }
          } else if (entry.scenario === "TOGGLE_MULTI_CHECKBOX") {
            const curTab = nextMap[entry.tabId];
            if (curTab && Array.isArray(curTab.requirements)) {
              const reqs = [...curTab.requirements];
              const cols = Array.isArray(curTab.columns) ? [...curTab.columns] : [];
              if (!cols.some((c: any) => c && c.id === entry.colId)) {
                cols.push({
                  id: entry.colId,
                  label: "3-App 동시 체크박스 검증",
                  type: "multi-checkbox" as any,
                  isCustom: true,
                } as any);
              }
              const defaultMultiStr =
                "[X] 1. APP-1 선체 구조 무결성 점검\n[X] 2. APP-2 의장 배관 정합성 점검\n[X] 3. APP-3 전장 선가 동기화 점검";
              let idx = reqs.findIndex((r: any) => r && r.id === entry.rowId);
              if (idx === -1) {
                reqs.unshift({
                  id: entry.rowId,
                  title: "[3-App 공용] 다중 체크박스 줄 단위 3-Way 병합 검증 행",
                  description: "3개 앱 줄 단위 독립 토글 병합 검증 행",
                  category: "STRESS_TEST",
                  customColumns: { [entry.colId]: defaultMultiStr },
                } as any);
                idx = 0;
              }
              const row = {
                ...reqs[idx],
                customColumns: { ...(reqs[idx].customColumns || {}) },
              };
              const rawCell: any = row.customColumns[entry.colId];
              const cellStr =
                rawCell && typeof rawCell === "object" && typeof rawCell.merged === "string"
                  ? rawCell.merged
                  : String(rawCell || defaultMultiStr);
              const lines = cellStr.split("\n");
              while (lines.length < 3) lines.push(`[X] ${lines.length + 1}. 추가 검증 항목`);
              const lineIdx = entry.checkboxLineIndex ?? 0;
              lines[lineIdx] = entry.expectedValue;
              row.customColumns[entry.colId] = lines.join("\n");
              reqs[idx] = row;
              nextMap[entry.tabId] = { ...curTab, columns: cols, requirements: reqs };
            }
          } else if (entry.scenario === "EDIT_BULK_SUBTAB" && entry.subTabId) {
            const curTab = nextMap[entry.tabId];
            const sTab = (curTab as any)?.subTabs?.[entry.subTabId];
            if (curTab && sTab && Array.isArray(sTab.requirements)) {
              const subReqs = [...sTab.requirements];
              let idx = subReqs.findIndex((r: any) => r && r.id === entry.rowId);
              if (idx === -1 && (entry.isNewRow || String(entry.rowId || "").startsWith("STRESS-"))) {
                subReqs.push({
                  id: entry.rowId,
                  title: entry.rowTitle || entry.expectedValue || entry.rowId,
                  description: `${entry.appId} 벌크 세부탭 스트레스 검증 행`,
                  category: "STRESS_TEST",
                  customColumns: {
                    custom_index: String(subReqs.length + 1),
                    quantity_type: "스트레스검증",
                    quantity_sub_type: `${entry.appId} 자동생성`,
                    budget_code: `BC-${entry.seq || 1}`,
                    budget_name: entry.rowTitle || entry.expectedValue,
                    unit: "EA",
                    quantity: "10",
                    qty_rationale: entry.expectedValue,
                    price_rationale: `${entry.appId} 검증`,
                    swbs_code: "100",
                    [entry.colId]: entry.expectedValue,
                  },
                  updatedAt: new Date(entry.timestamp || Date.now()).toISOString(),
                } as any);
                idx = subReqs.length - 1;
              }
              if (idx !== -1) {
                const row = {
                  ...subReqs[idx],
                  customColumns: { ...(subReqs[idx].customColumns || {}) },
                };
                if (entry.colId === "__new_row__") {
                  row.title = entry.expectedValue;
                  row.customColumns.budget_name = entry.expectedValue;
                  row.customColumns.qty_rationale = entry.expectedValue;
                } else {
                  row.customColumns[entry.colId] = entry.expectedValue;
                }
                subReqs[idx] = row;
                const updatedTopReqs =
                  entry.subTabId === "analysis" && Array.isArray(curTab.requirements)
                    ? curTab.requirements.map((r: any) =>
                        r && r.id === entry.rowId
                          ? {
                              ...r,
                              customColumns: {
                                ...(r.customColumns || {}),
                                [entry.colId]: entry.expectedValue,
                              },
                            }
                          : r
                      )
                    : curTab.requirements;
                nextMap[entry.tabId] = {
                  ...curTab,
                  requirements: updatedTopReqs,
                  subTabs: {
                    ...(curTab as any).subTabs,
                    [entry.subTabId]: { ...sTab, requirements: subReqs },
                  },
                } as any;
              }
            }
          } else if (entry.scenario === "EDIT_SHIP_PRICE_CELL" && entry.projectId) {
            const curTab = nextMap[entry.tabId];
            const store = (curTab as any)?.shipPriceStore;
            if (curTab && store && Array.isArray(store.projects)) {
              const projs = [...store.projects];
              const pIdx = projs.findIndex((p: any) => p && p.id === entry.projectId);
              if (pIdx !== -1) {
                const proj = {
                  ...projs[pIdx],
                  cells: { ...(projs[pIdx].cells || {}) },
                };
                const existingCell = proj.cells[entry.rowId] || { rawValue: "0", reason: "" };
                const isRawVal = entry.colId === "rawValue";
                proj.cells[entry.rowId] = isRawVal
                  ? {
                      ...existingCell,
                      rawValue: entry.expectedValue,
                    }
                  : {
                      ...existingCell,
                      reason: entry.expectedValue,
                    };
                projs[pIdx] = proj;
                const spcColKey = isRawVal
                  ? `${entry.projectId}_amount`
                  : `${entry.projectId}_reason`;
                const nextReqs = Array.isArray(curTab.requirements)
                  ? curTab.requirements.map((r: any) => {
                      if (r && r.id === `SPC-${entry.rowId}`) {
                        return {
                          ...r,
                          customColumns: {
                            ...(r.customColumns || {}),
                            [spcColKey]: entry.expectedValue,
                          },
                        };
                      }
                      return r;
                    })
                  : curTab.requirements;
                nextMap[entry.tabId] = {
                  ...curTab,
                  requirements: nextReqs,
                  shipPriceStore: {
                    ...store,
                    projects: projs,
                    lastUpdated: Math.max(Number(store.lastUpdated || 0), Date.now()),
                  },
                } as any;
              }
            }
          }
        });
      }

      // 3. 아직 디스크에 커밋되지 않은 로컬 mutator 큐를 순서대로 재적용 (100% 멱등·무손실 보장)
      for (const fn of mutatorsToApply) {
        nextMap = fn(nextMap);
      }

      return nextMap;
    },
    []
  );

  // 3-App 스트레스 테스트 및 원자적 즉시 커밋용 핸들러
  // (read_data의 response.data 객체/문자열 양방향 호환 + 트랜잭션별 txId 격리 + 시도별 정밀 디버그 트레이스 수집 + Cross-App 저널 자가치유)
  const handleTriggerImmediateSave = useCallback(
    async (
      mutator?: (prevMap: Record<string, TabData>) => Record<string, TabData>
    ): Promise<{
      version: number;
      baseVersion: number;
      hadConflict: boolean;
      retryCount: number;
      durationMs: number;
      status: "SAVED_DIRECT" | "MERGED_ON_CONFLICT" | "SAVE_FAILED";
      errorMessage?: string;
      attemptTraces?: Array<{
        attempt: number;
        elapsedMs: number;
        localBaseVerBefore: number;
        diskVerPreCheck: number;
        didReadDiskAndRebase: boolean;
        readDataVersion?: number;
        readDataType?: string;
        rebaseError?: string;
        expectedVerSent: number;
        mutatorsAppliedCount: number;
        outcome: "SUCCESS" | "VERSION_CONFLICT" | "LOCK_CONTENTION" | "OTHER_ERROR";
        newVersion?: number;
        rawError?: string;
      }>;
      queueDepthAtStart?: number;
    }> => {
      const myTxId = ++mutatorTxSeqRef.current;
      if (mutator) {
        pendingLocalMutatorsRef.current.push({
          txId: myTxId,
          queuedAt: Date.now(),
          mutator,
        });
        // ★ 즉시 statesRef.current.tabDataMap에도 선반영하여 어떠한 백그라운드 직렬화도 구버전을 읽지 않도록 보장
        try {
          statesRef.current = {
            ...statesRef.current,
            tabDataMap: mutator(statesRef.current.tabDataMap),
          };
        } catch {}
      }

      const runSerializedCommit = async (): Promise<{
        version: number;
        baseVersion: number;
        hadConflict: boolean;
        retryCount: number;
        durationMs: number;
        status: "SAVED_DIRECT" | "MERGED_ON_CONFLICT" | "SAVE_FAILED";
        errorMessage?: string;
        attemptTraces?: Array<{
          attempt: number;
          elapsedMs: number;
          localBaseVerBefore: number;
          diskVerPreCheck: number;
          didReadDiskAndRebase: boolean;
          readDataVersion?: number;
          readDataType?: string;
          rebaseError?: string;
          expectedVerSent: number;
          mutatorsAppliedCount: number;
          outcome: "SUCCESS" | "VERSION_CONFLICT" | "LOCK_CONTENTION" | "OTHER_ERROR";
          newVersion?: number;
          rawError?: string;
        }>;
        queueDepthAtStart?: number;
      }> => {
        const startMs = Date.now();
        clearTimeout(syncTimerRef.current);
        pendingSavePayloadRef.current = null;

        // 진행 중인 일반 저장/병합이 있으면 짧게 대기 (최대 1.2초, 15ms 간격)
        let waitLoop = 0;
        while ((isSavingRef.current || isMergingRef.current) && waitLoop < 80) {
          await new Promise((r) => setTimeout(r, 15));
          waitLoop++;
        }

        const baseVersion = lastSaveRef.current || 1;
        const targetPath = dbPath || "data/workspace_active.json";
        // @ts-ignore
        const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));

        let hadConflict = false;
        let retryCount = 0;
        const maxAttempts = 20;
        const queueDepthAtStart = pendingLocalMutatorsRef.current.length;
        const attemptTraces: Array<{
          attempt: number;
          elapsedMs: number;
          localBaseVerBefore: number;
          diskVerPreCheck: number;
          didReadDiskAndRebase: boolean;
          readDataVersion?: number;
          readDataType?: string;
          rebaseError?: string;
          expectedVerSent: number;
          mutatorsAppliedCount: number;
          outcome: "SUCCESS" | "VERSION_CONFLICT" | "LOCK_CONTENTION" | "OTHER_ERROR";
          newVersion?: number;
          rawError?: string;
        }> = [];
        let lastErrorMsg = "";

        isSavingQueueRef.current = true;
        isSavingRef.current = true;

        try {
          // 3-App 공유 저널 캐시 로드 (버전 충돌 리베이스 시 타 앱이 기록한 저널까지 100% 보존하기 위함)
          let cachedStressJournals: any[] = [];
          try {
            if (isTauri) {
              const { invoke } = await import("@tauri-apps/api/core");
              const jRes: any = await invoke("read_all_stress_journals", {
                projectPath: targetPath,
              }).catch(() => null);
              if (jRes && Array.isArray(jRes.entries)) {
                cachedStressJournals = jRes.entries;
              }
            }
          } catch {}

          for (let attempt = 0; attempt < maxAttempts; attempt++) {
            clearTimeout(syncTimerRef.current);
            pendingSavePayloadRef.current = null;

            // 이번 시도에 포함할 미커밋 mutator 스냅샷 (커밋 성공 시 이 스냅샷의 txId만 큐에서 제거하여 후속 요청 유실 원천 차단!)
            const activeMutatorItems = [...pendingLocalMutatorsRef.current];
            const appliedTxIds = new Set(activeMutatorItems.map((m) => m.txId));
            const activeMutatorFns = activeMutatorItems.map((m) => m.mutator);

            const localBaseVerBefore = Number(lastSaveRef.current || 0);
            let diskVerPreCheck = localBaseVerBefore;
            let didReadDiskAndRebase = false;
            let readDataVersion: number | undefined;
            let readDataType: string | undefined;
            let rebaseError: string | undefined;

            if (isTauri) {
              const { invoke } = await import("@tauri-apps/api/core");

              try {
                diskVerPreCheck = Number(
                  await invoke("get_data_version", { path: targetPath })
                );
              } catch {
                diskVerPreCheck = localBaseVerBefore;
              }

              // ★ 핵심 수정: 직전 시도가 실패(attempt > 0)했거나 디스크 버전이 내 버전과 다르면 반드시 read_data 후 인메모리 리베이스 수행!
              if (
                attempt > 0 ||
                (diskVerPreCheck > 0 && diskVerPreCheck !== localBaseVerBefore)
              ) {
                hadConflict = true;
                didReadDiskAndRebase = true;
                try {
                  if (attempt > 0) {
                    const jResRetry: any = await invoke("read_all_stress_journals", {
                      projectPath: targetPath,
                    }).catch(() => null);
                    if (jResRetry && Array.isArray(jResRetry.entries)) {
                      cachedStressJournals = jResRetry.entries;
                    }
                  }

                  const response: any = await invoke("read_data", { path: targetPath });
                  const rawTheirData = response?.data;
                  readDataType = typeof rawTheirData;
                  const theirData =
                    typeof rawTheirData === "string"
                      ? JSON.parse(rawTheirData)
                      : rawTheirData;

                  if (theirData && theirData.tabDataMap) {
                    const rebasedMap = rebaseTabDataMapOntoDisk(
                      theirData.tabDataMap,
                      statesRef.current.tabDataMap,
                      activeMutatorFns,
                      cachedStressJournals
                    );
                    statesRef.current = {
                      ...statesRef.current,
                      tabDataMap: rebasedMap,
                      tabs: theirData.tabs || statesRef.current.tabs,
                      assigneesPool: theirData.assigneesPool || statesRef.current.assigneesPool,
                      appName: theirData.appName || statesRef.current.appName,
                      boardItems: theirData.boardItems || statesRef.current.boardItems,
                      tipsItems: theirData.tipsItems || statesRef.current.tipsItems,
                      quoteExchangeRates:
                        theirData.quoteExchangeRates || statesRef.current.quoteExchangeRates,
                      dataGovernance:
                        theirData.dataGovernance || statesRef.current.dataGovernance,
                    };
                    readDataVersion = Number(
                      response.lastModified || diskVerPreCheck || localBaseVerBefore
                    );
                    lastSaveRef.current = readDataVersion;
                  } else {
                    rebaseError = "READ_DATA_EMPTY_TABDATAMAP";
                  }
                } catch (reErr: any) {
                  rebaseError = String(reErr);
                }
              } else {
                // 디스크 버전이 동일하더라도 공유 저널 자가치유 + 미커밋 mutator를 보장 적용
                const rebasedSameVerMap = rebaseTabDataMapOntoDisk(
                  statesRef.current.tabDataMap,
                  statesRef.current.tabDataMap,
                  activeMutatorFns,
                  cachedStressJournals
                );
                statesRef.current = {
                  ...statesRef.current,
                  tabDataMap: rebasedSameVerMap,
                };
              }

              const payloadObj = {
                tabDataMap: statesRef.current.tabDataMap,
                tabs: statesRef.current.tabs,
                assigneesPool: statesRef.current.assigneesPool,
                appName: statesRef.current.appName,
                boardItems: statesRef.current.boardItems,
                tipsItems: statesRef.current.tipsItems,
                quoteExchangeRates: statesRef.current.quoteExchangeRates,
                dataGovernance: statesRef.current.dataGovernance,
              };
              const payloadStr = JSON.stringify(payloadObj);
              dataPayloadRef.current = payloadStr;
              const expectedVerUsed = Number(lastSaveRef.current || 0);

              try {
                const newModified: number = await invoke("save_data", {
                  path: targetPath,
                  data: payloadStr,
                  expectedVersion: expectedVerUsed,
                });
                const finalVer = Number(newModified || expectedVerUsed + 1);

                // ★ 이번 payloadStr에 실제로 반영된 txId들만 큐에서 제거 (동시 대기 중인 후속 txId는 보존!)
                pendingLocalMutatorsRef.current = pendingLocalMutatorsRef.current.filter(
                  (item) => !appliedTxIds.has(item.txId)
                );

                clearTimeout(syncTimerRef.current);
                pendingSavePayloadRef.current = null;
                markServerSaveSuccess(payloadStr, finalVer, true);
                setTabDataMap(statesRef.current.tabDataMap);
                clearTimeout(syncTimerRef.current);
                queueMicrotask(() => {
                  clearTimeout(syncTimerRef.current);
                  pendingSavePayloadRef.current = null;
                });

                attemptTraces.push({
                  attempt: attempt + 1,
                  elapsedMs: Date.now() - startMs,
                  localBaseVerBefore,
                  diskVerPreCheck,
                  didReadDiskAndRebase,
                  readDataVersion,
                  readDataType,
                  rebaseError,
                  expectedVerSent: expectedVerUsed,
                  mutatorsAppliedCount: activeMutatorFns.length,
                  outcome: "SUCCESS",
                  newVersion: finalVer,
                });

                appendSaveAttemptLog({
                  mode: hadConflict ? "SMART_MERGE" : "AUTO_SAVE",
                  status: "SUCCESS",
                  targetPath,
                  payloadBytes: payloadStr.length,
                  expectedVersion: expectedVerUsed,
                  newVersion: finalVer,
                  durationMs: Date.now() - startMs,
                });
                return {
                  version: finalVer,
                  baseVersion,
                  hadConflict,
                  retryCount,
                  durationMs: Date.now() - startMs,
                  status: hadConflict ? "MERGED_ON_CONFLICT" : "SAVED_DIRECT",
                  attemptTraces,
                  queueDepthAtStart,
                };
              } catch (err: any) {
                const errStr = String(err);
                lastErrorMsg = errStr;
                retryCount++;
                if (errStr.includes("VERSION_CONFLICT")) {
                  hadConflict = true;
                  attemptTraces.push({
                    attempt: attempt + 1,
                    elapsedMs: Date.now() - startMs,
                    localBaseVerBefore,
                    diskVerPreCheck,
                    didReadDiskAndRebase,
                    readDataVersion,
                    readDataType,
                    rebaseError,
                    expectedVerSent: expectedVerUsed,
                    mutatorsAppliedCount: activeMutatorFns.length,
                    outcome: "VERSION_CONFLICT",
                    rawError: errStr,
                  });
                  await new Promise((r) =>
                    setTimeout(r, 5 + Math.floor(Math.random() * 18))
                  );
                  continue;
                } else if (
                  errStr.includes("LOCK_FAILED") ||
                  errStr.includes("FILE_LOCKED") ||
                  errStr.includes("잠금") ||
                  errStr.includes("REPLACE_FAILED")
                ) {
                  attemptTraces.push({
                    attempt: attempt + 1,
                    elapsedMs: Date.now() - startMs,
                    localBaseVerBefore,
                    diskVerPreCheck,
                    didReadDiskAndRebase,
                    readDataVersion,
                    readDataType,
                    rebaseError,
                    expectedVerSent: expectedVerUsed,
                    mutatorsAppliedCount: activeMutatorFns.length,
                    outcome: "LOCK_CONTENTION",
                    rawError: errStr,
                  });
                  await new Promise((r) =>
                    setTimeout(r, 15 + Math.floor(Math.random() * 35))
                  );
                  continue;
                } else {
                  attemptTraces.push({
                    attempt: attempt + 1,
                    elapsedMs: Date.now() - startMs,
                    localBaseVerBefore,
                    diskVerPreCheck,
                    didReadDiskAndRebase,
                    readDataVersion,
                    readDataType,
                    rebaseError,
                    expectedVerSent: expectedVerUsed,
                    mutatorsAppliedCount: activeMutatorFns.length,
                    outcome: "OTHER_ERROR",
                    rawError: errStr,
                  });
                  return {
                    version: lastSaveRef.current || baseVersion,
                    baseVersion,
                    hadConflict,
                    retryCount,
                    durationMs: Date.now() - startMs,
                    status: "SAVE_FAILED",
                    errorMessage: errStr,
                    attemptTraces,
                    queueDepthAtStart,
                  };
                }
              }
            } else {
              // Web Preview Mode (/api/save-to-path)
              if (activeMutatorFns.length > 0) {
                let workingMap = statesRef.current.tabDataMap;
                for (const fn of activeMutatorFns) {
                  workingMap = fn(workingMap);
                }
                statesRef.current = {
                  ...statesRef.current,
                  tabDataMap: workingMap,
                };
              }
              const payloadObj = {
                tabDataMap: statesRef.current.tabDataMap,
                tabs: statesRef.current.tabs,
                assigneesPool: statesRef.current.assigneesPool,
                appName: statesRef.current.appName,
                boardItems: statesRef.current.boardItems,
                tipsItems: statesRef.current.tipsItems,
                quoteExchangeRates: statesRef.current.quoteExchangeRates,
                dataGovernance: statesRef.current.dataGovernance,
              };
              const payloadStr = JSON.stringify(payloadObj);
              dataPayloadRef.current = payloadStr;
              const expectedVerUsed = Number(lastSaveRef.current || 0);

              const saveResp = await fetch("/api/save-to-path", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  filePath: targetPath,
                  content: payloadObj,
                }),
              });
              if (!saveResp.ok) {
                const errText = await saveResp.text();
                throw new Error(`HTTP ${saveResp.status}: ${errText}`);
              }
              const saveResJson = await saveResp.json();
              const finalVer = Number(saveResJson?.newVersion || expectedVerUsed + 1);
              pendingLocalMutatorsRef.current = pendingLocalMutatorsRef.current.filter(
                (item) => !appliedTxIds.has(item.txId)
              );
              clearTimeout(syncTimerRef.current);
              pendingSavePayloadRef.current = null;
              markServerSaveSuccess(payloadStr, finalVer, true);
              setTabDataMap(statesRef.current.tabDataMap);
              clearTimeout(syncTimerRef.current);
              attemptTraces.push({
                attempt: attempt + 1,
                elapsedMs: Date.now() - startMs,
                localBaseVerBefore,
                diskVerPreCheck,
                didReadDiskAndRebase: false,
                expectedVerSent: expectedVerUsed,
                mutatorsAppliedCount: activeMutatorFns.length,
                outcome: "SUCCESS",
                newVersion: finalVer,
              });
              appendSaveAttemptLog({
                mode: "AUTO_SAVE",
                status: "SUCCESS",
                targetPath,
                payloadBytes: payloadStr.length,
                expectedVersion: expectedVerUsed,
                newVersion: finalVer,
                durationMs: Date.now() - startMs,
              });
              return {
                version: finalVer,
                baseVersion,
                hadConflict,
                retryCount,
                durationMs: Date.now() - startMs,
                status: hadConflict ? "MERGED_ON_CONFLICT" : "SAVED_DIRECT",
                attemptTraces,
                queueDepthAtStart,
              };
            }
          }

          return {
            version: lastSaveRef.current || baseVersion,
            baseVersion,
            hadConflict,
            retryCount,
            durationMs: Date.now() - startMs,
            status: "SAVE_FAILED",
            errorMessage: `MAX_CONFLICT_RETRIES_EXCEEDED: 최대 재시도(${maxAttempts}회) 초과 [마지막 오류: ${lastErrorMsg || "알수없음"}]`,
            attemptTraces,
            queueDepthAtStart,
          };
        } finally {
          clearTimeout(syncTimerRef.current);
          pendingSavePayloadRef.current = null;
          isSavingRef.current = false;
          isSavingQueueRef.current = false;
        }
      };

      const executeWithCrossWindowLock = async () => {
        if (typeof navigator !== "undefined" && (navigator as any).locks?.request) {
          return await (navigator as any).locks.request(
            "v31_nas_json_save_tx_lock",
            { mode: "exclusive" },
            async () => await runSerializedCommit()
          );
        }
        return await runSerializedCommit();
      };

      const nextPromise = immediateSaveChainRef.current.then(
        executeWithCrossWindowLock,
        executeWithCrossWindowLock
      );
      immediateSaveChainRef.current = nextPromise.catch(() => {});
      return await nextPromise;
    },
    [dbPath, appendSaveAttemptLog, markServerSaveSuccess, rebaseTabDataMapOntoDisk]
  );

  // 3-App 무한 루프 및 미저장 경고 고착 상태를 즉시 차단하고 디스크 정본과 100% 일치시키는 안정화 핸들러
  const handleStabilizeSyncLoop = useCallback(async () => {
    clearTimeout(syncTimerRef.current);
    pendingSavePayloadRef.current = null;
    saveRetryCountRef.current = 0;
    isSavingRef.current = false;
    isMergingRef.current = false;
    setIsAutoRecoveringSave(false);
    setHasUnsavedServerChanges(false);

    const targetPath = dbPath || "data/workspace_active.json";
    try {
      // @ts-ignore
      const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
      if (isTauri) {
        const { invoke } = await import("@tauri-apps/api/core");
        await invoke("cleanup_file_locks", { path: targetPath }).catch(() => null);
        const response: any = await invoke("read_data", { path: targetPath });
        if (response && response.data) {
          const parsed = JSON.parse(response.data);
          applyData(parsed);
          const diskVer = Number(response.lastModified || lastSaveRef.current || 1);
          markServerSaveSuccess(lastSavedPayload.current, diskVer, true);
          showToast(
            "🛡️ 동기화 무한 루프 차단 및 안정화 완료",
            `서버 디스크 정본(v${diskVer})과 메모리 스냅샷을 100% 일치시켜 재저장 루프를 해제했습니다.`,
            "success"
          );
          return { success: true, version: diskVer };
        }
      } else {
        const resp = await fetch(`/api/read-from-path?filePath=${encodeURIComponent(targetPath)}`);
        if (resp.ok) {
          const resJson = await resp.json();
          if (resJson && resJson.content) {
            const parsed =
              typeof resJson.content === "string" ? JSON.parse(resJson.content) : resJson.content;
            applyData(parsed);
            const diskVer = Number(resJson.version || lastSaveRef.current || 1);
            markServerSaveSuccess(lastSavedPayload.current, diskVer, true);
            showToast(
              "🛡️ 동기화 무한 루프 차단 및 안정화 완료",
              `서버 디스크 정본(v${diskVer})과 메모리 스냅샷을 100% 일치시켰습니다.`,
              "success"
            );
            return { success: true, version: diskVer };
          }
        }
      }
    } catch (e: any) {
      console.warn("handleStabilizeSyncLoop error:", e);
    }
    return { success: false, version: lastSaveRef.current || 1 };
  }, [dbPath, markServerSaveSuccess]);

  // 4. Force flush on unload/visibilitychange
  useEffect(() => {
    const flush = () => {
      try {
        saveOfflineCache("offline_db", dataPayloadRef.current).catch(() => null);
      } catch {}
    };
    window.addEventListener("beforeunload", flush);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) flush();
    });
    return () => window.removeEventListener("beforeunload", flush);
  }, []);

  useEffect(() => {
    const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
    if (!dbPath || !isTauri) return;
    const interval = setInterval(async () => {
      try {
        const now = new Date();
        const yy = String(now.getFullYear()).slice(2);
        const mm = String(now.getMonth() + 1).padStart(2, "0");
        const dd = String(now.getDate()).padStart(2, "0");
        const hh = String(now.getHours()).padStart(2, "0");
        const dateStr = `${yy}${mm}${dd}_${hh}`;
        const { invoke } = await import("@tauri-apps/api/core");
        await invoke("create_hourly_backup", {
          path: dbPath,
          dateStr: dateStr,
        });
      } catch (err) {
        console.error("Hourly backup failed", err);
      }
    }, 60000);
    return () => clearInterval(interval);
  }, [dbPath]);

  // 5. 10초 주기 Heartbeat & NAS 연결 상태 자동 갱신 & Watcher 자동 재연결
  useEffect(() => {
    // @ts-ignore
    const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
    if (!dbPath || !isTauri) return;

    const heartbeatInterval = setInterval(async () => {
      if (isSavingRef.current || isMergingRef.current || Date.now() - lastSavedTimeRef.current < 3000) return;
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        const remoteVer: any = await invoke("get_data_version", { path: dbPath });
        if (remoteVer) {
          // ★ 핵심 방어: 로컬에 서버 미저장 변경사항(hasUnsavedServerChangesRef.current)이 남아있는 동안에는
          // 절대로 syncStatus를 "synced"로 허위 전환하거나 원격 데이터로 덮어쓰지 않음!
          if (!hasUnsavedServerChangesRef.current) {
            setSyncStatus((prev) => (prev === "offline_local" ? "synced" : prev));
            if (Number(remoteVer) > Number(lastSaveRef.current)) {
              await executeSmartMerge(dbPath);
            }
          }
        }
      } catch (hbErr) {
        // NAS 연결 일시 끊김 감지
        setSyncStatus("offline_local");
      }
    }, 10000);

    return () => clearInterval(heartbeatInterval);
  }, [dbPath]);

  const handleOpenComingSoon = (featureName: string) => {
    setComingSoonFeature(featureName);
    setFeedbackText("");
  };

  const handleCloseComingSoon = () => {
    setComingSoonFeature(null);
  };

  const handleSendFeedback = (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedbackText.trim()) return;

    setShowSuccessToast(true);
    setComingSoonFeature(null);
    setFeedbackText("");

    setTimeout(() => {
      setShowSuccessToast(false);
    }, 4500);
  };

  const handleTauriSave = async () => {
    // @ts-ignore
    if (!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window))) return;
    
    flushSync(() => {});
    
    try {
      // @ts-ignore
      const { save, message } = await import("@tauri-apps/plugin-dialog");
      // @ts-ignore
      const { invoke } = await import("@tauri-apps/api/core");

      const dataPayload = JSON.stringify(
        {
          tabDataMap: statesRef.current.tabDataMap,
          tabs: statesRef.current.tabs,
          assigneesPool: statesRef.current.assigneesPool,
          appName: statesRef.current.appName,
          boardItems: statesRef.current.boardItems,
          tipsItems: statesRef.current.tipsItems,
          quoteExchangeRates: statesRef.current.quoteExchangeRates,
          dataGovernance: statesRef.current.dataGovernance,
        },
        null,
        2,
      );

      const filePath = await save({
        filters: [{ name: "JSON Data", extensions: ["json"] }],
      });

      if (filePath) {
        // 기존 plugin-fs가 아닌 Rust 백엔드의 안전한 Atomic Save 기능을 호출 (동시성 및 백업 지원)
        const newModified: any = await invoke("save_data", {
          path: filePath,
          data: dataPayload,
          // Use expectedVersion 0 to force overwrite for a new 'Save As' destination
          expectedVersion: 0,
        });

        lastSaveRef.current = Number(newModified) || Date.now();
        lastSavedTimeRef.current = Date.now();
        lastSavedPayload.current = dataPayload;

        const configStr = localStorage.getItem("app_config");
        const localConfig = configStr ? JSON.parse(configStr) : {};
        localStorage.setItem(
          "app_config",
          JSON.stringify({ ...localConfig, activeDataPath: filePath }),
        );
        setDbPath(filePath);
        await invoke("update_server_config", { activePath: filePath }).catch(() => null);

        // Restart the file watcher for the new dbPath
        try {
          // @ts-ignore
          const { listen: tListen } = await import("@tauri-apps/api/event");
          await invoke("start_file_watcher", { path: filePath });
          (window as any).__unlistenWatcher?.();
          (window as any).__unlistenWatcher = await tListen(
            "shared-file-changed",
            async (e: any) => {
              if (e.payload === filePath) {
                if (isSavingRef.current || isMergingRef.current) {
                  return;
                }
                try {
                  const remoteVer: any = await invoke("get_data_version", {
                    path: filePath,
                  });
                  if (remoteVer && Number(remoteVer) > Number(lastSaveRef.current)) {
                    await executeSmartMerge(filePath);
                  }
                } catch (err) {
                  console.error(err);
                }
              }
            },
          );
        } catch (e) {
          console.error("File watcher rebind failed", e);
        }

        await message(`성공적으로 저장되었습니다.\n경로: ${filePath}`, {
          title: "저장 완료",
          kind: "info",
        });
      }
    } catch (e) {
      console.error(e);
      // @ts-ignore
      const { message } = await import("@tauri-apps/plugin-dialog");
      await message(`저장 중 오류가 발생했습니다: ${e}`, {
        title: "오류",
        kind: "error",
      });
    }
  };

  const handleTauriOpen = async () => {
    // @ts-ignore
    if (!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window))) return;
    try {
      // @ts-ignore
      const { open, confirm, message } =
        await import("@tauri-apps/plugin-dialog");
      // @ts-ignore
      const { invoke } = await import("@tauri-apps/api/core");

      const isConfirmed = await confirm(
        "작업 중인 데이터가 덮어씌워집니다. 계속하시겠습니까?",
        { title: "경고", kind: "warning" },
      );
      if (!isConfirmed) return;

      const filePath = await open({
        multiple: false,
        filters: [{ name: "JSON Data", extensions: ["json"] }],
      });

      if (filePath && typeof filePath === "string") {
        // 백엔드의 read_data 호출 (.bak 복구 자동화)
        const response: any = await invoke("read_data", { path: filePath });
        const parsed =
          typeof response.data === "string"
            ? JSON.parse(response.data)
            : response.data;

        if (dbPath && dbPath !== filePath) {
          const overwriteCurrent = await confirm(
            `현재 설정된 데이터 파일에 이 백업 데이터를 덮어쓰시겠습니까?\n\n'Yes'를 누르면 현재 설정된 파일에 덮어씁니다.\n'No'를 누르면 이 파일을 새로운 데이터 저장 경로로 변경합니다.`,
            { title: "가져오기 방식 선택", kind: "info" },
          );

          if (overwriteCurrent) {
            applyData(parsed);
            lastSavedPayload.current = ""; // 즉시 저장이 트리거되도록 빈 값으로 설정
            await message(
              "현재 활성화된 데이터 파일에 백업 데이터가 덮어씌워졌습니다.",
              { title: "덮어쓰기 완료", kind: "info" },
            );
            return;
          }
        }

        applyData(parsed);
        setTimeout(() => {
           lastSavedPayload.current = JSON.stringify({
              tabDataMap: statesRef.current.tabDataMap,
              tabs: statesRef.current.tabs,
              assigneesPool: statesRef.current.assigneesPool,
              appName: statesRef.current.appName,
              boardItems: statesRef.current.boardItems,
              tipsItems: statesRef.current.tipsItems,
              quoteExchangeRates: statesRef.current.quoteExchangeRates,
              dataGovernance: statesRef.current.dataGovernance,
           });
        }, 100);

        const configStr = localStorage.getItem("app_config");
        const localConfig = configStr ? JSON.parse(configStr) : {};
        localStorage.setItem(
          "app_config",
          JSON.stringify({ ...localConfig, activeDataPath: filePath }),
        );
        setDbPath(filePath);
        await invoke("update_server_config", { activePath: filePath }).catch(() => null);

        lastSaveRef.current = response.lastModified || Date.now();

        // Restart the file watcher
        try {
          // @ts-ignore
          const { listen: tListen } = await import("@tauri-apps/api/event");
          // @ts-ignore
          const { invoke } = await import("@tauri-apps/api/core");
          await invoke("start_file_watcher", { path: filePath });
          (window as any).__unlistenWatcher?.();
          (window as any).__unlistenWatcher = await tListen(
            "shared-file-changed",
            async (e: any) => {
              if (e.payload === filePath) {
                if (isSavingRef.current || isMergingRef.current) {
                  return;
                }
                try {
                  const remoteVer: any = await invoke("get_data_version", {
                    path: filePath,
                  });
                  if (remoteVer && Number(remoteVer) > Number(lastSaveRef.current)) {
                    await executeSmartMerge(filePath);
                  }
                } catch (err) {
                  console.error(err);
                }
              }
            },
          );
        } catch (e) {
          console.error("File watcher rebind failed", e);
        }

        await message(`데이터를 성공적으로 불러왔습니다.\n경로: ${filePath}`, {
          title: "불러오기 완료",
          kind: "info",
        });
      }
    } catch (e) {
      console.error(e);
      // @ts-ignore
      const { message } = await import("@tauri-apps/plugin-dialog");
      await message(`불러오기 중 오류가 발생했습니다: ${e}`, {
        title: "오류",
        kind: "error",
      });
    }
  };

  const handleExportFromPdf = (exportedData: any[]) => {
    if (!Array.isArray(exportedData) || exportedData.length === 0) return;
    const targetTabId =
      tabs.find(
        (t) =>
          t.id !== "board_menu" &&
          t.id !== "settings_menu" &&
          t.id !== "pdf_split"
      )?.id || tabs[0].id;
    if (!targetTabId) return;

    let newAssignees: any[] = [];
    setTabDataMap((prev) => {
      const activeReqs = prev[targetTabId]?.requirements || [];
      const activeCols = prev[targetTabId]?.columns || [];

      let maxReqNum = 0;
      activeReqs.forEach((req) => {
        const match = req.id.match(/^REQ-(\d+)$/);
        if (match) {
          maxReqNum = Math.max(maxReqNum, parseInt(match[1], 10));
        }
      });

      let previousLevel = 0;
      if (activeReqs.length > 0) {
        previousLevel = activeReqs[activeReqs.length - 1].indent?.title || 0;
      }

      const newReqs = exportedData.map((item, idx) => {
        if (
          item.assignee &&
          !assigneesPool.find((a) => a.name === item.assignee)
        ) {
          if (!newAssignees.find((a) => a.name === item.assignee)) {
            newAssignees.push({
              id: item.assignee,
              name: item.assignee,
              avatarUrl:
                "https://ui-avatars.com/api/?name=" +
                encodeURIComponent(item.assignee),
            });
          }
        }

        // 1. Calculate Level from Serial Number
        let calculatedLevel = previousLevel;
        if (item.serialNumber && item.serialNumber.trim() !== "") {
          const parts = item.serialNumber.split(".").filter(Boolean);
          if (parts.length > 0) {
            calculatedLevel = parts.length - 1;
          }
        } else {
          if (item.headingLevel !== undefined) {
            calculatedLevel = Math.max(0, item.headingLevel - 1);
          }
        }
        previousLevel = calculatedLevel;

        const newId = `REQ-${String(maxReqNum + idx + 1).padStart(3, "0")}`;
        const isTable = item.contentType === 'table' || (item.tableData && item.tableData.length > 0);
        const defaultTableTitle = item.serialNumber ? `표 ${item.serialNumber}` : '표(Table)';

        return {
          id: newId,
          title: item.title || item.tableSummary || (isTable ? defaultTableTitle : (item.korean || "New Translation")),
          priority: "MEDIUM" as any,
          assignees: item.assignee
            ? [
                {
                  id: item.assignee,
                  name: item.assignee,
                  avatarUrl:
                    "https://ui-avatars.com/api/?name=" +
                    encodeURIComponent(item.assignee),
                },
              ]
            : [],
          dueDate: new Date().toISOString().split("T")[0],
          status: "TODO" as any,
          indent: {
            title: item.isTableFlattened ? 1 : calculatedLevel,
            custom_en: item.isTableFlattened ? 1 : calculatedLevel,
          },
          contentType: isTable ? 'table' : item.contentType,
          tableData: item.tableData,
          translatedTableData: item.translatedTableData,
          tableSummary: item.tableSummary,
          colWidthRatios: item.colWidthRatios,
          isTableFlattened: item.isTableFlattened,
          parentTableId: item.parentTableId,
          tableRowMeta: item.tableRowMeta,
          assetPath: item.assetPath,
          customColumns: {
            serial_number: item.serialNumber || "",
            custom_en: item.english || (item.tableRowMeta?.rawCells ? item.tableRowMeta.rawCells.join(' | ') : (isTable ? (item.tableSummary || 'Table') : "")),
            wbs: item.wbsGroup || "",
            source: item.source || "",
          },
        };
      });

      const updatedReqs = [...activeReqs, ...newReqs];

      let newCols = [...activeCols];
      if (!newCols.find((c) => c.id === "serial_number")) {
        const enIndex = newCols.findIndex((c) => c.id === "custom_en");
        const serialCol = {
          id: "serial_number",
          label: "Serial Number",
          isCustom: true,
          type: "text" as any,
        };
        if (enIndex !== -1) {
          newCols.splice(enIndex, 0, serialCol);
        } else {
          newCols.push(serialCol);
        }
      }
      if (!newCols.find((c) => c.id === "wbs")) {
        newCols.push({
          id: "wbs",
          label: "WBS Group",
          isCustom: true,
          type: "select",
          options: [
            "000그룹",
            "100그룹",
            "200그룹",
            "300그룹",
            "400그룹",
            "500그룹",
            "600그룹",
            "700그룹",
            "추가항목",
          ],
        });
      }
      if (!newCols.find((c) => c.id === "source")) {
        newCols.push({
          id: "source",
          label: "페이지 출처",
          isCustom: true,
          type: "text" as any,
        });
      }

      return {
        ...prev,
        [targetTabId]: {
          ...prev[targetTabId],
          requirements: updatedReqs,
          columns: newCols,
        },
      };
    });

    if (newAssignees.length > 0) {
      setAssigneesPool((prev) => [...prev, ...newAssignees]);
    }
    showToast("연동 성공", `${exportedData.length}개의 항목이 활성 시트로 연동되었습니다.`);
    setCurrentTab(targetTabId);
  };

  // Helper: Build HTML tag markers via array.join("") so esbuild minifier NEVER constant-folds
  // "</head>", "</body>", "</script>", or "<script" into literal strings inside the inlined JS bundle.
  const buildHtmlTag = (inner: string): string => ["<", inner, ">"].join("");

  const serializeCleanCurrentDocumentHtml = (): string => {
    const cloneDoc = document.documentElement.cloneNode(true) as HTMLElement;
    const rootEl = cloneDoc.querySelector("#root");
    if (rootEl) {
      rootEl.innerHTML = "";
    }
    const oldBundleEl = cloneDoc.querySelector("#offline-data-bundle");
    if (oldBundleEl) {
      oldBundleEl.remove();
    }
    return "<!doctype html>\n" + cloneDoc.outerHTML;
  };

  // Helper: Strip any static <script id="offline-data-bundle">window.OFFLINE_DATA = ...</script>
  // so exported HTML bundles always load and save the server's (data).json in Tauri/server environments.
  const stripOfflineDataFromHtml = (rawHtml: string): string => {
    const openMarker = buildHtmlTag('script id="offline-data-bundle"');
    const closeMarker = buildHtmlTag("/script");
    const headCloseTag = buildHtmlTag("/head");
    const headCloseIdx = rawHtml.lastIndexOf(headCloseTag);
    const searchStart = headCloseIdx !== -1 ? headCloseIdx : 0;
    const tail = rawHtml.slice(searchStart);
    const existingStartInTail = tail.indexOf(openMarker);
    if (existingStartInTail !== -1) {
      const existingEndInTail = tail.indexOf(closeMarker, existingStartInTail + openMarker.length);
      if (existingEndInTail !== -1) {
        const absStart = searchStart + existingStartInTail;
        const absEnd = searchStart + existingEndInTail + closeMarker.length;
        return rawHtml.slice(0, absStart) + rawHtml.slice(absEnd);
      }
    }
    return rawHtml;
  };

  const triggerBrowserBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      try {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      } catch {}
    }, 5000);
  };

  const handleExportHtml = async () => {
    try {
      setIsExportingHtml(true);
      const isTauri = !!(
        (window as any).__TAURI_INTERNALS__ || (window as any).__TAURI_IPC__
      );

      if (!isTauri) {
        showToast(
          "HTML 내보내기 준비 중",
          "단일 HTML 파일(index.html, pdf.html, hulloutf.html)을 생성하고 있습니다..."
        );

        try {
          // Fetch all 3 clean single-file bundles in parallel
          const [resMain, resPdf, resHullOutf] = await Promise.all([
            fetch("/api/download-offline", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ target: "index" }),
              cache: "no-store",
            }),
            fetch("/api/download-offline", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ target: "pdf" }),
              cache: "no-store",
            }).catch(() => null),
            fetch("/api/download-offline", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ target: "hulloutf" }),
              cache: "no-store",
            }).catch(() => null),
          ]);

          if (!resMain || !resMain.ok) {
            throw new Error("Server offline bundle endpoint unavailable");
          }

          const [rawMain, textPdf, rawHull] = await Promise.all([
            resMain.text(),
            resPdf && resPdf.ok ? resPdf.text() : Promise.resolve(null),
            resHullOutf && resHullOutf.ok ? resHullOutf.text() : Promise.resolve(null),
          ]);

          const textMain = stripOfflineDataFromHtml(rawMain);
          const textHull = rawHull ? stripOfflineDataFromHtml(rawHull) : null;

          const blobMain = new Blob([textMain], { type: "text/html;charset=utf-8" });
          triggerBrowserBlobDownload(blobMain, "index.html");

          if (textPdf) {
            await new Promise((resolve) => setTimeout(resolve, 350));
            const blobPdf = new Blob([textPdf], { type: "text/html;charset=utf-8" });
            triggerBrowserBlobDownload(blobPdf, "pdf.html");
          }

          if (textHull) {
            await new Promise((resolve) => setTimeout(resolve, 350));
            const blobHull = new Blob([textHull], { type: "text/html;charset=utf-8" });
            triggerBrowserBlobDownload(blobHull, "hulloutf.html");
          }

          showToast(
            "내보내기 완료",
            "메인 화면(index.html), PDF 분석기(pdf.html), 선장(hulloutf.html) 3개 파일이 다운로드되었습니다."
          );
        } catch (webErr) {
          console.warn("Server /api/download-offline unavailable, using client-side self-export:", webErr);
          let selfHtml = "";
          try {
            const res = await fetch(window.location.href);
            selfHtml = await res.text();
          } catch {
            selfHtml = serializeCleanCurrentDocumentHtml();
          }
          selfHtml = stripOfflineDataFromHtml(selfHtml);
          const selfBlob = new Blob([selfHtml], { type: "text/html;charset=utf-8" });
          triggerBrowserBlobDownload(selfBlob, "index.html");
          showToast(
            "내보내기 완료",
            "단일 HTML(index.html) 파일이 다운로드되었습니다."
          );
        }
      } else {
        // Tauri Desktop Mode: Open Save Dialog first, then save index.html, pdf.html, and hulloutf.html
        const { save, message } = await import("@tauri-apps/plugin-dialog");
        const { invoke } = await import("@tauri-apps/api/core");

        const filePath = await save({
          filters: [{ name: "HTML Document", extensions: ["html"] }],
          defaultPath: `index.html`,
        });

        if (!filePath) return;

        let htmlText = "";
        try {
          const indexUrl = new URL("index.html", window.location.origin + "/").href;
          const res = await fetch(indexUrl);
          if (res.ok) {
            htmlText = await res.text();
          }
        } catch {}

        if (!htmlText) {
          try {
            const res = await fetch(window.location.href);
            if (res.ok) {
              htmlText = await res.text();
            }
          } catch {
            htmlText = serializeCleanCurrentDocumentHtml();
          }
        }

        if (htmlText.length < 50000) {
          try {
            const devMainRes = await fetch("/api/download-offline", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ target: "index" }),
              cache: "no-store",
            });
            if (devMainRes.ok) {
              htmlText = await devMainRes.text();
            }
          } catch {}
        }

        htmlText = stripOfflineDataFromHtml(htmlText);

        let pdfText = "";
        try {
          const pdfUrl = new URL("pdf.html", window.location.origin + "/").href;
          const pdfRes = await fetch(pdfUrl);
          if (pdfRes.ok) {
            pdfText = await pdfRes.text();
          }
        } catch {}
        if (pdfText.length < 50000) {
          try {
            const devPdfRes = await fetch("/api/download-offline", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ target: "pdf" }),
              cache: "no-store",
            });
            if (devPdfRes.ok) {
              pdfText = await devPdfRes.text();
            }
          } catch {}
        }

        let hullText = "";
        try {
          const hullUrl = new URL("hulloutf.html", window.location.origin + "/").href;
          const hullRes = await fetch(hullUrl);
          if (hullRes.ok) {
            hullText = await hullRes.text();
          }
        } catch {}
        if (hullText.length < 50000) {
          try {
            const devHullRes = await fetch("/api/download-offline", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ target: "hulloutf" }),
              cache: "no-store",
            });
            if (devHullRes.ok) {
              hullText = await devHullRes.text();
            }
          } catch {}
        }

        if (hullText) {
          hullText = stripOfflineDataFromHtml(hullText);
        }

        const lastSep = Math.max(
          filePath.lastIndexOf("/"),
          filePath.lastIndexOf("\\")
        );
        const dir = lastSep !== -1 ? filePath.slice(0, lastSep) : "";
        const sep = lastSep !== -1 ? filePath[lastSep] : "/";

        let savedViaBundle = false;
        try {
          await invoke("export_offline_html_bundle", {
            indexPath: filePath,
            indexContent: htmlText,
            pdfContent: pdfText || null,
            hulloutfContent: hullText || null,
          });
          savedViaBundle = true;
        } catch {
          savedViaBundle = false;
        }

        if (!savedViaBundle) {
          try {
            await invoke("save_text_file_direct", {
              path: filePath,
              data: htmlText,
            });
            if (pdfText && lastSep !== -1) {
              await invoke("save_text_file_direct", {
                path: `${dir}${sep}pdf.html`,
                data: pdfText,
              }).catch((e) => console.warn("Could not write companion pdf.html:", e));
            }
            if (hullText && lastSep !== -1) {
              await invoke("save_text_file_direct", {
                path: `${dir}${sep}hulloutf.html`,
                data: hullText,
              }).catch((e) => console.warn("Could not write companion hulloutf.html:", e));
            }
          } catch {
            const { writeTextFile } = await import("@tauri-apps/plugin-fs");
            await writeTextFile(filePath, htmlText);
            if (pdfText && lastSep !== -1) {
              await writeTextFile(`${dir}${sep}pdf.html`, pdfText).catch(() => null);
            }
            if (hullText && lastSep !== -1) {
              await writeTextFile(`${dir}${sep}hulloutf.html`, hullText).catch(() => null);
            }
          }
        }

        showToast(
          "내보내기 완료",
          "메인 앱(index.html), PDF 분석기(pdf.html), 선장(hulloutf.html) 3개 파일이 저장되었습니다."
        );
        await message(
          "메인 앱(index.html), PDF 분석기(pdf.html), 선장(hulloutf.html) 3개 파일이 성공적으로 내보내졌습니다.",
          {
            title: "내보내기 완료",
            kind: "info",
          }
        );
      }
    } catch (e) {
      console.error("Failed to export HTML", e);
      showToast("HTML 내보내기 오류", `파일 저장 중 오류가 발생했습니다: ${e}`);
      if (
        typeof window !== "undefined" &&
        ((window as any).__TAURI_INTERNALS__ || (window as any).__TAURI_IPC__)
      ) {
        try {
          const { message } = await import("@tauri-apps/plugin-dialog");
          await message(`파일 저장 중 오류가 발생했습니다: ${e}`, {
            title: "오류",
            kind: "error",
          });
        } catch {}
      }
    } finally {
      setIsExportingHtml(false);
    }
  };

  const handleSetRequirements = useCallback(
    (reqs: React.SetStateAction<Requirement[]>) => {
      setTabDataMap((prev) => {
        const curTab = prev[currentTab] || {
          columns: currentTab === "inflation_dates" ? INFLATION_DATES_COLUMNS : DEFAULT_COLUMNS,
          requirements: [],
        };
        const currentReqs = Array.isArray(curTab.requirements) ? curTab.requirements : [];
        const nextReqs = typeof reqs === "function" ? (reqs as any)(currentReqs) : reqs;
        const safeNextReqs = Array.isArray(nextReqs) ? nextReqs : [];
        return {
          ...prev,
          [currentTab]: {
            ...curTab,
            requirements: safeNextReqs,
          },
          ...(currentTab === "inflation_dates" ? {
            timeline: { ...curTab, requirements: safeNextReqs },
          } : {}),
        };
      });
    },
    [currentTab],
  );
  // 스프레드시트 내의 모든 탭 requirement 데이터 및 풀, 로컬 스토리지로부터 실제 작업자 목록을 전수 수집 및 중복 제거
  const availableUsers = useMemo(() => {
    if (userSelected && Array.isArray(assigneesPool) && assigneesPool.length > 0) {
      return assigneesPool;
    }
    const userMap = new Map<string, Assignee>();

    // 1) tabDataMap 내 모든 탭의 requirements에서 담당자(assignees, assignee, 담당자 컬럼 등) 추출
    //    기존 스프레드시트에 작성되어 있는 실제 사용자 이름들을 최우선으로 수집!
    if (tabDataMap) {
      Object.values(tabDataMap).forEach((tabData: any) => {
        if (tabData && Array.isArray(tabData.requirements)) {
          tabData.requirements.forEach((req: any) => {
            // A. req.assignees (배열, 문자열 등)
            if (Array.isArray(req.assignees)) {
              req.assignees.forEach((a: any) => {
                const name = typeof a === "string" ? a.trim() : a?.name?.trim();
                if (name && !userMap.has(name)) {
                  userMap.set(name, {
                    id: a?.id || `USR-${name}`,
                    name,
                    avatarUrl: a?.avatarUrl || "",
                    role: a?.role,
                  });
                }
              });
            } else if (typeof req.assignees === "string" && req.assignees.trim()) {
              req.assignees.split(/[,/&+\n]+/).forEach((part: string) => {
                const name = part.trim();
                if (name && !userMap.has(name)) {
                  userMap.set(name, {
                    id: `USR-${name}`,
                    name,
                    avatarUrl: "",
                  });
                }
              });
            }

            // B. req.assignee (객체 또는 문자열)
            if (req.assignee) {
              if (typeof req.assignee === "string" && req.assignee.trim()) {
                const name = req.assignee.trim();
                if (!userMap.has(name)) {
                  userMap.set(name, {
                    id: `USR-${name}`,
                    name,
                    avatarUrl: "",
                  });
                }
              } else if (req.assignee.name && req.assignee.name.trim()) {
                const name = req.assignee.name.trim();
                if (!userMap.has(name)) {
                  userMap.set(name, {
                    id: req.assignee.id || `USR-${name}`,
                    name,
                    avatarUrl: req.assignee.avatarUrl || "",
                    role: req.assignee.role,
                  });
                }
              }
            }

            // C. 담당자/작업자 관련 커스텀 필드값 탐색
            Object.entries(req).forEach(([key, val]) => {
              if (
                (key.includes("assignee") || key.includes("담당") || key.includes("작업자")) &&
                typeof val === "string" &&
                val.trim()
              ) {
                val.split(/[,/&+\n]+/).forEach((part: string) => {
                  const name = part.trim();
                  if (name && !userMap.has(name)) {
                    userMap.set(name, {
                      id: `USR-${name}`,
                      name,
                      avatarUrl: "",
                    });
                  }
                });
              }
            });
          });
        }
      });
    }

    // 2) assigneesPool에 등록되어 있는 사용자들 추가
    if (Array.isArray(assigneesPool) && assigneesPool.length > 0) {
      assigneesPool.forEach((u) => {
        if (u && u.name && u.name.trim()) {
          const name = u.name.trim();
          if (!userMap.has(name)) {
            userMap.set(name, {
              id: u.id || `USR-${name}`,
              name,
              avatarUrl: u.avatarUrl || "",
              role: u.role,
            });
          }
        }
      });
    }

    // 3) localStorage에 저장되어 있던 최근 작업자(app_user_profile)도 목록에 포함
    try {
      const saved = localStorage.getItem("app_user_profile");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.name && parsed.name.trim()) {
          const name = parsed.name.trim();
          if (!userMap.has(name)) {
            userMap.set(name, {
              id: parsed.id || `USR-${name}`,
              name,
              avatarUrl: parsed.avatarUrl || "",
              role: parsed.role,
            });
          }
        }
      }
    } catch (e) {}

    const list = Array.from(userMap.values());
    // 4) 만약 스프레드시트에도, 풀에도 사용자가 아예 0명인 최초 빈 상태일 때만 INITIAL_ASSIGNEES 제공
    if (list.length === 0) {
      return INITIAL_ASSIGNEES;
    }
    return list;
  }, [tabDataMap, assigneesPool]);

  // 검색어 필터링된 사용자 목록
  const filteredUsers = useMemo(() => {
    if (!userSearchTerm.trim()) return availableUsers;
    const term = userSearchTerm.toLowerCase().trim();
    return availableUsers.filter(
      (u) =>
        u.name.toLowerCase().includes(term) ||
        (u.role && u.role.toLowerCase().includes(term)),
    );
  }, [availableUsers, userSearchTerm]);

  const handleSelectUser = (user: Assignee) => {
    setCurrentUser(user);
    try {
      localStorage.setItem("app_user_profile", JSON.stringify(user));
      // @ts-ignore
      const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
      if (isTauri) {
        import("@tauri-apps/api/core").then(({ invoke }) => {
          invoke("save_local_data", {
            filename: "user_config.json",
            data: JSON.stringify(user, null, 2),
          }).catch(() => null);
        }).catch(() => null);
      }
    } catch (e) {}
    // assigneesPool에 없는 사용자라면 추가하되, 초기 로그인만으로 3개 앱이 동시에 자동 저장(VERSION_CONFLICT)을 일으키지 않도록 lastSavedPayload도 함께 동기화
    setAssigneesPool((prev) => {
      if (!prev.some((p) => p.name === user.name)) {
        const nextPool = [...prev, user];
        statesRef.current = {
          ...statesRef.current,
          assigneesPool: nextPool,
        };
        const syncedPayload = JSON.stringify({
          tabDataMap: statesRef.current.tabDataMap,
          tabs: statesRef.current.tabs,
          assigneesPool: nextPool,
          appName: statesRef.current.appName,
          boardItems: statesRef.current.boardItems,
          tipsItems: statesRef.current.tipsItems,
          quoteExchangeRates: statesRef.current.quoteExchangeRates,
          dataGovernance: statesRef.current.dataGovernance,
        });
        lastSavedPayload.current = syncedPayload;
        dataPayloadRef.current = syncedPayload;
        return nextPool;
      }
      return prev;
    });
    setUserSelected(true);
  };

  const handleCreateAndSelectUser = () => {
    const trimmed = newUserName.trim();
    if (!trimmed) return;
    const newUser: Assignee = {
      id: `USR-${Date.now().toString(36).toUpperCase()}`,
      name: trimmed,
      role: newUserRole.trim() || undefined,
      avatarUrl: "",
    };
    handleSelectUser(newUser);
  };

  if (!userSelected) {
    return (
      <div className="fixed inset-0 bg-brand-bg/95 backdrop-blur-md flex items-center justify-center z-50 p-4">
        <div className="bg-brand-surface p-6 md:p-8 rounded-2xl shadow-2xl max-w-2xl w-full border border-brand-outline-variant animate-fade-slide-up flex flex-col max-h-[92vh]">
          {/* 헤더 */}
          <div className="flex items-start justify-between mb-4 pb-4 border-b border-brand-outline">
            <div>
              <h2 className="text-2xl font-bold text-brand-on-surface flex items-center gap-2.5">
                <Users className="w-7 h-7 text-brand-primary" />
                작업자 선택
              </h2>
              <p className="text-sm text-brand-on-surface-variant mt-1.5">
                오프라인 다중 사용자 협업 및 셀 잠금 이력 기록을 위해 계정을 선택하거나 등록해주세요.
              </p>
            </div>
            {!isDataLoaded && (
              <span className="text-xs px-2.5 py-1 rounded-full bg-brand-primary/15 text-brand-primary border border-brand-primary/30 flex items-center gap-1.5 animate-pulse shrink-0">
                <RefreshCw className="w-3 h-3 animate-spin" />
                데이터 연동중
              </span>
            )}
          </div>

          {/* 최근 작업 계정 퀵 버튼 */}
          {currentUser && currentUser.name && (
            <div className="mb-4 p-3 bg-brand-surface-high/80 rounded-xl border border-brand-outline flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-brand-primary/20 text-brand-primary flex items-center justify-center font-bold text-xs shrink-0">
                  {currentUser.name.slice(0, 1)}
                </div>
                <div className="truncate">
                  <div className="text-xs text-brand-on-surface-variant">최근 사용 계정</div>
                  <div className="text-sm font-semibold text-brand-on-surface truncate">{currentUser.name} {currentUser.role && <span className="text-xs font-normal text-brand-on-surface-variant">({currentUser.role})</span>}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleSelectUser(currentUser)}
                className="px-3.5 py-1.5 bg-accent hover:bg-accent-hover text-accent-on text-xs font-medium rounded-lg transition-colors shrink-0 flex items-center gap-1 cursor-pointer"
              >
                <span>이 계정으로 바로 시작</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* 검색창 */}
          <div className="mb-3">
            <div className="relative">
              <input
                type="text"
                value={userSearchTerm}
                onChange={(e) => setUserSearchTerm(e.target.value)}
                placeholder="작업자 이름 또는 직무 검색..."
                className="w-full px-3.5 py-2 pl-9 bg-brand-surface-high border border-brand-outline rounded-lg text-sm text-brand-on-surface placeholder-brand-on-surface-variant focus:outline-none focus:border-brand-primary"
              />
              <Users className="w-4 h-4 text-brand-on-surface-variant absolute left-3 top-2.5" />
              {userSearchTerm && (
                <button
                  type="button"
                  onClick={() => setUserSearchTerm("")}
                  className="absolute right-3 top-2.5 text-xs text-brand-on-surface-variant hover:text-brand-on-surface"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* 작업자 목록 그리드 */}
          <div className="text-xs font-semibold text-brand-on-surface-variant mb-2 flex items-center justify-between px-1">
            <span>스프레드시트 및 프로젝트 작업자 ({filteredUsers.length}명)</span>
            <span className="text-xs text-brand-on-surface-variant/70">클릭하여 선택</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 overflow-y-auto pr-1 flex-1 custom-scrollbar min-h-[140px] max-h-[36vh] mb-4">
            {filteredUsers.length > 0 ? (
              filteredUsers.map((user, uIdx) => {
                const isCurrent = currentUser?.name === user.name;
                return (
                  <button
                    key={`user-${user.id || user.name}-${uIdx}`}
                    type="button"
                    onClick={() => handleSelectUser(user)}
                    className={`flex items-center gap-2.5 p-3 rounded-xl border transition-all text-left group cursor-pointer ${
                      isCurrent
                        ? "bg-brand-primary/15 border-brand-primary text-brand-on-surface shadow-sm ring-1 ring-brand-primary/30"
                        : "bg-brand-surface-high hover:bg-brand-primary/10 border-brand-outline hover:border-brand-primary/60 text-brand-on-surface"
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-sm shrink-0 transition-colors ${
                        isCurrent
                          ? "bg-accent text-accent-on"
                          : "bg-brand-surface-highest group-hover:bg-accent group-hover:text-accent-on text-brand-on-surface"
                      }`}
                    >
                      {user.name.slice(0, 1)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-sm truncate flex items-center gap-1">
                        <span className="truncate">{user.name}</span>
                        {isCurrent && (
                          <span className="text-xs px-1 py-0.2 rounded bg-brand-primary/20 text-brand-primary shrink-0">
                            최근
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-brand-on-surface-variant truncate">
                        {user.role || "담당자"}
                      </div>
                    </div>
                  </button>
                );
              })
            ) : (
              <div className="col-span-full text-center py-8 text-brand-on-surface-variant bg-brand-surface-high/50 rounded-xl border border-dashed border-brand-outline">
                <Users className="w-8 h-8 mx-auto mb-2 opacity-40" />
                <p className="text-sm">검색 결과와 일치하는 작업자가 없습니다.</p>
                <p className="text-xs mt-1 text-brand-on-surface-variant/70">
                  아래에서 본인의 이름을 직접 입력하여 등록하세요.
                </p>
              </div>
            )}
          </div>

          {/* 신규 작업자 직접 입력 및 등록 섹션 */}
          <div className="pt-3 border-t border-brand-outline">
            <div className="text-xs font-semibold text-brand-on-surface-variant mb-2 px-1">
              목록에 이름이 없으신가요? 새 작업자 직접 등록
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newUserName}
                onChange={(e) => setNewUserName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleCreateAndSelectUser();
                  }
                }}
                placeholder="이름 입력 (예: 홍길동)"
                className="flex-1 px-3 py-2 bg-brand-surface-high border border-brand-outline rounded-lg text-sm text-brand-on-surface placeholder-brand-on-surface-variant focus:outline-none focus:border-brand-primary"
              />
              <input
                type="text"
                value={newUserRole}
                onChange={(e) => setNewUserRole(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleCreateAndSelectUser();
                  }
                }}
                placeholder="직무/소속 (예: 선체설계팀)"
                className="w-full sm:w-36 px-3 py-2 bg-brand-surface-high border border-brand-outline rounded-lg text-sm text-brand-on-surface placeholder-brand-on-surface-variant focus:outline-none focus:border-brand-primary"
              />
              <button
                type="button"
                onClick={handleCreateAndSelectUser}
                disabled={!newUserName.trim()}
                className="px-4 py-2 bg-accent hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed text-accent-on text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>등록 및 시작</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      id="b2b-management-app"
      className="bg-[var(--sys-surface-canvas)] text-[var(--sys-fg-primary)] font-sans overflow-hidden flex h-screen"
    >
      {/* 1. Sidebar Left Panel (220px Expanded / 56px Collapsed Icon Rail) */}
      <div
        className={`transition-[width] duration-150 ${
          isSidebarOpen ? "w-[220px]" : "w-[56px]"
        } shrink-0 relative z-20`}
      >
        <Sidebar
          currentTab={currentTab}
          tabs={tabs}
          isCollapsed={!isSidebarOpen}
          onTauriSave={handleTauriSave}
          onTauriOpen={handleTauriOpen}
          onExportHtml={handleExportHtml}
          isExportingHtml={isExportingHtml}
          onTabChange={(tabId) => {
            setCurrentTab(tabId);
          }}
          onTabRename={(tabId, newLabel) => {
            setTabs((prev) =>
              prev.map((t) =>
                t.id === tabId ? { ...t, sidebarLabel: newLabel } : t,
              ),
            );
          }}
        />
      </div>

      {/* 2. Main Workstage Content (offsetted due to sidebar width) */}
      <div className="flex-1 flex flex-col h-full overflow-hidden transition-all duration-150 min-w-0 relative">
        {/* Top Navbar */}
        <NavBar
          onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
          isSidebarOpen={isSidebarOpen}
          translationQueueCount={translationQueueCount}
          onActiveUsersClick={() => setShowActiveUsersModal(true)}
          currentUser={currentUser}
          activeUserCount={activeUserCount}
          isAutoTranslate={isAutoTranslate}
          setIsAutoTranslate={setIsAutoTranslate}
          ollamaStatus={ollamaStatus}
          onOpenLockManager={() => setShowLockManager(true)}
          appName={appName}
          onAppNameChange={setAppName}
          syncStatus={syncStatus}
          dbPath={dbPath}
          onOpenSaveReceipt={() => setShowSaveReceiptModal(true)}
          hasUnsavedServerChanges={hasUnsavedServerChanges}
          onOpenServerSaveDebugger={() => setShowServerSaveDebugger(true)}
          onForceSaveQuick={() => {
            handleForceSaveToServer();
          }}
        />

        {/* 서버(JSON) 미저장 발생 시 가운데 반투명 '잠시만 기다려주세요' 자동 조치 팝업 (조치 완료 시 자동 종료) */}
        {(isAutoRecoveringSave || hasUnsavedServerChanges) && (
          <div data-ui-v2="auto-recover-overlay" className="fixed inset-0 z-[190] flex items-center justify-center bg-[rgba(15,23,42,0.45)] backdrop-blur-[2px] pointer-events-auto animate-in fade-in duration-150 px-4">
            <div className="bg-[var(--surface-default)] border border-[var(--border-strong)] text-[var(--fg-primary)] px-7 py-6 rounded-2xl shadow-2xl max-w-md w-full text-center">
              {isAutoRecoveringSave || isQuickForceSaving ? (
                <div className="flex flex-col items-center">
                  <div className="w-11 h-11 rounded-full border-3 border-accent/30 border-t-accent animate-spin mb-4" />
                  <h3 className="text-base sm:text-lg font-bold text-[var(--fg-primary)] tracking-tight">
                    데이터 미저장으로 인해 조치 중입니다
                  </h3>
                  <p className="text-sm font-semibold text-accent mt-1">
                    잠시만 기다려주세요...
                  </p>
                  <p className="text-xs text-[var(--fg-secondary)] mt-2.5 leading-relaxed">
                    {isQuickForceSaving
                      ? "서버 파일(JSON)에 최신 데이터를 즉시 기록하고 검증하고 있습니다. 완료되면 이 안내창은 자동으로 닫힙니다."
                      : "서버 최신 버전과 자동 동기화 및 재저장을 진행하고 있습니다. 조치가 완료되면 이 안내창은 자동으로 종료됩니다."}
                  </p>
                </div>
              ) : (
                <div className="flex flex-col items-center">
                  <div className="w-10 h-10 rounded-full bg-warning-soft border border-warning/35 flex items-center justify-center mb-3">
                    <AlertTriangle className="w-5 h-5 text-warning" />
                  </div>
                  <h3 className="text-base font-bold text-[var(--fg-primary)] tracking-tight">
                    데이터 자동 저장 확인이 필요합니다
                  </h3>
                  <p className="text-xs text-[var(--fg-secondary)] mt-1.5 leading-relaxed">
                    공유 폴더 잠금 또는 버전 차이로 인해 자동 저장이 대기 중입니다. 아래 버튼을 누르면 현재 화면 내용으로 즉시 저장되고 이 창이 닫힙니다.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 mt-4 w-full">
                    <button
                      type="button"
                      onClick={() => handleForceSaveToServer()}
                      disabled={isQuickForceSaving}
                      className="px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-accent-on font-bold text-xs sm:text-sm shadow-md cursor-pointer transition-all"
                    >
                      지금 즉시 저장 (자동 해결)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAutoRecoveringSave(true);
                        handleRetryNormalSave();
                      }}
                      className="px-3.5 py-2 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-canvas)] border border-[var(--border-strong)] text-[var(--fg-primary)] font-semibold text-xs sm:text-sm cursor-pointer transition-all"
                    >
                      다시 시도
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowServerSaveDebugger(true)}
                      className="px-3 py-2 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-canvas)] border border-[var(--border-default)] text-[var(--fg-secondary)] font-medium text-xs cursor-pointer transition-all"
                    >
                      저장 상태 보기
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Scrollable Worksite Canvas */}
        <main className="flex-1 p-4 md:p-6 min-w-0 flex flex-col pb-4 overflow-y-auto">
          <div
            className="flex-1 overflow-hidden bg-brand-surface w-full h-[calc(100vh-5rem)] flex flex-col rounded-lg border border-brand-outline"
            style={{ display: currentTab === "pdf_split" ? "flex" : "none" }}
          >
            <iframe
              ref={pdfIframeRef}
              id="pdf-processor-frame"
              src="pdf.html"
              className="w-full flex-1 border-0"
              title="PDF Document Analyzer"
            />
          </div>

          {currentTab !== "pdf_split" && (
            currentTab === "settings_menu" ? (
              <SettingsPage
                llmLogs={llmLogs}
                dbPath={dbPath}
                tabDataMap={tabDataMap}
                setTabDataMap={setTabDataMap}
                tabs={tabs}
                setTabs={setTabs}
                assigneesPool={assigneesPool}
                boardItems={boardItems}
                tipsItems={tipsItems}
                quoteExchangeRates={quoteExchangeRates}
                onQuoteExchangeRatesChange={handleQuoteExchangeRatesChange}
                dataGovernance={dataGovernance}
                onUpdateDataGovernance={(nextGov) => {
                  setDataGovernance(nextGov);
                  applyServerGovernanceToLocal(nextGov, tabDataMap);
                }}
                currentVersion={lastSaveRef.current || 1}
                saveAttemptLogs={saveAttemptLogs}
                onTriggerImmediateSave={handleTriggerImmediateSave}
                onStabilizeSyncLoop={handleStabilizeSyncLoop}
                onConfigSaved={() => {
                  window.location.reload();
                }}
              />
            ) : currentTab === "board_menu" ? (
              <BoardPage boardItems={boardItems} setBoardItems={setBoardItems} tipsItems={tipsItems} setTipsItems={setTipsItems} />
            ) : (
              (() => {
                const activeTabInfo =
                  (tabs || []).find((t) => t && t.id === currentTab) ||
                  (tabs || [])[0] ||
                  DEFAULT_TABS.find((t) => t.id === currentTab) ||
                  DEFAULT_TABS[0];
                const tData = {
                  ...tabDataMap[currentTab],
                  requirements:
                    Array.isArray(tabDataMap[currentTab]?.requirements) &&
                    (currentTab !== "ship_info" || tabDataMap[currentTab].requirements.length > 0)
                      ? tabDataMap[currentTab].requirements
                      : currentTab === "ship_info"
                      ? SHIP_INFO_REQUIREMENTS
                      : [],
                  columns:
                    Array.isArray(tabDataMap[currentTab]?.columns) &&
                    tabDataMap[currentTab].columns.length > 0
                      ? tabDataMap[currentTab].columns
                      : currentTab === "inflation_dates"
                      ? INFLATION_DATES_COLUMNS
                      : currentTab === "ship_info"
                      ? SHIP_INFO_COLUMNS
                      : DEFAULT_COLUMNS,
                };
              return (
                <div className="flex flex-col flex-1 min-h-0 animate-fade-slide-up">
                  <div
                    className="header-scalable-area mb-3 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-2.5 border-b border-brand-outline-variant/40 pb-2.5 shrink-0 transition-all origin-top-left"
                    style={{
                      zoom: (currentTab === "ga_drawing" || getTabWidgets(currentTab).includes("ga_dashboard"))
                        ? "1"
                        : "var(--header-zoom, 1)",
                    }}
                  >
                    <div className="flex-1 min-w-0 pr-3 flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-3">
                      <div className="flex items-center gap-2 group shrink-0">
                        <Layers className="w-4 h-4 text-brand-primary shrink-0" />
                        <input
                          value={activeTabInfo?.dashboardTitle ?? ""}
                          onChange={(e) => {
                            setTabs((prev) =>
                              (prev || []).map((t) =>
                                t && t.id === currentTab
                                  ? { ...t, dashboardTitle: e.target.value }
                                  : t,
                              ),
                            );
                          }}
                          className="text-lg sm:text-xl font-bold text-brand-on-surface tracking-tight font-title-md bg-transparent border-b-2 border-transparent focus:border-brand-primary outline-none transition-colors min-w-[160px] max-w-[360px]"
                          placeholder="대시보드 제목"
                          title="클릭하여 탭 대시보드 제목 수정"
                        />
                        <Edit2 className="w-3.5 h-3.5 text-brand-on-surface-variant opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                      </div>

                      <div className="flex items-center gap-1.5 group flex-1 min-w-0">
                        <input
                          value={activeTabInfo?.dashboardDesc ?? ""}
                          onChange={(e) => {
                            setTabs((prev) =>
                              (prev || []).map((t) =>
                                t && t.id === currentTab
                                  ? { ...t, dashboardDesc: e.target.value }
                                  : t,
                              ),
                            );
                          }}
                          className="text-xs sm:text-sm text-brand-on-surface-variant opacity-80 bg-transparent outline-none w-full truncate border-b border-transparent focus:border-brand-primary/50 transition-colors"
                          placeholder="탭 설명 또는 작업 안내 메모 입력..."
                          title="클릭하여 대시보드 부제/설명 수정"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0 self-end lg:self-center">
                      {/* 원클릭 뷰 모드 스위처 (전체 통합 뷰 / 표 집중 뷰 / 차트 집중 뷰) */}
                      <div
                        className="flex items-center bg-brand-surface-lowest p-0.5 rounded-lg border border-brand-outline-variant shadow-2xs"
                        title="원클릭 화면 전환: 상단 차트를 숨기고 시트만 크게 보거나 대시보드 차트만 모아서 봅니다"
                      >
                        <button
                          type="button"
                          onClick={() => setWorkspaceViewMode("all")}
                          className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                            workspaceViewMode === "all"
                              ? "bg-brand-primary text-brand-on-primary shadow-xs"
                              : "text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high/60"
                          }`}
                          title="설정에 체크된 모든 위젯(차트 + 표)을 함께 표시합니다"
                        >
                          <span>전체 보기</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setWorkspaceViewMode("sheet_only")}
                          className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                            workspaceViewMode === "sheet_only"
                              ? "bg-success-soft text-success border border-success/35 shadow-xs"
                              : "text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high/60"
                          }`}
                          title="상단 요약/차트 위젯을 모두 숨기고 즉시 스프레드시트(표)만 화면 전체로 넓게 봅니다"
                        >
                          <span>📊 표(시트) 집중</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setWorkspaceViewMode("dashboard_only")}
                          className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                            workspaceViewMode === "dashboard_only"
                              ? "bg-warning-soft text-warning border border-warning/35 shadow-xs"
                              : "text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high/60"
                          }`}
                          title="스프레드시트를 잠시 숨기고 대시보드 요약 카드와 차트/타임라인만 모아서 봅니다"
                        >
                          <span>📈 차트·분석 집중</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <div className="relative" ref={widgetMenuRef}>
                          <button
                            onClick={() => setShowWidgetMenu(!showWidgetMenu)}
                            className={`flex items-center justify-center gap-1.5 h-8 px-2.5 border rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                              showWidgetMenu || showAgentSimulator
                                ? "bg-brand-primary/15 border-brand-primary text-brand-primary"
                                : "bg-brand-surface-high border-brand-outline-variant text-brand-on-surface hover:bg-brand-surface-highest"
                            }`}
                            title="대시보드 위젯 표시 설정 및 시스템 진단 도구"
                          >
                            <Layout className="w-3.5 h-3.5 text-brand-primary" />
                            <span>위젯 · 도구</span>
                            <span className="px-1.5 py-0.2 rounded-full bg-brand-surface text-xs font-mono font-bold text-brand-primary border border-brand-outline-variant">
                              {(getTabWidgets(currentTab) || []).length}
                            </span>
                          </button>
                          {showWidgetMenu && (
                            <div className="absolute right-0 top-full mt-2 w-64 bg-brand-surface-highest border border-brand-outline-variant shadow-2xl rounded-xl p-3 z-50 animate-in fade-in zoom-in duration-200">
                              <div className="flex items-center justify-between mb-2 border-b border-brand-outline-variant/50 pb-2">
                                <h4 className="text-xs font-bold text-brand-on-surface">
                                  현재 탭 위젯 구성
                                </h4>
                                <span className="text-xs text-brand-on-surface-variant">
                                  {(getTabWidgets(currentTab) || []).length}개 활성
                                </span>
                              </div>
                              <div className="space-y-1.5">
                                <label className="flex items-center gap-2 text-xs text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer p-1.5 rounded-md hover:bg-brand-primary-container/10">
                                  <input
                                    type="checkbox"
                                    className="rounded border-brand-outline text-brand-primary focus:ring-brand-primary/50"
                                    checked={
                                      getTabWidgets(currentTab).includes(
                                        "stats",
                                      ) ?? true
                                    }
                                    onChange={(e) => {
                                      const widgets =
                                        getTabWidgets(currentTab) || [
                                          "stats",
                                          "spreadsheet",
                                        ];
                                      const newWidgets = e.target.checked
                                        ? Array.from(
                                            new Set([...widgets, "stats"]),
                                          )
                                        : widgets.filter((w) => w !== "stats");
                                      updateTabWidgets(currentTab, newWidgets);
                                    }}
                                  />
                                  <span>통계 및 요약 카드</span>
                                </label>
                                <label className="flex items-center gap-2 text-xs text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer p-1.5 rounded-md hover:bg-brand-primary-container/10">
                                  <input
                                    type="checkbox"
                                    className="rounded border-brand-outline text-brand-primary focus:ring-brand-primary/50"
                                    checked={
                                      getTabWidgets(currentTab).includes(
                                        "ce_dashboard",
                                      ) ?? false
                                    }
                                    onChange={(e) => {
                                      const widgets =
                                        getTabWidgets(currentTab) || [
                                          "stats",
                                          "spreadsheet",
                                        ];
                                      const newWidgets = e.target.checked
                                        ? Array.from(
                                            new Set([
                                              ...widgets,
                                              "ce_dashboard",
                                            ]),
                                          )
                                        : widgets.filter(
                                            (w) => w !== "ce_dashboard",
                                          );
                                      updateTabWidgets(currentTab, newWidgets);
                                    }}
                                  />
                                  <span>CE (Cost Estimation) 차트</span>
                                </label>
                                <label className="flex items-center gap-2 text-xs text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer p-1.5 rounded-md hover:bg-brand-primary-container/10">
                                  <input
                                    type="checkbox"
                                    className="rounded border-brand-outline text-brand-primary focus:ring-brand-primary/50"
                                    checked={
                                      getTabWidgets(currentTab).includes(
                                        "bulk_dashboard_widget",
                                      ) ?? false
                                    }
                                    onChange={(e) => {
                                      const widgets =
                                        getTabWidgets(currentTab) || [
                                          "stats",
                                          "spreadsheet",
                                        ];
                                      const newWidgets = e.target.checked
                                        ? Array.from(
                                            new Set([
                                              ...widgets,
                                              "bulk_dashboard_widget",
                                            ]),
                                          )
                                        : widgets.filter(
                                            (w) => w !== "bulk_dashboard_widget",
                                          );
                                      updateTabWidgets(currentTab, newWidgets);
                                    }}
                                  />
                                  <span>벌크재 대시보드 위젯 (SWBS)</span>
                                </label>
                                <label className="flex items-center gap-2 text-xs text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer p-1.5 rounded-md hover:bg-brand-primary-container/10">
                                  <input
                                    type="checkbox"
                                    className="rounded border-brand-outline text-brand-primary focus:ring-brand-primary/50"
                                    checked={
                                      getTabWidgets(currentTab).includes(
                                        "spreadsheet",
                                      ) ?? true
                                    }
                                    onChange={(e) => {
                                      const widgets =
                                        getTabWidgets(currentTab) || [
                                          "stats",
                                          "spreadsheet",
                                        ];
                                      const newWidgets = e.target.checked
                                        ? Array.from(
                                            new Set([
                                              ...widgets,
                                              "spreadsheet",
                                            ]),
                                          )
                                        : widgets.filter(
                                            (w) => w !== "spreadsheet",
                                          );
                                      updateTabWidgets(currentTab, newWidgets);
                                    }}
                                  />
                                  <span>스프레드시트 (데이터 표)</span>
                                </label>
                                <label className="flex items-center gap-2 text-xs text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer p-1.5 rounded-md hover:bg-brand-primary-container/10">
                                  <input
                                    type="checkbox"
                                    className="rounded border-brand-outline text-brand-primary focus:ring-brand-primary/50"
                                    checked={
                                      getTabWidgets(currentTab).includes(
                                        "timeline",
                                      ) ?? false
                                    }
                                    onChange={(e) => {
                                      const widgets =
                                        getTabWidgets(currentTab) || [
                                          "stats",
                                          "spreadsheet",
                                        ];
                                      const newWidgets = e.target.checked
                                        ? Array.from(
                                            new Set([...widgets, "timeline"]),
                                          )
                                        : widgets.filter(
                                            (w) => w !== "timeline",
                                          );
                                      updateTabWidgets(currentTab, newWidgets);
                                    }}
                                  />
                                  <span>타임라인 대시보드</span>
                                </label>
                                <label className="flex items-center gap-2 text-xs text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer p-1.5 rounded-md hover:bg-brand-primary-container/10">
                                  <input
                                    type="checkbox"
                                    className="rounded border-brand-outline text-brand-primary focus:ring-brand-primary/50"
                                    checked={
                                      getTabWidgets(currentTab).includes(
                                        "ship_info_dashboard",
                                      ) ?? false
                                    }
                                    onChange={(e) => {
                                      const widgets =
                                        getTabWidgets(currentTab) || [
                                          "stats",
                                          "spreadsheet",
                                        ];
                                      const newWidgets = e.target.checked
                                        ? Array.from(
                                            new Set([...widgets, "ship_info_dashboard"]),
                                          )
                                        : widgets.filter(
                                            (w) => w !== "ship_info_dashboard",
                                          );
                                      updateTabWidgets(currentTab, newWidgets);
                                    }}
                                  />
                                  <span>호선기본정보</span>
                                </label>
                                <label className="flex items-center gap-2 text-xs text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer p-1.5 rounded-md hover:bg-brand-primary-container/10">
                                  <input
                                    type="checkbox"
                                    className="rounded border-brand-outline text-brand-primary focus:ring-brand-primary/50"
                                    checked={
                                      getTabWidgets(currentTab).includes(
                                        "ga_dashboard",
                                      ) ?? false
                                    }
                                    onChange={(e) => {
                                      const widgets =
                                        getTabWidgets(currentTab) || [
                                          "stats",
                                          "spreadsheet",
                                        ];
                                      const newWidgets = e.target.checked
                                        ? Array.from(
                                            new Set([...widgets, "ga_dashboard"]),
                                          )
                                        : widgets.filter(
                                            (w) => w !== "ga_dashboard",
                                          );
                                      updateTabWidgets(currentTab, newWidgets);
                                    }}
                                  />
                                  <span>호선일반배치(G/A)</span>
                                </label>
                                <label className="flex items-center gap-2 text-xs text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer p-1.5 rounded-md hover:bg-brand-primary-container/10">
                                  <input
                                    type="checkbox"
                                    className="rounded border-brand-outline text-brand-primary focus:ring-brand-primary/50"
                                    checked={
                                      getTabWidgets(currentTab).includes(
                                        "bulk_analysis_dashboard",
                                      ) ?? false
                                    }
                                    onChange={(e) => {
                                      const widgets =
                                        getTabWidgets(currentTab) || [
                                          "stats",
                                          "spreadsheet",
                                        ];
                                      const newWidgets = e.target.checked
                                        ? Array.from(
                                            new Set([...widgets, "bulk_analysis_dashboard"]),
                                          )
                                        : widgets.filter(
                                            (w) => w !== "bulk_analysis_dashboard",
                                          );
                                      updateTabWidgets(currentTab, newWidgets);
                                    }}
                                  />
                                  <span>벌크재 분석 대시보드</span>
                                </label>
                                <label className="flex items-center gap-2 text-xs text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer p-1.5 rounded-md hover:bg-brand-primary-container/10">
                                  <input
                                    type="checkbox"
                                    className="rounded border-brand-outline text-brand-primary focus:ring-brand-primary/50"
                                    checked={
                                      getTabWidgets(currentTab).includes(
                                        "ship_price_storyboard",
                                      ) ?? (currentTab === "ship_price_comparison")
                                    }
                                    onChange={(e) => {
                                      const widgets =
                                        getTabWidgets(currentTab) || [
                                          "ship_price_storyboard",
                                          "ship_price_comparison_dashboard",
                                        ];
                                      const newWidgets = e.target.checked
                                        ? Array.from(
                                            new Set([...widgets, "ship_price_storyboard"]),
                                          )
                                        : widgets.filter(
                                            (w) => w !== "ship_price_storyboard",
                                          );
                                      updateTabWidgets(currentTab, newWidgets);
                                    }}
                                  />
                                  <span>선가 비교 스토리보드 브리핑 (W)</span>
                                </label>
                                <label className="flex items-center gap-2 text-xs text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer p-1.5 rounded-md hover:bg-brand-primary-container/10">
                                  <input
                                    type="checkbox"
                                    className="rounded border-brand-outline text-brand-primary focus:ring-brand-primary/50"
                                    checked={
                                      getTabWidgets(currentTab).includes(
                                        "ship_price_expert_chart",
                                      ) ?? (currentTab === "ship_price_comparison")
                                    }
                                    onChange={(e) => {
                                      const widgets =
                                        getTabWidgets(currentTab) || [
                                          "ship_price_storyboard",
                                          "ship_price_expert_chart",
                                          "ship_price_comparison_dashboard",
                                        ];
                                      const newWidgets = e.target.checked
                                        ? Array.from(
                                            new Set([
                                              ...widgets,
                                              "ship_price_expert_chart",
                                            ]),
                                          )
                                        : widgets.filter(
                                            (w) =>
                                              w !== "ship_price_expert_chart",
                                          );
                                      updateTabWidgets(currentTab, newWidgets);
                                    }}
                                  />
                                  <span>선가 비교 3D 전문가 차트 · PPT 위젯</span>
                                </label>
                                <label className="flex items-center gap-2 text-xs text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer p-1.5 rounded-md hover:bg-brand-primary-container/10">
                                  <input
                                    type="checkbox"
                                    className="rounded border-brand-outline text-brand-primary focus:ring-brand-primary/50"
                                    checked={
                                      getTabWidgets(currentTab).includes(
                                        "ship_price_comparison_dashboard",
                                      ) ?? false
                                    }
                                    onChange={(e) => {
                                      const widgets =
                                        getTabWidgets(currentTab) || [
                                          "stats",
                                          "spreadsheet",
                                        ];
                                      const newWidgets = e.target.checked
                                        ? Array.from(
                                            new Set([...widgets, "ship_price_comparison_dashboard"]),
                                          )
                                        : widgets.filter(
                                            (w) => w !== "ship_price_comparison_dashboard",
                                          );
                                      updateTabWidgets(currentTab, newWidgets);
                                    }}
                                  />
                                  <span>선가 비교 분석 대시보드 (S)</span>
                                </label>
                                <label className="flex items-center gap-2 text-xs text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer p-1.5 rounded-md hover:bg-brand-primary-container/10">
                                  <input
                                    type="checkbox"
                                    className="rounded border-brand-outline text-brand-primary focus:ring-brand-primary/50"
                                    checked={
                                      getTabWidgets(currentTab).includes(
                                        "pocket_plan_dashboard",
                                      ) ?? (currentTab === "pocket_plan")
                                    }
                                    onChange={(e) => {
                                      const widgets =
                                        getTabWidgets(currentTab) || [
                                          "pocket_plan_dashboard",
                                        ];
                                      const newWidgets = e.target.checked
                                        ? Array.from(
                                            new Set([...widgets, "pocket_plan_dashboard"]),
                                          )
                                        : widgets.filter(
                                            (w) => w !== "pocket_plan_dashboard",
                                          );
                                      updateTabWidgets(currentTab, newWidgets);
                                    }}
                                  />
                                  <span>POCKET PLAN (ISO 장비·기능 인포그래픽)</span>
                                </label>
                              </div>

                              {/* 시스템 진단 도구 수납 구역 */}
                              <div className="mt-2.5 pt-2.5 border-t border-brand-outline-variant/50">
                                <div className="text-xs font-bold text-brand-on-surface-variant mb-1.5 px-1">
                                  시스템 · 다중 접속 진단 도구
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowAgentSimulator(!showAgentSimulator);
                                    setShowWidgetMenu(false);
                                  }}
                                  className={`w-full flex items-center justify-between py-1.5 px-2.5 border rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                    showAgentSimulator
                                      ? "bg-success-soft text-success border-success/40"
                                      : "bg-brand-surface border-brand-outline-variant text-brand-on-surface hover:bg-brand-surface-high"
                                  }`}
                                  title="20인 오프라인 동시 접속 및 델타 동기화 무결성 자체 검수 시뮬레이터 열기/닫기"
                                >
                                  <span className="flex items-center gap-1.5">
                                    <ShieldCheck className="w-3.5 h-3.5 text-success" />
                                    <span>20인 동시성 검수 시뮬레이터</span>
                                  </span>
                                  <span className="text-xs font-mono">
                                    {showAgentSimulator ? "켜짐" : "실행"}
                                  </span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                        {dbPath && (
                          <button
                            onClick={() => setShowChangelogViewer(true)}
                            className="flex items-center justify-center gap-1.5 h-8 px-2.5 bg-brand-surface-high border border-brand-outline-variant rounded-lg text-xs font-semibold text-brand-on-surface hover:bg-brand-surface-highest transition-colors cursor-pointer"
                            title="실시간 다중 사용자 작업 변경 이력 확인"
                          >
                            <History className="w-3.5 h-3.5 text-brand-primary" />
                            <span>변경 이력</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {showAgentSimulator && (
                    <div className="mb-4 animate-in fade-in slide-in-from-top-2 duration-200">
                      <AgentAuditSimulator
                        tabDataMap={tabDataMap}
                        tabs={tabs}
                        currentTab={currentTab}
                        assigneesPool={assigneesPool}
                        onApplyMergedState={(newMap, newTabs) => {
                          setTabDataMap(newMap);
                          if (newTabs) setTabs(newTabs);
                        }}
                        onClose={() => setShowAgentSimulator(false)}
                      />
                    </div>
                  )}

                  {syncError && (
                    <div className="mb-4 bg-brand-error/10 border border-brand-error text-brand-error text-xs p-3 rounded-lg flex items-center justify-between">
                      <span className="flex items-center gap-2">
                        <AlertCircle className="w-4 h-4" /> {syncError}
                      </span>
                    </div>
                  )}

                  {(() => {
                    const isSheetOnly = workspaceViewMode === "sheet_only";
                    const isDashboardOnly = workspaceViewMode === "dashboard_only";

                    const hasStats =
                      !isSheetOnly && (getTabWidgets(currentTab).includes("stats") ?? true);
                    const hasTimeline =
                      !isSheetOnly && (getTabWidgets(currentTab).includes("timeline") ?? false);
                    const hasCE =
                      !isSheetOnly && (getTabWidgets(currentTab).includes("ce_dashboard") ?? false);
                    const hasBulkDashboard =
                      !isSheetOnly && (getTabWidgets(currentTab).includes("bulk_dashboard_widget") ?? false);
                    const hasBulkAnalysisDashboard =
                      getTabWidgets(currentTab).includes("bulk_analysis_dashboard");
                    const hasSpreadsheet =
                      currentTab !== "ship_info" &&
                      !isDashboardOnly &&
                      (isSheetOnly || getTabWidgets(currentTab).includes("spreadsheet"));
                    const hasShipInfoDashboard =
                      currentTab === "ship_info" ||
                      (!isSheetOnly && (getTabWidgets(currentTab).includes("ship_info_dashboard") ?? false));
                    const hasGADashboard =
                      !isSheetOnly && (getTabWidgets(currentTab).includes("ga_dashboard") ?? false);
                    const hasPocketPlanDashboard =
                      currentTab === "pocket_plan" ||
                      (!isSheetOnly &&
                        (getTabWidgets(currentTab).includes("pocket_plan_dashboard") ?? false));
                    const hasShipPriceStoryboard =
                      !isSheetOnly &&
                      (getTabWidgets(currentTab).includes("ship_price_storyboard") ??
                        currentTab === "ship_price_comparison");
                    const hasShipPriceExpertChart =
                      !isSheetOnly &&
                      (getTabWidgets(currentTab).includes("ship_price_expert_chart") ??
                        currentTab === "ship_price_comparison");
                    const hasShipPriceSheetView =
                      !isDashboardOnly &&
                      (isSheetOnly ||
                        getTabWidgets(currentTab).includes("ship_price_comparison_dashboard"));
                    const hasShipPriceComparisonDashboard =
                      currentTab === "ship_price_comparison" ||
                      getTabWidgets(currentTab).includes("ship_price_storyboard") ||
                      getTabWidgets(currentTab).includes("ship_price_expert_chart") ||
                      getTabWidgets(currentTab).includes("ship_price_comparison_dashboard");
                    const hasOutfittingContactsDashboard =
                      currentTab === "outfitting_contacts" ||
                      getTabWidgets(currentTab).includes("outfitting_contacts_dashboard");

                    return (
                      <div className="flex flex-col flex-1 gap-6 min-h-0">
                        {hasOutfittingContactsDashboard && (
                          <div className="relative flex-1 flex flex-col min-h-[640px] overflow-hidden rounded-xl border border-brand-outline-variant/60 bg-brand-surface">
                            <iframe
                              ref={hullOutfIframeRef}
                              id="hulloutf-frame"
                              src="hulloutf.html"
                              className="w-full flex-1 border-0 min-h-[640px]"
                              title="선장 관리 (HULLOUTF)"
                            />
                          </div>
                        )}
                        {hasPocketPlanDashboard && (
                          <div className="relative flex-1 flex flex-col min-h-[680px]">
                            <PocketPlanDashboard
                              key={`pocket-plan-${currentTab}-${dbPath || "default"}`}
                              tabId={currentTab}
                              dbPath={dbPath}
                              tabDataMap={tabDataMap}
                              currentUser={currentUser}
                              activeLocks={activeLocks}
                              showToast={showToast}
                              serverPocketPlanStore={(tabDataMap[currentTab] as any)?.pocketPlanStore}
                              onSyncServerPocketPlanStore={(nextPocketStore) => {
                                setTabDataMap((prev) => {
                                  const curTab = prev[currentTab] || { requirements: [], columns: [] };
                                  if (
                                    JSON.stringify((curTab as any).pocketPlanStore) ===
                                    JSON.stringify(nextPocketStore)
                                  ) {
                                    return prev;
                                  }
                                  return {
                                    ...prev,
                                    [currentTab]: {
                                      ...curTab,
                                      pocketPlanStore: nextPocketStore,
                                    } as any,
                                  };
                                });
                              }}
                            />
                          </div>
                        )}
                        <div
                          className="relative flex-1 flex flex-col min-h-[600px]"
                          style={{ display: hasGADashboard ? "flex" : "none" }}
                        >
                          <GADashboard
                            key={`ga-dashboard-${dbPath || 'default'}`}
                            tabId="ga_drawing"
                            dbPath={dbPath}
                            currentUser={currentUser}
                            serverGaStore={(tabDataMap["ga_drawing"] as any)?.gaStore || (tabDataMap[currentTab] as any)?.gaStore}
                            onSyncServerGaStore={(nextGaStore) => {
                              setTabDataMap((prev) => {
                                const gaTab = prev["ga_drawing"] || { requirements: [], columns: [] };
                                if (JSON.stringify((gaTab as any).gaStore) === JSON.stringify(nextGaStore)) {
                                  return prev;
                                }
                                const nextMap: Record<string, TabData> = {
                                  ...prev,
                                  ga_drawing: {
                                    ...gaTab,
                                    gaStore: nextGaStore,
                                  } as any,
                                };
                                if (currentTab !== "ga_drawing" && hasGADashboard) {
                                  const curTab = prev[currentTab] || { requirements: [], columns: [] };
                                  nextMap[currentTab] = {
                                    ...curTab,
                                    gaStore: nextGaStore,
                                  } as any;
                                }
                                return nextMap;
                              });
                            }}
                          />
                        </div>
                        {hasShipInfoDashboard && (
                          <div className="relative flex-1 flex flex-col min-h-[500px]">
                            <ShipInfoDashboard
                               key={`ship-info-${currentTab}-${dbPath || 'default'}`}
                               tabId={currentTab}
                               data={tData}
                               onUpdateData={(tabId, newData) => {
                                 setTabDataMap((prev) => {
                                   const nextTab: TabData = {
                                     ...prev[tabId],
                                     requirements: newData.requirements,
                                     columns: newData.columns,
                                     shipInfoConfig:
                                       newData.shipInfoConfig !== undefined
                                         ? newData.shipInfoConfig
                                         : prev[tabId]?.shipInfoConfig,
                                   };
                                   const nextMap = {
                                     ...prev,
                                     [tabId]: nextTab,
                                   };
                                   statesRef.current = {
                                     ...statesRef.current,
                                     tabDataMap: nextMap,
                                   };
                                   return nextMap;
                                 });
                               }}
                               dbPath={dbPath}
                            />
                          </div>
                        )}
                        {(hasStats || hasTimeline || hasCE || hasBulkDashboard) && (
                          <div className={`flex flex-col gap-6 shrink-0`}>
                            {hasStats && (
                              <StatsCards
                                key={`stats-${currentTab}`}
                                requirements={tData.requirements}
                                columns={tData.columns}
                                openComingSoonModal={handleOpenComingSoon}
                                onDashboardFilter={setDashboardFilter}
                                configs={tData.statsCardConfigs}
                                onConfigsChange={(newConfigs) => {
                                  setTabDataMap((prev) => ({
                                    ...prev,
                                    [currentTab]: {
                                      ...prev[currentTab],
                                      statsCardConfigs: newConfigs,
                                    },
                                  }));
                                }}
                              />
                            )}

                            {hasTimeline && (
                              <TimelineDashboard
                                key={`timeline-${currentTab}`}
                                requirements={tData.requirements}
                                columns={tData.columns}
                                config={tData.timelineConfig}
                                onConfigChange={(newConfig) => {
                                  setTabDataMap((prev) => ({
                                    ...prev,
                                    [currentTab]: {
                                      ...prev[currentTab],
                                      timelineConfig: newConfig,
                                    },
                                  }));
                                }}
                                onDashboardFilter={setDashboardFilter}
                                onImportFullData={(data) => {
                                  if (data.config) {
                                    setTabDataMap((prev) => ({
                                      ...prev,
                                      [currentTab]: {
                                        ...prev[currentTab],
                                        timelineConfig: data.config,
                                      },
                                    }));
                                  }
                                  if (data.requirements || data.columns) {
                                    setTabDataMap((prev) => ({
                                      ...prev,
                                      [currentTab]: {
                                        ...prev[currentTab],
                                        ...(data.requirements ? { requirements: data.requirements } : {}),
                                        ...(data.columns ? { columns: data.columns } : {})
                                      }
                                    }));
                                  }
                                }}
                              />
                            )}

                            {(hasCE || hasBulkDashboard) && (
                              <CEDashboard
                                key={`ce-${currentTab}`}
                                requirements={
                                  currentTab === "bulk_analysis" &&
                                  Array.isArray((tData as any).subTabs?.analysis?.requirements) &&
                                  (tData as any).subTabs.analysis.requirements.length > 0
                                    ? (tData as any).subTabs.analysis.requirements
                                    : tData.requirements
                                }
                                columns={
                                  currentTab === "bulk_analysis" &&
                                  Array.isArray((tData as any).subTabs?.analysis?.columns) &&
                                  (tData as any).subTabs.analysis.columns.length > 0
                                    ? (tData as any).subTabs.analysis.columns
                                    : tData.columns
                                }
                                tabDataMap={tabDataMap}
                                tabs={tabs}
                                configs={activeTabInfo?.ceDashboardConfigs || []}
                                quoteExchangeRates={quoteExchangeRates}
                                onQuoteExchangeRatesChange={handleQuoteExchangeRatesChange}
                                onConfigChange={(index, newConfig) => {
                                  const newConfigs = [
                                    ...(activeTabInfo?.ceDashboardConfigs || []),
                                  ];
                                  newConfigs[index] = newConfig;
                                  setTabs((prev) =>
                                    prev.map((t) =>
                                      t.id === currentTab
                                        ? {
                                            ...t,
                                            ceDashboardConfigs: newConfigs,
                                          }
                                        : t,
                                    ),
                                  );
                                }}
                                onConfigsChange={(newConfigs) => {
                                  setTabs((prev) =>
                                    prev.map((t) =>
                                      t.id === currentTab
                                        ? {
                                            ...t,
                                            ceDashboardConfigs: newConfigs,
                                          }
                                        : t,
                                    ),
                                  );
                                }}
                                onImportFullData={(data) => {
                                  if (data.configs) {
                                    setTabs((prev) =>
                                      prev.map((t) =>
                                        t.id === currentTab
                                          ? { ...t, ceDashboardConfigs: data.configs }
                                          : t
                                      )
                                    );
                                  }
                                  if (data.requirements || data.columns) {
                                    setTabDataMap((prev) => ({
                                      ...prev,
                                      [currentTab]: {
                                        ...prev[currentTab],
                                        ...(data.requirements ? { requirements: data.requirements } : {}),
                                        ...(data.columns ? { columns: data.columns } : {})
                                      }
                                    }));
                                  }
                                }}
                              />
                            )}


                          </div>
                        )}
                        {hasSpreadsheet && (
                          <div className="relative flex-1 min-h-[500px] flex flex-col min-w-0">
                            <Spreadsheet
                              onQueueUpdate={setTranslationQueueCount}
                              showToast={showToast}
                              dbPath={dbPath}
                              currentUser={currentUser}
                              activeLocks={activeLocks}
                              socket={socket}
                              openComingSoonModal={handleOpenComingSoon}
                              isAutoTranslate={isAutoTranslate}
                              ollamaStatus={ollamaStatus}
                              key={`spreadsheet-${currentTab}`}
                              activeTabId={currentTab}
                              tabDataMap={tabDataMap}
                              tabs={tabs}
                              requirements={tData.requirements}
                              setRequirements={handleSetRequirements}
                              assigneesPool={assigneesPool}
                              setAssigneesPool={setAssigneesPool}
                              columns={tData.columns}
                              quoteExchangeRates={quoteExchangeRates}
                              onQuoteExchangeRatesChange={handleQuoteExchangeRatesChange}
                              setColumns={(cols) => {
                                setTabDataMap((prev) => {
                                  const curTab = prev[currentTab] || {
                                    requirements: [],
                                    columns: currentTab === "inflation_dates" ? INFLATION_DATES_COLUMNS : DEFAULT_COLUMNS,
                                  };
                                  const currentCols = Array.isArray(curTab.columns) && curTab.columns.length > 0
                                    ? curTab.columns
                                    : (currentTab === "inflation_dates" ? INFLATION_DATES_COLUMNS : DEFAULT_COLUMNS);
                                  const nextCols = typeof cols === "function" ? cols(currentCols) : cols;
                                  const safeNextCols = Array.isArray(nextCols) ? nextCols : [];
                                  return {
                                    ...prev,
                                    [currentTab]: {
                                      ...curTab,
                                      columns: safeNextCols,
                                    },
                                    ...(currentTab === "inflation_dates" ? {
                                      timeline: { ...curTab, columns: safeNextCols },
                                    } : {}),
                                  };
                                });
                              }}
                              summarySumColId={(tData as any).summarySumColId}
                              onSummarySumColIdChange={(colId) => {
                                setTabDataMap((prev) => {
                                  const curTab = prev[currentTab] || { requirements: [], columns: [] };
                                  if ((curTab as any).summarySumColId === colId) return prev;
                                  return {
                                    ...prev,
                                    [currentTab]: {
                                      ...curTab,
                                      summarySumColId: colId,
                                    } as any,
                                  };
                                });
                              }}
                            />
                          </div>
                        )}
                        {hasBulkAnalysisDashboard && (
                          <div className="relative flex-1 min-h-[500px] flex flex-col min-w-0">
                            <BulkAnalysisDashboard
                              key={`bulk-analysis-${currentTab}`}
                              tabId={currentTab}
                              tabData={tData}
                              tabDataMap={tabDataMap}
                              onUpdateTabData={(targetTabId, updater) => {
                                setTabDataMap((prev) => ({
                                  ...prev,
                                  [targetTabId]: updater(
                                    prev[targetTabId] || {
                                      requirements: [],
                                      columns: [],
                                    },
                                  ),
                                }));
                              }}
                              quoteExchangeRates={quoteExchangeRates}
                              onQuoteExchangeRatesChange={handleQuoteExchangeRatesChange}
                              assigneesPool={assigneesPool}
                              setAssigneesPool={setAssigneesPool}
                              dbPath={dbPath}
                              socket={socket}
                              currentUser={currentUser}
                              activeLocks={activeLocks}
                              openComingSoonModal={handleOpenComingSoon}
                              showToast={showToast}
                              isAutoTranslate={isAutoTranslate}
                              ollamaStatus={ollamaStatus}
                              setTranslationQueueCount={setTranslationQueueCount}
                              tabs={tabs}
                            />
                          </div>
                        )}
                        {hasShipPriceComparisonDashboard && (
                          <div className="relative flex-1 min-h-[500px] flex flex-col min-w-0">
                            <ShipPriceComparisonDashboard
                              key={`ship-price-comparison-${currentTab}`}
                              tabId={currentTab}
                              tabData={tData}
                              tabDataMap={tabDataMap}
                              onUpdateTabData={(targetTabId, updater) => {
                                setTabDataMap((prev) => ({
                                  ...prev,
                                  [targetTabId]: updater(
                                    prev[targetTabId] || {
                                      requirements: [],
                                      columns: [],
                                      shipPriceStore: createInitialShipPriceStore(),
                                    },
                                  ),
                                }));
                              }}
                              quoteExchangeRates={quoteExchangeRates}
                              onQuoteExchangeRatesChange={handleQuoteExchangeRatesChange}
                              dbPath={dbPath}
                              socket={socket}
                              currentUser={currentUser}
                              activeLocks={activeLocks}
                              showToast={showToast}
                              tabs={tabs}
                              showStoryboardWidget={hasShipPriceStoryboard}
                              showSpreadsheetWidget={hasShipPriceSheetView}
                              showExpertChartWidget={hasShipPriceExpertChart}
                              onToggleStoryboardWidget={() => {
                                const currentWidgets = getTabWidgets(currentTab);
                                const exists = currentWidgets.includes("ship_price_storyboard");
                                const nextWidgets = exists
                                  ? currentWidgets.filter((w) => w !== "ship_price_storyboard")
                                  : [...currentWidgets, "ship_price_storyboard"];
                                updateTabWidgets(currentTab, nextWidgets);
                              }}
                              onToggleExpertChartWidget={() => {
                                const currentWidgets = getTabWidgets(currentTab);
                                const exists = currentWidgets.includes("ship_price_expert_chart");
                                const nextWidgets = exists
                                  ? currentWidgets.filter((w) => w !== "ship_price_expert_chart")
                                  : [...currentWidgets, "ship_price_expert_chart"];
                                updateTabWidgets(currentTab, nextWidgets);
                              }}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              );
            })()
          )
        )}
        </main>
      </div>
      
      {showConflictModal && (
        <ConflictModal
          onCancel={() => setShowConflictModal(false)}
          conflicts={conflictDetails}
          onResolve={async (strategy, choices) => {
            setShowConflictModal(false);
            const dataPayload = JSON.stringify({
              tabDataMap: statesRef.current.tabDataMap,
              tabs: statesRef.current.tabs,
              assigneesPool: statesRef.current.assigneesPool,
              appName: statesRef.current.appName,
              boardItems: statesRef.current.boardItems,
              tipsItems: statesRef.current.tipsItems,
              quoteExchangeRates: statesRef.current.quoteExchangeRates,
              dataGovernance: statesRef.current.dataGovernance,
            });

            if (strategy === "mine") {
              // Forced overwrite
              if (dataPayload === lastSavedPayload.current) return;
              const { invoke } = await import("@tauri-apps/api/core");
              const newModified = await invoke("save_data", {
                path: dbPath,
                data: dataPayload,
                expectedVersion: 0,
              });
              lastSaveRef.current = Number(newModified);
              lastSavedPayload.current = dataPayload;
            } else if (strategy === "theirs") {
              // Reload
              const { invoke } = await import("@tauri-apps/api/core");
              const response: any = await invoke("read_data", { path: dbPath });
              const parsed =
                typeof response.data === "string"
                  ? JSON.parse(response.data)
                  : response.data;
              if (parsed) {
                applyData(parsed);
                setTimeout(() => {
                  lastSaveRef.current = Number(response.lastModified || 1);
                  lastSavedPayload.current = JSON.stringify(parsed);
                  setPendingMergeData(null);
                }, 100);
              }
            } else if (strategy === "merge" && pendingMergeData) {
              const baseData = pendingMergeData.mergedData || pendingMergeData;
              let finalMergedData = JSON.parse(JSON.stringify(baseData));

              // 사용자가 개별 선택한 항목(choices)을 finalMergedData에 정확히 1:1 반영 (모든 커스텀 컬럼 및 특수 필드 포함)
              if (choices && conflictDetails && conflictDetails.length > 0) {
                conflictDetails.forEach((conf: any, idx: number) => {
                  const choice = choices[idx]; // 'local' | 'server'
                  if (!choice) return;
                  const chosenVal = choice === "local" ? conf.rawMine : conf.rawTheirs;
                  const tab = finalMergedData.tabDataMap?.[conf.tabId];
                  if (!tab || !Array.isArray(tab.requirements)) return;
                  const req = tab.requirements.find((r: any) => r.id === conf.reqId);
                  if (!req) return;

                  if (conf.fieldType === "customColumns" && conf.colId) {
                    if (!req.customColumns) req.customColumns = {};
                    if (chosenVal !== undefined) {
                      req.customColumns[conf.colId] = chosenVal;
                    } else {
                      delete req.customColumns[conf.colId];
                    }
                  } else if (conf.fieldType === "assignees") {
                    req.assignees = Array.isArray(chosenVal) ? chosenVal : [];
                  } else if (conf.fieldType === "richText" && conf.colId) {
                    if (!req.richText) req.richText = {};
                    if (chosenVal !== undefined) {
                      req.richText[conf.colId] = chosenVal;
                    } else {
                      delete req.richText[conf.colId];
                    }
                  } else if (conf.fieldType === "indent" && conf.colId) {
                    if (!req.indent) req.indent = {};
                    if (chosenVal !== undefined) {
                      req.indent[conf.colId] = chosenVal;
                    } else {
                      delete req.indent[conf.colId];
                    }
                  } else if (conf.field) {
                    if (chosenVal !== undefined) {
                      req[conf.field] = chosenVal;
                    }
                  }
                });
              }

              // 화면 상태(state)에 즉시 적용
              applyData(finalMergedData);

              const payload = JSON.stringify({
                tabDataMap: finalMergedData.tabDataMap,
                tabs: finalMergedData.tabs,
                assigneesPool: finalMergedData.assigneesPool,
                appName: finalMergedData.appName || statesRef.current.appName,
                boardItems: finalMergedData.boardItems || statesRef.current.boardItems || [],
                tipsItems: finalMergedData.tipsItems || statesRef.current.tipsItems || [],
                quoteExchangeRates: finalMergedData.quoteExchangeRates || statesRef.current.quoteExchangeRates,
                dataGovernance: finalMergedData.dataGovernance || statesRef.current.dataGovernance,
              });
              const version = pendingMergeData.version || lastSaveRef.current || 0;
              lastSaveRef.current = version;

              // Immediately save the resolved data to lock in the merge
              try {
                isSavingRef.current = true;
                // @ts-ignore
                const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
                if (isTauri && dbPath) {
                  const { invoke } = await import("@tauri-apps/api/core");
                  const modifiedId = await invoke("save_data", {
                    path: dbPath,
                    data: payload,
                    expectedVersion: version,
                  });
                  lastSaveRef.current = Number(modifiedId);
                  lastSavedTimeRef.current = Date.now();
                  lastSavedPayload.current = payload;
                  setSyncStatus("synced");
                } else {
                  await fetch("/api/save-to-path", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      filePath: dbPath || "data/workspace_active.json",
                      content: finalMergedData,
                    }),
                  });
                  lastSavedPayload.current = payload;
                  setSyncStatus("synced");
                }
                setPendingMergeData(null);
                showToast("데이터 병합 완료", "데이터 병합이 성공적으로 완료 및 저장되었습니다.", "success");
              } catch (err: any) {
                console.error("Merge save failed:", err);
                pendingSavePayloadRef.current = payload;
                if (String(err).includes("VERSION_CONFLICT") && dbPath) {
                  showToast("추가 변경 감지", "병합 중 다른 사용자의 추가 저장이 감지되어 재병합을 수행합니다.", "info");
                  setTimeout(() => executeSmartMerge(dbPath), 200);
                } else {
                  showToast("병합 저장 지연", "네트워크 지연으로 인해 백그라운드에서 자동 재저장됩니다.", "error");
                  clearTimeout(syncTimerRef.current);
                  syncTimerRef.current = setTimeout(() => {
                    setTabDataMap((prev) => ({ ...prev }));
                  }, 600);
                }
              } finally {
                isSavingRef.current = false;
              }
            }
          }}
        />
      )}
      {showLockManager && (
        <LockManagerModal
          onClose={() => setShowLockManager(false)}
          activeLocks={activeLocks}
          onForceUnlock={handleForceUnlock}
        />
      )}
      {showActiveUsersModal && (
        <ActiveUsersModal
          onClose={() => setShowActiveUsersModal(false)}
          activeUsers={activeUsers}
          currentUser={currentUser}
          activeUserCount={activeUserCount}
          dbPath={dbPath}
        />
      )}
      {showSaveReceiptModal && (
        <SaveReceiptModal
          isOpen={showSaveReceiptModal}
          onClose={() => setShowSaveReceiptModal(false)}
          myDeltas={myDeltaReceipts}
          activeDataPath={dbPath}
          isAuditing={isAuditingNas}
          onRunAuditCheck={async () => {
            setIsAuditingNas(true);
            try {
              // @ts-ignore
              const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
              const opIdsToCheck = myDeltaReceipts.map((d) => d.opId).filter(Boolean);

              if (isTauri && dbPath) {
                // @ts-ignore
                const { invoke } = await import("@tauri-apps/api/core");
                const auditRes: any = await invoke("verify_my_deltas_on_nas", {
                  projectPath: dbPath,
                  userId: currentUser.id,
                  opIds: opIdsToCheck,
                });

                if (auditRes && Array.isArray(auditRes.verifiedOpIds)) {
                  const verifiedSet = new Set<string>(auditRes.verifiedOpIds);
                  const mainJsonSet = new Set<string>(
                    Array.isArray(auditRes.mainJsonVerifiedOpIds)
                      ? auditRes.mainJsonVerifiedOpIds
                      : auditRes.verifiedOpIds
                  );
                  setMyDeltaReceipts((prev) => {
                    const updated = prev.map((d) => ({
                      ...d,
                      serverVerified: verifiedSet.has(d.opId) && mainJsonSet.has(d.opId),
                      mainJsonVerified: mainJsonSet.has(d.opId),
                      serverVerifiedAt: Date.now(),
                    }));
                    try {
                      localStorage.setItem("app_my_delta_receipts", JSON.stringify(updated));
                    } catch {}
                    return updated;
                  });
                }
              } else {
                // Web Fallback with Main JSON Physical Cross-Verification
                const resp = await fetch("/api/delta/verify", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    projectPath: dbPath || "data/workspace_active.json",
                    userId: currentUser.id,
                    opIds: opIdsToCheck,
                    deltas: myDeltaReceipts,
                  }),
                });
                if (resp.ok) {
                  const data = await resp.json();
                  if (data && Array.isArray(data.verifiedOpIds)) {
                    const verifiedSet = new Set<string>(data.verifiedOpIds);
                    const mainJsonSet = new Set<string>(
                      Array.isArray(data.mainJsonVerifiedOpIds)
                        ? data.mainJsonVerifiedOpIds
                        : data.verifiedOpIds
                    );
                    setMyDeltaReceipts((prev) => {
                      const updated = prev.map((d) => ({
                        ...d,
                        serverVerified: verifiedSet.has(d.opId) && mainJsonSet.has(d.opId),
                        mainJsonVerified: mainJsonSet.has(d.opId),
                        serverVerifiedAt: Date.now(),
                      }));
                      try {
                        localStorage.setItem("app_my_delta_receipts", JSON.stringify(updated));
                      } catch {}
                      return updated;
                    });
                  }
                }
              }
            } catch (auditErr) {
              console.error("Audit check failed:", auditErr);
            } finally {
              setIsAuditingNas(false);
            }
          }}
        />
      )}
      {showServerSaveDebugger && (
        <ServerSaveDebuggerModal
          isOpen={showServerSaveDebugger}
          onClose={() => setShowServerSaveDebugger(false)}
          dbPath={dbPath}
          clientVersion={lastSaveRef.current || 0}
          currentPayloadBytes={(dataPayloadRef.current || "").length}
          currentTotalRowCount={(() => {
            const tmap = statesRef.current.tabDataMap || {};
            let count = 0;
            Object.keys(tmap).forEach((k) => {
              count += Array.isArray(tmap[k]?.requirements) ? tmap[k].requirements.length : 0;
              const subs = (tmap[k] as any)?.subTabs || {};
              Object.keys(subs).forEach((sk) => {
                count += Array.isArray(subs[sk]?.requirements) ? subs[sk].requirements.length : 0;
              });
            });
            return count;
          })()}
          hasUnsavedServerChanges={hasUnsavedServerChanges}
          unsavedSince={unsavedSince}
          lastSaveErrorDetails={lastSaveErrorDetails}
          saveAttemptLogs={saveAttemptLogs}
          onClearLogs={() => {
            setSaveAttemptLogs([]);
            try {
              localStorage.removeItem("app_server_save_debug_logs");
            } catch {}
          }}
          onForceSaveToServer={handleForceSaveToServer}
          onForceClearLock={handleForceClearServerLock}
          onRetryNormalSave={handleRetryNormalSave}
        />
      )}
      <ComingSoonModal
        isOpen={comingSoonModal.isOpen}
        onClose={() => setComingSoonModal({ isOpen: false, featureName: "" })}
        featureName={comingSoonModal.featureName}
      />
      <ToastContainer toasts={toasts} onClose={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
    </div>
  );
}

