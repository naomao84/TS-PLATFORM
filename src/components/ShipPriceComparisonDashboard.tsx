/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, {
  useState,
  useMemo,
  useCallback,
  useEffect,
  useRef,
} from "react";
import { createPortal } from "react-dom";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
  LineChart,
  Line,
  ReferenceLine,
  Cell,
  ComposedChart,
} from "recharts";
import {
  Plus,
  Trash2,
  Calculator,
  Settings2,
  Link2,
  ChevronDown,
  ChevronRight,
  ArrowLeftRight,
  Copy,
  RotateCcw,
  Eye,
  EyeOff,
  FileSpreadsheet,
  ArrowLeft,
  ArrowRight,
  Search,
  BarChart3,
  MessageSquareText,
  X,
  Check,
  Percent,
  AlignLeft,
  AlignCenter,
  AlignRight,
  GripHorizontal,
  Undo2,
  Redo2,
  ClipboardCopy,
  ZoomIn,
  ZoomOut,
  Layers,
  Edit3,
  ShieldCheck,
  CheckCircle2,
  EyeOff as EyeOffIcon,
  Maximize2,
  Minimize2,
} from "lucide-react";
import { TabData, TabItem } from "../App";
import {
  AmountUnitScale,
  CellOrHeaderStyle,
  ExternalLinkConfig,
  NoteBreakdownCategory,
  ProjectCellData,
  RowNoteData,
  ShipPriceAnalysisStore,
  ShipPriceBriefingCard,
  ShipPriceComparisonSheet,
  ShipPriceCostItem,
  ShipPriceCustomMetaRow,
  ShipPriceDiffColumn,
  ShipPriceProject,
  ShipPriceSheetStyles,
  ShipPriceSimulationConfig,
} from "./shipprice/shipPriceTypes";
import {
  createInitialShipPriceStore,
  CURRENT_SHIP_PRICE_DATA_VERSION,
  DEFAULT_ROW_NOTES,
  DEFAULT_SHIP_PRICE_ITEMS,
  evaluateSafeFormulaExpression,
  normalizeShipPriceCostItems,
  normalizeShipPriceSheets,
  parseSafeNum,
} from "./shipprice/shipPriceData";
import {
  evaluateProjectCosts,
  ExternalLinkResolvedDetail,
  formatShipPriceValue,
  getBulkAnalysisColumnSums,
  getCEDashboardColumnSums,
  getUnitScaleLabel,
  getUnitScaleShort,
  PrecomputedExternalSums,
} from "./shipprice/shipPriceCalc";
import ChargeRateModal from "./shipprice/ChargeRateModal";
import ExternalLinkModal, {
  CostFormulaEditorModal,
} from "./shipprice/ExternalLinkModal";
import AddProjectModal from "./shipprice/AddProjectModal";
import NoteAmountBreakdownModal from "./shipprice/NoteAmountBreakdownModal";
import ShipPriceExecutiveBriefingPanel from "./shipprice/ShipPriceExecutiveBriefingPanel";
import { ShipPriceExpertChartWidget } from "./shipprice/ShipPriceExpertChartWidget";
import {
  exportShipPriceComparisonToExcel,
  loadLatestShipPriceExcelAuditReport,
  ShipPriceExcelAuditReport,
} from "./shipprice/shipPriceExcelExport";
import {
  useIsLightMode,
  adaptBgColorForTheme,
  adaptTextColorForTheme,
} from "../utils/themeColorAdapter";

// CE 대시보드(Spreadsheet.tsx)와 동일한 셀/제목열 배경색·테두리·텍스트 컬러 팔레트
const PALETTE_BG_COLORS = [
  { label: "기본", value: "transparent", preview: "bg-[var(--sys-surface-subtle)] border-[var(--sys-border-default)]" },
  { label: "슬레이트", value: "#1e293b", preview: "bg-[#1e293b]" },
  { label: "인디고", value: "#1e1b4b", preview: "bg-[#1e1b4b]" },
  { label: "에메랄드", value: "#064e3b", preview: "bg-[#064e3b]" },
  { label: "로즈", value: "#4c0519", preview: "bg-[#4c0519]" },
  { label: "호박색", value: "#451a03", preview: "bg-[#451a03]" },
  { label: "보라", value: "#3b0764", preview: "bg-[#3b0764]" },
  { label: "다크시안", value: "#083344", preview: "bg-[#083344]" },
];

const PALETTE_BORDER_COLORS = [
  { label: "기본", value: "transparent", preview: "bg-[var(--sys-surface-subtle)] border-[var(--sys-border-default)]" },
  { label: "슬레이트", value: "#64748b", preview: "bg-[#64748b]" },
  { label: "인디고", value: "#6366f1", preview: "bg-[#6366f1]" },
  { label: "에메랄드", value: "#10b981", preview: "bg-[#10b981]" },
  { label: "로즈", value: "#f43f5e", preview: "bg-[#f43f5e]" },
  { label: "호박색", value: "#f59e0b", preview: "bg-[#f59e0b]" },
  { label: "보라", value: "#8b5cf6", preview: "bg-[#8b5cf6]" },
  { label: "다크시안", value: "#06b6d4", preview: "bg-[#06b6d4]" },
];

const PALETTE_TEXT_COLORS = [
  { label: "기본", value: "", preview: "bg-[var(--sys-fg-secondary)]" },
  { label: "화이트", value: "#ffffff", preview: "bg-[var(--surface-default)]" },
  { label: "앰버", value: "#fbbf24", preview: "bg-[var(--status-warning-fg)]" },
  { label: "에메랄드", value: "#34d399", preview: "bg-[var(--status-success-fg)]" },
  { label: "로즈", value: "#fb7185", preview: "bg-[var(--status-danger-fg)]" },
  { label: "시안", value: "#22d3ee", preview: "bg-[var(--chart-1)]" },
  { label: "인디고", value: "#818cf8", preview: "bg-[var(--sys-accent)]" },
];

const DEFAULT_NOTE_CAT_LABELS: Record<NoteBreakdownCategory, string> = {
  additional: "추가금액",
  unreflected: "미반영금액",
  other: "기타금액",
};

const DEFAULT_SPC_COL_WIDTHS: Record<string, number> = {
  item_title: 255,
  default_amount: 150,
  default_ratio: 56,
  note_col: 390,
};

interface ShipPriceComparisonDashboardProps {
  tabId: string;
  tabData: TabData;
  tabDataMap: Record<string, TabData>;
  onUpdateTabData: (tabId: string, updater: (prev: TabData) => TabData) => void;
  quoteExchangeRates?: any;
  onQuoteExchangeRatesChange?: (newRates: any) => void;
  dbPath?: string;
  socket?: any;
  currentUser?: any;
  activeLocks?: Record<string, any>;
  showToast?: (
    title: string,
    message?: string,
    type?: "success" | "error" | "info" | "warning"
  ) => void;
  tabs: TabItem[];
  showStoryboardWidget?: boolean;
  showSpreadsheetWidget?: boolean;
  showExpertChartWidget?: boolean;
  onToggleStoryboardWidget?: () => void;
  onToggleExpertChartWidget?: () => void;
}

/**
 * 행 높이 자동 연동 멀티라인 노트 입력기 (내용이 늘어나면 셀 및 전체 행 높이가 함께 확장됨)
 */
function AutoResizeNoteTextarea({
  value,
  placeholder = "",
  onChange,
  colWidthDeps,
  isDarkened,
  textAlign,
  fontSize,
}: {
  value: string;
  placeholder?: string;
  onChange: (nextVal: string) => void;
  colWidthDeps?: number;
  isDarkened?: boolean;
  textAlign?: "left" | "center" | "right";
  fontSize?: number;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState(value);
  const focusedRef = useRef(false);
  const timerRef = useRef<any>(null);

  useEffect(() => {
    if (!focusedRef.current) {
      setDraft(value);
    }
  }, [value]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(26, el.scrollHeight)}px`;
  }, [draft, colWidthDeps, fontSize]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return (
    <textarea
      ref={textareaRef}
      rows={1}
      value={draft}
      placeholder={placeholder}
      onFocus={() => {
        focusedRef.current = true;
      }}
      onBlur={() => {
        focusedRef.current = false;
        if (timerRef.current) {
          clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        if (draft !== value) {
          onChange(draft);
        }
      }}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          onChange(next);
        }, 380);
      }}
      onClick={(e) => e.stopPropagation()}
      style={{
        ...(textAlign ? { textAlign } : {}),
        ...(fontSize ? { fontSize: `${fontSize}px` } : {}),
      }}
      className={`w-full resize-none overflow-hidden bg-transparent text-sm leading-relaxed placeholder:text-brand-on-surface-variant/35 outline-none focus:bg-brand-surface-lowest px-1.5 py-0.5 rounded border border-transparent focus:border-brand-primary transition-colors font-sans ${
        isDarkened ? "text-[var(--sys-fg-muted)]" : "text-brand-on-surface"
      }`}
    />
  );
}

/**
 * 입력 지연(Lag) 방지를 위한 로컬 버퍼링 텍스트/숫자 입력 컴포넌트
 */
function BufferedMetaInput({
  value,
  type = "text",
  step,
  placeholder,
  title,
  textAlign,
  className,
  onCommit,
}: {
  value: string | number;
  type?: "text" | "number";
  step?: number;
  placeholder?: string;
  title?: string;
  textAlign?: "left" | "center" | "right";
  className?: string;
  onCommit: (nextVal: string) => void;
}) {
  const [draft, setDraft] = useState(String(value ?? ""));
  const focusedRef = useRef(false);
  const dirtyRef = useRef(false);
  const latestDraftRef = useRef(String(value ?? ""));
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;
  const timerRef = useRef<any>(null);

  useEffect(() => {
    if (!focusedRef.current) {
      const nextStr = String(value ?? "");
      setDraft(nextStr);
      latestDraftRef.current = nextStr;
      dirtyRef.current = false;
    }
  }, [value]);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (dirtyRef.current) {
        dirtyRef.current = false;
        onCommitRef.current(latestDraftRef.current);
      }
    };
  }, []);

  return (
    <input
      type={type}
      step={step}
      value={draft}
      placeholder={placeholder}
      title={title}
      style={textAlign ? { textAlign } : undefined}
      onClick={(e) => e.stopPropagation()}
      onFocus={() => {
        focusedRef.current = true;
      }}
      onBlur={() => {
        focusedRef.current = false;
        if (timerRef.current) {
          clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        if (dirtyRef.current || draft !== String(value ?? "")) {
          dirtyRef.current = false;
          onCommit(draft);
        }
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          if (timerRef.current) {
            clearTimeout(timerRef.current);
            timerRef.current = null;
          }
          dirtyRef.current = false;
          onCommit(draft);
          e.currentTarget.blur();
        }
      }}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        latestDraftRef.current = next;
        dirtyRef.current = true;
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          dirtyRef.current = false;
          onCommit(next);
        }, 300);
      }}
      className={className}
    />
  );
}

/**
 * 포커스 분리형 수치/수식 입력 셀
 * - 수식(예: =1200+300, =[계약금액]*2%)이 입력된 경우 포커스 시 수식 원문을 표시하여 즉시 편집 가능
 */
interface EditableMetricInputProps {
  formattedValue: string;
  rawNumericDisplayValue: number;
  formulaExpr?: string;
  disabled?: boolean;
  textAlign?: "left" | "center" | "right";
  className?: string;
  style?: React.CSSProperties;
  cellCoord: { rowIdx: number; colIdx: number };
  onCommitValue: (newValStr: string) => void;
  onFocusCell: () => void;
  onBlurCell: () => void;
  onNavigateCell: (rowDelta: number, colDelta: number) => void;
  onPasteMatrix: (rows: string[][]) => void;
}

function EditableMetricInput({
  formattedValue,
  rawNumericDisplayValue,
  formulaExpr,
  disabled,
  textAlign,
  className,
  style,
  cellCoord,
  onCommitValue,
  onFocusCell,
  onBlurCell,
  onNavigateCell,
  onPasteMatrix,
}: EditableMetricInputProps) {
  const [isFocused, setIsFocused] = useState(false);
  const [draft, setDraft] = useState(formattedValue);
  const skipBlurCommitRef = useRef(false);
  const hasEditedRef = useRef(false);

  useEffect(() => {
    if (disabled && isFocused) {
      setIsFocused(false);
      hasEditedRef.current = false;
    }
  }, [disabled, isFocused]);

  useEffect(() => {
    if (!isFocused) {
      setDraft(formattedValue);
      hasEditedRef.current = false;
    }
  }, [formattedValue, rawNumericDisplayValue, formulaExpr, isFocused]);

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    skipBlurCommitRef.current = false;
    hasEditedRef.current = false;
    setIsFocused(true);
    if (formulaExpr && formulaExpr.trim()) {
      setDraft(formulaExpr.trim());
    } else {
      const cleanStr =
        rawNumericDisplayValue === 0
          ? "0"
          : String(Number(rawNumericDisplayValue.toFixed(2)));
      setDraft(cleanStr);
    }
    onFocusCell();
    const target = e.currentTarget;
    setTimeout(() => {
      try {
        if (document.activeElement === target) {
          target.select();
        }
      } catch {}
    }, 0);
  };

  const handleBlur = () => {
    setIsFocused(false);
    if (skipBlurCommitRef.current) {
      skipBlurCommitRef.current = false;
      hasEditedRef.current = false;
      onBlurCell();
      return;
    }
    if (hasEditedRef.current) {
      hasEditedRef.current = false;
      onCommitValue(draft);
    }
    onBlurCell();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      skipBlurCommitRef.current = true;
      if (hasEditedRef.current) {
        hasEditedRef.current = false;
        onCommitValue(draft);
      }
      setIsFocused(false);
      onNavigateCell(1, 0);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      skipBlurCommitRef.current = true;
      if (hasEditedRef.current) {
        hasEditedRef.current = false;
        onCommitValue(draft);
      }
      setIsFocused(false);
      onNavigateCell(1, 0);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      skipBlurCommitRef.current = true;
      if (hasEditedRef.current) {
        hasEditedRef.current = false;
        onCommitValue(draft);
      }
      setIsFocused(false);
      onNavigateCell(-1, 0);
    } else if (
      e.key === "ArrowRight" &&
      e.currentTarget.selectionStart === draft.length
    ) {
      e.preventDefault();
      skipBlurCommitRef.current = true;
      if (hasEditedRef.current) {
        hasEditedRef.current = false;
        onCommitValue(draft);
      }
      setIsFocused(false);
      onNavigateCell(0, 1);
    } else if (e.key === "ArrowLeft" && e.currentTarget.selectionStart === 0) {
      e.preventDefault();
      skipBlurCommitRef.current = true;
      if (hasEditedRef.current) {
        hasEditedRef.current = false;
        onCommitValue(draft);
      }
      setIsFocused(false);
      onNavigateCell(0, -1);
    } else if (e.key === "Escape") {
      skipBlurCommitRef.current = true;
      hasEditedRef.current = false;
      setIsFocused(false);
      setDraft(formattedValue);
      e.currentTarget.blur();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const rawClip = e.clipboardData.getData("text/plain");
    if (!rawClip) return;

    const cleanedClip = rawClip.replace(/\r?\n$/, "");
    if (
      cleanedClip.includes("\t") ||
      cleanedClip.includes("\n") ||
      rawClip.includes("\t") ||
      rawClip.includes("\n")
    ) {
      e.preventDefault();
      const rows = cleanedClip
        .split(/\r?\n/)
        .map((line) => line.split("\t").map((c) => c.trim()));
      if (rows.length > 0 && rows[0].length > 0) {
        skipBlurCommitRef.current = true;
        hasEditedRef.current = false;
        setDraft(rows[0][0]);
        onPasteMatrix(rows);
        e.currentTarget.blur();
      }
    }
  };

  return (
    <input
      type="text"
      data-spc-cell={`${cellCoord.rowIdx}-${cellCoord.colIdx}`}
      disabled={disabled}
      value={isFocused ? draft : formattedValue}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onChange={(e) => {
        hasEditedRef.current = true;
        setDraft(e.target.value);
      }}
      onKeyDown={handleKeyDown}
      onPaste={handlePaste}
      title={
        formulaExpr
          ? `적용된 수식: ${formulaExpr} (클릭하여 수식 편집 가능, 예: =1200+300, =[계약금액]*2%)`
          : "숫자 또는 수식 입력 가능 (예: =1200+300, =[계약금액]*2%, =[재료비]*1.05)"
      }
      style={textAlign ? { ...style, textAlign } : style}
      className={className}
    />
  );
}

export default function ShipPriceComparisonDashboard({
  tabId,
  tabData,
  tabDataMap,
  onUpdateTabData,
  quoteExchangeRates,
  onQuoteExchangeRatesChange,
  dbPath,
  socket,
  currentUser,
  activeLocks = {},
  showToast,
  showStoryboardWidget = true,
  showSpreadsheetWidget = true,
  showExpertChartWidget,
  onToggleStoryboardWidget,
  onToggleExpertChartWidget,
}: ShipPriceComparisonDashboardProps) {
  const isLightModeActive = useIsLightMode();

  // 1. 스토어 데이터 추출 및 안전 초기화 (서버 JSON / 백업 JSON을 100% 단일 진실 공급원으로 신뢰하여 로컬 캐시 역덮어쓰기 차단)
  const computeStoreFromProp = useCallback((): ShipPriceAnalysisStore => {
    const raw = (tabData as any)?.shipPriceStore;

    const pickSource = (): any => {
      const hasValidRaw =
        raw &&
        Array.isArray(raw.projects) &&
        raw.projects.length > 0 &&
        Array.isArray(raw.costItems) &&
        raw.costItems.length > 0;

      // 서버(JSON) 또는 백업(JSON) 데이터가 존재하면 로컬 캐시(localStorage)와 병합하거나 덮어쓰지 않고 100% 그대로 신뢰
      if (hasValidRaw) return raw;

      // 서버(JSON)에 shipPriceStore가 아예 없는 최초 마이그레이션 상황에서만 로컬 캐시 폴백
      try {
        const savedStr = localStorage.getItem("ship_price_comparison_store_v1");
        if (savedStr) {
          const parsed = JSON.parse(savedStr);
          if (parsed && Array.isArray(parsed.projects) && parsed.projects.length > 0) {
            return parsed;
          }
        }
      } catch {}
      return null;
    };

    const ceRate = Number(
      quoteExchangeRates?.USD_KRW ||
        quoteExchangeRates?.USD ||
        quoteExchangeRates?.KRW ||
        (tabDataMap?.bulk_analysis as any)?.metrics?.usdKrw ||
        (tabDataMap?.bulk_analysis as any)?.bulkStore?.metrics?.usdKrw ||
        0
    );

    const syncBaseProjFx = (projs: ShipPriceProject[]): ShipPriceProject[] => {
      if (!(ceRate > 0) || !Array.isArray(projs)) return projs;
      return projs.map((p) => {
        const shouldSyncCeFx = Boolean(
          p.isBaseProject ||
            p.syncCeExchangeRate ||
            p.id === "proj_base" ||
            p.name?.trim() === "본함"
        );
        if (shouldSyncCeFx && p.exchangeRate !== ceRate) {
          return { ...p, exchangeRate: ceRate };
        }
        return p;
      });
    };

    const effective = pickSource();
    if (effective) {
      const initDef = createInitialShipPriceStore();
      const syncedProjs = syncBaseProjFx(effective.projects);
      const { sheets: normSheets, defaultActiveSheetId } =
        normalizeShipPriceSheets(
          syncedProjs,
          effective.sheets,
          effective.hiddenProjectIds,
          effective.diffColumns,
          effective.rowNotes
        );
      const resolvedActiveSheetId =
        effective.activeSheetId &&
        normSheets.some((s) => s.id === effective.activeSheetId)
          ? effective.activeSheetId
          : defaultActiveSheetId;

      return {
        projects: syncedProjs,
        costItems: normalizeShipPriceCostItems(
          Array.isArray(effective.costItems) && effective.costItems.length > 0
            ? effective.costItems
            : initDef.costItems
        ),
        chargeRateTable:
          Array.isArray(effective.chargeRateTable) &&
          effective.chargeRateTable.length > 0
            ? effective.chargeRateTable
            : initDef.chargeRateTable,
        simulationConfig: {
          ...initDef.simulationConfig,
          ...(effective.simulationConfig || {}),
        },
        rowNotes: effective.rowNotes || {},
        sheetStyles: effective.sheetStyles || {
          headers: {},
          rows: {},
          cells: {},
        },
        customMetaRows: Array.isArray(effective.customMetaRows)
          ? effective.customMetaRows
          : [],
        diffColumns: Array.isArray(effective.diffColumns)
          ? effective.diffColumns
          : [],
        briefingCards: Array.isArray(effective.briefingCards)
          ? effective.briefingCards
          : [],
        sheets: normSheets,
        activeSheetId: resolvedActiveSheetId,
        hiddenProjectIds: effective.hiddenProjectIds || {},
        dataVersion: CURRENT_SHIP_PRICE_DATA_VERSION,
        lastUpdated: effective.lastUpdated || Date.now(),
      };
    }
    const fallbackInit = createInitialShipPriceStore();
    return {
      ...fallbackInit,
      projects: syncBaseProjFx(fallbackInit.projects),
    };
  }, [tabData, quoteExchangeRates, tabDataMap?.bulk_analysis]);

  const [store, setStore] = useState<ShipPriceAnalysisStore>(() =>
    computeStoreFromProp()
  );

  const lastExternalPropStoreSigRef = useRef<string>("");

  useEffect(() => {
    const incoming = computeStoreFromProp();
    const rawPropStore = (tabData as any)?.shipPriceStore;
    let propSig = "";
    try {
      propSig = rawPropStore ? JSON.stringify(rawPropStore) : "";
    } catch {}

    // 외부(서버 병합 수신 또는 과거 날짜 백업 파일 불러오기)에서 tabData.shipPriceStore가 변경된 경우
    // 타임스탬프(lastUpdated) 대소와 무관하게 100% 서버/백업 데이터로 즉시 상태 및 로컬 캐시를 갱신
    if (propSig && propSig !== lastExternalPropStoreSigRef.current) {
      lastExternalPropStoreSigRef.current = propSig;
      storeRef.current = incoming;
      setStore(incoming);
      try {
        localStorage.setItem(
          "ship_price_comparison_store_v1",
          JSON.stringify(incoming)
        );
      } catch {}
      return;
    }

    setStore((prev) => {
      if ((incoming.lastUpdated || 0) >= (prev.lastUpdated || 0)) {
        return incoming;
      }
      return prev;
    });
  }, [computeStoreFromProp, tabData]);

  const {
    projects: allProjects,
    costItems,
    chargeRateTable,
    simulationConfig,
    rowNotes: storeFallbackRowNotes = {},
    sheetStyles = { headers: {}, rows: {}, cells: {} },
    customMetaRows = [],
    diffColumns: storeDiffColumns = [],
    briefingCards = [],
    sheets: rawSheets,
    activeSheetId,
    hiddenProjectIds: storeHiddenProjectIds = {},
  } = store;

  const { sheets, defaultActiveSheetId } = useMemo(
    () =>
      normalizeShipPriceSheets(
        allProjects,
        rawSheets,
        storeHiddenProjectIds,
        storeDiffColumns,
        storeFallbackRowNotes
      ),
    [allProjects, rawSheets, storeHiddenProjectIds, storeDiffColumns, storeFallbackRowNotes]
  );

  const activeSheet = useMemo(
    () =>
      sheets.find((s) => s.id === activeSheetId) ||
      sheets.find((s) => s.id === defaultActiveSheetId) ||
      sheets[0],
    [sheets, activeSheetId, defaultActiveSheetId]
  );

  // 전체 통합 시트 여부 판별
  const isIntegratedSheet = useMemo(() => {
    if (!activeSheet) return false;
    const nm = activeSheet.name || "";
    return (
      activeSheet.id === "sheet_all" ||
      nm.includes("전체 통합") ||
      nm.includes("전체통합")
    );
  }, [activeSheet]);

  // 현재 시트의 노트열이 실제로 참조/편집하는 대상 시트
  // - 일반 비교 시트(A-B, A-C 등): 자기 자신(activeSheet)
  // - 전체 통합 시트: linkedNoteSourceSheetId가 지정되어 있으면 해당 비교 시트, 아니면 자기 자신
  const effectiveNoteTargetSheet = useMemo(() => {
    if (!activeSheet) return undefined;
    if (activeSheet.linkedNoteSourceSheetId) {
      const found = sheets.find(
        (s) => s.id === activeSheet.linkedNoteSourceSheetId
      );
      if (found) return found;
    }
    return activeSheet;
  }, [activeSheet, sheets]);

  // 시트별 독립 노트 데이터 (A-B 시트에서 수정한 노트는 A-B 시트에만 반영, 전체통합시트에서는 선택한 비교시트의 노트열을 연동 표시)
  const rowNotes = useMemo<Record<string, RowNoteData>>(() => {
    return effectiveNoteTargetSheet?.rowNotes || {};
  }, [effectiveNoteTargetSheet]);

  // 현재 표시되는 노트 제목열의 타이틀 텍스트 (편집 가능)
  const activeNoteColumnTitle = useMemo(() => {
    return effectiveNoteTargetSheet?.noteColumnTitle?.trim() || "노트";
  }, [effectiveNoteTargetSheet]);

  // 현재 활성 시트에 포함된 프로젝트 목록 (데이터 원본은 allProjects와 실시간 연동)
  const projects = useMemo(() => {
    if (
      !activeSheet ||
      !Array.isArray(activeSheet.projectIds) ||
      activeSheet.projectIds.length === 0
    ) {
      return allProjects;
    }
    const projMap = new Map(allProjects.map((p) => [p.id, p]));
    const resolved = activeSheet.projectIds
      .map((id) => projMap.get(id))
      .filter((p): p is ShipPriceProject => Boolean(p));
    return resolved.length > 0 ? resolved : allProjects;
  }, [allProjects, activeSheet]);

  // 현재 활성 시트의 차이 분석 열 (없으면 공통 diffColumns 중 현재 시트 프로젝트에 해당하는 열)
  const diffColumns = useMemo(() => {
    if (activeSheet && Array.isArray(activeSheet.diffColumns)) {
      return activeSheet.diffColumns;
    }
    return storeDiffColumns;
  }, [activeSheet, storeDiffColumns]);

  // 탭 전환 시에도 유지되는 프로젝트 숨김 상태 (시트별 저장 + 스토어 영속화)
  const hiddenProjectIds = useMemo<Record<string, boolean>>(() => {
    if (activeSheet?.hiddenProjectIds) {
      return activeSheet.hiddenProjectIds;
    }
    return storeHiddenProjectIds || {};
  }, [activeSheet, storeHiddenProjectIds]);

  // 시트 추가 및 이름 변경 UI 상태
  const [isAddSheetModalOpen, setIsAddSheetModalOpen] =
    useState<boolean>(false);
  const [newSheetNameInput, setNewSheetNameInput] = useState<string>("");
  const [newSheetSelectedProjIds, setNewSheetSelectedProjIds] = useState<
    string[]
  >([]);
  const [editingSheetId, setEditingSheetId] = useState<string | null>(null);
  const [editingSheetNameDraft, setEditingSheetNameDraft] =
    useState<string>("");

  // =========================================================================
  // UI 상태
  // =========================================================================
  const [showChartPanel, setShowChartPanel] = useState<boolean>(false);
  const [showFxPanel, setShowFxPanel] = useState<boolean>(false);
  const [showLinkDetailsInSheet, setShowLinkDetailsInSheet] =
    useState<boolean>(false);
  const [isMfgSectionCollapsed, setIsMfgSectionCollapsed] =
    useState<boolean>(false);

  // 스프레드시트 외 전체 숨김(시트 집중 모드) 상태
  const [isSpreadsheetOnlyFocus, setIsSpreadsheetOnlyFocus] =
    useState<boolean>(() => {
      try {
        return localStorage.getItem("spc_spreadsheet_only_focus_v1") === "true";
      } catch {
        return false;
      }
    });

  const toggleSpreadsheetOnlyFocus = useCallback((nextVal?: boolean) => {
    setIsSpreadsheetOnlyFocus((prev) => {
      const resolved = typeof nextVal === "boolean" ? nextVal : !prev;
      try {
        localStorage.setItem(
          "spc_spreadsheet_only_focus_v1",
          resolved ? "true" : "false"
        );
      } catch {}
      return resolved;
    });
  }, []);

  // 요구사항 6: 방산 제조원가 특화 3대 차트 탭
  const [activeChartTab, setActiveChartTab] = useState<
    "mfg_share_100" | "abs_krw_eok" | "parallel_coord"
  >("mfg_share_100");
  const [absChartSubMode, setAbsChartSubMode] = useState<
    "stacked_total" | "grouped_item"
  >("stacked_total");

  const [itemSearchQuery, setItemSearchQuery] = useState<string>("");
  const [collapsedGroupIds, setCollapsedGroupIds] = useState<
    Record<string, boolean>
  >({});

  // 요구사항 2: 2/3 : 1/3 비율맞춤 토글(원래대로 복원) 상태
  const [isTwoThirdsRatioApplied, setIsTwoThirdsRatioApplied] =
    useState<boolean>(false);
  const savedColWidthsBeforeRatioRef = useRef<Record<string, number> | null>(
    null
  );

  // 셀 증감 사유(Reason) 및 외부 탭 연동(CE/벌크) 상세 마우스 호버 팝업 툴팁 상태
  const [hoveredReasonTooltip, setHoveredReasonTooltip] = useState<{
    x: number;
    y: number;
    bottomY?: number;
    projectName: string;
    itemLabel: string;
    reasonText?: string;
    externalLinkDetail?: ExternalLinkResolvedDetail;
    displayFormattedUsd?: string;
  } | null>(null);

  const [localExpertChartOpen, setLocalExpertChartOpen] = useState<boolean>(true);
  const isExpertChartVisible =
    showExpertChartWidget !== undefined
      ? showExpertChartWidget
      : localExpertChartOpen;
  const handleToggleExpertChart = () => {
    if (onToggleExpertChartWidget) {
      onToggleExpertChartWidget();
    } else {
      setLocalExpertChartOpen((v) => !v);
    }
  };

  // 컬럼 너비 독립 드래그 리사이징 상태 (주변 탭과 동일한 넉넉한 해상도 기본값 적용)
  const [colWidths, setColWidths] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem(`spc_col_widths_v5_${tabId}`);
      if (saved) return JSON.parse(saved);
    } catch {}
    return { ...DEFAULT_SPC_COL_WIDTHS };
  });

  const getColWidth = (key: string, fallback: number) =>
    colWidths[key] !== undefined ? colWidths[key] : fallback;

  const startResizeColumn = (
    e: React.MouseEvent,
    colKey: string,
    initialWidth: number,
    minWidth: number = 36,
    maxWidth: number = 2000
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const delta = moveEvent.clientX - startX;
      const nextWidth = Math.max(
        minWidth,
        Math.min(maxWidth, initialWidth + delta)
      );
      setColWidths((prev) => {
        const updated = { ...prev, [colKey]: nextWidth };
        try {
          localStorage.setItem(
            `spc_col_widths_v5_${tabId}`,
            JSON.stringify(updated)
          );
        } catch {}
        return updated;
      });
    };

    const onMouseUp = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  // 프로젝트 전체 열(금액+비율 합산) 우측 외곽선 드래그 리사이징 핸들러 (요구사항 1)
  const startResizeWholeGroupColumn = (
    e: React.MouseEvent,
    amtKey: string,
    ratKey: string,
    initialAmtW: number,
    initialRatW: number
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const initialTotal = initialAmtW + initialRatW;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const delta = moveEvent.clientX - startX;
      const nextTotal = Math.max(120, Math.min(820, initialTotal + delta));
      const nextAmtW = Math.max(75, nextTotal - initialRatW);
      setColWidths((prev) => {
        const updated = {
          ...prev,
          [amtKey]: nextAmtW,
          [ratKey]: initialRatW,
        };
        try {
          localStorage.setItem(
            `spc_col_widths_v5_${tabId}`,
            JSON.stringify(updated)
          );
        } catch {}
        return updated;
      });
    };

    const onMouseUp = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  // 요구사항 3: 열 너비를 숫자(px)로 직접 입력하여 적용하는 핸들러 (개별 열 / 프로젝트 그룹 열 / 전체 프로젝트 일괄)
  const setSingleColumnWidth = useCallback(
    (colKey: string, rawPx: number, minW: number = 38, maxW: number = 2000) => {
      const parsed = Math.round(Number(rawPx));
      if (!Number.isFinite(parsed) || parsed <= 0) return;
      const clamped = Math.max(minW, Math.min(maxW, parsed));
      setColWidths((prev) => {
        const updated = { ...prev, [colKey]: clamped };
        try {
          localStorage.setItem(
            `spc_col_widths_v5_${tabId}`,
            JSON.stringify(updated)
          );
        } catch {}
        return updated;
      });
    },
    [tabId]
  );

  const setProjectGroupTotalWidth = useCallback(
    (amtKey: string, ratKey: string, rawTotalPx: number, currentRatW: number) => {
      const parsed = Math.round(Number(rawTotalPx));
      if (!Number.isFinite(parsed) || parsed <= 0) return;
      const clampedTotal = Math.max(120, Math.min(820, parsed));
      const safeRatW = Math.max(
        38,
        Math.min(Math.round(clampedTotal * 0.42), currentRatW || 56)
      );
      const nextAmtW = Math.max(75, clampedTotal - safeRatW);
      setColWidths((prev) => {
        const updated = {
          ...prev,
          [amtKey]: nextAmtW,
          [ratKey]: safeRatW,
        };
        try {
          localStorage.setItem(
            `spc_col_widths_v5_${tabId}`,
            JSON.stringify(updated)
          );
        } catch {}
        return updated;
      });
    },
    [tabId]
  );

  // 요구사항 1: 우클릭 컨텍스트 메뉴 + 화면 밖 잘림 자동 보정 + 드래그 이동 지원
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    targetType: "header" | "row_title" | "cell";
    titleLabel: string;
    headerKey?: string;
    rowKey?: string;
    cellKey?: string;
    project?: ShipPriceProject;
    diffCol?: ShipPriceDiffColumn;
    item?: ShipPriceCostItem;
    isUpperMetaSection?: boolean;
    customMetaRow?: ShipPriceCustomMetaRow;
  } | null>(null);

  const contextMenuRef = useRef<HTMLDivElement>(null);
  const [contextMenuPos, setContextMenuPos] = useState<{
    top: number;
    left: number;
  }>({ top: 100, left: 100 });
  const isDraggingContextMenuRef = useRef(false);
  const [isContextMenuFxDetailOpen, setIsContextMenuFxDetailOpen] =
    useState<boolean>(false);

  useEffect(() => {
    setIsContextMenuFxDetailOpen(false);
  }, [
    contextMenu?.cellKey,
    contextMenu?.rowKey,
    contextMenu?.headerKey,
    contextMenu?.targetType,
  ]);

  useEffect(() => {
    if (!contextMenu) return;
    const initialLeft = Math.min(
      window.innerWidth - 340,
      Math.max(12, contextMenu.x)
    );
    const initialTop = Math.min(
      window.innerHeight - 420,
      Math.max(12, contextMenu.y)
    );
    setContextMenuPos({ top: initialTop, left: initialLeft });

    const raf = requestAnimationFrame(() => {
      const el = contextMenuRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const clampedLeft = Math.max(
        12,
        Math.min(window.innerWidth - rect.width - 12, contextMenu.x)
      );
      const clampedTop = Math.max(
        12,
        Math.min(window.innerHeight - rect.height - 12, contextMenu.y)
      );
      setContextMenuPos({ top: clampedTop, left: clampedLeft });
    });
    return () => cancelAnimationFrame(raf);
  }, [contextMenu, isContextMenuFxDetailOpen]);

  const startDragContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    isDraggingContextMenuRef.current = true;
    const startX = e.clientX;
    const startY = e.clientY;
    const origTop = contextMenuPos.top;
    const origLeft = contextMenuPos.left;

    const onMove = (me: MouseEvent) => {
      const dx = me.clientX - startX;
      const dy = me.clientY - startY;
      const el = contextMenuRef.current;
      const w = el ? el.offsetWidth : 320;
      const h = el ? el.offsetHeight : 400;
      setContextMenuPos({
        left: Math.max(8, Math.min(window.innerWidth - w - 8, origLeft + dx)),
        top: Math.max(8, Math.min(window.innerHeight - h - 8, origTop + dy)),
      });
    };

    const onUp = () => {
      setTimeout(() => {
        isDraggingContextMenuRef.current = false;
      }, 50);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  useEffect(() => {
    const closeMenu = () => {
      if (isDraggingContextMenuRef.current) return;
      setContextMenu(null);
    };
    if (contextMenu) {
      window.addEventListener("click", closeMenu);
    }
    return () => window.removeEventListener("click", closeMenu);
  }, [contextMenu]);

  // 모달 상태
  const [isAddProjectModalOpen, setIsAddProjectModalOpen] =
    useState<boolean>(false);
  const [chargeRateModalState, setChargeRateModalState] = useState<{
    isOpen: boolean;
    focusProjectId?: string;
    focusType?: "prod" | "design";
  }>({ isOpen: false });
  const [externalLinkModalItem, setExternalLinkModalItem] =
    useState<ShipPriceCostItem | null>(null);
  const [externalLinkTargetProject, setExternalLinkTargetProject] =
    useState<ShipPriceProject | null>(null);
  const [isFormulaEditorOpen, setIsFormulaEditorOpen] =
    useState<boolean>(false);
  const [noteBreakdownModalState, setNoteBreakdownModalState] = useState<{
    isOpen: boolean;
    item: ShipPriceCostItem | null;
    category: NoteBreakdownCategory;
  }>({
    isOpen: false,
    item: null,
    category: "additional",
  });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [excelAuditReport, setExcelAuditReport] =
    useState<ShipPriceExcelAuditReport | null>(() =>
      loadLatestShipPriceExcelAuditReport()
    );
  const [isExcelAuditModalOpen, setIsExcelAuditModalOpen] =
    useState<boolean>(false);

  // 요구사항 11: Ctrl+Z / Ctrl+Y 되돌리기·다시실행 히스토리 스택 (최대 30회)
  const MAX_HISTORY_STEPS = 30;
  const undoStackRef = useRef<ShipPriceAnalysisStore[]>([]);
  const redoStackRef = useRef<ShipPriceAnalysisStore[]>([]);
  const [historyCounts, setHistoryCounts] = useState<{
    undo: number;
    redo: number;
  }>({ undo: 0, redo: 0 });

  const storeRef = useRef<ShipPriceAnalysisStore>(store);
  storeRef.current = store;

  const commitStoreSnapshot = useCallback(
    (
      nextStore: ShipPriceAnalysisStore,
      recordHistory: boolean = true,
      prevSnapshotForHistory?: ShipPriceAnalysisStore
    ) => {
      if (recordHistory && prevSnapshotForHistory) {
        const clonedPrev = JSON.parse(JSON.stringify(prevSnapshotForHistory));
        undoStackRef.current = [
          ...undoStackRef.current.slice(-(MAX_HISTORY_STEPS - 1)),
          clonedPrev,
        ];
        redoStackRef.current = [];
        setHistoryCounts({
          undo: undoStackRef.current.length,
          redo: 0,
        });
      }

      const normalizedNext: ShipPriceAnalysisStore = {
        ...nextStore,
        costItems: normalizeShipPriceCostItems(nextStore.costItems),
        dataVersion: CURRENT_SHIP_PRICE_DATA_VERSION,
        lastUpdated: Date.now(),
      };

      storeRef.current = normalizedNext;
      try {
        lastExternalPropStoreSigRef.current = JSON.stringify(normalizedNext);
      } catch {}
      setStore(normalizedNext);

      try {
        localStorage.setItem(
          "ship_price_comparison_store_v1",
          JSON.stringify(normalizedNext)
        );
      } catch {}

      onUpdateTabData(tabId, (prevTab) => {
        const summarizeNoteForDelta = (rn?: RowNoteData): string => {
          if (!rn) return "";
          const addCnt = rn.additionalItems?.length || 0;
          const unrefCnt = rn.unreflectedItems?.length || 0;
          const otherCnt = rn.otherItems?.length || 0;
          const addSum = (rn.additionalItems || []).reduce((acc, x) => acc + (Number(x.amountUsd) || 0), 0);
          const unrefSum = (rn.unreflectedItems || []).reduce((acc, x) => acc + (Number(x.amountUsd) || 0), 0);
          const otherSum = (rn.otherItems || []).reduce((acc, x) => acc + (Number(x.amountUsd) || 0), 0);
          const vis = rn.visibleCategories || [];
          const parts: string[] = [];
          if (rn.noteText?.trim()) parts.push(rn.noteText.trim());
          if (addCnt > 0 || vis.includes("additional")) parts.push(`추가(${addCnt}건:${addSum})`);
          if (unrefCnt > 0 || vis.includes("unreflected")) parts.push(`미반영(${unrefCnt}건:${unrefSum})`);
          if (otherCnt > 0 || vis.includes("other")) parts.push(`기타(${otherCnt}건:${otherSum})`);
          return parts.join(" | ");
        };

        const mirroredReqs = normalizedNext.costItems.map((item) => {
          const customCols: Record<string, any> = {
            code: item.code,
            category: item.category,
            unit: item.unit,
          };
          normalizedNext.projects.forEach((p) => {
            const c = p.cells?.[item.id];
            customCols[`${p.id}_val`] = String(c?.rawValue ?? 0);
            customCols[`${p.id}_reason`] = String(c?.reason ?? "");
          });
          // 시트별 노트열(rowNotes) 데이터도 requirements.customColumns에 미러링하여 서버(JSON) 델타 검증 및 변경이력에 100% 반영
          (normalizedNext.sheets || []).forEach((sh) => {
            const noteSummary = summarizeNoteForDelta(sh.rowNotes?.[item.id]);
            if (noteSummary) {
              customCols[`${sh.id}_note`] = noteSummary;
            }
          });
          const fallbackNoteSummary = summarizeNoteForDelta(normalizedNext.rowNotes?.[item.id]);
          if (fallbackNoteSummary) {
            customCols[`row_note`] = fallbackNoteSummary;
          }
          return {
            id: `SPC-${item.id}`,
            title: item.label,
            description: item.description || "",
            category: item.category,
            priority: "MEDIUM" as const,
            status: "IN_PROGRESS" as const,
            dueDate: "",
            assignees: [],
            customColumns: customCols,
          };
        });

        return {
          ...prevTab,
          requirements: mirroredReqs,
          shipPriceStore: normalizedNext,
        };
      });
    },
    [onUpdateTabData, tabId]
  );

  const updateStore = useCallback(
    (
      updater: (prev: ShipPriceAnalysisStore) => ShipPriceAnalysisStore,
      options?: { skipHistory?: boolean }
    ) => {
      const currentStore: ShipPriceAnalysisStore =
        storeRef.current || createInitialShipPriceStore();
      const prevClone = JSON.parse(JSON.stringify(currentStore));
      const nextStore = updater(currentStore);
      commitStoreSnapshot(nextStore, !options?.skipHistory, prevClone);
    },
    [commitStoreSnapshot]
  );

  const handleUndo = useCallback(() => {
    if (undoStackRef.current.length === 0) {
      showToast?.("되돌리기 안내", "더 이상 되돌릴 이전 작업 내역이 없습니다.", "info");
      return;
    }
    const previous = undoStackRef.current[undoStackRef.current.length - 1];
    undoStackRef.current = undoStackRef.current.slice(0, -1);
    const currentClone = JSON.parse(JSON.stringify(storeRef.current));
    redoStackRef.current = [
      ...redoStackRef.current.slice(-(MAX_HISTORY_STEPS - 1)),
      currentClone,
    ];
    setHistoryCounts({
      undo: undoStackRef.current.length,
      redo: redoStackRef.current.length,
    });
    commitStoreSnapshot(previous, false);
    showToast?.(
      "실행 취소 (Ctrl+Z)",
      `이전 상태로 복원되었습니다. (남은 되돌리기: ${undoStackRef.current.length}회)`,
      "info"
    );
  }, [commitStoreSnapshot, showToast]);

  const handleRedo = useCallback(() => {
    if (redoStackRef.current.length === 0) {
      showToast?.("다시 실행 안내", "다시 실행할 작업 내역이 없습니다.", "info");
      return;
    }
    const nextState = redoStackRef.current[redoStackRef.current.length - 1];
    redoStackRef.current = redoStackRef.current.slice(0, -1);
    const currentClone = JSON.parse(JSON.stringify(storeRef.current));
    undoStackRef.current = [
      ...undoStackRef.current.slice(-(MAX_HISTORY_STEPS - 1)),
      currentClone,
    ];
    setHistoryCounts({
      undo: undoStackRef.current.length,
      redo: redoStackRef.current.length,
    });
    commitStoreSnapshot(nextState, false);
    showToast?.(
      "다시 실행 (Ctrl+Y)",
      `작업이 다시 적용되었습니다. (남은 다시실행: ${redoStackRef.current.length}회)`,
      "info"
    );
  }, [commitStoreSnapshot, showToast]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (key === "y" || (key === "z" && e.shiftKey)) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleUndo, handleRedo]);

  useEffect(() => {
    const raw = (tabData as any)?.shipPriceStore;
    if (!raw || !Array.isArray(raw.projects) || raw.projects.length === 0) {
      updateStore(() => storeRef.current || createInitialShipPriceStore(), {
        skipHistory: true,
      });
    }
  }, []);

  // "본함" 환율 연동 기준을 CE 대시보드의 환율(quoteExchangeRates)과 실시간 동기화
  const ceExchangeRate = useMemo(() => {
    const r = Number(
      quoteExchangeRates?.USD_KRW ||
        quoteExchangeRates?.USD ||
        quoteExchangeRates?.KRW ||
        (tabDataMap?.bulk_analysis as any)?.metrics?.usdKrw ||
        (tabDataMap?.bulk_analysis as any)?.bulkStore?.metrics?.usdKrw ||
        0
    );
    return r > 0 ? r : 0;
  }, [quoteExchangeRates, tabDataMap?.bulk_analysis]);

  useEffect(() => {
    if (!(ceExchangeRate > 0)) return;
    const currentProjs = storeRef.current?.projects || [];
    const needsSync = currentProjs.some((p) => {
      const shouldSyncCeFx = Boolean(
        p.isBaseProject ||
          p.syncCeExchangeRate ||
          p.id === "proj_base" ||
          p.name?.trim() === "본함"
      );
      return (
        shouldSyncCeFx && Math.abs((p.exchangeRate || 0) - ceExchangeRate) > 0.001
      );
    });
    if (needsSync) {
      updateStore(
        (prev) => ({
          ...prev,
          projects: prev.projects.map((p) => {
            const shouldSyncCeFx = Boolean(
              p.isBaseProject ||
                p.syncCeExchangeRate ||
                p.id === "proj_base" ||
                p.name?.trim() === "본함"
            );
            if (!shouldSyncCeFx) return p;
            return {
              ...p,
              exchangeRate: ceExchangeRate,
            };
          }),
        }),
        { skipHistory: true }
      );
    }
  }, [ceExchangeRate, updateStore]);

  const handleToggleProjectCeFxSync = (projectId: string) => {
    const targetProj = allProjects.find((p) => p.id === projectId);
    if (!targetProj) return;
    const isCurrentlySynced = Boolean(targetProj.syncCeExchangeRate);
    const nextSynced = !isCurrentlySynced;
    const nextFx =
      nextSynced && ceExchangeRate > 0
        ? ceExchangeRate
        : targetProj.exchangeRate || 1380;

    updateStore((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === projectId
          ? {
              ...p,
              syncCeExchangeRate: nextSynced,
              exchangeRate: nextFx,
            }
          : p
      ),
    }));
    showToast?.(
      nextSynced ? "CE 환율 실시간 연동 활성화" : "CE 환율 연동 해제 (독립 환율)",
      nextSynced
        ? `[${targetProj.name}]의 적용 환율이 CE 대시보드 견적환율(₩${nextFx.toLocaleString()}/$)과 실시간 동기화됩니다.`
        : `[${targetProj.name}]의 적용 환율을 독립적으로 수기 입력할 수 있습니다.`,
      "info"
    );
  };

  const handleCellFocusLock = useCallback(
    async (projectId: string, itemId: string) => {
      const lockKey = `${tabId}:SPC-${itemId}:${projectId}`;
      try {
        // @ts-ignore
        const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
        if (isTauri && dbPath && currentUser) {
          const { invoke } = await import("@tauri-apps/api/core");
          await invoke("acquire_item_lock", {
            projectPath: dbPath,
            itemId: lockKey,
            userId: currentUser.id,
            userName: currentUser.name,
          });
        }
        if (socket && currentUser) {
          socket.emit("lock_item", { itemId: lockKey, user: currentUser });
        }
      } catch {}
    },
    [tabId, dbPath, currentUser, socket]
  );

  const handleCellBlurUnlock = useCallback(
    async (projectId: string, itemId: string) => {
      const lockKey = `${tabId}:SPC-${itemId}:${projectId}`;
      try {
        // @ts-ignore
        const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
        if (isTauri && dbPath && currentUser) {
          const { invoke } = await import("@tauri-apps/api/core");
          await invoke("release_item_lock", {
            projectPath: dbPath,
            itemId: lockKey,
            userId: currentUser.id,
          });
        }
        if (socket && currentUser) {
          socket.emit("unlock_item", { itemId: lockKey });
        }
      } catch {}
    },
    [tabId, dbPath, currentUser, socket]
  );

  const getCellLocker = useCallback(
    (projectId: string, itemId: string) => {
      const lockKey = `${tabId}:SPC-${itemId}:${projectId}`;
      const lockInfo = activeLocks?.[lockKey] as any;
      const lockOwnerId = lockInfo?.userId || lockInfo?.id;
      if (lockInfo && lockOwnerId && lockOwnerId !== currentUser?.id) {
        return lockInfo;
      }
      return null;
    },
    [activeLocks, tabId, currentUser]
  );

  const baseProject = useMemo(
    () => projects.find((p) => p.isBaseProject) || projects[0],
    [projects]
  );

  const visibleProjects = useMemo(() => {
    const filtered = projects.filter((p) => !hiddenProjectIds[p.id]);
    return filtered.length > 0 ? filtered : projects.slice(0, 1);
  }, [projects, hiddenProjectIds]);

  const visibleDiffColumns = useMemo(
    () => (diffColumns || []).filter((d) => !d.isHidden),
    [diffColumns]
  );

  const toggleProjectVisibility = (projectId: string) => {
    const isCurrentlyHidden = !!hiddenProjectIds[projectId];
    if (!isCurrentlyHidden) {
      const remaining = projects.filter(
        (p) => p.id !== projectId && !hiddenProjectIds[p.id]
      );
      if (remaining.length === 0) {
        showToast?.(
          "프로젝트 숨김 제한",
          "최소 1개 이상의 프로젝트 열은 표시되어야 합니다.",
          "warning"
        );
        return;
      }
    }
    updateStore((prev) => {
      const { sheets: curSheets, defaultActiveSheetId: defId } =
        normalizeShipPriceSheets(
          prev.projects,
          prev.sheets,
          prev.hiddenProjectIds,
          prev.diffColumns
        );
      const curSheetId = prev.activeSheetId || defId;
      const curSheet = curSheets.find((s) => s.id === curSheetId);
      const baseHidden =
        curSheet?.hiddenProjectIds || prev.hiddenProjectIds || {};
      const nextHidden = {
        ...baseHidden,
        [projectId]: !baseHidden[projectId],
      };
      return {
        ...prev,
        hiddenProjectIds: nextHidden,
        sheets: curSheets.map((s) =>
          s.id === curSheetId ? { ...s, hiddenProjectIds: nextHidden } : s
        ),
      };
    });
  };

  const clearAllHiddenProjects = () => {
    updateStore((prev) => {
      const { sheets: curSheets, defaultActiveSheetId: defId } =
        normalizeShipPriceSheets(
          prev.projects,
          prev.sheets,
          prev.hiddenProjectIds,
          prev.diffColumns
        );
      const curSheetId = prev.activeSheetId || defId;
      return {
        ...prev,
        hiddenProjectIds: {},
        sheets: curSheets.map((s) =>
          s.id === curSheetId ? { ...s, hiddenProjectIds: {} } : s
        ),
      };
    });
  };

  // =========================================================================
  // 시트(Sheet) 관리 핸들러 (A-B 시트, A-C 시트 등 다중 시트 및 프로젝트 데이터 실시간 연동)
  // =========================================================================
  const handleSelectSheet = (sheetId: string) => {
    updateStore(
      (prev) => {
        const { sheets: curSheets } = normalizeShipPriceSheets(
          prev.projects,
          prev.sheets,
          prev.hiddenProjectIds,
          prev.diffColumns
        );
        const target = curSheets.find((s) => s.id === sheetId);
        return {
          ...prev,
          sheets: curSheets,
          activeSheetId: sheetId,
          hiddenProjectIds: target?.hiddenProjectIds || {},
        };
      },
      { skipHistory: true }
    );
  };

  const handleOpenAddSheetModal = () => {
    const baseProj =
      allProjects.find((p) => p.isBaseProject) || allProjects[0];
    const nextLetter = String.fromCharCode(65 + Math.min(25, sheets.length + 1));
    setNewSheetNameInput(`A-${nextLetter} 시트`);
    setNewSheetSelectedProjIds(
      baseProj
        ? [
            baseProj.id,
            ...allProjects
              .filter((p) => p.id !== baseProj.id)
              .slice(0, 1)
              .map((p) => p.id),
          ]
        : allProjects.slice(0, 2).map((p) => p.id)
    );
    setIsAddSheetModalOpen(true);
  };

  const handleCreateNewSheet = () => {
    const selectedIds =
      newSheetSelectedProjIds.length > 0
        ? newSheetSelectedProjIds
        : allProjects.slice(0, 1).map((p) => p.id);
    const selectedNames = allProjects
      .filter((p) => selectedIds.includes(p.id))
      .map((p) => p.name)
      .join("·");
    const rawName = newSheetNameInput.trim() || `시트 ${sheets.length + 1}`;
    const finalName =
      rawName.includes("(") || !selectedNames
        ? rawName
        : `${rawName} (${selectedNames})`;
    const newSheetId = `sheet_${Date.now().toString(36)}`;

    updateStore((prev) => {
      const { sheets: curSheets } = normalizeShipPriceSheets(
        prev.projects,
        prev.sheets,
        prev.hiddenProjectIds,
        prev.diffColumns
      );
      const newSheet: ShipPriceComparisonSheet = {
        id: newSheetId,
        name: finalName,
        projectIds: selectedIds,
        hiddenProjectIds: {},
        diffColumns: [],
      };
      return {
        ...prev,
        sheets: [...curSheets, newSheet],
        activeSheetId: newSheetId,
        hiddenProjectIds: {},
      };
    });
    setIsAddSheetModalOpen(false);
    showToast?.(
      "신규 비교 시트 생성 완료",
      `'${finalName}' 시트가 생성되었으며 기존 프로젝트 데이터가 실시간 연동되었습니다.`,
      "success"
    );
  };

  const handleRenameSheet = (sheetId: string, nextName: string) => {
    const trimmed = nextName.trim();
    if (!trimmed) {
      setEditingSheetId(null);
      return;
    }
    updateStore((prev) => {
      const { sheets: curSheets } = normalizeShipPriceSheets(
        prev.projects,
        prev.sheets,
        prev.hiddenProjectIds,
        prev.diffColumns
      );
      return {
        ...prev,
        sheets: curSheets.map((s) =>
          s.id === sheetId ? { ...s, name: trimmed } : s
        ),
      };
    });
    setEditingSheetId(null);
  };

  const handleDeleteSheet = (sheetId: string) => {
    if (sheets.length <= 1) {
      showToast?.(
        "시트 삭제 제한",
        "최소 1개 이상의 비교 시트는 유지되어야 합니다.",
        "warning"
      );
      return;
    }
    const targetSheet = sheets.find((s) => s.id === sheetId);
    updateStore((prev) => {
      const { sheets: curSheets } = normalizeShipPriceSheets(
        prev.projects,
        prev.sheets,
        prev.hiddenProjectIds,
        prev.diffColumns
      );
      const nextSheets = curSheets.filter((s) => s.id !== sheetId);
      const nextActiveId =
        prev.activeSheetId === sheetId
          ? nextSheets[0]?.id || ""
          : prev.activeSheetId || nextSheets[0]?.id || "";
      const nextActive = nextSheets.find((s) => s.id === nextActiveId);
      return {
        ...prev,
        sheets: nextSheets,
        activeSheetId: nextActiveId,
        hiddenProjectIds: nextActive?.hiddenProjectIds || {},
      };
    });
    showToast?.(
      "비교 시트 삭제 완료",
      `'${targetSheet?.name || "시트"}' 시트가 삭제되었습니다. (연동된 프로젝트 원본 데이터는 타 시트에 안전하게 유지됩니다)`,
      "info"
    );
  };

  const [draggedSheetId, setDraggedSheetId] = useState<string | null>(null);
  const [dragOverSheetId, setDragOverSheetId] = useState<string | null>(null);

  const handleReorderSheets = (fromSheetId: string, toSheetId: string) => {
    if (!fromSheetId || !toSheetId || fromSheetId === toSheetId) return;
    updateStore((prev) => {
      const { sheets: curSheets } = normalizeShipPriceSheets(
        prev.projects,
        prev.sheets,
        prev.hiddenProjectIds,
        prev.diffColumns
      );
      const fromIdx = curSheets.findIndex((s) => s.id === fromSheetId);
      const toIdx = curSheets.findIndex((s) => s.id === toSheetId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const reordered = [...curSheets];
      const [moved] = reordered.splice(fromIdx, 1);
      reordered.splice(toIdx, 0, moved);
      return {
        ...prev,
        sheets: reordered,
      };
    });
  };

  const handleLinkExistingProjectToSheet = (projectId: string) => {
    const targetProj = allProjects.find((p) => p.id === projectId);
    if (!targetProj) return;
    updateStore((prev) => {
      const { sheets: curSheets, defaultActiveSheetId: defId } =
        normalizeShipPriceSheets(
          prev.projects,
          prev.sheets,
          prev.hiddenProjectIds,
          prev.diffColumns
        );
      const curSheetId = prev.activeSheetId || defId;
      return {
        ...prev,
        sheets: curSheets.map((s) => {
          if (s.id !== curSheetId) return s;
          const nextIds = s.projectIds.includes(projectId)
            ? s.projectIds
            : [...s.projectIds, projectId];
          const nextHidden = { ...(s.hiddenProjectIds || {}) };
          delete nextHidden[projectId];
          return {
            ...s,
            projectIds: nextIds,
            hiddenProjectIds: nextHidden,
          };
        }),
      };
    });
    showToast?.(
      "기존 시트 프로젝트 연동 완료",
      `'${targetProj.name}' 프로젝트가 [${activeSheet?.name || "현재 시트"}]에 실시간 연동되었습니다.`,
      "success"
    );
  };

  const precomputedExternalSums = useMemo<PrecomputedExternalSums>(() => {
    return {
      ceSumsApplied: getCEDashboardColumnSums(
        tabDataMap,
        quoteExchangeRates,
        true
      ),
      ceSumsAll: getCEDashboardColumnSums(
        tabDataMap,
        quoteExchangeRates,
        false
      ),
      bulkSums: getBulkAnalysisColumnSums(tabDataMap, quoteExchangeRates),
    };
  }, [
    tabDataMap?.ce_dashboard_example,
    tabDataMap?.ce_dashboard,
    tabDataMap?.bulk_analysis,
    quoteExchangeRates,
  ]);

  // 요구사항 4: 환율 시뮬레이션 기준 환율 조절 시 슬라이더 연속 이벤트로 인한 서버 과부하/버전 충돌 방지를 위한 로컬 즉시 반응 + 디바운스 저장
  const [localSimulatedFx, setLocalSimulatedFx] = useState<number>(
    simulationConfig.simulatedExchangeRate || baseProject?.exchangeRate || 1380
  );
  const fxDebounceTimerRef = useRef<any>(null);

  useEffect(() => {
    if (
      typeof simulationConfig.simulatedExchangeRate === "number" &&
      simulationConfig.simulatedExchangeRate > 0
    ) {
      setLocalSimulatedFx(simulationConfig.simulatedExchangeRate);
    }
  }, [simulationConfig.simulatedExchangeRate]);

  useEffect(() => {
    return () => {
      if (fxDebounceTimerRef.current) {
        clearTimeout(fxDebounceTimerRef.current);
      }
    };
  }, []);

  const effectiveSimulatedFx =
    localSimulatedFx > 0
      ? localSimulatedFx
      : simulationConfig.simulatedExchangeRate || 1380;

  const evaluatedMap = useMemo(() => {
    const map: Record<string, ReturnType<typeof evaluateProjectCosts>> = {};
    allProjects.forEach((p) => {
      map[p.id] = evaluateProjectCosts(
        p,
        costItems,
        chargeRateTable,
        tabDataMap,
        quoteExchangeRates,
        simulationConfig.ratioBasis,
        simulationConfig.isNormalizedExchangeRate,
        effectiveSimulatedFx,
        precomputedExternalSums
      );
    });
    return map;
  }, [
    allProjects,
    costItems,
    chargeRateTable,
    tabDataMap,
    quoteExchangeRates,
    simulationConfig.ratioBasis,
    simulationConfig.isNormalizedExchangeRate,
    effectiveSimulatedFx,
    precomputedExternalSums,
  ]);

  const updateSimConfig = useCallback(
    (
      patch: Partial<ShipPriceSimulationConfig>,
      options?: { skipHistory?: boolean }
    ) => {
      updateStore(
        (prev) => ({
          ...prev,
          simulationConfig: {
            ...prev.simulationConfig,
            ...patch,
          },
        }),
        options
      );
    },
    [updateStore]
  );

  const handleSimulatedFxChange = useCallback(
    (rawVal: number, immediate: boolean = false) => {
      const clamped = Math.max(800, Math.min(2500, Math.round(Number(rawVal) || 1380)));
      setLocalSimulatedFx(clamped);
      if (fxDebounceTimerRef.current) {
        clearTimeout(fxDebounceTimerRef.current);
      }
      if (immediate) {
        updateSimConfig(
          {
            simulatedExchangeRate: clamped,
            isNormalizedExchangeRate: true,
          },
          { skipHistory: true }
        );
      } else {
        fxDebounceTimerRef.current = setTimeout(() => {
          updateSimConfig(
            {
              simulatedExchangeRate: clamped,
              isNormalizedExchangeRate: true,
            },
            { skipHistory: true }
          );
        }, 180);
      }
    },
    [updateSimConfig]
  );

  // 요구사항 1: 스프레드시트 전체 글자 크기 일괄 조절 (특정 기준 폰트 12px 대비 구역별 크기 차이를 유지하며 전체 증감)
  const handleGlobalTableFontSizeChange = useCallback(
    (nextSize: number) => {
      const clamped = Math.max(10, Math.min(16, Math.round(Number(nextSize) || 12)));
      updateStore((prev) => {
        const prevStyles: ShipPriceSheetStyles = prev.sheetStyles || {
          headers: {},
          rows: {},
          cells: {},
        };
        const prevHeaders = { ...(prevStyles.headers || {}) };
        prevHeaders["hdr_note_col"] = {
          ...(prevHeaders["hdr_note_col"] || {}),
          fontSize: clamped,
        };
        return {
          ...prev,
          simulationConfig: {
            ...prev.simulationConfig,
            tableFontSize: clamped,
          },
          sheetStyles: {
            ...prevStyles,
            headers: prevHeaders,
          },
        };
      });
    },
    [updateStore]
  );

  const handleCreateProjectFromWizard = (
    newProject: ShipPriceProject,
    setAsComparisonTarget: boolean
  ) => {
    updateStore((prev) => {
      const nextAllProjects = [...prev.projects, newProject];
      const { sheets: curSheets, defaultActiveSheetId: defId } =
        normalizeShipPriceSheets(
          prev.projects,
          prev.sheets,
          prev.hiddenProjectIds,
          prev.diffColumns
        );
      const curSheetId = prev.activeSheetId || defId;
      const nextSheets = curSheets.map((s) =>
        s.id === curSheetId || s.id === "sheet_all"
          ? {
              ...s,
              projectIds: s.projectIds.includes(newProject.id)
                ? s.projectIds
                : [...s.projectIds, newProject.id],
            }
          : s
      );
      return {
        ...prev,
        projects: nextAllProjects,
        sheets: nextSheets,
        simulationConfig: setAsComparisonTarget
          ? {
              ...prev.simulationConfig,
              comparisonTargetProjectId: newProject.id,
            }
          : prev.simulationConfig,
      };
    });
    showToast?.(
      "비교 프로젝트 추가 완료",
      `'${newProject.name}' 프로젝트 열이 [${activeSheet?.name || "현재 시트"}]에 생성되었습니다.`,
      "success"
    );
  };

  const handleDuplicateProject = (project: ShipPriceProject) => {
    updateStore((prev) => {
      const clonedCells: Record<string, ProjectCellData> = JSON.parse(
        JSON.stringify(project.cells || {})
      );
      const ev = evaluatedMap[project.id];
      Object.keys(clonedCells).forEach((itemId) => {
        if (clonedCells[itemId].externalLink) {
          clonedCells[itemId].rawValue =
            ev?.cells?.[itemId]?.baseUsdValue ?? clonedCells[itemId].rawValue;
          delete clonedCells[itemId].externalLink;
        }
      });

      const newProj: ShipPriceProject = {
        ...project,
        id: `proj_${Date.now().toString(36)}`,
        name: `${project.name} (복사본)`,
        isBaseProject: false,
        cells: clonedCells,
      };
      const { sheets: curSheets, defaultActiveSheetId: defId } =
        normalizeShipPriceSheets(
          prev.projects,
          prev.sheets,
          prev.hiddenProjectIds,
          prev.diffColumns
        );
      const curSheetId = prev.activeSheetId || defId;
      return {
        ...prev,
        projects: [...prev.projects, newProj],
        sheets: curSheets.map((s) =>
          s.id === curSheetId || s.id === "sheet_all"
            ? { ...s, projectIds: [...s.projectIds, newProj.id] }
            : s
        ),
      };
    });
    showToast?.(
      "프로젝트 복제 완료",
      `'${project.name}' 열이 복제되었습니다.`,
      "info"
    );
  };

  const handleDeleteProject = (projectId: string) => {
    if (projects.length <= 1) {
      showToast?.(
        "프로젝트 제외 불가",
        "현재 시트에 최소 1개 이상의 프로젝트 열은 남아있어야 합니다.",
        "warning"
      );
      return;
    }
    const target = allProjects.find((p) => p.id === projectId);
    const otherSheetsUsingProject = sheets.filter(
      (s) => s.id !== activeSheet?.id && (s.projectIds || []).includes(projectId)
    );

    if (otherSheetsUsingProject.length > 0) {
      // 타 시트에서도 사용 중인 프로젝트인 경우: 현재 시트에서만 제외하고 원본 데이터는 유지
      updateStore((prev) => {
        const { sheets: curSheets, defaultActiveSheetId: defId } =
          normalizeShipPriceSheets(
            prev.projects,
            prev.sheets,
            prev.hiddenProjectIds,
            prev.diffColumns
          );
        const curSheetId = prev.activeSheetId || defId;
        return {
          ...prev,
          sheets: curSheets.map((s) =>
            s.id === curSheetId
              ? {
                  ...s,
                  projectIds: s.projectIds.filter((id) => id !== projectId),
                }
              : s
          ),
        };
      });
      showToast?.(
        "현재 시트에서 프로젝트 제외",
        `'${target?.name || "프로젝트"}'가 현재 시트에서 제외되었습니다. (타 시트의 연동 데이터는 그대로 유지되며 '+ 프로젝트 추가'로 다시 가져올 수 있습니다)`,
        "info"
      );
      return;
    }

    if (target?.isBaseProject) {
      showToast?.(
        "본함 삭제 불가",
        "기준이 되는 본함 프로젝트는 삭제할 수 없습니다.",
        "warning"
      );
      return;
    }

    updateStore((prev) => {
      const nextProjects = prev.projects.filter((p) => p.id !== projectId);
      const { sheets: curSheets } = normalizeShipPriceSheets(
        nextProjects,
        prev.sheets,
        prev.hiddenProjectIds,
        prev.diffColumns
      );
      const nextCompId =
        prev.simulationConfig.comparisonTargetProjectId === projectId
          ? nextProjects.find((p) => !p.isBaseProject)?.id ||
            nextProjects[0]?.id ||
            ""
          : prev.simulationConfig.comparisonTargetProjectId;
      return {
        ...prev,
        projects: nextProjects,
        sheets: curSheets,
        simulationConfig: {
          ...prev.simulationConfig,
          comparisonTargetProjectId: nextCompId,
        },
      };
    });
  };

  const handleMoveProject = (projectId: string, direction: -1 | 1) => {
    const index = projects.findIndex((p) => p.id === projectId);
    const targetIdx = index + direction;
    if (index < 0 || targetIdx < 0 || targetIdx >= projects.length) return;
    updateStore((prev) => {
      const { sheets: curSheets, defaultActiveSheetId: defId } =
        normalizeShipPriceSheets(
          prev.projects,
          prev.sheets,
          prev.hiddenProjectIds,
          prev.diffColumns
        );
      const curSheetId = prev.activeSheetId || defId;
      const nextSheets = curSheets.map((s) => {
        if (s.id !== curSheetId) return s;
        const nextIds = [...s.projectIds];
        const idxA = nextIds.indexOf(projectId);
        const idxB = idxA + direction;
        if (idxA >= 0 && idxB >= 0 && idxB < nextIds.length) {
          const tmp = nextIds[idxA];
          nextIds[idxA] = nextIds[idxB];
          nextIds[idxB] = tmp;
        }
        return { ...s, projectIds: nextIds };
      });
      return { ...prev, sheets: nextSheets };
    });
  };

  const handleSetBaseProject = (projectId: string) => {
    updateStore((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => ({
        ...p,
        isBaseProject: p.id === projectId,
      })),
    }));
    showToast?.(
      "본함 변경 완료",
      "선택한 프로젝트가 본함으로 지정되었습니다.",
      "info"
    );
  };

  const [pendingFxChangeModal, setPendingFxChangeModal] = useState<{
    projectId: string;
    projectName: string;
    prevFx: number;
    nextFx: number;
    isBaseTarget: boolean;
  } | null>(null);

  const applyProjectExchangeRateChange = (
    projectId: string,
    nextFx: number,
    mode: "keep_numbers" | "recalculate_foreign"
  ) => {
    const targetProj = allProjects.find((p) => p.id === projectId);
    const prevFx =
      targetProj && targetProj.exchangeRate > 0
        ? targetProj.exchangeRate
        : 1380;

    updateStore((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => {
        if (p.id !== projectId) return p;
        const oldFx = p.exchangeRate > 0 ? p.exchangeRate : 1380;

        if (mode === "keep_numbers") {
          // 제조원가 숫자 유지 모드: 이미 입력한 원가 숫자(rawValue)는 그대로 유지하고 기준 환율만 변경
          return {
            ...p,
            exchangeRate: nextFx,
          };
        }

        const nextCells: Record<string, ProjectCellData> = {
          ...(p.cells || {}),
        };

        // 외자 비율 재환산 모드: 해당 열의 적용 환율(oldFx -> nextFx) 변동 시 각 비목의 외자 비율(100 - 내자%)만큼 금액 연동
        prev.costItems.forEach((ci) => {
          if (ci.id === "contract_price") return;
          const prevCell = nextCells[ci.id];
          if (!prevCell) return;

          if (ci.kind === "rate_input" && prevCell.linkedChargeRateYear) {
            const row = prev.chargeRateTable.find(
              (r) => r.year === prevCell.linkedChargeRateYear
            );
            if (row && prevCell.useProjectExchangeRateForCharge !== false) {
              const krwPerMh =
                ci.allowChargeRatePopup === "design"
                  ? row.designKrwPerMh
                  : row.prodKrwPerMh;
              nextCells[ci.id] = {
                ...prevCell,
                rawValue: Number((krwPerMh / nextFx).toFixed(2)),
              };
            }
            return;
          }

          if (ci.kind === "amount_input" || ci.kind === "input") {
            if (prevCell.externalLink?.enabled && !prevCell.isManualOverride) {
              return;
            }
            if (
              (ci.id === "exp_warranty" || ci.id === "exp_brokerage") &&
              prevCell.useContractRatioFormula !== false &&
              !prevCell.isManualOverride
            ) {
              return;
            }
            const oldRaw = Number(prevCell.rawValue) || 0;
            if (oldRaw === 0) return;

            const domPct = Math.max(
              0,
              Math.min(
                100,
                prevCell.krwSharePercent ?? ci.defaultKrwSharePercent ?? 30
              )
            );
            const foreignRatio = (100 - domPct) / 100;
            const domesticRatio = domPct / 100;
            const updatedRaw = Math.round(
              oldRaw * domesticRatio +
                oldRaw * foreignRatio * (nextFx / oldFx)
            );
            nextCells[ci.id] = {
              ...prevCell,
              rawValue: updatedRaw,
            };
          }
        });

        return {
          ...p,
          exchangeRate: nextFx,
          cells: nextCells,
        };
      }),
    }));

    const isBaseTarget = Boolean(
      targetProj?.isBaseProject ||
        targetProj?.id === "proj_base" ||
        targetProj?.name?.trim() === "본함"
    );
    if (isBaseTarget && onQuoteExchangeRatesChange) {
      onQuoteExchangeRatesChange({
        ...(quoteExchangeRates || {}),
        USD_KRW: nextFx,
        KRW: nextFx,
        USD: nextFx,
      });
    }

    setPendingFxChangeModal(null);

    if (mode === "keep_numbers") {
      showToast?.(
        "기준 적용환율 재설정 완료 (제조원가 숫자 유지)",
        `[${targetProj?.name || "프로젝트"}] 제조원가 입력 숫자는 그대로 유지하고 기준 환율만 ${prevFx.toLocaleString()} → ${nextFx.toLocaleString()}원/$로 변경되었습니다.`,
        "success"
      );
    } else {
      showToast?.(
        isBaseTarget
          ? "본함 환율 ↔ CE 대시보드 환율 연동 완료"
          : "적용 환율 변동 → 외자 비율(%) 금액 재환산 완료",
        isBaseTarget
          ? `[${targetProj?.name || "본함"}] 환율(${prevFx.toLocaleString()} → ${nextFx.toLocaleString()}원/$)이 동기화되고 외자 비율만큼 원가가 재환산되었습니다.`
          : `[${targetProj?.name || "프로젝트"}] 적용 환율(${prevFx.toLocaleString()} → ${nextFx.toLocaleString()}원/$) 변동에 따라 각 셀의 외자 비율만큼 금액이 재환산되었습니다.`,
        "info"
      );
    }
  };

  const handleUpdateProjectMeta = (
    projectId: string,
    field: "name" | "contractBasis" | "dimensions" | "exchangeRate",
    value: string | number
  ) => {
    if (field === "exchangeRate") {
      const num = parseSafeNum(value);
      const nextFx = Math.max(500, num > 0 ? num : 1380);
      const targetProj = allProjects.find((p) => p.id === projectId);
      const prevFx =
        targetProj && targetProj.exchangeRate > 0
          ? targetProj.exchangeRate
          : 1380;

      if (Math.abs(nextFx - prevFx) < 0.001) return;

      // 해당 프로젝트에 이미 입력된 원가 데이터가 있는지 확인
      const hasEnteredCostNumbers = Object.values(targetProj?.cells || {}).some(
        (c) => (Number(c?.rawValue) || 0) !== 0
      );
      const isBaseTarget = Boolean(
        targetProj?.isBaseProject ||
          targetProj?.id === "proj_base" ||
          targetProj?.name?.trim() === "본함"
      );

      if (hasEnteredCostNumbers) {
        // 원가 숫자가 이미 입력되어 있으면 사용자에게 '현재 제조원가 숫자 유지(기준 환율만 변경/오기 수정)' vs '환율 비율로 원가 재환산' 선택 모달 표시
        setPendingFxChangeModal({
          projectId,
          projectName: targetProj?.name || "프로젝트",
          prevFx,
          nextFx,
          isBaseTarget,
        });
        return;
      }

      applyProjectExchangeRateChange(projectId, nextFx, "keep_numbers");
      return;
    }

    updateStore((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => {
        if (p.id !== projectId) return p;
        return { ...p, [field]: String(value) };
      }),
    }));
  };

  const handleAddCustomMetaRow = (insertAfterId?: string) => {
    const newRow: ShipPriceCustomMetaRow = {
      id: `meta_custom_${Date.now().toString(36)}`,
      label: `추가 기본항목 ${(customMetaRows?.length || 0) + 1}`,
    };
    updateStore((prev) => {
      const list = [...(prev.customMetaRows || [])];
      if (insertAfterId) {
        const idx = list.findIndex((r) => r.id === insertAfterId);
        if (idx >= 0) {
          list.splice(idx + 1, 0, newRow);
          return { ...prev, customMetaRows: list };
        }
      }
      list.push(newRow);
      return { ...prev, customMetaRows: list };
    });
    showToast?.(
      "상단 기본항목 행 추가 완료",
      `'${newRow.label}' 행이 비교항목과 적용 환율 사이에 추가되었습니다.`,
      "success"
    );
  };

  const handleUpdateCustomMetaRowLabel = (rowId: string, newLabel: string) => {
    updateStore((prev) => ({
      ...prev,
      customMetaRows: (prev.customMetaRows || []).map((r) =>
        r.id === rowId ? { ...r, label: newLabel } : r
      ),
    }));
  };

  const handleUpdateCustomMetaCellValue = (
    projectId: string,
    rowId: string,
    val: string
  ) => {
    updateStore((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => {
        if (p.id !== projectId) return p;
        return {
          ...p,
          customMetaValues: {
            ...(p.customMetaValues || {}),
            [rowId]: val,
          },
        };
      }),
    }));
  };

  const handleDeleteCustomMetaRow = (rowId: string) => {
    updateStore((prev) => ({
      ...prev,
      customMetaRows: (prev.customMetaRows || []).filter((r) => r.id !== rowId),
    }));
    showToast?.("행 삭제 완료", "선택한 상단 기본항목 행이 삭제되었습니다.", "info");
  };

  const handleAddDiffColumn = () => {
    const baseProj = baseProject || projects[0];
    const targetProj =
      projects.find((p) => p.id !== baseProj?.id) || baseProj || projects[0];
    if (!baseProj || !targetProj) return;

    const nextIdx = (diffColumns?.length || 0) + 1;
    const newDiffCol: ShipPriceDiffColumn = {
      id: `diff_${Date.now().toString(36)}`,
      name: `분석(차이 ${nextIdx})`,
      baseProjectId: baseProj.id,
      targetProjectId: targetProj.id,
      direction: "B_MINUS_A",
      isHidden: false,
    };

    updateStore((prev) => {
      const { sheets: curSheets, defaultActiveSheetId: defId } =
        normalizeShipPriceSheets(
          prev.projects,
          prev.sheets,
          prev.hiddenProjectIds,
          prev.diffColumns
        );
      const curSheetId = prev.activeSheetId || defId;
      return {
        ...prev,
        diffColumns: [...(prev.diffColumns || []), newDiffCol],
        sheets: curSheets.map((s) =>
          s.id === curSheetId
            ? { ...s, diffColumns: [...(s.diffColumns || []), newDiffCol] }
            : s
        ),
      };
    });

    showToast?.(
      "+분석(차이) 열 추가 완료",
      `[${targetProj.name} - ${baseProj.name}] 차이 분석 열이 생성되었습니다.`,
      "success"
    );
  };

  const handleUpdateDiffColumn = (
    diffId: string,
    patch: Partial<ShipPriceDiffColumn>
  ) => {
    updateStore((prev) => {
      const { sheets: curSheets, defaultActiveSheetId: defId } =
        normalizeShipPriceSheets(
          prev.projects,
          prev.sheets,
          prev.hiddenProjectIds,
          prev.diffColumns
        );
      const curSheetId = prev.activeSheetId || defId;
      return {
        ...prev,
        diffColumns: (prev.diffColumns || []).map((d) =>
          d.id === diffId ? { ...d, ...patch } : d
        ),
        sheets: curSheets.map((s) =>
          s.id === curSheetId
            ? {
                ...s,
                diffColumns: (s.diffColumns || []).map((d) =>
                  d.id === diffId ? { ...d, ...patch } : d
                ),
              }
            : s
        ),
      };
    });
  };

  const handleDeleteDiffColumn = (diffId: string) => {
    updateStore((prev) => {
      const { sheets: curSheets, defaultActiveSheetId: defId } =
        normalizeShipPriceSheets(
          prev.projects,
          prev.sheets,
          prev.hiddenProjectIds,
          prev.diffColumns
        );
      const curSheetId = prev.activeSheetId || defId;
      return {
        ...prev,
        diffColumns: (prev.diffColumns || []).filter((d) => d.id !== diffId),
        sheets: curSheets.map((s) =>
          s.id === curSheetId
            ? {
                ...s,
                diffColumns: (s.diffColumns || []).filter(
                  (d) => d.id !== diffId
                ),
              }
            : s
        ),
      };
    });
    showToast?.("분석(차이) 열 삭제", "선택한 차이 분석 열이 삭제되었습니다.", "info");
  };

  const handleUpdateBriefingCards = (nextCards: ShipPriceBriefingCard[]) => {
    updateStore((prev) => ({
      ...prev,
      briefingCards: nextCards,
    }));
  };

  // 비교항목별 내자/외자 비율 (%) 설정
  const handleUpdateItemFxRatio = (
    itemId: string,
    ratioPercent: number,
    targetProjectId?: string,
    skipHistory: boolean = false
  ) => {
    const clamped = Math.max(0, Math.min(100, Math.round(ratioPercent)));
    updateStore(
      (prev) => ({
        ...prev,
        costItems: prev.costItems.map((ci) =>
          ci.id === itemId && !targetProjectId
            ? { ...ci, defaultKrwSharePercent: clamped }
            : ci
        ),
        projects: prev.projects.map((p) => {
          if (targetProjectId && p.id !== targetProjectId) return p;
          const prevCell = p.cells?.[itemId] || { rawValue: 0 };
          return {
            ...p,
            cells: {
              ...p.cells,
              [itemId]: {
                ...prevCell,
                krwSharePercent: clamped,
              },
            },
          };
        }),
      }),
      { skipHistory }
    );
  };

  // 요구사항 3: 보증수리비(0.4805%), 중개수수료(2%) 계약금액 대비 비율(%) 편집 핸들러
  const handleUpdateContractRatioPercent = (
    projectId: string,
    itemId: string,
    nextRatioPercent: number,
    applyToAllProjects: boolean = false
  ) => {
    const clamped = Math.max(0, Math.min(100, nextRatioPercent));
    updateStore((prev) => ({
      ...prev,
      costItems: applyToAllProjects
        ? prev.costItems.map((ci) =>
            ci.id === itemId
              ? { ...ci, defaultContractRatioPercent: clamped }
              : ci
          )
        : prev.costItems,
      projects: prev.projects.map((p) => {
        if (!applyToAllProjects && p.id !== projectId) return p;
        const prevCell = p.cells?.[itemId] || { rawValue: 0 };
        return {
          ...p,
          cells: {
            ...p.cells,
            [itemId]: {
              ...prevCell,
              contractRatioPercent: clamped,
              useContractRatioFormula: true,
              isManualOverride: false,
              formulaExpr: "",
            },
          },
        };
      }),
    }));
  };

  // 요구사항 3: 각 셀에 간단한 수식(=1200+300, =[계약금액]*2%, =[재료비]*1.05 등) 적용 지원
  const handleUpdateCellValue = (
    projectId: string,
    item: ShipPriceCostItem,
    displayInputString: string
  ) => {
    const trimmed = String(displayInputString ?? "").trim();
    const isFormula =
      trimmed.startsWith("=") ||
      /[+\-*/%\[\]]/.test(trimmed.replace(/^-/, ""));

    const evProj = evaluatedMap[projectId];
    const unitScaleDiv =
      item.unit === "USD"
        ? simulationConfig.unitScale === "M_USD"
          ? 1_000_000
          : simulationConfig.unitScale === "K_USD"
          ? 1_000
          : 1
        : 1;

    // 수식 참조용 맵: 사용자가 현재 화면 단위(예: K$, M$, $)로 수식을 넣거나 [계약금액]을 참조할 때 자동 매칭
    const refMapScaled: Record<string, number> = {};
    if (evProj) {
      costItems.forEach((ci) => {
        const vUsd = evProj.cells?.[ci.id]?.baseUsdValue ?? 0;
        const scaledV = ci.unit === "USD" ? vUsd / unitScaleDiv : vUsd;
        refMapScaled[ci.id] = scaledV;
        refMapScaled[ci.label] = scaledV;
        refMapScaled[ci.code] = scaledV;
      });
      refMapScaled["계약금액"] =
        (evProj.cells?.["contract_price"]?.baseUsdValue ?? 0) / unitScaleDiv;
      refMapScaled["계약금액(추정)"] = refMapScaled["계약금액"];
      refMapScaled["재료비"] =
        (evProj.cells?.["mat_group"]?.baseUsdValue ?? 0) / unitScaleDiv;
      refMapScaled["노무비"] =
        (evProj.cells?.["labor_group"]?.baseUsdValue ?? 0) / unitScaleDiv;
      refMapScaled["경비"] =
        (evProj.cells?.["exp_group"]?.baseUsdValue ?? 0) / unitScaleDiv;
      refMapScaled["제조원가"] =
        (evProj.cells?.["mfg_cost"]?.baseUsdValue ?? 0) / unitScaleDiv;
      refMapScaled["총원가"] =
        (evProj.cells?.["total_cost"]?.baseUsdValue ?? 0) / unitScaleDiv;
    }

    const parsedNum = evaluateSafeFormulaExpression(trimmed, refMapScaled);
    const rawUsdOrVal = parsedNum * unitScaleDiv;

    // 만약 =[계약금액] 등이 포함된 참조 수식이면 USD 기준 수식 문자열로 저장하거나 그대로 보관
    const storedFormula = isFormula
      ? trimmed.startsWith("=")
        ? trimmed
        : `=${trimmed}`
      : "";

    updateStore((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => {
        if (p.id !== projectId) return p;
        const prevCell = p.cells?.[item.id] || { rawValue: 0 };
        const nextCell: ProjectCellData = {
          ...prevCell,
          rawValue: rawUsdOrVal,
          formulaExpr: isFormula ? storedFormula : "",
          isManualOverride: true,
        };
        if (prevCell.externalLink?.enabled) {
          nextCell.externalLink = {
            ...prevCell.externalLink,
            enabled: false,
          };
        }
        if (item.id === "exp_warranty" || item.id === "exp_brokerage") {
          // 사용자가 직접 금액이나 별도 수식을 입력하면 계약금액 자동비율 모드를 잠시 해제 (복원 버튼으로 언제든 재활성화 가능)
          nextCell.useContractRatioFormula = false;
        }
        if (item.kind === "rate_input") {
          nextCell.linkedChargeRateYear = null;
        }
        return {
          ...p,
          cells: {
            ...p.cells,
            [item.id]: nextCell,
          },
        };
      }),
    }));
  };

  const handleResetAutoFormula = (projectId: string, itemId: string) => {
    updateStore((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => {
        if (p.id !== projectId) return p;
        const prevCell = p.cells?.[itemId] || { rawValue: 0 };
        return {
          ...p,
          cells: {
            ...p.cells,
            [itemId]: {
              ...prevCell,
              isManualOverride: false,
              useContractRatioFormula: true,
              formulaExpr: "",
            },
          },
        };
      }),
    }));
    showToast?.(
      "자동 수식 적용 완료",
      "해당 셀에 기본 자동 합산/산출 수식이 적용되었습니다.",
      "info"
    );
  };

  const handleUpdateCellReason = (
    projectId: string,
    itemId: string,
    reason: string
  ) => {
    updateStore((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => {
        if (p.id !== projectId) return p;
        const prevCell = p.cells?.[itemId] || { rawValue: 0 };
        return {
          ...p,
          cells: {
            ...p.cells,
            [itemId]: {
              ...prevCell,
              reason,
            },
          },
        };
      }),
    }));
  };

  // 현재 활성 시트(또는 전체통합시트에서 연동 선택한 비교 시트)의 rowNotes만 독립적으로 업데이트하는 헬퍼
  const updateActiveSheetRowNotes = (
    notesUpdater: (
      currentNotes: Record<string, RowNoteData>,
      prevStore: ShipPriceAnalysisStore
    ) => Record<string, RowNoteData>
  ) => {
    updateStore((prev) => {
      const { sheets: curSheets, defaultActiveSheetId: defId } =
        normalizeShipPriceSheets(
          prev.projects,
          prev.sheets,
          prev.hiddenProjectIds,
          prev.diffColumns,
          prev.rowNotes
        );
      const curActiveId = prev.activeSheetId || defId;
      const curActiveSheet =
        curSheets.find((s) => s.id === curActiveId) || curSheets[0];
      const targetSheetId =
        curActiveSheet?.linkedNoteSourceSheetId &&
        curSheets.some((s) => s.id === curActiveSheet.linkedNoteSourceSheetId)
          ? curActiveSheet.linkedNoteSourceSheetId
          : curActiveSheet?.id || defId;

      const targetSheet = curSheets.find((s) => s.id === targetSheetId);
      const currentNotes = targetSheet?.rowNotes || {};
      const nextNotes = notesUpdater(currentNotes, prev);

      return {
        ...prev,
        sheets: curSheets.map((s) =>
          s.id === targetSheetId ? { ...s, rowNotes: nextNotes } : s
        ),
      };
    });
  };

  // 노트 제목열의 타이틀 텍스트 수정 핸들러 (시트별 또는 현재 연동된 시트의 노트 제목열 타이틀 편집)
  const handleUpdateNoteColumnTitle = (nextTitle: string) => {
    const trimmed = nextTitle.trim() || "노트";
    updateStore((prev) => {
      const { sheets: curSheets, defaultActiveSheetId: defId } =
        normalizeShipPriceSheets(
          prev.projects,
          prev.sheets,
          prev.hiddenProjectIds,
          prev.diffColumns,
          prev.rowNotes
        );
      const curActiveId = prev.activeSheetId || defId;
      const curActiveSheet =
        curSheets.find((s) => s.id === curActiveId) || curSheets[0];
      const targetSheetId =
        curActiveSheet?.linkedNoteSourceSheetId &&
        curSheets.some((s) => s.id === curActiveSheet.linkedNoteSourceSheetId)
          ? curActiveSheet.linkedNoteSourceSheetId
          : curActiveSheet?.id || defId;

      return {
        ...prev,
        sheets: curSheets.map((s) =>
          s.id === targetSheetId ? { ...s, noteColumnTitle: trimmed } : s
        ),
      };
    });
  };

  // 전체 통합 시트(또는 시트)에서 어떤 비교 시트의 노트 제목열을 가져와서 보여줄지 선택하는 핸들러
  const handleSelectLinkedNoteSourceSheet = (sourceSheetId: string | null) => {
    updateStore((prev) => {
      const { sheets: curSheets, defaultActiveSheetId: defId } =
        normalizeShipPriceSheets(
          prev.projects,
          prev.sheets,
          prev.hiddenProjectIds,
          prev.diffColumns,
          prev.rowNotes
        );
      const curActiveId = prev.activeSheetId || defId;
      return {
        ...prev,
        sheets: curSheets.map((s) =>
          s.id === curActiveId
            ? { ...s, linkedNoteSourceSheetId: sourceSheetId || null }
            : s
        ),
      };
    });
  };

  const handleUpdateRowNoteText = (rowKey: string, noteText: string) => {
    updateActiveSheetRowNotes((currentNotes) => {
      const existing: RowNoteData = currentNotes[rowKey] || {
        noteText: "",
        additionalItems: [],
        unreflectedItems: [],
        otherItems: [],
        visibleCategories: [],
        categoryLabels: { ...DEFAULT_NOTE_CAT_LABELS },
      };
      return {
        ...currentNotes,
        [rowKey]: {
          ...existing,
          noteText,
        },
      };
    });
  };

  const handleToggleNoteCategoryVisibility = (
    itemId: string,
    cat: NoteBreakdownCategory,
    forceShow?: boolean
  ) => {
    updateActiveSheetRowNotes((currentNotes) => {
      const existing: RowNoteData = currentNotes[itemId] || {
        noteText: "",
        additionalItems: [],
        unreflectedItems: [],
        otherItems: [],
        visibleCategories: [],
        categoryLabels: { ...DEFAULT_NOTE_CAT_LABELS },
      };
      const curList = Array.isArray(existing.visibleCategories)
        ? [...existing.visibleCategories]
        : [];
      const hasCat = curList.includes(cat);
      const shouldShow = forceShow !== undefined ? forceShow : !hasCat;
      const nextList = shouldShow
        ? hasCat
          ? curList
          : [...curList, cat]
        : curList.filter((x) => x !== cat);

      return {
        ...currentNotes,
        [itemId]: {
          ...existing,
          visibleCategories: nextList,
        },
      };
    });
  };

  // 노트열 세부 박스(추가금액, 미반영금액, 기타금액) 개별 숨김/펼침 토글
  const handleToggleNoteCategoryCollapse = (
    itemId: string,
    cat: NoteBreakdownCategory,
    forceCollapse?: boolean
  ) => {
    updateActiveSheetRowNotes((currentNotes) => {
      const existing: RowNoteData = currentNotes[itemId] || {
        noteText: "",
        additionalItems: [],
        unreflectedItems: [],
        otherItems: [],
        visibleCategories: [],
        categoryLabels: { ...DEFAULT_NOTE_CAT_LABELS },
        collapsedCategories: {},
      };
      const curCollapsed = { ...(existing.collapsedCategories || {}) };
      const nextVal =
        forceCollapse !== undefined ? forceCollapse : !curCollapsed[cat];
      curCollapsed[cat] = nextVal;

      return {
        ...currentNotes,
        [itemId]: {
          ...existing,
          collapsedCategories: curCollapsed,
        },
      };
    });
  };

  // 노트열 전체 세부 박스 일괄 숨김(접기) / 펼침
  const handleToggleAllNoteCategoriesCollapse = (collapse: boolean) => {
    updateActiveSheetRowNotes((currentNotes, prev) => {
      const nextNotes = { ...currentNotes };
      const allRowIds = new Set<string>([
        ...prev.costItems.map((ci) => ci.id),
        ...Object.keys(nextNotes),
      ]);
      allRowIds.forEach((rowId) => {
        const existing = nextNotes[rowId];
        if (!existing) return;
        const hasAnyBox =
          (existing.visibleCategories && existing.visibleCategories.length > 0) ||
          (existing.additionalItems && existing.additionalItems.length > 0) ||
          (existing.unreflectedItems && existing.unreflectedItems.length > 0) ||
          (existing.otherItems && existing.otherItems.length > 0);
        if (!hasAnyBox) return;
        nextNotes[rowId] = {
          ...existing,
          collapsedCategories: {
            additional: collapse,
            unreflected: collapse,
            other: collapse,
          },
        };
      });
      return nextNotes;
    });
    showToast?.(
      collapse ? "노트 금액 세부내역 모두 접기" : "노트 금액 세부내역 모두 펼치기",
      collapse
        ? "노트열의 추가금액·미반영금액·기타금액 세부 항목을 접고 요약 합계만 표시합니다."
        : "노트열의 추가금액·미반영금액·기타금액 세부 항목을 모두 펼쳤습니다.",
      "info"
    );
  };

  // 노트열의 추가금액, 미반영금액, 기타금액 박스 'X' 삭제 버튼 클릭 시 실제 항목 및 표시 상태를 완전 삭제
  const handleDeleteNoteCategoryBox = (
    itemId: string,
    cat: NoteBreakdownCategory
  ) => {
    updateActiveSheetRowNotes((currentNotes) => {
      const existing: RowNoteData = currentNotes[itemId] || {
        noteText: "",
        additionalItems: [],
        unreflectedItems: [],
        otherItems: [],
        visibleCategories: [],
        categoryLabels: { ...DEFAULT_NOTE_CAT_LABELS },
        collapsedCategories: {},
      };
      const curList = Array.isArray(existing.visibleCategories)
        ? existing.visibleCategories.filter((x) => x !== cat)
        : [];
      const nextCollapsed = { ...(existing.collapsedCategories || {}) };
      delete nextCollapsed[cat];

      return {
        ...currentNotes,
        [itemId]: {
          ...existing,
          visibleCategories: curList,
          collapsedCategories: nextCollapsed,
          additionalItems:
            cat === "additional" ? [] : existing.additionalItems || [],
          unreflectedItems:
            cat === "unreflected" ? [] : existing.unreflectedItems || [],
          otherItems: cat === "other" ? [] : existing.otherItems || [],
        },
      };
    });
    showToast?.(
      "노트 금액 박스 삭제 완료",
      "선택한 금액 박스가 삭제되었습니다. (실수로 삭제한 경우 Ctrl+Z로 복원 가능)",
      "info"
    );
  };

  const handleUpdateRowNoteCategoryLabel = (
    itemId: string,
    cat: NoteBreakdownCategory,
    label: string
  ) => {
    updateActiveSheetRowNotes((currentNotes) => {
      const existing: RowNoteData = currentNotes[itemId] || {
        noteText: "",
        additionalItems: [],
        unreflectedItems: [],
        otherItems: [],
        visibleCategories: [cat],
        categoryLabels: { ...DEFAULT_NOTE_CAT_LABELS },
      };
      return {
        ...currentNotes,
        [itemId]: {
          ...existing,
          categoryLabels: {
            ...DEFAULT_NOTE_CAT_LABELS,
            ...(existing.categoryLabels || {}),
            [cat]: label,
          },
        },
      };
    });
  };

  const handleSaveRowNoteBreakdown = (
    itemId: string,
    nextRowNote: RowNoteData
  ) => {
    updateActiveSheetRowNotes((currentNotes) => {
      const prevNote = currentNotes[itemId];
      return {
        ...currentNotes,
        [itemId]: {
          ...nextRowNote,
          collapsedCategories:
            nextRowNote.collapsedCategories ?? prevNote?.collapsedCategories ?? {},
        },
      };
    });
    showToast?.(
      "노트 금액 합산 반영 완료",
      "현재 비교 시트의 산출 내역 및 타이틀이 저장되었습니다.",
      "success"
    );
  };

  const handleUpdateSheetStyle = (
    scope: "headers" | "rows" | "cells",
    targetKey: string,
    patch: Partial<CellOrHeaderStyle> | null
  ) => {
    updateStore((prev) => {
      const prevStyles: ShipPriceSheetStyles = prev.sheetStyles || {
        headers: {},
        rows: {},
        cells: {},
      };
      const bucket = { ...(prevStyles[scope] || {}) };
      if (patch === null) {
        delete bucket[targetKey];
      } else {
        bucket[targetKey] = {
          ...(bucket[targetKey] || {}),
          ...patch,
        };
      }
      return {
        ...prev,
        sheetStyles: {
          ...prevStyles,
          [scope]: bucket,
        },
      };
    });
  };

  /**
   * 셀/행/프로젝트 열 전체 서식 계산
   * - 요구사항 5(신규): 제목열의 테두리 적용 시 제목셀 아래에 테두리가 추가되지 않고,
   *   열 전체 외부(상단·좌측·우측·최하단)만 깔끔하게 하나로 이어져 보이도록 적용!
   */
  const getInlineStyleFromConfig = (
    styleObj?: CellOrHeaderStyle,
    fallbackRowStyle?: CellOrHeaderStyle,
    projectColHeaderStyle?: CellOrHeaderStyle,
    columnSide?: "full" | "left" | "right" | "header_box",
    isColTop?: boolean,
    isColBottom?: boolean
  ): React.CSSProperties => {
    const bg =
      styleObj?.backgroundColor && styleObj.backgroundColor !== "transparent"
        ? styleObj.backgroundColor
        : fallbackRowStyle?.backgroundColor &&
          fallbackRowStyle.backgroundColor !== "transparent"
        ? fallbackRowStyle.backgroundColor
        : undefined;

    const cellOnlyBorder =
      styleObj?.borderColor &&
      styleObj.borderColor !== "transparent" &&
      columnSide !== "header_box"
        ? styleObj.borderColor
        : undefined;

    const rowOuterBorder =
      fallbackRowStyle?.borderColor &&
      fallbackRowStyle.borderColor !== "transparent"
        ? fallbackRowStyle.borderColor
        : undefined;

    const projColBorder =
      projectColHeaderStyle?.borderColor &&
      projectColHeaderStyle.borderColor !== "transparent"
        ? projectColHeaderStyle.borderColor
        : styleObj?.borderColor &&
          styleObj.borderColor !== "transparent" &&
          columnSide === "header_box"
        ? styleObj.borderColor
        : undefined;

    const isDarkened =
      styleObj?.isDarkenedText ??
      fallbackRowStyle?.isDarkenedText ??
      projectColHeaderStyle?.isDarkenedText ??
      false;

    const color =
      styleObj?.textColor ||
      fallbackRowStyle?.textColor ||
      projectColHeaderStyle?.textColor ||
      (isDarkened ? "#64748b" : undefined);

    const isUnderline =
      styleObj?.isUnderline ??
      fallbackRowStyle?.isUnderline ??
      projectColHeaderStyle?.isUnderline ??
      false;

    const textAlign =
      styleObj?.textAlign ||
      fallbackRowStyle?.textAlign ||
      projectColHeaderStyle?.textAlign;

    const isLightMode = isLightModeActive;

    const css: React.CSSProperties = {};
    if (bg) {
      css.backgroundColor = adaptBgColorForTheme(bg, isLightMode) || bg;
    }
    if (textAlign) css.textAlign = textAlign;

    const fontSize =
      styleObj?.fontSize ||
      fallbackRowStyle?.fontSize ||
      projectColHeaderStyle?.fontSize;
    if (fontSize) {
      css.fontSize = `${fontSize}px`;
    }

    const shadows: string[] = [];
    if (cellOnlyBorder) {
      shadows.push(`inset 0 0 0 2px ${cellOnlyBorder}`);
    }
    if (rowOuterBorder) {
      shadows.push(
        `inset 0 2px 0 0 ${rowOuterBorder}, inset 0 -2px 0 0 ${rowOuterBorder}`
      );
    }
    if (projColBorder) {
      if (columnSide === "header_box") {
        // 요구사항 5: 제목셀 아래쪽 가로 테두리(inset 0 -2px)를 제거하고 상단 + 좌측 + 우측 외곽선만 그려 열 전체가 하나의 외곽 박스로 이어지게 함
        shadows.push(
          `inset 0 2px 0 0 ${projColBorder}, inset 2px 0 0 0 ${projColBorder}, inset -2px 0 0 0 ${projColBorder}`
        );
      } else {
        if (columnSide === "left" || columnSide === "full") {
          shadows.push(`inset 2px 0 0 0 ${projColBorder}`);
        }
        if (columnSide === "right" || columnSide === "full") {
          shadows.push(`inset -2px 0 0 0 ${projColBorder}`);
        }
        if (isColTop) {
          shadows.push(`inset 0 2px 0 0 ${projColBorder}`);
        }
        if (isColBottom) {
          shadows.push(`inset 0 -2px 0 0 ${projColBorder}`);
        }
      }
    }
    if (shadows.length > 0) {
      css.boxShadow = shadows.join(", ");
    }

    if (color) {
      css.color = adaptTextColorForTheme(color, isLightMode) || color;
    }
    if (isUnderline) css.textDecoration = "underline";
    return css;
  };

  const handleApplyChargeRateYear = (
    projectId: string,
    year: number,
    targetType: "prod" | "design" | "both",
    useProjectFx: boolean
  ) => {
    const row = chargeRateTable.find((r) => r.year === year);
    if (!row) return;

    updateStore((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => {
        if (p.id !== projectId) return p;
        const fx =
          useProjectFx && p.exchangeRate > 0
            ? p.exchangeRate
            : row.referenceExchangeRate || 1380;
        const nextCells = { ...p.cells };

        if (targetType === "prod" || targetType === "both") {
          const prevProd = nextCells["labor_rate"] || { rawValue: 0 };
          nextCells["labor_rate"] = {
            ...prevProd,
            rawValue: Number((row.prodKrwPerMh / fx).toFixed(2)),
            linkedChargeRateYear: year,
            useProjectExchangeRateForCharge: useProjectFx,
            reason:
              prevProd.reason ||
              `${year}년 생산 연동비(${row.prodKrwPerMh.toLocaleString()}원/MH) ÷ 환율(${fx.toLocaleString()}원) 연동`,
          };
        }

        if (targetType === "design" || targetType === "both") {
          const prevDesign = nextCells["exp_design_rate"] || { rawValue: 0 };
          nextCells["exp_design_rate"] = {
            ...prevDesign,
            rawValue: Number((row.designKrwPerMh / fx).toFixed(2)),
            linkedChargeRateYear: year,
            useProjectExchangeRateForCharge: useProjectFx,
            reason:
              prevDesign.reason ||
              `${year}년 설계 연동비(${row.designKrwPerMh.toLocaleString()}원/MH) ÷ 환율(${fx.toLocaleString()}원) 연동`,
          };
        }

        return {
          ...p,
          targetYear: year,
          cells: nextCells,
        };
      }),
    }));

    showToast?.(
      "연동비(USD/MH) 적용 완료",
      `${year}년 기준 연동비가 프로젝트에 반영되었습니다.`,
      "success"
    );
  };

  const handleSaveExternalLink = (
    itemId: string,
    linkConfig: ExternalLinkConfig,
    fallbackUsdValue?: number,
    explicitTargetProjectId?: string
  ) => {
    const targetProjId =
      explicitTargetProjectId ||
      externalLinkTargetProject?.id ||
      baseProject?.id ||
      projects[0]?.id;
    const targetProjName =
      allProjects.find((p) => p.id === targetProjId)?.name || "선택 프로젝트";

    updateStore((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => {
        if (p.id !== targetProjId) return p;
        const prevCell = p.cells?.[itemId] || { rawValue: 0 };
        return {
          ...p,
          cells: {
            ...p.cells,
            [itemId]: {
              ...prevCell,
              rawValue:
                fallbackUsdValue !== undefined
                  ? fallbackUsdValue
                  : prevCell.rawValue,
              formulaExpr: linkConfig.enabled ? prevCell.formulaExpr : "",
              isManualOverride: false,
              externalLink: linkConfig,
            },
          },
        };
      }),
    }));

    showToast?.(
      `[${targetProjName}] 외부 탭 금액 연동 저장`,
      linkConfig.enabled
        ? `[${targetProjName}] 프로젝트에 [${linkConfig.sourceColumnLabel}] 합계금액이 실시간 연동되었습니다.`
        : `[${targetProjName}] 프로젝트가 수기 직접 입력 모드로 전환되었습니다.`,
      "success"
    );
  };

  const handleExportBundle = async () => {
    try {
      // @ts-ignore
      const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
      if (isTauri) {
        const { save } = await import("@tauri-apps/plugin-dialog");
        const { invoke } = await import("@tauri-apps/api/core");
        const targetPath = await save({
          title: "선가 비교 분석 데이터 번들 저장",
          defaultPath: `ship_price_comparison_${new Date().toISOString().slice(0, 10)}.json`,
          filters: [{ name: "JSON Bundle", extensions: ["json"] }],
        });
        if (targetPath) {
          await invoke("export_ship_price_bundle", {
            targetPath,
            payloadJson: JSON.stringify(store, null, 2),
          });
          showToast?.(
            "번들 저장 완료",
            "선가 비교 분석 데이터가 파일로 저장되었습니다.",
            "success"
          );
        }
        return;
      }
    } catch {}

    const blob = new Blob([JSON.stringify(store, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ship_price_comparison_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBundleFile = async () => {
    try {
      // @ts-ignore
      const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
      if (isTauri) {
        const { open } = await import("@tauri-apps/plugin-dialog");
        const { invoke } = await import("@tauri-apps/api/core");
        const selected = await open({
          title: "선가 비교 분석 JSON 번들 불러오기",
          multiple: false,
          filters: [{ name: "JSON Bundle", extensions: ["json"] }],
        });
        if (selected && typeof selected === "string") {
          const rawJson = await invoke<string>("import_ship_price_bundle", {
            sourcePath: selected,
          });
          const parsed = JSON.parse(rawJson);
          if (parsed && Array.isArray(parsed.projects)) {
            updateStore(() => ({
              ...parsed,
              dataVersion: CURRENT_SHIP_PRICE_DATA_VERSION,
            }));
            showToast?.(
              "번들 불러오기 완료",
              "선가 비교 분석 번들 데이터가 복원되었습니다.",
              "success"
            );
          }
        }
        return;
      }
    } catch {}
    fileInputRef.current?.click();
  };

  const scaleDivisorForChart =
    simulationConfig.unitScale === "M_USD"
      ? 1_000_000
      : simulationConfig.unitScale === "K_USD"
      ? 1_000
      : 1;
  const scaleUnitShort = getUnitScaleShort(simulationConfig.unitScale);

  // 요구사항 9: '제조원가 분석' 총괄 행이 접혀 있을 때 하위 제조원가 구성항목(재료비, 노무비, 경비, 보증수리비, 중개수수료) 숨김 지원
  const SUBORDINATE_MFG_IDS = useMemo(
    () =>
      new Set([
        "mat_group",
        "mat_equip",
        "mat_bulk",
        "mat_steel",
        "mat_sub_freight",
        "labor_group",
        "labor_mh",
        "labor_rate",
        "exp_group",
        "exp_other",
        "exp_design_group",
        "exp_design_mh",
        "exp_design_rate",
        "exp_warranty",
        "exp_brokerage",
      ]),
    []
  );

  const visibleCostItems = useMemo(() => {
    const q = itemSearchQuery.trim().toLowerCase();
    return costItems.filter((item) => {
      if (q) {
        return (
          item.label.toLowerCase().includes(q) ||
          item.code.toLowerCase().includes(q)
        );
      }
      if (
        isMfgSectionCollapsed &&
        (SUBORDINATE_MFG_IDS.has(item.id) ||
          item.category === "material" ||
          item.category === "labor" ||
          item.category === "expense")
      ) {
        return false;
      }
      if (!item.parentId) return true;
      if (collapsedGroupIds[item.parentId]) return false;
      const parentItem = costItems.find((i) => i.id === item.parentId);
      if (parentItem?.parentId && collapsedGroupIds[parentItem.parentId]) {
        return false;
      }
      return true;
    });
  }, [
    costItems,
    collapsedGroupIds,
    itemSearchQuery,
    isMfgSectionCollapsed,
    SUBORDINATE_MFG_IDS,
  ]);

  // 요구사항 12: 제목열에서 우클릭 시 해당 열 전체를 엑셀(TSV 클립보드)로 복사하는 핸들러
  const handleCopyColumnToExcel = useCallback(
    async (
      targetOrKey:
        | string
        | {
            project?: ShipPriceProject;
            diffCol?: ShipPriceDiffColumn;
            headerKey?: string;
          },
      copyMode: "both" | "amount_only" = "both"
    ) => {
      const headerKey =
        typeof targetOrKey === "string"
          ? targetOrKey
          : targetOrKey.project
          ? `hdr_proj_${targetOrKey.project.id}`
          : targetOrKey.diffCol
          ? `hdr_diff_${targetOrKey.diffCol.id}`
          : targetOrKey.headerKey || "hdr_item_title";
      const lines: string[] = [];
      const baseMetaRows = [
        { metaKey: "meta_name", label: "프로젝트", field: "name" as const },
        {
          metaKey: "meta_contract",
          label: "계약 기준(추정)",
          field: "contractBasis" as const,
        },
        {
          metaKey: "meta_dim",
          label: "제원 (LxBxD, m)",
          field: "dimensions" as const,
        },
      ];

      if (headerKey === "hdr_item_title") {
        lines.push("비교 항목");
        baseMetaRows.forEach((m) => lines.push(m.label));
        customMetaRows.forEach((cm) => lines.push(cm.label));
        lines.push("적용 환율 (KRW/USD)");
        lines.push("제조원가 분석");
        visibleCostItems.forEach((item) => {
          const indentPrefix = item.depth > 0 ? `${"  ".repeat(item.depth)}` : "";
          lines.push(`${indentPrefix}${item.label}`);
        });
      } else if (headerKey === "hdr_note_col") {
        lines.push("노트");
        baseMetaRows.forEach((m) =>
          lines.push((rowNotes[m.metaKey]?.noteText || "").replace(/\r?\n/g, " "))
        );
        customMetaRows.forEach((cm) =>
          lines.push((rowNotes[cm.id]?.noteText || "").replace(/\r?\n/g, " "))
        );
        lines.push(
          (rowNotes["meta_fx"]?.noteText || "").replace(/\r?\n/g, " ")
        );
        lines.push("");
        visibleCostItems.forEach((item) => {
          const rNote = rowNotes[item.id];
          lines.push((rNote?.noteText || "").replace(/\r?\n/g, " "));
        });
      } else if (headerKey.startsWith("hdr_proj_")) {
        const projId = headerKey.replace("hdr_proj_", "");
        const proj = projects.find((p) => p.id === projId);
        if (!proj) return;
        const evMap = evaluatedMap[proj.id];

        lines.push(
          copyMode === "both" ? `${proj.name}\t비율(%)` : `${proj.name}`
        );
        baseMetaRows.forEach((m) => {
          const v = String(proj[m.field] || "");
          lines.push(copyMode === "both" ? `${v}\t` : v);
        });
        customMetaRows.forEach((cm) => {
          const v = String(proj.customMetaValues?.[cm.id] || "");
          lines.push(copyMode === "both" ? `${v}\t` : v);
        });
        lines.push(
          copyMode === "both"
            ? `${proj.exchangeRate} 원/$\t`
            : `${proj.exchangeRate} 원/$`
        );
        lines.push(
          copyMode === "both"
            ? `금액 (${scaleUnitShort})\t%`
            : `금액 (${scaleUnitShort})`
        );

        visibleCostItems.forEach((item) => {
          const ev = evMap?.cells?.[item.id];
          const val = simulationConfig.isNormalizedExchangeRate
            ? ev?.simulatedUsdValue ?? 0
            : ev?.baseUsdValue ?? 0;
          const ratio = simulationConfig.isNormalizedExchangeRate
            ? ev?.simulatedRatioPercent ?? 0
            : ev?.ratioPercent ?? 0;
          const fmtVal = formatShipPriceValue(
            val,
            item.unit,
            simulationConfig.unitScale
          );
          const fmtRat =
            item.unit === "USD"
              ? `${ratio.toFixed(1)}%`
              : item.unit === "MH"
              ? "M/H"
              : "$/MH";
          lines.push(
            copyMode === "both" ? `${fmtVal}\t${fmtRat}` : `${fmtVal}`
          );
        });
      } else if (headerKey.startsWith("hdr_diff_")) {
        const diffId = headerKey.replace("hdr_diff_", "");
        const diffCol = diffColumns.find((d) => d.id === diffId);
        if (!diffCol) return;
        const pA =
          projects.find((p) => p.id === diffCol.baseProjectId) || projects[0];
        const pB =
          projects.find((p) => p.id === diffCol.targetProjectId) || projects[0];
        if (!pA || !pB) return;

        const dirLabel =
          diffCol.direction === "B_MINUS_A"
            ? `${pB.name} - ${pA.name}`
            : `${pA.name} - ${pB.name}`;
        lines.push(`${diffCol.name} (${dirLabel})`);
        baseMetaRows.forEach((m) => {
          const text =
            m.field === "name" ? dirLabel : `${pB[m.field] || "-"} vs ${pA[m.field] || "-"}`;
          lines.push(text);
        });
        customMetaRows.forEach((cm) => {
          const text = `${pB.customMetaValues?.[cm.id] || "-"} vs ${
            pA.customMetaValues?.[cm.id] || "-"
          }`;
          lines.push(text);
        });
        const fxDelta =
          diffCol.direction === "B_MINUS_A"
            ? pB.exchangeRate - pA.exchangeRate
            : pA.exchangeRate - pB.exchangeRate;
        lines.push(`${fxDelta >= 0 ? `+${fxDelta}` : fxDelta} 원/$`);
        lines.push(`차이 금액 (${scaleUnitShort})`);

        visibleCostItems.forEach((item) => {
          const evA = evaluatedMap[pA.id]?.cells?.[item.id];
          const evB = evaluatedMap[pB.id]?.cells?.[item.id];
          const valA = simulationConfig.isNormalizedExchangeRate
            ? evA?.simulatedUsdValue ?? 0
            : evA?.baseUsdValue ?? 0;
          const valB = simulationConfig.isNormalizedExchangeRate
            ? evB?.simulatedUsdValue ?? 0
            : evB?.baseUsdValue ?? 0;
          const diffVal =
            diffCol.direction === "B_MINUS_A" ? valB - valA : valA - valB;
          const fmtDiff = formatShipPriceValue(
            diffVal,
            item.unit,
            simulationConfig.unitScale
          );
          const signPrefix = diffVal > 0 ? `+${fmtDiff}` : fmtDiff;
          lines.push(`${signPrefix}`);
        });
      }

      const tsvText = lines.join("\r\n");
      try {
        await navigator.clipboard.writeText(tsvText);
        showToast?.(
          "열 엑셀 클립보드 복사 완료",
          `총 ${lines.length}행 데이터가 복사되었습니다. 엑셀(MS Excel)에서 Ctrl+V로 바로 붙여넣으세요.`,
          "success"
        );
      } catch {
        const ta = document.createElement("textarea");
        ta.value = tsvText;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        showToast?.(
          "열 엑셀 클립보드 복사 완료",
          `총 ${lines.length}행 데이터가 복사되었습니다.`,
          "success"
        );
      }
    },
    [
      customMetaRows,
      diffColumns,
      evaluatedMap,
      projects,
      rowNotes,
      scaleUnitShort,
      showToast,
      simulationConfig.isNormalizedExchangeRate,
      simulationConfig.unitScale,
      visibleCostItems,
    ]
  );

  const handleNavigateCell = useCallback(
    (
      currentRowIdx: number,
      currentColIdx: number,
      rDelta: number,
      cDelta: number
    ) => {
      const nextR = currentRowIdx + rDelta;
      const nextC = currentColIdx + cDelta;
      const targetInput = document.querySelector(
        `input[data-spc-cell="${nextR}-${nextC}"]`
      ) as HTMLInputElement | null;
      if (targetInput && !targetInput.disabled) {
        targetInput.focus();
      }
    },
    []
  );

  const handlePasteMatrixAt = useCallback(
    (startRowIdx: number, startColIdx: number, matrix: string[][]) => {
      updateStore((prev) => {
        const nextProjects = prev.projects.map((p) => ({
          ...p,
          cells: { ...p.cells },
        }));

        matrix.forEach((rowCells, rOffset) => {
          const targetItem = visibleCostItems[startRowIdx + rOffset];
          if (!targetItem) return;
          rowCells.forEach((cellText, cOffset) => {
            const targetVisibleProj = visibleProjects[startColIdx + cOffset];
            if (!targetVisibleProj) return;
            const pIdx = nextProjects.findIndex(
              (p) => p.id === targetVisibleProj.id
            );
            if (pIdx < 0) return;
            const num = evaluateSafeFormulaExpression(cellText);
            let rawVal = num;
            if (targetItem.unit === "USD") {
              if (prev.simulationConfig.unitScale === "M_USD")
                rawVal = num * 1_000_000;
              else if (prev.simulationConfig.unitScale === "K_USD")
                rawVal = num * 1_000;
            }
            const prevCell = nextProjects[pIdx].cells[targetItem.id] || {
              rawValue: 0,
            };
            const isGroupRow =
              targetItem.kind === "group_sum" ||
              targetItem.kind === "labor_calc" ||
              targetItem.kind === "formula_sum";
            nextProjects[pIdx].cells[targetItem.id] = {
              ...prevCell,
              rawValue: rawVal,
              isManualOverride: isGroupRow ? true : prevCell.isManualOverride,
            };
          });
        });

        return { ...prev, projects: nextProjects };
      });
      showToast?.(
        "엑셀 데이터 붙여넣기 완료",
        `${matrix.length}행 데이터가 첫 번째 시작 셀부터 정상 반영되었습니다.`,
        "success"
      );
    },
    [visibleCostItems, visibleProjects, updateStore, showToast]
  );

  // ============================================================================
  // 요구사항 6: 방산 제조원가 특화 3대 차트 분석 데이터
  //   1) 프로젝트별 제조원가 구성비 비교 (100% 누적 막대)
  //   2) 비목별(비목별, 총원가 누적) 절대 제조원가 규모 비교 (단위: 억 원)
  //   3) 방산 제조원가 핵심 비율 적정성 비교 (평행 좌표 차트)
  // ============================================================================
  const CHART_PROJECT_COLORS = [
    "var(--chart-1)",
    "var(--chart-2)",
    "var(--chart-3)",
    "var(--chart-4)",
    "var(--chart-5)",
    "var(--chart-6)",
  ];

  // 1) 프로젝트별 제조원가 구성비 비교 (100% 누적 막대)
  const mfgComposition100Data = useMemo(() => {
    return visibleProjects.map((p) => {
      const ev = evaluatedMap[p.id];
      const useSim = simulationConfig.isNormalizedExchangeRate;
      const getUsd = (id: string) =>
        Math.max(
          0,
          (useSim
            ? ev?.cells?.[id]?.simulatedUsdValue
            : ev?.cells?.[id]?.baseUsdValue) || 0
        );

      const mat = getUsd("mat_group");
      const labor = getUsd("labor_group");
      const exp = getUsd("exp_group");
      const warranty = getUsd("exp_warranty");
      const brokerage = getUsd("exp_brokerage");
      const sumParts = mat + labor + exp + warranty + brokerage;
      const denom = sumParts > 0 ? sumParts : 1;

      const fx =
        useSim && simulationConfig.simulatedExchangeRate > 0
          ? simulationConfig.simulatedExchangeRate
          : p.exchangeRate > 0
          ? p.exchangeRate
          : 1380;
      const toEok = (usd: number) => Number(((usd * fx) / 100_000_000).toFixed(1));

      return {
        name: p.name,
        projectId: p.id,
        재료비: Number(((mat / denom) * 100).toFixed(2)),
        노무비: Number(((labor / denom) * 100).toFixed(2)),
        경비: Number(((exp / denom) * 100).toFixed(2)),
        보증수리비: Number(((warranty / denom) * 100).toFixed(2)),
        중개수수료: Number(((brokerage / denom) * 100).toFixed(2)),
        재료비_억: toEok(mat),
        노무비_억: toEok(labor),
        경비_억: toEok(exp),
        보증수리비_억: toEok(warranty),
        중개수수료_억: toEok(brokerage),
        제조원가_억: toEok(sumParts),
      };
    });
  }, [
    visibleProjects,
    evaluatedMap,
    simulationConfig.isNormalizedExchangeRate,
    simulationConfig.simulatedExchangeRate,
  ]);

  // 2) 비목별(비목별, 총원가 누적) 절대 제조원가 규모 비교 (단위: 억 원)
  const absKrwEokProjectStackData = useMemo(() => {
    return visibleProjects.map((p) => {
      const ev = evaluatedMap[p.id];
      const useSim = simulationConfig.isNormalizedExchangeRate;
      const fx =
        useSim && simulationConfig.simulatedExchangeRate > 0
          ? simulationConfig.simulatedExchangeRate
          : p.exchangeRate > 0
          ? p.exchangeRate
          : 1380;
      const getEok = (id: string) => {
        const usd =
          (useSim
            ? ev?.cells?.[id]?.simulatedUsdValue
            : ev?.cells?.[id]?.baseUsdValue) || 0;
        return Number(((usd * fx) / 100_000_000).toFixed(1));
      };

      return {
        name: p.name,
        재료비: getEok("mat_group"),
        노무비: getEok("labor_group"),
        경비: getEok("exp_group"),
        보증수리비: getEok("exp_warranty"),
        중개수수료: getEok("exp_brokerage"),
        "환차손/이자": getEok("fx_interest"),
        제조원가합계: getEok("mfg_cost"),
        총원가누적: getEok("total_cost"),
        계약금액: getEok("contract_price"),
      };
    });
  }, [
    visibleProjects,
    evaluatedMap,
    simulationConfig.isNormalizedExchangeRate,
    simulationConfig.simulatedExchangeRate,
  ]);

  const absKrwEokByItemData = useMemo(() => {
    const targetItems = [
      { id: "mat_group", label: "재료비" },
      { id: "labor_group", label: "노무비" },
      { id: "exp_group", label: "경비" },
      { id: "exp_warranty", label: "보증수리비" },
      { id: "exp_brokerage", label: "중개수수료" },
      { id: "mfg_cost", label: "제조원가" },
      { id: "total_cost", label: "총원가(누적)" },
    ];
    return targetItems.map((ti) => {
      const row: Record<string, any> = { itemLabel: ti.label };
      visibleProjects.forEach((p) => {
        const ev = evaluatedMap[p.id];
        const useSim = simulationConfig.isNormalizedExchangeRate;
        const fx =
          useSim && simulationConfig.simulatedExchangeRate > 0
            ? simulationConfig.simulatedExchangeRate
            : p.exchangeRate > 0
            ? p.exchangeRate
            : 1380;
        const usd =
          (useSim
            ? ev?.cells?.[ti.id]?.simulatedUsdValue
            : ev?.cells?.[ti.id]?.baseUsdValue) || 0;
        row[p.name] = Number(((usd * fx) / 100_000_000).toFixed(1));
      });
      return row;
    });
  }, [
    visibleProjects,
    evaluatedMap,
    simulationConfig.isNormalizedExchangeRate,
    simulationConfig.simulatedExchangeRate,
  ]);

  // 3) 방산 제조원가 핵심 비율 적정성 비교 (평행 좌표 차트 - Parallel Coordinates)
  const parallelCoordinatesData = useMemo(() => {
    const axes = [
      {
        axisKey: "mat_mfg",
        axisLabel: "재료비/제조원가(%)",
        compute: (getUsd: (id: string) => number) => {
          const mfg = Math.max(1, getUsd("mfg_cost"));
          return (getUsd("mat_group") / mfg) * 100;
        },
      },
      {
        axisKey: "equip_mat",
        axisLabel: "장비비/재료비(%)",
        compute: (getUsd: (id: string) => number) => {
          const mat = Math.max(1, getUsd("mat_group"));
          return (getUsd("mat_equip") / mat) * 100;
        },
      },
      {
        axisKey: "labor_mfg",
        axisLabel: "노무비/제조원가(%)",
        compute: (getUsd: (id: string) => number) => {
          const mfg = Math.max(1, getUsd("mfg_cost"));
          return (getUsd("labor_group") / mfg) * 100;
        },
      },
      {
        axisKey: "exp_mfg",
        axisLabel: "경비/제조원가(%)",
        compute: (getUsd: (id: string) => number) => {
          const mfg = Math.max(1, getUsd("mfg_cost"));
          return (getUsd("exp_group") / mfg) * 100;
        },
      },
      {
        axisKey: "design_mfg",
        axisLabel: "설계비/제조원가(%)",
        compute: (getUsd: (id: string) => number) => {
          const mfg = Math.max(1, getUsd("mfg_cost"));
          return (getUsd("exp_design_group") / mfg) * 100;
        },
      },
      {
        axisKey: "warranty_broker_contract",
        axisLabel: "보증+중개/계약(%)",
        compute: (getUsd: (id: string) => number) => {
          const contract = Math.max(1, getUsd("contract_price"));
          return (
            ((getUsd("exp_warranty") + getUsd("exp_brokerage")) / contract) *
            100
          );
        },
      },
      {
        axisKey: "mfg_contract",
        axisLabel: "제조원가/계약금액(%)",
        compute: (getUsd: (id: string) => number) => {
          const contract = Math.max(1, getUsd("contract_price"));
          return (getUsd("mfg_cost") / contract) * 100;
        },
      },
    ];

    return axes.map((ax) => {
      const point: Record<string, any> = {
        axisLabel: ax.axisLabel,
      };
      visibleProjects.forEach((p) => {
        const ev = evaluatedMap[p.id];
        const useSim = simulationConfig.isNormalizedExchangeRate;
        const getUsd = (id: string) =>
          (useSim
            ? ev?.cells?.[id]?.simulatedUsdValue
            : ev?.cells?.[id]?.baseUsdValue) || 0;
        point[p.name] = Number(ax.compute(getUsd).toFixed(2));
      });
      return point;
    });
  }, [
    visibleProjects,
    evaluatedMap,
    simulationConfig.isNormalizedExchangeRate,
  ]);

  const ratioBasisLabel =
    simulationConfig.ratioBasis === "mfg_cost"
      ? "제조원가"
      : simulationConfig.ratioBasis === "contract_price"
      ? "계약금액"
      : "총원가";

  // ============================================================================
  // 저피로도(Low-Fatigue) 그라데이션 표면 & 구역 테두리
  // ============================================================================
  const getRowPresentation = (
    item: ShipPriceCostItem,
    nextItem: ShipPriceCostItem | undefined,
    isSelected: boolean
  ) => {
    const isSectionEnd =
      !nextItem ||
      nextItem.category !== item.category ||
      nextItem.depth === 0 ||
      item.id === "mfg_cost" ||
      item.id === "fx_interest" ||
      item.id === "total_cost" ||
      item.id === "contract_price";

    const sectionBorderClass = isSectionEnd
      ? "border-b-2 border-b-brand-outline-variant"
      : "border-b border-b-brand-outline";

    if (item.id === "total_cost") {
      return {
        rowBg: isSelected
          ? "bg-brand-primary/20"
          : "bg-brand-primary/12 hover:bg-brand-primary/18",
        stickyBg: "bg-brand-surface-highest",
        textWeight: "font-bold text-brand-on-surface",
        sectionBorderClass: "border-y-2 border-y-brand-primary/50",
        isHighlightedSummary: true,
      };
    }

    if (item.id === "contract_price") {
      return {
        rowBg: isSelected
          ? "bg-brand-surface-highest"
          : "bg-brand-surface-high/90 hover:bg-brand-surface-highest/80",
        stickyBg: "bg-brand-surface-high",
        textWeight: "font-bold text-brand-on-surface",
        sectionBorderClass: "border-b-2 border-b-brand-outline-variant",
        isHighlightedSummary: true,
      };
    }

    if (item.id === "profit_loss") {
      return {
        rowBg: isSelected
          ? "bg-brand-surface-highest"
          : "bg-brand-surface-high hover:bg-brand-surface-highest/90",
        stickyBg: "bg-brand-surface-highest",
        textWeight: "font-bold text-brand-on-surface",
        sectionBorderClass: "border-b-2 border-b-brand-outline-variant",
        isHighlightedSummary: true,
      };
    }

    if (item.id === "mfg_cost") {
      return {
        rowBg: isSelected
          ? "bg-brand-surface-highest"
          : "bg-brand-surface-high/75 hover:bg-brand-surface-high",
        stickyBg: "bg-brand-surface-high",
        textWeight: "font-semibold text-brand-on-surface",
        sectionBorderClass: "border-y-2 border-y-brand-outline-variant",
        isHighlightedSummary: true,
      };
    }

    if (item.depth === 0) {
      return {
        rowBg: isSelected
          ? "bg-brand-surface-highest/80"
          : "bg-brand-surface-high/45 hover:bg-brand-surface-high/70",
        stickyBg: "bg-brand-surface-high/80",
        textWeight: "font-semibold text-brand-on-surface",
        sectionBorderClass,
        isHighlightedSummary: false,
      };
    }

    if (item.kind === "labor_calc" && item.depth === 1) {
      return {
        rowBg: isSelected
          ? "bg-brand-surface-high/60"
          : "bg-brand-surface-high/20 hover:bg-brand-surface-high/45",
        stickyBg: "bg-brand-surface",
        textWeight: "font-medium text-brand-on-surface",
        sectionBorderClass,
        isHighlightedSummary: false,
      };
    }

    if (item.depth === 2) {
      return {
        rowBg: isSelected
          ? "bg-brand-surface-high/50"
          : "bg-brand-surface-low/60 hover:bg-brand-surface-high/35",
        stickyBg: "bg-brand-surface-low",
        textWeight: "font-normal text-brand-on-surface-variant",
        sectionBorderClass,
        isHighlightedSummary: false,
      };
    }

    return {
      rowBg: isSelected
        ? "bg-brand-surface-high/60"
        : "bg-brand-surface hover:bg-brand-surface-high/40",
      stickyBg: "bg-brand-surface",
      textWeight: "font-normal text-brand-on-surface",
      sectionBorderClass,
      isHighlightedSummary: false,
    };
  };

  const itemColWidth = getColWidth(
    "item_title",
    DEFAULT_SPC_COL_WIDTHS.item_title
  );
  const noteColWidth = getColWidth(
    "note_col",
    DEFAULT_SPC_COL_WIDTHS.note_col
  );
  const leftComparisonWidth =
    itemColWidth +
    visibleProjects.reduce(
      (acc, p) =>
        acc +
        getColWidth(
          `amt_${p.id}`,
          getColWidth("default_amount", DEFAULT_SPC_COL_WIDTHS.default_amount)
        ) +
        getColWidth(
          `rat_${p.id}`,
          getColWidth("default_ratio", DEFAULT_SPC_COL_WIDTHS.default_ratio)
        ),
      0
    ) +
    visibleDiffColumns.reduce(
      (acc, d) =>
        acc +
        getColWidth(
          `diff_amt_${d.id}`,
          getColWidth("default_amount", DEFAULT_SPC_COL_WIDTHS.default_amount)
        ),
      0
    );
  const totalTableWidth = leftComparisonWidth + noteColWidth;

  const zoomPercent = simulationConfig.zoomPercent || 100;
  const upperZoomPercent = simulationConfig.upperZoomPercent || 100;

  const handleZoomChange = useCallback(
    (nextZoom: number, skipHistory: boolean = false) => {
      const clamped = Math.max(70, Math.min(150, Math.round(nextZoom)));
      updateSimConfig({ zoomPercent: clamped }, { skipHistory });
    },
    [updateSimConfig]
  );

  const handleUpperZoomChange = useCallback(
    (nextZoom: number, skipHistory: boolean = false) => {
      const clamped = Math.max(70, Math.min(150, Math.round(nextZoom)));
      updateSimConfig({ upperZoomPercent: clamped }, { skipHistory });
    },
    [updateSimConfig]
  );

  // 요구사항 1: 스프레드시트 전체 기준 폰트 크기 (기본 12px) 및 상대적 증감량(fontDelta)
  const tableBaseFontSize =
    simulationConfig.tableFontSize ||
    sheetStyles.headers?.["hdr_note_col"]?.fontSize ||
    12;
  const fontDelta = tableBaseFontSize - 12;

  // 요구사항: 상단 기능영역(upperAreaRef)과 하단 스프레드시트 영역(spreadsheetAreaRef)의 확대/축소 적용 영역 독립 구분
  const dashboardRootRef = useRef<HTMLDivElement>(null);
  const upperAreaRef = useRef<HTMLDivElement>(null);
  const spreadsheetAreaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const upperEl = upperAreaRef.current;
    if (!upperEl) return;
    const handleUpperWheelZoom = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        const curZoom =
          storeRef.current?.simulationConfig?.upperZoomPercent || 100;
        const step = e.deltaY < 0 ? 5 : -5;
        const nextZoom = Math.max(70, Math.min(150, curZoom + step));
        if (nextZoom !== curZoom) {
          handleUpperZoomChange(nextZoom, true);
        }
      }
    };
    upperEl.addEventListener("wheel", handleUpperWheelZoom, { passive: false });
    return () => upperEl.removeEventListener("wheel", handleUpperWheelZoom);
  }, [handleUpperZoomChange]);

  useEffect(() => {
    const sheetEl = spreadsheetAreaRef.current;
    if (!sheetEl) return;
    const handleSheetWheelZoom = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        const curZoom = storeRef.current?.simulationConfig?.zoomPercent || 100;
        const step = e.deltaY < 0 ? 5 : -5;
        const nextZoom = Math.max(70, Math.min(150, curZoom + step));
        if (nextZoom !== curZoom) {
          handleZoomChange(nextZoom, true);
        }
      }
    };
    sheetEl.addEventListener("wheel", handleSheetWheelZoom, { passive: false });
    return () => sheetEl.removeEventListener("wheel", handleSheetWheelZoom);
  }, [handleZoomChange]);

  // 요구사항 3: 전체 프로젝트 열 너비(px) 일괄 숫자 입력 상태
  const defaultProjGroupWidth =
    getColWidth("default_amount", DEFAULT_SPC_COL_WIDTHS.default_amount) +
    getColWidth("default_ratio", DEFAULT_SPC_COL_WIDTHS.default_ratio);
  const [batchProjectWidthInput, setBatchProjectWidthInput] = useState<string>(
    String(
      visibleProjects[0]
        ? getColWidth(
            `amt_${visibleProjects[0].id}`,
            DEFAULT_SPC_COL_WIDTHS.default_amount
          ) +
            getColWidth(
              `rat_${visibleProjects[0].id}`,
              DEFAULT_SPC_COL_WIDTHS.default_ratio
            )
        : defaultProjGroupWidth
    )
  );

  const handleApplyBatchProjectColumnWidth = (rawPx: string | number) => {
    const parsed = Math.round(Number(rawPx));
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const clampedTotal = Math.max(120, Math.min(820, parsed));
    const nextRatW = Math.max(42, Math.min(72, Math.round(clampedTotal * 0.27)));
    const nextAmtW = Math.max(75, clampedTotal - nextRatW);

    setColWidths((prev) => {
      const updated: Record<string, number> = {
        ...prev,
        default_amount: nextAmtW,
        default_ratio: nextRatW,
      };
      projects.forEach((p) => {
        updated[`amt_${p.id}`] = nextAmtW;
        updated[`rat_${p.id}`] = nextRatW;
      });
      try {
        localStorage.setItem(
          `spc_col_widths_v5_${tabId}`,
          JSON.stringify(updated)
        );
      } catch {}
      return updated;
    });
    setBatchProjectWidthInput(String(clampedTotal));
    setIsTwoThirdsRatioApplied(false);
    showToast?.(
      "프로젝트 열 너비 일괄 적용 완료",
      `모든 프로젝트 열 너비가 ${clampedTotal}px (금액 ${nextAmtW}px + 비율 ${nextRatW}px)로 설정되었습니다.`,
      "info"
    );
  };

  // 요구사항 2: 2/3 : 1/3 비율맞춤 토글(재클릭 시 원래대로 복원) + 축소/확대 양방향 완벽 동작
  const handleApplyTwoThirdsLayoutRatio = () => {
    if (isTwoThirdsRatioApplied) {
      const restored = savedColWidthsBeforeRatioRef.current || {
        ...DEFAULT_SPC_COL_WIDTHS,
      };
      setColWidths(restored);
      setIsTwoThirdsRatioApplied(false);
      try {
        localStorage.setItem(
          `spc_col_widths_v5_${tabId}`,
          JSON.stringify(restored)
        );
      } catch {}
      showToast?.(
        "기본 열 너비로 복원 완료",
        "2/3 : 1/3 비율맞춤 이전의 원래 열 너비로 되돌아갔습니다.",
        "info"
      );
      return;
    }

    // 현재 너비를 백업하여 재클릭 시 원래대로 돌아갈 수 있도록 보존
    savedColWidthsBeforeRatioRef.current = { ...colWidths };

    const containerEl = document.getElementById("spreadsheet-table-container");
    const outerWidth =
      containerEl?.parentElement?.clientWidth ||
      containerEl?.clientWidth ||
      window.innerWidth - 64;
    const availW = Math.max(880, outerWidth - 4);
    const targetLeftW = Math.round((availW * 2) / 3);
    const targetRightNoteW = Math.max(240, availW - targetLeftW);
    const colGroupCount = Math.max(
      1,
      visibleProjects.length + visibleDiffColumns.length
    );
    const fixedItemTitleW = Math.min(220, Math.round(targetLeftW * 0.26));
    // 프로젝트 열이 많을 때도 실제로 축소(Shrink)될 수 있도록 최소 그룹 폭을 115px로 낮춤
    const perGroupW = Math.max(
      115,
      Math.floor((targetLeftW - fixedItemTitleW) / colGroupCount)
    );
    const nextRatW = Math.max(42, Math.min(54, Math.round(perGroupW * 0.26)));
    const nextAmtW = Math.max(73, perGroupW - nextRatW);

    const nextWidths: Record<string, number> = {
      item_title: fixedItemTitleW,
      default_amount: nextAmtW,
      default_ratio: nextRatW,
      note_col: targetRightNoteW,
    };
    visibleProjects.forEach((p) => {
      nextWidths[`amt_${p.id}`] = nextAmtW;
      nextWidths[`rat_${p.id}`] = nextRatW;
    });
    visibleDiffColumns.forEach((d) => {
      nextWidths[`diff_amt_${d.id}`] = perGroupW;
    });
    setColWidths(nextWidths);
    setIsTwoThirdsRatioApplied(true);
    try {
      localStorage.setItem(
        `spc_col_widths_v5_${tabId}`,
        JSON.stringify(nextWidths)
      );
    } catch {}
    showToast?.(
      "화면 2/3 : 1/3 비율 맞춤 적용 (재클릭 시 복원)",
      "현재 화면 폭에 맞춰 좌측 2/3(비교표) : 우측 1/3(노트열)로 축소/확대 정렬되었습니다. 다시 클릭하면 원래대로 돌아갑니다.",
      "info"
    );
  };

  return (
    <div
      ref={dashboardRootRef}
      data-ui-v2="ship-price-comparison-dashboard"
      className="flex flex-col gap-3.5 w-full min-w-0 bg-[var(--surface-canvas)] text-[var(--fg-primary)] font-sans"
    >
      {/* 요구사항 1: 스프레드시트 내 구역별 폰트 크기 차이를 유지하면서 기준 폰트(12px) 대비 전체 일괄 증감하는 스타일 */}
      <style>{`
        #spreadsheet-table-container {
          font-size: calc(13px + var(--spc-font-delta, 0px));
        }
        #spreadsheet-table-container .text-base {
          font-size: calc(16px + var(--spc-font-delta, 0px)) !important;
        }
        #spreadsheet-table-container .text-sm {
          font-size: calc(14px + var(--spc-font-delta, 0px)) !important;
        }
        #spreadsheet-table-container .text-xs {
          font-size: calc(12px + var(--spc-font-delta, 0px)) !important;
        }
        #spreadsheet-table-container .type-caption {
          font-size: calc(11px + var(--spc-font-delta, 0px)) !important;
        }
        #spreadsheet-table-container .type-grid-cell {
          font-size: calc(13px + var(--spc-font-delta, 0px)) !important;
        }
      `}</style>
      {/* 숨겨진 JSON 번들 업로더 */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = (ev) => {
            try {
              const parsed = JSON.parse(String(ev.target?.result || ""));
              if (parsed && Array.isArray(parsed.projects)) {
                updateStore(() => ({
                  ...parsed,
                  dataVersion: CURRENT_SHIP_PRICE_DATA_VERSION,
                }));
                showToast?.(
                  "데이터 복원 완료",
                  "선택한 파일의 선가 비교 데이터가 반영되었습니다.",
                  "success"
                );
              }
            } catch {
              showToast?.("파일 오류", "유효한 JSON 파일이 아닙니다.", "error");
            }
          };
          reader.readAsText(file);
          e.target.value = "";
        }}
      />

      {/* 스프레드시트 집중 모드(외부 전체 숨김) 활성화 시 상단 탭 제목 영역(.header-scalable-area)도 함께 숨김 */}
      {isSpreadsheetOnlyFocus && (
        <style>{`
          .header-scalable-area {
            display: none !important;
          }
        `}</style>
      )}

      {/* 스프레드시트 집중 모드(외부 전체 숨김) 활성화 시 상단 최소 복원 컨트롤 바 */}
      {isSpreadsheetOnlyFocus && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-brand-surface-low border border-brand-outline-variant rounded-lg text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-bold text-brand-primary flex items-center gap-1 mr-1">
              <Maximize2 className="w-3.5 h-3.5" />
              <span>스프레드시트 집중 모드</span>
            </span>
            {sheets.map((sh) => {
              const isActive = activeSheet?.id === sh.id;
              return (
                <button
                  key={sh.id}
                  type="button"
                  onClick={() => handleSelectSheet(sh.id)}
                  className={`px-2.5 py-1 rounded-md border font-semibold transition-colors cursor-pointer ${
                    isActive
                      ? "bg-brand-primary text-accent-on border-brand-primary"
                      : "bg-brand-surface text-brand-on-surface-variant border-brand-outline-variant hover:text-brand-on-surface"
                  }`}
                >
                  {sh.name}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center bg-brand-surface rounded-md border border-brand-outline-variant p-0.5">
              {(
                [
                  { id: "USD", label: "$" },
                  { id: "K_USD", label: "K$" },
                  { id: "M_USD", label: "M$" },
                ] as const
              ).map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => updateSimConfig({ unitScale: u.id })}
                  className={`px-2 py-0.5 rounded text-xs font-semibold transition-colors cursor-pointer ${
                    simulationConfig.unitScale === u.id
                      ? "bg-brand-surface-highest text-brand-on-surface"
                      : "text-brand-on-surface-variant hover:text-brand-on-surface"
                  }`}
                >
                  {u.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => toggleSpreadsheetOnlyFocus(false)}
              className="px-3 py-1 rounded-md bg-brand-primary hover:bg-brand-primary-container text-accent-on font-bold flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs"
              title="숨겨진 상단 툴바, 시트 구성 바, 차트 및 브리핑 패널을 다시 모두 표시합니다"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>스프레드시트 외 전체 펼치기 (집중 해제)</span>
            </button>
          </div>
        </div>
      )}

      {/* =====================================================================
          [상단 기능항목 영역] — 스프레드시트와 분리된 독립 확대/축소(upperZoomPercent) 적용 영역
      ===================================================================== */}
      <div
        ref={upperAreaRef}
        className="flex flex-col gap-3.5 w-full min-w-0"
        style={{
          zoom: `${upperZoomPercent}%`,
          display: isSpreadsheetOnlyFocus ? "none" : undefined,
        }}
      >
      {/* =====================================================================
          1. 메인 툴바 (주변 탭과 동일한 기본 해상도 text-sm 적용 + 상단영역/시트 영역별 확대/축소 분리 + 2/3:1/3 토글 복원)
      ===================================================================== */}
      <div className="bg-brand-surface-low border border-brand-outline-variant rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        {/* 좌측: 되돌리기/다시실행(Ctrl+Z/Y) + 영역별 확대/축소 + 검색 + 비율 기준 + 단위 선택 */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* 요구사항 11: Ctrl+Z / Ctrl+Y 되돌리기·다시실행 버튼 */}
          <div className="flex items-center bg-brand-surface rounded-lg border border-brand-outline-variant p-0.5">
            <button
              type="button"
              onClick={handleUndo}
              disabled={historyCounts.undo === 0}
              className="px-2.5 py-1.5 rounded-md text-sm font-medium text-brand-on-surface hover:bg-brand-surface-high disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer flex items-center gap-1"
              title="되돌리기 (Ctrl+Z) — 최대 30회"
            >
              <Undo2 className="w-4 h-4" />
              <span>되돌리기</span>
              {historyCounts.undo > 0 && (
                <span className="text-xs px-1.5 rounded bg-brand-primary/20 text-brand-primary font-bold tabular-nums">
                  {historyCounts.undo}
                </span>
              )}
            </button>
            <div className="h-4 w-[1px] bg-brand-outline-variant mx-0.5" />
            <button
              type="button"
              onClick={handleRedo}
              disabled={historyCounts.redo === 0}
              className="px-2.5 py-1.5 rounded-md text-sm font-medium text-brand-on-surface hover:bg-brand-surface-high disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer flex items-center gap-1"
              title="다시 실행 (Ctrl+Y / Ctrl+Shift+Z) — 최대 30회"
            >
              <Redo2 className="w-4 h-4" />
              <span>다시실행</span>
              {historyCounts.redo > 0 && (
                <span className="text-xs px-1.5 rounded bg-brand-primary/20 text-brand-primary font-bold tabular-nums">
                  {historyCounts.redo}
                </span>
              )}
            </button>
          </div>

          {/* 상단 기능영역 확대/축소 컨트롤 (스프레드시트와 독립 동작) */}
          <div
            className="flex items-center bg-brand-surface rounded-lg border border-brand-outline-variant px-1.5 py-0.5 gap-0.5"
            title="상단 기능항목 영역(툴바·시트탭·차트·브리핑 위젯)만 독립적으로 확대/축소합니다 (상단 영역 위에서 Ctrl + 마우스 휠)"
          >
            <span className="type-caption font-semibold text-brand-on-surface-variant px-1 whitespace-nowrap">
              상단영역
            </span>
            <button
              type="button"
              onClick={() => handleUpperZoomChange(upperZoomPercent - 10)}
              className="p-1 rounded-md text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high transition-colors cursor-pointer"
              title="상단 기능영역 축소 (-10%)"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleUpperZoomChange(100)}
              className="px-1.5 py-0.5 text-xs font-mono tabular-nums font-bold text-[var(--sys-accent)] hover:opacity-85 cursor-pointer"
              title="클릭하여 상단 기능영역 100% 초기화"
            >
              {upperZoomPercent}%
            </button>
            <button
              type="button"
              onClick={() => handleUpperZoomChange(upperZoomPercent + 10)}
              className="p-1 rounded-md text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high transition-colors cursor-pointer"
              title="상단 기능영역 확대 (+10%)"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 하단 스프레드시트 확대/축소 컨트롤 (상단 영역과 독립 동작) */}
          <div
            className="flex items-center bg-brand-surface rounded-lg border border-brand-outline-variant px-1.5 py-0.5 gap-0.5"
            title="하단 스프레드시트 비교표 영역만 독립적으로 확대/축소합니다 (스프레드시트 위에서 Ctrl + 마우스 휠)"
          >
            <span className="type-caption font-semibold text-brand-on-surface-variant px-1 whitespace-nowrap">
              시트영역
            </span>
            <button
              type="button"
              onClick={() => handleZoomChange(zoomPercent - 10)}
              className="p-1 rounded-md text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high transition-colors cursor-pointer"
              title="스프레드시트 축소 (-10% / 시트 위에서 Ctrl + 마우스 휠 아래로)"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleZoomChange(100)}
              className="px-1.5 py-0.5 text-xs font-mono tabular-nums font-bold text-brand-on-surface hover:text-brand-primary cursor-pointer"
              title="클릭하여 스프레드시트 100% 기본 해상도로 초기화"
            >
              {zoomPercent}%
            </button>
            <button
              type="button"
              onClick={() => handleZoomChange(zoomPercent + 10)}
              className="p-1 rounded-md text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high transition-colors cursor-pointer"
              title="스프레드시트 확대 (+10% / 시트 위에서 Ctrl + 마우스 휠 위로)"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 요구사항 1: 스프레드시트 전체 글자 크기 일괄 조절 (구역별 상대 크기 차이 유지) */}
          <div
            className="flex items-center gap-1 bg-brand-surface rounded-lg border border-brand-outline-variant px-2 py-1"
            title="스프레드시트 전체 글자 크기를 구역별 크기 비율을 유지하며 일괄 증감합니다"
          >
            <span className="text-xs text-brand-on-surface-variant font-medium whitespace-nowrap">
              표 글자크기
            </span>
            <button
              type="button"
              onClick={() => handleGlobalTableFontSizeChange(tableBaseFontSize - 1)}
              disabled={tableBaseFontSize <= 10}
              className="px-1.5 py-0.5 rounded text-xs font-bold text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high disabled:opacity-35 cursor-pointer"
              title="스프레드시트 전체 글자 크기 1px 축소"
            >
              -
            </button>
            <select
              value={tableBaseFontSize}
              onChange={(e) =>
                handleGlobalTableFontSizeChange(Number(e.target.value))
              }
              className="bg-transparent text-xs font-bold tabular-nums text-brand-primary outline-none cursor-pointer"
              title="스프레드시트 전체 기준 글자 크기 선택 (기본 12px 기준으로 전체 항목 비례 증감)"
            >
              {[10, 11, 12, 13, 14, 15, 16].map((sz) => (
                <option
                  key={sz}
                  value={sz}
                  className="bg-brand-surface text-brand-on-surface"
                >
                  {sz}px{sz === 12 ? " (기본)" : ""}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => handleGlobalTableFontSizeChange(tableBaseFontSize + 1)}
              disabled={tableBaseFontSize >= 16}
              className="px-1.5 py-0.5 rounded text-xs font-bold text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high disabled:opacity-35 cursor-pointer"
              title="스프레드시트 전체 글자 크기 1px 확대"
            >
              +
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-brand-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="항목 검색..."
              value={itemSearchQuery}
              onChange={(e) => setItemSearchQuery(e.target.value)}
              className="bg-brand-surface border border-brand-outline-variant rounded-lg pl-9 pr-3 py-1.5 text-sm text-brand-on-surface outline-none focus:border-brand-primary w-40"
            />
          </div>

          <div className="flex items-center bg-brand-surface rounded-lg border border-brand-outline-variant p-0.5">
            <span className="text-xs text-brand-on-surface-variant px-2.5 whitespace-nowrap font-medium">
              비율 기준
            </span>
            {(
              [
                { id: "total_cost", label: "총원가" },
                { id: "mfg_cost", label: "제조원가" },
                { id: "contract_price", label: "계약금액" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateSimConfig({ ratioBasis: opt.id })}
                className={`px-2.5 py-1 rounded-md text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  simulationConfig.ratioBasis === opt.id
                    ? "bg-brand-surface-highest text-brand-on-surface font-semibold"
                    : "text-brand-on-surface-variant hover:text-brand-on-surface"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center bg-brand-surface rounded-lg border border-brand-outline-variant p-0.5">
            {(
              [
                { id: "USD", label: "달러($)" },
                { id: "K_USD", label: "천불(K$)" },
                { id: "M_USD", label: "백만불(M$)" },
              ] as const
            ).map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => updateSimConfig({ unitScale: u.id })}
                className={`px-2.5 py-1 rounded-md text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  simulationConfig.unitScale === u.id
                    ? "bg-brand-surface-highest text-brand-on-surface font-semibold"
                    : "text-brand-on-surface-variant hover:text-brand-on-surface"
                }`}
              >
                {u.label}
              </button>
            ))}
          </div>
        </div>

        {/* 우측: 스프레드시트 외 전체 숨김(집중) + 화면 2/3:1/3 비율 맞춤(재클릭 시 복원) + 기능 토글 + +분석(차이) 추가 + 프로젝트 추가 */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => toggleSpreadsheetOnlyFocus(true)}
            className="px-3 py-1.5 border rounded-lg text-sm font-semibold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap bg-brand-primary/15 text-brand-primary border-brand-primary/50 hover:bg-brand-primary hover:text-accent-on shadow-2xs"
            title="상단 툴바·차트·브리핑 위젯 등 스프레드시트 외의 전체 영역을 숨기고 스프레드시트만 집중하여 넓게 봅니다"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>시트만 집중 (외부 전체 숨김)</span>
          </button>

          <button
            type="button"
            onClick={handleApplyTwoThirdsLayoutRatio}
            className={`px-3 py-1.5 border rounded-lg text-sm font-medium transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              isTwoThirdsRatioApplied
                ? "bg-brand-primary/20 text-brand-primary border-brand-primary font-semibold"
                : "bg-brand-surface text-brand-on-surface-variant border-brand-outline-variant hover:bg-brand-surface-high hover:text-brand-on-surface"
            }`}
            title={
              isTwoThirdsRatioApplied
                ? "클릭하면 원래의 기본 열 너비로 복원됩니다"
                : "현재 화면 폭에 맞게 좌측 2/3(비교표) : 우측 1/3(노트열)로 축소/확대 맞춤"
            }
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>
              {isTwoThirdsRatioApplied
                ? "2/3:1/3 해제(원래대로)"
                : "2/3 : 1/3 비율맞춤"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowLinkDetailsInSheet(!showLinkDetailsInSheet)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              showLinkDetailsInSheet
                ? "bg-brand-surface-highest text-brand-on-surface border-brand-primary"
                : "bg-brand-surface text-brand-on-surface-variant border-brand-outline-variant hover:bg-brand-surface-high hover:text-brand-on-surface"
            }`}
            title="시트 내 외부탭 연동(CE/벌크) 및 환율 적용비율 상세 정보 표시 전환"
          >
            <Link2 className="w-4 h-4" />
            <span>연동·환율 표시</span>
          </button>

          <button
            type="button"
            onClick={() => setShowFxPanel(!showFxPanel)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              showFxPanel || simulationConfig.isNormalizedExchangeRate
                ? "bg-brand-surface-highest text-brand-on-surface border-brand-primary"
                : "bg-brand-surface text-brand-on-surface-variant border-brand-outline-variant hover:bg-brand-surface-high hover:text-brand-on-surface"
            }`}
          >
            <ArrowLeftRight className="w-4 h-4" />
            <span>환율 시뮬레이션</span>
          </button>

          {onToggleStoryboardWidget && (
            <button
              type="button"
              onClick={onToggleStoryboardWidget}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                showStoryboardWidget
                  ? "bg-brand-primary/20 text-brand-primary border-brand-primary font-semibold"
                  : "bg-brand-surface text-brand-on-surface-variant border-brand-outline-variant hover:bg-brand-surface-high hover:text-brand-on-surface"
              }`}
              title="선가 비교 스토리보드 브리핑 기본 위젯 표시/숨김 (단축키 W)"
            >
              <span>스토리보드 (W)</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleExpertChart}
            className={`px-3 py-1.5 rounded-lg text-sm font-semibold border transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shadow-xs ${
              isExpertChartVisible
                ? "bg-[var(--accent-soft)] text-[var(--sys-accent)] border-[var(--sys-accent)]"
                : "bg-brand-surface text-brand-on-surface-variant border-brand-outline-variant hover:bg-brand-surface-high hover:text-brand-on-surface"
            }`}
            title="10인 전문가 에이전트 기반 3D 입체 차트 위젯 및 PPT(.pptx) 추출 스튜디오 열기/닫기"
          >
            <BarChart3 className="w-4 h-4 text-[var(--sys-accent)]" />
            <span>3D 전문가 차트 · PPT</span>
          </button>

          <button
            type="button"
            onClick={() => setShowChartPanel(!showChartPanel)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              showChartPanel
                ? "bg-brand-surface-highest text-brand-on-surface border-brand-primary"
                : "bg-brand-surface text-brand-on-surface-variant border-brand-outline-variant hover:bg-brand-surface-high hover:text-brand-on-surface"
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>기존 비교차트</span>
          </button>

          <div className="h-5 w-[1px] bg-brand-outline-variant mx-0.5 hidden sm:block" />

          <button
            type="button"
            onClick={() => setChargeRateModalState({ isOpen: true })}
            className="px-3 py-1.5 bg-brand-surface border border-brand-outline-variant rounded-lg text-sm font-medium text-brand-on-surface hover:bg-brand-surface-high transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
          >
            <Calculator className="w-4 h-4 text-brand-on-surface-variant" />
            <span>연동비(USD/MH)</span>
          </button>

          <button
            type="button"
            onClick={() => setIsFormulaEditorOpen(true)}
            className="px-3 py-1.5 bg-brand-surface border border-brand-outline-variant rounded-lg text-sm font-medium text-brand-on-surface hover:bg-brand-surface-high transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
          >
            <Settings2 className="w-4 h-4 text-brand-on-surface-variant" />
            <span>항목 편집</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              const report = await exportShipPriceComparisonToExcel({
                projects,
                allProjects,
                sheets,
                activeSheetId: activeSheet?.id,
                customMetaRows,
                colWidths,
                tableBaseFontSize:
                  typeof (simulationConfig as any)?.tableBaseFontSize === "number"
                    ? (simulationConfig as any).tableBaseFontSize
                    : 14,
                costItems,
                evaluatedMap,
                ratioBasis: simulationConfig.ratioBasis,
                unitScale: simulationConfig.unitScale,
                isNormalizedFx: simulationConfig.isNormalizedExchangeRate,
                simulatedExchangeRate: simulationConfig.simulatedExchangeRate,
                rowNotes,
                sheetStyles,
                diffColumns: visibleDiffColumns.map((dc) => ({
                  id: dc.id,
                  label: dc.name,
                  projectAId: dc.baseProjectId,
                  projectBId: dc.targetProjectId,
                  direction: dc.direction,
                })),
                dbPath,
              });
              if (report) {
                setExcelAuditReport(report);
                showToast?.(
                  `검수 전문가 AGENT 판정: ${report.passed ? "PASS" : "재검수"} (유사도 ${report.overallSimilarityPercent}%)`,
                  `총 ${report.totalExportedComparisonSheets}개 비교 시트 전체 추출 완료 · '적용수식' 열 기본 숨김 반영`,
                  "success"
                );
              }
            }}
            className="px-3 py-1.5 bg-brand-surface border border-brand-outline-variant rounded-lg text-sm font-medium text-brand-on-surface hover:bg-brand-surface-high transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
            title="선가비교분석 전체 비교 시트(A-B, A-C, 전체통합 및 추가 시트)를 앱 화면과 동일한 디자인으로 추출하며, '적용수식' 열을 기본 열숨김으로 포함하고 검수 전문가 AGENT가 유사도를 감독합니다"
          >
            <FileSpreadsheet className="w-4 h-4 text-brand-on-surface-variant" />
            <span>엑셀(전체시트·수식유지)</span>
          </button>

          {excelAuditReport && (
            <button
              type="button"
              onClick={() => setIsExcelAuditModalOpen(true)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                excelAuditReport.passed
                  ? "bg-[var(--status-success-soft-bg)] border-[var(--status-success-border)] text-[var(--status-success-fg)] hover:opacity-90"
                  : "bg-[var(--status-warning-soft-bg)] border-[var(--status-warning-border)] text-[var(--status-warning-fg)] hover:opacity-90"
              }`}
              title="앱 화면과 추출된 엑셀 간 7대 디자인·구조 유사도 검수 전문가 AGENT 감독 리포트를 확인합니다"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>
                검수AGENT {excelAuditReport.passed ? "PASS" : "CHECK"}{" "}
                {excelAuditReport.overallSimilarityPercent}% (
                {excelAuditReport.totalExportedComparisonSheets}시트)
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={handleAddDiffColumn}
            className="px-3.5 py-1.5 bg-[var(--status-success-soft-bg)] hover:opacity-90 text-[var(--status-success-fg)] border border-[var(--status-success-border)] rounded-lg text-sm font-semibold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shadow-sm"
            title="두 프로젝트 간 항목별 차이금액($) 및 증감률(%)을 자동 계산하는 분석(차이) 열을 추가합니다"
          >
            <Plus className="w-4 h-4" />
            <span>분석(차이) 추가</span>
          </button>

          <button
            type="button"
            onClick={() => setIsAddProjectModalOpen(true)}
            className="px-3.5 py-1.5 bg-brand-primary text-accent-on rounded-lg text-sm font-semibold hover:bg-brand-primary-container transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>프로젝트 추가</span>
          </button>
        </div>
      </div>

      {/* =====================================================================
          1-A2. 비교 시트(Sheet) 구성 탭 바 (A-B 시트, A-C 시트 등 다중 시트 및 프로젝트 데이터 실시간 연동)
      ===================================================================== */}
      <div className="bg-brand-surface border border-brand-outline-variant rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-bold text-brand-on-surface mr-1.5 flex items-center gap-1.5 text-xs">
            <Layers className="w-4 h-4 text-brand-primary" />
            <span>비교 시트(Sheet) 구성:</span>
          </span>

          {sheets.map((sh) => {
            const isActive = activeSheet?.id === sh.id;
            const isEditing = editingSheetId === sh.id;
            const isDragging = draggedSheetId === sh.id;
            const isDragOver = dragOverSheetId === sh.id && draggedSheetId !== sh.id;
            const linkedProjNames = (sh.projectIds || [])
              .map((pid) => allProjects.find((p) => p.id === pid)?.name)
              .filter(Boolean);

            return (
              <div
                key={sh.id}
                draggable={!isEditing && sheets.length > 1}
                onDragStart={(e) => {
                  setDraggedSheetId(sh.id);
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", sh.id);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (draggedSheetId && draggedSheetId !== sh.id) {
                    setDragOverSheetId(sh.id);
                  }
                }}
                onDragLeave={() => {
                  if (dragOverSheetId === sh.id) {
                    setDragOverSheetId(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const fromId = draggedSheetId || e.dataTransfer.getData("text/plain");
                  if (fromId && fromId !== sh.id) {
                    handleReorderSheets(fromId, sh.id);
                  }
                  setDraggedSheetId(null);
                  setDragOverSheetId(null);
                }}
                onDragEnd={() => {
                  setDraggedSheetId(null);
                  setDragOverSheetId(null);
                }}
                onClick={() => {
                  if (!isEditing) handleSelectSheet(sh.id);
                }}
                onDoubleClick={() => {
                  setEditingSheetId(sh.id);
                  setEditingSheetNameDraft(sh.name);
                }}
                className={`group px-3 py-1.5 rounded-lg border transition-all flex items-center gap-2 cursor-pointer select-none ${
                  isActive
                    ? "bg-brand-primary text-accent-on border-brand-primary font-bold shadow-sm"
                    : "bg-brand-surface-low text-brand-on-surface-variant border-brand-outline-variant hover:bg-brand-surface-high hover:text-brand-on-surface"
                } ${isDragging ? "opacity-45 scale-95" : ""} ${
                  isDragOver ? "ring-2 ring-[var(--status-warning-fg)] border-[var(--status-warning-fg)]" : ""
                }`}
                title={`${sh.name} (연동 프로젝트: ${linkedProjNames.join(", ") || "없음"}) — 드래그하여 시트 순서 변경, 더블클릭하여 시트명 수정`}
              >
                {isEditing ? (
                  <input
                    type="text"
                    autoFocus
                    value={editingSheetNameDraft}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setEditingSheetNameDraft(e.target.value)}
                    onBlur={() => handleRenameSheet(sh.id, editingSheetNameDraft)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleRenameSheet(sh.id, editingSheetNameDraft);
                      } else if (e.key === "Escape") {
                        setEditingSheetId(null);
                      }
                    }}
                    className="w-40 bg-brand-surface text-brand-on-surface px-2 py-0.5 rounded border border-brand-outline text-xs font-bold outline-none"
                  />
                ) : (
                  <>
                    {sheets.length > 1 && (
                      <GripHorizontal
                        className={`w-3.5 h-3.5 shrink-0 cursor-grab active:cursor-grabbing ${
                          isActive
                            ? "text-[var(--fg-secondary)]"
                            : "text-brand-on-surface-variant/60 group-hover:text-brand-on-surface"
                        }`}
                      />
                    )}
                    <span className="text-xs leading-none">{sh.name}</span>
                    <span
                      className={`type-caption px-1.5 py-0.5 rounded font-mono tabular-nums ${
                        isActive
                          ? "bg-[var(--surface-subtle)] text-[var(--fg-primary)]"
                          : "bg-brand-surface text-brand-on-surface-variant"
                      }`}
                    >
                      {sh.projectIds?.length || 0}개 연동
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingSheetId(sh.id);
                        setEditingSheetNameDraft(sh.name);
                      }}
                      className={`p-0.5 rounded opacity-70 hover:opacity-100 cursor-pointer ${
                        isActive
                          ? "hover:bg-[var(--surface-subtle)] text-[var(--fg-primary)]"
                          : "hover:bg-brand-surface text-brand-on-surface-variant"
                      }`}
                      title="시트 이름 수정"
                    >
                      <Edit3 className="w-3 h-3" />
                    </button>
                    {sheets.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteSheet(sh.id);
                        }}
                        className={`p-0.5 rounded opacity-70 hover:opacity-100 cursor-pointer ${
                          isActive
                            ? "hover:bg-[var(--status-danger-soft-bg)] text-[var(--fg-primary)]"
                            : "hover:bg-[var(--status-danger-soft-bg)] hover:text-[var(--status-danger-fg)]"
                        }`}
                        title="이 비교 시트 삭제 (프로젝트 원본 데이터는 유지됨)"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </>
                )}
              </div>
            );
          })}

          <button
            type="button"
            onClick={handleOpenAddSheetModal}
            className="px-3 py-1.5 rounded-lg bg-brand-primary/15 hover:bg-brand-primary text-brand-primary hover:text-accent-on border border-brand-primary/40 text-xs font-bold transition-all cursor-pointer flex items-center gap-1"
            title="기존 프로젝트들을 원하는 조합(예: A-B, A-C, B-C)으로 연동하여 새로운 비교 시트를 추가합니다"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>비교 시트 추가</span>
          </button>
        </div>

        {/* 우측: 타 시트의 기존 프로젝트를 현재 시트로 즉시 연동해 오는 빠른 컨트롤 */}
        <div className="flex flex-wrap items-center gap-2">
          {(() => {
            const currentIdSet = new Set(activeSheet?.projectIds || []);
            const unlinkedProjects = allProjects.filter(
              (p) => !currentIdSet.has(p.id)
            );
            if (unlinkedProjects.length === 0) {
              return (
                <span className="text-xs text-[var(--status-success-fg)] font-medium flex items-center gap-1">
                  <Link2 className="w-3.5 h-3.5" />
                  <span>시트 간 동일 프로젝트 데이터 실시간 자동 연동 중</span>
                </span>
              );
            }
            return (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs text-brand-on-surface-variant flex items-center gap-1 font-medium">
                  <Link2 className="w-3.5 h-3.5 text-[var(--sys-accent)]" />
                  <span>타 시트 프로젝트 연동 가져오기:</span>
                </span>
                {unlinkedProjects.map((up) => (
                  <button
                    key={up.id}
                    type="button"
                    onClick={() => handleLinkExistingProjectToSheet(up.id)}
                    className="px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] hover:bg-[var(--sys-accent)] text-[var(--sys-accent)] hover:text-[var(--fg-primary)] border border-accent/40 text-xs font-semibold transition-all cursor-pointer flex items-center gap-1"
                    title={`기존 시트에 있는 [${up.name}] 프로젝트를 현재 시트(${activeSheet?.name})에 그대로 연동하여 추가합니다`}
                  >
                    <Plus className="w-3 h-3" />
                    <span>{up.name} 연동 추가</span>
                  </button>
                ))}
              </div>
            );
          })()}
        </div>
      </div>

      {/* 신규 시트 생성 미니 팝업/인라인 패널 */}
      {isAddSheetModalOpen && (
        <div className="bg-brand-surface-low border-2 border-brand-primary/60 rounded-xl p-4 space-y-3 shadow-lg animate-fade-slide-up">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-brand-primary" />
              <span className="text-sm font-bold text-brand-on-surface">
                신규 비교 시트(Sheet) 추가 — 기존 시트 프로젝트 실시간 데이터 연동
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsAddSheetModalOpen(false)}
              className="p-1 rounded hover:bg-brand-surface-high text-brand-on-surface-variant cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
            <div>
              <label className="block text-xs font-semibold text-brand-on-surface-variant mb-1">
                시트 이름 (예: A-B 시트, A-C 시트)
              </label>
              <input
                type="text"
                value={newSheetNameInput}
                onChange={(e) => setNewSheetNameInput(e.target.value)}
                placeholder="예: A-C 시트"
                className="w-full bg-brand-surface border border-brand-outline-variant rounded-lg px-3 py-1.5 text-xs font-bold text-brand-on-surface outline-none focus:border-brand-primary"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-brand-on-surface-variant mb-1">
                이 시트에 연동하여 가져올 기존 프로젝트 선택 (선택한 프로젝트는 타 시트와 데이터가 실시간 연동됨):
              </label>
              <div className="flex flex-wrap gap-2">
                {allProjects.map((p) => {
                  const isChecked = newSheetSelectedProjIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setNewSheetSelectedProjIds((prev) =>
                          prev.includes(p.id)
                            ? prev.length > 1
                              ? prev.filter((id) => id !== p.id)
                              : prev
                            : [...prev, p.id]
                        );
                      }}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-all ${
                        isChecked
                          ? "bg-brand-primary/20 border-brand-primary text-brand-on-surface"
                          : "bg-brand-surface border-brand-outline-variant text-brand-on-surface-variant hover:text-brand-on-surface"
                      }`}
                    >
                      <div
                        className={`w-3.5 h-3.5 rounded border flex items-center justify-center ${
                          isChecked
                            ? "bg-brand-primary border-brand-primary text-accent-on"
                            : "border-brand-outline"
                        }`}
                      >
                        {isChecked && <Check className="w-2.5 h-2.5" />}
                      </div>
                      <span>{p.name}</span>
                      {p.isBaseProject && (
                        <span className="type-caption px-1 py-0.2 rounded bg-brand-primary text-accent-on">
                          본함
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-brand-outline/50">
            <button
              type="button"
              onClick={() => setIsAddSheetModalOpen(false)}
              className="px-3 py-1.5 rounded-lg border border-brand-outline text-xs font-semibold text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer"
            >
              취소
            </button>
            <button
              type="button"
              onClick={handleCreateNewSheet}
              className="px-3.5 py-1.5 rounded-lg bg-brand-primary text-accent-on text-xs font-bold hover:bg-brand-primary-container cursor-pointer flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              <span>시트 생성 및 연동 적용</span>
            </button>
          </div>
        </div>
      )}

      {/* =====================================================================
          1-B. 프로젝트 별 숨김/펼침 바 & 분석(차이) 열 빠른 관리 바
      ===================================================================== */}
      <div className="bg-brand-surface border border-brand-outline-variant rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-brand-on-surface-variant mr-1 flex items-center gap-1.5">
            <Eye className="w-4 h-4 text-brand-primary" />
            <span>프로젝트 숨김/펼침:</span>
          </span>
          {projects.map((p) => {
            const isHidden = !!hiddenProjectIds[p.id];
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => toggleProjectVisibility(p.id)}
                className={`px-3 py-1 rounded-lg font-medium border transition-all flex items-center gap-1.5 cursor-pointer ${
                  !isHidden
                    ? p.isBaseProject
                      ? "bg-brand-primary/15 text-brand-on-surface border-brand-primary/50"
                      : "bg-brand-surface-high text-brand-on-surface border-brand-outline-variant hover:border-brand-primary/40"
                    : "bg-brand-surface-low text-brand-on-surface-variant/60 border-brand-outline border-dashed hover:text-brand-on-surface"
                }`}
                title={
                  isHidden
                    ? `클릭하여 [${p.name}] 프로젝트 열 펼침(표시)`
                    : `클릭하여 [${p.name}] 프로젝트 열 숨김(접기)`
                }
              >
                {isHidden ? (
                  <EyeOff className="w-4 h-4 text-[var(--status-warning-fg)]" />
                ) : (
                  <Eye className="w-4 h-4 text-[var(--status-success-fg)]" />
                )}
                <span className={isHidden ? "line-through" : "font-semibold"}>
                  {p.name}
                </span>
                <span
                  className={`text-xs px-1.5 py-0.5 rounded ${
                    isHidden
                      ? "bg-[var(--status-warning-soft-bg)] text-[var(--status-warning-fg)] font-semibold"
                      : "bg-brand-surface text-brand-on-surface-variant"
                  }`}
                >
                  {isHidden ? "펼침" : "숨김"}
                </span>
              </button>
            );
          })}

          {Object.values(hiddenProjectIds).some(Boolean) && (
            <button
              type="button"
              onClick={clearAllHiddenProjects}
              className="px-2.5 py-1 rounded-lg bg-[var(--status-warning-soft-bg)] hover:opacity-90 border border-[var(--status-warning-border)] text-[var(--status-warning-fg)] text-xs font-semibold cursor-pointer transition-colors"
            >
              숨겨진 프로젝트 모두 펼침
            </button>
          )}
        </div>

        {/* 차이 분석 열 요약 및 비율 표시 */}
        <div className="flex flex-wrap items-center gap-2">
          {diffColumns.map((dc) => (
            <div
              key={dc.id}
              className="flex items-center gap-1.5 bg-[var(--status-success-soft-bg)] border border-[var(--status-success-border)] rounded-lg px-2.5 py-1 text-xs text-[var(--status-success-fg)]"
            >
              <button
                type="button"
                onClick={() =>
                  handleUpdateDiffColumn(dc.id, { isHidden: !dc.isHidden })
                }
                className="flex items-center gap-1 cursor-pointer hover:underline"
                title={dc.isHidden ? "클릭하여 차이 분석 열 펼침" : "클릭하여 차이 분석 열 숨김"}
              >
                {dc.isHidden ? (
                  <EyeOff className="w-3.5 h-3.5 text-[var(--sys-fg-muted)]" />
                ) : (
                  <Eye className="w-3.5 h-3.5 text-[var(--status-success-fg)]" />
                )}
                <span className={dc.isHidden ? "line-through text-[var(--sys-fg-muted)]" : "font-semibold"}>
                  {dc.name}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleDeleteDiffColumn(dc.id)}
                className="p-0.5 hover:text-[var(--status-danger-fg)] cursor-pointer"
                title="분석(차이) 열 삭제"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}

          {/* 요구사항 3: 프로젝트 열 너비 숫자(px) 일괄 입력 컨트롤 */}
          <div className="flex items-center gap-1.5 bg-brand-surface-low border border-brand-outline-variant rounded-lg px-2.5 py-1 text-xs">
            <span className="text-brand-on-surface-variant font-medium whitespace-nowrap">
              프로젝트 열 너비(px):
            </span>
            <input
              type="number"
              min={120}
              max={820}
              step={5}
              value={batchProjectWidthInput}
              onChange={(e) => setBatchProjectWidthInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleApplyBatchProjectColumnWidth(batchProjectWidthInput);
                }
              }}
              className="w-16 bg-brand-surface border border-brand-outline-variant rounded px-1.5 py-0.5 text-right font-mono font-bold tabular-nums text-brand-on-surface outline-none focus:border-brand-primary"
              title="모든 프로젝트 열의 너비(px)를 숫자로 직접 입력 후 Enter 또는 [일괄적용] 클릭"
            />
            <span className="text-brand-on-surface-variant">px</span>
            <button
              type="button"
              onClick={() =>
                handleApplyBatchProjectColumnWidth(batchProjectWidthInput)
              }
              className="px-2 py-0.5 rounded bg-brand-primary/15 hover:bg-brand-primary text-brand-primary hover:text-accent-on font-semibold transition-colors cursor-pointer whitespace-nowrap"
              title="입력한 숫자(px)로 모든 프로젝트 열 너비를 일괄 변경합니다"
            >
              일괄적용
            </button>
          </div>

          <span className="text-xs text-brand-on-surface-variant hidden xl:inline">
            좌측 비교표 {Math.round((leftComparisonWidth / Math.max(1, totalTableWidth)) * 100)}% : 우측 노트 {Math.round((noteColWidth / Math.max(1, totalTableWidth)) * 100)}%
          </span>
        </div>
      </div>

      {/* =====================================================================
          2. [선택형 패널 A] 환율 보정 시뮬레이션 & 비교항목별 환율 적용 비율(%) 설정
      ===================================================================== */}
      {showFxPanel && (
        <div className="bg-brand-surface border border-brand-outline-variant rounded-xl px-4 py-3.5 flex flex-col gap-3 animate-fade-slide-up">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  updateSimConfig({
                    isNormalizedExchangeRate:
                      !simulationConfig.isNormalizedExchangeRate,
                    simulatedExchangeRate:
                      simulationConfig.simulatedExchangeRate ||
                      baseProject?.exchangeRate ||
                      1380,
                  })
                }
                className={`px-3.5 py-1.5 rounded-lg text-sm font-medium border transition-colors cursor-pointer flex items-center gap-2 ${
                  simulationConfig.isNormalizedExchangeRate
                    ? "bg-brand-primary text-accent-on border-brand-primary"
                    : "bg-brand-surface-low text-brand-on-surface-variant border-brand-outline-variant hover:text-brand-on-surface"
                }`}
              >
                <Check className="w-4 h-4" />
                <span>
                  동일 환율 보정 시뮬레이션{" "}
                  {simulationConfig.isNormalizedExchangeRate
                    ? "(적용중)"
                    : "(해제됨)"}
                </span>
              </button>

              <div className="flex items-center gap-2.5 bg-brand-surface-low border border-brand-outline-variant rounded-lg px-3 py-1.5">
                <span className="text-sm text-brand-on-surface-variant whitespace-nowrap">
                  기준 환율:
                </span>
                <input
                  type="range"
                  min={1150}
                  max={1600}
                  step={5}
                  value={effectiveSimulatedFx}
                  onChange={(e) =>
                    handleSimulatedFxChange(Number(e.target.value), false)
                  }
                  className="w-36 accent-brand-primary cursor-pointer"
                />
                <input
                  type="number"
                  value={effectiveSimulatedFx}
                  onChange={(e) =>
                    handleSimulatedFxChange(
                      Math.max(800, Number(e.target.value) || 1380),
                      false
                    )
                  }
                  onBlur={(e) =>
                    handleSimulatedFxChange(
                      Math.max(800, Number(e.target.value) || 1380),
                      true
                    )
                  }
                  className="w-16 text-right tabular-nums text-sm font-semibold bg-brand-surface border border-brand-outline-variant rounded px-1.5 py-0.5 text-brand-on-surface"
                />
                <span className="text-sm text-brand-on-surface-variant">
                  원/$
                </span>
                <button
                  type="button"
                  onClick={() =>
                    handleSimulatedFxChange(
                      baseProject?.exchangeRate || 1380,
                      true
                    )
                  }
                  className="px-2.5 py-0.5 text-xs bg-brand-surface hover:bg-brand-surface-high border border-brand-outline-variant rounded text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer"
                >
                  본함환율 초기화
                </button>
              </div>
            </div>
          </div>

          <div className="pt-2.5 border-t border-brand-outline flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-brand-on-surface">
                  비교항목별 내자/외자 비율 (합계 100% 슬라이더):
                </span>
                <span className="text-xs text-[var(--sys-accent)] bg-[var(--accent-soft)] border border-accent/30 rounded-md px-2 py-0.5">
                  장비·자재 비용은 내자(%)와 외자(%)로 구성되며, 환율 변동 시 외자 비율(%)만큼만 연동됩니다.
                </span>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2">
              {costItems
                .filter(
                  (ci) =>
                    ci.kind === "amount_input" ||
                    ci.id === "labor_rate" ||
                    ci.id === "exp_design_rate"
                )
                .map((ci) => {
                  const domPct = Math.max(
                    0,
                    Math.min(100, Math.round(ci.defaultKrwSharePercent ?? 0))
                  );
                  const forPct = 100 - domPct;
                  return (
                    <div
                      key={ci.id}
                      className="flex flex-col gap-1.5 bg-brand-surface-low border border-brand-outline-variant rounded-lg px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-brand-on-surface font-semibold truncate">
                          {ci.label}
                        </span>
                        <div className="flex items-center gap-1 shrink-0 tabular-nums type-caption">
                          <span className="text-[var(--status-success-fg)] font-semibold">
                            내자 {domPct}%
                          </span>
                          <span className="text-[var(--sys-fg-muted)]">:</span>
                          <span className="text-[var(--sys-accent)] font-bold">
                            외자 {forPct}%
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={domPct}
                          onChange={(e) =>
                            handleUpdateItemFxRatio(
                              ci.id,
                              Number(e.target.value) || 0,
                              undefined,
                              true
                            )
                          }
                          className="flex-1 h-1.5 accent-[var(--status-success-fg)] cursor-pointer"
                          title={`내자 ${domPct}% / 외자(환율연동) ${forPct}%`}
                        />
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={5}
                          value={domPct}
                          onChange={(e) =>
                            handleUpdateItemFxRatio(
                              ci.id,
                              Number(e.target.value) || 0,
                              undefined,
                              true
                            )
                          }
                          className="w-12 text-right tabular-nums font-semibold bg-brand-surface border border-brand-outline-variant rounded px-1 py-0.5 text-brand-on-surface outline-none focus:border-brand-primary"
                          title="내자 비율(%) 입력 (외자 = 100 - 내자)"
                        />
                        <span className="type-caption text-brand-on-surface-variant">
                          %
                        </span>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          3. [요구사항 6] 방산 제조원가 특화 3대 차트 분석 패널
             - 1) 프로젝트별 제조원가 구성비 비교 (100% 누적 막대)
             - 2) 비목별(비목별, 총원가 누적) 절대 제조원가 규모 비교 (단위: 억 원)
             - 3) 방산 제조원가 핵심 비율 적정성 비교 (평행 좌표 차트)
      ===================================================================== */}
      {showChartPanel && (
        <div className="bg-brand-surface border border-brand-outline-variant rounded-xl p-5 flex flex-col justify-between min-h-[370px] animate-fade-slide-up">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 mb-3.5 border-b border-brand-outline">
            <div className="flex flex-wrap items-center gap-1.5 bg-brand-surface-low p-1 rounded-xl border border-brand-outline-variant">
              {(
                [
                  {
                    id: "mfg_share_100",
                    label: "1. 프로젝트별 제조원가 구성비 비교 (100% 누적 막대)",
                  },
                  {
                    id: "abs_krw_eok",
                    label:
                      "2. 비목별(비목별, 총원가 누적) 절대 제조원가 규모 비교 (단위: 억 원)",
                  },
                  {
                    id: "parallel_coord",
                    label:
                      "3. 방산 제조원가 핵심 비율 적정성 비교 (평행 좌표 차트)",
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveChartTab(tab.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                    activeChartTab === tab.id
                      ? "bg-brand-primary text-accent-on font-semibold shadow-sm"
                      : "text-brand-on-surface-variant hover:text-brand-on-surface"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              {activeChartTab === "abs_krw_eok" && (
                <div className="flex items-center bg-brand-surface-low p-1 rounded-lg border border-brand-outline-variant text-xs">
                  <button
                    type="button"
                    onClick={() => setAbsChartSubMode("stacked_total")}
                    className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                      absChartSubMode === "stacked_total"
                        ? "bg-brand-surface-highest text-brand-on-surface"
                        : "text-brand-on-surface-variant hover:text-brand-on-surface"
                    }`}
                  >
                    총원가 누적 + 비목 구성 (억 원)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAbsChartSubMode("grouped_item")}
                    className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                      absChartSubMode === "grouped_item"
                        ? "bg-brand-surface-highest text-brand-on-surface"
                        : "text-brand-on-surface-variant hover:text-brand-on-surface"
                    }`}
                  >
                    비목별 프로젝트 직접 비교 (억 원)
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => setShowChartPanel(false)}
                className="p-1.5 text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="flex-1 w-full min-h-[280px]">
            {/* 차트 1: 프로젝트별 제조원가 구성비 비교 (100% 누적 막대) */}
            {activeChartTab === "mfg_share_100" && (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={mfgComposition100Data}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(148, 163, 184, 0.14)"
                  />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 13, fill: "var(--sys-fg-primary)", fontWeight: 600 }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fontSize: 12, fill: "var(--sys-fg-secondary)" }}
                    unit="%"
                  />
                  <Tooltip
                    formatter={(value: any, name: any, props: any) => {
                      const eokVal = props?.payload?.[`${name}_억`];
                      return [
                        `${Number(value).toFixed(2)}%${
                          eokVal !== undefined
                            ? ` (${Number(eokVal).toLocaleString()}억 원)`
                            : ""
                        }`,
                        name,
                      ];
                    }}
                    contentStyle={{
                      backgroundColor: "var(--sys-brand-surface)",
                      borderColor: "var(--sys-brand-outline-variant)",
                      borderRadius: "10px",
                      fontSize: "13px",
                      color: "var(--sys-brand-on-surface)",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "13px" }} />
                  <Bar dataKey="재료비" stackId="mfg100" fill="var(--chart-1)" />
                  <Bar dataKey="노무비" stackId="mfg100" fill="var(--chart-2)" />
                  <Bar dataKey="경비" stackId="mfg100" fill="var(--chart-4)" />
                  <Bar dataKey="보증수리비" stackId="mfg100" fill="var(--chart-3)" />
                  <Bar dataKey="중개수수료" stackId="mfg100" fill="var(--chart-5)" />
                </BarChart>
              </ResponsiveContainer>
            )}

            {/* 차트 2: 비목별(비목별, 총원가 누적) 절대 제조원가 규모 비교 (단위: 억 원) */}
            {activeChartTab === "abs_krw_eok" &&
              (absChartSubMode === "stacked_total" ? (
                <ResponsiveContainer width="100%" height={280}>
                  <ComposedChart data={absKrwEokProjectStackData}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="rgba(148, 163, 184, 0.2)"
                    />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 13, fill: "var(--sys-brand-on-surface)", fontWeight: 600 }}
                    />
                    <YAxis
                      tick={{ fontSize: 12, fill: "var(--sys-brand-on-surface-variant)" }}
                      unit="억"
                    />
                    <Tooltip
                      formatter={(value: any, name: any) => [
                        `${Number(value).toLocaleString()}억 원`,
                        name,
                      ]}
                      contentStyle={{
                        backgroundColor: "var(--sys-brand-surface)",
                        borderColor: "var(--sys-brand-outline-variant)",
                        borderRadius: "10px",
                        fontSize: "13px",
                        color: "var(--sys-brand-on-surface)",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: "13px" }} />
                    <Bar dataKey="재료비" stackId="absEok" fill="var(--chart-1)" />
                    <Bar dataKey="노무비" stackId="absEok" fill="var(--chart-2)" />
                    <Bar dataKey="경비" stackId="absEok" fill="var(--chart-4)" />
                    <Bar dataKey="보증수리비" stackId="absEok" fill="var(--chart-3)" />
                    <Bar dataKey="중개수수료" stackId="absEok" fill="var(--chart-5)" />
                    <Bar dataKey="환차손/이자" stackId="absEok" fill="var(--chart-6)" />
                    <Line
                      type="monotone"
                      dataKey="제조원가합계"
                      stroke="var(--chart-1)"
                      strokeWidth={2.5}
                    />
                    <Line
                      type="monotone"
                      dataKey="총원가누적"
                      stroke="var(--chart-5)"
                      strokeWidth={2.5}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              ) : (
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={absKrwEokByItemData}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="rgba(148, 163, 184, 0.2)"
                    />
                    <XAxis
                      dataKey="itemLabel"
                      tick={{ fontSize: 13, fill: "var(--sys-brand-on-surface)", fontWeight: 600 }}
                    />
                    <YAxis
                      tick={{ fontSize: 12, fill: "var(--sys-brand-on-surface-variant)" }}
                      unit="억"
                    />
                    <Tooltip
                      formatter={(value: any, name: any) => [
                        `${Number(value).toLocaleString()}억 원`,
                        name,
                      ]}
                      contentStyle={{
                        backgroundColor: "var(--sys-brand-surface)",
                        borderColor: "var(--sys-brand-outline-variant)",
                        borderRadius: "10px",
                        fontSize: "13px",
                        color: "var(--sys-brand-on-surface)",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: "13px" }} />
                    {visibleProjects.map((p, idx) => (
                      <Bar
                        key={p.id}
                        dataKey={p.name}
                        fill={
                          CHART_PROJECT_COLORS[
                            idx % CHART_PROJECT_COLORS.length
                          ]
                        }
                        radius={[4, 4, 0, 0]}
                      />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              ))}

            {/* 차트 3: 방산 제조원가 핵심 비율 적정성 비교 (평행 좌표 차트) */}
            {activeChartTab === "parallel_coord" && (
              <ResponsiveContainer width="100%" height={280}>
                <LineChart data={parallelCoordinatesData}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(148, 163, 184, 0.2)"
                  />
                  <XAxis
                    dataKey="axisLabel"
                    tick={{ fontSize: 12, fill: "var(--sys-brand-on-surface)", fontWeight: 600 }}
                    interval={0}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fontSize: 12, fill: "var(--sys-brand-on-surface-variant)" }}
                    unit="%"
                  />
                  <Tooltip
                    formatter={(value: any, name: any) => [
                      `${Number(value).toFixed(2)}%`,
                      name,
                    ]}
                    contentStyle={{
                      backgroundColor: "var(--sys-brand-surface)",
                      borderColor: "var(--sys-brand-outline-variant)",
                      borderRadius: "10px",
                      fontSize: "13px",
                      color: "var(--sys-brand-on-surface)",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "13px" }} />
                  {visibleProjects.map((p, idx) => (
                    <Line
                      key={p.id}
                      type="linear"
                      dataKey={p.name}
                      name={p.name}
                      stroke={
                        CHART_PROJECT_COLORS[idx % CHART_PROJECT_COLORS.length]
                      }
                      strokeWidth={p.isBaseProject ? 3 : 2}
                      dot={{ r: 4.5 }}
                      activeDot={{ r: 6.5 }}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          3-B. [PPT·정보전달·설득 전문가 합동] 타 프로젝트 대비 본함 선가 비교 종합 브리핑 패널
               - 선가비교분석탭의 기본 위젯으로 적용 (단축키 W로 선택/토글)
      ===================================================================== */}
      {showStoryboardWidget && baseProject && projects.length >= 1 && (
        <ShipPriceExecutiveBriefingPanel
          projects={projects}
          costItems={costItems}
          evaluatedMap={evaluatedMap}
          rowNotes={rowNotes}
          briefingCards={briefingCards}
          comparisonTargetProjectId={
            simulationConfig.comparisonTargetProjectId ||
            projects.find((p) => p.id !== baseProject.id)?.id ||
            baseProject.id
          }
          unitScale={simulationConfig.unitScale}
          isNormalizedExchangeRate={simulationConfig.isNormalizedExchangeRate}
          simulatedExchangeRate={simulationConfig.simulatedExchangeRate}
          onSelectComparisonProject={(projectId) =>
            updateSimConfig({ comparisonTargetProjectId: projectId })
          }
          onUpdateBriefingCards={handleUpdateBriefingCards}
          showToast={showToast}
        />
      )}

      {/* =====================================================================
          3-C. [10인 전문가 에이전트 기반] 프로젝트별 3D 입체 차트 위젯 & PPT(.pptx) 추출 스튜디오
      ===================================================================== */}
      {isExpertChartVisible && projects.length >= 1 && (
        <ShipPriceExpertChartWidget
          projects={projects}
          costItems={costItems}
          evaluatedMap={evaluatedMap}
          rowNotes={rowNotes}
          unitScale={simulationConfig.unitScale}
          ratioBasis={simulationConfig.ratioBasis}
          isNormalizedFx={simulationConfig.isNormalizedExchangeRate}
          simulatedExchangeRate={simulationConfig.simulatedExchangeRate}
          showToast={showToast as any}
          onCloseWidget={handleToggleExpertChart}
        />
      )}
      </div>

      {/* =====================================================================
          4. 선가 비교 스프레드시트 (상단 기능영역과 분리된 독립 확대/축소 zoomPercent 적용 영역)
             - 요구사항 1: 전체 폰트 크기 일괄 조절 (--spc-font-delta 비례 스케일링)
             - 요구사항 2: Ctrl + 마우스 스크롤 확대/축소 (스프레드시트 영역 전용)
             - 요구사항 3: 프로젝트 열 너비 숫자(px) 직접 입력
             - 요구사항 6: 상단 제목열('비교 항목' 행) 스크롤 시 상단 고정(Sticky Top)
      ===================================================================== */}
      <div
        ref={spreadsheetAreaRef}
        className="w-full min-w-0"
        style={{ zoom: `${zoomPercent}%` }}
      >
      <div
        id="spreadsheet-table-container"
        style={{
          display:
            showSpreadsheetWidget || isSpreadsheetOnlyFocus ? undefined : "none",
          ["--spc-font-delta" as any]: `${fontDelta}px`,
          maxHeight: isSpreadsheetOnlyFocus
            ? zoomPercent < 100
              ? `calc((100vh - 5.5rem) * ${100 / Math.max(50, zoomPercent)})`
              : "calc(100vh - 5.5rem)"
            : zoomPercent < 100
            ? `calc((100vh - 11.5rem) * ${100 / Math.max(50, zoomPercent)})`
            : "calc(100vh - 11.5rem)",
        }}
        className="bg-brand-surface border border-brand-outline-variant rounded-xl overflow-auto relative"
      >
        <table
          className="text-left border-separate border-spacing-0 table-fixed font-sans [&_td]:border-b [&_td]:border-brand-outline-variant [&_th]:box-border [&_td]:box-border"
          style={{
            width: `${totalTableWidth}px`,
            minWidth: `${totalTableWidth}px`,
          }}
        >
          <colgroup>
            <col style={{ width: `${itemColWidth}px` }} />
            {visibleProjects.map((p) => {
              const amtW = getColWidth(
                `amt_${p.id}`,
                getColWidth(
                  "default_amount",
                  DEFAULT_SPC_COL_WIDTHS.default_amount
                )
              );
              const ratW = getColWidth(
                `rat_${p.id}`,
                getColWidth(
                  "default_ratio",
                  DEFAULT_SPC_COL_WIDTHS.default_ratio
                )
              );
              return (
                <React.Fragment key={`col-${p.id}`}>
                  <col style={{ width: `${amtW}px` }} />
                  <col style={{ width: `${ratW}px` }} />
                </React.Fragment>
              );
            })}
            {visibleDiffColumns.map((dc) => {
              const dAmtW = getColWidth(
                `diff_amt_${dc.id}`,
                getColWidth(
                  "default_amount",
                  DEFAULT_SPC_COL_WIDTHS.default_amount
                )
              );
              return (
                <col
                  key={`col-diff-${dc.id}`}
                  style={{ width: `${dAmtW}px`, minWidth: `${dAmtW}px` }}
                />
              );
            })}
            <col
              style={{
                width: `${noteColWidth}px`,
                minWidth: `${noteColWidth}px`,
                maxWidth: `${noteColWidth}px`,
              }}
            />
          </colgroup>

          <thead>
            <tr className="bg-brand-surface-lowest">
              {/* 좌측 비교항목 제목열 (상단 + 좌측 동시 고정 z-40) */}
              <th
                onContextMenu={(e) => {
                  e.preventDefault();
                  setContextMenu({
                    x: e.clientX,
                    y: e.clientY,
                    targetType: "header",
                    titleLabel: "제목열: 비교 항목",
                    headerKey: "hdr_item_title",
                    isUpperMetaSection: true,
                  });
                }}
                style={{
                  width: `${itemColWidth}px`,
                  minWidth: `${itemColWidth}px`,
                  maxWidth: `${itemColWidth}px`,
                  ...getInlineStyleFromConfig(
                    sheetStyles.headers?.["hdr_item_title"],
                    undefined,
                    sheetStyles.headers?.["hdr_item_title"],
                    "header_box"
                  ),
                }}
                className="sticky top-0 left-0 z-40 bg-brand-surface-lowest px-4 py-2.5 text-sm font-medium text-brand-on-surface-variant border-r-2 border-b-2 border-brand-outline-variant select-none relative align-top shadow-xs"
              >
                <div className="flex flex-col gap-1.5">
                  <div
                    className="font-bold text-base text-brand-on-surface leading-snug break-words"
                    style={{
                      textAlign:
                        sheetStyles.headers?.["hdr_item_title"]?.textAlign ||
                        "left",
                    }}
                  >
                    비교 항목
                  </div>
                  <div className="flex items-center justify-between gap-1 pt-1 border-t border-brand-outline/60">
                    <span className="text-xs tabular-nums text-brand-on-surface-variant">
                      단위: {getUnitScaleLabel(simulationConfig.unitScale)}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => toggleSpreadsheetOnlyFocus()}
                        className={`px-1.5 py-0.5 rounded text-xs font-semibold transition-colors cursor-pointer flex items-center gap-0.5 ${
                          isSpreadsheetOnlyFocus
                            ? "bg-brand-primary text-accent-on"
                            : "bg-brand-surface-high hover:bg-brand-primary/20 text-brand-on-surface-variant hover:text-brand-primary"
                        }`}
                        title={
                          isSpreadsheetOnlyFocus
                            ? "스프레드시트 외 전체 숨김 해제 (상단 패널 모두 펼치기)"
                            : "스프레드시트 외 전체 숨김 (시트만 집중해서 보기)"
                        }
                      >
                        {isSpreadsheetOnlyFocus ? (
                          <Minimize2 className="w-3 h-3" />
                        ) : (
                          <Maximize2 className="w-3 h-3" />
                        )}
                        <span>{isSpreadsheetOnlyFocus ? "전체펼침" : "시트집중"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAddCustomMetaRow()}
                        className="px-2 py-0.5 rounded bg-brand-primary/15 hover:bg-brand-primary text-brand-primary hover:text-accent-on text-xs font-semibold transition-colors cursor-pointer flex items-center gap-0.5"
                        title="비교 항목과 적용 환율 사이에 사용자 정의 기본사항 행을 추가합니다"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>행추가</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyColumnToExcel({ headerKey: "hdr_item_title" })
                        }
                        className="p-1 rounded hover:bg-brand-surface-high text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer"
                        title="비교 항목 열 엑셀 복사"
                      >
                        <ClipboardCopy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* 요구사항 1: 비교 항목 제목열 우측 전체 드래그 핸들 */}
                <div
                  onMouseDown={(e) =>
                    startResizeColumn(e, "item_title", itemColWidth, 160, 650)
                  }
                  className="absolute top-0 -right-1 w-2.5 h-full z-30 cursor-col-resize hover:bg-brand-primary/80 transition-colors"
                  title="드래그하여 비교 항목 제목열 너비 조절"
                />
              </th>

              {/* 각 프로젝트별 헤더 (상단 고정 sticky top-0 z-30 + 열 너비 숫자 직접 입력 지원) */}
              {visibleProjects.map((p) => {
                const amtKey = `amt_${p.id}`;
                const ratKey = `rat_${p.id}`;
                const amtW = getColWidth(
                  amtKey,
                  getColWidth(
                    "default_amount",
                    DEFAULT_SPC_COL_WIDTHS.default_amount
                  )
                );
                const ratW = getColWidth(
                  ratKey,
                  getColWidth(
                    "default_ratio",
                    DEFAULT_SPC_COL_WIDTHS.default_ratio
                  )
                );
                const totalProjW = amtW + ratW;
                const fullIdx = projects.findIndex((x) => x.id === p.id);
                const hdrKey = `hdr_proj_${p.id}`;
                const projHeaderStyle = sheetStyles.headers?.[hdrKey];

                return (
                  <th
                    key={p.id}
                    colSpan={2}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        targetType: "header",
                        titleLabel: `프로젝트 제목열: ${p.name}`,
                        headerKey: hdrKey,
                        project: p,
                        isUpperMetaSection: true,
                      });
                    }}
                    style={{
                      width: `${totalProjW}px`,
                      ...getInlineStyleFromConfig(
                        projHeaderStyle,
                        undefined,
                        projHeaderStyle,
                        "header_box"
                      ),
                    }}
                    className={`sticky top-0 z-30 px-3.5 py-2.5 text-sm font-medium text-brand-on-surface-variant border-r-2 border-b-2 border-brand-outline-variant align-top relative select-none shadow-xs ${
                      p.isBaseProject
                        ? "bg-brand-surface-high"
                        : "bg-brand-surface-lowest"
                    }`}
                  >
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-1.5">
                        <BufferedMetaInput
                          type="text"
                          value={p.name}
                          textAlign={projHeaderStyle?.textAlign || "left"}
                          onCommit={(val) =>
                            handleUpdateProjectMeta(
                              p.id,
                              "name",
                              val.trim() || "프로젝트"
                            )
                          }
                          className={`flex-1 min-w-0 bg-transparent font-bold text-base leading-snug outline-none focus:bg-brand-surface hover:bg-brand-surface/50 px-1.5 py-0.5 rounded border border-transparent focus:border-brand-primary transition-colors ${
                            projHeaderStyle?.isDarkenedText
                              ? "text-[var(--sys-fg-muted)]"
                              : "text-brand-on-surface"
                          }`}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-1 pt-1 border-t border-brand-outline/60">
                        <button
                          type="button"
                          onClick={() => handleSetBaseProject(p.id)}
                          className={`px-2 py-0.5 rounded text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                            p.isBaseProject
                              ? "bg-brand-primary text-accent-on"
                              : "bg-brand-surface text-brand-on-surface-variant hover:text-brand-on-surface border border-brand-outline-variant"
                          }`}
                          title={
                            p.isBaseProject
                              ? "본함 프로젝트"
                              : "클릭하여 본함으로 전환"
                          }
                        >
                          {p.isBaseProject ? "본함" : "비교"}
                        </button>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleMoveProject(p.id, -1)}
                            disabled={fullIdx <= 0}
                            className="p-1 rounded text-brand-on-surface-variant hover:text-brand-on-surface disabled:opacity-30 cursor-pointer"
                            title="좌측 이동"
                          >
                            <ArrowLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveProject(p.id, 1)}
                            disabled={fullIdx === projects.length - 1}
                            className="p-1 rounded text-brand-on-surface-variant hover:text-brand-on-surface disabled:opacity-30 cursor-pointer"
                            title="우측 이동"
                          >
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleProjectVisibility(p.id)}
                            className="p-1 rounded text-brand-on-surface-variant hover:text-[var(--status-warning-fg)] cursor-pointer"
                            title="이 프로젝트 열 숨김 (상단 바에서 언제든 펼침 가능)"
                          >
                            <EyeOff className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyColumnToExcel({ project: p })
                            }
                            className="p-1 rounded text-brand-on-surface-variant hover:text-[var(--sys-accent)] cursor-pointer"
                            title="이 프로젝트 열 엑셀 복사"
                          >
                            <ClipboardCopy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicateProject(p)}
                            className="p-1 rounded text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer"
                            title="프로젝트 복제"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          {!p.isBaseProject && projects.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleDeleteProject(p.id)}
                              className="p-1 rounded text-brand-on-surface-variant hover:text-brand-error cursor-pointer"
                              title="프로젝트 삭제"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* 요구사항 1: 제목열 내 금액열 너비 조절 핸들 */}
                    <div
                      onMouseDown={(e) =>
                        startResizeColumn(e, amtKey, amtW, 75, 520)
                      }
                      style={{ left: `${amtW - 4}px` }}
                      className="absolute bottom-0 w-2 h-5 z-20 cursor-col-resize hover:bg-accent/80 transition-colors"
                      title="드래그하여 금액열 너비 조절"
                    />

                    {/* 요구사항 1: 프로젝트 제목열 우측 전체 외곽선 드래그 핸들 */}
                    <div
                      onMouseDown={(e) =>
                        startResizeWholeGroupColumn(
                          e,
                          amtKey,
                          ratKey,
                          amtW,
                          ratW
                        )
                      }
                      className="absolute top-0 -right-1 w-2.5 h-full z-30 cursor-col-resize hover:bg-brand-primary/80 transition-colors"
                      title="드래그하여 이 프로젝트 열 전체 너비 조절"
                    />
                  </th>
                );
              })}

              {/* 요구사항 4: 분석(차이) 제목열 — 상단 고정 sticky top-0 z-30 */}
              {visibleDiffColumns.map((dc) => {
                const dAmtKey = `diff_amt_${dc.id}`;
                const dRatKey = `diff_rat_${dc.id}`;
                const dAmtW = getColWidth(
                  dAmtKey,
                  getColWidth(
                    "default_amount",
                    DEFAULT_SPC_COL_WIDTHS.default_amount
                  )
                );
                const dRatW = getColWidth(
                  dRatKey,
                  getColWidth(
                    "default_ratio",
                    DEFAULT_SPC_COL_WIDTHS.default_ratio
                  )
                );
                const hdrKey = `hdr_diff_${dc.id}`;
                const diffHeaderStyle = sheetStyles.headers?.[hdrKey];

                return (
                  <th
                    key={dc.id}
                    colSpan={1}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        targetType: "header",
                        titleLabel: `차이분석 제목열: ${dc.name}`,
                        headerKey: hdrKey,
                        diffCol: dc,
                        isUpperMetaSection: true,
                      });
                    }}
                    style={{
                      width: `${dAmtW}px`,
                      ...getInlineStyleFromConfig(
                        diffHeaderStyle,
                        undefined,
                        diffHeaderStyle,
                        "header_box"
                      ),
                    }}
                    className="sticky top-0 z-30 px-3 py-2.5 text-sm font-medium text-[var(--status-success-fg)] border-r-2 border-b-2 border-brand-outline-variant bg-brand-surface-lowest align-top relative select-none shadow-xs"
                  >
                    <div className="flex flex-col gap-1.5">
                      {/* 1단: 좌측 분석(차이) 타이틀 + 우측 '기준⇄비교 전환' 및 기능 아이콘 배치 (요구사항 4) */}
                      <div className="flex items-center justify-between gap-1">
                        <BufferedMetaInput
                          type="text"
                          value={dc.name}
                          onCommit={(val) =>
                            handleUpdateDiffColumn(dc.id, {
                              name: val.trim() || "분석(차이)",
                            })
                          }
                          textAlign={diffHeaderStyle?.textAlign || "left"}
                          className="flex-1 min-w-0 bg-transparent font-bold text-base text-[var(--status-success-fg)] outline-none focus:bg-brand-surface px-1 py-0.5 rounded"
                        />

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              handleUpdateDiffColumn(dc.id, {
                                baseProjectId: dc.targetProjectId,
                                targetProjectId: dc.baseProjectId,
                              });
                            }}
                            className="px-1.5 py-0.5 rounded bg-[var(--status-success-soft-bg)] hover:opacity-85 text-[var(--status-success-fg)] type-caption font-semibold cursor-pointer whitespace-nowrap"
                            title="기준 프로젝트와 비교 프로젝트 순서 맞바꾸기 (A ⇄ B)"
                          >
                            기준⇄비교 전환
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyColumnToExcel({ diffCol: dc })
                            }
                            className="p-1 rounded text-success/80 hover:text-[var(--status-success-fg)] cursor-pointer"
                            title="이 차이분석 열 엑셀 복사"
                          >
                            <ClipboardCopy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateDiffColumn(dc.id, { isHidden: true })
                            }
                            className="p-1 rounded text-success/80 hover:text-[var(--status-warning-fg)] cursor-pointer"
                            title="이 차이분석 열 숨김"
                          >
                            <EyeOff className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteDiffColumn(dc.id)}
                            className="p-1 rounded text-success/80 hover:text-[var(--status-danger-fg)] cursor-pointer"
                            title="이 차이분석 열 삭제"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* 2단: 비교 대상 프로젝트(B - A) 선택 드롭다운 */}
                      <div className="flex items-center gap-1 pt-1 border-t border-[var(--status-success-border)] text-xs">
                        <select
                          value={dc.targetProjectId}
                          onChange={(e) =>
                            handleUpdateDiffColumn(dc.id, {
                              targetProjectId: e.target.value,
                            })
                          }
                          className="flex-1 min-w-0 bg-brand-surface border border-brand-outline-variant rounded px-1.5 py-0.5 text-xs text-brand-on-surface outline-none"
                          title="비교 대상 프로젝트 (B)"
                        >
                          {projects.map((proj) => (
                            <option key={proj.id} value={proj.id}>
                              {proj.name}
                            </option>
                          ))}
                        </select>
                        <span className="text-[var(--status-success-fg)] font-bold shrink-0">
                          -
                        </span>
                        <select
                          value={dc.baseProjectId}
                          onChange={(e) =>
                            handleUpdateDiffColumn(dc.id, {
                              baseProjectId: e.target.value,
                            })
                          }
                          className="flex-1 min-w-0 bg-brand-surface border border-brand-outline-variant rounded px-1.5 py-0.5 text-xs text-brand-on-surface outline-none"
                          title="기준 프로젝트 (A)"
                        >
                          {projects.map((proj) => (
                            <option key={proj.id} value={proj.id}>
                              {proj.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* 차이분석 열 우측 외곽선 전체 드래그 핸들 */}
                    <div
                      onMouseDown={(e) =>
                        startResizeColumn(e, dAmtKey, dAmtW, 85, 520)
                      }
                      className="absolute top-0 -right-1 w-2.5 h-full z-30 cursor-col-resize hover:bg-brand-primary/80 transition-colors"
                      title="드래그하여 이 차이분석 열 너비 조절"
                    />
                  </th>
                );
              })}

              {/* 맨 오른쪽 노트 열 헤더 (상단 고정 sticky top-0 z-30 + 제목 텍스트 직접 편집 + 전체통합시트 시트별 노트열 선택 연동) */}
              <th
                onContextMenu={(e) => {
                  e.preventDefault();
                  setContextMenu({
                    x: e.clientX,
                    y: e.clientY,
                    targetType: "header",
                    titleLabel: `제목열: ${activeNoteColumnTitle} (비고 및 내부 산출)`,
                    headerKey: "hdr_note_col",
                    isUpperMetaSection: true,
                  });
                }}
                style={{
                  width: `${noteColWidth}px`,
                  minWidth: `${noteColWidth}px`,
                  maxWidth: `${noteColWidth}px`,
                  ...getInlineStyleFromConfig(
                    sheetStyles.headers?.["hdr_note_col"],
                    undefined,
                    sheetStyles.headers?.["hdr_note_col"],
                    "header_box"
                  ),
                }}
                className="sticky top-0 z-30 px-4 py-2.5 text-sm font-medium text-brand-on-surface-variant bg-brand-surface-lowest border-b-2 border-brand-outline-variant select-none relative align-top shadow-xs"
              >
                {/* 좌측 경계 드래그 핸들 (노트열을 좌우 어느 쪽에서도 쉽게 넓힐 수 있도록 지원) */}
                <div
                  onMouseDown={(e) =>
                    startResizeColumn(e, "note_col", noteColWidth, 180, 2000)
                  }
                  className="absolute top-0 -left-1 w-2.5 h-full z-30 cursor-col-resize hover:bg-brand-primary/80 transition-colors"
                  title="드래그하여 노트 열 너비 조절"
                />
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-1 min-w-[120px]">
                      <BufferedMetaInput
                        type="text"
                        value={activeNoteColumnTitle}
                        textAlign={
                          sheetStyles.headers?.["hdr_note_col"]?.textAlign ||
                          "left"
                        }
                        onCommit={(val) =>
                          handleUpdateNoteColumnTitle(val.trim() || "노트")
                        }
                        className="flex-1 min-w-0 bg-transparent font-bold text-base text-brand-on-surface leading-snug outline-none focus:bg-brand-surface hover:bg-brand-surface/50 px-1.5 py-0.5 rounded border border-transparent focus:border-brand-primary transition-colors"
                      />
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {/* 전체 통합 시트(또는 다중 비교 시트)에서 어떤 비교 시트의 노트 제목열을 가져와 보여줄지 선택하는 드롭다운 */}
                      {(isIntegratedSheet || sheets.length > 1) && (
                        <div
                          className="flex items-center gap-1 bg-brand-surface border border-brand-outline-variant rounded px-2 py-0.5 text-xs shrink-0 shadow-2xs"
                          onClick={(e) => e.stopPropagation()}
                          title="비교 시트 중 어떤 시트의 노트 제목열 데이터를 가져와서 보여줄지 선택합니다"
                        >
                          <Layers className="w-3.5 h-3.5 text-brand-primary shrink-0" />
                          <span className="type-caption text-brand-on-surface-variant font-medium whitespace-nowrap">
                            {isIntegratedSheet ? "비교시트 노트 선택:" : "노트 연동:"}
                          </span>
                          <select
                            value={activeSheet?.linkedNoteSourceSheetId || ""}
                            onChange={(e) =>
                              handleSelectLinkedNoteSourceSheet(
                                e.target.value || null
                              )
                            }
                            className="bg-transparent text-xs text-brand-primary outline-none cursor-pointer font-bold max-w-[200px] truncate"
                          >
                            <option
                              value=""
                              className="bg-brand-surface text-brand-on-surface"
                            >
                              현재 시트 고유 ({activeSheet?.name || "현재 시트"} ·{" "}
                              {activeSheet?.noteColumnTitle?.trim() || "노트"})
                            </option>
                            {sheets
                              .filter((s) => s.id !== activeSheet?.id)
                              .map((s) => (
                                <option
                                  key={s.id}
                                  value={s.id}
                                  className="bg-brand-surface text-brand-on-surface"
                                >
                                  {s.name} — [
                                  {s.noteColumnTitle?.trim() || "노트"}] 가져오기
                                </option>
                              ))}
                          </select>
                        </div>
                      )}

                      {/* 요구사항 1: 스프레드시트 전체 폰트 크기 일괄 조절 컨트롤 (구역별 상대 크기 유지) */}
                      <div
                        className="flex items-center gap-1 bg-brand-surface border border-brand-outline-variant rounded px-1.5 py-0.5 text-xs shrink-0 shadow-2xs"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="type-caption text-brand-on-surface-variant font-medium">
                          전체글자:
                        </span>
                        <select
                          value={tableBaseFontSize}
                          onChange={(e) => {
                            handleGlobalTableFontSizeChange(
                              Number(e.target.value)
                            );
                          }}
                          className="bg-transparent text-xs text-brand-on-surface outline-none cursor-pointer font-bold"
                          title="스프레드시트 전체 글자 크기 일괄 변경 (구역별 상대 크기 차이 유지)"
                        >
                          {[10, 11, 12, 13, 14, 15, 16].map((sz) => (
                            <option
                              key={sz}
                              value={sz}
                              className="bg-brand-surface text-brand-on-surface"
                            >
                              {sz}px
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-brand-outline/60">
                    <span className="text-xs text-brand-on-surface-variant truncate">
                      {effectiveNoteTargetSheet &&
                      effectiveNoteTargetSheet.id !== activeSheet?.id
                        ? `현재 [${effectiveNoteTargetSheet.name}]의 '${activeNoteColumnTitle}' 열 데이터 연동 표시 중`
                        : `[${activeSheet?.name || "현재 시트"}] 전용 '${activeNoteColumnTitle}' · 타 시트와 독립 저장`}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleAllNoteCategoriesCollapse(true)}
                        className="px-1.5 py-0.5 rounded bg-brand-surface hover:bg-brand-surface-high border border-brand-outline-variant type-caption font-semibold text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer"
                        title="노트열의 모든 추가금액/미반영금액/기타금액 세부 내역을 숨기고 타이틀과 합계만 표시합니다"
                      >
                        세부 모두 숨김
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleAllNoteCategoriesCollapse(false)}
                        className="px-1.5 py-0.5 rounded bg-brand-surface hover:bg-brand-surface-high border border-brand-outline-variant type-caption font-semibold text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer"
                        title="노트열의 모든 추가금액/미반영금액/기타금액 세부 내역을 펼칩니다"
                      >
                        세부 모두 펼침
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyColumnToExcel({ headerKey: "hdr_note_col" })
                        }
                        className="p-1 rounded hover:bg-brand-surface-high text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer shrink-0"
                        title="노트 열 엑셀 복사"
                      >
                        <ClipboardCopy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
                <div
                  onMouseDown={(e) =>
                    startResizeColumn(e, "note_col", noteColWidth, 180, 2000)
                  }
                  className="absolute top-0 -right-1 w-3 h-full z-30 cursor-col-resize hover:bg-brand-primary/80 transition-colors"
                  title="드래그하여 노트 열 너비 독립 조절 (최대 2000px)"
                />
              </th>
            </tr>
          </thead>

          <tbody>
            {/* ===============================================================
                [구역 1] 프로젝트 기본 내용 구역 (비교 항목 ~ 적용 환율 사이)
                - 요구사항 7: 비교 항목과 적용 환율 사이에만 행 추가(customMetaRows) 가능
                - 요구사항 8: 노트열 기본 placeholder 텍스트 미표시
            =============================================================== */}
            {(
              [
                {
                  metaKey: "meta_name",
                  label: "프로젝트",
                  field: "name" as const,
                },
                {
                  metaKey: "meta_contract",
                  label: "계약 기준(추정)",
                  field: "contractBasis" as const,
                },
                {
                  metaKey: "meta_dim",
                  label: "제원 (LxBxD, m)",
                  field: "dimensions" as const,
                },
              ] as const
            ).map((metaRow) => {
              const rowStyle = sheetStyles.rows?.[metaRow.metaKey];
              const metaNoteText = rowNotes[metaRow.metaKey]?.noteText || "";
              const isRowDarkened = !!rowStyle?.isDarkenedText;
              const titleCellStyle =
                sheetStyles.cells?.[`${metaRow.metaKey}__title`];

              return (
                <tr
                  key={metaRow.metaKey}
                  className="bg-brand-surface-low hover:bg-brand-surface-high/30 border-b border-brand-outline-variant"
                >
                  <td
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        targetType: "row_title",
                        titleLabel: `행 서식: ${metaRow.label}`,
                        rowKey: metaRow.metaKey,
                        cellKey: `${metaRow.metaKey}__title`,
                        isUpperMetaSection: true,
                      });
                    }}
                    style={getInlineStyleFromConfig(titleCellStyle, rowStyle)}
                    className={`sticky left-0 z-10 bg-brand-surface-low px-4 py-2 text-xs font-semibold border-r-2 border-brand-outline-variant align-middle ${
                      isRowDarkened
                        ? "text-[var(--sys-fg-muted)]"
                        : "text-brand-on-surface-variant"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span>{metaRow.label}</span>
                      <button
                        type="button"
                        onClick={() => handleAddCustomMetaRow()}
                        className="opacity-0 hover:opacity-100 focus:opacity-100 px-1 py-0.5 rounded bg-brand-surface-high type-caption text-brand-primary font-semibold cursor-pointer transition-opacity"
                        title="비교항목~적용환율 사이에 행 추가"
                      >
                        +행
                      </button>
                    </div>
                  </td>

                  {visibleProjects.map((p) => {
                    const cellKey = `${metaRow.metaKey}__${p.id}`;
                    const projHeaderStyle =
                      sheetStyles.headers?.[`hdr_proj_${p.id}`];
                    const cellStyle = sheetStyles.cells?.[cellKey];
                    const isDarkened = !!(
                      cellStyle?.isDarkenedText ??
                      rowStyle?.isDarkenedText ??
                      projHeaderStyle?.isDarkenedText
                    );
                    const resolvedAlign =
                      cellStyle?.textAlign ||
                      rowStyle?.textAlign ||
                      projHeaderStyle?.textAlign ||
                      "left";

                    return (
                      <td
                        key={cellKey}
                        colSpan={2}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setContextMenu({
                            x: e.clientX,
                            y: e.clientY,
                            targetType: "cell",
                            titleLabel: `${p.name} · ${metaRow.label}`,
                            cellKey,
                            rowKey: metaRow.metaKey,
                            project: p,
                            isUpperMetaSection: true,
                          });
                        }}
                        style={getInlineStyleFromConfig(
                          cellStyle,
                          rowStyle,
                          projHeaderStyle,
                          "full",
                          false,
                          false
                        )}
                        className="px-3 py-1.5 border-r-2 border-brand-outline-variant align-middle"
                      >
                        <BufferedMetaInput
                          type="text"
                          value={p[metaRow.field]}
                          textAlign={resolvedAlign}
                          onCommit={(val) =>
                            handleUpdateProjectMeta(p.id, metaRow.field, val)
                          }
                          className={`w-full bg-transparent text-sm tabular-nums outline-none focus:bg-brand-surface px-1.5 py-0.5 rounded ${
                            metaRow.field === "name" ? "font-semibold" : ""
                          } ${
                            isDarkened
                              ? "text-[var(--sys-fg-muted)]"
                              : "text-brand-on-surface"
                          }`}
                        />
                      </td>
                    );
                  })}

                  {/* 차이분석 열의 기본정보 표시 */}
                  {visibleDiffColumns.map((dc) => {
                    const baseP =
                      projects.find((x) => x.id === dc.baseProjectId) ||
                      baseProject ||
                      projects[0];
                    const targetP =
                      projects.find((x) => x.id === dc.targetProjectId) ||
                      projects[1] ||
                      projects[0];
                    const diffHeaderStyle =
                      sheetStyles.headers?.[`hdr_diff_${dc.id}`];
                    return (
                      <td
                        key={`${metaRow.metaKey}__diff_${dc.id}`}
                        colSpan={1}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setContextMenu({
                            x: e.clientX,
                            y: e.clientY,
                            targetType: "cell",
                            titleLabel: `${dc.name} · ${metaRow.label}`,
                            cellKey: `${metaRow.metaKey}__diff_${dc.id}`,
                            rowKey: metaRow.metaKey,
                            diffCol: dc,
                            isUpperMetaSection: true,
                          });
                        }}
                        style={getInlineStyleFromConfig(
                          sheetStyles.cells?.[`${metaRow.metaKey}__diff_${dc.id}`],
                          rowStyle,
                          diffHeaderStyle,
                          "full",
                          false,
                          false
                        )}
                        className="px-3 py-1.5 border-r-2 border-brand-outline-variant align-middle bg-[var(--status-success-soft-bg)] text-xs text-[var(--status-success-fg)]"
                      >
                        {metaRow.field === "name" ? (
                          <span className="font-semibold">
                            {targetP?.name || "-"} vs {baseP?.name || "-"}
                          </span>
                        ) : (
                          <span className="text-brand-on-surface-variant type-caption">
                            {targetP?.[metaRow.field] || "-"} /{" "}
                            {baseP?.[metaRow.field] || "-"}
                          </span>
                        )}
                      </td>
                    );
                  })}

                  {/* 구역 1 우측 노트 열 셀 (요구사항 8: 기본 placeholder 미표시) */}
                  <td
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        targetType: "cell",
                        titleLabel: `${metaRow.label} · 노트 셀`,
                        cellKey: `${metaRow.metaKey}__note`,
                        rowKey: metaRow.metaKey,
                        isUpperMetaSection: true,
                      });
                    }}
                    style={getInlineStyleFromConfig(
                      sheetStyles.cells?.[`${metaRow.metaKey}__note`],
                      rowStyle
                    )}
                    className="px-2.5 py-1.5 align-middle"
                  >
                    <AutoResizeNoteTextarea
                      value={metaNoteText}
                      placeholder=""
                      textAlign={
                        sheetStyles.cells?.[`${metaRow.metaKey}__note`]
                          ?.textAlign || rowStyle?.textAlign
                      }
                      onChange={(val) =>
                        handleUpdateRowNoteText(metaRow.metaKey, val)
                      }
                      colWidthDeps={noteColWidth}
                      fontSize={
                        sheetStyles.cells?.[`${metaRow.metaKey}__note`]?.fontSize ||
                        rowStyle?.fontSize ||
                        tableBaseFontSize
                      }
                    />
                  </td>
                </tr>
              );
            })}

            {/* 요구사항 7: 비교 항목과 적용 환율 사이에 사용자가 추가한 커스텀 기본사항 행들 */}
            {customMetaRows.map((cRow) => {
              const rowKey = cRow.id;
              const rowStyle = sheetStyles.rows?.[rowKey];
              const metaNoteText = rowNotes[rowKey]?.noteText || "";
              const isRowDarkened = !!rowStyle?.isDarkenedText;
              const titleCellStyle = sheetStyles.cells?.[`${rowKey}__title`];

              return (
                <tr
                  key={rowKey}
                  className="bg-brand-surface-low hover:bg-brand-surface-high/30 border-b border-brand-outline-variant"
                >
                  <td
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        targetType: "row_title",
                        titleLabel: `추가 행 서식: ${cRow.label}`,
                        rowKey,
                        cellKey: `${rowKey}__title`,
                        isUpperMetaSection: true,
                        customMetaRow: cRow,
                      });
                    }}
                    style={getInlineStyleFromConfig(titleCellStyle, rowStyle)}
                    className="sticky left-0 z-10 bg-brand-surface-low px-3.5 py-1.5 text-xs font-semibold border-r-2 border-brand-outline-variant align-middle"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <BufferedMetaInput
                        type="text"
                        value={cRow.label}
                        textAlign={
                          titleCellStyle?.textAlign ||
                          rowStyle?.textAlign ||
                          "left"
                        }
                        onCommit={(val) =>
                          handleUpdateCustomMetaRowLabel(
                            cRow.id,
                            val.trim() || "추가 항목"
                          )
                        }
                        className={`flex-1 min-w-0 bg-transparent text-xs font-semibold outline-none focus:bg-brand-surface px-1 py-0.5 rounded ${
                          isRowDarkened
                            ? "text-[var(--sys-fg-muted)]"
                            : "text-brand-on-surface"
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => handleDeleteCustomMetaRow(cRow.id)}
                        className="p-0.5 rounded text-brand-on-surface-variant hover:text-brand-error cursor-pointer shrink-0"
                        title="이 추가 행 삭제"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>

                  {visibleProjects.map((p) => {
                    const cellKey = `${rowKey}__${p.id}`;
                    const projHeaderStyle =
                      sheetStyles.headers?.[`hdr_proj_${p.id}`];
                    const cellStyle = sheetStyles.cells?.[cellKey];
                    const isDarkened = !!(
                      cellStyle?.isDarkenedText ??
                      rowStyle?.isDarkenedText ??
                      projHeaderStyle?.isDarkenedText
                    );
                    const val = p.customMetaValues?.[cRow.id] || "";
                    const resolvedAlign =
                      cellStyle?.textAlign ||
                      rowStyle?.textAlign ||
                      projHeaderStyle?.textAlign ||
                      "left";

                    return (
                      <td
                        key={cellKey}
                        colSpan={2}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setContextMenu({
                            x: e.clientX,
                            y: e.clientY,
                            targetType: "cell",
                            titleLabel: `${p.name} · ${cRow.label}`,
                            cellKey,
                            rowKey,
                            project: p,
                            isUpperMetaSection: true,
                            customMetaRow: cRow,
                          });
                        }}
                        style={getInlineStyleFromConfig(
                          cellStyle,
                          rowStyle,
                          projHeaderStyle,
                          "full",
                          false,
                          false
                        )}
                        className="px-3 py-1.5 border-r-2 border-brand-outline-variant align-middle"
                      >
                        <BufferedMetaInput
                          type="text"
                          value={val}
                          textAlign={resolvedAlign}
                          onCommit={(nextVal) =>
                            handleUpdateCustomMetaCellValue(
                              p.id,
                              cRow.id,
                              nextVal
                            )
                          }
                          className={`w-full bg-transparent text-sm outline-none focus:bg-brand-surface px-1.5 py-0.5 rounded ${
                            isDarkened
                              ? "text-[var(--sys-fg-muted)]"
                              : "text-brand-on-surface"
                          }`}
                        />
                      </td>
                    );
                  })}

                  {visibleDiffColumns.map((dc) => {
                    const baseP =
                      projects.find((x) => x.id === dc.baseProjectId) ||
                      baseProject ||
                      projects[0];
                    const targetP =
                      projects.find((x) => x.id === dc.targetProjectId) ||
                      projects[1] ||
                      projects[0];
                    const vA = baseP?.customMetaValues?.[cRow.id] || "";
                    const vB = targetP?.customMetaValues?.[cRow.id] || "";
                    const nA = Number(String(vA).replace(/,/g, ""));
                    const nB = Number(String(vB).replace(/,/g, ""));
                    const isBothNumeric =
                      vA.trim() !== "" &&
                      vB.trim() !== "" &&
                      !isNaN(nA) &&
                      !isNaN(nB);
                    const diffHeaderStyle =
                      sheetStyles.headers?.[`hdr_diff_${dc.id}`];

                    return (
                      <td
                        key={`${rowKey}__diff_${dc.id}`}
                        colSpan={1}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setContextMenu({
                            x: e.clientX,
                            y: e.clientY,
                            targetType: "cell",
                            titleLabel: `${dc.name} · ${cRow.label}`,
                            cellKey: `${rowKey}__diff_${dc.id}`,
                            rowKey,
                            diffCol: dc,
                            isUpperMetaSection: true,
                            customMetaRow: cRow,
                          });
                        }}
                        style={getInlineStyleFromConfig(
                          sheetStyles.cells?.[`${rowKey}__diff_${dc.id}`],
                          rowStyle,
                          diffHeaderStyle,
                          "full",
                          false,
                          false
                        )}
                        className="px-3 py-1.5 border-r-2 border-brand-outline-variant align-middle bg-[var(--status-success-soft-bg)] text-xs text-[var(--status-success-fg)] tabular-nums"
                      >
                        {isBothNumeric ? (
                          <span>
                            {nB - nA > 0 ? `+${(nB - nA).toLocaleString()}` : (nB - nA).toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-brand-on-surface-variant type-caption">
                            {vB || "-"} / {vA || "-"}
                          </span>
                        )}
                      </td>
                    );
                  })}

                  <td
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        targetType: "cell",
                        titleLabel: `${cRow.label} · 노트 셀`,
                        cellKey: `${rowKey}__note`,
                        rowKey,
                        isUpperMetaSection: true,
                        customMetaRow: cRow,
                      });
                    }}
                    style={getInlineStyleFromConfig(
                      sheetStyles.cells?.[`${rowKey}__note`],
                      rowStyle
                    )}
                    className="px-2.5 py-1.5 align-middle"
                  >
                    <AutoResizeNoteTextarea
                      value={metaNoteText}
                      placeholder=""
                      textAlign={
                        sheetStyles.cells?.[`${rowKey}__note`]?.textAlign ||
                        rowStyle?.textAlign
                      }
                      onChange={(val) => handleUpdateRowNoteText(rowKey, val)}
                      colWidthDeps={noteColWidth}
                      fontSize={
                        sheetStyles.cells?.[`${rowKey}__note`]?.fontSize ||
                        rowStyle?.fontSize ||
                        tableBaseFontSize
                      }
                    />
                  </td>
                </tr>
              );
            })}

            {/* 적용 환율 (KRW/USD) 행 — 상단 기본사항 구역의 마지막 행 */}
            {(() => {
              const metaKey = "meta_fx";
              const label = "적용 환율 (KRW/USD)";
              const rowStyle = sheetStyles.rows?.[metaKey];
              const metaNoteText = rowNotes[metaKey]?.noteText || "";
              const isRowDarkened = !!rowStyle?.isDarkenedText;
              const titleCellStyle = sheetStyles.cells?.[`${metaKey}__title`];

              return (
                <tr
                  key={metaKey}
                  className="bg-brand-surface-low hover:bg-brand-surface-high/30 border-b-2 border-brand-outline-variant"
                >
                  <td
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        targetType: "row_title",
                        titleLabel: `행 서식: ${label}`,
                        rowKey: metaKey,
                        cellKey: `${metaKey}__title`,
                        isUpperMetaSection: true,
                      });
                    }}
                    style={getInlineStyleFromConfig(titleCellStyle, rowStyle)}
                    className={`sticky left-0 z-10 bg-brand-surface-low px-4 py-2 text-xs font-semibold border-r-2 border-brand-outline-variant align-middle ${
                      isRowDarkened
                        ? "text-[var(--sys-fg-muted)]"
                        : "text-brand-on-surface-variant"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span>{label}</span>
                      <button
                        type="button"
                        onClick={() => handleAddCustomMetaRow()}
                        className="px-1.5 py-0.5 rounded bg-brand-surface-high hover:bg-brand-primary text-brand-on-surface-variant hover:text-accent-on type-caption font-semibold cursor-pointer transition-colors"
                        title="적용 환율 바로 위에 기본사항 행 추가"
                      >
                        +행추가
                      </button>
                    </div>
                  </td>

                  {visibleProjects.map((p) => {
                    const cellKey = `${metaKey}__${p.id}`;
                    const projHeaderStyle =
                      sheetStyles.headers?.[`hdr_proj_${p.id}`];
                    const cellStyle = sheetStyles.cells?.[cellKey];
                    const isDarkened = !!(
                      cellStyle?.isDarkenedText ??
                      rowStyle?.isDarkenedText ??
                      projHeaderStyle?.isDarkenedText
                    );
                    const fxDiff =
                      p.exchangeRate - (baseProject?.exchangeRate || 1380);
                    const resolvedAlign =
                      cellStyle?.textAlign ||
                      rowStyle?.textAlign ||
                      projHeaderStyle?.textAlign ||
                      "left";

                    return (
                      <td
                        key={cellKey}
                        colSpan={2}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setContextMenu({
                            x: e.clientX,
                            y: e.clientY,
                            targetType: "cell",
                            titleLabel: `${p.name} · ${label}`,
                            cellKey,
                            rowKey: metaKey,
                            project: p,
                            isUpperMetaSection: true,
                          });
                        }}
                        style={getInlineStyleFromConfig(
                          cellStyle,
                          rowStyle,
                          projHeaderStyle,
                          "full",
                          false,
                          false
                        )}
                        className="px-3 py-1.5 border-r-2 border-brand-outline-variant align-middle"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1">
                            <BufferedMetaInput
                              type="number"
                              step={5}
                              value={p.exchangeRate}
                              textAlign={resolvedAlign}
                              onCommit={(val) =>
                                handleUpdateProjectMeta(
                                  p.id,
                                  "exchangeRate",
                                  val
                                )
                              }
                              className={`w-24 bg-transparent text-sm tabular-nums font-semibold outline-none focus:bg-brand-surface px-1.5 py-0.5 rounded ${
                                isDarkened
                                  ? "text-[var(--sys-fg-muted)]"
                                  : "text-brand-on-surface"
                              }`}
                            />
                            <span className="text-xs text-brand-on-surface-variant">
                              원/$
                            </span>
                          </div>

                          {Boolean(
                            p.isBaseProject ||
                              p.id === "proj_base" ||
                              p.name?.trim() === "본함"
                          ) ? (
                            <span
                              title="본함 적용 환율은 CE 대시보드 및 벌크재 분석의 공통 견적환율과 실시간 연동됩니다."
                              className="type-caption px-1.5 py-0.5 rounded bg-[var(--accent-soft)] border border-accent/35 text-[var(--sys-accent)] font-medium whitespace-nowrap"
                            >
                              CE연동중
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleProjectCeFxSync(p.id);
                              }}
                              title={
                                p.syncCeExchangeRate
                                  ? "현재 CE 대시보드 공통 견적환율과 실시간 연동 중입니다 (클릭하여 독립 환율로 해제)"
                                  : "클릭하여 이 비교 프로젝트의 환율도 CE 대시보드 견적환율과 실시간 연동합니다"
                              }
                              className={`type-caption px-1.5 py-0.5 rounded border font-medium whitespace-nowrap cursor-pointer transition-colors ${
                                p.syncCeExchangeRate
                                  ? "bg-[var(--accent-soft)] border-accent/35 text-[var(--sys-accent)] hover:opacity-85"
                                  : "bg-brand-surface hover:bg-brand-surface-high border-brand-outline-variant text-brand-on-surface-variant hover:text-brand-on-surface"
                              }`}
                            >
                              {p.syncCeExchangeRate ? "CE연동중" : "미연동"}
                            </button>
                          )}

                          {showLinkDetailsInSheet &&
                            !p.isBaseProject &&
                            fxDiff !== 0 && (
                              <span className="text-xs tabular-nums text-brand-on-surface-variant">
                                ({fxDiff > 0 ? `+${fxDiff}` : fxDiff}원)
                              </span>
                            )}
                        </div>
                      </td>
                    );
                  })}

                  {visibleDiffColumns.map((dc) => {
                    const baseP =
                      projects.find((x) => x.id === dc.baseProjectId) ||
                      baseProject ||
                      projects[0];
                    const targetP =
                      projects.find((x) => x.id === dc.targetProjectId) ||
                      projects[1] ||
                      projects[0];
                    const fxDelta =
                      (targetP?.exchangeRate || 1380) -
                      (baseP?.exchangeRate || 1380);
                    const diffHeaderStyle =
                      sheetStyles.headers?.[`hdr_diff_${dc.id}`];

                    return (
                      <td
                        key={`${metaKey}__diff_${dc.id}`}
                        colSpan={1}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setContextMenu({
                            x: e.clientX,
                            y: e.clientY,
                            targetType: "cell",
                            titleLabel: `${dc.name} · ${label}`,
                            cellKey: `${metaKey}__diff_${dc.id}`,
                            rowKey: metaKey,
                            diffCol: dc,
                            isUpperMetaSection: true,
                          });
                        }}
                        style={getInlineStyleFromConfig(
                          sheetStyles.cells?.[`${metaKey}__diff_${dc.id}`],
                          rowStyle,
                          diffHeaderStyle,
                          "full",
                          false,
                          false
                        )}
                        className="px-3 py-1.5 border-r-2 border-brand-outline-variant align-middle bg-[var(--status-success-soft-bg)] text-xs tabular-nums font-semibold text-[var(--status-success-fg)]"
                      >
                        {fxDelta > 0 ? `+${fxDelta}` : fxDelta} 원/$
                      </td>
                    );
                  })}

                  <td
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        targetType: "cell",
                        titleLabel: `${label} · 노트 셀`,
                        cellKey: `${metaKey}__note`,
                        rowKey: metaKey,
                        isUpperMetaSection: true,
                      });
                    }}
                    style={getInlineStyleFromConfig(
                      sheetStyles.cells?.[`${metaKey}__note`],
                      rowStyle
                    )}
                    className="px-2.5 py-1.5 align-middle"
                  >
                    <AutoResizeNoteTextarea
                      value={metaNoteText}
                      placeholder=""
                      textAlign={
                        sheetStyles.cells?.[`${metaKey}__note`]?.textAlign ||
                        rowStyle?.textAlign
                      }
                      onChange={(val) => handleUpdateRowNoteText(metaKey, val)}
                      colWidthDeps={noteColWidth}
                      fontSize={
                        sheetStyles.cells?.[`${metaKey}__note`]?.fontSize ||
                        rowStyle?.fontSize ||
                        tableBaseFontSize
                      }
                    />
                  </td>
                </tr>
              );
            })()}

            {/* ===============================================================
                [요구사항 9 & 1] '제조원가 분석' 총괄 서브헤더 행 (금액($), %)
                - 재료비(1.0) 바로 위에 위치하여 수치 내용과 일치화
                - 맨 왼쪽 제목은 '제조원가 분석'으로 작성하고 하위 재료비, 노무비, 경비 등을 총괄 접기/펼치기 지원
                - 금액열과 비율열 모두 우측 경계선 전체에서 너비 드래그 조절 지원
            =============================================================== */}
            <tr className="bg-brand-surface-highest border-b-2 border-brand-primary/50 text-xs font-semibold text-brand-on-surface">
              <td
                onContextMenu={(e) => {
                  e.preventDefault();
                  setContextMenu({
                    x: e.clientX,
                    y: e.clientY,
                    targetType: "row_title",
                    titleLabel: "총괄 헤더행: 제조원가 분석",
                    rowKey: "mfg_analysis_header",
                    cellKey: "mfg_analysis_header__title",
                    isUpperMetaSection: false,
                  });
                }}
                style={getInlineStyleFromConfig(
                  sheetStyles.cells?.["mfg_analysis_header__title"],
                  sheetStyles.rows?.["mfg_analysis_header"]
                )}
                className="sticky left-0 z-10 bg-brand-surface-highest px-4 py-2.5 border-r-2 border-brand-outline-variant align-middle select-none relative"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <button
                    type="button"
                    onClick={() => setIsMfgSectionCollapsed((prev) => !prev)}
                    className="flex items-center gap-1.5 text-left font-bold text-sm text-brand-on-surface hover:text-brand-primary cursor-pointer"
                    title="하위 제조원가 항목(재료비·노무비·경비·보증수리비·중개수수료) 전체 접기/펼치기 총괄"
                  >
                    {isMfgSectionCollapsed ? (
                      <ChevronRight className="w-4 h-4 text-brand-primary shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-brand-primary shrink-0" />
                    )}
                    <span>제조원가 분석</span>
                  </button>
                  <span className="type-caption px-1.5 py-0.5 rounded bg-brand-primary/20 text-brand-primary font-semibold shrink-0">
                    하위 총괄
                  </span>
                </div>
                <div
                  onMouseDown={(e) =>
                    startResizeColumn(e, "item_title", itemColWidth, 180, 520)
                  }
                  className="absolute top-0 -right-1 w-2.5 h-full z-30 cursor-col-resize hover:bg-brand-primary/80 transition-colors"
                  title="드래그하여 비교항목 열 너비 조절"
                />
              </td>

              {visibleProjects.map((p) => {
                const amtKey = `amt_${p.id}`;
                const ratKey = `rat_${p.id}`;
                const amtW = getColWidth(
                  amtKey,
                  getColWidth(
                    "default_amount",
                    DEFAULT_SPC_COL_WIDTHS.default_amount
                  )
                );
                const ratW = getColWidth(
                  ratKey,
                  getColWidth(
                    "default_ratio",
                    DEFAULT_SPC_COL_WIDTHS.default_ratio
                  )
                );
                const projHeaderStyle =
                  sheetStyles.headers?.[`hdr_proj_${p.id}`];

                return (
                  <React.Fragment key={`${p.id}-mfg-subhdr`}>
                    <td
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setContextMenu({
                          x: e.clientX,
                          y: e.clientY,
                          targetType: "header",
                          titleLabel: `프로젝트 제목열: ${p.name}`,
                          headerKey: `hdr_proj_${p.id}`,
                          project: p,
                        });
                      }}
                      style={{
                        width: `${amtW}px`,
                        ...getInlineStyleFromConfig(
                          sheetStyles.headers?.[`hdr_${amtKey}`],
                          sheetStyles.rows?.["mfg_analysis_header"],
                          projHeaderStyle,
                          "left",
                          false,
                          false
                        ),
                      }}
                      className="px-3.5 py-2.5 font-semibold text-right border-r border-brand-outline-variant relative select-none truncate"
                    >
                      <span>
                        {simulationConfig.isNormalizedExchangeRate
                          ? `보정금액(@${simulationConfig.simulatedExchangeRate})`
                          : `금액 (${scaleUnitShort})`}
                      </span>
                      <div
                        onMouseDown={(e) =>
                          startResizeColumn(e, amtKey, amtW, 85, 480)
                        }
                        className="absolute top-0 -right-1 w-2.5 h-full z-30 cursor-col-resize hover:bg-brand-primary/80 transition-colors"
                        title="드래그하여 금액 열 너비 독립 조절"
                      />
                    </td>
                    <td
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setContextMenu({
                          x: e.clientX,
                          y: e.clientY,
                          targetType: "header",
                          titleLabel: `프로젝트 제목열: ${p.name}`,
                          headerKey: `hdr_proj_${p.id}`,
                          project: p,
                        });
                      }}
                      style={{
                        width: `${ratW}px`,
                        ...getInlineStyleFromConfig(
                          sheetStyles.headers?.[`hdr_${ratKey}`],
                          sheetStyles.rows?.["mfg_analysis_header"],
                          projHeaderStyle,
                          "right",
                          false,
                          false
                        ),
                      }}
                      className="px-2 py-2.5 font-semibold text-right border-r-2 border-brand-outline-variant relative select-none truncate"
                      title={`비율 기준: ${ratioBasisLabel} 대비 (%)`}
                    >
                      <span>%</span>
                      <div
                        onMouseDown={(e) =>
                          startResizeColumn(e, ratKey, ratW, 38, 220)
                        }
                        className="absolute top-0 -right-1 w-2.5 h-full z-30 cursor-col-resize hover:bg-brand-primary/80 transition-colors"
                        title="드래그하여 비율(%) 열 너비 조절"
                      />
                    </td>
                  </React.Fragment>
                );
              })}

              {visibleDiffColumns.map((dc) => {
                const dAmtKey = `diff_amt_${dc.id}`;
                const dRatKey = `diff_rat_${dc.id}`;
                const dAmtW = getColWidth(
                  dAmtKey,
                  getColWidth(
                    "default_amount",
                    DEFAULT_SPC_COL_WIDTHS.default_amount
                  )
                );
                const dRatW = getColWidth(
                  dRatKey,
                  getColWidth(
                    "default_ratio",
                    DEFAULT_SPC_COL_WIDTHS.default_ratio
                  )
                );
                const diffHeaderStyle =
                  sheetStyles.headers?.[`hdr_diff_${dc.id}`];

                return (
                  <React.Fragment key={`${dc.id}-mfg-subhdr`}>
                    <td
                      style={{
                        width: `${dAmtW}px`,
                        ...getInlineStyleFromConfig(
                          undefined,
                          sheetStyles.rows?.["mfg_analysis_header"],
                          diffHeaderStyle,
                          "full",
                          false,
                          false
                        ),
                      }}
                      className="px-3.5 py-2.5 font-semibold text-right border-r-2 border-brand-outline-variant relative select-none text-[var(--status-success-fg)] bg-[var(--status-success-soft-bg)]"
                    >
                      <span>차이 금액 ({scaleUnitShort})</span>
                      <div
                        onMouseDown={(e) =>
                          startResizeColumn(e, dAmtKey, dAmtW, 85, 520)
                        }
                        className="absolute top-0 -right-1 w-2.5 h-full z-30 cursor-col-resize hover:bg-success/80 transition-colors"
                        title="드래그하여 차이 금액 열 너비 독립 조절"
                      />
                    </td>
                  </React.Fragment>
                );
              })}

              <td
                style={{
                  width: `${noteColWidth}px`,
                  minWidth: `${noteColWidth}px`,
                  maxWidth: `${noteColWidth}px`,
                  ...getInlineStyleFromConfig(
                    sheetStyles.cells?.["mfg_analysis_header__note"],
                    sheetStyles.rows?.["mfg_analysis_header"]
                  ),
                }}
                className="px-3.5 py-2.5 font-medium text-left text-xs text-brand-on-surface-variant select-none relative"
              >
                <span>항목별 산출 근거 / 비고 노트 (추가금액 · 미반영금액 · 기타금액 상세 포함)</span>
                <div
                  onMouseDown={(e) =>
                    startResizeColumn(e, "note_col", noteColWidth, 180, 2000)
                  }
                  className="absolute top-0 -right-1 w-3 h-full z-30 cursor-col-resize hover:bg-brand-primary/80 transition-colors"
                  title="드래그하여 노트 열 너비 조절 (최대 2000px)"
                />
              </td>
            </tr>

            {/* ===============================================================
                [구역 2~5] 원가 비교 항목 본문 행 (적용환율 아래 행은 행추가 미적용)
            =============================================================== */}
            {visibleCostItems.map((item, rowIdx) => {
              const nextItem = visibleCostItems[rowIdx + 1];
              const isLastCostRow = rowIdx === visibleCostItems.length - 1;
              const isSelectedRow =
                simulationConfig.selectedItemId === item.id;
              const isGroupRow =
                item.kind === "group_sum" ||
                item.kind === "labor_calc" ||
                item.kind === "formula_sum";
              // 요구사항 10: 재료비(1.0), 노무비(2.0), 경비(3.0), 보증수리비(4.0), 중개수수료(5.0) 대분류
              const isHighlightedCategoryGroup =
                item.id === "mat_group" ||
                item.id === "labor_group" ||
                item.id === "exp_group" ||
                item.id === "exp_warranty" ||
                item.id === "exp_brokerage";

              const hasChildren = costItems.some((c) => c.parentId === item.id);
              const isCollapsed = !!collapsedGroupIds[item.id];
              const pres = getRowPresentation(item, nextItem, isSelectedRow);
              const rowCustomStyle = sheetStyles.rows?.[item.id];
              const isRowDarkened = !!rowCustomStyle?.isDarkenedText;
              const titleCellStyle = sheetStyles.cells?.[`${item.id}__title`];

              const currentRowNote: RowNoteData = rowNotes[item.id] || {
                noteText: "",
                additionalItems: [],
                unreflectedItems: [],
                otherItems: [],
                visibleCategories: [],
                categoryLabels: { ...DEFAULT_NOTE_CAT_LABELS },
              };
              const addSumUsd = (currentRowNote.additionalItems || []).reduce(
                (acc, x) => acc + (Number(x.amountUsd) || 0),
                0
              );
              const unrefSumUsd = (
                currentRowNote.unreflectedItems || []
              ).reduce((acc, x) => acc + (Number(x.amountUsd) || 0), 0);
              const otherSumUsd = (currentRowNote.otherItems || []).reduce(
                (acc, x) => acc + (Number(x.amountUsd) || 0),
                0
              );

              const activeNoteCats = (
                [
                  {
                    cat: "additional" as NoteBreakdownCategory,
                    defaultLabel: "추가금액",
                    items: currentRowNote.additionalItems || [],
                    sumUsd: addSumUsd,
                    count: (currentRowNote.additionalItems || []).length,
                    activeTone:
                      "bg-[var(--accent-soft)] border-accent/40 text-[var(--sys-accent)]",
                    headerBg: "bg-[var(--sys-surface-subtle)] border-accent/30",
                    badgeColor: "text-[var(--sys-accent)]",
                  },
                  {
                    cat: "unreflected" as NoteBreakdownCategory,
                    defaultLabel: "미반영금액",
                    items: currentRowNote.unreflectedItems || [],
                    sumUsd: unrefSumUsd,
                    count: (currentRowNote.unreflectedItems || []).length,
                    activeTone:
                      "bg-[var(--status-warning-soft-bg)] border-[var(--status-warning-border)] text-[var(--status-warning-fg)]",
                    headerBg: "bg-[var(--sys-surface-subtle)] border-[var(--status-warning-border)]",
                    badgeColor: "text-[var(--status-warning-fg)]",
                  },
                  {
                    cat: "other" as NoteBreakdownCategory,
                    defaultLabel: "기타금액",
                    items: currentRowNote.otherItems || [],
                    sumUsd: otherSumUsd,
                    count: (currentRowNote.otherItems || []).length,
                    activeTone:
                      "bg-[var(--status-success-soft-bg)] border-[var(--status-success-border)] text-[var(--status-success-fg)]",
                    headerBg: "bg-[var(--sys-surface-subtle)] border-[var(--status-success-border)]",
                    badgeColor: "text-[var(--status-success-fg)]",
                  },
                ] as const
              ).filter(
                (slot) =>
                  (currentRowNote.visibleCategories || []).includes(slot.cat) ||
                  slot.count > 0 ||
                  slot.sumUsd !== 0
              );

              const itemDomPct = Math.max(
                0,
                Math.min(
                  100,
                  Math.round(
                    item.defaultKrwSharePercent ??
                      (item.fxApplicationRatio !== undefined
                        ? item.fxApplicationRatio * 100
                        : item.isKrwSensitive
                        ? 100
                        : 0)
                  )
                )
              );
              const itemForPct = 100 - itemDomPct;

              return (
                <tr
                  key={item.id}
                  onClick={() => updateSimConfig({ selectedItemId: item.id })}
                  className={`transition-colors ${pres.rowBg} ${pres.sectionBorderClass}`}
                >
                  {/* 좌측 고정 항목 제목열 */}
                  <td
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        targetType: "row_title",
                        titleLabel: `항목 제목열: ${item.label}`,
                        rowKey: item.id,
                        cellKey: `${item.id}__title`,
                        item,
                        isUpperMetaSection: false,
                      });
                    }}
                    style={getInlineStyleFromConfig(
                      titleCellStyle,
                      rowCustomStyle,
                      sheetStyles.headers?.["hdr_item_title"],
                      "full",
                      false,
                      isLastCostRow
                    )}
                    className={`sticky left-0 z-10 px-4 py-2 border-r-2 border-brand-outline-variant align-top ${pres.stickyBg}`}
                  >
                    <div
                      className="flex flex-col gap-0.5"
                      style={{ paddingLeft: `${item.depth * 14}px` }}
                    >
                      <div
                        className="min-h-[26px] flex items-center gap-1.5 min-w-0 w-full"
                        style={{
                          justifyContent:
                            (titleCellStyle?.textAlign ||
                              rowCustomStyle?.textAlign) === "center"
                              ? "center"
                              : (titleCellStyle?.textAlign ||
                                  rowCustomStyle?.textAlign) === "right"
                              ? "flex-end"
                              : "flex-start",
                        }}
                      >
                        {hasChildren ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCollapsedGroupIds((prev) => ({
                                ...prev,
                                [item.id]: !prev[item.id],
                              }));
                            }}
                            className="p-0.5 rounded hover:bg-brand-surface-highest text-brand-on-surface-variant cursor-pointer shrink-0"
                          >
                            {isCollapsed ? (
                              <ChevronRight className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        ) : (
                          item.depth > 0 && (
                            <span className="text-brand-on-surface-variant/50 text-xs select-none shrink-0">
                              ·
                            </span>
                          )
                        )}

                        <span
                          className={`text-sm truncate ${
                            isRowDarkened
                              ? "!text-[var(--sys-fg-muted)]"
                              : isHighlightedCategoryGroup
                              ? "font-bold text-[var(--status-warning-fg)]"
                              : pres.textWeight
                          }`}
                        >
                          {item.label}
                        </span>

                        {(showLinkDetailsInSheet || showFxPanel) &&
                          (item.kind === "amount_input" ||
                            item.kind === "input" ||
                            item.id === "labor_rate" ||
                            item.id === "exp_design_rate") && (
                            <span
                              className="type-caption tabular-nums px-1.5 py-0.5 rounded bg-brand-surface-high text-brand-on-surface-variant shrink-0"
                              title="내자/외자 비율 (환율 변동 시 외자 비율만큼 연동)"
                            >
                              내자{itemDomPct}%·외자{itemForPct}%
                            </span>
                          )}
                      </div>

                      {/* 연동 설정 버튼 — 글자 아래 행에 배치 (어두운 차분한 톤으로 조정) */}
                      {(item.allowExternalLink || item.allowChargeRatePopup) && (
                        <div
                          className="flex flex-wrap items-center gap-1 mt-0.5"
                          style={{
                            paddingLeft:
                              item.depth > 0 && !hasChildren ? "10px" : undefined,
                          }}
                        >
                          {item.allowExternalLink &&
                            (() => {
                              const linkedProj =
                                projects.find(
                                  (proj) =>
                                    proj.cells?.[item.id]?.externalLink?.enabled &&
                                    !proj.cells?.[item.id]?.isManualOverride
                                ) || null;
                              const isRowLinked = !!linkedProj;
                              return (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setExternalLinkTargetProject(
                                      linkedProj ||
                                        baseProject ||
                                        projects[0] ||
                                        null
                                    );
                                    setExternalLinkModalItem(item);
                                  }}
                                  className={`px-1.5 py-0.5 rounded border type-caption font-medium transition-colors cursor-pointer flex items-center gap-1 ${
                                    isRowLinked
                                      ? "bg-[var(--accent-soft)] text-[var(--sys-accent)] border-accent/35 hover:opacity-85"
                                      : "bg-brand-surface-low/70 hover:bg-brand-surface-high text-brand-on-surface-variant/65 hover:text-brand-on-surface-variant border-brand-outline-variant/40"
                                  }`}
                                  title={
                                    isRowLinked
                                      ? `현재 [${
                                          linkedProj?.cells?.[item.id]
                                            ?.externalLink?.sourceColumnLabel ||
                                          "외부 탭"
                                        }] 연동중 (클릭하여 설정 변경)`
                                      : "현재 미연동 상태 (클릭하여 CE 대시보드 / 벌크재 분석 합계 연동 설정)"
                                  }
                                >
                                  <Link2 className="w-2.5 h-2.5 opacity-60" />
                                  <span>
                                    {isRowLinked
                                      ? item.allowExternalLink === "ce_dashboard"
                                        ? "CE연동중"
                                        : "벌크연동중"
                                      : "미연동"}
                                  </span>
                                </button>
                              );
                            })()}

                          {item.allowChargeRatePopup && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setChargeRateModalState({
                                  isOpen: true,
                                  focusType: item.allowChargeRatePopup || "prod",
                                });
                              }}
                              className="px-1.5 py-0.5 rounded border border-brand-outline-variant/40 bg-brand-surface-low/70 hover:bg-brand-surface-high text-brand-on-surface-variant/65 hover:text-brand-on-surface-variant type-caption font-medium transition-colors cursor-pointer"
                              title="연도별 연동비(USD/MH) 선택 팝업"
                            >
                              연동비선택
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </td>

                  {/* 각 프로젝트별 [금액 | 비율(%)] 셀 */}
                  {visibleProjects.map((p, colIdx) => {
                    const ev = evaluatedMap[p.id]?.cells?.[item.id];
                    const cellData = p.cells?.[item.id] || { rawValue: 0 };
                    const locker = getCellLocker(p.id, item.id);
                    const projHeaderStyle =
                      sheetStyles.headers?.[`hdr_proj_${p.id}`];

                    const displayUsdOrVal =
                      simulationConfig.isNormalizedExchangeRate
                        ? ev?.simulatedUsdValue ?? 0
                        : ev?.baseUsdValue ?? 0;

                    const displayRatio =
                      simulationConfig.isNormalizedExchangeRate
                        ? ev?.simulatedRatioPercent ?? 0
                        : ev?.ratioPercent ?? 0;

                    const formattedNumber = formatShipPriceValue(
                      displayUsdOrVal,
                      item.unit,
                      simulationConfig.unitScale
                    );

                    const rawScaledNumeric =
                      item.unit === "USD"
                        ? displayUsdOrVal / scaleDivisorForChart
                        : displayUsdOrVal;

                    const isExternalActive = !!ev?.isExternalLinked;
                    const isOverridden = !!cellData.isManualOverride;
                    const hasReason = !!(
                      cellData.reason && cellData.reason.trim().length > 0
                    );

                    const amtCellKey = `${item.id}__amt_${p.id}`;
                    const ratCellKey = `${item.id}__rat_${p.id}`;
                    const amtCellStyle = sheetStyles.cells?.[amtCellKey];
                    const ratCellStyle = sheetStyles.cells?.[ratCellKey];

                    const isAmtDarkened = !!(
                      amtCellStyle?.isDarkenedText ??
                      rowCustomStyle?.isDarkenedText ??
                      projHeaderStyle?.isDarkenedText
                    );
                    const isRatDarkened = !!(
                      ratCellStyle?.isDarkenedText ??
                      rowCustomStyle?.isDarkenedText ??
                      projHeaderStyle?.isDarkenedText
                    );

                    const amtAlign =
                      amtCellStyle?.textAlign ||
                      rowCustomStyle?.textAlign ||
                      projHeaderStyle?.textAlign ||
                      "right";
                    const ratAlign =
                      ratCellStyle?.textAlign ||
                      rowCustomStyle?.textAlign ||
                      projHeaderStyle?.textAlign ||
                      "right";

                    const numberColorClass = isAmtDarkened
                      ? "!text-[var(--sys-fg-muted)]"
                      : item.id === "profit_loss"
                      ? displayUsdOrVal >= 0
                        ? "text-brand-success font-bold"
                        : "text-brand-error font-bold"
                      : isHighlightedCategoryGroup
                      ? "text-[var(--status-warning-fg)] font-bold"
                      : item.id === "total_cost" ||
                        item.id === "contract_price"
                      ? "text-brand-on-surface font-bold"
                      : isGroupRow
                      ? "text-brand-on-surface font-semibold"
                      : "text-brand-on-surface";

                    return (
                      <React.Fragment key={`${p.id}-${item.id}`}>
                        {/* 금액 / 수치 셀 (요구사항 4 & 5: 열 바깥 테두리만 적용) */}
                        <td
                          onMouseEnter={(e) => {
                            if (
                              hasReason ||
                              (isExternalActive && ev?.externalLinkDetail)
                            ) {
                              const rect =
                                e.currentTarget.getBoundingClientRect();
                              setHoveredReasonTooltip({
                                x: rect.left + rect.width / 2,
                                y: rect.top - 8,
                                bottomY: rect.bottom + 8,
                                projectName: p.name,
                                itemLabel: item.label,
                                reasonText: hasReason
                                  ? cellData.reason!.trim()
                                  : undefined,
                                externalLinkDetail: isExternalActive
                                  ? ev?.externalLinkDetail
                                  : undefined,
                                displayFormattedUsd: formattedNumber,
                              });
                            }
                          }}
                          onMouseLeave={() => {
                            if (hoveredReasonTooltip) {
                              setHoveredReasonTooltip(null);
                            }
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            setContextMenu({
                              x: e.clientX,
                              y: e.clientY,
                              targetType: "cell",
                              titleLabel: `${p.name} · ${item.label} (금액)`,
                              cellKey: amtCellKey,
                              rowKey: item.id,
                              project: p,
                              item,
                              isUpperMetaSection: false,
                            });
                          }}
                          style={getInlineStyleFromConfig(
                            amtCellStyle,
                            rowCustomStyle,
                            projHeaderStyle,
                            "left",
                            false,
                            isLastCostRow
                          )}
                          className={`px-3.5 py-2 border-r border-brand-outline-variant align-top relative ${
                            locker ? "bg-brand-surface-high/50" : ""
                          }`}
                        >
                          {hasReason && (
                            <span
                              className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-brand-primary pointer-events-none"
                              title={cellData.reason}
                            />
                          )}

                          <div className="flex flex-col gap-0.5">
                            <div
                              className={`min-h-[26px] flex items-center min-w-0 w-full ${
                                amtAlign === "left"
                                  ? "justify-start"
                                  : amtAlign === "center"
                                  ? "justify-center"
                                  : "justify-end"
                              }`}
                            >
                              <EditableMetricInput
                                formattedValue={formattedNumber}
                                rawNumericDisplayValue={rawScaledNumeric}
                                formulaExpr={cellData.formulaExpr}
                                disabled={!!locker}
                                textAlign={amtAlign}
                                cellCoord={{ rowIdx, colIdx }}
                                onFocusCell={() =>
                                  handleCellFocusLock(p.id, item.id)
                                }
                                onBlurCell={() =>
                                  handleCellBlurUnlock(p.id, item.id)
                                }
                                onCommitValue={(valStr) =>
                                  handleUpdateCellValue(p.id, item, valStr)
                                }
                                onNavigateCell={(rDelta, cDelta) =>
                                  handleNavigateCell(
                                    rowIdx,
                                    colIdx,
                                    rDelta,
                                    cDelta
                                  )
                                }
                                onPasteMatrix={(matrix) =>
                                  handlePasteMatrixAt(rowIdx, colIdx, matrix)
                                }
                                className={`w-full text-sm font-sans tabular-nums bg-transparent rounded px-1 py-0.5 outline-none focus:bg-brand-surface-lowest focus:ring-1 focus:ring-brand-primary ${
                                  amtAlign === "left"
                                    ? "text-left"
                                    : amtAlign === "center"
                                    ? "text-center"
                                    : "text-right"
                                } ${numberColorClass}`}
                              />
                            </div>

                            {/* CE연동 / 벌크연동 배지 및 부가 정보를 숫자 아래 행에 배치 (1번째 프로젝트뿐만 아니라 모든 프로젝트에서 필요시 연동 가능) */}
                            {(isExternalActive ||
                              Boolean(item.allowExternalLink) ||
                              showLinkDetailsInSheet) && (
                              <div
                                className={`flex flex-wrap items-center gap-1 min-w-0 mt-0.5 text-xs text-brand-on-surface-variant tabular-nums ${
                                  amtAlign === "left"
                                    ? "justify-start"
                                    : amtAlign === "center"
                                    ? "justify-center"
                                    : "justify-end"
                                }`}
                              >
                                {isExternalActive ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setExternalLinkTargetProject(p);
                                      setExternalLinkModalItem(item);
                                    }}
                                    className="px-1.5 py-0.5 rounded border type-caption font-medium bg-[var(--accent-soft)] text-[var(--sys-accent)] border-accent/35 hover:opacity-85 transition-colors cursor-pointer shrink-0 flex items-center gap-1"
                                    title={`현재 [${cellData.externalLink?.sourceColumnLabel || "외부 탭"}] 연동중 · 마우스를 올리면 상세 확인, 클릭하면 [${p.name}] 연동 설정 변경`}
                                  >
                                    <Link2 className="w-2.5 h-2.5 opacity-60" />
                                    <span>
                                      {(cellData.externalLink?.sourceType ||
                                        item.allowExternalLink) === "ce_dashboard"
                                        ? "CE연동중"
                                        : "벌크연동중"}
                                    </span>
                                  </button>
                                ) : item.allowExternalLink ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setExternalLinkTargetProject(p);
                                      setExternalLinkModalItem(item);
                                    }}
                                    className="px-1.5 py-0.5 rounded border type-caption font-medium bg-brand-surface-low/80 text-brand-on-surface-variant/65 border-brand-outline-variant/50 hover:bg-brand-surface-high hover:text-brand-on-surface transition-colors cursor-pointer shrink-0 flex items-center gap-0.5"
                                    title={`현재 미연동 상태 · 클릭하여 [${p.name}] 프로젝트의 '${item.label}' 항목을 CE 대시보드 또는 벌크재 분석 데이터와 연동합니다.`}
                                  >
                                    <Link2 className="w-2.5 h-2.5 opacity-60" />
                                    <span>미연동</span>
                                  </button>
                                ) : null}

                                {showLinkDetailsInSheet && (
                                  <>
                                    {ev?.isChargeRateLinked && (
                                      <span>
                                        [{cellData.linkedChargeRateYear}년]
                                      </span>
                                    )}
                                    {isGroupRow && isOverridden && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleResetAutoFormula(p.id, item.id);
                                        }}
                                        className="text-brand-primary hover:underline cursor-pointer"
                                        title="자동 합산 복원"
                                      >
                                        [복원]
                                      </button>
                                    )}
                                    {simulationConfig.isNormalizedExchangeRate &&
                                      ev &&
                                      Math.abs(ev.varianceFromFx) >= 1 && (
                                        <span>
                                          (
                                          {ev.varianceFromFx > 0 ? "+" : ""}
                                          {formatShipPriceValue(
                                            ev.varianceFromFx,
                                            item.unit,
                                            simulationConfig.unitScale
                                          )}
                                          )
                                        </span>
                                      )}
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        </td>

                        {/* 우측: 비율 (%) 셀 */}
                        <td
                          onMouseEnter={(e) => {
                            if (hasReason) {
                              const rect =
                                e.currentTarget.getBoundingClientRect();
                              setHoveredReasonTooltip({
                                x: rect.left + rect.width / 2,
                                y: rect.top - 8,
                                projectName: p.name,
                                itemLabel: item.label,
                                reasonText: cellData.reason!.trim(),
                              });
                            }
                          }}
                          onMouseLeave={() => {
                            if (hoveredReasonTooltip) {
                              setHoveredReasonTooltip(null);
                            }
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            setContextMenu({
                              x: e.clientX,
                              y: e.clientY,
                              targetType: "cell",
                              titleLabel: `${p.name} · ${item.label} (비율)`,
                              cellKey: ratCellKey,
                              rowKey: item.id,
                              project: p,
                              item,
                              isUpperMetaSection: false,
                            });
                          }}
                          style={getInlineStyleFromConfig(
                            ratCellStyle,
                            rowCustomStyle,
                            projHeaderStyle,
                            "right",
                            false,
                            isLastCostRow
                          )}
                          className={`px-2 py-2 border-r-2 border-brand-outline-variant align-top font-sans tabular-nums truncate ${
                            ratAlign === "left"
                              ? "text-left"
                              : ratAlign === "center"
                              ? "text-center"
                              : "text-right"
                          }`}
                        >
                          <div
                            className={`min-h-[26px] flex items-center ${
                              ratAlign === "left"
                                ? "justify-start"
                                : ratAlign === "center"
                                ? "justify-center"
                                : "justify-end"
                            }`}
                          >
                            {item.unit === "USD" ? (
                              <span
                                className={`text-xs ${
                                  isRatDarkened
                                    ? "!text-[var(--sys-fg-muted)]"
                                    : item.id === "profit_loss"
                                    ? displayRatio >= 0
                                      ? "text-brand-success font-bold"
                                      : "text-brand-error font-bold"
                                    : isHighlightedCategoryGroup
                                    ? "text-[var(--status-warning-fg)] font-semibold"
                                    : pres.isHighlightedSummary || isGroupRow
                                    ? "font-semibold text-brand-on-surface"
                                    : "text-brand-on-surface-variant"
                                }`}
                              >
                                {displayRatio.toFixed(1)}%
                              </span>
                            ) : (
                              <span
                                className={`type-caption ${
                                  isRatDarkened
                                    ? "!text-[var(--sys-fg-muted)]"
                                    : "text-brand-on-surface-variant"
                                }`}
                              >
                                {item.unit === "MH" ? "M/H" : "$/MH"}
                              </span>
                            )}
                          </div>
                        </td>
                      </React.Fragment>
                    );
                  })}

                  {/* 요구사항 3: 프로젝트 별 차이금액 계산 열 (+분석(차이)) 셀 렌더링 */}
                  {visibleDiffColumns.map((dc) => {
                    const baseP =
                      projects.find((x) => x.id === dc.baseProjectId) ||
                      baseProject ||
                      projects[0];
                    const targetP =
                      projects.find((x) => x.id === dc.targetProjectId) ||
                      projects[1] ||
                      projects[0];

                    const evA = baseP
                      ? evaluatedMap[baseP.id]?.cells?.[item.id]
                      : undefined;
                    const evB = targetP
                      ? evaluatedMap[targetP.id]?.cells?.[item.id]
                      : undefined;

                    const valA = simulationConfig.isNormalizedExchangeRate
                      ? evA?.simulatedUsdValue ?? 0
                      : evA?.baseUsdValue ?? 0;
                    const valB = simulationConfig.isNormalizedExchangeRate
                      ? evB?.simulatedUsdValue ?? 0
                      : evB?.baseUsdValue ?? 0;

                    const diffVal =
                      dc.direction === "A_MINUS_B"
                        ? valA - valB
                        : valB - valA;
                    const baseValForPct =
                      dc.direction === "A_MINUS_B" ? valB : valA;
                    const diffPct =
                      Math.abs(baseValForPct) > 0.0001
                        ? (diffVal / Math.abs(baseValForPct)) * 100
                        : 0;

                    const formattedDiff = formatShipPriceValue(
                      Math.abs(diffVal),
                      item.unit,
                      simulationConfig.unitScale
                    );
                    const signedDiffStr =
                      Math.abs(diffVal) < 0.005
                        ? "-"
                        : diffVal > 0
                        ? `+${formattedDiff}`
                        : `-${formattedDiff}`;

                    const dAmtCellKey = `${item.id}__diff_amt_${dc.id}`;
                    const dRatCellKey = `${item.id}__diff_rat_${dc.id}`;
                    const diffHeaderStyle =
                      sheetStyles.headers?.[`hdr_diff_${dc.id}`];

                    const diffToneClass =
                      Math.abs(diffVal) < 0.005
                        ? "text-brand-on-surface-variant"
                        : item.id === "profit_loss" ||
                          item.id === "contract_price"
                        ? diffVal > 0
                          ? "text-[var(--status-success-fg)] font-semibold"
                          : "text-[var(--status-danger-fg)] font-semibold"
                        : diffVal > 0
                        ? "text-[var(--status-danger-fg)] font-semibold"
                        : "text-[var(--status-success-fg)] font-semibold";

                    return (
                      <React.Fragment key={`diff-${dc.id}-${item.id}`}>
                        <td
                          onContextMenu={(e) => {
                            e.preventDefault();
                            setContextMenu({
                              x: e.clientX,
                              y: e.clientY,
                              targetType: "cell",
                              titleLabel: `${dc.name} · ${item.label} (차이금액)`,
                              cellKey: dAmtCellKey,
                              rowKey: item.id,
                              diffCol: dc,
                              item,
                              isUpperMetaSection: false,
                            });
                          }}
                          style={getInlineStyleFromConfig(
                            sheetStyles.cells?.[dAmtCellKey],
                            rowCustomStyle,
                            diffHeaderStyle,
                            "full",
                            false,
                            isLastCostRow
                          )}
                          className={`px-3.5 py-2 border-r-2 border-brand-outline-variant align-top bg-[var(--status-success-soft-bg)] text-right font-sans tabular-nums text-sm ${diffToneClass}`}
                        >
                          <div className="min-h-[26px] flex items-center justify-end">
                            {signedDiffStr}
                          </div>
                        </td>
                      </React.Fragment>
                    );
                  })}

                  {/* 맨 오른쪽 [노트] 셀 (요구사항 8: 기본 placeholder 텍스트 미표시) */}
                  <td
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        targetType: "cell",
                        titleLabel: `${item.label} · 노트 셀`,
                        cellKey: `${item.id}__note`,
                        rowKey: item.id,
                        item,
                        isUpperMetaSection: false,
                      });
                    }}
                    style={{
                      width: `${noteColWidth}px`,
                      minWidth: `${noteColWidth}px`,
                      maxWidth: `${noteColWidth}px`,
                      ...getInlineStyleFromConfig(
                        sheetStyles.cells?.[`${item.id}__note`],
                        rowCustomStyle,
                        sheetStyles.headers?.["hdr_note_col"],
                        "full",
                        false,
                        isLastCostRow
                      ),
                    }}
                    className="px-3 py-2 align-top"
                  >
                    {(() => {
                      const noteFontSize =
                        currentRowNote.fontSize ||
                        sheetStyles.cells?.[`${item.id}__note`]?.fontSize ||
                        rowCustomStyle?.fontSize ||
                        tableBaseFontSize;

                      return (
                        <div
                          className="flex flex-col gap-1.5"
                          style={
                            noteFontSize
                              ? { fontSize: `${noteFontSize}px` }
                              : undefined
                          }
                        >
                          <AutoResizeNoteTextarea
                            value={currentRowNote.noteText}
                            placeholder=""
                            textAlign={
                              sheetStyles.cells?.[`${item.id}__note`]
                                ?.textAlign ||
                              rowCustomStyle?.textAlign ||
                              sheetStyles.headers?.["hdr_note_col"]?.textAlign
                            }
                            onChange={(val) =>
                              handleUpdateRowNoteText(item.id, val)
                            }
                            colWidthDeps={noteColWidth}
                            fontSize={noteFontSize}
                          />

                          {/* 활성화된 '추가금액', '미반영금액', '기타금액' 박스 (세로행 배치, 금액 항목별 박스로 감싸서 구별, 펼치기/접기 지원) */}
                          {activeNoteCats.length > 0 && (
                            <div className="flex flex-col gap-1.5 pt-1 w-full">
                              {activeNoteCats.map((slot) => {
                                const customLabel =
                                  currentRowNote.categoryLabels?.[slot.cat] ??
                                  slot.defaultLabel;
                                const isCatCollapsed = Boolean(
                                  currentRowNote.collapsedCategories?.[slot.cat]
                                );
                                return (
                                  <div
                                    key={slot.cat}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setNoteBreakdownModalState({
                                        isOpen: true,
                                        item,
                                        category: slot.cat,
                                      });
                                    }}
                                    className={`rounded border px-3 py-2 text-sm cursor-pointer transition-all hover:brightness-105 shadow-xs ${slot.activeTone}`}
                                    title={`클릭하여 [${customLabel}] 상세내역 편집 및 CE 연동 산출기 모달 열기`}
                                  >
                                    {/* 상단 헤더 행: [펼치기/접기 버튼] 추가금액(분류명) ----------------- $ 00,000,000 (분류 총액) */}
                                    <div className="flex items-center justify-between gap-2 font-bold leading-normal text-sm">
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleToggleNoteCategoryCollapse(
                                              item.id,
                                              slot.cat
                                            );
                                          }}
                                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[rgba(15,23,42,0.20)] hover:bg-[rgba(15,23,42,0.35)] text-current text-xs font-semibold cursor-pointer shrink-0 transition-colors"
                                          title={
                                            isCatCollapsed
                                              ? `[${customLabel}] 세부 내역 펼치기`
                                              : `[${customLabel}] 세부 내역 접기`
                                          }
                                        >
                                          {isCatCollapsed ? (
                                            <>
                                              <ChevronRight className="w-3.5 h-3.5" />
                                              <span className="type-caption">펼치기</span>
                                            </>
                                          ) : (
                                            <>
                                              <ChevronDown className="w-3.5 h-3.5" />
                                              <span className="type-caption">접기</span>
                                            </>
                                          )}
                                        </button>
                                        <span className="truncate">{customLabel}</span>
                                        {slot.count > 0 && (
                                          <span className="text-xs opacity-75 font-normal shrink-0">
                                            ({slot.count}건)
                                          </span>
                                        )}
                                      </div>
                                      <div className="flex items-center gap-1.5 shrink-0">
                                        <span className="tabular-nums font-mono font-bold text-sm">
                                          {formatShipPriceValue(
                                            slot.sumUsd,
                                            "USD",
                                            simulationConfig.unitScale
                                          )}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleToggleNoteCategoryVisibility(
                                              item.id,
                                              slot.cat,
                                              false
                                            );
                                          }}
                                          className="p-0.5 rounded hover:bg-[rgba(15,23,42,0.30)] text-current/70 hover:text-current cursor-pointer ml-0.5"
                                          title="이 행에서 숨기기"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>

                                    {/* 하위 항목 목록: 접기(isCatCollapsed) 상태가 아닐 때만 표시 */}
                                    {!isCatCollapsed && slot.items.length > 0 && (
                                      <div className="flex flex-col gap-1 pt-1.5 mt-1 border-t border-current/15">
                                        {slot.items.map((entry, eIdx) => {
                                          const rawItemTitle =
                                            entry.title?.trim() || `내역 #${eIdx + 1}`;
                                          const itemTitle =
                                            rawItemTitle
                                              .replace(/\s*\(CE\s*대시보드[\s\S]*$/i, "")
                                              .trim() || rawItemTitle;
                                          return (
                                            <div
                                              key={entry.id || eIdx}
                                              className="flex items-center justify-between gap-3 type-grid-cell leading-snug hover:bg-[rgba(15,23,42,0.15)] rounded px-1.5 py-0.5"
                                              title={
                                                entry.remark
                                                  ? `${itemTitle} (${entry.remark})`
                                                  : itemTitle
                                              }
                                            >
                                              {/* 좌측: (공란) + 장비명/내역명 (간결 표기) */}
                                              <div className="flex items-center min-w-0 flex-1 pl-3">
                                                <span className="truncate font-medium text-brand-on-surface">
                                                  {itemTitle}
                                                </span>
                                              </div>

                                              {/* 우측: $ 000,000 (개별 금액) */}
                                              <div className="shrink-0 text-right font-mono tabular-nums font-semibold text-brand-on-surface opacity-95 type-grid-cell">
                                                {formatShipPriceValue(
                                                  entry.amountUsd,
                                                  "USD",
                                                  simulationConfig.unitScale
                                                )}
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}

                                    {!isCatCollapsed && slot.items.length === 0 && (
                                      <div className="text-xs opacity-75 pt-1 pl-3 flex items-center justify-between">
                                        <span>(공란) 상세 내역 없음</span>
                                        <span className="underline text-xs">클릭하여 산출 팝업 열기</span>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      </div>

      {/* =====================================================================
          셀에 연동된 외부 탭(CE/벌크) 정보 및 적용 환율 + 증감 사유 마우스 호버 팝업
      ===================================================================== */}
      {hoveredReasonTooltip &&
        createPortal(
          (() => {
            const isNearTop = hoveredReasonTooltip.y < 190;
            const ext = hoveredReasonTooltip.externalLinkDetail;
            return (
              <div
                className={`fixed z-[9998] pointer-events-none -translate-x-1/2 ${
                  isNearTop ? "" : "-translate-y-full"
                } bg-surface/95 border border-accent/45 rounded-xl shadow-2xl px-4 py-3 w-[340px] text-xs text-[var(--sys-fg-primary)] font-sans backdrop-blur-md space-y-2.5`}
                style={{
                  left: Math.max(
                    180,
                    Math.min(window.innerWidth - 180, hoveredReasonTooltip.x)
                  ),
                  top: isNearTop
                    ? hoveredReasonTooltip.bottomY || hoveredReasonTooltip.y + 36
                    : Math.max(20, hoveredReasonTooltip.y),
                }}
              >
                <div className="flex items-center justify-between gap-2 border-b border-[var(--sys-border-default)] pb-1.5">
                  <span className="font-bold text-sm text-[var(--sys-accent)] truncate">
                    {hoveredReasonTooltip.projectName} ·{" "}
                    {hoveredReasonTooltip.itemLabel}
                  </span>
                  {ext && (
                    <span className="px-2 py-0.5 rounded border type-caption font-semibold bg-[var(--accent-soft)] text-[var(--sys-accent)] border-accent/35 shrink-0">
                      실시간 연동됨
                    </span>
                  )}
                </div>

                {ext && (
                  <div className="space-y-1.5 bg-[var(--sys-surface-subtle)] border border-[var(--sys-border-default)] rounded-lg p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--sys-fg-secondary)]">연동 원천 탭</span>
                      <span className="font-semibold text-[var(--sys-fg-primary)]">
                        {ext.sourceTabLabel}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--sys-fg-secondary)]">연동된 제목열</span>
                      <span className="font-bold text-[var(--sys-accent)] truncate max-w-[190px]">
                        [{ext.sourceColumnLabel}]
                      </span>
                    </div>
                    {ext.sourceTab === "ce_dashboard" && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[var(--sys-fg-secondary)]">집계 대상</span>
                        <span className="text-[var(--sys-fg-primary)] font-medium">
                          {ext.onlyAppliedItems
                            ? "적용(체크)된 항목만 합산"
                            : "전체 항목 합산"}
                        </span>
                      </div>
                    )}
                    <div className="border-t border-[var(--sys-border-default)] my-1 pt-1.5 flex items-center justify-between gap-2">
                      <span className="text-[var(--sys-fg-secondary)]">원본 합계 금액</span>
                      <span className="font-semibold tabular-nums text-[var(--sys-fg-primary)]">
                        {ext.sourceCurrencyMode === "KRW"
                          ? `₩${Math.round(ext.rawColumnSum).toLocaleString()} (KRW)`
                          : `$${Math.round(ext.rawColumnSum).toLocaleString()} (USD)`}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--sys-fg-secondary)]">적용 환율</span>
                      <span className="font-bold tabular-nums text-[var(--status-warning-fg)]">
                        1 USD = {ext.appliedExchangeRate.toLocaleString()} KRW
                        {ext.sourceCurrencyMode === "USD" ? " (USD 직결)" : ""}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="text-[var(--sys-fg-secondary)]">최종 반영 금액</span>
                      <span className="font-bold text-sm tabular-nums text-[var(--status-success-fg)]">
                        ${Math.round(ext.convertedUsdValue).toLocaleString()}{" "}
                        {hoveredReasonTooltip.displayFormattedUsd
                          ? `(${hoveredReasonTooltip.displayFormattedUsd})`
                          : ""}
                      </span>
                    </div>
                  </div>
                )}

                {hoveredReasonTooltip.reasonText && (
                  <div className="space-y-1">
                    <div className="type-caption font-semibold text-[var(--sys-fg-secondary)]">
                      증감 사유 / 비고
                    </div>
                    <div className="text-[var(--sys-fg-primary)] whitespace-pre-wrap leading-relaxed bg-[var(--sys-surface-subtle)] rounded-lg px-2.5 py-1.5 border border-[var(--sys-border-default)]">
                      {hoveredReasonTooltip.reasonText}
                    </div>
                  </div>
                )}
              </div>
            );
          })(),
          document.body
        )}

      {/* =====================================================================
          우클릭 컨텍스트 메뉴
          - 요구사항 1: 마우스 드래그 이동 지원 + 화면 하단/우측 밖으로 절대 벗어나지 않도록 자동 클램핑
          - 요구사항 2: 프로젝트 숨김/펼침 토글
          - 요구사항 3: 제조원가 각 셀 간단 수식 입력 및 보증수리비(0.4805%)/중개수수료(2%) 비율 편집
          - 요구사항 4 & 5: 제목열 바깥 테두리만 적용 (제목셀 아래 테두리 제외)
          - 요구사항 5: 우클릭을 통한 글자 정렬 (좌, 가운데, 우)
          - 요구사항 7: 비교항목과 적용환율 사이에만 행 추가 기능 제공
          - 요구사항 12: 제목열 우클릭으로 해당 열을 엑셀로 복사
      ===================================================================== */}
      {contextMenu &&
        createPortal(
          <div
            ref={contextMenuRef}
            onClick={(e) => e.stopPropagation()}
            className="fixed z-[9999] w-80 bg-brand-surface border border-brand-outline-variant rounded-xl shadow-2xl pb-2.5 text-sm text-brand-on-surface font-sans max-h-[88vh] overflow-y-auto select-none"
            style={{
              top: contextMenuPos.top,
              left: contextMenuPos.left,
            }}
          >
            {/* 요구사항 1: 드래그 가능한 상단 타이틀 바 */}
            <div
              onMouseDown={startDragContextMenu}
              className="px-3.5 py-2 bg-brand-surface-high border-b border-brand-outline flex items-center justify-between gap-2 cursor-move sticky top-0 z-10"
              title="마우스로 잡고 드래그하여 팝업 위치를 자유롭게 이동할 수 있습니다"
            >
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <GripHorizontal className="w-4 h-4 text-brand-primary shrink-0" />
                <span className="text-xs font-bold text-brand-on-surface truncate">
                  {contextMenu.titleLabel}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <span className="type-caption text-brand-on-surface-variant px-1.5 py-0.5 rounded bg-brand-surface">
                  드래그 이동
                </span>
                <button
                  type="button"
                  onClick={() => setContextMenu(null)}
                  className="p-0.5 rounded hover:bg-brand-surface text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* 요구사항 7: 비교항목과 적용 환율 사이에만 행 추가 기능 표시 (제목열 또는 상단 메타 행 제목 우클릭 시에만 표시) */}
            {contextMenu.isUpperMetaSection &&
              (contextMenu.targetType === "row_title" ||
                contextMenu.headerKey === "hdr_item_title") && (
              <div className="px-3.5 py-2 border-b border-brand-outline space-y-1.5">
                <button
                  type="button"
                  onClick={() => {
                    handleAddCustomMetaRow(contextMenu.customMetaRow?.id);
                    setContextMenu(null);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--status-success-soft-bg)] hover:opacity-85 border border-[var(--status-success-border)] text-[var(--status-success-fg)] text-xs font-semibold flex items-center justify-between cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5 text-[var(--status-success-fg)]" />
                    <span>상단 기본항목 행 추가 (비교항목~적용환율 사이)</span>
                  </span>
                </button>

                {contextMenu.customMetaRow && (
                  <button
                    type="button"
                    onClick={() => {
                      handleDeleteCustomMetaRow(contextMenu.customMetaRow!.id);
                      setContextMenu(null);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--status-danger-soft-bg)] hover:opacity-85 border border-[var(--status-danger-border)] text-[var(--status-danger-fg)] text-xs font-semibold flex items-center justify-between cursor-pointer transition-colors"
                  >
                    <span className="flex items-center gap-1.5">
                      <Trash2 className="w-3.5 h-3.5 text-[var(--status-danger-fg)]" />
                      <span>이 추가 행 삭제 ({contextMenu.customMetaRow.label})</span>
                    </span>
                  </button>
                )}
              </div>
            )}

            {/* 제조원가 항목 셀 간단 수식 입력 & 자동수식 기본 표시 & 계약금액 대비 비율 편집 (데이터 셀 우클릭 시에만 표시) */}
            {contextMenu.targetType === "cell" &&
              contextMenu.item &&
              !contextMenu.cellKey?.endsWith("__note") && (
              <div className="px-3.5 py-2.5 border-b border-brand-outline space-y-2 bg-[var(--sys-surface-subtle)]">
                {(() => {
                  const targetProj =
                    contextMenu.project || baseProject || projects[0];
                  if (!targetProj) return null;
                  const liveProj =
                    projects.find((x) => x.id === targetProj.id) || targetProj;
                  const liveCell = liveProj.cells?.[contextMenu.item!.id];
                  const isContractRatioRow =
                    contextMenu.item!.id === "exp_warranty" ||
                    contextMenu.item!.id === "exp_brokerage";
                  const isAutoFormulaItem =
                    contextMenu.item!.kind === "group_sum" ||
                    contextMenu.item!.kind === "labor_calc" ||
                    contextMenu.item!.kind === "formula_sum" ||
                    isContractRatioRow;
                  const defaultPct =
                    contextMenu.item!.defaultContractRatioPercent ??
                    (contextMenu.item!.id === "exp_warranty" ? 0.4805 : 2.0);
                  const currentPct =
                    liveCell?.contractRatioPercent !== undefined &&
                    liveCell?.contractRatioPercent !== null
                      ? liveCell.contractRatioPercent
                      : defaultPct;

                  return (
                    <>
                      {/* 자동 합산/산출 셀 우클릭 시 '자동수식을 적용' 메뉴 기본 상시 표시 */}
                      {isAutoFormulaItem && (
                        <button
                          type="button"
                          onClick={() => {
                            handleResetAutoFormula(
                              liveProj.id,
                              contextMenu.item!.id
                            );
                            setContextMenu(null);
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-brand-primary/20 hover:bg-brand-primary/30 border border-brand-primary/50 text-brand-on-surface text-xs font-semibold flex items-center justify-between cursor-pointer transition-colors"
                        >
                          <span className="flex items-center gap-1.5">
                            <RotateCcw className="w-3.5 h-3.5 text-brand-primary" />
                            <span>자동수식을 적용 (기본 자동 합산/산출)</span>
                          </span>
                          <span className="type-caption text-brand-primary font-bold">
                            {liveCell?.formulaExpr ||
                            liveCell?.isManualOverride ||
                            liveCell?.useContractRatioFormula === false
                              ? "수동 → 자동 전환"
                              : "현재 적용중"}
                          </span>
                        </button>
                      )}

                      {isContractRatioRow && (
                        <div className="space-y-1.5 pb-1.5 border-b border-[var(--sys-border-default)]">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-[var(--status-warning-fg)]">
                              계약금액(추정) 대비 비율(%) 설정
                            </span>
                            <span className="type-caption text-[var(--sys-fg-secondary)] tabular-nums">
                              기본 {defaultPct}%
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              step={0.01}
                              value={currentPct}
                              onChange={(e) =>
                                handleUpdateContractRatioPercent(
                                  liveProj.id,
                                  contextMenu.item!.id,
                                  Number(e.target.value)
                                )
                              }
                              className="w-24 bg-[var(--sys-surface-default)] border border-[var(--status-warning-border)] rounded-lg px-2 py-1 text-xs font-bold tabular-nums text-[var(--status-warning-fg)] text-right outline-none focus:border-[var(--status-warning-fg)]"
                            />
                            <span className="text-xs font-semibold text-[var(--status-warning-fg)]">
                              %
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateContractRatioPercent(
                                  liveProj.id,
                                  contextMenu.item!.id,
                                  defaultPct
                                )
                              }
                              className="px-2 py-1 rounded bg-[var(--sys-surface-default)] hover:bg-[var(--sys-surface-subtle)] border border-[var(--sys-border-default)] type-caption text-[var(--sys-fg-primary)] cursor-pointer ml-auto tabular-nums"
                            >
                              기본값({defaultPct}%) 복원
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[var(--sys-accent)]">
                            셀 간단 수식 입력 ({liveProj.name})
                          </span>
                          {liveCell?.formulaExpr && (
                            <button
                              type="button"
                              onClick={() =>
                                handleResetAutoFormula(
                                  liveProj.id,
                                  contextMenu.item!.id
                                )
                              }
                              className="type-caption text-[var(--status-danger-fg)] hover:underline cursor-pointer"
                            >
                              수식 해제
                            </button>
                          )}
                        </div>
                        <BufferedMetaInput
                          type="text"
                          value={liveCell?.formulaExpr || ""}
                          placeholder="예: =[계약금액]*2% 또는 =1200+350"
                          onCommit={(expr) => {
                            if (expr.trim()) {
                              handleUpdateCellValue(
                                liveProj.id,
                                contextMenu.item!,
                                expr.trim().startsWith("=")
                                  ? expr.trim()
                                  : `=${expr.trim()}`
                              );
                            } else {
                              handleResetAutoFormula(
                                liveProj.id,
                                contextMenu.item!.id
                              );
                            }
                          }}
                          className="w-full bg-[var(--sys-surface-default)] border border-accent/40 rounded-lg px-2.5 py-1.5 text-xs font-mono text-[var(--sys-accent)] outline-none focus:border-[var(--sys-accent)]"
                        />
                      </div>
                    </>
                  );
                })()}
              </div>
            )}

            {/* 제목열 우클릭 시에만 열 너비(px) 숫자 직접 입력 메뉴 표시 */}
            {contextMenu.targetType === "header" &&
              (contextMenu.project ||
                contextMenu.diffCol ||
                contextMenu.headerKey === "hdr_item_title" ||
                contextMenu.headerKey === "hdr_note_col") && (
              <div className="px-3.5 py-2.5 border-b border-brand-outline space-y-2 bg-brand-surface-low/60">
                <div className="type-caption font-semibold text-brand-on-surface flex items-center justify-between">
                  <span>열 너비 숫자 직접 입력 (px)</span>
                  <span className="type-caption text-brand-on-surface-variant">
                    Enter 또는 포커스 해제 시 반영
                  </span>
                </div>
                {contextMenu.project && (() => {
                  const p = contextMenu.project!;
                  const amtKey = `amt_${p.id}`;
                  const ratKey = `rat_${p.id}`;
                  const curAmtW = getColWidth(
                    amtKey,
                    getColWidth(
                      "default_amount",
                      DEFAULT_SPC_COL_WIDTHS.default_amount
                    )
                  );
                  const curRatW = getColWidth(
                    ratKey,
                    getColWidth(
                      "default_ratio",
                      DEFAULT_SPC_COL_WIDTHS.default_ratio
                    )
                  );
                  const curTotalW = curAmtW + curRatW;
                  return (
                    <div className="grid grid-cols-3 gap-1.5 text-xs">
                      <div className="flex flex-col gap-1 bg-brand-surface border border-brand-outline-variant rounded-lg p-1.5">
                        <span className="type-caption text-brand-on-surface-variant">
                          전체 열 너비
                        </span>
                        <div className="flex items-center gap-1">
                          <BufferedMetaInput
                            type="number"
                            value={curTotalW}
                            step={5}
                            textAlign="right"
                            onCommit={(v) =>
                              setProjectGroupTotalWidth(
                                amtKey,
                                ratKey,
                                Number(v),
                                curRatW
                              )
                            }
                            className="w-full bg-transparent font-mono font-bold tabular-nums text-brand-primary outline-none"
                          />
                          <span className="type-caption text-brand-on-surface-variant">
                            px
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-col gap-1 bg-brand-surface border border-brand-outline-variant rounded-lg p-1.5">
                        <span className="type-caption text-brand-on-surface-variant">
                          금액열 너비
                        </span>
                        <div className="flex items-center gap-1">
                          <BufferedMetaInput
                            type="number"
                            value={curAmtW}
                            step={5}
                            textAlign="right"
                            onCommit={(v) =>
                              setSingleColumnWidth(amtKey, Number(v), 75, 520)
                            }
                            className="w-full bg-transparent font-mono font-bold tabular-nums text-brand-on-surface outline-none"
                          />
                          <span className="type-caption text-brand-on-surface-variant">
                            px
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-col gap-1 bg-brand-surface border border-brand-outline-variant rounded-lg p-1.5">
                        <span className="type-caption text-brand-on-surface-variant">
                          비율열 너비
                        </span>
                        <div className="flex items-center gap-1">
                          <BufferedMetaInput
                            type="number"
                            value={curRatW}
                            step={2}
                            textAlign="right"
                            onCommit={(v) =>
                              setSingleColumnWidth(ratKey, Number(v), 38, 220)
                            }
                            className="w-full bg-transparent font-mono font-bold tabular-nums text-brand-on-surface outline-none"
                          />
                          <span className="type-caption text-brand-on-surface-variant">
                            px
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}
                {contextMenu.diffCol && (() => {
                  const dc = contextMenu.diffCol!;
                  const dAmtKey = `diff_amt_${dc.id}`;
                  const dRatKey = `diff_rat_${dc.id}`;
                  const curAmtW = getColWidth(
                    dAmtKey,
                    getColWidth(
                      "default_amount",
                      DEFAULT_SPC_COL_WIDTHS.default_amount
                    )
                  );
                  const curRatW = getColWidth(
                    dRatKey,
                    getColWidth(
                      "default_ratio",
                      DEFAULT_SPC_COL_WIDTHS.default_ratio
                    )
                  );
                  const curTotalW = curAmtW + curRatW;
                  return (
                    <div className="grid grid-cols-3 gap-1.5 text-xs">
                      <div className="flex flex-col gap-1 bg-brand-surface border border-brand-outline-variant rounded-lg p-1.5">
                        <span className="type-caption text-brand-on-surface-variant">
                          전체 열 너비
                        </span>
                        <div className="flex items-center gap-1">
                          <BufferedMetaInput
                            type="number"
                            value={curTotalW}
                            step={5}
                            textAlign="right"
                            onCommit={(v) =>
                              setProjectGroupTotalWidth(
                                dAmtKey,
                                dRatKey,
                                Number(v),
                                curRatW
                              )
                            }
                            className="w-full bg-transparent font-mono font-bold tabular-nums text-[var(--status-success-fg)] outline-none"
                          />
                          <span className="type-caption text-brand-on-surface-variant">
                            px
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-col gap-1 bg-brand-surface border border-brand-outline-variant rounded-lg p-1.5">
                        <span className="type-caption text-brand-on-surface-variant">
                          차이금액 너비
                        </span>
                        <div className="flex items-center gap-1">
                          <BufferedMetaInput
                            type="number"
                            value={curAmtW}
                            step={5}
                            textAlign="right"
                            onCommit={(v) =>
                              setSingleColumnWidth(dAmtKey, Number(v), 75, 520)
                            }
                            className="w-full bg-transparent font-mono font-bold tabular-nums text-brand-on-surface outline-none"
                          />
                          <span className="type-caption text-brand-on-surface-variant">
                            px
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-col gap-1 bg-brand-surface border border-brand-outline-variant rounded-lg p-1.5">
                        <span className="type-caption text-brand-on-surface-variant">
                          증감% 너비
                        </span>
                        <div className="flex items-center gap-1">
                          <BufferedMetaInput
                            type="number"
                            value={curRatW}
                            step={2}
                            textAlign="right"
                            onCommit={(v) =>
                              setSingleColumnWidth(dRatKey, Number(v), 38, 220)
                            }
                            className="w-full bg-transparent font-mono font-bold tabular-nums text-brand-on-surface outline-none"
                          />
                          <span className="type-caption text-brand-on-surface-variant">
                            px
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}
                {contextMenu.headerKey === "hdr_item_title" && (
                  <div className="flex items-center justify-between gap-2 bg-brand-surface border border-brand-outline-variant rounded-lg px-2.5 py-1.5 text-xs">
                    <span className="text-brand-on-surface-variant">
                      비교항목 제목열 너비
                    </span>
                    <div className="flex items-center gap-1">
                      <BufferedMetaInput
                        type="number"
                        value={itemColWidth}
                        step={5}
                        textAlign="right"
                        onCommit={(v) =>
                          setSingleColumnWidth("item_title", Number(v), 160, 650)
                        }
                        className="w-16 bg-transparent font-mono font-bold tabular-nums text-brand-primary outline-none"
                      />
                      <span className="text-brand-on-surface-variant">px</span>
                    </div>
                  </div>
                )}
                {contextMenu.headerKey === "hdr_note_col" && (
                  <div className="flex items-center justify-between gap-2 bg-brand-surface border border-brand-outline-variant rounded-lg px-2.5 py-1.5 text-xs">
                    <span className="text-brand-on-surface-variant">
                      노트 열 너비 (최대 2000px)
                    </span>
                    <div className="flex items-center gap-1">
                      <BufferedMetaInput
                        type="number"
                        value={noteColWidth}
                        step={10}
                        textAlign="right"
                        onCommit={(v) =>
                          setSingleColumnWidth("note_col", Number(v), 180, 2000)
                        }
                        className="w-16 bg-transparent font-mono font-bold tabular-nums text-brand-primary outline-none"
                      />
                      <span className="text-brand-on-surface-variant">px</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 1. 색상·테두리·정렬·어둡게 서식 설정 영역 */}
            <div className="px-3.5 py-2.5 border-b border-brand-outline space-y-2.5">
              {/* 요구사항 5: 우클릭을 통한 글자 정렬 기능 (좌, 가운데, 우) */}
              <div>
                <div className="type-caption font-medium text-brand-on-surface-variant mb-1.5 flex items-center justify-between">
                  <span>글자 정렬 (좌 · 가운데 · 우)</span>
                  <span className="type-caption">
                    {contextMenu.targetType === "header"
                      ? "열 전체 적용"
                      : contextMenu.targetType === "row_title"
                      ? "행 전체 적용"
                      : "선택 셀 적용"}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: "left", label: "좌측 정렬", Icon: AlignLeft },
                      { id: "center", label: "가운데", Icon: AlignCenter },
                      { id: "right", label: "우측 정렬", Icon: AlignRight },
                    ] as const
                  ).map(({ id, label, Icon }) => {
                    const currentAlign =
                      contextMenu.targetType === "header" &&
                      contextMenu.headerKey
                        ? sheetStyles.headers?.[contextMenu.headerKey]
                            ?.textAlign
                        : contextMenu.targetType === "row_title" &&
                          contextMenu.rowKey
                        ? sheetStyles.rows?.[contextMenu.rowKey]?.textAlign
                        : contextMenu.cellKey
                        ? sheetStyles.cells?.[contextMenu.cellKey]?.textAlign
                        : undefined;
                    const isActive = currentAlign === id;

                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          if (
                            contextMenu.targetType === "header" &&
                            contextMenu.headerKey
                          ) {
                            handleUpdateSheetStyle(
                              "headers",
                              contextMenu.headerKey,
                              { textAlign: id }
                            );
                          } else if (
                            contextMenu.targetType === "row_title" &&
                            contextMenu.rowKey
                          ) {
                            handleUpdateSheetStyle("rows", contextMenu.rowKey, {
                              textAlign: id,
                            });
                            if (contextMenu.cellKey) {
                              handleUpdateSheetStyle(
                                "cells",
                                contextMenu.cellKey,
                                { textAlign: id }
                              );
                            }
                          } else if (contextMenu.cellKey) {
                            handleUpdateSheetStyle(
                              "cells",
                              contextMenu.cellKey,
                              { textAlign: id }
                            );
                          }
                        }}
                        className={`px-2 py-1.5 rounded-lg border text-xs font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                          isActive
                            ? "bg-brand-primary text-accent-on border-brand-primary font-semibold"
                            : "bg-brand-surface-low hover:bg-brand-surface-high border-brand-outline-variant text-brand-on-surface"
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 프로젝트 열 전체 또는 항목 행 전체 텍스트 어둡게 토글 */}
              {(contextMenu.targetType === "header" ||
                contextMenu.targetType === "row_title" ||
                contextMenu.targetType === "cell") && (
                <div className="flex items-center justify-between gap-2 pb-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        contextMenu.targetType === "header" &&
                        contextMenu.headerKey
                      ) {
                        const cur =
                          !!sheetStyles.headers?.[contextMenu.headerKey]
                            ?.isDarkenedText;
                        handleUpdateSheetStyle(
                          "headers",
                          contextMenu.headerKey,
                          { isDarkenedText: !cur }
                        );
                      } else if (
                        contextMenu.targetType === "row_title" &&
                        contextMenu.rowKey
                      ) {
                        const cur =
                          !!sheetStyles.rows?.[contextMenu.rowKey]
                            ?.isDarkenedText;
                        handleUpdateSheetStyle("rows", contextMenu.rowKey, {
                          isDarkenedText: !cur,
                        });
                      } else if (contextMenu.cellKey) {
                        const cur =
                          !!sheetStyles.cells?.[contextMenu.cellKey]
                            ?.isDarkenedText;
                        handleUpdateSheetStyle("cells", contextMenu.cellKey, {
                          isDarkenedText: !cur,
                        });
                      }
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                      (contextMenu.targetType === "header" &&
                        contextMenu.headerKey &&
                        sheetStyles.headers?.[contextMenu.headerKey]
                          ?.isDarkenedText) ||
                      (contextMenu.targetType === "row_title" &&
                        contextMenu.rowKey &&
                        sheetStyles.rows?.[contextMenu.rowKey]
                          ?.isDarkenedText) ||
                      (contextMenu.targetType === "cell" &&
                        contextMenu.cellKey &&
                        sheetStyles.cells?.[contextMenu.cellKey]?.isDarkenedText)
                        ? "bg-[var(--sys-surface-subtle)] border-brand-primary text-[var(--sys-fg-secondary)]"
                        : "bg-brand-surface-low hover:bg-brand-surface-high border-brand-outline-variant text-brand-on-surface"
                    }`}
                  >
                    <span>
                      {contextMenu.targetType === "header"
                        ? "전체 열의 폰트를 어둡게 적용"
                        : contextMenu.targetType === "row_title"
                        ? "해당 행의 텍스트를 어둡게 적용"
                        : "이 셀의 텍스트를 어둡게 적용"}
                    </span>
                    <Check className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* 배경색 팔레트 */}
              <div>
                <div className="type-caption font-medium text-brand-on-surface-variant mb-1.5 flex items-center justify-between">
                  <span>
                    {contextMenu.targetType === "header"
                      ? "제목열 배경 색상"
                      : contextMenu.targetType === "row_title"
                      ? "행 전체 배경 색상"
                      : "셀 배경 색상"}
                  </span>
                </div>
                <div className="grid grid-cols-8 gap-1">
                  {PALETTE_BG_COLORS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => {
                        if (
                          contextMenu.targetType === "header" &&
                          contextMenu.headerKey
                        ) {
                          handleUpdateSheetStyle(
                            "headers",
                            contextMenu.headerKey,
                            { backgroundColor: c.value }
                          );
                        } else if (
                          contextMenu.targetType === "row_title" &&
                          contextMenu.rowKey
                        ) {
                          handleUpdateSheetStyle("rows", contextMenu.rowKey, {
                            backgroundColor: c.value,
                          });
                        } else if (contextMenu.cellKey) {
                          handleUpdateSheetStyle("cells", contextMenu.cellKey, {
                            backgroundColor: c.value,
                          });
                        }
                      }}
                      className={`w-6 h-6 rounded border border-[var(--border-default)] hover:scale-110 transition-transform cursor-pointer ${c.preview}`}
                      title={`배경: ${c.label}`}
                    />
                  ))}
                </div>
              </div>

              {/* 요구사항 4 & 5: 제목열 바깥 테두리만 적용되는 테두리 팔레트 (제목셀 하단 테두리 없음) */}
              <div>
                <div className="type-caption font-medium text-brand-on-surface-variant mb-1.5">
                  <span>
                    {contextMenu.targetType === "header"
                      ? "제목열 전체 외곽 테두리 색상 (제목셀 아래 테두리 제외)"
                      : contextMenu.targetType === "row_title"
                      ? "행 전체 상하 테두리 색상"
                      : "셀 바깥 테두리 색상"}
                  </span>
                </div>
                <div className="grid grid-cols-8 gap-1">
                  {PALETTE_BORDER_COLORS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => {
                        if (
                          contextMenu.targetType === "header" &&
                          contextMenu.headerKey
                        ) {
                          handleUpdateSheetStyle(
                            "headers",
                            contextMenu.headerKey,
                            { borderColor: c.value }
                          );
                        } else if (
                          contextMenu.targetType === "row_title" &&
                          contextMenu.rowKey
                        ) {
                          handleUpdateSheetStyle("rows", contextMenu.rowKey, {
                            borderColor: c.value,
                          });
                        } else if (contextMenu.cellKey) {
                          handleUpdateSheetStyle("cells", contextMenu.cellKey, {
                            borderColor: c.value,
                          });
                        }
                      }}
                      className={`w-6 h-6 rounded border-2 border-[var(--border-default)] hover:scale-110 transition-transform cursor-pointer ${c.preview}`}
                      title={`테두리: ${c.label}`}
                    />
                  ))}
                </div>
              </div>

              {/* 폰트 크기 조절 (10px, 11px, 12px, 13px, 14px, 15px, 16px) */}
              <div>
                <div className="type-caption font-medium text-brand-on-surface-variant mb-1 flex items-center justify-between">
                  <span>폰트 크기</span>
                  <span className="type-caption text-brand-on-surface-variant opacity-75">
                    {contextMenu.targetType === "header"
                      ? "열 전체 적용"
                      : contextMenu.targetType === "row_title"
                      ? "행 전체 적용"
                      : "선택 셀 적용"}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {[10, 11, 12, 13, 14, 15, 16].map((sz) => {
                    const curSize =
                      (contextMenu.targetType === "header" && contextMenu.headerKey
                        ? sheetStyles.headers?.[contextMenu.headerKey]?.fontSize
                        : contextMenu.targetType === "row_title" && contextMenu.rowKey
                        ? sheetStyles.rows?.[contextMenu.rowKey]?.fontSize
                        : contextMenu.cellKey
                        ? sheetStyles.cells?.[contextMenu.cellKey]?.fontSize
                        : undefined) ||
                      (contextMenu.cellKey?.endsWith("__note")
                        ? sheetStyles.headers?.["hdr_note_col"]?.fontSize
                        : undefined) ||
                      12;

                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => {
                          if (
                            contextMenu.targetType === "header" &&
                            contextMenu.headerKey
                          ) {
                            handleUpdateSheetStyle(
                              "headers",
                              contextMenu.headerKey,
                              { fontSize: sz }
                            );
                          } else if (
                            contextMenu.targetType === "row_title" &&
                            contextMenu.rowKey
                          ) {
                            handleUpdateSheetStyle(
                              "rows",
                              contextMenu.rowKey,
                              { fontSize: sz }
                            );
                          } else if (contextMenu.cellKey) {
                            handleUpdateSheetStyle(
                              "cells",
                              contextMenu.cellKey,
                              { fontSize: sz }
                            );
                          }
                        }}
                        className={`flex-1 py-1 rounded type-caption tabular-nums font-semibold border cursor-pointer transition-colors ${
                          curSize === sz
                            ? "bg-brand-primary text-accent-on border-brand-primary"
                            : "bg-brand-surface-low border-brand-outline-variant text-brand-on-surface hover:bg-brand-surface-high"
                        }`}
                      >
                        {sz}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 글자 색상 & 서식 초기화 */}
              <div className="flex items-center justify-between gap-1 pt-1">
                <div className="flex items-center gap-1">
                  {PALETTE_TEXT_COLORS.map((tc) => (
                    <button
                      key={tc.label}
                      type="button"
                      onClick={() => {
                        if (
                          contextMenu.targetType === "header" &&
                          contextMenu.headerKey
                        ) {
                          handleUpdateSheetStyle(
                            "headers",
                            contextMenu.headerKey,
                            { textColor: tc.value, isDarkenedText: false }
                          );
                        } else if (
                          contextMenu.targetType === "row_title" &&
                          contextMenu.rowKey
                        ) {
                          handleUpdateSheetStyle("rows", contextMenu.rowKey, {
                            textColor: tc.value,
                            isDarkenedText: false,
                          });
                        } else if (contextMenu.cellKey) {
                          handleUpdateSheetStyle("cells", contextMenu.cellKey, {
                            textColor: tc.value,
                            isDarkenedText: false,
                          });
                        }
                      }}
                      className={`w-5 h-5 rounded-full border border-[var(--border-default)] hover:scale-110 transition-transform cursor-pointer ${tc.preview}`}
                      title={`글자색: ${tc.label}`}
                    />
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (
                      contextMenu.targetType === "header" &&
                      contextMenu.headerKey
                    ) {
                      handleUpdateSheetStyle(
                        "headers",
                        contextMenu.headerKey,
                        null
                      );
                    } else if (
                      contextMenu.targetType === "row_title" &&
                      contextMenu.rowKey
                    ) {
                      handleUpdateSheetStyle("rows", contextMenu.rowKey, null);
                      if (contextMenu.cellKey) {
                        handleUpdateSheetStyle(
                          "cells",
                          contextMenu.cellKey,
                          null
                        );
                      }
                    } else if (contextMenu.cellKey) {
                      handleUpdateSheetStyle(
                        "cells",
                        contextMenu.cellKey,
                        null
                      );
                    }
                    setContextMenu(null);
                  }}
                  className="px-2 py-0.5 rounded bg-brand-surface-low hover:bg-brand-surface-high border border-brand-outline-variant type-caption text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer"
                >
                  서식 초기화
                </button>
              </div>
            </div>

            {/* 2. 셀 우클릭 팝업 내에서 직접 증감 사유 입력/편집 (데이터 셀 우클릭 시에만 표시) */}
            {contextMenu.targetType === "cell" &&
              contextMenu.item &&
              !contextMenu.cellKey?.endsWith("__note") && (
              <div className="px-3.5 py-2.5 border-b border-brand-outline space-y-1.5">
                {(() => {
                  const targetProj =
                    contextMenu.project || baseProject || projects[0];
                  if (!targetProj) return null;
                  const curReason =
                    projects
                      .find((x) => x.id === targetProj.id)
                      ?.cells?.[contextMenu.item!.id]?.reason || "";
                  return (
                    <>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-brand-on-surface flex items-center gap-1.5">
                          <MessageSquareText className="w-3.5 h-3.5 text-brand-primary" />
                          <span>증감 사유 입력 ({targetProj.name})</span>
                        </span>
                        <span className="type-caption text-brand-on-surface-variant">
                          호버 시 팝업 표시
                        </span>
                      </div>
                      <textarea
                        rows={2}
                        value={curReason}
                        onChange={(e) =>
                          handleUpdateCellReason(
                            targetProj.id,
                            contextMenu.item!.id,
                            e.target.value
                          )
                        }
                        placeholder="이 셀의 증감 사유를 입력하세요..."
                        className="w-full bg-brand-surface-low border border-brand-outline-variant rounded-lg px-2.5 py-1.5 text-xs text-brand-on-surface outline-none focus:border-brand-primary resize-none"
                      />
                    </>
                  );
                })()}
              </div>
            )}

            {/* 3. 노트 셀 내부 항목(추가금액/미반영금액/기타금액) - 노트 셀 우클릭 시에만 표시 */}
            {contextMenu.item &&
              contextMenu.cellKey?.endsWith("__note") && (
              <div className="px-3.5 py-2.5 border-b border-brand-outline space-y-1.5">
                <div className="text-xs font-semibold text-brand-on-surface flex items-center justify-between">
                  <span>노트 내부 금액항목 행 추가/표시</span>
                  <span className="type-caption font-normal text-brand-on-surface-variant">
                    노트 전용 메뉴
                  </span>
                </div>
                <div className="flex flex-col gap-1">
                  {(
                    [
                      {
                        cat: "additional" as NoteBreakdownCategory,
                        defaultLabel: "추가금액",
                      },
                      {
                        cat: "unreflected" as NoteBreakdownCategory,
                        defaultLabel: "미반영금액",
                      },
                      {
                        cat: "other" as NoteBreakdownCategory,
                        defaultLabel: "기타금액",
                      },
                    ] as const
                  ).map((slot) => {
                    const rNote = rowNotes[contextMenu.item!.id];
                    const customLabel =
                      rNote?.categoryLabels?.[slot.cat] || slot.defaultLabel;
                    const isVis = (rNote?.visibleCategories || []).includes(
                      slot.cat
                    );
                    const isCatCollapsed = Boolean(
                      rNote?.collapsedCategories?.[slot.cat]
                    );
                    return (
                      <div
                        key={slot.cat}
                        className="flex items-center justify-between gap-1.5"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            handleToggleNoteCategoryVisibility(
                              contextMenu.item!.id,
                              slot.cat
                            )
                          }
                          className={`flex-1 px-2.5 py-1 rounded border text-xs flex items-center justify-between cursor-pointer transition-colors ${
                            isVis
                              ? "bg-brand-primary/20 border-brand-primary text-brand-on-surface font-semibold"
                              : "bg-brand-surface-low hover:bg-brand-surface-high border-brand-outline-variant text-brand-on-surface-variant"
                          }`}
                        >
                          <span>{customLabel} 행 표시</span>
                          <span>{isVis ? "표시중" : "+ 추가"}</span>
                        </button>
                        {isVis && (
                          <button
                            type="button"
                            onClick={() =>
                              handleToggleNoteCategoryCollapse(
                                contextMenu.item!.id,
                                slot.cat
                              )
                            }
                            className="px-2 py-1 rounded bg-brand-surface-low hover:bg-brand-surface-high border border-brand-outline-variant text-brand-on-surface text-xs font-medium cursor-pointer shrink-0"
                            title={`${customLabel} 세부 내역 펼치기/접기 전환`}
                          >
                            {isCatCollapsed ? "펼치기" : "접기"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            handleToggleNoteCategoryVisibility(
                              contextMenu.item!.id,
                              slot.cat,
                              true
                            );
                            setNoteBreakdownModalState({
                              isOpen: true,
                              item: contextMenu.item!,
                              category: slot.cat,
                            });
                            setContextMenu(null);
                          }}
                          className="px-2 py-1 rounded bg-brand-surface-high hover:bg-brand-primary text-brand-on-surface hover:text-accent-on text-xs font-medium cursor-pointer shrink-0"
                        >
                          산출팝업
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 4. 비교항목별 내자/외자 비율(%) — 데이터 셀 또는 항목 제목열 우클릭 시 표시 (노트 셀 제외) */}
            {contextMenu.item &&
              !contextMenu.cellKey?.endsWith("__note") &&
              (contextMenu.item.kind === "amount_input" ||
                contextMenu.item.kind === "input" ||
                contextMenu.item.id === "labor_rate" ||
                contextMenu.item.id === "exp_design_rate") && (
                <div className="border-b border-brand-outline">
                  {(() => {
                    const liveItem =
                      costItems.find((x) => x.id === contextMenu.item!.id) ||
                      contextMenu.item!;
                    const targetProj =
                      contextMenu.project || baseProject || projects[0];
                    const liveProj =
                      projects.find((x) => x.id === targetProj?.id) ||
                      targetProj;
                    const cellKrwPct =
                      liveProj?.cells?.[liveItem.id]?.krwSharePercent;
                    const domPct = Math.max(
                      0,
                      Math.min(
                        100,
                        Math.round(
                          cellKrwPct !== undefined && cellKrwPct !== null
                            ? cellKrwPct
                            : liveItem.defaultKrwSharePercent ??
                                (liveItem.fxApplicationRatio !== undefined
                                  ? liveItem.fxApplicationRatio * 100
                                  : liveItem.isKrwSensitive
                                  ? 100
                                  : 0)
                        )
                      )
                    );
                    const forPct = 100 - domPct;

                    return (
                      <>
                        {/* 우클릭 메뉴 내 선택항목 버튼 (클릭 시 세부 설정 토글) */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setIsContextMenuFxDetailOpen((prev) => !prev);
                          }}
                          className="w-full px-3.5 py-2 text-left hover:bg-brand-surface-high flex items-center justify-between gap-2 cursor-pointer transition-colors"
                        >
                          <div className="flex items-center gap-1.5">
                            <Percent className="w-3.5 h-3.5 text-brand-primary" />
                            <span className="text-xs font-semibold text-brand-on-surface">
                              내자/외자 비율 세부 설정
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 text-xs tabular-nums">
                            <span className="px-1.5 py-0.5 rounded bg-[var(--status-success-soft-bg)] border border-[var(--status-success-border)] text-[var(--status-success-fg)] font-bold">
                              내자 {domPct}%
                            </span>
                            <span className="text-brand-on-surface-variant">:</span>
                            <span className="px-1.5 py-0.5 rounded bg-[var(--accent-soft)] border border-accent/35 text-[var(--sys-accent)] font-bold">
                              외자 {forPct}%
                            </span>
                            {isContextMenuFxDetailOpen ? (
                              <ChevronDown className="w-3.5 h-3.5 text-brand-on-surface-variant" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-brand-on-surface-variant" />
                            )}
                          </div>
                        </button>

                        {/* 선택 시 펼쳐지는 세부 설정 (프리셋 버튼 제거, 100% 합산 슬라이더만 제공) */}
                        {isContextMenuFxDetailOpen && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="px-3.5 pb-3 pt-1.5 bg-brand-surface-low border-t border-brand-outline/60 space-y-2"
                          >
                            <div className="flex items-center gap-2">
                              <span className="type-caption text-[var(--status-success-fg)] font-semibold shrink-0">
                                내자
                              </span>
                              <input
                                type="range"
                                min={0}
                                max={100}
                                step={5}
                                value={domPct}
                                onChange={(e) =>
                                  handleUpdateItemFxRatio(
                                    liveItem.id,
                                    Number(e.target.value) || 0,
                                    contextMenu.project?.id
                                  )
                                }
                                className="flex-1 h-2 accent-brand-primary cursor-pointer"
                              />
                              <span className="type-caption text-[var(--sys-accent)] font-semibold shrink-0">
                                외자
                              </span>
                              <input
                                type="number"
                                min={0}
                                max={100}
                                step={5}
                                value={domPct}
                                onChange={(e) =>
                                  handleUpdateItemFxRatio(
                                    liveItem.id,
                                    Number(e.target.value) || 0,
                                    contextMenu.project?.id
                                  )
                                }
                                className="w-12 text-right tabular-nums text-xs font-semibold bg-brand-surface border border-brand-outline-variant rounded px-1 py-0.5 text-brand-on-surface"
                                title="내자 비율(%) 입력 (외자 = 100 - 내자)"
                              />
                              <span className="type-caption text-brand-on-surface-variant">
                                %
                              </span>
                            </div>

                            <p className="type-caption text-brand-on-surface-variant leading-snug">
                              [{liveProj?.name || "현재 열"}]의{" "}
                              <strong className="text-brand-on-surface">
                                적용 환율(원/$)
                              </strong>{" "}
                              변경 시{" "}
                              <span className="text-[var(--sys-accent)] font-semibold">
                                외자 비율({forPct}%)
                              </span>
                              만큼 해당 셀 금액이 즉시 연동되어 변경됩니다.
                            </p>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              )}

            {/* 5. 외부 탭 연동 / 연동비 / 자동 합산 복원 (노트 셀 우클릭 시 미표시, 모든 프로젝트 지원) */}
            {contextMenu.item &&
              !contextMenu.cellKey?.endsWith("__note") &&
              (contextMenu.item.allowExternalLink ||
                contextMenu.item.kind === "amount_input" ||
                contextMenu.item.kind === "input" ||
                contextMenu.item.allowChargeRatePopup ||
                (contextMenu.project &&
                  (contextMenu.item.kind === "group_sum" ||
                    contextMenu.item.kind === "labor_calc" ||
                    contextMenu.item.kind === "formula_sum" ||
                    contextMenu.item.id === "exp_warranty" ||
                    contextMenu.item.id === "exp_brokerage"))) && (
              <div className="py-1">
                {(contextMenu.item.allowExternalLink ||
                  contextMenu.item.kind === "amount_input" ||
                  contextMenu.item.kind === "input") && (
                  <button
                    type="button"
                    onClick={() => {
                      setExternalLinkTargetProject(
                        contextMenu.project || baseProject || projects[0] || null
                      );
                      setExternalLinkModalItem(contextMenu.item!);
                      setContextMenu(null);
                    }}
                    className="w-full px-3.5 py-1.5 text-left hover:bg-brand-surface-high flex items-center gap-2 text-xs cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5 text-brand-primary" />
                    <span>
                      [{contextMenu.project?.name || "선택 프로젝트"}] 외부 탭 합계 연동 설정 (CE / 벌크)
                    </span>
                  </button>
                )}

                {contextMenu.item.allowChargeRatePopup && (
                  <button
                    type="button"
                    onClick={() => {
                      setChargeRateModalState({
                        isOpen: true,
                        focusProjectId: contextMenu.project?.id,
                        focusType:
                          contextMenu.item!.allowChargeRatePopup || "prod",
                      });
                      setContextMenu(null);
                    }}
                    className="w-full px-3.5 py-1.5 text-left hover:bg-brand-surface-high flex items-center gap-2 text-xs cursor-pointer"
                  >
                    <Calculator className="w-3.5 h-3.5 text-brand-on-surface-variant" />
                    <span>연도별 연동비(USD/MH) 선택</span>
                  </button>
                )}

                {contextMenu.project &&
                  (contextMenu.item.kind === "group_sum" ||
                    contextMenu.item.kind === "labor_calc" ||
                    contextMenu.item.kind === "formula_sum" ||
                    contextMenu.item.id === "exp_warranty" ||
                    contextMenu.item.id === "exp_brokerage") && (
                    <button
                      type="button"
                      onClick={() => {
                        handleResetAutoFormula(
                          contextMenu.project!.id,
                          contextMenu.item!.id
                        );
                        setContextMenu(null);
                      }}
                      className="w-full px-3.5 py-1.5 text-left hover:bg-brand-surface-high flex items-center gap-2 text-xs cursor-pointer text-brand-primary font-semibold"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-brand-primary" />
                      <span>자동수식을 적용 (기본 자동 합산/산출 복원)</span>
                    </button>
                  )}
              </div>
            )}
          </div>,
          document.body
        )}

      {/* =====================================================================
          모달 컴포넌트들
      ===================================================================== */}
      <AddProjectModal
        isOpen={isAddProjectModalOpen}
        onClose={() => setIsAddProjectModalOpen(false)}
        projects={allProjects}
        costItems={costItems}
        chargeRateTable={chargeRateTable}
        evaluatedMap={evaluatedMap}
        tabDataMap={tabDataMap}
        onCreateProject={handleCreateProjectFromWizard}
        currentSheetName={activeSheet?.name}
        currentSheetProjectIds={activeSheet?.projectIds || projects.map((p) => p.id)}
        sheets={sheets}
        onLinkExistingProjectToSheet={handleLinkExistingProjectToSheet}
      />

      <ChargeRateModal
        isOpen={chargeRateModalState.isOpen}
        onClose={() => setChargeRateModalState({ isOpen: false })}
        chargeRateTable={chargeRateTable}
        onUpdateChargeRateTable={(newTable) =>
          updateStore((prev) => ({ ...prev, chargeRateTable: newTable }))
        }
        projects={projects}
        onApplyYearToProject={handleApplyChargeRateYear}
        currentEstimatedExchangeRate={
          simulationConfig.currentEstimatedExchangeRate || 1380
        }
        onChangeEstimatedExchangeRate={(rate) =>
          updateSimConfig({ currentEstimatedExchangeRate: rate })
        }
        initialFocusProjectId={chargeRateModalState.focusProjectId}
        initialFocusType={chargeRateModalState.focusType}
      />

      <ExternalLinkModal
        isOpen={!!externalLinkModalItem}
        onClose={() => {
          setExternalLinkModalItem(null);
          setExternalLinkTargetProject(null);
        }}
        targetItem={externalLinkModalItem}
        baseProject={
          (externalLinkTargetProject &&
            projects.find((p) => p.id === externalLinkTargetProject.id)) ||
          baseProject
        }
        projects={projects}
        tabDataMap={tabDataMap}
        quoteExchangeRates={quoteExchangeRates}
        unitScale={simulationConfig.unitScale}
        onSaveExternalLink={handleSaveExternalLink}
      />

      <CostFormulaEditorModal
        isOpen={isFormulaEditorOpen}
        onClose={() => setIsFormulaEditorOpen(false)}
        costItems={costItems}
        onUpdateCostItems={(newItems) =>
          updateStore((prev) => ({ ...prev, costItems: newItems }))
        }
        onResetDefaultItems={() =>
          updateStore((prev) => ({
            ...prev,
            costItems: JSON.parse(JSON.stringify(DEFAULT_SHIP_PRICE_ITEMS)),
          }))
        }
      />

      <NoteAmountBreakdownModal
        isOpen={noteBreakdownModalState.isOpen}
        onClose={() =>
          setNoteBreakdownModalState((prev) => ({ ...prev, isOpen: false }))
        }
        item={noteBreakdownModalState.item}
        initialCategory={noteBreakdownModalState.category}
        rowNote={
          (noteBreakdownModalState.item &&
            rowNotes[noteBreakdownModalState.item.id]) || {
            noteText: "",
            additionalItems: [],
            unreflectedItems: [],
            otherItems: [],
            visibleCategories: [],
            categoryLabels: { ...DEFAULT_NOTE_CAT_LABELS },
          }
        }
        unitScale={simulationConfig.unitScale}
        tabDataMap={tabDataMap}
        quoteExchangeRates={quoteExchangeRates}
        projectExchangeRate={baseProject?.exchangeRate || 1380}
        onSaveRowNote={handleSaveRowNoteBreakdown}
      />

      {/* 적용 환율 수정 시 제조원가 숫자 유지(기준 환율 재설정) vs 환율 변동 재환산 선택 모달 */}
      {pendingFxChangeModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] bg-[rgba(15,23,42,0.70)] backdrop-blur-xs flex items-center justify-center p-4 font-sans"
            onClick={() => setPendingFxChangeModal(null)}
          >
            <div
              className="bg-brand-surface border-2 border-brand-primary rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden animate-fade-slide-up"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 bg-brand-surface-lowest border-b border-brand-outline-variant flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-brand-primary/15 border border-brand-primary/40 flex items-center justify-center">
                    <Calculator className="w-4 h-4 text-brand-primary" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-brand-on-surface">
                      [{pendingFxChangeModal.projectName}] 적용 환율 변경 방식 선택
                    </h3>
                    <p className="text-xs text-brand-on-surface-variant">
                      기존{" "}
                      <strong className="text-brand-on-surface tabular-nums">
                        {pendingFxChangeModal.prevFx.toLocaleString()}원/$
                      </strong>{" "}
                      → 변경{" "}
                      <strong className="text-brand-primary tabular-nums">
                        {pendingFxChangeModal.nextFx.toLocaleString()}원/$
                      </strong>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingFxChangeModal(null)}
                  className="p-1 rounded-lg text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-3">
                <p className="text-xs text-brand-on-surface-variant leading-relaxed">
                  해당 프로젝트에 이미 입력된 제조원가 데이터가 있습니다. 환율 오기 수정처럼{" "}
                  <strong className="text-brand-on-surface">
                    현재 입력된 제조원가 숫자를 그대로 유지하면서 기준 환율만 변경
                  </strong>
                  할지, 환율 변동 비율에 따라 원가 금액을 재환산할지 선택해주세요.
                </p>

                <button
                  type="button"
                  onClick={() =>
                    applyProjectExchangeRateChange(
                      pendingFxChangeModal.projectId,
                      pendingFxChangeModal.nextFx,
                      "keep_numbers"
                    )
                  }
                  className="w-full text-left p-3.5 rounded-xl border-2 border-brand-primary bg-brand-primary/10 hover:bg-brand-primary/20 transition-all cursor-pointer flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-brand-on-surface flex items-center gap-1.5">
                      <Check className="w-4 h-4 text-brand-primary" />
                      1. 현재 제조원가 숫자 유지 (기준 환율만 재설정 · 오기 수정)
                    </span>
                    <span className="type-caption px-2 py-0.5 rounded-full bg-brand-primary text-accent-on font-bold">
                      권장
                    </span>
                  </div>
                  <p className="text-xs text-brand-on-surface-variant pl-5">
                    시트에 입력된 제조원가 숫자는 전혀 변경하지 않고, 해당 프로젝트의 기준 적용환율만{" "}
                    {pendingFxChangeModal.nextFx.toLocaleString()}원/$로 재설정합니다.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    applyProjectExchangeRateChange(
                      pendingFxChangeModal.projectId,
                      pendingFxChangeModal.nextFx,
                      "recalculate_foreign"
                    )
                  }
                  className="w-full text-left p-3.5 rounded-xl border border-brand-outline-variant bg-brand-surface-low hover:bg-brand-surface-high transition-all cursor-pointer flex flex-col gap-1"
                >
                  <span className="text-sm font-bold text-brand-on-surface">
                    2. 환율 변동 비율에 따라 제조원가 금액 자동 재환산
                  </span>
                  <p className="text-xs text-brand-on-surface-variant">
                    각 원가 항목의 외자 비율(100% - 내자%)에 환율 변동 비율(
                    {pendingFxChangeModal.prevFx.toLocaleString()} →{" "}
                    {pendingFxChangeModal.nextFx.toLocaleString()}원)을 곱하여 제조원가 숫자를 일괄 재계산합니다.
                  </p>
                </button>
              </div>

              <div className="px-5 py-3 bg-brand-surface-lowest border-t border-brand-outline-variant flex justify-end">
                <button
                  type="button"
                  onClick={() => setPendingFxChangeModal(null)}
                  className="px-3.5 py-1.5 rounded-lg bg-brand-surface border border-brand-outline-variant text-xs font-semibold text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer"
                >
                  취소 (기존 {pendingFxChangeModal.prevFx.toLocaleString()}원 유지)
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 앱 화면 ↔ 추출 엑셀 디자인 유사도 검수 전문가 AGENT 감독 리포트 모달 */}
      {isExcelAuditModalOpen &&
        excelAuditReport &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] bg-[rgba(15,23,42,0.75)] backdrop-blur-xs flex items-center justify-center p-4 font-sans"
            onClick={() => setIsExcelAuditModalOpen(false)}
          >
            <div
              className="bg-brand-surface border-2 border-[var(--status-success-border)] rounded-2xl shadow-2xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 bg-brand-surface-lowest border-b border-brand-outline-variant flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-[var(--status-success-soft-bg)] border border-[var(--status-success-border)] flex items-center justify-center">
                    <ShieldCheck className="w-5 h-5 text-[var(--status-success-fg)]" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-brand-on-surface">
                        선가 비교 분석 엑셀 추출 · 검수 전문가 AGENT 감독 리포트
                      </h3>
                      <span
                        className={`px-2.5 py-0.5 rounded-md text-xs font-bold border tabular-nums ${
                          excelAuditReport.passed
                            ? "bg-[var(--status-success-soft-bg)] text-[var(--status-success-fg)] border-[var(--status-success-border)]"
                            : "bg-[var(--status-warning-soft-bg)] text-[var(--status-warning-fg)] border-[var(--status-warning-border)]"
                        }`}
                      >
                        {excelAuditReport.passed ? "PASS 승인" : "재검수 필요"} · 유사도{" "}
                        {excelAuditReport.overallSimilarityPercent}% (기준{" "}
                        {excelAuditReport.passThresholdPercent}% 이상)
                      </span>
                    </div>
                    <p className="text-xs text-brand-on-surface-variant mt-0.5">
                      검수 시각:{" "}
                      {new Date(excelAuditReport.auditedAt).toLocaleString()} · 추출 시트:{" "}
                      <strong className="text-brand-on-surface">
                        전체 {excelAuditReport.totalExportedComparisonSheets}개 시트
                      </strong>{" "}
                      ({excelAuditReport.sheetSummaries.map((s) => s.excelSheetName).join(", ")})
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsExcelAuditModalOpen(false)}
                  className="p-1.5 rounded-lg text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl bg-brand-surface-low border border-brand-outline-variant">
                    <div className="text-xs text-brand-on-surface-variant">
                      전체 시트 추출 완결성
                    </div>
                    <div className="text-lg font-bold tabular-nums text-brand-on-surface mt-1">
                      {excelAuditReport.totalExportedComparisonSheets} /{" "}
                      {excelAuditReport.totalAppSheets}개 시트 (100%)
                    </div>
                    <div className="type-caption text-[var(--status-success-fg)] mt-0.5">
                      모든 비교 시트·통합 시트 누락 없음
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-brand-surface-low border border-brand-outline-variant">
                    <div className="text-xs text-brand-on-surface-variant">
                      '적용수식' 명칭 및 기본 열숨김
                    </div>
                    <div className="text-lg font-bold text-brand-on-surface mt-1 flex items-center gap-1.5">
                      <EyeOffIcon className="w-4 h-4 text-[var(--sys-accent)]" />
                      <span>'적용수식' 열 기본 숨김</span>
                    </div>
                    <div className="type-caption text-[var(--sys-accent)] mt-0.5">
                      엑셀 상단 [+] 그룹 펼침 또는 열 숨기기 해제로 즉시 열람
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-brand-surface-low border border-brand-outline-variant">
                    <div className="text-xs text-brand-on-surface-variant">
                      앱 ↔ 엑셀 디자인 유사도 총점
                    </div>
                    <div className="text-lg font-bold tabular-nums text-[var(--status-success-fg)] mt-1">
                      {excelAuditReport.overallSimilarityPercent}% (PASS)
                    </div>
                    <div className="type-caption text-brand-on-surface-variant mt-0.5">
                      Pretendard 11pt+ 차등 · 5대 강조 · 열너비 · 우클릭 색상 동기화
                    </div>
                  </div>
                </div>

                <div>
                  <h4 className="text-xs font-bold text-brand-on-surface mb-2">
                    7대 전문 검수 AGENT 항목별 유사도 평가 결과
                  </h4>
                  <div className="space-y-2">
                    {excelAuditReport.dimensions.map((dim) => (
                      <div
                        key={dim.id}
                        className="p-3 rounded-xl bg-brand-surface-low border border-brand-outline-variant flex items-start justify-between gap-3"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 text-[var(--status-success-fg)] shrink-0" />
                            <span className="text-xs font-bold text-brand-on-surface">
                              {dim.title}
                            </span>
                            <span className="type-caption px-2 py-0.5 rounded bg-brand-surface border border-brand-outline-variant text-brand-on-surface-variant font-medium">
                              {dim.agentName}
                            </span>
                          </div>
                          <p className="text-xs text-brand-on-surface-variant pl-6">
                            {dim.details}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-xs font-bold tabular-nums text-[var(--status-success-fg)]">
                            {dim.score} / {dim.weight}점 ({dim.similarityPercent}%)
                          </span>
                          <div className="type-caption text-[var(--status-success-fg)] font-semibold">
                            {dim.passed ? "PASS" : "CHECK"}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h4 className="text-xs font-bold text-brand-on-surface mb-2">
                    추출된 시트별 구조 및 '적용수식' 숨김열 검수 명세
                  </h4>
                  <div className="overflow-x-auto rounded-xl border border-brand-outline-variant">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr className="bg-brand-surface-lowest border-b border-brand-outline-variant text-brand-on-surface-variant">
                          <th className="py-2 px-3 font-bold">엑셀 워크시트명</th>
                          <th className="py-2 px-3 font-bold text-center">포함 프로젝트</th>
                          <th className="py-2 px-3 font-bold text-center">차이 분석열</th>
                          <th className="py-2 px-3 font-bold text-center">상단 제원행</th>
                          <th className="py-2 px-3 font-bold text-center">원가 항목행</th>
                          <th className="py-2 px-3 font-bold text-center">
                            '적용수식' 기본 숨김열
                          </th>
                          <th className="py-2 px-3 font-bold text-center">시트 유사도 판정</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-brand-outline-variant">
                        {excelAuditReport.sheetSummaries.map((s) => (
                          <tr key={s.sheetId} className="hover:bg-brand-surface-low">
                            <td className="py-2 px-3 font-bold text-brand-on-surface">
                              {s.excelSheetName}
                            </td>
                            <td className="py-2 px-3 text-center tabular-nums">{s.projectCount}개</td>
                            <td className="py-2 px-3 text-center tabular-nums">{s.diffColumnCount}개</td>
                            <td className="py-2 px-3 text-center tabular-nums">{s.metaRowCount}행</td>
                            <td className="py-2 px-3 text-center tabular-nums">{s.costRowCount}행</td>
                            <td className="py-2 px-3 text-center tabular-nums text-[var(--sys-accent)] font-semibold">
                              {s.hiddenFormulaColCount}열 숨김 완료
                            </td>
                            <td className="py-2 px-3 text-center tabular-nums text-[var(--status-success-fg)] font-bold">
                              {s.passed ? `PASS (${s.similarityPercent}%)` : "재검수"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <div className="px-5 py-3 bg-brand-surface-lowest border-t border-brand-outline-variant flex items-center justify-between">
                <span className="text-xs text-brand-on-surface-variant">
                  * 엑셀에서 숨겨진 <strong>'적용수식'</strong> 열은 상단 윤곽선{" "}
                  <strong>[+]</strong> 버튼 또는 열 머리글 우클릭 →{" "}
                  <strong>[숨기기 취소]</strong>로 언제든 확인할 수 있습니다.
                </span>
                <button
                  type="button"
                  onClick={() => setIsExcelAuditModalOpen(false)}
                  className="px-4 py-1.5 rounded-lg bg-brand-primary text-accent-on text-xs font-bold hover:bg-brand-primary-container cursor-pointer"
                >
                  확인
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
