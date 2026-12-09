/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Compass,
  Layers,
  FileText,
  CheckCircle2,
  Clock,
  AlertCircle,
  Plus,
  Search,
  Filter,
  Trash2,
  ChevronRight,
  ChevronLeft,
  Download,
  Upload,
  RefreshCw,
  LocateFixed,
  ChevronDown,
  Settings,
  Columns2,
  Rows2,
  Square,
  Link2,
  Link2Off,
  ArrowLeftRight,
} from 'lucide-react';
import {
  GADataStore,
  GASheet,
  GAAnnotation,
  GALayout,
  DEFAULT_GA_LAYOUTS,
  isAnnotationInLayout,
} from './gaTypes';
import {
  loadGAStore,
  saveGAStore,
  getDefaultGAStore,
  mergeGAStoresNonDestructive,
  isSheetCustomUploaded,
  compactGAStoreForServerJson,
} from './gaStorage';
import GACanvas, { SyncedGAViewport, formatGASheetTitle } from './GACanvas';
import GALayoutModal from './GALayoutModal';

type CompareMode = 'single' | 'split-vertical' | 'split-horizontal';

interface GADashboardProps {
  tabId: string;
  dbPath?: string;
  currentUser?: {
    id: string;
    name: string;
    department?: string;
  };
  serverGaStore?: GADataStore | null;
  onSyncServerGaStore?: (store: GADataStore) => void;
}

export default function GADashboard({
  tabId,
  dbPath,
  currentUser,
  serverGaStore,
  onSyncServerGaStore,
}: GADashboardProps) {
  const [store, setStore] = useState<GADataStore | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [showSidePanel, setShowSidePanel] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'IN_PROGRESS' | 'RESOLVED'>('ALL');
  const [focusedAnnoId, setFocusedAnnoId] = useState<string | null>(null);

  // LAYOUT UI states
  const [showLayoutMenu, setShowLayoutMenu] = useState<boolean>(false);
  const [showLayoutModal, setShowLayoutModal] = useState<boolean>(false);

  // (3) 2개 도면 상/하 OR 좌/우 분할 비교 상태
  const [compareMode, setCompareMode] = useState<CompareMode>('single');
  const [compareSecondarySheetId, setCompareSecondarySheetId] = useState<string>('');
  const [syncCompareViewport, setSyncCompareViewport] = useState<boolean>(false);
  const [syncedViewport, setSyncedViewport] = useState<SyncedGAViewport | null>(null);
  const [splitRatio, setSplitRatio] = useState<number>(50); // 20 ~ 80 (%)
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const isDraggingSplitRef = useRef<boolean>(false);

  // 실수로 도면을 삭제하는 것을 방지하기 위한 삭제 확인 모달 상태
  const [deleteConfirmSheetId, setDeleteConfirmSheetId] = useState<string | null>(null);

  const resolvedUser = currentUser || {
    id: 'user-default',
    name: '설계담당자',
    department: '선체기본설계팀',
  };

  // Layout selection handler
  const handleSelectLayout = useCallback(
    (layoutId: string) => {
      setStore((prevStore) => {
        if (!prevStore) return prevStore;
        const updated = {
          ...prevStore,
          updatedAt: new Date().toISOString(),
          activeLayoutId: layoutId,
        };
        saveGAStore(updated, dbPath, 0).catch(() => {});
        onSyncServerGaStore?.(compactGAStoreForServerJson(updated));
        return updated;
      });
      setShowLayoutMenu(false);
    },
    [dbPath, onSyncServerGaStore]
  );

  // Layout list update handler (add/edit/delete)
  const handleUpdateLayouts = useCallback(
    (newLayouts: GALayout[]) => {
      setStore((prevStore) => {
        if (!prevStore) return prevStore;
        const updated = {
          ...prevStore,
          version: (prevStore.version || 0) + 1,
          updatedAt: new Date().toISOString(),
          layouts: newLayouts,
        };
        saveGAStore(updated, dbPath, 0).catch((e) => {
          console.error('Failed to save GA layouts update:', e);
        });
        onSyncServerGaStore?.(compactGAStoreForServerJson(updated));
        return updated;
      });
    },
    [dbPath, onSyncServerGaStore]
  );

  // 1. Initial Load (SessionCache + Server JSON + Tauri + IndexedDB + LocalStorage)
  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        setLoading(true);
        const data = await loadGAStore(dbPath, serverGaStore);
        if (isMounted) {
          setStore(data);
        }
      } catch (e) {
        console.error('Failed to load GA Store:', e);
        if (isMounted) {
          setStore(getDefaultGAStore());
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [dbPath]);

  // 1-2. 다중 사용자 도면/마크업 실시간 백그라운드 동기화 (로컬 최신 편집 내용이 초기화되지 않도록 엄격한 버전/타임스탬프 비교 후 반영)
  useEffect(() => {
    if (loading || saving) return;
    let cancelled = false;
    const syncTimer = window.setInterval(async () => {
      if (cancelled || saving) return;
      try {
        const remote = await loadGAStore(dbPath, serverGaStore);
        if (cancelled || !remote || !remote.sheets || remote.sheets.length === 0) return;
        setStore((prev) => {
          if (!prev) return remote;
          const prevTime = prev.updatedAt ? Date.parse(prev.updatedAt) || 0 : 0;
          const remoteTime = remote.updatedAt ? Date.parse(remote.updatedAt) || 0 : 0;
          const hasStrictlyNewerRemote =
            (remote.version || 0) > (prev.version || 0) ||
            (remoteTime > prevTime && (remote.version || 0) >= (prev.version || 0));

          if (hasStrictlyNewerRemote) {
            const merged = mergeGAStoresNonDestructive([remote, prev]) || remote;
            return {
              ...merged,
              activeSheetId: prev.activeSheetId || merged.activeSheetId,
              activeLayoutId: prev.activeLayoutId || merged.activeLayoutId,
            };
          }
          return prev;
        });
      } catch {
        // Ignore transient polling error
      }
    }, 3500);
    return () => {
      cancelled = true;
      window.clearInterval(syncTimer);
    };
  }, [dbPath, loading, saving, serverGaStore]);

  // 2. Auto-save helper (메인 Server JSON + Tauri + IndexedDB + LocalStorage 동시 영구 저장)
  const handlePersist = useCallback(
    async (updatedStore: GADataStore) => {
      const stamped: GADataStore = {
        ...updatedStore,
        updatedAt: new Date().toISOString(),
      };
      setStore(stamped);
      onSyncServerGaStore?.(compactGAStoreForServerJson(stamped));
      try {
        setSaving(true);
        await saveGAStore(stamped, dbPath, 0);
      } catch (e) {
        console.error('Failed to persist GA Store:', e);
      } finally {
        setSaving(false);
      }
    },
    [dbPath, onSyncServerGaStore]
  );

  // Sheet Updates (도면 교체/캘리브레이션/이름변경/검은선·초해상도 보정 변경 시 즉시 저장)
  const handleUpdateSheet = useCallback(
    (updatedSheet: GASheet) => {
      setStore((prevStore) => {
        if (!prevStore) return prevStore;
        const updatedSheets = prevStore.sheets.map((s) => (s.id === updatedSheet.id ? updatedSheet : s));
        const updatedStore: GADataStore = {
          ...prevStore,
          version: (prevStore.version || 0) + 1,
          updatedAt: new Date().toISOString(),
          sheets: updatedSheets,
        };
        onSyncServerGaStore?.(compactGAStoreForServerJson(updatedStore));
        saveGAStore(updatedStore, dbPath, 0).catch((e) => {
          console.error('Failed to persist GA Store sheet update:', e);
        });
        return updatedStore;
      });
    },
    [dbPath, onSyncServerGaStore]
  );

  // Sheet Drag & Drop Reorder (마우스 드래그로 도면-1, 도면-2 순서 변경 시 즉시 영구 저장)
  const handleReorderSheets = useCallback(
    (newSheets: GASheet[]) => {
      setStore((prevStore) => {
        if (!prevStore) return prevStore;
        const updatedStore: GADataStore = {
          ...prevStore,
          version: (prevStore.version || 0) + 1,
          updatedAt: new Date().toISOString(),
          sheets: newSheets,
        };
        onSyncServerGaStore?.(compactGAStoreForServerJson(updatedStore));
        saveGAStore(updatedStore, dbPath, 0).catch((e) => {
          console.error('Failed to persist GA Store sheet reorder:', e);
        });
        return updatedStore;
      });
    },
    [dbPath, onSyncServerGaStore]
  );

  // Annotations Updates (도형/노트/치수/텍스트 추가/수정/삭제 시 즉시 영구 저장)
  const handleUpdateAnnotations = useCallback(
    (newAnnotations: GAAnnotation[]) => {
      setStore((prevStore) => {
        if (!prevStore) return prevStore;
        const updatedStore: GADataStore = {
          ...prevStore,
          version: (prevStore.version || 0) + 1,
          updatedAt: new Date().toISOString(),
          annotations: newAnnotations,
        };
        onSyncServerGaStore?.(compactGAStoreForServerJson(updatedStore));
        saveGAStore(updatedStore, dbPath, 0).catch((e) => {
          console.error('Failed to persist GA Store annotations update:', e);
        });
        return updatedStore;
      });
    },
    [dbPath, onSyncServerGaStore]
  );

  // Sheet Switch (기준 도면 전환)
  const handleSwitchSheet = useCallback(
    (sheetId: string) => {
      setStore((prevStore) => {
        if (!prevStore) return prevStore;
        const updatedStore: GADataStore = {
          ...prevStore,
          updatedAt: new Date().toISOString(),
          activeSheetId: sheetId,
        };
        saveGAStore(updatedStore, dbPath, 0).catch(() => {});
        onSyncServerGaStore?.(compactGAStoreForServerJson(updatedStore));
        return updatedStore;
      });
    },
    [dbPath, onSyncServerGaStore]
  );

  // 분할 바(Divider) 드래그 리사이즈 이벤트
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!isDraggingSplitRef.current || !splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      if (compareMode === 'split-horizontal') {
        const pct = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
        setSplitRatio(Math.max(20, Math.min(80, Math.round(pct))));
      } else if (compareMode === 'split-vertical') {
        const pct = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
        setSplitRatio(Math.max(20, Math.min(80, Math.round(pct))));
      }
    };
    const onMouseUp = () => {
      isDraggingSplitRef.current = false;
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [compareMode]);

  // 상대 배율/이동량(Relative Delta) 기반 뷰포트 동기화: 사용자가 ALIGN 해놓은 두 도면의 개별 축척 비율을 그대로 유지하며 함께 이동/확대
  const handleViewportSyncChange = useCallback(
    (vp: { deltaScaleRatio: number; deltaOffsetX: number; deltaOffsetY: number; sourcePaneId: string }) => {
      if (!syncCompareViewport || compareMode === 'single') return;
      setSyncedViewport((prev) => ({
        ...vp,
        seq: (prev?.seq || 0) + 1,
      }));
    },
    [syncCompareViewport, compareMode]
  );

  if (loading || !store) {
    return (
      <div className="flex-1 flex items-center justify-center bg-brand-surface text-brand-on-surface">
        <div className="flex flex-col items-center gap-3">
          <RefreshCw className="w-8 h-8 animate-spin text-brand-primary" />
          <p className="text-sm font-semibold">호선일반배치(G/A) 도면 및 마크업 데이터를 불러오는 중입니다...</p>
        </div>
      </div>
    );
  }

  const activeSheet = store.sheets.find((s) => s.id === store.activeSheetId) || store.sheets[0];

  // 새 프로젝트 도면 시트 추가 핸들러 (도면-2, 도면-3, ... 무제한 추가 지원)
  const handleAddSheet = () => {
    const sample = getDefaultGAStore().sheets[0];
    const usedNums = store.sheets.map((s, idx) => {
      const m = (s.title || '').match(/^도면-(\d+)/);
      return m ? parseInt(m[1], 10) : idx + 1;
    });
    const nextNum = Math.max(1, ...usedNums) + 1;

    const newSheet: GASheet = {
      ...sample,
      id: `sheet-${Date.now()}`,
      title: `도면-${nextNum}`,
      uploadedAt: new Date().toISOString(),
    };
    handlePersist({
      ...store,
      version: (store.version || 0) + 1,
      sheets: [...store.sheets, newSheet],
      activeSheetId: newSheet.id,
    });
  };

  // 도면 삭제 요청 핸들러 (실수 방지를 위해 확인 팝업 모달 오픈)
  const handleRequestDeleteSheet = (sheetId: string) => {
    if (store.sheets.length <= 1) {
      alert('최소 1개의 도면 시트는 유지되어야 합니다.');
      return;
    }
    setDeleteConfirmSheetId(sheetId);
  };

  // 도면 삭제 확정 핸들러 (모달에서 [영구 삭제] 클릭 시 실행)
  const handleConfirmDeleteSheet = () => {
    if (!deleteConfirmSheetId) return;
    const sheetId = deleteConfirmSheetId;
    setDeleteConfirmSheetId(null);

    if (store.sheets.length <= 1) return;
    const remainingSheets = store.sheets.filter((s) => s.id !== sheetId);
    const nextActiveId =
      store.activeSheetId === sheetId ? remainingSheets[0].id : store.activeSheetId;
    if (compareSecondarySheetId === sheetId) {
      const alt = remainingSheets.find((s) => s.id !== nextActiveId) || remainingSheets[0];
      setCompareSecondarySheetId(alt.id);
    }
    handlePersist({
      ...store,
      version: (store.version || 0) + 1,
      sheets: remainingSheets,
      annotations: store.annotations.filter((a) => a.sheetId !== sheetId),
      activeSheetId: nextActiveId,
    });
  };

  // (3) 도면 분할 비교 모드 전환 (시트가 1개뿐일 때 비교 모드를 켜면 자동으로 두 번째 도면 시트를 생성)
  const handleChangeCompareMode = (nextMode: CompareMode) => {
    if (nextMode === 'single') {
      setCompareMode('single');
      return;
    }
    if (store.sheets.length < 2) {
      const sample = getDefaultGAStore().sheets[0];
      const newSheet: GASheet = {
        ...sample,
        id: `sheet-${Date.now()}`,
        title: '도면-2',
        uploadedAt: new Date().toISOString(),
      };
      const updatedSheets = [...store.sheets, newSheet];
      setCompareSecondarySheetId(newSheet.id);
      handlePersist({
        ...store,
        version: (store.version || 0) + 1,
        sheets: updatedSheets,
      });
    } else if (!compareSecondarySheetId || compareSecondarySheetId === activeSheet.id) {
      const other = store.sheets.find((s) => s.id !== activeSheet.id) || store.sheets[0];
      setCompareSecondarySheetId(other.id);
    }
    setCompareMode(nextMode);
  };

  const secondarySheet =
    store.sheets.find((s) => s.id === compareSecondarySheetId) ||
    store.sheets.find((s) => s.id !== activeSheet.id) ||
    activeSheet;

  // 기준 도면과 비교 도면 위치 맞바꾸기 (Swap)
  const handleSwapCompareSheets = () => {
    const primaryId = activeSheet.id;
    const secondaryId = secondarySheet.id;
    handleSwitchSheet(secondaryId);
    setCompareSecondarySheetId(primaryId);
  };

  const layouts = store.layouts || DEFAULT_GA_LAYOUTS;
  const activeLayoutId = store.activeLayoutId || 'all';
  const currentLayout = layouts.find((l) => l.id === activeLayoutId) || layouts[0];

  // Statistics filtered by active layout
  const layoutAnnotations = store.annotations.filter((a) =>
    isAnnotationInLayout(a, activeLayoutId, layouts)
  );
  const totalNotes = layoutAnnotations.filter((a) => a.type === 'note');
  const openNotes = totalNotes.filter((a) => a.noteData?.status === 'OPEN').length;
  const inProgressNotes = totalNotes.filter((a) => a.noteData?.status === 'IN_PROGRESS').length;
  const resolvedNotes = totalNotes.filter((a) => a.noteData?.status === 'RESOLVED').length;
  const totalShapes = layoutAnnotations.filter((a) => a.type !== 'note').length;

  // Filtered Notes for Side Panel (비교 모드일 때는 두 비교 시트의 노트를 모두 표시 가능)
  const visibleSheetIds =
    compareMode === 'single'
      ? new Set([activeSheet.id])
      : new Set([activeSheet.id, secondarySheet.id]);

  const filteredNotes = totalNotes.filter((note) => {
    if (!visibleSheetIds.has(note.sheetId)) return false;
    if (statusFilter !== 'ALL' && note.noteData?.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchTitle = note.noteData?.title.toLowerCase().includes(q);
      const matchContent = note.noteData?.content.toLowerCase().includes(q);
      const matchAuthor = note.noteData?.author.name.toLowerCase().includes(q);
      return matchTitle || matchContent || matchAuthor;
    }
    return true;
  });

  const targetDeleteSheetIdx = deleteConfirmSheetId
    ? store.sheets.findIndex((s) => s.id === deleteConfirmSheetId)
    : -1;
  const targetDeleteSheet = targetDeleteSheetIdx >= 0 ? store.sheets[targetDeleteSheetIdx] : null;
  const targetDeleteSheetLabel = targetDeleteSheet
    ? formatGASheetTitle(targetDeleteSheet, targetDeleteSheetIdx)
    : '';
  const targetDeleteAnnoCount = deleteConfirmSheetId
    ? store.annotations.filter((a) => a.sheetId === deleteConfirmSheetId).length
    : 0;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-brand-surface text-brand-on-surface">
      {/* LAYOUT Management Modal */}
      {showLayoutModal && (
        <GALayoutModal
          layouts={layouts}
          activeLayoutId={activeLayoutId}
          annotations={store.annotations}
          onSelectLayout={handleSelectLayout}
          onUpdateLayouts={handleUpdateLayouts}
          onClose={() => setShowLayoutModal(false)}
        />
      )}

      {/* 실수로 도면을 삭제하는 것을 방지하는 전용 확인 팝업 모달 */}
      {targetDeleteSheet && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setDeleteConfirmSheetId(null)}
        >
          <div
            className="w-full max-w-md bg-slate-900 border border-rose-500/50 rounded-2xl shadow-2xl p-6 text-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3.5">
              <div className="p-2.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-400 shrink-0">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-bold text-white">도면 시트 삭제 확인</h3>
                <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">
                  선택하신 <strong className="text-rose-300 font-bold">[{targetDeleteSheetLabel}]</strong> 도면을 정말 삭제하시겠습니까?
                </p>
                <div className="mt-3 p-3 rounded-xl bg-slate-950/90 border border-slate-800 text-[11px] text-slate-400 space-y-1">
                  <div>
                    • 도면 이름: <span className="text-slate-200 font-semibold">{targetDeleteSheetLabel}</span>
                  </div>
                  <div>
                    • 포함된 마크업/검토노트: <span className="text-rose-300 font-semibold">{targetDeleteAnnoCount}건</span> (도면 삭제 시 함께 삭제됨)
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmSheetId(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
              >
                취소 (유지)
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteSheet}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-lg shadow-rose-900/40 transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>도면 영구 삭제</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Status & Summary Bar - Clean & Soft Gradient Layout */}
      <div className="px-4 py-2 border-b border-slate-800/80 bg-gradient-to-r from-slate-900/90 via-slate-850/80 to-slate-900/90 flex items-center justify-between gap-2 shrink-0 flex-wrap">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <div className="p-1 rounded-md bg-slate-800 border border-slate-700/60 text-slate-300">
              <Compass className="w-4 h-4 text-indigo-400" />
            </div>
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-bold text-slate-200">호선일반배치 (G/A)</h2>
              {saving && <span className="text-[10px] text-amber-400/90 animate-pulse font-medium">저장 중...</span>}
            </div>
          </div>

          {/* LAYOUT Selector Dropdown */}
          <div className="relative">
            <button
              onClick={() => setShowLayoutMenu(!showLayoutMenu)}
              className="flex items-center gap-2 px-3 py-1 rounded-xl bg-slate-800/90 hover:bg-slate-750 border border-slate-700/80 text-slate-100 font-semibold text-xs transition-all shadow-xs cursor-pointer"
              title="분야별 LAYOUT 선택 (선장, 선체, 기관, 전기 등 담당 분야만 조회)"
            >
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: currentLayout.color || '#3b82f6' }}
              />
              <span className="truncate max-w-[160px]">{currentLayout.name}</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            {showLayoutMenu && (
              <div className="absolute left-0 top-full mt-1.5 w-64 bg-slate-900 border border-slate-750 shadow-2xl rounded-2xl p-2 z-50 animate-fade-slide-up">
                <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-slate-800 mb-1">
                  <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5 text-indigo-400" /> 분야별 LAYOUT 선택
                  </span>
                  <button
                    onClick={() => {
                      setShowLayoutMenu(false);
                      setShowLayoutModal(true);
                    }}
                    className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                    title="LAYOUT 추가/편집/삭제 관리"
                  >
                    <Settings className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-0.5 max-h-60 overflow-y-auto">
                  {layouts.map((l) => {
                    const isSel = l.id === activeLayoutId;
                    const count = store.annotations.filter((a) =>
                      isAnnotationInLayout(a, l.id, layouts)
                    ).length;
                    return (
                      <button
                        key={l.id}
                        onClick={() => handleSelectLayout(l.id)}
                        className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs text-left transition-all cursor-pointer ${
                          isSel
                            ? 'bg-indigo-600/30 text-white font-bold border border-indigo-500/50'
                            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        <div className="flex items-center gap-2 truncate pr-2">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: l.color || '#3b82f6' }}
                          />
                          <span className="truncate">{l.name}</span>
                        </div>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 font-mono">
                          {count}건
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-1.5 pt-1.5 border-t border-slate-800 flex items-center justify-between px-1">
                  <button
                    onClick={() => {
                      setShowLayoutMenu(false);
                      setShowLayoutModal(true);
                    }}
                    className="w-full flex items-center justify-center gap-1 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 text-xs font-semibold transition-all cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>LAYOUT 추가 / 관리</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* (3) 2개 도면 분할 비교 컨트롤러 (단일 / 상·하 비교 / 좌·우 비교) */}
          <div className="flex items-center gap-1 bg-slate-850/90 p-0.5 rounded-xl border border-slate-750/80 text-xs">
            <button
              onClick={() => handleChangeCompareMode('single')}
              title="단일 도면 전체화면 보기"
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                compareMode === 'single'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
              }`}
            >
              <Square className="w-3 h-3" />
              <span>단일 보기</span>
            </button>
            <button
              onClick={() => handleChangeCompareMode('split-vertical')}
              title="2개의 도면을 상/하로 분리하여 한눈에 비교합니다"
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                compareMode === 'split-vertical'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
              }`}
            >
              <Rows2 className="w-3.5 h-3.5" />
              <span>상/하 비교</span>
            </button>
            <button
              onClick={() => handleChangeCompareMode('split-horizontal')}
              title="2개의 도면을 좌/우로 분리하여 한눈에 비교합니다"
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                compareMode === 'split-horizontal'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span>좌/우 비교</span>
            </button>
          </div>

          {/* 비교 모드 활성화 시 추가 제어 옵션 (ALIGN 비율 유지 줌/이동 연동, 도면 위치 스왑, 50:50 비율 초기화) */}
          {compareMode !== 'single' && (
            <div className="flex items-center gap-1.5 bg-indigo-950/40 px-2 py-0.5 rounded-xl border border-indigo-500/30 text-xs">
              <button
                onClick={() => {
                  // 연동 버튼을 켜거나 끌 때 기존 syncedViewport 잔여 델타를 비워 현재 ALIGN된 각 도면의 축척/위치가 절대 초기화되지 않도록 보장
                  setSyncedViewport(null);
                  setSyncCompareViewport((prev) => !prev);
                }}
                title="개별 이동 상태에서 두 도면의 축척과 위치(ALIGN)를 맞춘 뒤 켜면, 맞춘 비율을 그대로 유지한 채 함께 확대/이동됩니다"
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                  syncCompareViewport
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40 shadow-xs'
                    : 'text-slate-300 hover:text-white bg-slate-800/70 border border-slate-700/70'
                }`}
              >
                {syncCompareViewport ? (
                  <Link2 className="w-3.5 h-3.5 text-cyan-400" />
                ) : (
                  <Link2Off className="w-3.5 h-3.5 text-amber-400" />
                )}
                <span>{syncCompareViewport ? '줌/이동 연동 ON (ALIGN 비율 유지)' : '개별 이동 (ALIGN 축척 조절)'}</span>
              </button>

              <button
                onClick={handleSwapCompareSheets}
                title="기준 도면과 비교 도면의 위치를 맞바꿉니다"
                className="flex items-center gap-1 px-2 py-1 rounded-lg text-indigo-200 hover:text-white hover:bg-indigo-500/20 font-semibold transition-colors cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-indigo-400" />
                <span>위치 교대</span>
              </button>

              {splitRatio !== 50 && (
                <button
                  onClick={() => setSplitRatio(50)}
                  title="분할 화면 비율을 50:50으로 초기화"
                  className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 hover:text-white font-mono text-[10px] cursor-pointer"
                >
                  50:50
                </button>
              )}
            </div>
          )}
        </div>

        {/* Status Counters & Right-side Actions (도면 추가 / 검토의견 / 맨 오른쪽 도면 삭제) */}
        <div className="flex items-center gap-2 text-xs">
          <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-850/80 border border-slate-750/70 text-slate-300 text-[11px]">
            <span className="font-semibold text-slate-200">{totalNotes.length}</span>
            <span className="text-slate-400">노트</span>
            <span className="text-slate-650">|</span>
            <span className="flex items-center gap-1 text-slate-300" title="미결">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-400/80"></span> {openNotes}
            </span>
            <span className="flex items-center gap-1 text-slate-300" title="진행">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400/80"></span> {inProgressNotes}
            </span>
            <span className="flex items-center gap-1 text-slate-300" title="완료">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400/80"></span> {resolvedNotes}
            </span>
          </div>

          <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-850/80 border border-slate-750/70 text-slate-300 text-[11px]">
            <span className="font-semibold text-slate-200">{totalShapes}</span>
            <span className="text-slate-400">마크업</span>
          </div>

          <button
            onClick={handleAddSheet}
            title="새 프로젝트 도면 시트를 추가합니다"
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-750 border border-slate-700/60 text-slate-300 hover:text-white font-medium text-xs transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-indigo-400" />
            <span>도면 추가</span>
          </button>

          <button
            onClick={() => setShowSidePanel(!showSidePanel)}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium transition-all cursor-pointer ${
              showSidePanel
                ? 'bg-gradient-to-r from-slate-750 to-slate-700 text-white border-slate-600/70 shadow-xs'
                : 'bg-slate-800/70 border-slate-750 text-slate-400 hover:text-slate-200 hover:bg-slate-750'
            }`}
          >
            <FileText className="w-3.5 h-3.5 text-indigo-300" />
            <span>검토의견</span>
          </button>

          {/* 맨 오른쪽에만 배치된 도면 삭제 버튼 (클릭 시 확인 팝업 발생) */}
          {store.sheets.length > 1 && (
            <button
              type="button"
              onClick={() => handleRequestDeleteSheet(activeSheet.id)}
              title={`현재 선택된 [${formatGASheetTitle(activeSheet, store.sheets.findIndex((s) => s.id === activeSheet.id))}] 도면을 삭제합니다 (확인 팝업 표시)`}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-600/30 border border-rose-500/40 text-rose-300 hover:text-white font-semibold text-xs transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-400" />
              <span>도면 삭제</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Body: Single or Split Comparison Canvas + Collapsible Review Side Panel */}
      <div className="flex-1 flex min-h-0 relative overflow-hidden">
        {/* Focus Banner (검토 의견 위치 이동 시 해제 버튼 제공) */}
        {focusedAnnoId && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2.5 bg-slate-900/95 border border-brand-primary text-white text-xs px-4 py-2 rounded-full shadow-2xl backdrop-blur-md animate-fade-slide-up">
            <LocateFixed className="w-4 h-4 text-brand-primary animate-pulse shrink-0" />
            <span className="font-semibold">
              검토 노트 위치로 이동되었습니다.
            </span>
            <button
              onClick={() => setFocusedAnnoId(null)}
              className="ml-2 px-2.5 py-1 rounded-full bg-brand-primary hover:bg-brand-primary-high text-white font-bold cursor-pointer text-[11px] transition-all shadow-xs"
            >
              포커스 해제 (ESC)
            </button>
          </div>
        )}

        {/* Canvas Workspace Container (단일 보기 / 상·하 분리 비교 / 좌·우 분리 비교) */}
        <div
          ref={splitContainerRef}
          className={`flex-1 flex min-w-0 min-h-0 relative overflow-hidden ${
            compareMode === 'split-vertical' ? 'flex-col' : 'flex-row'
          }`}
        >
          {/* Primary Drawing Pane */}
          <div
            style={
              compareMode === 'single'
                ? { flex: '1 1 0%' }
                : compareMode === 'split-horizontal'
                ? { width: `${splitRatio}%` }
                : { height: `${splitRatio}%` }
            }
            className="flex flex-col min-w-0 min-h-0 relative overflow-hidden"
          >
            <GACanvas
              paneId="primary"
              paneBadge={
                compareMode === 'split-vertical'
                  ? '상단 도면'
                  : compareMode === 'split-horizontal'
                  ? '좌측 도면'
                  : undefined
              }
              sheet={activeSheet}
              allSheets={store.sheets}
              annotations={store.annotations}
              layouts={layouts}
              activeLayoutId={activeLayoutId}
              onSelectLayout={handleSelectLayout}
              onOpenLayoutModal={() => setShowLayoutModal(true)}
              currentUser={resolvedUser}
              focusedAnnoId={focusedAnnoId}
              onClearFocus={() => setFocusedAnnoId(null)}
              onUpdateAnnotations={handleUpdateAnnotations}
              onUpdateSheet={handleUpdateSheet}
              onSwitchSheet={handleSwitchSheet}
              onReorderSheets={handleReorderSheets}
              onAddSheet={handleAddSheet}
              onRequestDeleteSheet={handleRequestDeleteSheet}
              externalViewport={syncCompareViewport && compareMode !== 'single' ? syncedViewport : null}
              onViewportSyncChange={handleViewportSyncChange}
              dbPath={dbPath}
            />
          </div>

          {/* Resizable Split Divider & Secondary Drawing Pane when Comparison Mode is active */}
          {compareMode !== 'single' && (
            <>
              <div
                onMouseDown={(e) => {
                  e.preventDefault();
                  isDraggingSplitRef.current = true;
                }}
                title="드래그하여 비교 화면 분할 비율을 조절합니다"
                className={`shrink-0 bg-slate-800 hover:bg-indigo-500 transition-colors flex items-center justify-center z-30 ${
                  compareMode === 'split-horizontal'
                    ? 'w-1.5 cursor-col-resize border-x border-slate-700'
                    : 'h-1.5 cursor-row-resize border-y border-slate-700'
                }`}
              >
                <div
                  className={`rounded-full bg-slate-400 ${
                    compareMode === 'split-horizontal' ? 'w-0.5 h-8' : 'h-0.5 w-8'
                  }`}
                />
              </div>

              <div
                style={
                  compareMode === 'split-horizontal'
                    ? { width: `${100 - splitRatio}%` }
                    : { height: `${100 - splitRatio}%` }
                }
                className="flex flex-col min-w-0 min-h-0 relative overflow-hidden"
              >
                <GACanvas
                  paneId="secondary"
                  paneBadge={compareMode === 'split-vertical' ? '하단 비교 도면' : '우측 비교 도면'}
                  sheet={secondarySheet}
                  allSheets={store.sheets}
                  annotations={store.annotations}
                  layouts={layouts}
                  activeLayoutId={activeLayoutId}
                  onSelectLayout={handleSelectLayout}
                  onOpenLayoutModal={() => setShowLayoutModal(true)}
                  currentUser={resolvedUser}
                  focusedAnnoId={focusedAnnoId}
                  onClearFocus={() => setFocusedAnnoId(null)}
                  onUpdateAnnotations={handleUpdateAnnotations}
                  onUpdateSheet={handleUpdateSheet}
                  onSwitchSheet={(targetId) => setCompareSecondarySheetId(targetId)}
                  onReorderSheets={handleReorderSheets}
                  onAddSheet={handleAddSheet}
                  onRequestDeleteSheet={handleRequestDeleteSheet}
                  externalViewport={syncCompareViewport ? syncedViewport : null}
                  onViewportSyncChange={handleViewportSyncChange}
                  dbPath={dbPath}
                />
              </div>
            </>
          )}
        </div>

        {/* Right Collapsible Review Notes Panel */}
        {showSidePanel && (
          <div className="w-80 border-l border-brand-outline bg-brand-surface-high flex flex-col shrink-0 z-20 shadow-xl animate-fade-slide-up">
            {/* Panel Header */}
            <div className="p-4 border-b border-brand-outline flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-brand-primary" />
                <h3 className="font-bold text-sm text-brand-on-surface">도면 검토 의견 목록</h3>
              </div>
              <span className="text-xs text-brand-on-surface-variant font-mono">{filteredNotes.length}건</span>
            </div>

            {/* Filter & Search Bar */}
            <div className="p-3 border-b border-brand-outline flex flex-col gap-2 bg-brand-surface">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-brand-on-surface-variant" />
                <input
                  type="text"
                  placeholder="제목, 내용, 작성자 검색..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-brand-surface-high border border-brand-outline rounded-lg pl-8 pr-3 py-1.5 text-xs text-brand-on-surface focus:outline-hidden focus:border-brand-primary"
                />
              </div>

              {/* Status Filter Pills */}
              <div className="flex items-center gap-1 text-[11px]">
                {(['ALL', 'OPEN', 'IN_PROGRESS', 'RESOLVED'] as const).map((st) => (
                  <button
                    key={st}
                    onClick={() => setStatusFilter(st)}
                    className={`flex-1 py-1 rounded font-semibold transition-colors cursor-pointer ${
                      statusFilter === st
                        ? 'bg-brand-primary text-white'
                        : 'text-brand-on-surface-variant hover:text-brand-on-surface bg-brand-surface-high'
                    }`}
                  >
                    {st === 'ALL' ? '전체' : st === 'OPEN' ? '미결' : st === 'IN_PROGRESS' ? '진행' : '완료'}
                  </button>
                ))}
              </div>
            </div>

            {/* Notes List */}
            <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2.5">
              {filteredNotes.length === 0 ? (
                <div className="py-12 text-center text-xs text-brand-on-surface-variant leading-relaxed">
                  검토 노트가 없습니다.
                  <br />
                  도면에서 우클릭하거나 상단 도구 모음의 [노트] 도구를 선택하여 새 검토 의견을 등록하세요.
                </div>
              ) : (
                filteredNotes.map((note) => {
                  const isFocused = focusedAnnoId === note.id;
                  const noteSheetIdx = store.sheets.findIndex((s) => s.id === note.sheetId);
                  const noteSheetObj = noteSheetIdx >= 0 ? store.sheets[noteSheetIdx] : null;
                  const noteSheetLabel = noteSheetObj ? formatGASheetTitle(noteSheetObj, noteSheetIdx) : '';
                  return (
                    <div
                      key={note.id}
                      onClick={() => setFocusedAnnoId(focusedAnnoId === note.id ? null : note.id)}
                      className={`p-3 rounded-xl border transition-all flex flex-col gap-2 text-xs shadow-xs cursor-pointer ${
                        isFocused
                          ? 'border-brand-primary bg-brand-primary/10 ring-1 ring-brand-primary'
                          : 'border-brand-outline bg-brand-surface hover:border-brand-primary/60 hover:bg-brand-surface-high'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              note.noteData?.status === 'RESOLVED'
                                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                : note.noteData?.status === 'IN_PROGRESS'
                                ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                                : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                            }`}
                          >
                            {note.noteData?.status === 'RESOLVED'
                              ? '조치 완료'
                              : note.noteData?.status === 'IN_PROGRESS'
                              ? '검토 중'
                              : '조치 필요'}
                          </span>
                          {compareMode !== 'single' && noteSheetLabel && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-800 text-indigo-300 text-[10px] font-semibold">
                              {noteSheetLabel}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 text-brand-on-surface-variant">
                          <LocateFixed className="w-3 h-3 text-brand-primary" />
                          <span className="text-[10px] font-mono">
                            {note.noteData?.createdAt
                              ? new Date(note.noteData.createdAt).toLocaleDateString('ko-KR')
                              : ''}
                          </span>
                        </div>
                      </div>

                      <h4 className="font-bold text-brand-on-surface text-sm line-clamp-1">
                        {note.noteData?.title || '(제목 없음)'}
                      </h4>
                      <p className="text-brand-on-surface-variant line-clamp-2 leading-relaxed">
                        {note.noteData?.content || '(상세 내용 없음)'}
                      </p>

                      <div className="pt-2 border-t border-brand-outline/60 flex items-center justify-between text-[11px] text-brand-on-surface-variant">
                        <span>
                          작성자: <strong className="text-brand-on-surface">{note.noteData?.author.name}</strong> (
                          {note.noteData?.author.department})
                        </span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (confirm('이 검토 노트를 삭제하시겠습니까?')) {
                              handleUpdateAnnotations(store.annotations.filter((a) => a.id !== note.id));
                              if (focusedAnnoId === note.id) setFocusedAnnoId(null);
                            }
                          }}
                          className="text-rose-400 hover:text-rose-300 cursor-pointer p-1"
                          title="노트 삭제"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
