import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { Requirement, Column, ShipInfoConfig } from '../types';
import { SHIP_INFO_REQUIREMENTS, SHIP_INFO_COLUMNS } from '../data';
import { 
  Plus, Trash2, GripVertical, GripHorizontal, Image as ImageIcon,
  Maximize2, Download, Search, RefreshCw, X, Filter, Calculator,
  ChevronDown, ChevronUp, ChevronRight, Upload, FileJson, FileDown, Layers,
  Undo2, Redo2, Lock, Unlock, Settings2, CheckSquare, Square, MinusSquare, RotateCcw,
  Check, ListFilter, Eye, EyeOff, ArrowDown, ArrowUp, Sparkles, LayoutGrid,
  StickyNote, Hash, Copy, AlignLeft, Edit3, MessageSquare, Percent, Target, BarChart2, ShieldCheck
} from 'lucide-react';
import { saveAs } from 'file-saver';
import { useIsLightMode, adaptTextColorForTheme } from '../utils/themeColorAdapter';
import {
  exportShipInfoToExcel,
  formatShipInfoCellValue,
  loadLatestShipInfoExcelAuditReport,
  ShipInfoExcelAuditReport,
  autoTrimAndNormalizeShipImageUrl,
  autoTrimAndNormalizeShipImageElement,
} from './shipinfo/shipInfoExcelExport';
import ShipInfoExcelAuditModal from './shipinfo/ShipInfoExcelAuditModal';

interface ShipInfoDashboardProps {
  tabId: string;
  data: {
    requirements: Requirement[];
    columns: Column[];
    shipInfoConfig?: ShipInfoConfig;
  };
  onUpdateData: (tabId: string, newData: { requirements: Requirement[]; columns: Column[]; shipInfoConfig?: ShipInfoConfig }) => void;
  dbPath?: string;
}

const AutoResizeTextarea = ({ id, value, onChange, className, placeholder, readOnly, onContextMenu, onClick, onMouseDown, onFocus, onPaste, onKeyDown, title }: any) => {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.style.height = 'auto';
      ref.current.style.height = ref.current.scrollHeight + 'px';
    }
  }, [value]);
  return (
    <textarea
      id={id}
      ref={ref}
      value={value}
      onChange={onChange}
      onContextMenu={onContextMenu}
      onClick={onClick}
      onMouseDown={onMouseDown}
      onFocus={onFocus}
      onPaste={onPaste}
      onKeyDown={onKeyDown}
      className={`resize-none overflow-hidden block ${className}`}
      rows={1}
      placeholder={placeholder}
      readOnly={readOnly}
      title={title}
    />
  );
};

// Excel / TSV / HTML Clipboard parsing helper (matching CE Dashboard Spreadsheet)
const parseClipboardData = (e: React.ClipboardEvent): string[][] => {
  const html = e.clipboardData.getData("text/html");
  const isHtmlTable = html && html.match(/<table/i);
  if (isHtmlTable) {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, "text/html");
      const trs = doc.querySelectorAll("tr");
      if (trs.length > 0) {
        const pasteData: string[][] = [];
        trs.forEach((tr) => {
          const rowData: string[] = [];
          const tds = tr.querySelectorAll("td, th");
          if (tds.length === 0) return;
          tds.forEach((td) => {
            let text = td.textContent || "";
            text = text.replace(/\u00a0/g, " ");
            rowData.push(text.trim());
          });
          if (rowData.length > 0) {
            pasteData.push(rowData);
          }
        });
        if (pasteData.length > 0) return pasteData;
      }
    } catch (err) {
      console.error("HTML parsing for paste failed", err);
    }
  }

  const text = e.clipboardData.getData("text");
  if (!text) return [];

  // TSV Parser with quote and newline support
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];
    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        currentCell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "\t" && !inQuotes) {
      currentRow.push(currentCell);
      currentCell = "";
    } else if (char === "\r" && nextChar === "\n" && !inQuotes) {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = "";
      i++;
    } else if (char === "\n" && !inQuotes) {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = "";
    } else {
      currentCell += char;
    }
  }
  if (currentCell !== "" || currentRow.length > 0) {
    currentRow.push(currentCell);
    if (currentRow.length !== 1 || currentRow[0] !== "") {
      rows.push(currentRow);
    }
  }
  return rows;
};

export default function ShipInfoDashboard({ tabId, data, onUpdateData, dbPath }: ShipInfoDashboardProps) {
  const isLightMode = useIsLightMode();
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [expandedImage, setExpandedImage] = useState<string | null>(null);
  const [excelAuditReport, setExcelAuditReport] = useState<ShipInfoExcelAuditReport | null>(() =>
    loadLatestShipInfoExcelAuditReport()
  );
  const [isExcelAuditModalOpen, setIsExcelAuditModalOpen] = useState<boolean>(false);
  
  const rawPropProjects = Array.isArray(data.requirements) && data.requirements.length > 0
    ? data.requirements
    : SHIP_INFO_REQUIREMENTS;
  const rawPropSpecs = Array.isArray(data.columns) && data.columns.length > 0
    ? data.columns
    : SHIP_INFO_COLUMNS;

  // 서버(JSON) / 백업(JSON)을 100% 단일 진실 공급원으로 신뢰:
  // 외부에서 전달된 data.requirements / data.columns가 유효할 때는 로컬 스냅샷(localStorage)으로 덮어쓰지 않고,
  // 서버 데이터를 로컬 스냅샷에 동기화하여 백업 파일 복원 시 오늘 작업한 로컬 캐시가 다시 살아나는 문제를 원천 차단
  const reconcileWithLiveBackup = useCallback(
    (
      baseReqs: Requirement[],
      baseSpecs: Column[],
      baseCfg?: ShipInfoConfig
    ): {
      requirements: Requirement[];
      columns: Column[];
      shipInfoConfig?: ShipInfoConfig;
      hasRestoredDiff: boolean;
    } => {
      const hasValidServerData =
        Array.isArray(data.requirements) &&
        data.requirements.length > 0 &&
        Array.isArray(data.columns) &&
        data.columns.length > 0;

      if (hasValidServerData) {
        try {
          localStorage.setItem(
            `ship_info_live_backup_${tabId}`,
            JSON.stringify({
              updatedAt: Date.now(),
              requirements: baseReqs,
              columns: baseSpecs,
              shipInfoConfig: baseCfg,
            })
          );
          if (Array.isArray(baseCfg?.hiddenRowIds)) {
            localStorage.setItem(`ship_info_hidden_rows_${tabId}`, JSON.stringify(baseCfg.hiddenRowIds));
          }
          if (Array.isArray(baseCfg?.deletedRowIds)) {
            localStorage.setItem(`ship_info_deleted_rows_${tabId}`, JSON.stringify(baseCfg.deletedRowIds));
          }
        } catch {}
        return {
          requirements: baseReqs,
          columns: baseSpecs,
          shipInfoConfig: baseCfg,
          hasRestoredDiff: false,
        };
      }

      try {
        const deletedRaw = localStorage.getItem(`ship_info_deleted_rows_${tabId}`);
        const deletedSet = new Set<string>(deletedRaw ? JSON.parse(deletedRaw) : []);

        const backupRaw = localStorage.getItem(`ship_info_live_backup_${tabId}`);
        if (!backupRaw) {
          return { requirements: baseReqs, columns: baseSpecs, shipInfoConfig: baseCfg, hasRestoredDiff: false };
        }
        const backup = JSON.parse(backupRaw);
        if (!backup || !Array.isArray(backup.columns) || !Array.isArray(backup.requirements)) {
          return { requirements: baseReqs, columns: baseSpecs, shipInfoConfig: baseCfg, hasRestoredDiff: false };
        }

        const filteredCols = backup.columns.filter((c: any) => c && c.id && !deletedSet.has(c.id));
        return {
          requirements: backup.requirements,
          columns: filteredCols.length > 0 ? filteredCols : baseSpecs,
          shipInfoConfig: backup.shipInfoConfig || baseCfg,
          hasRestoredDiff: true,
        };
      } catch {
        return { requirements: baseReqs, columns: baseSpecs, shipInfoConfig: baseCfg, hasRestoredDiff: false };
      }
    },
    [tabId, data.requirements, data.columns]
  );

  const [, setLiveRenderTick] = useState(0);

  // Live synchronous reference to prevent stale closure overwrites during rapid row add + cell/label edit + tab switch
  const latestDataRef = useRef<{
    requirements: Requirement[];
    columns: Column[];
    projects: Requirement[];
    specs: Column[];
    shipInfoConfig?: ShipInfoConfig;
  }>({
    requirements: rawPropProjects,
    columns: rawPropSpecs,
    projects: rawPropProjects,
    specs: rawPropSpecs,
    shipInfoConfig: data.shipInfoConfig,
  });

  const lastExternalPropSigRef = useRef<string>('');
  const incomingPropSig = `${rawPropProjects.length}:${rawPropSpecs.map((s) => `${s.id}:${s.label}:${s.description || ''}`).join('|')}:${JSON.stringify(rawPropProjects.map((p) => [p.id, p.title, p.customColumns]))}`;

  if (incomingPropSig !== lastExternalPropSigRef.current) {
    lastExternalPropSigRef.current = incomingPropSig;
    const reconciled = reconcileWithLiveBackup(rawPropProjects, rawPropSpecs, data.shipInfoConfig);
    latestDataRef.current = {
      requirements: reconciled.requirements,
      columns: reconciled.columns,
      projects: reconciled.requirements,
      specs: reconciled.columns,
      shipInfoConfig: reconciled.shipInfoConfig,
    };
  }

  const projects = latestDataRef.current.requirements;
  const specs = latestDataRef.current.columns;

  // Track rows added by the user so they are never hidden by showDiffOnly or stale filters
  const sessionAddedSpecIdsRef = useRef<Set<string>>(new Set());
  specs.forEach((s) => {
    if (s && (s.id.startsWith('SPEC-') || s.isCustom)) {
      sessionAddedSpecIdsRef.current.add(s.id);
    }
  });

  const lastConfigRef = useRef<string>(JSON.stringify(latestDataRef.current.shipInfoConfig || {}));

  const commitDataUpdate = useCallback(
    (
      updaterOrPatch:
        | {
            requirements?: Requirement[];
            columns?: Column[];
            shipInfoConfig?: ShipInfoConfig;
          }
        | ((prev: {
            requirements: Requirement[];
            columns: Column[];
            projects: Requirement[];
            specs: Column[];
            shipInfoConfig?: ShipInfoConfig;
          }) => {
            requirements: Requirement[];
            columns: Column[];
            shipInfoConfig?: ShipInfoConfig;
          })
    ) => {
      const prev = latestDataRef.current;
      const computed =
        typeof updaterOrPatch === 'function'
          ? updaterOrPatch(prev)
          : {
              requirements: updaterOrPatch.requirements ?? prev.requirements,
              columns: updaterOrPatch.columns ?? prev.columns,
              shipInfoConfig:
                updaterOrPatch.shipInfoConfig !== undefined
                  ? updaterOrPatch.shipInfoConfig
                  : prev.shipInfoConfig,
            };
      latestDataRef.current = {
        ...computed,
        projects: computed.requirements,
        specs: computed.columns,
      };
      lastExternalPropSigRef.current = `${computed.requirements.length}:${computed.columns.map((s) => `${s.id}:${s.label}:${s.description || ''}`).join('|')}:${JSON.stringify(computed.requirements.map((p) => [p.id, p.title, p.customColumns]))}`;
      if (computed.shipInfoConfig !== undefined) {
        lastConfigRef.current = JSON.stringify(computed.shipInfoConfig || {});
      }
      try {
        localStorage.setItem(
          `ship_info_live_backup_${tabId}`,
          JSON.stringify({
            updatedAt: Date.now(),
            requirements: computed.requirements,
            columns: computed.columns,
            shipInfoConfig: computed.shipInfoConfig,
          })
        );
      } catch {}
      setLiveRenderTick((t) => t + 1);
      onUpdateData(tabId, computed);
    },
    [onUpdateData, tabId]
  );

  // On mount, if live backup had restored custom rows or values not yet in parent state, push them up immediately
  useEffect(() => {
    const cur = latestDataRef.current;
    if (
      cur.columns.length !== rawPropSpecs.length ||
      !Array.isArray(data.requirements) ||
      data.requirements.length === 0
    ) {
      onUpdateData(tabId, {
        requirements: cur.requirements,
        columns: cur.columns,
        shipInfoConfig: cur.shipInfoConfig,
      });
    }
  }, [tabId]);

  // Auto-inject or ensure 'TYPE' row has group header property (isGroup: true) by default
  const typeSpecInjected = useRef(false);
  useEffect(() => {
    const curSpecs = latestDataRef.current.columns;
    const curProjects = latestDataRef.current.requirements;
    const existingTypeSpec = curSpecs.find(s => s.label.toLowerCase() === 'type' || s.label === '함종');
    if (existingTypeSpec) {
      if (!existingTypeSpec.isGroup || existingTypeSpec.label !== 'TYPE') {
        commitDataUpdate((prev) => ({
          ...prev,
          columns: prev.columns.map(s => s.id === existingTypeSpec.id ? { ...s, label: 'TYPE', isGroup: true } : s),
        }));
      }
    } else if (!typeSpecInjected.current) {
      typeSpecInjected.current = true;
      const typeSpecId = `GRP-TYPE-${Date.now()}`;
      const types = ['FFX', 'KDX', 'OPV'];
      commitDataUpdate((prev) => {
        const baseSpecs = prev.columns.length > 0 ? prev.columns : SHIP_INFO_COLUMNS;
        const newSpecs = [{ id: typeSpecId, label: 'TYPE', isGroup: true }, ...baseSpecs];
        const baseProjs = prev.requirements.length > 0 ? prev.requirements : SHIP_INFO_REQUIREMENTS;
        const newProjects = baseProjs.map((p, i) => ({
          ...p,
          customColumns: {
            ...p.customColumns,
            [typeSpecId]: p.customColumns?.[typeSpecId] || p.customColumns?.spec_type || types[i % types.length],
          },
        }));
        return {
          ...prev,
          requirements: newProjects,
          columns: newSpecs,
        };
      });
    }
  }, [specs, projects, commitDataUpdate]);

  const initialConfig = data.shipInfoConfig;

  // Comparison & View Mode State (Synced across all users via data.json)
  const [isCompareMode, setIsCompareMode] = useState<boolean>(!!initialConfig?.isCompareMode);
  const [selectedProjectIds, setSelectedProjectIds] = useState<Set<string>>(
    new Set(initialConfig?.selectedProjectIds || [])
  );
  const [baselineProjectId, setBaselineProjectId] = useState<string | null>(
    initialConfig?.baselineProjectId || null
  );
  const [showDiffOnly, setShowDiffOnly] = useState<boolean>(!!initialConfig?.showDiffOnly);

  // Type Filter State (Independent - Synced)
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<string>(
    initialConfig?.selectedTypeFilter || 'ALL'
  );
  const typeSpec = specs.find(s => s.label.toLowerCase() === 'type' || s.label === '함종');
  const availableTypes = useMemo(() => {
    if (!typeSpec) return [];
    const types = projects.map(p => p.customColumns?.[typeSpec.id]).filter(t => t && t.trim() !== '');
    return Array.from(new Set(types));
  }, [projects, typeSpec]);

  // Generic Filter State (Synced)
  const [filterSpecId, setFilterSpecId] = useState<string | null>(
    initialConfig?.filterSpecId || null
  );
  const [filterValue, setFilterValue] = useState<string>(
    initialConfig?.filterValue || ''
  );

  // Group Collapse State (Synced)
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(
    new Set(initialConfig?.collapsedGroups || [])
  );

  // Image Row Props State (Synced)
  const [imageRowProps, setImageRowProps] = useState<{
    isLocked?: boolean;
    isDimmed?: boolean;
    useComma?: boolean;
    useHashSymbol?: boolean;
    isUnderline?: boolean;
    textColor?: string;
  }>(initialConfig?.imageRowProps || {
    isLocked: true,
    isDimmed: false,
    useComma: false,
    useHashSymbol: false,
    isUnderline: false,
    textColor: '#38bdf8',
  });

  // Helper: merge any user-added custom spec rows (SPEC-*) into a visibleRowIds set unless explicitly hidden
  const enrichVisibleSetWithCustomSpecs = useCallback(
    (rawIds: string[], currentSpecs: Column[]): Set<string> | null => {
      if (!Array.isArray(rawIds) || rawIds.length === 0) return null;
      let explicitlyHidden = new Set<string>(
        Array.isArray(data.shipInfoConfig?.hiddenRowIds) ? data.shipInfoConfig.hiddenRowIds : []
      );
      if (explicitlyHidden.size === 0) {
        try {
          const hiddenStr = localStorage.getItem(`ship_info_hidden_rows_${tabId}`);
          if (hiddenStr) {
            const parsedHidden = JSON.parse(hiddenStr);
            if (Array.isArray(parsedHidden)) explicitlyHidden = new Set(parsedHidden);
          }
        } catch {}
      }

      const merged = new Set<string>(rawIds);
      currentSpecs.forEach((s) => {
        if (!s.isGroup && s.id.startsWith('SPEC-') && !explicitlyHidden.has(s.id)) {
          merged.add(s.id);
        }
      });

      const nonGroupCount = currentSpecs.filter((s) => !s.isGroup).length;
      if (nonGroupCount > 0 && merged.size >= nonGroupCount && explicitlyHidden.size === 0) {
        return null;
      }
      return merged;
    },
    [tabId, data.shipInfoConfig?.hiddenRowIds]
  );

  // Item Visibility Filter State
  const [visibleSpecIds, setVisibleSpecIds] = useState<Set<string> | null>(() => {
    if (initialConfig?.visibleRowIds && initialConfig.visibleRowIds.length > 0) {
      return enrichVisibleSetWithCustomSpecs(initialConfig.visibleRowIds, specs);
    }
    const saved = localStorage.getItem(`ship_info_visible_rows_${tabId}`);
    if (saved) {
      try {
        const arr = JSON.parse(saved);
        if (Array.isArray(arr) && arr.length > 0) {
          return enrichVisibleSetWithCustomSpecs(arr, specs);
        }
      } catch (e) {}
    }
    return null;
  });

  useEffect(() => {
    const handleGovernanceSync = () => {
      const saved = localStorage.getItem(`ship_info_visible_rows_${tabId}`);
      if (saved) {
        try {
          const arr = JSON.parse(saved);
          if (Array.isArray(arr) && arr.length > 0) {
            setVisibleSpecIds(enrichVisibleSetWithCustomSpecs(arr, latestDataRef.current.columns));
            return;
          }
        } catch {}
      }
      if (!data.shipInfoConfig?.visibleRowIds || data.shipInfoConfig.visibleRowIds.length === 0) {
        setVisibleSpecIds(null);
      }
    };
    window.addEventListener("data-governance-local-synced", handleGovernanceSync);
    return () => window.removeEventListener("data-governance-local-synced", handleGovernanceSync);
  }, [tabId, data.shipInfoConfig?.visibleRowIds, enrichVisibleSetWithCustomSpecs]);

  // Sync incoming external config from other users / server data reload
  useEffect(() => {
    const configStr = JSON.stringify(data.shipInfoConfig || {});
    if (configStr !== lastConfigRef.current) {
      lastConfigRef.current = configStr;
      if (data.shipInfoConfig) {
        setIsCompareMode(!!data.shipInfoConfig.isCompareMode);
        setSelectedProjectIds(new Set(data.shipInfoConfig.selectedProjectIds || []));
        setBaselineProjectId(data.shipInfoConfig.baselineProjectId || null);
        setShowDiffOnly(!!data.shipInfoConfig.showDiffOnly);
        setSelectedTypeFilter(data.shipInfoConfig.selectedTypeFilter || 'ALL');
        setFilterSpecId(data.shipInfoConfig.filterSpecId || null);
        setFilterValue(data.shipInfoConfig.filterValue || '');
        setCollapsedGroups(new Set(data.shipInfoConfig.collapsedGroups || []));
        if (data.shipInfoConfig.imageRowProps) {
          setImageRowProps(data.shipInfoConfig.imageRowProps);
        }
        if (data.shipInfoConfig.visibleRowIds !== undefined) {
          if (data.shipInfoConfig.visibleRowIds.length > 0) {
            setVisibleSpecIds(enrichVisibleSetWithCustomSpecs(data.shipInfoConfig.visibleRowIds, latestDataRef.current.columns));
          } else {
            setVisibleSpecIds(null);
          }
        }
      }
    }
  }, [data.shipInfoConfig, enrichVisibleSetWithCustomSpecs]);

  // Centralized config sync to server and shared file
  const updateConfig = useCallback((patch: Partial<ShipInfoConfig>) => {
    commitDataUpdate((prev) => {
      const current: ShipInfoConfig = {
        isCompareMode,
        selectedProjectIds: Array.from(selectedProjectIds),
        baselineProjectId,
        showDiffOnly,
        selectedTypeFilter,
        filterSpecId,
        filterValue,
        collapsedGroups: Array.from(collapsedGroups),
        visibleRowIds: visibleSpecIds ? Array.from(visibleSpecIds) : undefined,
        imageRowProps,
        ...(prev.shipInfoConfig || {}),
        ...patch,
      };
      return {
        ...prev,
        shipInfoConfig: current,
      };
    });
  }, [isCompareMode, selectedProjectIds, baselineProjectId, showDiffOnly, selectedTypeFilter, filterSpecId, filterValue, collapsedGroups, visibleSpecIds, imageRowProps, commitDataUpdate]);

  // Undo / Redo History (Max 30 states)
  const MAX_HISTORY = 30;
  const historyRef = useRef<{ requirements: Requirement[]; columns: Column[] }[]>([]);
  const redoStackRef = useRef<{ requirements: Requirement[]; columns: Column[] }[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const typingTimerRef = useRef<any>(null);
  const isTypingRef = useRef<boolean>(false);

  const pushHistory = useCallback((customState?: { requirements: Requirement[]; columns: Column[] }) => {
    const src = customState || latestDataRef.current;
    const snapshot = {
      requirements: JSON.parse(JSON.stringify(src.requirements)),
      columns: JSON.parse(JSON.stringify(src.columns)),
    };
    historyRef.current.push(snapshot);
    if (historyRef.current.length > MAX_HISTORY) {
      historyRef.current.shift();
    }
    redoStackRef.current = [];
    setCanUndo(true);
    setCanRedo(false);
  }, []);

  const recordHistoryBeforeTyping = useCallback(() => {
    if (!isTypingRef.current) {
      pushHistory();
      isTypingRef.current = true;
    }
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
    }
    typingTimerRef.current = setTimeout(() => {
      isTypingRef.current = false;
    }, 1000);
  }, [pushHistory]);

  const handleUndo = useCallback(() => {
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    isTypingRef.current = false;

    if (historyRef.current.length > 0) {
      const currentState = {
        requirements: JSON.parse(JSON.stringify(latestDataRef.current.requirements)),
        columns: JSON.parse(JSON.stringify(latestDataRef.current.columns)),
      };
      const prevState = historyRef.current.pop()!;
      redoStackRef.current.push(currentState);
      if (redoStackRef.current.length > MAX_HISTORY) {
        redoStackRef.current.shift();
      }
      setCanUndo(historyRef.current.length > 0);
      setCanRedo(true);
      commitDataUpdate((prev) => ({
        ...prev,
        requirements: prevState.requirements,
        columns: prevState.columns,
      }));
    }
  }, [commitDataUpdate]);

  const handleRedo = useCallback(() => {
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    isTypingRef.current = false;

    if (redoStackRef.current.length > 0) {
      const currentState = {
        requirements: JSON.parse(JSON.stringify(latestDataRef.current.requirements)),
        columns: JSON.parse(JSON.stringify(latestDataRef.current.columns)),
      };
      const nextState = redoStackRef.current.pop()!;
      historyRef.current.push(currentState);
      if (historyRef.current.length > MAX_HISTORY) {
        historyRef.current.shift();
      }
      setCanUndo(true);
      setCanRedo(redoStackRef.current.length > 0);
      commitDataUpdate((prev) => ({
        ...prev,
        requirements: nextState.requirements,
        columns: nextState.columns,
      }));
    }
  }, [commitDataUpdate]);

  // Keyboard Shortcuts for Undo/Redo (Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+Z (Undo)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        handleUndo();
      }
      // Ctrl+Y or Ctrl+Shift+Z (Redo)
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault();
        e.stopPropagation();
        handleRedo();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, handleRedo]);

  // Item Visibility Filter Temporary State
  const [tempVisibleSpecIds, setTempVisibleSpecIds] = useState<Set<string>>(new Set());
  const [specSearchQuery, setSpecSearchQuery] = useState<string>('');
  const [filterLayoutMode, setFilterLayoutMode] = useState<'grouped' | 'flat'>('grouped');

  // Spreadsheet Zoom State (Ctrl + Wheel)
  const [sheetZoom, setSheetZoom] = useState<number>(1.0);

  // Spreadsheet Top Search & Row Jump State
  const [tableSearchQuery, setTableSearchQuery] = useState<string>('');
  const [tableSearchMatchIndex, setTableSearchMatchIndex] = useState<number>(0);
  const [highlightedSpecId, setHighlightedSpecId] = useState<string | null>(null);
  const gridContainerRef = useRef<HTMLDivElement>(null);

  // Non-passive Ctrl + Wheel Zoom Listener
  useEffect(() => {
    const el = gridContainerRef.current;
    if (!el) return;

    const handleWheelNative = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        const delta = e.deltaY < 0 ? 0.05 : -0.05;
        setSheetZoom((prev) => Math.round(Math.max(0.5, Math.min(2.0, prev + delta)) * 100) / 100);
      }
    };

    el.addEventListener('wheel', handleWheelNative, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheelNative);
    };
  }, []);

  // Row Config & Formula Modal State
  const [rowConfigModal, setRowConfigModal] = useState<{ 
    isOpen: boolean; 
    specId: string | null; 
    isImageRow?: boolean;
    activeTab: 'filter' | 'config';
  }>({ isOpen: false, specId: null, activeTab: 'filter' });
  const [isRowLocked, setIsRowLocked] = useState<boolean>(false);
  const [isRowDimmed, setIsRowDimmed] = useState<boolean>(false);
  const [isRowUseComma, setIsRowUseComma] = useState<boolean>(false);
  const [isRowUseHash, setIsRowUseHash] = useState<boolean>(false);
  const [isRowUnderline, setIsRowUnderline] = useState<boolean>(false);
  const [rowTextColor, setRowTextColor] = useState<string>('#38bdf8');
  const [isRowRatioMode, setIsRowRatioMode] = useState<boolean>(false);
  const [rowRatioBaseProjId, setRowRatioBaseProjId] = useState<string>('');
  const [rowMemoText, setRowMemoText] = useState<string>('');
  const [formulaTokens, setFormulaTokens] = useState<string[]>(Array(7).fill(''));
  const [rowDecimalPlaces, setRowDecimalPlaces] = useState<number>(2);

  // Draggable Modal Position
  const [modalPos, setModalPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDraggingModal, setIsDraggingModal] = useState<boolean>(false);
  const modalDragRef = useRef<{ startX: number; startY: number; initX: number; initY: number }>({ startX: 0, startY: 0, initX: 0, initY: 0 });

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingModal) return;
      const dx = e.clientX - modalDragRef.current.startX;
      const dy = e.clientY - modalDragRef.current.startY;
      setModalPos({
        x: modalDragRef.current.initX + dx,
        y: modalDragRef.current.initY + dy,
      });
    };
    const handleMouseUp = () => {
      if (isDraggingModal) setIsDraggingModal(false);
    };
    if (isDraggingModal) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingModal]);

  // Comprehensive Formula Re-evaluation Helper (evaluates all formula specs across all projects)
  const evaluateAllFormulas = useCallback((projectsList: Requirement[], specsList: Column[]): Requirement[] => {
    const formulaSpecs = specsList.filter(s => !!s.formula);
    if (formulaSpecs.length === 0) return projectsList;

    return projectsList.map(proj => {
      const nextCustom = { ...(proj.customColumns || {}) };
      // Two passes to resolve interdependent formulas
      for (let pass = 0; pass < 2; pass++) {
        for (const fs of formulaSpecs) {
          try {
            const tokens = typeof fs.formula === 'string' ? JSON.parse(fs.formula) : fs.formula;
            if (!Array.isArray(tokens) || tokens.length === 0) continue;
            let expr = '';
            for (let i = 0; i < tokens.length; i++) {
              const t = tokens[i];
              if (!t) break;
              if (i % 2 === 0) {
                let v = NaN;
                if (nextCustom[t] !== undefined) {
                  const cleanStr = String(nextCustom[t]).replace(/,/g, '').trim();
                  const match = cleanStr.match(/-?\d+(?:\.\d+)?/);
                  v = match ? parseFloat(match[0]) : NaN;
                } else {
                  const match = String(t).match(/-?\d+(?:\.\d+)?/);
                  v = match ? parseFloat(match[0]) : NaN;
                }
                if (isNaN(v)) v = 0;
                expr += v;
              } else {
                if (!tokens[i + 1]) break;
                if (['+', '-', '*', '/'].includes(t)) {
                  expr += t;
                } else {
                  break;
                }
              }
            }
            if (expr) {
              const result = new Function('return ' + expr)();
              if (isFinite(result) && !isNaN(result)) {
                const dp = typeof fs.decimalPlaces === 'number' ? fs.decimalPlaces : 2;
                nextCustom[fs.id] = Number(result).toFixed(dp);
              } else {
                nextCustom[fs.id] = 'ERROR';
              }
            }
          } catch {
            nextCustom[fs.id] = 'ERROR';
          }
        }
      }
      return { ...proj, customColumns: nextCustom };
    });
  }, []);

  // Value Computation Helper with Comma Cleansing and Precision Support
  const computeValue = useCallback((proj: Requirement, spec: Column) => {
    if (spec.formula) {
      try {
        const tokens = typeof spec.formula === 'string' ? JSON.parse(spec.formula) : spec.formula;
        if (!Array.isArray(tokens) || tokens.length === 0) return '';
        let expr = '';
        for (let i = 0; i < tokens.length; i++) {
          const t = tokens[i];
          if (!t) break;
          if (i % 2 === 0) {
            let v = NaN;
            if (proj.customColumns?.[t] !== undefined) {
              const cleanStr = String(proj.customColumns[t]).replace(/,/g, '').trim();
              const match = cleanStr.match(/-?\d+(?:\.\d+)?/);
              v = match ? parseFloat(match[0]) : NaN;
            } else {
              const match = String(t).match(/-?\d+(?:\.\d+)?/);
              v = match ? parseFloat(match[0]) : NaN;
            }
            if (isNaN(v)) v = 0;
            expr += v;
          } else {
            // Operator (+, -, *, /)
            if (!tokens[i + 1]) break; // prevent broken trailing operator
            if (['+', '-', '*', '/'].includes(t)) {
              expr += t;
            } else {
              break;
            }
          }
        }
        if (!expr) return '';
        const result = new Function('return ' + expr)();
        if (!isFinite(result) || isNaN(result)) return 'ERROR';
        const dp = typeof spec.decimalPlaces === 'number' ? spec.decimalPlaces : 2;
        return Number(result).toFixed(dp);
      } catch {
        return 'ERROR';
      }
    }
    return proj.customColumns?.[spec.id] || '';
  }, []);

  // Ratio Analysis Helper
  const computeRatioValue = useCallback((proj: Requirement, spec: Column, displayProjectsList: Requirement[]) => {
    if (!spec.isRatioMode || !spec.ratioBaseProjectId) return null;
    const baseProj = displayProjectsList.find((p) => p.id === spec.ratioBaseProjectId) || projects.find((p) => p.id === spec.ratioBaseProjectId) || displayProjectsList[0];
    if (!baseProj) return null;

    const baseRaw = computeValue(baseProj, spec);
    const currRaw = computeValue(proj, spec);

    const baseStr = String(baseRaw).replace(/,/g, '').trim();
    const currStr = String(currRaw).replace(/,/g, '').trim();
    const baseMatch = baseStr.match(/-?\d+(?:\.\d+)?/);
    const currMatch = currStr.match(/-?\d+(?:\.\d+)?/);
    const baseNum = baseMatch ? parseFloat(baseMatch[0]) : NaN;
    const currNum = currMatch ? parseFloat(currMatch[0]) : NaN;

    if (!isNaN(baseNum) && baseNum !== 0 && !isNaN(currNum)) {
      const ratio = currNum / baseNum;
      const rounded = Math.round(ratio * 100) / 100;
      // Format as clean ratio number (e.g. 1.1, 0.9, 1.25, 1.0)
      return rounded % 1 === 0 ? rounded.toFixed(1) : rounded.toString();
    }
    return null;
  }, [computeValue, projects]);

  // Row Quick Context Menu State
  const [rowContextMenu, setRowContextMenu] = useState<{
    x: number;
    y: number;
    spec: Column;
  } | null>(null);

  // Cell Context Menu State (for right-clicking a specific project's cell to set as baseline)
  const [cellContextMenu, setCellContextMenu] = useState<{
    x: number;
    y: number;
    spec: Column;
    project: Requirement;
  } | null>(null);

  // Helper to ensure newly added spec rows are always visible, uncollapsed, and persisted to visibleRowIds + localStorage
  const registerAddedSpecIds = useCallback((
    addedIds: string[],
    insertIndexInSpecs?: number,
    nextSpecsList?: Column[]
  ): ShipInfoConfig | undefined => {
    addedIds.forEach(id => sessionAddedSpecIdsRef.current.add(id));

    // Remove from explicitly hidden rows if present
    try {
      const hiddenRaw = localStorage.getItem(`ship_info_hidden_rows_${tabId}`);
      if (hiddenRaw) {
        const hiddenArr: string[] = JSON.parse(hiddenRaw);
        const filtered = hiddenArr.filter(id => !addedIds.includes(id));
        localStorage.setItem(`ship_info_hidden_rows_${tabId}`, JSON.stringify(filtered));
      }
    } catch {}

    let nextCollapsed = new Set(collapsedGroups);
    if (insertIndexInSpecs !== undefined && nextSpecsList) {
      for (let i = Math.min(insertIndexInSpecs, nextSpecsList.length - 1); i >= 0; i--) {
        if (nextSpecsList[i]?.isGroup) {
          if (nextCollapsed.has(nextSpecsList[i].id)) {
            nextCollapsed.delete(nextSpecsList[i].id);
            setCollapsedGroups(new Set(nextCollapsed));
          }
          break;
        }
      }
    }

    let nextVisibleRowIds: string[] | undefined = latestDataRef.current.shipInfoConfig?.visibleRowIds;
    if (visibleSpecIds !== null) {
      const nextSet = new Set(visibleSpecIds);
      addedIds.forEach(id => nextSet.add(id));
      setVisibleSpecIds(nextSet);
      nextVisibleRowIds = Array.from(nextSet);
      try {
        localStorage.setItem(`ship_info_visible_rows_${tabId}`, JSON.stringify(nextVisibleRowIds));
      } catch {}
    }

    return {
      ...(latestDataRef.current.shipInfoConfig || {
        isCompareMode,
        selectedProjectIds: Array.from(selectedProjectIds),
        baselineProjectId,
        showDiffOnly,
        selectedTypeFilter,
        filterSpecId,
        filterValue,
        imageRowProps,
      }),
      collapsedGroups: Array.from(nextCollapsed),
      visibleRowIds: visibleSpecIds !== null ? nextVisibleRowIds : undefined,
    };
  }, [tabId, collapsedGroups, visibleSpecIds, isCompareMode, selectedProjectIds, baselineProjectId, showDiffOnly, selectedTypeFilter, filterSpecId, filterValue, imageRowProps]);

  // Quick Ratio Mode Setter
  const handleSetSpecRatioMode = useCallback((specId: string, enabled: boolean, baseProjectId?: string) => {
    pushHistory();
    const curSpecs = latestDataRef.current.specs;
    const curProjects = latestDataRef.current.projects;
    const newSpecs = curSpecs.map(s => {
      if (s.id === specId) {
        return {
          ...s,
          isRatioMode: enabled,
          ratioBaseProjectId: enabled ? (baseProjectId || s.ratioBaseProjectId || curProjects[0]?.id) : undefined,
        };
      }
      return s;
    });
    commitDataUpdate({ requirements: curProjects, columns: newSpecs });
  }, [pushHistory, commitDataUpdate]);

  // Quick Decimal Places Setter
  const handleChangeSpecDecimalPlaces = useCallback((specId: string, dp: number) => {
    pushHistory();
    const curSpecs = latestDataRef.current.specs;
    const curProjects = latestDataRef.current.projects;
    const newSpecs = curSpecs.map(s => s.id === specId ? { ...s, decimalPlaces: dp } : s);
    const updatedProjects = evaluateAllFormulas(curProjects, newSpecs);
    commitDataUpdate({ requirements: updatedProjects, columns: newSpecs });
  }, [pushHistory, evaluateAllFormulas, commitDataUpdate]);

  const handleCellContextMenu = (e: React.MouseEvent, spec: Column, project: Requirement) => {
    e.preventDefault();
    e.stopPropagation();
    setRowContextMenu(null);
    setCellContextMenu({
      x: e.clientX,
      y: e.clientY,
      spec,
      project,
    });
  };

  // Close context menus on window click
  useEffect(() => {
    const handleGlobalClick = () => {
      if (rowContextMenu) setRowContextMenu(null);
      if (cellContextMenu) setCellContextMenu(null);
    };
    window.addEventListener('click', handleGlobalClick);
    return () => window.removeEventListener('click', handleGlobalClick);
  }, [rowContextMenu, cellContextMenu]);

  // Memo Modal State
  const [memoModal, setMemoModal] = useState<{
    isOpen: boolean;
    specId: string;
    label: string;
    memo: string;
  }>({ isOpen: false, specId: '', label: '', memo: '' });

  // Group and children structure for modal item checklist
  const specGroups = useMemo(() => {
    const groups: { group: Column | null; children: Column[] }[] = [];
    let currentGroup: Column | null = null;
    let currentChildren: Column[] = [];

    for (const s of specs) {
      if (s.isGroup) {
        if (currentGroup !== null || currentChildren.length > 0) {
          groups.push({ group: currentGroup, children: currentChildren });
        }
        currentGroup = s;
        currentChildren = [];
      } else {
        currentChildren.push(s);
      }
    }
    if (currentGroup !== null || currentChildren.length > 0) {
      groups.push({ group: currentGroup, children: currentChildren });
    }
    return groups;
  }, [specs]);

  const allNonGroupSpecs = useMemo(() => {
    return specs.filter(s => !s.isGroup);
  }, [specs]);

  const toggleGroup = (groupId: string) => {
    const newSet = new Set(collapsedGroups);
    if (newSet.has(groupId)) newSet.delete(groupId);
    else newSet.add(groupId);
    setCollapsedGroups(newSet);
    updateConfig({ collapsedGroups: Array.from(newSet) });
  };

  const toggleProjectSelection = (id: string) => {
    const newSet = new Set(selectedProjectIds);
    if (newSet.has(id)) newSet.delete(id);
    else newSet.add(id);
    setSelectedProjectIds(newSet);
    let newBaseline = baselineProjectId;
    if (baselineProjectId === id && !newSet.has(id)) {
      newBaseline = null;
      setBaselineProjectId(null);
    }
    updateConfig({
      selectedProjectIds: Array.from(newSet),
      baselineProjectId: newBaseline,
    });
  };

  const displayProjects = useMemo(() => {
    let projs = projects;
    
    // Apply Independent Type Filter
    if (typeSpec && selectedTypeFilter !== 'ALL') {
      projs = projs.filter(p => p.customColumns?.[typeSpec.id] === selectedTypeFilter);
    }

    // Apply Generic Filter
    if (filterSpecId && filterValue.trim() !== '') {
      projs = projs.filter(p => (p.customColumns?.[filterSpecId] || '').includes(filterValue.trim()));
    }
    
    // Apply Comparison Filter
    return isCompareMode ? projs.filter(p => selectedProjectIds.has(p.id)) : projs;
  }, [isCompareMode, projects, selectedProjectIds, filterSpecId, filterValue, typeSpec, selectedTypeFilter]);

  useEffect(() => {
    if (isCompareMode && displayProjects.length > 0 && !baselineProjectId) {
      setBaselineProjectId(displayProjects[0].id);
    }
  }, [isCompareMode, displayProjects, baselineProjectId]);

  const displaySpecs = useMemo(() => {
    let result: Column[] = [];
    let currentGroupId: string | null = null;
    let skipUntilNextGroup = false;

    for (let i = 0; i < specs.length; i++) {
      const spec = specs[i];
      if (spec.isGroup) {
        currentGroupId = spec.id;
        skipUntilNextGroup = collapsedGroups.has(currentGroupId);
        const isCustomOrSessionGroup =
          spec.id.startsWith('GRP-') ||
          Boolean(spec.isCustom) ||
          sessionAddedSpecIdsRef.current.has(spec.id);
        
        // If visibility filter is active, only show group header if at least 1 child is visible (or if it is a user-added group)
        if (visibleSpecIds !== null && !isCustomOrSessionGroup && !visibleSpecIds.has(spec.id)) {
          let hasVisibleChild = false;
          for (let j = i + 1; j < specs.length; j++) {
            if (specs[j].isGroup) break;
            if (visibleSpecIds.has(specs[j].id) || sessionAddedSpecIdsRef.current.has(specs[j].id)) {
              hasVisibleChild = true;
              break;
            }
          }
          if (hasVisibleChild) {
            result.push(spec);
          }
        } else {
          result.push(spec);
        }
      } else {
        const isVisibleInFilter = visibleSpecIds === null || visibleSpecIds.has(spec.id) || sessionAddedSpecIdsRef.current.has(spec.id);
        if (!skipUntilNextGroup && isVisibleInFilter) {
          result.push(spec);
        }
      }
    }

    if (!isCompareMode || !showDiffOnly) return result;
    
    const specHasDiff = (specId: string) => {
      // Newly added rows in this session or user-added custom SPEC-/GRP- rows should ALWAYS remain visible so they never vanish on tab switch
      if (sessionAddedSpecIdsRef.current.has(specId) || specId.startsWith('SPEC-') || specId.startsWith('GRP-')) return true;
      const targetSpecObj = specs.find(s => s.id === specId) || ({} as Column);
      if (targetSpecObj.isCustom) return true;
      if (displayProjects.length <= 1) return false;
      const firstVal = computeValue(displayProjects[0], targetSpecObj);
      return displayProjects.some(p => computeValue(p, targetSpecObj) !== firstVal);
    };

    const diffResult: Column[] = [];
    for (let i = 0; i < result.length; i++) {
      const spec = result[i];
      if (spec.isGroup) {
        if (spec.id.startsWith('GRP-') || spec.isCustom || sessionAddedSpecIdsRef.current.has(spec.id)) {
          diffResult.push(spec);
          continue;
        }
        let hasDiffChild = false;
        let j = i + 1;
        while (j < result.length && !result[j].isGroup) {
          if (specHasDiff(result[j].id)) {
            hasDiffChild = true;
            break;
          }
          j++;
        }
        if (hasDiffChild) diffResult.push(spec);
      } else {
        if (specHasDiff(spec.id)) diffResult.push(spec);
      }
    }
    return diffResult;
  }, [specs, isCompareMode, showDiffOnly, displayProjects, collapsedGroups, computeValue, visibleSpecIds]);

  // Spreadsheet Top Search Matches
  const searchMatchedSpecs = useMemo(() => {
    const q = tableSearchQuery.trim().toLowerCase();
    if (!q) return [];
    return displaySpecs.filter(s => 
      s.label.toLowerCase().includes(q) || 
      (s.description && s.description.toLowerCase().includes(q))
    );
  }, [displaySpecs, tableSearchQuery]);

  // Reset match index when query changes
  useEffect(() => {
    setTableSearchMatchIndex(0);
    if (searchMatchedSpecs.length > 0 && tableSearchQuery.trim()) {
      const target = searchMatchedSpecs[0];
      setHighlightedSpecId(target.id);
      const rowElem = document.getElementById(`spec-row-${target.id}`);
      if (rowElem) {
        rowElem.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    } else {
      setHighlightedSpecId(null);
    }
  }, [tableSearchQuery]);

  // Jump to Next Match
  const handleJumpToNextMatch = useCallback(() => {
    if (searchMatchedSpecs.length === 0) return;
    const nextIdx = (tableSearchMatchIndex + 1) % searchMatchedSpecs.length;
    setTableSearchMatchIndex(nextIdx);
    const target = searchMatchedSpecs[nextIdx];
    setHighlightedSpecId(target.id);
    const rowElem = document.getElementById(`spec-row-${target.id}`);
    if (rowElem) {
      rowElem.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [searchMatchedSpecs, tableSearchMatchIndex]);

  // Jump to Prev Match
  const handleJumpToPrevMatch = useCallback(() => {
    if (searchMatchedSpecs.length === 0) return;
    const prevIdx = (tableSearchMatchIndex - 1 + searchMatchedSpecs.length) % searchMatchedSpecs.length;
    setTableSearchMatchIndex(prevIdx);
    const target = searchMatchedSpecs[prevIdx];
    setHighlightedSpecId(target.id);
    const rowElem = document.getElementById(`spec-row-${target.id}`);
    if (rowElem) {
      rowElem.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [searchMatchedSpecs, tableSearchMatchIndex]);

  // Excel Grid Paste Handler (matching CE Dashboard Spreadsheet paste logic)
  const handleCellPaste = useCallback((e: React.ClipboardEvent, startSpecId: string, startCol: 'label' | 'unit' | string) => {
    const pasteData = parseClipboardData(e);
    if (pasteData.length === 0) return;

    const text = e.clipboardData.getData("text");
    if (pasteData.length === 1 && pasteData[0].length <= 1 && !text.includes("\t") && !text.includes("\n")) {
      return;
    }

    e.preventDefault();
    e.stopPropagation();

    pushHistory();

    const curSpecs = latestDataRef.current.specs;
    const curProjects = latestDataRef.current.projects;

    let startRowIndex = displaySpecs.findIndex(s => s.id === startSpecId);
    if (startRowIndex === -1) {
      startRowIndex = curSpecs.findIndex(s => s.id === startSpecId);
    }
    if (startRowIndex === -1) return;

    let startColIndex = 0;
    if (startCol === 'label') {
      startColIndex = 0;
    } else if (startCol === 'unit') {
      startColIndex = 1;
    } else {
      const pIdx = displayProjects.findIndex(p => p.id === startCol);
      startColIndex = pIdx !== -1 ? 2 + pIdx : 2;
    }

    let newSpecs = [...curSpecs];
    let newProjects = [...curProjects];
    const newlyCreatedSpecIds: string[] = [];

    pasteData.forEach((rowCells, rOffset) => {
      const targetRowIndex = startRowIndex + rOffset;
      let targetSpec: Column;

      if (targetRowIndex < displaySpecs.length) {
        targetSpec = displaySpecs[targetRowIndex];
      } else {
        const extraIdx = targetRowIndex - displaySpecs.length + 1;
        const newSpecId = `SPEC-${Date.now()}-${extraIdx}`;
        targetSpec = {
          id: newSpecId,
          label: '',
          description: ''
        };
        newSpecs.push(targetSpec);
        newlyCreatedSpecIds.push(newSpecId);
      }

      rowCells.forEach((cellVal, cOffset) => {
        const targetColIndex = startColIndex + cOffset;
        const trimmedVal = cellVal;

        if (targetColIndex === 0) {
          newSpecs = newSpecs.map(s => s.id === targetSpec.id ? { ...s, label: trimmedVal } : s);
          targetSpec.label = trimmedVal;
        } else if (targetColIndex === 1) {
          newSpecs = newSpecs.map(s => s.id === targetSpec.id ? { ...s, description: trimmedVal } : s);
          targetSpec.description = trimmedVal;
        } else {
          const projIndex = targetColIndex - 2;
          let targetProj: Requirement;

          if (projIndex < displayProjects.length) {
            const dp = displayProjects[projIndex];
            const realProjIndex = newProjects.findIndex(p => p.id === dp.id);
            if (realProjIndex !== -1) {
              targetProj = newProjects[realProjIndex];
            } else {
              targetProj = newProjects[projIndex];
            }
          } else {
            const newProjId = `PROJ-${Date.now()}-${projIndex}`;
            targetProj = {
              id: newProjId,
              title: `새 프로젝트 ${newProjects.length + 1}`,
              status: 'TODO' as any,
              priority: 'MEDIUM' as any,
              assignees: [],
              dueDate: '',
              customColumns: {}
            };
            newProjects.push(targetProj);
          }

          if (!targetSpec.formula) {
            newProjects = newProjects.map(p => {
              if (p.id === targetProj.id) {
                return {
                  ...p,
                  customColumns: {
                    ...(p.customColumns || {}),
                    [targetSpec.id]: trimmedVal
                  }
                };
              }
              return p;
            });
          }
        }
      });
    });

    const evaluatedProjects = evaluateAllFormulas(newProjects, newSpecs);
    if (newlyCreatedSpecIds.length > 0) {
      const updatedConfig = registerAddedSpecIds(newlyCreatedSpecIds, newSpecs.length - 1, newSpecs);
      commitDataUpdate({ requirements: evaluatedProjects, columns: newSpecs, shipInfoConfig: updatedConfig });
    } else {
      commitDataUpdate({ requirements: evaluatedProjects, columns: newSpecs });
    }
  }, [displaySpecs, displayProjects, pushHistory, evaluateAllFormulas, registerAddedSpecIds, commitDataUpdate]);

  // Header paste handler (for project names row)
  const handleHeaderPaste = useCallback((e: React.ClipboardEvent, startProjId: string) => {
    const pasteData = parseClipboardData(e);
    if (pasteData.length === 0) return;

    const text = e.clipboardData.getData("text");
    if (pasteData.length === 1 && pasteData[0].length <= 1 && !text.includes("\t") && !text.includes("\n")) {
      return;
    }

    e.preventDefault();
    e.stopPropagation();

    pushHistory();

    const startIdx = displayProjects.findIndex(p => p.id === startProjId);
    if (startIdx === -1) return;

    const curProjects = latestDataRef.current.projects;
    const curSpecs = latestDataRef.current.specs;
    let newProjects = [...curProjects];
    const titlesToPaste: string[] = [];
    pasteData.forEach(row => {
      row.forEach(cell => {
        if (cell.trim() !== '') titlesToPaste.push(cell.trim());
      });
    });

    titlesToPaste.forEach((title, idx) => {
      const targetProjIdx = startIdx + idx;
      if (targetProjIdx < displayProjects.length) {
        const dp = displayProjects[targetProjIdx];
        newProjects = newProjects.map(p => p.id === dp.id ? { ...p, title } : p);
      } else {
        const newProjId = `PROJ-${Date.now()}-${targetProjIdx}`;
        newProjects.push({
          id: newProjId,
          title,
          status: 'TODO' as any,
          priority: 'MEDIUM' as any,
          assignees: [],
          dueDate: '',
          customColumns: {}
        });
      }
    });

    commitDataUpdate({ requirements: newProjects, columns: curSpecs });
  }, [displayProjects, pushHistory, commitDataUpdate]);

  // Project Column Drag and Drop
  const [draggedProjId, setDraggedProjId] = useState<string | null>(null);
  const handleProjDragStart = (e: React.DragEvent, projId: string) => {
    if (isCompareMode) return;
    setDraggedProjId(projId);
    e.dataTransfer.effectAllowed = 'move';
  };
  const handleProjDragOver = (e: React.DragEvent) => {
    if (isCompareMode) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };
  const handleProjDrop = (e: React.DragEvent, targetProjId: string) => {
    if (isCompareMode) return;
    e.preventDefault();
    if (!draggedProjId || draggedProjId === targetProjId) return;

    const curProjects = latestDataRef.current.projects;
    const curSpecs = latestDataRef.current.specs;
    const sourceIndex = curProjects.findIndex(p => p.id === draggedProjId);
    const targetIndex = curProjects.findIndex(p => p.id === targetProjId);
    if (sourceIndex === -1 || targetIndex === -1) return;

    pushHistory();
    const newProjects = [...curProjects];
    const [removed] = newProjects.splice(sourceIndex, 1);
    newProjects.splice(targetIndex, 0, removed);

    commitDataUpdate({ requirements: newProjects, columns: curSpecs });
    setDraggedProjId(null);
  };

  // Load images with atomic cache update on project/path change
  useEffect(() => {
    let active = true;

    const loadImages = async () => {
      // @ts-ignore
      const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
      if (!isTauri) return;
      try {
        // @ts-ignore
        const { invoke } = await import('@tauri-apps/api/core');
        const newUrls: Record<string, string> = {};
        for (const proj of projects) {
          const rawPath = proj.customColumns?.image_path;
          if (rawPath) {
            try {
              // 현재 프로젝트의 images/ 또는 drawings/ 디렉토리에 실존하는 이미지만 안전하게 읽기 (타 프로젝트 디스크 침범 원천 차단)
              const bytes: any = await invoke('read_project_ship_image', {
                imageNameOrPath: rawPath,
                projectPath: dbPath || null,
              });
              if (active && bytes && bytes.length > 0) {
                const isSvg = rawPath.toLowerCase().endsWith('.svg');
                const mimeType = isSvg ? 'image/svg+xml' : 'image/png';
                const blob = new Blob([new Uint8Array(bytes as any)], { type: mimeType });
                const blobUrl = URL.createObjectURL(blob);
                const normPath = rawPath.replace(/\\/g, '/');
                const fName = normPath.split('/').pop() || '';

                newUrls[rawPath] = blobUrl;
                newUrls[normPath] = blobUrl;
                if (fName) {
                  newUrls[fName] = blobUrl;
                  newUrls[`images/${fName}`] = blobUrl;
                  newUrls[`ship_info_images/${fName}`] = blobUrl;
                }
              }
            } catch (e) {
              // 현재 프로젝트에 물리 파일이 없으면 이미지 로드 제외 (이전 프로젝트 잔여 표시 방지)
            }
          }
        }
        if (active) {
          setImageUrls(newUrls);
        }
      } catch (e) {
        console.error("Image loading error", e);
      }
    };

    loadImages();
    return () => {
      active = false;
    };
  }, [projects, dbPath]);

  const handleAddProject = () => {
    pushHistory();
    const curProjects = latestDataRef.current.projects;
    const curSpecs = latestDataRef.current.specs;
    const newId = `PROJ-${Date.now()}`;
    const newProject: Requirement = {
      id: newId,
      title: '새 프로젝트',
      status: 'TODO',
      priority: 'MEDIUM',
      assignees: [],
      dueDate: '',
      customColumns: {}
    };
    commitDataUpdate({ requirements: [...curProjects, newProject], columns: curSpecs });
  };

  const handleDeleteProject = (projId: string) => {
    if (!confirm('해당 프로젝트 열을 삭제하시겠습니까?')) return;
    pushHistory();
    const curProjects = latestDataRef.current.projects;
    const curSpecs = latestDataRef.current.specs;
    commitDataUpdate({ 
      requirements: curProjects.filter(p => p.id !== projId),
      columns: curSpecs
    });
  };

  const handleUpdateProjectName = (projId: string, newName: string) => {
    recordHistoryBeforeTyping();
    const curProjects = latestDataRef.current.projects;
    const curSpecs = latestDataRef.current.specs;
    const newReqs = curProjects.map(p => p.id === projId ? { ...p, title: newName } : p);
    commitDataUpdate({ requirements: newReqs, columns: curSpecs });
  };

  const handleUpdateSpecData = (projId: string, specId: string, value: string) => {
    const curSpecs = latestDataRef.current.specs;
    const curProjects = latestDataRef.current.projects;
    const spec = curSpecs.find(s => s.id === specId);
    if (spec?.formula) return; 
    
    recordHistoryBeforeTyping();
    let newReqs = curProjects.map(p => {
      if (p.id === projId) {
        return {
          ...p,
          customColumns: { ...(p.customColumns || {}), [specId]: value }
        };
      }
      return p;
    });

    // Re-evaluate any formula rows in real-time so calculated values persist
    newReqs = evaluateAllFormulas(newReqs, curSpecs);

    commitDataUpdate({ requirements: newReqs, columns: curSpecs });
  };

  const handleAddGroupHeader = () => {
    pushHistory();
    const curProjects = latestDataRef.current.projects;
    const curSpecs = latestDataRef.current.specs;
    const newId = `GRP-${Date.now()}`;
    const newGroup: Column = {
      id: newId,
      label: '새 그룹 제목',
      isGroup: true
    };
    commitDataUpdate({ requirements: curProjects, columns: [...curSpecs, newGroup] });
  };

  const handleAddSpecRow = () => {
    pushHistory();
    const curProjects = latestDataRef.current.projects;
    const curSpecs = latestDataRef.current.specs;
    const newId = `SPEC-${Date.now()}`;
    const newSpec: Column = {
      id: newId,
      label: '새 사양 항목',
      description: '',
      isCustom: true,
    };
    const newSpecs = [...curSpecs, newSpec];
    const updatedConfig = registerAddedSpecIds([newId], newSpecs.length - 1, newSpecs);
    setHighlightedSpecId(newId);
    commitDataUpdate({ requirements: curProjects, columns: newSpecs, shipInfoConfig: updatedConfig });
  };

  const handleDeleteSpecRow = (specId: string) => {
    if (!confirm('해당 사양 행을 삭제하시겠습니까?')) return;
    pushHistory();
    sessionAddedSpecIdsRef.current.delete(specId);
    let delArr: string[] = Array.isArray(latestDataRef.current.shipInfoConfig?.deletedRowIds)
      ? [...latestDataRef.current.shipInfoConfig!.deletedRowIds!]
      : [];
    try {
      const delRaw = localStorage.getItem(`ship_info_deleted_rows_${tabId}`);
      const localDel: string[] = delRaw ? JSON.parse(delRaw) : [];
      delArr = Array.from(new Set([...delArr, ...localDel, specId]));
      localStorage.setItem(`ship_info_deleted_rows_${tabId}`, JSON.stringify(delArr));
    } catch {}
    const curProjects = latestDataRef.current.projects;
    const curSpecs = latestDataRef.current.specs;
    let nextConfig: ShipInfoConfig = {
      ...(latestDataRef.current.shipInfoConfig || {}),
      deletedRowIds: delArr,
    };

    if (visibleSpecIds !== null) {
      const nextSet = new Set(visibleSpecIds);
      nextSet.delete(specId);
      setVisibleSpecIds(nextSet);
      const nextArr = Array.from(nextSet);
      try {
        localStorage.setItem(`ship_info_visible_rows_${tabId}`, JSON.stringify(nextArr));
      } catch {}
      nextConfig = { ...nextConfig, visibleRowIds: nextArr };
    }
    commitDataUpdate({ 
      requirements: curProjects, 
      columns: curSpecs.filter(c => c.id !== specId),
      shipInfoConfig: nextConfig,
    });
  };

  const handleAddSpecRowAbove = (specId: string) => {
    pushHistory();
    const curProjects = latestDataRef.current.projects;
    const curSpecs = latestDataRef.current.specs;
    const newId = `SPEC-${Date.now()}`;
    const newSpec: Column = { id: newId, label: '새 사양 항목', description: '', isCustom: true };
    const idx = curSpecs.findIndex(s => s.id === specId);
    if (idx === -1) return;
    const newSpecs = [...curSpecs];
    newSpecs.splice(idx, 0, newSpec);
    const updatedConfig = registerAddedSpecIds([newId], idx, newSpecs);
    setHighlightedSpecId(newId);
    commitDataUpdate({ requirements: curProjects, columns: newSpecs, shipInfoConfig: updatedConfig });
  };

  const handleDuplicateSpecRow = (specId: string) => {
    const curProjects = latestDataRef.current.projects;
    const curSpecs = latestDataRef.current.specs;
    const targetSpec = curSpecs.find(s => s.id === specId);
    if (!targetSpec) return;
    pushHistory();
    const newId = `SPEC-${Date.now()}`;
    const cloneSpec: Column = {
      ...targetSpec,
      id: newId,
      label: `${targetSpec.label} (복사본)`,
      isCustom: true,
    };
    const idx = curSpecs.findIndex(s => s.id === specId);
    const newSpecs = [...curSpecs];
    newSpecs.splice(idx + 1, 0, cloneSpec);

    const newProjects = curProjects.map(p => ({
      ...p,
      customColumns: {
        ...(p.customColumns || {}),
        [newId]: p.customColumns?.[specId] || '',
      }
    }));

    const updatedConfig = registerAddedSpecIds([newId], idx + 1, newSpecs);
    setHighlightedSpecId(newId);
    commitDataUpdate({ requirements: newProjects, columns: newSpecs, shipInfoConfig: updatedConfig });
  };

  const handleToggleSpecDimmed = (specId: string) => {
    pushHistory();
    const curProjects = latestDataRef.current.projects;
    const curSpecs = latestDataRef.current.specs;
    const newSpecs = curSpecs.map(s => s.id === specId ? { ...s, isDimmed: !s.isDimmed } : s);
    commitDataUpdate({ requirements: curProjects, columns: newSpecs });
  };

  const handleToggleSpecUseComma = (specId: string) => {
    pushHistory();
    const curProjects = latestDataRef.current.projects;
    const curSpecs = latestDataRef.current.specs;
    const newSpecs = curSpecs.map(s => s.id === specId ? { ...s, useComma: !s.useComma } : s);
    commitDataUpdate({ requirements: curProjects, columns: newSpecs });
  };

  const handleToggleSpecLocked = (specId: string) => {
    pushHistory();
    const curProjects = latestDataRef.current.projects;
    const curSpecs = latestDataRef.current.specs;
    const newSpecs = curSpecs.map(s => s.id === specId ? { ...s, isLocked: !s.isLocked } : s);
    commitDataUpdate({ requirements: curProjects, columns: newSpecs });
  };

  const handleToggleSpecUnderline = (specId: string) => {
    pushHistory();
    const curProjects = latestDataRef.current.projects;
    const curSpecs = latestDataRef.current.specs;
    const newSpecs = curSpecs.map(s => s.id === specId ? { ...s, isUnderline: !s.isUnderline } : s);
    commitDataUpdate({ requirements: curProjects, columns: newSpecs });
  };

  const handleToggleSpecUseHash = (specId: string) => {
    pushHistory();
    const curProjects = latestDataRef.current.projects;
    const curSpecs = latestDataRef.current.specs;
    const newSpecs = curSpecs.map(s => s.id === specId ? { ...s, useHashSymbol: !s.useHashSymbol } : s);
    commitDataUpdate({ requirements: curProjects, columns: newSpecs });
  };

  const handleSaveSpecMemo = (specId: string, memo: string) => {
    pushHistory();
    const curProjects = latestDataRef.current.projects;
    const curSpecs = latestDataRef.current.specs;
    const newSpecs = curSpecs.map(s => s.id === specId ? { ...s, memo: memo.trim() || undefined } : s);
    commitDataUpdate({ requirements: curProjects, columns: newSpecs });
    setMemoModal({ isOpen: false, specId: '', label: '', memo: '' });
  };

  const formatCellValue = useCallback((val: string, spec: Column) => {
    return formatShipInfoCellValue(val, spec);
  }, []);

  const handleAddSpecRowBelow = (specId: string) => {
    pushHistory();
    const curProjects = latestDataRef.current.projects;
    const curSpecs = latestDataRef.current.specs;
    const newId = `SPEC-${Date.now()}`;
    const newSpec: Column = { id: newId, label: '새 사양 항목', description: '', isCustom: true };
    const idx = curSpecs.findIndex(s => s.id === specId);
    if (idx === -1) return;
    const newSpecs = [...curSpecs];
    newSpecs.splice(idx + 1, 0, newSpec);
    const updatedConfig = registerAddedSpecIds([newId], idx + 1, newSpecs);
    setHighlightedSpecId(newId);
    commitDataUpdate({ requirements: curProjects, columns: newSpecs, shipInfoConfig: updatedConfig });
  };

  const handleUpdateSpecLabel = (specId: string, label: string) => {
    recordHistoryBeforeTyping();
    const curProjects = latestDataRef.current.projects;
    const curSpecs = latestDataRef.current.specs;
    const newSpecs = curSpecs.map(s => s.id === specId ? { ...s, label } : s);
    commitDataUpdate({ requirements: curProjects, columns: newSpecs });
  };

  const handleUpdateSpecUnit = (specId: string, unit: string) => {
    recordHistoryBeforeTyping();
    const curProjects = latestDataRef.current.projects;
    const curSpecs = latestDataRef.current.specs;
    const newSpecs = curSpecs.map(s => s.id === specId ? { ...s, description: unit } : s);
    commitDataUpdate({ requirements: curProjects, columns: newSpecs });
  };

  // Configured Export Path Helper
  const getConfiguredExportPath = (filename: string): string => {
    try {
      const appConfigStr = localStorage.getItem("app_config");
      if (appConfigStr) {
        const appConfig = JSON.parse(appConfigStr);
        const basePath = appConfig.excelExportPath || appConfig.activeDataPath;
        if (basePath && typeof basePath === 'string') {
          const cleanPath = basePath.replace(/[\\/]$/, "");
          const separator = cleanPath.includes("\\") ? "\\" : "/";
          return `${cleanPath}${separator}${filename}`;
        }
      }
    } catch (e) {
      console.warn("Failed to read configured export path", e);
    }
    return filename;
  };

  // JSON Import / Export with Configured Path & Image Folder Bundle Synchronization
  const jsonInputRef = useRef<HTMLInputElement>(null);

  const processJsonImportPath = async (filePath: string) => {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const res: any = await invoke('import_ship_info_bundle', {
        jsonPath: filePath,
        targetProjectPath: dbPath || null,
      });

      if (res && res.data && res.data.requirements && res.data.columns) {
        // 기존 인메모리 Blob 캐시 즉시 초기화하여 이전 프로젝트 이미지 잔상 완전 제거
        setImageUrls({});
        pushHistory();
        commitDataUpdate({
          requirements: res.data.requirements,
          columns: res.data.columns,
          shipInfoConfig: res.data.shipInfoConfig,
        });

        const msg = [
          `호선기본정보를 성공적으로 불러왔습니다.`,
          `• 동기화된 이미지: ${res.restoredImages || 0}개`,
        ];
        if (res.missingImages > 0) {
          msg.push(`• 새 프로젝트 경로에 파일이 없어 제외된 이미지: ${res.missingImages}개`);
          msg.push(`(※ 다른 프로젝트에서 복사해올 때는 JSON과 'ship_info_images' 폴더를 함께 복사하세요)`);
        }
        alert(msg.join('\n'));
      }
    } catch (bundleErr: any) {
      console.error('Native bundle import error:', bundleErr);
      alert(`호선기본정보 불러오기 실패: ${bundleErr?.message || bundleErr}`);
    }
  };

  const handleTriggerJsonImport = async () => {
    // @ts-ignore
    const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
    if (isTauri) {
      try {
        const { open } = await import('@tauri-apps/plugin-dialog');
        const selected = await open({
          filters: [{ name: 'JSON', extensions: ['json'] }],
          multiple: false,
          directory: false,
        });
        if (selected && typeof selected === 'string') {
          await processJsonImportPath(selected);
          return;
        }
      } catch (e) {
        console.warn('Tauri open dialog failed, falling back to file input:', e);
      }
    }
    jsonInputRef.current?.click();
  };

  const onJsonImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    // @ts-ignore
    const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
    const fileWebPath = (file as any).path as string | undefined;

    // 1. Tauri 환경: 파일 경로가 있는 경우 네이티브 번들 임포트 처리
    if (isTauri && fileWebPath) {
      await processJsonImportPath(fileWebPath);
      return;
    }

    // 2. 브라우저/텍스트 Fallback 처리
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (parsed.requirements && parsed.columns) {
        setImageUrls({});
        pushHistory();
        let newProjects: Requirement[] = parsed.requirements;

        // 타 프로젝트 절대 경로가 남아있을 경우 상대 경로 또는 파일명으로 강제 정규화
        newProjects = newProjects.map((p) => {
          const raw = p.customColumns?.image_path;
          if (!raw) return p;
          const fileName = raw.substring(Math.max(raw.lastIndexOf('/'), raw.lastIndexOf('\\')) + 1);
          return {
            ...p,
            customColumns: {
              ...(p.customColumns || {}),
              image_path: fileName ? `images/${fileName}` : undefined,
            },
          };
        });

        commitDataUpdate({
          requirements: newProjects,
          columns: parsed.columns,
          shipInfoConfig: parsed.shipInfoConfig,
        });
        alert('호선기본정보 JSON을 불러왔습니다.\n(※ 새 프로젝트의 images/ 폴더에 동일 파일명의 이미지가 존재할 때 화면에 표시됩니다.)');
      } else {
        alert('올바른 호선기본정보 JSON 파일이 아닙니다.');
      }
    } catch (err) {
      console.error(err);
      alert('JSON 파일을 읽는 중 오류가 발생했습니다.');
    }
  };

  const exportToJson = async () => {
    // @ts-ignore
    const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
    const filename = `호선기본정보_${Date.now()}.json`;
    const defaultPath = getConfiguredExportPath(filename);

    // 복사 대상 원본 이미지 목록 추출
    const imagesToCopy = projects
      .map((p) => {
        const src = p.customColumns?.image_path;
        if (!src) return null;
        const fileName = src.substring(Math.max(src.lastIndexOf('/'), src.lastIndexOf('\\')) + 1);
        return { file_name: fileName, source_path: src };
      })
      .filter((item): item is { file_name: string; source_path: string } => !!item && !!item.file_name);

    // JSON 내부에는 다른 PC/프로젝트 이식성을 위해 기존 절대 경로를 일절 배제하고 상대 경로(images/xxx.png)로 기록!
    const sanitizedProjects = projects.map((p) => {
      const src = p.customColumns?.image_path;
      if (!src) return p;
      const fileName = src.substring(Math.max(src.lastIndexOf('/'), src.lastIndexOf('\\')) + 1);
      return {
        ...p,
        customColumns: {
          ...(p.customColumns || {}),
          image_path: fileName ? `images/${fileName}` : undefined,
        },
      };
    });

    const payloadData = {
      type: "ShipInfo_Export",
      requirements: sanitizedProjects,
      columns: specs,
      shipInfoConfig: {
        isCompareMode,
        selectedProjectIds: Array.from(selectedProjectIds),
        baselineProjectId,
        showDiffOnly,
        selectedTypeFilter,
        filterSpecId,
        filterValue,
        collapsedGroups: Array.from(collapsedGroups),
        visibleRowIds: visibleSpecIds ? Array.from(visibleSpecIds) : undefined,
        imageRowProps,
      },
      imageFolder: imagesToCopy.length > 0 ? "ship_info_images" : undefined,
      exportedAt: new Date().toISOString(),
    };
    const payload = JSON.stringify(payloadData, null, 2);

    if (isTauri) {
      try {
        const { save } = await import("@tauri-apps/plugin-dialog");
        const filePath = await save({
          filters: [{ name: "JSON", extensions: ["json"] }],
          defaultPath,
        });

        if (filePath) {
          const { invoke } = await import('@tauri-apps/api/core');
          // Rust export_ship_info_bundle 호출: JSON 파일과 동일 폴더에 ship_info_images 디렉토리를 생성하여 원본 이미지 완벽 동기화 복사
          const result: any = await invoke('export_ship_info_bundle', {
            jsonPath: filePath,
            jsonContent: payload,
            imagesToCopy,
            projectPath: dbPath || null,
          });

          const count = result?.copiedImages || 0;
          let alertMsg = `호선기본정보 JSON 파일 저장이 완료되었습니다.\n경로: ${filePath}`;
          if (count > 0) {
            alertMsg += `\n\n[형상 이미지 백업 안내]\n• 생성된 이미지 폴더: ship_info_images/ (복사된 파일: ${count}개)\n• 새 프로젝트로 가져갈 때는 JSON 파일과 'ship_info_images' 폴더를 함께 복사하여 불러오기 하세요.`;
          }
          alert(alertMsg);
          return;
        }
      } catch (e) {
        console.warn("Tauri bundle export failed, falling back to browser download:", e);
      }
    }

    const blob = new Blob([payload], { type: 'application/json' });
    saveAs(blob, filename);
  };

  // Image Upload
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadTargetProjId, setUploadTargetProjId] = useState<string | null>(null);
  const triggerUpload = (projId: string) => {
    setUploadTargetProjId(projId);
    fileInputRef.current?.click();
  };
  const onFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!uploadTargetProjId || !e.target.files || e.target.files.length === 0) return;
    const file = e.target.files[0];
    e.target.value = ''; 

    // 업로드 시 불필요한 이미지 상하좌우 여백(흰색/투명 테두리)을 자동으로 크롭하고 영역에 꽉 차도록 정규화
    let normalizedDataUrl = '';
    try {
      const rawDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      if (rawDataUrl) {
        normalizedDataUrl = (await autoTrimAndNormalizeShipImageUrl(rawDataUrl, 568, 280)) || rawDataUrl;
      }
    } catch (err) {
      console.error('Image normalization fallback:', err);
    }

    // @ts-ignore
    const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
    if (!isTauri || !dbPath) {
      try {
        if (normalizedDataUrl) {
          setImageUrls((prev) => ({ ...prev, [normalizedDataUrl]: normalizedDataUrl }));
          pushHistory();
          const curProjects = latestDataRef.current.projects;
          const curSpecs = latestDataRef.current.specs;
          const newReqs = curProjects.map(p => {
            if (p.id === uploadTargetProjId) {
              return {
                ...p,
                customColumns: { ...(p.customColumns || {}), image_path: normalizedDataUrl }
              };
            }
            return p;
          });
          commitDataUpdate({ requirements: newReqs, columns: curSpecs });
        }
      } catch (err) {
        console.error(err);
      }
      return;
    }
    try {
      // @ts-ignore
      const { invoke } = await import('@tauri-apps/api/core');
      let bytes: Uint8Array;
      let ext = 'png';
      if (normalizedDataUrl && normalizedDataUrl.startsWith('data:image/png;base64,')) {
        const base64Data = normalizedDataUrl.replace(/^data:image\/png;base64,/, '');
        const binaryStr = window.atob(base64Data);
        bytes = new Uint8Array(binaryStr.length);
        for (let i = 0; i < binaryStr.length; i++) {
          bytes[i] = binaryStr.charCodeAt(i);
        }
      } else {
        const arrayBuffer = await file.arrayBuffer();
        bytes = new Uint8Array(arrayBuffer);
        ext = file.name.split('.').pop() || 'png';
      }
      
      const separator = dbPath.includes('\\') ? '\\' : '/';
      const parts = dbPath.split(separator);
      parts.pop(); 
      const parentPath = parts.join(separator);
      
      const newFileName = `proj_${uploadTargetProjId}_${Date.now()}.${ext}`;
      const imagePath = `${parentPath}${separator}images${separator}${newFileName}`;
      
      await invoke("save_binary_file", { path: imagePath, contents: Array.from(bytes) });
      
      const displayUrl = normalizedDataUrl || URL.createObjectURL(file);
      setImageUrls((prev) => ({ ...prev, [imagePath]: displayUrl, [newFileName]: displayUrl }));

      pushHistory();
      const curProjects = latestDataRef.current.projects;
      const curSpecs = latestDataRef.current.specs;
      const newReqs = curProjects.map(p => {
        if (p.id === uploadTargetProjId) {
          return {
            ...p,
            customColumns: { ...(p.customColumns || {}), image_path: imagePath }
          };
        }
        return p;
      });
      commitDataUpdate({ requirements: newReqs, columns: curSpecs });
    } catch (err) {
      console.error(err);
      alert("이미지 업로드에 실패했습니다.");
    }
  };

  // Drag and Drop for Rows (Lock prevents movement)
  const [draggedSpecId, setDraggedSpecId] = useState<string | null>(null);
  const handleDragStart = (e: React.DragEvent, specId: string) => {
    const spec = specs.find(s => s.id === specId);
    if (spec?.isLocked) {
      e.preventDefault();
      return;
    }
    setDraggedSpecId(specId);
    e.dataTransfer.effectAllowed = 'move';
  };
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };
  const handleDrop = (e: React.DragEvent, targetSpecId: string) => {
    e.preventDefault();
    if (!draggedSpecId || draggedSpecId === targetSpecId) return;

    const curProjects = latestDataRef.current.projects;
    const curSpecs = latestDataRef.current.specs;
    const sourceIndex = curSpecs.findIndex(s => s.id === draggedSpecId);
    const targetIndex = curSpecs.findIndex(s => s.id === targetSpecId);
    if (sourceIndex === -1 || targetIndex === -1) return;

    const sourceSpec = curSpecs[sourceIndex];
    const targetSpec = curSpecs[targetIndex];

    if (sourceSpec.isLocked) {
      alert('위치가 잠긴 행은 이동할 수 없습니다.');
      setDraggedSpecId(null);
      return;
    }
    if (targetSpec.isLocked) {
      alert('위치가 잠긴 행 자리로는 이동할 수 없습니다.');
      setDraggedSpecId(null);
      return;
    }

    pushHistory();
    let newSpecs = [...curSpecs];

    if (sourceSpec.isGroup) {
      const children: Column[] = [];
      let i = sourceIndex + 1;
      while (i < curSpecs.length && !curSpecs[i].isGroup) {
        children.push(curSpecs[i]);
        i++;
      }
      const itemsToMove = [sourceSpec, ...children];
      newSpecs.splice(sourceIndex, itemsToMove.length);
      
      let adjustedTargetIndex = newSpecs.findIndex(s => s.id === targetSpecId);
      if (adjustedTargetIndex === -1) adjustedTargetIndex = newSpecs.length;
      newSpecs.splice(adjustedTargetIndex, 0, ...itemsToMove);
    } else {
      newSpecs.splice(sourceIndex, 1);
      let adjustedTargetIndex = newSpecs.findIndex(s => s.id === targetSpecId);
      newSpecs.splice(adjustedTargetIndex, 0, sourceSpec);
    }
    commitDataUpdate({ requirements: curProjects, columns: newSpecs });
    setDraggedSpecId(null);
  };

  const runExcelExportOrAudit = useCallback(async (skipDownload = false) => {
    const result = await exportShipInfoToExcel({
      tabId,
      displayProjects,
      allProjects: projects,
      displaySpecs,
      allSpecs: specs,
      imageUrls,
      imageRowProps,
      isCompareMode,
      selectedProjectIds: Array.from(selectedProjectIds),
      baselineProjectId,
      showDiffOnly,
      selectedTypeFilter,
      filterSpecId,
      filterValue,
      collapsedGroups: Array.from(collapsedGroups),
      visibleSpecIds: visibleSpecIds ? Array.from(visibleSpecIds) : null,
      sheetZoom,
      dbPath,
      skipDownload,
    });
    if (result?.report) {
      setExcelAuditReport(result.report);
    }
    return result;
  }, [
    tabId,
    displayProjects,
    projects,
    displaySpecs,
    specs,
    imageUrls,
    imageRowProps,
    isCompareMode,
    selectedProjectIds,
    baselineProjectId,
    showDiffOnly,
    selectedTypeFilter,
    filterSpecId,
    filterValue,
    collapsedGroups,
    visibleSpecIds,
    sheetZoom,
    dbPath,
  ]);

  const exportToExcel = async () => {
    await runExcelExportOrAudit(false);
  };

  // Close context menu on window click
  useEffect(() => {
    const handleClose = () => setRowContextMenu(null);
    window.addEventListener('click', handleClose);
    return () => window.removeEventListener('click', handleClose);
  }, []);

  const handleOpenRowConfig = useCallback((specId: string | null, isImageRow = false, preferredTab: 'filter' | 'config' = 'filter') => {
    if (isImageRow) {
      setIsRowLocked(true);
      setIsRowDimmed(!!imageRowProps.isDimmed);
      setIsRowUseComma(!!imageRowProps.useComma);
      setIsRowUseHash(!!imageRowProps.useHashSymbol);
      setIsRowUnderline(!!imageRowProps.isUnderline);
      setRowTextColor(imageRowProps.textColor || '#38bdf8');
      setIsRowRatioMode(false);
      setRowRatioBaseProjId('');
      setRowMemoText('');
      setFormulaTokens(Array(7).fill(''));
      setRowDecimalPlaces(2);
    } else {
      const targetSpec = specId ? specs.find(s => s.id === specId) : null;
      setIsRowLocked(!!targetSpec?.isLocked);
      setIsRowDimmed(!!targetSpec?.isDimmed);
      setIsRowUseComma(!!targetSpec?.useComma);
      setIsRowUseHash(!!targetSpec?.useHashSymbol);
      setIsRowUnderline(!!targetSpec?.isUnderline);
      setRowTextColor(targetSpec?.textColor || '#38bdf8');
      setIsRowRatioMode(!!targetSpec?.isRatioMode);
      setRowRatioBaseProjId(targetSpec?.ratioBaseProjectId || (projects[0]?.id || ''));
      setRowMemoText(targetSpec?.memo || '');
      setRowDecimalPlaces(targetSpec?.decimalPlaces !== undefined ? targetSpec.decimalPlaces : 2);

      const tokens = Array(7).fill('');
      if (targetSpec?.formula) {
        try {
          const parsed = JSON.parse(targetSpec.formula);
          parsed.forEach((val: string, i: number) => { tokens[i] = val; });
        } catch {}
      }
      setFormulaTokens(tokens);
    }

    if (visibleSpecIds !== null) {
      setTempVisibleSpecIds(new Set(visibleSpecIds));
    } else {
      setTempVisibleSpecIds(new Set(specs.filter(s => !s.isGroup).map(s => s.id)));
    }
    setSpecSearchQuery('');
    setModalPos({ x: 0, y: 0 });
    setRowConfigModal({
      isOpen: true,
      specId,
      isImageRow,
      activeTab: preferredTab,
    });
  }, [specs, visibleSpecIds, projects, imageRowProps]);

  const handleContextMenu = (e: React.MouseEvent, spec: Column) => {
    e.preventDefault();
    e.stopPropagation();
    setRowContextMenu({
      x: e.clientX,
      y: e.clientY,
      spec,
    });
  };

  const handleImageRowContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    handleOpenRowConfig(null, true, 'filter');
  };

  const handleHeaderContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    handleOpenRowConfig(null, false, 'filter');
  };

  const handleToggleSingleSpec = (specId: string) => {
    setTempVisibleSpecIds(prev => {
      const next = new Set(prev);
      if (next.has(specId)) {
        next.delete(specId);
      } else {
        next.add(specId);
      }
      return next;
    });
  };

  const handleToggleGroup = (groupItem: { group: Column | null; children: Column[] }) => {
    const childIds = groupItem.children.map(c => c.id);
    if (childIds.length === 0) return;

    setTempVisibleSpecIds(prev => {
      const next = new Set(prev);
      const allSelected = childIds.every(id => next.has(id));
      if (allSelected) {
        childIds.forEach(id => next.delete(id));
      } else {
        childIds.forEach(id => next.add(id));
      }
      return next;
    });
  };

  const handleSelectAllSpecs = () => {
    setTempVisibleSpecIds(new Set(allNonGroupSpecs.map(s => s.id)));
  };

  const handleDeselectAllSpecs = () => {
    setTempVisibleSpecIds(new Set());
  };

  const handleResetSpecFilter = () => {
    setVisibleSpecIds(null);
    setTempVisibleSpecIds(new Set(allNonGroupSpecs.map(s => s.id)));
    try {
      localStorage.removeItem(`ship_info_visible_rows_${tabId}`);
      localStorage.removeItem(`ship_info_hidden_rows_${tabId}`);
    } catch {}
    updateConfig({ visibleRowIds: undefined, hiddenRowIds: undefined });
  };

  const handleSelectOnlyCurrentGroup = () => {
    if (!rowConfigModal.specId) return;
    const targetGroup = specGroups.find(g => 
      g.group?.id === rowConfigModal.specId || g.children.some(c => c.id === rowConfigModal.specId)
    );
    if (targetGroup) {
      setTempVisibleSpecIds(new Set(targetGroup.children.map(c => c.id)));
    }
  };

  const handleSelectOnlyCurrentSpec = () => {
    if (!rowConfigModal.specId) return;
    setTempVisibleSpecIds(new Set([rowConfigModal.specId]));
  };

  const handleTokenChange = (index: number, val: string) => {
    const newTokens = [...formulaTokens];
    newTokens[index] = val;
    setFormulaTokens(newTokens);
  };

  const handleApplyFormula = (customTokens?: string[], customDp?: number) => {
    if (!rowConfigModal.specId) return;
    pushHistory();
    const curProjects = latestDataRef.current.projects;
    const curSpecs = latestDataRef.current.specs;
    const tokensToUse = customTokens || formulaTokens;
    const dpToUse = customDp !== undefined ? customDp : rowDecimalPlaces;
    const hasContent = tokensToUse.some(t => t.trim() !== '');

    const newSpecs = curSpecs.map(s => {
      if (s.id === rowConfigModal.specId) {
        return {
          ...s,
          isLocked: isRowLocked,
          isDimmed: isRowDimmed,
          useComma: isRowUseComma,
          useHashSymbol: isRowUseHash,
          isUnderline: isRowUnderline,
          textColor: rowTextColor,
          isRatioMode: isRowRatioMode,
          ratioBaseProjectId: isRowRatioMode ? (rowRatioBaseProjId || (curProjects[0]?.id || undefined)) : undefined,
          memo: rowMemoText.trim() || undefined,
          decimalPlaces: dpToUse,
          formula: hasContent ? JSON.stringify(tokensToUse) : undefined,
        };
      }
      return s;
    });

    const updatedProjects = evaluateAllFormulas(curProjects, newSpecs);
    commitDataUpdate({ requirements: updatedProjects, columns: newSpecs });
    setRowConfigModal({ isOpen: false, specId: null, activeTab: 'filter' });
  };

  const handleResetFormula = () => {
    if (!rowConfigModal.specId) return;
    pushHistory();
    const curProjects = latestDataRef.current.projects;
    const curSpecs = latestDataRef.current.specs;
    setFormulaTokens(Array(7).fill(''));
    const newSpecs = curSpecs.map(s => s.id === rowConfigModal.specId ? { ...s, formula: undefined } : s);
    const updatedProjects = evaluateAllFormulas(curProjects, newSpecs);
    // Clear formula value from project customColumns for this row
    const clearedProjects = updatedProjects.map(p => {
      const nextCustom = { ...(p.customColumns || {}) };
      delete nextCustom[rowConfigModal.specId!];
      return { ...p, customColumns: nextCustom };
    });
    commitDataUpdate({ requirements: clearedProjects, columns: newSpecs });
    setRowConfigModal({ isOpen: false, specId: null, activeTab: 'filter' });
  };

  const saveRowConfig = () => {
    const curProjects = latestDataRef.current.projects;
    const curSpecs = latestDataRef.current.specs;
    let nextProjects = curProjects;
    let nextSpecs = curSpecs;
    let nextImageRowProps = imageRowProps;

    if (rowConfigModal.isImageRow) {
      nextImageRowProps = {
        isLocked: true,
        isDimmed: isRowDimmed,
        useComma: isRowUseComma,
        useHashSymbol: isRowUseHash,
        isUnderline: isRowUnderline,
        textColor: rowTextColor,
      };
      setImageRowProps(nextImageRowProps);
    } else if (rowConfigModal.specId) {
      pushHistory();
      nextSpecs = curSpecs.map(s => {
        if (s.id === rowConfigModal.specId) {
          const hasContent = formulaTokens.some(t => t.trim() !== '');
          return { 
            ...s, 
            isLocked: isRowLocked,
            isDimmed: isRowDimmed,
            useComma: isRowUseComma,
            useHashSymbol: isRowUseHash,
            isUnderline: isRowUnderline,
            textColor: rowTextColor,
            isRatioMode: isRowRatioMode,
            ratioBaseProjectId: isRowRatioMode ? (rowRatioBaseProjId || (curProjects[0]?.id || undefined)) : undefined,
            memo: rowMemoText.trim() || undefined,
            decimalPlaces: rowDecimalPlaces,
            formula: hasContent ? JSON.stringify(formulaTokens) : undefined 
          };
        }
        return s;
      });

      // Persist computed formula values across all projects into customColumns
      nextProjects = evaluateAllFormulas(curProjects, nextSpecs);
    }

    let nextVisibleRowIds: string[] | undefined = undefined;
    let nextHiddenRowIds: string[] | undefined = undefined;
    if (tempVisibleSpecIds.size === allNonGroupSpecs.length) {
      setVisibleSpecIds(null);
      try {
        localStorage.removeItem(`ship_info_visible_rows_${tabId}`);
        localStorage.removeItem(`ship_info_hidden_rows_${tabId}`);
      } catch {}
    } else {
      const arr = Array.from(tempVisibleSpecIds);
      const hiddenArr = allNonGroupSpecs.map(s => s.id).filter(id => !tempVisibleSpecIds.has(id));
      setVisibleSpecIds(new Set(arr));
      nextVisibleRowIds = arr;
      nextHiddenRowIds = hiddenArr;
      try {
        localStorage.setItem(`ship_info_visible_rows_${tabId}`, JSON.stringify(arr));
        localStorage.setItem(`ship_info_hidden_rows_${tabId}`, JSON.stringify(hiddenArr));
      } catch {}
    }

    const nextConfig: ShipInfoConfig = {
      ...(latestDataRef.current.shipInfoConfig || {}),
      isCompareMode,
      selectedProjectIds: Array.from(selectedProjectIds),
      baselineProjectId,
      showDiffOnly,
      selectedTypeFilter,
      filterSpecId,
      filterValue,
      collapsedGroups: Array.from(collapsedGroups),
      visibleRowIds: nextVisibleRowIds,
      hiddenRowIds: nextHiddenRowIds,
      imageRowProps: nextImageRowProps,
    };

    commitDataUpdate({
      requirements: nextProjects,
      columns: nextSpecs,
      shipInfoConfig: nextConfig,
    });

    setRowConfigModal({ isOpen: false, specId: null, activeTab: 'filter' });
  };

  return (
    <div
      data-ui-v2="ship-info-dashboard"
      className="h-full w-full flex flex-col relative bg-[var(--surface-canvas)] text-[var(--fg-primary)]"
    >
      <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={onFileChange} />
      <input type="file" ref={jsonInputRef} className="hidden" accept=".json" onChange={onJsonImport} />
      
      {/* Header Controls */}
      <div className="flex items-center justify-between p-4 bg-brand-surface border-b border-brand-outline shrink-0">
        <h2 className="text-xl font-bold flex items-center gap-2">
          <ImageIcon className="w-5 h-5 text-brand-primary" />
          호선기본정보 (비교)
        </h2>
        
        <div className="flex items-center gap-2">
          
          {/* Independent Type Filter */}
          {typeSpec && availableTypes.length > 0 && (
            <div className="flex items-center gap-2 mr-2 bg-brand-surface-low p-1.5 rounded-md border border-brand-outline shadow-sm">
              <Layers className="w-4 h-4 text-brand-on-surface-variant ml-1" />
              <span className="text-xs font-bold text-brand-on-surface-variant">함종:</span>
              <select 
                value={selectedTypeFilter} 
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedTypeFilter(val);
                  updateConfig({ selectedTypeFilter: val });
                }}
                className="bg-brand-surface border border-brand-outline text-xs rounded outline-none p-1 font-bold text-brand-primary cursor-pointer hover:border-brand-primary transition-colors"
              >
                <option value="ALL">전체보기</option>
                {availableTypes.map(t => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
          )}

          {/* Generic Filter UI */}
          <div className="flex items-center gap-2 mr-2 bg-brand-surface-low p-1.5 rounded-md border border-brand-outline">
            <Filter className="w-4 h-4 text-brand-on-surface-variant ml-1" />
            <select 
              value={filterSpecId || ''} 
              onChange={(e) => {
                const val = e.target.value;
                setFilterSpecId(val);
                updateConfig({ filterSpecId: val });
              }}
              className="bg-brand-surface border border-brand-outline text-xs rounded outline-none p-1 font-bold text-brand-on-surface"
            >
              <option value="" className="bg-brand-surface text-brand-on-surface">필터 항목 선택...</option>
              {specs.filter(s => !s.isGroup && s.id !== typeSpec?.id).map(s => (
                <option key={s.id} value={s.id} className="bg-brand-surface text-brand-on-surface">{s.label}</option>
              ))}
            </select>
            {filterSpecId && (
              <input 
                type="text" 
                value={filterValue}
                onChange={(e) => {
                  const val = e.target.value;
                  setFilterValue(val);
                  updateConfig({ filterValue: val });
                }}
                placeholder="검색어 입력..."
                className="bg-brand-surface border border-brand-outline text-xs rounded outline-none px-2 py-1 w-24 focus:border-brand-primary"
              />
            )}
          </div>

          <div className="flex items-center gap-4 mr-4">
            {/* Undo / Redo Buttons */}
            <div className="flex items-center gap-1 border-r border-brand-outline pr-3">
              <button
                onClick={handleUndo}
                disabled={!canUndo}
                className="p-1.5 bg-brand-surface-high hover:bg-brand-surface-highest text-brand-on-surface disabled:opacity-40 disabled:cursor-not-allowed rounded-md transition-colors flex items-center gap-1 text-xs"
                title="실행 취소 (Ctrl+Z)"
              >
                <Undo2 className="w-4 h-4" />
                <span className="hidden sm:inline">실행 취소</span>
              </button>
              <button
                onClick={handleRedo}
                disabled={!canRedo}
                className="p-1.5 bg-brand-surface-high hover:bg-brand-surface-highest text-brand-on-surface disabled:opacity-40 disabled:cursor-not-allowed rounded-md transition-colors flex items-center gap-1 text-xs"
                title="다시 실행 (Ctrl+Y)"
              >
                <Redo2 className="w-4 h-4" />
                <span className="hidden sm:inline">다시 실행</span>
              </button>
            </div>

            {/* Item Filter Button in Toolbar */}
            <div className="flex items-center gap-1.5 border-r border-brand-outline pr-3">
              <button
                type="button"
                onClick={() => handleOpenRowConfig(null, false, 'filter')}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors border ${
                  visibleSpecIds !== null
                    ? 'bg-brand-surface-high hover:bg-brand-surface-highest text-brand-primary border-brand-primary/60 font-bold shadow-sm'
                    : 'bg-brand-surface-high hover:bg-brand-surface-highest text-brand-on-surface border-brand-outline'
                }`}
                title="항목 표시 선택 필터 (원하는 항목만 보기)"
              >
                <Filter className="w-3.5 h-3.5" />
                <span>항목 필터</span>
                {visibleSpecIds !== null ? (
                  <span className="bg-[var(--sys-accent)] text-[var(--sys-fg-on-accent)] type-caption px-1.5 py-0.5 rounded font-bold tabular-nums">
                    {visibleSpecIds.size}/{allNonGroupSpecs.length}
                  </span>
                ) : (
                  <span className="type-caption opacity-70">전체</span>
                )}
              </button>
              {visibleSpecIds !== null && (
                <button
                  type="button"
                  onClick={handleResetSpecFilter}
                  className="p-1.5 bg-[var(--status-danger-soft-bg)] hover:opacity-90 text-[var(--status-danger-fg)] rounded-md type-caption transition-colors flex items-center gap-1"
                  title="선택항목 초기화 (전체 항목 다시 표시)"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">초기화</span>
                </button>
              )}
            </div>

            {/* Table Quick Search / Jump to Row */}
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 absolute left-2.5 text-brand-on-surface-variant pointer-events-none" />
              <input
                type="text"
                value={tableSearchQuery}
                onChange={(e) => setTableSearchQuery(e.target.value)}
                placeholder="항목 검색 및 이동..."
                className="pl-8 pr-20 py-1.5 bg-brand-surface-high hover:bg-brand-surface-highest border border-brand-outline rounded-md text-xs text-brand-on-surface placeholder:text-brand-on-surface-variant/60 focus:outline-none focus:border-brand-primary w-44 sm:w-52 transition-all shadow-2xs"
              />
              {tableSearchQuery && (
                <div className="absolute right-1 flex items-center gap-0.5 text-xs">
                  <span className="type-caption text-brand-on-surface-variant px-1 font-medium select-none tabular-nums">
                    {searchMatchedSpecs.length > 0 ? `${tableSearchMatchIndex + 1}/${searchMatchedSpecs.length}` : '0'}
                  </span>
                  <button
                    type="button"
                    onClick={handleJumpToPrevMatch}
                    disabled={searchMatchedSpecs.length === 0}
                    className="p-1 hover:bg-brand-surface-highest rounded text-brand-on-surface-variant disabled:opacity-30 transition-colors"
                    title="이전 항목"
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleJumpToNextMatch}
                    disabled={searchMatchedSpecs.length === 0}
                    className="p-1 hover:bg-brand-surface-highest rounded text-brand-on-surface-variant disabled:opacity-30 transition-colors"
                    title="다음 항목"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setTableSearchQuery('')}
                    className="p-1 hover:bg-brand-surface-highest rounded text-brand-on-surface-variant transition-colors"
                    title="검색 지우기"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>

            <label className="flex items-center gap-2 cursor-pointer">
              <div className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${isCompareMode ? 'bg-brand-primary' : 'bg-brand-surface-highest'}`}>
                <input 
                  type="checkbox" 
                  className="hidden" 
                  checked={isCompareMode} 
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setIsCompareMode(checked);
                    updateConfig({ isCompareMode: checked });
                  }} 
                />
                <span className={`inline-block h-3 w-3 transform rounded-full bg-[var(--surface-default)] transition-transform ${isCompareMode ? 'translate-x-5' : 'translate-x-1'}`} />
              </div>
              <span className={`text-sm font-bold ${isCompareMode ? 'text-brand-primary' : 'text-brand-on-surface-variant'}`}>비교 모드 ({selectedProjectIds.size}개)</span>
            </label>

            {isCompareMode && (
              <label className="flex items-center gap-1.5 cursor-pointer bg-brand-surface-low px-2 py-1 rounded">
                <input 
                  type="checkbox" 
                  checked={showDiffOnly} 
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setShowDiffOnly(checked);
                    updateConfig({ showDiffOnly: checked });
                  }} 
                  className="rounded border-brand-outline text-brand-primary focus:ring-brand-primary/50" 
                />
                <span className="text-sm text-brand-on-surface">차이점만 보기</span>
              </label>
            )}
            {/* Spreadsheet Zoom Controls */}
            <div className="flex items-center gap-1 bg-brand-surface-high border border-brand-outline rounded-md p-1 shadow-2xs">
              <span className="type-caption text-brand-on-surface-variant font-medium ml-1 select-none">확대/축소:</span>
              <button
                type="button"
                onClick={() => setSheetZoom(prev => Math.round(Math.max(0.5, prev - 0.1) * 100) / 100)}
                className="w-6 h-6 flex items-center justify-center hover:bg-brand-surface-highest rounded text-brand-on-surface text-xs font-bold"
                title="축소 (Ctrl + 휠 아래)"
              >
                -
              </button>
              <span className="text-xs font-mono tabular-nums px-1 font-bold text-brand-primary min-w-[42px] text-center select-none" title="현재 배율 (Ctrl + 마우스 휠 조절)">
                {Math.round(sheetZoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setSheetZoom(prev => Math.round(Math.min(2.0, prev + 0.1) * 100) / 100)}
                className="w-6 h-6 flex items-center justify-center hover:bg-brand-surface-highest rounded text-brand-on-surface text-xs font-bold"
                title="확대 (Ctrl + 휠 위)"
              >
                +
              </button>
              {sheetZoom !== 1.0 && (
                <button
                  type="button"
                  onClick={() => setSheetZoom(1.0)}
                  className="px-1.5 py-0.5 type-caption tabular-nums bg-brand-surface hover:bg-brand-surface-highest rounded text-brand-on-surface-variant font-medium transition-colors ml-0.5"
                  title="100% 원본 배율로 리셋"
                >
                  100%
                </button>
              )}
            </div>
          </div>

          <button onClick={handleAddGroupHeader} className="px-3 py-1.5 bg-brand-surface-high hover:bg-brand-surface-highest text-sm rounded-md flex items-center gap-1 transition-colors">
            <Plus className="w-4 h-4" /> 그룹 추가
          </button>
          <button onClick={handleAddSpecRow} className="px-3 py-1.5 bg-brand-surface-high hover:bg-brand-surface-highest text-sm rounded-md flex items-center gap-1 transition-colors">
            <Plus className="w-4 h-4" /> 사양 추가
          </button>
          <button onClick={handleAddProject} className="px-3 py-1.5 bg-brand-surface-high hover:bg-brand-surface-highest text-brand-on-surface text-sm rounded-md flex items-center gap-1 transition-colors">
            <Plus className="w-4 h-4" /> 프로젝트 추가
          </button>
          <button
            onClick={exportToExcel}
            className="px-3 py-1.5 bg-brand-surface-high hover:bg-brand-surface-highest text-brand-on-surface text-sm rounded-md flex items-center gap-1 transition-colors cursor-pointer"
            title="현재 화면에 필터링되어 보이는 호선·사양·제원비·수식·형상이미지·디자인 그대로 엑셀(.xlsx)로 내보내고 5인 검수 AGENT가 전수 검사를 수행합니다"
          >
            <FileDown className="w-4 h-4 text-brand-primary" /> 엑셀 내보내기
          </button>

          <button
            type="button"
            onClick={async () => {
              await runExcelExportOrAudit(true);
              setIsExcelAuditModalOpen(true);
            }}
            className={`px-2.5 py-1.5 rounded-md type-caption font-bold border transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap tabular-nums ${
              excelAuditReport
                ? excelAuditReport.passed
                  ? 'bg-[var(--status-success-soft-bg)] border-[var(--status-success-border)] text-[var(--status-success-fg)] hover:opacity-90'
                  : 'bg-[var(--status-warning-soft-bg)] border-[var(--status-warning-border)] text-[var(--status-warning-fg)] hover:opacity-90'
                : 'bg-brand-surface-high border-brand-outline text-brand-on-surface hover:bg-brand-surface-highest'
            }`}
            title="앱에서 보고 있는 필터링된 항목과 엑셀에서 추출된 항목이 100% 일치하는지 5인 검수 전문가 AGENT 전수 대조 리포트를 확인합니다"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>
              {excelAuditReport
                ? `검수AGENT ${excelAuditReport.passed ? 'PASS' : 'CHECK'} ${excelAuditReport.overallMatchPercent}% (${excelAuditReport.filterSnapshot.exportedSpecCount}행×${excelAuditReport.filterSnapshot.exportedProjectCount}열)`
                : '엑셀 검수AGENT'}
            </span>
          </button>

          <button onClick={handleTriggerJsonImport} className="px-3 py-1.5 bg-brand-surface-high hover:bg-brand-surface-highest text-sm rounded-md flex items-center gap-1 transition-colors">
            <Upload className="w-4 h-4" /> JSON 불러오기
          </button>
          <button onClick={exportToJson} className="px-3 py-1.5 bg-brand-surface-high hover:bg-brand-surface-highest text-sm rounded-md flex items-center gap-1 transition-colors">
            <FileJson className="w-4 h-4" /> JSON 저장
          </button>
        </div>
      </div>

      {/* Grid Area with Zoom Support */}
      <div ref={gridContainerRef} className="flex-1 overflow-x-auto overflow-y-auto bg-brand-bg relative">
        <div style={{ zoom: sheetZoom, minWidth: 'fit-content' }}>
        <table className="table-fixed text-sm border-collapse" style={{ width: 250 + 80 + (displayProjects.length * 300) }}>
          <colgroup>
            <col style={{ width: 250, minWidth: 250, maxWidth: 250 }} />
            <col style={{ width: 80, minWidth: 80, maxWidth: 80 }} />
            {displayProjects.map(p => (
              <col key={`col-${p.id}`} style={{ width: 300, minWidth: 300, maxWidth: 300 }} />
            ))}
          </colgroup>
          <thead className="sticky top-0 z-20 shadow-[0_1px_0_theme(colors.brand.outline)] before:absolute before:inset-0 before:-z-10 before:bg-brand-surface">
            {/* Row 1: Project Names */}
            <tr className="bg-brand-surface">
              <th 
                onContextMenu={handleHeaderContextMenu}
                className="sticky left-0 z-30 bg-brand-surface border-b border-r border-brand-outline p-2 font-bold cursor-context-menu select-none"
                style={{ width: 250, minWidth: 250, maxWidth: 250 }}
                title="우클릭: 항목 표시 필터 열기"
              >
                <div className="flex items-center justify-between px-2">
                  <span>항목</span>
                  <button
                    type="button"
                    onClick={() => handleOpenRowConfig(null, false, 'filter')}
                    className={`p-1 rounded text-xs flex items-center gap-1 transition-colors ${
                      visibleSpecIds !== null 
                        ? 'text-brand-primary font-bold hover:bg-brand-surface-high border border-brand-primary/40' 
                        : 'text-brand-on-surface-variant hover:bg-brand-surface-high'
                    }`}
                    title="항목 표시 선택 필터"
                  >
                    <Filter className="w-3.5 h-3.5" />
                    {visibleSpecIds !== null && (
                      <span className="type-caption bg-[var(--sys-accent)] text-[var(--sys-fg-on-accent)] px-1 rounded tabular-nums">{visibleSpecIds.size}</span>
                    )}
                  </button>
                </div>
              </th>
              <th 
                className="sticky z-30 bg-brand-surface border-b border-r border-brand-outline p-2 text-center font-bold"
                style={{ left: 250, width: 80, minWidth: 80, maxWidth: 80 }}
              >
                단위
              </th>
              {displayProjects.map((proj, projIdx) => {
                const isFirstProject = projIdx === 0;
                return (
                  <th 
                    key={proj.id} 
                    draggable={!isCompareMode}
                    onDragStart={(e) => handleProjDragStart(e, proj.id)}
                    onDragOver={handleProjDragOver}
                    onDrop={(e) => handleProjDrop(e, proj.id)}
                    className={`border-b border-r border-brand-outline p-2 relative ${
                      isFirstProject 
                        ? 'bg-brand-surface-high/80 border-t-2 border-t-brand-primary' 
                        : 'bg-brand-surface'
                    } ${draggedProjId === proj.id ? 'opacity-50' : ''}`}
                    style={{ width: 300, minWidth: 300, maxWidth: 300 }}
                  >
                    {isFirstProject && (
                      <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 bg-brand-surface-highest border border-brand-primary/40 text-brand-primary type-caption font-bold px-2 py-0.5 rounded shadow-xs flex items-center gap-1 select-none pointer-events-none z-10">
                        <Sparkles className="w-2.5 h-2.5" />
                        <span>기준 프로젝트</span>
                      </div>
                    )}
                    <div className="flex items-center gap-2 w-full group/proj">
                      {!isCompareMode && (
                        <div 
                          onClick={() => toggleProjectSelection(proj.id)} 
                          className={`shrink-0 w-4 h-4 cursor-pointer rounded border flex items-center justify-center transition-colors ${selectedProjectIds.has(proj.id) ? 'bg-brand-primary border-brand-primary text-brand-on-primary' : 'bg-brand-surface border-brand-outline text-transparent hover:border-brand-primary'}`} 
                          title="비교 선택"
                        >
                          <svg viewBox="0 0 14 14" fill="none" className="w-3 h-3 stroke-current" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="2.75 7 5.75 10 11.25 3.5"></polyline>
                          </svg>
                        </div>
                      )}
                      {isCompareMode && (
                        <div 
                          onClick={() => {
                            setBaselineProjectId(proj.id);
                            updateConfig({ baselineProjectId: proj.id });
                          }} 
                          className={`shrink-0 w-4 h-4 cursor-pointer rounded-full border flex items-center justify-center transition-colors ${baselineProjectId === proj.id ? 'bg-brand-primary border-brand-primary text-brand-on-primary' : 'bg-brand-surface border-brand-outline text-transparent hover:border-brand-primary'}`} 
                          title="기준 호선"
                        >
                          <div className={`w-1.5 h-1.5 rounded-full ${baselineProjectId === proj.id ? 'bg-brand-on-primary' : 'bg-transparent'}`} />
                        </div>
                      )}
                      <AutoResizeTextarea 
                        value={proj.title} 
                        onChange={(e: any) => handleUpdateProjectName(proj.id, e.target.value)}
                        onPaste={(e: any) => handleHeaderPaste(e, proj.id)}
                        className={`bg-transparent border-none outline-none font-bold text-center w-full focus:ring-1 focus:ring-brand-primary rounded ${
                          isFirstProject ? 'text-brand-on-surface' : ''
                        }`}
                        placeholder="프로젝트 명"
                      />
                      {!isCompareMode && (
                        <div className="flex items-center gap-0.5 opacity-0 group-hover/proj:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                          <div className="cursor-grab text-brand-on-surface-variant hover:text-brand-primary">
                            <GripHorizontal className="w-3.5 h-3.5" />
                          </div>
                          <button onClick={() => handleDeleteProject(proj.id)} className="text-brand-error hover:text-brand-error">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </th>
                );
              })}
            </tr>
            {/* Row 2: Images */}
            <tr className="bg-brand-surface">
              <th 
                onContextMenu={handleImageRowContextMenu}
                className="sticky left-0 z-30 bg-brand-surface border-b border-r border-brand-outline p-2 text-center text-brand-on-surface-variant font-medium cursor-context-menu select-none"
                title="우클릭: 형상 행 속성 및 필터 메뉴"
              >
                <div className="flex items-center justify-center gap-1.5">
                  <span
                    style={{
                      color: adaptTextColorForTheme(imageRowProps.textColor, isLightMode) || undefined,
                      textDecoration: imageRowProps.isUnderline ? 'underline' : undefined,
                    }}
                    className={`font-semibold ${imageRowProps.isDimmed ? 'opacity-60 text-[var(--sys-fg-muted)]' : ''}`}
                  >
                    형상
                  </span>
                  <span title="형상 행 위치 고정됨 (이동 제한)">
                    <Lock className="w-3.5 h-3.5 text-brand-primary" />
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenRowConfig(null, true, 'filter');
                    }}
                    className="p-0.5 rounded text-brand-on-surface-variant hover:text-brand-primary ml-1"
                    title="형상 행 속성 설정"
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </th>
              <th className="sticky z-30 bg-brand-surface border-b border-r border-brand-outline p-2" style={{ left: 250 }}></th>
              {displayProjects.map((proj, projIdx) => {
                const imgPath = proj.customColumns?.image_path;
                const normPath = imgPath ? imgPath.replace(/\\/g, '/') : '';
                const fName = normPath ? normPath.split('/').pop() : '';
                const url = imgPath
                  ? (imageUrls[imgPath] || imageUrls[normPath] || (fName ? imageUrls[fName] || imageUrls[`images/${fName}`] || imageUrls[`ship_info_images/${fName}`] : null) || (imgPath.startsWith('data:') || imgPath.startsWith('blob:') ? imgPath : null))
                  : null;
                const isFirstProject = projIdx === 0;
                return (
                  <th 
                    key={`img-${proj.id}`} 
                    className={`border-b border-r border-brand-outline p-2 align-top ${
                      isFirstProject ? 'bg-brand-surface-high/40' : 'bg-brand-surface'
                    }`} 
                    style={{ height: 160 }}
                  >
                    {url ? (
                      <div className="relative w-full group rounded-md overflow-hidden bg-[var(--surface-default)] flex items-center justify-center" style={{ height: 140 }}>
                        <img
                          src={url}
                          alt={proj.title}
                          className="w-full h-full object-contain"
                          onLoad={(e) => {
                            const imgEl = e.currentTarget;
                            if (imgEl.dataset.trimmed === 'true') return;
                            imgEl.dataset.trimmed = 'true';
                            const trimmed = autoTrimAndNormalizeShipImageElement(imgEl, 568, 280);
                            if (trimmed && trimmed !== url && imgPath) {
                              setImageUrls((prev) => {
                                if (prev[imgPath] === trimmed) return prev;
                                return { ...prev, [imgPath]: trimmed };
                              });
                            }
                          }}
                        />
                        <div className="absolute inset-0 bg-[rgba(15,23,42,0.50)] opacity-0 group-hover:opacity-100 flex items-center justify-center gap-2 transition-opacity">
                          <button onClick={() => setExpandedImage(url)} className="p-1.5 bg-[var(--surface-subtle)] hover:bg-[var(--surface-subtle)] rounded text-[var(--fg-primary)]" title="확대">
                            <Maximize2 className="w-4 h-4" />
                          </button>
                          <button onClick={() => triggerUpload(proj.id)} className="p-1.5 bg-[var(--surface-subtle)] hover:bg-[var(--surface-subtle)] rounded text-[var(--fg-primary)]" title="변경">
                            <RefreshCw className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button 
                        onClick={() => triggerUpload(proj.id)}
                        className="w-full border-2 border-dashed border-brand-outline hover:border-brand-primary rounded-md flex flex-col items-center justify-center text-brand-on-surface-variant hover:text-brand-primary transition-colors bg-brand-surface"
                        style={{ height: 140 }}
                      >
                        <ImageIcon className="w-6 h-6 mb-1" />
                        <span className="text-xs">이미지 등록</span>
                      </button>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          
          <tbody>
            {displaySpecs.map((spec) => {
              const isHighlighted = highlightedSpecId === spec.id;

              if (spec.isGroup) {
                const isCollapsed = collapsedGroups.has(spec.id);
                return (
                  <tr 
                    key={spec.id}
                    id={`spec-row-${spec.id}`}
                    draggable={!spec.isLocked}
                    onDragStart={(e) => handleDragStart(e, spec.id)}
                    onDragOver={handleDragOver}
                    onDrop={(e) => handleDrop(e, spec.id)}
                    className={`font-bold text-brand-on-surface transition-all duration-200 ${
                      isHighlighted 
                        ? 'bg-brand-primary/20 ring-2 ring-inset ring-brand-primary' 
                        : 'bg-brand-surface-highest'
                    } ${draggedSpecId === spec.id ? 'opacity-50' : ''}`}
                  >
                    <td className={`sticky left-0 z-10 border-b border-r border-brand-outline p-0 ${
                      isHighlighted ? 'bg-brand-surface-highest ring-2 ring-inset ring-brand-primary' : 'bg-brand-surface-highest'
                    }`}>
                      <div className="flex items-center gap-1 w-full px-2 py-2 group/grp">
                        {spec.isLocked ? (
                          <div className="text-[var(--status-warning-fg)] shrink-0 mr-0.5" title="행 위치 잠김 (우클릭하여 해제 가능)">
                            <Lock className="w-4 h-4" />
                          </div>
                        ) : (
                          <div className="cursor-grab text-brand-on-surface-variant shrink-0 mr-0.5 opacity-0 group-hover/grp:opacity-100 transition-opacity">
                            <GripVertical className="w-4 h-4" />
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleGroup(spec.id);
                          }}
                          className="p-0.5 rounded hover:bg-brand-surface-high text-brand-on-surface-variant hover:text-brand-on-surface shrink-0 cursor-pointer"
                          title={isCollapsed ? "클릭하여 하위 항목 펼치기" : "클릭하여 하위 항목 접기"}
                        >
                          {isCollapsed ? (
                            <ChevronRight className="w-4 h-4 text-brand-primary" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-brand-on-surface-variant" />
                          )}
                        </button>
                        <AutoResizeTextarea 
                          id={`group-title-input-${spec.id}`}
                          value={spec.label} 
                          onChange={(e: any) => handleUpdateSpecLabel(spec.id, e.target.value)}
                          onMouseDown={(e: any) => e.stopPropagation()}
                          onClick={(e: any) => e.stopPropagation()}
                          onContextMenu={(e: any) => handleContextMenu(e, spec)}
                          onPaste={(e: any) => handleCellPaste(e, spec.id, 'label')}
                          className="bg-transparent border border-transparent focus:border-brand-primary/60 focus:bg-brand-surface rounded px-1.5 py-0.5 outline-none font-bold w-full text-brand-on-surface cursor-text"
                          title="클릭하여 그룹 명칭 직접 수정 (좌측 화살표: 그룹 접기/펼치기, 우클릭: 행위치 잠금 설정)"
                        />
                        <div className="opacity-0 group-hover/grp:opacity-100 shrink-0 ml-auto flex items-center gap-1 transition-opacity">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const inputEl = document.getElementById(`group-title-input-${spec.id}`) as HTMLTextAreaElement | null;
                              if (inputEl) {
                                inputEl.focus();
                                inputEl.select();
                              }
                            }}
                            className="text-brand-on-surface-variant hover:text-brand-primary cursor-pointer"
                            title="그룹 명칭 수정"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                          <button onClick={() => handleAddSpecRowBelow(spec.id)} className="text-brand-primary hover:text-brand-primary/80 cursor-pointer" title="아래에 행 추가">
                            <Plus className="w-3 h-3" />
                          </button>
                          <button onClick={() => handleDeleteSpecRow(spec.id)} className="text-brand-error hover:text-brand-error/80 cursor-pointer" title="삭제">
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </td>
                    <td className={`sticky z-10 border-b border-r border-brand-outline p-0 ${
                      isHighlighted ? 'bg-brand-surface-highest' : 'bg-brand-surface-highest'
                    }`} style={{ left: 250 }}>
                      <AutoResizeTextarea 
                        value={spec.description || ''} 
                        onChange={(e: any) => handleUpdateSpecUnit(spec.id, e.target.value)}
                        onPaste={(e: any) => handleCellPaste(e, spec.id, 'unit')}
                        className="bg-transparent border-none outline-none w-full text-center px-2 py-1.5 text-brand-on-surface-variant font-bold"
                        placeholder=""
                      />
                    </td>
                    {displayProjects.map(p => {
                      const isBaseline = isCompareMode && baselineProjectId === p.id;
                      const val = p.customColumns?.[spec.id] || '';
                      return (
                        <td key={`${spec.id}-${p.id}`} className={`border-b border-r border-brand-outline p-0 bg-brand-surface-highest ${isBaseline ? 'bg-brand-primary/5 ring-1 ring-inset ring-brand-primary' : ''}`}>
                          <AutoResizeTextarea 
                            value={val} 
                            onChange={(e: any) => handleUpdateSpecData(p.id, spec.id, e.target.value)}
                            onPaste={(e: any) => handleCellPaste(e, spec.id, p.id)}
                            className="bg-transparent border-none outline-none w-full px-3 py-1.5 text-right font-bold tabular-nums text-brand-primary focus:ring-1 focus:ring-brand-primary rounded placeholder:text-brand-on-surface-variant/40"
                            placeholder={spec.label.toUpperCase() === 'TYPE' ? "함종 입력" : ""}
                          />
                        </td>
                      );
                    })}
                  </tr>
                );
              }
              
              const isFormulaRow = !!spec.formula;

              return (
                <tr 
                  key={spec.id}
                  id={`spec-row-${spec.id}`}
                  draggable={!spec.isLocked}
                  onDragStart={(e) => handleDragStart(e, spec.id)}
                  onDragOver={handleDragOver}
                  onDrop={(e) => handleDrop(e, spec.id)}
                  className={`transition-all duration-200 ${
                    isHighlighted 
                      ? 'bg-brand-primary/15 ring-2 ring-inset ring-brand-primary' 
                      : 'hover:bg-brand-surface-high'
                  } ${draggedSpecId === spec.id ? 'opacity-50' : ''}`}
                >
                  <td className={`sticky left-0 z-10 border-b border-r border-brand-outline p-0 group ${
                    isHighlighted ? 'bg-brand-surface ring-2 ring-inset ring-brand-primary' : 'bg-brand-surface'
                  }`}>
                    <div className="flex items-center gap-1.5 w-full px-2 py-1.5 h-full pl-6">
                      {spec.isLocked ? (
                        <div className="text-[var(--status-warning-fg)] shrink-0" title="행 위치 잠김 (우클릭하여 해제 가능)">
                          <Lock className="w-4 h-4" />
                        </div>
                      ) : (
                        <div className="cursor-grab text-brand-on-surface-variant opacity-0 group-hover:opacity-100 shrink-0">
                          <GripVertical className="w-4 h-4" />
                        </div>
                      )}
                      {spec.memo && (
                        <button
                          type="button"
                          onClick={() => setMemoModal({ isOpen: true, specId: spec.id, label: spec.label, memo: spec.memo || '' })}
                          className="shrink-0 text-[var(--status-warning-fg)] hover:opacity-80 p-0.5 rounded transition-transform hover:scale-110"
                          title={`메모: ${spec.memo}`}
                        >
                          <StickyNote className="w-3.5 h-3.5 fill-[var(--status-warning-soft-bg)]" />
                        </button>
                      )}
                      <div className="flex flex-col w-full min-w-0">
                        {(() => {
                          const cleanLabel = (spec.label || '').replace(/^[,#\s]+/, (m) => (m.includes('#') || m.includes(',')) ? '' : m);
                          return (
                            <AutoResizeTextarea 
                              value={cleanLabel} 
                              onChange={(e: any) => handleUpdateSpecLabel(spec.id, e.target.value)}
                              onContextMenu={(e: any) => handleContextMenu(e, spec)}
                              onPaste={(e: any) => handleCellPaste(e, spec.id, 'label')}
                              className={`bg-transparent border-none outline-none w-full text-brand-on-surface p-0 leading-tight ${
                                spec.isDimmed ? 'opacity-60 text-[var(--sys-fg-muted)] font-normal' : 'font-semibold'
                              } ${spec.isUnderline ? 'underline underline-offset-2' : ''} ${
                                spec.formula ? 'font-bold' : ''
                              }`}
                              style={{ color: adaptTextColorForTheme(spec.textColor, isLightMode) || undefined }}
                              placeholder={spec.formula ? "계산 항목" : "항목 명"}
                              title={spec.formula ? "우클릭: 수식 및 행 속성 메뉴" : "우클릭: 수식 및 행 속성 메뉴"}
                            />
                          );
                        })()}
                        {spec.isRatioMode && spec.ratioBaseProjectId && (
                          <div 
                            onClick={(e) => {
                              e.stopPropagation();
                              handleContextMenu(e, spec);
                            }}
                            className="type-caption font-semibold text-[var(--sys-accent)] select-none cursor-pointer hover:underline mt-0.5"
                            title={`제원비 분석 적용 중 (기준: ${projects.find(p => p.id === spec.ratioBaseProjectId)?.title || '기준'}) - 클릭하여 변경 또는 해제`}
                          >
                            (제원비)
                          </div>
                        )}
                      </div>
                      <div className="opacity-0 group-hover:opacity-100 shrink-0 ml-auto flex items-center gap-1 transition-opacity">
                        <button 
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleContextMenu(e, spec);
                          }} 
                          className={`p-0.5 rounded transition-colors ${
                            spec.isRatioMode 
                              ? 'text-[var(--sys-accent)] bg-[var(--status-info-soft-bg)]' 
                              : 'text-brand-on-surface-variant hover:text-[var(--sys-accent)]'
                          }`} 
                          title="수식 및 제원비 분석 메뉴"
                        >
                          <Percent className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" onClick={(e) => handleContextMenu(e, spec)} className="text-brand-on-surface-variant hover:text-brand-primary p-0.5" title="행 속성 & 수식 메뉴">
                          <Settings2 className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" onClick={() => handleAddSpecRowBelow(spec.id)} className="text-brand-primary hover:text-brand-primary/80" title="아래에 행 추가">
                          <Plus className="w-3 h-3" />
                        </button>
                        <button type="button" onClick={() => handleDeleteSpecRow(spec.id)} className="text-brand-error hover:text-brand-error/80" title="삭제">
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </td>
                  <td 
                    className={`sticky z-10 border-b border-r border-brand-outline p-0 ${
                      isFormulaRow 
                        ? 'bg-[var(--status-info-soft-bg)] border-[var(--status-info-border)]' 
                        : 'bg-brand-surface'
                    }`} 
                    style={{ left: 250 }}
                  >
                     <AutoResizeTextarea 
                        value={spec.description || ''} 
                        onChange={(e: any) => handleUpdateSpecUnit(spec.id, e.target.value)}
                        onPaste={(e: any) => handleCellPaste(e, spec.id, 'unit')}
                        className={`bg-transparent border-none outline-none w-full text-center px-2 py-1.5 text-brand-on-surface-variant ${spec.isDimmed ? 'opacity-60' : ''}`}
                        placeholder="단위"
                      />
                  </td>
                  {displayProjects.map(p => {
                    const isBaseline = isCompareMode && baselineProjectId === p.id;
                    const rawVal = computeValue(p, spec);
                    const formattedVal = formatCellValue(rawVal, spec);
                    const baselineProj = baselineProjectId ? displayProjects.find(bp => bp.id === baselineProjectId) : null;
                    const baselineVal = baselineProj ? computeValue(baselineProj, spec) : rawVal;
                    const isDiff = Boolean(isCompareMode && showDiffOnly && baselineProj && !isBaseline && rawVal !== baselineVal);
                    const isFormulaRow = !!spec.formula;
                    const ratioVal = computeRatioValue(p, spec, displayProjects);
                    const isRatioBase = spec.isRatioMode && spec.ratioBaseProjectId === p.id;
                    
                    return (
                      <td 
                        key={`${spec.id}-${p.id}`} 
                        onContextMenu={(e) => handleCellContextMenu(e, spec, p)}
                        className={`border-b border-r border-brand-outline p-0 relative transition-colors ${
                          isFormulaRow 
                            ? 'bg-[var(--status-info-soft-bg)] border-[var(--status-info-border)] text-[var(--sys-accent)] font-semibold' 
                            : isRatioBase
                              ? 'bg-[var(--status-info-soft-bg)] ring-1 ring-inset ring-[var(--status-info-border)]'
                              : isBaseline 
                                ? 'bg-brand-primary/5' 
                                : ''
                        }`}
                      >
                        {spec.isRatioMode && spec.ratioBaseProjectId ? (
                          <div 
                            className="flex flex-col justify-center items-end w-full h-full px-2 py-0.5 cursor-pointer select-none group/cell text-right" 
                            title={`[${p.title}] 원래 값: ${formattedVal || '-'} (기준: ${displayProjects.find(bp => bp.id === spec.ratioBaseProjectId)?.title || '기준'} 대비 ${isRatioBase ? '1.0' : ratioVal}배)\n우클릭: 이 셀을 기준으로 변경 / 분석 해제`}
                            onContextMenu={(e) => handleCellContextMenu(e, spec, p)}
                          >
                            <AutoResizeTextarea 
                              value={formattedVal} 
                              onChange={(e: any) => handleUpdateSpecData(p.id, spec.id, e.target.value)}
                              onPaste={(e: any) => handleCellPaste(e, spec.id, p.id)}
                              onContextMenu={(e: any) => handleCellContextMenu(e, spec, p)}
                              readOnly={isFormulaRow}
                              className={`bg-transparent border-none outline-none w-full text-right tabular-nums transition-colors p-0 m-0 leading-snug ${
                                spec.isDimmed ? 'opacity-60 text-[var(--sys-fg-muted)]' : ''
                              } ${isDiff ? 'text-[var(--status-danger-fg)] font-bold' : 'text-brand-on-surface'} ${
                                isFormulaRow ? 'cursor-not-allowed font-bold text-[var(--sys-accent)]' : ''
                              }`}
                              style={{
                                color: isFormulaRow ? undefined : (adaptTextColorForTheme(spec.textColor, isLightMode) || undefined),
                                textDecoration: spec.isUnderline ? 'underline' : undefined,
                              }}
                              placeholder={isFormulaRow ? "자동 계산됨" : "-"}
                            />
                            <div className="type-caption font-semibold tabular-nums leading-none -mt-0.5 tracking-tight text-right w-full flex items-center justify-end">
                              {isRatioBase ? (
                                <span className="text-[var(--sys-accent)] font-bold">
                                  (1.0)
                                </span>
                              ) : (
                                <span className={`font-bold ${
                                  parseFloat(ratioVal || '1') > 1.0
                                    ? 'text-[var(--status-success-fg)]'
                                    : parseFloat(ratioVal || '1') < 1.0
                                      ? 'text-[var(--status-danger-fg)]'
                                      : 'text-[var(--sys-accent)]'
                                }`}>
                                  ({ratioVal !== null ? ratioVal : '-'})
                                </span>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between w-full h-full px-1">
                            <AutoResizeTextarea 
                              value={formattedVal} 
                              onChange={(e: any) => handleUpdateSpecData(p.id, spec.id, e.target.value)}
                              onPaste={(e: any) => handleCellPaste(e, spec.id, p.id)}
                              onContextMenu={(e: any) => handleCellContextMenu(e, spec, p)}
                              readOnly={isFormulaRow}
                              className={`bg-transparent border-none outline-none flex-1 px-2 py-1.5 text-right tabular-nums transition-colors ${
                                spec.isDimmed ? 'opacity-60 text-[var(--sys-fg-muted)]' : ''
                              } ${isDiff ? 'text-[var(--status-danger-fg)] font-bold' : 'text-brand-on-surface'} ${
                                isFormulaRow ? 'cursor-not-allowed font-bold text-[var(--sys-accent)]' : ''
                              }`}
                              style={{
                                color: isFormulaRow ? undefined : (adaptTextColorForTheme(spec.textColor, isLightMode) || undefined),
                                textDecoration: spec.isUnderline ? 'underline' : undefined,
                              }}
                              placeholder={isFormulaRow ? "자동 계산됨" : "-"}
                            />
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}

            {displaySpecs.length === 0 && (
              <tr>
                <td colSpan={2 + displayProjects.length} className="p-8 text-center bg-brand-surface text-brand-on-surface-variant">
                  <div className="flex items-center justify-center gap-2">
                    <Filter className="w-8 h-8 text-brand-outline" />
                    <p className="text-sm font-medium">선택된 조건에 표시할 항목이 없습니다.</p>
                    {visibleSpecIds !== null && (
                      <button
                        type="button"
                        onClick={handleResetSpecFilter}
                        className="mt-2 px-3 py-1.5 bg-brand-primary text-accent-on rounded text-xs font-bold hover:bg-brand-primary/90 flex items-center gap-1.5 shadow-sm"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>항목 필터 초기화 (전체 표시)</span>
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
        </div>
      </div>

      {/* Expanded Image Modal */}
      {expandedImage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(15,23,42,0.80)] backdrop-blur-sm p-4" onClick={() => setExpandedImage(null)}>
          <div className="relative max-w-full max-h-full">
            <button 
              onClick={() => setExpandedImage(null)}
              className="absolute -top-12 right-0 p-2 text-[var(--fg-primary)] hover:text-brand-primary bg-[rgba(15,23,42,0.50)] rounded-full"
            >
              <X className="w-6 h-6" />
            </button>
            <img src={expandedImage} alt="확대 이미지" className="object-contain rounded shadow-2xl" style={{ maxWidth: '90vw', maxHeight: '90vh' }} />
          </div>
        </div>
      )}

      {/* Row Config & Formula & Item Filter Modal (Draggable) */}
      {rowConfigModal.isOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[rgba(15,23,42,0.50)] backdrop-blur-sm p-4" onClick={() => setRowConfigModal({ isOpen: false, specId: null, activeTab: 'filter' })}>
          <div 
            className="bg-brand-surface p-6 rounded-xl shadow-2xl border border-brand-outline flex flex-col max-h-[92vh] w-[1240px] max-w-[96vw] transition-transform duration-75" 
            style={{ transform: `translate(${modalPos.x}px, ${modalPos.y}px)` }}
            onClick={e => e.stopPropagation()}
          >
            {/* Modal Header (Draggable) */}
            <div 
              onMouseDown={(e) => {
                if ((e.target as HTMLElement).closest('button, input, select, a, textarea')) return;
                setIsDraggingModal(true);
                modalDragRef.current = {
                  startX: e.clientX,
                  startY: e.clientY,
                  initX: modalPos.x,
                  initY: modalPos.y,
                };
              }}
              className="flex items-center justify-between mb-4 border-b border-brand-outline pb-3 shrink-0 cursor-move select-none"
            >
              <div className="flex items-center gap-2">
                <GripHorizontal className="w-5 h-5 text-brand-primary" />
                <h3 className="text-lg font-bold text-brand-on-surface flex items-center gap-2">
                  <span>
                    {rowConfigModal.isImageRow 
                      ? '행 서식 및 설정 (형상 행)' 
                      : rowConfigModal.specId 
                        ? `행 서식 & 필터 (${specs.find(s => s.id === rowConfigModal.specId)?.label || '선택 행'})` 
                        : '항목 표시 필터 및 행 관리'}
                  </span>
                  {visibleSpecIds !== null && (
                    <span className="type-caption bg-brand-primary/10 text-brand-primary font-medium px-2 py-0.5 rounded tabular-nums">
                      필터 적용 중 ({visibleSpecIds.size}/{allNonGroupSpecs.length})
                    </span>
                  )}
                  <span className="type-caption text-brand-on-surface-variant font-normal bg-brand-surface-high px-2 py-0.5 rounded ml-2">
                    헤더를 마우스로 드래그하여 이동
                  </span>
                </h3>
              </div>
              <button 
                type="button"
                onClick={() => setRowConfigModal({ isOpen: false, specId: null, activeTab: 'filter' })} 
                className="text-brand-on-surface-variant hover:text-brand-on-surface p-1 rounded hover:bg-brand-surface-high transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Row Position Lock & Attributes Section Banner */}
            <div className="bg-brand-surface-high p-3.5 rounded-lg mb-4 border border-brand-outline flex flex-col gap-3 shrink-0">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-start gap-3">
                  <div className={`p-2 rounded-md ${isRowLocked ? 'bg-[var(--status-warning-soft-bg)] text-[var(--status-warning-fg)]' : 'bg-brand-surface text-brand-on-surface-variant'}`}>
                    {isRowLocked ? <Lock className="w-5 h-5" /> : <Unlock className="w-5 h-5" />}
                  </div>
                  <div>
                    <div className="font-bold text-brand-on-surface text-sm flex items-center gap-2">
                      <span>행 위치 및 텍스트 디자인 서식</span>
                      {isRowLocked && (
                        <span className="type-caption bg-[var(--status-warning-soft-bg)] text-[var(--status-warning-fg)] px-1.5 py-0.5 rounded font-medium">
                          위치 고정됨
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-brand-on-surface-variant mt-0.5">
                      {rowConfigModal.isImageRow 
                        ? '형상 행의 글자색, 밑줄 및 콤마 서식을 지정합니다.' 
                        : '글자색, 밑줄, 천 단위 콤마(,), 위치 잠금 및 제원비 분석을 설정합니다.'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {!rowConfigModal.isImageRow && (
                    <label className="flex items-center gap-1.5 cursor-pointer select-none bg-brand-surface px-2.5 py-1.5 rounded border border-brand-outline hover:border-brand-primary transition-colors text-xs font-semibold text-brand-on-surface">
                      <input 
                        type="checkbox" 
                        checked={isRowLocked} 
                        onChange={(e) => setIsRowLocked(e.target.checked)} 
                        className="w-3.5 h-3.5 accent-brand-primary rounded cursor-pointer"
                      />
                      <span>위치 잠금</span>
                    </label>
                  )}
                  <label className="flex items-center gap-1.5 cursor-pointer select-none bg-brand-surface px-2.5 py-1.5 rounded border border-brand-outline hover:border-brand-primary transition-colors text-xs font-semibold text-brand-on-surface">
                    <input 
                      type="checkbox" 
                      checked={isRowDimmed} 
                      onChange={(e) => setIsRowDimmed(e.target.checked)} 
                      className="w-3.5 h-3.5 accent-brand-primary rounded cursor-pointer"
                    />
                    <span>글자 어둡게</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer select-none bg-brand-surface px-2.5 py-1.5 rounded border border-brand-outline hover:border-brand-primary transition-colors text-xs font-semibold text-brand-on-surface">
                    <input 
                      type="checkbox" 
                      checked={isRowUnderline} 
                      onChange={(e) => setIsRowUnderline(e.target.checked)} 
                      className="w-3.5 h-3.5 accent-brand-primary rounded cursor-pointer"
                    />
                    <span className="underline underline-offset-2">밑줄(Underline)</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer select-none bg-brand-surface px-2.5 py-1.5 rounded border border-brand-outline hover:border-brand-primary transition-colors text-xs font-semibold text-brand-on-surface">
                    <input 
                      type="checkbox" 
                      checked={isRowUseComma} 
                      onChange={(e) => setIsRowUseComma(e.target.checked)} 
                      className="w-3.5 h-3.5 accent-brand-primary rounded cursor-pointer"
                    />
                    <span>콤마(,) 서식</span>
                  </label>
                </div>
              </div>

              {/* Text Color Palette Bar */}
              <div className="flex items-center gap-2 pt-2 border-t border-brand-outline/40 flex-wrap">
                <span className="text-xs font-bold text-brand-on-surface shrink-0">글자 색상:</span>
                {[
                  { label: '기본', color: '' },
                  { label: '하늘', color: '#38bdf8' },
                  { label: '파랑', color: '#3b82f6' },
                  { label: '인디고', color: '#6366f1' },
                  { label: '초록', color: '#22c55e' },
                  { label: '주황', color: '#f59e0b' },
                  { label: '빨강', color: '#ef4444' },
                  { label: '보라', color: '#a855f7' },
                ].map((c) => (
                  <button
                    key={c.label}
                    type="button"
                    onClick={() => setRowTextColor(c.color)}
                    className={`px-2 py-0.5 rounded text-xs font-medium border flex items-center gap-1 transition-all ${
                      rowTextColor === c.color || (!rowTextColor && !c.color)
                        ? 'ring-2 ring-brand-primary border-brand-primary font-bold'
                        : 'border-brand-outline bg-brand-surface hover:bg-brand-surface-highest'
                    }`}
                  >
                    <span 
                      className="w-3 h-3 rounded-full border border-[var(--border-default)] shrink-0" 
                      style={{ backgroundColor: c.color || '#94a3b8' }} 
                    />
                    <span>{c.label}</span>
                  </button>
                ))}
                <div className="flex items-center gap-1 ml-auto">
                  <span className="type-caption text-brand-on-surface-variant font-medium">직접 선택:</span>
                  <input
                    type="color"
                    value={rowTextColor || '#38bdf8'}
                    onChange={(e) => setRowTextColor(e.target.value)}
                    className="w-7 h-6 rounded cursor-pointer border border-brand-outline bg-transparent"
                  />
                  {rowTextColor && (
                    <span className="font-mono text-xs text-brand-primary font-bold">{rowTextColor}</span>
                  )}
                </div>
              </div>

              {/* Spec Ratio Analysis Section (Requirement 8) */}
              {!rowConfigModal.isImageRow && rowConfigModal.specId && (
                <div className="flex items-center justify-between gap-3 pt-2 border-t border-brand-outline/40 flex-wrap bg-brand-surface/40 p-2 rounded-md">
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1.5 cursor-pointer text-xs font-bold text-brand-primary select-none">
                      <input 
                        type="checkbox" 
                        checked={isRowRatioMode} 
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setIsRowRatioMode(checked);
                          if (checked && !rowRatioBaseProjId && projects.length > 0) {
                            setRowRatioBaseProjId(projects[0].id);
                          }
                        }} 
                        className="w-4 h-4 accent-brand-primary rounded cursor-pointer"
                      />
                      <span className="flex items-center gap-1">
                        <Sparkles className="w-3.5 h-3.5" />
                        제원비 분석 (기준 대비 증감 비율 계산)
                      </span>
                    </label>

                    {isRowRatioMode && (
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-brand-on-surface">기준 프로젝트:</span>
                        <select 
                          value={rowRatioBaseProjId} 
                          onChange={(e) => setRowRatioBaseProjId(e.target.value)}
                          className="bg-brand-surface border border-brand-outline rounded px-2.5 py-1 text-xs font-bold text-brand-primary outline-none focus:border-brand-primary"
                        >
                          {projects.map(p => (
                            <option key={p.id} value={p.id}>{p.title}</option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                  {isRowRatioMode && (
                    <span className="type-caption text-brand-on-surface-variant font-normal">
                      * 기준 프로젝트 대비 비율만 숫자로 표기됩니다 (예: 1.1, 0.9, 기준: 1.0)
                    </span>
                  )}
                </div>
              )}

              {/* Row Memo Input in Modal */}
              {!rowConfigModal.isImageRow && rowConfigModal.specId && (
                <div className="flex items-center gap-2 bg-brand-surface p-2 rounded border border-brand-outline/60">
                  <StickyNote className="w-4 h-4 text-[var(--status-warning-fg)] shrink-0" />
                  <span className="text-xs font-semibold text-brand-on-surface shrink-0">행 메모:</span>
                  <input
                    type="text"
                    value={rowMemoText}
                    onChange={(e) => setRowMemoText(e.target.value)}
                    placeholder="항목에 대한 상세 설명 또는 검토 메모를 입력하세요..."
                    className="flex-1 bg-transparent text-xs text-brand-on-surface outline-none placeholder:text-brand-on-surface-variant/40 font-normal"
                  />
                </div>
              )}
            </div>

            {/* Tabs (when row supports formulas) */}
            {!rowConfigModal.isImageRow && (
              <div className="flex items-center gap-2 border-b border-brand-outline mb-4 shrink-0">
                <button
                  type="button"
                  onClick={() => setRowConfigModal(prev => ({ ...prev, activeTab: 'filter' }))}
                  className={`pb-2 text-sm font-bold flex items-center gap-2 border-b-2 transition-colors px-2 ${
                    rowConfigModal.activeTab === 'filter'
                      ? 'border-brand-primary text-brand-primary'
                      : 'border-transparent text-brand-on-surface-variant hover:text-brand-on-surface'
                  }`}
                >
                  <ListFilter className="w-4 h-4" />
                  <span>항목 표시 필터</span>
                  <span className="type-caption bg-brand-surface-high px-1.5 py-0.5 rounded tabular-nums">
                    {tempVisibleSpecIds.size}/{allNonGroupSpecs.length}
                  </span>
                </button>

                {rowConfigModal.specId && !specs.find(s => s.id === rowConfigModal.specId)?.isGroup && (
                  <button
                    type="button"
                    onClick={() => setRowConfigModal(prev => ({ ...prev, activeTab: 'config' }))}
                    className={`pb-2 text-sm font-bold flex items-center gap-2 border-b-2 transition-colors px-2 ${
                      rowConfigModal.activeTab === 'config'
                        ? 'border-brand-primary text-brand-primary'
                        : 'border-transparent text-brand-on-surface-variant hover:text-brand-on-surface'
                    }`}
                  >
                    <Calculator className="w-4 h-4" />
                    <span>수식 설정</span>
                    {specs.find(s => s.id === rowConfigModal.specId)?.formula && (
                      <span className="type-caption bg-brand-primary text-accent-on px-1.5 py-0.5 rounded">
                        설정됨
                      </span>
                    )}
                  </button>
                )}
              </div>
            )}

            {/* Modal Content Body */}
            <div className="flex-1 overflow-y-auto pr-1 min-h-0">
              {/* Tab 1: Item Filter View */}
              {rowConfigModal.activeTab === 'filter' && (
                <div className="flex flex-col gap-3">
                  {/* Action and Search Toolbar */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 bg-brand-surface-high/40 p-2.5 rounded-lg border border-brand-outline/60">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-brand-on-surface-variant" />
                      <input
                        type="text"
                        value={specSearchQuery}
                        onChange={(e) => setSpecSearchQuery(e.target.value)}
                        placeholder="항목 명 또는 단위 검색..."
                        className="w-full pl-8 pr-7 py-1.5 text-xs bg-brand-surface border border-brand-outline rounded-md text-brand-on-surface placeholder:text-brand-on-surface-variant/60 outline-none focus:border-brand-primary"
                      />
                      {specSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setSpecSearchQuery('')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-brand-on-surface-variant hover:text-brand-on-surface"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {/* View Layout Toggle (4 Columns: Grouped vs Flat) */}
                      <div className="flex items-center bg-brand-surface rounded-md border border-brand-outline p-0.5 mr-1">
                        <button
                          type="button"
                          onClick={() => setFilterLayoutMode('grouped')}
                          className={`px-2 py-1 text-xs rounded flex items-center gap-1 transition-all ${
                            filterLayoutMode === 'grouped'
                              ? 'bg-brand-primary text-accent-on font-bold shadow-xs'
                              : 'text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high'
                          }`}
                          title="그룹별 분류 4열 보기"
                        >
                          <Layers className="w-3.5 h-3.5" />
                          <span>그룹별 (4열)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setFilterLayoutMode('flat')}
                          className={`px-2 py-1 text-xs rounded flex items-center gap-1 transition-all ${
                            filterLayoutMode === 'flat'
                              ? 'bg-brand-primary text-accent-on font-bold shadow-xs'
                              : 'text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high'
                          }`}
                          title="전체 항목 통합 4열 보기"
                        >
                          <LayoutGrid className="w-3.5 h-3.5" />
                          <span>전체 (4열)</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={handleSelectAllSpecs}
                        className="px-2.5 py-1 text-xs bg-brand-surface hover:bg-brand-surface-highest text-brand-on-surface rounded border border-brand-outline transition-colors font-medium"
                      >
                        전체 선택
                      </button>
                      <button
                        type="button"
                        onClick={handleDeselectAllSpecs}
                        className="px-2.5 py-1 text-xs bg-brand-surface hover:bg-brand-surface-highest text-brand-on-surface rounded border border-brand-outline transition-colors font-medium"
                      >
                        전체 해제
                      </button>
                      <button
                        type="button"
                        onClick={handleResetSpecFilter}
                        className="px-2.5 py-1 text-xs bg-brand-error/10 hover:bg-brand-error/20 text-brand-error rounded transition-colors flex items-center gap-1 font-medium"
                        title="모든 항목 선택 상태로 초기화"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>선택 초기화</span>
                      </button>
                      {rowConfigModal.specId && (
                        <>
                          <button
                            type="button"
                            onClick={handleSelectOnlyCurrentGroup}
                            className="px-2.5 py-1 text-xs bg-brand-primary/10 hover:bg-brand-primary/20 text-brand-primary font-medium rounded border border-brand-primary/30 transition-colors"
                          >
                            현재 그룹만
                          </button>
                          <button
                            type="button"
                            onClick={handleSelectOnlyCurrentSpec}
                            className="px-2.5 py-1 text-xs bg-brand-primary/10 hover:bg-brand-primary/20 text-brand-primary font-medium rounded border border-brand-primary/30 transition-colors"
                          >
                            이 항목만
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Summary Status */}
                  <div className="flex items-center justify-between text-xs px-1 text-brand-on-surface-variant">
                    <span>
                      총 <strong className="text-brand-on-surface tabular-nums">{allNonGroupSpecs.length}</strong>개 항목 중 <strong className="text-brand-primary tabular-nums">{tempVisibleSpecIds.size}</strong>개 표시 선택됨 (화면 4열 정렬)
                    </span>
                    {tempVisibleSpecIds.size < allNonGroupSpecs.length && (
                      <span className="text-[var(--status-warning-fg)] font-medium tabular-nums">
                        ({allNonGroupSpecs.length - tempVisibleSpecIds.size}개 숨김 처리됨)
                      </span>
                    )}
                  </div>

                  {/* 4-Column Checklist Container */}
                  <div className="border border-brand-outline rounded-lg p-3 max-h-[56vh] overflow-y-auto bg-brand-surface-high/20 space-y-3">
                    {filterLayoutMode === 'grouped' ? (
                      /* Mode A: Grouped 4-Column Grid */
                      specGroups.map((g, gIdx) => {
                        const filteredChildren = g.children.filter(c => {
                          if (!specSearchQuery.trim()) return true;
                          const q = specSearchQuery.toLowerCase();
                          return (
                            c.label.toLowerCase().includes(q) ||
                            (c.description && c.description.toLowerCase().includes(q)) ||
                            (g.group && g.group.label.toLowerCase().includes(q))
                          );
                        });

                        if (filteredChildren.length === 0 && specSearchQuery.trim()) {
                          return null;
                        }

                        const groupSelectedCount = g.children.filter(c => tempVisibleSpecIds.has(c.id)).length;
                        const isAllGroupSelected = groupSelectedCount === g.children.length && g.children.length > 0;
                        const isPartialGroupSelected = groupSelectedCount > 0 && !isAllGroupSelected;

                        return (
                          <div key={g.group?.id || `nogrp-${gIdx}`} className="bg-brand-surface rounded-lg border border-brand-outline/70 overflow-hidden shadow-2xs">
                            {/* Group Header Checkbox */}
                            <div 
                              className="flex items-center justify-between px-3.5 py-2 bg-brand-surface-high/80 hover:bg-brand-surface-high border-b border-brand-outline/60 transition-colors select-none"
                            >
                              <div 
                                onClick={() => handleToggleGroup(g)}
                                className="flex items-center gap-2 cursor-pointer flex-1"
                              >
                                <div className="shrink-0 text-brand-primary">
                                  {isAllGroupSelected ? (
                                    <CheckSquare className="w-4 h-4" />
                                  ) : isPartialGroupSelected ? (
                                    <MinusSquare className="w-4 h-4" />
                                  ) : (
                                    <Square className="w-4 h-4 text-brand-on-surface-variant" />
                                  )}
                                </div>
                                <span className="font-bold text-xs text-brand-on-surface flex items-center gap-1.5">
                                  <Layers className="w-3.5 h-3.5 text-brand-primary" />
                                  <span>{g.group ? g.group.label : '기본 항목'}</span>
                                </span>
                                <span className="type-caption tabular-nums text-brand-on-surface-variant bg-brand-surface px-1.5 py-0.5 rounded border border-brand-outline/60 font-medium">
                                  {groupSelectedCount} / {g.children.length}
                                </span>
                              </div>

                              <button
                                type="button"
                                onClick={() => setTempVisibleSpecIds(new Set(g.children.map(c => c.id)))}
                                className="type-caption text-brand-primary font-medium hover:underline px-2 py-0.5 rounded hover:bg-brand-primary/10 transition-colors"
                                title="이 그룹의 하위 항목만 화면에 표시"
                              >
                                이 그룹만
                              </button>
                            </div>

                            {/* Group Children in 4 columns */}
                            <div className="p-2.5 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
                              {filteredChildren.map(c => {
                                const isChecked = tempVisibleSpecIds.has(c.id);
                                const isTargetCurrent = c.id === rowConfigModal.specId;
                                return (
                                  <div 
                                    key={c.id} 
                                    className={`flex items-center justify-between px-2.5 py-1.5 rounded-md transition-all group/item border ${
                                      isTargetCurrent 
                                        ? 'bg-brand-primary/10 font-bold border-brand-primary/60 shadow-xs' 
                                        : isChecked
                                          ? 'bg-brand-surface border-brand-outline/60 hover:border-brand-primary/40 hover:bg-brand-surface-high/50'
                                          : 'bg-brand-surface-high/30 border-dashed border-brand-outline/40 opacity-70 hover:opacity-100 hover:bg-brand-surface-high/40'
                                    }`}
                                  >
                                    <label className="flex items-center gap-2 cursor-pointer flex-1 select-none text-xs min-w-0">
                                      <input
                                        type="checkbox"
                                        checked={isChecked}
                                        onChange={() => handleToggleSingleSpec(c.id)}
                                        className="w-3.5 h-3.5 accent-brand-primary rounded cursor-pointer shrink-0"
                                      />
                                      <span 
                                        className={`truncate font-medium ${isChecked ? 'text-brand-on-surface' : 'text-brand-on-surface-variant line-through'}`}
                                        title={`${c.label}${c.description ? ` [${c.description}]` : ''}`}
                                      >
                                        {c.label}
                                      </span>
                                      {c.description && (
                                        <span className="type-caption text-brand-on-surface-variant shrink-0 bg-brand-surface-high px-1 py-0.5 rounded border border-brand-outline/40">
                                          {c.description}
                                        </span>
                                      )}
                                      {c.isLocked && (
                                        <span className="flex items-center gap-0.5 type-caption text-[var(--status-warning-fg)] font-medium shrink-0" title="위치잠금">
                                          <Lock className="w-2.5 h-2.5" />
                                        </span>
                                      )}
                                      {c.formula && (
                                        <span className="type-caption bg-brand-primary/10 text-brand-primary px-1 py-0.5 rounded font-bold shrink-0" title="수식">
                                          fx
                                        </span>
                                      )}
                                    </label>

                                    <button
                                      type="button"
                                      onClick={() => setTempVisibleSpecIds(new Set([c.id]))}
                                      className="opacity-0 group-hover/item:opacity-100 type-caption text-brand-primary hover:underline px-1 py-0.5 transition-opacity shrink-0 ml-1 rounded hover:bg-brand-primary/10"
                                      title="이 항목만 단독으로 화면에 표시"
                                    >
                                      단독
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      /* Mode B: Unified Flat 4-Column Grid */
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
                        {allNonGroupSpecs
                          .filter(c => {
                            if (!specSearchQuery.trim()) return true;
                            const q = specSearchQuery.toLowerCase();
                            const parentGroup = specGroups.find(g => g.children.some(ch => ch.id === c.id))?.group;
                            return (
                              c.label.toLowerCase().includes(q) ||
                              (c.description && c.description.toLowerCase().includes(q)) ||
                              (parentGroup && parentGroup.label.toLowerCase().includes(q))
                            );
                          })
                          .map(c => {
                            const isChecked = tempVisibleSpecIds.has(c.id);
                            const isTargetCurrent = c.id === rowConfigModal.specId;
                            const parentGroup = specGroups.find(g => g.children.some(ch => ch.id === c.id))?.group;

                            return (
                              <div 
                                key={c.id} 
                                className={`flex items-center justify-between px-2.5 py-1.5 rounded-md transition-all group/item border ${
                                  isTargetCurrent 
                                    ? 'bg-brand-primary/10 font-bold border-brand-primary/60 shadow-xs' 
                                    : isChecked
                                      ? 'bg-brand-surface border-brand-outline/60 hover:border-brand-primary/40 hover:bg-brand-surface-high/50'
                                      : 'bg-brand-surface-high/30 border-dashed border-brand-outline/40 opacity-70 hover:opacity-100 hover:bg-brand-surface-high/40'
                                }`}
                              >
                                <label className="flex items-center gap-2 cursor-pointer flex-1 select-none text-xs min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() => handleToggleSingleSpec(c.id)}
                                    className="w-3.5 h-3.5 accent-brand-primary rounded cursor-pointer shrink-0"
                                  />
                                  <div className="flex flex-col min-w-0 flex-1">
                                    <div className="flex items-center gap-1 min-w-0">
                                      <span 
                                        className={`truncate font-medium ${isChecked ? 'text-brand-on-surface' : 'text-brand-on-surface-variant line-through'}`}
                                        title={`${c.label}${c.description ? ` [${c.description}]` : ''}`}
                                      >
                                        {c.label}
                                      </span>
                                      {c.description && (
                                        <span className="type-caption text-brand-on-surface-variant shrink-0 bg-brand-surface-high px-1 py-0.5 rounded border border-brand-outline/40">
                                          {c.description}
                                        </span>
                                      )}
                                    </div>
                                    {parentGroup && (
                                      <span className="type-caption text-brand-on-surface-variant/80 truncate">
                                        {parentGroup.label}
                                      </span>
                                    )}
                                  </div>
                                  {c.isLocked && (
                                    <span className="flex items-center gap-0.5 type-caption text-[var(--status-warning-fg)] font-medium shrink-0" title="위치잠금">
                                      <Lock className="w-2.5 h-2.5" />
                                    </span>
                                  )}
                                  {c.formula && (
                                    <span className="type-caption bg-brand-primary/10 text-brand-primary px-1 py-0.5 rounded font-bold shrink-0" title="수식">
                                      fx
                                    </span>
                                  )}
                                </label>

                                <button
                                  type="button"
                                  onClick={() => setTempVisibleSpecIds(new Set([c.id]))}
                                  className="opacity-0 group-hover/item:opacity-100 type-caption text-brand-primary hover:underline px-1 py-0.5 transition-opacity shrink-0 ml-1 rounded hover:bg-brand-primary/10"
                                  title="이 항목만 단독으로 화면에 표시"
                                >
                                  단독
                                </button>
                              </div>
                            );
                          })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Tab 2: Formula Setting */}
              {rowConfigModal.activeTab === 'config' && (
                <div>
                  <h4 className="text-sm font-bold mb-1 flex items-center gap-2 text-brand-on-surface">
                    <Calculator className="w-4 h-4 text-brand-primary" /> 수식 설정 (자동 계산 행)
                  </h4>
                  <p className="text-xs text-brand-on-surface-variant mb-4">
                    최대 4개의 항목과 연산자(+, -, *, /)를 조합하여 자동 계산을 적용합니다.<br/>
                    비워두면 일반 데이터 입력 행으로 동작합니다.
                  </p>
                  
                  {/* Unified Single-Row Compact Formula Builder */}
                  <div className="bg-brand-surface-high p-3.5 rounded-lg border border-brand-outline mb-4">
                    <div className="text-xs font-semibold text-brand-on-surface mb-2 flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-brand-primary" />
                        4개 항목 연속 수식 조합:
                      </span>
                      <span className="type-caption text-brand-primary font-mono bg-brand-surface px-2.5 py-0.5 rounded border border-brand-outline font-bold shadow-2xs">
                        {(() => {
                          const parts: string[] = [];
                          for (let i = 0; i < 7; i++) {
                            if (!formulaTokens[i]) continue;
                            if (i % 2 === 0) {
                              const s = specs.find(sp => sp.id === formulaTokens[i]);
                              parts.push(s ? s.label : `[항목 ${formulaTokens[i]}]`);
                            } else {
                              parts.push(` ${formulaTokens[i]} `);
                            }
                          }
                          return parts.length > 0 ? parts.join('') : '(선택된 수식 없음)';
                        })()}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 flex-nowrap overflow-x-auto py-1">
                      {/* Op 1 */}
                      <select 
                        value={formulaTokens[0]} 
                        onChange={(e) => handleTokenChange(0, e.target.value)} 
                        className="min-w-[130px] flex-1 bg-brand-surface border border-brand-outline rounded-md p-2 text-xs font-medium outline-none text-brand-on-surface focus:border-brand-primary shadow-2xs cursor-pointer"
                      >
                        <option value="">(항목 A 선택)</option>
                        {specs.filter(s => !s.isGroup && s.id !== rowConfigModal.specId).map(s => (
                          <option key={s.id} value={s.id}>{s.label}</option>
                        ))}
                      </select>

                      {/* Opr 1 */}
                      <select 
                        value={formulaTokens[1]} 
                        onChange={(e) => handleTokenChange(1, e.target.value)} 
                        className="w-14 bg-brand-surface border border-brand-outline rounded-md p-2 text-xs outline-none text-center font-bold text-brand-primary focus:border-brand-primary shadow-2xs cursor-pointer"
                      >
                        <option value="">연산</option>
                        <option value="+">+</option>
                        <option value="-">-</option>
                        <option value="*">×</option>
                        <option value="/">÷</option>
                      </select>

                      {/* Op 2 */}
                      <select 
                        value={formulaTokens[2]} 
                        onChange={(e) => handleTokenChange(2, e.target.value)} 
                        className="min-w-[130px] flex-1 bg-brand-surface border border-brand-outline rounded-md p-2 text-xs font-medium outline-none text-brand-on-surface focus:border-brand-primary shadow-2xs cursor-pointer"
                      >
                        <option value="">(항목 B 선택)</option>
                        {specs.filter(s => !s.isGroup && s.id !== rowConfigModal.specId).map(s => (
                          <option key={s.id} value={s.id}>{s.label}</option>
                        ))}
                      </select>

                      {/* Opr 2 */}
                      <select 
                        value={formulaTokens[3]} 
                        onChange={(e) => handleTokenChange(3, e.target.value)} 
                        className="w-14 bg-brand-surface border border-brand-outline rounded-md p-2 text-xs outline-none text-center font-bold text-brand-primary focus:border-brand-primary shadow-2xs cursor-pointer"
                      >
                        <option value="">연산</option>
                        <option value="+">+</option>
                        <option value="-">-</option>
                        <option value="*">×</option>
                        <option value="/">÷</option>
                      </select>

                      {/* Op 3 */}
                      <select 
                        value={formulaTokens[4]} 
                        onChange={(e) => handleTokenChange(4, e.target.value)} 
                        className="min-w-[130px] flex-1 bg-brand-surface border border-brand-outline rounded-md p-2 text-xs font-medium outline-none text-brand-on-surface focus:border-brand-primary shadow-2xs cursor-pointer"
                      >
                        <option value="">(항목 C 선택)</option>
                        {specs.filter(s => !s.isGroup && s.id !== rowConfigModal.specId).map(s => (
                          <option key={s.id} value={s.id}>{s.label}</option>
                        ))}
                      </select>
                      
                      {/* Opr 3 */}
                      <select 
                        value={formulaTokens[5]} 
                        onChange={(e) => handleTokenChange(5, e.target.value)} 
                        className="w-14 bg-brand-surface border border-brand-outline rounded-md p-2 text-xs outline-none text-center font-bold text-brand-primary focus:border-brand-primary shadow-2xs cursor-pointer"
                      >
                        <option value="">연산</option>
                        <option value="+">+</option>
                        <option value="-">-</option>
                        <option value="*">×</option>
                        <option value="/">÷</option>
                      </select>

                      {/* Op 4 */}
                      <select 
                        value={formulaTokens[6]} 
                        onChange={(e) => handleTokenChange(6, e.target.value)} 
                        className="min-w-[130px] flex-1 bg-brand-surface border border-brand-outline rounded-md p-2 text-xs font-medium outline-none text-brand-on-surface focus:border-brand-primary shadow-2xs cursor-pointer"
                      >
                        <option value="">(항목 D 선택)</option>
                        {specs.filter(s => !s.isGroup && s.id !== rowConfigModal.specId).map(s => (
                          <option key={s.id} value={s.id}>{s.label}</option>
                        ))}
                      </select>
                    </div>

                    {/* Decimal Places Setting (Requirement 5) */}
                    <div className="flex items-center gap-3 pt-3 border-t border-brand-outline/60 mt-3 flex-wrap">
                      <span className="text-xs font-semibold text-brand-on-surface">소수점 자릿수 설정:</span>
                      <div className="flex items-center gap-1.5">
                        {[
                          { dp: 0, label: '0자리 (정수)' },
                          { dp: 1, label: '1자리 (0.1)' },
                          { dp: 2, label: '2자리 (0.01)' },
                          { dp: 3, label: '3자리 (0.001)' },
                          { dp: 4, label: '4자리 (0.0001)' },
                        ].map(({ dp, label }) => (
                          <button
                            key={dp}
                            type="button"
                            onClick={() => setRowDecimalPlaces(dp)}
                            className={`px-2.5 py-1 text-xs rounded border transition-colors ${
                              rowDecimalPlaces === dp
                                ? 'bg-brand-primary text-accent-on border-brand-primary font-bold shadow-xs'
                                : 'bg-brand-surface border-brand-outline hover:bg-brand-surface-high text-brand-on-surface'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <span className="type-caption text-brand-on-surface-variant">
                        (수식 계산 결과의 표시 소수점 단위를 설정합니다)
                      </span>
                    </div>

                    {/* Live Preview of Calculation */}
                    <div className="bg-brand-surface p-2.5 rounded-lg border border-brand-outline/60 mt-3 flex flex-col gap-1.5">
                      <div className="type-caption font-semibold text-brand-on-surface flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-brand-primary font-bold">
                          <Sparkles className="w-3.5 h-3.5" />
                          계산 결과 실시간 미리보기:
                        </span>
                        <span className="type-caption text-brand-on-surface-variant font-mono tabular-nums">
                          (소수점 {rowDecimalPlaces}자리 적용 기준)
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {displayProjects.slice(0, 3).map(p => {
                          const previewVal = (() => {
                            try {
                              let expr = '';
                              for (let i = 0; i < formulaTokens.length; i++) {
                                const t = formulaTokens[i];
                                if (!t) break;
                                if (i % 2 === 0) {
                                  let v = NaN;
                                  if (p.customColumns?.[t] !== undefined) {
                                    const cleanStr = String(p.customColumns[t]).replace(/,/g, '').trim();
                                    const match = cleanStr.match(/-?\d+(?:\.\d+)?/);
                                    v = match ? parseFloat(match[0]) : NaN;
                                  } else {
                                    const match = String(t).match(/-?\d+(?:\.\d+)?/);
                                    v = match ? parseFloat(match[0]) : NaN;
                                  }
                                  if (isNaN(v)) v = 0;
                                  expr += v;
                                } else {
                                  if (!formulaTokens[i + 1]) break;
                                  if (['+', '-', '*', '/'].includes(t)) expr += t;
                                  else break;
                                }
                              }
                              if (!expr) return '';
                              const res = new Function('return ' + expr)();
                              if (!isFinite(res) || isNaN(res)) return '오류(ERROR)';
                              return Number(res).toFixed(rowDecimalPlaces);
                            } catch {
                              return '오류';
                            }
                          })();
                          return (
                            <div key={p.id} className="bg-brand-surface-high/60 px-2.5 py-1.5 rounded border border-brand-outline/50 flex items-center justify-between text-xs">
                              <span className="text-brand-on-surface-variant truncate max-w-[90px]">{p.title}:</span>
                              <span className="font-mono tabular-nums font-bold text-brand-primary">{previewVal || '-'}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Dedicated In-tab Action Buttons */}
                    <div className="flex items-center justify-between gap-2 mt-4 pt-3 border-t border-brand-outline/60">
                      <button
                        type="button"
                        onClick={handleResetFormula}
                        className="px-3 py-1.5 text-xs border border-brand-error text-brand-error rounded hover:bg-brand-error/10 transition-colors flex items-center gap-1 font-medium"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>수식 초기화 (일반 행으로 복원)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplyFormula()}
                        className="px-4 py-1.5 bg-brand-surface border border-brand-primary text-brand-primary rounded hover:bg-brand-primary/10 font-bold text-xs transition-colors flex items-center gap-1.5"
                      >
                        <Check className="w-4 h-4" />
                        <span>수식 미리 적용</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between gap-3 mt-4 border-t border-[var(--border-default)] pt-4 shrink-0">
              <div className="flex items-center gap-2">
                {rowConfigModal.activeTab === 'config' && rowConfigModal.specId && !specs.find(s => s.id === rowConfigModal.specId)?.isGroup && (
                  <button 
                    type="button"
                    onClick={handleResetFormula} 
                    className="px-3 py-1.5 border border-[var(--status-danger-border)] text-[var(--status-danger-fg)] rounded hover:bg-[var(--status-danger-soft-bg)] type-control transition-colors flex items-center gap-1 font-medium"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>수식 초기화</span>
                  </button>
                )}
                {rowConfigModal.specId && (!tempVisibleSpecIds.has(rowConfigModal.specId) || (visibleSpecIds !== null && !visibleSpecIds.has(rowConfigModal.specId))) && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = rowConfigModal.specId!;
                      setTempVisibleSpecIds(prev => {
                        const next = new Set(prev);
                        next.add(targetId);
                        return next;
                      });
                      if (visibleSpecIds !== null) {
                        const nextVis = new Set(visibleSpecIds);
                        nextVis.add(targetId);
                        const nextHidden = (latestDataRef.current.shipInfoConfig?.hiddenRowIds || []).filter(id => id !== targetId);
                        if (nextVis.size >= allNonGroupSpecs.length || nextHidden.length === 0) {
                          handleResetSpecFilter();
                        } else {
                          const visArr = Array.from(nextVis);
                          setVisibleSpecIds(nextVis);
                          try {
                            localStorage.setItem(`ship_info_visible_rows_${tabId}`, JSON.stringify(visArr));
                            localStorage.setItem(`ship_info_hidden_rows_${tabId}`, JSON.stringify(nextHidden));
                          } catch {}
                          updateConfig({ visibleRowIds: visArr, hiddenRowIds: nextHidden });
                        }
                      }
                    }}
                    className="px-3 py-1.5 bg-[var(--surface-subtle)] hover:bg-[var(--sys-surface-raised)] text-[var(--fg-primary)] type-control rounded border border-[var(--border-default)] flex items-center gap-1.5 transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>행 숨김 해제</span>
                  </button>
                )}
                {visibleSpecIds !== null && (
                  <button
                    type="button"
                    onClick={handleResetSpecFilter}
                    className="px-3 py-1.5 bg-[var(--surface-subtle)] hover:bg-[var(--sys-surface-raised)] text-[var(--fg-primary)] type-control rounded border border-[var(--border-default)] flex items-center gap-1.5 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>필터 해제 (전체 항목 표시)</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button 
                  type="button"
                  onClick={() => setRowConfigModal({ isOpen: false, specId: null, activeTab: 'filter' })} 
                  className="px-4 py-2 border border-[var(--border-default)] text-[var(--fg-secondary)] rounded hover:bg-[var(--surface-subtle)] type-control font-medium transition-colors"
                >
                  취소
                </button>
                <button 
                  type="button"
                  onClick={rowConfigModal.activeTab === 'config' ? () => handleApplyFormula() : saveRowConfig} 
                  className="px-4 py-2 bg-[var(--accent)] text-[var(--accent-on)] rounded hover:bg-[var(--accent-hover)] font-bold type-control shadow-sm transition-colors flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{rowConfigModal.activeTab === 'config' ? '수식 적용 및 저장' : '설정 및 선택 항목 적용'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Quick Row Context Menu (2-Column Optimized Layout) */}
      {rowContextMenu && (
        <div 
          className="fixed z-[100] bg-brand-surface border border-brand-outline rounded-xl shadow-2xl p-3.5 min-w-[520px] max-w-[580px] animate-in fade-in zoom-in-95 duration-100"
          style={{ 
            left: Math.max(12, Math.min(rowContextMenu.x, window.innerWidth - 590)), 
            top: Math.max(12, Math.min(rowContextMenu.y, window.innerHeight - 520)) 
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-1 pb-2.5 mb-2.5 border-b border-brand-outline/60 flex items-center justify-between">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-bold text-sm text-brand-primary truncate max-w-[280px]">
                {(rowContextMenu.spec.label || '').replace(/^[,#\s]+/, (m) => (m.includes('#') || m.includes(',')) ? '' : m) || '선택 항목'}
              </span>
              <span className="type-caption bg-brand-surface-high px-2 py-0.5 rounded text-brand-on-surface-variant font-medium shrink-0">
                행 속성 및 수식 / 제원비
              </span>
            </div>
            <button 
              type="button"
              onClick={() => setRowContextMenu(null)}
              className="text-brand-on-surface-variant hover:text-brand-on-surface p-1 rounded hover:bg-brand-surface-high transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 2-Column Grid Body */}
          <div className="grid grid-cols-2 gap-3.5">
            {/* Left Column: 행 설정 & 수식 */}
            <div className="flex flex-col gap-1 pr-2 border-r border-brand-outline/60">
              <div className="type-caption font-bold text-brand-on-surface-variant px-1 pb-1 flex items-center gap-1.5">
                <Settings2 className="w-3.5 h-3.5 text-brand-primary" />
                <span>행 설정 및 수식</span>
              </div>

              {!rowContextMenu.spec.isGroup && (
                <button
                  type="button"
                  onClick={() => {
                    const specId = rowContextMenu.spec.id;
                    setRowContextMenu(null);
                    handleOpenRowConfig(specId, false, 'config');
                  }}
                  className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-brand-on-surface hover:bg-brand-primary/10 hover:text-brand-primary rounded-md transition-colors text-left font-medium border border-brand-outline/40 hover:border-brand-primary/50"
                >
                  <Calculator className="w-3.5 h-3.5 text-brand-primary" />
                  <span>수식 설정</span>
                  {rowContextMenu.spec.formula ? (
                    <span className="ml-auto type-caption bg-brand-primary text-accent-on px-1.5 py-0.5 rounded font-bold">fx 설정됨</span>
                  ) : (
                    <span className="ml-auto type-caption text-brand-on-surface-variant">미설정</span>
                  )}
                </button>
              )}

              {/* Quick Decimal Precision Selector (if row has formula or normal numeric) */}
              {!rowContextMenu.spec.isGroup && (
                <div className="bg-brand-surface-high/40 p-1.5 rounded-md border border-brand-outline/40 my-0.5 flex items-center justify-between gap-1 type-caption">
                  <span className="text-brand-on-surface-variant font-medium shrink-0">소수점 자릿수:</span>
                  <div className="flex items-center gap-0.5">
                    {[0, 1, 2, 3].map(dp => {
                      const currentDp = rowContextMenu.spec.decimalPlaces !== undefined ? rowContextMenu.spec.decimalPlaces : 2;
                      const isActive = currentDp === dp;
                      return (
                        <button
                          key={dp}
                          type="button"
                          onClick={() => {
                            handleChangeSpecDecimalPlaces(rowContextMenu.spec.id, dp);
                            setRowContextMenu(prev => prev ? {
                              ...prev,
                              spec: { ...prev.spec, decimalPlaces: dp }
                            } : null);
                          }}
                          className={`w-5 h-5 rounded type-caption tabular-nums font-bold transition-colors ${
                            isActive
                              ? 'bg-brand-primary text-accent-on shadow-2xs'
                              : 'bg-brand-surface hover:bg-brand-surface-high text-brand-on-surface border border-brand-outline/40'
                          }`}
                          title={`소수점 ${dp}자리로 설정`}
                        >
                          {dp}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  const specId = rowContextMenu.spec.id;
                  setRowContextMenu(null);
                  handleToggleSpecLocked(specId);
                }}
                className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-brand-on-surface hover:bg-brand-surface-high rounded-md transition-colors text-left"
              >
                {rowContextMenu.spec.isLocked ? <Lock className="w-3.5 h-3.5 text-[var(--status-warning-fg)]" /> : <Unlock className="w-3.5 h-3.5 text-brand-on-surface-variant" />}
                <span>{rowContextMenu.spec.isLocked ? '행 위치 잠금 해제' : '행 위치 잠금'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const specId = rowContextMenu.spec.id;
                  setRowContextMenu(null);
                  handleToggleSpecDimmed(specId);
                }}
                className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-brand-on-surface hover:bg-brand-surface-high rounded-md transition-colors text-left"
              >
                <EyeOff className="w-3.5 h-3.5 text-brand-on-surface-variant" />
                <span>{rowContextMenu.spec.isDimmed ? '글자 선명하게' : '글자 어둡게 (Dim)'}</span>
                {rowContextMenu.spec.isDimmed && <Check className="w-3 h-3 ml-auto text-brand-primary" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  const specId = rowContextMenu.spec.id;
                  setRowContextMenu(null);
                  handleToggleSpecUnderline(specId);
                }}
                className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-brand-on-surface hover:bg-brand-surface-high rounded-md transition-colors text-left"
              >
                <AlignLeft className="w-3.5 h-3.5 text-brand-on-surface-variant" />
                <span className="underline underline-offset-2">밑줄(Underline) {rowContextMenu.spec.isUnderline ? '해제' : '적용'}</span>
                {rowContextMenu.spec.isUnderline && <Check className="w-3 h-3 ml-auto text-brand-primary" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  const specId = rowContextMenu.spec.id;
                  setRowContextMenu(null);
                  handleToggleSpecUseComma(specId);
                }}
                className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-brand-on-surface hover:bg-brand-surface-high rounded-md transition-colors text-left"
              >
                <Hash className="w-3.5 h-3.5 text-brand-on-surface-variant" />
                <span>천 단위 콤마(,) {rowContextMenu.spec.useComma ? '해제' : '적용'}</span>
                {rowContextMenu.spec.useComma && <Check className="w-3 h-3 ml-auto text-brand-primary" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  const spec = rowContextMenu.spec;
                  setRowContextMenu(null);
                  setMemoModal({
                    isOpen: true,
                    specId: spec.id,
                    label: spec.label,
                    memo: spec.memo || '',
                  });
                }}
                className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-brand-on-surface hover:bg-brand-surface-high rounded-md transition-colors text-left"
              >
                <StickyNote className="w-3.5 h-3.5 text-[var(--status-warning-fg)]" />
                <span>{rowContextMenu.spec.memo ? '메모 수정' : '메모 삽입'}</span>
                {rowContextMenu.spec.memo && <span className="ml-auto type-caption text-[var(--status-warning-fg)] font-bold">있음</span>}
              </button>

              <div className="h-px bg-brand-outline/40 my-0.5" />

              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const specId = rowContextMenu.spec.id;
                    setRowContextMenu(null);
                    handleAddSpecRowAbove(specId);
                  }}
                  className="flex items-center gap-1.5 px-2 py-1.5 text-xs text-brand-on-surface hover:bg-brand-surface-high rounded transition-colors text-left font-medium"
                >
                  <ArrowUp className="w-3.5 h-3.5 text-brand-primary" />
                  <span>위에 행추가</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const specId = rowContextMenu.spec.id;
                    setRowContextMenu(null);
                    handleAddSpecRowBelow(specId);
                  }}
                  className="flex items-center gap-1.5 px-2 py-1.5 text-xs text-brand-on-surface hover:bg-brand-surface-high rounded transition-colors text-left font-medium"
                >
                  <ArrowDown className="w-3.5 h-3.5 text-brand-primary" />
                  <span>아래에 행추가</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const specId = rowContextMenu.spec.id;
                    setRowContextMenu(null);
                    handleDuplicateSpecRow(specId);
                  }}
                  className="flex items-center gap-1.5 px-2 py-1.5 text-xs text-brand-on-surface hover:bg-brand-surface-high rounded transition-colors text-left"
                >
                  <Copy className="w-3.5 h-3.5 text-brand-on-surface-variant" />
                  <span>행 복제</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const specId = rowContextMenu.spec.id;
                    setRowContextMenu(null);
                    handleDeleteSpecRow(specId);
                  }}
                  className="flex items-center gap-1.5 px-2 py-1.5 text-xs text-brand-error hover:bg-brand-error/10 rounded transition-colors text-left"
                >
                  <Trash2 className="w-3.5 h-3.5 text-brand-error" />
                  <span>행 삭제</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  const specId = rowContextMenu.spec.id;
                  setRowContextMenu(null);
                  handleOpenRowConfig(specId, false, 'filter');
                }}
                className="mt-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-brand-surface-high hover:bg-brand-surface-highest text-brand-on-surface rounded-md border border-brand-outline transition-colors text-center"
              >
                <Settings2 className="w-3.5 h-3.5 text-brand-primary" />
                <span>전체 설정 및 필터 모달</span>
              </button>
            </div>

            {/* Right Column: 제원비 분석 (기준 대비 증감 비율) */}
            <div className="flex flex-col gap-1 pl-1">
              <div className="type-caption font-bold text-[var(--sys-accent)] px-1 pb-1 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Percent className="w-3.5 h-3.5" />
                  제원비 분석 (비율 계산)
                </span>
                {rowContextMenu.spec.isRatioMode ? (
                  <span className="type-caption bg-[var(--status-info-soft-bg)] text-[var(--sys-accent)] px-1.5 py-0.5 rounded font-bold border border-[var(--status-info-border)]">
                    분석중
                  </span>
                ) : (
                  <span className="type-caption text-brand-on-surface-variant font-medium">
                    미적용
                  </span>
                )}
              </div>

              <p className="type-caption text-brand-on-surface-variant leading-tight px-1 mb-1">
                기준 호선 대비 배수<strong className="text-brand-on-surface font-semibold">(1.0, 1.15 등)</strong>를 원본 데이터 아래행에 괄호로 표기합니다.
              </p>

              {rowContextMenu.spec.isRatioMode ? (
                <div className="bg-[var(--status-info-soft-bg)] border border-[var(--status-info-border)] rounded-lg p-2.5 flex flex-col gap-1.5">
                  <div className="text-xs text-brand-on-surface">
                    현재 기준:{' '}
                    <strong className="text-[var(--sys-accent)] font-bold">
                      {projects.find(p => p.id === rowContextMenu.spec.ratioBaseProjectId)?.title || '선택됨'} (1.0)
                    </strong>
                  </div>
                  <div className="type-caption font-semibold text-brand-on-surface-variant mt-1">
                    기준 프로젝트 변경:
                  </div>
                  <div className="flex flex-col gap-1 max-h-[150px] overflow-y-auto pr-0.5">
                    {displayProjects.map(p => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          handleSetSpecRatioMode(rowContextMenu.spec.id, true, p.id);
                          setRowContextMenu(null);
                        }}
                        className={`flex items-center justify-between px-2.5 py-1.5 text-xs rounded text-left transition-colors ${
                          rowContextMenu.spec.ratioBaseProjectId === p.id
                            ? 'bg-[var(--status-info-soft-bg)] text-[var(--sys-accent)] font-bold border border-[var(--status-info-border)]'
                            : 'bg-brand-surface hover:bg-brand-surface-high text-brand-on-surface border border-brand-outline/50'
                        }`}
                      >
                        <span className="truncate">↳ {p.title} 기준</span>
                        {rowContextMenu.spec.ratioBaseProjectId === p.id && (
                          <Check className="w-3.5 h-3.5 text-[var(--sys-accent)] shrink-0" />
                        )}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      handleSetSpecRatioMode(rowContextMenu.spec.id, false);
                      setRowContextMenu(null);
                    }}
                    className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 mt-2 text-xs text-brand-error hover:bg-brand-error/10 border border-brand-error/30 rounded-md transition-colors text-center font-bold"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>제원비 분석 해제</span>
                  </button>
                </div>
              ) : (
                <div className="bg-brand-surface-high/60 border border-brand-outline/60 rounded-lg p-2.5 flex flex-col gap-1.5">
                  <div className="type-caption font-semibold text-brand-on-surface-variant">
                    기준 프로젝트 선택 (클릭 시 분석 시작):
                  </div>
                  <div className="flex flex-col gap-1 max-h-[180px] overflow-y-auto pr-0.5">
                    {displayProjects.map(p => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          handleSetSpecRatioMode(rowContextMenu.spec.id, true, p.id);
                          setRowContextMenu(null);
                        }}
                        className="flex items-center gap-2 px-2.5 py-1.5 text-xs rounded bg-brand-surface hover:bg-brand-primary/15 hover:text-brand-primary text-brand-on-surface border border-brand-outline/60 text-left transition-colors font-medium"
                      >
                        <Target className="w-3.5 h-3.5 text-[var(--sys-accent)] shrink-0" />
                        <span className="truncate">{p.title} 기준 계산</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Quick Cell Context Menu (Right-click on any project cell) */}
      {cellContextMenu && (
        <div 
          className="fixed z-[100] bg-brand-surface border border-brand-outline rounded-xl shadow-2xl p-2 min-w-[250px] flex flex-col gap-1 animate-in fade-in zoom-in-95 duration-100"
          style={{ 
            left: Math.min(cellContextMenu.x, window.innerWidth - 270), 
            top: Math.min(cellContextMenu.y, window.innerHeight - 380) 
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-2.5 py-1.5 border-b border-brand-outline/60 flex items-center justify-between">
            <div className="flex flex-col min-w-0">
              <span className="font-bold text-xs text-brand-primary truncate">
                {(cellContextMenu.spec.label || '').replace(/^[,#\s]+/, (m) => (m.includes('#') || m.includes(',')) ? '' : m)}
              </span>
              <span className="type-caption text-brand-on-surface-variant font-medium truncate">
                선택 프로젝트: {cellContextMenu.project.title}
              </span>
            </div>
            <button 
              type="button"
              onClick={() => setCellContextMenu(null)}
              className="text-brand-on-surface-variant hover:text-brand-on-surface p-1 rounded hover:bg-brand-surface-high"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Primary Action: 제원비 분석 기준 설정 */}
          <div className="py-1">
            <button
              type="button"
              onClick={() => {
                handleSetSpecRatioMode(cellContextMenu.spec.id, true, cellContextMenu.project.id);
                setCellContextMenu(null);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs rounded-lg transition-colors text-left font-bold ${
                cellContextMenu.spec.isRatioMode && cellContextMenu.spec.ratioBaseProjectId === cellContextMenu.project.id
                  ? 'bg-[var(--status-info-soft-bg)] text-[var(--sys-accent)] border border-[var(--status-info-border)]'
                  : 'bg-brand-primary/10 hover:bg-brand-primary/20 text-brand-primary border border-brand-primary/30'
              }`}
            >
              <Target className="w-4 h-4 shrink-0 text-[var(--sys-accent)]" />
              <div className="flex flex-col">
                <span>
                  {cellContextMenu.spec.isRatioMode && cellContextMenu.spec.ratioBaseProjectId === cellContextMenu.project.id
                    ? `✓ 현재 [${cellContextMenu.project.title}] 기준 분석 중 (1.0)`
                    : `이 셀([${cellContextMenu.project.title}])을 기준 프로젝트로 설정`}
                </span>
                <span className="type-caption opacity-80 font-normal">
                  타 프로젝트 대비 제원비(1.1, 0.9 등) 계산
                </span>
              </div>
            </button>

            {/* If ratio mode is active, allow turning it off */}
            {cellContextMenu.spec.isRatioMode && (
              <button
                type="button"
                onClick={() => {
                  handleSetSpecRatioMode(cellContextMenu.spec.id, false);
                  setCellContextMenu(null);
                }}
                className="mt-1.5 w-full flex items-center gap-2 px-2.5 py-1.5 text-xs text-brand-error hover:bg-brand-error/10 rounded-md transition-colors text-left font-medium"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>제원비 분석 해제 (원래 값 복귀)</span>
              </button>
            )}
          </div>

          <div className="h-px bg-brand-outline/50 my-0.5" />

          {/* Switch to other projects quickly */}
          <div className="px-1 py-1">
            <span className="type-caption font-bold text-brand-on-surface-variant mb-1 block px-1">
              다른 프로젝트 기준으로 변경:
            </span>
            <div className="flex flex-col gap-0.5 max-h-[120px] overflow-y-auto px-0.5">
              {displayProjects.filter(p => p.id !== cellContextMenu.project.id).map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    handleSetSpecRatioMode(cellContextMenu.spec.id, true, p.id);
                    setCellContextMenu(null);
                  }}
                  className={`flex items-center justify-between px-2 py-1 text-xs rounded hover:bg-brand-surface-high text-left transition-colors ${
                    cellContextMenu.spec.isRatioMode && cellContextMenu.spec.ratioBaseProjectId === p.id
                      ? 'font-bold text-[var(--sys-accent)] bg-[var(--status-info-soft-bg)]'
                      : 'text-brand-on-surface'
                  }`}
                >
                  <span className="truncate">{p.title} 기준</span>
                  {cellContextMenu.spec.isRatioMode && cellContextMenu.spec.ratioBaseProjectId === p.id && (
                    <Check className="w-3 h-3 text-[var(--sys-accent)] ml-1 shrink-0" />
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="h-px bg-brand-outline/50 my-0.5" />

          {/* Quick Row Config Option */}
          <button
            type="button"
            onClick={() => {
              const specId = cellContextMenu.spec.id;
              setCellContextMenu(null);
              handleOpenRowConfig(specId, false, 'config');
            }}
            className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-brand-on-surface hover:bg-brand-surface-high rounded-md transition-colors text-left"
          >
            <Settings2 className="w-3.5 h-3.5 text-brand-primary" />
            <span>이 행 전체 설정 & 서식 모달</span>
          </button>
        </div>
      )}

      {/* Row Memo Editor Modal */}
      {memoModal.isOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-[rgba(15,23,42,0.50)] backdrop-blur-sm p-4" onClick={() => setMemoModal({ isOpen: false, specId: '', label: '', memo: '' })}>
          <div className="bg-brand-surface p-5 rounded-xl shadow-2xl border border-brand-outline w-[440px] max-w-full flex flex-col gap-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-brand-outline pb-2">
              <div className="flex items-center gap-2">
                <StickyNote className="w-4 h-4 text-[var(--status-warning-fg)]" />
                <h4 className="font-bold text-sm text-brand-on-surface">
                  행 메모 작성 ({memoModal.label})
                </h4>
              </div>
              <button 
                type="button"
                onClick={() => setMemoModal({ isOpen: false, specId: '', label: '', memo: '' })}
                className="text-brand-on-surface-variant hover:text-brand-on-surface"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <textarea
              autoFocus
              value={memoModal.memo}
              onChange={(e) => setMemoModal(prev => ({ ...prev, memo: e.target.value }))}
              rows={4}
              placeholder="이 행 항목에 대한 상세 정보, 계산 근거, 검토 메모를 입력하세요..."
              className="w-full p-2.5 text-xs bg-brand-surface-high border border-brand-outline rounded-lg text-brand-on-surface focus:border-brand-primary outline-none resize-none font-normal"
            />

            <div className="flex items-center justify-end gap-2 pt-1">
              {memoModal.memo && (
                <button
                  type="button"
                  onClick={() => handleSaveSpecMemo(memoModal.specId, '')}
                  className="mr-auto text-xs text-brand-error hover:underline"
                >
                  메모 삭제
                </button>
              )}
              <button
                type="button"
                onClick={() => setMemoModal({ isOpen: false, specId: '', label: '', memo: '' })}
                className="px-3 py-1.5 text-xs border border-brand-outline rounded text-brand-on-surface hover:bg-brand-surface-high"
              >
                취소
              </button>
              <button
                type="button"
                onClick={() => handleSaveSpecMemo(memoModal.specId, memoModal.memo)}
                className="px-3.5 py-1.5 text-xs bg-brand-primary text-accent-on rounded font-bold hover:bg-brand-primary/90"
              >
                저장
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 앱 화면 ↔ 엑셀 추출 항목 5인 검수 전문가 AGENT 전수 검사 리포트 모달 */}
      <ShipInfoExcelAuditModal
        isOpen={isExcelAuditModalOpen}
        onClose={() => setIsExcelAuditModalOpen(false)}
        report={excelAuditReport}
        onRunDryAuditOnly={async () => {
          await runExcelExportOrAudit(true);
        }}
        onRunAuditAndExport={async () => {
          await runExcelExportOrAudit(false);
        }}
      />
    </div>
  );
}
