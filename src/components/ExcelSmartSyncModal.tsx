/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import {
  FileSpreadsheet,
  RefreshCw,
  Check,
  X,
  AlertTriangle,
  Plus,
  Trash2,
  Paintbrush,
  ShieldCheck,
  Layers,
  Search,
  ArrowRight,
  SlidersHorizontal,
  Lock,
  CheckCircle2,
  Edit3,
  Cpu,
  FolderOpen,
} from "lucide-react";
import { Column, Requirement, Assignee } from "../types";
import {
  SheetSnapshotData,
  OpenExcelWorkbookInfo,
  ComExtractedWorkbook,
  SheetThreeWayDiffResult,
  CellDiffItem,
  AddedRowDiffItem,
  DeletedRowDiffItem,
  DiffItemCategory,
  listOpenExcelWorkbooks,
  extractOpenExcelWorkbookCom,
  loadExportSnapshotFromBackend,
  computeSingleSheetThreeWayDiff,
  applySheetThreeWayMerge,
  buildComWorkbookFromSnapshot,
  ExcelExportSnapshot,
  parseExcelFileBufferToComWorkbook,
  tryReadSavedExcelFileFromDisk,
} from "../utils/excelThreeWayMerge";

export interface SheetSyncTarget {
  subTabId: string;
  sheetName: string;
  columns: Column[];
  requirements: Requirement[];
}

interface ExcelSmartSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  tabId: string; // "requirements" | "ce_dashboard_example" | "bulk_analysis"
  tabLabel: string;
  sheetTargets: SheetSyncTarget[];
  onApplyMergedSheets: (
    mergedBySubTabId: Record<string, Requirement[]>,
    summaryText: string
  ) => void;
  assigneesPool?: Assignee[];
  dbPath?: string;
  activeLocks?: Record<string, any>;
  showToast?: (message: string, type?: "success" | "error" | "info" | "warning") => void;
}

const PRESET_EXCEL_BG_COLORS = [
  { label: "기본(없음)", hex: "" },
  { label: "노란 강조", hex: "#FEF08A" },
  { label: "민트 강조", hex: "#BBF7D0" },
  { label: "하늘 강조", hex: "#BAE6FD" },
  { label: "코랄 경고", hex: "#FECDD3" },
  { label: "라벤더", hex: "#E9D5FF" },
];

const PRESET_EXCEL_FONT_COLORS = [
  { label: "기본(검정)", hex: "" },
  { label: "청색 강조", hex: "#1D4ED8" },
  { label: "적색 강조", hex: "#DC2626" },
  { label: "녹색 강조", hex: "#047857" },
  { label: "보라 강조", hex: "#6D28D9" },
];

export default function ExcelSmartSyncModal({
  isOpen,
  onClose,
  tabId,
  tabLabel,
  sheetTargets,
  onApplyMergedSheets,
  assigneesPool = [],
  dbPath,
  activeLocks = {},
  showToast,
}: ExcelSmartSyncModalProps) {
  const [isLoadingWorkbooks, setIsLoadingWorkbooks] = useState(false);
  const [openWorkbooks, setOpenWorkbooks] = useState<OpenExcelWorkbookInfo[]>([]);
  const [selectedWorkbookName, setSelectedWorkbookName] = useState<string>("");
  const [extractedWorkbook, setExtractedWorkbook] = useState<ComExtractedWorkbook | null>(null);
  const [sheetDiffs, setSheetDiffs] = useState<Record<string, SheetThreeWayDiffResult>>({});
  const [activeSubTabId, setActiveSubTabId] = useState<string>("ALL");
  const [categoryFilter, setCategoryFilter] = useState<"ALL" | DiffItemCategory>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"diff" | "simulator">("diff");

  // Simulator states (for editing the open Excel COM memory buffer directly to test DRM COM extraction)
  const [simSheetIdx, setSimSheetIdx] = useState(0);
  const [simSelectedRowIdx, setSimSelectedRowIdx] = useState<number>(6);
  const [simSelectedColIdx, setSimSelectedColIdx] = useState<number>(1);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sheetTargetsRef = useRef(sheetTargets);
  sheetTargetsRef.current = sheetTargets;
  const activeLocksRef = useRef(activeLocks);
  activeLocksRef.current = activeLocks;
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;
  const openWorkbooksRef = useRef(openWorkbooks);
  openWorkbooksRef.current = openWorkbooks;

  const snapshotTargets = useMemo<SheetSnapshotData[]>(() => {
    return sheetTargets.map((st) => ({
      subTabId: st.subTabId,
      sheetName: st.sheetName,
      columns: st.columns.map((c) => ({
        id: c.id,
        label: c.label,
        type: c.type,
        isCustom: c.isCustom,
        isFormula: c.isFormula,
      })),
      requirements: st.requirements,
    }));
  }, [sheetTargets]);

  const snapshotTargetsRef = useRef(snapshotTargets);
  snapshotTargetsRef.current = snapshotTargets;

  const runThreeWayAnalysis = useCallback(
    async (
      wbName: string,
      customComWb?: ComExtractedWorkbook,
      explicitFullPath?: string,
      explicitIsSimulated?: boolean
    ) => {
      if (!wbName && !customComWb) return;
      setIsLoadingWorkbooks(true);
      try {
        const matchedWbInfo = openWorkbooksRef.current.find((w) => w.name === wbName);
        const isSim =
          explicitIsSimulated !== undefined
            ? explicitIsSimulated
            : Boolean(matchedWbInfo?.isSimulatedMemory);
        const knownFullPath = explicitFullPath || matchedWbInfo?.fullName;

        const comWb =
          customComWb ||
          (await extractOpenExcelWorkbookCom(wbName, isSim, knownFullPath, tabId));
        if (comWb.status !== "success") {
          showToastRef.current?.(
            comWb.message || "열린 엑셀 메모리 추출에 실패했습니다.",
            "error"
          );
          setIsLoadingWorkbooks(false);
          return;
        }
        setExtractedWorkbook(comWb);

        // Resolve Base Snapshot: Priority 1 = _APP_META inside the Excel file, Priority 2 = Backend stored snapshot
        let baseSnapshot: ExcelExportSnapshot | null = comWb.metaSnapshot || null;
        if (!baseSnapshot) {
          baseSnapshot = await loadExportSnapshotFromBackend(dbPath, tabId);
        }

        const currentTargets = sheetTargetsRef.current;
        const currentLocks = activeLocksRef.current;
        const nextDiffs: Record<string, SheetThreeWayDiffResult> = {};
        const usedComSheetIndexes = new Set<number>();

        currentTargets.forEach((target, idx) => {
          // Strict priority matching to prevent "09.선장배관" from matching "03.선장" via substring includes
          const cleanTargetName = target.sheetName.replace(/\s+/g, "").toLowerCase();
          const cleanTargetShort = cleanTargetName.replace(/^\d+\./, "");
          const targetPrefixMatch = cleanTargetName.match(/^(\d+)\./);
          const targetPrefix = targetPrefixMatch ? targetPrefixMatch[1] : "";

          // Priority 1: Exact full sheet name match
          let matchedIdx = comWb.sheets.findIndex((s, sIdx) => {
            if (usedComSheetIndexes.has(sIdx)) return false;
            const sClean = s.sheetName.replace(/\s+/g, "").toLowerCase();
            return sClean === cleanTargetName;
          });

          // Priority 2: Exact short name match (after stripping leading "09.")
          if (matchedIdx === -1) {
            matchedIdx = comWb.sheets.findIndex((s, sIdx) => {
              if (usedComSheetIndexes.has(sIdx)) return false;
              const sClean = s.sheetName.replace(/\s+/g, "").toLowerCase();
              const sShort = sClean.replace(/^\d+\./, "");
              return sShort === cleanTargetShort || sClean.endsWith(`.${cleanTargetShort}`);
            });
          }

          // Priority 3: Exact numeric prefix + equal length/structure match
          if (matchedIdx === -1 && targetPrefix) {
            matchedIdx = comWb.sheets.findIndex((s, sIdx) => {
              if (usedComSheetIndexes.has(sIdx)) return false;
              const sClean = s.sheetName.replace(/\s+/g, "").toLowerCase();
              const sPrefixMatch = sClean.match(/^(\d+)\./);
              return Boolean(sPrefixMatch && sPrefixMatch[1] === targetPrefix);
            });
          }

          // Priority 4: Positional index fallback ONLY when sheet count matches or single sheet target
          if (
            matchedIdx === -1 &&
            (currentTargets.length === 1 || comWb.sheets.length === currentTargets.length) &&
            idx < comWb.sheets.length &&
            !usedComSheetIndexes.has(idx)
          ) {
            matchedIdx = idx;
          }

          const matchedComSheet = matchedIdx >= 0 ? comWb.sheets[matchedIdx] : undefined;
          if (!matchedComSheet) return;
          usedComSheetIndexes.add(matchedIdx);

          const baseSheet =
            baseSnapshot?.sheets?.find((bs) => {
              const bsClean = bs.sheetName.replace(/\s+/g, "").toLowerCase();
              const bsShort = bsClean.replace(/^\d+\./, "");
              return (
                bs.subTabId === target.subTabId ||
                bsClean === cleanTargetName ||
                bsShort === cleanTargetShort
              );
            }) || null;

          const diffRes = computeSingleSheetThreeWayDiff({
            subTabId: target.subTabId,
            sheetName: target.sheetName,
            currentColumns: target.columns,
            currentRequirements: target.requirements,
            baseSheetSnapshot: baseSheet,
            comSheet: matchedComSheet,
            activeLocks: currentLocks,
            activeTabLockPrefix:
              tabId === "bulk_analysis" ? `bulk_${target.subTabId}` : tabId,
          });

          nextDiffs[target.subTabId] = diffRes;
        });

        setSheetDiffs(nextDiffs);
      } catch (err) {
        console.error("3-Way Analysis error:", err);
      } finally {
        setIsLoadingWorkbooks(false);
      }
    },
    [dbPath, tabId]
  );

  const refreshOpenWorkbooks = useCallback(async () => {
    setIsLoadingWorkbooks(true);
    try {
      const res = await listOpenExcelWorkbooks(
        tabId,
        tabLabel,
        snapshotTargetsRef.current
      );
      setOpenWorkbooks(res.workbooks);
      openWorkbooksRef.current = res.workbooks;
      const preferred =
        res.workbooks.find(
          (w) =>
            !w.isSimulatedMemory &&
            (w.metaPreview?.tabId === tabId || w.name.includes(tabLabel))
        ) ||
        res.workbooks.find((w) => !w.isSimulatedMemory) ||
        res.workbooks.find((w) => w.metaPreview?.tabId === tabId) ||
        res.workbooks[0];
      if (preferred) {
        setSelectedWorkbookName(preferred.name);
        await runThreeWayAnalysis(
          preferred.name,
          undefined,
          preferred.fullName,
          preferred.isSimulatedMemory
        );
      }
    } finally {
      setIsLoadingWorkbooks(false);
    }
  }, [tabId, tabLabel, runThreeWayAnalysis]);

  const handleBrowseLocalExcelFile = async () => {
    // @ts-ignore
    const isTauri = !!(window.__TAURI_INTERNALS__ || window.__TAURI_IPC__ || window.__TAURI__);
    if (isTauri) {
      try {
        const { open } = await import("@tauri-apps/plugin-dialog");
        const selected = await open({
          multiple: false,
          filters: [{ name: "Excel Workbook", extensions: ["xlsx", "xlsm", "xls"] }],
        });
        if (selected && typeof selected === "string") {
          setIsLoadingWorkbooks(true);
          const diskWb = await tryReadSavedExcelFileFromDisk(selected);
          if (diskWb && diskWb.status === "success") {
            const fileName = diskWb.workbookName;
            setOpenWorkbooks((prev) => {
              const filtered = prev.filter((w) => w.name !== fileName);
              const next: OpenExcelWorkbookInfo[] = [
                {
                  name: fileName,
                  fullName: selected,
                  sheetNames: diskWb.sheets.map((s) => s.sheetName),
                  hasMetaSheet: Boolean(diskWb.metaSnapshot),
                  metaPreview: diskWb.metaSnapshot
                    ? {
                        snapshotId: diskWb.metaSnapshot.snapshotId,
                        tabId: diskWb.metaSnapshot.tabId,
                        exportedAt: diskWb.metaSnapshot.exportedAt,
                      }
                    : null,
                  isSimulatedMemory: false,
                },
                ...filtered,
              ];
              openWorkbooksRef.current = next;
              return next;
            });
            setSelectedWorkbookName(fileName);
            await runThreeWayAnalysis(fileName, diskWb, selected, false);
            showToastRef.current?.(
              `저장된 엑셀 파일(${fileName})에서 수정 데이터를 직접 읽어왔습니다.`,
              "success"
            );
          } else {
            showToastRef.current?.("선택한 엑셀 파일을 읽을 수 없습니다.", "error");
          }
          setIsLoadingWorkbooks(false);
          return;
        }
      } catch (err) {
        console.warn("Tauri file open dialog fallback to input:", err);
      }
    }
    fileInputRef.current?.click();
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsLoadingWorkbooks(true);
    try {
      const arrayBuf = await file.arrayBuffer();
      const parsedWb = await parseExcelFileBufferToComWorkbook(arrayBuf, file.name);
      if (parsedWb.status === "success") {
        setOpenWorkbooks((prev) => {
          const filtered = prev.filter((w) => w.name !== file.name);
          const next: OpenExcelWorkbookInfo[] = [
            {
              name: file.name,
              fullName: file.name,
              sheetNames: parsedWb.sheets.map((s) => s.sheetName),
              hasMetaSheet: Boolean(parsedWb.metaSnapshot),
              metaPreview: parsedWb.metaSnapshot
                ? {
                    snapshotId: parsedWb.metaSnapshot.snapshotId,
                    tabId: parsedWb.metaSnapshot.tabId,
                    exportedAt: parsedWb.metaSnapshot.exportedAt,
                  }
                : null,
              isSimulatedMemory: false,
            },
            ...filtered,
          ];
          openWorkbooksRef.current = next;
          return next;
        });
        setSelectedWorkbookName(file.name);
        await runThreeWayAnalysis(file.name, parsedWb, file.name, false);
        showToastRef.current?.(
          `엑셀 파일(${file.name})을 직접 분석하여 변경점을 추출했습니다.`,
          "success"
        );
      } else {
        showToastRef.current?.(parsedWb.message || "엑셀 파일 파싱 실패", "error");
      }
    } finally {
      setIsLoadingWorkbooks(false);
      e.target.value = "";
    }
  };

  useEffect(() => {
    if (isOpen) {
      refreshOpenWorkbooks();
    }
  }, [isOpen, refreshOpenWorkbooks]);

  // Aggregate totals across all sheets (or active sheet)
  const summaryStats = useMemo(() => {
    let cleanUpdates = 0;
    let conflicts = 0;
    let formatUpdates = 0;
    let appProtected = 0;
    let addedRows = 0;
    let deletedRows = 0;
    let selectedActionCount = 0;

    (Object.values(sheetDiffs) as SheetThreeWayDiffResult[]).forEach((sd) => {
      if (activeSubTabId !== "ALL" && sd.subTabId !== activeSubTabId) return;
      sd.cellDiffs.forEach((cd) => {
        if (cd.category === "CLEAN_UPDATE") cleanUpdates++;
        else if (cd.category === "CONFLICT") conflicts++;
        else if (cd.category === "FORMAT_UPDATE") formatUpdates++;
        else if (cd.category === "APP_PROTECTED") appProtected++;

        if (cd.selected && cd.category !== "APP_PROTECTED") {
          selectedActionCount++;
        }
      });
      addedRows += sd.addedRows.length;
      selectedActionCount += sd.addedRows.filter((a) => a.selected).length;

      deletedRows += sd.deletedRows.length;
      selectedActionCount += sd.deletedRows.filter((d) => d.selected).length;
    });

    return {
      cleanUpdates,
      conflicts,
      formatUpdates,
      appProtected,
      addedRows,
      deletedRows,
      selectedActionCount,
    };
  }, [sheetDiffs, activeSubTabId]);

  // Filtered items for current view
  const filteredDiffList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const cells: CellDiffItem[] = [];
    const additions: AddedRowDiffItem[] = [];
    const deletions: DeletedRowDiffItem[] = [];

    (Object.values(sheetDiffs) as SheetThreeWayDiffResult[]).forEach((sd) => {
      if (activeSubTabId !== "ALL" && sd.subTabId !== activeSubTabId) return;

      sd.cellDiffs.forEach((cd) => {
        if (categoryFilter !== "ALL" && cd.category !== categoryFilter) return;
        if (
          q &&
          !cd.rowId.toLowerCase().includes(q) &&
          !cd.rowTitle.toLowerCase().includes(q) &&
          !cd.colLabel.toLowerCase().includes(q) &&
          !cd.excelValue.toLowerCase().includes(q) &&
          !cd.appValue.toLowerCase().includes(q)
        ) {
          return;
        }
        cells.push(cd);
      });

      if (categoryFilter === "ALL" || categoryFilter === "ADDED_ROW") {
        sd.addedRows.forEach((ar) => {
          if (
            q &&
            !ar.newRequirement.id.toLowerCase().includes(q) &&
            !ar.previewTitle.toLowerCase().includes(q)
          ) {
            return;
          }
          additions.push(ar);
        });
      }

      if (categoryFilter === "ALL" || categoryFilter === "DELETED_ROW") {
        sd.deletedRows.forEach((dr) => {
          if (
            q &&
            !dr.rowId.toLowerCase().includes(q) &&
            !dr.rowTitle.toLowerCase().includes(q)
          ) {
            return;
          }
          deletions.push(dr);
        });
      }
    });

    return { cells, additions, deletions };
  }, [sheetDiffs, activeSubTabId, categoryFilter, searchQuery]);

  // Handlers for toggling selection & conflict resolution
  const handleToggleCellDiff = (subTabId: string, diffId: string) => {
    setSheetDiffs((prev) => {
      const target = prev[subTabId];
      if (!target) return prev;
      return {
        ...prev,
        [subTabId]: {
          ...target,
          cellDiffs: target.cellDiffs.map((c) =>
            c.id === diffId ? { ...c, selected: !c.selected } : c
          ),
        },
      };
    });
  };

  const handleChangeConflictChoice = (
    subTabId: string,
    diffId: string,
    choice: "excel" | "app" | "custom",
    customText?: string
  ) => {
    setSheetDiffs((prev) => {
      const target = prev[subTabId];
      if (!target) return prev;
      return {
        ...prev,
        [subTabId]: {
          ...target,
          cellDiffs: target.cellDiffs.map((c) =>
            c.id === diffId
              ? {
                  ...c,
                  selected: true,
                  conflictChoice: choice,
                  customMergedValue:
                    customText !== undefined ? customText : c.customMergedValue ?? c.excelValue,
                }
              : c
          ),
        },
      };
    });
  };

  const handleBatchResolveConflicts = (choice: "excel" | "app") => {
    setSheetDiffs((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((sId) => {
        if (activeSubTabId !== "ALL" && sId !== activeSubTabId) return;
        next[sId] = {
          ...next[sId],
          cellDiffs: next[sId].cellDiffs.map((c) =>
            c.category === "CONFLICT"
              ? { ...c, selected: true, conflictChoice: choice }
              : c
          ),
        };
      });
      return next;
    });
  };

  const handleToggleAddedRow = (subTabId: string, addId: string) => {
    setSheetDiffs((prev) => {
      const target = prev[subTabId];
      if (!target) return prev;
      return {
        ...prev,
        [subTabId]: {
          ...target,
          addedRows: target.addedRows.map((a) =>
            a.id === addId ? { ...a, selected: !a.selected } : a
          ),
        },
      };
    });
  };

  const handleToggleDeletedRow = (subTabId: string, delId: string) => {
    setSheetDiffs((prev) => {
      const target = prev[subTabId];
      if (!target) return prev;
      return {
        ...prev,
        [subTabId]: {
          ...target,
          deletedRows: target.deletedRows.map((d) =>
            d.id === delId ? { ...d, selected: !d.selected } : d
          ),
        },
      };
    });
  };

  // 전체 선택 / 전체 미선택 (현재 필터링된 항목 및 전체 시트 일괄 제어)
  const handleSetAllSelection = (selectState: boolean) => {
    const visibleCellIds = new Set(filteredDiffList.cells.map((c) => `${c.subTabId}::${c.id}`));
    const visibleAddIds = new Set(filteredDiffList.additions.map((a) => `${a.subTabId}::${a.id}`));
    const visibleDelIds = new Set(filteredDiffList.deletions.map((d) => `${d.subTabId}::${d.id}`));
    const isFilteredView =
      activeSubTabId !== "ALL" || categoryFilter !== "ALL" || searchQuery.trim() !== "";

    setSheetDiffs((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((sId) => {
        const sd = next[sId];
        if (!sd) return;
        next[sId] = {
          ...sd,
          cellDiffs: sd.cellDiffs.map((c) => {
            if (c.category === "APP_PROTECTED") return { ...c, selected: false };
            if (isFilteredView && !visibleCellIds.has(`${sId}::${c.id}`)) return c;
            if (selectState && (c.isLockedByOtherUser || c.isFormulaColumn)) {
              // 전체 선택 시에도 타 사용자 잠금 셀이나 수식 보호열은 안전을 위해 자동 선택에서 제외
              return c;
            }
            return { ...c, selected: selectState };
          }),
          addedRows: sd.addedRows.map((a) => {
            if (isFilteredView && !visibleAddIds.has(`${sId}::${a.id}`)) return a;
            return { ...a, selected: selectState };
          }),
          deletedRows: sd.deletedRows.map((d) => {
            if (isFilteredView && !visibleDelIds.has(`${sId}::${d.id}`)) return d;
            if (selectState && d.modifiedInAppSinceBase) return d;
            return { ...d, selected: selectState };
          }),
        };
      });
      return next;
    });
  };

  // Simulator handlers: allows modifying the open COM memory workbook directly and re-running 3-Way Diff
  const saveUpdatedSimulatorWorkbook = async (updatedWb: ComExtractedWorkbook) => {
    setExtractedWorkbook(updatedWb);
    try {
      localStorage.setItem(
        `excel_open_com_${updatedWb.workbookName}`,
        JSON.stringify(updatedWb)
      );
      await fetch("/api/excel-com/save-open-workbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workbookName: updatedWb.workbookName,
          payload: updatedWb,
        }),
      });
    } catch {}
    await runThreeWayAnalysis(updatedWb.workbookName, updatedWb);
  };

  const handleSimUpdateCell = (rIdx: number, cIdx: number, newVal: string) => {
    if (!extractedWorkbook) return;
    const nextWb: ComExtractedWorkbook = JSON.parse(JSON.stringify(extractedWorkbook));
    const sh = nextWb.sheets[simSheetIdx];
    if (!sh || !sh.rows[rIdx]) return;
    sh.rows[rIdx][cIdx] = newVal;
    saveUpdatedSimulatorWorkbook(nextWb);
  };

  const handleSimUpdateCellStyle = (
    rIdx: number,
    cIdx: number,
    patch: { bgColor?: string; textColor?: string; bold?: boolean; strike?: boolean }
  ) => {
    if (!extractedWorkbook) return;
    const nextWb: ComExtractedWorkbook = JSON.parse(JSON.stringify(extractedWorkbook));
    const sh = nextWb.sheets[simSheetIdx];
    if (!sh) return;
    sh.cellStyles = sh.cellStyles || {};
    const key = `${rIdx}_${cIdx}`;
    const cur = sh.cellStyles[key] || {};
    const merged = { ...cur, ...patch };
    if (!merged.bgColor) delete merged.bgColor;
    if (!merged.textColor) delete merged.textColor;
    if (!merged.bold) delete merged.bold;
    if (!merged.strike) delete merged.strike;
    if (Object.keys(merged).length === 0) {
      delete sh.cellStyles[key];
    } else {
      sh.cellStyles[key] = merged;
    }
    saveUpdatedSimulatorWorkbook(nextWb);
  };

  const handleSimAddRow = () => {
    if (!extractedWorkbook) return;
    const nextWb: ComExtractedWorkbook = JSON.parse(JSON.stringify(extractedWorkbook));
    const sh = nextWb.sheets[simSheetIdx];
    if (!sh) return;
    const colCount = sh.rows[5]?.length || 6;
    const newRowIdx = sh.rows.length;
    const newRow = Array(colCount).fill("");
    newRow[0] = `REQ-EXL-${String(newRowIdx - 4).padStart(3, "0")}`;
    if (colCount > 1) newRow[1] = "외부 엑셀 작업자 신규 추가 항목";
    if (colCount > 2) newRow[2] = "높음";
    sh.rows.push(newRow);
    sh.cellStyles = sh.cellStyles || {};
    sh.cellStyles[`${newRowIdx}_1`] = { bgColor: "#BBF7D0", bold: true };
    saveUpdatedSimulatorWorkbook(nextWb);
    showToast?.("열린 엑셀(COM) 메모리에 신규 행이 추가되었습니다.", "info");
  };

  const handleSimDeleteRow = (rIdx: number) => {
    if (!extractedWorkbook || rIdx < 6) return;
    const nextWb: ComExtractedWorkbook = JSON.parse(JSON.stringify(extractedWorkbook));
    const sh = nextWb.sheets[simSheetIdx];
    if (!sh || sh.rows.length <= 7) return;
    sh.rows.splice(rIdx, 1);
    saveUpdatedSimulatorWorkbook(nextWb);
    showToast?.("열린 엑셀(COM) 메모리에서 해당 행이 삭제되었습니다.", "warning");
  };

  const handleResetToCurrentAppBase = async () => {
    const dateStr = new Date().toISOString().slice(0, 10);
    const wbName = selectedWorkbookName || `${tabLabel}_DRM작업본_${dateStr}.xlsx`;
    const freshSnap: ExcelExportSnapshot = {
      snapshotId: `SNAP-${Date.now()}`,
      tabId,
      exportedAt: new Date().toISOString(),
      workbookName: wbName,
      sheets: JSON.parse(JSON.stringify(snapshotTargets)),
    };
    const freshWb = buildComWorkbookFromSnapshot(freshSnap, wbName);
    await saveUpdatedSimulatorWorkbook(freshWb);
    showToast?.(
      "현재 앱 데이터를 기준으로 추출 시점 원본 스냅샷(_APP_META)과 엑셀 메모리를 동기화했습니다.",
      "success"
    );
  };

  const handleFinalApplyMerge = () => {
    const mergedBySubTabId: Record<string, Requirement[]> = {};
    let totalAppliedCells = 0;
    let totalAdded = 0;
    let totalDeleted = 0;

    sheetTargets.forEach((target) => {
      const sd = sheetDiffs[target.subTabId];
      if (!sd) return;

      const activeCells = sd.cellDiffs.filter(
        (c) => c.selected && c.category !== "APP_PROTECTED"
      ).length;
      const activeAdds = sd.addedRows.filter((a) => a.selected).length;
      const activeDels = sd.deletedRows.filter((d) => d.selected).length;

      if (activeCells > 0 || activeAdds > 0 || activeDels > 0) {
        totalAppliedCells += activeCells;
        totalAdded += activeAdds;
        totalDeleted += activeDels;
        mergedBySubTabId[target.subTabId] = applySheetThreeWayMerge(
          target.requirements,
          target.columns,
          sd,
          assigneesPool
        );
      }
    });

    if (Object.keys(mergedBySubTabId).length === 0) {
      showToast?.("반영할 변경 항목이 선택되지 않았습니다.", "warning");
      return;
    }

    const summaryText = `셀 업데이트·서식 ${totalAppliedCells}건, 신규 행 ${totalAdded}건, 삭제 행 ${totalDeleted}건 병합 완료`;
    onApplyMergedSheets(mergedBySubTabId, summaryText);
    onClose();
  };

  if (!isOpen) return null;

  const activeSimSheet = extractedWorkbook?.sheets?.[simSheetIdx];
  // Detect header row index dynamically (row 3 in native Bulk 15-sheet export, row 5 in standard/simulated export)
  const simHeaderRowIdx = useMemo(() => {
    if (!activeSimSheet || !activeSimSheet.rows) return 5;
    const r5 = activeSimSheet.rows[5] || [];
    const r3 = activeSimSheet.rows[3] || [];
    // If row 3 has column header labels like "Req.ID", "순번", "분야", "품명" while row 5 is data
    const r3Text = r3.map((x) => String(x ?? "").trim()).join(" ");
    if (
      r3Text.includes("Req.ID") ||
      (r3Text.includes("순번") && (r3Text.includes("분야") || r3Text.includes("품명")))
    ) {
      return 3;
    }
    return r5.length > 0 ? 5 : 0;
  }, [activeSimSheet]);
  const simDataStartRowIdx = simHeaderRowIdx + 1;
  const activeSimCellKey = `${simSelectedRowIdx}_${simSelectedColIdx}`;
  const activeSimCellStyle = activeSimSheet?.cellStyles?.[activeSimCellKey] || {};

  return createPortal(
    <div className="fixed inset-0 z-[9995] bg-black/75 flex items-center justify-center p-2 md:p-4">
      <div className="bg-brand-surface border border-brand-outline-variant rounded-xl shadow-2xl w-[96vw] max-w-[1880px] max-h-[94vh] flex flex-col overflow-hidden text-brand-on-surface animate-fade-slide-up">
        {/* 1. Header */}
        <div className="px-6 py-4 bg-brand-surface-low border-b border-brand-outline-variant flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <h2 className="text-lg font-bold tracking-tight text-brand-on-surface truncate">
                  DRM 엑셀 COM 메모리 직접 추출 및 3-Way 스마트 병합
                </h2>
                <span className="text-sm text-brand-on-surface-variant font-mono font-semibold">
                  · {tabLabel} ({sheetTargets.length}개 시트)
                </span>
              </div>
              <p className="text-[13px] text-brand-on-surface-variant truncate mt-0.5">
                앱 내부 기준 그룹([1] 추출 원본 + [2] 앱 최신값)과 [3] 열려 있는 MS Excel 수정값을 대조하여 변경점·오류를 정밀 검출하고 병합합니다.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Mode Switch: 3-Way Diff View vs Open Excel COM Memory Simulator */}
            <div className="flex items-center p-1 bg-brand-surface border border-brand-outline-variant rounded-lg text-[13px]">
              <button
                type="button"
                onClick={() => setViewMode("diff")}
                className={`px-3.5 py-1.5 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  viewMode === "diff"
                    ? "bg-brand-primary text-brand-on-primary shadow-2xs"
                    : "text-brand-on-surface-variant hover:text-brand-on-surface"
                }`}
              >
                3-Way 변경점 비교 및 병합
              </button>
              <button
                type="button"
                onClick={() => setViewMode("simulator")}
                className={`px-3.5 py-1.5 rounded-md font-semibold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  viewMode === "simulator"
                    ? "bg-emerald-600 text-white shadow-2xs"
                    : "text-brand-on-surface-variant hover:text-brand-on-surface"
                }`}
                title="PC에 열려 있는 엑셀 COM 메모리의 값·배경색·행 추가/삭제를 직접 편집하며 테스트합니다"
              >
                <Cpu className="w-4 h-4" />
                <span>열린 엑셀(COM) 메모리 시뮬레이터</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 2. Open Excel Workbook Connection Bar */}
        <div className="px-6 py-3 bg-brand-surface border-b border-brand-outline-variant flex flex-wrap items-center justify-between gap-3 shrink-0 text-[13px]">
          <div className="flex items-center gap-2.5 flex-1 min-w-[340px] flex-wrap">
            <span className="font-bold text-brand-on-surface-variant whitespace-nowrap">
              실행 중인 MS Excel 워크북 (COM):
            </span>
            <select
              value={selectedWorkbookName}
              onChange={(e) => {
                const name = e.target.value;
                setSelectedWorkbookName(name);
                const info = openWorkbooks.find((w) => w.name === name);
                runThreeWayAnalysis(name, undefined, info?.fullName, info?.isSimulatedMemory);
              }}
              className="bg-brand-surface-low border border-brand-outline-variant rounded-lg px-3.5 py-1.5 text-[13px] font-semibold text-brand-on-surface focus:outline-none focus:border-brand-primary min-w-[320px] cursor-pointer"
            >
              {openWorkbooks.map((wb) => (
                <option key={wb.name} value={wb.name}>
                  {wb.isSimulatedMemory ? "🧪 [가상 시뮬레이터] " : "🟢 [실제 열린 엑셀] "}
                  {wb.name} ({wb.sheetNames.length}개 시트 ·{" "}
                  {wb.hasMetaSheet ? "스냅샷 내장" : "2-Way 비교"})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={refreshOpenWorkbooks}
              disabled={isLoadingWorkbooks}
              className="px-3 py-1.5 rounded-lg bg-brand-surface-low hover:bg-brand-surface-high border border-brand-outline-variant text-brand-on-surface font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              title="PC에 열려 있는 MS Excel 창 목록과 메모리를 초고속으로 다시 스캔합니다 (편집 중인 셀 자동 커밋 포함)"
            >
              <RefreshCw className={`w-4 h-4 ${isLoadingWorkbooks ? "animate-spin text-brand-primary" : ""}`} />
              <span>열린 엑셀 재스캔</span>
            </button>

            <button
              type="button"
              onClick={handleBrowseLocalExcelFile}
              disabled={isLoadingWorkbooks}
              className="px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              title="엑셀에서 저장(Ctrl+S)한 .xlsx 파일을 직접 선택하여 수정사항을 즉시 불러옵니다"
            >
              <FolderOpen className="w-4 h-4 text-sky-400" />
              <span>수정된 엑셀 파일 직접 선택 (.xlsx)</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xlsm,.xls"
              onChange={handleFileInputChange}
              className="hidden"
            />
          </div>

          <div className="flex items-center gap-3 text-xs text-brand-on-surface-variant">
            {extractedWorkbook?.metaSnapshot?.exportedAt && (
              <span>
                추출 기준시각:{" "}
                <strong className="font-mono tabular-nums text-brand-on-surface">
                  {extractedWorkbook.metaSnapshot.exportedAt.replace("T", " ").slice(0, 19)}
                </strong>
              </span>
            )}
            <button
              type="button"
              onClick={handleResetToCurrentAppBase}
              className="px-3 py-1.5 rounded-md bg-brand-surface-low hover:bg-brand-surface-high border border-brand-outline-variant text-brand-on-surface-variant hover:text-brand-on-surface font-medium transition-colors cursor-pointer whitespace-nowrap"
              title="현재 앱의 최신 상태를 새로운 추출 원본(_APP_META)으로 재설정합니다"
            >
              현재 앱 상태로 기준점 재설정
            </button>
          </div>
        </div>

        {/* 2-1. Guided Explanation & Active Mode Banner */}
        {(() => {
          const selectedWb = openWorkbooks.find((w) => w.name === selectedWorkbookName);
          const isSim = Boolean(selectedWb?.isSimulatedMemory);

          return (
            <div className="px-6 py-2.5 bg-brand-surface-low border-b border-brand-outline-variant flex flex-col md:flex-row md:items-center justify-between gap-2.5 text-[13px]">
              <div className="flex items-center gap-2.5 flex-1">
                {isSim ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 font-bold text-xs shrink-0">
                    <Cpu className="w-3.5 h-3.5 text-amber-400" />
                    <span>가상 시뮬레이터 모드</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold text-xs shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>실제 MS Excel 실시간 메모리 연동</span>
                  </span>
                )}
                <div className="text-brand-on-surface-variant text-[13px] leading-relaxed">
                  {isSim ? (
                    <span>
                      <strong className="text-brand-on-surface font-semibold">[시뮬레이터 동작 중]</strong> 실제 MS Excel에서 수정한 내용을 반영하려면 엑셀 파일을 열어둔 상태에서 상단 <strong className="text-brand-primary">[열린 엑셀 재스캔]</strong> 버튼을 누르고 <strong className="text-emerald-400">🟢 [실제 열린 엑셀]</strong>을 선택하세요.
                    </span>
                  ) : (
                    <span>
                      <strong className="text-brand-on-surface font-semibold">[실제 엑셀 연결 완료]</strong> MS Excel 메모리(RAM)에서 직접 복호화된 데이터를 추출하여 <strong className="text-sky-300">앱 내부 기준 그룹([1] 원본 + [2] 최신값)</strong>과 <strong className="text-emerald-300">[3] 엑셀 수정값</strong>을 대조합니다.
                    </span>
                  )}
                </div>
              </div>
              <div className="shrink-0 flex items-center gap-2 text-xs text-brand-on-surface-variant">
                <span className="bg-brand-surface px-2.5 py-1 rounded border border-brand-outline-variant font-mono font-medium">
                  DRM 우회 방식: Windows pywin32 COM
                </span>
              </div>
            </div>
          );
        })()}

        {/* 2-2. Active Scanning / Analyzing Progress Banner */}
        {isLoadingWorkbooks && (
          <div className="px-6 py-3 bg-brand-primary/15 border-b border-brand-primary/40 flex items-center justify-between gap-3 shrink-0 animate-pulse">
            <div className="flex items-center gap-3">
              <RefreshCw className="w-5 h-5 text-brand-primary animate-spin shrink-0" />
              <div className="text-sm">
                <span className="font-bold text-brand-on-surface">
                  현재 열려 있는 MS Excel 문서를 스캔 및 정밀 분석 중입니다...
                </span>
                <span className="ml-2 text-xs text-brand-on-surface-variant">
                  엑셀 시트 메모리(COM)에서 셀 데이터와 수식·서식을 추출하고 있으니 잠시만 기다려주세요.
                </span>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-md bg-brand-surface text-brand-primary font-mono text-xs font-bold border border-brand-primary/30 shrink-0">
              엑셀 분석 진행 중...
            </span>
          </div>
        )}

        {/* 3. Main Content Body */}
        {viewMode === "simulator" && activeSimSheet ? (
          /* ================= SIMULATOR VIEW: Edit Open Excel Memory Directly ================= */
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-brand-surface-low">
            <div className="px-6 py-3 bg-emerald-950/20 border-b border-brand-outline-variant flex flex-wrap items-center justify-between gap-3 text-[13px]">
              <div className="flex items-center gap-2">
                <span className="font-bold text-emerald-400">
                  [MS Excel COM 메모리 직접 편집 시뮬레이터]
                </span>
                <span className="text-brand-on-surface-variant">
                  셀 값을 수정하거나 배경색·글자색·굵기를 바꾸고 행을 추가/삭제한 뒤{" "}
                  <strong className="text-brand-on-surface">[3-Way 변경점 비교 및 병합]</strong> 탭으로 돌아가면 즉시 검출됩니다.
                </span>
              </div>
              <div className="flex items-center gap-2">
                {extractedWorkbook && extractedWorkbook.sheets.length > 1 && (
                  <select
                    value={simSheetIdx}
                    onChange={(e) => setSimSheetIdx(Number(e.target.value))}
                    className="bg-brand-surface border border-brand-outline-variant rounded-lg px-3 py-1.5 text-[13px] font-semibold text-brand-on-surface cursor-pointer"
                  >
                    {extractedWorkbook.sheets.map((s, idx) => (
                      <option key={s.sheetName} value={idx}>
                        시트: {s.sheetName}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={handleSimAddRow}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>엑셀에 신규 행 추가</span>
                </button>
              </div>
            </div>

            {/* Formatting Toolbar for Selected Cell in Open Excel */}
            <div className="px-6 py-2.5 bg-brand-surface border-b border-brand-outline-variant flex flex-wrap items-center gap-4 text-[13px] shrink-0">
              <span className="font-mono text-xs text-brand-on-surface-variant font-semibold">
                선택된 엑셀 셀: 행 {simSelectedRowIdx + 1}, 열 {simSelectedColIdx + 1}
              </span>

              <div className="flex items-center gap-1.5">
                <Paintbrush className="w-4 h-4 text-brand-on-surface-variant" />
                <span className="text-brand-on-surface-variant">셀 배경색(Interior.Color):</span>
                {PRESET_EXCEL_BG_COLORS.map((c) => (
                  <button
                    key={c.label}
                    type="button"
                    onClick={() =>
                      handleSimUpdateCellStyle(simSelectedRowIdx, simSelectedColIdx, {
                        bgColor: c.hex || undefined,
                      })
                    }
                    className={`px-2.5 py-1 rounded border text-xs font-medium cursor-pointer transition-all ${
                      (activeSimCellStyle.bgColor || "") === c.hex
                        ? "ring-2 ring-brand-primary border-brand-primary font-bold"
                        : "border-brand-outline-variant"
                    }`}
                    style={{
                      backgroundColor: c.hex || "transparent",
                      color: c.hex ? "#0f172a" : undefined,
                    }}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 border-l border-brand-outline-variant pl-3">
                <span className="text-brand-on-surface-variant">글자 서식(Font):</span>
                <button
                  type="button"
                  onClick={() =>
                    handleSimUpdateCellStyle(simSelectedRowIdx, simSelectedColIdx, {
                      strike: !activeSimCellStyle.strike,
                    })
                  }
                  className={`px-2.5 py-1 rounded border text-xs font-bold cursor-pointer line-through ${
                    activeSimCellStyle.strike
                      ? "bg-brand-primary text-white border-brand-primary"
                      : "bg-brand-surface-low border-brand-outline-variant text-brand-on-surface"
                  }`}
                  title="취소선 서식을 토글합니다 (굵기/bold는 서식 차이 비교에서 제외됨)"
                >
                  S 취소선
                </button>
                {PRESET_EXCEL_FONT_COLORS.map((fc) => (
                  <button
                    key={fc.label}
                    type="button"
                    onClick={() =>
                      handleSimUpdateCellStyle(simSelectedRowIdx, simSelectedColIdx, {
                        textColor: fc.hex || undefined,
                      })
                    }
                    className={`px-2.5 py-1 rounded border text-xs font-medium cursor-pointer ${
                      (activeSimCellStyle.textColor || "") === fc.hex
                        ? "ring-1 ring-brand-primary border-brand-primary font-bold"
                        : "border-brand-outline-variant"
                    }`}
                    style={{ color: fc.hex || undefined }}
                  >
                    {fc.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Editable Excel Grid Preview */}
            <div className="flex-1 overflow-auto p-4">
              <div className="border border-brand-outline-variant rounded-lg overflow-hidden bg-brand-surface">
                <table className="w-full border-collapse text-[13px]">
                  <thead>
                    <tr className="bg-brand-surface-high border-b border-brand-outline-variant text-brand-on-surface-variant">
                      <th className="py-2.5 px-2.5 w-14 text-center border-r border-brand-outline-variant font-mono">
                        행
                      </th>
                      {(activeSimSheet.rows[simHeaderRowIdx] || activeSimSheet.rows[0] || []).map(
                        (colHdr, cIdx) => {
                          const upperHdr =
                            simHeaderRowIdx > 0
                              ? activeSimSheet.rows[simHeaderRowIdx - 1]?.[cIdx]
                              : "";
                          const displayHdr = String(colHdr || upperHdr || `열 ${cIdx + 1}`).trim();
                          return (
                            <th
                              key={cIdx}
                              className="py-2.5 px-3 text-left border-r border-brand-outline-variant font-semibold whitespace-nowrap"
                            >
                              {displayHdr}
                            </th>
                          );
                        }
                      )}
                      <th className="py-2.5 px-2.5 w-16 text-center">행 삭제</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-outline-variant/60">
                    {activeSimSheet.rows.slice(simDataStartRowIdx).map((rowCells, idxOffset) => {
                      const actualRowIdx = simDataStartRowIdx + idxOffset;
                      return (
                        <tr
                          key={actualRowIdx}
                          className="hover:bg-brand-surface-high/30 transition-colors"
                        >
                          <td className="py-2 px-2.5 text-center font-mono tabular-nums text-brand-on-surface-variant border-r border-brand-outline-variant bg-brand-surface-low">
                            {actualRowIdx + 1}
                          </td>
                          {rowCells.map((cellVal, cIdx) => {
                            const st =
                              activeSimSheet.cellStyles?.[`${actualRowIdx}_${cIdx}`] || {};
                            const isSelectedCell =
                              simSelectedRowIdx === actualRowIdx && simSelectedColIdx === cIdx;
                            return (
                              <td
                                key={cIdx}
                                onClick={() => {
                                  setSimSelectedRowIdx(actualRowIdx);
                                  setSimSelectedColIdx(cIdx);
                                }}
                                className={`p-0 border-r border-brand-outline-variant ${
                                  isSelectedCell ? "ring-2 ring-inset ring-brand-primary" : ""
                                }`}
                                style={{
                                  backgroundColor: st.bgColor || undefined,
                                }}
                              >
                                <input
                                  type="text"
                                  value={String(cellVal ?? "")}
                                  onChange={(e) =>
                                    handleSimUpdateCell(actualRowIdx, cIdx, e.target.value)
                                  }
                                  className="w-full px-3 py-2 bg-transparent focus:outline-none text-[13px] font-mono tabular-nums"
                                  style={{
                                    color: st.bgColor
                                      ? st.textColor || "#0f172a"
                                      : st.textColor || undefined,
                                    fontWeight: st.bold ? 700 : 400,
                                    textDecoration: st.strike ? "line-through" : undefined,
                                  }}
                                />
                              </td>
                            );
                          })}
                          <td className="py-1.5 px-2 text-center">
                            <button
                              type="button"
                              onClick={() => handleSimDeleteRow(actualRowIdx)}
                              className="p-1.5 rounded hover:bg-rose-500/20 text-brand-on-surface-variant hover:text-rose-400 transition-colors cursor-pointer"
                              title="엑셀에서 이 행 삭제"
                            >
                              <Trash2 className="w-4 h-4 mx-auto" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : (
          /* ================= 3-WAY DIFF & SMART MERGE WORKSPACE ================= */
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {/* 3-1. Summary KPI Filter Bar */}
            <div className="px-6 py-3 bg-brand-surface-low border-b border-brand-outline-variant flex flex-wrap items-center justify-between gap-2.5 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCategoryFilter("ALL")}
                  className={`px-3.5 py-1.5 rounded-lg text-[13px] font-bold transition-colors cursor-pointer flex items-center gap-2 border ${
                    categoryFilter === "ALL"
                      ? "bg-brand-surface-high text-brand-on-surface border-brand-primary"
                      : "bg-brand-surface text-brand-on-surface-variant border-brand-outline-variant hover:text-brand-on-surface"
                  }`}
                >
                  <span>전체 감지 항목</span>
                  <span className="font-mono tabular-nums font-extrabold text-brand-primary">
                    {summaryStats.cleanUpdates +
                      summaryStats.conflicts +
                      summaryStats.formatUpdates +
                      summaryStats.addedRows +
                      summaryStats.deletedRows +
                      summaryStats.appProtected}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setCategoryFilter("CLEAN_UPDATE")}
                  className={`px-3.5 py-1.5 rounded-lg text-[13px] font-bold transition-colors cursor-pointer flex items-center gap-2 border ${
                    categoryFilter === "CLEAN_UPDATE"
                      ? "bg-indigo-500/20 text-indigo-300 border-indigo-500"
                      : "bg-brand-surface text-brand-on-surface-variant border-brand-outline-variant hover:text-brand-on-surface"
                  }`}
                >
                  <span>엑셀 단독 수정 (자동반영)</span>
                  <span className="font-mono tabular-nums font-extrabold text-indigo-400">
                    {summaryStats.cleanUpdates}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setCategoryFilter("CONFLICT")}
                  className={`px-3.5 py-1.5 rounded-lg text-[13px] font-bold transition-colors cursor-pointer flex items-center gap-2 border ${
                    categoryFilter === "CONFLICT"
                      ? "bg-rose-500/20 text-rose-300 border-rose-500"
                      : "bg-brand-surface text-brand-on-surface-variant border-brand-outline-variant hover:text-brand-on-surface"
                  }`}
                >
                  <AlertTriangle className="w-4 h-4 text-rose-400" />
                  <span>다중 사용자 충돌</span>
                  <span className="font-mono tabular-nums font-extrabold text-rose-400">
                    {summaryStats.conflicts}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setCategoryFilter("FORMAT_UPDATE")}
                  className={`px-3.5 py-1.5 rounded-lg text-[13px] font-bold transition-colors cursor-pointer flex items-center gap-2 border ${
                    categoryFilter === "FORMAT_UPDATE"
                      ? "bg-purple-500/20 text-purple-300 border-purple-500"
                      : "bg-brand-surface text-brand-on-surface-variant border-brand-outline-variant hover:text-brand-on-surface"
                  }`}
                >
                  <Paintbrush className="w-4 h-4 text-purple-400" />
                  <span>셀 서식(배경·글자) 변경</span>
                  <span className="font-mono tabular-nums font-extrabold text-purple-400">
                    {summaryStats.formatUpdates}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setCategoryFilter("ADDED_ROW")}
                  className={`px-3.5 py-1.5 rounded-lg text-[13px] font-bold transition-colors cursor-pointer flex items-center gap-2 border ${
                    categoryFilter === "ADDED_ROW"
                      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500"
                      : "bg-brand-surface text-brand-on-surface-variant border-brand-outline-variant hover:text-brand-on-surface"
                  }`}
                >
                  <Plus className="w-4 h-4 text-emerald-400" />
                  <span>신규 추가 행</span>
                  <span className="font-mono tabular-nums font-extrabold text-emerald-400">
                    {summaryStats.addedRows}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setCategoryFilter("DELETED_ROW")}
                  className={`px-3.5 py-1.5 rounded-lg text-[13px] font-bold transition-colors cursor-pointer flex items-center gap-2 border ${
                    categoryFilter === "DELETED_ROW"
                      ? "bg-amber-500/20 text-amber-300 border-amber-500"
                      : "bg-brand-surface text-brand-on-surface-variant border-brand-outline-variant hover:text-brand-on-surface"
                  }`}
                >
                  <Trash2 className="w-4 h-4 text-amber-400" />
                  <span>삭제 감지 행</span>
                  <span className="font-mono tabular-nums font-extrabold text-amber-400">
                    {summaryStats.deletedRows}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setCategoryFilter("APP_PROTECTED")}
                  className={`px-3.5 py-1.5 rounded-lg text-[13px] font-bold transition-colors cursor-pointer flex items-center gap-2 border ${
                    categoryFilter === "APP_PROTECTED"
                      ? "bg-slate-500/20 text-slate-200 border-slate-400"
                      : "bg-brand-surface text-brand-on-surface-variant border-brand-outline-variant hover:text-brand-on-surface"
                  }`}
                  title="엑셀에서는 수정하지 않았으나 앱에서 다른 사용자가 수정한 최신 셀들입니다 (자동으로 앱 최신값이 보존됩니다)"
                >
                  <ShieldCheck className="w-4 h-4 text-sky-400" />
                  <span>타 사용자 수정 보호됨</span>
                  <span className="font-mono tabular-nums font-extrabold text-sky-400">
                    {summaryStats.appProtected}
                  </span>
                </button>
              </div>

              {/* Search Box */}
              <div className="relative min-w-[230px]">
                <Search className="w-4 h-4 text-brand-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ID, 항목명, 변경값 검색..."
                  className="w-full pl-9 pr-3 py-1.5 bg-brand-surface border border-brand-outline-variant rounded-lg text-[13px] text-brand-on-surface focus:outline-none focus:border-brand-primary"
                />
              </div>
            </div>

            {/* 3-2. Multi-Sheet Sub-Tab Filter (Visible when bulk_analysis has 15 sheets) */}
            {sheetTargets.length > 1 && (
              <div className="px-6 py-2.5 bg-brand-surface border-b border-brand-outline-variant flex items-center gap-1.5 overflow-x-auto shrink-0 text-[13px]">
                <span className="text-brand-on-surface-variant font-bold mr-1 whitespace-nowrap">
                  시트 필터:
                </span>
                <button
                  type="button"
                  onClick={() => setActiveSubTabId("ALL")}
                  className={`px-3 py-1.5 rounded-md font-bold whitespace-nowrap cursor-pointer transition-colors ${
                    activeSubTabId === "ALL"
                      ? "bg-brand-primary text-brand-on-primary"
                      : "bg-brand-surface-low text-brand-on-surface-variant hover:text-brand-on-surface"
                  }`}
                >
                  전체 {sheetTargets.length}개 시트 보기
                </button>
                {sheetTargets.map((st) => {
                  const sd = sheetDiffs[st.subTabId];
                  const changeCnt = sd
                    ? sd.cellDiffs.filter((c) => c.category !== "APP_PROTECTED").length +
                      sd.addedRows.length +
                      sd.deletedRows.length
                    : 0;
                  return (
                    <button
                      key={st.subTabId}
                      type="button"
                      onClick={() => setActiveSubTabId(st.subTabId)}
                      className={`px-3 py-1.5 rounded-md font-semibold whitespace-nowrap cursor-pointer transition-colors flex items-center gap-1.5 border ${
                        activeSubTabId === st.subTabId
                          ? "bg-brand-surface-high text-brand-on-surface border-brand-primary font-bold"
                          : changeCnt > 0
                            ? "bg-indigo-500/15 text-indigo-200 border-indigo-500/40"
                            : "bg-brand-surface-low text-brand-on-surface-variant border-transparent hover:text-brand-on-surface"
                      }`}
                    >
                      <span>{st.sheetName}</span>
                      {changeCnt > 0 && (
                        <span className="font-mono tabular-nums text-xs font-extrabold text-indigo-400">
                          ({changeCnt})
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* 3-3. Conflict Batch Action Banner (shown if conflicts > 0) */}
            {summaryStats.conflicts > 0 && (
              <div className="px-6 py-2.5 bg-rose-950/30 border-b border-rose-500/30 flex flex-wrap items-center justify-between gap-2 text-[13px] shrink-0">
                <div className="flex items-center gap-2 text-rose-200">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>
                    앱 내부 사용자와 외부 엑셀 작업자가 동일한 셀을 서로 다르게 수정한{" "}
                    <strong className="font-mono tabular-nums text-rose-400">
                      {summaryStats.conflicts}건
                    </strong>
                    의 동시 수정 충돌이 감지되었습니다.
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleBatchResolveConflicts("excel")}
                    className="px-3 py-1.5 rounded bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 font-bold cursor-pointer transition-colors"
                  >
                    충돌 항목 모두 엑셀 수정값으로 선택
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBatchResolveConflicts("app")}
                    className="px-3 py-1.5 rounded bg-brand-surface hover:bg-brand-surface-high border border-brand-outline-variant text-brand-on-surface font-bold cursor-pointer transition-colors"
                  >
                    충돌 항목 모두 앱 최신값 유지
                  </button>
                </div>
              </div>
            )}

            {/* 3-4. Scrollable 3-Way Comparison List */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5 relative">
              {isLoadingWorkbooks ? (
                <div className="py-20 text-center bg-brand-surface-low border border-brand-primary/35 rounded-xl p-8 flex flex-col items-center justify-center gap-3">
                  <RefreshCw className="w-12 h-12 text-brand-primary animate-spin" />
                  <h3 className="text-base font-bold text-brand-on-surface">
                    열려 있는 엑셀(MS Excel) 문서를 분석 중입니다...
                  </h3>
                  <p className="text-sm text-brand-on-surface-variant max-w-lg mx-auto leading-relaxed">
                    엑셀 COM 메모리에서 시트별 항목, 장비명, 화폐, 단가 및 수식 결과값을 정밀 대조하고 있습니다. 분석이 완료될 때까지 잠시만 기다려주세요.
                  </p>
                </div>
              ) : filteredDiffList.cells.length === 0 &&
                filteredDiffList.additions.length === 0 &&
                filteredDiffList.deletions.length === 0 ? (
                <div className="py-16 text-center bg-brand-surface-low border border-brand-outline-variant rounded-xl p-8">
                  <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto mb-3 opacity-85" />
                  <h3 className="text-base font-bold text-brand-on-surface mb-1.5">
                    현재 조건에서 감지된 불일치·변경사항이 없습니다
                  </h3>
                  <p className="text-sm text-brand-on-surface-variant max-w-xl mx-auto leading-relaxed">
                    앱 내부 기준 그룹([1] 추출 원본 + [2] 앱 최신값)과 [3] 열려 있는 엑셀 파일의 데이터가 완벽하게 일치합니다.
                    엑셀에서 값을 수정하거나 상단의{" "}
                    <strong className="text-emerald-400">[열린 엑셀(COM) 메모리 시뮬레이터]</strong>{" "}
                    버튼을 눌러 변경 검출을 테스트해 보세요.
                  </p>
                </div>
              ) : (
                <>
                  {/* A. Cell Value & Format Diffs Table: Unified App Group ([1]+[2]) vs Excel ([3]) */}
                  {filteredDiffList.cells.length > 0 && (
                    <div className="border border-brand-outline-variant rounded-xl overflow-hidden bg-brand-surface shadow-sm">
                      <div className="px-5 py-3.5 bg-brand-surface-low border-b border-brand-outline-variant flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span className="text-[15px] font-bold text-brand-on-surface">
                            셀 값 및 서식 3-Way 비교 내역 ({filteredDiffList.cells.length}건)
                          </span>
                          <span className="px-2.5 py-0.5 rounded-md bg-sky-500/15 border border-sky-500/30 text-sky-300 text-xs font-semibold">
                            앱 내부 기준 그룹 ([1] 원본 + [2] 최신값) vs [3] 추출된 엑셀 비교·오류 검출
                          </span>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => handleSetAllSelection(false)}
                            className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                            title="분석된 비교 내역의 체크박스를 한 번에 모두 해제(미선택)합니다"
                          >
                            전체 미선택 (선택 해제)
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSetAllSelection(true)}
                            className="px-3 py-1.5 rounded-lg bg-brand-surface hover:bg-brand-surface-high border border-brand-outline-variant text-brand-on-surface text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                            title="반영 가능한 비교 내역을 모두 선택합니다 (수식 보호열·잠금 셀 제외)"
                          >
                            전체 선택
                          </button>
                        </div>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-[13.5px]">
                          <thead>
                            <tr className="bg-brand-surface-low border-b border-brand-outline-variant text-brand-on-surface-variant font-bold">
                              <th className="py-3 px-3.5 w-16 text-center">
                                <div className="flex flex-col items-center gap-1">
                                  <span>반영</span>
                                  <input
                                    type="checkbox"
                                    checked={
                                      filteredDiffList.cells.some(
                                        (c) => c.category !== "APP_PROTECTED" && c.selected
                                      ) &&
                                      filteredDiffList.cells
                                        .filter((c) => c.category !== "APP_PROTECTED" && !c.isFormulaColumn)
                                        .every((c) => c.selected)
                                    }
                                    onChange={(e) => handleSetAllSelection(e.target.checked)}
                                    className="w-4 h-4 rounded border-brand-outline-variant accent-brand-primary cursor-pointer"
                                    title="전체 선택 / 전체 미선택 토글"
                                  />
                                </div>
                              </th>
                              <th className="py-3 px-3.5 w-36">변경 구분</th>
                              <th className="py-3 px-3.5 w-56">항목 및 대상 컬럼</th>
                              <th className="py-3 px-4 min-w-[300px] bg-sky-950/15 border-l border-r border-sky-500/20">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 text-sky-300 font-bold text-[13.5px]">
                                    <span>🛡️</span>
                                    <span>앱 내부 기준 그룹 ([1] 추출 원본 + [2] 앱 최신값)</span>
                                  </span>
                                  <span className="text-[11.5px] font-normal text-sky-200/80">
                                    앱 기준 데이터
                                  </span>
                                </div>
                              </th>
                              <th className="py-3 px-4 min-w-[240px] bg-emerald-950/15 border-r border-emerald-500/20">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 text-emerald-400 font-bold text-[13.5px]">
                                    <span>📗</span>
                                    <span>[3] 추출된 엑셀값 (비교·검출 대상)</span>
                                  </span>
                                  <span className="text-[11.5px] font-normal text-emerald-300/80">
                                    Excel COM 추출
                                  </span>
                                </div>
                              </th>
                              <th className="py-3 px-3.5 w-52">
                                <span className="inline-flex items-center gap-1.5 text-indigo-300 font-bold text-[13.5px]">
                                  <span>🎯</span>
                                  <span>최종 병합 판정</span>
                                </span>
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-brand-outline-variant/60">
                            {filteredDiffList.cells.map((item) => {
                              const isConflict = item.category === "CONFLICT";
                              const isAppProtected = item.category === "APP_PROTECTED";
                              const isFormatOnly = item.category === "FORMAT_UPDATE";
                              const isBaseEqualApp =
                                String(item.baseValue ?? "").trim() ===
                                String(item.appValue ?? "").trim();

                              const cleanRowTitle = String(item.rowTitle ?? "")
                                .replace(/새로 추가된 요구사항 내용을 입력하세요\.?/g, "")
                                .trim();
                              const showRowTitle =
                                cleanRowTitle.length > 0 && cleanRowTitle !== item.rowId;

                              return (
                                <tr
                                  key={item.id}
                                  className={`transition-colors ${
                                    isConflict
                                      ? "bg-rose-950/15 hover:bg-rose-950/25"
                                      : isAppProtected
                                        ? "opacity-80 bg-brand-surface-low/40"
                                        : "hover:bg-brand-surface-high/30"
                                  }`}
                                >
                                  <td className="py-3.5 px-3.5 text-center align-top">
                                    <input
                                      type="checkbox"
                                      checked={item.selected}
                                      disabled={isAppProtected}
                                      onChange={() =>
                                        handleToggleCellDiff(item.subTabId, item.id)
                                      }
                                      className="w-4 h-4 rounded border-brand-outline-variant accent-brand-primary cursor-pointer mt-1"
                                    />
                                  </td>

                                  <td className="py-3.5 px-3.5 align-top">
                                    {item.category === "CLEAN_UPDATE" && (
                                      <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 font-bold text-xs">
                                        엑셀 단독 수정
                                      </span>
                                    )}
                                    {item.category === "CONFLICT" && (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-500/15 border border-rose-500/35 text-rose-300 font-bold text-xs">
                                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                        동시 수정 충돌
                                      </span>
                                    )}
                                    {item.category === "FORMAT_UPDATE" && (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-purple-500/15 border border-purple-500/35 text-purple-300 font-bold text-xs">
                                        <Paintbrush className="w-3.5 h-3.5 shrink-0" />
                                        셀 서식 변경
                                      </span>
                                    )}
                                    {item.category === "APP_PROTECTED" && (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-500/15 border border-sky-500/35 text-sky-300 font-bold text-xs">
                                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                                        앱 수정본 보호
                                      </span>
                                    )}
                                    {item.isFormulaColumn && (
                                      <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-300 font-bold text-[11px]">
                                        <Lock className="w-3 h-3 shrink-0" />
                                        <span>앱 수식 적용열 (수식 보호)</span>
                                      </div>
                                    )}
                                    {sheetTargets.length > 1 && (
                                      <div className="text-xs text-brand-on-surface-variant font-medium mt-1.5">
                                        시트: <strong className="text-brand-on-surface">{item.sheetName}</strong>
                                      </div>
                                    )}
                                    {item.isLockedByOtherUser && (
                                      <div className="mt-1.5 text-xs text-amber-400 flex items-center gap-1 font-bold">
                                        <Lock className="w-3.5 h-3.5" />
                                        <span>{item.lockedByUserName || "타 사용자"} 편집중</span>
                                      </div>
                                    )}
                                  </td>

                                  <td className="py-3.5 px-3.5 align-top">
                                    <div className="text-[13.5px] font-bold text-brand-on-surface break-words leading-snug">
                                      <span className="font-mono font-extrabold text-brand-primary">
                                        {item.rowId}
                                      </span>
                                      {showRowTitle && (
                                        <span className="text-brand-on-surface font-semibold">
                                          , {cleanRowTitle}
                                        </span>
                                      )}
                                    </div>
                                    <div className="mt-1.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-brand-surface-low border border-brand-outline-variant text-xs text-brand-on-surface-variant">
                                      <span>대상열 :</span>
                                      <strong className="text-brand-on-surface font-bold">
                                        {item.colLabel}
                                      </strong>
                                    </div>
                                  </td>

                                  {/* Unified App Baseline Group: [1] Base + [2] Current App */}
                                  <td className="py-3.5 px-4 align-top bg-sky-950/10 border-l border-r border-sky-500/15">
                                    {isBaseEqualApp ? (
                                      <div className="rounded-lg border border-sky-500/25 bg-brand-surface-low/90 p-2.5">
                                        <div className="flex items-center justify-between gap-2 mb-1.5">
                                          <span className="text-[11.5px] font-bold text-sky-300 flex items-center gap-1.5">
                                            <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 font-mono">
                                              [1] 원본 = [2] 최신값
                                            </span>
                                            <span>앱 기준값 (변경 없음)</span>
                                          </span>
                                        </div>
                                        <div className="font-mono tabular-nums text-[14px] font-semibold text-brand-on-surface break-all">
                                          {item.appValue ? (
                                            item.appValue
                                          ) : (
                                            <span className="opacity-45 font-sans text-xs">(빈 값)</span>
                                          )}
                                        </div>
                                      </div>
                                    ) : (
                                      <div className="rounded-lg border border-amber-500/40 bg-amber-950/15 p-2.5 space-y-2">
                                        <div className="flex items-center justify-between gap-2 text-xs">
                                          <span className="font-semibold text-slate-300">
                                            [1] 추출 당시 원본:
                                          </span>
                                          <span className="font-mono tabular-nums text-slate-300 break-all">
                                            {item.baseValue || "(빈 값)"}
                                          </span>
                                        </div>
                                        <div className="pt-1.5 border-t border-amber-500/25">
                                          <div className="text-[11.5px] font-bold text-sky-300 mb-0.5">
                                            [2] 현재 앱 최신값 (앱 내 수정됨):
                                          </div>
                                          <div
                                            className={`font-mono tabular-nums text-[14px] font-bold break-all ${
                                              isConflict && item.conflictChoice === "app"
                                                ? "text-emerald-300"
                                                : "text-sky-200"
                                            }`}
                                          >
                                            {item.appValue || "(빈 값)"}
                                          </div>
                                        </div>
                                      </div>
                                    )}
                                  </td>

                                  {/* 3. Excel COM Extracted Value & Style Preview */}
                                  <td className="py-3.5 px-4 align-top bg-emerald-950/10 border-r border-emerald-500/15">
                                    <div
                                      className={`p-2.5 rounded-lg border ${
                                        item.selected && item.conflictChoice !== "app"
                                          ? "border-emerald-500/60 bg-emerald-500/10"
                                          : "border-brand-outline-variant/70 bg-brand-surface-low/60"
                                      }`}
                                      style={{
                                        backgroundColor: item.excelStyle?.bgColor || undefined,
                                        color: item.excelStyle?.bgColor
                                          ? item.excelStyle?.textColor || "#0f172a"
                                          : item.excelStyle?.textColor || undefined,
                                        fontWeight: item.excelStyle?.bold ? 700 : undefined,
                                        textDecoration: item.excelStyle?.strike
                                          ? "line-through"
                                          : undefined,
                                      }}
                                    >
                                      <div className="flex items-center justify-between gap-2 mb-1">
                                        <span
                                          className="text-[11.5px] font-bold"
                                          style={{
                                            color: item.excelStyle?.bgColor
                                              ? "#0f172a"
                                              : "#34d399",
                                          }}
                                        >
                                          [3] 추출된 엑셀값
                                        </span>
                                      </div>
                                      <div className="font-mono tabular-nums text-[14px] font-bold break-all">
                                        {item.excelValue ? (
                                          item.excelValue
                                        ) : (
                                          <span className="opacity-45 font-sans text-xs">(빈 값)</span>
                                        )}
                                      </div>
                                    </div>
                                    {(item.hasStyleChange || isFormatOnly) && item.excelStyle && (
                                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-brand-on-surface-variant font-sans">
                                        {item.excelStyle.bgColor && (
                                          <span className="inline-flex items-center gap-1">
                                            <span
                                              className="w-3 h-3 rounded-xs border border-black/20"
                                              style={{ backgroundColor: item.excelStyle.bgColor }}
                                            />
                                            배경 {item.excelStyle.bgColor}
                                          </span>
                                        )}
                                        {item.excelStyle.textColor && (
                                          <span>· 글자색 {item.excelStyle.textColor}</span>
                                        )}
                                        {item.excelStyle.strike && <span>· 취소선</span>}
                                      </div>
                                    )}
                                  </td>

                                  {/* 4. Resolution Action */}
                                  <td className="py-3.5 px-3.5 align-top">
                                    {isConflict ? (
                                      <div className="flex flex-col gap-2">
                                        <div className="flex items-center gap-1.5">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleChangeConflictChoice(
                                                item.subTabId,
                                                item.id,
                                                "excel"
                                              )
                                            }
                                            className={`flex-1 px-2.5 py-1.5 rounded text-xs font-bold border cursor-pointer transition-colors ${
                                              item.conflictChoice === "excel"
                                                ? "bg-indigo-600 text-white border-indigo-500"
                                                : "bg-brand-surface-low text-brand-on-surface-variant border-brand-outline-variant"
                                            }`}
                                          >
                                            [3] 엑셀값 적용
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleChangeConflictChoice(
                                                item.subTabId,
                                                item.id,
                                                "app"
                                              )
                                            }
                                            className={`flex-1 px-2.5 py-1.5 rounded text-xs font-bold border cursor-pointer transition-colors ${
                                              item.conflictChoice === "app"
                                                ? "bg-emerald-600 text-white border-emerald-500"
                                                : "bg-brand-surface-low text-brand-on-surface-variant border-brand-outline-variant"
                                            }`}
                                          >
                                            [2] 앱값 유지
                                          </button>
                                        </div>
                                        <input
                                          type="text"
                                          placeholder="직접 병합 텍스트 입력..."
                                          value={
                                            item.conflictChoice === "custom"
                                              ? item.customMergedValue || ""
                                              : ""
                                          }
                                          onChange={(e) =>
                                            handleChangeConflictChoice(
                                              item.subTabId,
                                              item.id,
                                              "custom",
                                              e.target.value
                                            )
                                          }
                                          className="w-full px-2.5 py-1.5 bg-brand-surface-low border border-brand-outline-variant rounded text-xs text-brand-on-surface focus:outline-none focus:border-brand-primary"
                                        />
                                      </div>
                                    ) : isAppProtected ? (
                                      <span className="text-xs font-semibold text-sky-400">
                                        앱 최신값 자동 유지 (무손실)
                                      </span>
                                    ) : (
                                      <div className="flex flex-col gap-1">
                                        <span
                                          className={`text-xs font-bold ${
                                            item.selected
                                              ? "text-emerald-400"
                                              : item.isFormulaColumn
                                                ? "text-amber-300"
                                                : "text-brand-on-surface-variant"
                                          }`}
                                        >
                                          {item.selected
                                            ? "✓ [3] 엑셀 수정값 반영"
                                            : item.isFormulaColumn
                                              ? "🔒 앱 수식 유지 (기본 미선택)"
                                              : "반영 제외됨 (앱 기준 유지)"}
                                        </span>
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* B. Newly Added Rows in Excel */}
                  {filteredDiffList.additions.length > 0 && (
                    <div className="border border-emerald-500/30 rounded-xl overflow-hidden bg-brand-surface">
                      <div className="px-5 py-3 bg-emerald-950/20 border-b border-emerald-500/30 flex items-center justify-between text-sm font-bold text-emerald-300">
                        <span>엑셀에서 새로 추가된 신규 행 ({filteredDiffList.additions.length}건)</span>
                        <span className="text-xs font-normal text-brand-on-surface-variant">
                          체크된 행은 앱 스프레드시트 하단에 신규 항목으로 등록됩니다.
                        </span>
                      </div>
                      <div className="divide-y divide-brand-outline-variant/60">
                        {filteredDiffList.additions.map((add) => (
                          <div
                            key={add.id}
                            className="px-5 py-3 flex items-center justify-between gap-4 text-[13.5px] hover:bg-brand-surface-high/30"
                          >
                            <div className="flex items-center gap-3">
                              <input
                                type="checkbox"
                                checked={add.selected}
                                onChange={() => handleToggleAddedRow(add.subTabId, add.id)}
                                className="w-4 h-4 rounded accent-emerald-500 cursor-pointer"
                              />
                              <div>
                                <div className="flex items-center gap-2.5">
                                  <span className="font-mono font-bold text-emerald-400">
                                    {add.newRequirement.id}
                                  </span>
                                  <span className="font-semibold text-brand-on-surface">
                                    {add.previewTitle}
                                  </span>
                                  <span className="text-xs text-brand-on-surface-variant">
                                    · 시트: {add.sheetName} (엑셀 {add.excelRowIndex}행)
                                  </span>
                                </div>
                              </div>
                            </div>
                            <span className="text-xs text-emerald-400 font-bold">
                              {add.selected ? "신규 추가 예정" : "추가 제외"}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* C. Deleted Rows in Excel (with Multi-User Safety Guard) */}
                  {filteredDiffList.deletions.length > 0 && (
                    <div className="border border-amber-500/30 rounded-xl overflow-hidden bg-brand-surface">
                      <div className="px-5 py-3 bg-amber-950/20 border-b border-amber-500/30 flex items-center justify-between text-sm font-bold text-amber-300">
                        <span>엑셀에서 삭제 감지된 행 ({filteredDiffList.deletions.length}건)</span>
                        <span className="text-xs font-normal text-brand-on-surface-variant">
                          앱에서 타 사용자가 수정한 이력이 있는 행은 안전을 위해 기본적으로 삭제 체크가 해제되어 있습니다.
                        </span>
                      </div>
                      <div className="divide-y divide-brand-outline-variant/60">
                        {filteredDiffList.deletions.map((del) => (
                          <div
                            key={del.id}
                            className="px-5 py-3 flex items-center justify-between gap-4 text-[13.5px] hover:bg-brand-surface-high/30"
                          >
                            <div className="flex items-center gap-3">
                              <input
                                type="checkbox"
                                checked={del.selected}
                                onChange={() => handleToggleDeletedRow(del.subTabId, del.id)}
                                className="w-4 h-4 rounded accent-amber-500 cursor-pointer"
                              />
                              <div>
                                <div className="flex items-center gap-2.5">
                                  <span className="font-mono font-bold text-amber-400">
                                    {del.rowId}
                                  </span>
                                  {del.rowTitle && del.rowTitle !== del.rowId && (
                                    <span className="font-semibold text-brand-on-surface">
                                      {del.rowTitle}
                                    </span>
                                  )}
                                  <span className="text-xs text-brand-on-surface-variant">
                                    · 시트: {del.sheetName}
                                  </span>
                                </div>
                                {del.modifiedInAppSinceBase && (
                                  <div className="text-xs text-rose-400 font-semibold mt-1 flex items-center gap-1">
                                    <AlertTriangle className="w-4 h-4" />
                                    <span>
                                      주의: 엑셀 추출 이후 앱에서 다른 사용자가 [{del.modifiedFieldsInApp.join(", ")}] 열을 수정했습니다 (삭제 보류 권장)
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>
                            <span
                              className={`text-xs font-bold ${
                                del.selected ? "text-rose-400" : "text-brand-on-surface-variant"
                              }`}
                            >
                              {del.selected ? "앱에서 삭제 반영" : "삭제 안 함 (앱에 보존)"}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* 4. Footer Action Bar */}
        <div className="px-6 py-4 bg-brand-surface-low border-t border-brand-outline-variant flex flex-wrap items-center justify-between gap-4 shrink-0">
          <div className="text-[13px] text-brand-on-surface-variant flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              다중 사용자 & 수식 보호 가드 작동 중: 엑셀 미수정 셀과 앱 수식 적용열은 안전하게 보호됩니다.
            </span>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => handleSetAllSelection(false)}
              className="px-3.5 py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-[13px] font-bold text-rose-200 transition-colors cursor-pointer"
              title="선택된 모든 항목을 일괄 해제(전체 미선택)합니다"
            >
              전체 미선택
            </button>
            <button
              type="button"
              onClick={() => handleSetAllSelection(true)}
              className="px-3.5 py-2 rounded-lg bg-brand-surface hover:bg-brand-surface-high border border-brand-outline-variant text-[13px] font-semibold text-brand-on-surface transition-colors cursor-pointer"
              title="반영 가능한 항목을 일괄 전체 선택합니다"
            >
              전체 선택
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-brand-surface hover:bg-brand-surface-high border border-brand-outline-variant text-[13px] font-semibold text-brand-on-surface transition-colors cursor-pointer"
            >
              닫기
            </button>
            <button
              type="button"
              onClick={handleFinalApplyMerge}
              disabled={summaryStats.selectedActionCount === 0}
              className={`px-5 py-2 rounded-lg text-[13px] font-bold flex items-center gap-2 transition-all cursor-pointer ${
                summaryStats.selectedActionCount > 0
                  ? "bg-brand-primary hover:opacity-95 text-brand-on-primary shadow-md"
                  : "bg-brand-surface-highest text-brand-on-surface-variant cursor-not-allowed border border-brand-outline-variant"
              }`}
            >
              <Check className="w-4 h-4" />
              <span>
                선택 항목 앱에 병합 반영 ({summaryStats.selectedActionCount}건)
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
