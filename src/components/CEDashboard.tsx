import React, { useState, useMemo, useEffect, useRef } from "react";
import { Requirement, Column } from "../types";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
  CartesianGrid,
  Legend,
  Label,
} from "recharts";
import { createPortal } from "react-dom";
import { resolveColumnValue } from "./Spreadsheet";
import { useIsLightMode, adaptBgColorForTheme } from "../utils/themeColorAdapter";
import {
  Download,
  EyeOff,
  Eye,
  GripVertical,
  GripHorizontal,
  AlignJustify,
  Type,
  Settings,
  Plus,
  Trash2,
  DollarSign,
  Layers,
  Home,
  Globe,
  CheckCircle,
  X,
  Copy,
  Check,
  Edit3,
  SlidersHorizontal,
  RefreshCw,
  Table as TableIcon,
  BarChart3,
  PieChart as PieIcon,
  Activity,
  ArrowUpDown,
  ArrowRightLeft,
  FileSpreadsheet,
  Filter,
  Sparkles,
} from "lucide-react";
import { BULK_FIELDS } from "./bulk/bulkData";

export interface SummaryGroupItem {
  id: string;
  name: string;
  sourceFields: string[];
}

export const DEFAULT_SUMMARY_GROUPS: SummaryGroupItem[] = [
  { id: "grp_hull", name: "선체", sourceFields: ["선체"] },
  { id: "grp_paint", name: "도장", sourceFields: ["방식", "도장"] },
  { id: "grp_engine", name: "기장", sourceFields: ["기장장비", "기장"] },
  { id: "grp_aux", name: "보기", sourceFields: ["기장철의장", "보기"] },
  { id: "grp_outfitting", name: "선장", sourceFields: ["선장"] },
  { id: "grp_cabin", name: "선실", sourceFields: ["선실"] },
  { id: "grp_hvac", name: "공조", sourceFields: ["공조"] },
  { id: "grp_pipe", name: "배관", sourceFields: ["선장배관", "기장배관", "시스템"] },
  { id: "grp_elec", name: "전장", sourceFields: ["전장", "장치"] },
  { id: "grp_control", name: "제어", sourceFields: ["제어"] },
  { id: "grp_nav", name: "항통", sourceFields: ["항통"] },
  { id: "grp_weapon", name: "무장", sourceFields: ["무장"] },
  { id: "grp_goods", name: "함수품", sourceFields: ["함수품"] },
];

interface CEDashboardProps {
  requirements: Requirement[];
  columns: Column[];
  tabDataMap: Record<string, any>;
  tabs: any[];
  configs: any[];
  onConfigChange: (index: number, newConfig: any) => void;
  onConfigsChange?: (newConfigs: any[]) => void;
  onImportFullData?: (data: { configs?: any[]; requirements?: any[]; columns?: any[] }) => void;
  quoteExchangeRates?: any;
  onQuoteExchangeRatesChange?: (newRates: any) => void;
}

const COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
];

function formatNumber(num: number) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(num);
}

// 2줄 헤더 렌더러 (1줄: 견적금액(~~) 기본 폰트, 2줄: 나머지 텍스트 1/2 축소 가운데 정렬)
export function renderTwoLineHeader(fullText: string, fallbackSubtext?: string) {
  if (!fullText) return null;

  // 줄바꿈이 명시적으로 들어있는 경우
  if (fullText.includes("\n")) {
    const parts = fullText.split("\n");
    return (
      <div className="flex flex-col items-center justify-center text-center leading-tight py-0.5 select-none">
        <span className="font-bold text-xs">{parts[0]}</span>
        <span className="type-caption text-brand-on-surface-variant font-medium tracking-tight truncate max-w-full">
          {parts.slice(1).join(" ")}
        </span>
      </div>
    );
  }

  // 견적금액(N) 또는 견적금액으로 시작하는 경우
  const amtMatch = fullText.match(/^(견적금액(?:\s*\([^)]*\))?)\s*(.*)$/);
  if (amtMatch && amtMatch[1]) {
    const mainTitle = amtMatch[1].trim();
    const subTitle = (amtMatch[2] || fallbackSubtext || "").trim();
    return (
      <div className="flex flex-col items-center justify-center text-center leading-tight py-0.5 select-none">
        <span className="font-bold text-xs">{mainTitle}</span>
        {subTitle && (
          <span className="type-caption text-brand-on-surface-variant font-medium tracking-tight truncate max-w-full">
            {subTitle}
          </span>
        )}
      </div>
    );
  }

  // 괄호가 포함된 경우: 예: "비율 (%)" 또는 "차이 (Diff)"
  const parenMatch = fullText.match(/^([^(]+)\s*\((.+)\)$/);
  if (parenMatch && parenMatch[1]) {
    return (
      <div className="flex flex-col items-center justify-center text-center leading-tight py-0.5 select-none">
        <span className="font-bold text-xs">{parenMatch[1].trim()}</span>
        <span className="type-caption text-brand-on-surface-variant font-medium tracking-tight">
          ({parenMatch[2].trim()})
        </span>
      </div>
    );
  }

  if (fallbackSubtext) {
    return (
      <div className="flex flex-col items-center justify-center text-center leading-tight py-0.5 select-none">
        <span className="font-bold text-xs">{fullText}</span>
        <span className="type-caption text-brand-on-surface-variant font-medium tracking-tight">
          {fallbackSubtext}
        </span>
      </div>
    );
  }

  return <div className="text-center font-bold text-xs">{fullText}</div>;
}

export default function CEDashboard({
  requirements,
  columns,
  tabDataMap,
  tabs,
  configs = [],
  onConfigChange,
  onConfigsChange,
  quoteExchangeRates,
}: CEDashboardProps) {
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    index: number;
  } | null>(null);
  const [contextMenuPos, setContextMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [reasonPopup, setReasonPopup] = useState<{ x: number; y: number; text: string; rowName: string; panelIndex?: number } | null>(null);
  const [headerMenu, setHeaderMenu] = useState<{ x: number; y: number } | null>(null);
  const [resizingCol, setResizingCol] = useState<{ id: string; startX: number; currentX?: number; startWidth: number; panelIndex: number } | null>(null);
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [draggedSummaryIdx, setDraggedSummaryIdx] = useState<{ panelIndex: number; rowIndex: number } | null>(null);

  const [bulkKpiCurrency, setBulkKpiCurrency] = useState<"KRW" | "USD">("USD");
  const isLightMode = useIsLightMode();
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [summaryEditModal, setSummaryEditModal] = useState<{ isOpen: boolean; panelIndex: number }>({ isOpen: false, panelIndex: 0 });
  const [editingHeader, setEditingHeader] = useState<{ panelIndex: number; colKey: string; currentText: string } | null>(null);
  const [topColContextMenu, setTopColContextMenu] = useState<{
    x: number;
    y: number;
    panelIndex: number;
    colKey: string;
    extraColId?: string;
  } | null>(null);
  const [kpiCardContextMenu, setKpiCardContextMenu] = useState<{
    x: number;
    y: number;
    card: any;
  } | null>(null);
  const [draggedTopCol, setDraggedTopCol] = useState<{ panelIndex: number; colKey: string } | null>(null);

  const [localColWidths, setLocalColWidths] = useState<Record<number, Record<string, number>>>({});
  const resizingColRef = useRef<{ id: string; startX: number; startWidth: number; panelIndex: number } | null>(null);
  const currentWidthRef = useRef<number>(0);

  useEffect(() => {
    const map: Record<number, Record<string, number>> = {};
    configs.forEach((cfg, pIdx) => {
      if (cfg?.colWidths) {
        map[pIdx] = { ...cfg.colWidths };
      }
    });
    setLocalColWidths(map);
  }, [configs]);

  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => setToastMessage(null), 2500);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  const copyTableToExcel = (tableData: {
    title: string;
    headers: string[];
    rows: Array<Array<string | number>>;
    footer?: Array<string | number>;
  }) => {
    try {
      const lines: string[] = [];
      lines.push(tableData.headers.join("\t"));
      tableData.rows.forEach((row) => {
        lines.push(
          row
            .map((cell) => {
              let s = String(cell ?? "").replace(/\t/g, " ").replace(/\n/g, " ");
              s = s.replace(/▲\s*/g, "+").replace(/▼\s*/g, "-");
              return s;
            })
            .join("\t")
        );
      });
      if (tableData.footer) {
        lines.push(
          tableData.footer
            .map((cell) => {
              let s = String(cell ?? "").replace(/\t/g, " ").replace(/\n/g, " ");
              s = s.replace(/▲\s*/g, "+").replace(/▼\s*/g, "-");
              return s;
            })
            .join("\t")
        );
      }
      const tsv = lines.join("\n");
      navigator.clipboard
        .writeText(tsv)
        .then(() => {
          setToastMessage(`[${tableData.title}] 데이터가 클립보드에 복사되었습니다. (엑셀 붙여넣기 가능)`);
        })
        .catch(() => {
          setToastMessage(`[${tableData.title}] 클립보드 복사에 실패했습니다.`);
        });
    } catch (e) {
      console.error(e);
    }
  };

  const mainConfig = configs[0] || {};
  const layoutCount = mainConfig.layoutCount || 2;
  const showReasons = mainConfig.showReasons !== false;
  const isSingleLineReason = mainConfig.isSingleLineReason === true;

  const isBulkAnalysis = useMemo(() => {
    return columns.some(
      (c) => c.id === "field" || c.id.startsWith("swbs_") || c.id.startsWith("amount_") || c.id === "amount_diff" || c.id === "remarks"
    );
  }, [columns]);

  const exchangeRates = useMemo(() => {
    if (quoteExchangeRates) return quoteExchangeRates;
    return {
      USD_KRW: 1340,
      USD_EUR: 1.16,
      USD_JPY: 159,
      USD_GBP: 1.30,
      KRW: 1340,
      USD: 1340,
    };
  }, [quoteExchangeRates]);

  const availableAmountCols = useMemo(() => {
    const candidateCols = columns.filter(
      (c) =>
        c.id !== "checkbox" &&
        c.id !== "index" &&
        c.id !== "id" &&
        c.id !== "amount_diff" &&
        !c.id.includes("diff") &&
        !c.id.startsWith("swbs_") &&
        !c.id.startsWith("ratio_") &&
        !c.label?.includes("비율")
    );
    return candidateCols.length > 0
      ? candidateCols
      : columns.filter((c) => c.id !== "checkbox" && c.id !== "index");
  }, [columns]);

  const isColumnKrw = (col: any): boolean => {
    if (!col) return isBulkAnalysis;
    if (
      col.currencyUnit === "USD" ||
      (col.type as any) === "currency_usd" ||
      col.label?.includes("달러") ||
      col.label?.includes("($)")
    ) {
      return false;
    }
    if (
      col.currencyUnit === "KRW" ||
      (col.type as any) === "currency_krw" ||
      col.label?.includes("원화") ||
      col.label?.includes("(원)")
    ) {
      return true;
    }
    return isBulkAnalysis;
  };

  const amountColTotals = useMemo(() => {
    const usdRate = exchangeRates?.USD_KRW || exchangeRates?.USD || exchangeRates?.KRW || 1340;
    const totals: Record<string, { krw: number; usd: number; label: string }> = {};

    availableAmountCols.forEach((col) => {
      let sumVal = 0;
      requirements.forEach((req: any) => {
        const raw = resolveColumnValue(req, col.id, columns, tabDataMap, tabs, exchangeRates);
        const val = Number(String(raw || "0").replace(/[^0-9.-]+/g, "")) || 0;
        sumVal += val;
      });
      const isExplicitKrw = isColumnKrw(col);
      totals[col.id] = {
        usd: isExplicitKrw ? Math.round((sumVal / usdRate) * 100) / 100 : Math.round(sumVal * 100) / 100,
        krw: isExplicitKrw ? Math.round(sumVal) : Math.round(sumVal * usdRate),
        label: col.label || col.id,
      };
    });
    return totals;
  }, [availableAmountCols, requirements, columns, tabDataMap, tabs, exchangeRates, isBulkAnalysis]);

  const kpiCards = useMemo(() => {
    if (mainConfig.customKpiCards && Array.isArray(mainConfig.customKpiCards) && mainConfig.customKpiCards.length > 0) {
      return mainConfig.customKpiCards;
    }
    const defaultCards: Array<{
      id: string;
      type: "amount" | "diff";
      colId?: string;
      baseColId?: string;
      compareColId?: string;
      label?: string;
    }> = [];

    availableAmountCols.forEach((c) => {
      defaultCards.push({
        id: `kpi-${c.id}`,
        type: "amount",
        colId: c.id,
        label: c.label || c.id,
      });
    });

    if (availableAmountCols.length >= 2) {
      defaultCards.push({
        id: `kpi-diff-default`,
        type: "diff",
        baseColId: availableAmountCols[0].id,
        compareColId: availableAmountCols[1].id,
        label: "견적금액 차이",
      });
    }

    return defaultCards;
  }, [mainConfig.customKpiCards, availableAmountCols]);

  const handleUpdateKpiCard = (cardId: string, updates: any) => {
    const updated = kpiCards.map((c: any) => (c.id === cardId ? { ...c, ...updates } : c));
    updateConfig(0, { customKpiCards: updated });
  };

  const handleAddKpiCard = (type: "amount" | "diff", colId?: string) => {
    const newId = `kpi-${Date.now()}`;
    const newCard =
      type === "amount"
        ? {
            id: newId,
            type: "amount",
            colId: colId || availableAmountCols[0]?.id || "amount_1",
            label: availableAmountCols.find((c) => c.id === colId)?.label || colId,
          }
        : {
            id: newId,
            type: "diff",
            baseColId: availableAmountCols[0]?.id || "amount_1",
            compareColId: availableAmountCols[1]?.id || availableAmountCols[0]?.id || "amount_2",
            label: "견적금액 차이",
          };
    updateConfig(0, { customKpiCards: [...kpiCards, newCard] });
  };

  const handleDeleteKpiCard = (cardId: string) => {
    const updated = kpiCards.filter((c: any) => c.id !== cardId);
    updateConfig(0, { customKpiCards: updated });
  };

  const bulkCurSym = useMemo(() => {
    if (bulkKpiCurrency === "USD") return "$ ";
    if (bulkKpiCurrency === "KRW") return "₩ ";
    const sumCol = columns.find((c) => c.id === (mainConfig.topUsdColId || "amount_1" || "amount_quote"));
    if (sumCol?.currencyUnit === "KRW" || (sumCol?.type as any) === "currency_krw") return "₩ ";
    return "$ "; // CE 대시보드탭 기본 통화는 달러($) 우선 적용
  }, [columns, mainConfig.topUsdColId, bulkKpiCurrency]);

  const updateConfig = (panelIndex: number, updates: any) => {
    const newConfig = { ...(configs[panelIndex] || {}), ...updates };
    onConfigChange(panelIndex, newConfig);
  };

  const handleContextMenu = (e: React.MouseEvent, index: number) => {
    e.preventDefault();
    const initX = Math.max(10, Math.min(e.clientX, window.innerWidth - 640));
    const initY = Math.max(10, Math.min(e.clientY, window.innerHeight - 560));
    setContextMenu({ x: initX, y: initY, index });
    setContextMenuPos({ x: initX, y: initY });
  };

  const closeMenu = () => {
    setContextMenu(null);
    setContextMenuPos(null);
  };

  const [widgetFilterOpenIndex, setWidgetFilterOpenIndex] = useState<number | null>(null);
  const [editingKpiCardId, setEditingKpiCardId] = useState<string | null>(null);
  const [editingKpiCardTitle, setEditingKpiCardTitle] = useState<string>("");
  const [activeWidgetFilter, setActiveWidgetFilter] = useState<{
    panelIndex: number;
    value: string;
    label: string;
  } | null>(null);
  const [summaryModalPos, setSummaryModalPos] = useState<{ x: number; y: number } | null>(null);
  const [draggingModal, setDraggingModal] = useState<{
    type: "contextMenu" | "reason" | "summary";
    startX: number;
    startY: number;
    initX: number;
    initY: number;
  } | null>(null);

  useEffect(() => {
    if (!draggingModal) return;

    const handleMouseMove = (e: MouseEvent) => {
      const dx = e.clientX - draggingModal.startX;
      const dy = e.clientY - draggingModal.startY;
      const newX = Math.max(10, Math.min(window.innerWidth - 100, draggingModal.initX + dx));
      const newY = Math.max(10, Math.min(window.innerHeight - 80, draggingModal.initY + dy));

      if (draggingModal.type === "contextMenu") {
        setContextMenuPos({ x: newX, y: newY });
      } else if (draggingModal.type === "reason") {
        setReasonPopup((prev) => (prev ? { ...prev, x: newX, y: newY } : null));
      } else if (draggingModal.type === "summary") {
        setSummaryModalPos({ x: newX, y: newY });
      }
    };

    const handleMouseUp = () => {
      setDraggingModal(null);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [draggingModal]);

  useEffect(() => {
    if (contextMenu || reasonPopup || headerMenu || widgetFilterOpenIndex !== null || topColContextMenu !== null || kpiCardContextMenu !== null) {
      const handleClickOutside = (e: MouseEvent) => {
        const target = e.target as HTMLElement;
        if (
          target.closest(".context-menu-modal") ||
          target.closest(".reason-popup-modal") ||
          target.closest(".widget-filter-popover") ||
          target.closest(".top-col-context-menu") ||
          target.closest(".kpi-card-context-menu")
        )
          return;
        closeMenu();
        setReasonPopup(null);
        setHeaderMenu(null);
        setWidgetFilterOpenIndex(null);
        setTopColContextMenu(null);
        setKpiCardContextMenu(null);
      };
      window.addEventListener("mousedown", handleClickOutside);
      return () => window.removeEventListener("mousedown", handleClickOutside);
    }
  }, [contextMenu, reasonPopup, headerMenu, widgetFilterOpenIndex, topColContextMenu, kpiCardContextMenu]);

  const getColWidth = (panelIdx: number, colId: string, defaultWidth: string) => {
    const localVal = localColWidths[panelIdx]?.[colId];
    if (localVal !== undefined && localVal > 0) {
      return `${localVal}px`;
    }
    const panelConfig = configs[panelIdx] || {};
    const val = panelConfig.colWidths?.[colId];
    if (val !== undefined && val !== null && val !== "") {
      return typeof val === "number" ? `${val}px` : val;
    }
    return defaultWidth;
  };

  useEffect(() => {
    if (!resizingCol) return;

    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";

    const handleMouseMove = (e: MouseEvent) => {
      if (!resizingColRef.current) return;
      const diff = e.clientX - resizingColRef.current.startX;
      const finalWidth = Math.max(45, resizingColRef.current.startWidth + diff);
      currentWidthRef.current = finalWidth;
      const pIdx = resizingColRef.current.panelIndex;
      const cId = resizingColRef.current.id;
      setLocalColWidths((prev) => ({
        ...prev,
        [pIdx]: { ...(prev[pIdx] || {}), [cId]: finalWidth },
      }));
    };

    const handleMouseUp = () => {
      if (resizingColRef.current) {
        const pIdx = resizingColRef.current.panelIndex;
        const cId = resizingColRef.current.id;
        const finalWidth = currentWidthRef.current || resizingColRef.current.startWidth;
        const panelConfig = configs[pIdx] || {};
        const newWidths = { ...(panelConfig.colWidths || {}), [cId]: finalWidth };
        if (onConfigChange) {
          onConfigChange(pIdx, { ...panelConfig, colWidths: newWidths });
        }
      }
      resizingColRef.current = null;
      setResizingCol(null);
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
    };
  }, [resizingCol, configs, onConfigChange]);

  // Compute Panel Data for all panels (Unified)
  const getPanelData = (panelIndex: number) => {
    const pConfig = configs[panelIndex] || {};
    const isLinked = panelIndex > 0 && pConfig.isLinked !== false;
    const linkedIdx = isLinked ? (pConfig.linkedTableIndex ?? 0) : panelIndex;
    const sourceConfig = configs[linkedIdx] || {};

    const cCriteria =
      pConfig.criteriaColId || sourceConfig.criteriaColId || mainConfig.criteriaColId || (columns.some((c) => c.id === "field") ? "field" : "title");
    const rawCSum =
      pConfig.sumColId || sourceConfig.sumColId || mainConfig.sumColId || (columns.some((c) => c.id === "amount_1") ? "amount_1" : "amount");
    const cSum =
      columns.some((c) => c.id === rawCSum)
        ? rawCSum
        : columns.find((c) => c.id === "amount_1")?.id ||
          availableAmountCols[0]?.id ||
          rawCSum;
    const cCompare =
      pConfig.compareColId !== undefined
        ? pConfig.compareColId
        : isBulkAnalysis && availableAmountCols.some((c) => c.id === "amount_2")
        ? "amount_2"
        : undefined;
    const rawFilter = pConfig.filterColId || sourceConfig.filterColId || mainConfig.filterColId;
    const cFilter =
      (isBulkAnalysis && rawFilter === "field") ||
      rawFilter === cCriteria ||
      (rawFilter && !columns.some((c) => c.id === rawFilter))
        ? ""
        : rawFilter;
    const rawAggMode = pConfig.aggMode || sourceConfig.aggMode || (isBulkAnalysis ? "criteria" : "default");
    const aggMode =
      isBulkAnalysis &&
      panelIndex > 0 &&
      (pConfig.title?.includes("SWBS") || pConfig.wbsColId?.startsWith("swbs_"))
        ? "wbs"
        : rawAggMode;
    const chartType = pConfig.chartType || (panelIndex === 0 ? "table" : panelIndex === 1 ? "summaryTable" : "horizontalBar");
    const wbsColId = pConfig.wbsColId || sourceConfig.wbsColId || mainConfig.wbsColId;
    const activeRate = exchangeRates?.USD_KRW || exchangeRates?.USD || exchangeRates?.KRW || 1340;

    // 1. 상위금액 분석 테이블 (topAmountTable - 사용자 지정 드롭박스 열 및 상위 필터링)
    if (chartType === "topAmountTable") {
      const topMode = pConfig.topAmountMode || "top_n"; // 'top_n' | 'top_percent' | 'min_amount'
      const topVal = pConfig.topAmountValue !== undefined ? pConfig.topAmountValue : 10;
      const primaryColId = pConfig.topAmountPrimaryColId || (columns.some((c) => c.id === "field") ? "field" : "title");
      const selectedColIds: string[] = pConfig.topAmountSelectedCols || [cSum, "remarks"];

      let allItems: any[] = [];
      let totalSum = 0;
      let totalBaseColumnSum = 0;

      requirements.forEach((req: any) => {
        // Calculate total sum of the base quote amount column across all rows in the dataset
        const baseValRaw = resolveColumnValue(req, cSum, columns, tabDataMap, tabs, exchangeRates);
        let baseVal = Number(String(baseValRaw || "0").replace(/[^0-9.-]+/g, "")) || 0;
        const curBaseCol = columns.find((c) => c.id === cSum);
        const isBaseKrw = isColumnKrw(curBaseCol);
        if (bulkKpiCurrency === "KRW" && !isBaseKrw) {
          baseVal = Math.round(baseVal * activeRate);
        } else if (bulkKpiCurrency === "USD" && isBaseKrw) {
          baseVal = Math.round((baseVal / activeRate) * 100) / 100;
        }
        totalBaseColumnSum += baseVal;

        let isFiltered = true;
        if (cFilter) {
          const isFilteredVal = resolveColumnValue(req, cFilter, columns, tabDataMap, tabs, exchangeRates);
          isFiltered = isFilteredVal === true || isFilteredVal === "true" || isFilteredVal === "O" || isFilteredVal === "Y";
        }
        if (!isFiltered) return;

        const val = baseVal;
        const primaryRaw = resolveColumnValue(req, primaryColId, columns, tabDataMap, tabs, exchangeRates);
        const primaryStr = String(primaryRaw || req.title || req.id || "").trim();

        const colValues: Record<string, any> = {};
        selectedColIds.forEach((cId) => {
          colValues[cId] = resolveColumnValue(req, cId, columns, tabDataMap, tabs, exchangeRates);
        });

        totalSum += val;
        allItems.push({
          id: req.id,
          name: primaryStr || "미지정",
          req,
          value: val,
          colValues,
        });
      });

      if (totalBaseColumnSum <= 0) totalBaseColumnSum = totalSum;

      // Sort by amount descending
      allItems.sort((a, b) => b.value - a.value);

      // Filter by threshold
      let filteredItems = allItems;
      if (topMode === "top_n") {
        const limit = Math.max(1, topVal);
        filteredItems = allItems.slice(0, limit);
      } else if (topMode === "top_percent") {
        const pct = Math.max(1, Math.min(100, topVal));
        const limit = Math.max(1, Math.ceil((allItems.length * pct) / 100));
        filteredItems = allItems.slice(0, limit);
      } else if (topMode === "min_amount") {
        filteredItems = allItems.filter((item) => item.value >= topVal);
      }

      const result = filteredItems.map((item) => ({
        ...item,
        percentage: totalBaseColumnSum > 0 ? (item.value / totalBaseColumnSum) * 100 : 0,
      }));

      return {
        result,
        totalSum,
        totalBaseColumnSum,
        totalCompSum: 0,
        totalCount: result.length,
        domesticSum: 0,
        totalUsdSum: 0,
        foreignSum: 0,
      };
    }

    // 2. 요약 테이블 (summaryTable)
    if (chartType === "summaryTable") {
      const summaryGroups: SummaryGroupItem[] = pConfig.summaryGroups || mainConfig.summaryGroups || DEFAULT_SUMMARY_GROUPS;
      const groupSums: Record<string, number> = {};
      const groupCompSums: Record<string, number> = {};
      const groupCounts: Record<string, number> = {};

      summaryGroups.forEach((g) => {
        groupSums[g.name] = 0;
        groupCompSums[g.name] = 0;
        groupCounts[g.name] = 0;
      });

      let totalSum = 0;
      let totalCompSum = 0;
      let totalCount = 0;

      requirements.forEach((req: any) => {
        let isFiltered = true;
        if (cFilter) {
          const isFilteredVal = resolveColumnValue(req, cFilter, columns, tabDataMap, tabs, exchangeRates);
          isFiltered = isFilteredVal === true || isFilteredVal === "true" || isFilteredVal === "O" || isFilteredVal === "Y";
        }
        if (!isFiltered) return;

        const valRaw = resolveColumnValue(req, cSum, columns, tabDataMap, tabs, exchangeRates);
        let val = Number(String(valRaw || "0").replace(/[^0-9.-]+/g, "")) || 0;
        const curSumCol = columns.find((c) => c.id === cSum);
        const isSumKrw = isColumnKrw(curSumCol);
        if (bulkKpiCurrency === "KRW" && !isSumKrw) {
          val = Math.round(val * activeRate);
        } else if (bulkKpiCurrency === "USD" && isSumKrw) {
          val = Math.round((val / activeRate) * 100) / 100;
        }

        let compVal = 0;
        if (cCompare && cCompare !== "none") {
          const compRaw = resolveColumnValue(req, cCompare, columns, tabDataMap, tabs, exchangeRates);
          compVal = Number(String(compRaw || "0").replace(/[^0-9.-]+/g, "")) || 0;
          const curCompCol = columns.find((c) => c.id === cCompare);
          const isCompKrw = isColumnKrw(curCompCol);
          if (bulkKpiCurrency === "KRW" && !isCompKrw) {
            compVal = Math.round(compVal * activeRate);
          } else if (bulkKpiCurrency === "USD" && isCompKrw) {
            compVal = Math.round((compVal / activeRate) * 100) / 100;
          }
        }

        const fName = String(req.customColumns?.field || req.title || "").trim();
        totalSum += val;
        totalCompSum += compVal;
        totalCount += 1;

        summaryGroups.forEach((g) => {
          const matches = g.sourceFields.some((sf) => sf.trim() === fName || fName.includes(sf.trim()) || sf.trim().includes(fName));
          if (matches) {
            groupSums[g.name] = (groupSums[g.name] || 0) + val;
            groupCompSums[g.name] = (groupCompSums[g.name] || 0) + compVal;
            groupCounts[g.name] = (groupCounts[g.name] || 0) + 1;
          }
        });
      });

      const result = summaryGroups.map((g) => {
        const val = groupSums[g.name] || 0;
        const compVal = groupCompSums[g.name] || 0;
        // 차이 계산: 두번째 비교대상 기준 (compVal - val)
        const diff = compVal - val;
        return {
          name: g.name,
          sourceDesc: g.sourceFields.join(" + "),
          sourceFields: g.sourceFields,
          value: val,
          compValue: compVal,
          diff,
          count: groupCounts[g.name] || 0,
          percentage: totalSum > 0 ? (val / totalSum) * 100 : 0,
        };
      });

      return {
        result,
        totalSum,
        totalCompSum,
        totalCount,
        domesticSum: 0,
        totalUsdSum: 0,
        foreignSum: 0,
      };
    }

    // 2. 일반 테이블 / 그래프 / SWBS 집계
    const sums: Record<string, number> = {};
    const compSums: Record<string, number> = {};
    const counts: Record<string, number> = {};

    if (aggMode === "wbs") {
      ["100", "200", "300", "400", "500", "600", "700"].forEach((bucket) => {
        sums[`${bucket}그룹`] = 0;
        compSums[`${bucket}그룹`] = 0;
        counts[`${bucket}그룹`] = 0;
      });
    }

    let totalSum = 0;
    let totalCompSum = 0;
    let totalCount = 0;
    let domesticSum = 0;
    let totalUsdSum = 0;

    requirements.forEach((req: any) => {
      let isFiltered = true;
      if (cFilter) {
        const isFilteredVal = resolveColumnValue(req, cFilter, columns, tabDataMap, tabs, exchangeRates);
        isFiltered = isFilteredVal === true || isFilteredVal === "true" || isFilteredVal === "O" || isFilteredVal === "Y";
      }
      if (!isFiltered) return;

      const valRaw = resolveColumnValue(req, cSum, columns, tabDataMap, tabs, exchangeRates);
      const valStr = String(valRaw || "0").replace(/[^0-9.-]+/g, "");
      let val = Number(valStr) || 0;
      const curSumColObj = columns.find((c) => c.id === cSum);
      const isSumKrw = isColumnKrw(curSumColObj);

      let compVal = 0;
      if (cCompare && cCompare !== "none") {
        const compRaw = resolveColumnValue(req, cCompare, columns, tabDataMap, tabs, exchangeRates);
        compVal = Number(String(compRaw || "0").replace(/[^0-9.-]+/g, "")) || 0;
      }
      const curCompColObj = columns.find((c) => c.id === cCompare);
      const isCompKrw = isColumnKrw(curCompColObj);

      if (bulkKpiCurrency === "KRW") {
        if (!isSumKrw) val = Math.round(val * activeRate);
        if (!isCompKrw) compVal = Math.round(compVal * activeRate);
      } else if (bulkKpiCurrency === "USD") {
        if (isSumKrw) val = Math.round((val / activeRate) * 100) / 100;
        if (isCompKrw) compVal = Math.round((compVal / activeRate) * 100) / 100;
      }

      let groupKey = "Uncategorized";

      if (aggMode === "wbs") {
        if (req.customColumns?.swbs_100 !== undefined) {
          ["100", "200", "300", "400", "500", "600", "700"].forEach((bucket) => {
            let swbsVal = Number(String(req.customColumns?.[`swbs_${bucket}`] || "0").replace(/[^0-9.-]+/g, "")) || 0;
            const swbsColObj = columns.find((c) => c.id === `swbs_${bucket}`);
            const isSwbsKrw = isColumnKrw(swbsColObj);
            if (bulkKpiCurrency === "KRW" && !isSwbsKrw) {
              swbsVal = Math.round(swbsVal * activeRate);
            } else if (bulkKpiCurrency === "USD" && isSwbsKrw) {
              swbsVal = Math.round((swbsVal / activeRate) * 100) / 100;
            }
            sums[`${bucket}그룹`] = (sums[`${bucket}그룹`] || 0) + swbsVal;
          });
          totalSum += val;
          totalCompSum += compVal;
          const remarksStr = String(req.customColumns?.remarks || "");
          const countMatch = remarksStr.match(/\d+/);
          const countVal = countMatch ? parseInt(countMatch[0], 10) : 1;
          totalCount += countVal;
          return;
        }

        const wbsRaw = resolveColumnValue(req, wbsColId, columns, tabDataMap, tabs, exchangeRates);
        const wbsMatch = String(wbsRaw || "0").match(/\d+/);
        const wbsNum = wbsMatch ? parseInt(wbsMatch[0], 10) : NaN;
        if (!isNaN(wbsNum)) {
          const bucket = Math.floor(wbsNum / 100) * 100;
          groupKey = `${String(bucket).padStart(3, "0")}그룹`;
        }
      } else {
        const groupKeyRaw =
          cCriteria === "title"
            ? req.title
            : req.customColumns?.[cCriteria] || resolveColumnValue(req, cCriteria, columns, tabDataMap, tabs, exchangeRates);
        groupKey = String(groupKeyRaw || "Uncategorized");
      }

      let equipQty = 1;
      const countCol = pConfig.countColId || sourceConfig.countColId || mainConfig.countColId;
      if (countCol) {
        const qtyRaw = resolveColumnValue(req, countCol, columns, tabDataMap, tabs, exchangeRates);
        const parsedQty = Number(String(qtyRaw || "0").replace(/[^0-9.-]+/g, ""));
        if (!isNaN(parsedQty) && parsedQty > 0) {
          equipQty = parsedQty;
        }
      } else if (req.customColumns?.remarks) {
        const countMatch = String(req.customColumns.remarks).match(/\d+/);
        if (countMatch) equipQty = parseInt(countMatch[0], 10);
      }

      sums[groupKey] = (sums[groupKey] || 0) + val;
      compSums[groupKey] = (compSums[groupKey] || 0) + compVal;
      counts[groupKey] = (counts[groupKey] || 0) + equipQty;
      totalSum += val;
      totalCompSum += compVal;
      totalCount += equipQty;

      if (chartType === "domesticForeignTable" && pConfig.currencyColId && pConfig.usdAmountColId) {
        const currencyVal = resolveColumnValue(req, pConfig.currencyColId, columns, tabDataMap, tabs, exchangeRates);
        const usdValRaw = resolveColumnValue(req, pConfig.usdAmountColId, columns, tabDataMap, tabs, exchangeRates);
        const usdValStr = String(usdValRaw || "0").replace(/[^0-9.-]+/g, "");
        let usdVal = Number(usdValStr) || 0;
        totalUsdSum += usdVal;
        if (String(currencyVal).trim().toUpperCase() === "KRW") {
          domesticSum += usdVal;
        }
      }
    });

    const result = Object.entries(sums).map(([name, value]) => {
      let wbsDesc = "";
      if (aggMode === "wbs") {
        const wbsNum = parseInt(name.split(" ")[0], 10);
        if (!isNaN(wbsNum)) {
          const wbsDescriptions: Record<number, string> = {
            100: "선체구조",
            200: "추진계통",
            300: "전기계통",
            400: "지휘통신계통",
            500: "보기계통",
            600: "의장계통",
            700: "무장계통",
          };
          wbsDesc = wbsDescriptions[wbsNum] || "";
        }
      }

      const compValue = compSums[name] || 0;
      // 차이 계산: 두번째 비교대상 기준 (compValue - value)
      const diff = compValue - value;

      return {
        name,
        wbsDesc,
        value,
        compValue,
        diff,
        count: counts[name] || 0,
        percentage: totalSum > 0 ? (value / totalSum) * 100 : 0,
      };
    });

    if (aggMode === "wbs") {
      result.sort((a, b) => {
        const numA = parseInt(a.name.split(" ")[0] || a.name, 10);
        const numB = parseInt(b.name.split(" ")[0] || b.name, 10);
        if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
        return b.value - a.value;
      });
    } else if (pConfig.order || mainConfig.order) {
      const orderConfig = pConfig.order || mainConfig.order;
      result.sort((a, b) => {
        const indexA = orderConfig.indexOf(a.name);
        const indexB = orderConfig.indexOf(b.name);
        if (indexA === -1 && indexB === -1) return b.value - a.value;
        if (indexA === -1) return 1;
        if (indexB === -1) return -1;
        return indexA - indexB;
      });
    } else if (isBulkAnalysis) {
      const fieldOrder = BULK_FIELDS.map((f) => f.name) as string[];
      result.sort((a, b) => {
        const idxA = fieldOrder.indexOf(a.name);
        const idxB = fieldOrder.indexOf(b.name);
        if (idxA !== -1 && idxB !== -1) return idxA - idxB;
        if (idxA !== -1) return -1;
        if (idxB !== -1) return 1;
        return b.value - a.value;
      });
    } else {
      result.sort((a, b) => b.value - a.value);
    }

    // Apply Widget-Level Amount / Top % / Top N Filtering
    let filteredResult = result;
    const wFilterMode = pConfig.widgetFilterMode; // 'none' | 'min_amount' | 'top_percent' | 'top_n'
    if (wFilterMode === "min_amount" && pConfig.widgetFilterMinAmount && pConfig.widgetFilterMinAmount > 0) {
      filteredResult = filteredResult.filter((item: any) => item.value >= pConfig.widgetFilterMinAmount);
    } else if (wFilterMode === "top_percent" && pConfig.widgetFilterTopPercent && pConfig.widgetFilterTopPercent > 0) {
      const allVals = [...filteredResult].map((item: any) => item.value).sort((a: number, b: number) => b - a);
      if (allVals.length > 0) {
        const cutoffIdx = Math.max(
          0,
          Math.min(allVals.length - 1, Math.ceil((allVals.length * pConfig.widgetFilterTopPercent) / 100) - 1)
        );
        const cutoffVal = allVals[cutoffIdx];
        filteredResult = filteredResult.filter((item: any) => item.value >= cutoffVal);
      }
    } else if (wFilterMode === "top_n" && pConfig.widgetFilterTopN && pConfig.widgetFilterTopN > 0) {
      const sortedByVal = [...filteredResult].sort((a: any, b: any) => (b.value || 0) - (a.value || 0));
      const topNames = new Set(sortedByVal.slice(0, pConfig.widgetFilterTopN).map((item: any) => item.name));
      filteredResult = filteredResult.filter((item: any) => topNames.has(item.name));
    }

    return {
      result: filteredResult,
      rawResultCount: result.length,
      totalSum,
      totalCompSum,
      totalCount,
      domesticSum,
      totalUsdSum,
      foreignSum: totalUsdSum - domesticSum,
    };
  };

  const panelDataMap = useMemo(() => {
    const map = new Map();
    for (let i = 0; i < layoutCount; i++) {
      const pConfig = configs[i] || {};
      if (pConfig.chartType === "comparisonTable") {
        const sourceData = getPanelData(0)?.result || [];
        const manualData = pConfig.manualData || {};
        let totalSum = 0;
        let totalCount = 0;
        const result = sourceData.map((item: any) => {
          const val = Number(manualData[item.name]) || 0;
          totalSum += val;
          totalCount += item.count || 0;
          return { name: item.name, value: val, count: item.count || 0, percentage: 0 };
        });
        result.forEach((item: any) => {
          item.percentage = totalSum > 0 ? (item.value / totalSum) * 100 : 0;
        });
        map.set(i, { result, totalSum, totalCount, domesticSum: 0, totalUsdSum: 0, foreignSum: 0 });
      } else {
        map.set(i, getPanelData(i));
      }
    }
    return map;
  }, [requirements, configs, layoutCount, columns, tabDataMap, tabs, exchangeRates, bulkKpiCurrency, isBulkAnalysis]);

  // 위젯 전체 내용(증액분 사유 포함) 엑셀 복사 핸들러
  const copyPanelToExcel = (pIdx: number) => {
    const { result: data, totalSum, totalCompSum = 0 } = panelDataMap.get(pIdx) || { result: [], totalSum: 0 };
    const pConfig = configs[pIdx] || {};
    const baseColId = pConfig.sumColId || (columns.some((c) => c.id === "amount_1") ? "amount_1" : "amount");
    const baseColObj = availableAmountCols.find((c) => c.id === baseColId) || columns.find((c) => c.id === baseColId);
    const baseColLabel = pConfig.customColLabels?.sum || baseColObj?.label || (baseColId === "amount_1" ? "견적금액(1)" : baseColId);
    const compColId = pConfig.compareColId;
    const isComp = isBulkAnalysis && compColId && compColId !== "none";
    const compColObj = isComp ? availableAmountCols.find((c) => c.id === compColId) || columns.find((c) => c.id === compColId) : null;
    const compColLabel = pConfig.customColLabels?.compSum || compColObj?.label || (compColId === "amount_2" ? "견적금액(2)" : compColId);

    const currentPanelReasons = configs[pIdx]?.reasons || (pIdx === 0 ? mainConfig.reasons : {}) || {};
    const panelShowReasons = pConfig.showReasons !== false && pConfig.chartType !== "summaryTable";

    let headers: string[] = [];
    let rows: any[][] = [];
    let footer: any[] = [];

    if (pConfig.chartType === "topAmountTable") {
      const topExtraCols: string[] = pConfig.topAmountSelectedCols || [];
      const primaryColId = pConfig.topAmountPrimaryColId || (columns.some((c) => c.id === "field") ? "field" : "title");
      const primaryColObj = columns.find((c) => c.id === primaryColId);
      const primaryLabel = primaryColObj?.label || "분야/항목";

      headers = [
        primaryLabel,
        ...topExtraCols.map((cId) => columns.find((c) => c.id === cId)?.label || cId),
        `${baseColLabel} (${bulkCurSym.trim()})`,
        "비율",
        ...(panelShowReasons ? ["증액분 사유"] : []),
      ];

      rows = data.map((r: any) => [
        r.name,
        ...topExtraCols.map((cId) => r[cId] || ""),
        r.value,
        `${r.percentage.toFixed(1)}%`,
        ...(panelShowReasons ? [currentPanelReasons[r.name] || r.reasonText || ""] : []),
      ]);

      footer = [
        "총계",
        ...topExtraCols.map(() => ""),
        totalSum,
        "100%",
        ...(panelShowReasons ? [""] : []),
      ];
    } else {
      headers = [
        pConfig.customColLabels?.item || (pConfig.chartType === "summaryTable" ? "요약 항목" : "항목"),
        ...(pConfig.chartType === "summaryTable" ? ["구성 분야"] : pConfig.aggMode === "wbs" ? ["내용"] : []),
        `${baseColLabel} (${bulkCurSym.trim()})`,
        ...(isComp ? [`${compColLabel} (${bulkCurSym.trim()})`, "차이 (Diff)"] : []),
        "비율",
        ...(panelShowReasons ? ["증액분 사유"] : []),
      ];

      rows = data.map((r: any) => {
        const diff = (r.compValue || 0) - (r.value || 0);
        return [
          r.name,
          ...(pConfig.chartType === "summaryTable" ? [r.sourceDesc || ""] : pConfig.aggMode === "wbs" ? [r.wbsDesc || ""] : []),
          r.value,
          ...(isComp ? [r.compValue || 0, diff > 0 ? `+${diff}` : `${diff}`] : []),
          `${r.percentage.toFixed(1)}%`,
          ...(panelShowReasons ? [currentPanelReasons[r.name] || ""] : []),
        ];
      });

      const totalDiff = (totalCompSum || 0) - (totalSum || 0);
      footer = [
        "총계",
        ...(pConfig.chartType === "summaryTable" || pConfig.aggMode === "wbs" ? [""] : []),
        totalSum,
        ...(isComp ? [totalCompSum || 0, totalDiff > 0 ? `+${totalDiff}` : `${totalDiff}`] : []),
        "100%",
        ...(panelShowReasons ? [""] : []),
      ];
    }

    copyTableToExcel({
      title: pConfig.title || `위젯 ${pIdx + 1}`,
      headers,
      rows,
      footer,
    });
  };

  // Drag and drop for panels
  const onDragStart = (e: React.DragEvent, index: number) => {
    setDraggedIdx(index);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", `panel-${index}`);
  };

  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };

  // Reorder summary table items
  const onSummaryDragStart = (e: React.DragEvent, panelIndex: number, rowIndex: number) => {
    setDraggedSummaryIdx({ panelIndex, rowIndex });
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", `summary-${panelIndex}-${rowIndex}`);
  };

  const onSummaryDrop = (e: React.DragEvent, panelIndex: number, dropRowIndex: number) => {
    e.preventDefault();
    if (!draggedSummaryIdx || draggedSummaryIdx.panelIndex !== panelIndex || draggedSummaryIdx.rowIndex === dropRowIndex) return;

    const pConfig = configs[panelIndex] || {};
    const currentGroups: SummaryGroupItem[] = [...(pConfig.summaryGroups || DEFAULT_SUMMARY_GROUPS)];
    const draggedItem = currentGroups[draggedSummaryIdx.rowIndex];
    if (!draggedItem) return;

    currentGroups.splice(draggedSummaryIdx.rowIndex, 1);
    currentGroups.splice(dropRowIndex, 0, draggedItem);

    updateConfig(panelIndex, { summaryGroups: currentGroups });
    setDraggedSummaryIdx(null);
  };

  // Drag and drop for Field Table rows (Panel 0 or any table)
  const onDrop = (e: React.DragEvent, panelIndex: number, dropIndex: number) => {
    e.preventDefault();
    if (draggedIdx === null || draggedIdx === dropIndex) return;

    const { result } = panelDataMap.get(panelIndex) || { result: [] };
    if (!result || result.length === 0) return;

    const pConfig = configs[panelIndex] || {};
    const currentOrder = pConfig.order || mainConfig.order || result.map((d: any) => d.name);
    const missing = result.filter((d: any) => !currentOrder.includes(d.name)).map((d: any) => d.name);
    const fullOrder = [...currentOrder, ...missing];

    const targetName = result[dropIndex]?.name;
    const draggedName = result[draggedIdx]?.name;
    if (!targetName || !draggedName) return;

    const newOrder = [...fullOrder];
    newOrder.splice(newOrder.indexOf(draggedName), 1);
    newOrder.splice(newOrder.indexOf(targetName), 0, draggedName);

    updateConfig(panelIndex, { order: newOrder });
    setDraggedIdx(null);
  };

  // Save editable header label
  const handleSaveHeaderLabel = (panelIndex: number, colKey: string, newLabel: string) => {
    const pConfig = configs[panelIndex] || {};
    const customLabels = { ...(pConfig.customColLabels || {}), [colKey]: newLabel };
    updateConfig(panelIndex, { customColLabels: customLabels });
    setEditingHeader(null);
  };

  return (
    <div
      data-ui-v2="ce-dashboard"
      className="flex flex-col gap-4 w-full mb-6 animate-in fade-in slide-in-from-bottom-2 text-sm relative bg-[var(--surface-canvas)] text-[var(--fg-primary)]"
    >
      {/* Top Bar */}
      <div className="flex flex-wrap justify-between items-center w-full gap-2 bg-brand-surface p-2.5 rounded-xl border border-brand-outline-variant/60 shadow-xs">
        <div className="flex items-center gap-3">
          <h2 className="text-base font-bold text-brand-on-surface flex items-center gap-2">
            <Layers className="w-5 h-5 text-brand-primary" />
            {isBulkAnalysis ? "벌크재 분석 대시보드" : "CE 대시보드"}
          </h2>
          {isBulkAnalysis && (
            <span className="text-xs bg-brand-primary/10 text-brand-primary font-bold px-2 py-0.5 rounded-full border border-brand-primary/20">
              14개 분야 수식·SWBS 통합 연동
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 bg-brand-surface-high p-1 rounded-lg border border-brand-outline-variant/40">
            <button
              type="button"
              onClick={() => setBulkKpiCurrency("USD")}
              className={`px-2.5 py-1 text-xs rounded-md font-bold transition-all cursor-pointer ${
                bulkKpiCurrency === "USD"
                  ? "bg-brand-primary text-brand-on-primary shadow-xs"
                  : "text-brand-on-surface-variant hover:text-brand-on-surface"
              }`}
              title="금액 열 화폐 단위를 달러($)로 변경 (기본값)"
            >
              $ 달러 (USD) - 기본
            </button>
            <button
              type="button"
              onClick={() => setBulkKpiCurrency("KRW")}
              className={`px-2.5 py-1 text-xs rounded-md font-bold transition-all cursor-pointer ${
                bulkKpiCurrency === "KRW"
                  ? "bg-brand-primary text-brand-on-primary shadow-xs"
                  : "text-brand-on-surface-variant hover:text-brand-on-surface"
              }`}
              title="금액 열 화폐 단위를 원화(₩)로 변경"
            >
              ₩ 원화 (KRW)
            </button>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-surface-high hover:bg-brand-surface-highest text-brand-on-surface border border-brand-outline-variant rounded-lg text-xs font-semibold transition-colors cursor-pointer shadow-xs"
            title="대시보드 화면 인쇄 및 PDF 저장"
          >
            <Download className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>인쇄 / PDF</span>
          </button>
        </div>
      </div>

      {/* KPI Top Summary Cards */}
      {(isBulkAnalysis || kpiCards.length > 0) ? (
        <div className="flex flex-col gap-2 w-full">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-brand-on-surface-variant flex items-center gap-1.5">
              <span>견적금액 및 차이 요약 KPI</span>
              <span className="type-caption text-[var(--fg-muted)] font-normal">({kpiCards.length}개 카드 - 우클릭하여 열 선택)</span>
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleAddKpiCard("amount")}
                className="flex items-center gap-1 px-2.5 py-1 bg-brand-surface-high hover:bg-brand-surface-highest text-brand-on-surface border border-brand-outline-variant rounded-lg text-xs font-semibold transition-all cursor-pointer shadow-xs"
                title="단일 견적금액 카드 추가"
              >
                <Plus size={13} />
                <span>금액 카드 추가</span>
              </button>
              <button
                type="button"
                onClick={() => handleAddKpiCard("diff")}
                className="flex items-center gap-1 px-2.5 py-1 bg-brand-primary/10 hover:bg-brand-primary/20 text-brand-primary border border-brand-primary/30 rounded-lg text-xs font-bold transition-all cursor-pointer shadow-xs"
                title="두 견적금액 간의 차이 비교 카드 추가"
              >
                <Plus size={14} />
                <span>비교 차이 카드 추가</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 w-full">
            {kpiCards.map((card: any, idx: number) => {
              if (card.type === "diff") {
                const baseCol = card.baseColId || availableAmountCols[0]?.id || "amount_1";
                const compCol = card.compareColId || availableAmountCols[1]?.id || availableAmountCols[0]?.id || "amount_2";
                const baseData = amountColTotals[baseCol];
                const compData = amountColTotals[compCol];

                const baseKrw = baseData?.krw || 0;
                const compKrw = compData?.krw || 0;
                // 차이 계산: 두번째 비교대상 기준 (compKrw - baseKrw)
                const diffKrw = compKrw - baseKrw;

                const baseUsd = baseData?.usd || 0;
                const compUsd = compData?.usd || 0;
                const diffUsd = compUsd - baseUsd;

                const displayDiff =
                  bulkKpiCurrency === "USD"
                    ? `$ ${formatNumber(Math.abs(diffUsd))}`
                    : `₩ ${formatNumber(Math.abs(diffKrw))}`;

                const diffPercent = baseKrw > 0 ? (diffKrw / baseKrw) * 100 : 0;
                const isIncrease = diffKrw > 0;
                const isDecrease = diffKrw < 0;

                const customCardStyle: React.CSSProperties = {
                  ...(card.borderColor
                    ? { borderColor: card.borderColor, borderWidth: "2px" }
                    : card.isMainShipHighlight
                      ? { borderColor: "var(--accent)", borderWidth: "2px" }
                      : {}),
                  ...(card.bgColor
                    ? { backgroundColor: adaptBgColorForTheme(card.bgColor, isLightMode) || card.bgColor }
                    : card.isMainShipHighlight
                      ? { backgroundColor: "var(--accent-soft)" }
                      : {}),
                };

                return (
                  <div
                    key={`diff-${card.id || idx}-${idx}`}
                    style={customCardStyle}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setKpiCardContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        card,
                      });
                    }}
                    title="우클릭: 가져올 제목열, 테두리/배경색 및 본함 강조 설정"
                    className={`bg-[var(--surface-default)] border rounded-xl px-4 py-3 shadow-sm relative group flex flex-col justify-between transition-all hover:border-brand-primary/50 min-h-[92px] cursor-context-menu ${
                      isIncrease
                        ? "border-[var(--status-danger-border)] bg-[var(--status-danger-soft-bg)]"
                        : isDecrease
                        ? "border-[var(--status-info-border)] bg-[var(--status-info-soft-bg)]"
                        : "border-[var(--border-default)]"
                    }`}
                  >
                    {/* Card Title Header with inline editing */}
                    <div className="flex items-center justify-between gap-1 min-w-0 mb-1.5">
                      {editingKpiCardId === card.id ? (
                        <input
                          autoFocus
                          value={editingKpiCardTitle}
                          onChange={(e) => setEditingKpiCardTitle(e.target.value)}
                          onBlur={() => {
                            if (editingKpiCardTitle.trim()) {
                              handleUpdateKpiCard(card.id, { label: editingKpiCardTitle.trim(), customTitle: editingKpiCardTitle.trim() });
                            }
                            setEditingKpiCardId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              if (editingKpiCardTitle.trim()) {
                                handleUpdateKpiCard(card.id, { label: editingKpiCardTitle.trim(), customTitle: editingKpiCardTitle.trim() });
                              }
                              setEditingKpiCardId(null);
                            }
                          }}
                          className="bg-brand-surface-high border border-brand-primary rounded px-1.5 py-0.5 text-xs font-bold text-brand-on-surface w-full max-w-[150px] outline-none"
                        />
                      ) : (
                        <div
                          className="flex items-center gap-1 min-w-0 cursor-pointer group/title"
                          onDoubleClick={() => {
                            setEditingKpiCardId(card.id);
                            setEditingKpiCardTitle(card.customTitle || card.label || "견적금액 차이");
                          }}
                          title="더블클릭 또는 연필 클릭: 카드 제목 수정"
                        >
                          <span className="type-grid-cell font-bold text-[var(--fg-primary)] truncate group-hover/title:text-brand-primary transition-colors">
                            {card.customTitle || card.label || "견적금액 차이"}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingKpiCardId(card.id);
                              setEditingKpiCardTitle(card.customTitle || card.label || "견적금액 차이");
                            }}
                            className="opacity-0 group-hover:opacity-100 text-[var(--fg-muted)] hover:text-brand-primary transition-opacity p-0.5"
                            title="제목 편집"
                          >
                            <Edit3 size={11} />
                          </button>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDeleteKpiCard(card.id)}
                        className="opacity-0 group-hover:opacity-100 p-1 text-[var(--fg-muted)] hover:text-[var(--status-danger-fg)] transition-opacity rounded cursor-pointer"
                        title="이 KPI 카드 삭제"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-1 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0 flex-1 flex-wrap">
                        <div
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            isIncrease ? "bg-[var(--status-danger-fg)]" : isDecrease ? "bg-[var(--status-info-fg)]" : "bg-[var(--fg-muted)]"
                          }`}
                        />
                        <div className="flex items-center gap-1 type-caption font-semibold text-[var(--fg-secondary)]">
                          <select
                            value={compCol}
                            onChange={(e) => handleUpdateKpiCard(card.id, { compareColId: e.target.value })}
                            className="bg-brand-surface-high border border-brand-outline-variant rounded px-1.5 py-0.5 text-xs text-brand-on-surface font-bold focus:outline-none focus:ring-1 focus:ring-brand-primary cursor-pointer max-w-[100px] truncate"
                            title="비교할 견적금액 열 선택"
                          >
                            {availableAmountCols.map((c, cIdx) => (
                              <option key={`kpi-comp-${c.id}-${cIdx}`} value={c.id}>
                                {c.label || c.id}
                              </option>
                            ))}
                          </select>
                          <span className="text-[var(--fg-muted)] font-bold">-</span>
                          <select
                            value={baseCol}
                            onChange={(e) => handleUpdateKpiCard(card.id, { baseColId: e.target.value })}
                            className="bg-brand-surface-high border border-brand-outline-variant rounded px-1.5 py-0.5 text-xs text-brand-on-surface font-bold focus:outline-none focus:ring-1 focus:ring-brand-primary cursor-pointer max-w-[100px] truncate"
                            title="기준 견적금액 열 선택"
                          >
                            {availableAmountCols.map((c, cIdx) => (
                              <option key={`kpi-base-${c.id}-${cIdx}`} value={c.id}>
                                {c.label || c.id}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-baseline justify-between mt-2 gap-2">
                      <div
                        className={`type-page-title font-bold tabular-nums tracking-tight truncate ${
                          isIncrease ? "text-[var(--status-danger-fg)]" : isDecrease ? "text-[var(--status-info-fg)]" : "text-[var(--fg-muted)]"
                        }`}
                      >
                        {isIncrease ? `▲ ${displayDiff}` : isDecrease ? `▼ ${displayDiff}` : displayDiff}
                      </div>

                      <div className="shrink-0">
                        {isIncrease ? (
                          <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded type-caption font-bold tabular-nums bg-[var(--status-danger-soft-bg)] text-[var(--status-danger-fg)] border border-[var(--status-danger-border)]">
                            +{diffPercent.toFixed(1)}% (증가)
                          </span>
                        ) : isDecrease ? (
                          <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded type-caption font-bold tabular-nums bg-[var(--status-info-soft-bg)] text-[var(--status-info-fg)] border border-[var(--status-info-border)]">
                            {diffPercent.toFixed(1)}% (감소)
                          </span>
                        ) : (
                          <span className="type-caption font-bold tabular-nums text-[var(--fg-muted)]">0.0%</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              }

              const colId = card.colId || "amount_1";
              const colData = amountColTotals[colId];
              const displayVal =
                bulkKpiCurrency === "USD"
                  ? `$ ${formatNumber(colData?.usd || 0)}`
                  : `₩ ${formatNumber(colData?.krw || 0)}`;

              const amtCardStyle: React.CSSProperties = {
                ...(card.borderColor
                  ? { borderColor: card.borderColor, borderWidth: "2px" }
                  : card.isMainShipHighlight
                    ? { borderColor: "var(--accent)", borderWidth: "2px" }
                    : {}),
                ...(card.bgColor
                  ? { backgroundColor: adaptBgColorForTheme(card.bgColor, isLightMode) || card.bgColor }
                  : card.isMainShipHighlight
                    ? { backgroundColor: "var(--accent-soft)" }
                    : {}),
              };

              return (
                <div
                  key={`amt-${card.id || idx}-${idx}`}
                  style={amtCardStyle}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setKpiCardContextMenu({
                      x: e.clientX,
                      y: e.clientY,
                      card,
                    });
                  }}
                  title="우클릭: 가져올 제목열, 테두리/배경색 및 본함 강조 설정"
                  className="bg-[var(--surface-default)] border border-[var(--border-default)] rounded-xl px-4 py-3 shadow-sm relative group flex flex-col justify-between transition-all hover:border-brand-primary/50 min-h-[92px] cursor-context-menu"
                >
                  <div className="flex items-center justify-between min-w-0">
                    {editingKpiCardId === card.id ? (
                      <input
                        autoFocus
                        value={editingKpiCardTitle}
                        onChange={(e) => setEditingKpiCardTitle(e.target.value)}
                        onBlur={() => {
                          if (editingKpiCardTitle.trim()) {
                            handleUpdateKpiCard(card.id, { label: editingKpiCardTitle.trim(), customTitle: editingKpiCardTitle.trim() });
                          }
                          setEditingKpiCardId(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            if (editingKpiCardTitle.trim()) {
                              handleUpdateKpiCard(card.id, { label: editingKpiCardTitle.trim(), customTitle: editingKpiCardTitle.trim() });
                            }
                            setEditingKpiCardId(null);
                          }
                        }}
                        className="bg-brand-surface-high border border-brand-primary rounded px-1.5 py-0.5 text-xs font-bold text-brand-on-surface w-full max-w-[150px] outline-none"
                      />
                    ) : (
                      <div
                        className="flex items-center gap-1.5 truncate cursor-pointer group/title"
                        onDoubleClick={() => {
                          setEditingKpiCardId(card.id);
                          setEditingKpiCardTitle(card.customTitle || colData?.label || card.label || colId);
                        }}
                        title="더블클릭 또는 연필 클릭: 제목 수정"
                      >
                        <div
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{
                            backgroundColor:
                              card.borderColor || (card.isMainShipHighlight ? "var(--accent)" : undefined),
                          }}
                        />
                        {card.isMainShipHighlight && (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--status-info-border)] type-caption font-bold shrink-0">
                            본함
                          </span>
                        )}
                        <span className="type-grid-cell font-bold text-[var(--fg-primary)] truncate group-hover/title:text-brand-primary transition-colors">
                          {card.customTitle || colData?.label || card.label || colId}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingKpiCardId(card.id);
                            setEditingKpiCardTitle(card.customTitle || colData?.label || card.label || colId);
                          }}
                          className="opacity-0 group-hover:opacity-100 text-[var(--fg-muted)] hover:text-brand-primary transition-opacity p-0.5"
                          title="제목 편집"
                        >
                          <Edit3 size={11} />
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => handleDeleteKpiCard(card.id)}
                      className="opacity-0 group-hover:opacity-100 p-1 text-[var(--fg-muted)] hover:text-[var(--status-danger-fg)] transition-opacity rounded cursor-pointer"
                      title="이 KPI 카드 삭제"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>

                  <div className="flex items-baseline justify-between mt-2 gap-2">
                    <div className="type-page-title font-bold tabular-nums tracking-tight truncate text-[var(--fg-primary)]">{displayVal}</div>
                    <span className="type-caption text-[var(--fg-muted)] font-medium">총계</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Widgets Grid Container (Fully unified: All panels drag-to-move, 2-column context menu, 2-line header, excel copy in right click) */}
      <div
        className="flex flex-row gap-4 w-full flex-wrap pb-2 scrollbar-thin scrollbar-thumb-brand-surface-highest hover:scrollbar-thumb-brand-outline-variant scrollbar-track-transparent min-h-[400px]"
        onContextMenu={(e) => {
          if (e.target === e.currentTarget) {
            e.preventDefault();
            setContextMenu({ x: e.clientX, y: e.clientY, index: -2 });
          }
        }}
      >
        {(() => {
          let panelOrder = mainConfig.panelOrder || [];
          for (let i = 0; i < layoutCount; i++) {
            if (!panelOrder.includes(i)) panelOrder.push(i);
          }
          panelOrder = panelOrder.filter((idx: number) => idx < layoutCount);

          return panelOrder.map((index: number) => {
            const { result: data, totalSum, totalCompSum = 0, totalCount = 0, totalBaseColumnSum = 0 } =
              panelDataMap.get(index) || { result: [], totalSum: 0, totalCompSum: 0, totalCount: 0, totalBaseColumnSum: 0 };
            const pConfig = configs[index] || {};

            const handlePanelDragStart = (e: React.DragEvent) => {
              e.dataTransfer.setData("text/plain", `panel-${index}`);
            };

            const handlePanelDrop = (e: React.DragEvent) => {
              e.preventDefault();
              const draggedType = e.dataTransfer.getData("text/plain");
              if (draggedType.startsWith("panel-")) {
                const draggedIndex = parseInt(draggedType.split("-")[1], 10);
                if (draggedIndex !== index) {
                  const newOrder = [...panelOrder];
                  const draggedVisIdx = newOrder.indexOf(draggedIndex);
                  const dropVisIdx = newOrder.indexOf(index);
                  newOrder[draggedVisIdx] = index;
                  newOrder[dropVisIdx] = draggedIndex;
                  updateConfig(0, { panelOrder: newOrder });
                }
              }
            };

            const chartType =
              pConfig.chartType || (index === 0 ? "table" : index === 1 ? "summaryTable" : index === 2 ? "horizontalBar" : "bar");
            const isTableCategory = ["table", "summaryTable", "comparisonTable", "domesticForeignTable", "topAmountTable"].includes(chartType);

            const baseColId =
              pConfig.sumColId || (columns.some((c) => c.id === "amount_1") ? "amount_1" : "amount");
            const baseColObj = availableAmountCols.find((c) => c.id === baseColId) || columns.find((c) => c.id === baseColId);
            const baseColLabel =
              pConfig.customColLabels?.sum || baseColObj?.label || (baseColId === "amount_1" ? "견적금액(1)" : baseColId);

            const compColId =
              pConfig.compareColId !== undefined
                ? pConfig.compareColId
                : isBulkAnalysis && availableAmountCols.some((c) => c.id === "amount_2")
                ? "amount_2"
                : "none";
            const isCompActive = isBulkAnalysis && compColId && compColId !== "none";
            const compColObj = isCompActive
              ? availableAmountCols.find((c) => c.id === compColId) || columns.find((c) => c.id === compColId)
              : null;
            const compColLabel =
              pConfig.customColLabels?.compSum || compColObj?.label || (compColId === "amount_2" ? "견적금액(2)" : compColId);

            const itemHeaderLabel = pConfig.customColLabels?.item || (chartType === "summaryTable" ? "요약 항목" : chartType === "topAmountTable" ? "상위 분석 대상" : "항목");
            const diffHeaderLabel = pConfig.customColLabels?.diff || "차이 (Diff)";
            const percentageHeaderLabel = pConfig.customColLabels?.percentage || "비율";

            // Default widget title fallback
            const defaultWidgetTitle =
              chartType === "topAmountTable"
                ? "상위금액 분석 대시보드"
                : index === 0 && isBulkAnalysis
                ? "분야별 견적금액 분석"
                : chartType === "summaryTable"
                ? "벌크재 요약 테이블"
                : chartType === "horizontalBar"
                ? "분야별 견적비교 차트"
                : chartType === "bar"
                ? "견적금액 막대 차트"
                : chartType === "pie"
                ? "SWBS 계통별 분배 차트"
                : `위젯 ${index + 1}`;

            // 테이블 분할 계산 (splitColumnCount, splitRowThreshold)
            const splitCount = Math.max(1, pConfig.splitColumnCount || 1);
            const splitThreshold = pConfig.splitRowThreshold || (splitCount > 1 ? Math.ceil(data.length / splitCount) : data.length);
            const tableChunks: any[][] = [];
            if (isTableCategory && splitCount > 1 && splitThreshold > 0 && data.length > 0) {
              for (let i = 0; i < data.length; i += splitThreshold) {
                tableChunks.push(data.slice(i, i + splitThreshold));
              }
            } else {
              tableChunks.push(data);
            }

            // 차트 단위 스케일링
            const chartUnit = pConfig.chartUnit || 1;
            const chartUnitLabel =
              chartUnit === 1000000000
                ? "(단위: 십억원)"
                : chartUnit === 1000000
                ? "(단위: 백만원)"
                : chartUnit === 1000
                ? "(단위: 천원)"
                : bulkKpiCurrency === "USD"
                ? "(단위: $)"
                : "(단위: 원)";

            const scaledChartData = data.map((d: any) => ({
              ...d,
              value: Math.round((d.value / chartUnit) * 100) / 100,
              compValue: Math.round(((d.compValue || 0) / chartUnit) * 100) / 100,
            }));

            // 개별 위젯 패널별 독립 설정 (사유 보기 여부, 한줄 보기, 고유 화폐 단위)
            const panelShowReasons = pConfig.showReasons !== false;
            const panelSingleLine = pConfig.isSingleLineReason === true;

            const panelBaseColId = pConfig.baseColId || baseColId;
            const baseColDef = columns.find((c) => c.id === panelBaseColId);
            const isBaseColUsd =
              baseColDef?.currencyUnit === "USD" ||
              baseColDef?.currencyUnit === "$" ||
              baseColDef?.type === "currency_usd" ||
              (baseColDef as any)?.currencySymbol === "$" ||
              baseColDef?.label?.includes("$") ||
              baseColDef?.label?.includes("달러") ||
              bulkKpiCurrency === "USD";
            const panelCurSym = isBaseColUsd ? "$ " : (baseColDef?.currencyUnit === "EUR" ? "€ " : (baseColDef?.currencyUnit === "JPY" ? "¥ " : "₩ "));

            // 마지막(맨 오른쪽) 열 키 식별 -> 앞선 열은 고정 너비, 마지막 열이 남은 너비 자동 수용/증감
            const lastColKey = panelShowReasons && chartType !== "summaryTable" ? "reason" : "percentage";

            return (
              <div
                key={`panel-${index}`}
                className="flex-shrink-0 border border-brand-outline-variant bg-brand-bg rounded-xl p-3 flex flex-col shadow-sm relative text-sm select-text"
                style={{
                  resize: "both",
                  overflow: "hidden",
                  minWidth: isTableCategory ? (splitCount > 1 ? "680px" : "480px") : "380px",
                  width: pConfig.width || (layoutCount === 2 ? (index === 0 ? "58%" : "40%") : "48%"),
                  minHeight: "320px",
                  height: pConfig.height || "auto",
                }}
                onContextMenu={(e) => handleContextMenu(e, index)}
                onMouseUp={(e) => {
                  const newWidth = e.currentTarget.style.width;
                  const newHeight = e.currentTarget.style.height;
                  if ((newWidth && newWidth !== pConfig.width) || (newHeight && newHeight !== pConfig.height)) {
                    updateConfig(index, { width: newWidth, height: newHeight });
                  }
                }}
              >
                {/* Header */}
                <div
                  className="flex items-center mb-2.5 justify-between cursor-grab active:cursor-grabbing gap-2"
                  draggable
                  onDragStart={handlePanelDragStart}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={handlePanelDrop}
                >
                  <div className="flex items-center flex-1 min-w-0">
                    <div className="text-brand-on-surface-variant flex items-center justify-center mr-1 shrink-0">
                      <GripVertical size={16} />
                    </div>
                    <input
                      value={pConfig.title ?? defaultWidgetTitle}
                      onChange={(e) => updateConfig(index, { title: e.target.value })}
                      onMouseDown={(e) => e.stopPropagation()}
                      className="font-bold text-base text-brand-on-surface bg-transparent outline-none border-none hover:bg-brand-surface-high rounded px-1 -ml-1 w-full max-w-[320px] truncate"
                      title="클릭하여 위젯 제목 수정"
                    />
                    {!isTableCategory && chartUnit > 1 && (
                      <span className="type-caption text-brand-primary font-bold ml-1.5 whitespace-nowrap">
                        {chartUnitLabel}
                      </span>
                    )}
                    {chartType === "topAmountTable" && (
                      <span className="type-caption bg-[var(--status-warning-soft-bg)] text-[var(--status-warning-fg)] font-bold px-2 py-0.5 rounded-md border border-[var(--status-warning-border)] ml-2 shrink-0">
                        상위금액 분석
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0" onMouseDown={(e) => e.stopPropagation()}>
                    {/* 위젯 전체 엑셀 복사 빠른 실행 버튼 */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        copyPanelToExcel(index);
                      }}
                      className="flex items-center gap-1 px-2 py-1 bg-[var(--status-success-soft-bg)] hover:opacity-90 border border-[var(--status-success-border)] text-[var(--status-success-fg)] rounded-lg text-xs font-bold transition-all cursor-pointer shadow-xs"
                      title="이 위젯 전체 내용 엑셀 복사 (증액분 사유 포함)"
                    >
                      <Copy size={13} />
                      <span className="hidden sm:inline">엑셀 복사</span>
                    </button>
                    {chartType === "summaryTable" && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSummaryEditModal({ isOpen: true, panelIndex: index });
                        }}
                        className="flex items-center gap-1 px-2 py-1 bg-brand-primary/15 hover:bg-brand-primary/25 rounded text-brand-primary text-xs font-semibold cursor-pointer border border-brand-primary/30 shadow-xs"
                        title="요약 테이블의 항목 이름 및 포함할 분야를 직접 편집합니다"
                      >
                        <Edit3 size={13} />
                        <span>요약 항목 편집</span>
                      </button>
                    )}

                    {isTableCategory && chartType !== "topAmountTable" && (
                      <>
                        <button
                          type="button"
                          onClick={() => updateConfig(index, { isSingleLineReason: !panelSingleLine })}
                          className={`flex items-center gap-1 px-2 py-1 rounded text-xs cursor-pointer transition-colors ${
                            panelSingleLine ? "bg-brand-primary/20 text-brand-primary border border-brand-primary/40" : "bg-brand-surface-highest text-brand-on-surface-variant hover:text-brand-on-surface"
                          }`}
                          title={panelSingleLine ? "다중 줄 보기" : "1줄 보기"}
                        >
                          {panelSingleLine ? <AlignJustify size={13} /> : <Type size={13} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => updateConfig(index, { showReasons: !panelShowReasons })}
                          className={`flex items-center gap-1 px-2 py-1 rounded text-xs cursor-pointer transition-colors ${
                            panelShowReasons ? "bg-[var(--status-warning-soft-bg)] text-[var(--status-warning-fg)] border border-[var(--status-warning-border)]" : "bg-brand-surface-highest text-brand-on-surface-variant hover:text-brand-on-surface"
                          }`}
                          title={panelShowReasons ? "사유 숨기기" : "사유 보기"}
                        >
                          {panelShowReasons ? <EyeOff size={13} /> : <Eye size={13} />}
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={(e) => handleContextMenu(e, index)}
                      className="p-1.5 text-brand-on-surface-variant hover:text-brand-on-surface rounded hover:bg-brand-surface-high transition-colors cursor-pointer"
                      title="위젯 패널 설정 (우클릭)"
                    >
                      <Settings size={14} />
                    </button>
                  </div>
                </div>

                {/* 상위금액 분석 (topAmountTable) 위젯 전용 툴바 */}
                {chartType === "topAmountTable" && (
                  <div className="mb-2 p-2 bg-brand-surface border border-brand-outline-variant/60 rounded-xl flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-bold text-[var(--status-warning-fg)] flex items-center gap-1">
                        <Sparkles size={13} />
                        <span>필터 기준:</span>
                      </span>
                      {[
                        { label: "Top 5", mode: "top_n", val: 5 },
                        { label: "Top 10", mode: "top_n", val: 10 },
                        { label: "Top 20", mode: "top_n", val: 20 },
                        { label: "Top 30", mode: "top_n", val: 30 },
                        { label: "상위 5%", mode: "top_percent", val: 5 },
                        { label: "상위 10%", mode: "top_percent", val: 10 },
                        { label: "상위 20%", mode: "top_percent", val: 20 },
                        { label: "≥ 5천만", mode: "min_amount", val: 50000000 },
                        { label: "≥ 1억", mode: "min_amount", val: 100000000 },
                        { label: "≥ 5억", mode: "min_amount", val: 500000000 },
                        { label: "≥ 10억", mode: "min_amount", val: 1000000000 },
                      ].map((item, bIdx) => {
                        const isCur =
                          (pConfig.topAmountMode || "top_n") === item.mode &&
                          (pConfig.topAmountValue !== undefined ? pConfig.topAmountValue : 10) === item.val;
                        return (
                          <button
                            key={`btn-top-${bIdx}`}
                            type="button"
                            onClick={() =>
                              updateConfig(index, {
                                topAmountMode: item.mode,
                                topAmountValue: item.val,
                              })
                            }
                            className={`px-2 py-0.5 text-xs font-mono rounded-lg border transition-all cursor-pointer ${
                              isCur
                                ? "bg-[var(--status-warning-soft-bg)] border-[var(--status-warning-fg)] text-[var(--status-warning-fg)] font-bold shadow-xs"
                                : "border-brand-outline-variant text-brand-on-surface-variant hover:bg-brand-surface-high hover:text-brand-on-surface"
                            }`}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {/* 기준 견적금액 열 선택 드롭다운 */}
                      <div className="flex items-center gap-1 bg-brand-surface-high/60 px-2 py-1 rounded-lg border border-brand-outline-variant/60">
                        <span className="type-caption font-bold text-brand-on-surface-variant whitespace-nowrap">기준 금액열:</span>
                        <select
                          value={pConfig.sumColId || baseColId}
                          onChange={(e) => updateConfig(index, { sumColId: e.target.value })}
                          className="bg-brand-surface border border-brand-outline-variant hover:border-brand-primary text-brand-primary text-xs font-bold rounded px-1.5 py-0.5 outline-none cursor-pointer max-w-[140px] truncate"
                        >
                          {(availableAmountCols.length > 0 ? availableAmountCols : columns.filter((c) => c.id !== "checkbox" && c.id !== "index"))
                            .map((c, cIdx) => (
                              <option key={`sum-opt-${c.id}-${cIdx}`} value={c.id}>
                                {c.label || c.id}
                              </option>
                            ))}
                        </select>
                      </div>

                      {/* + 열 추가 드롭다운 */}
                      <div className="flex items-center gap-1">
                        <select
                          value=""
                          onChange={(e) => {
                            const colToAdd = e.target.value;
                            if (!colToAdd) return;
                            const currentCols = pConfig.topAmountSelectedCols || ["remarks"];
                            if (!currentCols.includes(colToAdd)) {
                              const diffColKey = `diff_${colToAdd}`;
                              const newCols = [...currentCols, colToAdd, diffColKey];
                              const colDef = columns.find((c) => c.id === colToAdd);
                              const diffLabel = `${colDef?.label || colToAdd} 차이`;

                              const currentOrder = pConfig.topAmountColumnOrder || [
                                "top_primary",
                                "top_sum",
                                "top_pct",
                                ...currentCols.map((c: string) => `extra_${c}`),
                              ];
                              const newOrder = [...currentOrder, `extra_${colToAdd}`, `extra_${diffColKey}`];

                              const customLabels = {
                                ...(pConfig.customColLabels || {}),
                                [`extra_${diffColKey}`]: diffLabel,
                              };
                              const diffDirections = {
                                ...(pConfig.topAmountDiffDirections || {}),
                                [diffColKey]: "A_TO_B",
                              };

                              updateConfig(index, {
                                topAmountSelectedCols: newCols,
                                topAmountColumnOrder: newOrder,
                                customColLabels: customLabels,
                                topAmountDiffDirections: diffDirections,
                              });
                            }
                          }}
                          className="bg-brand-surface-high border border-brand-outline-variant hover:border-brand-primary text-brand-primary text-xs font-bold rounded-lg px-2 py-1 outline-none cursor-pointer"
                        >
                          <option value="">+ 추가 열 선택</option>
                          {columns
                            .filter((c) => c.id !== "checkbox" && c.id !== "index")
                            .map((c, cIdx) => (
                              <option key={`extra-opt-${c.id}-${cIdx}`} value={c.id}>
                                {c.label || c.id}
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {/* Body Content */}
                {data.length > 0 ? (
                  <div className="flex-1 overflow-x-auto overflow-y-auto bg-brand-surface-high border border-brand-outline-variant rounded-lg p-2 min-h-[220px]">
                    {isTableCategory ? (
                      <div className={`flex ${tableChunks.length > 1 ? "flex-row gap-4 items-start" : "flex-col"} w-max`}>
                        {tableChunks.map((chunkData, chunkIdx) => {
                          const activeRate = exchangeRates?.USD_KRW || 1340;
                          const chunkSum = chunkData.reduce((acc: number, r: any) => acc + (r.value || 0), 0);
                          const chunkCompSum = chunkData.reduce((acc: number, r: any) => acc + (r.compValue || 0), 0);
                          const isLastChunk = chunkIdx === tableChunks.length - 1;

                          if (chartType === "topAmountTable") {
                            const topPrimaryColId = pConfig.topAmountPrimaryColId || (columns.some((c) => c.id === "field") ? "field" : "title");
                            const topExtraCols: string[] = pConfig.topAmountSelectedCols || ["remarks"];
                            const allAvailableCols = ["top_primary", "top_sum", "top_pct", ...topExtraCols.map((c) => `extra_${c}`)];

                            const rawOrder: string[] = pConfig.topAmountColumnOrder || allAvailableCols;
                            const orderedColKeys: string[] = Array.from(new Set([
                              ...rawOrder.filter((k) => allAvailableCols.includes(k)),
                              ...allAvailableCols,
                            ]));

                            return (
                              <table
                                key={`table-chunk-${chunkIdx}`}
                                className={`bg-brand-surface rounded overflow-hidden table-fixed w-max border-collapse ${
                                  pConfig.fitRowsToWidget ? "h-full" : ""
                                } ${pConfig.isOneLine !== false ? "whitespace-nowrap [&_td]:truncate" : ""}`}
                              >
                                <colgroup>
                                  {orderedColKeys.map((colKey, kIdx) => {
                                    const defaultW =
                                      colKey === "top_primary"
                                        ? "160px"
                                        : colKey === "top_sum"
                                        ? "130px"
                                        : colKey === "top_pct"
                                        ? "75px"
                                        : "130px";
                                    return (
                                      <col
                                        key={`col-${colKey}-${kIdx}`}
                                        style={{
                                          width: getColWidth(index, colKey, defaultW),
                                          minWidth: getColWidth(index, colKey, defaultW),
                                        }}
                                      />
                                    );
                                  })}
                                </colgroup>
                                <thead className="bg-brand-surface-highest sticky top-0 z-10 shadow-sm h-9">
                                  <tr>
                                    {orderedColKeys.map((colKey, kIdx) => {
                                      let headerTitle = "";
                                      let defaultTitle = "";
                                      const isExtra = colKey.startsWith("extra_");
                                      const extraColId = isExtra ? colKey.replace("extra_", "") : undefined;

                                      if (colKey === "top_primary") {
                                        defaultTitle =
                                          topPrimaryColId === "field"
                                            ? "구분"
                                            : topPrimaryColId === "title"
                                            ? "항목명"
                                            : topPrimaryColId === "wbs"
                                            ? "WBS"
                                            : topPrimaryColId === "item_no"
                                            ? "번호"
                                            : columns.find((c) => c.id === topPrimaryColId)?.label || topPrimaryColId;
                                        headerTitle = pConfig.customColLabels?.top_primary || defaultTitle;
                                      } else if (colKey === "top_sum") {
                                        const curSumCol = columns.find((c) => c.id === (pConfig.sumColId || panelBaseColId || baseColId));
                                        defaultTitle = curSumCol?.label || baseColLabel || "견적금액";
                                        headerTitle = pConfig.customColLabels?.top_sum || defaultTitle;
                                      } else if (colKey === "top_pct") {
                                        defaultTitle = "비율";
                                        headerTitle = pConfig.customColLabels?.top_pct || defaultTitle;
                                      } else if (isExtra && extraColId) {
                                        const isDiff = extraColId.startsWith("diff_");
                                        const targetColForDiff = isDiff ? extraColId.replace("diff_", "") : undefined;
                                        if (isDiff && targetColForDiff) {
                                          const targetColDef = columns.find((c) => c.id === targetColForDiff);
                                          defaultTitle = `${targetColDef?.label || targetColForDiff} 차이`;
                                        } else {
                                          const colDef = columns.find((c) => c.id === extraColId);
                                          defaultTitle = colDef?.label || extraColId;
                                        }
                                        headerTitle = pConfig.customColLabels?.[colKey] || defaultTitle;
                                      }

                                      const colWidthVal = getColWidth(
                                        index,
                                        colKey,
                                        colKey === "top_primary"
                                          ? "160px"
                                          : colKey === "top_sum"
                                          ? "130px"
                                          : colKey === "top_pct"
                                          ? "75px"
                                          : "130px"
                                      );

                                      return (
                                        <th
                                          key={`th-${colKey}-${kIdx}`}
                                          draggable={!editingHeader}
                                          onDragStart={(e) => {
                                            setDraggedTopCol({ panelIndex: index, colKey });
                                            e.dataTransfer.effectAllowed = "move";
                                            e.dataTransfer.setData("text/plain", colKey);
                                          }}
                                          onDragOver={(e) => {
                                            e.preventDefault();
                                            e.dataTransfer.dropEffect = "move";
                                          }}
                                          onDrop={(e) => {
                                            e.preventDefault();
                                            if (!draggedTopCol || draggedTopCol.panelIndex !== index || draggedTopCol.colKey === colKey) return;
                                            const nextOrder = [...orderedColKeys];
                                            const srcIdx = nextOrder.indexOf(draggedTopCol.colKey);
                                            const tgtIdx = nextOrder.indexOf(colKey);
                                            if (srcIdx !== -1 && tgtIdx !== -1) {
                                              nextOrder.splice(srcIdx, 1);
                                              nextOrder.splice(tgtIdx, 0, draggedTopCol.colKey);
                                              updateConfig(index, { topAmountColumnOrder: nextOrder });
                                            }
                                            setDraggedTopCol(null);
                                          }}
                                          onContextMenu={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            setTopColContextMenu({
                                              x: e.clientX,
                                              y: e.clientY,
                                              panelIndex: index,
                                              colKey,
                                              extraColId,
                                            });
                                          }}
                                          onDoubleClick={() => setEditingHeader({ panelIndex: index, colKey, currentText: headerTitle })}
                                          className="px-2 py-1 border-r border-b border-brand-outline-variant text-center select-none relative group cursor-pointer hover:bg-brand-surface-high/60 transition-colors"
                                          style={{
                                            width: colWidthVal,
                                            minWidth: colWidthVal,
                                            maxWidth: colWidthVal,
                                            boxSizing: "border-box",
                                          }}
                                          title="더블클릭: 제목 수정 | 우클릭: 항목 변경 및 설정 | 드래그: 열 순서 이동"
                                        >
                                          {editingHeader?.panelIndex === index && editingHeader?.colKey === colKey ? (
                                            <input
                                              autoFocus
                                              value={editingHeader.currentText}
                                              onChange={(e) => setEditingHeader({ ...editingHeader, currentText: e.target.value })}
                                              onBlur={() => handleSaveHeaderLabel(index, colKey, editingHeader.currentText)}
                                              onKeyDown={(e) => {
                                                if (e.key === "Enter") handleSaveHeaderLabel(index, colKey, editingHeader.currentText);
                                              }}
                                              className="w-full bg-brand-surface text-center font-bold text-xs text-brand-on-surface border border-brand-primary rounded px-1"
                                            />
                                          ) : (
                                            <div className="flex items-center justify-between gap-1 w-full">
                                              <div className="flex items-center gap-1 min-w-0 flex-1 justify-center">
                                                <GripVertical size={11} className="text-brand-on-surface-variant/40 shrink-0 cursor-grab group-hover:text-brand-primary transition-colors" />
                                                {isExtra && extraColId?.startsWith("diff_") ? (
                                                  <div className="flex items-center gap-1">
                                                    <div className="truncate text-center font-bold text-xs">
                                                      {renderTwoLineHeader(headerTitle)}
                                                    </div>
                                                    <button
                                                      type="button"
                                                      onClick={(e) => {
                                                        e.stopPropagation();
                                                        const curDir = pConfig.topAmountDiffDirections?.[extraColId] || "A_TO_B";
                                                        const nextDir = curDir === "A_TO_B" ? "B_TO_A" : "A_TO_B";
                                                        const nextDirs = { ...(pConfig.topAmountDiffDirections || {}), [extraColId]: nextDir };
                                                        updateConfig(index, { topAmountDiffDirections: nextDirs });
                                                      }}
                                                      className="px-1.5 py-0.5 type-caption font-bold rounded border bg-brand-surface border-brand-primary text-brand-primary hover:bg-brand-primary hover:text-accent-on transition-all cursor-pointer shadow-xs shrink-0"
                                                      title={`차이 계산 방향 (클릭하여 전환)\n현재: ${
                                                        (pConfig.topAmountDiffDirections?.[extraColId] || "A_TO_B") === "A_TO_B"
                                                          ? "A → B (추가열 - 기준열)"
                                                          : "B → A (기준열 - 추가열)"
                                                      }`}
                                                    >
                                                      {(pConfig.topAmountDiffDirections?.[extraColId] || "A_TO_B") === "A_TO_B" ? "A→B" : "B→A"}
                                                    </button>
                                                  </div>
                                                ) : (
                                                  <div className="truncate text-center">
                                                    {colKey === "top_sum"
                                                      ? renderTwoLineHeader(headerTitle, `(${bulkCurSym.trim()})`)
                                                      : colKey === "top_pct"
                                                      ? renderTwoLineHeader(headerTitle, "(%)")
                                                      : renderTwoLineHeader(headerTitle)}
                                                  </div>
                                                )}
                                              </div>
                                              {isExtra && (
                                                <button
                                                  type="button"
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    const isDiff = extraColId?.startsWith("diff_");
                                                    const relatedDiffCol = !isDiff ? `diff_${extraColId}` : undefined;
                                                    const newCols = topExtraCols.filter((c) => c !== extraColId && c !== relatedDiffCol);
                                                    const newOrder = orderedColKeys.filter((k) => k !== colKey && k !== `extra_${relatedDiffCol}`);
                                                    updateConfig(index, { topAmountSelectedCols: newCols, topAmountColumnOrder: newOrder });
                                                  }}
                                                  className="text-brand-on-surface-variant/40 hover:text-[var(--status-danger-fg)] p-0.5 rounded cursor-pointer shrink-0"
                                                  title="이 열 삭제"
                                                >
                                                  <X size={11} />
                                                </button>
                                              )}
                                            </div>
                                          )}

                                          {/* 짙은 남색 리사이즈 핸들 */}
                                          <div
                                            className="absolute right-0 top-0 bottom-0 w-3 flex items-center justify-center cursor-col-resize hover:bg-[var(--surface-subtle)] group/resizer z-20"
                                            title="드래그하여 열 너비 조절"
                                            onMouseDown={(e) => {
                                              e.preventDefault();
                                              e.stopPropagation();
                                              const th = e.currentTarget.parentElement;
                                              const startWidth = th?.getBoundingClientRect().width || 0;
                                              resizingColRef.current = {
                                                id: colKey,
                                                startX: e.clientX,
                                                startWidth,
                                                panelIndex: index,
                                              };
                                              currentWidthRef.current = startWidth;
                                              setResizingCol({
                                                id: colKey,
                                                startX: e.clientX,
                                                startWidth,
                                                panelIndex: index,
                                              });
                                            }}
                                          >
                                            <div
                                              className={`transition-all rounded-full ${
                                                resizingCol?.id === colKey && resizingCol.panelIndex === index
                                                  ? "bg-[var(--accent)] h-full w-[4px] border-l border-r border-[var(--border-strong)]"
                                                  : "h-4 w-[2px] bg-[var(--border-strong)] group-hover/resizer:bg-[var(--accent)] group-hover/resizer:h-full group-hover/resizer:w-[3px]"
                                              }`}
                                            />
                                          </div>
                                        </th>
                                      );
                                    })}
                                  </tr>
                                </thead>
                                <tbody>
                                  {chunkData.map((row: any, rIdx: number) => (
                                    <tr
                                      key={row.id ? `${row.id}-${rIdx}` : `${row.name || 'row'}-${rIdx}`}
                                      className="border-b border-brand-outline-variant/40 hover:bg-brand-surface-high transition-colors bg-brand-surface"
                                    >
                                      {orderedColKeys.map((colKey) => {
                                        const colWidthVal = getColWidth(
                                          index,
                                          colKey,
                                          colKey === "top_primary"
                                            ? "160px"
                                            : colKey === "top_sum"
                                            ? "130px"
                                            : colKey === "top_pct"
                                            ? "75px"
                                            : "130px"
                                        );

                                        if (colKey === "top_primary") {
                                          return (
                                            <td
                                              key="td-primary"
                                              className="px-2 py-1 border-r border-brand-outline-variant/40 text-center font-bold text-brand-on-surface h-8 cursor-pointer align-middle group/cell"
                                              style={{
                                                width: colWidthVal,
                                                minWidth: colWidthVal,
                                                maxWidth: colWidthVal,
                                                boxSizing: "border-box",
                                              }}
                                              onClick={() => {
                                                window.dispatchEvent(
                                                  new CustomEvent("apply-spreadsheet-filter", {
                                                    detail: {
                                                      colId: topPrimaryColId,
                                                      value: row.name,
                                                      label: pConfig.title || "상위금액 분석",
                                                      filterMode: "contains",
                                                    },
                                                  })
                                                );
                                              }}
                                              title={`클릭 시 스프레드시트에서 [${row.name}] 필터링`}
                                            >
                                              <div className="flex items-center justify-center gap-1">
                                                <span className="truncate group-hover/cell:text-[var(--status-warning-fg)] transition-all font-bold">
                                                  {row.name}
                                                </span>
                                              </div>
                                            </td>
                                          );
                                        }

                                        if (colKey === "top_sum") {
                                          return (
                                            <td
                                              key="td-sum"
                                              className="px-2 py-1 border-r border-brand-outline-variant/40 num-cell text-brand-primary/90 font-medium align-middle"
                                              style={{
                                                width: colWidthVal,
                                                minWidth: colWidthVal,
                                                maxWidth: colWidthVal,
                                                boxSizing: "border-box",
                                              }}
                                            >
                                              {formatNumber(row.value)}
                                            </td>
                                          );
                                        }

                                        if (colKey === "top_pct") {
                                          return (
                                            <td
                                              key="td-pct"
                                              className="px-2 py-1 border-r border-brand-outline-variant/40 num-cell text-brand-on-surface-variant align-middle"
                                              style={{
                                                width: colWidthVal,
                                                minWidth: colWidthVal,
                                                maxWidth: colWidthVal,
                                                boxSizing: "border-box",
                                              }}
                                            >
                                              {row.percentage ? row.percentage.toFixed(1) : "0.0"}%
                                            </td>
                                          );
                                        }

                                        // Extra column
                                        const extraColId = colKey.replace("extra_", "");
                                        const isDiff = extraColId.startsWith("diff_");
                                        const targetColForDiff = isDiff ? extraColId.replace("diff_", "") : undefined;

                                        if (isDiff && targetColForDiff) {
                                          const curDir = pConfig.topAmountDiffDirections?.[extraColId] || "A_TO_B";
                                          const valA = row.value;
                                          const rawValB =
                                            row.colValues?.[targetColForDiff] ??
                                            resolveColumnValue(row.req, targetColForDiff, columns, tabDataMap, tabs, exchangeRates);
                                          let numB = Number(String(rawValB || "0").replace(/[^0-9.-]+/g, "")) || 0;
                                          if (bulkKpiCurrency === "KRW") numB = Math.round(numB * activeRate);
                                          const diffVal = curDir === "A_TO_B" ? (numB - valA) : (valA - numB);
                                          const isInc = diffVal > 0;
                                          const isDec = diffVal < 0;

                                          return (
                                            <td
                                              key={`td-${colKey}`}
                                              className={`px-2 py-1 border-r border-brand-outline-variant/40 text-xs num-cell font-bold align-middle truncate ${
                                                isInc ? "text-[var(--status-danger-fg)]" : isDec ? "text-[var(--accent)]" : "text-[var(--fg-muted)]"
                                              }`}
                                              style={{
                                                width: colWidthVal,
                                                minWidth: colWidthVal,
                                                maxWidth: colWidthVal,
                                                boxSizing: "border-box",
                                              }}
                                              title={`${curDir === "A_TO_B" ? "추가열(B) - 기준열(A)" : "기준열(A) - 추가열(B)"}: ${formatNumber(diffVal)}`}
                                            >
                                              {isInc ? `▲ ${formatNumber(diffVal)}` : isDec ? `▼ ${formatNumber(Math.abs(diffVal))}` : "0"}
                                            </td>
                                          );
                                        }

                                        const cellVal =
                                          row.colValues?.[extraColId] ??
                                          resolveColumnValue(row.req, extraColId, columns, tabDataMap, tabs, exchangeRates);
                                        const strVal = cellVal !== undefined && cellVal !== null ? String(cellVal) : "-";
                                        const cleanNumStr = strVal.replace(/[^\d.-]/g, "");
                                        const isNumeric = cleanNumStr !== "" && !isNaN(Number(cleanNumStr)) && !strVal.match(/^[A-Za-z가-힣]/);
                                        let numVal = Number(cleanNumStr);
                                        if (bulkKpiCurrency === "KRW" && isNumeric) {
                                          const extraColObj = columns.find((c) => c.id === extraColId);
                                          const isAlreadyKrw = extraColObj?.currencyUnit === "KRW" || (extraColObj?.type as any) === "currency_krw";
                                          if (!isAlreadyKrw) {
                                            numVal = Math.round(numVal * activeRate);
                                          }
                                        }
                                        const formattedVal =
                                          isNumeric && !strVal.includes("-") && !isNaN(Number(cleanNumStr)) ? formatNumber(numVal) : strVal;

                                        return (
                                          <td
                                            key={`td-${colKey}`}
                                            className={`px-2 py-1 border-r border-brand-outline-variant/40 text-xs align-middle truncate ${
                                              isNumeric
                                                ? "num-cell text-brand-primary/90 font-medium"
                                                : "text-center text-brand-on-surface-variant"
                                            }`}
                                            style={{
                                              width: colWidthVal,
                                              minWidth: colWidthVal,
                                              maxWidth: colWidthVal,
                                              boxSizing: "border-box",
                                            }}
                                            title={strVal}
                                          >
                                            {isNumeric ? formattedVal : strVal}
                                          </td>
                                        );
                                      })}
                                    </tr>
                                  ))}
                                </tbody>
                                <tfoot className="bg-brand-surface-lowest sticky bottom-0 font-bold border-t border-brand-outline-variant shadow-sm h-8">
                                  <tr>
                                    {orderedColKeys.map((colKey) => {
                                      const colWidthVal = getColWidth(
                                        index,
                                        colKey,
                                        colKey === "top_primary"
                                          ? "160px"
                                          : colKey === "top_sum"
                                          ? "130px"
                                          : colKey === "top_pct"
                                          ? "75px"
                                          : "130px"
                                      );

                                      if (colKey === "top_primary") {
                                        return (
                                          <td
                                            key="tf-primary"
                                            className="px-2 py-1 border-r border-brand-outline-variant/40 text-center bg-brand-surface-lowest text-xs text-brand-on-surface-variant"
                                            style={{
                                              width: colWidthVal,
                                              minWidth: colWidthVal,
                                              maxWidth: colWidthVal,
                                            }}
                                          >
                                            {tableChunks.length > 1 ? (isLastChunk ? "총계" : "소계") : "총계"} ({chunkData.length}개)
                                          </td>
                                        );
                                      }

                                      if (colKey === "top_sum") {
                                        return (
                                          <td
                                            key="tf-sum"
                                            className="px-2 py-1 border-r border-brand-outline-variant/40 num-cell text-brand-primary bg-brand-surface-lowest font-bold"
                                            style={{
                                              width: colWidthVal,
                                              minWidth: colWidthVal,
                                              maxWidth: colWidthVal,
                                            }}
                                          >
                                            {formatNumber(chunkSum)}
                                          </td>
                                        );
                                      }

                                      if (colKey === "top_pct") {
                                        const effectiveBaseTotal = totalBaseColumnSum > 0 ? totalBaseColumnSum : totalSum;
                                        return (
                                          <td
                                            key="tf-pct"
                                            className="px-2 py-1 border-r border-brand-outline-variant/40 num-cell text-brand-primary bg-brand-surface-lowest"
                                            style={{
                                              width: colWidthVal,
                                              minWidth: colWidthVal,
                                              maxWidth: colWidthVal,
                                            }}
                                          >
                                            {effectiveBaseTotal > 0 ? ((chunkSum / effectiveBaseTotal) * 100).toFixed(1) : 0}%
                                          </td>
                                        );
                                      }

                                      const extraColId = colKey.replace("extra_", "");
                                      const isDiff = extraColId.startsWith("diff_");
                                      const targetColForDiff = isDiff ? extraColId.replace("diff_", "") : undefined;

                                      if (isDiff && targetColForDiff) {
                                        const curDir = pConfig.topAmountDiffDirections?.[extraColId] || "A_TO_B";
                                        let chunkDiffSum = 0;
                                        chunkData.forEach((r: any) => {
                                          const rawValB =
                                            r.colValues?.[targetColForDiff] ??
                                            resolveColumnValue(r.req, targetColForDiff, columns, tabDataMap, tabs, exchangeRates);
                                          let nB = Number(String(rawValB || "0").replace(/[^0-9.-]+/g, "")) || 0;
                                          if (bulkKpiCurrency === "KRW") nB = Math.round(nB * activeRate);
                                          const d = curDir === "A_TO_B" ? (nB - r.value) : (r.value - nB);
                                          chunkDiffSum += d;
                                        });
                                        const isInc = chunkDiffSum > 0;
                                        const isDec = chunkDiffSum < 0;

                                        return (
                                          <td
                                            key={`tf-${colKey}`}
                                            className={`px-2 py-1 border-r border-brand-outline-variant/40 num-cell bg-brand-surface-lowest text-xs font-bold ${
                                              isInc ? "text-[var(--status-danger-fg)]" : isDec ? "text-[var(--accent)]" : "text-[var(--fg-muted)]"
                                            }`}
                                            style={{
                                              width: colWidthVal,
                                              minWidth: colWidthVal,
                                              maxWidth: colWidthVal,
                                            }}
                                          >
                                            {isInc ? `▲ ${formatNumber(chunkDiffSum)}` : isDec ? `▼ ${formatNumber(Math.abs(chunkDiffSum))}` : "0"}
                                          </td>
                                        );
                                      }

                                      let extraColSum = 0;
                                      let hasNumeric = false;
                                      chunkData.forEach((r: any) => {
                                        const cVal =
                                          r.colValues?.[extraColId] ??
                                          resolveColumnValue(r.req, extraColId, columns, tabDataMap, tabs, exchangeRates);
                                        const clean = String(cVal || "").replace(/[^\d.-]/g, "");
                                        if (clean !== "" && !isNaN(Number(clean))) {
                                          hasNumeric = true;
                                          let n = Number(clean);
                                          if (bulkKpiCurrency === "KRW") {
                                            const exCol = columns.find((c) => c.id === extraColId);
                                            const isKrw = exCol?.currencyUnit === "KRW" || (exCol?.type as any) === "currency_krw";
                                            if (!isKrw) n = Math.round(n * activeRate);
                                          }
                                          extraColSum += n;
                                        }
                                      });

                                      return (
                                        <td
                                          key={`tf-${colKey}`}
                                          className={`px-2 py-1 border-r border-brand-outline-variant/40 bg-brand-surface-lowest text-xs ${
                                            hasNumeric ? "num-cell font-bold text-brand-primary" : ""
                                          }`}
                                          style={{
                                            width: colWidthVal,
                                            minWidth: colWidthVal,
                                            maxWidth: colWidthVal,
                                          }}
                                        >
                                          {hasNumeric ? formatNumber(extraColSum) : ""}
                                        </td>
                                      );
                                    })}
                                  </tr>
                                </tfoot>
                              </table>
                            );
                          }

                          return (
                            <table
                              key={`table-chunk-${chunkIdx}`}
                              className={`bg-brand-surface rounded overflow-hidden table-fixed w-max border-collapse ${
                                pConfig.fitRowsToWidget ? "h-full" : ""
                              } ${pConfig.isOneLine !== false ? "whitespace-nowrap [&_td]:truncate" : ""}`}
                            >
                              <colgroup>
                                <col style={{ width: getColWidth(index, "item", isCompActive ? "110px" : "130px"), minWidth: getColWidth(index, "item", isCompActive ? "110px" : "130px") }} />
                                {chartType === "summaryTable" && (
                                  <col style={{ width: getColWidth(index, "sourceDesc", isCompActive ? "120px" : "140px"), minWidth: getColWidth(index, "sourceDesc", isCompActive ? "120px" : "140px") }} />
                                )}
                                {pConfig.aggMode === "wbs" && chartType !== "summaryTable" && (
                                  <col style={{ width: getColWidth(index, "wbsDesc", "90px"), minWidth: getColWidth(index, "wbsDesc", "90px") }} />
                                )}
                                <col style={{ width: getColWidth(index, "sum", isCompActive ? "115px" : "135px"), minWidth: getColWidth(index, "sum", isCompActive ? "115px" : "135px") }} />
                                {isCompActive && (
                                  <>
                                    <col style={{ width: getColWidth(index, "compSum", "115px"), minWidth: getColWidth(index, "compSum", "115px") }} />
                                    <col style={{ width: getColWidth(index, "diff", "110px"), minWidth: getColWidth(index, "diff", "110px") }} />
                                  </>
                                )}
                                <col style={{ width: getColWidth(index, "percentage", "70px"), minWidth: getColWidth(index, "percentage", "70px") }} />
                                {panelShowReasons && chartType !== "summaryTable" && (
                                  <col style={{ width: getColWidth(index, "reason", "120px"), minWidth: getColWidth(index, "reason", "120px") }} />
                                )}
                              </colgroup>
                              <thead
                                className="bg-brand-surface-highest sticky top-0 z-10 shadow-sm h-9"
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  setHeaderMenu({ x: e.clientX, y: e.clientY });
                                }}
                              >
                                <tr>
                                  {/* 항목 열 (가운데 정렬 + 2줄 헤더 + 더블클릭 편집) */}
                                  <th
                                    className="px-2 py-1 border-b border-brand-outline-variant text-center text-brand-on-surface-variant font-semibold relative group select-none cursor-pointer"
                                    style={{
                                      width: getColWidth(index, "item", isCompActive ? "110px" : "130px"),
                                      minWidth: getColWidth(index, "item", isCompActive ? "110px" : "130px"),
                                      maxWidth: getColWidth(index, "item", isCompActive ? "110px" : "130px"),
                                      boxSizing: "border-box",
                                    }}
                                    onDoubleClick={() => setEditingHeader({ panelIndex: index, colKey: "item", currentText: itemHeaderLabel })}
                                    title="더블 클릭하여 열 이름 편집"
                                  >
                                    {editingHeader?.panelIndex === index && editingHeader?.colKey === "item" ? (
                                      <input
                                        autoFocus
                                        value={editingHeader.currentText}
                                        onChange={(e) => setEditingHeader({ ...editingHeader, currentText: e.target.value })}
                                        onBlur={() => handleSaveHeaderLabel(index, "item", editingHeader.currentText)}
                                        onKeyDown={(e) => {
                                          if (e.key === "Enter") handleSaveHeaderLabel(index, "item", editingHeader.currentText);
                                        }}
                                        className="w-full bg-brand-surface text-center font-bold text-xs text-brand-on-surface border border-brand-primary rounded px-1"
                                      />
                                    ) : (
                                      renderTwoLineHeader(itemHeaderLabel)
                                    )}
                                    <div
                                      className="absolute right-0 top-0 bottom-0 w-3 flex items-center justify-center cursor-col-resize hover:bg-[var(--surface-subtle)] group/resizer z-20"
                                      title="드래그하여 열 너비 조절"
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        const th = e.currentTarget.parentElement;
                                        const startWidth = th?.getBoundingClientRect().width || 0;
                                        resizingColRef.current = {
                                          id: "item",
                                          startX: e.clientX,
                                          startWidth,
                                          panelIndex: index,
                                        };
                                        currentWidthRef.current = startWidth;
                                        setResizingCol({
                                          id: "item",
                                          startX: e.clientX,
                                          startWidth,
                                          panelIndex: index,
                                        });
                                      }}
                                    >
                                      <div
                                        className={`transition-all rounded-full ${
                                          resizingCol?.id === "item" && resizingCol.panelIndex === index
                                            ? "bg-[var(--accent)] h-full w-[4px] border-l border-r border-[var(--border-strong)]"
                                            : "h-4 w-[2px] bg-[var(--border-strong)] group-hover/resizer:bg-[var(--accent)] group-hover/resizer:h-full group-hover/resizer:w-[3px]"
                                        }`}
                                      />
                                    </div>
                                  </th>

                                  {chartType === "summaryTable" && (
                                    <th
                                      className="px-2 py-1 border-b border-brand-outline-variant text-center text-brand-on-surface-variant font-semibold select-none relative group"
                                      style={{
                                        width: getColWidth(index, "sourceDesc", isCompActive ? "120px" : "140px"),
                                        minWidth: getColWidth(index, "sourceDesc", isCompActive ? "120px" : "140px"),
                                        maxWidth: getColWidth(index, "sourceDesc", isCompActive ? "120px" : "140px"),
                                        boxSizing: "border-box",
                                      }}
                                    >
                                      {renderTwoLineHeader("구성 분야", "(합산 내역)")}
                                      <div
                                        className="absolute right-0 top-0 bottom-0 w-3 flex items-center justify-center cursor-col-resize hover:bg-[var(--surface-subtle)] group/resizer z-20"
                                        title="드래그하여 열 너비 조절"
                                        onMouseDown={(e) => {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          const th = e.currentTarget.parentElement;
                                          const startWidth = th?.getBoundingClientRect().width || 0;
                                          resizingColRef.current = {
                                            id: "sourceDesc",
                                            startX: e.clientX,
                                            startWidth,
                                            panelIndex: index,
                                          };
                                          currentWidthRef.current = startWidth;
                                          setResizingCol({
                                            id: "sourceDesc",
                                            startX: e.clientX,
                                            startWidth,
                                            panelIndex: index,
                                          });
                                        }}
                                      >
                                        <div
                                          className={`transition-all rounded-full ${
                                            resizingCol?.id === "sourceDesc" && resizingCol.panelIndex === index
                                              ? "bg-[var(--accent)] h-full w-[4px] border-l border-r border-[var(--border-strong)]"
                                              : "h-4 w-[2px] bg-[var(--border-strong)] group-hover/resizer:bg-[var(--accent)] group-hover/resizer:h-full group-hover/resizer:w-[3px]"
                                          }`}
                                        />
                                      </div>
                                    </th>
                                  )}

                                  {pConfig.aggMode === "wbs" && chartType !== "summaryTable" && (
                                    <th
                                      className="px-2 py-1 border-b border-brand-outline-variant text-center text-brand-on-surface-variant font-semibold relative group select-none"
                                      style={{
                                        width: getColWidth(index, "wbsDesc", "90px"),
                                        minWidth: getColWidth(index, "wbsDesc", "90px"),
                                        maxWidth: getColWidth(index, "wbsDesc", "90px"),
                                        boxSizing: "border-box",
                                      }}
                                    >
                                      {renderTwoLineHeader("내용", "(SWBS)")}
                                      <div
                                        className="absolute right-0 top-0 bottom-0 w-3 flex items-center justify-center cursor-col-resize hover:bg-[var(--surface-subtle)] group/resizer z-20"
                                        title="드래그하여 열 너비 조절"
                                        onMouseDown={(e) => {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          const th = e.currentTarget.parentElement;
                                          const startWidth = th?.getBoundingClientRect().width || 0;
                                          resizingColRef.current = {
                                            id: "wbsDesc",
                                            startX: e.clientX,
                                            startWidth,
                                            panelIndex: index,
                                          };
                                          currentWidthRef.current = startWidth;
                                          setResizingCol({
                                            id: "wbsDesc",
                                            startX: e.clientX,
                                            startWidth,
                                            panelIndex: index,
                                          });
                                        }}
                                      >
                                        <div
                                          className={`transition-all rounded-full ${
                                            resizingCol?.id === "wbsDesc" && resizingCol.panelIndex === index
                                              ? "bg-[var(--accent)] h-full w-[4px] border-l border-r border-[var(--border-strong)]"
                                              : "h-4 w-[2px] bg-[var(--border-strong)] group-hover/resizer:bg-[var(--accent)] group-hover/resizer:h-full group-hover/resizer:w-[3px]"
                                          }`}
                                        />
                                      </div>
                                    </th>
                                  )}

                                  {/* 기준 견적금액 열 */}
                                  <th
                                    className="px-2 py-1 border-b border-brand-outline-variant text-brand-on-surface-variant font-semibold text-right relative group select-none cursor-pointer"
                                    style={{
                                      width: getColWidth(index, "sum", isCompActive ? "115px" : "135px"),
                                      minWidth: getColWidth(index, "sum", isCompActive ? "115px" : "135px"),
                                      maxWidth: getColWidth(index, "sum", isCompActive ? "115px" : "135px"),
                                      boxSizing: "border-box",
                                    }}
                                    onDoubleClick={() => setEditingHeader({ panelIndex: index, colKey: "sum", currentText: baseColLabel })}
                                    title="더블 클릭하여 열 이름 편집"
                                  >
                                    {editingHeader?.panelIndex === index && editingHeader?.colKey === "sum" ? (
                                      <input
                                        autoFocus
                                        value={editingHeader.currentText}
                                        onChange={(e) => setEditingHeader({ ...editingHeader, currentText: e.target.value })}
                                        onBlur={() => handleSaveHeaderLabel(index, "sum", editingHeader.currentText)}
                                        onKeyDown={(e) => {
                                          if (e.key === "Enter") handleSaveHeaderLabel(index, "sum", editingHeader.currentText);
                                        }}
                                        className="w-full bg-brand-surface text-right font-bold text-xs text-brand-on-surface border border-brand-primary rounded px-1"
                                      />
                                    ) : (
                                      renderTwoLineHeader(baseColLabel, `(${bulkCurSym.trim()})`)
                                    )}
                                    <div
                                      className="absolute right-0 top-0 bottom-0 w-3 flex items-center justify-center cursor-col-resize hover:bg-[var(--surface-subtle)] group/resizer z-20"
                                      title="드래그하여 열 너비 조절"
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        const th = e.currentTarget.parentElement;
                                        const startWidth = th?.getBoundingClientRect().width || 0;
                                        resizingColRef.current = {
                                          id: "sum",
                                          startX: e.clientX,
                                          startWidth,
                                          panelIndex: index,
                                        };
                                        currentWidthRef.current = startWidth;
                                        setResizingCol({
                                          id: "sum",
                                          startX: e.clientX,
                                          startWidth,
                                          panelIndex: index,
                                        });
                                      }}
                                    >
                                      <div
                                        className={`transition-all rounded-full ${
                                          resizingCol?.id === "sum" && resizingCol.panelIndex === index
                                            ? "bg-[var(--accent)] h-full w-[4px] border-l border-r border-[var(--border-strong)]"
                                            : "h-4 w-[2px] bg-[var(--border-strong)] group-hover/resizer:bg-[var(--accent)] group-hover/resizer:h-full group-hover/resizer:w-[3px]"
                                        }`}
                                      />
                                    </div>
                                  </th>

                                  {/* 비교 견적금액 열 & 차이 열 (비교대상 - 기준대상) */}
                                  {isCompActive && (
                                    <>
                                      <th
                                        className="px-2 py-1 border-b border-brand-outline-variant text-brand-on-surface-variant font-semibold text-right relative group select-none cursor-pointer"
                                        style={{
                                          width: getColWidth(index, "compSum", "115px"),
                                          minWidth: getColWidth(index, "compSum", "115px"),
                                          maxWidth: getColWidth(index, "compSum", "115px"),
                                          boxSizing: "border-box",
                                        }}
                                        onDoubleClick={() => setEditingHeader({ panelIndex: index, colKey: "compSum", currentText: compColLabel })}
                                        title="더블 클릭하여 열 이름 편집"
                                      >
                                        {editingHeader?.panelIndex === index && editingHeader?.colKey === "compSum" ? (
                                          <input
                                            autoFocus
                                            value={editingHeader.currentText}
                                            onChange={(e) => setEditingHeader({ ...editingHeader, currentText: e.target.value })}
                                            onBlur={() => handleSaveHeaderLabel(index, "compSum", editingHeader.currentText)}
                                            onKeyDown={(e) => {
                                              if (e.key === "Enter") handleSaveHeaderLabel(index, "compSum", editingHeader.currentText);
                                            }}
                                            className="w-full bg-brand-surface text-right font-bold text-xs text-brand-on-surface border border-brand-primary rounded px-1"
                                          />
                                        ) : (
                                          renderTwoLineHeader(compColLabel, `(${bulkCurSym.trim()})`)
                                        )}
                                        <div
                                          className="absolute right-0 top-0 bottom-0 w-3 flex items-center justify-center cursor-col-resize hover:bg-[var(--surface-subtle)] group/resizer z-20"
                                          title="드래그하여 열 너비 조절"
                                          onMouseDown={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            const th = e.currentTarget.parentElement;
                                            const startWidth = th?.getBoundingClientRect().width || 0;
                                            resizingColRef.current = {
                                              id: "compSum",
                                              startX: e.clientX,
                                              startWidth,
                                              panelIndex: index,
                                            };
                                            currentWidthRef.current = startWidth;
                                            setResizingCol({
                                              id: "compSum",
                                              startX: e.clientX,
                                              startWidth,
                                              panelIndex: index,
                                            });
                                          }}
                                        >
                                          <div
                                            className={`transition-all rounded-full ${
                                              resizingCol?.id === "compSum" && resizingCol.panelIndex === index
                                                ? "bg-[var(--accent)] h-full w-[4px] border-l border-r border-[var(--border-strong)]"
                                                : "h-4 w-[2px] bg-[var(--border-strong)] group-hover/resizer:bg-[var(--accent)] group-hover/resizer:h-full group-hover/resizer:w-[3px]"
                                            }`}
                                          />
                                        </div>
                                      </th>
                                      <th
                                        className="px-2 py-1 border-b border-brand-outline-variant text-brand-on-surface-variant font-semibold text-right relative group select-none cursor-pointer"
                                        style={{
                                          width: getColWidth(index, "diff", "110px"),
                                          minWidth: getColWidth(index, "diff", "110px"),
                                          maxWidth: getColWidth(index, "diff", "110px"),
                                          boxSizing: "border-box",
                                        }}
                                        onDoubleClick={() => setEditingHeader({ panelIndex: index, colKey: "diff", currentText: diffHeaderLabel })}
                                        title="더블 클릭하여 열 이름 편집"
                                      >
                                        {editingHeader?.panelIndex === index && editingHeader?.colKey === "diff" ? (
                                          <input
                                            autoFocus
                                            value={editingHeader.currentText}
                                            onChange={(e) => setEditingHeader({ ...editingHeader, currentText: e.target.value })}
                                            onBlur={() => handleSaveHeaderLabel(index, "diff", editingHeader.currentText)}
                                            onKeyDown={(e) => {
                                              if (e.key === "Enter") handleSaveHeaderLabel(index, "diff", editingHeader.currentText);
                                            }}
                                            className="w-full bg-brand-surface text-right font-bold text-xs text-brand-on-surface border border-brand-primary rounded px-1"
                                          />
                                        ) : (
                                          renderTwoLineHeader(diffHeaderLabel, "(비교 - 기준)")
                                        )}
                                        <div
                                          className="absolute right-0 top-0 bottom-0 w-3 flex items-center justify-center cursor-col-resize hover:bg-[var(--surface-subtle)] group/resizer z-20"
                                          title="드래그하여 열 너비 조절"
                                          onMouseDown={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            const th = e.currentTarget.parentElement;
                                            const startWidth = th?.getBoundingClientRect().width || 0;
                                            resizingColRef.current = {
                                              id: "diff",
                                              startX: e.clientX,
                                              startWidth,
                                              panelIndex: index,
                                            };
                                            currentWidthRef.current = startWidth;
                                            setResizingCol({
                                              id: "diff",
                                              startX: e.clientX,
                                              startWidth,
                                              panelIndex: index,
                                            });
                                          }}
                                        >
                                          <div
                                            className={`transition-all rounded-full ${
                                              resizingCol?.id === "diff" && resizingCol.panelIndex === index
                                                ? "bg-[var(--accent)] h-full w-[4px] border-l border-r border-[var(--border-strong)]"
                                                : "h-4 w-[2px] bg-[var(--border-strong)] group-hover/resizer:bg-[var(--accent)] group-hover/resizer:h-full group-hover/resizer:w-[3px]"
                                            }`}
                                          />
                                        </div>
                                      </th>
                                    </>
                                  )}

                                  {/* 비율 열 */}
                                  <th
                                    className="px-2 py-1 border-b border-brand-outline-variant text-brand-on-surface-variant font-semibold text-right relative group select-none cursor-pointer"
                                    style={{
                                      width: getColWidth(index, "percentage", "70px"),
                                      minWidth: getColWidth(index, "percentage", "70px"),
                                      maxWidth: getColWidth(index, "percentage", "70px"),
                                      boxSizing: "border-box",
                                    }}
                                    onDoubleClick={() => setEditingHeader({ panelIndex: index, colKey: "percentage", currentText: percentageHeaderLabel })}
                                    title="더블 클릭하여 열 이름 편집"
                                  >
                                    {editingHeader?.panelIndex === index && editingHeader?.colKey === "percentage" ? (
                                      <input
                                        autoFocus
                                        value={editingHeader.currentText}
                                        onChange={(e) => setEditingHeader({ ...editingHeader, currentText: e.target.value })}
                                        onBlur={() => handleSaveHeaderLabel(index, "percentage", editingHeader.currentText)}
                                        onKeyDown={(e) => {
                                          if (e.key === "Enter") handleSaveHeaderLabel(index, "percentage", editingHeader.currentText);
                                        }}
                                        className="w-full bg-brand-surface text-right font-bold text-xs text-brand-on-surface border border-brand-primary rounded px-1"
                                      />
                                    ) : (
                                      renderTwoLineHeader(percentageHeaderLabel, "(%)")
                                    )}
                                    <div
                                      className="absolute right-0 top-0 bottom-0 w-3 flex items-center justify-center cursor-col-resize hover:bg-[var(--surface-subtle)] group/resizer z-20"
                                      title="드래그하여 열 너비 조절"
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        const th = e.currentTarget.parentElement;
                                        const startWidth = th?.getBoundingClientRect().width || 0;
                                        resizingColRef.current = {
                                          id: "percentage",
                                          startX: e.clientX,
                                          startWidth,
                                          panelIndex: index,
                                        };
                                        currentWidthRef.current = startWidth;
                                        setResizingCol({
                                          id: "percentage",
                                          startX: e.clientX,
                                          startWidth,
                                          panelIndex: index,
                                        });
                                      }}
                                    >
                                      <div
                                        className={`transition-all rounded-full ${
                                          resizingCol?.id === "percentage" && resizingCol.panelIndex === index
                                            ? "bg-[var(--accent)] h-full w-[4px] border-l border-r border-[var(--border-strong)]"
                                            : "h-4 w-[2px] bg-[var(--border-strong)] group-hover/resizer:bg-[var(--accent)] group-hover/resizer:h-full group-hover/resizer:w-[3px]"
                                        }`}
                                      />
                                    </div>
                                  </th>

                                  {panelShowReasons && chartType !== "summaryTable" && (
                                    <th
                                      className="px-2 py-1 border-b border-brand-outline-variant text-brand-on-surface-variant font-semibold relative group select-none"
                                      style={{
                                        width: getColWidth(index, "reason", "120px"),
                                        minWidth: getColWidth(index, "reason", "120px"),
                                        maxWidth: getColWidth(index, "reason", "120px"),
                                        boxSizing: "border-box",
                                      }}
                                    >
                                      {renderTwoLineHeader("증액분 사유")}
                                      <div
                                        className="absolute right-0 top-0 bottom-0 w-3 flex items-center justify-center cursor-col-resize hover:bg-[var(--surface-subtle)] group/resizer z-20"
                                        title="드래그하여 열 너비 조절"
                                        onMouseDown={(e) => {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          const th = e.currentTarget.parentElement;
                                          const startWidth = th?.getBoundingClientRect().width || 0;
                                          resizingColRef.current = {
                                            id: "reason",
                                            startX: e.clientX,
                                            startWidth,
                                            panelIndex: index,
                                          };
                                          currentWidthRef.current = startWidth;
                                          setResizingCol({
                                            id: "reason",
                                            startX: e.clientX,
                                            startWidth,
                                            panelIndex: index,
                                          });
                                        }}
                                      >
                                        <div
                                          className={`transition-all rounded-full ${
                                            resizingCol?.id === "reason" && resizingCol.panelIndex === index
                                              ? "bg-[var(--accent)] h-full w-[4px] border-l border-r border-[var(--border-strong)]"
                                              : "h-4 w-[2px] bg-[var(--border-strong)] group-hover/resizer:bg-[var(--accent)] group-hover/resizer:h-full group-hover/resizer:w-[3px]"
                                          }`}
                                        />
                                      </div>
                                    </th>
                                  )}
                                </tr>
                              </thead>
                              <tbody>
                                {chunkData.map((row: any, rIdx: number) => {
                                  // 차이 계산: 두번째 비교대상 기준 (compValue - value)
                                  const rowDiff = (row.compValue || 0) - (row.value || 0);
                                  const rowDiffColor =
                                    rowDiff > 0 ? "text-[var(--status-danger-fg)] font-bold" : rowDiff < 0 ? "text-[var(--accent)] font-bold" : "text-brand-on-surface-variant";

                                  const currentPanelReasons = configs[index]?.reasons || (index === 0 ? mainConfig.reasons : {}) || {};
                                  const rowReasonText = currentPanelReasons[row.name] || "";

                                  const isRowFiltered =
                                    activeWidgetFilter?.panelIndex === index &&
                                    activeWidgetFilter?.value === row.name;

                                  return (
                                    <tr
                                      key={row.name}
                                      draggable
                                      onDragStart={(e) =>
                                        chartType === "summaryTable"
                                          ? onSummaryDragStart(e, index, rIdx)
                                          : onDragStart(e, rIdx)
                                      }
                                      onDragOver={onDragOver}
                                      onDrop={(e) =>
                                        chartType === "summaryTable"
                                          ? onSummaryDrop(e, index, rIdx)
                                          : onDrop(e, index, rIdx)
                                      }
                                      className={`border-b border-brand-outline-variant/40 hover:bg-brand-surface-high transition-colors ${
                                        isRowFiltered
                                          ? "bg-[var(--accent-soft)] ring-1 ring-inset ring-[var(--accent)]"
                                          : "bg-brand-surface"
                                      }`}
                                    >
                                      {/* 항목 (가운데 정렬) */}
                                      <td
                                        className="px-2 py-1 text-center font-bold text-brand-on-surface h-8 cursor-pointer align-middle group/cell"
                                        style={{
                                          width: getColWidth(index, "item", isCompActive ? "110px" : "130px"),
                                          minWidth: getColWidth(index, "item", isCompActive ? "110px" : "130px"),
                                          maxWidth: getColWidth(index, "item", isCompActive ? "110px" : "130px"),
                                          boxSizing: "border-box",
                                        }}
                                        onClick={() => {
                                          if (isBulkAnalysis && row.name) {
                                            window.dispatchEvent(new CustomEvent("bulk-switch-subtab", { detail: row.name }));
                                          }
                                          const targetColId =
                                            pConfig.aggMode === "wbs"
                                              ? pConfig.wbsColId || mainConfig.wbsColId || "wbs"
                                              : pConfig.criteriaColId || mainConfig.criteriaColId || (columns.some((c) => c.id === "field") ? "field" : "title");
                                          setActiveWidgetFilter((prev) =>
                                            prev?.panelIndex === index && prev?.value === row.name
                                              ? null
                                              : {
                                                  panelIndex: index,
                                                  value: row.name,
                                                  label: pConfig.title || "CE 대시보드",
                                                }
                                          );
                                          window.dispatchEvent(
                                            new CustomEvent("apply-spreadsheet-filter", {
                                              detail: {
                                                colId: targetColId,
                                                value: row.name,
                                                label: pConfig.title || "CE 대시보드",
                                                filterMode: "exact",
                                                aggMode: pConfig.aggMode,
                                                sourceFields: row.sourceFields,
                                              },
                                            })
                                          );
                                        }}
                                        title={
                                          isBulkAnalysis
                                            ? `클릭 시 [${row.name}] 세부 서브탭 및 스프레드시트 필터링`
                                            : `클릭 시 하단 스프레드시트에서 [${row.name}] 항목만 필터링 (재클릭 시 해제)`
                                        }
                                      >
                                        <div className="flex items-center justify-center gap-1">
                                          <GripVertical size={13} className="text-brand-on-surface-variant/40 flex-shrink-0 cursor-grab" />
                                          <span
                                            className={`truncate group-hover/cell:text-brand-primary transition-all ${
                                              isRowFiltered ? "text-[var(--accent)] font-bold" : ""
                                            }`}
                                          >
                                            {row.name}
                                          </span>
                                        </div>
                                      </td>

                                      {chartType === "summaryTable" && (
                                        <td
                                          className="px-2 py-1 text-center text-brand-on-surface-variant text-xs align-middle truncate"
                                          style={{
                                            width: getColWidth(index, "sourceDesc", isCompActive ? "120px" : "140px"),
                                            minWidth: getColWidth(index, "sourceDesc", isCompActive ? "120px" : "140px"),
                                            maxWidth: getColWidth(index, "sourceDesc", isCompActive ? "120px" : "140px"),
                                            boxSizing: "border-box",
                                          }}
                                          title={row.sourceDesc}
                                        >
                                          <span className="px-1.5 py-0.5 rounded bg-brand-surface-high border border-brand-outline-variant/40 type-caption font-medium">
                                            {row.sourceDesc || "지정 안됨"}
                                          </span>
                                        </td>
                                      )}

                                      {pConfig.aggMode === "wbs" && chartType !== "summaryTable" && (
                                        <td
                                          className="px-2 py-1 text-center font-medium text-brand-on-surface-variant align-middle whitespace-nowrap"
                                          style={{
                                            width: getColWidth(index, "wbsDesc", "90px"),
                                            minWidth: getColWidth(index, "wbsDesc", "90px"),
                                            maxWidth: getColWidth(index, "wbsDesc", "90px"),
                                            boxSizing: "border-box",
                                          }}
                                        >
                                          {row.wbsDesc}
                                        </td>
                                      )}

                                      <td
                                        className="px-2 py-1 num-cell text-brand-primary/90 font-medium align-middle"
                                        style={{
                                          width: getColWidth(index, "sum", isCompActive ? "115px" : "135px"),
                                          minWidth: getColWidth(index, "sum", isCompActive ? "115px" : "135px"),
                                          maxWidth: getColWidth(index, "sum", isCompActive ? "115px" : "135px"),
                                          boxSizing: "border-box",
                                        }}
                                      >
                                        {`${bulkCurSym}${formatNumber(row.value)}`}
                                      </td>

                                      {isCompActive && (
                                        <>
                                          <td
                                            className="px-2 py-1 num-cell text-brand-primary/90 font-medium align-middle"
                                            style={{
                                              width: getColWidth(index, "compSum", "115px"),
                                              minWidth: getColWidth(index, "compSum", "115px"),
                                              maxWidth: getColWidth(index, "compSum", "115px"),
                                              boxSizing: "border-box",
                                            }}
                                          >
                                            {`${bulkCurSym}${formatNumber(row.compValue || 0)}`}
                                          </td>
                                          <td
                                            className={`px-2 py-1 num-cell align-middle ${rowDiffColor}`}
                                            style={{
                                              width: getColWidth(index, "diff", "110px"),
                                              minWidth: getColWidth(index, "diff", "110px"),
                                              maxWidth: getColWidth(index, "diff", "110px"),
                                              boxSizing: "border-box",
                                            }}
                                          >
                                            {rowDiff === 0
                                              ? "-"
                                              : `${rowDiff > 0 ? "▲ " : "▼ "}${bulkCurSym}${formatNumber(Math.abs(rowDiff))}`}
                                          </td>
                                        </>
                                      )}

                                      <td
                                        className="px-2 py-1 num-cell text-brand-on-surface-variant align-middle"
                                        style={{
                                          width: getColWidth(index, "percentage", "70px"),
                                          minWidth: getColWidth(index, "percentage", "70px"),
                                          maxWidth: getColWidth(index, "percentage", "70px"),
                                          boxSizing: "border-box",
                                        }}
                                      >
                                        {row.percentage.toFixed(1)}%
                                      </td>

                                      {panelShowReasons && chartType !== "summaryTable" && (
                                        <td
                                          className={`px-2 py-1 align-middle cursor-pointer hover:bg-brand-surface-high transition-colors text-xs text-brand-on-surface-variant ${
                                            panelSingleLine ? "whitespace-nowrap overflow-hidden text-ellipsis truncate max-w-[150px]" : "whitespace-pre-wrap break-words leading-relaxed"
                                          }`}
                                          style={{
                                            width: getColWidth(index, "reason", "120px"),
                                            minWidth: getColWidth(index, "reason", "120px"),
                                            maxWidth: getColWidth(index, "reason", "120px"),
                                            boxSizing: "border-box",
                                          }}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setReasonPopup({
                                              x: e.clientX,
                                              y: e.clientY,
                                              text: rowReasonText,
                                              rowName: row.name,
                                              panelIndex: index,
                                            });
                                          }}
                                        >
                                          {rowReasonText ? (
                                            <span className="block">{rowReasonText}</span>
                                          ) : (
                                            <span className="opacity-40 italic">클릭하여 사유 입력</span>
                                          )}
                                        </td>
                                      )}
                                    </tr>
                                  );
                                })}
                              </tbody>
                              <tfoot className="bg-brand-surface-lowest sticky bottom-0 font-bold border-t border-brand-outline-variant shadow-sm h-8">
                                <tr>
                                  <td
                                    className="px-2 py-1 text-center bg-brand-surface-lowest"
                                    style={{
                                      width: getColWidth(index, "item", isCompActive ? "110px" : "130px"),
                                      minWidth: getColWidth(index, "item", isCompActive ? "110px" : "130px"),
                                      maxWidth: getColWidth(index, "item", isCompActive ? "110px" : "130px"),
                                    }}
                                  >
                                    {tableChunks.length > 1 ? (isLastChunk ? "총계" : "소계") : "총계"}
                                  </td>
                                  {chartType === "summaryTable" && (
                                    <td
                                      className="px-2 py-1 bg-brand-surface-lowest"
                                      style={{
                                        width: getColWidth(index, "sourceDesc", isCompActive ? "120px" : "140px"),
                                        minWidth: getColWidth(index, "sourceDesc", isCompActive ? "120px" : "140px"),
                                        maxWidth: getColWidth(index, "sourceDesc", isCompActive ? "120px" : "140px"),
                                      }}
                                    />
                                  )}
                                  {pConfig.aggMode === "wbs" && chartType !== "summaryTable" && (
                                    <td
                                      className="px-2 py-1 bg-brand-surface-lowest"
                                      style={{
                                        width: getColWidth(index, "wbsDesc", "90px"),
                                        minWidth: getColWidth(index, "wbsDesc", "90px"),
                                        maxWidth: getColWidth(index, "wbsDesc", "90px"),
                                      }}
                                    />
                                  )}
                                  <td
                                    className="px-2 py-1 num-cell text-brand-primary bg-brand-surface-lowest"
                                    style={{
                                      width: getColWidth(index, "sum", isCompActive ? "115px" : "135px"),
                                      minWidth: getColWidth(index, "sum", isCompActive ? "115px" : "135px"),
                                      maxWidth: getColWidth(index, "sum", isCompActive ? "115px" : "135px"),
                                    }}
                                  >
                                    {isBulkAnalysis
                                      ? `${bulkCurSym}${formatNumber(tableChunks.length > 1 && !isLastChunk ? chunkSum : totalSum)}`
                                      : formatNumber(tableChunks.length > 1 && !isLastChunk ? chunkSum : totalSum)}
                                  </td>
                                  {isCompActive && (
                                    <>
                                      <td
                                        className="px-2 py-1 num-cell text-brand-primary bg-brand-surface-lowest"
                                        style={{
                                          width: getColWidth(index, "compSum", "115px"),
                                          minWidth: getColWidth(index, "compSum", "115px"),
                                          maxWidth: getColWidth(index, "compSum", "115px"),
                                        }}
                                      >
                                        {`${bulkCurSym}${formatNumber(tableChunks.length > 1 && !isLastChunk ? chunkCompSum : (totalCompSum || 0))}`}
                                      </td>
                                      {(() => {
                                        const cDiff = (tableChunks.length > 1 && !isLastChunk ? chunkCompSum - chunkSum : (totalCompSum || 0) - (totalSum || 0));
                                        const cDiffColor =
                                          cDiff > 0 ? "text-[var(--status-danger-fg)] font-bold" : cDiff < 0 ? "text-[var(--accent)] font-bold" : "text-brand-primary";
                                        return (
                                          <td
                                            className={`px-2 py-1 num-cell bg-brand-surface-lowest ${cDiffColor}`}
                                            style={{
                                              width: getColWidth(index, "diff", "110px"),
                                              minWidth: getColWidth(index, "diff", "110px"),
                                              maxWidth: getColWidth(index, "diff", "110px"),
                                            }}
                                          >
                                            {cDiff === 0
                                              ? "-"
                                              : `${cDiff > 0 ? "▲ " : "▼ "}${bulkCurSym}${formatNumber(Math.abs(cDiff))}`}
                                          </td>
                                        );
                                      })()}
                                    </>
                                  )}
                                  <td
                                    className="px-2 py-1 num-cell text-brand-primary bg-brand-surface-lowest"
                                    style={{
                                      width: getColWidth(index, "percentage", "70px"),
                                      minWidth: getColWidth(index, "percentage", "70px"),
                                      maxWidth: getColWidth(index, "percentage", "70px"),
                                    }}
                                  >
                                    {tableChunks.length > 1 && !isLastChunk
                                      ? `${totalSum > 0 ? ((chunkSum / totalSum) * 100).toFixed(1) : 0}%`
                                      : "100%"}
                                  </td>
                                  {showReasons && chartType !== "summaryTable" && (
                                    <td
                                      className="px-2 py-1 bg-brand-surface-lowest"
                                      style={{
                                        width: getColWidth(index, "reason", "120px"),
                                        minWidth: getColWidth(index, "reason", "120px"),
                                        maxWidth: getColWidth(index, "reason", "120px"),
                                      }}
                                    />
                                  )}
                                </tr>
                              </tfoot>
                            </table>
                          );
                        })}
                      </div>
                    ) : (
                      // 그래프 위젯 (기준 & 비교 열 동시 표시 지원 + 단위 스케일링 + 최적 여백)
                      <ResponsiveContainer width="100%" height="100%">
                        {chartType === "bar" ? (
                          <BarChart data={scaledChartData} margin={{ top: 12, right: 12, left: 0, bottom: 5 }}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-default)" />
                            <XAxis dataKey="name" tick={{ fontSize: 11, fill: "var(--fg-secondary)" }} angle={-25} textAnchor="end" height={36} stroke="var(--border-strong)" interval={0} />
                            <YAxis tick={{ fontSize: 11, fill: "var(--fg-secondary)" }} tickFormatter={(val) => formatNumber(val)} stroke="var(--border-strong)" />
                            <Tooltip
                              formatter={(value: number) => `${formatNumber(value)} ${chartUnit > 1 ? chartUnitLabel : ""}`}
                              contentStyle={{ fontSize: "12px", borderRadius: "8px", backgroundColor: "var(--surface-default)", borderColor: "var(--border-default)", color: "var(--fg-primary)" }}
                            />
                            <Legend wrapperStyle={{ fontSize: "11px", paddingTop: "2px" }} />
                            <Bar
                              dataKey="value"
                              name={`${baseColLabel} ${chartUnit > 1 ? chartUnitLabel : ""}`}
                              radius={[4, 4, 0, 0]}
                              fill="var(--chart-1)"
                              className="cursor-pointer"
                              onClick={(data: any) => {
                                const rowName = data?.name || data?.payload?.name;
                                if (!rowName) return;
                                const targetColId =
                                  pConfig.aggMode === "wbs"
                                    ? pConfig.wbsColId || mainConfig.wbsColId || "wbs"
                                    : pConfig.criteriaColId || mainConfig.criteriaColId || (columns.some((c) => c.id === "field") ? "field" : "title");
                                window.dispatchEvent(
                                  new CustomEvent("apply-spreadsheet-filter", {
                                    detail: {
                                      colId: targetColId,
                                      value: rowName,
                                      label: pConfig.title || "CE 대시보드",
                                      filterMode: "exact",
                                      aggMode: pConfig.aggMode,
                                    },
                                  })
                                );
                              }}
                            />
                            {isCompActive && <Bar dataKey="compValue" name={`${compColLabel} ${chartUnit > 1 ? chartUnitLabel : ""}`} radius={[4, 4, 0, 0]} fill="var(--chart-4)" />}
                          </BarChart>
                        ) : chartType === "horizontalBar" ? (
                          <BarChart data={scaledChartData} layout="vertical" margin={{ top: 8, right: 15, left: 20, bottom: 5 }}>
                            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--border-default)" />
                            <XAxis type="number" tick={{ fontSize: 11, fill: "var(--fg-secondary)" }} tickFormatter={(val) => formatNumber(val)} stroke="var(--border-strong)" />
                            <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: "var(--fg-secondary)" }} stroke="var(--border-strong)" width={65} />
                            <Tooltip
                              formatter={(value: number) => `${formatNumber(value)} ${chartUnit > 1 ? chartUnitLabel : ""}`}
                              contentStyle={{ fontSize: "12px", borderRadius: "8px", backgroundColor: "var(--surface-default)", borderColor: "var(--border-default)", color: "var(--fg-primary)" }}
                            />
                            <Legend wrapperStyle={{ fontSize: "11px", paddingTop: "2px" }} />
                            <Bar
                              dataKey="value"
                              name={`${baseColLabel} ${chartUnit > 1 ? chartUnitLabel : ""}`}
                              radius={[0, 4, 4, 0]}
                              fill="var(--chart-1)"
                              className="cursor-pointer"
                              onClick={(data: any) => {
                                const rowName = data?.name || data?.payload?.name;
                                if (!rowName) return;
                                const targetColId =
                                  pConfig.aggMode === "wbs"
                                    ? pConfig.wbsColId || mainConfig.wbsColId || "wbs"
                                    : pConfig.criteriaColId || mainConfig.criteriaColId || (columns.some((c) => c.id === "field") ? "field" : "title");
                                window.dispatchEvent(
                                  new CustomEvent("apply-spreadsheet-filter", {
                                    detail: {
                                      colId: targetColId,
                                      value: rowName,
                                      label: pConfig.title || "CE 대시보드",
                                      filterMode: "exact",
                                      aggMode: pConfig.aggMode,
                                    },
                                  })
                                );
                              }}
                            />
                            {isCompActive && <Bar dataKey="compValue" name={`${compColLabel} ${chartUnit > 1 ? chartUnitLabel : ""}`} radius={[0, 4, 4, 0]} fill="var(--chart-4)" />}
                          </BarChart>
                        ) : chartType === "line" ? (
                          <LineChart data={scaledChartData} margin={{ top: 12, right: 12, left: 0, bottom: 5 }}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-default)" />
                            <XAxis dataKey="name" tick={{ fontSize: 11, fill: "var(--fg-secondary)" }} angle={-25} textAnchor="end" height={36} stroke="var(--border-strong)" interval={0} />
                            <YAxis tick={{ fontSize: 11, fill: "var(--fg-secondary)" }} tickFormatter={(val) => formatNumber(val)} stroke="var(--border-strong)" />
                            <Tooltip
                              formatter={(value: number) => `${formatNumber(value)} ${chartUnit > 1 ? chartUnitLabel : ""}`}
                              contentStyle={{ fontSize: "12px", borderRadius: "8px", backgroundColor: "var(--surface-default)", borderColor: "var(--border-default)", color: "var(--fg-primary)" }}
                            />
                            <Legend wrapperStyle={{ fontSize: "11px", paddingTop: "2px" }} />
                            <Line type="monotone" dataKey="value" name={`${baseColLabel} ${chartUnit > 1 ? chartUnitLabel : ""}`} stroke="var(--chart-1)" strokeWidth={3} dot={{ r: 3, fill: "var(--chart-1)" }} />
                            {isCompActive && (
                              <Line type="monotone" dataKey="compValue" name={`${compColLabel} ${chartUnit > 1 ? chartUnitLabel : ""}`} stroke="var(--chart-4)" strokeWidth={3} strokeDasharray="4 4" dot={{ r: 3, fill: "var(--chart-4)" }} />
                            )}
                          </LineChart>
                        ) : (
                          <PieChart margin={{ top: 5, right: 5, left: 5, bottom: 5 }}>
                            <Tooltip
                              formatter={(value: number) => `${formatNumber(value)} ${chartUnit > 1 ? chartUnitLabel : ""}`}
                              contentStyle={{ fontSize: "12px", borderRadius: "8px", backgroundColor: "var(--surface-default)", borderColor: "var(--border-default)", color: "var(--fg-primary)" }}
                            />
                            <Legend wrapperStyle={{ fontSize: "11px" }} />
                            <Pie
                              data={scaledChartData}
                              cx="50%"
                              cy="50%"
                              innerRadius={35}
                              outerRadius={65}
                              paddingAngle={2}
                              dataKey="value"
                              className="cursor-pointer"
                              onClick={(data: any) => {
                                const rowName = data?.name || data?.payload?.name;
                                if (!rowName) return;
                                const targetColId =
                                  pConfig.aggMode === "wbs"
                                    ? pConfig.wbsColId || mainConfig.wbsColId || "wbs"
                                    : pConfig.criteriaColId || mainConfig.criteriaColId || (columns.some((c) => c.id === "field") ? "field" : "title");
                                window.dispatchEvent(
                                  new CustomEvent("apply-spreadsheet-filter", {
                                    detail: {
                                      colId: targetColId,
                                      value: rowName,
                                      label: pConfig.title || "CE 대시보드",
                                      filterMode: "exact",
                                      aggMode: pConfig.aggMode,
                                    },
                                  })
                                );
                              }}
                            >
                              {scaledChartData.map((entry: any, i: number) => (
                                <Cell key={`cell-${i}`} fill={COLORS[i % COLORS.length]} />
                              ))}
                            </Pie>
                          </PieChart>
                        )}
                      </ResponsiveContainer>
                    )}
                  </div>
                ) : (
                  <div className="flex-1 flex items-center justify-center text-brand-on-surface-variant text-xs border-2 border-dashed border-brand-outline-variant/60 rounded-lg">
                    데이터가 없거나 대시보드 설정이 필요합니다. (우클릭하여 설정)
                  </div>
                )}
              </div>
            );
          });
        })()}
      </div>

      {/* Grouped 2-Column Right-Click Context Menu Modal */}
      {contextMenu &&
        createPortal(
          <div
            className="context-menu-modal fixed z-[999999] w-[620px] max-w-[95vw] bg-brand-surface border border-brand-outline-variant shadow-2xl rounded-2xl p-4 flex flex-col text-sm animate-in fade-in zoom-in duration-150 text-brand-on-surface max-h-[88vh] overflow-y-auto"
            style={{
              top: contextMenuPos ? Math.min(contextMenuPos.y, window.innerHeight - 560) : Math.min(contextMenu.y, window.innerHeight - 560),
              left: contextMenuPos ? Math.min(contextMenuPos.x, window.innerWidth - 640) : Math.min(contextMenu.x, window.innerWidth - 640),
            }}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              className="px-2 py-1.5 border-b border-brand-outline-variant/50 flex justify-between items-center bg-brand-surface-high/60 rounded-xl mb-3 cursor-move select-none"
              onMouseDown={(e) => {
                e.preventDefault();
                const initX = contextMenuPos?.x ?? contextMenu.x;
                const initY = contextMenuPos?.y ?? contextMenu.y;
                setDraggingModal({
                  type: "contextMenu",
                  startX: e.clientX,
                  startY: e.clientY,
                  initX,
                  initY,
                });
              }}
              title="드래그하여 설정창 위치 이동"
            >
              <div className="flex items-center gap-2">
                <GripHorizontal size={16} className="text-brand-primary" />
                <span className="font-bold text-brand-on-surface text-sm">
                  {contextMenu.index === -2
                    ? "대시보드 전체 관리"
                    : `[${configs[contextMenu.index]?.title || `위젯 ${contextMenu.index + 1}`}] 설정`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {contextMenu.index >= 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      copyPanelToExcel(contextMenu.index);
                      closeMenu();
                    }}
                    className="flex items-center gap-1 px-2.5 py-1 bg-[var(--status-success-soft-bg)] hover:opacity-90 border border-[var(--status-success-border)] text-[var(--status-success-fg)] rounded-lg text-xs font-bold transition-all cursor-pointer"
                    title="이 위젯의 전체 내용(증액분 사유 포함)을 엑셀(TSV) 형식으로 클립보드에 복사"
                  >
                    <Copy size={13} />
                    <span>엑셀 복사</span>
                  </button>
                )}
                <button type="button" onClick={closeMenu} className="p-1 text-brand-on-surface-variant hover:text-[var(--fg-primary)] rounded hover:bg-[var(--surface-subtle)]">
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* 2-Column Body */}
            {contextMenu.index === -2 ? (
              <div className="space-y-3 p-2">
                <button
                  type="button"
                  onClick={() => {
                    updateConfig(0, { layoutCount: layoutCount + 1 });
                    closeMenu();
                  }}
                  className="w-full text-left px-3 py-2.5 rounded-xl bg-brand-surface-high hover:bg-brand-surface-highest text-brand-primary font-bold flex gap-2 items-center cursor-pointer"
                >
                  <Plus size={16} />
                  <span>새 대시보드 위젯 추가</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-1">
                {/* Left Column: 형태 & 데이터 연동 & 기준/비교 열 */}
                <div className="space-y-3 bg-brand-surface-high/40 p-3 rounded-xl border border-brand-outline-variant/40">
                  <span className="text-xs font-bold text-brand-primary flex items-center gap-1.5 border-b border-brand-outline-variant/40 pb-1.5">
                    <TableIcon size={14} />
                    <span>위젯 유형 및 데이터 선택</span>
                  </span>

                  <div>
                    <label className="block text-xs font-semibold mb-1 text-brand-on-surface-variant">위젯 형태 (유형)</label>
                    <select
                      className="w-full p-1.5 bg-brand-surface border border-brand-outline-variant rounded-lg outline-none text-xs font-bold text-brand-on-surface"
                      value={configs[contextMenu.index]?.chartType || (contextMenu.index === 0 ? "table" : "horizontalBar")}
                      onChange={(e) => updateConfig(contextMenu.index, { chartType: e.target.value })}
                    >
                      <option value="table">분야별 견적금액 분석 (테이블)</option>
                      <option value="topAmountTable">상위금액 분석 (Top Amount 분석)</option>
                      {isBulkAnalysis && <option value="summaryTable">요약 테이블 (14개 분야 통합)</option>}
                      <option value="horizontalBar">수평 막대 그래프</option>
                      <option value="bar">수직 막대 그래프</option>
                      <option value="pie">원형 그래프 (Pie)</option>
                      <option value="line">선 그래프</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1 text-brand-on-surface-variant">기준 견적금액 열</label>
                    <select
                      className="w-full p-1.5 bg-brand-surface border border-brand-outline-variant rounded-lg outline-none text-xs font-semibold text-brand-primary"
                      value={configs[contextMenu.index]?.sumColId || (columns.some((c) => c.id === "amount_1") ? "amount_1" : columns.find((c) => c.id !== "checkbox" && c.id !== "index")?.id || "amount")}
                      onChange={(e) => updateConfig(contextMenu.index, { sumColId: e.target.value })}
                    >
                      {(availableAmountCols.length > 0 ? availableAmountCols : columns.filter((c) => c.id !== "checkbox" && c.id !== "index")).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label || c.id}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1 text-brand-on-surface-variant">비교 대상 견적금액 열</label>
                    <select
                      className="w-full p-1.5 bg-brand-surface border border-brand-outline-variant rounded-lg outline-none text-xs font-semibold text-brand-primary"
                      value={configs[contextMenu.index]?.compareColId || "none"}
                      onChange={(e) => updateConfig(contextMenu.index, { compareColId: e.target.value })}
                    >
                      <option value="none">비교 없음</option>
                      {(availableAmountCols.length > 0 ? availableAmountCols : columns.filter((c) => c.id !== "checkbox" && c.id !== "index")).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label || c.id}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1 text-brand-on-surface-variant">집계 기준 (분류)</label>
                    <select
                      className="w-full p-1.5 bg-brand-surface border border-brand-outline-variant rounded-lg outline-none text-xs"
                      value={configs[contextMenu.index]?.aggMode || "default"}
                      onChange={(e) => updateConfig(contextMenu.index, { aggMode: e.target.value })}
                    >
                      <option value="default">{isBulkAnalysis ? "14개 분야별 집계" : "기본 집계"}</option>
                      <option value="wbs">{isBulkAnalysis ? "SWBS(100~700) 분배 집계" : "WBS별 집계"}</option>
                    </select>
                  </div>
                </div>

                {/* Right Column: 세부 옵션, 단위, 기타 기능 */}
                <div className="space-y-3 bg-brand-surface-high/40 p-3 rounded-xl border border-brand-outline-variant/40">
                  <span className="text-xs font-bold text-brand-primary flex items-center gap-1.5 border-b border-brand-outline-variant/40 pb-1.5">
                    <SlidersHorizontal size={14} />
                    <span>표시 및 레이아웃 옵션</span>
                  </span>

                  <div>
                    <label className="block text-xs font-semibold mb-1 text-brand-on-surface-variant">금액 열 화폐 표기 선택</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setBulkKpiCurrency("USD")}
                        className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                          bulkKpiCurrency === "USD"
                            ? "bg-brand-primary text-accent-on border-brand-primary"
                            : "bg-brand-surface text-brand-on-surface-variant hover:text-brand-on-surface border-brand-outline-variant"
                        }`}
                      >
                        $ 달러 (USD) - 기본
                      </button>
                      <button
                        type="button"
                        onClick={() => setBulkKpiCurrency("KRW")}
                        className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                          bulkKpiCurrency === "KRW"
                            ? "bg-brand-primary text-accent-on border-brand-primary"
                            : "bg-brand-surface text-brand-on-surface-variant hover:text-brand-on-surface border-brand-outline-variant"
                        }`}
                      >
                        ₩ 원화 (KRW)
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1 text-brand-on-surface-variant">표시 단위</label>
                    <select
                      className="w-full p-1.5 bg-brand-surface border border-brand-outline-variant rounded-lg outline-none text-xs"
                      value={configs[contextMenu.index]?.chartUnit || 1}
                      onChange={(e) => updateConfig(contextMenu.index, { chartUnit: Number(e.target.value) })}
                    >
                      <option value={1}>기본 (1원 / 1달러)</option>
                      <option value={1000}>천 단위 (1,000)</option>
                      <option value={1000000}>백만 단위 (1,000,000)</option>
                      <option value={1000000000}>십억 단위 (1,000,000,000)</option>
                    </select>
                  </div>

                  {/* 테이블 분할 (열 수 & 분할 기준 행) 설정 */}
                  {["table", "summaryTable", "topAmountTable", "comparisonTable", "domesticForeignTable"].includes(
                    configs[contextMenu.index]?.chartType || (contextMenu.index === 0 ? "table" : "horizontalBar")
                  ) && (
                    <div className="p-2 bg-brand-surface border border-brand-outline-variant/60 rounded-xl space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-brand-on-surface">테이블 분할 (열 수)</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              const curr = configs[contextMenu.index]?.splitColumnCount || 1;
                              updateConfig(contextMenu.index, { splitColumnCount: Math.max(1, curr - 1) });
                            }}
                            className="w-5 h-5 flex items-center justify-center bg-brand-surface-high hover:bg-brand-surface-highest rounded text-xs font-bold border border-brand-outline cursor-pointer"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min={1}
                            max={5}
                            value={configs[contextMenu.index]?.splitColumnCount || 1}
                            onChange={(e) => {
                              const val = Math.max(1, Math.min(5, parseInt(e.target.value, 10) || 1));
                              updateConfig(contextMenu.index, { splitColumnCount: val });
                            }}
                            onWheel={(e) => {
                              e.preventDefault();
                              const delta = e.deltaY < 0 ? 1 : -1;
                              const curr = configs[contextMenu.index]?.splitColumnCount || 1;
                              const next = Math.max(1, Math.min(5, curr + delta));
                              updateConfig(contextMenu.index, { splitColumnCount: next });
                            }}
                            className="w-10 text-center bg-brand-surface-high border border-brand-outline rounded text-xs font-bold py-0.5 focus:outline-none focus:border-brand-primary"
                            title="마우스 휠 또는 숫자로 분할 열 수 조절 (1~5열)"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const curr = configs[contextMenu.index]?.splitColumnCount || 1;
                              updateConfig(contextMenu.index, { splitColumnCount: Math.min(5, curr + 1) });
                            }}
                            className="w-5 h-5 flex items-center justify-center bg-brand-surface-high hover:bg-brand-surface-highest rounded text-xs font-bold border border-brand-outline cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-brand-on-surface">분할 기준 행 수</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              const curr = configs[contextMenu.index]?.splitRowThreshold || 5;
                              updateConfig(contextMenu.index, { splitRowThreshold: Math.max(1, curr - 1) });
                            }}
                            className="w-5 h-5 flex items-center justify-center bg-brand-surface-high hover:bg-brand-surface-highest rounded text-xs font-bold border border-brand-outline cursor-pointer"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min={1}
                            max={50}
                            value={configs[contextMenu.index]?.splitRowThreshold || 5}
                            onChange={(e) => {
                              const val = Math.max(1, parseInt(e.target.value, 10) || 5);
                              updateConfig(contextMenu.index, { splitRowThreshold: val });
                            }}
                            onWheel={(e) => {
                              e.preventDefault();
                              const delta = e.deltaY < 0 ? 1 : -1;
                              const curr = configs[contextMenu.index]?.splitRowThreshold || 5;
                              const next = Math.max(1, curr + delta);
                              updateConfig(contextMenu.index, { splitRowThreshold: next });
                            }}
                            className="w-10 text-center bg-brand-surface-high border border-brand-outline rounded text-xs font-bold py-0.5 focus:outline-none focus:border-brand-primary"
                            title="마우스 휠 또는 숫자로 분할 기준 행 수 조절 (예: 5행)"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const curr = configs[contextMenu.index]?.splitRowThreshold || 5;
                              updateConfig(contextMenu.index, { splitRowThreshold: curr + 1 });
                            }}
                            className="w-5 h-5 flex items-center justify-center bg-brand-surface-high hover:bg-brand-surface-highest rounded text-xs font-bold border border-brand-outline cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {configs[contextMenu.index]?.chartType === "summaryTable" && (
                    <button
                      type="button"
                      onClick={() => {
                        setSummaryEditModal({ isOpen: true, panelIndex: contextMenu.index });
                        closeMenu();
                      }}
                      className="w-full py-2 px-3 bg-brand-primary/15 hover:bg-brand-primary/25 border border-brand-primary/30 rounded-lg text-xs text-brand-primary font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Edit3 size={13} />
                      <span>요약 항목 커스텀 구성 편집</span>
                    </button>
                  )}

                  <div className="space-y-2 pt-2 border-t border-brand-outline-variant/40">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium text-brand-on-surface-variant">1줄 축소 보기</label>
                      <input
                        type="checkbox"
                        checked={configs[contextMenu.index]?.isOneLine !== false}
                        onChange={(e) => updateConfig(contextMenu.index, { isOneLine: e.target.checked })}
                        className="accent-brand-primary cursor-pointer"
                      />
                    </div>

                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium text-brand-on-surface-variant">위젯 높이에 행 자동 맞춤</label>
                      <input
                        type="checkbox"
                        checked={configs[contextMenu.index]?.fitRowsToWidget === true}
                        onChange={(e) => updateConfig(contextMenu.index, { fitRowsToWidget: e.target.checked })}
                        className="accent-brand-primary cursor-pointer"
                      />
                    </div>
                  </div>

                  {layoutCount > 1 && (
                    <div className="pt-2 border-t border-brand-outline-variant/40">
                      <button
                        type="button"
                        className="w-full text-center py-1.5 px-3 rounded-lg bg-[var(--status-danger-soft-bg)] hover:opacity-90 text-[var(--status-danger-fg)] flex justify-center items-center gap-1.5 text-xs font-bold transition-colors cursor-pointer"
                        onClick={() => {
                          if (confirm("이 대시보드 위젯을 삭제하시겠습니까?")) {
                            const newConfigs = [...configs];
                            newConfigs.splice(contextMenu.index, 1);
                            if (newConfigs[0]) {
                              newConfigs[0] = {
                                ...newConfigs[0],
                                layoutCount: Math.max(1, layoutCount - 1),
                              };
                            }
                            if (onConfigsChange) onConfigsChange(newConfigs);
                            closeMenu();
                          }
                        }}
                      >
                        <Trash2 size={13} />
                        <span>이 위젯 삭제</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>,
          document.body
        )}

      {/* 요약 항목 커스텀 편집 모달 */}
      {summaryEditModal?.isOpen && (
        <div className="fixed inset-0 z-[9999999] bg-[rgba(15,23,42,0.60)] backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-brand-surface border border-brand-outline-variant rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden text-brand-on-surface">
            <div className="px-5 py-4 border-b border-brand-outline-variant flex items-center justify-between bg-brand-surface-high">
              <div className="flex items-center gap-2">
                <SlidersHorizontal size={18} className="text-brand-primary" />
                <h3 className="font-bold text-base text-brand-on-surface">요약 테이블 항목 및 구성 분야 편집</h3>
              </div>
              <button
                type="button"
                onClick={() => setSummaryEditModal({ isOpen: false, panelIndex: 0 })}
                className="p-1 rounded hover:bg-brand-surface-highest text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="px-5 py-2.5 bg-brand-primary/5 border-b border-brand-primary/20 text-xs text-brand-on-surface-variant flex items-center justify-between">
              <span>각 요약 항목의 명칭을 변경하거나 포함할 14개 분야를 선택하세요. (예: 배관 = 선장배관 + 기장배관 + 시스템)</span>
              <button
                type="button"
                onClick={() => {
                  const pIdx = summaryEditModal.panelIndex;
                  updateConfig(pIdx, { summaryGroups: DEFAULT_SUMMARY_GROUPS });
                }}
                className="px-2 py-1 bg-brand-surface border border-brand-outline-variant rounded type-caption font-semibold text-brand-primary hover:bg-brand-surface-highest flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <RefreshCw size={11} /> 기본 구성으로 초기화
              </button>
            </div>

            {(() => {
              const pIdx = summaryEditModal.panelIndex;
              const currentGroups: SummaryGroupItem[] = configs[pIdx]?.summaryGroups || DEFAULT_SUMMARY_GROUPS;

              const handleUpdateGroupName = (gId: string, newName: string) => {
                const next = currentGroups.map((g) => (g.id === gId ? { ...g, name: newName } : g));
                updateConfig(pIdx, { summaryGroups: next });
              };

              const handleToggleField = (gId: string, fieldId: string) => {
                const next = currentGroups.map((g) => {
                  if (g.id !== gId) return g;
                  const has = g.sourceFields.includes(fieldId);
                  const newFields = has ? g.sourceFields.filter((f) => f !== fieldId) : [...g.sourceFields, fieldId];
                  return { ...g, sourceFields: newFields };
                });
                updateConfig(pIdx, { summaryGroups: next });
              };

              const handleAddGroup = () => {
                const newId = `custom_${Date.now()}`;
                const newGroup: SummaryGroupItem = {
                  id: newId,
                  name: `새 요약 항목 ${currentGroups.length + 1}`,
                  sourceFields: [],
                };
                updateConfig(pIdx, { summaryGroups: [...currentGroups, newGroup] });
              };

              const handleDeleteGroup = (gId: string) => {
                const next = currentGroups.filter((g) => g.id !== gId);
                updateConfig(pIdx, { summaryGroups: next });
              };

              return (
                <div className="flex-1 overflow-y-auto p-5 space-y-4 max-h-[60vh]">
                  {currentGroups.map((group, gIdx) => (
                    <div key={group.id} className="p-3.5 bg-brand-surface-high rounded-xl border border-brand-outline-variant space-y-2.5">
                      <div className="flex items-center gap-2 justify-between">
                        <div className="flex items-center gap-2 flex-1">
                          <span className="text-xs font-bold text-brand-primary w-5 text-center">{gIdx + 1}</span>
                          <input
                            type="text"
                            value={group.name}
                            onChange={(e) => handleUpdateGroupName(group.id, e.target.value)}
                            placeholder="항목 이름 입력"
                            className="px-2.5 py-1 bg-brand-surface border border-brand-outline-variant rounded text-sm font-bold text-brand-on-surface flex-1 max-w-[240px] focus:outline-none focus:border-brand-primary"
                          />
                          <span className="type-caption text-brand-on-surface-variant font-medium">({group.sourceFields.length}개 분야 선택됨)</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteGroup(group.id)}
                          className="p-1 text-[var(--status-danger-fg)] hover:opacity-80 hover:bg-[var(--status-danger-soft-bg)] rounded transition-colors cursor-pointer"
                          title="항목 삭제"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>

                      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-1.5 pt-2 border-t border-brand-outline-variant/40">
                        {BULK_FIELDS.map((f) => {
                          const isSelected = group.sourceFields.includes(f.name) || group.sourceFields.includes(f.id);
                          return (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => handleToggleField(group.id, f.name)}
                              className={`px-2 py-1 rounded text-xs text-left border flex items-center justify-between transition-colors cursor-pointer ${
                                isSelected
                                  ? "bg-brand-primary/15 border-brand-primary text-brand-primary font-bold"
                                  : "bg-brand-surface border-brand-outline-variant/60 text-brand-on-surface-variant hover:border-brand-outline-variant"
                              }`}
                            >
                              <span className="truncate">{f.name}</span>
                              {isSelected && <Check size={12} className="text-brand-primary shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={handleAddGroup}
                    className="w-full py-2.5 border-2 border-dashed border-brand-outline-variant/80 hover:border-brand-primary rounded-lg text-sm text-brand-on-surface-variant hover:text-brand-primary font-semibold flex items-center justify-center gap-1.5 transition-colors bg-brand-surface-high/30 hover:bg-brand-primary/5 cursor-pointer"
                  >
                    <Plus size={16} /> 새 요약 항목 추가
                  </button>
                </div>
              );
            })()}

            <div className="px-5 py-3 border-t border-brand-outline-variant bg-brand-surface-high flex justify-end">
              <button
                type="button"
                onClick={() => setSummaryEditModal({ isOpen: false, panelIndex: 0 })}
                className="px-4 py-2 bg-brand-primary text-brand-on-primary rounded-lg text-sm font-bold shadow hover:bg-brand-primary/90 transition-colors cursor-pointer"
              >
                완료
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 상위금액 분석 열 우클릭 컨텍스트 메뉴 */}
      {topColContextMenu && (
        <div
          className="top-col-context-menu fixed z-[9999999] bg-brand-surface border border-brand-outline-variant shadow-2xl rounded-xl p-3 text-brand-on-surface w-[260px] flex flex-col gap-2 text-xs"
          style={{
            top: Math.min(topColContextMenu.y, window.innerHeight - 360),
            left: Math.min(topColContextMenu.x, window.innerWidth - 280),
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between pb-1.5 border-b border-brand-outline-variant font-bold">
            <span className="text-brand-primary flex items-center gap-1.5">
              <SlidersHorizontal size={13} />
              <span>열 설정 및 항목 변경</span>
            </span>
            <button
              type="button"
              onClick={() => setTopColContextMenu(null)}
              className="p-0.5 text-brand-on-surface-variant hover:text-[var(--fg-primary)] rounded cursor-pointer"
            >
              <X size={13} />
            </button>
          </div>

          <div className="space-y-2">
            {/* 1. 열 이름 변경 */}
            <div className="space-y-1">
              <label className="type-caption font-bold text-brand-on-surface-variant flex items-center gap-1">
                <Edit3 size={12} className="text-[var(--status-warning-fg)]" />
                <span>열 제목 편집 (이름 수정):</span>
              </label>
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  defaultValue={
                    configs[topColContextMenu.panelIndex]?.customColLabels?.[topColContextMenu.colKey] || ""
                  }
                  placeholder="새 열 이름 입력..."
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      handleSaveHeaderLabel(topColContextMenu.panelIndex, topColContextMenu.colKey, e.currentTarget.value);
                      setTopColContextMenu(null);
                    }
                  }}
                  id="top-col-header-rename-input"
                  className="flex-1 bg-brand-surface-high border border-brand-outline-variant focus:border-brand-primary text-brand-on-surface text-xs font-bold rounded-lg px-2 py-1 outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    const inputEl = document.getElementById("top-col-header-rename-input") as HTMLInputElement;
                    if (inputEl) {
                      handleSaveHeaderLabel(topColContextMenu.panelIndex, topColContextMenu.colKey, inputEl.value);
                    }
                    setTopColContextMenu(null);
                  }}
                  className="px-2.5 py-1 bg-brand-primary text-brand-on-primary rounded-lg text-xs font-bold hover:bg-brand-primary/90 shrink-0 cursor-pointer"
                >
                  저장
                </button>
              </div>
            </div>

            {/* 2. 표시할 데이터 항목 선택 (열 매핑) */}
            {/* 2. 차이 계산 방향 선택 (차이 열인 경우) 또는 데이터 항목 매핑 */}
            {topColContextMenu.extraColId?.startsWith("diff_") ? (
              <div className="space-y-1 pt-1 border-t border-brand-outline-variant/40">
                <label className="type-caption font-bold text-brand-on-surface-variant flex items-center gap-1">
                  <ArrowRightLeft size={12} className="text-brand-primary" />
                  <span>차이 계산 방향 선택:</span>
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const pIdx = topColContextMenu.panelIndex;
                      const cId = topColContextMenu.extraColId!;
                      const nextDirs = {
                        ...(configs[pIdx]?.topAmountDiffDirections || {}),
                        [cId]: "A_TO_B",
                      };
                      updateConfig(pIdx, { topAmountDiffDirections: nextDirs });
                      setTopColContextMenu(null);
                    }}
                    className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all border cursor-pointer ${
                      (configs[topColContextMenu.panelIndex]?.topAmountDiffDirections?.[topColContextMenu.extraColId] || "A_TO_B") === "A_TO_B"
                        ? "bg-brand-primary text-accent-on border-brand-primary"
                        : "bg-brand-surface-high text-brand-on-surface border-brand-outline-variant hover:border-brand-primary"
                    }`}
                  >
                    A → B (B - A)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const pIdx = topColContextMenu.panelIndex;
                      const cId = topColContextMenu.extraColId!;
                      const nextDirs = {
                        ...(configs[pIdx]?.topAmountDiffDirections || {}),
                        [cId]: "B_TO_A",
                      };
                      updateConfig(pIdx, { topAmountDiffDirections: nextDirs });
                      setTopColContextMenu(null);
                    }}
                    className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all border cursor-pointer ${
                      configs[topColContextMenu.panelIndex]?.topAmountDiffDirections?.[topColContextMenu.extraColId] === "B_TO_A"
                        ? "bg-brand-primary text-accent-on border-brand-primary"
                        : "bg-brand-surface-high text-brand-on-surface border-brand-outline-variant hover:border-brand-primary"
                    }`}
                  >
                    B → A (A - B)
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-1 pt-1">
                <label className="type-caption font-bold text-brand-on-surface-variant">표시할 데이터 항목 선택:</label>
                <select
                  value={
                    topColContextMenu.colKey === "top_primary"
                      ? (configs[topColContextMenu.panelIndex]?.topAmountPrimaryColId || "field")
                      : topColContextMenu.colKey === "top_sum"
                      ? (configs[topColContextMenu.panelIndex]?.sumColId || "amount_1")
                      : (topColContextMenu.extraColId || "")
                  }
                  onChange={(e) => {
                    const newColId = e.target.value;
                    const pIdx = topColContextMenu.panelIndex;
                    const cKey = topColContextMenu.colKey;

                    if (cKey === "top_primary") {
                      updateConfig(pIdx, { topAmountPrimaryColId: newColId });
                    } else if (cKey === "top_sum") {
                      updateConfig(pIdx, { sumColId: newColId });
                    } else if (topColContextMenu.extraColId) {
                      const currentCols = configs[pIdx]?.topAmountSelectedCols || ["remarks"];
                      const nextCols = currentCols.map((c: string) => (c === topColContextMenu.extraColId ? newColId : c));
                      const currentOrder = configs[pIdx]?.topAmountColumnOrder || [];
                      const nextOrder = currentOrder.map((k: string) => (k === cKey ? `extra_${newColId}` : k));
                      updateConfig(pIdx, { topAmountSelectedCols: nextCols, topAmountColumnOrder: nextOrder });
                    }
                    setTopColContextMenu(null);
                  }}
                  className="w-full bg-brand-surface-high border border-brand-outline-variant hover:border-brand-primary text-brand-primary text-xs font-bold rounded-lg px-2 py-1 outline-none cursor-pointer"
                >
                  {columns
                    .filter((c) => c.id !== "checkbox" && c.id !== "index")
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label || c.id} ({c.id})
                      </option>
                    ))}
                </select>
              </div>
            )}

            {/* 3. 새 열 추가 */}
            <div className="pt-1 border-t border-brand-outline-variant/40">
              <select
                value=""
                onChange={(e) => {
                  const colToAdd = e.target.value;
                  if (!colToAdd) return;
                  const pIdx = topColContextMenu.panelIndex;
                  const currentCols = configs[pIdx]?.topAmountSelectedCols || ["remarks"];
                  if (!currentCols.includes(colToAdd)) {
                    const diffColKey = `diff_${colToAdd}`;
                    const newCols = [...currentCols, colToAdd, diffColKey];
                    const colDef = columns.find((c) => c.id === colToAdd);
                    const diffLabel = `${colDef?.label || colToAdd} 차이`;
                    const currentOrder = configs[pIdx]?.topAmountColumnOrder || [
                      "top_primary",
                      "top_sum",
                      "top_pct",
                      ...currentCols.map((c: string) => `extra_${c}`),
                    ];
                    const newOrder = [...currentOrder, `extra_${colToAdd}`, `extra_${diffColKey}`];
                    const customLabels = {
                      ...(configs[pIdx]?.customColLabels || {}),
                      [`extra_${diffColKey}`]: diffLabel,
                    };
                    const diffDirections = {
                      ...(configs[pIdx]?.topAmountDiffDirections || {}),
                      [diffColKey]: "A_TO_B",
                    };
                    updateConfig(pIdx, {
                      topAmountSelectedCols: newCols,
                      topAmountColumnOrder: newOrder,
                      customColLabels: customLabels,
                      topAmountDiffDirections: diffDirections,
                    });
                  }
                  setTopColContextMenu(null);
                }}
                className="w-full bg-brand-surface-high border border-brand-outline-variant hover:border-brand-primary text-brand-on-surface text-xs font-semibold rounded-lg px-2 py-1 outline-none cursor-pointer"
              >
                <option value="">+ 새 열 추가 선택...</option>
                {columns
                  .filter((c) => c.id !== "checkbox" && c.id !== "index")
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      + {c.label || c.id}
                    </option>
                  ))}
              </select>
            </div>

            {/* 4. 추가 열인 경우 열 삭제 */}
            {topColContextMenu.extraColId && (
              <div className="pt-1 border-t border-brand-outline-variant/40">
                <button
                  type="button"
                  onClick={() => {
                    const pIdx = topColContextMenu.panelIndex;
                    const cKey = topColContextMenu.colKey;
                    const extraId = topColContextMenu.extraColId!;
                    const isDiff = extraId.startsWith("diff_");
                    const relatedDiffCol = !isDiff ? `diff_${extraId}` : undefined;
                    const currentCols = configs[pIdx]?.topAmountSelectedCols || ["remarks"];
                    const nextCols = currentCols.filter((c: string) => c !== extraId && c !== relatedDiffCol);
                    const currentOrder = configs[pIdx]?.topAmountColumnOrder || [];
                    const nextOrder = currentOrder.filter((k: string) => k !== cKey && k !== `extra_${relatedDiffCol}`);
                    updateConfig(pIdx, { topAmountSelectedCols: nextCols, topAmountColumnOrder: nextOrder });
                    setTopColContextMenu(null);
                  }}
                  className="w-full py-1.5 px-2 bg-[var(--status-danger-soft-bg)] hover:opacity-90 text-[var(--status-danger-fg)] rounded-lg text-left font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Trash2 size={13} />
                  <span>이 열 삭제</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 증액분 사유 팝업 모달 */}
      {reasonPopup && (
        <ReasonPopupModal
          reasonPopup={reasonPopup}
          onClose={() => setReasonPopup(null)}
          onSave={(rowName, text) => {
            const pIdx = reasonPopup.panelIndex ?? 0;
            const currentReasons = configs[pIdx]?.reasons || {};
            const newReasons = { ...currentReasons, [rowName]: text };
            updateConfig(pIdx, { reasons: newReasons });
          }}
          onStartDrag={(e) => {
            e.preventDefault();
            setDraggingModal({
              type: "reason",
              startX: e.clientX,
              startY: e.clientY,
              initX: reasonPopup.x,
              initY: reasonPopup.y,
            });
          }}
        />
      )}

      {/* KPI 카드 위젯 우클릭 컨텍스트 메뉴 (가져올 제목열 선택, 본함 강조, 테두리/배경색 설정) */}
      {kpiCardContextMenu && (
        <div
          className="kpi-card-context-menu fixed z-[9999999] bg-brand-surface border border-brand-outline-variant shadow-2xl rounded-xl p-3.5 text-brand-on-surface w-[310px] flex flex-col gap-2.5 text-xs max-h-[86vh] overflow-y-auto custom-scrollbar"
          style={{
            top: Math.max(12, Math.min(kpiCardContextMenu.y, window.innerHeight - 480)),
            left: Math.max(12, Math.min(kpiCardContextMenu.x, window.innerWidth - 330)),
          }}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between pb-1.5 border-b border-brand-outline-variant/50">
            <span className="font-bold text-brand-primary text-xs flex items-center gap-1.5">
              <Layers size={13} />
              <span>금액카드 설정 · 스타일 변경</span>
            </span>
            <button
              type="button"
              onClick={() => setKpiCardContextMenu(null)}
              className="p-1 text-brand-on-surface-variant hover:text-[var(--fg-primary)] rounded hover:bg-[var(--surface-subtle)]"
            >
              <X size={14} />
            </button>
          </div>

          {/* 0. 본함 원클릭 강조 토글 */}
          <div className="pb-2 border-b border-brand-outline-variant/40">
            <button
              type="button"
              onClick={() => {
                const nextHighlight = !kpiCardContextMenu.card.isMainShipHighlight;
                const updates = nextHighlight
                  ? {
                      isMainShipHighlight: true,
                      borderColor: "#38bdf8",
                      bgColor: "rgba(14, 165, 233, 0.14)",
                    }
                  : {
                      isMainShipHighlight: false,
                      borderColor: undefined,
                      bgColor: undefined,
                    };
                handleUpdateKpiCard(kpiCardContextMenu.card.id, updates);
                setKpiCardContextMenu((prev: any) =>
                  prev ? { ...prev, card: { ...prev.card, ...updates } } : null
                );
              }}
              className={`w-full px-3 py-2 rounded-lg border text-xs font-bold flex items-center justify-between transition-all cursor-pointer ${
                kpiCardContextMenu.card.isMainShipHighlight
                  ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)] shadow-sm"
                  : "bg-brand-surface-high border-brand-outline-variant text-brand-on-surface hover:border-[var(--accent)]"
              }`}
            >
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
                <span>'본함' 카드로 강조 표시 (배지+테두리+배경)</span>
              </span>
              {kpiCardContextMenu.card.isMainShipHighlight && <Check size={14} />}
            </button>
          </div>

          {/* 1. 카드 테두리 색상 & 배경 색상 설정 */}
          <div className="space-y-2 pb-2 border-b border-brand-outline-variant/40">
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="type-caption font-bold text-[var(--fg-primary)]">카드 테두리 색상</span>
                {kpiCardContextMenu.card.borderColor && (
                  <button
                    type="button"
                    onClick={() => {
                      handleUpdateKpiCard(kpiCardContextMenu.card.id, { borderColor: undefined });
                      setKpiCardContextMenu((prev: any) =>
                        prev ? { ...prev, card: { ...prev.card, borderColor: undefined } } : null
                      );
                    }}
                    className="type-caption text-[var(--fg-secondary)] hover:text-[var(--fg-primary)] cursor-pointer"
                  >
                    초기화
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { label: "기본", color: undefined, preview: "rgba(255,255,255,0.12)" },
                  { label: "스카이(본함)", color: "#38bdf8", preview: "#38bdf8" },
                  { label: "에메랄드", color: "#10b981", preview: "#10b981" },
                  { label: "앰버골드", color: "#f59e0b", preview: "#f59e0b" },
                  { label: "인디고", color: "#6366f1", preview: "#6366f1" },
                  { label: "로즈", color: "#f43f5e", preview: "#f43f5e" },
                  { label: "화이트", color: "#e2e8f0", preview: "#e2e8f0" },
                ].map((preset) => {
                  const isActive = kpiCardContextMenu.card.borderColor === preset.color;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      title={`테두리: ${preset.label}`}
                      onClick={() => {
                        handleUpdateKpiCard(kpiCardContextMenu.card.id, { borderColor: preset.color });
                        setKpiCardContextMenu((prev: any) =>
                          prev ? { ...prev, card: { ...prev.card, borderColor: preset.color } } : null
                        );
                      }}
                      className={`w-6 h-6 rounded-md border flex items-center justify-center cursor-pointer transition-transform hover:scale-110 ${
                        isActive ? "ring-2 ring-[var(--border-default)] border-[var(--border-default)]" : "border-[var(--border-default)]"
                      }`}
                      style={{ backgroundColor: preset.preview }}
                    >
                      {isActive && <Check size={12} className="text-[var(--surface-canvas)] stroke-[3]" />}
                    </button>
                  );
                })}
                <label
                  className="w-6 h-6 rounded-md border border-[var(--border-default)] flex items-center justify-center cursor-pointer bg-brand-surface-high type-caption font-bold hover:border-brand-primary"
                  title="테두리 색상 직접 선택"
                >
                  +
                  <input
                    type="color"
                    className="sr-only"
                    value={
                      kpiCardContextMenu.card.borderColor?.startsWith("#")
                        ? kpiCardContextMenu.card.borderColor
                        : "#38bdf8"
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      handleUpdateKpiCard(kpiCardContextMenu.card.id, { borderColor: val });
                      setKpiCardContextMenu((prev: any) =>
                        prev ? { ...prev, card: { ...prev.card, borderColor: val } } : null
                      );
                    }}
                  />
                </label>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="type-caption font-bold text-[var(--fg-primary)]">카드 배경 색상</span>
                {kpiCardContextMenu.card.bgColor && (
                  <button
                    type="button"
                    onClick={() => {
                      handleUpdateKpiCard(kpiCardContextMenu.card.id, { bgColor: undefined });
                      setKpiCardContextMenu((prev: any) =>
                        prev ? { ...prev, card: { ...prev.card, bgColor: undefined } } : null
                      );
                    }}
                    className="type-caption text-[var(--fg-secondary)] hover:text-[var(--fg-primary)] cursor-pointer"
                  >
                    초기화
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { label: "기본", color: undefined, preview: "#18181b" },
                  { label: "스카이(본함)", color: "rgba(14, 165, 233, 0.14)", preview: "#0c4a6e" },
                  { label: "네이비", color: "rgba(30, 58, 138, 0.28)", preview: "#1e3a8a" },
                  { label: "에메랄드", color: "rgba(16, 185, 129, 0.14)", preview: "#064e3b" },
                  { label: "앰버", color: "rgba(245, 158, 11, 0.14)", preview: "#78350f" },
                  { label: "바이올렛", color: "rgba(139, 92, 246, 0.15)", preview: "#4c1d95" },
                  { label: "로즈", color: "rgba(244, 63, 94, 0.14)", preview: "#881337" },
                ].map((preset) => {
                  const isActive = kpiCardContextMenu.card.bgColor === preset.color;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      title={`배경: ${preset.label}`}
                      onClick={() => {
                        handleUpdateKpiCard(kpiCardContextMenu.card.id, { bgColor: preset.color });
                        setKpiCardContextMenu((prev: any) =>
                          prev ? { ...prev, card: { ...prev.card, bgColor: preset.color } } : null
                        );
                      }}
                      className={`w-6 h-6 rounded-md border flex items-center justify-center cursor-pointer transition-transform hover:scale-110 ${
                        isActive ? "ring-2 ring-[var(--border-default)] border-[var(--border-default)]" : "border-[var(--border-default)]"
                      }`}
                      style={{ backgroundColor: preset.preview }}
                    >
                      {isActive && <Check size={12} className="text-[var(--fg-primary)] stroke-[3]" />}
                    </button>
                  );
                })}
                <label
                  className="w-6 h-6 rounded-md border border-[var(--border-default)] flex items-center justify-center cursor-pointer bg-brand-surface-high type-caption font-bold hover:border-brand-primary"
                  title="배경 색상 직접 선택"
                >
                  +
                  <input
                    type="color"
                    className="sr-only"
                    value={
                      kpiCardContextMenu.card.bgColor?.startsWith("#")
                        ? kpiCardContextMenu.card.bgColor
                        : "#0f172a"
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      handleUpdateKpiCard(kpiCardContextMenu.card.id, { bgColor: val });
                      setKpiCardContextMenu((prev: any) =>
                        prev ? { ...prev, card: { ...prev.card, bgColor: val } } : null
                      );
                    }}
                  />
                </label>
              </div>
            </div>
          </div>

          {/* 2. 카드 제목 편집 (이름 수정) */}
          <div className="space-y-1 pb-1.5 border-b border-brand-outline-variant/40">
            <label className="type-caption font-bold text-[var(--fg-secondary)] flex items-center gap-1">
              <Edit3 size={11} className="text-[var(--status-warning-fg)]" />
              <span>카드 제목 편집 (이름 수정):</span>
            </label>
            <div className="flex items-center gap-1">
              <input
                type="text"
                defaultValue={kpiCardContextMenu.card.customTitle || kpiCardContextMenu.card.label || ""}
                placeholder="카드 제목 입력..."
                id="kpi-card-rename-input"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    const val = e.currentTarget.value.trim();
                    handleUpdateKpiCard(kpiCardContextMenu.card.id, {
                      label: val || undefined,
                      customTitle: val || undefined,
                    });
                    setKpiCardContextMenu(null);
                  }
                }}
                className="flex-1 bg-brand-surface-high border border-brand-outline-variant focus:border-brand-primary text-brand-on-surface text-xs font-bold rounded px-1.5 py-1 outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const inputEl = document.getElementById("kpi-card-rename-input") as HTMLInputElement;
                  if (inputEl) {
                    const val = inputEl.value.trim();
                    handleUpdateKpiCard(kpiCardContextMenu.card.id, {
                      label: val || undefined,
                      customTitle: val || undefined,
                    });
                  }
                  setKpiCardContextMenu(null);
                }}
                className="px-2 py-1 bg-brand-primary text-brand-on-primary rounded text-xs font-bold hover:bg-brand-primary/90 shrink-0 cursor-pointer"
              >
                저장
              </button>
            </div>
          </div>

          <div className="type-caption font-semibold text-brand-on-surface-variant">
            가져올 제목열(금액 열) 목록:
          </div>

          <div className="max-h-[160px] overflow-y-auto space-y-1 pr-1 custom-scrollbar">
            {availableAmountCols.map((c) => {
              const isSelected =
                kpiCardContextMenu.card.type === "diff"
                  ? kpiCardContextMenu.card.compareColId === c.id || kpiCardContextMenu.card.baseColId === c.id
                  : (kpiCardContextMenu.card.colId || "amount_1") === c.id;

              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    if (kpiCardContextMenu.card.type === "diff") {
                      handleUpdateKpiCard(kpiCardContextMenu.card.id, {
                        compareColId: c.id,
                        label: `${c.label || c.id} 비교`,
                      });
                    } else {
                      handleUpdateKpiCard(kpiCardContextMenu.card.id, {
                        colId: c.id,
                        label: c.label || c.id,
                      });
                    }
                    setKpiCardContextMenu(null);
                  }}
                  className={`w-full text-left px-2 py-1.5 rounded-lg flex items-center justify-between text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-brand-primary text-accent-on font-bold"
                      : "hover:bg-brand-surface-high text-brand-on-surface"
                  }`}
                >
                  <span className="truncate">{c.label || c.id}</span>
                  {isSelected && <Check size={13} className="shrink-0" />}
                </button>
              );
            })}
          </div>

          {kpiCardContextMenu.card.type === "diff" && (
            <div className="pt-1.5 border-t border-brand-outline-variant/40 space-y-1">
              <div className="type-caption text-[var(--fg-secondary)] font-semibold">기준 열(Base) 선택:</div>
              <select
                value={kpiCardContextMenu.card.baseColId || availableAmountCols[0]?.id || "amount_1"}
                onChange={(e) => {
                  handleUpdateKpiCard(kpiCardContextMenu.card.id, { baseColId: e.target.value });
                  setKpiCardContextMenu(null);
                }}
                className="w-full bg-brand-surface-high border border-brand-outline-variant rounded p-1 text-xs text-brand-on-surface font-semibold"
              >
                {availableAmountCols.map((c) => (
                  <option key={`base-${c.id}`} value={c.id}>
                    기준: {c.label || c.id}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="pt-2 border-t border-brand-outline-variant/40 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setBulkKpiCurrency((prev) => (prev === "USD" ? "KRW" : "USD"));
                setKpiCardContextMenu(null);
              }}
              className="flex-1 py-1 px-2 bg-brand-surface-high hover:bg-brand-surface-highest rounded text-xs text-brand-on-surface-variant font-medium text-center cursor-pointer transition-colors"
            >
              화폐: {bulkKpiCurrency === "USD" ? "$ → ₩ 변경" : "₩ → $ 변경"}
            </button>
            <button
              type="button"
              onClick={() => {
                handleDeleteKpiCard(kpiCardContextMenu.card.id);
                setKpiCardContextMenu(null);
              }}
              className="p-1 px-2 text-[var(--status-danger-fg)] hover:bg-[var(--status-danger-soft-bg)] rounded text-xs font-semibold cursor-pointer transition-colors"
            >
              삭제
            </button>
          </div>
        </div>
      )}

      {/* 토스트 메시지 */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-[999999] bg-[var(--surface-default)] border border-[var(--status-success-border)] text-[var(--fg-primary)] px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2.5 text-sm animate-bounce">
          <Check size={18} className="text-[var(--status-success-fg)] shrink-0" />
          <span className="font-medium">{toastMessage}</span>
        </div>
      )}
    </div>
  );
}

// 증액분 사유 팝업 모달 (자체 로컬 상태로 분리하여 타이핑 시 대시보드 전체 리렌더링 방지 및 초고속 반응속도 보장 + 드래그 지원)
function ReasonPopupModal({
  reasonPopup,
  onClose,
  onSave,
  onStartDrag,
}: {
  reasonPopup: { rowName: string; text: string; x: number; y: number };
  onClose: () => void;
  onSave: (rowName: string, text: string) => void;
  onStartDrag: (e: React.MouseEvent) => void;
}) {
  const [localText, setLocalText] = useState(reasonPopup.text || "");

  useEffect(() => {
    setLocalText(reasonPopup.text || "");
  }, [reasonPopup.rowName, reasonPopup.text]);

  const handleSaveAndClose = () => {
    onSave(reasonPopup.rowName, localText);
    onClose();
  };

  return createPortal(
    <div
      className="reason-popup-modal fixed z-[999999] bg-brand-surface border border-brand-outline-variant shadow-2xl rounded-2xl p-5 text-brand-on-surface w-[540px] max-w-[92vw] flex flex-col gap-3 animate-in fade-in zoom-in-95 duration-100"
      style={{
        top: Math.min(reasonPopup.y, window.innerHeight - 380),
        left: Math.min(reasonPopup.x, window.innerWidth - 560),
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className="flex items-center justify-between font-bold pb-2.5 border-b border-brand-outline-variant cursor-move select-none bg-brand-surface-high/40 px-2 py-1 rounded-lg"
        onMouseDown={onStartDrag}
        title="드래그하여 팝업창 위치 이동"
      >
        <div className="flex items-center gap-2">
          <GripHorizontal size={16} className="text-brand-primary shrink-0" />
          <span className="text-sm text-brand-on-surface">
            증액분 사유 입력 <span className="text-brand-primary">({reasonPopup.rowName})</span>
          </span>
        </div>
        <button
          type="button"
          onClick={handleSaveAndClose}
          className="p-1 text-brand-on-surface-variant hover:text-[var(--fg-primary)] rounded hover:bg-brand-surface-highest transition-colors cursor-pointer"
        >
          <X size={16} />
        </button>
      </div>
      <textarea
        value={localText}
        onChange={(e) => setLocalText(e.target.value)}
        onBlur={() => onSave(reasonPopup.rowName, localText)}
        className="w-full h-[180px] bg-brand-surface-high border border-brand-outline-variant rounded-xl p-3 outline-none focus:border-brand-primary resize-none text-sm text-brand-on-surface leading-relaxed transition-colors placeholder:text-brand-on-surface-variant/50"
        placeholder="증액분 사유 또는 특이사항을 자유롭게 입력하세요..."
        autoFocus
      />
      <div className="flex items-center justify-between pt-1">
        <span className="type-caption text-brand-on-surface-variant">창을 닫거나 다른 곳을 클릭하면 자동 저장됩니다.</span>
        <button
          type="button"
          onClick={handleSaveAndClose}
          className="px-4 py-1.5 bg-brand-primary text-brand-on-primary rounded-lg text-xs font-bold shadow hover:bg-brand-primary/90 transition-colors cursor-pointer"
        >
          확인 및 저장
        </button>
      </div>
    </div>,
    document.body
  );
}
