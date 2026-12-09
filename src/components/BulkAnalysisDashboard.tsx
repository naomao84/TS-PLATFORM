/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  FileSpreadsheet,
  Download,
  RefreshCw,
  Plus,
  Layers,
  ChevronRight,
  ClipboardPaste,
  Calculator,
  SlidersHorizontal,
  Info,
  CheckCircle2,
  Coins,
  DollarSign,
  X,
  Trash2,
  Check,
  Percent,
  ArrowLeftRight,
  Lightbulb,
  ChevronDown,
  ChevronUp,
  Sparkles,
  HelpCircle,
} from "lucide-react";
import Spreadsheet, { resolveColumnValue } from "./Spreadsheet";
import BulkExcelPasteModal from "./bulk/BulkExcelPasteModal";
import BulkNotesSection from "./bulk/BulkNotesSection";
import BulkFormulaModal, { FormulaTerm } from "./bulk/BulkFormulaModal";
import BulkSpecRatioModal from "./bulk/BulkSpecRatioModal";
import BulkAddColumnSetModal from "./bulk/BulkAddColumnSetModal";
import ExcelSmartSyncModal, { SheetSyncTarget } from "./ExcelSmartSyncModal";
import { exportBulkAnalysisToExcel } from "./bulk/bulkExcelExport";
import {
  BULK_SUB_TABS,
  BULK_FIELDS,
  DEFAULT_BULK_METRICS,
  createInitialBulkData,
  BULK_ANALYSIS_COLUMNS,
  BULK_FIELD_COLUMNS,
} from "./bulk/bulkData";
import { BulkMetrics, BulkAnalysisStore } from "./bulk/bulkTypes";
import { Column, Requirement, Assignee } from "../types";
import { TabData, TabItem } from "../App";

interface BulkAnalysisDashboardProps {
  tabId: string;
  tabData: TabData;
  tabDataMap: Record<string, TabData>;
  onUpdateTabData: (tabId: string, updater: (prev: TabData) => TabData) => void;
  quoteExchangeRates: any;
  onQuoteExchangeRatesChange: (newRates: any) => void;
  assigneesPool: Assignee[];
  setAssigneesPool: React.Dispatch<React.SetStateAction<Assignee[]>>;
  dbPath?: string;
  socket?: any;
  currentUser?: any;
  activeLocks?: Record<string, any>;
  openComingSoonModal: (featureName: string) => void;
  showToast?: (message: string, type?: "success" | "error" | "info" | "warning") => void;
  isAutoTranslate?: boolean;
  ollamaStatus?: any;
  setTranslationQueueCount?: (cnt: number) => void;
  tabs: TabItem[];
}

export default function BulkAnalysisDashboard({
  tabId,
  tabData,
  tabDataMap,
  onUpdateTabData,
  quoteExchangeRates,
  onQuoteExchangeRatesChange,
  assigneesPool,
  setAssigneesPool,
  dbPath,
  socket,
  currentUser,
  activeLocks = {},
  openComingSoonModal,
  showToast,
  isAutoTranslate,
  ollamaStatus,
  setTranslationQueueCount,
  tabs,
}: BulkAnalysisDashboardProps) {
  // 0. 사용자별 세부탭 로컬 상태 관리 (다중 사용자 동시 접속 시 다른 사용자와 간섭 없이 현재 작업 세부탭 유지)
  const [localActiveSubTab, setLocalActiveSubTab] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(`bulk_active_subtab_${tabId}`);
      if (saved && (saved === "analysis" || BULK_FIELDS.some((f) => f.id === saved))) {
        return saved;
      }
    } catch (e) {}
    return "analysis";
  });

  // 대시보드 위젯에서 특정 분야 클릭 시 해당 세부탭으로 즉시 전환하는 드릴다운(Drill-Down) 이벤트 리스너
  useEffect(() => {
    const handleSwitchSubTab = (e: any) => {
      const target = e.detail;
      if (!target) return;
      const matched = BULK_SUB_TABS.find(
        (t) => t.id === target || t.name === target || t.name.includes(target) || (typeof target === "string" && target.includes(t.name))
      );
      if (matched) {
        setLocalActiveSubTab(matched.id);
        try {
          localStorage.setItem(`bulk_active_subtab_${tabId}`, matched.id);
        } catch (err) {}
      }
    };
    window.addEventListener("bulk-switch-subtab", handleSwitchSubTab);
    return () => window.removeEventListener("bulk-switch-subtab", handleSwitchSubTab);
  }, [tabId]);

  const [swbsCurrencyMode, setSwbsCurrencyMode] = useState<"KRW" | "USD">("KRW");
  const [isExcelComSyncOpen, setIsExcelComSyncOpen] = useState(false);

  // 견적환율(quoteExchangeRates) 수치 조정 시 원/달러 연동 실시간 동기화 효과
  useEffect(() => {
    const qRate = quoteExchangeRates?.USD_KRW || quoteExchangeRates?.USD || quoteExchangeRates?.KRW;
    if (qRate && qRate > 0 && qRate !== bulkStore.metrics?.usdKrw) {
      handleUpdateMetrics({ usdKrw: qRate });
    }
  }, [quoteExchangeRates]);
  const shipInflationQuoteDate = useMemo(() => {
    const datesTab = tabDataMap?.["inflation_dates"];
    if (!datesTab) return "2030-06-01";
    const quoteCol = datesTab.columns?.find(
      (c) => c.id === "quote_date" || (c.label && c.label.includes("본함 견적일"))
    );
    const colId = quoteCol?.id || "quote_date";
    const reqWithDate = datesTab.requirements?.find(
      (r) => r.customColumns?.[colId] && r.customColumns[colId].trim().length > 0
    );
    return reqWithDate?.customColumns?.[colId] || "2030-06-01";
  }, [tabDataMap]);

  // 1. Ensure subTabs, metrics, notes exist in tabData
  const bulkStore: BulkAnalysisStore = useMemo(() => {
    let subTabs = tabData.subTabs;
    let metrics = tabData.metrics;
    let notes = tabData.notes;

    if (!subTabs || Object.keys(subTabs).length === 0) {
      const initial = createInitialBulkData();
      subTabs = initial.subTabs;
      metrics = initial.metrics;
      notes = initial.notes;
    } else {
      // Ensure all 14 fields (선체, 방식, 선장, 공조, 시스템, 선실, 기장장비, 기장배관, 선장배관, 기장철의장, 무장, 전장, 장치, 함수품) and 'analysis' exist
      const initial = createInitialBulkData();
      let hasMissing = false;
      const merged = { ...subTabs };
      if (!merged["analysis"]) {
        merged["analysis"] = initial.subTabs["analysis"];
        hasMissing = true;
      }
      BULK_FIELDS.forEach((f) => {
        if (!merged[f.id]) {
          merged[f.id] = initial.subTabs[f.id];
          hasMissing = true;
        } else {
          // 불필요한 메타데이터 제목열(spec_ratio_proj_id, spec_ratio_col_id, sepc_ratio_col_id, ratio_1, ratio_2 등) 생성 차단 및 제거
          const curCols = merged[f.id].columns || [];
          const sanitizedCols = curCols.filter(
            (c) =>
              c.id !== "spec_ratio_proj_id" &&
              c.id !== "spec_ratio_col_id" &&
              c.id !== "sepc_ratio_col_id" &&
              !c.id.startsWith("_spec_ratio_") &&
              !c.id.startsWith("spec_ratio_proj_") &&
              !c.id.startsWith("spec_ratio_col_") &&
              c.id !== "ratio_1" &&
              c.id !== "ratio_2" &&
              c.id !== "ratio_3" &&
              c.id !== "ratio_4" &&
              c.id !== "ratio_5" &&
              !c.id.startsWith("ratio_")
          );
          if (sanitizedCols.length !== curCols.length) {
            merged[f.id] = {
              ...merged[f.id],
              columns: sanitizedCols,
            };
            hasMissing = true;
          }
        }
      });
      if (merged["analysis"] && merged["analysis"].columns) {
        const curAnalysisCols = merged["analysis"].columns;
        const cleanAnalysisCols = curAnalysisCols.filter(
          (c: any) =>
            c.id !== "spec_ratio_proj_id" &&
            c.id !== "spec_ratio_col_id" &&
            c.id !== "sepc_ratio_col_id" &&
            !c.id.startsWith("_spec_ratio_") &&
            !c.id.startsWith("spec_ratio_proj_") &&
            !c.id.startsWith("spec_ratio_col_")
        );
        if (cleanAnalysisCols.length !== curAnalysisCols.length) {
          merged["analysis"] = {
            ...merged["analysis"],
            columns: cleanAnalysisCols,
          };
          hasMissing = true;
        }
      }
      if (hasMissing) {
        subTabs = merged;
      }
    }

    if (!metrics) {
      metrics = { ...DEFAULT_BULK_METRICS };
      if (quoteExchangeRates?.USD_KRW) metrics.usdKrw = quoteExchangeRates.USD_KRW;
      metrics.targetDate = shipInflationQuoteDate;
      const targetYear = new Date(shipInflationQuoteDate).getFullYear();
      if (!isNaN(targetYear) && targetYear > 1900) metrics.targetYear = targetYear;
    }

    if (!notes) {
      notes = { common: "", analysis: "" };
    }

    return {
      activeSubTab: localActiveSubTab,
      metrics,
      notes,
      subTabs,
    };
  }, [tabData, quoteExchangeRates, shipInflationQuoteDate, localActiveSubTab]);

  // Initial sync: Ensure subTabs, metrics, notes are persisted to tabData
  useEffect(() => {
    if (!tabData.subTabs || Object.keys(tabData.subTabs).length === 0) {
      onUpdateTabData(tabId, (prev) => {
        if (prev.subTabs && Object.keys(prev.subTabs).length > 0) return prev;
        return {
          ...prev,
          subTabs: bulkStore.subTabs,
          metrics: prev.metrics || bulkStore.metrics,
          notes: prev.notes || bulkStore.notes,
          requirements: (prev.requirements && prev.requirements.length > 0) ? prev.requirements : (bulkStore.subTabs["analysis"]?.requirements || []),
          columns: (prev.columns && prev.columns.length > 0) ? prev.columns : BULK_ANALYSIS_COLUMNS,
        };
      });
    }
  }, [tabId, tabData.subTabs, bulkStore]);

  const activeSubTabId = localActiveSubTab;
  const activeSubTabInfo =
    BULK_SUB_TABS.find((t) => t.id === activeSubTabId) || BULK_SUB_TABS[0];
  const isSummaryTab = activeSubTabInfo.isSummary;

  // Modals & Context Menus state
  const [isExcelPasteModalOpen, setIsExcelPasteModalOpen] = useState(false);
  const [isFormulaModalOpen, setIsFormulaModalOpen] = useState(false);
  const [formulaTargetRow, setFormulaTargetRow] = useState<Requirement | null>(null);
  const [formulaTargetColId, setFormulaTargetColId] = useState<string>("amount_1");

  // Add column set modal state
  const [isAddColSetModalOpen, setIsAddColSetModalOpen] = useState(false);

  // Guide accordion banner state
  const [isGuideOpen, setIsGuideOpen] = useState(() => {
    try {
      return localStorage.getItem("bulk_guide_open") === "true";
    } catch (e) {
      return false;
    }
  });

  // Visual Analytics & Column Lineage Inspector panel state
  const [isAnalyticsPanelOpen, setIsAnalyticsPanelOpen] = useState(() => {
    try {
      const saved = localStorage.getItem("bulk_analytics_panel_open");
      return saved === null ? true : saved === "true";
    } catch (e) {
      return true;
    }
  });
  const [analyticsTab, setAnalyticsTab] = useState<"variance" | "lineage" | "swbs">("lineage");
  const [varianceSortMode, setVarianceSortMode] = useState<"default" | "comp_desc" | "diff_asc" | "diff_desc">("default");
  const [isSubTabWrap, setIsSubTabWrap] = useState(() => {
    try {
      return localStorage.getItem("bulk_subtab_wrap") === "true";
    } catch (e) {
      return false;
    }
  });

  // Spec Ratio Modal state
  const [isSpecRatioModalOpen, setIsSpecRatioModalOpen] = useState(false);
  const [specRatioTargetRows, setSpecRatioTargetRows] = useState<Requirement[]>([]);
  const [specRatioSelectedIds, setSpecRatioSelectedIds] = useState<string[]>([]);
  const [cellContextMenu, setCellContextMenu] = useState<{
    x: number;
    y: number;
    row?: Requirement | null;
    fieldId?: string;
    colId: string;
    colLabel: string;
    selectedTabId: string;
    selectedColId: string;
    scopeMode?: "all_fields" | "single_field";
    targetCurrency?: "KRW" | "USD";
    fieldSelections: Record<string, { tabId: string; colId: string; colLabel: string }>;
  } | null>(null);

  // Close context menu on outside mousedown (safely ignore inside clicks)
  useEffect(() => {
    if (!cellContextMenu) return;
    const handleClose = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target && target.closest(".bulk-cell-context-menu")) return;
      setCellContextMenu(null);
    };
    const timer = setTimeout(() => {
      window.addEventListener("mousedown", handleClose);
    }, 50);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("mousedown", handleClose);
    };
  }, [cellContextMenu]);

  // Listen for open-bulk-formula-modal event from spreadsheet cells
  useEffect(() => {
    const handler = (e: any) => {
      const rowId = e.detail?.rowId;
      const target =
        bulkStore.subTabs["analysis"]?.requirements?.find((r) => r.id === rowId) ||
        BULK_FIELDS.find(
          (f, idx) =>
            `REQ-${String(idx + 1).padStart(3, "0")}` === rowId ||
            `REQ-SUMMARY-${String(idx + 1).padStart(3, "0")}` === rowId ||
            f.name === rowId
        );
      if (target) {
        setFormulaTargetRow(target as any);
        setIsFormulaModalOpen(true);
      }
    };
    window.addEventListener("open-bulk-formula-modal", handler);
    return () => window.removeEventListener("open-bulk-formula-modal", handler);
  }, [bulkStore.subTabs]);

  // SWBS 집계 기준 열 선택 ('amount_1' | 'amount_2' | 'amount_3' ...)
  const [swbsBaseColumnId, setSwbsBaseColumnId] = useState<string>("amount_1");

  // Helper numeric parser (Spreadsheet.tsx columnSums와 100% 동일한 파싱 규칙 적용)
  const parseNum = (v: any): number => {
    if (typeof v === "number") return isNaN(v) || !isFinite(v) ? 0 : v;
    if (v === undefined || v === null || v === "" || v === "-") return 0;
    const str = String(v).trim();
    if (!str || str === "-" || str.startsWith("=") || str.startsWith("Error")) return 0;
    const clean = str
      .replace(/[$,₩￦€¥£\s]/g, "")
      .replace(/^(W|KRW|USD|EUR|JPY|GBP)/i, "")
      .replace(/(원|달러|USD|KRW|EUR|JPY|GBP)/gi, "")
      .replace(/,/g, "")
      .trim();
    if (/^[-+]?[0-9]+(\.[0-9]+)?([eE][-+]?[0-9]+)?$/.test(clean)) {
      const n = parseFloat(clean);
      return isNaN(n) || !isFinite(n) ? 0 : n;
    }
    const cleaned = str.replace(/[^0-9.-]/g, "").trim();
    const n = parseFloat(cleaned);
    return isNaN(n) || !isFinite(n) ? 0 : n;
  };

  // 세부탭의 LAW DATA 화폐단위 자동 인식 헬퍼 (셀 텍스트 및 컬럼 정의 기준, Spreadsheet.tsx columnSums와 일치)
  const detectSubTabCurrency = useCallback(
    (subTabId: string, colId: string): "KRW" | "USD" | "EUR" | "JPY" | "GBP" => {
      const subTab = bulkStore.subTabs[subTabId];
      if (!subTab) return "KRW";

      // 1. 해당 열의 컬럼 정의 속성 확인
      const colObj = subTab.columns?.find(
        (c) => c && (c.id === colId || c.label === colId)
      );
      if (colObj?.currencyUnit && colObj.currencyUnit !== "NONE") {
        if (colObj.currencyUnit === "$" || colObj.currencyUnit === "USD") return "USD";
        if (colObj.currencyUnit === "₩" || colObj.currencyUnit === "KRW" || colObj.currencyUnit === "원" || colObj.currencyUnit === "원화") return "KRW";
        return colObj.currencyUnit as any;
      }
      if (colObj?.type === "currency_usd" || (colObj as any)?.currencySymbol === "$") return "USD";
      if (colObj?.label) {
        if (colObj.label.includes("$") || colObj.label.includes("달러") || /\bUSD\b/i.test(colObj.label)) return "USD";
        if (colObj.label.includes("₩") || colObj.label.includes("원화") || /\bKRW\b/i.test(colObj.label)) return "KRW";
      }

      // 2. 셀 데이터 텍스트에서 화폐 기호/코드 탐색 (단일 오타 셀로 인해 원화 시트 전체가 외화로 환산되는 현상 방지)
      const actualKey = colObj?.id || colId;
      const reqs = subTab.requirements || [];
      let usdCount = 0;
      let krwCount = 0;
      let eurCount = 0;
      let jpyCount = 0;
      let gbpCount = 0;
      let plainNumericCount = 0;

      for (const r of reqs) {
        const raw = r.customColumns?.[actualKey] ?? r.customColumns?.[colId] ?? (r as any)[actualKey];
        if (raw !== undefined && raw !== null && raw !== "" && raw !== "-") {
          const str = String(raw).trim();
          if (!str || str === "-") continue;
          if (str.includes("$") || /\bUSD\b/i.test(str) || /달러/.test(str)) usdCount++;
          else if (str.includes("€") || /\bEUR\b/i.test(str) || /유로/.test(str)) eurCount++;
          else if (str.includes("¥") || /\bJPY\b/i.test(str) || /엔/.test(str)) jpyCount++;
          else if (str.includes("£") || /\bGBP\b/i.test(str) || /파운드/.test(str)) gbpCount++;
          else if (str.includes("₩") || str.includes("￦") || /\bKRW\b/i.test(str) || /원/.test(str)) krwCount++;
          else if (/[0-9]/.test(str)) plainNumericCount++;
        }
      }

      if (krwCount > 0 || plainNumericCount > usdCount) return "KRW";
      if (usdCount > 0 && usdCount >= plainNumericCount) return "USD";
      if (eurCount > 0 && eurCount >= plainNumericCount) return "EUR";
      if (jpyCount > 0 && jpyCount >= plainNumericCount) return "JPY";
      if (gbpCount > 0 && gbpCount >= plainNumericCount) return "GBP";

      // 기본 통화: KRW
      return "KRW";
    },
    [bulkStore.subTabs]
  );

  // 실시간 기준 환율 적용 화폐 변환 헬퍼 (LAW DATA 화폐단위 -> 목표 화폐단위)
  const convertCurrencyAmount = useCallback(
    (
      amount: number,
      fromCurrency: "KRW" | "USD" | "EUR" | "JPY" | "GBP",
      toCurrency: "KRW" | "USD"
    ): number => {
      if (!amount || isNaN(amount)) return 0;
      if (fromCurrency === toCurrency) return amount;

      const usdRate = bulkStore.metrics?.usdKrw || quoteExchangeRates?.USD || 1340;
      const eurRate = quoteExchangeRates?.EUR || 1450;
      const jpyRate = quoteExchangeRates?.JPY || 9.1;
      const gbpRate = quoteExchangeRates?.GBP || 1720;

      // 1단계: 원본 통화 -> 원화(KRW)로 정규화
      let krwVal = amount;
      if (fromCurrency === "USD") {
        krwVal = amount * (usdRate > 0 ? usdRate : 1340);
      } else if (fromCurrency === "EUR") {
        krwVal = amount * (eurRate > 0 ? eurRate : 1450);
      } else if (fromCurrency === "JPY") {
        krwVal = amount * ((jpyRate > 0 ? jpyRate : 9.1) / 100);
      } else if (fromCurrency === "GBP") {
        krwVal = amount * (gbpRate > 0 ? gbpRate : 1720);
      }

      // 2단계: 원화(KRW) -> 목표 통화로 변환
      if (toCurrency === "KRW") {
        return Math.round(krwVal);
      } else {
        const usdVal = krwVal / (usdRate > 0 ? usdRate : 1340);
        return Math.round(usdVal * 100) / 100;
      }
    },
    [bulkStore.metrics?.usdKrw, quoteExchangeRates]
  );

  // Helper to gather all available amount / number / custom columns for a specific subtab
  const getSubTabAvailableColumns = useCallback((subTabId: string) => {
    const colMap = new Map<string, { id: string; label: string; rawLabel: string }>();
    const subTab = bulkStore.subTabs[subTabId];

    // 1. 해당 세부탭의 실제 등록된 컬럼 우선 탐색
    if (subTab?.columns && subTab.columns.length > 0) {
      subTab.columns.forEach((c: any) => {
        if (c && c.id && !["checkbox", "checkbox_multi", "button", "status", "index"].includes(c.type)) {
          colMap.set(c.id, {
            id: c.id,
            label: `${c.label || c.id}${c.type === "number" ? " (숫자)" : c.isCustom ? " (커스텀)" : ""}`,
            rawLabel: c.label || c.id,
          });
        }
      });
    }

    // 2. 요구사항 customColumns 키 탐색
    if (subTab?.requirements) {
      subTab.requirements.forEach((r: any) => {
        if (r && r.customColumns) {
          Object.keys(r.customColumns).forEach((k) => {
            if (
              !colMap.has(k) &&
              !["swbs_code", "source_terms", "source_tab_mode", "source_tab_id", "source_amount_col_id", "source_overrides"].includes(k) &&
              typeof r.customColumns[k] !== "object"
            ) {
              colMap.set(k, { id: k, label: `${k} (커스텀 열)`, rawLabel: k });
            }
          });
        }
      });
    }

    // 3. 기본 표준 키 미등록 시에만 폴백 추가 (이미 존재하는 견적금액 열이 있으면 더미 중복 방지)
    const allColsList = Array.from(colMap.values());
    const hasCol1 = allColsList.some((c) => c.rawLabel.includes("견적금액(1)") || c.rawLabel.includes("견적금액 (1)") || c.id === "quote_amount" || c.id === "amount_1");
    if (!hasCol1) {
      colMap.set("quote_amount", { id: "quote_amount", label: "견적금액(1) (기본)", rawLabel: "견적금액(1)" });
    }
    const hasCol2 = allColsList.some((c) => c.rawLabel.includes("견적금액(2)") || c.rawLabel.includes("견적금액 (2)") || c.id === "amount_2");
    if (!hasCol2) {
      colMap.set("amount_2", { id: "amount_2", label: "견적금액(2) (비교견적)", rawLabel: "견적금액(2)" });
    }
    if (!colMap.has("converted_amount")) colMap.set("converted_amount", { id: "converted_amount", label: "금액(재료비)", rawLabel: "금액(재료비)" });
    if (!colMap.has("base_price")) colMap.set("base_price", { id: "base_price", label: "기준단가", rawLabel: "기준단가" });
    if (!colMap.has("quote_price")) colMap.set("quote_price", { id: "quote_price", label: "견적 단가", rawLabel: "견적 단가" });
    if (!colMap.has("quantity")) colMap.set("quantity", { id: "quantity", label: "물량", rawLabel: "물량" });
    if (!colMap.has("material_qty")) colMap.set("material_qty", { id: "material_qty", label: "물량(재료비)", rawLabel: "물량(재료비)" });

    return Array.from(colMap.values());
  }, [bulkStore.subTabs]);

  // Helper to gather all available amount / number / custom columns across all 14 subtabs
  const getAllAvailableSubTabColumns = useCallback(() => {
    const colMap = new Map<string, { id: string; label: string; rawLabel: string }>();
    colMap.set("quote_amount", { id: "quote_amount", label: "견적금액(1) (기본)", rawLabel: "견적금액(1)" });
    colMap.set("amount_2", { id: "amount_2", label: "견적금액(2) (비교견적)", rawLabel: "견적금액(2)" });
    colMap.set("converted_amount", { id: "converted_amount", label: "금액(재료비)", rawLabel: "금액(재료비)" });
    colMap.set("base_price", { id: "base_price", label: "기준단가", rawLabel: "기준단가" });
    colMap.set("quote_price", { id: "quote_price", label: "견적 단가", rawLabel: "견적 단가" });
    colMap.set("quantity", { id: "quantity", label: "물량", rawLabel: "물량" });
    colMap.set("material_qty", { id: "material_qty", label: "물량(재료비)", rawLabel: "물량(재료비)" });

    BULK_FIELDS.forEach((f) => {
      const subTab = bulkStore.subTabs[f.id];
      if (subTab?.columns) {
        subTab.columns.forEach((c: any) => {
          if (c && c.id && !colMap.has(c.id) && !["checkbox", "checkbox_multi", "button", "status"].includes(c.type)) {
            colMap.set(c.id, {
              id: c.id,
              label: `${c.label || c.id} ${c.type === "number" ? "(숫자)" : c.isCustom ? "(커스텀)" : ""}`,
              rawLabel: c.label || c.id,
            });
          }
        });
      }
      if (subTab?.requirements) {
        subTab.requirements.forEach((r: any) => {
          if (r && r.customColumns) {
            Object.keys(r.customColumns).forEach((k) => {
              if (
                !colMap.has(k) &&
                !["swbs_code", "source_terms", "source_tab_mode", "source_tab_id", "source_amount_col_id", "source_overrides"].includes(k) &&
                typeof r.customColumns[k] !== "object"
              ) {
                colMap.set(k, { id: k, label: `${k} (커스텀 열)`, rawLabel: k });
              }
            });
          }
        });
      }
    });

    return Array.from(colMap.values());
  }, [bulkStore.subTabs]);

  // Helper to normalize column labels and IDs for comparison
  const normalizeColumnLabel = (str: string): string => {
    return (str || "")
      .replace(/\s+/g, "")
      .replace(/[（]/g, "(")
      .replace(/[）]/g, ")");
  };

  // Helper to safely extract quote column index (1, 2, 3...) without corrupting on timestamp IDs
  const extractQuoteColumnIndex = (colId?: string, colLabel?: string): number => {
    const idStr = (colId || "").trim();
    const labelStr = (colLabel || "").trim();
    if (idStr === "quote_amount" || idStr === "amount_1") return 1;
    const idExactMatch = idStr.match(/^(?:amount|quote_amount|ratio)_(\d+)$/i);
    if (idExactMatch) return parseInt(idExactMatch[1], 10) || 1;
    const normLabel = normalizeColumnLabel(labelStr);
    const labelParenMatch = normLabel.match(/견적금액\((\d+)\)/) || normLabel.match(/비율\((\d+)\)/);
    if (labelParenMatch) return parseInt(labelParenMatch[1], 10) || 1;
    const labelDigitMatch = normLabel.match(/견적금액(\d+)/);
    if (labelDigitMatch) return parseInt(labelDigitMatch[1], 10) || 1;
    const idParenMatch = normalizeColumnLabel(idStr).match(/견적금액\((\d+)\)|견적금액(\d+)/);
    if (idParenMatch) return parseInt(idParenMatch[1] || idParenMatch[2], 10) || 1;
    const genericParenMatch = normLabel.match(/\((\d+)\)/) || idStr.match(/\((\d+)\)/);
    if (genericParenMatch) return parseInt(genericParenMatch[1], 10) || 1;
    const trailingMatch = idStr.match(/(?:^|_)(\d{1,2})$/);
    if (trailingMatch) return parseInt(trailingMatch[1], 10) || 1;
    return 1;
  };

  // Helper to detect whether a column or key is an excluded non-quote column (unit price, qty, rationale, memo, ratio, diff)
  const isExcludedColumnKey = (colOrKey: string): boolean => {
    if (!colOrKey) return false;
    const lower = colOrKey.toLowerCase();
    return (
      lower.includes("단가추정") ||
      lower.includes("단가 추정") ||
      lower.includes("물량추정") ||
      lower.includes("물량 추정") ||
      lower.includes("추정근거") ||
      lower.includes("rationale") ||
      lower.includes("price_rationale") ||
      lower.includes("qty_rationale") ||
      lower.includes("단가") || // "견적 단가", "기준단가" 등 단가 열 제외
      lower.includes("unit_price") ||
      lower.includes("물량") ||
      lower.includes("수량") ||
      lower.includes("quantity") ||
      lower.includes("비고") ||
      lower.includes("메모") ||
      lower.includes("remarks") ||
      lower.includes("비율") ||
      lower.includes("ratio") ||
      lower.includes("차이") ||
      lower.includes("diff")
    );
  };

  // Helper to check if a column definition is a formula or calculated function column
  const isColumnCalculatedOrFormula = (col: any): boolean => {
    if (!col) return false;
    return (
      col.type === "formula" ||
      col.type === "inflation_pv" ||
      col.type === "inflation_pv_bulk" ||
      col.type === "partial_quote_sum" ||
      col.type === "currency_usd" ||
      col.type === "lookup" ||
      col.type === "data_ref" ||
      col.type === "rollup" ||
      col.type === "ship_info_data" ||
      col.type === "wbs" ||
      col.type === "linked" ||
      Boolean(col.formula && String(col.formula).trim() !== "")
    );
  };

  // 세부탭에서 '견적금액(n)' 규칙에 부합하는 열 자동 탐색 (규칙 기반 일괄 자동 매핑)
  const findSubTabColumnForIndex = useCallback((
    subTabCols: Column[] = [],
    subTabReqs: Requirement[] = [],
    index: number
  ): { colId: string; colLabel: string } | null => {
    // 1번(기본) 열의 경우: 세부탭의 '견적금액(1) text~~' / 'quote_amount' / 'amount_1'를 최우선 매핑
    if (index === 1) {
      const candidates1 = subTabCols.filter((col) => {
        if (!col || isExcludedColumnKey(col.label || "") || isExcludedColumnKey(col.id || "")) return false;
        const cleanLabel = normalizeColumnLabel(col.label || "");
        return (
          cleanLabel.startsWith("견적금액(1)") ||
          cleanLabel.includes("견적금액(1)") ||
          col.id === "quote_amount" ||
          col.id === "amount_1" ||
          cleanLabel === "견적금액" ||
          (cleanLabel.startsWith("견적금액") && !/견적금액\(?\d/.test(cleanLabel))
        );
      });

      if (candidates1.length > 0) {
        const calcCol = candidates1.find((c) => isColumnCalculatedOrFormula(c));
        if (calcCol) return { colId: calcCol.id, colLabel: calcCol.label || "견적금액(1)" };
        const explicit1 = candidates1.find((c) => normalizeColumnLabel(c.label || "").includes("견적금액(1)"));
        if (explicit1) return { colId: explicit1.id, colLabel: explicit1.label || "견적금액(1)" };
        return { colId: candidates1[0].id, colLabel: candidates1[0].label || "견적금액(1)" };
      }

      // 3순위: 요구사항 customColumns 키에서 검색 (견적금액(1) text~~ 포함)
      for (const req of subTabReqs) {
        if (req && req.customColumns) {
          for (const key of Object.keys(req.customColumns)) {
            if (isExcludedColumnKey(key)) continue;
            const cleanKey = normalizeColumnLabel(key);
            if (cleanKey.startsWith("견적금액(1)") || cleanKey.includes("견적금액(1)")) {
              const colDef = subTabCols.find((c) => c.id === key || c.label === key);
              return { colId: key, colLabel: colDef?.label || key };
            }
          }
          if (req.customColumns["quote_amount"] !== undefined) {
            return { colId: "quote_amount", colLabel: "견적금액(1)" };
          }
          if (req.customColumns["amount_1"] !== undefined) {
            return { colId: "amount_1", colLabel: "견적금액(1)" };
          }
          if (req.customColumns["견적금액"] !== undefined) {
            return { colId: "견적금액", colLabel: "견적금액(1)" };
          }
        }
      }
      return { colId: "quote_amount", colLabel: "견적금액(1)" };
    }

    // 2번 이상 열의 경우: 각 세부탭의 '견적금액(N) text~~' / 'amount_N' 매핑
    const targetLabelKey = `견적금액(${index})`;
    const targetIdKey = `amount_${index}`;

    // 1순위: 세부탭 컬럼 정의에서 '견적금액(N)'에 부합하는 후보 수집 (수식/함수 열 최우선)
    const candidatesN = subTabCols.filter((col) => {
      if (!col || isExcludedColumnKey(col.label || "") || isExcludedColumnKey(col.id || "")) return false;
      const cleanLabel = normalizeColumnLabel(col.label || "");
      const cleanId = normalizeColumnLabel(col.id || "");
      return (
        cleanLabel.startsWith(`견적금액(${index})`) ||
        cleanLabel.includes(`견적금액(${index})`) ||
        cleanLabel.startsWith(`견적금액${index}`) ||
        cleanLabel.includes(`견적금액${index}`) ||
        cleanId === targetIdKey ||
        cleanId === `quote_amount_${index}`
      );
    });

    if (candidatesN.length > 0) {
      // 후보 중 함수/수식 열이 있으면 최우선 선택 (차수 세트 추가 후 별도 함수열을 구성한 경우 등 완벽 대응)
      const calcCol = candidatesN.find((c) => isColumnCalculatedOrFormula(c));
      if (calcCol) {
        return { colId: calcCol.id, colLabel: calcCol.label || targetLabelKey };
      }
      return { colId: candidatesN[0].id, colLabel: candidatesN[0].label || targetLabelKey };
    }

    // 2순위: 세부탭 requirements customColumns에서 검색
    for (const req of subTabReqs) {
      if (req && req.customColumns) {
        for (const key of Object.keys(req.customColumns)) {
          if (isExcludedColumnKey(key)) continue;
          const cleanKey = normalizeColumnLabel(key);
          if (
            cleanKey === targetIdKey ||
            cleanKey.startsWith(`견적금액(${index})`) ||
            cleanKey.includes(`견적금액(${index})`) ||
            cleanKey.startsWith(`견적금액${index}`)
          ) {
            const colDef = subTabCols.find((c) => c.id === key || c.label === key);
            return { colId: key, colLabel: colDef?.label || key };
          }
        }
      }
    }

    // 3순위: 폴백으로 amount_${index} 반환
    return { colId: targetIdKey, colLabel: targetLabelKey };
  }, []);

  // Helper to resolve cell value from a requirement (Spreadsheet.tsx의 columnSums 및 셀 렌더링과 100% 일치)
  const getRequirementColumnValue = useCallback((r: any, targetColId: string, cols: any[] = []): number => {
    if (!r || !targetColId) return 0;

    const effectiveCols = cols && cols.length > 0 ? cols : BULK_FIELD_COLUMNS;

    // 1. 전달된 세부탭 컬럼(effectiveCols)에서 대상 컬럼 정의 검색
    let colObj = effectiveCols.find(
      (c: any) =>
        c &&
        (c.id === targetColId ||
          c.label === targetColId ||
          (c.label && normalizeColumnLabel(c.label) === normalizeColumnLabel(targetColId)))
    );

    // targetColId가 amount_N / quote_amount / 견적금액(N) 형태인 경우:
    // 세부탭에 실제로 존재하는 해당 차수 컬럼(특히 함수/수식이 설정된 열 또는 엑셀 붙여넣기 열)과 정확히 매칭
    const isQuoteTarget =
      targetColId === "quote_amount" ||
      targetColId.startsWith("amount_") ||
      targetColId.includes("견적금액");

    if (isQuoteTarget) {
      const idx = extractQuoteColumnIndex(targetColId, colObj?.label || targetColId);
      const matched = findSubTabColumnForIndex(effectiveCols, [r], idx);
      if (matched) {
        const matchedColObj = effectiveCols.find((c: any) => c && c.id === matched.colId);
        // colObj가 없거나, matchedColObj가 수식/함수 컬럼인데 기존 colObj는 일반 컬럼인 경우 matchedColObj 우선 적용
        if (!colObj || (matchedColObj && isColumnCalculatedOrFormula(matchedColObj) && !isColumnCalculatedOrFormula(colObj))) {
          colObj = matchedColObj || colObj;
        }
      }
    }

    if (!colObj && (targetColId === "converted_amount" || targetColId === "금액(재료비)")) {
      const mQty = parseNum(r.customColumns?.material_qty ?? r.customColumns?.["물량(재료비)"] ?? r.customColumns?.quantity ?? r.customColumns?.["물량"]);
      const qPrice = parseNum(r.customColumns?.quote_price ?? r.customColumns?.["견적 단가"] ?? r.customColumns?.["견적단가"] ?? r.customColumns?.base_price ?? r.customColumns?.["기준단가"]);
      const res = mQty * qPrice;
      if (res > 0) return res;
    }

    const effectiveRates = {
      USD_KRW: bulkStore.metrics?.usdKrw || quoteExchangeRates?.USD_KRW || quoteExchangeRates?.USD || 1340,
      KRW: bulkStore.metrics?.usdKrw || quoteExchangeRates?.KRW || quoteExchangeRates?.USD || 1340,
      USD: bulkStore.metrics?.usdKrw || quoteExchangeRates?.USD || 1340,
      EUR: quoteExchangeRates?.EUR || 1450,
      JPY: quoteExchangeRates?.JPY || 9.1,
      GBP: quoteExchangeRates?.GBP || 1720,
      CNY: quoteExchangeRates?.CNY || 185,
      ...(quoteExchangeRates || {}),
    };

    // 2. 세부탭의 컬럼 정의(colObj)가 확인된 경우:
    // Spreadsheet.tsx의 columnSums(1행 합계표시)와 100% 동일한 방식으로 해당 컬럼 값만 계산 및 반환!
    // (빈 셀이 0일 때 다른 customColumns 키의 잔여 샘플 데이터를 끌어오는 현상 원천 차단)
    if (colObj) {
      const actualColId = colObj.id;
      const isCalcCol = isColumnCalculatedOrFormula(colObj);
      const rawCell =
        colObj.isCustom !== false
          ? (r.customColumns?.[actualColId] ?? (colObj.label ? r.customColumns?.[colObj.label] : undefined))
          : ((r as any)[actualColId] ?? r.customColumns?.[actualColId]);
      const isCellFormula = typeof rawCell === "string" && rawCell.trim().startsWith("=");

      let rawVal: any = "";
      if (isCalcCol || isCellFormula) {
        try {
          const enrichedTabDataMap: Record<string, any> = { ...(tabDataMap || {}) };
          Object.keys(bulkStore.subTabs || {}).forEach((subId) => {
            enrichedTabDataMap[`bulk_${subId}`] = bulkStore.subTabs[subId];
          });
          rawVal = resolveColumnValue(
            r,
            actualColId,
            effectiveCols,
            enrichedTabDataMap,
            tabs,
            effectiveRates,
          );
        } catch (e) {
          console.warn("Failed to resolve column formula in bulk:", e);
          rawVal = "";
        }
        return parseNum(rawVal);
      } else {
        rawVal = rawCell;
        if (rawVal === undefined || rawVal === null || rawVal === "") {
          try {
            const enrichedTabDataMap: Record<string, any> = { ...(tabDataMap || {}) };
            Object.keys(bulkStore.subTabs || {}).forEach((subId) => {
              enrichedTabDataMap[`bulk_${subId}`] = bulkStore.subTabs[subId];
            });
            rawVal = resolveColumnValue(
              r,
              actualColId,
              effectiveCols,
              enrichedTabDataMap,
              tabs,
              effectiveRates,
            );
          } catch {}
        }
        return parseNum(rawVal);
      }
    }

    // 3. 컬럼 정의(colObj)가 아예 없는 예외 케이스에 한해 직접 키 매칭
    const directVal = r.customColumns?.[targetColId] ?? (r as any)[targetColId];
    if (typeof directVal === "string" && directVal.trim().startsWith("=")) {
      try {
        const enrichedTabDataMap: Record<string, any> = { ...(tabDataMap || {}) };
        Object.keys(bulkStore.subTabs || {}).forEach((subId) => {
          enrichedTabDataMap[`bulk_${subId}`] = bulkStore.subTabs[subId];
        });
        const resolved = resolveColumnValue(r, targetColId, effectiveCols, enrichedTabDataMap, tabs, effectiveRates);
        return parseNum(resolved);
      } catch {}
    }
    return parseNum(directVal);
  }, [bulkStore.subTabs, bulkStore.metrics?.usdKrw, quoteExchangeRates, tabDataMap, tabs, findSubTabColumnForIndex]);

  // 내부 메타데이터 키 목록 (시트 컬럼으로 노출 금지)
  const INTERNAL_META_KEYS = useMemo(
    () =>
      new Set([
        "source_overrides",
        "source_formulas",
        "_meta",
        "metadata",
        "spec_ratio_proj_id",
        "spec_ratio_col_id",
        "sepc_ratio_col_id",
        "ratio_1",
        "ratio_2",
        "ratio_3",
        "ratio_4",
        "ratio_5",
      ]),
    []
  );

  // '분석' 요약 시트 실시간 집계 데이터 (현재 선택된 탭이 세부탭이더라도 항상 계산하여 상단 CEDashboard 및 분석탭과 100% 실시간 동기화)
  const computedAnalysisData = useMemo(() => {
    const raw = bulkStore.subTabs["analysis"];
    const reqs = raw?.requirements || [];
    let cols = raw?.columns && raw.columns.length > 0 ? [...raw.columns] : [...BULK_ANALYSIS_COLUMNS];

    cols = cols.filter(
      (c: any) =>
        !INTERNAL_META_KEYS.has(c.id) &&
        !c.id.startsWith("_") &&
        c.id !== "spec_ratio_proj_id" &&
        c.id !== "spec_ratio_col_id" &&
        c.id !== "sepc_ratio_col_id" &&
        !c.id.startsWith("spec_ratio_proj_") &&
        !c.id.startsWith("spec_ratio_col_")
    );

    const existingColIds = new Set(cols.map((c: any) => c.id));
    const missingKeys = new Set<string>();

    reqs.forEach((r: any) => {
      if (r && r.customColumns && typeof r.customColumns === "object") {
        Object.keys(r.customColumns).forEach((k) => {
          if (INTERNAL_META_KEYS.has(k) || k.startsWith("_")) return;
          if (typeof r.customColumns[k] === "object" && r.customColumns[k] !== null) return;
          if (
            k.startsWith("amount_") ||
            k.startsWith("swbs_") ||
            k.startsWith("ratio_") ||
            k.startsWith("spec_ratio_proj_") ||
            k.startsWith("spec_ratio_col_") ||
            k === "spec_ratio_proj_id" ||
            k === "spec_ratio_col_id" ||
            k === "sepc_ratio_col_id" ||
            k === "field" ||
            k === "ratio" ||
            k === "remarks" ||
            k === "quote_amount" ||
            k === "converted_amount" ||
            k === "base_price" ||
            k === "quote_price" ||
            k === "quantity" ||
            k === "material_qty" ||
            k.includes("견적금액")
          ) {
            return;
          }
          if (!existingColIds.has(k) && !missingKeys.has(k)) {
            missingKeys.add(k);
          }
        });
      }
    });

    if (missingKeys.size > 0) {
      missingKeys.forEach((k) => {
        cols.push({
          id: k,
          label: k,
          isCustom: true,
          width: 130,
          type: "text",
        });
        existingColIds.add(k);
      });
    }

    // 1. 불필요한 기본 필드 제거
    const cleanedCols = cols.filter(
      (c) =>
        !["title", "priority", "assignees", "dueDate", "status", "amount", "converted_amount", "ratio", "ratio_diff"].includes(c.id) &&
        c.id !== "ratio_diff" &&
        !c.id.startsWith("ratio_diff") &&
        !c.label?.includes("비율(diff)")
    );

    // 2. id, field 보장
    const foundId = cleanedCols.find((c) => c.id === "id");
    const idCol: Column = {
      ...(foundId || {}),
      id: "id",
      label: foundId?.label || "Req.ID",
      width: foundId?.width || 90,
    };

    const foundField = cleanedCols.find((c) => c.id === "field");
    const fieldCol: Column = {
      ...(foundField || {}),
      id: "field",
      label: foundField?.label || "분야",
      width: foundField?.width || 130,
      isCustom: true,
    };

    // 3. amount_1, amount_2 보장 및 모든 amount_N 열 번호순 추출 (amount_diff 제외)
    const foundAmt1 = cleanedCols.find((c) => c.id === "amount_1");
    const amount1Col: Column = {
      ...(foundAmt1 || {}),
      id: "amount_1",
      label: foundAmt1?.label || "견적금액(1)",
      width: foundAmt1?.width || 140,
      isCustom: true,
      type: "number",
      currencyUnit: foundAmt1?.currencyUnit || "KRW",
      isFormula: true,
      isLinked: true,
      backgroundColor: undefined,
    } as any;

    const foundAmt2 = cleanedCols.find((c) => c.id === "amount_2");
    const amount2Col: Column = {
      ...(foundAmt2 || {}),
      id: "amount_2",
      label: foundAmt2?.label || "견적금액(2)",
      width: foundAmt2?.width || 140,
      isCustom: true,
      type: "number",
      currencyUnit: foundAmt2?.currencyUnit || "KRW",
      isFormula: true,
      isLinked: true,
      backgroundColor: undefined,
    } as any;

    // 추가 amount_N 열들 (amount_3, amount_4 ...) - amount_diff 및 swbs_* 제외
    const extraAmountCols = cleanedCols
      .filter((c) =>
        ((c.id.startsWith("amount_") || c.label?.includes("견적금액")) &&
          c.id !== "amount_1" &&
          c.id !== "amount_2" &&
          c.id !== "amount_diff" &&
          !c.id.includes("diff") &&
          !c.id.startsWith("swbs_") &&
          !c.id.startsWith("ratio_"))
      )
      .sort((a, b) => {
        const numA = extractQuoteColumnIndex(a.id, a.label);
        const numB = extractQuoteColumnIndex(b.id, b.label);
        return numA - numB;
      })
      .map((c) => {
        const idx = extractQuoteColumnIndex(c.id, c.label) || 3;
        const safeLabel = (!c.label || c.label === c.id || c.label.startsWith("amount_"))
          ? `견적금액(${idx})`
          : c.label;
        return {
          ...c,
          id: c.id,
          label: safeLabel,
          width: c.width || 140,
          isCustom: true,
          type: "number" as const,
          currencyUnit: c.currencyUnit || "KRW",
          isFormula: true,
          isLinked: true,
          backgroundColor: undefined,
        };
      });

    const allAmountCols = [amount1Col, amount2Col, ...extraAmountCols].filter((c) => c.id !== "amount_diff");

    // 각 견적금액(N) 열 바로 오른쪽에 배치되는 비율(N) 열 생성
    const pairedAmountAndRatioCols: Column[] = [];
    allAmountCols.forEach((amtCol) => {
      if (amtCol.id === "amount_diff" || amtCol.id.includes("diff")) return;
      pairedAmountAndRatioCols.push(amtCol);
      const idxNum = extractQuoteColumnIndex(amtCol.id, amtCol.label);
      const ratioColId = `ratio_${idxNum}`;
      const foundRatio = cleanedCols.find((c) => c.id === ratioColId);
      const ratioCol: Column = {
        ...(foundRatio || {}),
        id: ratioColId,
        label: foundRatio?.label || `비율(${idxNum})`,
        width: foundRatio?.width || 70,
        isCustom: true,
        type: "number",
        isFormula: true,
        isLinked: true,
        backgroundColor: undefined,
        alignment: "right",
        groupName: (foundRatio as any)?.groupName || (amtCol as any)?.groupName,
        groupBg: (foundRatio as any)?.groupBg || (amtCol as any)?.groupBg,
        groupBorderColor: (foundRatio as any)?.groupBorderColor || (amtCol as any)?.groupBorderColor,
        groupMemo: (foundRatio as any)?.groupMemo || (amtCol as any)?.groupMemo,
      } as any;
      pairedAmountAndRatioCols.push(ratioCol);
    });

    // 4. 견적금액 차이 열
    const foundDiff = cleanedCols.find((c) => c.id === "amount_diff");
    const diffBaseColId = (foundDiff as any)?.baseColId || "amount_1";
    const diffCompareColId = (foundDiff as any)?.compareColId || (allAmountCols[1]?.id || "amount_2");
    const diffDirection: "B_MINUS_A" | "A_MINUS_B" = (foundDiff as any)?.diffDirection || "B_MINUS_A";
    const baseColDef = allAmountCols.find((c) => c.id === diffBaseColId);
    const compColDef = allAmountCols.find((c) => c.id === diffCompareColId);
    const baseLabel = baseColDef?.label || "견적금액(1)";
    const compLabel = compColDef?.label || "견적금액(2)";

    const isCompUsd = compColDef?.currencyUnit === "USD" || compColDef?.type === "currency_usd" || (compColDef as any)?.currencySymbol === "$";
    const isBaseUsd = baseColDef?.currencyUnit === "USD" || baseColDef?.type === "currency_usd" || (baseColDef as any)?.currencySymbol === "$";
    const diffCurrency: "USD" | "KRW" = (isCompUsd || isBaseUsd) ? "USD" : "KRW";
    const diffCurrencySymbol = diffCurrency === "USD" ? "$" : "₩";

    const diffShortBase = baseLabel.replace(/견적금액|\s+/g, "").replace(/[()]/g, "") || "1";
    const diffShortComp = compLabel.replace(/견적금액|\s+/g, "").replace(/[()]/g, "") || "2";

    const dynamicDiffLabel = diffDirection === "A_MINUS_B"
      ? `견적금액 차이 (${diffShortBase}차 - ${diffShortComp}차)`
      : `견적금액 차이 (${diffShortComp}차 - ${diffShortBase}차)`;

    const dynamicRatioDiffLabel = diffDirection === "A_MINUS_B"
      ? `증감율 (${diffShortComp}차 → ${diffShortBase}차)`
      : `증감율 (${diffShortBase}차 → ${diffShortComp}차)`;

    const diffDesc = diffDirection === "A_MINUS_B"
      ? `[${baseLabel}] - [${compLabel}] (${diffCurrency})`
      : `[${compLabel}] - [${baseLabel}] (${diffCurrency})`;

    const amountDiffCol: Column = {
      ...(foundDiff || {}),
      id: "amount_diff",
      label: foundDiff?.label && !foundDiff.label.startsWith("견적금액 차이") && !foundDiff.label.startsWith("견적금액차이") ? foundDiff.label : dynamicDiffLabel,
      width: foundDiff?.width || 145,
      isCustom: true,
      type: "number",
      isFormula: true,
      isLinked: true,
      backgroundColor: undefined,
      baseColId: diffBaseColId,
      compareColId: diffCompareColId,
      diffDirection: diffDirection,
      currencyUnit: diffCurrency,
      currencySymbol: diffCurrencySymbol,
      diffDescription: diffDesc,
    } as any;

    // 4-1. 증감율 열
    const foundRatioDiff = cleanedCols.find((c) => c.id === "ratio_diff");
    const ratioDiffCol: Column = {
      ...(foundRatioDiff || {}),
      id: "ratio_diff",
      label: foundRatioDiff?.label && !foundRatioDiff.label.startsWith("증감율") ? foundRatioDiff.label : dynamicRatioDiffLabel,
      width: foundRatioDiff?.width || 95,
      isCustom: true,
      type: "number",
      isFormula: true,
      isLinked: true,
      backgroundColor: undefined,
      alignment: "right",
      diffBaseColId: diffBaseColId,
      diffCompareColId: diffCompareColId,
      diffDirection: diffDirection,
    } as any;

    // 5. remarks (장비수량)
    const foundRemarks = cleanedCols.find((c) => c.id === "remarks");
    const remarksCol: Column = {
      ...(foundRemarks || {}),
      id: "remarks",
      label: foundRemarks?.label || "장비수량",
      width: foundRemarks?.width || 80,
      isCustom: true,
    };

    // 6. swbs_100 ~ swbs_700
    const swbsKeys = ["swbs_100", "swbs_200", "swbs_300", "swbs_400", "swbs_500", "swbs_600", "swbs_700"] as const;
    const swbsLabels: Record<string, string> = {
      swbs_100: "SWBS(100)",
      swbs_200: "SWBS(200)",
      swbs_300: "SWBS(300)",
      swbs_400: "SWBS(400)",
      swbs_500: "SWBS(500)",
      swbs_600: "SWBS(600)",
      swbs_700: "SWBS(700)",
    };

    const swbsCols: Column[] = swbsKeys.map((k) => {
      const found = cleanedCols.find((c) => c.id === k);
      return {
        ...(found || {}),
        id: k,
        label: found?.label || swbsLabels[k],
        width: found?.width || 125,
        isCustom: true,
        type: "number" as const,
        isFormula: true,
        isLinked: true,
        groupName: found?.groupName,
        groupBg: found?.groupBg,
        groupBorderColor: found?.groupBorderColor,
        groupMemo: found?.groupMemo,
        backgroundColor: found?.backgroundColor,
        borderColor: found?.borderColor,
        alignment: found?.alignment || "right",
      };
    });

    // 7. 기타 커스텀 열들
    const handledColIds = new Set([
      "id", "field", "remarks", "amount_diff", "ratio_diff",
      ...pairedAmountAndRatioCols.map((c) => c.id),
      ...swbsKeys,
    ]);
    const otherCustomCols = cleanedCols.filter((c) => !handledColIds.has(c.id));

    const standardOrder = [
      idCol,
      fieldCol,
      ...pairedAmountAndRatioCols,
      amountDiffCol,
      ratioDiffCol,
      remarksCol,
      ...swbsCols,
      ...otherCustomCols,
    ];

    if (cleanedCols.length > 0 && cleanedCols.some((c) => c.id === "amount_1")) {
      const standardMap = new Map<string, Column>();
      standardOrder.forEach((c) => standardMap.set(c.id, c));
      const assembledCols: Column[] = [];
      const addedIds = new Set<string>();

      cleanedCols.forEach((c) => {
        if (standardMap.has(c.id) && !addedIds.has(c.id)) {
          assembledCols.push(standardMap.get(c.id)!);
          addedIds.add(c.id);

          if (c.id.startsWith("amount_") && c.id !== "amount_diff" && !c.id.includes("diff")) {
            const rId = `ratio_${extractQuoteColumnIndex(c.id, c.label)}`;
            const existsInCleaned = cleanedCols.some((col) => col.id === rId);
            if (!existsInCleaned && standardMap.has(rId) && !addedIds.has(rId)) {
              assembledCols.push(standardMap.get(rId)!);
              addedIds.add(rId);
            }
          }

          if (c.id === "amount_diff" && !addedIds.has("ratio_diff")) {
            assembledCols.push(ratioDiffCol);
            addedIds.add("ratio_diff");
          }
        } else if (!addedIds.has(c.id) && !c.label?.includes("비율(diff)")) {
          assembledCols.push(c);
          addedIds.add(c.id);
        }
      });

      standardOrder.forEach((c) => {
        if (!addedIds.has(c.id)) {
          assembledCols.push(c);
          addedIds.add(c.id);
        }
      });

      cols = assembledCols;
    } else {
      cols = standardOrder;
    }

    const comparisonAmountCols = allAmountCols;

    const rawRowData: Array<{
      field: any;
      rowIdStr: string;
      oldRowIdStr: string;
      existingRow: any;
      quoteItemCount: number;
      custom: Record<string, any>;
      amounts: Record<string, number>;
      swbs: Record<string, number>;
    }> = [];

    const columnTotals: Record<string, number> = {};
    comparisonAmountCols.forEach((c) => {
      columnTotals[c.id] = 0;
    });

    BULK_FIELDS.forEach((field, idx) => {
      const rowIdStr = `REQ-${String(idx + 1).padStart(3, "0")}`;
      const oldRowIdStr = `REQ-SUMMARY-${String(idx + 1).padStart(3, "0")}`;
      const existingRow =
        reqs.find(
          (r: any) =>
            r.id === rowIdStr ||
            r.id === oldRowIdStr ||
            r.customColumns?.field === field.name ||
            r.title === field.name
        ) || reqs[idx];

      const custom = existingRow?.customColumns || {};
      const targetSubTab = bulkStore.subTabs[field.id];
      const targetReqs = targetSubTab?.requirements || [];
      const targetCols = targetSubTab?.columns && targetSubTab.columns.length > 0 ? targetSubTab.columns : BULK_FIELD_COLUMNS;

      const baseMatched = findSubTabColumnForIndex(targetCols, targetReqs, 1);
      const baseAmtColId = baseMatched?.colId || "quote_amount";
      const quoteItemCount = targetReqs.filter((r) => {
        const amt = getRequirementColumnValue(r, baseAmtColId, targetCols);
        return amt > 0;
      }).length;

      const rowAmounts: Record<string, number> = {};

      // (1) 각 비교 금액 열별(견적금액(1), 견적금액(2), 견적금액(3)...) 자동 규칙 연동 및 개별 오버라이드
      comparisonAmountCols.forEach((amtCol) => {
        const colIndex = extractQuoteColumnIndex(amtCol.id, amtCol.label);
        const override = custom.source_overrides?.[amtCol.id] || custom.source_overrides?.[`amount_${colIndex}`] || custom.source_overrides?.[amtCol.label];
        let sumValue = 0;

        if (override) {
          const targetCur: "KRW" | "USD" = override.targetCurrency || (amtCol as any).currencyUnit || "KRW";
          if (override.mode === "single") {
            const targetTabId = override.sourceTabId || field.id;
            const targetColId = override.sourceAmountColId || (colIndex >= 2 ? `amount_${colIndex}` : "quote_amount");
            const ovTab = bulkStore.subTabs[targetTabId];
            const ovReqs = ovTab?.requirements || [];
            const ovCols = ovTab?.columns && ovTab.columns.length > 0 ? ovTab.columns : BULK_FIELD_COLUMNS;

            if (ovReqs.length > 0) {
              let sum = 0;
              ovReqs.forEach((r) => {
                sum += getRequirementColumnValue(r, targetColId, ovCols);
              });

              const sourceCur = override.sourceCurrency || detectSubTabCurrency(targetTabId, targetColId);
              const converted = convertCurrencyAmount(sum, sourceCur, targetCur);
              sumValue = targetCur === "USD" ? Math.round(converted * 100) / 100 : Math.round(converted);
            } else if (override.amount !== undefined && !isNaN(override.amount) && override.amount > 0) {
              sumValue = Math.round(override.amount);
            }
          } else if (override.mode === "multi" && Array.isArray(override.sourceTerms)) {
            let sum = 0;
            override.sourceTerms.forEach((t: any) => {
              const sign = t.op === "-" ? -1 : 1;
              const tTab = bulkStore.subTabs[t.tabId];
              const tReqs = tTab?.requirements || [];
              const tCols = tTab?.columns && tTab.columns.length > 0 ? tTab.columns : BULK_FIELD_COLUMNS;
              tReqs.forEach((r) => {
                sum += sign * getRequirementColumnValue(r, t.amountColId || (colIndex >= 2 ? `amount_${colIndex}` : "quote_amount"), tCols);
              });
            });
            const converted = convertCurrencyAmount(sum, "KRW", targetCur);
            sumValue = targetCur === "USD" ? Math.round(converted * 100) / 100 : Math.round(converted);
          } else if (
            override.mode === "manual" ||
            override.sourceMode === "manual" ||
            override.amount !== undefined ||
            override.manualAmount !== undefined
          ) {
            const manualNum =
              override.amount !== undefined ? override.amount : override.manualAmount;
            if (manualNum !== undefined && !isNaN(Number(manualNum))) {
              sumValue = Math.round(Number(manualNum));
            }
          }
        } else if ((amtCol as any).fieldSourceCols?.[field.id]) {
          // 분야별 설정된 세부탭 및 열로 각각 독립 집계
          const fieldSetting = (amtCol as any).fieldSourceCols[field.id];
          const targetColToFetch = typeof fieldSetting === "object" ? fieldSetting.colId : fieldSetting;
          const targetTabIdToFetch = typeof fieldSetting === "object" && fieldSetting.tabId ? fieldSetting.tabId : field.id;
          const targetTabToFetch = bulkStore.subTabs[targetTabIdToFetch] || targetSubTab;
          const targetReqsToFetch = targetTabToFetch?.requirements || [];
          const targetColsToFetch = targetTabToFetch?.columns && targetTabToFetch.columns.length > 0 ? targetTabToFetch.columns : BULK_FIELD_COLUMNS;
          let sum = 0;
          targetReqsToFetch.forEach((r) => {
            sum += getRequirementColumnValue(r, targetColToFetch, targetColsToFetch);
          });

          const targetCur: "KRW" | "USD" = (amtCol as any).currencyUnit || "KRW";
          const sourceCur = detectSubTabCurrency(targetTabIdToFetch, targetColToFetch);
          const converted = convertCurrencyAmount(sum, sourceCur, targetCur);
          sumValue = targetCur === "USD" ? Math.round(converted * 100) / 100 : Math.round(converted);
        } else if ((amtCol as any).sourceAmountColId) {
          // 열 단위 연동 설정
          const targetColToFetch = (amtCol as any).sourceAmountColId;
          let sum = 0;
          targetReqs.forEach((r) => {
            sum += getRequirementColumnValue(r, targetColToFetch, targetCols);
          });

          const targetCur: "KRW" | "USD" = (amtCol as any).currencyUnit || "KRW";
          const sourceCur = detectSubTabCurrency(field.id, targetColToFetch);
          const converted = convertCurrencyAmount(sum, sourceCur, targetCur);
          sumValue = targetCur === "USD" ? Math.round(converted * 100) / 100 : Math.round(converted);
        } else {
          // 규칙 기반 일괄 자동 매핑 (Auto Mapping)
          const matched = findSubTabColumnForIndex(targetCols, targetReqs, colIndex);
          if (matched) {
            let sum = 0;
            targetReqs.forEach((r) => {
              sum += getRequirementColumnValue(r, matched.colId, targetCols);
            });

            const targetCur: "KRW" | "USD" = (amtCol as any).currencyUnit || "KRW";
            const sourceCur = detectSubTabCurrency(field.id, matched.colId);
            const converted = convertCurrencyAmount(sum, sourceCur, targetCur);
            sumValue = targetCur === "USD" ? Math.round(converted * 100) / 100 : Math.round(converted);
          } else {
            sumValue = 0;
          }
        }

        // 세부탭 자체가 비어 있는 경우(targetReqs.length === 0)에 한해 기존 저장값 보존
        if (sumValue === 0 && targetReqs.length === 0 && custom) {
          const fallbackVal = parseNum(
            custom[amtCol.id] ??
            custom[amtCol.label] ??
            custom[`amount_${colIndex}`] ??
            (colIndex === 1 ? (custom.quote_amount ?? custom["견적금액"] ?? custom.amount ?? (existingRow as any)?.amount_1) : undefined) ??
            (existingRow as any)?.[amtCol.id]
          );
          if (fallbackVal > 0) {
            sumValue = fallbackVal;
          }
        }

        rowAmounts[amtCol.id] = sumValue;
        columnTotals[amtCol.id] = (columnTotals[amtCol.id] || 0) + sumValue;
      });

      // (2) SWBS (100 ~ 700) 연동
      const swbsIndex = extractQuoteColumnIndex(swbsBaseColumnId, swbsBaseColumnId);
      const swbsOverride = custom.source_overrides?.[swbsBaseColumnId];
      const rowSwbs: Record<string, number> = {
        swbs_100: 0,
        swbs_200: 0,
        swbs_300: 0,
        swbs_400: 0,
        swbs_500: 0,
        swbs_600: 0,
        swbs_700: 0,
      };

      if (swbsOverride && swbsOverride.sourceAmountColId) {
        const ovTab = bulkStore.subTabs[swbsOverride.sourceTabId || field.id];
        const ovReqs = ovTab?.requirements || [];
        const ovCols = ovTab?.columns && ovTab.columns.length > 0 ? ovTab.columns : BULK_FIELD_COLUMNS;
        ovReqs.forEach((r) => {
          const amt = getRequirementColumnValue(r, swbsOverride.sourceAmountColId, ovCols);
          const code = String(r.customColumns?.swbs_code || r.customColumns?.swbs || r.customColumns?.["swbs code"] || "");
          if (code.startsWith("1")) rowSwbs.swbs_100 += amt;
          else if (code.startsWith("2")) rowSwbs.swbs_200 += amt;
          else if (code.startsWith("3")) rowSwbs.swbs_300 += amt;
          else if (code.startsWith("4")) rowSwbs.swbs_400 += amt;
          else if (code.startsWith("5")) rowSwbs.swbs_500 += amt;
          else if (code.startsWith("6")) rowSwbs.swbs_600 += amt;
          else if (code.startsWith("7")) rowSwbs.swbs_700 += amt;
        });
      } else {
        const baseColDef = comparisonAmountCols.find((c) => c.id === swbsBaseColumnId);
        const fieldSetting = (baseColDef as any)?.fieldSourceCols?.[field.id];
        const colToUseForSwbs = typeof fieldSetting === "object" ? fieldSetting.colId : (fieldSetting || (baseColDef as any)?.sourceAmountColId);
        const tabIdToUse = typeof fieldSetting === "object" && fieldSetting.tabId ? fieldSetting.tabId : field.id;
        const tabToUse = bulkStore.subTabs[tabIdToUse] || targetSubTab;
        const reqsToUse = tabToUse?.requirements || [];
        const colsToUse = tabToUse?.columns && tabToUse.columns.length > 0 ? tabToUse.columns : BULK_FIELD_COLUMNS;

        if (colToUseForSwbs) {
          reqsToUse.forEach((r) => {
            const amt = getRequirementColumnValue(r, colToUseForSwbs, colsToUse);
            const code = String(r.customColumns?.swbs_code || r.customColumns?.swbs || r.customColumns?.["swbs code"] || "");
            if (code.startsWith("1")) rowSwbs.swbs_100 += amt;
            else if (code.startsWith("2")) rowSwbs.swbs_200 += amt;
            else if (code.startsWith("3")) rowSwbs.swbs_300 += amt;
            else if (code.startsWith("4")) rowSwbs.swbs_400 += amt;
            else if (code.startsWith("5")) rowSwbs.swbs_500 += amt;
            else if (code.startsWith("6")) rowSwbs.swbs_600 += amt;
            else if (code.startsWith("7")) rowSwbs.swbs_700 += amt;
          });
        } else {
          const swbsMatched = findSubTabColumnForIndex(targetCols, targetReqs, swbsIndex);
          if (swbsMatched) {
            targetReqs.forEach((r) => {
              const amt = getRequirementColumnValue(r, swbsMatched.colId, targetCols);
              const code = String(r.customColumns?.swbs_code || r.customColumns?.swbs || r.customColumns?.["swbs code"] || "");
              if (code.startsWith("1")) rowSwbs.swbs_100 += amt;
              else if (code.startsWith("2")) rowSwbs.swbs_200 += amt;
              else if (code.startsWith("3")) rowSwbs.swbs_300 += amt;
              else if (code.startsWith("4")) rowSwbs.swbs_400 += amt;
              else if (code.startsWith("5")) rowSwbs.swbs_500 += amt;
              else if (code.startsWith("6")) rowSwbs.swbs_600 += amt;
              else if (code.startsWith("7")) rowSwbs.swbs_700 += amt;
            });
          }
        }
      }

      rawRowData.push({
        field,
        rowIdStr,
        oldRowIdStr,
        existingRow,
        quoteItemCount,
        custom,
        amounts: rowAmounts,
        swbs: rowSwbs,
      });
    });

    // Step 4-2: 비율(ratio_N) 및 견적금액 차이(amount_diff) 계산 후 최종 Requirements 행 생성
    const computedReqs = rawRowData.map((data) => {
      const rowCustom: Record<string, any> = {
        ...data.custom,
        field: data.field.name,
        remarks: `${data.quoteItemCount}개`,
      };

      comparisonAmountCols.forEach((amtCol) => {
        const colIndex = extractQuoteColumnIndex(amtCol.id, amtCol.label);
        const amtVal = data.amounts[amtCol.id] || 0;
        rowCustom[amtCol.id] = amtVal !== 0 ? String(amtVal) : "0";
        rowCustom[`amount_${colIndex}`] = rowCustom[amtCol.id];

        const ratioColId = `ratio_${colIndex}`;
        const colTotal = columnTotals[amtCol.id] || 0;
        const ratioVal = colTotal > 0 && amtVal > 0 ? `${((amtVal / colTotal) * 100).toFixed(1)}%` : "0.0%";
        rowCustom[ratioColId] = ratioVal;
      });

      const baseAmt = data.amounts[diffBaseColId] || 0;
      const compAmt = data.amounts[diffCompareColId] || 0;
      const diffVal = diffDirection === "A_MINUS_B" ? (baseAmt - compAmt) : (compAmt - baseAmt);
      rowCustom.amount_diff = diffVal;

      const originAmt = diffDirection === "A_MINUS_B" ? compAmt : baseAmt;
      const targetAmt = diffDirection === "A_MINUS_B" ? baseAmt : compAmt;
      if (originAmt > 0) {
        const rate = ((targetAmt - originAmt) / originAmt) * 100;
        const absRate = Math.abs(rate).toFixed(1);
        if (rate > 0) {
          rowCustom.ratio_diff = `▲${absRate}%`;
        } else if (rate < 0) {
          rowCustom.ratio_diff = `▼${absRate}%`;
        } else {
          rowCustom.ratio_diff = "0.0%";
        }
      } else if (targetAmt > 0) {
        rowCustom.ratio_diff = "▲100.0%";
      } else {
        rowCustom.ratio_diff = "-";
      }

      rowCustom.swbs_100 = String(Math.round(data.swbs.swbs_100));
      rowCustom.swbs_200 = String(Math.round(data.swbs.swbs_200));
      rowCustom.swbs_300 = String(Math.round(data.swbs.swbs_300));
      rowCustom.swbs_400 = String(Math.round(data.swbs.swbs_400));
      rowCustom.swbs_500 = String(Math.round(data.swbs.swbs_500));
      rowCustom.swbs_600 = String(Math.round(data.swbs.swbs_600));
      rowCustom.swbs_700 = String(Math.round(data.swbs.swbs_700));

      return {
        id: data.rowIdStr,
        title: data.field.name,
        priority: data.existingRow?.priority || "MEDIUM",
        assignees: data.existingRow?.assignees || [],
        dueDate: data.existingRow?.dueDate || "",
        status: data.existingRow?.status || "TODO",
        customColumns: rowCustom,
      };
    });

    return {
      requirements: computedReqs,
      columns: cols,
    };
  }, [bulkStore.subTabs, swbsBaseColumnId, convertCurrencyAmount, detectSubTabCurrency, bulkStore.metrics?.usdKrw, quoteExchangeRates, getRequirementColumnValue, findSubTabColumnForIndex, INTERNAL_META_KEYS]);

  // 세부탭(선장 등)에서 금액이나 함수/수식이 변경되었을 때 '분석' 요약 시트 및 상단 CEDashboard의 데이터를 즉시 동기화
  useEffect(() => {
    const storedAnalysisReqs = tabData?.subTabs?.analysis?.requirements || [];
    const storedAnalysisCols = tabData?.subTabs?.analysis?.columns || [];
    const topReqs = tabData?.requirements || [];
    const topCols = tabData?.columns || [];
    const computedReqs = computedAnalysisData.requirements || [];
    const computedCols = computedAnalysisData.columns || [];
    if (computedReqs.length === 0) return;

    const amtColIds = computedCols
      .filter((c) => c.id.startsWith("amount_") || c.id.startsWith("swbs_") || c.id === "remarks")
      .map((c) => c.id);

    const buildSig = (list: Requirement[]) =>
      list
        .map((r) => `${r.id}:${amtColIds.map((cid) => r.customColumns?.[cid] ?? "").join(",")}`)
        .join("|");

    const buildColSig = (cols: Column[]) =>
      cols.map((c) => `${c.id}:${c.label || ""}:${(c as any).currencyUnit || ""}`).join("|");

    const computedSig = buildSig(computedReqs);
    const storedSig = buildSig(storedAnalysisReqs);
    const topSig = buildSig(topReqs);

    const computedColSig = buildColSig(computedCols);
    const storedColSig = buildColSig(storedAnalysisCols);
    const topColSig = buildColSig(topCols);

    if (
      computedSig !== storedSig ||
      computedSig !== topSig ||
      computedColSig !== storedColSig ||
      computedColSig !== topColSig
    ) {
      onUpdateTabData(tabId, (prev) => {
        const currentStore = prev.subTabs || {};
        const analysisSub = currentStore.analysis || { columns: computedCols, requirements: [] };
        return {
          ...prev,
          subTabs: {
            ...currentStore,
            analysis: {
              ...analysisSub,
              columns: computedCols,
              requirements: computedReqs,
            },
          },
          columns: computedCols,
          requirements: computedReqs,
        };
      });
    }
  }, [
    computedAnalysisData,
    tabData?.subTabs?.analysis?.requirements,
    tabData?.subTabs?.analysis?.columns,
    tabData?.requirements,
    tabData?.columns,
    onUpdateTabData,
    tabId,
  ]);

  // Active subtab requirements & columns with guaranteed fallback and customColumns auto-restoration
  const currentSubTabData = useMemo(() => {
    if (isSummaryTab) {
      return computedAnalysisData;
    }

    const raw = bulkStore.subTabs[activeSubTabId];
    const reqs = raw?.requirements || [];
    let cols = raw?.columns && raw.columns.length > 0 ? [...raw.columns] : [...BULK_FIELD_COLUMNS];

    // 세부탭(14개 분야)인 경우 1번 견적금액 열 라벨을 "견적금액(1)"로 정규화
    cols = cols.map((c) => {
      if (c.id === "quote_amount" && (!c.label || c.label === "견적금액")) {
        return { ...c, label: "견적금액(1)" };
      }
      return c;
    });

    cols = cols.filter(
      (c: any) =>
        !INTERNAL_META_KEYS.has(c.id) &&
        !c.id.startsWith("_") &&
        c.id !== "spec_ratio_proj_id" &&
        c.id !== "spec_ratio_col_id" &&
        c.id !== "sepc_ratio_col_id" &&
        !c.id.startsWith("spec_ratio_proj_") &&
        !c.id.startsWith("spec_ratio_col_") &&
        !c.id.startsWith("ratio_") &&
        c.id !== "ratio_1" &&
        c.id !== "ratio_2"
    );

    const existingColIds = new Set(cols.map((c: any) => c.id));
    const missingKeys = new Set<string>();

    // Ensure standard BULK_FIELD_COLUMNS (especially swbs_code, quote_price, etc.) are restored with their canonical label if present in requirements
    BULK_FIELD_COLUMNS.forEach((stdCol) => {
      if (existingColIds.has(stdCol.id)) return;
      const hasDataInReqs = reqs.some(
        (r: any) =>
          r?.customColumns?.[stdCol.id] !== undefined &&
          String(r.customColumns[stdCol.id]).trim() !== ""
      );
      if (hasDataInReqs || stdCol.id === "swbs_code" || stdCol.id === "quote_price") {
        cols.push({ ...stdCol });
        existingColIds.add(stdCol.id);
      }
    });

    reqs.forEach((r: any) => {
      if (r && r.customColumns && typeof r.customColumns === "object") {
        Object.keys(r.customColumns).forEach((k) => {
          if (INTERNAL_META_KEYS.has(k) || k.startsWith("_")) return;
          if (typeof r.customColumns[k] === "object" && r.customColumns[k] !== null) return;
          if (
            k.startsWith("amount_") ||
            /^swbs_[1-7]00$/i.test(k) ||
            k.startsWith("ratio_") ||
            k.startsWith("spec_ratio_proj_") ||
            k.startsWith("spec_ratio_col_") ||
            k === "spec_ratio_proj_id" ||
            k === "spec_ratio_col_id" ||
            k === "sepc_ratio_col_id" ||
            k === "field" ||
            k === "ratio" ||
            k === "remarks" ||
            k === "quote_amount" ||
            k === "converted_amount" ||
            k === "base_price" ||
            k === "quote_price" ||
            k === "quantity" ||
            k === "material_qty" ||
            k.includes("견적금액")
          ) {
            return;
          }
          if (!existingColIds.has(k) && !missingKeys.has(k)) {
            missingKeys.add(k);
          }
        });
      }
    });

    if (missingKeys.size > 0) {
      missingKeys.forEach((k) => {
        const stdDef = BULK_FIELD_COLUMNS.find((sc) => sc.id === k);
        cols.push(
          stdDef
            ? { ...stdDef }
            : {
                id: k,
                label: k === "swbs_code" ? "SWBS CODE" : k,
                isCustom: true,
                width: 130,
                type: "text",
              }
        );
        existingColIds.add(k);
      });
    }

    // 세부탭(선체~함수품) 내부에서도 각 견적금액 열이 [분석] 요약 탭의 어느 열로 집계 연동되는지 배지/라벨 부여
    const analysisAmountCols = (computedAnalysisData.columns || []).filter(
      (c) =>
        (c.id.startsWith("amount_") || c.label?.includes("견적금액")) &&
        c.id !== "amount_diff" &&
        !c.id.includes("diff") &&
        !c.id.startsWith("ratio_") &&
        !c.id.startsWith("swbs_")
    );

    const linkedMapForThisSubTab = new Map<string, string>();
    analysisAmountCols.forEach((aCol) => {
      const aIdx = extractQuoteColumnIndex(aCol.id, aCol.label);
      const fSetting = (aCol as any)?.fieldSourceCols?.[activeSubTabId];
      const explicitColId = typeof fSetting === "object" ? fSetting?.colId : fSetting;
      const matched = findSubTabColumnForIndex(cols, reqs, aIdx);
      const subColId = explicitColId || (aCol as any)?.sourceAmountColId || matched?.colId || (aIdx >= 2 ? `amount_${aIdx}` : "quote_amount");
      if (subColId) {
        linkedMapForThisSubTab.set(subColId, aCol.label || `견적금액(${aIdx})`);
      }
    });

    cols = cols.map((c) => {
      const linkedAnalysisLabel = linkedMapForThisSubTab.get(c.id);
      if (linkedAnalysisLabel) {
        return {
          ...c,
          sourceAmountColLabel: `🔗 분석탭 [${linkedAnalysisLabel}] 집계연동`,
        } as any;
      }
      return c;
    });

    return {
      requirements: reqs,
      columns: cols,
    };
  }, [bulkStore.subTabs, activeSubTabId, isSummaryTab, computedAnalysisData, INTERNAL_META_KEYS, findSubTabColumnForIndex]);

  // Helper to build initial field-by-field selections for a target column
  const createInitialFieldSelections = useCallback((targetColId: string) => {
    const currentCols = computedAnalysisData.columns || [];
    const targetColDef = currentCols.find((c) => c.id === targetColId);
    const targetColLabel = targetColDef?.label || targetColId;
    const colIdx = extractQuoteColumnIndex(targetColId, targetColLabel);
    const fieldSourceCols = (targetColDef as any)?.fieldSourceCols || {};
    const reqs = computedAnalysisData.requirements || [];

    const selections: Record<string, { tabId: string; colId: string; colLabel: string }> = {};

    BULK_FIELDS.forEach((f, idx) => {
      const rowIdStr = `REQ-${String(idx + 1).padStart(3, "0")}`;
      const oldRowIdStr = `REQ-SUMMARY-${String(idx + 1).padStart(3, "0")}`;
      const row = reqs.find(
        (r: any) =>
          r.id === rowIdStr ||
          r.id === oldRowIdStr ||
          r.customColumns?.field === f.name ||
          r.title === f.name
      ) || reqs[idx];

      const rowOverride = row?.customColumns?.source_overrides?.[targetColId] || row?.customColumns?.source_overrides?.[`amount_${colIdx}`];
      const rawFieldCol = fieldSourceCols[f.id];
      const targetTabId = (typeof rawFieldCol === "object" && rawFieldCol.tabId) || rowOverride?.sourceTabId || f.id;
      const targetSubTab = bulkStore.subTabs[targetTabId];
      const matched = findSubTabColumnForIndex(targetSubTab?.columns || [], targetSubTab?.requirements || [], colIdx);

      const chosenColId =
        (typeof rawFieldCol === "object" ? rawFieldCol.colId : rawFieldCol) ||
        rowOverride?.sourceAmountColId ||
        matched?.colId ||
        (colIdx >= 2 ? `amount_${colIdx}` : "quote_amount");

      const availCols = getSubTabAvailableColumns(targetTabId);
      const colObj = availCols.find((c) => c.id === chosenColId) || (matched ? { rawLabel: matched.colLabel } : undefined);

      selections[f.id] = {
        tabId: targetTabId,
        colId: chosenColId,
        colLabel: colObj?.rawLabel || matched?.colLabel || chosenColId,
      };
    });

    return selections;
  }, [bulkStore.subTabs, currentSubTabData.columns, currentSubTabData.requirements, getSubTabAvailableColumns, findSubTabColumnForIndex]);

  // 2. Change active subtab (로컬 상태만 변경하여 타 사용자와 간섭 방지)
  const handleSelectSubTab = (subTabId: string) => {
    setLocalActiveSubTab(subTabId);
    try {
      localStorage.setItem(`bulk_active_subtab_${tabId}`, subTabId);
    } catch (e) {}
  };

  // 3. Set requirements for active subtab
  const handleSetSubTabRequirements = useCallback(
    (action: React.SetStateAction<Requirement[]>) => {
      onUpdateTabData(tabId, (prev) => {
        const currentStore = prev.subTabs || {};
        const oldReqs = (currentStore[activeSubTabId]?.requirements && currentStore[activeSubTabId].requirements.length > 0)
          ? currentStore[activeSubTabId].requirements
          : (currentSubTabData.requirements || []);
        const newReqs = typeof action === "function" ? (action as any)(oldReqs) : action;

        // 분석 탭 및 세부 탭에서 행 데이터 변경 시 전체 금액 대비 비율(ratio, ratio_1, ratio_2...) 자동 계산 및 동기화
        let finalReqs = newReqs;
        if (Array.isArray(newReqs)) {
          const amtCols = (currentSubTabData.columns || []).filter(
            (c) => c.id.startsWith("amount_") || c.id === "amount" || c.id === "quote_amount"
          );

          const colTotals: Record<string, number> = {};
          amtCols.forEach((c) => {
            let colSum = 0;
            newReqs.forEach((r) => {
              colSum += parseNum(r.customColumns?.[c.id]);
            });
            colTotals[c.id] = colSum;
          });

          finalReqs = newReqs.map((r) => {
            const nextCustoms = { ...(r.customColumns || {}) };
            amtCols.forEach((c) => {
              const val = parseNum(r.customColumns?.[c.id]);
              const tot = colTotals[c.id] || 0;
              const ratioVal = tot > 0 ? ((val / tot) * 100).toFixed(1) : "0.0";

              const ratioKey =
                c.id === "amount_1" || c.id === "amount" || c.id === "quote_amount"
                  ? "ratio_1"
                  : c.id.replace("amount_", "ratio_");

              nextCustoms[ratioKey] = ratioVal;
              if (c.id === "amount_1" || c.id === "amount" || c.id === "quote_amount") {
                nextCustoms["ratio"] = ratioVal;
              }
            });

            return {
              ...r,
              customColumns: nextCustoms,
            };
          });
        }

        const nextSubTabs = {
          ...currentStore,
          [activeSubTabId]: {
            ...(currentStore[activeSubTabId] || { columns: [] }),
            requirements: finalReqs,
          },
        };

        // If the edited subtab is 'analysis', also update top-level requirements for CEDashboard!
        let nextTopLevelReqs = prev.requirements;
        if (activeSubTabId === "analysis") {
          nextTopLevelReqs = finalReqs;
        }

        return {
          ...prev,
          subTabs: nextSubTabs,
          requirements: nextTopLevelReqs,
        };
      });
    },
    [tabId, activeSubTabId, onUpdateTabData]
  );

  // 4. Set columns for active subtab
  const handleSetSubTabColumns = useCallback(
    (action: React.SetStateAction<Column[]>) => {
      onUpdateTabData(tabId, (prev) => {
        const currentStore = prev.subTabs || {};
        const fallbackCols = isSummaryTab ? currentSubTabData.columns : BULK_FIELD_COLUMNS;
        const oldCols = (currentStore[activeSubTabId]?.columns && currentStore[activeSubTabId].columns.length > 0)
          ? currentStore[activeSubTabId].columns
          : fallbackCols;
        const baseForAction = isSummaryTab ? currentSubTabData.columns : oldCols;
        const rawNewCols = typeof action === "function" ? (action as any)(baseForAction) : action;
        const newCols = Array.isArray(rawNewCols)
          ? rawNewCols.filter(
              (c: any) =>
                c.id !== "source_overrides" &&
                c.id !== "source_formulas" &&
                !c.id.startsWith("_")
            )
          : rawNewCols;

        const nextSubTabs = {
          ...currentStore,
          [activeSubTabId]: {
            ...(currentStore[activeSubTabId] || { requirements: [] }),
            columns: newCols,
          },
        };

        let nextTopLevelCols = prev.columns;
        if (activeSubTabId === "analysis") {
          nextTopLevelCols = newCols;
        }

        return {
          ...prev,
          subTabs: nextSubTabs,
          columns: nextTopLevelCols,
        };
      });
    },
    [tabId, activeSubTabId, isSummaryTab, currentSubTabData.columns, onUpdateTabData]
  );

  // 5. Update Metrics (Exchange rates, inflation rates, etc.)
  const handleUpdateMetrics = (newMetrics: Partial<BulkMetrics>) => {
    onUpdateTabData(tabId, (prev) => ({
      ...prev,
      metrics: {
        ...(prev.metrics || DEFAULT_BULK_METRICS),
        ...newMetrics,
      },
    }));
    if (newMetrics.usdKrw && newMetrics.usdKrw > 0 && onQuoteExchangeRatesChange) {
      const curRate = Number(
        quoteExchangeRates?.USD_KRW || quoteExchangeRates?.USD || quoteExchangeRates?.KRW || 0
      );
      if (Math.abs(newMetrics.usdKrw - curRate) > 0.001) {
        onQuoteExchangeRatesChange({
          ...(quoteExchangeRates || {}),
          USD_KRW: newMetrics.usdKrw,
          KRW: newMetrics.usdKrw,
          USD: newMetrics.usdKrw,
          ...(newMetrics.usdEur ? { USD_EUR: newMetrics.usdEur, EUR: newMetrics.usdEur } : {}),
          ...(newMetrics.usdJpy ? { USD_JPY: newMetrics.usdJpy, JPY: newMetrics.usdJpy } : {}),
          ...(newMetrics.usdGbp ? { USD_GBP: newMetrics.usdGbp, GBP: newMetrics.usdGbp } : {}),
        });
      }
    }
  };

  // Listen for open-bulk-spec-ratio-modal event from spreadsheet cells or floating bar
  useEffect(() => {
    const handleOpenRatio = (e: any) => {
      const row = e.detail?.row;
      const selectedIds = e.detail?.selectedIds || [];
      const currentReqs = bulkStore.subTabs[activeSubTabId]?.requirements || [];
      if (row) {
        setSpecRatioTargetRows([row]);
        setSpecRatioSelectedIds(selectedIds);
        setIsSpecRatioModalOpen(true);
      } else if (selectedIds.length > 0) {
        const rows = currentReqs.filter((r) => selectedIds.includes(r.id));
        setSpecRatioTargetRows(rows.length > 0 ? rows : (currentReqs[0] ? [currentReqs[0]] : []));
        setSpecRatioSelectedIds(selectedIds);
        setIsSpecRatioModalOpen(true);
      } else if (currentReqs[0]) {
        setSpecRatioTargetRows([currentReqs[0]]);
        setSpecRatioSelectedIds([]);
        setIsSpecRatioModalOpen(true);
      }
    };
    window.addEventListener("open-bulk-spec-ratio-modal", handleOpenRatio);
    return () => window.removeEventListener("open-bulk-spec-ratio-modal", handleOpenRatio);
  }, [bulkStore.subTabs, activeSubTabId]);

  // Handle Spec Ratio Apply
  const handleApplySpecRatio = useCallback(
    (
      result: {
        specRatioName: string;
        specRatioVal: number;
        projId?: string;
        projName?: string;
        specId?: string;
        specLabel?: string;
      },
      targetRowIds: string[]
    ) => {
      handleSetSubTabRequirements((prev) =>
        prev.map((r) => {
          if (targetRowIds.includes(r.id)) {
            const nextCustoms = { ...(r.customColumns || {}) };
            delete nextCustoms.spec_ratio_proj_id;
            delete nextCustoms.spec_ratio_col_id;
            delete nextCustoms.sepc_ratio_col_id;
            nextCustoms.spec_ratio_name = result.specRatioName;
            nextCustoms.spec_ratio_val = Number(result.specRatioVal).toFixed(2);
            return {
              ...r,
              customColumns: nextCustoms,
            };
          }
          return r;
        })
      );
      if (showToast) {
        showToast(
          `적용 제원비 [${result.specRatioName.replace(/\n/g, ' ')} (×${Number(result.specRatioVal).toFixed(2)})] 가 ${targetRowIds.length}개 행에 반영되었습니다.`,
          "success"
        );
      }
    },
    [handleSetSubTabRequirements, showToast]
  );

  // 6. Inflation Rate quick adjust from toolbar
  const handleBulkInflationRateChange = (newRate: number) => {
    handleUpdateMetrics({ inflationRate: newRate });
  };

  // 7. 세부탭 견적금액 연동 및 다중 탭 (+/-) 수식 적용 핸들러 (특정 금액열 오버라이드 지원)
  const handleApplyFormula = (
    rowId: string,
    calculatedData: {
      amount: number;
      converted_amount: number;
      swbsSums: Record<string, number>;
      sourceMode: "single" | "multi";
      sourceTabId?: string;
      sourceAmountColId?: string;
      sourceTerms?: FormulaTerm[];
      remarks?: string;
    },
    targetColId: string = "amount_1"
  ) => {
    onUpdateTabData(tabId, (prev) => {
      const currentStore = {
        ...(bulkStore.subTabs || {}),
        ...(prev.subTabs || {}),
      };
      const analysisData = currentStore.analysis || { columns: BULK_ANALYSIS_COLUMNS, requirements: [] };
      const oldReqs = (analysisData.requirements && analysisData.requirements.length > 0)
        ? analysisData.requirements
        : (currentSubTabData.requirements || []);

      let baseReqs = oldReqs;
      if (!baseReqs || baseReqs.length < BULK_FIELDS.length) {
        baseReqs = BULK_FIELDS.map((field, idx) => {
          const rowIdStr = `REQ-${String(idx + 1).padStart(3, "0")}`;
          const oldRowIdStr = `REQ-SUMMARY-${String(idx + 1).padStart(3, "0")}`;
          const found = oldReqs.find(
            (r: any) =>
              r.id === rowIdStr ||
              r.id === oldRowIdStr ||
              r.customColumns?.field === field.name ||
              r.title === field.name
          );
          return (
            found || {
              id: rowIdStr,
              title: field.name,
              priority: "MEDIUM",
              assignees: [],
              dueDate: "",
              status: "TODO",
              customColumns: {
                field: field.name,
                amount_1: "0",
                amount_2: "-",
                remarks: "0개",
              },
            }
          );
        });
      }

      // 해당 행 업데이트 (오버라이드 저장)
      const updatedReqs = baseReqs.map((r, idx) => {
        const rowIdStr = `REQ-${String(idx + 1).padStart(3, "0")}`;
        const oldRowIdStr = `REQ-SUMMARY-${String(idx + 1).padStart(3, "0")}`;
        const field = BULK_FIELDS[idx];
        const isMatch =
          r.id === rowId ||
          r.id === rowIdStr ||
          r.id === oldRowIdStr ||
          rowIdStr === rowId ||
          oldRowIdStr === rowId ||
          r.title === rowId ||
          r.customColumns?.field === rowId ||
          (field && (field.id === rowId || field.name === rowId));
        if (isMatch) {
          const overrides = { ...(r.customColumns?.source_overrides || {}) };
          overrides[targetColId] = {
            mode: calculatedData.sourceMode,
            sourceTabId: calculatedData.sourceTabId,
            sourceAmountColId: calculatedData.sourceAmountColId,
            sourceTerms: calculatedData.sourceTerms,
            amount: calculatedData.amount,
            remarks: calculatedData.remarks,
          };

          return {
            ...r,
            id: rowIdStr,
            customColumns: {
              ...(r.customColumns || {}),
              [targetColId]: String(calculatedData.amount),
              source_overrides: overrides,
              ...(targetColId === swbsBaseColumnId
                ? {
                    swbs_100: String(calculatedData.swbsSums.swbs_100 || 0),
                    swbs_200: String(calculatedData.swbsSums.swbs_200 || 0),
                    swbs_300: String(calculatedData.swbsSums.swbs_300 || 0),
                    swbs_400: String(calculatedData.swbsSums.swbs_400 || 0),
                    swbs_500: String(calculatedData.swbsSums.swbs_500 || 0),
                    swbs_600: String(calculatedData.swbsSums.swbs_600 || 0),
                    swbs_700: String(calculatedData.swbsSums.swbs_700 || 0),
                  }
                : {}),
              remarks: calculatedData.remarks || r.customColumns?.remarks,
            },
          };
        }
        return r;
      });

      const nextSubTabs = {
        ...currentStore,
        analysis: {
          ...analysisData,
          requirements: updatedReqs,
        },
      };

      return {
        ...prev,
        subTabs: nextSubTabs,
        requirements: updatedReqs,
      };
    });

    if (showToast) {
      showToast("금액 열 수식 및 SWBS 연동이 실시간 반영되었습니다.", "success");
    }
  };

  // 수동 수식 오버라이드 삭제 (자동 규칙 매핑으로 복원)
  const handleResetFormulaOverride = (rowId: string, targetColId: string = "amount_1") => {
    onUpdateTabData(tabId, (prev) => {
      const currentStore = {
        ...(bulkStore.subTabs || {}),
        ...(prev.subTabs || {}),
      };
      const analysisData = currentStore.analysis || { columns: BULK_ANALYSIS_COLUMNS, requirements: [] };
      const reqs = (analysisData.requirements || []).map((r, idx) => {
        const rowIdStr = `REQ-${String(idx + 1).padStart(3, "0")}`;
        const oldRowIdStr = `REQ-SUMMARY-${String(idx + 1).padStart(3, "0")}`;
        const field = BULK_FIELDS[idx];
        const isMatch =
          r.id === rowId ||
          r.id === rowIdStr ||
          r.id === oldRowIdStr ||
          rowIdStr === rowId ||
          oldRowIdStr === rowId ||
          r.title === rowId ||
          r.customColumns?.field === rowId ||
          (field && (field.id === rowId || field.name === rowId));
        if (isMatch) {
          const overrides = { ...(r.customColumns?.source_overrides || {}) };
          delete overrides[targetColId];
          return {
            ...r,
            id: rowIdStr,
            customColumns: {
              ...(r.customColumns || {}),
              source_overrides: overrides,
            },
          };
        }
        return r;
      });

      return {
        ...prev,
        subTabs: {
          ...currentStore,
          analysis: {
            ...analysisData,
            requirements: reqs,
          },
        },
        requirements: reqs,
      };
    });

    if (showToast) {
      showToast("수동 수식이 초기화되어 자동 매핑 규칙으로 복원되었습니다.", "info");
    }
  };

  // 7-1. 전체 14개 분야별 개별 열 연동 설정 적용 (각 분야별 세부탭 및 항목을 독립적으로 집계 및 저장)
  const handleApplyFieldSelections = useCallback((
    targetColId: string,
    fieldSelections: Record<string, { tabId: string; colId: string; colLabel?: string }>,
    targetCurrency: "KRW" | "USD" = "KRW"
  ) => {
    const colIdx = extractQuoteColumnIndex(targetColId, cellContextMenu?.colLabel || targetColId);

    onUpdateTabData(tabId, (prev) => {
      const currentStore = {
        ...(bulkStore.subTabs || {}),
        ...(prev.subTabs || {}),
      };
      const analysisData = currentStore.analysis || { columns: BULK_ANALYSIS_COLUMNS, requirements: [] };
      const baseCols = analysisData.columns && analysisData.columns.length > 0 ? analysisData.columns : currentSubTabData.columns;

      const fieldSourceCols: Record<string, { tabId: string; colId: string }> = {};
      Object.entries(fieldSelections).forEach(([fid, sel]) => {
        fieldSourceCols[fid] = { tabId: sel.tabId || fid, colId: sel.colId };
      });

      const cols = baseCols.map((col) => {
        if (col.id === targetColId || col.label === targetColId || (targetColId.startsWith("amount_") && col.id === targetColId)) {
          return {
            ...col,
            fieldSourceCols,
            sourceAmountColId: fieldSelections["hull"]?.colId || (colIdx >= 2 ? `amount_${colIdx}` : "quote_amount"),
            currencyUnit: targetCurrency,
            isFormula: true,
            isLinked: true,
          };
        }
        return col;
      });

      const baseReqs = (analysisData.requirements && analysisData.requirements.length > 0)
        ? analysisData.requirements
        : (currentSubTabData.requirements || []);

      const reqs = baseReqs.map((r, idx) => {
        const field = BULK_FIELDS.find(
          (f) =>
            f.name === r.customColumns?.field ||
            f.name === r.title ||
            f.id === r.customColumns?.field_id ||
            r.id === `REQ-${String(BULK_FIELDS.indexOf(f) + 1).padStart(3, "0")}` ||
            r.id === `REQ-SUMMARY-${String(BULK_FIELDS.indexOf(f) + 1).padStart(3, "0")}`
        ) || BULK_FIELDS[idx];
        if (!field) return r;
        const sel = fieldSelections[field.id];
        if (!sel) return r;

        // Calculate sum for this field with its chosen column and subtab
        const fTab = currentStore[sel.tabId] || bulkStore.subTabs[sel.tabId];
        const fReqs = fTab?.requirements || [];
        const fCols = fTab?.columns || [];
        let fSum = 0;
        let fCount = 0;
        fReqs.forEach((item: any) => {
          const v = getRequirementColumnValue(item, sel.colId, fCols);
          fSum += v;
          if (v > 0) fCount++;
        });

        // LAW DATA 화폐단위 자동 인식 및 목표 통화로의 실시간 환율 변환
        const sourceCur = detectSubTabCurrency(sel.tabId, sel.colId);
        const converted = convertCurrencyAmount(fSum, sourceCur, targetCurrency);
        const finalAmt = targetCurrency === "USD" ? Math.round(converted * 100) / 100 : Math.round(converted);

        const nextOverrides = { ...(r.customColumns?.source_overrides || {}) };
        const overrideItem = {
          mode: "single",
          sourceTabId: sel.tabId,
          sourceAmountColId: sel.colId,
          amount: finalAmt,
          sourceCurrency: sourceCur,
          targetCurrency: targetCurrency,
          remarks: `${BULK_FIELDS.find((x) => x.id === sel.tabId)?.name || sel.tabId} [${sel.colLabel || sel.colId}] 연동 (${fCount}개${sourceCur !== targetCurrency ? `, ${sourceCur}→${targetCurrency}` : ""})`,
        };
        nextOverrides[targetColId] = overrideItem;
        if (colIdx >= 1) {
          nextOverrides[`amount_${colIdx}`] = overrideItem;
        }

        return {
          ...r,
          customColumns: {
            ...(r.customColumns || {}),
            [targetColId]: String(finalAmt),
            [`amount_${colIdx}`]: String(finalAmt),
            source_overrides: nextOverrides,
          },
        };
      });

      return {
        ...prev,
        subTabs: {
          ...currentStore,
          analysis: {
            ...analysisData,
            columns: cols,
            requirements: reqs,
          },
        },
        columns: cols,
        requirements: reqs,
      };
    });

    if (showToast) {
      showToast(`[${cellContextMenu?.colLabel || targetColId}] 열에 14개 분야별 개별 연동 및 화폐단위(${targetCurrency}) 변환이 성공적으로 반영되었습니다.`, "success");
    }
  }, [tabId, bulkStore.subTabs, currentSubTabData.columns, currentSubTabData.requirements, onUpdateTabData, showToast, cellContextMenu?.colLabel, detectSubTabCurrency, convertCurrencyAmount]);

  // 7-2. 전체 14개 분야별 일괄 열 연동 설정 적용 (각 분야별 세부탭에서 해당 열을 각각 독립적으로 집계)
  const handleApplyColumnLinkage = (
    targetColId: string,
    sourceColId: string,
    sourceColLabel?: string
  ) => {
    onUpdateTabData(tabId, (prev) => {
      const currentStore = {
        ...(bulkStore.subTabs || {}),
        ...(prev.subTabs || {}),
      };
      const analysisData = currentStore.analysis || { columns: BULK_ANALYSIS_COLUMNS, requirements: [] };
      const baseCols = analysisData.columns && analysisData.columns.length > 0 ? analysisData.columns : currentSubTabData.columns;

      const cols = baseCols.map((col) => {
        if (col.id === targetColId) {
          return {
            ...col,
            sourceAmountColId: sourceColId,
            sourceAmountColLabel: sourceColLabel || sourceColId,
            isFormula: true,
            isLinked: true,
          };
        }
        return col;
      });

      // 전체 분야에 대해 일괄 연동 적용 시, 기존에 개별 행 단위로 저장되었던 단일 행 오버라이드를 깔끔하게 정리하여
      // 14개 모든 분야가 각자의 고유 세부탭 데이터로 각각 정확히 집계되도록 함
      const reqs = (analysisData.requirements && analysisData.requirements.length > 0 ? analysisData.requirements : currentSubTabData.requirements).map((r) => {
        if (r.customColumns?.source_overrides?.[targetColId]) {
          const nextOverrides = { ...r.customColumns.source_overrides };
          delete nextOverrides[targetColId];
          return {
            ...r,
            customColumns: {
              ...r.customColumns,
              source_overrides: nextOverrides,
            },
          };
        }
        return r;
      });

      return {
        ...prev,
        subTabs: {
          ...currentStore,
          analysis: {
            ...analysisData,
            columns: cols,
            requirements: reqs,
          },
        },
        columns: cols,
        requirements: reqs,
      };
    });

    if (showToast) {
      showToast(`[${cellContextMenu?.colLabel || targetColId}] 열이 14개 각 분야별 고유 세부탭의 [${sourceColLabel || sourceColId}] 항목과 연동되었습니다.`, "success");
    }
  };

  // 7-3. 열 단위 연동 설정 초기화 (자동 매핑 규칙으로 복원)
  const handleResetColumnLinkage = (targetColId: string) => {
    onUpdateTabData(tabId, (prev) => {
      const currentStore = {
        ...(bulkStore.subTabs || {}),
        ...(prev.subTabs || {}),
      };
      const analysisData = currentStore.analysis || { columns: BULK_ANALYSIS_COLUMNS, requirements: [] };
      const baseCols = analysisData.columns && analysisData.columns.length > 0 ? analysisData.columns : currentSubTabData.columns;

      const cols = baseCols.map((col) => {
        if (col.id === targetColId) {
          const nextCol = { ...col };
          delete (nextCol as any).fieldSourceCols;
          delete (nextCol as any).sourceAmountColId;
          delete (nextCol as any).sourceAmountColLabel;
          return nextCol;
        }
        return col;
      });

      const reqs = (analysisData.requirements && analysisData.requirements.length > 0 ? analysisData.requirements : currentSubTabData.requirements).map((r) => {
        if (r.customColumns?.source_overrides?.[targetColId]) {
          const nextOverrides = { ...r.customColumns.source_overrides };
          delete nextOverrides[targetColId];
          return {
            ...r,
            customColumns: {
              ...r.customColumns,
              source_overrides: nextOverrides,
            },
          };
        }
        return r;
      });

      return {
        ...prev,
        subTabs: {
          ...currentStore,
          analysis: {
            ...analysisData,
            columns: cols,
            requirements: reqs,
          },
        },
        columns: cols,
        requirements: reqs,
      };
    });

    if (showToast) {
      showToast("열 연동 설정이 초기화되어 기본 자동 매핑 규칙으로 복원되었습니다.", "info");
    }
  };

  // 7-4. 열 연동 설정 모달 열기 헬퍼
  const openColumnLinkageModal = useCallback((col: Column, row?: Requirement | null) => {
    if (!isSummaryTab) return;
    let effectiveCol = col;
    if (col?.id?.startsWith("ratio_") && col.id !== "ratio_diff") {
      const idx = col.id.replace("ratio_", "");
      const pairedAmt = currentSubTabData.columns.find((c) => c.id === `amount_${idx}`);
      if (pairedAmt) effectiveCol = pairedAmt;
    } else if (col?.id === "amount_diff" || col?.id === "ratio_diff") {
      const compId = (col as any).compareColId || (col as any).diffCompareColId || "amount_2";
      const pairedComp = currentSubTabData.columns.find((c) => c.id === compId);
      if (pairedComp) effectiveCol = pairedComp;
    }
    const targetColId = effectiveCol?.id || (swbsBaseColumnId || "amount_1");
    const targetColLabel = effectiveCol?.label || targetColId;
    const colIdx = extractQuoteColumnIndex(targetColId, targetColLabel);
    const selections = createInitialFieldSelections(targetColId);

    const defaultFieldId = row
      ? BULK_FIELDS.find((f) => f.name === row.customColumns?.field || f.name === row.title)?.id || "hull"
      : "hull";
    const initialTabId = selections[defaultFieldId]?.tabId || defaultFieldId;
    const initialColId = selections[defaultFieldId]?.colId || (colIdx >= 2 ? `amount_${colIdx}` : "quote_amount");

    const initialCurrency: "KRW" | "USD" = (effectiveCol?.currencyUnit === "USD" || effectiveCol?.type === "currency_usd" || (effectiveCol as any)?.currencySymbol === "$") ? "USD" : "KRW";

    setCellContextMenu({
      x: typeof window !== "undefined" ? Math.max(20, window.innerWidth / 2 - 420) : 250,
      y: 40,
      row: row || currentSubTabData.requirements?.[0] || null,
      fieldId: defaultFieldId,
      colId: targetColId,
      colLabel: targetColLabel,
      selectedTabId: initialTabId,
      selectedColId: initialColId,
      scopeMode: "all_fields",
      targetCurrency: initialCurrency,
      fieldSelections: selections,
    });
  }, [isSummaryTab, swbsBaseColumnId, createInitialFieldSelections, currentSubTabData.requirements, currentSubTabData.columns]);

  // 신규 차수 세트(견적금액(N), 비율(N)) 추가 및 14개 세부탭 일괄 자동 생성 + 차이/증감율 자동 연결
  const handleConfirmAddColumnSet = (config: {
    nextIdx: number;
    colLabel: string;
    ratioColLabel: string;
    createInSubTabs: boolean;
    copyPreviousValues: boolean;
    prevColIdx: number;
    setAsDiffCompare: boolean;
    diffBaseColId: string;
    diffDirection: "B_MINUS_A" | "A_MINUS_B";
    initMode?: "copy" | "formula" | "empty";
    batchFormula?: string;
  }) => {
    const {
      nextIdx,
      colLabel,
      ratioColLabel,
      createInSubTabs,
      copyPreviousValues,
      prevColIdx,
      setAsDiffCompare,
      diffBaseColId,
      diffDirection,
      initMode,
      batchFormula,
    } = config;

    const newColId = `amount_${nextIdx}`;
    const newRatioColId = `ratio_${nextIdx}`;
    const isFormulaInit = initMode === "formula" && Boolean(batchFormula && batchFormula.trim());
    const cleanBatchFormula = batchFormula ? batchFormula.trim().replace(/^=/, "") : "";

    onUpdateTabData(tabId, (prev) => {
      const currentStore = {
        ...(bulkStore.subTabs || {}),
        ...(prev.subTabs || {}),
      };

      const nextSubTabs: Record<string, any> = { ...currentStore };
      const initialFieldSourceCols: Record<string, { tabId: string; colId: string }> = {};

      // 1. 14개 세부탭에 해당 차수 열 확인(이미 존재하는 수식/함수 열이 있으면 우선 연동) 및 초기값/수식 일괄 반영
      BULK_FIELDS.forEach((f) => {
        const subTab = currentStore[f.id] || { columns: BULK_FIELD_COLUMNS, requirements: [] };
        let subCols = [...(subTab.columns || [])];

        // 해당 세부탭에 이미 견적금액(nextIdx) 규칙에 부합하는 컬럼이 있는지 확인
        const existingMatchedCol = subCols.find((c) => {
          if (!c || isExcludedColumnKey(c.label || "") || isExcludedColumnKey(c.id || "")) return false;
          const cleanLabel = normalizeColumnLabel(c.label || "");
          const cleanId = normalizeColumnLabel(c.id || "");
          return (
            cleanLabel.startsWith(`견적금액(${nextIdx})`) ||
            cleanLabel.includes(`견적금액(${nextIdx})`) ||
            cleanLabel.startsWith(`견적금액${nextIdx}`) ||
            cleanId === newColId ||
            cleanId === `quote_amount_${nextIdx}`
          );
        });

        const linkedSubColId = existingMatchedCol ? existingMatchedCol.id : newColId;
        initialFieldSourceCols[f.id] = { tabId: f.id, colId: linkedSubColId };

        if (createInSubTabs) {
          if (!existingMatchedCol) {
            let insertPos = -1;
            subCols.forEach((c, idx) => {
              if (c.id === "quote_amount" || c.id.startsWith("amount_") || c.label?.includes("견적금액")) insertPos = idx;
            });
            const targetPos = insertPos >= 0 ? insertPos + 1 : subCols.length;
            subCols.splice(targetPos, 0, {
              id: newColId,
              label: colLabel,
              width: 140,
              isCustom: true,
              type: isFormulaInit ? "formula" : "number",
              isFormula: isFormulaInit ? true : undefined,
              formula: isFormulaInit ? cleanBatchFormula : undefined,
            } as any);
          } else if (isFormulaInit) {
            subCols = subCols.map((c) =>
              c.id === existingMatchedCol.id
                ? ({
                    ...c,
                    type: "formula",
                    isFormula: true,
                    formula: cleanBatchFormula,
                  } as any)
                : c
            );
          }

          // 기존 컬럼이 이미 함수/수식 열인 경우 값을 덮어쓰지 않고 보존
          const isExistingFormulaCol = (existingMatchedCol && isColumnCalculatedOrFormula(existingMatchedCol)) || isFormulaInit;
          const prevColKey = prevColIdx === 1 ? "quote_amount" : `amount_${prevColIdx}`;
          const subReqs = (subTab.requirements || []).map((r: Requirement) => {
            if (copyPreviousValues && !isExistingFormulaCol && (r.customColumns?.[linkedSubColId] === undefined || r.customColumns?.[linkedSubColId] === "")) {
              const prevVal =
                r.customColumns?.[prevColKey] ??
                r.customColumns?.[`amount_${prevColIdx}`] ??
                r.customColumns?.quote_amount ??
                "";
              return {
                ...r,
                customColumns: {
                  ...(r.customColumns || {}),
                  [linkedSubColId]: prevVal,
                },
              };
            }
            return r;
          });

          nextSubTabs[f.id] = {
            ...subTab,
            columns: subCols,
            requirements: subReqs,
          };
        }
      });

      const newCol: Column = {
        id: newColId,
        label: colLabel,
        isCustom: true,
        width: 140,
        type: "number",
        currencyUnit: "KRW",
        isFormula: true,
        isLinked: true,
        fieldSourceCols: initialFieldSourceCols,
        sourceAmountColId: newColId,
      } as any;

      const newRatioCol: Column = {
        id: newRatioColId,
        label: ratioColLabel,
        isCustom: true,
        width: 70,
        type: "number",
        isFormula: true,
        isLinked: true,
        alignment: "right",
      } as any;

      // 2. 분석 탭 컬럼 및 차이 비교 업데이트
      const analysisData = currentStore.analysis || { columns: BULK_ANALYSIS_COLUMNS, requirements: [] };
      const cols = [...(analysisData.columns && analysisData.columns.length > 0 ? analysisData.columns : currentSubTabData.columns)];

      const existingIdx = cols.findIndex((c) => c.id === newColId);
      if (existingIdx >= 0) {
        cols[existingIdx] = newCol;
        const rIdx = cols.findIndex((c) => c.id === newRatioColId);
        if (rIdx >= 0) cols[rIdx] = newRatioCol;
        else cols.splice(existingIdx + 1, 0, newRatioCol);
      } else {
        let insertIdx = -1;
        cols.forEach((c, idx) => {
          if (c.id.startsWith("amount_") || c.id.startsWith("ratio_")) insertIdx = idx;
        });
        const pos = insertIdx >= 0 ? insertIdx + 1 : 3;
        cols.splice(pos, 0, newCol, newRatioCol);
      }

      // 차이 및 증감율 비교 대상 자동 설정
      if (setAsDiffCompare) {
        const diffIdx = cols.findIndex((c) => c.id === "amount_diff");
        if (diffIdx >= 0) {
          cols[diffIdx] = {
            ...cols[diffIdx],
            baseColId: diffBaseColId,
            compareColId: newColId,
            diffDirection: diffDirection,
          } as any;
        }
        const ratioDiffIdx = cols.findIndex((c) => c.id === "ratio_diff");
        if (ratioDiffIdx >= 0) {
          cols[ratioDiffIdx] = {
            ...cols[ratioDiffIdx],
            diffBaseColId: diffBaseColId,
            compareColId: newColId,
            diffDirection: diffDirection,
          } as any;
        }
      }

      nextSubTabs.analysis = {
        ...analysisData,
        columns: cols,
      };

      return {
        ...prev,
        subTabs: nextSubTabs,
        columns: cols,
      };
    });

    if (showToast) {
      showToast(
        createInSubTabs
          ? `[${colLabel}] 차수 세트가 14개 세부 분야 탭 및 분석탭에 일괄 자동 생성되어 즉시 연동되었습니다.`
          : `[${colLabel}] 및 [${ratioColLabel}] 열이 분석탭에 추가되었습니다.`,
        "success"
      );
    }
  };

  // 실시간 차이/증감율 비교 대상 설정 핸들러 (기준열(A), 비교열(B), 방향 변경)
  const handleUpdateDiffConfig = (
    baseId: string,
    compId: string,
    direction: "B_MINUS_A" | "A_MINUS_B"
  ) => {
    onUpdateTabData(tabId, (prev) => {
      const currentStore = {
        ...(bulkStore.subTabs || {}),
        ...(prev.subTabs || {}),
      };
      const analysisData = currentStore.analysis || { columns: BULK_ANALYSIS_COLUMNS, requirements: [] };
      const cols = (analysisData.columns && analysisData.columns.length > 0 ? analysisData.columns : currentSubTabData.columns).map((c) => {
        if (c.id === "amount_diff") {
          return {
            ...c,
            baseColId: baseId,
            compareColId: compId,
            diffDirection: direction,
          };
        }
        if (c.id === "ratio_diff") {
          return {
            ...c,
            diffBaseColId: baseId,
            diffCompareColId: compId,
            diffDirection: direction,
          };
        }
        return c;
      });

      return {
        ...prev,
        subTabs: {
          ...currentStore,
          analysis: {
            ...analysisData,
            columns: cols,
          },
        },
        columns: cols,
      };
    });

    const baseColDef = currentSubTabData.columns.find((c) => c.id === baseId);
    const compColDef = currentSubTabData.columns.find((c) => c.id === compId);
    const baseName = baseColDef?.label || baseId;
    const compName = compColDef?.label || compId;

    if (showToast) {
      showToast(
        `비교 대상이 [${direction === "A_MINUS_B" ? `${baseName} - ${compName}` : `${compName} - ${baseName}`}] 으로 변경되었습니다.`,
        "info"
      );
    }
  };

  // 비교 금액 열 추가 ('견적금액(3)', '견적금액(4)' ...) - 모달 열기
  const handleAddComparisonAmountCol = () => {
    setIsAddColSetModalOpen(true);
  };

  // 비교 금액 열 삭제 (기본 1, 2번 제외한 커스텀 추가 열 삭제)
  const handleRemoveComparisonAmountCol = (colId: string) => {
    if (colId === "amount_1" || colId === "amount_2") {
      if (showToast) showToast("기본 열(견적금액(1), 견적금액(2))은 삭제할 수 없습니다.", "warning");
      return;
    }

    const ratioColId = `ratio_${colId.replace("amount_", "")}`;

    onUpdateTabData(tabId, (prev) => {
      const currentStore = {
        ...(bulkStore.subTabs || {}),
        ...(prev.subTabs || {}),
      };
      const analysisData = currentStore.analysis || { columns: BULK_ANALYSIS_COLUMNS, requirements: [] };
      const rawCols = analysisData.columns && analysisData.columns.length > 0 ? analysisData.columns : currentSubTabData.columns;
      const cols = rawCols
        .filter((c) => c.id !== colId && c.id !== ratioColId)
        .map((c) => {
          if (c.id === "amount_diff" && (c as any).compareColId === colId) {
            return {
              ...c,
              compareColId: "amount_2",
            };
          }
          if (c.id === "ratio_diff" && (c as any).diffCompareColId === colId) {
            return {
              ...c,
              diffCompareColId: "amount_2",
            };
          }
          return c;
        });

      return {
        ...prev,
        subTabs: {
          ...currentStore,
          analysis: {
            ...analysisData,
            columns: cols,
          },
        },
        columns: cols,
      };
    });

    if (swbsBaseColumnId === colId) {
      setSwbsBaseColumnId("amount_1");
    }
    if (showToast) {
      showToast("비교 금액 및 해당 비율 열이 삭제되었습니다.", "info");
    }
  };

  // 8. Excel Paste with Headers to Subtab
  const handleApplyPastedExcelData = (newColumns: Column[], newRequirements: Requirement[]) => {
    onUpdateTabData(tabId, (prev) => {
      const currentStore = prev.subTabs || {};
      const nextSubTabs = {
        ...currentStore,
        [activeSubTabId]: {
          columns: newColumns,
          requirements: newRequirements,
        },
      };

      let nextTopReqs = prev.requirements;
      let nextTopCols = prev.columns;
      if (activeSubTabId === "analysis") {
        nextTopReqs = newRequirements;
        nextTopCols = newColumns;
      }

      return {
        ...prev,
        subTabs: nextSubTabs,
        requirements: nextTopReqs,
        columns: nextTopCols,
      };
    });

    if (showToast) {
      showToast(
        `[${activeSubTabInfo.name}] 시트가 엑셀 제목열(${newColumns.length - 1}열, ${newRequirements.length}행)로 재구성되었습니다.`,
        "success"
      );
    }
  };

  // 9. Notes update
  const handleUpdateNotes = (newNotes: { common: string; [subTabId: string]: string }) => {
    onUpdateTabData(tabId, (prev) => ({
      ...prev,
      notes: newNotes,
    }));
  };

  // 10. 15개 전 시트(00.분석 + 01.선체 ~ 14.함수품) 정밀 정규화 및 동적 수식/물가상승 사전 계산 빌더
  // (Agent 1~5 교차 검수: 어느 세부탭('기장장비' 등)을 보고 있더라도 00.분석은 반드시 computedAnalysisData 요약본으로 고정!)
  const buildResolvedSubTabsForExport = useCallback(() => {
    const resolvedSubTabs: Record<string, { columns: Column[]; requirements: Requirement[] }> = {};

    // [1] 00.분석 (종합 요약 시트) — 현재 선택된 세부탭과 무관하게 항상 computedAnalysisData 사용
    resolvedSubTabs.analysis = {
      columns: computedAnalysisData.columns || BULK_ANALYSIS_COLUMNS,
      requirements: (computedAnalysisData.requirements || []).map((req) => ({
        ...req,
        customColumns: { ...(req.customColumns || {}) },
      })),
    };

    // [2] 01.선체 ~ 14.함수품 세부탭 — 컬럼 정제 및 동적 계산열(물가상승 현가화, 외화환산, 수식 등) 사전 평가
    BULK_FIELDS.forEach((field) => {
      const raw = bulkStore.subTabs[field.id];
      const rawReqs = raw?.requirements || [];
      let cols =
        raw?.columns && raw.columns.length > 0 ? [...raw.columns] : [...BULK_FIELD_COLUMNS];

      cols = cols.map((c) => {
        if (c.id === "quote_amount" && (!c.label || c.label === "견적금액")) {
          return { ...c, label: "견적금액(1)" };
        }
        return c;
      });

      cols = cols.filter(
        (c: any) =>
          !INTERNAL_META_KEYS.has(c.id) &&
          !c.id.startsWith("_") &&
          c.id !== "spec_ratio_proj_id" &&
          c.id !== "spec_ratio_col_id" &&
          c.id !== "sepc_ratio_col_id" &&
          !c.id.startsWith("spec_ratio_proj_") &&
          !c.id.startsWith("spec_ratio_col_") &&
          !c.id.startsWith("ratio_") &&
          c.id !== "ratio_1" &&
          c.id !== "ratio_2"
      );

      // Ensure standard BULK_FIELD_COLUMNS (including swbs_code and quote_price) are present so 3-Way column mapping never shifts
      const exportColIdSet = new Set(cols.map((c: any) => c.id));
      BULK_FIELD_COLUMNS.forEach((stdCol) => {
        if (exportColIdSet.has(stdCol.id)) return;
        const hasVal = rawReqs.some(
          (r: any) =>
            r?.customColumns?.[stdCol.id] !== undefined &&
            String(r.customColumns[stdCol.id]).trim() !== ""
        );
        if (hasVal || stdCol.id === "swbs_code" || stdCol.id === "quote_price") {
          cols.push({ ...stdCol });
          exportColIdSet.add(stdCol.id);
        }
      });

      const resolvedReqs = rawReqs.map((req) => {
        const nextCustom: Record<string, any> = { ...(req.customColumns || {}) };
        cols.forEach((col) => {
          if (
            col.id === "id" ||
            col.id === "title" ||
            col.id === "priority" ||
            col.id === "status" ||
            col.id === "dueDate" ||
            col.id === "assignees"
          ) {
            return;
          }
          const rawCellVal = nextCustom[col.id];
          // 동적 계산열이거나 값이 비어있는데 수식/연동이 걸려 있는 경우 resolveColumnValue로 평가값 확보
          if (
            col.type === "inflation_pv" ||
            col.type === "inflation_pv_bulk" ||
            col.type === "currency_usd" ||
            col.type === "partial_quote_sum" ||
            col.type === "spec_ratio_val" ||
            col.type === "formula" ||
            col.isFormula ||
            col.formula ||
            rawCellVal === undefined ||
            rawCellVal === null
          ) {
            try {
              const evaluated = resolveColumnValue(
                req,
                col.id,
                cols,
                tabDataMap,
                tabs,
                quoteExchangeRates
              );
              if (
                evaluated !== undefined &&
                evaluated !== null &&
                String(evaluated).trim() !== ""
              ) {
                nextCustom[col.id] = String(evaluated);
              }
            } catch {}
          }
        });

        return {
          ...req,
          customColumns: nextCustom,
        };
      });

      resolvedSubTabs[field.id] = {
        columns: cols,
        requirements: resolvedReqs,
      };
    });

    return resolvedSubTabs;
  }, [
    bulkStore.subTabs,
    computedAnalysisData,
    INTERNAL_META_KEYS,
    tabDataMap,
    tabs,
    quoteExchangeRates,
  ]);

  // 10-1. Multi-Sheet Excel Download (5-Agent Quality Audited)
  const handleExportMultiSheetExcel = useCallback(async () => {
    const resolvedSubTabs = buildResolvedSubTabsForExport();
    const enrichedStore: BulkAnalysisStore = {
      ...bulkStore,
      subTabs: resolvedSubTabs,
    };
    const auditReport = await exportBulkAnalysisToExcel(enrichedStore, "벌크재_분석", dbPath);
    if (showToast && auditReport) {
      showToast(
        `[전문가 품질검수 5-Agent 교차검증 완료] 15개 시트(${auditReport.totalRowsAudited}행) 추출 · 날짜보호 ${auditReport.dateCellsPreserved}건 · 단위/텍스트보호 ${auditReport.unitAndTextCellsPreserved}건 (유실 0건)`,
        "success"
      );
    }
  }, [buildResolvedSubTabsForExport, bulkStore, dbPath, showToast]);

  // 11. 원화(KRW) 및 달러(USD) 병행 합계 계산
  const currentTotalKrw = useMemo(() => {
    const reqs = currentSubTabData.requirements || [];
    return reqs.reduce((acc, r) => {
      const val = isSummaryTab
        ? parseNum(r.customColumns?.[swbsBaseColumnId] || r.customColumns?.amount_1 || r.customColumns?.amount)
        : parseNum(r.customColumns?.quote_amount || r.customColumns?.["견적금액"]);
      return acc + val;
    }, 0);
  }, [currentSubTabData.requirements, isSummaryTab, swbsBaseColumnId]);

  const usdRate = bulkStore.metrics.usdKrw || 1340;
  const currentTotalUsd = Math.round(currentTotalKrw / (usdRate > 0 ? usdRate : 1340));

  // 12. 분석 시트의 모든 유효 비교 금액 열 목록 (amount_1, amount_2, amount_3 ...)
  const currentAmountCols = useMemo(() => {
    return (currentSubTabData.columns || []).filter(
      (c) =>
        (c.id.startsWith("amount_") || c.label?.includes("견적금액")) &&
        c.id !== "amount_diff" &&
        !c.id.includes("diff") &&
        !c.id.startsWith("ratio_") &&
        !c.id.startsWith("swbs_")
    );
  }, [currentSubTabData.columns]);

  const activeDiffCol = (currentSubTabData.columns || []).find((c) => c.id === "amount_diff");
  const activeDiffBaseId = (activeDiffCol as any)?.baseColId || "amount_1";
  const activeDiffCompId = (activeDiffCol as any)?.compareColId || (currentAmountCols[1]?.id || "amount_2");
  const activeDiffDirection: "B_MINUS_A" | "A_MINUS_B" = (activeDiffCol as any)?.diffDirection || "B_MINUS_A";

  const activeBaseColDef = currentAmountCols.find((c) => c.id === activeDiffBaseId) || currentAmountCols[0];
  const activeCompColDef = currentAmountCols.find((c) => c.id === activeDiffCompId) || currentAmountCols[1] || currentAmountCols[0];
  const activeBaseShort = (activeBaseColDef?.label || "견적금액(1)").replace(/견적금액|\s+/g, "").replace(/[()]/g, "") || "1";
  const activeCompShort = (activeCompColDef?.label || "견적금액(2)").replace(/견적금액|\s+/g, "").replace(/[()]/g, "") || "2";

  return (
    <div
      data-ui-v2="bulk-analysis-dashboard"
      className="flex flex-col flex-1 gap-2.5 min-h-0 bg-[var(--surface-canvas)] text-[var(--fg-primary)]"
    >
      {/* 1. Sub-Tabs Navigation (15 tabs) - 스프레드시트 바로 위 배치 및 직관적 전환 */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-brand-surface border border-brand-outline-variant rounded-xl px-2.5 py-1.5 shadow-xs shrink-0">
        <div className={`flex items-center gap-1.5 min-w-0 flex-1 ${isSubTabWrap ? "flex-wrap" : "overflow-x-auto pb-0.5 custom-scrollbar"}`}>
          {BULK_SUB_TABS.map((subTab, sIdx) => {
            const isActive = subTab.id === activeSubTabId;
            const subData = bulkStore.subTabs[subTab.id];
            const itemCount = subData?.requirements?.length || 0;
            const summaryRow = !subTab.isSummary
              ? (computedAnalysisData.requirements || []).find((r) => r.customColumns?.field === subTab.name || r.title === subTab.name)
              : null;
            const fieldCompAmt = summaryRow
              ? parseNum(summaryRow.customColumns?.[activeDiffCompId] ?? summaryRow.customColumns?.amount_2 ?? summaryRow.customColumns?.amount_1)
              : 0;

            return (
              <button
                key={subTab.id}
                type="button"
                onClick={() => handleSelectSubTab(subTab.id)}
                title={
                  subTab.isSummary
                    ? "14개 세부 분야의 견적금액·비율·증감액·SWBS를 종합 분석하는 메인 요약 시트입니다."
                    : `[${subTab.name}] 세부탭 (${itemCount}개 품목)\n• 현재 비교열 합계: ₩${Math.round(fieldCompAmt).toLocaleString()}원\n(클릭하여 ${subTab.name} 세부 시트로 이동)`
                }
                className={`group flex items-center gap-1.5 px-3 py-1.5 rounded-lg type-control font-sans whitespace-nowrap transition-all duration-200 active:scale-95 border cursor-pointer shrink-0 ${
                  subTab.isSummary && !isSubTabWrap ? "sticky left-0 z-10" : ""
                } ${
                  isActive
                    ? subTab.isSummary
                      ? "bg-brand-primary text-brand-on-primary border-brand-primary shadow-xs font-semibold ring-1 ring-brand-primary/50"
                      : "bg-brand-surface-high text-brand-on-surface border-brand-primary shadow-xs font-semibold ring-1 ring-brand-primary/40"
                    : subTab.isSummary
                    ? "bg-brand-surface text-brand-primary border-brand-primary/40 hover:bg-brand-primary/15 font-semibold"
                    : "bg-brand-surface-low text-brand-on-surface-variant border-brand-outline-variant hover:bg-brand-surface-high hover:text-brand-on-surface hover:border-brand-outline font-medium"
                }`}
              >
                <span className="tracking-tight font-medium">
                  {subTab.isSummary ? "📊 분석(종합)" : `${sIdx}. ${subTab.name}`}
                </span>
                <span
                  className={`type-caption px-1.5 py-0.2 rounded font-mono tabular-nums transition-colors font-bold ${
                    isActive
                      ? subTab.isSummary
                        ? "bg-[var(--surface-subtle)] text-[var(--fg-primary)] font-bold"
                        : "bg-brand-primary/20 text-brand-primary font-bold"
                      : "bg-brand-surface-lowest text-brand-on-surface-variant/80 font-medium"
                  }`}
                >
                  {itemCount}
                </span>
              </button>
            );
          })}
        </div>

        {/* Right side controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setIsSubTabWrap((prev) => {
                const next = !prev;
                try {
                  localStorage.setItem("bulk_subtab_wrap", String(next));
                } catch {}
                return next;
              });
            }}
            className={`px-2 py-1.5 rounded-lg border type-caption font-semibold transition-all cursor-pointer ${
              isSubTabWrap
                ? "bg-brand-primary/15 border-brand-primary/40 text-brand-primary"
                : "bg-brand-surface-low border-brand-outline-variant text-brand-on-surface-variant hover:text-brand-on-surface"
            }`}
            title="15개 탭을 한 줄 스크롤 또는 전체 펼침(2단)으로 전환합니다"
          >
            {isSubTabWrap ? "탭 한줄보기" : "탭 전체펼침"}
          </button>

          {isSummaryTab ? (
            <div className="flex items-center gap-1.5 shrink-0">
              {/* Add Comparison Amount Column Button */}
              <button
                type="button"
                onClick={handleAddComparisonAmountCol}
                className="px-2.5 py-1.5 bg-[var(--status-success-soft-bg)] hover:opacity-90 border border-[var(--status-success-border)] text-[var(--status-success-fg)] rounded-lg type-control font-semibold flex items-center gap-1 transition-all cursor-pointer shadow-xs"
                title="14개 세부 분야 탭 및 분석 탭에 새로운 차수(예: 견적금액(3)) 열과 일괄 수식을 추가하고 즉시 연동합니다"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ 차수 세트 추가</span>
              </button>

              {/* Remove Custom Comparison Amount Column Button */}
              {(() => {
                const amtCols = currentSubTabData.columns.filter((c) => c.id.startsWith("amount_") && c.id !== "amount_diff");
                if (amtCols.length > 2) {
                  const lastCol = amtCols[amtCols.length - 1];
                  return (
                    <button
                      type="button"
                      onClick={() => handleRemoveComparisonAmountCol(lastCol.id)}
                      className="px-2.5 py-1.5 bg-[var(--status-danger-soft-bg)] hover:opacity-90 border border-[var(--status-danger-border)] text-[var(--status-danger-fg)] rounded-lg type-control font-semibold flex items-center gap-1 transition-all cursor-pointer shadow-xs"
                      title={`마지막 비교 금액 열 [${lastCol.label}] 삭제`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span className="hidden md:inline">{lastCol.label} 삭제</span>
                    </button>
                  );
                }
                return null;
              })()}

              {/* Column Linkage Settings Button */}
              <button
                type="button"
                onClick={() => {
                  const targetCol =
                    currentSubTabData.columns.find((c) => c.id === activeDiffCompId) ||
                    currentSubTabData.columns.find((c) => c.id === "amount_2") ||
                    currentSubTabData.columns.find((c) => c.id.startsWith("amount_")) ||
                    currentSubTabData.columns[2];
                  if (targetCol) {
                    openColumnLinkageModal(targetCol);
                  }
                }}
                className="px-2.5 py-1.5 bg-[var(--surface-subtle)] hover:bg-[var(--sys-surface-raised)] border border-[var(--border-default)] text-[var(--fg-primary)] rounded-lg type-control font-semibold flex items-center gap-1 transition-all cursor-pointer shadow-xs"
                title="견적금액 열에 대해 14개 분야별 연동 항목을 개별 설정합니다"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>분야별 연동 설정</span>
              </button>

              {/* Formula modal button */}
              <button
                type="button"
                onClick={() => {
                  const target = formulaTargetRow || currentSubTabData.requirements?.[0] || null;
                  setFormulaTargetRow(target);
                  setFormulaTargetColId(swbsBaseColumnId || "amount_1");
                  setIsFormulaModalOpen(true);
                }}
                className="px-3 py-1.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] border border-[var(--accent)] text-[var(--accent-on)] rounded-lg type-control font-semibold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer shrink-0"
                title="분석 시트의 금액열을 특정 세부탭 견적금액 합계 또는 여러 세부탭 수식(+/-)으로 연동합니다"
              >
                <Calculator className="w-3.5 h-3.5 text-[var(--accent-on)]" />
                <span className="type-control font-bold">금액 연동 수식 설정</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 shrink-0">
              {/* Quick back to analysis summary button + live subtab totals preview */}
              {(() => {
                const summaryRow = (computedAnalysisData.requirements || []).find(
                  (r) => r.customColumns?.field === activeSubTabInfo.name || r.title === activeSubTabInfo.name
                );
                return (
                  <div className="hidden lg:flex items-center gap-2 px-2.5 py-1 rounded-lg bg-brand-surface-low border border-brand-outline-variant type-caption">
                    <span className="text-brand-on-surface-variant font-medium">
                      [{activeSubTabInfo.name}] 분석탭 연동 합계:
                    </span>
                    {currentAmountCols.slice(0, 3).map((aCol, idx) => {
                      const v = parseNum(summaryRow?.customColumns?.[aCol.id]);
                      return (
                        <span key={aCol.id} className="font-mono num-cell font-semibold text-[var(--status-success-fg)]">
                          {idx > 0 && <span className="text-brand-outline mx-1">·</span>}
                          {aCol.label}: ₩{Math.round(v).toLocaleString()}
                        </span>
                      );
                    })}
                  </div>
                );
              })()}
              <button
                type="button"
                onClick={() => handleSelectSubTab("analysis")}
                className="px-2.5 py-1.5 bg-brand-primary/15 hover:bg-brand-primary/25 border border-brand-primary/40 text-brand-primary rounded-lg type-control font-semibold flex items-center gap-1 transition-all cursor-pointer"
                title="분석(종합) 요약 시트로 즉시 돌아갑니다"
              >
                <span>← 분석 요약 시트</span>
              </button>
              {/* Detail Tab Spec Ratio Setup Button */}
              <button
                type="button"
                onClick={() => {
                  const target = currentSubTabData.requirements?.[0] || null;
                  setSpecRatioTargetRows(target ? [target] : []);
                  setSpecRatioSelectedIds([]);
                  setIsSpecRatioModalOpen(true);
                }}
                className="px-3 py-1.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] border border-[var(--accent)] text-[var(--accent-on)] rounded-lg type-control font-bold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer shrink-0"
                title="호선기본정보 탭의 제원비를 행별로 선택 적용하거나 선택 모드를 통해 일괄 설정합니다"
              >
                <Percent className="w-3.5 h-3.5 text-[var(--accent-on)]" />
                <span>적용 제원비 설정</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 1-1. 실시간 차이 · 증감율 비교 대상 설정 바 (분석 세부탭 전용) */}
      {isSummaryTab && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-brand-surface border border-brand-outline-variant rounded-xl px-3 py-2 text-xs shadow-xs shrink-0">
          {/* Left: Interactive Comparator */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 px-2.5 py-1 bg-brand-primary/10 border border-brand-primary/30 rounded-lg text-brand-primary font-bold">
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>차이 · 증감율 비교 대상:</span>
            </div>

            <div className="flex items-center gap-1.5 bg-brand-surface-low border border-brand-outline rounded-lg px-2.5 py-1 shadow-2xs">
              <span className="type-caption font-semibold text-brand-on-surface-variant">기준열(A)</span>
              <select
                value={activeDiffBaseId}
                onChange={(e) => handleUpdateDiffConfig(e.target.value, activeDiffCompId, activeDiffDirection)}
                className="bg-transparent font-bold text-brand-on-surface focus:outline-none cursor-pointer text-xs"
              >
                {currentAmountCols.map((c, cIdx) => (
                  <option key={`base-opt-${c.id}-${cIdx}`} value={c.id}>
                    {c.label || c.id}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => handleUpdateDiffConfig(activeDiffCompId, activeDiffBaseId, activeDiffDirection)}
              className="p-1.5 rounded-lg border border-brand-outline bg-brand-surface hover:bg-brand-surface-high text-brand-on-surface transition-colors cursor-pointer shadow-2xs"
              title="기준열(A)과 비교열(B) 맞바꾸기"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-brand-primary" />
            </button>

            <div className="flex items-center gap-1.5 bg-brand-surface-low border border-brand-outline rounded-lg px-2.5 py-1 shadow-2xs">
              <span className="type-caption font-semibold text-brand-on-surface-variant">비교열(B)</span>
              <select
                value={activeDiffCompId}
                onChange={(e) => handleUpdateDiffConfig(activeDiffBaseId, e.target.value, activeDiffDirection)}
                className="bg-transparent font-bold text-brand-on-surface focus:outline-none cursor-pointer text-xs"
              >
                {currentAmountCols.map((c, cIdx) => (
                  <option key={`comp-opt-${c.id}-${cIdx}`} value={c.id}>
                    {c.label || c.id}
                  </option>
                ))}
              </select>
            </div>

            {/* Direction Toggle */}
            <button
              type="button"
              onClick={() =>
                handleUpdateDiffConfig(
                  activeDiffBaseId,
                  activeDiffCompId,
                  activeDiffDirection === "B_MINUS_A" ? "A_MINUS_B" : "B_MINUS_A"
                )
              }
              className={`px-2.5 py-1 rounded-lg border font-bold type-control flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs ${
                activeDiffDirection === "B_MINUS_A"
                  ? "bg-[var(--status-success-soft-bg)] border-[var(--status-success-border)] text-[var(--status-success-fg)] hover:opacity-90"
                  : "bg-[var(--status-info-soft-bg)] border-[var(--status-info-border)] text-[var(--status-info-fg)] hover:opacity-90"
              }`}
              title="클릭하여 차이 및 증감율 계산 방향 전환"
            >
              <span>
                {activeDiffDirection === "B_MINUS_A" ? "B - A (증가분)" : "A - B (역비교)"}
              </span>
              <span className="type-caption opacity-75 font-normal">
                ({activeDiffDirection === "B_MINUS_A" ? `${activeCompShort}차 - ${activeBaseShort}차` : `${activeBaseShort}차 - ${activeCompShort}차`})
              </span>
            </button>
          </div>

          {/* Right: Visual Analytics & Guide Toggle */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setIsAnalyticsPanelOpen((prev) => {
                  const next = !prev;
                  try {
                    localStorage.setItem("bulk_analytics_panel_open", String(next));
                  } catch (e) {}
                  return next;
                });
              }}
              className={`px-2.5 py-1 rounded-lg border type-control font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                isAnalyticsPanelOpen
                  ? "bg-[var(--status-info-soft-bg)] border-[var(--status-info-border)] text-[var(--status-info-fg)]"
                  : "bg-brand-surface-low border-brand-outline text-brand-on-surface-variant hover:text-brand-on-surface"
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>열 연계 구조 & 비교 그래프</span>
              {isAnalyticsPanelOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>

            <button
              type="button"
              onClick={() => {
                setIsGuideOpen((prev) => {
                  const next = !prev;
                  try {
                    localStorage.setItem("bulk_guide_open", String(next));
                  } catch (e) {}
                  return next;
                });
              }}
              className={`px-2.5 py-1 rounded-lg border type-control font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                isGuideOpen
                  ? "bg-[var(--status-warning-soft-bg)] border-[var(--status-warning-border)] text-[var(--status-warning-fg)]"
                  : "bg-brand-surface-low border-brand-outline text-brand-on-surface-variant hover:text-brand-on-surface"
              }`}
            >
              <Lightbulb className="w-3.5 h-3.5 text-[var(--status-warning-fg)]" />
              <span>연동 가이드 & 계산 원리</span>
              {isGuideOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          </div>
        </div>
      )}

      {/* 1-1b. 열 연계 아키텍처 명세 & 시각적 비교 그래프 인텔리전스 패널 */}
      {isSummaryTab && isAnalyticsPanelOpen && (() => {
        const reqs = computedAnalysisData.requirements || [];
        const baseLbl = activeBaseColDef?.label || "견적금액(1)";
        const compLbl = activeCompColDef?.label || "견적금액(2)";

        let baseTotal = 0;
        let compTotal = 0;
        const fieldItems = BULK_FIELDS.map((f, idx) => {
          const r = reqs.find((row) => row.customColumns?.field === f.name || row.title === f.name) || reqs[idx];
          const bAmt = parseNum(r?.customColumns?.[activeDiffBaseId]);
          const cAmt = parseNum(r?.customColumns?.[activeDiffCompId]);
          const diffAmt = activeDiffDirection === "A_MINUS_B" ? bAmt - cAmt : cAmt - bAmt;
          const originAmt = activeDiffDirection === "A_MINUS_B" ? cAmt : bAmt;
          const targetAmt = activeDiffDirection === "A_MINUS_B" ? bAmt : cAmt;
          const diffPct = originAmt > 0 ? ((targetAmt - originAmt) / originAmt) * 100 : targetAmt > 0 ? 100 : 0;
          baseTotal += bAmt;
          compTotal += cAmt;
          return {
            id: f.id,
            index: idx + 1,
            name: f.name,
            desc: f.desc,
            baseAmt: bAmt,
            compAmt: cAmt,
            diffAmt,
            diffPct,
            itemCount: r?.customColumns?.remarks || "0개",
          };
        });

        const totalDiff = activeDiffDirection === "A_MINUS_B" ? baseTotal - compTotal : compTotal - baseTotal;
        const originTotal = activeDiffDirection === "A_MINUS_B" ? compTotal : baseTotal;
        const targetTotal = activeDiffDirection === "A_MINUS_B" ? baseTotal : compTotal;
        const totalDiffPct = originTotal > 0 ? ((targetTotal - originTotal) / originTotal) * 100 : 0;
        const maxFieldAmt = Math.max(1, ...fieldItems.map((fi) => Math.max(fi.baseAmt, fi.compAmt)));

        const sortedFieldItems = [...fieldItems].sort((a, b) => {
          if (varianceSortMode === "comp_desc") return b.compAmt - a.compAmt;
          if (varianceSortMode === "diff_desc") return b.diffAmt - a.diffAmt;
          if (varianceSortMode === "diff_asc") return a.diffAmt - b.diffAmt;
          return a.index - b.index;
        });

        const swbsSummary = [
          { key: "swbs_100", code: "100", name: "선체구조 (Hull Structure)" },
          { key: "swbs_200", code: "200", name: "추진계통 (Propulsion Plant)" },
          { key: "swbs_300", code: "300", name: "전력계통 (Electric Plant)" },
          { key: "swbs_400", code: "400", name: "지휘/통제/통신 (Command & Surveillance)" },
          { key: "swbs_500", code: "500", name: "보조계통 (Auxiliary Systems)" },
          { key: "swbs_600", code: "600", name: "선체의장/거주설비 (Outfit & Furnishings)" },
          { key: "swbs_700", code: "700", name: "무장 (Armament)" },
        ].map((sw) => {
          const sum = reqs.reduce((acc, r) => acc + parseNum(r.customColumns?.[sw.key]), 0);
          return { ...sw, sum };
        });
        const swbsGrandTotal = Math.max(1, swbsSummary.reduce((acc, s) => acc + s.sum, 0));

        return (
          <div className="bg-brand-surface border border-brand-outline-variant rounded-xl p-3.5 text-xs shadow-xs shrink-0 space-y-3">
            {/* Top Bar: Sub-navigation & Summary KPIs */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-brand-outline-variant/60">
              <div className="flex items-center gap-1 bg-brand-surface-low p-1 rounded-lg border border-brand-outline-variant">
                <button
                  type="button"
                  onClick={() => setAnalyticsTab("lineage")}
                  className={`px-3 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                    analyticsTab === "lineage"
                      ? "bg-brand-primary text-brand-on-primary shadow-2xs"
                      : "text-brand-on-surface-variant hover:text-brand-on-surface"
                  }`}
                >
                  1. 제목열(컬럼) 연계 구조 & 계산식 명세
                </button>
                <button
                  type="button"
                  onClick={() => setAnalyticsTab("variance")}
                  className={`px-3 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                    analyticsTab === "variance"
                      ? "bg-brand-primary text-brand-on-primary shadow-2xs"
                      : "text-brand-on-surface-variant hover:text-brand-on-surface"
                  }`}
                >
                  2. 14개 분야별 차수 비교 & 편차 그래프
                </button>
                <button
                  type="button"
                  onClick={() => setAnalyticsTab("swbs")}
                  className={`px-3 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                    analyticsTab === "swbs"
                      ? "bg-brand-primary text-brand-on-primary shadow-2xs"
                      : "text-brand-on-surface-variant hover:text-brand-on-surface"
                  }`}
                >
                  3. SWBS(100~700) 비용 분포 그래프
                </button>
              </div>

              {/* Compact KPI Summary Strip */}
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="text-brand-on-surface-variant">{baseLbl}(A):</span>
                  <span className="font-mono num-cell font-bold text-brand-on-surface">
                    ₩{Math.round(baseTotal).toLocaleString()}
                  </span>
                </div>
                <span className="text-brand-outline">·</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-brand-on-surface-variant">{compLbl}(B):</span>
                  <span className="font-mono num-cell font-bold text-[var(--status-success-fg)]">
                    ₩{Math.round(compTotal).toLocaleString()}
                  </span>
                </div>
                <span className="text-brand-outline">·</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-brand-on-surface-variant">순증감액:</span>
                  <span className={`font-mono num-cell font-bold ${totalDiff > 0 ? "text-[var(--status-danger-fg)]" : totalDiff < 0 ? "text-[var(--status-info-fg)]" : "text-[var(--fg-muted)]"}`}>
                    {totalDiff > 0 ? `▲ ₩${Math.round(totalDiff).toLocaleString()}` : totalDiff < 0 ? `▼ ₩${Math.round(Math.abs(totalDiff)).toLocaleString()}` : "-"}
                  </span>
                </div>
                <span className="text-brand-outline">·</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-brand-on-surface-variant">총 증감율:</span>
                  <span className={`font-mono num-cell font-bold ${totalDiffPct > 0 ? "text-[var(--status-danger-fg)]" : totalDiffPct < 0 ? "text-[var(--status-info-fg)]" : "text-[var(--fg-muted)]"}`}>
                    {totalDiffPct > 0 ? `▲${totalDiffPct.toFixed(1)}%` : totalDiffPct < 0 ? `▼${Math.abs(totalDiffPct).toFixed(1)}%` : "0.0%"}
                  </span>
                </div>
              </div>
            </div>

            {/* Tab 1: Column Lineage & Calculation Formula Matrix */}
            {analyticsTab === "lineage" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between type-caption text-brand-on-surface-variant">
                  <span>
                    아래 표는 현재 <strong>[분석]</strong> 시트의 각 제목열이 <strong>14개 세부 분야 탭(선체~함수품)</strong>의 어느 제목열 및 수식과 연계되어 계산되는지 실시간으로 보여줍니다.
                  </span>
                  <span className="text-brand-primary font-semibold">
                    * 각 행의 [연동/수식 설정] 클릭 시 세부 매핑을 즉시 변경할 수 있습니다.
                  </span>
                </div>

                <div className="border border-brand-outline-variant rounded-lg overflow-hidden">
                  <table className="w-full text-left border-collapse type-caption">
                    <thead className="bg-brand-surface-low border-b border-brand-outline-variant text-brand-on-surface-variant font-semibold">
                      <tr>
                        <th className="py-2 px-3">분석 시트 제목열</th>
                        <th className="py-2 px-3">구성 구분</th>
                        <th className="py-2 px-3">연계된 세부탭 원본 열 & 계산 공식</th>
                        <th className="py-2 px-3">세부탭 내부 수식(𝑓x) 적용 현황</th>
                        <th className="py-2 px-3 text-right">14개 분야 총합계 (1행 합계)</th>
                        <th className="py-2 px-3 text-right">관리</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-brand-outline-variant/50">
                      {currentAmountCols.map((amtCol) => {
                        const cIdx = extractQuoteColumnIndex(amtCol.id, amtCol.label);
                        const sumVal = reqs.reduce((acc, r) => acc + parseNum(r.customColumns?.[amtCol.id]), 0);
                        const detectedFormula = (amtCol as any).detectedSubTabFormula;
                        const formulaTabsCount = (amtCol as any).detectedFormulaTabCount || 0;
                        const linkedLabel = (amtCol as any).primaryLinkedSubColLabel || amtCol.label;

                        return (
                          <tr key={`lineage-${amtCol.id}`} className="hover:bg-brand-surface-high/40 transition-colors">
                            <td className="py-2 px-3 font-bold text-brand-on-surface">
                              {amtCol.label}
                              <span className="ml-1.5 type-caption font-mono text-brand-on-surface-variant">
                                (비율({cIdx}) 자동짝꿍)
                              </span>
                            </td>
                            <td className="py-2 px-3 text-[var(--status-success-fg)] font-semibold">
                              14개 세부탭 합계 연동
                            </td>
                            <td className="py-2 px-3 font-mono text-brand-on-surface">
                              ∑ 14개 세부탭(선체~함수품) ▸ [{linkedLabel}] 열 1행 합계
                            </td>
                            <td className="py-2 px-3 font-mono">
                              {detectedFormula ? (
                                <span className="text-[var(--accent)] font-semibold">
                                  𝑓x = {detectedFormula} ({formulaTabsCount}/14개 탭 적용됨)
                                </span>
                              ) : (
                                <span className="text-brand-on-surface-variant">
                                  직접 입력 금액 합산 (수식 미적용 · 기본값)
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 num-cell font-mono font-bold text-[var(--status-success-fg)]">
                              ₩{Math.round(sumVal).toLocaleString()}
                            </td>
                            <td className="py-2 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => openColumnLinkageModal(amtCol)}
                                className="px-2 py-1 rounded bg-brand-surface-high hover:bg-brand-primary hover:text-accent-on text-brand-on-surface border border-brand-outline-variant font-semibold transition-colors cursor-pointer"
                              >
                                연동 설정
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                      {/* 견적금액 차이 행 */}
                      <tr className="hover:bg-brand-surface-high/40 transition-colors">
                        <td className="py-2 px-3 font-bold text-brand-on-surface">
                          {activeDiffCol?.label || "견적금액 차이"}
                        </td>
                        <td className="py-2 px-3 text-[var(--accent)] font-semibold">
                          차수 간 차액 공식
                        </td>
                        <td className="py-2 px-3 font-mono text-brand-on-surface">
                          {activeDiffDirection === "A_MINUS_B" ? `[${baseLbl}] - [${compLbl}]` : `[${compLbl}] - [${baseLbl}]`} (단위: ₩ 원화)
                        </td>
                        <td className="py-2 px-3 text-brand-on-surface-variant">
                          상단 비교 대상 바에서 기준열(A)/비교열(B) 실시간 전환
                        </td>
                        <td className={`py-2 px-3 num-cell font-mono font-bold ${totalDiff > 0 ? "text-[var(--status-danger-fg)]" : totalDiff < 0 ? "text-[var(--status-info-fg)]" : "text-[var(--fg-muted)]"}`}>
                          {totalDiff > 0 ? `▲ ₩${Math.round(totalDiff).toLocaleString()}` : totalDiff < 0 ? `▼ ₩${Math.round(Math.abs(totalDiff)).toLocaleString()}` : "-"}
                        </td>
                        <td className="py-2 px-3 text-right text-brand-on-surface-variant">자동 계산</td>
                      </tr>
                      {/* 증감율 행 */}
                      <tr className="hover:bg-brand-surface-high/40 transition-colors">
                        <td className="py-2 px-3 font-bold text-brand-on-surface">
                          증감율 ({activeDiffDirection === "A_MINUS_B" ? `${activeCompShort}차 → ${activeBaseShort}차` : `${activeBaseShort}차 → ${activeCompShort}차`})
                        </td>
                        <td className="py-2 px-3 text-[var(--status-warning-fg)] font-semibold">
                          차수 간 증감율 공식
                        </td>
                        <td className="py-2 px-3 font-mono text-brand-on-surface">
                          (({activeDiffDirection === "A_MINUS_B" ? `[${baseLbl}] - [${compLbl}]` : `[${compLbl}] - [${baseLbl}]`}) ÷ [{activeDiffDirection === "A_MINUS_B" ? compLbl : baseLbl}]) × 100% (단위: % 백분율)
                        </td>
                        <td className="py-2 px-3 text-brand-on-surface-variant">
                          각 분야별 및 전체 합계 모두 백분율(%)로 정밀 산출
                        </td>
                        <td className={`py-2 px-3 num-cell font-mono font-bold ${totalDiffPct > 0 ? "text-[var(--status-danger-fg)]" : totalDiffPct < 0 ? "text-[var(--status-info-fg)]" : "text-[var(--fg-muted)]"}`}>
                          {totalDiffPct > 0 ? `▲${totalDiffPct.toFixed(1)}%` : totalDiffPct < 0 ? `▼${Math.abs(totalDiffPct).toFixed(1)}%` : "0.0%"}
                        </td>
                        <td className="py-2 px-3 text-right text-brand-on-surface-variant">자동 계산</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Tab 2: 14 Fields Variance & Comparison Bar Chart */}
            {analyticsTab === "variance" && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="type-caption text-brand-on-surface-variant">
                    막대 그래프 클릭 시 해당 세부 분야 탭(선체, 방식, 선장 등)으로 즉시 이동합니다.
                  </span>
                  <div className="flex items-center gap-1">
                    {[
                      { id: "default", label: "기본 공종순" },
                      { id: "comp_desc", label: "비교금액 큰순" },
                      { id: "diff_desc", label: "증가액(▲) 큰순" },
                      { id: "diff_asc", label: "감소액(▼) 큰순" },
                    ].map((sOpt) => (
                      <button
                        key={sOpt.id}
                        type="button"
                        onClick={() => setVarianceSortMode(sOpt.id as any)}
                        className={`px-2 py-1 rounded type-caption font-medium transition-colors cursor-pointer ${
                          varianceSortMode === sOpt.id
                            ? "bg-brand-surface-high text-brand-primary border border-brand-primary/40 font-bold"
                            : "text-brand-on-surface-variant hover:text-brand-on-surface"
                        }`}
                      >
                        {sOpt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-[260px] overflow-y-auto custom-scrollbar pr-1">
                  {sortedFieldItems.map((fi) => {
                    const baseWidthPct = Math.min(100, Math.round((fi.baseAmt / maxFieldAmt) * 100));
                    const compWidthPct = Math.min(100, Math.round((fi.compAmt / maxFieldAmt) * 100));
                    const sharePct = compTotal > 0 ? ((fi.compAmt / compTotal) * 100).toFixed(1) : "0.0";

                    return (
                      <button
                        key={fi.id}
                        type="button"
                        onClick={() => handleSelectSubTab(fi.id)}
                        className="text-left p-2.5 rounded-lg bg-brand-surface-low hover:bg-brand-surface-high/60 border border-brand-outline-variant/60 hover:border-brand-primary/50 transition-all cursor-pointer group"
                        title={`클릭하여 [${fi.name}] 세부탭으로 바로 이동`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono type-caption text-brand-on-surface-variant">{fi.index}.</span>
                            <span className="font-bold text-brand-on-surface group-hover:text-brand-primary transition-colors">
                              {fi.name}
                            </span>
                            <span className="type-caption text-brand-on-surface-variant">({fi.itemCount} · 비중 {sharePct}%)</span>
                          </div>
                          <div className="flex items-center gap-2 font-mono num-cell type-caption">
                            <span className="font-bold text-[var(--status-success-fg)]">₩{Math.round(fi.compAmt).toLocaleString()}</span>
                            <span
                              className={`font-semibold ${
                                fi.diffAmt > 0 ? "text-[var(--status-danger-fg)]" : fi.diffAmt < 0 ? "text-[var(--status-info-fg)]" : "text-[var(--fg-muted)]"
                              }`}
                            >
                              {fi.diffAmt > 0
                                ? `▲${Math.abs(fi.diffPct).toFixed(1)}%`
                                : fi.diffAmt < 0
                                  ? `▼${Math.abs(fi.diffPct).toFixed(1)}%`
                                  : "0.0%"}
                            </span>
                          </div>
                        </div>

                        {/* Dual Comparison Bars */}
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="w-8 type-caption text-brand-on-surface-variant font-mono">기준A</span>
                            <div className="flex-1 h-2 bg-brand-surface rounded-full overflow-hidden">
                              <div
                                className="h-full bg-fg-muted/70 rounded-full transition-all duration-300"
                                style={{ width: `${baseWidthPct}%` }}
                              />
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="w-8 type-caption text-[var(--status-success-fg)] font-mono">비교B</span>
                            <div className="flex-1 h-2 bg-brand-surface rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                  fi.diffAmt > 0 ? "bg-[var(--chart-5)]" : fi.diffAmt < 0 ? "bg-[var(--chart-4)]" : "bg-[var(--chart-2)]"
                                }`}
                                style={{ width: `${compWidthPct}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Tab 3: SWBS (100~700) Cost Breakdown Chart */}
            {analyticsTab === "swbs" && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="type-caption text-brand-on-surface-variant">
                    14개 세부 분야 품목들의 <strong>[swbs code]</strong> 앞자리(100~700) 기준 구조별 금액 분포입니다.
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="type-caption text-brand-on-surface-variant font-semibold">SWBS 집계 기준열:</span>
                    <select
                      value={swbsBaseColumnId}
                      onChange={(e) => setSwbsBaseColumnId(e.target.value)}
                      className="bg-brand-surface-low border border-brand-outline rounded-lg px-2.5 py-1 text-xs font-bold text-brand-on-surface focus:outline-none focus:border-brand-primary cursor-pointer"
                    >
                      {currentAmountCols.map((c) => (
                        <option key={`swbs-base-${c.id}`} value={c.id}>
                          {c.label || c.id}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {swbsSummary.map((sw) => {
                    const pct = ((sw.sum / swbsGrandTotal) * 100).toFixed(1);
                    return (
                      <div
                        key={sw.key}
                        className="p-2.5 rounded-lg bg-brand-surface-low border border-brand-outline-variant/60 flex flex-col gap-1.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-brand-on-surface">
                            SWBS {sw.code} <span className="font-normal text-brand-on-surface-variant">· {sw.name}</span>
                          </span>
                          <span className="font-mono num-cell font-bold text-[var(--chart-1)]">
                            ₩{Math.round(sw.sum).toLocaleString()} ({pct}%)
                          </span>
                        </div>
                        <div className="w-full h-2 bg-brand-surface rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[var(--chart-1)] rounded-full transition-all duration-300"
                            style={{ width: `${Math.min(100, Number(pct))}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* 1-2. 접이식 연동 가이드 & 계산 원리 배너 */}
      {isSummaryTab && isGuideOpen && (
        <div className="bg-[var(--surface-default)] border border-[var(--border-default)] rounded-xl p-3.5 text-xs shadow-xs animate-in fade-in duration-200 shrink-0">
          <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-brand-outline-variant/60">
            <div className="flex items-center gap-2 text-brand-primary font-bold">
              <Lightbulb className="w-4 h-4 text-[var(--status-warning-fg)]" />
              <span>벌크재 분석 세부탭(14개 분야) ↔ 분석 종합 시트 연동 및 계산 공식 안내</span>
            </div>
            <span className="type-caption text-brand-on-surface-variant">
              * 시간이 지나도 잊지 않고 직관적으로 작업할 수 있는 표준 가이드입니다.
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
            {/* Card 1: 견적금액(N) */}
            <div className="bg-brand-surface-low border border-brand-outline-variant rounded-lg p-2.5 flex flex-col gap-1">
              <span className="font-bold text-[var(--status-success-fg)] flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-success-fg)]" />
                ① 견적금액(N) 연동
              </span>
              <p className="type-caption text-brand-on-surface-variant leading-relaxed">
                선체, 의장, 배관, 전기 등 <strong>14개 세부 분야 탭</strong>의 해당 차수(N차) 견적금액 합계가 각 분야별 행으로 실시간 자동 집계됩니다.
              </p>
            </div>

            {/* Card 2: 비율(N) */}
            <div className="bg-brand-surface-low border border-brand-outline-variant rounded-lg p-2.5 flex flex-col gap-1">
              <span className="font-bold text-[var(--status-info-fg)] flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-info-fg)]" />
                ② 비율(N) 계산 공식
              </span>
              <p className="type-caption text-brand-on-surface-variant leading-relaxed">
                전체 견적금액 총합계 대비 각 분야별 점유율을 백분율로 계산합니다.
                <code className="block mt-1 font-mono type-caption text-[var(--status-info-fg)] bg-[var(--status-info-soft-bg)] px-1.5 py-0.5 rounded border border-[var(--status-info-border)]">
                  (분야금액 / 총액) × 100%
                </code>
              </p>
            </div>

            {/* Card 3: 견적금액 차이 */}
            <div className="bg-brand-surface-low border border-brand-outline-variant rounded-lg p-2.5 flex flex-col gap-1">
              <span className="font-bold text-[var(--accent)] flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
                ③ 견적금액 차이 공식
              </span>
              <p className="type-caption text-brand-on-surface-variant leading-relaxed">
                상단에서 지정한 <strong>비교열(B)</strong>과 <strong>기준열(A)</strong> 간의 금액 차액입니다.
                <code className="block mt-1 font-mono type-caption text-[var(--accent)] bg-[var(--accent-soft)] px-1.5 py-0.5 rounded border border-[var(--status-info-border)]">
                  {activeDiffDirection === "B_MINUS_A" ? "[비교열(B)] - [기준열(A)]" : "[기준열(A)] - [비교열(B)]"}
                </code>
              </p>
            </div>

            {/* Card 4: 증감율 */}
            <div className="bg-brand-surface-low border border-brand-outline-variant rounded-lg p-2.5 flex flex-col gap-1">
              <span className="font-bold text-[var(--status-warning-fg)] flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-warning-fg)]" />
                ④ 증감율 계산 공식
              </span>
              <p className="type-caption text-brand-on-surface-variant leading-relaxed">
                기준열 대비 비교열의 증가/감소율을 기호(▲/▼)와 함께 실시간 표기합니다.
                <code className="block mt-1 font-mono type-caption text-[var(--status-warning-fg)] bg-[var(--status-warning-soft-bg)] px-1.5 py-0.5 rounded border border-[var(--status-warning-border)]">
                  ((비교열 - 기준열) / 기준열) × 100%
                </code>
              </p>
            </div>
          </div>

          <div className="mt-2.5 pt-2 border-t border-brand-outline-variant/60 flex items-center justify-between type-caption">
            <span className="text-[var(--status-success-fg)] font-medium">
              💡 <strong>신규 차수(예: 견적금액(3)) 추가 팁:</strong> 우측 상단의 <strong>[+ 차수 세트 추가]</strong> 버튼을 누르면 14개 세부탭과 분석탭에 일괄 자동 생성되어 복잡한 수동 작업 없이 바로 사용할 수 있습니다.
            </span>
            <button
              type="button"
              onClick={() => {
                setIsGuideOpen(false);
                try { localStorage.setItem("bulk_guide_open", "false"); } catch (e) {}
              }}
              className="text-brand-on-surface-variant hover:text-brand-on-surface underline cursor-pointer"
            >
              안내 닫기
            </button>
          </div>
        </div>
      )}

      {/* 2. Active Sheet Spreadsheet Container */}
      <div className="relative flex-1 min-h-[460px] flex flex-col min-w-0">
        {(() => {
          const enrichedTabDataMap = { ...tabDataMap };
          const currentSubTabs = bulkStore.subTabs || {};
          Object.keys(currentSubTabs).forEach((subId) => {
            enrichedTabDataMap[`bulk_${subId}`] = currentSubTabs[subId];
          });

          return (
            <Spreadsheet
              key={`bulk-sheet-${activeSubTabId}`}
              activeTabId={`bulk_${activeSubTabId}`}
              tabDataMap={enrichedTabDataMap}
              tabs={tabs}
              requirements={currentSubTabData.requirements}
              setRequirements={handleSetSubTabRequirements}
              columns={currentSubTabData.columns}
              setColumns={handleSetSubTabColumns}
              assigneesPool={assigneesPool}
              setAssigneesPool={setAssigneesPool}
              openComingSoonModal={openComingSoonModal}
              socket={socket}
              dbPath={dbPath}
              currentUser={currentUser}
              activeLocks={activeLocks}
              showToast={showToast}
              isAutoTranslate={isAutoTranslate}
              ollamaStatus={ollamaStatus}
              onQueueUpdate={setTranslationQueueCount}
              quoteExchangeRates={quoteExchangeRates}
              onQuoteExchangeRatesChange={onQuoteExchangeRatesChange}
              swbsCurrencyMode={isSummaryTab ? swbsCurrencyMode : "KRW"}
              onSwbsCurrencyModeChange={(mode) => setSwbsCurrencyMode(mode)}
              swbsBaseColumnId={swbsBaseColumnId}
              onSwbsBaseColumnChange={isSummaryTab ? setSwbsBaseColumnId : undefined}
              disableCurrencyToggle={!isSummaryTab}
              bulkMetrics={bulkStore.metrics}
              onBulkInflationRateChange={handleBulkInflationRateChange}
              onExportBulkExcel={handleExportMultiSheetExcel}
              onOpenExcelComSync={() => setIsExcelComSyncOpen(true)}
              onColumnLinkageClick={(col) => {
                openColumnLinkageModal(col);
              }}
              onCustomCellContextMenu={(e, req, col) => {
                if (isSummaryTab) {
                  e.preventDefault();
                  e.stopPropagation();
                  const targetCol =
                    col ||
                    currentSubTabData.columns.find((c) => c.id === "amount_2") ||
                    currentSubTabData.columns[2];
                  openColumnLinkageModal(targetCol, req);
                  return true;
                }
                return false;
              }}
            />
          );
        })()}
      </div>

      {/* 3. Bottom Independent Notes Section */}
      <BulkNotesSection
        currentSubTabId={activeSubTabId}
        currentSubTabName={activeSubTabInfo.name}
        notes={bulkStore.notes}
        onUpdateNotes={handleUpdateNotes}
      />

      {/* 4. Modals */}
      <BulkExcelPasteModal
        isOpen={isExcelPasteModalOpen}
        onClose={() => setIsExcelPasteModalOpen(false)}
        targetSubTabName={activeSubTabInfo.name}
        onApplyPastedData={handleApplyPastedExcelData}
        currentColumns={currentSubTabData.columns}
      />

      <BulkFormulaModal
        isOpen={isFormulaModalOpen}
        onClose={() => {
          setIsFormulaModalOpen(false);
          setFormulaTargetRow(null);
        }}
        targetRow={formulaTargetRow || currentSubTabData.requirements?.[0] || null}
        allRows={currentSubTabData.requirements || []}
        onSelectTargetRow={(row) => setFormulaTargetRow(row)}
        subTabs={bulkStore.subTabs}
        targetAmountCols={currentSubTabData.columns
          .filter((c) => c.id.startsWith("amount_"))
          .map((c) => ({ id: c.id, label: c.label || c.id }))}
        initialTargetAmountColId={formulaTargetColId || swbsBaseColumnId || "amount_1"}
        onApplyFormula={handleApplyFormula}
        onResetFormulaOverride={handleResetFormulaOverride}
        onApplyColumnLinkage={handleApplyColumnLinkage}
      />

      <BulkSpecRatioModal
        isOpen={isSpecRatioModalOpen}
        onClose={() => {
          setIsSpecRatioModalOpen(false);
          setSpecRatioTargetRows([]);
          setSpecRatioSelectedIds([]);
        }}
        targetRows={
          specRatioTargetRows.length > 0
            ? specRatioTargetRows
            : currentSubTabData.requirements?.[0]
            ? [currentSubTabData.requirements[0]]
            : []
        }
        allSelectedIds={specRatioSelectedIds}
        tabDataMap={tabDataMap}
        onApplyRatio={handleApplySpecRatio}
      />

      <BulkAddColumnSetModal
        isOpen={isAddColSetModalOpen}
        onClose={() => setIsAddColSetModalOpen(false)}
        existingAmountCols={currentAmountCols}
        onConfirm={handleConfirmAddColumnSet}
      />

      {/* 5. Analysis Quick Context Menu on Cell or Column Header Right Click */}
      {cellContextMenu &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999999] flex items-center justify-center bg-[rgba(15,23,42,0.65)] backdrop-blur-xs p-3 animate-fade-slide-up"
            onClick={() => setCellContextMenu(null)}
          >
            <div
              className="bulk-cell-context-menu bg-brand-surface border border-brand-outline-variant rounded-2xl shadow-2xl p-5 w-[860px] max-w-[96vw] max-h-[92vh] flex flex-col text-sm text-brand-on-surface"
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center justify-between px-1 border-b border-brand-outline-variant/60 pb-3 mb-3 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center border border-[var(--status-info-border)] shrink-0">
                    <Calculator className="w-4.5 h-4.5" />
                  </div>
                  <div>
                    <span className="font-bold text-brand-on-surface text-base block">
                      [{cellContextMenu.colLabel}] 열 분야별 연동 설정
                    </span>
                    <span className="text-xs text-brand-on-surface-variant font-medium">
                      14개 분야별 세부탭 및 견적금액 열 연동 매핑
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCellContextMenu(null)}
                  className="text-brand-on-surface-variant hover:text-brand-on-surface p-1.5 rounded-lg hover:bg-brand-surface-high cursor-pointer transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Scope Mode Switcher Tabs */}
              <div className="flex p-1 bg-brand-surface-high border border-brand-outline-variant/60 rounded-xl mb-3 text-xs shrink-0 gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setCellContextMenu((prev) => (prev ? { ...prev, scopeMode: "all_fields" } : null))
                  }
                  className={`flex-1 py-2 px-3 rounded-lg font-bold transition-all text-center cursor-pointer flex items-center justify-center gap-1.5 ${
                    cellContextMenu.scopeMode !== "single_field"
                      ? "bg-brand-primary text-accent-on shadow-xs"
                      : "text-brand-on-surface-variant hover:text-brand-on-surface"
                  }`}
                >
                  <Layers className="w-4 h-4" />
                  <span>14개 분야별 개별 연동 (권장)</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCellContextMenu((prev) => (prev ? { ...prev, scopeMode: "single_field" } : null))
                  }
                  className={`flex-1 py-2 px-3 rounded-lg font-bold transition-all text-center cursor-pointer flex items-center justify-center gap-1.5 ${
                    cellContextMenu.scopeMode === "single_field"
                      ? "bg-brand-primary text-accent-on shadow-xs"
                      : "text-brand-on-surface-variant hover:text-brand-on-surface"
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  <span>
                    단일 행 개별 연동 ({cellContextMenu.row?.customColumns?.field || cellContextMenu.row?.title || "선택 행"})
                  </span>
                </button>
              </div>

              {/* Content Body */}
              <div className="overflow-y-auto flex-1 custom-scrollbar pr-0.5 space-y-3 min-h-0">
                {cellContextMenu.scopeMode !== "single_field" ? (
                  /* Mode 1: 14개 분야별 개별 연동 설정 (테이블) */
                  <div className="space-y-3">
                    {/* Top Action & Currency Toolbar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-brand-surface-high/70 border border-brand-outline-variant/60 rounded-xl">
                      {/* Left: Quick Actions */}
                      <div className="flex flex-wrap items-center gap-2">
                        {/* Auto Map All Fields */}
                        <button
                          type="button"
                          onClick={() => {
                            const colIdx = extractQuoteColumnIndex(cellContextMenu.colId, cellContextMenu.colLabel);
                            const nextSelections: Record<string, { tabId: string; colId: string; colLabel: string }> = {};
                            BULK_FIELDS.forEach((f) => {
                              const fTab = bulkStore.subTabs[f.id];
                              const matched = findSubTabColumnForIndex(fTab?.columns || [], fTab?.requirements || [], colIdx);
                              const colId = matched?.colId || (colIdx >= 2 ? `amount_${colIdx}` : "quote_amount");
                              const colObj = getSubTabAvailableColumns(f.id).find((c) => c.id === colId);
                              nextSelections[f.id] = {
                                tabId: f.id,
                                colId,
                                colLabel: colObj?.rawLabel || matched?.colLabel || colId,
                              };
                            });
                            setCellContextMenu((prev) => (prev ? { ...prev, fieldSelections: nextSelections } : null));
                            if (showToast) {
                              showToast(`[${cellContextMenu.colLabel}] 14개 분야별 기본 자동 매핑으로 복원되었습니다.`, "info");
                            }
                          }}
                          className="px-3 py-1.5 bg-brand-surface hover:bg-brand-surface-high text-brand-on-surface border border-brand-outline-variant rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 shadow-xs"
                          title="14개 각 분야별 세부탭에서 견적금액 규칙에 부합하는 열을 자동 탐색하여 매핑합니다"
                        >
                          <RefreshCw className="w-3.5 h-3.5 text-brand-primary" />
                          <span>기본 자동 매핑으로 일괄 복원</span>
                        </button>

                        {/* Set all to quote_amount (기본 1번 견적금액) */}
                        <button
                          type="button"
                          onClick={() => {
                            const nextSelections = { ...cellContextMenu.fieldSelections };
                            BULK_FIELDS.forEach((f) => {
                              const fTab = bulkStore.subTabs[f.id];
                              const matched = findSubTabColumnForIndex(fTab?.columns || [], fTab?.requirements || [], 1);
                              const colId = matched?.colId || "quote_amount";
                              const colObj = getSubTabAvailableColumns(f.id).find((c) => c.id === colId);
                              nextSelections[f.id] = {
                                tabId: f.id,
                                colId,
                                colLabel: colObj?.rawLabel || "견적금액(1)",
                              };
                            });
                            setCellContextMenu((prev) => (prev ? { ...prev, fieldSelections: nextSelections } : null));
                          }}
                          className="px-3 py-1.5 bg-brand-surface hover:bg-brand-surface-high text-brand-on-surface border border-brand-outline-variant rounded-lg text-xs font-semibold transition-colors cursor-pointer shadow-xs"
                          title="14개 모든 분야의 연동 열을 기본 견적금액(1)으로 변경합니다"
                        >
                          <span>기본 견적금액(1)으로 일괄 변경</span>
                        </button>
                      </div>

                      {/* Right: Currency Toggle & Rate Badge */}
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-brand-on-surface flex items-center gap-1">
                          <Coins className="w-3.5 h-3.5 text-[var(--status-warning-fg)]" />
                          <span>표시 화폐:</span>
                        </span>
                        <div className="inline-flex p-0.5 bg-brand-surface rounded-lg border border-brand-outline-variant text-xs">
                          <button
                            type="button"
                            onClick={() =>
                              setCellContextMenu((prev) => (prev ? { ...prev, targetCurrency: "KRW" } : null))
                            }
                            className={`px-2.5 py-1 rounded-md font-bold transition-all cursor-pointer ${
                              (cellContextMenu.targetCurrency || "KRW") === "KRW"
                                ? "bg-brand-primary text-accent-on shadow-xs"
                                : "text-brand-on-surface-variant hover:text-brand-on-surface"
                            }`}
                          >
                            ₩ KRW
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setCellContextMenu((prev) => (prev ? { ...prev, targetCurrency: "USD" } : null))
                            }
                            className={`px-2.5 py-1 rounded-md font-bold transition-all cursor-pointer ${
                              cellContextMenu.targetCurrency === "USD"
                                ? "bg-brand-primary text-accent-on shadow-xs"
                                : "text-brand-on-surface-variant hover:text-brand-on-surface"
                            }`}
                          >
                            $ USD
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* 14 Fields Table */}
                    <div className="border border-brand-outline-variant rounded-xl overflow-hidden bg-brand-surface shadow-xs">
                      <div className="grid grid-cols-12 gap-3 px-3.5 py-2.5 bg-brand-surface-high text-xs font-bold text-brand-on-surface border-b border-brand-outline-variant">
                        <div className="col-span-3">분야 (14개 분야)</div>
                        <div className="col-span-3">연동 세부탭</div>
                        <div className="col-span-3">가져올 견적금액 항목(열)</div>
                        <div className="col-span-3 text-right">실시간 집계 및 환산 금액</div>
                      </div>

                      <div className="max-h-[46vh] overflow-y-auto custom-scrollbar divide-y divide-brand-outline-variant/40">
                        {(() => {
                          const targetCur = cellContextMenu.targetCurrency || "KRW";
                          let totalSum = 0;
                          let totalCount = 0;

                          const rows = BULK_FIELDS.map((f, idx) => {
                            const modalColIdx = extractQuoteColumnIndex(cellContextMenu.colId, cellContextMenu.colLabel);
                            const defaultColFallback = modalColIdx >= 2 ? `amount_${modalColIdx}` : "quote_amount";
                            const sel = cellContextMenu.fieldSelections?.[f.id] || {
                              tabId: f.id,
                              colId: defaultColFallback,
                              colLabel: `견적금액(${modalColIdx})`,
                            };

                            const targetTab = bulkStore.subTabs[sel.tabId];
                            const targetReqs = targetTab?.requirements || [];
                            const targetCols = targetTab?.columns || [];
                            const availCols = getSubTabAvailableColumns(sel.tabId);

                            let fSum = 0;
                            let fCount = 0;
                            targetReqs.forEach((r) => {
                              const amt = getRequirementColumnValue(r, sel.colId, targetCols);
                              fSum += amt;
                              if (amt > 0) fCount++;
                            });

                            // LAW DATA 화폐단위 자동 인식 및 목표 통화로 실시간 변환
                            const sourceCur = detectSubTabCurrency(sel.tabId, sel.colId);
                            const convertedSum = convertCurrencyAmount(fSum, sourceCur, targetCur);

                            totalSum += convertedSum;
                            totalCount += fCount;

                            return (
                              <div
                                key={f.id}
                                className="grid grid-cols-12 gap-3 px-3.5 py-2 items-center hover:bg-brand-surface-high/40 transition-colors text-xs"
                              >
                                {/* 1. Field Name */}
                                <div className="col-span-3 flex items-center gap-2">
                                  <span className="text-xs text-brand-on-surface-variant font-mono font-bold w-5 tabular-nums">
                                    {idx + 1}.
                                  </span>
                                  <span className="font-bold text-brand-on-surface text-sm">{f.name}</span>
                                </div>

                                {/* 2. SubTab Selector */}
                                <div className="col-span-3">
                                  <select
                                    value={sel.tabId}
                                    onChange={(e) => {
                                      const nextTabId = e.target.value;
                                      const targetTab = bulkStore.subTabs[nextTabId];
                                      const colIdx = extractQuoteColumnIndex(cellContextMenu.colId, cellContextMenu.colLabel);
                                      const matched = findSubTabColumnForIndex(targetTab?.columns || [], targetTab?.requirements || [], colIdx);
                                      const nextColId = matched?.colId || (colIdx >= 2 ? `amount_${colIdx}` : "quote_amount");
                                      const colsForTab = getSubTabAvailableColumns(nextTabId);
                                      const colObj = colsForTab.find((c) => c.id === nextColId);

                                      setCellContextMenu((prev) => {
                                        if (!prev) return null;
                                        return {
                                          ...prev,
                                          fieldSelections: {
                                            ...prev.fieldSelections,
                                            [f.id]: {
                                              tabId: nextTabId,
                                              colId: nextColId,
                                              colLabel: colObj?.rawLabel || matched?.colLabel || nextColId,
                                            },
                                          },
                                        };
                                      });
                                    }}
                                    className="w-full px-2.5 py-1.5 bg-brand-surface-high border border-brand-outline-variant rounded-lg text-xs font-semibold text-brand-on-surface focus:outline-none focus:border-brand-primary cursor-pointer"
                                  >
                                    {BULK_FIELDS.map((tabF) => (
                                      <option key={tabF.id} value={tabF.id}>
                                        {tabF.name} 세부탭
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                {/* 3. Column Selector for this field */}
                                <div className="col-span-3">
                                  <select
                                    value={sel.colId}
                                    onChange={(e) => {
                                      const nextColId = e.target.value;
                                      const colObj = availCols.find((c) => c.id === nextColId);
                                      setCellContextMenu((prev) => {
                                        if (!prev) return null;
                                        return {
                                          ...prev,
                                          fieldSelections: {
                                            ...prev.fieldSelections,
                                            [f.id]: {
                                              ...sel,
                                              colId: nextColId,
                                              colLabel: colObj?.rawLabel || nextColId,
                                            },
                                          },
                                        };
                                      });
                                    }}
                                    className="w-full px-2.5 py-1.5 bg-brand-surface-high border border-brand-outline-variant rounded-lg text-xs font-bold text-brand-on-surface focus:outline-none focus:border-brand-primary cursor-pointer truncate"
                                  >
                                    {availCols.map((col) => (
                                      <option key={col.id} value={col.id}>
                                        {col.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                {/* 4. Live calculated & converted sum */}
                                <div className="col-span-3 num-cell">
                                  <span className="font-mono font-bold text-[var(--status-success-fg)] block text-sm num-cell">
                                    {targetCur === "USD"
                                      ? `$${Math.round(convertedSum).toLocaleString()}`
                                      : `₩${Math.round(convertedSum).toLocaleString()}원`}
                                  </span>
                                  <div className="flex items-center justify-end gap-1.5 mt-0.5">
                                    <span
                                      className={`type-caption px-1.5 py-0.2 rounded font-mono font-semibold ${
                                        sourceCur === "USD"
                                          ? "bg-[var(--status-info-soft-bg)] text-[var(--status-info-fg)] border border-[var(--status-info-border)]"
                                          : "bg-[var(--status-success-soft-bg)] text-[var(--status-success-fg)] border border-[var(--status-success-border)]"
                                      }`}
                                    >
                                      LAW: {sourceCur}
                                    </span>
                                    {sourceCur !== targetCur && (
                                      <span className="type-caption px-1.5 py-0.2 rounded bg-[var(--status-warning-soft-bg)] text-[var(--status-warning-fg)] border border-[var(--status-warning-border)] font-semibold">
                                        환산됨
                                      </span>
                                    )}
                                    <span className="text-xs text-brand-on-surface-variant font-mono tabular-nums">
                                      ({fCount}개)
                                    </span>
                                  </div>
                                </div>
                              </div>
                            );
                          });

                          return (
                            <>
                              {rows}
                              {/* Total Bar */}
                              <div className="sticky bottom-0 bg-brand-surface-high border-t-2 border-brand-outline px-4 py-3 flex items-center justify-between font-bold z-10 shadow-xs">
                                <span className="text-brand-on-surface flex items-center gap-2 text-sm">
                                  <Layers className="w-4 h-4 text-brand-primary" />
                                  <span>14개 분야 총 합계 ({targetCur}):</span>
                                </span>
                                <div className="text-right flex items-center gap-2">
                                  <span className="text-[var(--status-success-fg)] font-mono font-bold text-base num-cell">
                                    {targetCur === "USD"
                                      ? `$${Math.round(totalSum).toLocaleString()}`
                                      : `₩${Math.round(totalSum).toLocaleString()}원`}
                                  </span>
                                  <span className="text-xs text-brand-on-surface-variant font-normal font-mono tabular-nums">
                                    ({totalCount}개 품목)
                                  </span>
                                </div>
                              </div>
                            </>
                          );
                        })()}
                      </div>
                    </div>

                    {/* Bottom Action Buttons */}
                    <div className="flex items-center justify-between gap-3 pt-2">
                      <div className="flex items-center gap-2">
                        {/* Always available Reset Button */}
                        <button
                          type="button"
                          onClick={() => {
                            handleResetColumnLinkage(cellContextMenu.colId);
                            setCellContextMenu(null);
                          }}
                          className="py-2 px-3.5 bg-[var(--status-warning-soft-bg)] hover:opacity-90 text-[var(--status-warning-fg)] border border-[var(--status-warning-border)] rounded-xl flex items-center gap-1.5 type-control font-bold transition-colors cursor-pointer"
                          title="열 연동 설정을 초기화하고 기본 자동 매핑 규칙으로 복원합니다"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>기본 자동 매핑 규칙으로 초기화</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setCellContextMenu(null)}
                          className="py-2 px-4 bg-brand-surface-high hover:bg-brand-surface text-brand-on-surface border border-brand-outline-variant rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                        >
                          취소
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            handleApplyFieldSelections(
                              cellContextMenu.colId,
                              cellContextMenu.fieldSelections,
                              cellContextMenu.targetCurrency || "KRW"
                            );
                            setCellContextMenu(null);
                          }}
                          className="py-2 px-5 bg-brand-primary hover:bg-brand-primary/90 text-accent-on rounded-xl text-xs font-bold transition-all cursor-pointer shadow-md flex items-center gap-1.5"
                        >
                          <Check className="w-4 h-4" />
                          <span>14개 분야별 연동 및 화폐({cellContextMenu.targetCurrency || "KRW"}) 저장</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* Mode 2: 현재 행만 개별 연동 */
                  <div className="space-y-3">
                    <div className="p-3 bg-brand-surface-high/70 border border-brand-outline-variant/60 rounded-xl text-xs leading-relaxed text-brand-on-surface flex items-center justify-between">
                      <span>
                        현재 선택된 [<strong>{cellContextMenu.row?.customColumns?.field || cellContextMenu.row?.title || "선체"}</strong>] 행에 대해서만 특정 세부탭 및 견적금액 항목을 지정합니다.
                      </span>
                      {cellContextMenu.row?.customColumns?.source_overrides?.[cellContextMenu.colId] && (
                        <button
                          type="button"
                          onClick={() => {
                            if (cellContextMenu.row?.id) {
                              handleResetFormulaOverride(cellContextMenu.row.id, cellContextMenu.colId);
                            }
                            setCellContextMenu(null);
                          }}
                          className="py-1.5 px-2.5 bg-[var(--status-warning-soft-bg)] hover:opacity-90 text-[var(--status-warning-fg)] border border-[var(--status-warning-border)] rounded-lg flex items-center gap-1 type-control font-bold transition-colors cursor-pointer shrink-0"
                          title="이 행의 수동 지정을 해제하고 기본 자동 매핑으로 복원합니다"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>이 행 수동 설정 초기화</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      {/* 1. 세부탭 선택 */}
                      <div>
                        <label className="block text-xs font-bold text-brand-on-surface-variant mb-1.5 flex items-center gap-1">
                          <Layers className="w-3.5 h-3.5 text-brand-primary" />
                          <span>1. 연동할 세부탭 선택</span>
                        </label>
                        <select
                          value={cellContextMenu.selectedTabId}
                          onChange={(e) => {
                            const newTabId = e.target.value;
                            const targetSubTab = bulkStore.subTabs[newTabId];
                            const targetCols = targetSubTab?.columns || [];
                            const targetReqs = targetSubTab?.requirements || [];
                            const colIdx = parseInt(cellContextMenu.colId.replace(/[^\d]/g, ""), 10) || parseInt((cellContextMenu.colLabel || "").replace(/[^\d]/g, ""), 10) || 1;
                            const matched = findSubTabColumnForIndex(targetCols, targetReqs, colIdx);
                            const defaultColFallback = colIdx >= 2 ? `amount_${colIdx}` : "quote_amount";
                            const nextColId = matched?.colId || defaultColFallback;

                            setCellContextMenu((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    selectedTabId: newTabId,
                                    selectedColId: nextColId,
                                  }
                                : null
                            );
                          }}
                          className="w-full px-3 py-2 bg-brand-surface-high border border-brand-outline-variant rounded-xl text-xs font-semibold text-brand-on-surface focus:outline-none focus:border-brand-primary cursor-pointer"
                        >
                          {BULK_FIELDS.map((f, idx) => (
                            <option key={f.id} value={f.id}>
                              {idx + 1}. {f.name} (품목 {bulkStore.subTabs[f.id]?.requirements?.length || 0}개)
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* 2. 금액 열 선택 */}
                      <div>
                        <label className="block text-xs font-bold text-brand-on-surface-variant mb-1.5 flex items-center gap-1">
                          <Calculator className="w-3.5 h-3.5 text-[var(--status-success-fg)]" />
                          <span>2. 가져올 견적금액 항목(열) 선택</span>
                        </label>
                        {(() => {
                          const targetSubTab = bulkStore.subTabs[cellContextMenu.selectedTabId];
                          const rawCols = targetSubTab?.columns || [];
                          const reqs = targetSubTab?.requirements || [];

                          const colMap = new Map<string, { id: string; label: string }>();
                          rawCols.forEach((c: any) => {
                            if (c && c.id && !["checkbox", "checkbox_multi", "button", "status"].includes(c.type)) {
                              colMap.set(c.id, {
                                id: c.id,
                                label: `${c.label || c.id} ${c.type === "number" ? "(숫자)" : c.isCustom ? "(커스텀)" : ""}`,
                              });
                            }
                          });

                          reqs.forEach((r: any) => {
                            if (r && r.customColumns) {
                              Object.keys(r.customColumns).forEach((k) => {
                                if (!colMap.has(k) && !["swbs_code", "source_terms", "source_tab_mode", "source_tab_id", "source_amount_col_id", "source_overrides"].includes(k)) {
                                  colMap.set(k, { id: k, label: `${k} (커스텀 열)` });
                                }
                              });
                            }
                          });

                          const allColsList = Array.from(colMap.values());
                          const modalColIdx = parseInt(cellContextMenu.colId.replace(/[^\d]/g, ""), 10) || parseInt((cellContextMenu.colLabel || "").replace(/[^\d]/g, ""), 10) || 1;
                          const fallbackColId = modalColIdx >= 2 ? `amount_${modalColIdx}` : "quote_amount";
                          if (!allColsList.some((c) => c.id === fallbackColId || c.label.includes(`견적금액(${modalColIdx})`))) {
                            colMap.set(fallbackColId, { id: fallbackColId, label: `견적금액(${modalColIdx})` });
                          }
                          if (!allColsList.some((c) => c.id === "quote_amount" || c.label.includes("견적금액(1)"))) {
                            colMap.set("quote_amount", { id: "quote_amount", label: "견적금액(1) (기본)" });
                          }
                          if (!allColsList.some((c) => c.id === "amount_2" || c.label.includes("견적금액(2)"))) {
                            colMap.set("amount_2", { id: "amount_2", label: "견적금액(2) (비교견적)" });
                          }

                          const allCols = Array.from(colMap.values());

                          return (
                            <select
                              value={cellContextMenu.selectedColId}
                              onChange={(e) => {
                                const newColId = e.target.value;
                                setCellContextMenu((prev) =>
                                  prev ? { ...prev, selectedColId: newColId } : null
                                );
                              }}
                              className="w-full px-3 py-2 bg-brand-surface-high border border-brand-outline-variant rounded-xl text-xs font-semibold text-brand-on-surface focus:outline-none focus:border-brand-primary cursor-pointer"
                            >
                              {allCols.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.label}
                                </option>
                              ))}
                            </select>
                          );
                        })()}
                      </div>
                    </div>

                    {/* 3. 단일 행 실시간 미리보기 & 적용 */}
                    {(() => {
                      const targetSubTab = bulkStore.subTabs[cellContextMenu.selectedTabId];
                      const targetReqs = targetSubTab?.requirements || [];
                      const targetCols = targetSubTab?.columns || [];
                      const activeColId = cellContextMenu.selectedColId || "quote_amount";

                      let sumAmt = 0;
                      let sumConv = 0;
                      let quoteCount = 0;
                      const swbsSums: Record<string, number> = { swbs_100: 0, swbs_200: 0, swbs_300: 0, swbs_400: 0, swbs_500: 0, swbs_600: 0, swbs_700: 0 };

                      targetReqs.forEach((r) => {
                        const amt = getRequirementColumnValue(r, activeColId, targetCols);
                        const mQty = parseNum(r.customColumns?.material_qty ?? r.customColumns?.["물량(재료비)"] ?? r.customColumns?.quantity ?? r.customColumns?.["물량"]);
                        const qPrice = parseNum(r.customColumns?.quote_price ?? r.customColumns?.["견적 단가"] ?? r.customColumns?.["견적단가"] ?? r.customColumns?.base_price ?? r.customColumns?.["기준단가"]);
                        const conv = mQty * qPrice;
                        const swbs = String(r.customColumns?.swbs_code || r.customColumns?.swbs || r.customColumns?.["swbs code"] || "");
                        sumAmt += amt;
                        sumConv += conv;
                        if (amt > 0) quoteCount++;
                        if (swbs.startsWith("1")) swbsSums.swbs_100 += amt;
                        else if (swbs.startsWith("2")) swbsSums.swbs_200 += amt;
                        else if (swbs.startsWith("3")) swbsSums.swbs_300 += amt;
                        else if (swbs.startsWith("4")) swbsSums.swbs_400 += amt;
                        else if (swbs.startsWith("5")) swbsSums.swbs_500 += amt;
                        else if (swbs.startsWith("6")) swbsSums.swbs_600 += amt;
                        else if (swbs.startsWith("7")) swbsSums.swbs_700 += amt;
                      });

                      const sourceCur = detectSubTabCurrency(cellContextMenu.selectedTabId, activeColId);
                      const targetCur = cellContextMenu.targetCurrency || "KRW";
                      const convertedAmt = convertCurrencyAmount(sumAmt, sourceCur, targetCur);
                      const convertedConv = convertCurrencyAmount(sumConv, sourceCur, targetCur);
                      const finalAmt = targetCur === "USD" ? Math.round(convertedAmt * 100) / 100 : Math.round(convertedAmt);

                      const tabName = BULK_FIELDS.find((f) => f.id === cellContextMenu.selectedTabId)?.name || cellContextMenu.selectedTabId;

                      return (
                        <div className="space-y-3">
                          <div className="p-3 bg-brand-surface-high/80 border border-brand-outline-variant/60 rounded-xl text-xs">
                            <div className="flex justify-between items-center text-brand-on-surface-variant mb-1.5">
                              <span>연동 대상 세부 분야:</span>
                              <span className="font-bold text-brand-on-surface text-sm">{tabName}</span>
                            </div>
                            <div className="flex justify-between items-center pt-1.5 border-t border-brand-outline-variant/40">
                              <span className="font-semibold text-[var(--status-success-fg)]">집계 합계 ({targetCur}):</span>
                              <div className="num-cell">
                                <span className="font-bold text-[var(--status-success-fg)] font-mono text-base block num-cell">
                                  {targetCur === "USD"
                                    ? `$${Math.round(finalAmt).toLocaleString()}`
                                    : `₩${Math.round(finalAmt).toLocaleString()}원`}
                                </span>
                                <span className="text-xs text-brand-on-surface-variant font-mono tabular-nums">
                                  (LAW: {sourceCur}{sourceCur !== targetCur ? ` → ${targetCur}` : ""}, {quoteCount}개)
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                const targetRowId = cellContextMenu.row?.id || "REQ-001";
                                handleApplyFormula(
                                  targetRowId,
                                  {
                                    amount: finalAmt,
                                    converted_amount: Math.round(convertedConv),
                                    swbsSums,
                                    sourceMode: "single",
                                    sourceTabId: cellContextMenu.selectedTabId,
                                    sourceAmountColId: activeColId,
                                    remarks: `${quoteCount}개${sourceCur !== targetCur ? ` (${sourceCur}→${targetCur})` : ""}`,
                                  },
                                  cellContextMenu.colId || "amount_1"
                                );
                                setCellContextMenu(null);
                              }}
                              className="flex-1 py-2.5 px-4 bg-brand-primary hover:bg-brand-primary/90 text-accent-on rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs flex items-center justify-center gap-1.5"
                            >
                              <Check className="w-4 h-4" />
                              <span>현재 행만 개별 적용 ({targetCur})</span>
                            </button>
                          </div>
                        </div>
                      );
                    })()}

                    {/* 4. Detailed Formula Modal Button */}
                    <div className="pt-2 border-t border-brand-outline-variant/40">
                      <button
                        type="button"
                        onClick={() => {
                          setFormulaTargetRow(cellContextMenu.row || currentSubTabData.requirements?.[0] || null);
                          setFormulaTargetColId(cellContextMenu.colId || "amount_1");
                          setIsFormulaModalOpen(true);
                          setCellContextMenu(null);
                        }}
                        className="w-full py-2.5 px-4 bg-[var(--surface-subtle)] hover:bg-[var(--sys-surface-raised)] text-[var(--fg-primary)] border border-[var(--border-default)] rounded-xl flex items-center justify-center gap-1.5 type-control font-bold transition-colors cursor-pointer"
                      >
                        <Calculator className="w-4 h-4 text-[var(--accent)]" />
                        <span>상세 수식 설정 (단일 / 다중 +/- 수식)...</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {isExcelComSyncOpen && (
        <ExcelSmartSyncModal
          isOpen={isExcelComSyncOpen}
          onClose={() => setIsExcelComSyncOpen(false)}
          tabId="bulk_analysis"
          tabLabel="벌크재 분석 (15개 시트 통합)"
          sheetTargets={(() => {
            const resolvedMap = buildResolvedSubTabsForExport();
            return BULK_SUB_TABS.map((sub, idx) => {
              const subData = resolvedMap[sub.id] || { columns: [], requirements: [] };
              return {
                subTabId: sub.id,
                sheetName: `${String(idx).padStart(2, "0")}.${sub.name}`.slice(0, 31),
                columns: subData.columns || [],
                requirements: subData.requirements || [],
              };
            });
          })()}
          onApplyMergedSheets={(mergedMap, summaryText) => {
            onUpdateTabData(tabId, (prev) => {
              const prevSubTabs = prev.subTabs || bulkStore.subTabs;
              const nextSubTabs = { ...prevSubTabs };
              Object.entries(mergedMap).forEach(([sId, nextReqs]) => {
                if (sId === "analysis") {
                  // 00.분석 시트에서 금액(amount_1, amount_2 등)이나 비고(remarks)를 엑셀에서 직접 수정한 경우
                  // 재계산 시 덮어써지지 않도록 source_overrides(manual)에도 안전하게 기록
                  const prevAnalysis = nextSubTabs.analysis || {
                    columns: computedAnalysisData.columns,
                    requirements: computedAnalysisData.requirements,
                  };
                  const patchedAnalysisReqs = nextReqs.map((r) => {
                    const origReq = (computedAnalysisData.requirements || []).find(
                      (or) =>
                        or.id === r.id ||
                        (or.customColumns?.field &&
                          or.customColumns.field === r.customColumns?.field)
                    );
                    const nextCustom: Record<string, any> = { ...(r.customColumns || {}) };
                    const overrides: Record<string, any> = {
                      ...(nextCustom.source_overrides || {}),
                    };

                    Object.keys(nextCustom).forEach((k) => {
                      if (
                        k.startsWith("amount_") &&
                        k !== "amount_diff" &&
                        !k.includes("diff")
                      ) {
                        const oldVal = parseNum(origReq?.customColumns?.[k]);
                        const newVal = parseNum(nextCustom[k]);
                        if (Math.abs(oldVal - newVal) >= 1) {
                          overrides[k] = {
                            ...(overrides[k] || {}),
                            mode: "manual",
                            amount: newVal,
                            sourceMode: "manual",
                            manualAmount: newVal,
                          };
                        }
                      }
                    });

                    nextCustom.source_overrides = overrides;
                    return {
                      ...r,
                      customColumns: nextCustom,
                    };
                  });

                  nextSubTabs.analysis = {
                    ...prevAnalysis,
                    requirements: patchedAnalysisReqs,
                  };
                } else if (nextSubTabs[sId]) {
                  nextSubTabs[sId] = {
                    ...nextSubTabs[sId],
                    requirements: nextReqs,
                  };
                } else {
                  nextSubTabs[sId] = {
                    columns: BULK_FIELD_COLUMNS,
                    requirements: nextReqs,
                  };
                }
              });
              return {
                ...prev,
                subTabs: nextSubTabs,
                ...(mergedMap.analysis
                  ? { requirements: nextSubTabs.analysis.requirements }
                  : {}),
              };
            });
            showToast?.(`벌크재 엑셀 COM 3-Way 스마트 병합 완료 (${summaryText})`, "success");
          }}
          assigneesPool={assigneesPool}
          dbPath={dbPath}
          activeLocks={activeLocks}
          showToast={showToast}
        />
      )}
    </div>
  );
}
