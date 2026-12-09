/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Ship,
  Plus,
  Trash2,
  Download,
  Maximize2,
  Minimize2,
  Sparkles,
  Grid,
  CheckCircle2,
  AlertTriangle,
  Crosshair,
  Sliders,
  Upload,
  Lock,
  Compass,
  Link2,
  ChevronRight,
  ChevronLeft,
  Move,
  Table2,
  RefreshCw,
  ArrowUp,
  ArrowDown,
  Eye,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useIsLightMode, getContrastFgForBg } from '../../utils/themeColorAdapter';
import {
  PocketPlanStore,
  PocketPlanSheet,
  PocketPlanBox,
  PocketPlanCategory,
  PocketPlanSpecItem,
  ParticularRowItem,
  POCKET_CATEGORY_META,
  HIGHLIGHT_BADGE_META,
  SHIP_INFO_LINKABLE_FIELDS,
  resolvePocketCategoryPalette,
} from './pocketPlanTypes';
import {
  loadPocketPlanStore,
  savePocketPlanStore,
  compactPocketPlanStoreForServerJson,
  acquirePocketPlanBoxLock,
  releasePocketPlanBoxLock,
  exportPocketPlanToHighResPng,
  getDefaultParticularRowsForLng,
  uploadPocketPlanImage,
  resolvePocketPlanImageUrl,
} from './pocketPlanStorage';
import {
  runDesignAndInfoAuditAgent,
  applyDesignAndKeyInfoOptimization,
  runLayoutOptimizerAgent,
  applyAutoPerimeterSnap,
  runSpecCompletenessAgent,
  runCrossTabMatchingAgent,
  applyCrossTabSync,
  getShipInfoProjectsList,
  runBriefingStoryboardAgent,
  TWENTY_POINT_DESIGN_AUDIT_ITEMS,
} from './pocketPlanAgents';

export interface PocketPlanDashboardProps {
  tabId?: string;
  dbPath?: string;
  tabDataMap?: Record<string, any>;
  currentUser: { id: string; name: string; department?: string };
  activeLocks?: Record<string, any>;
  isLightTheme?: boolean;
  showToast?: (message: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  addToast?: (message: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  serverPocketPlanStore?: PocketPlanStore | null;
  onSyncServerPocketPlanStore?: (store: PocketPlanStore) => void;
}

type AgentTabId = 'design' | 'layout' | 'completeness' | 'matching' | 'storyboard';

export const PocketPlanDashboard: React.FC<PocketPlanDashboardProps> = ({
  dbPath,
  tabDataMap,
  currentUser,
  activeLocks = {},
  isLightTheme: isLightThemeProp,
  showToast,
  addToast,
  serverPocketPlanStore,
  onSyncServerPocketPlanStore,
}) => {
  const isLightModeActive = useIsLightMode();
  const isLightTheme = isLightThemeProp ?? isLightModeActive;
  const notify = showToast || addToast;

  const [store, setStore] = useState<PocketPlanStore | null>(null);
  const [selectedBoxId, setSelectedBoxId] = useState<string | null>(null);
  const [hoveredBoxId, setHoveredBoxId] = useState<string | null>(null);
  const [activeCategoryFilter, setActiveCategoryFilter] = useState<PocketPlanCategory | 'ALL'>('ALL');
  const [isBriefingMode, setIsBriefingMode] = useState<boolean>(false);
  const [briefingStepIdx, setBriefingStepIdx] = useState<number>(0);
  const [showRightPanel, setShowRightPanel] = useState<boolean>(true);
  const [rightPanelMode, setRightPanelMode] = useState<'inspector' | 'particulars' | 'agent'>('inspector');
  const [activeAgentTab, setActiveAgentTab] = useState<AgentTabId>('design');
  const [isExportingPng, setIsExportingPng] = useState<boolean>(false);
  const [showParticularsTable, setShowParticularsTable] = useState<boolean>(true);
  const [showTwentyAuditModal, setShowTwentyAuditModal] = useState<boolean>(false);
  const [auditCategoryFilter, setAuditCategoryFilter] = useState<string>('ALL');

  // Available projects from 호선기본정보 (ship_info)
  const shipProjects = useMemo(() => getShipInfoProjectsList(tabDataMap), [tabDataMap]);

  // Context Menu State (Right-click on ISO Canvas)
  const [contextMenu, setContextMenu] = useState<{
    visible: boolean;
    canvasXPercent: number;
    canvasYPercent: number;
    clientX: number;
    clientY: number;
  } | null>(null);

  // Target Placement Mode (Click on Ship to add new target anchor for a box)
  const [placingTargetForBoxId, setPlacingTargetForBoxId] = useState<string | null>(null);

  // Dragging State for Box or Target Pin
  const [dragState, setDragState] = useState<{
    type: 'box' | 'target';
    boxId: string;
    targetId?: string;
    startClientX: number;
    startClientY: number;
    initialXPercent: number;
    initialYPercent: number;
  } | null>(null);

  // Real-time Pixel Measurement State for 1:1 SVG-to-DOM Synchronization
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const boxRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: 1440,
    height: 860,
  });
  const [boxDimensions, setBoxDimensions] = useState<Record<string, { width: number; height: number }>>({});

  const lastExternalServerPocketSigRef = useRef<string>('');

  // Load initial Pocket Plan store (Server JSON embedded store takes priority over localStorage)
  useEffect(() => {
    let mounted = true;
    loadPocketPlanStore(dbPath, serverPocketPlanStore).then((loaded) => {
      if (mounted) {
        setStore(loaded);
        lastExternalServerPocketSigRef.current = `${loaded.version}_${loaded.sheets.length}`;
        const firstSheet = loaded.sheets.find((s) => s.id === loaded.activeSheetId) || loaded.sheets[0];
        if (firstSheet && firstSheet.boxes.length > 0) {
          setSelectedBoxId(firstSheet.boxes[0].id);
        }
        if (!serverPocketPlanStore && onSyncServerPocketPlanStore) {
          onSyncServerPocketPlanStore(compactPocketPlanStoreForServerJson(loaded));
        }
      }
    });
    return () => {
      mounted = false;
    };
  }, [dbPath]);

  // Sync when Server/Backup JSON is loaded externally
  useEffect(() => {
    if (!serverPocketPlanStore || !Array.isArray(serverPocketPlanStore.sheets) || serverPocketPlanStore.sheets.length === 0) {
      return;
    }
    const extSig = `${serverPocketPlanStore.version}_${serverPocketPlanStore.sheets.length}`;
    if (extSig === lastExternalServerPocketSigRef.current) return;
    lastExternalServerPocketSigRef.current = extSig;
    loadPocketPlanStore(dbPath, serverPocketPlanStore).then((loaded) => {
      setStore(loaded);
    });
  }, [serverPocketPlanStore, dbPath]);

  const activeSheet: PocketPlanSheet | undefined = useMemo(() => {
    if (!store) return undefined;
    return store.sheets.find((s) => s.id === store.activeSheetId) || store.sheets[0];
  }, [store]);

  const selectedBox: PocketPlanBox | undefined = useMemo(() => {
    if (!activeSheet || !selectedBoxId) return undefined;
    return activeSheet.boxes.find((b) => b.id === selectedBoxId);
  }, [activeSheet, selectedBoxId]);

  const activeSheetRef = useRef<PocketPlanSheet | undefined>(activeSheet);
  const boxDimensionsRef = useRef<Record<string, { width: number; height: number }>>(boxDimensions);
  useEffect(() => {
    activeSheetRef.current = activeSheet;
  }, [activeSheet]);
  useEffect(() => {
    boxDimensionsRef.current = boxDimensions;
  }, [boxDimensions]);

  // Measure canvas pixel size and box DOM dimensions via ResizeObserver for 0.0px flush leader lines
  // Uses refs so the callback identity stays stable and ResizeObserver is never torn down/recreated on every mousemove or keystroke
  const measureCanvasAndBoxes = useCallback(() => {
    if (canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setCanvasSize((prev) =>
          Math.abs(prev.width - rect.width) > 0.5 || Math.abs(prev.height - rect.height) > 0.5
            ? { width: rect.width, height: rect.height }
            : prev
        );
      }
    }
    const currentSheet = activeSheetRef.current;
    if (currentSheet && Array.isArray(currentSheet.boxes)) {
      const nextDims: Record<string, { width: number; height: number }> = {};
      let changed = false;
      currentSheet.boxes.forEach((b) => {
        const el = boxRefs.current[b.id];
        if (el) {
          const w = el.offsetWidth;
          const h = el.offsetHeight;
          nextDims[b.id] = { width: w, height: h };
          const prev = boxDimensionsRef.current[b.id];
          if (!prev || Math.abs(prev.width - w) > 0.5 || Math.abs(prev.height - h) > 0.5) {
            changed = true;
          }
        }
      });
      if (changed) {
        setBoxDimensions((prev) => ({ ...prev, ...nextDims }));
      }
    }
  }, []);

  useEffect(() => {
    measureCanvasAndBoxes();
    const ro = new ResizeObserver(() => {
      measureCanvasAndBoxes();
    });
    if (canvasRef.current) {
      ro.observe(canvasRef.current);
    }
    Object.values(boxRefs.current).forEach((el) => {
      if (el) ro.observe(el);
    });
    window.addEventListener('resize', measureCanvasAndBoxes);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measureCanvasAndBoxes);
    };
  }, [measureCanvasAndBoxes, activeSheet?.id, activeSheet?.boxes.length, isBriefingMode, showRightPanel]);

  // Acquire/release cell-level lock when selectedBoxId changes
  useEffect(() => {
    if (!selectedBoxId) return;
    acquirePocketPlanBoxLock(selectedBoxId, currentUser, dbPath);
    return () => {
      releasePocketPlanBoxLock(selectedBoxId, currentUser, dbPath);
    };
  }, [selectedBoxId, currentUser, dbPath]);

  const saveDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingStoreToSaveRef = useRef<PocketPlanStore | null>(null);
  const latestStoreRef = useRef<PocketPlanStore | null>(null);

  useEffect(() => {
    latestStoreRef.current = store;
  }, [store]);

  useEffect(() => {
    return () => {
      if (saveDebounceTimerRef.current) {
        clearTimeout(saveDebounceTimerRef.current);
        saveDebounceTimerRef.current = null;
      }
      if (pendingStoreToSaveRef.current) {
        const finalStore = pendingStoreToSaveRef.current;
        pendingStoreToSaveRef.current = null;
        savePocketPlanStore(finalStore, dbPath, 0).catch(() => {});
      }
    };
  }, [dbPath]);

  // Persist helper (updates React state immediately in 0ms and coalesces heavy disk/IDB writes)
  const updateActiveSheet = useCallback(
    async (updater: (sheet: PocketPlanSheet) => PocketPlanSheet, toastMsg?: string) => {
      const currentStore = latestStoreRef.current || store;
      if (!currentStore || !activeSheet) return;
      const updatedSheet = updater(activeSheet);
      const nextStore: PocketPlanStore = {
        ...currentStore,
        version: Math.max(Date.now(), (currentStore.version || 1) + 1),
        sheets: currentStore.sheets.map((s) => (s.id === activeSheet.id ? updatedSheet : s)),
      };
      latestStoreRef.current = nextStore;
      setStore(nextStore);
      pendingStoreToSaveRef.current = nextStore;

      if (toastMsg) {
        notify?.(toastMsg, 'success');
      }

      if (saveDebounceTimerRef.current) {
        clearTimeout(saveDebounceTimerRef.current);
      }

      const runSave = async (storeToPersist: PocketPlanStore) => {
        pendingStoreToSaveRef.current = null;
        lastExternalServerPocketSigRef.current = `${storeToPersist.version}_${storeToPersist.sheets.length}`;
        onSyncServerPocketPlanStore?.(compactPocketPlanStoreForServerJson(storeToPersist));
        const res = await savePocketPlanStore(storeToPersist, dbPath, 0);
        if (res.conflict) {
          notify?.('다른 사용자가 POCKET PLAN을 수정했습니다. 최신 데이터를 다시 불러옵니다.', 'warning');
          const reloaded = await loadPocketPlanStore(dbPath, serverPocketPlanStore);
          latestStoreRef.current = reloaded;
          setStore(reloaded);
          return;
        }
        if (res.version) {
          setStore((prev) => {
            if (!prev) return prev;
            const next = { ...prev, version: Math.max(prev.version || 0, res.version) };
            latestStoreRef.current = next;
            return next;
          });
        }
      };

      if (toastMsg) {
        await runSave(nextStore);
      } else {
        saveDebounceTimerRef.current = setTimeout(() => {
          saveDebounceTimerRef.current = null;
          runSave(nextStore);
        }, 380);
      }
    },
    [store, activeSheet, dbPath, notify, onSyncServerPocketPlanStore, serverPocketPlanStore]
  );

  // Sync Top-Left Particulars Table with selected ShipInfo Project (본함 데이터 연동)
  const handleSyncWithShipInfoProject = (projectId: string) => {
    if (!activeSheet) return;
    const targetProj = shipProjects.find((p) => p.id === projectId) || shipProjects[0];
    if (!targetProj) return;

    updateActiveSheet(
      (sheet) => applyCrossTabSync(sheet, tabDataMap, targetProj.id),
      `호선기본정보 [${targetProj.title}] 본함 제원과 동기화되었습니다.`
    );
  };

  // Add a new row to Top-Left Principal Particulars Table
  const handleAddParticularRow = (shipInfoColId?: string) => {
    if (!activeSheet) return;
    const linkedProj =
      shipProjects.find((p) => p.id === activeSheet.linkedShipInfoProjectId) || shipProjects[0];

    let newLabel = '신규 제원 항목';
    let newValue = '-';
    let newUnit = '';

    if (shipInfoColId) {
      const fieldMeta = SHIP_INFO_LINKABLE_FIELDS.find((f) => f.colId === shipInfoColId);
      if (fieldMeta) {
        newLabel = fieldMeta.label;
        newUnit = fieldMeta.unit;
      }
      if (linkedProj && linkedProj.customColumns[shipInfoColId]) {
        newValue = String(linkedProj.customColumns[shipInfoColId]);
      }
    }

    const newRow: ParticularRowItem = {
      id: `pr-${Date.now()}`,
      label: newLabel,
      value: newValue,
      unit: newUnit,
      shipInfoColId,
    };

    updateActiveSheet(
      (sheet) => ({
        ...sheet,
        particularRows: [...(sheet.particularRows || []), newRow],
      }),
      '좌측 상단 주요 제원 표에 새 행이 추가되었습니다.'
    );
  };

  const handleUpdateParticularRow = (rowId: string, patch: Partial<ParticularRowItem>) => {
    if (!activeSheet) return;
    const linkedProj =
      shipProjects.find((p) => p.id === activeSheet.linkedShipInfoProjectId) || shipProjects[0];

    updateActiveSheet((sheet) => ({
      ...sheet,
      particularRows: (sheet.particularRows || []).map((r) => {
        if (r.id !== rowId) return r;
        const updated = { ...r, ...patch };
        if (patch.shipInfoColId && linkedProj) {
          const meta = SHIP_INFO_LINKABLE_FIELDS.find((f) => f.colId === patch.shipInfoColId);
          if (meta) {
            updated.label = meta.label;
            updated.unit = meta.unit;
          }
          if (linkedProj.customColumns[patch.shipInfoColId]) {
            updated.value = String(linkedProj.customColumns[patch.shipInfoColId]);
          }
        }
        return updated;
      }),
    }));
  };

  const handleMoveParticularRow = (idx: number, direction: 'up' | 'down') => {
    if (!activeSheet) return;
    const rows = [...(activeSheet.particularRows || [])];
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= rows.length) return;
    const temp = rows[idx];
    rows[idx] = rows[targetIdx];
    rows[targetIdx] = temp;
    updateActiveSheet((sheet) => ({ ...sheet, particularRows: rows }));
  };

  const handleDeleteParticularRow = (rowId: string) => {
    if (!activeSheet) return;
    updateActiveSheet((sheet) => ({
      ...sheet,
      particularRows: (sheet.particularRows || []).filter((r) => r.id !== rowId),
    }));
  };

  // Mouse Move / Mouse Up for smooth zero-lag dragging of Boxes & Target Pins
  useEffect(() => {
    if (!dragState || !activeSheet) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (!canvasRef.current) return;
      const rect = canvasRef.current.getBoundingClientRect();
      const dxPercent = ((e.clientX - dragState.startClientX) / rect.width) * 100;
      const dyPercent = ((e.clientY - dragState.startClientY) / rect.height) * 100;

      // Measure actual box size in percent so it never overflows the right/bottom edges
      const boxEl = boxRefs.current[dragState.boxId];
      const boxWPercent = boxEl ? (boxEl.offsetWidth / rect.width) * 100 : 18;
      const boxHPercent = boxEl ? (boxEl.offsetHeight / rect.height) * 100 : 14;

      const nextX = Math.max(
        1.0,
        Math.min(dragState.type === 'box' ? 99.0 - boxWPercent : 98.5, dragState.initialXPercent + dxPercent)
      );
      const nextY = Math.max(
        1.5,
        Math.min(dragState.type === 'box' ? 98.5 - boxHPercent : 98.0, dragState.initialYPercent + dyPercent)
      );

      setStore((prev) => {
        if (!prev) return prev;
        const nextStore: PocketPlanStore = {
          ...prev,
          version: Math.max(Date.now(), (prev.version || 1) + 1),
          sheets: prev.sheets.map((sheet) => {
            if (sheet.id !== activeSheet.id) return sheet;
            return {
              ...sheet,
              boxes: sheet.boxes.map((box) => {
                if (box.id !== dragState.boxId) return box;
                if (dragState.type === 'box') {
                  const dockZone =
                    nextY < 20
                      ? 'top'
                      : nextY > 68
                      ? 'bottom'
                      : nextX < 25
                      ? 'left'
                      : nextX > 68
                      ? 'right'
                      : 'free';
                  return {
                    ...box,
                    dockZone,
                    position: {
                      ...box.position,
                      x: Number(nextX.toFixed(2)),
                      y: Number(nextY.toFixed(2)),
                    },
                  };
                } else {
                  return {
                    ...box,
                    targets: box.targets.map((t) =>
                      t.id === dragState.targetId
                        ? { ...t, x: Number(nextX.toFixed(2)), y: Number(nextY.toFixed(2)) }
                        : t
                    ),
                  };
                }
              }),
            };
          }),
        };
        latestStoreRef.current = nextStore;
        pendingStoreToSaveRef.current = nextStore;
        return nextStore;
      });
    };

    const handleMouseUp = () => {
      const storeToSave = latestStoreRef.current || pendingStoreToSaveRef.current;
      if (storeToSave) {
        pendingStoreToSaveRef.current = null;
        lastExternalServerPocketSigRef.current = `${storeToSave.version}_${storeToSave.sheets.length}`;
        onSyncServerPocketPlanStore?.(compactPocketPlanStoreForServerJson(storeToSave));
        savePocketPlanStore(storeToSave, dbPath, 0).then((res) => {
          if (res?.version) {
            setStore((prev) => {
              if (!prev) return prev;
              const next = { ...prev, version: Math.max(prev.version || 0, res.version) };
              latestStoreRef.current = next;
              return next;
            });
          }
        });
      }
      setDragState(null);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [dragState, activeSheet, dbPath]);

  // Right-click handler on ISO canvas
  const handleCanvasContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!canvasRef.current || isBriefingMode) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const canvasXPercent = Math.max(2, Math.min(82, ((e.clientX - rect.left) / rect.width) * 100));
    const canvasYPercent = Math.max(3, Math.min(84, ((e.clientY - rect.top) / rect.height) * 100));

    setContextMenu({
      visible: true,
      canvasXPercent: Number(canvasXPercent.toFixed(1)),
      canvasYPercent: Number(canvasYPercent.toFixed(1)),
      clientX: e.clientX,
      clientY: e.clientY,
    });
  };

  // Click on canvas (closes context menu or places a new target point on the ship)
  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (contextMenu?.visible) {
      setContextMenu(null);
    }
    if (placingTargetForBoxId && canvasRef.current && activeSheet) {
      const rect = canvasRef.current.getBoundingClientRect();
      const rawX = ((e.clientX - rect.left) / rect.width) * 100;
      const rawY = ((e.clientY - rect.top) / rect.height) * 100;
      const scaleRatio = (activeSheet.imageScale || 92) / 92;
      const tx = Math.max(3, Math.min(97, 50 + (rawX - 50) / scaleRatio));
      const ty = Math.max(3, Math.min(97, 50 + (rawY - 50) / scaleRatio));
      const targetBoxId = placingTargetForBoxId;

      updateActiveSheet(
        (sheet) => ({
          ...sheet,
          boxes: sheet.boxes.map((box) => {
            if (box.id !== targetBoxId) return box;
            const newTarget = {
              id: `t-${Date.now()}`,
              label: `연결점 #${box.targets.length + 1}`,
              x: Number(tx.toFixed(1)),
              y: Number(ty.toFixed(1)),
              leaderStyle: 'cad' as const,
              shoulderLength: 26,
            };
            return {
              ...box,
              targets: [...box.targets, newTarget],
            };
          }),
        }),
        '선박에 새로운 미니멀 지시선 연결 포인트가 추가되었습니다.'
      );
      setPlacingTargetForBoxId(null);
    }
  };

  // Create a new equipment box at right-click position
  const handleCreateBoxAtContext = (category: PocketPlanCategory) => {
    if (!contextMenu || !activeSheet) return;
    const catMeta = POCKET_CATEGORY_META[category];
    const nextIndex =
      activeSheet.boxes.reduce((max, b) => Math.max(max, b.indexNumber), 0) + 1;

    let boxX = contextMenu.canvasXPercent;
    let boxY = contextMenu.canvasYPercent;
    if (boxX < 21 && boxY < 48) {
      boxX = 23.0;
    }

    const targetX = Math.max(25, Math.min(75, boxX < 50 ? boxX + 16 : boxX - 14));
    const targetY = Math.max(34, Math.min(64, boxY < 50 ? boxY + 24 : boxY - 22));

    const newBox: PocketPlanBox = {
      id: `pp-box-${Date.now()}`,
      indexNumber: nextIndex,
      title: `신규 ${catMeta.shortLabel} 장비`,
      subtitle: catMeta.engLabel,
      category,
      dockZone: boxY < 22 ? 'top' : boxY > 68 ? 'bottom' : boxX < 22 ? 'left' : 'right',
      position: {
        x: boxX,
        y: boxY,
        width: 255,
      },
      targets: [
        {
          id: `t-${Date.now()}`,
          label: 'Target',
          x: Number(targetX.toFixed(1)),
          y: Number(targetY.toFixed(1)),
          leaderStyle: 'cad',
          shoulderLength: 26,
        },
      ],
      specs: [
        { id: `sp-${Date.now()}-1`, label: '핵심사양', value: '표준 적용', unit: '' },
        { id: `sp-${Date.now()}-2`, label: '용량/규격', value: '100', unit: 'kW' },
      ],
      summary: '우클릭으로 생성된 장비 핵심 카드입니다.',
      highlightBadge: 'CORE_TECH',
      style: {
        accentColor: catMeta.color,
        bgOpacity: 0.96,
        fontSize: 'lg',
      },
    };

    updateActiveSheet(
      (sheet) => ({
        ...sheet,
        boxes: [...sheet.boxes, newBox],
      }),
      `[${newBox.title}] 입체형 장비 박스가 생성되었습니다.`
    );
    setSelectedBoxId(newBox.id);
    setRightPanelMode('inspector');
    setContextMenu(null);
  };

  const handleDeleteBox = (boxId: string) => {
    if (!activeSheet) return;
    updateActiveSheet((sheet) => {
      const filtered = sheet.boxes
        .filter((b) => b.id !== boxId)
        .map((b, idx) => ({ ...b, indexNumber: idx + 1 }));
      return {
        ...sheet,
        boxes: filtered,
      };
    }, '장비 박스가 삭제되었습니다.');
    if (selectedBoxId === boxId) {
      setSelectedBoxId(null);
    }
  };

  // Upload custom ISO Rendering Image (Multi-Layer Persistence: Session + IndexedDB + Shared Folder + Server)
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeSheet) return;
    try {
      const uploaded = await uploadPocketPlanImage(activeSheet.id, file, dbPath);
      await updateActiveSheet(
        (sheet) => ({
          ...sheet,
          imageUrl: uploaded.imageUrl,
          sharedDataUrl: uploaded.sharedDataUrl || sheet.sharedDataUrl,
          filePath: uploaded.filePath,
          fileSize: uploaded.fileSize,
          fileName: uploaded.fileName,
          uploadedAt: uploaded.uploadedAt,
        }),
        `ISO 렌더링 이미지(${file.name})가 영구 저장 및 동기화되었습니다.`
      );
    } catch (err) {
      console.error('PocketPlan image upload error:', err);
      notify?.('이미지 업로드 중 오류가 발생했습니다.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  // Run Specialized Analysis Agents
  const designAuditResult = useMemo(() => {
    if (!activeSheet) return null;
    return runDesignAndInfoAuditAgent(activeSheet);
  }, [activeSheet]);

  const layoutAuditResult = useMemo(() => {
    if (!activeSheet) return null;
    return runLayoutOptimizerAgent(activeSheet);
  }, [activeSheet]);

  const completenessResult = useMemo(() => {
    if (!activeSheet) return null;
    return runSpecCompletenessAgent(activeSheet);
  }, [activeSheet]);

  const matchingResult = useMemo(() => {
    if (!activeSheet) return null;
    return runCrossTabMatchingAgent(activeSheet, tabDataMap);
  }, [activeSheet, tabDataMap]);

  const storyboardReport = useMemo(() => {
    if (!activeSheet) return null;
    return runBriefingStoryboardAgent(activeSheet);
  }, [activeSheet]);

  const storyboardSteps = storyboardReport?.steps || [];

  // Execute One-Click Design & Key Info Optimization Agent
  const handleApplyDesignOptimization = () => {
    if (!activeSheet) return;
    updateActiveSheet(
      (sheet) => applyDesignAndKeyInfoOptimization(sheet, tabDataMap),
      '전문 디자인 AGENT 20대 개선안(4방향 도킹 소켓·입체 슬롯·KEY 정보 압축)이 일괄 적용되었습니다.'
    );
  };

  // Execute Auto-Perimeter Snap (Agent 1)
  const handleAutoSnapLayout = () => {
    if (!activeSheet) return;
    updateActiveSheet(
      (sheet) => applyAutoPerimeterSnap(sheet),
      '레이아웃 최적화 AGENT가 좌측 상단 제원 표 보호 및 외곽 정렬·지시선 교차 방지를 완료했습니다.'
    );
  };

  // Apply Cross-Tab Data Match (Agent 3)
  const handleApplyCrossTabMatches = () => {
    if (!activeSheet) return;
    updateActiveSheet(
      (sheet) => applyCrossTabSync(sheet, tabDataMap, sheet.linkedShipInfoProjectId),
      '호선기본정보 본함 제원 및 타 탭 연동 데이터가 동기화되었습니다.'
    );
  };

  // Add Missing Recommended Equipment Box (Agent 2)
  const handleAddRecommendedBox = (
    recTitle: string,
    recCat: PocketPlanCategory,
    defaultSpecs: { label: string; value: string; unit?: string }[]
  ) => {
    if (!activeSheet) return;
    const catMeta = POCKET_CATEGORY_META[recCat];
    const nextIndex = activeSheet.boxes.reduce((max, b) => Math.max(max, b.indexNumber), 0) + 1;
    const newBox: PocketPlanBox = {
      id: `pp-box-${Date.now()}`,
      indexNumber: nextIndex,
      title: recTitle,
      subtitle: catMeta.shortLabel,
      category: recCat,
      dockZone: 'bottom',
      position: { x: 46, y: 76, width: 255 },
      targets: [
        { id: `t-${Date.now()}`, label: recTitle, x: 52, y: 50, leaderStyle: 'cad', shoulderLength: 26 },
      ],
      specs: defaultSpecs.map((s, i) => ({
        id: `sp-${Date.now()}-${i}`,
        label: s.label,
        value: s.value,
        unit: s.unit,
      })),
      summary: `${recTitle} 핵심 사양`,
      highlightBadge: 'CORE_TECH',
      style: { accentColor: catMeta.color, bgOpacity: 0.96, fontSize: 'lg' },
    };
    updateActiveSheet(
      (sheet) => ({
        ...sheet,
        boxes: [...sheet.boxes, newBox],
      }),
      `누락 검증 AGENT가 [${recTitle}] 박스를 추가했습니다.`
    );
    setSelectedBoxId(newBox.id);
  };

  const visibleBoxes = useMemo(() => {
    if (!activeSheet) return [];
    if (activeCategoryFilter === 'ALL') return activeSheet.boxes;
    return activeSheet.boxes.filter((b) => b.category === activeCategoryFilter);
  }, [activeSheet, activeCategoryFilter]);

  const filteredTwentyAuditItems = useMemo(() => {
    if (auditCategoryFilter === 'ALL') return TWENTY_POINT_DESIGN_AUDIT_ITEMS;
    return TWENTY_POINT_DESIGN_AUDIT_ITEMS.filter((item) => item.category === auditCategoryFilter);
  }, [auditCategoryFilter]);

  if (!store || !activeSheet) {
    return (
      <div
        data-ui-v2="pocket-plan-dashboard"
        className="flex-1 flex items-center justify-center type-body font-semibold bg-[var(--surface-canvas)] text-[var(--fg-secondary)]"
      >
        POCKET PLAN 데이터를 불러오는 중입니다...
      </div>
    );
  }

  const particularRows = activeSheet.particularRows || getDefaultParticularRowsForLng();
  // Scale factor for target points so zooming the vessel keeps target pins anchored to the exact ship equipment
  const vesselScaleRatio = (activeSheet.imageScale || 92) / 92;

  return (
    <div
      data-ui-v2="pocket-plan-dashboard"
      className={`flex-1 flex flex-col h-full overflow-hidden select-none ${
        isBriefingMode ? 'fixed inset-0 z-50' : ''
      } bg-[var(--surface-canvas)] text-[var(--fg-primary)]`}
    >
      {/* 1. Top Executive Command & Action Bar */}
      <div className="h-13 px-4 border-b border-[var(--border-default)] bg-[var(--surface-default)] flex items-center justify-between shrink-0 transition-colors">
        {/* Left: Vessel Selector & Active Sheet Title */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-md border border-accent/40 bg-[var(--accent-soft)] text-[var(--accent)] type-body font-bold tracking-wide shadow-2xs">
            <Ship className="w-4 h-4 text-[var(--accent)]" />
            <span>POCKET PLAN</span>
          </div>

          <select
            value={activeSheet.id}
            onChange={(e) => {
              const nextId = e.target.value;
              setStore((prev) => (prev ? { ...prev, activeSheetId: nextId } : prev));
              const nextSheet = store.sheets.find((s) => s.id === nextId);
              if (nextSheet?.boxes[0]) setSelectedBoxId(nextSheet.boxes[0].id);
            }}
            className="type-body font-bold px-3 py-1.5 rounded-md border border-[var(--border-default)] bg-[var(--surface-subtle)] text-[var(--fg-primary)] hover:border-[var(--accent)] outline-none transition-colors cursor-pointer"
          >
            {store.sheets.map((s) => (
              <option
                key={s.id}
                value={s.id}
                className="bg-[var(--surface-default)] text-[var(--fg-primary)]"
              >
                {s.title}
              </option>
            ))}
          </select>

          {/* Category Filter Tabs */}
          <div className="hidden xl:flex items-center gap-1.5 ml-1 pl-3 border-l border-[var(--border-default)]">
            <button
              onClick={() => setActiveCategoryFilter('ALL')}
              className={`px-3 py-1.5 type-body font-bold rounded-md transition-colors tabular-nums ${
                activeCategoryFilter === 'ALL'
                  ? 'bg-[var(--accent)] text-[var(--accent-on)] shadow-2xs'
                  : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)] hover:bg-[var(--surface-subtle)]'
              }`}
            >
              전체 ({activeSheet.boxes.length})
            </button>
            {(Object.keys(POCKET_CATEGORY_META) as PocketPlanCategory[]).map((cat) => {
              const meta = POCKET_CATEGORY_META[cat];
              const count = activeSheet.boxes.filter((b) => b.category === cat).length;
              const isCatActive = activeCategoryFilter === cat;
              const dotColor = isLightTheme ? meta.lightColor : meta.color;
              return (
                <button
                  key={cat}
                  onClick={() => setActiveCategoryFilter(cat)}
                  style={
                    isCatActive && isLightTheme
                      ? {
                          backgroundColor: meta.lightBadgeBg,
                          borderColor: meta.lightColor,
                          color: meta.lightTextColor,
                        }
                      : undefined
                  }
                  className={`px-2.5 py-1.5 type-body font-bold rounded-md flex items-center gap-1.5 border transition-colors ${
                    isCatActive
                      ? isLightTheme
                        ? 'shadow-2xs'
                        : 'bg-[var(--surface-subtle)] text-[var(--fg-primary)] border-[var(--border-strong)]'
                      : 'border-transparent text-[var(--fg-secondary)] hover:text-[var(--fg-primary)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: dotColor }}
                  />
                  <span>{meta.shortLabel}</span>
                  <span className="type-caption opacity-80 font-mono tabular-nums">{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Quick Tools, 20-Point Design Audit Modal, Snap, PNG Export, Briefing Mode */}
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.svg"
            onChange={handleImageUpload}
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-1.5 rounded-md type-body font-bold border border-[var(--border-default)] bg-[var(--surface-subtle)] text-[var(--fg-primary)] hover:bg-[var(--surface-default)] hover:border-[var(--border-strong)] flex items-center gap-1.5 transition-colors"
            title="사용자 정의 ISO VIEW 렌더링 이미지 업로드"
          >
            <Upload className="w-4 h-4 text-[var(--accent)]" />
            <span className="hidden md:inline">ISO 이미지 교체</span>
          </button>

          <button
            onClick={() => setShowParticularsTable((prev) => !prev)}
            className={`px-3 py-1.5 rounded-md type-body font-bold border flex items-center gap-1.5 transition-colors ${
              showParticularsTable
                ? 'border-accent/50 bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-default)] bg-[var(--surface-subtle)] text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
            }`}
            title="좌측 상단 독립 제원 표 표시/숨김"
          >
            <Table2 className="w-4 h-4" />
            <span className="hidden md:inline">좌상단 제원표</span>
          </button>

          <button
            onClick={() => setShowTwentyAuditModal(true)}
            className="px-3 py-1.5 rounded-md type-body font-bold border border-accent/50 bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-accent/20 flex items-center gap-1.5 transition-all shadow-2xs"
            title="전문 디자인 AGENT 20대 문제점 진단 및 해결 내역 보기"
          >
            <ShieldCheck className="w-4 h-4 text-[var(--accent)]" />
            <span>디자인 AGENT 20대 개선안</span>
          </button>

          <button
            onClick={handleAutoSnapLayout}
            className="px-3 py-1.5 rounded-md type-body font-bold border border-[var(--status-success-border)] bg-[var(--status-success-soft-bg)] text-[var(--status-success-fg)] hover:opacity-90 flex items-center gap-1.5 transition-colors"
            title="지시선 교차 방지 및 상하좌우 외곽 자동 정렬 (좌상단 제원표 보호)"
          >
            <Compass className="w-4 h-4 text-[var(--status-success-fg)]" />
            <span className="hidden lg:inline">외곽 자동정렬</span>
          </button>

          <button
            onClick={() =>
              updateActiveSheet((s) => ({ ...s, showGrid: !s.showGrid }))
            }
            className={`p-1.5 rounded-md border type-body transition-colors ${
              activeSheet.showGrid
                ? 'border-accent/50 bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-default)] bg-[var(--surface-subtle)] text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
            }`}
            title="배경 그리드 표시/숨김"
          >
            <Grid className="w-4 h-4" />
          </button>

          <button
            disabled={isExportingPng}
            onClick={async () => {
              setIsExportingPng(true);
              try {
                await exportPocketPlanToHighResPng(activeSheet, isLightTheme);
                notify?.('고해상도(2560×1600) POCKET PLAN 브로슈어 PNG가 저장되었습니다.', 'success');
              } finally {
                setIsExportingPng(false);
              }
            }}
            className="px-3 py-1.5 rounded-md type-body font-bold border border-accent/40 bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-accent/20 flex items-center gap-1.5 transition-colors"
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">PNG 출력</span>
          </button>

          <button
            onClick={() => {
              setIsBriefingMode((prev) => !prev);
              setBriefingStepIdx(0);
            }}
            className={`px-3 py-1.5 rounded-md type-body font-bold border flex items-center gap-1.5 transition-colors ${
              isBriefingMode
                ? 'border-[var(--status-warning-fg)] bg-[var(--status-warning-fg)] text-[var(--surface-canvas)]'
                : 'border-[var(--status-warning-border)] bg-[var(--status-warning-soft-bg)] text-[var(--status-warning-fg)] hover:opacity-90'
            }`}
          >
            {isBriefingMode ? (
              <>
                <Minimize2 className="w-4 h-4" />
                <span>브리핑 종료</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-4 h-4" />
                <span className="hidden sm:inline">브리핑 모드</span>
              </>
            )}
          </button>

          <button
            onClick={() => setShowRightPanel((prev) => !prev)}
            className="p-1.5 rounded-md border border-[var(--border-default)] bg-[var(--surface-subtle)] text-[var(--fg-secondary)] hover:bg-[var(--surface-default)] hover:text-[var(--fg-primary)] transition-colors"
            title="우측 편집/AGENT 패널 토글"
          >
            {showRightPanel ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* 2. Main Interactive Workspace (ISO View Canvas + Right Inspector/Agent Drawer) */}
      <div className="flex-1 flex min-h-0 relative overflow-hidden">
        {/* Center Interactive ISO Canvas */}
        <div
          ref={canvasRef}
          onContextMenu={handleCanvasContextMenu}
          onClick={handleCanvasClick}
          className="flex-1 relative overflow-hidden cursor-crosshair select-none bg-[var(--surface-canvas)]"
          style={{
            backgroundImage: activeSheet.showGrid
              ? isLightTheme
                ? 'radial-gradient(circle, rgba(100,116,139,0.28) 1px, transparent 1px), linear-gradient(to right, rgba(148,163,184,0.26) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.26) 1px, transparent 1px)'
                : 'radial-gradient(circle, rgba(56,189,248,0.16) 1px, transparent 1px), linear-gradient(to right, rgba(30,41,59,0.42) 1px, transparent 1px), linear-gradient(to bottom, rgba(30,41,59,0.42) 1px, transparent 1px)'
              : undefined,
            backgroundSize: '24px 24px, 96px 96px, 96px 96px',
          }}
        >
          {/* Ambient Studio / Blueprint Vignette */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background: isLightTheme
                ? 'radial-gradient(ellipse at 54% 48%, rgba(255, 255, 255, 0.72) 0%, rgba(241, 245, 249, 0.25) 58%, rgba(203, 213, 225, 0.45) 100%)'
                : 'radial-gradient(ellipse at 54% 50%, rgba(14, 116, 144, 0.12) 0%, rgba(5, 9, 18, 0.68) 88%)',
            }}
          />

          {/* Target Placement Active Banner */}
          {placingTargetForBoxId && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-lg bg-[var(--status-warning-fg)] text-[var(--surface-canvas)] font-bold type-grid-cell shadow-xl flex items-center gap-2 animate-pulse">
              <Crosshair className="w-4 h-4" />
              <span>선박 위에서 새 지시선을 연결할 목표 지점을 클릭하세요</span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setPlacingTargetForBoxId(null);
                }}
                className="ml-2 px-2 py-0.5 rounded bg-[var(--surface-default)] text-[var(--status-warning-fg)] type-caption"
              >
                취소
              </button>
            </div>
          )}

          {/* =====================================================================
              TOP-LEFT INDEPENDENT PRINCIPAL PARTICULARS TABLE (행방향 추가 & 본함 연동)
             ===================================================================== */}
          {showParticularsTable && (
            <div
              onClick={(e) => e.stopPropagation()}
              onContextMenu={(e) => e.stopPropagation()}
              className="absolute left-3.5 top-3.5 z-30 w-[315px] rounded-xl overflow-hidden transition-all bg-surface/95 border-[1.8px] border-[var(--accent)] text-[var(--fg-primary)]"
              style={{
                boxShadow: isLightTheme
                  ? '0 16px 36px -8px rgba(15, 23, 42, 0.15), 0 4px 12px -2px rgba(2, 132, 199, 0.10)'
                  : '0 20px 44px -8px rgba(0, 0, 0, 0.88), 0 0 24px -4px rgba(56, 189, 248, 0.28)',
                backdropFilter: 'blur(16px)',
              }}
            >
              {/* Top 3D Metallic Bevel Highlight */}
              <div className="h-[3.5px] w-full bg-[var(--accent)]" />

              {/* Table Header */}
              <div className="px-3.5 py-2.5 border-b border-[var(--border-default)] bg-[var(--accent-soft)] flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-1.5">
                    <Table2 className="w-4 h-4 text-[var(--accent)]" />
                    <span className="type-caption font-bold tracking-wider uppercase text-[var(--accent)]">
                      PRINCIPAL PARTICULARS
                    </span>
                  </div>
                  <h3 className="type-section-title font-bold tracking-tight mt-0.5 leading-tight text-[var(--fg-primary)]">
                    본함 주요 제원 요약표
                  </h3>
                </div>
                {!isBriefingMode && (
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => {
                        setShowRightPanel(true);
                        setRightPanelMode('particulars');
                      }}
                      className="px-2.5 py-1 rounded border border-accent/40 bg-[var(--surface-default)] hover:bg-[var(--accent-soft)] text-[var(--accent)] type-caption font-bold flex items-center gap-1 transition-colors shadow-2xs"
                      title="제원 행 추가 및 호선기본정보 연동 설정"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>행 편집</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Linked Hull Info Sub-bar */}
              <div className="px-3.5 py-1.5 border-b border-[var(--border-default)] bg-[var(--surface-subtle)] flex items-center justify-between type-caption">
                <span className="font-bold flex items-center gap-1 text-[var(--fg-secondary)]">
                  <Link2 className="w-3.5 h-3.5 text-[var(--status-success-fg)]" />
                  호선연동:
                </span>
                <select
                  value={activeSheet.linkedShipInfoProjectId || 'PROJ-002'}
                  onChange={(e) => handleSyncWithShipInfoProject(e.target.value)}
                  className="bg-transparent font-bold outline-none cursor-pointer text-right max-w-[190px] truncate text-[var(--status-success-fg)]"
                  title="호선기본정보 탭의 프로젝트 선택 시 제원 자동 동기화"
                >
                  {shipProjects.map((proj) => (
                    <option
                      key={proj.id}
                      value={proj.id}
                      className="bg-[var(--surface-default)] text-[var(--fg-primary)]"
                    >
                      {proj.title}
                    </option>
                  ))}
                </select>
              </div>

              {/* Row-by-Row Particulars Table Body */}
              <div className="divide-y divide-[var(--border-default)] max-h-[370px] overflow-y-auto">
                {particularRows.map((row) => (
                  <div
                    key={row.id}
                    className="px-3.5 py-2 flex items-center justify-between gap-2 transition-colors hover:bg-[var(--surface-subtle)]"
                  >
                    <span className="type-body font-bold truncate text-[var(--fg-secondary)]">
                      {row.label}
                    </span>
                    <span className="type-body font-bold font-mono num-cell tracking-tight shrink-0 text-[var(--fg-primary)]">
                      {row.value}
                      {row.unit ? (
                        <span className="type-caption font-bold ml-1 text-[var(--accent)]">
                          {row.unit}
                        </span>
                      ) : null}
                    </span>
                  </div>
                ))}
              </div>

              {/* Quick Row Add Footer */}
              {!isBriefingMode && (
                <div className="px-3.5 py-2 border-t border-[var(--border-default)] bg-[var(--surface-subtle)] flex items-center justify-between">
                  <button
                    onClick={() => handleAddParticularRow('spec_7')}
                    className="type-caption font-bold flex items-center gap-1 transition-colors text-[var(--accent)] hover:opacity-85"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>제원 행 추가</span>
                  </button>
                  <button
                    onClick={() =>
                      handleSyncWithShipInfoProject(activeSheet.linkedShipInfoProjectId || 'PROJ-002')
                    }
                    className="type-caption font-bold flex items-center gap-1 transition-colors text-[var(--status-success-fg)] hover:opacity-85"
                    title="호선기본정보 본함 값으로 즉시 재동기화"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>본함 동기화</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Central ISO Vessel Rendering Image */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none p-6">
            <img
              key={activeSheet.id}
              src={activeSheet.imageUrl || activeSheet.sharedDataUrl}
              alt={activeSheet.title}
              onError={(e) => {
                const imgEl = e.currentTarget;
                const step = Number(imgEl.dataset.fallbackStep || '0');
                if (step >= 2) return;
                imgEl.dataset.fallbackStep = String(step + 1);
                resolvePocketPlanImageUrl(activeSheet, dbPath).then((url) => {
                  if (step === 0 && url && imgEl.getAttribute('src') !== url) {
                    imgEl.src = url;
                  } else if (
                    activeSheet.sharedDataUrl &&
                    imgEl.getAttribute('src') !== activeSheet.sharedDataUrl
                  ) {
                    imgEl.src = activeSheet.sharedDataUrl;
                  }
                });
              }}
              style={{
                width: `${activeSheet.imageScale || 92}%`,
                height: `${activeSheet.imageScale || 92}%`,
                objectFit: 'contain',
              }}
              className={`select-none ${
                isLightTheme
                  ? 'drop-shadow-[0_18px_34px_rgba(15,23,42,0.22)]'
                  : 'drop-shadow-[0_28px_50px_rgba(0,0,0,0.85)]'
              }`}
              draggable={false}
            />
          </div>

          {/* =====================================================================
              1:1 PIXEL-ACCURATE SVG LEADER LINE LAYER
             ===================================================================== */}
          <svg
            viewBox={`0 0 ${canvasSize.width} ${canvasSize.height}`}
            className="absolute inset-0 w-full h-full pointer-events-none z-10"
          >
            <defs>
              <filter id="leaderGlowLuxury" x="-25%" y="-25%" width="150%" height="150%">
                <feGaussianBlur stdDeviation="2.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {visibleBoxes.map((box) => {
              const catPalette = resolvePocketCategoryPalette(box.category, isLightTheme);
              const catColor = isLightTheme
                ? catPalette.accent
                : box.style?.accentColor || catPalette.accent;
              const isSelected = selectedBoxId === box.id;
              const isHovered = hoveredBoxId === box.id;
              const isActive = isSelected || isHovered;

              // Exact pixel position and DOM size of the Callout Box
              const bx = (box.position.x / 100) * canvasSize.width;
              const by = (box.position.y / 100) * canvasSize.height;
              const measured = boxDimensions[box.id];
              const bw = measured ? measured.width : box.position.width || 255;
              const bh = measured ? measured.height : 84 + (box.specs?.length || 2) * 38;

              const boxCenterX = bx + bw / 2;
              const boxCenterY = by + bh / 2;
              const totalTargets = box.targets.length;

              return (
                <g key={`leaders-${box.id}`}>
                  {box.targets.map((target, tIdx) => {
                    // Scale target position around canvas center (50%, 50%) when vessel imageScale changes
                    const scaledTargetXPercent = 50 + (target.x - 50) * vesselScaleRatio;
                    const scaledTargetYPercent = 50 + (target.y - 50) * vesselScaleRatio;
                    const tx = (scaledTargetXPercent / 100) * canvasSize.width;
                    const ty = (scaledTargetYPercent / 100) * canvasSize.height;

                    const dx = tx - boxCenterX;
                    const dy = ty - boxCenterY;
                    const fanOffset = (tIdx - (totalTargets - 1) / 2) * 18;

                    // 4-Way Smart Port Selection (Top, Bottom, Left, Right)
                    const normX = Math.abs(dx) / Math.max(1, bw * 0.55);
                    const normY = Math.abs(dy) / Math.max(1, bh * 0.55);
                    const useVerticalPort = normY > normX * 1.15;

                    let portX = boxCenterX;
                    let portY = boxCenterY;
                    let kneeX = boxCenterX;
                    let kneeY = boxCenterY;

                    if (useVerticalPort) {
                      const isBottom = dy >= 0;
                      portX = Math.min(bx + bw - 24, Math.max(bx + 24, boxCenterX + fanOffset));
                      portY = isBottom ? by + bh : by;
                      const rawShoulder = target.shoulderLength || 24;
                      const distToTargetY = Math.abs(ty - portY);
                      const adaptiveShoulder = Math.min(rawShoulder, Math.max(10, distToTargetY * 0.42));
                      kneeX = portX;
                      kneeY = portY + (isBottom ? 1 : -1) * adaptiveShoulder;
                    } else {
                      const isRight = dx >= 0;
                      portX = isRight ? bx + bw : bx;
                      portY = Math.min(by + bh - 20, Math.max(by + 28, boxCenterY + fanOffset));
                      const rawShoulder = target.shoulderLength || 26;
                      const distToTargetX = Math.abs(tx - portX);
                      const adaptiveShoulder = Math.min(rawShoulder, Math.max(10, distToTargetX * 0.42));
                      kneeX = portX + (isRight ? 1 : -1) * adaptiveShoulder;
                      kneeY = portY;
                    }

                    let pointsAttr = `${portX},${portY} ${kneeX},${kneeY} ${tx},${ty}`;
                    if (target.leaderStyle === 'straight') {
                      pointsAttr = `${portX},${portY} ${tx},${ty}`;
                    } else if (target.leaderStyle === 'elbow') {
                      pointsAttr = useVerticalPort
                        ? `${portX},${portY} ${portX},${ty} ${tx},${ty}`
                        : `${portX},${portY} ${tx},${portY} ${tx},${ty}`;
                    }

                    const jointX =
                      target.leaderStyle === 'elbow'
                        ? useVerticalPort
                          ? portX
                          : tx
                        : kneeX;
                    const jointY =
                      target.leaderStyle === 'elbow'
                        ? useVerticalPort
                          ? ty
                          : portY
                        : kneeY;

                    return (
                      <g key={target.id}>
                        {/* 1) Outer Casing Line for Contrast Over Canvas & Ship Deck */}
                        <polyline
                          points={pointsAttr}
                          fill="none"
                          stroke="var(--surface-default)"
                          strokeWidth={isActive ? 5.8 : 4.5}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />

                        {/* 2) Luminous / High-Contrast Main Accent CAD Line */}
                        <polyline
                          points={pointsAttr}
                          fill="none"
                          stroke={catColor}
                          strokeWidth={isActive ? 3.0 : 2.2}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          filter={isActive && !isLightTheme ? 'url(#leaderGlowLuxury)' : undefined}
                        />

                        {/* 3) Animated Specular Core Line when Active/Selected */}
                        {isActive && (
                          <polyline
                            points={pointsAttr}
                            fill="none"
                            stroke="var(--fg-primary)"
                            strokeWidth={1.1}
                            strokeDasharray="6 6"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            opacity={0.9}
                          />
                        )}

                        {/* 4) 3D Metallic Connector Socket Flange on Box Border (0.0px Flush Lock) */}
                        <circle
                          cx={portX}
                          cy={portY}
                          r={isActive ? 5.6 : 4.6}
                          fill="var(--surface-default)"
                          stroke={catColor}
                          strokeWidth={2.3}
                        />
                        <circle
                          cx={portX}
                          cy={portY}
                          r={1.9}
                          fill={isLightTheme ? catColor : 'var(--fg-primary)'}
                        />

                        {/* 5) Precision CAD Knee Joint Ring */}
                        {target.leaderStyle !== 'straight' && (
                          <circle
                            cx={jointX}
                            cy={jointY}
                            r={isActive ? 3.6 : 2.8}
                            fill="var(--surface-default)"
                            stroke={catColor}
                            strokeWidth={1.9}
                          />
                        )}
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </svg>

          {/* =====================================================================
              MINIMALIST NUMBERLESS SHIP CONNECTION POINTS (선박 타겟 포인트)
             ===================================================================== */}
          {visibleBoxes.map((box) => {
            const catPalette = resolvePocketCategoryPalette(box.category, isLightTheme);
            const catColor = isLightTheme
              ? catPalette.accent
              : box.style?.accentColor || catPalette.accent;
            const isSelected = selectedBoxId === box.id;
            const isHovered = hoveredBoxId === box.id;
            const isActive = isSelected || isHovered;

            return box.targets.map((target) => {
              const scaledTargetXPercent = 50 + (target.x - 50) * vesselScaleRatio;
              const scaledTargetYPercent = 50 + (target.y - 50) * vesselScaleRatio;
              const isDraggingThisTarget =
                dragState?.type === 'target' && dragState.targetId === target.id;

              return (
                <div
                  key={target.id}
                  onMouseEnter={() => setHoveredBoxId(box.id)}
                  onMouseLeave={() => setHoveredBoxId(null)}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    if (isBriefingMode) return;
                    setSelectedBoxId(box.id);
                    setDragState({
                      type: 'target',
                      boxId: box.id,
                      targetId: target.id,
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      initialXPercent: target.x,
                      initialYPercent: target.y,
                    });
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedBoxId(box.id);
                  }}
                  style={{
                    left: `${scaledTargetXPercent}%`,
                    top: `${scaledTargetYPercent}%`,
                  }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 z-20 group cursor-grab active:cursor-grabbing ${
                    isDraggingThisTarget ? 'transition-none scale-125' : 'transition-transform duration-150 hover:scale-125'
                  }`}
                  title={`${box.title} 연결점 (드래그하여 선박 내 위치 이동)`}
                >
                  {/* Subtle Ambient Pulse on Active Box */}
                  {isActive && (
                    <span
                      className="absolute -inset-2 rounded-full animate-ping opacity-35 pointer-events-none"
                      style={{ backgroundColor: catColor }}
                    />
                  )}
                  {/* Minimalist Precision Outer Micro-Ring + Inner Pinpoint Core (NO Numbers) */}
                  <div
                    className="w-4 h-4 rounded-full flex items-center justify-center backdrop-blur-xs bg-surface/90"
                    style={{
                      border: `2px solid ${catColor}`,
                      boxShadow: isActive
                        ? `0 0 14px ${catColor}, 0 2px 6px rgba(15,23,42,0.45)`
                        : `0 2px 6px rgba(0,0,0,0.65)`,
                    }}
                  >
                    <div
                      className="w-1.5 h-1.5 rounded-full"
                      style={{
                        backgroundColor: catColor,
                        boxShadow: `0 0 6px ${catColor}`,
                      }}
                    />
                  </div>
                </div>
              );
            });
          })}

          {/* =====================================================================
              3D VOLUMETRIC CALLOUT BOXES (입체감/볼륨감 UI 컴포넌트 & KEY 정보 전용)
             ===================================================================== */}
          {visibleBoxes.map((box) => {
            const catMeta = POCKET_CATEGORY_META[box.category] || POCKET_CATEGORY_META.hull;
            const catPalette = resolvePocketCategoryPalette(box.category, isLightTheme);
            const accent = isLightTheme
              ? catPalette.accent
              : box.style?.accentColor || catPalette.accent;
            const textInk = isLightTheme ? catPalette.textInk : accent;
            const isSelected = selectedBoxId === box.id;
            const isHovered = hoveredBoxId === box.id;
            const isDraggingThisBox = dragState?.type === 'box' && dragState.boxId === box.id;
            const lockKey = `pocket_plan_${box.id}`;
            const lockInfo = activeLocks[lockKey];
            const isLockedByOther = lockInfo && lockInfo.userId !== currentUser.id;
            const badgeMeta =
              box.highlightBadge && box.highlightBadge !== 'NONE'
                ? HIGHLIGHT_BADGE_META[box.highlightBadge]
                : null;

            return (
              <div
                key={box.id}
                ref={(el) => {
                  boxRefs.current[box.id] = el;
                }}
                onMouseEnter={() => setHoveredBoxId(box.id)}
                onMouseLeave={() => setHoveredBoxId(null)}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  if (isBriefingMode || isLockedByOther) return;
                  setSelectedBoxId(box.id);
                  setDragState({
                    type: 'box',
                    boxId: box.id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    initialXPercent: box.position.x,
                    initialYPercent: box.position.y,
                  });
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedBoxId(box.id);
                }}
                style={{
                  left: `${box.position.x}%`,
                  top: `${box.position.y}%`,
                  width: `${Math.max(265, box.position.width || 275)}px`,
                  borderColor: isSelected ? accent : catPalette.borderIdle,
                  boxShadow: isLightTheme
                    ? isSelected
                      ? `0 20px 38px -8px rgba(15, 23, 42, 0.20), 0 0 0 3px ${accent}26`
                      : isHovered
                      ? `0 16px 32px -6px rgba(15, 23, 42, 0.16), 0 0 0 2px ${accent}1c`
                      : '0 12px 28px -6px rgba(15, 23, 42, 0.13), 0 3px 8px -2px rgba(15, 23, 42, 0.07)'
                    : isSelected
                    ? `0 24px 48px -10px rgba(0, 0, 0, 0.92), 0 0 28px -2px ${accent}55, inset 0 1px 1px 0 rgba(255, 255, 255, 0.35), inset 0 -2px 6px rgba(0, 0, 0, 0.65)`
                    : isHovered
                    ? `0 20px 38px -10px rgba(0, 0, 0, 0.88), 0 0 18px -4px ${accent}40, inset 0 1px 1px 0 rgba(255, 255, 255, 0.25)`
                    : '0 18px 36px -8px rgba(0, 0, 0, 0.86), 0 4px 12px rgba(0, 0, 0, 0.65), inset 0 1px 1px 0 rgba(255, 255, 255, 0.2), inset 0 -2px 5px rgba(0, 0, 0, 0.55)',
                }}
                className={`absolute z-20 rounded-xl border-[1.8px] overflow-hidden cursor-grab active:cursor-grabbing bg-[var(--surface-default)] text-[var(--fg-primary)] ${
                  isDraggingThisBox ? 'transition-none z-30' : 'transition-shadow duration-150'
                } ${isSelected ? 'z-30' : 'hover:z-30'}`}
              >
                {/* Top 3D Specular Metallic Reflection Bar */}
                <div
                  className="h-[3.5px] w-full"
                  style={{
                    background: catPalette.topBarGradient,
                  }}
                />

                {/* 3D Header Plate with Category & Title */}
                <div
                  className="px-3.5 pt-2.5 pb-2 border-b border-[var(--border-default)] relative"
                  style={{
                    background: catPalette.headerGradient,
                  }}
                >
                  <div className="flex items-center justify-between gap-1.5 mb-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: accent,
                          boxShadow: catPalette.dotShadow,
                        }}
                      />
                      <span
                        className="type-caption font-bold uppercase tracking-wider truncate"
                        style={{ color: textInk }}
                      >
                        {catMeta.shortLabel}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {badgeMeta && (
                        <span
                          className="px-1.5 py-0.5 rounded type-caption font-bold tracking-wide border shadow-2xs"
                          style={{
                            color: isLightTheme ? badgeMeta.lightTextColor : badgeMeta.color,
                            backgroundColor: isLightTheme
                              ? badgeMeta.lightBg
                              : `${badgeMeta.color}20`,
                            borderColor: isLightTheme
                              ? badgeMeta.lightBorder
                              : `${badgeMeta.color}55`,
                          }}
                        >
                          {badgeMeta.label}
                        </span>
                      )}
                      {isLockedByOther && (
                        <span className="px-1.5 py-0.5 rounded type-caption font-bold flex items-center gap-0.5 bg-[var(--status-danger-soft-bg)] text-[var(--status-danger-fg)] border border-[var(--status-danger-border)]">
                          <Lock className="w-3 h-3" />
                          {lockInfo.userName}
                        </span>
                      )}
                      {!isBriefingMode && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setPlacingTargetForBoxId(box.id);
                          }}
                          className="p-0.5 rounded transition-colors hover:bg-[var(--surface-subtle)] text-[var(--fg-muted)] hover:text-[var(--accent)]"
                          title="선박에 연결 포인트 추가 (1:N 다중 연결)"
                        >
                          <Crosshair className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Equipment Title - Large, High-Contrast Typography */}
                  <div className="type-section-title font-bold leading-snug tracking-tight truncate text-[var(--fg-primary)]">
                    {box.title}
                  </div>
                </div>

                {/* 3D Recessed Key Spec Slots (볼륨감 있는 음각 캡슐 슬롯) */}
                <div className="p-2.5 space-y-1.5">
                  {box.specs.map((sp) => (
                    <div
                      key={sp.id}
                      className="px-3 py-1.5 rounded-lg flex items-center justify-between gap-2 border border-[var(--border-default)] bg-[var(--surface-subtle)]"
                    >
                      <span className="type-body font-bold truncate text-[var(--fg-secondary)]">
                        {sp.label}
                      </span>
                      <span className="type-body font-bold font-mono num-cell tracking-tight shrink-0 text-[var(--fg-primary)]">
                        {sp.value}
                        {sp.unit ? (
                          <span
                            className="type-caption font-bold ml-1"
                            style={{ color: textInk }}
                          >
                            {sp.unit}
                          </span>
                        ) : null}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          {/* Right-Click Context Menu on Canvas */}
          {contextMenu?.visible && (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                left: Math.min(contextMenu.clientX, window.innerWidth - 260),
                top: Math.min(contextMenu.clientY, window.innerHeight - 310),
              }}
              className="fixed z-50 w-60 rounded-xl border border-[var(--border-default)] bg-[var(--surface-default)] text-[var(--fg-primary)] shadow-2xl p-1.5 type-grid-cell backdrop-blur-md"
            >
              <div className="px-2.5 py-1.5 type-caption font-bold border-b border-[var(--border-default)] text-[var(--accent)] flex items-center justify-between">
                <span>우클릭 입체 장비 박스 추가</span>
                <span className="font-mono tabular-nums text-[var(--fg-muted)]">
                  ({contextMenu.canvasXPercent}%, {contextMenu.canvasYPercent}%)
                </span>
              </div>
              <div className="py-1 space-y-0.5">
                {(Object.keys(POCKET_CATEGORY_META) as PocketPlanCategory[]).map((cat) => {
                  const meta = POCKET_CATEGORY_META[cat];
                  return (
                    <button
                      key={cat}
                      onClick={() => handleCreateBoxAtContext(cat)}
                      className="w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between text-left transition-colors hover:bg-[var(--surface-subtle)]"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: isLightTheme ? meta.lightColor : meta.color }}
                        />
                        <span className="font-bold">{meta.label}</span>
                      </div>
                      <Plus className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
                    </button>
                  );
                })}
              </div>
              <div className="pt-1 border-t border-[var(--border-default)]">
                <button
                  onClick={() => {
                    handleAutoSnapLayout();
                    setContextMenu(null);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 font-bold transition-colors hover:bg-[var(--status-success-soft-bg)] text-[var(--status-success-fg)]"
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>전체 박스 외곽 자동 정렬</span>
                </button>
              </div>
            </div>
          )}

          {/* Bottom Floating Status & Zoom Control Pill */}
          <div className="absolute bottom-3 right-3 z-20 flex items-center gap-3 px-3 py-1.5 rounded-lg border border-[var(--border-default)] bg-surface/95 text-[var(--fg-secondary)] type-caption backdrop-blur-md shadow-lg">
            <span className="flex items-center gap-1.5 font-semibold">
              <Move className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>우클릭: 입체 박스 생성 · 드래그: 박스/연결점 실시간 동기화 이동</span>
            </span>
            <div className="h-3 w-[1px] bg-[var(--border-default)]" />
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-[var(--fg-muted)]">
                선박 크기:
              </span>
              <input
                type="range"
                min={65}
                max={108}
                value={activeSheet.imageScale || 92}
                onChange={(e) =>
                  updateActiveSheet((s) => ({
                    ...s,
                    imageScale: Number(e.target.value),
                  }))
                }
                className="w-20 cursor-pointer accent-[var(--accent)]"
              />
              <span className="font-mono font-bold tabular-nums w-9 text-[var(--accent)]">
                {activeSheet.imageScale || 92}%
              </span>
            </div>
          </div>

          {/* Executive Briefing Mode Floating Storyboard Navigator */}
          {isBriefingMode && storyboardSteps.length > 0 && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute bottom-5 left-1/2 -translate-x-1/2 z-40 w-[680px] max-w-[92vw] rounded-xl border border-[var(--status-warning-border)] bg-surface/95 text-[var(--fg-primary)] shadow-2xl p-4 backdrop-blur-md"
            >
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-[var(--status-warning-fg)] text-[var(--surface-canvas)] font-bold type-caption tabular-nums">
                    EXECUTIVE BRIEFING #{briefingStepIdx + 1} / {storyboardSteps.length}
                  </span>
                  <span className="type-body font-bold text-[var(--fg-primary)]">
                    {storyboardSteps[briefingStepIdx]?.title}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => {
                      const prev =
                        (briefingStepIdx - 1 + storyboardSteps.length) %
                        storyboardSteps.length;
                      setBriefingStepIdx(prev);
                      setSelectedBoxId(storyboardSteps[prev].boxId);
                    }}
                    className="px-2.5 py-1 rounded type-grid-cell font-bold transition-colors bg-[var(--surface-subtle)] hover:bg-[var(--border-default)] text-[var(--fg-primary)]"
                  >
                    이전
                  </button>
                  <button
                    onClick={() => {
                      const next = (briefingStepIdx + 1) % storyboardSteps.length;
                      setBriefingStepIdx(next);
                      setSelectedBoxId(storyboardSteps[next].boxId);
                    }}
                    className="px-2.5 py-1 rounded bg-[var(--status-warning-fg)] hover:opacity-90 type-grid-cell font-bold text-[var(--surface-canvas)]"
                  >
                    다음 포인트
                  </button>
                </div>
              </div>
              <p className="type-grid-cell leading-relaxed text-[var(--fg-secondary)]">
                {storyboardSteps[briefingStepIdx]?.narrationScript}
              </p>
            </div>
          )}
        </div>

        {/* 3. Right Inspector / Particulars Table Editor / Design Agent Panel */}
        {showRightPanel && !isBriefingMode && (
          <div className="w-[405px] border-l border-[var(--border-default)] bg-[var(--surface-default)] text-[var(--fg-primary)] flex flex-col shrink-0 select-text transition-colors">
            {/* Panel Mode Switcher */}
            <div className="grid grid-cols-3 border-b border-[var(--border-default)] bg-[var(--surface-subtle)] shrink-0">
              <button
                onClick={() => setRightPanelMode('inspector')}
                className={`py-3 type-control font-bold flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
                  rightPanelMode === 'inspector'
                    ? 'border-[var(--accent)] text-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-transparent text-[var(--fg-muted)] hover:text-[var(--fg-primary)] hover:bg-[var(--surface-default)]'
                }`}
              >
                <Sliders className="w-4 h-4" />
                <span>장비 박스 편집</span>
              </button>
              <button
                onClick={() => setRightPanelMode('particulars')}
                className={`py-3 type-control font-bold flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
                  rightPanelMode === 'particulars'
                    ? 'border-[var(--status-success-fg)] text-[var(--status-success-fg)] bg-[var(--status-success-soft-bg)]'
                    : 'border-transparent text-[var(--fg-muted)] hover:text-[var(--fg-primary)] hover:bg-[var(--surface-default)]'
                }`}
              >
                <Table2 className="w-4 h-4" />
                <span>좌상단 제원표</span>
              </button>
              <button
                onClick={() => setRightPanelMode('agent')}
                className={`py-3 type-control font-bold flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
                  rightPanelMode === 'agent'
                    ? 'border-[var(--accent)] text-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-transparent text-[var(--fg-muted)] hover:text-[var(--fg-primary)] hover:bg-[var(--surface-default)]'
                }`}
              >
                <Sparkles className="w-4 h-4" />
                <span>디자인 AGENT</span>
              </button>
            </div>

            {/* MODE A: Selected Box Inspector */}
            {rightPanelMode === 'inspector' && (
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {selectedBox ? (
                  <>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {(() => {
                          const catMeta = POCKET_CATEGORY_META[selectedBox.category] || POCKET_CATEGORY_META.hull;
                          const badgeBg = isLightTheme
                            ? catMeta.lightColor
                            : selectedBox.style?.accentColor || catMeta.color;
                          return (
                            <span
                              className="px-2.5 py-0.5 rounded type-control font-bold tabular-nums shadow-2xs"
                              style={{
                                backgroundColor: badgeBg,
                                color: getContrastFgForBg(badgeBg),
                              }}
                            >
                              BOX #{selectedBox.indexNumber}
                            </span>
                          );
                        })()}
                        <span className="type-control font-bold text-[var(--fg-secondary)]">
                          핵심 사양 및 지시선 설정
                        </span>
                      </div>
                      <button
                        onClick={() => handleDeleteBox(selectedBox.id)}
                        className="px-2.5 py-1.5 rounded type-caption flex items-center gap-1 font-bold border transition-colors bg-[var(--status-danger-soft-bg)] hover:bg-danger/25 border-[var(--status-danger-border)] text-[var(--status-danger-fg)]"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>삭제</span>
                      </button>
                    </div>

                    {/* Title & Category */}
                    <div className="space-y-3 p-3.5 rounded-lg border bg-[var(--surface-subtle)] border-[var(--border-default)]">
                      <div>
                        <label className="block type-caption font-bold mb-1 text-[var(--fg-secondary)]">
                          장비/기능명
                        </label>
                        <input
                          type="text"
                          value={selectedBox.title}
                          onChange={(e) => {
                            const val = e.target.value;
                            updateActiveSheet((s) => ({
                              ...s,
                              boxes: s.boxes.map((b) =>
                                b.id === selectedBox.id ? { ...b, title: val } : b
                              ),
                            }));
                          }}
                          className="w-full px-3 py-2 rounded border type-control font-bold outline-none transition-colors bg-[var(--surface-default)] border-[var(--border-default)] text-[var(--fg-primary)] focus:border-[var(--accent)]"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block type-caption font-bold mb-1 text-[var(--fg-secondary)]">
                            시스템 분류
                          </label>
                          <select
                            value={selectedBox.category}
                            onChange={(e) => {
                              const cat = e.target.value as PocketPlanCategory;
                              updateActiveSheet((s) => ({
                                ...s,
                                boxes: s.boxes.map((b) =>
                                  b.id === selectedBox.id
                                    ? {
                                        ...b,
                                        category: cat,
                                        style: {
                                          ...b.style,
                                          accentColor: (POCKET_CATEGORY_META[cat] || POCKET_CATEGORY_META.hull).color,
                                        },
                                      }
                                    : b
                                ),
                              }));
                            }}
                            className="w-full px-2.5 py-2 rounded border type-control font-bold outline-none bg-[var(--surface-default)] border-[var(--border-default)] text-[var(--fg-primary)]"
                          >
                            {(Object.keys(POCKET_CATEGORY_META) as PocketPlanCategory[]).map(
                              (cat) => (
                                <option
                                  key={cat}
                                  value={cat}
                                  className="bg-[var(--surface-default)] text-[var(--fg-primary)]"
                                >
                                  {POCKET_CATEGORY_META[cat].label}
                                </option>
                              )
                            )}
                          </select>
                        </div>

                        <div>
                          <label className="block type-caption font-bold mb-1 text-[var(--fg-secondary)]">
                            강조 배지
                          </label>
                          <select
                            value={selectedBox.highlightBadge || 'NONE'}
                            onChange={(e) => {
                              const badge = e.target.value as PocketPlanBox['highlightBadge'];
                              updateActiveSheet((s) => ({
                                ...s,
                                boxes: s.boxes.map((b) =>
                                  b.id === selectedBox.id ? { ...b, highlightBadge: badge } : b
                                ),
                              }));
                            }}
                            className="w-full px-2.5 py-2 rounded border type-control font-bold outline-none bg-[var(--surface-default)] border-[var(--border-default)] text-[var(--fg-primary)]"
                          >
                            {Object.entries(HIGHLIGHT_BADGE_META).map(([k, v]) => (
                              <option
                                key={k}
                                value={k}
                                className="bg-[var(--surface-default)] text-[var(--fg-primary)]"
                              >
                                {v.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Box Width Slider */}
                      <div>
                        <div className="flex justify-between type-caption font-bold mb-1 text-[var(--fg-secondary)]">
                          <span>박스 가로폭 (Width)</span>
                          <span className="font-mono font-bold tabular-nums text-[var(--accent)]">
                            {selectedBox.position.width || 275} px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={245}
                          max={360}
                          value={selectedBox.position.width || 275}
                          onChange={(e) => {
                            const w = Number(e.target.value);
                            updateActiveSheet((s) => ({
                              ...s,
                              boxes: s.boxes.map((b) =>
                                b.id === selectedBox.id
                                  ? { ...b, position: { ...b.position, width: w } }
                                  : b
                              ),
                            }));
                          }}
                          className="w-full cursor-pointer accent-[var(--accent)]"
                        />
                      </div>
                    </div>

                    {/* Key Specs Table Editor */}
                    <div className="p-3.5 rounded-lg border space-y-2.5 bg-[var(--surface-subtle)] border-[var(--border-default)]">
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="type-control font-bold tabular-nums text-[var(--fg-primary)]">
                            핵심 제원 슬롯 ({selectedBox.specs.length}개)
                          </span>
                        </div>
                        <button
                          onClick={() => {
                            const newRow: PocketPlanSpecItem = {
                              id: `sp-${Date.now()}`,
                              label: '항목명',
                              value: '수치',
                              unit: '',
                            };
                            updateActiveSheet((s) => ({
                              ...s,
                              boxes: s.boxes.map((b) =>
                                b.id === selectedBox.id
                                  ? { ...b, specs: [...b.specs, newRow] }
                                  : b
                              ),
                            }));
                          }}
                          className="px-2.5 py-1 rounded border type-caption font-bold flex items-center gap-1 shrink-0 transition-colors bg-[var(--accent-soft)] hover:bg-accent/25 border-accent/40 text-[var(--accent)]"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>행 추가</span>
                        </button>
                      </div>

                      <div className="space-y-2">
                        {selectedBox.specs.map((sp) => (
                          <div key={sp.id} className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={sp.label}
                              placeholder="항목"
                              onChange={(e) => {
                                const val = e.target.value;
                                updateActiveSheet((s) => ({
                                  ...s,
                                  boxes: s.boxes.map((b) =>
                                    b.id === selectedBox.id
                                      ? {
                                          ...b,
                                          specs: b.specs.map((r) =>
                                            r.id === sp.id ? { ...r, label: val } : r
                                          ),
                                        }
                                      : b
                                  ),
                                }));
                              }}
                              className="w-28 px-2.5 py-1.5 rounded border type-grid-cell font-bold outline-none bg-[var(--surface-default)] border-[var(--border-default)] text-[var(--fg-secondary)] focus:border-[var(--accent)]"
                            />
                            <input
                              type="text"
                              value={sp.value}
                              placeholder="핵심값"
                              onChange={(e) => {
                                const val = e.target.value;
                                updateActiveSheet((s) => ({
                                  ...s,
                                  boxes: s.boxes.map((b) =>
                                    b.id === selectedBox.id
                                      ? {
                                          ...b,
                                          specs: b.specs.map((r) =>
                                            r.id === sp.id ? { ...r, value: val } : r
                                          ),
                                        }
                                      : b
                                  ),
                                }));
                              }}
                              className="flex-1 px-2.5 py-1.5 rounded border type-grid-cell font-mono font-bold tabular-nums outline-none bg-[var(--surface-default)] border-[var(--border-default)] text-[var(--fg-primary)] focus:border-[var(--accent)]"
                            />
                            <input
                              type="text"
                              value={sp.unit || ''}
                              placeholder="단위"
                              onChange={(e) => {
                                const val = e.target.value;
                                updateActiveSheet((s) => ({
                                  ...s,
                                  boxes: s.boxes.map((b) =>
                                    b.id === selectedBox.id
                                      ? {
                                          ...b,
                                          specs: b.specs.map((r) =>
                                            r.id === sp.id ? { ...r, unit: val } : r
                                          ),
                                        }
                                      : b
                                  ),
                                }));
                              }}
                              className="w-16 px-2 py-1.5 rounded border type-grid-cell font-mono font-bold outline-none bg-[var(--surface-default)] border-[var(--border-default)] text-[var(--accent)] focus:border-[var(--accent)]"
                            />
                            <button
                              onClick={() => {
                                updateActiveSheet((s) => ({
                                  ...s,
                                  boxes: s.boxes.map((b) =>
                                    b.id === selectedBox.id
                                      ? {
                                          ...b,
                                          specs: b.specs.filter((r) => r.id !== sp.id),
                                        }
                                      : b
                                  ),
                                }));
                              }}
                              className="p-1.5 transition-colors text-[var(--fg-muted)] hover:text-[var(--status-danger-fg)]"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Multi-Target Leader Line Anchors */}
                    <div className="p-3.5 rounded-lg border space-y-2.5 bg-[var(--surface-subtle)] border-[var(--border-default)]">
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="type-control font-bold tabular-nums text-[var(--fg-primary)]">
                            선박 연결 지시선 ({selectedBox.targets.length}개)
                          </span>
                        </div>
                        <button
                          onClick={() => setPlacingTargetForBoxId(selectedBox.id)}
                          className="px-2.5 py-1 rounded border type-caption font-bold flex items-center gap-1 transition-colors bg-[var(--status-warning-soft-bg)] hover:bg-warning/25 border-[var(--status-warning-border)] text-[var(--status-warning-fg)]"
                        >
                          <Crosshair className="w-3.5 h-3.5" />
                          <span>위치 클릭 추가</span>
                        </button>
                      </div>

                      <div className="space-y-2">
                        {selectedBox.targets.map((t) => (
                          <div
                            key={t.id}
                            className="p-2.5 rounded border flex items-center justify-between gap-2 type-grid-cell bg-[var(--surface-default)] border-[var(--border-default)]"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{
                                  backgroundColor: isLightTheme
                                    ? (POCKET_CATEGORY_META[selectedBox.category] || POCKET_CATEGORY_META.hull).lightColor
                                    : selectedBox.style?.accentColor ||
                                      (POCKET_CATEGORY_META[selectedBox.category] || POCKET_CATEGORY_META.hull).color,
                                }}
                              />
                              <input
                                type="text"
                                value={t.label || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  updateActiveSheet((s) => ({
                                    ...s,
                                    boxes: s.boxes.map((b) =>
                                      b.id === selectedBox.id
                                        ? {
                                            ...b,
                                            targets: b.targets.map((tg) =>
                                              tg.id === t.id ? { ...tg, label: val } : tg
                                            ),
                                          }
                                        : b
                                    ),
                                  }));
                                }}
                                className="w-28 bg-transparent border-b type-grid-cell font-bold outline-none border-[var(--border-default)] text-[var(--fg-primary)] focus:border-[var(--accent)]"
                              />
                              <span className="font-mono type-caption tabular-nums text-[var(--fg-muted)]">
                                ({t.x}%, {t.y}%)
                              </span>
                            </div>

                            <div className="flex items-center gap-1">
                              <select
                                value={t.leaderStyle}
                                onChange={(e) => {
                                  const st = e.target.value as 'cad' | 'elbow' | 'straight';
                                  updateActiveSheet((s) => ({
                                    ...s,
                                    boxes: s.boxes.map((b) =>
                                      b.id === selectedBox.id
                                        ? {
                                            ...b,
                                            targets: b.targets.map((tg) =>
                                              tg.id === t.id ? { ...tg, leaderStyle: st } : tg
                                            ),
                                          }
                                        : b
                                    ),
                                  }));
                                }}
                                className="px-2 py-1 rounded border type-caption font-bold outline-none bg-[var(--surface-subtle)] border-[var(--border-default)] text-[var(--fg-primary)]"
                              >
                                <option value="cad">CAD 꺾임선</option>
                                <option value="elbow">직각 꺾임</option>
                                <option value="straight">직선</option>
                              </select>
                              {selectedBox.targets.length > 1 && (
                                <button
                                  onClick={() => {
                                    updateActiveSheet((s) => ({
                                      ...s,
                                      boxes: s.boxes.map((b) =>
                                        b.id === selectedBox.id
                                          ? {
                                              ...b,
                                              targets: b.targets.filter((tg) => tg.id !== t.id),
                                            }
                                          : b
                                      ),
                                    }));
                                  }}
                                  className="p-1 transition-colors text-[var(--fg-muted)] hover:text-[var(--status-danger-fg)]"
                                  title="연결선 삭제"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="py-12 text-center type-caption font-medium text-[var(--fg-muted)]">
                    캔버스에서 편집할 장비 박스를 클릭하거나 우클릭으로 새 박스를 추가하세요.
                  </div>
                )}
              </div>
            )}

            {/* MODE B: Top-Left Independent Principal Particulars Table Editor */}
            {rightPanelMode === 'particulars' && (
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                <div className="p-3 rounded-xl border space-y-2 bg-[var(--status-success-soft-bg)] border-[var(--status-success-border)]">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <Table2 className="w-4 h-4 text-[var(--status-success-fg)]" />
                      <span className="type-caption font-bold text-[var(--status-success-fg)]">
                        좌측 상단 본함 주요 제원 표 관리
                      </span>
                    </div>
                    <button
                      onClick={() =>
                        handleSyncWithShipInfoProject(
                          activeSheet.linkedShipInfoProjectId || 'PROJ-002'
                        )
                      }
                      className="px-2 py-1 rounded font-bold type-caption flex items-center gap-1 transition-colors bg-[var(--status-success-fg)] hover:opacity-90 text-[var(--fg-primary)]"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>본함 데이터 동기화</span>
                    </button>
                  </div>
                  <p className="type-caption leading-relaxed text-[var(--fg-secondary)]">
                    호선기본정보 탭의 프로젝트(본함) 데이터를 선택하면 아래 행방향 제원 항목들이 자동으로 연동됩니다.
                  </p>
                  <div>
                    <label className="block type-caption font-bold mb-1 text-[var(--status-success-fg)]">
                      연동할 호선기본정보 프로젝트 선택
                    </label>
                    <select
                      value={activeSheet.linkedShipInfoProjectId || 'PROJ-002'}
                      onChange={(e) => handleSyncWithShipInfoProject(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded border type-caption font-bold outline-none bg-[var(--surface-default)] border-[var(--status-success-border)] text-[var(--fg-primary)]"
                    >
                      {shipProjects.map((proj) => (
                        <option
                          key={proj.id}
                          value={proj.id}
                          className="bg-[var(--surface-default)] text-[var(--fg-primary)]"
                        >
                          {proj.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Add Row From ShipInfo Linkable Preset or Custom */}
                <div className="p-3 rounded-lg border space-y-2 bg-[var(--surface-subtle)] border-[var(--border-default)]">
                  <div className="flex items-center justify-between">
                    <span className="type-caption font-bold tabular-nums text-[var(--fg-primary)]">
                      행방향 제원 항목 ({particularRows.length}행)
                    </span>
                    <button
                      onClick={() => handleAddParticularRow()}
                      className="px-2.5 py-1 rounded border type-caption font-bold flex items-center gap-1 transition-colors bg-[var(--accent-soft)] hover:bg-accent/25 border-accent/40 text-[var(--accent)]"
                    >
                      <Plus className="w-3 h-3" />
                      <span>새 제원 행 추가</span>
                    </button>
                  </div>

                  {/* Quick Add from ShipInfo Columns */}
                  <div className="flex items-center gap-1.5 pt-1">
                    <select
                      id="quickAddShipInfoCol"
                      defaultValue="spec_7"
                      className="flex-1 px-2 py-1 rounded border type-caption font-bold outline-none bg-[var(--surface-default)] border-[var(--border-default)] text-[var(--fg-primary)]"
                    >
                      {SHIP_INFO_LINKABLE_FIELDS.map((f) => (
                        <option
                          key={f.colId}
                          value={f.colId}
                          className="bg-[var(--surface-default)] text-[var(--fg-primary)]"
                        >
                          [본함 연동] {f.label} ({f.unit || '텍스트'})
                        </option>
                      ))}
                    </select>
                    <button
                      onClick={() => {
                        const sel = document.getElementById(
                          'quickAddShipInfoCol'
                        ) as HTMLSelectElement | null;
                        handleAddParticularRow(sel?.value || 'spec_7');
                      }}
                      className="px-2.5 py-1 rounded border type-caption font-bold shrink-0 transition-colors bg-[var(--status-success-soft-bg)] hover:bg-success/25 border-[var(--status-success-border)] text-[var(--status-success-fg)]"
                    >
                      연동 행 추가
                    </button>
                  </div>

                  {/* Row List Editor */}
                  <div className="space-y-2 pt-2">
                    {particularRows.map((row, idx) => (
                      <div
                        key={row.id}
                        className="p-2.5 rounded-lg border space-y-1.5 bg-[var(--surface-default)] border-[var(--border-default)]"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="type-caption font-mono font-bold tabular-nums text-[var(--accent)]">
                            ROW #{idx + 1}
                          </span>
                          <select
                            value={row.shipInfoColId || ''}
                            onChange={(e) =>
                              handleUpdateParticularRow(row.id, {
                                shipInfoColId: e.target.value || undefined,
                              })
                            }
                            className="px-1.5 py-0.5 rounded border type-caption font-bold outline-none bg-[var(--status-success-soft-bg)] border-[var(--status-success-border)] text-[var(--status-success-fg)]"
                          >
                            <option value="">직접 입력 (연동 없음)</option>
                            {SHIP_INFO_LINKABLE_FIELDS.map((f) => (
                              <option key={f.colId} value={f.colId}>
                                본함연동: {f.label}
                              </option>
                            ))}
                          </select>
                          <div className="flex items-center gap-0.5">
                            <button
                              onClick={() => handleMoveParticularRow(idx, 'up')}
                              className="p-0.5 transition-colors text-[var(--fg-muted)] hover:text-[var(--fg-primary)]"
                              title="위로 이동"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              onClick={() => handleMoveParticularRow(idx, 'down')}
                              className="p-0.5 transition-colors text-[var(--fg-muted)] hover:text-[var(--fg-primary)]"
                              title="아래로 이동"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              onClick={() => handleDeleteParticularRow(row.id)}
                              className="p-0.5 transition-colors text-[var(--fg-muted)] hover:text-[var(--status-danger-fg)]"
                              title="행 삭제"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={row.label}
                            placeholder="항목명"
                            onChange={(e) =>
                              handleUpdateParticularRow(row.id, { label: e.target.value })
                            }
                            className="w-32 px-2 py-1 rounded border type-caption font-bold outline-none bg-[var(--surface-subtle)] border-[var(--border-default)] text-[var(--fg-secondary)] focus:border-[var(--accent)]"
                          />
                          <input
                            type="text"
                            value={row.value}
                            placeholder="제원 값"
                            onChange={(e) =>
                              handleUpdateParticularRow(row.id, { value: e.target.value })
                            }
                            className="flex-1 px-2 py-1 rounded border type-caption font-mono font-bold tabular-nums outline-none bg-[var(--surface-subtle)] border-[var(--border-default)] text-[var(--fg-primary)] focus:border-[var(--accent)]"
                          />
                          <input
                            type="text"
                            value={row.unit || ''}
                            placeholder="단위"
                            onChange={(e) =>
                              handleUpdateParticularRow(row.id, { unit: e.target.value })
                            }
                            className="w-14 px-2 py-1 rounded border type-caption font-mono font-bold outline-none bg-[var(--surface-subtle)] border-[var(--border-default)] text-[var(--accent)] focus:border-[var(--accent)]"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* MODE C: Specialized Design & Optimization AGENT Suite */}
            {rightPanelMode === 'agent' && (
              <div className="flex-1 flex flex-col min-h-0">
                {/* 5 Sub-Agents Selector */}
                <div className="grid grid-cols-5 gap-1 p-2 border-b type-caption font-bold shrink-0 bg-[var(--surface-subtle)] border-[var(--border-default)]">
                  <button
                    onClick={() => setActiveAgentTab('design')}
                    className={`py-1.5 rounded text-center transition-colors ${
                      activeAgentTab === 'design'
                        ? 'bg-[var(--accent)] text-[var(--fg-primary)]'
                        : 'text-[var(--fg-secondary)] hover:bg-[var(--surface-default)] hover:text-[var(--fg-primary)]'
                    }`}
                  >
                    20대검수
                  </button>
                  <button
                    onClick={() => setActiveAgentTab('layout')}
                    className={`py-1.5 rounded text-center transition-colors ${
                      activeAgentTab === 'layout'
                        ? 'bg-[var(--accent)] text-[var(--fg-primary)]'
                        : 'text-[var(--fg-secondary)] hover:bg-[var(--surface-default)] hover:text-[var(--fg-primary)]'
                    }`}
                  >
                    배치정렬
                  </button>
                  <button
                    onClick={() => setActiveAgentTab('completeness')}
                    className={`py-1.5 rounded text-center transition-colors ${
                      activeAgentTab === 'completeness'
                        ? 'bg-[var(--status-success-fg)] text-[var(--fg-primary)]'
                        : 'text-[var(--fg-secondary)] hover:bg-[var(--surface-default)] hover:text-[var(--fg-primary)]'
                    }`}
                  >
                    누락검증
                  </button>
                  <button
                    onClick={() => setActiveAgentTab('matching')}
                    className={`py-1.5 rounded text-center transition-colors ${
                      activeAgentTab === 'matching'
                        ? 'bg-[var(--accent)] text-[var(--fg-primary)]'
                        : 'text-[var(--fg-secondary)] hover:bg-[var(--surface-default)] hover:text-[var(--fg-primary)]'
                    }`}
                  >
                    탭매칭
                  </button>
                  <button
                    onClick={() => setActiveAgentTab('storyboard')}
                    className={`py-1.5 rounded text-center transition-colors ${
                      activeAgentTab === 'storyboard'
                        ? 'bg-[var(--status-warning-fg)] text-[var(--fg-primary)]'
                        : 'text-[var(--fg-secondary)] hover:bg-[var(--surface-default)] hover:text-[var(--fg-primary)]'
                    }`}
                  >
                    브리핑
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-3.5 space-y-3 type-caption">
                  {/* AGENT 0: 20-POINT DESIGN & GEOMETRY AUDIT AGENT */}
                  {activeAgentTab === 'design' && designAuditResult && (
                    <div className="space-y-3">
                      <div className="p-3.5 rounded-xl border space-y-2.5 bg-[var(--accent-soft)] border-accent/40">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <Eye className="w-4 h-4 text-[var(--accent)]" />
                            <span className="font-bold text-[var(--fg-primary)]">
                              전문 디자인·기하학 20대 검수 AGENT
                            </span>
                          </div>
                          <span className="type-page-title font-bold font-mono tabular-nums text-[var(--accent)]">
                            {designAuditResult.overallDesignScore}점
                          </span>
                        </div>

                        <p className="type-caption leading-relaxed text-[var(--fg-secondary)]">
                          박스와 지시선 분리 현상, 드래그 지연, 3D 입체 볼륨감, 무번호 미니멀 타겟 등 20대 핵심 문제점을 진단하고 해결했습니다.
                        </p>

                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            onClick={handleApplyDesignOptimization}
                            className="py-2 rounded-lg font-bold type-caption flex items-center justify-center gap-1 transition-colors shadow-sm bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--fg-primary)]"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>일괄 최적화 적용</span>
                          </button>
                          <button
                            onClick={() => setShowTwentyAuditModal(true)}
                            className="py-2 rounded-lg border font-bold type-caption flex items-center justify-center gap-1 transition-colors bg-[var(--surface-default)] hover:bg-[var(--surface-subtle)] border-accent/40 text-[var(--fg-primary)]"
                          >
                            <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent)]" />
                            <span>20대 리포트 전체보기</span>
                          </button>
                        </div>
                      </div>

                      {/* 20-Point Audit List in Drawer */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between px-1">
                          <span className="type-caption font-bold text-[var(--fg-secondary)]">
                            20대 문제점 분석 및 개선 완료 항목
                          </span>
                          <span className="type-caption font-mono font-bold tabular-nums text-[var(--status-success-fg)]">
                            20 / 20 RESOLVED
                          </span>
                        </div>
                        {TWENTY_POINT_DESIGN_AUDIT_ITEMS.map((item) => (
                          <div
                            key={item.index}
                            className="p-2.5 rounded-lg border space-y-1 bg-[var(--surface-subtle)] border-[var(--border-default)]"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="px-1.5 py-0.5 rounded font-mono font-bold type-caption tabular-nums bg-[var(--accent-soft)] text-[var(--accent)] border border-accent/30">
                                #{item.index} · {item.category}
                              </span>
                              <span className="type-caption font-bold flex items-center gap-0.5 text-[var(--status-success-fg)]">
                                <CheckCircle2 className="w-3 h-3" /> 해결완료
                              </span>
                            </div>
                            <div className="font-bold type-control text-[var(--fg-primary)]">
                              {item.title}
                            </div>
                            <p className="type-caption leading-snug text-[var(--fg-secondary)]">
                              <strong className="text-[var(--accent)]">
                                개선 내역:
                              </strong>{' '}
                              {item.problemSolved}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* AGENT 1: Layout & Leader Line Optimizer */}
                  {activeAgentTab === 'layout' && layoutAuditResult && (
                    <div className="space-y-3">
                      <div className="p-3 rounded-xl border flex items-center justify-between bg-[var(--surface-subtle)] border-[var(--border-default)]">
                        <div>
                          <div className="type-caption font-bold text-[var(--fg-secondary)]">
                            레이아웃 정렬 점수
                          </div>
                          <div className="type-page-title font-bold font-mono tabular-nums text-[var(--accent)]">
                            {layoutAuditResult.score} / 100
                          </div>
                        </div>
                        <button
                          onClick={handleAutoSnapLayout}
                          className="px-3 py-2 rounded-lg font-bold type-caption flex items-center gap-1.5 transition-colors bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--fg-primary)]"
                        >
                          <Compass className="w-4 h-4" />
                          <span>자동 스냅 실행</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="p-2.5 rounded-lg border bg-[var(--status-warning-soft-bg)] border-[var(--status-warning-border)]">
                          <div className="type-caption font-bold text-[var(--status-warning-fg)]">
                            지시선 교차 건수
                          </div>
                          <div className="type-section-title font-bold font-mono tabular-nums text-[var(--status-warning-fg)]">
                            {layoutAuditResult.crossingCount}건
                          </div>
                        </div>
                        <div className="p-2.5 rounded-lg border bg-[var(--status-success-soft-bg)] border-[var(--status-success-border)]">
                          <div className="type-caption font-bold text-[var(--status-success-fg)]">
                            박스 중첩 건수
                          </div>
                          <div className="type-section-title font-bold font-mono tabular-nums text-[var(--status-success-fg)]">
                            {layoutAuditResult.overlapCount}건
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        {layoutAuditResult.findings.map((f) => (
                          <div
                            key={f.id}
                            className="p-2.5 rounded-lg border space-y-1 bg-[var(--surface-subtle)] border-[var(--border-default)] text-[var(--fg-secondary)]"
                          >
                            <div className="font-bold flex items-center gap-1.5 text-[var(--fg-primary)]">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[var(--accent)]" />
                              <span>{f.title}</span>
                            </div>
                            <p className="type-caption text-[var(--fg-secondary)]">
                              {f.detail}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* AGENT 2: Spec Completeness Verifier */}
                  {activeAgentTab === 'completeness' && completenessResult && (
                    <div className="space-y-3">
                      <div className="p-3 rounded-xl border flex items-center justify-between bg-[var(--surface-subtle)] border-[var(--border-default)]">
                        <div>
                          <div className="type-caption font-bold text-[var(--fg-secondary)]">
                            선종 필수 장비 포함 현황
                          </div>
                          <div className="type-page-title font-bold font-mono tabular-nums text-[var(--status-success-fg)]">
                            {completenessResult.matchedStandardCount} / {completenessResult.totalStandardCount}
                          </div>
                        </div>
                        <div className="text-right type-caption text-[var(--fg-secondary)]">
                          등록 장비:{' '}
                          <strong className="tabular-nums text-[var(--fg-primary)]">
                            {activeSheet.boxes.length}개
                          </strong>
                        </div>
                      </div>

                      {completenessResult.missingTemplates.length === 0 ? (
                        <div className="p-3 rounded-lg border flex items-center gap-2 font-bold bg-[var(--status-success-soft-bg)] border-[var(--status-success-border)] text-[var(--status-success-fg)]">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>해당 선종의 핵심 브리핑 장비가 모두 포함되어 있습니다.</span>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="type-caption font-bold flex items-center gap-1 tabular-nums text-[var(--status-warning-fg)]">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>누락 의심 권장 장비 ({completenessResult.missingTemplates.length}건)</span>
                          </div>
                          {completenessResult.missingTemplates.map((m) => (
                            <div
                              key={m.key}
                              className="p-2.5 rounded-lg border space-y-1.5 bg-[var(--surface-subtle)] border-[var(--border-default)]"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-[var(--fg-primary)]">
                                  {m.title}
                                </span>
                                <button
                                  onClick={() =>
                                    handleAddRecommendedBox(m.title, m.category, m.defaultSpecs)
                                  }
                                  className="px-2 py-0.5 rounded border type-caption font-bold transition-colors bg-[var(--status-success-soft-bg)] hover:bg-success/25 border-[var(--status-success-border)] text-[var(--status-success-fg)]"
                                >
                                  + 즉시 추가
                                </button>
                              </div>
                              <p className="type-caption text-[var(--fg-secondary)]">
                                {m.defaultSummary}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* AGENT 3: Cross-Tab Data Matcher */}
                  {activeAgentTab === 'matching' && matchingResult && (
                    <div className="space-y-3">
                      <div className="p-3 rounded-xl border flex items-center justify-between bg-[var(--surface-subtle)] border-[var(--border-default)]">
                        <div>
                          <div className="type-caption font-bold text-[var(--fg-secondary)]">
                            본함 제원 연동 현황 ({matchingResult.linkedProjectName})
                          </div>
                          <div className="type-section-title font-bold font-mono tabular-nums text-[var(--accent)]">
                            {matchingResult.matchedParticularsCount}개 제원 행 연동됨
                          </div>
                        </div>
                        <button
                          onClick={handleApplyCrossTabMatches}
                          className="px-3 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--fg-primary)] font-bold type-caption flex items-center gap-1"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          <span>자동 연동 적용</span>
                        </button>
                      </div>

                      <div className="space-y-1.5">
                        {matchingResult.findings.map((f) => (
                          <div
                            key={f.id}
                            className="p-2.5 rounded-lg border space-y-1 bg-[var(--surface-subtle)] border-[var(--border-default)]"
                          >
                            <div className="font-bold text-[var(--fg-primary)]">
                              {f.title}
                            </div>
                            <p className="type-caption text-[var(--fg-secondary)]">
                              {f.detail}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* AGENT 4: Executive Briefing Storyboard */}
                  {activeAgentTab === 'storyboard' && (
                    <div className="space-y-2.5">
                      <div className="p-3 rounded-xl border flex items-center justify-between bg-[var(--status-warning-soft-bg)] border-[var(--status-warning-border)]">
                        <div>
                          <div className="type-caption font-bold text-[var(--status-warning-fg)]">
                            경영진/선주 브리핑 스토리보드
                          </div>
                          <div className="type-caption text-[var(--fg-secondary)]">
                            주요 장비 순차 하이라이트 브리핑 시나리오
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            setIsBriefingMode(true);
                            setBriefingStepIdx(0);
                            if (storyboardSteps[0]) {
                              setSelectedBoxId(storyboardSteps[0].boxId);
                            }
                          }}
                          className="px-2.5 py-1.5 rounded bg-[var(--status-warning-fg)] hover:opacity-90 text-[var(--fg-primary)] font-bold type-caption"
                        >
                          브리핑 시작
                        </button>
                      </div>

                      {storyboardSteps.map((step) => (
                        <div
                          key={step.boxId}
                          onClick={() => setSelectedBoxId(step.boxId)}
                          className={`p-2.5 rounded-lg border cursor-pointer transition-colors ${
                            selectedBoxId === step.boxId
                              ? 'bg-[var(--status-warning-soft-bg)] border-[var(--status-warning-fg)]'
                              : 'bg-[var(--surface-subtle)] border-[var(--border-default)] hover:border-accent/40'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="type-caption font-bold tabular-nums text-[var(--status-warning-fg)]">
                              STEP {step.stepNumber} · {POCKET_CATEGORY_META[step.category]?.shortLabel}
                            </span>
                          </div>
                          <div className="font-bold mb-1 text-[var(--fg-primary)]">
                            {step.title}
                          </div>
                          <p className="type-caption leading-relaxed text-[var(--fg-secondary)]">
                            {step.narrationScript}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* =====================================================================
          20-POINT DESIGN & GEOMETRY AGENT FULL REPORT MODAL
         ===================================================================== */}
      {showTwentyAuditModal && (
        <div
          onClick={() => setShowTwentyAuditModal(false)}
          className="fixed inset-0 z-50 bg-[rgba(15,23,42,0.65)] backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl max-h-[88vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden bg-[var(--surface-default)] border-[var(--border-default)] text-[var(--fg-primary)]"
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b flex items-center justify-between bg-[var(--surface-subtle)] border-[var(--border-default)]">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl border flex items-center justify-center bg-[var(--accent-soft)] border-accent/40">
                  <ShieldCheck className="w-5 h-5 text-[var(--accent)]" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="type-caption font-bold uppercase tracking-wider text-[var(--accent)]">
                      POCKET PLAN SPECIALIZED DESIGN AGENT
                    </span>
                    <span className="px-2 py-0.5 rounded border type-caption font-bold tabular-nums bg-[var(--status-success-soft-bg)] border-[var(--status-success-border)] text-[var(--status-success-fg)]">
                      20 / 20 전 항목 개선 적용 완료
                    </span>
                  </div>
                  <h2 className="type-page-title font-bold text-[var(--fg-primary)]">
                    POCKET PLAN 20대 문제점 정밀 진단 및 아키텍처 개선 리포트
                  </h2>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    handleApplyDesignOptimization();
                    setShowTwentyAuditModal(false);
                  }}
                  className="px-3.5 py-2 rounded-lg font-bold type-caption flex items-center gap-1.5 shadow-md transition-colors bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--fg-primary)]"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>현재 시트에 최적화 재적용</span>
                </button>
                <button
                  onClick={() => setShowTwentyAuditModal(false)}
                  className="p-2 rounded-lg transition-colors bg-[var(--surface-default)] hover:bg-[var(--surface-canvas)] text-[var(--fg-secondary)] border border-[var(--border-default)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Category Filter Bar */}
            <div className="px-6 py-2.5 border-b flex items-center justify-between gap-2 flex-wrap bg-[var(--surface-subtle)] border-[var(--border-default)]">
              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { id: 'ALL', label: '전체 20대 항목 (20)' },
                  { id: '기하학·연결성', label: '1. 박스와 선 분리/이동 어색함 해결 (7)' },
                  { id: '타겟·지시선', label: '2. 무번호 미니멀 타겟/지시선 고도화 (5)' },
                  { id: '3D 볼륨·입체감', label: '3. 3D 입체/볼륨 UI 컴포넌트화 (3)' },
                  { id: '정보 가독성·제원표', label: '4. KEY 가독성/좌상단 제원표 연동 (5)' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setAuditCategoryFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-lg type-caption font-bold transition-colors ${
                      auditCategoryFilter === tab.id
                        ? 'bg-[var(--accent)] text-[var(--fg-primary)]'
                        : 'bg-[var(--surface-default)] border border-[var(--border-default)] text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 20 Items Grid */}
            <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 md:grid-cols-2 gap-3.5 bg-[var(--surface-canvas)]">
              {filteredTwentyAuditItems.map((item) => (
                <div
                  key={item.index}
                  className="p-4 rounded-xl border transition-colors space-y-2 bg-[var(--surface-default)] border-[var(--border-default)] hover:border-accent/50 shadow-2xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded border font-mono font-bold type-caption tabular-nums bg-[var(--accent-soft)] border-accent/30 text-[var(--accent)]">
                      문제점 #{item.index} · {item.category}
                    </span>
                    <span className="type-caption font-bold flex items-center gap-1 text-[var(--status-success-fg)]">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      코드 반영 완료
                    </span>
                  </div>
                  <h3 className="type-control font-bold text-[var(--fg-primary)]">
                    {item.title}
                  </h3>
                  <div className="type-caption space-y-1 p-2.5 rounded-lg border bg-[var(--surface-subtle)] border-[var(--border-default)] text-[var(--fg-secondary)]">
                    <div>
                      <span className="font-bold text-[var(--accent)]">
                        해결 및 적용 내역:{' '}
                      </span>
                      <span className="text-[var(--fg-primary)] font-medium">
                        {item.problemSolved}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

class PocketPlanErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; errorMessage: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: any) {
    return {
      hasError: true,
      errorMessage: error?.message || String(error || '알 수 없는 렌더링 오류'),
    };
  }

  componentDidCatch(error: any, info: any) {
    console.warn('[PocketPlanErrorBoundary] Recovered from rendering error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          data-ui-v2="pocket-plan-error"
          className="h-full w-full flex flex-col items-center justify-center bg-[var(--surface-canvas)] text-[var(--fg-primary)] p-8 gap-4"
        >
          <div className="p-6 rounded-xl bg-[var(--surface-default)] border border-[var(--border-default)] max-w-md text-center space-y-3 shadow-2xl">
            <AlertTriangle className="w-10 h-10 text-[var(--status-warning-fg)] mx-auto" />
            <h3 className="type-section-title font-bold text-[var(--fg-primary)]">
              POCKET PLAN 화면 자동 복구 보호 가드
            </h3>
            <p className="type-caption text-[var(--fg-secondary)] leading-relaxed">
              장시간 작업 중 일시적인 렌더링 예외가 감지되어 작업 데이터 손실을 방지하고 화면을 보호했습니다. 아래 버튼을 누르면 최신 저장 상태로 즉시 복구됩니다.
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, errorMessage: '' })}
              className="px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--fg-primary)] font-bold type-caption cursor-pointer"
            >
              화면 즉시 복구하기
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export const PocketPlanDashboardWithBoundary: React.FC<PocketPlanDashboardProps> = (props) => (
  <PocketPlanErrorBoundary>
    <PocketPlanDashboard {...props} />
  </PocketPlanErrorBoundary>
);

export default PocketPlanDashboardWithBoundary;

