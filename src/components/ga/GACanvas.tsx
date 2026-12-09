/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  Move,
  MousePointer,
  MessageSquarePlus,
  Square,
  Circle,
  ArrowUpRight,
  Cloud,
  Type,
  Trash2,
  Download,
  FileSpreadsheet,
  Upload,
  RefreshCw,
  Compass,
  Check,
  ChevronRight,
  Layers,
  Sparkles,
  Ruler,
  Plus,
  Edit3,
  Sliders,
  X,
  GripVertical,
} from 'lucide-react';
import {
  GASheet,
  GAAnnotation,
  ShapeType,
  GACalibration,
  GALayout,
  GALineEnhancement,
  DEFAULT_GA_LAYOUTS,
  isAnnotationInLayout,
} from './gaTypes';
import {
  worldToImage,
  imageToWorld,
  worldSizeToImage,
  imageSizeToWorld,
  calculateMeasuredDistance,
} from './gaCoordinates';
import {
  exportHighResolutionGAImage,
  exportGANotesToExcel,
  uploadGAImage,
  upscaleAndSharpenGADrawingImage,
  getDrawingImageUrlCandidates,
  resolveDrawingImageUrl,
  setSessionDrawingBlobUrl,
  getSheetVersionSignature,
} from './gaStorage';
import { getSafeImageDimensions } from './gaImageHelper';
import GANoteModal from './GANoteModal';
import CalibrationModal from './CalibrationModal';
import { isTauri } from '../../lib/isTauri';
import { useIsLightMode } from '../../utils/themeColorAdapter';

export interface SyncedGAViewport {
  deltaScaleRatio: number;
  deltaOffsetX: number;
  deltaOffsetY: number;
  sourcePaneId: string;
  seq: number;
}

interface GACanvasProps {
  sheet: GASheet;
  allSheets: GASheet[];
  annotations: GAAnnotation[];
  layouts?: GALayout[];
  activeLayoutId?: string;
  onSelectLayout?: (layoutId: string) => void;
  onOpenLayoutModal?: () => void;
  currentUser: {
    id: string;
    name: string;
    department?: string;
  };
  focusedAnnoId?: string | null;
  onClearFocus?: () => void;
  onUpdateAnnotations: (newAnnos: GAAnnotation[]) => void;
  onUpdateSheet: (updatedSheet: GASheet) => void;
  onSwitchSheet: (sheetId: string) => void;
  onReorderSheets?: (newSheets: GASheet[]) => void;
  onAddSheet?: () => void;
  onRequestDeleteSheet?: (sheetId: string) => void;
  paneId?: string;
  paneBadge?: string;
  externalViewport?: SyncedGAViewport | null;
  onViewportSyncChange?: (vp: {
    deltaScaleRatio: number;
    deltaOffsetX: number;
    deltaOffsetY: number;
    sourcePaneId: string;
  }) => void;
  dbPath?: string;
}

type ActiveTool = 'select' | 'hand' | 'note' | 'rect' | 'circle' | 'arrow' | 'cloud' | 'text' | 'measure';

const COLOR_PALETTE = ['#38bdf8', '#f43f5e', '#10b981', '#fbbf24', '#c084fc', '#ffffff'];

const LINE_COLOR_PRESETS = [
  { label: '순수 블랙', value: '#000000' },
  { label: '딥 차콜', value: '#111827' },
  { label: '딥 네이비', value: '#0f172a' },
  { label: '코발트 블루', value: '#1d4ed8' },
  { label: '다크 크림슨', value: '#991b1b' },
  { label: '다크 에메랄드', value: '#065f46' },
];

export function formatGASheetTitle(sheet: GASheet, idx: number): string {
  const raw = (sheet.title || '').trim();
  if (!raw) return `도면-${idx + 1}`;
  if (/^Sheet\s*1.*?$/i.test(raw)) return '도면-1';
  if (/^Sheet\s*2.*?$/i.test(raw)) return '도면-2';
  return raw;
}

export default function GACanvas({
  sheet,
  allSheets,
  annotations,
  layouts = DEFAULT_GA_LAYOUTS,
  activeLayoutId = 'all',
  onSelectLayout,
  onOpenLayoutModal,
  currentUser,
  focusedAnnoId,
  onClearFocus,
  onUpdateAnnotations,
  onUpdateSheet,
  onSwitchSheet,
  onReorderSheets,
  onAddSheet,
  onRequestDeleteSheet,
  paneId = 'primary',
  paneBadge,
  externalViewport,
  onViewportSyncChange,
  dbPath,
}: GACanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isLightMode = useIsLightMode();

  // Viewport Transform: Scale & Pan (프로젝트별 + 패널별 + 시트별 격리 지속 보존)
  const getViewportStorageKeys = useCallback(
    (targetSheetId: string) => {
      const prefix = `ga_viewport_${(dbPath || 'default').replace(/[^a-zA-Z0-9_-]/g, '_')}_${paneId}_${targetSheetId}`;
      return {
        scaleKey: `${prefix}_scale`,
        panKey: `${prefix}_pan`,
      };
    },
    [dbPath, paneId]
  );

  const [scale, setScale] = useState<number>(() => {
    try {
      const { scaleKey } = getViewportStorageKeys(sheet?.id || 'sheet-1');
      const saved = localStorage.getItem(scaleKey);
      if (saved) {
        const val = parseFloat(saved);
        if (!isNaN(val) && val > 0.02 && val < 20) return val;
      }
    } catch {}
    return 0.16; // 기본 배율 16%
  });
  const [pan, setPan] = useState<{ x: number; y: number }>(() => {
    try {
      const { panKey } = getViewportStorageKeys(sheet?.id || 'sheet-1');
      const saved = localStorage.getItem(panKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed.x === 'number' && typeof parsed.y === 'number') return parsed;
      }
    } catch {}
    return { x: 20, y: 20 };
  });

  // 동기 뷰포트 레퍼런스 (상/하·좌/우 도면 ALIGN 완료 후 연동 버튼 클릭 시 초기화 없이 상대 배율/이동량만 정확히 연동)
  const viewportRef = useRef<{ scale: number; pan: { x: number; y: number } }>({
    scale,
    pan,
  });
  useEffect(() => {
    viewportRef.current = { scale, pan };
  }, [scale, pan]);

  const lastAppliedSeqRef = useRef<number>(externalViewport?.seq || 0);
  const prevSheetIdRef = useRef<string>(sheet?.id || '');

  // Inline Sheet Title Editing State (도면-1, 도면-2... 텍스트 편집)
  const [editingSheetId, setEditingSheetId] = useState<string | null>(null);
  const [editingSheetTitle, setEditingSheetTitle] = useState<string>('');

  // Sheet Tab Drag-and-Drop Reordering State (도면-1, 도면-2... 마우스 드래그 위치 조절)
  const [draggedSheetId, setDraggedSheetId] = useState<string | null>(null);
  const [dragOverSheetId, setDragOverSheetId] = useState<string | null>(null);

  // Line Darkness, Sharpness & Super-Resolution Enhancer Popover State
  const [showLineEnhancer, setShowLineEnhancer] = useState<boolean>(false);
  const [isUpscalingImage, setIsUpscalingImage] = useState<boolean>(false);

  // Text Annotation Create/Edit Modal State (도면 내 텍스트 라벨 생성 및 수정)
  const [textModalState, setTextModalState] = useState<{
    mode: 'create' | 'edit';
    annoId?: string;
    imgX: number;
    imgY: number;
    text: string;
    fontSize: number;
    color: string;
  } | null>(null);

  const isApplyingExternalViewportRef = useRef<boolean>(false);

  // 현재 도면의 확대/이동 변화량(상대 Delta)을 반대쪽 비교 도면에 전달 (각 도면의 현재 ALIGN 배율과 위치를 100% 보존하면서 동기 이동)
  const emitViewportDelta = useCallback(
    (
      prevScale: number,
      prevPan: { x: number; y: number },
      nextScale: number,
      nextPan: { x: number; y: number }
    ) => {
      viewportRef.current = { scale: nextScale, pan: nextPan };
      if (!onViewportSyncChange || isApplyingExternalViewportRef.current) return;
      const deltaScaleRatio = nextScale / Math.max(0.0001, prevScale);
      const deltaOffsetX = nextPan.x - prevPan.x * deltaScaleRatio;
      const deltaOffsetY = nextPan.y - prevPan.y * deltaScaleRatio;
      if (
        Math.abs(deltaScaleRatio - 1) < 1e-6 &&
        Math.abs(deltaOffsetX) < 0.01 &&
        Math.abs(deltaOffsetY) < 0.01
      ) {
        return;
      }
      onViewportSyncChange({
        deltaScaleRatio,
        deltaOffsetX,
        deltaOffsetY,
        sourcePaneId: paneId,
      });
    },
    [onViewportSyncChange, paneId]
  );

  // 반대쪽 비교 도면에서 발생한 상대 확대/이동 Delta를 현재 도면의 ALIGN 상태 위에 그대로 누적 반영
  useEffect(() => {
    if (!externalViewport) return;
    if (externalViewport.seq === lastAppliedSeqRef.current) return;
    lastAppliedSeqRef.current = externalViewport.seq;
    if (externalViewport.sourcePaneId === paneId) return;

    isApplyingExternalViewportRef.current = true;
    const currScale = viewportRef.current.scale;
    const currPan = viewportRef.current.pan;
    const nextScale = Math.max(0.02, Math.min(20, currScale * externalViewport.deltaScaleRatio));
    const actualRatio = nextScale / Math.max(0.0001, currScale);
    const nextPan = {
      x: currPan.x * actualRatio + externalViewport.deltaOffsetX,
      y: currPan.y * actualRatio + externalViewport.deltaOffsetY,
    };

    viewportRef.current = { scale: nextScale, pan: nextPan };
    setScale(nextScale);
    setPan(nextPan);

    const t = window.setTimeout(() => {
      isApplyingExternalViewportRef.current = false;
    }, 25);
    return () => window.clearTimeout(t);
  }, [externalViewport, paneId]);

  // Debounce localStorage updates to prevent synchronous disk I/O blocking during smooth dragging/zooming
  useEffect(() => {
    if (!sheet?.id) return;
    const { scaleKey, panKey } = getViewportStorageKeys(sheet.id);
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(scaleKey, String(scale));
        localStorage.setItem(panKey, JSON.stringify(pan));
      } catch {}
    }, 180);
    return () => clearTimeout(timer);
  }, [sheet?.id, scale, pan, getViewportStorageKeys]);

  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [panStart, setPanStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Tool State
  const [tool, setTool] = useState<ActiveTool>('select');
  const [selectedColor, setSelectedColor] = useState<string>('#38bdf8');
  const [strokeWidth, setStrokeWidth] = useState<number>(3);
  const [selectedAnnoId, setSelectedAnnoId] = useState<string | null>(null);

  // Measure Tool State
  const [activeMeasure, setActiveMeasure] = useState<{
    start: { x: number; y: number };
    end: { x: number; y: number };
  } | null>(null);
  const [measurePt1, setMeasurePt1] = useState<{ x: number; y: number } | null>(null);
  const [measureHover, setMeasureHover] = useState<{ x: number; y: number } | null>(null);
  const [isCalibratingByMeasure, setIsCalibratingByMeasure] = useState<boolean>(true);
  const [measureCalibInput, setMeasureCalibInput] = useState<string>('');
  const lastCenteredAnnoIdRef = useRef<string | null>(null);
  const panRafRef = useRef<number | null>(null);

  // Shape Creation Drag State
  const [isDrawing, setIsDrawing] = useState<boolean>(false);
  const [drawStart, setDrawStart] = useState<{ x: number; y: number } | null>(null);
  const [currentDraw, setCurrentDraw] = useState<{ x: number; y: number } | null>(null);

  // Shape Transform (Drag Move & Resize) State
  const [isDraggingShape, setIsDraggingShape] = useState<boolean>(false);
  const [shapeDragStart, setShapeDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [initialShapeCoord, setInitialShapeCoord] = useState<{
    x: number;
    y: number;
    width?: number;
    height?: number;
    points?: Array<{ x: number; y: number }>;
  } | null>(null);
  const [activeHandle, setActiveHandle] = useState<string | null>(null); // 'head', 'tail', 'nw', 'ne', 'se', 'sw'

  // Context Menu State (우클릭 메뉴)
  const [contextMenu, setContextMenu] = useState<{
    visible: boolean;
    x: number;
    y: number;
    imgX: number;
    imgY: number;
  } | null>(null);

  // Modals
  const [editingNote, setEditingNote] = useState<GAAnnotation | null>(null);
  const [calibrationTargetSheet, setCalibrationTargetSheet] = useState<GASheet | null>(null);
  const [isExportingImage, setIsExportingImage] = useState<boolean>(false);
  const [isExportingExcel, setIsExportingExcel] = useState<boolean>(false);
  const [isUploadingImage, setIsUploadingImage] = useState<boolean>(false);

  // Canvas Image Source with multi-candidate fallback & native background resolution
  const [canvasImageUrl, setCanvasImageUrl] = useState<string>(sheet.imageUrl || sheet.sharedDataUrl || '');

  useEffect(() => {
    let isCancelled = false;
    const candidates = getDrawingImageUrlCandidates(sheet, dbPath);
    if (candidates.length > 0) {
      setCanvasImageUrl(candidates[0]);
    } else if (sheet.imageUrl) {
      setCanvasImageUrl(sheet.imageUrl);
    } else if (sheet.sharedDataUrl) {
      setCanvasImageUrl(sheet.sharedDataUrl);
    }

    // Tauri 백엔드 또는 공유 폴더에서 도면 바이트 복원 확인
    resolveDrawingImageUrl(sheet, dbPath).then((resolvedUrl) => {
      if (!isCancelled && resolvedUrl) {
        setCanvasImageUrl((curr) => (curr !== resolvedUrl ? resolvedUrl : curr));
      }
    });

    return () => {
      isCancelled = true;
    };
  }, [sheet.id, sheet.imageUrl, sheet.sharedDataUrl, sheet.filePath, sheet.fileName, sheet.uploadedAt, dbPath]);

  const handleCanvasImageError = () => {
    resolveDrawingImageUrl(sheet, dbPath).then((url) => {
      if (url && url !== canvasImageUrl) {
        setCanvasImageUrl(url);
      } else if (sheet.sharedDataUrl && canvasImageUrl !== sheet.sharedDataUrl) {
        setCanvasImageUrl(sheet.sharedDataUrl);
      }
    });
  };

  // File Upload Ref
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Fit to Screen Helper (너비를 기준으로 최적화하여 꽉 차게 맞춤)
  const handleFitToScreen = useCallback(
    (explicitW?: number | unknown, explicitH?: number, shouldSync: boolean = true) => {
      if (!containerRef.current) return;
      const w = typeof explicitW === 'number' ? explicitW : sheet.width;
      const h = typeof explicitH === 'number' ? explicitH : sheet.height;
      if (!w || !h) {
        setScale(0.16);
        viewportRef.current = { scale: 0.16, pan: viewportRef.current.pan };
        return;
      }
      const container = containerRef.current;
      const padding = 16;
      const availW = Math.max(100, container.clientWidth - padding * 2);
      const availH = Math.max(100, container.clientHeight - padding * 2);

      const scaleW = availW / w;
      const scaleH = availH / h;
      let newScale = Math.min(scaleW, scaleH > 0 ? scaleH : scaleW);
      if (newScale < 0.16) newScale = 0.16;

      const newPanX = Math.max(0, (container.clientWidth - w * newScale) / 2);
      const newPanY = Math.max(0, (container.clientHeight - h * newScale) / 2);
      const nextPan = { x: newPanX, y: newPanY };

      const prevScale = viewportRef.current.scale;
      const prevPan = viewportRef.current.pan;
      setScale(newScale);
      setPan(nextPan);
      if (shouldSync) {
        emitViewportDelta(prevScale, prevPan, newScale, nextPan);
      } else {
        viewportRef.current = { scale: newScale, pan: nextPan };
      }
    },
    [sheet.width, sheet.height, emitViewportDelta]
  );

  // 시트(sheet.id)가 실제로 변경되었을 때만 해당 시트의 저장된 뷰포트(ALIGN 상태)를 복원하고, 저장된 값이 없을 때만 화면 맞춤 수행
  // (주의: 연동 버튼(syncCompareViewport) 토글 시 뷰포트가 초기화되지 않도록 sheet.id 변경 시에만 동작!)
  useEffect(() => {
    if (!sheet?.id) return;
    const isSheetSwitch = prevSheetIdRef.current !== sheet.id;
    prevSheetIdRef.current = sheet.id;

    try {
      const { scaleKey, panKey } = getViewportStorageKeys(sheet.id);
      const savedScale = localStorage.getItem(scaleKey);
      const savedPan = localStorage.getItem(panKey);
      if (savedScale && savedPan) {
        const sVal = parseFloat(savedScale);
        const pVal = JSON.parse(savedPan);
        if (!isNaN(sVal) && sVal > 0.02 && sVal < 20 && pVal && typeof pVal.x === 'number' && typeof pVal.y === 'number') {
          if (isSheetSwitch) {
            viewportRef.current = { scale: sVal, pan: pVal };
            setScale(sVal);
            setPan(pVal);
          }
          return;
        }
      }
    } catch {}

    handleFitToScreen(sheet.width, sheet.height, false);
  }, [sheet.id, getViewportStorageKeys]);

  // 우측 검토의견 목록에서 클릭 시 해당 위치로 화면 중앙 포커스 (최초 1회만 이동하여 사용자 패닝 방해 방지)
  useEffect(() => {
    if (!focusedAnnoId || !containerRef.current) {
      lastCenteredAnnoIdRef.current = null;
      return;
    }
    if (lastCenteredAnnoIdRef.current === focusedAnnoId) return;

    const target = annotations.find((a) => a.id === focusedAnnoId);
    if (!target) return;

    // 만약 다른 시트의 주석이면 해당 시트로 먼저 전환
    if (target.sheetId !== sheet.id) {
      onSwitchSheet(target.sheetId);
      return;
    }

    const imgPos = worldToImage(
      target.worldCoord.x,
      target.worldCoord.y,
      sheet.calibration,
      sheet.width,
      sheet.height
    );

    const container = containerRef.current;
    const targetScale = Math.max(viewportRef.current.scale, 0.75);
    const targetPanX = container.clientWidth / 2 - imgPos.x * targetScale;
    const targetPanY = container.clientHeight / 2 - imgPos.y * targetScale;

    viewportRef.current = { scale: targetScale, pan: { x: targetPanX, y: targetPanY } };
    setScale(targetScale);
    setPan({ x: targetPanX, y: targetPanY });
    setSelectedAnnoId(target.id);
    lastCenteredAnnoIdRef.current = focusedAnnoId;
  }, [focusedAnnoId, sheet.id, annotations, onSwitchSheet]);

  // Native Non-Passive Wheel Event Listener (하드웨어 가속 줌, 상대 정렬 유지 동기화)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let wheelRaf: number | null = null;

    const onWheelNative = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = container.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const deltaY = e.deltaY;

      if (wheelRaf) cancelAnimationFrame(wheelRaf);
      wheelRaf = requestAnimationFrame(() => {
        const zoomFactor = deltaY < 0 ? 1.15 : 0.85;
        const prevScale = viewportRef.current.scale;
        const prevPan = viewportRef.current.pan;
        const newScale = Math.max(0.02, Math.min(prevScale * zoomFactor, 15));
        const nextPan = {
          x: mouseX - (mouseX - prevPan.x) * (newScale / prevScale),
          y: mouseY - (mouseY - prevPan.y) * (newScale / prevScale),
        };
        emitViewportDelta(prevScale, prevPan, newScale, nextPan);
        setScale(newScale);
        setPan(nextPan);
      });
    };

    container.addEventListener('wheel', onWheelNative, { passive: false });
    return () => {
      if (wheelRaf) cancelAnimationFrame(wheelRaf);
      container.removeEventListener('wheel', onWheelNative);
    };
  }, [emitViewportDelta]);

  // 시트 탭 이름(도면-1, 도면-2...) 편집 시작 및 저장
  const handleStartEditSheetTitle = (targetSheet: GASheet, idx: number, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setEditingSheetId(targetSheet.id);
    setEditingSheetTitle(formatGASheetTitle(targetSheet, idx));
  };

  const handleSaveSheetTitle = (targetSheetId: string) => {
    const target = allSheets.find((s) => s.id === targetSheetId);
    if (target) {
      const trimmed = editingSheetTitle.trim();
      if (trimmed && trimmed !== target.title) {
        onUpdateSheet({
          ...target,
          title: trimmed,
        });
      }
    }
    setEditingSheetId(null);
    setEditingSheetTitle('');
  };

  // 시트 탭(도면-1, 도면-2...) 마우스 드래그 위치 순서 변경 핸들러
  const handleSheetDrop = (targetSheetId: string) => {
    if (!draggedSheetId || draggedSheetId === targetSheetId || !onReorderSheets) {
      setDraggedSheetId(null);
      setDragOverSheetId(null);
      return;
    }
    const fromIdx = allSheets.findIndex((s) => s.id === draggedSheetId);
    const toIdx = allSheets.findIndex((s) => s.id === targetSheetId);
    if (fromIdx >= 0 && toIdx >= 0 && fromIdx !== toIdx) {
      const reordered = [...allSheets];
      const [moved] = reordered.splice(fromIdx, 1);
      reordered.splice(toIdx, 0, moved);
      onReorderSheets(reordered);
    }
    setDraggedSheetId(null);
    setDragOverSheetId(null);
  };

  // 도면 검은선 진하기 / 굵기 / 해상도 샤프닝 / 색상 보정 업데이트
  const currentLineEnh: GALineEnhancement = sheet.lineEnhancement || {
    enabled: false,
    darkness: 0,
    thickness: 0,
    sharpness: 0,
    lineColor: '#000000',
    bgMode: 'auto',
  };

  const handleUpdateLineEnhancement = (patch: Partial<GALineEnhancement>) => {
    const next: GALineEnhancement = {
      ...currentLineEnh,
      ...patch,
    };
    onUpdateSheet({
      ...sheet,
      lineEnhancement: next,
    });
  };

  // 저해상도 PNG/JPG 도면 2x 초해상도 업스케일 및 샤프닝 복원 실행
  const handleSuperResolutionUpscale = async () => {
    if (isUpscalingImage) return;
    try {
      setIsUpscalingImage(true);
      const upscaledSheet = await upscaleAndSharpenGADrawingImage(sheet, dbPath, 2);
      setCanvasImageUrl(upscaledSheet.imageUrl);
      onUpdateSheet(upscaledSheet);
    } catch (err: any) {
      console.error('Super-resolution upscale failed:', err);
    } finally {
      setIsUpscalingImage(false);
    }
  };

  // Convert Screen Event -> Image Pixel Coordinates
  const getEventImageCoords = (e: React.MouseEvent) => {
    if (!containerRef.current) return { x: 0, y: 0 };
    const rect = containerRef.current.getBoundingClientRect();
    const clientX = e.clientX - rect.left;
    const clientY = e.clientY - rect.top;
    const imgX = (clientX - pan.x) / scale;
    const imgY = (clientY - pan.y) / scale;
    return { x: imgX, y: imgY };
  };

  // Close context menu on outside click
  useEffect(() => {
    const handleCloseMenu = () => {
      if (contextMenu?.visible) {
        setContextMenu(null);
      }
    };
    window.addEventListener('click', handleCloseMenu);
    return () => window.removeEventListener('click', handleCloseMenu);
  }, [contextMenu]);

  // Context Menu Trigger (우클릭)
  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const coords = getEventImageCoords(e);
    setContextMenu({
      visible: true,
      x: e.clientX,
      y: e.clientY,
      imgX: coords.x,
      imgY: coords.y,
    });
  };

  // 1. Mouse Down Handler
  const handleMouseDown = (e: React.MouseEvent) => {
    // 우클릭이면 무시 (컨텍스트 메뉴에서 처리)
    if (e.button === 2) return;

    // 마우스 휠 버튼(1) 또는 스페이스바 누른 상태면 패닝
    if (e.button === 1 || e.buttons === 4 || tool === 'hand' || e.altKey) {
      setIsPanning(true);
      setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
      return;
    }

    if (e.button !== 0) return; // 좌클릭만 처리

    const coords = getEventImageCoords(e);

    // Note Tool: 노트 핀 즉시 생성 모달 열기
    if (tool === 'note') {
      createNoteAt(coords.x, coords.y);
      setTool('select');
      return;
    }

    // Measure Tool: 두 지점 클릭 또는 드래그 방식 실측 치수 측정
    if (tool === 'measure') {
      if (!measurePt1) {
        // 첫 번째 지점 클릭
        setMeasurePt1(coords);
        setMeasureHover(coords);
        setIsDrawing(true);
        setDrawStart(coords);
        setCurrentDraw(coords);
        setActiveMeasure(null);
        setIsCalibratingByMeasure(false);
      } else {
        // 두 번째 지점 클릭 -> 즉시 측정 완료 및 배율 할당 다이얼로그 오픈!
        const p1 = measurePt1;
        const p2 = coords;
        const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        if (dist > 3) {
          setActiveMeasure({
            start: { x: p1.x, y: p1.y },
            end: { x: p2.x, y: p2.y },
          });
          const m = calculateMeasuredDistance(p1, p2, sheet.calibration, sheet.width, sheet.height);
          setMeasureCalibInput(Math.round(m.worldDistMm).toString());
          setIsCalibratingByMeasure(true);
        }
        setMeasurePt1(null);
        setMeasureHover(null);
        setIsDrawing(false);
        setDrawStart(null);
        setCurrentDraw(null);
      }
      return;
    }

    // Text Tool: 텍스트 박스 즉시 기입
    if (tool === 'text') {
      createTextAt(coords.x, coords.y);
      setTool('select');
      return;
    }

    // Shape Creation (Rect, Circle, Arrow, Cloud)
    if (['rect', 'circle', 'arrow', 'cloud'].includes(tool)) {
      setIsDrawing(true);
      setDrawStart(coords);
      setCurrentDraw(coords);
      return;
    }

    // Select Tool: 빈 공간 좌클릭 시 선택 해제 및 드래그 패닝(화면 이동) 시작
    if (tool === 'select' && !activeHandle && !isDraggingShape) {
      setSelectedAnnoId(null);
      onClearFocus?.();
      setIsPanning(true);
      setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
      return;
    }
  };

  // Current active layout category helper
  const activeLayoutObj = layouts.find((l) => l.id === activeLayoutId);
  const activeCategory = activeLayoutId && activeLayoutId !== 'all'
    ? (activeLayoutObj?.name.split(' ')[0] || '일반')
    : undefined;
  const activeLayoutProps = {
    layoutId: activeLayoutId && activeLayoutId !== 'all' ? activeLayoutId : undefined,
    category: activeCategory,
  };

  // 헬퍼: 특정 좌표에 스마트 노트 생성
  const createNoteAt = (imgX: number, imgY: number) => {
    const worldPos = imageToWorld(imgX, imgY, sheet.calibration, sheet.width, sheet.height);
    const newNoteAnno: GAAnnotation = {
      id: `note-${Date.now()}`,
      sheetId: sheet.id,
      type: 'note',
      ...activeLayoutProps,
      worldCoord: {
        x: worldPos.x,
        y: worldPos.y,
      },
      style: {
        strokeColor: selectedColor,
        strokeWidth: 2,
      },
      noteData: {
        title: '',
        content: '',
        status: 'OPEN',
        priority: 'MEDIUM',
        author: {
          id: currentUser.id || 'user',
          name: currentUser.name || '검토자',
          department: currentUser.department || '설계팀',
        },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    };
    setEditingNote(newNoteAnno);
  };

  // 헬퍼: 특정 좌표에 텍스트 라벨 기입 모달 오픈
  const createTextAt = (imgX: number, imgY: number) => {
    setTextModalState({
      mode: 'create',
      imgX,
      imgY,
      text: '',
      fontSize: 22,
      color: selectedColor || '#38bdf8',
    });
  };

  // 헬퍼: 기존 텍스트/치수 라벨 편집 모달 오픈
  const openEditTextModal = (anno: GAAnnotation) => {
    const pos = worldToImage(anno.worldCoord.x, anno.worldCoord.y, sheet.calibration, sheet.width, sheet.height);
    setTextModalState({
      mode: 'edit',
      annoId: anno.id,
      imgX: pos.x,
      imgY: pos.y,
      text: anno.textLabel || '',
      fontSize: anno.style.fontSize || 22,
      color: anno.style.strokeColor || selectedColor || '#38bdf8',
    });
  };

  const handleSaveTextModal = () => {
    if (!textModalState) return;
    const trimmed = textModalState.text.trim();
    if (!trimmed) {
      setTextModalState(null);
      return;
    }

    if (textModalState.mode === 'create') {
      const worldPos = imageToWorld(
        textModalState.imgX,
        textModalState.imgY,
        sheet.calibration,
        sheet.width,
        sheet.height
      );
      const newTextAnno: GAAnnotation = {
        id: `text-${Date.now()}`,
        sheetId: sheet.id,
        type: 'text',
        ...activeLayoutProps,
        worldCoord: {
          x: worldPos.x,
          y: worldPos.y,
        },
        style: {
          strokeColor: textModalState.color,
          strokeWidth: 2,
          fontSize: textModalState.fontSize,
        },
        textLabel: trimmed,
      };
      onUpdateAnnotations([...annotations, newTextAnno]);
      setSelectedAnnoId(newTextAnno.id);
    } else if (textModalState.mode === 'edit' && textModalState.annoId) {
      onUpdateAnnotations(
        annotations.map((a) =>
          a.id === textModalState.annoId
            ? {
                ...a,
                textLabel: trimmed,
                style: {
                  ...a.style,
                  strokeColor: textModalState.color,
                  fontSize: textModalState.fontSize,
                },
              }
            : a
        )
      );
    }
    setTextModalState(null);
  };

  // 2. Mouse Move Handler
  const handleMouseMove = (e: React.MouseEvent) => {
    if (isPanning) {
      if (panRafRef.current) cancelAnimationFrame(panRafRef.current);
      const nextX = e.clientX - panStart.x;
      const nextY = e.clientY - panStart.y;
      panRafRef.current = requestAnimationFrame(() => {
        const prevPan = viewportRef.current.pan;
        const currScale = viewportRef.current.scale;
        const nextPan = {
          x: nextX,
          y: nextY,
        };
        setPan(nextPan);
        emitViewportDelta(currScale, prevPan, currScale, nextPan);
      });
      return;
    }

    const coords = getEventImageCoords(e);

    // Drawing shape or measuring preview
    if (tool === 'measure' && measurePt1) {
      setMeasureHover(coords);
      setCurrentDraw(coords);
      return;
    }

    if (isDrawing && drawStart) {
      setCurrentDraw(coords);
      return;
    }

    // Dragging / Moving Entire Shape
    if (isDraggingShape && selectedAnnoId && initialShapeCoord && !activeHandle) {
      const dxPx = coords.x - shapeDragStart.x;
      const dyPx = coords.y - shapeDragStart.y;

      const target = annotations.find((a) => a.id === selectedAnnoId);
      if (!target) return;

      const currentImg = worldToImage(
        initialShapeCoord.x,
        initialShapeCoord.y,
        sheet.calibration,
        sheet.width,
        sheet.height
      );
      const newImgX = currentImg.x + dxPx;
      const newImgY = currentImg.y + dyPx;

      const newWorld = imageToWorld(newImgX, newImgY, sheet.calibration, sheet.width, sheet.height);

      // 화살표인 경우 points 벡터도 함께 평행 이동
      let updatedPoints = target.worldCoord.points;
      if (initialShapeCoord.points && initialShapeCoord.points.length >= 2) {
        const p1Img = worldToImage(initialShapeCoord.points[0].x, initialShapeCoord.points[0].y, sheet.calibration, sheet.width, sheet.height);
        const p2Img = worldToImage(initialShapeCoord.points[1].x, initialShapeCoord.points[1].y, sheet.calibration, sheet.width, sheet.height);
        const newP1 = imageToWorld(p1Img.x + dxPx, p1Img.y + dyPx, sheet.calibration, sheet.width, sheet.height);
        const newP2 = imageToWorld(p2Img.x + dxPx, p2Img.y + dyPx, sheet.calibration, sheet.width, sheet.height);
        updatedPoints = [newP1, newP2];
      }

      const updated = annotations.map((a) => {
        if (a.id === selectedAnnoId) {
          return {
            ...a,
            worldCoord: {
              ...a.worldCoord,
              x: newWorld.x,
              y: newWorld.y,
              points: updatedPoints,
            },
          };
        }
        return a;
      });
      onUpdateAnnotations(updated);
      return;
    }

    // Arrow Rotate & Reshape Handle (머리/꼬리 핸들 조작)
    if (activeHandle && selectedAnnoId && initialShapeCoord) {
      const target = annotations.find((a) => a.id === selectedAnnoId);
      if (!target) return;

      if (target.type === 'arrow') {
        const mouseWorld = imageToWorld(coords.x, coords.y, sheet.calibration, sheet.width, sheet.height);
        const currentPoints = target.worldCoord.points || [
          { x: target.worldCoord.x, y: target.worldCoord.y },
          { x: target.worldCoord.x + (target.worldCoord.width || 50000), y: target.worldCoord.y + (target.worldCoord.height || 0) },
        ];

        let newPoints = [...currentPoints];
        if (activeHandle === 'head') {
          // 화살표 머리 위치 갱신 (360도 회전 및 신축)
          newPoints[1] = mouseWorld;
        } else if (activeHandle === 'tail') {
          // 화살표 꼬리 위치 갱신
          newPoints[0] = mouseWorld;
        }

        const updated = annotations.map((a) => {
          if (a.id === selectedAnnoId) {
            return {
              ...a,
              worldCoord: {
                ...a.worldCoord,
                x: newPoints[0].x,
                y: newPoints[0].y,
                points: newPoints,
              },
            };
          }
          return a;
        });
        onUpdateAnnotations(updated);
        return;
      }

      // Box / Circle Resizing
      const dxPx = coords.x - shapeDragStart.x;
      const dyPx = coords.y - shapeDragStart.y;

      const initImgW = worldSizeToImage(initialShapeCoord.width || 0, sheet.calibration, sheet.width);
      const initImgH = worldSizeToImage(initialShapeCoord.height || 0, sheet.calibration, sheet.width);

      let newImgW = initImgW;
      let newImgH = initImgH;

      if (activeHandle.includes('e')) newImgW = Math.max(20, initImgW + dxPx);
      if (activeHandle.includes('s')) newImgH = Math.max(20, initImgH + dyPx);
      if (activeHandle.includes('w')) newImgW = Math.max(20, initImgW - dxPx);
      if (activeHandle.includes('n')) newImgH = Math.max(20, initImgH - dyPx);

      const newWorldW = imageSizeToWorld(newImgW, sheet.calibration, sheet.width);
      const newWorldH = imageSizeToWorld(newImgH, sheet.calibration, sheet.width);

      const updated = annotations.map((a) => {
        if (a.id === selectedAnnoId) {
          return {
            ...a,
            worldCoord: {
              ...a.worldCoord,
              width: newWorldW,
              height: newWorldH,
            },
          };
        }
        return a;
      });
      onUpdateAnnotations(updated);
    }
  };

  // 3. Mouse Up Handler
  const handleMouseUp = () => {
    if (panRafRef.current) {
      cancelAnimationFrame(panRafRef.current);
      panRafRef.current = null;
    }
    if (isPanning) {
      setIsPanning(false);
      return;
    }

    if (isDrawing && drawStart && currentDraw) {
      const dx = currentDraw.x - drawStart.x;
      const dy = currentDraw.y - drawStart.y;
      const dist = Math.hypot(dx, dy);

      // 최소 드래그 거리 체크 (드래그 방식으로도 두 지점 측정 지원)
      if (dist > 15 && tool === 'measure') {
        setActiveMeasure({
          start: { x: drawStart.x, y: drawStart.y },
          end: { x: currentDraw.x, y: currentDraw.y },
        });
        const m = calculateMeasuredDistance(drawStart, currentDraw, sheet.calibration, sheet.width, sheet.height);
        setMeasureCalibInput(Math.round(m.worldDistMm).toString());
        setIsCalibratingByMeasure(true);
        setMeasurePt1(null);
        setMeasureHover(null);
        setIsDrawing(false);
        setDrawStart(null);
        setCurrentDraw(null);
        return;
      }
      if (tool === 'measure') {
        // 클릭 모드에서는 mouseUp 시 초기화하지 않고 두 번째 클릭 대기 유지
        return;
      }

      if (dist > 5) {

        if (tool === 'arrow') {
          // 화살표: 시작점과 끝점의 360도 방향 벡터를 그대로 저장!
          const startWorld = imageToWorld(drawStart.x, drawStart.y, sheet.calibration, sheet.width, sheet.height);
          const endWorld = imageToWorld(currentDraw.x, currentDraw.y, sheet.calibration, sheet.width, sheet.height);

          const newArrowAnno: GAAnnotation = {
            id: `shape-${Date.now()}`,
            sheetId: sheet.id,
            type: 'arrow',
            ...activeLayoutProps,
            worldCoord: {
              x: startWorld.x,
              y: startWorld.y,
              width: endWorld.x - startWorld.x,
              height: endWorld.y - startWorld.y,
              points: [startWorld, endWorld],
            },
            style: {
              strokeColor: selectedColor,
              strokeWidth,
            },
          };

          onUpdateAnnotations([...annotations, newArrowAnno]);
          setSelectedAnnoId(newArrowAnno.id);
        } else {
          // 일반 박스, 서클, 클라우드
          const minX = Math.min(drawStart.x, currentDraw.x);
          const minY = Math.min(drawStart.y, currentDraw.y);
          const widthPx = Math.abs(dx);
          const heightPx = Math.abs(dy);

          const worldPos = imageToWorld(minX, minY, sheet.calibration, sheet.width, sheet.height);
          const worldW = imageSizeToWorld(widthPx, sheet.calibration, sheet.width);
          const worldH = imageSizeToWorld(heightPx, sheet.calibration, sheet.width);

          const newShapeAnno: GAAnnotation = {
            id: `shape-${Date.now()}`,
            sheetId: sheet.id,
            type: tool as ShapeType,
            ...activeLayoutProps,
            worldCoord: {
              x: worldPos.x,
              y: worldPos.y,
              width: worldW,
              height: worldH,
            },
            style: {
              strokeColor: selectedColor,
              strokeWidth,
              fillColor: tool === 'cloud' || tool === 'rect' || tool === 'circle' ? selectedColor : undefined,
              opacity: tool === 'cloud' || tool === 'rect' ? 0.15 : 0,
            },
          };

          onUpdateAnnotations([...annotations, newShapeAnno]);
          setSelectedAnnoId(newShapeAnno.id);
        }
      }

      setIsDrawing(false);
      setDrawStart(null);
      setCurrentDraw(null);
      setTool('select');
      return;
    }

    setIsDraggingShape(false);
    setActiveHandle(null);
  };

  // Keyboard Shortcuts (Delete Key to remove selected shape/note)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedAnnoId) {
        if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;
        onUpdateAnnotations(annotations.filter((a) => a.id !== selectedAnnoId));
        setSelectedAnnoId(null);
      }
      if (e.key === 'Escape') {
        setSelectedAnnoId(null);
        setTool('select');
        setContextMenu(null);
        setActiveMeasure(null);
        setIsCalibratingByMeasure(false);
        onClearFocus?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedAnnoId, annotations, onUpdateAnnotations, onClearFocus]);

  // 치수 측정선을 통한 간편 도면 배율(Scale) 즉시 보정 (도면 회전 왜곡 원천 차단)
  const handleCalibrateFromMeasure = () => {
    if (!activeMeasure) return;
    const realMm = parseFloat(measureCalibInput);
    if (isNaN(realMm) || realMm <= 0) {
      alert('유효한 실제 치수(mm)를 입력해주세요.');
      return;
    }

    const dxPx = activeMeasure.end.x - activeMeasure.start.x;
    const dyPx = activeMeasure.end.y - activeMeasure.start.y;
    const pixelDist = Math.hypot(dxPx, dyPx);
    if (pixelDist <= 0) return;

    // 1mm 당 픽셀 수 (scale = px / mm)
    const newScale = pixelDist / realMm;

    const currentPt1 = sheet.calibration?.pt1;
    const currentPt2 = sheet.calibration?.pt2;

    const updatedSheet: GASheet = {
      ...sheet,
      calibration: {
        ...sheet.calibration,
        isCalibrated: true,
        mode: '2-point',
        scaleX: newScale,
        scaleY: newScale,
        pt1: {
          label: currentPt1?.label || '기준점 1',
          imgX: Math.round(activeMeasure.start.x),
          imgY: Math.round(activeMeasure.start.y),
          worldX: 0,
          worldY: 0,
        },
        pt2: {
          label: currentPt2?.label || '기준점 2',
          imgX: Math.round(activeMeasure.end.x),
          imgY: Math.round(activeMeasure.end.y),
          worldX: Math.round(realMm),
          worldY: 0,
        },
      },
    };

    onUpdateSheet(updatedSheet);
    setIsCalibratingByMeasure(false);
    setActiveMeasure(null);
    setTool('select');
    alert(`도면 배율(스케일)이 성공적으로 할당되었습니다!\n• 기준 치수: ${realMm.toLocaleString()} mm (${Math.round(pixelDist)} px)\n• 배율: 1mm = ${newScale.toFixed(5)} px (1px = ${(1 / newScale).toFixed(2)} mm)`);
  };

  // 측정된 치수를 도면상의 영구 치수선(Dimension Annotation)으로 등록
  const handleSaveMeasureAsAnnotation = () => {
    if (!activeMeasure) return;
    const m = calculateMeasuredDistance(activeMeasure.start, activeMeasure.end, sheet.calibration, sheet.width, sheet.height);
    const startWorld = imageToWorld(activeMeasure.start.x, activeMeasure.start.y, sheet.calibration, sheet.width, sheet.height);
    const endWorld = imageToWorld(activeMeasure.end.x, activeMeasure.end.y, sheet.calibration, sheet.width, sheet.height);

    const minX = Math.min(startWorld.x, endWorld.x);
    const minY = Math.min(startWorld.y, endWorld.y);
    const w = Math.abs(endWorld.x - startWorld.x);
    const h = Math.abs(endWorld.y - startWorld.y);

    const newDimAnno: GAAnnotation = {
      id: `dim-${Date.now()}`,
      sheetId: sheet.id,
      type: 'dimension',
      worldCoord: {
        x: minX,
        y: minY,
        width: w,
        height: h,
        points: [startWorld, endWorld],
      },
      style: {
        strokeColor: selectedColor || '#38bdf8',
        strokeWidth: 2,
      },
      textLabel: `${Math.round(m.worldDistMm).toLocaleString()} mm`,
      dimensionData: {
        measuredLengthMm: Math.round(m.worldDistMm),
        showUnit: true,
      },
    };

    onUpdateAnnotations([...annotations, newDimAnno]);
    setActiveMeasure(null);
    setTool('select');
  };

  // Image Upload / Replacement Handler (14MB+ 대용량 도면 완벽 지원 및 실제 경로(data/drawings/)에 물리적 파일 저장)
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setIsUploadingImage(true);

      // 1. 14MB+ 이상의 대용량 이미지도 바이너리 헤더 파서로 메모리 부하 0, 0.001초 만에 치수 및 표시 URL 추출!
      const dim = await getSafeImageDimensions(file);

      // 2. 서버 및 로컬 디스크 경로(공유 폴더 drawings/) 및 IndexedDB에 실제 파일로 영구 저장!
      const saveResult = await uploadGAImage(sheet.id, file, dbPath);
      const bestDisplayUrl = saveResult.imageUrl || dim.displayUrl;

      const updatedSheet: GASheet = {
        ...sheet,
        imageUrl: bestDisplayUrl,
        previewUrl: dim.previewUrl || saveResult.sharedDataUrl || undefined,
        sharedDataUrl: saveResult.sharedDataUrl || (dim.previewUrl?.startsWith('data:') ? dim.previewUrl : undefined),
        filePath: saveResult.filePath,
        fileSize: saveResult.fileSize || file.size,
        fileName: saveResult.fileName || file.name,
        width: dim.width,
        height: dim.height,
        uploadedAt: new Date().toISOString(),
        uploadedBy: {
          id: currentUser.id || 'user',
          name: currentUser.name || '담당자',
          department: currentUser.department,
        },
      };

      // 새 uploadedAt 버전 시그니처로 세션 캐시 및 캔버스 이미지 즉시 고정
      setSessionDrawingBlobUrl(
        sheet.id,
        bestDisplayUrl,
        dbPath,
        getSheetVersionSignature(updatedSheet)
      );
      setCanvasImageUrl(bestDisplayUrl);

      // 상위로 전달하여 즉시 IndexedDB, 서버 data/ga_drawing.json, Tauri 백엔드에 자동 영구 저장!
      onUpdateSheet(updatedSheet);

      // 도면이 새로 등록/교체되었으므로 최신 updatedSheet 객체로 캘리브레이션 모달을 즉시 오픈
      setCalibrationTargetSheet(updatedSheet);
    } catch (err: any) {
      console.error('Image upload failed:', err);
      alert(`도면 이미지 등록 실패: ${err?.message || '알 수 없는 오류가 발생했습니다.'}`);
    } finally {
      setIsUploadingImage(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  // Export PNG Action (고해상도 합성 이미지)
  const handleExportPNG = async () => {
    try {
      setIsExportingImage(true);
      await exportHighResolutionGAImage(sheet, annotations, dbPath);
    } catch (e: any) {
      console.error('Export PNG failed:', e);
      alert('고해상도 이미지 내보내기 실패: ' + (e.message || '오류 발생'));
    } finally {
      setIsExportingImage(false);
    }
  };

  // Export Excel Action (시트별 도면 포함 검토 의견 목록 엑셀(.xlsx) 추출)
  const handleExportExcel = async () => {
    try {
      setIsExportingExcel(true);
      await exportGANotesToExcel(sheet, annotations, allSheets, dbPath);
    } catch (e: any) {
      console.error('Export Excel failed:', e);
      alert('엑셀 파일 내보내기 실패: ' + (e.message || '오류 발생'));
    } finally {
      setIsExportingExcel(false);
    }
  };

  const currentSheetAnnotations = annotations.filter(
    (a) => a.sheetId === sheet.id && isAnnotationInLayout(a, activeLayoutId, layouts)
  );

  // SVG Filter computation for darkening, thickening & sharpening black lines on white background drawings
  const filterId = `ga-line-enhancer-${paneId}-${sheet.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const sharpnessLevel = currentLineEnh.sharpness || 0;
  const isLineEnhActive =
    currentLineEnh.enabled &&
    (currentLineEnh.darkness > 0 ||
      currentLineEnh.thickness > 0 ||
      sharpnessLevel > 0 ||
      (currentLineEnh.lineColor && currentLineEnh.lineColor !== '#000000'));

  const useDarkCadInvert =
    currentLineEnh.bgMode === 'dark-cad' ||
    (currentLineEnh.bgMode === 'auto' && !isLightMode && !currentLineEnh.enabled);

  const dNorm = Math.max(0, Math.min(1, (currentLineEnh.darkness || 0) / 100));
  const gammaExponent = +(1 + dNorm * 4.2).toFixed(3);
  const gammaAmplitude = +(1 + dNorm * 0.12).toFixed(3);
  const gammaOffset = +(-dNorm * 0.05).toFixed(3);
  const erodeRadius =
    currentLineEnh.thickness === 1
      ? 0.45
      : currentLineEnh.thickness === 2
      ? 0.85
      : currentLineEnh.thickness >= 3
      ? 1.35
      : 0;

  // Convolution matrix for low-res PNG edge sharpening (Unsharp Mask 3x3)
  const sharpenCenter = sharpnessLevel === 1 ? 5 : sharpnessLevel === 2 ? 7 : sharpnessLevel >= 3 ? 9 : 1;
  const sharpenNeighbor = sharpnessLevel === 1 ? -1 : sharpnessLevel === 2 ? -1.5 : sharpnessLevel >= 3 ? -2 : 0;
  const sharpenKernel = `0 ${sharpenNeighbor} 0 ${sharpenNeighbor} ${sharpenCenter} ${sharpenNeighbor} 0 ${sharpenNeighbor} 0`;

  const parsedLineHex = (currentLineEnh.lineColor || '#000000').replace('#', '');
  const lineRL = parsedLineHex.length === 6 ? +(parseInt(parsedLineHex.slice(0, 2), 16) / 255).toFixed(3) : 0;
  const lineGL = parsedLineHex.length === 6 ? +(parseInt(parsedLineHex.slice(2, 4), 16) / 255).toFixed(3) : 0;
  const lineBL = parsedLineHex.length === 6 ? +(parseInt(parsedLineHex.slice(4, 6), 16) / 255).toFixed(3) : 0;

  const selectedAnnoObj = selectedAnnoId ? annotations.find((a) => a.id === selectedAnnoId) : null;

  return (
    <div
      data-ui-v2="ga-canvas"
      className="flex-1 flex flex-col h-full bg-[var(--surface-canvas)] relative overflow-hidden select-none min-w-0 min-h-0"
    >
      {/* Hidden SVG Filter Definition for Real-Time Black Line Darkening, Thickening, Edge Sharpening & Color Remap */}
      <svg className="w-0 h-0 absolute pointer-events-none" aria-hidden="true">
        <defs>
          <filter id={filterId} colorInterpolationFilters="sRGB" x="0%" y="0%" width="100%" height="100%">
            {/* 0. Optional High-Frequency Edge Sharpening Convolution for blurry low-resolution PNG drawings */}
            {sharpnessLevel > 0 ? (
              <feConvolveMatrix
                in="SourceGraphic"
                order="3 3"
                kernelMatrix={sharpenKernel}
                divisor="1"
                preserveAlpha="true"
                result="stepSharp"
              />
            ) : null}
            {/* 1. Grayscale luminance normalization to remove JPEG/scan color noise around black lines */}
            <feColorMatrix
              in={sharpnessLevel > 0 ? 'stepSharp' : 'SourceGraphic'}
              type="saturate"
              values="0"
              result="stepGray"
            />
            {/* 2. Optional Morphological Minimum (Erode) to thicken dark/black lines on white background */}
            {erodeRadius > 0 ? (
              <feMorphology in="stepGray" operator="erode" radius={erodeRadius} result="stepThick" />
            ) : null}
            {/* 3. Non-linear Gamma & White-Clipping curve: pushes faint gray lines to deep black (0) while keeping paper white (1) */}
            <feComponentTransfer in={erodeRadius > 0 ? 'stepThick' : 'stepGray'} result="stepContrast">
              <feFuncR type="gamma" amplitude={gammaAmplitude} exponent={gammaExponent} offset={gammaOffset} />
              <feFuncG type="gamma" amplitude={gammaAmplitude} exponent={gammaExponent} offset={gammaOffset} />
              <feFuncB type="gamma" amplitude={gammaAmplitude} exponent={gammaExponent} offset={gammaOffset} />
            </feComponentTransfer>
            {/* 4. Line Color Mapping (or Dark CAD Inversion if dark-cad mode is selected) */}
            {useDarkCadInvert ? (
              <feComponentTransfer in="stepContrast" result="stepFinal">
                <feFuncR type="table" tableValues="1 0.04" />
                <feFuncG type="table" tableValues="1 0.06" />
                <feFuncB type="table" tableValues="1 0.11" />
              </feComponentTransfer>
            ) : (
              <feComponentTransfer in="stepContrast" result="stepFinal">
                <feFuncR type="table" tableValues={`${lineRL} 1`} />
                <feFuncG type="table" tableValues={`${lineGL} 1`} />
                <feFuncB type="table" tableValues={`${lineBL} 1`} />
              </feComponentTransfer>
            )}
          </filter>
        </defs>
      </svg>

      {/* 1. Top Sub-header Toolbar */}
      <div className="min-h-10 h-auto py-1 px-3 border-b border-[var(--border-default)] bg-[var(--surface-default)] flex items-center justify-between gap-2 z-20 shrink-0 overflow-x-auto no-scrollbar">
        {/* Left: Pane Badge + Sheet Switcher (도면-1, 도면-2... 기본 너비 4배 확대 + 마우스 드래그 위치 변경 + 맨 우측 삭제 버튼) */}
        <div className="flex items-center gap-1.5 shrink-0">
          {paneBadge && (
            <span className="px-2 py-0.5 rounded-md bg-[var(--accent-soft)] border border-accent/40 text-[var(--accent)] font-bold type-caption shrink-0">
              {paneBadge}
            </span>
          )}

          <div className="flex items-center gap-1.5 bg-[var(--surface-subtle)] p-1 rounded-lg border border-[var(--border-default)] type-caption">
            {allSheets.map((s, idx) => {
              const sheetLabel = formatGASheetTitle(s, idx);
              const isActive = s.id === sheet.id;
              const isEditingThisSheet = editingSheetId === s.id;
              const isDragOver = dragOverSheetId === s.id && draggedSheetId !== s.id;

              if (isEditingThisSheet) {
                return (
                  <div
                    key={s.id}
                    className="min-w-[240px] max-w-[360px] flex items-center justify-between gap-1.5 px-3 py-1 rounded-md bg-[var(--surface-default)] border border-[var(--accent)] shadow-sm"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="text"
                      value={editingSheetTitle}
                      onChange={(e) => setEditingSheetTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveSheetTitle(s.id);
                        } else if (e.key === 'Escape') {
                          setEditingSheetId(null);
                          setEditingSheetTitle('');
                        }
                      }}
                      onBlur={() => handleSaveSheetTitle(s.id)}
                      autoFocus
                      className="flex-1 min-w-0 bg-[var(--surface-subtle)] text-[var(--fg-primary)] type-caption font-semibold px-2 py-0.5 rounded border border-[var(--border-default)] focus:outline-hidden focus:border-[var(--accent)]"
                      placeholder="도면명 입력"
                    />
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSaveSheetTitle(s.id);
                      }}
                      className="p-1 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--fg-primary)] cursor-pointer shrink-0"
                      title="도면 이름 저장 (Enter)"
                    >
                      <Check className="w-3 h-3" />
                    </button>
                  </div>
                );
              }

              return (
                <div
                  key={s.id}
                  draggable
                  onDragStart={(e) => {
                    setDraggedSheetId(s.id);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', s.id);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverSheetId !== s.id) {
                      setDragOverSheetId(s.id);
                    }
                  }}
                  onDragLeave={() => {
                    if (dragOverSheetId === s.id) {
                      setDragOverSheetId(null);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const sourceId = draggedSheetId || e.dataTransfer.getData('text/plain');
                    if (sourceId && sourceId !== s.id) {
                      handleSheetDrop(s.id);
                    }
                    setDraggedSheetId(null);
                    setDragOverSheetId(null);
                  }}
                  onDragEnd={() => {
                    setDraggedSheetId(null);
                    setDragOverSheetId(null);
                  }}
                  onClick={() => onSwitchSheet(s.id)}
                  onDoubleClick={(e) => handleStartEditSheetTitle(s, idx, e)}
                  title={`${sheetLabel} (마우스로 드래그하여 도면 순서 이동 / 더블클릭하여 이름 편집)`}
                  className={`min-w-[240px] max-w-[360px] px-3.5 py-1.5 rounded-md font-semibold type-caption transition-all cursor-grab active:cursor-grabbing flex items-center justify-between gap-2 group ${
                    isDragOver
                      ? 'ring-2 ring-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : isActive
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-accent/50 shadow-sm'
                      : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)] bg-[var(--surface-default)] hover:bg-[var(--surface-canvas)] border border-[var(--border-default)]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <GripVertical className="w-3.5 h-3.5 text-[var(--fg-muted)] group-hover:text-[var(--accent)] shrink-0" />
                    <Layers className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                    <span className="truncate flex-1 text-left">{sheetLabel}</span>
                  </div>
                  {/* 도면 탭 텍스트 편집 버튼 (탭 내부의 x 삭제 버튼은 실수 방지를 위해 제거하고 맨 오른쪽에만 배치) */}
                  <button
                    type="button"
                    onClick={(e) => handleStartEditSheetTitle(s, idx, e)}
                    title="도면 탭 이름(텍스트) 편집"
                    className={`p-1 rounded hover:bg-[var(--surface-subtle)] transition-opacity cursor-pointer shrink-0 ${
                      isActive ? 'opacity-90 hover:opacity-100 text-[var(--accent)]' : 'opacity-40 group-hover:opacity-100 text-[var(--fg-secondary)]'
                    }`}
                  >
                    <Edit3 className="w-3 h-3" />
                  </button>
                </div>
              );
            })}

            {/* 프로젝트별 추가 도면 생성 버튼 */}
            {onAddSheet && (
              <button
                onClick={onAddSheet}
                title="새 프로젝트 도면 시트 추가"
                className="px-3 py-1.5 rounded-md font-semibold type-caption text-[var(--fg-secondary)] hover:text-[var(--fg-primary)] bg-[var(--surface-default)] hover:bg-[var(--accent-soft)] border border-[var(--border-default)] hover:border-accent/40 transition-colors cursor-pointer flex items-center gap-1 shrink-0"
              >
                <Plus className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>도면 추가</span>
              </button>
            )}

            {/* 도면 삭제 기능: 실수로 x버튼을 누르는 것을 방지하기 위해 맨 오른쪽에만 배치하고 클릭 시 확인 팝업 모달 호출 */}
            {allSheets.length > 1 && onRequestDeleteSheet && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRequestDeleteSheet(sheet.id);
                }}
                title={`현재 선택된 [${formatGASheetTitle(sheet, allSheets.findIndex((x) => x.id === sheet.id))}] 도면 삭제 (확인 팝업 표시)`}
                className="ml-1 px-2.5 py-1.5 rounded-md font-semibold type-caption text-[var(--status-danger-fg)] bg-[var(--status-danger-soft-bg)] hover:bg-danger/25 border border-[var(--status-danger-border)] transition-colors cursor-pointer flex items-center gap-1 shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5 text-[var(--status-danger-fg)]" />
                <span>도면 삭제</span>
              </button>
            )}
          </div>

          <span className="hidden 2xl:inline-block font-mono type-caption tabular-nums px-2 py-0.5 rounded bg-[var(--surface-subtle)] text-[var(--fg-muted)] border border-[var(--border-default)]">
            {sheet.width} x {sheet.height}
          </span>
        </div>

        {/* Center: Drawing Tools Palette */}
        <div className="flex items-center gap-0.5 bg-[var(--surface-subtle)] p-0.5 rounded-lg border border-[var(--border-default)] shrink-0">
          <button
            onClick={() => setTool('select')}
            title="선택 / 이동 (Select)"
            className={`w-7 h-7 flex items-center justify-center rounded-md transition-colors cursor-pointer ${
              tool === 'select'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-accent/40 shadow-xs'
                : 'text-[var(--fg-muted)] hover:text-[var(--fg-primary)] hover:bg-[var(--surface-default)]'
            }`}
          >
            <MousePointer className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setTool('hand')}
            title="화면 이동 (Pan)"
            className={`w-7 h-7 flex items-center justify-center rounded-md transition-colors cursor-pointer ${
              tool === 'hand'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-accent/40 shadow-xs'
                : 'text-[var(--fg-muted)] hover:text-[var(--fg-primary)] hover:bg-[var(--surface-default)]'
            }`}
          >
            <Move className="w-3.5 h-3.5" />
          </button>
          <div className="w-[1px] h-4 bg-[var(--border-default)] mx-0.5" />
          <button
            onClick={() => setTool('note')}
            title="검토 노트 (Note)"
            className={`w-7 h-7 flex items-center justify-center rounded-md transition-all cursor-pointer ${
              tool === 'note'
                ? 'bg-[var(--status-danger-soft-bg)] text-[var(--status-danger-fg)] border border-[var(--status-danger-border)] shadow-xs'
                : 'text-[var(--fg-muted)] hover:text-[var(--fg-primary)] hover:bg-[var(--surface-default)]'
            }`}
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
          </button>
          <div className="w-[1px] h-4 bg-[var(--border-default)] mx-0.5" />
          <button
            onClick={() => setTool('rect')}
            title="직사각형 박스 (Rectangle)"
            className={`w-7 h-7 flex items-center justify-center rounded-md transition-colors cursor-pointer ${
              tool === 'rect'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-accent/40 shadow-xs'
                : 'text-[var(--fg-muted)] hover:text-[var(--fg-primary)] hover:bg-[var(--surface-default)]'
            }`}
          >
            <Square className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setTool('circle')}
            title="원 / 타원 (Circle)"
            className={`w-7 h-7 flex items-center justify-center rounded-md transition-colors cursor-pointer ${
              tool === 'circle'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-accent/40 shadow-xs'
                : 'text-[var(--fg-muted)] hover:text-[var(--fg-primary)] hover:bg-[var(--surface-default)]'
            }`}
          >
            <Circle className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setTool('arrow')}
            title="지시선 / 화살표 (Arrow)"
            className={`w-7 h-7 flex items-center justify-center rounded-md transition-colors cursor-pointer ${
              tool === 'arrow'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-accent/40 shadow-xs'
                : 'text-[var(--fg-muted)] hover:text-[var(--fg-primary)] hover:bg-[var(--surface-default)]'
            }`}
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setTool('cloud')}
            title="개정 구름선 (Cloud)"
            className={`w-7 h-7 flex items-center justify-center rounded-md transition-colors cursor-pointer ${
              tool === 'cloud'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-accent/40 shadow-xs'
                : 'text-[var(--fg-muted)] hover:text-[var(--fg-primary)] hover:bg-[var(--surface-default)]'
            }`}
          >
            <Cloud className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setTool('text')}
            title="텍스트 라벨 추가 (더블클릭으로 기존 텍스트 편집 가능)"
            className={`w-7 h-7 flex items-center justify-center rounded-md transition-colors cursor-pointer ${
              tool === 'text'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-accent/40 shadow-xs'
                : 'text-[var(--fg-muted)] hover:text-[var(--fg-primary)] hover:bg-[var(--surface-default)]'
            }`}
          >
            <Type className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => {
              setTool('measure');
              setSelectedAnnoId(null);
            }}
            title="실측 치수 측정 (Measure)"
            className={`w-7 h-7 flex items-center justify-center rounded-md transition-all cursor-pointer ${
              tool === 'measure'
                ? 'bg-[var(--status-warning-soft-bg)] text-[var(--status-warning-fg)] border border-[var(--status-warning-border)] shadow-xs'
                : 'text-[var(--fg-muted)] hover:text-[var(--fg-primary)] hover:bg-[var(--surface-default)]'
            }`}
          >
            <Ruler className="w-3.5 h-3.5" />
          </button>

          {/* 선택된 텍스트/치수 라벨이 있을 때 즉시 텍스트 편집 버튼 표시 */}
          {selectedAnnoObj && (selectedAnnoObj.type === 'text' || selectedAnnoObj.type === 'dimension') && (
            <button
              onClick={() => openEditTextModal(selectedAnnoObj)}
              title="선택된 텍스트 라벨 수정"
              className="ml-1 px-2 py-1 rounded-md bg-[var(--status-success-soft-bg)] hover:bg-success/25 border border-[var(--status-success-border)] text-[var(--status-success-fg)] type-caption font-bold flex items-center gap-1 cursor-pointer"
            >
              <Edit3 className="w-3 h-3" />
              <span>텍스트 수정</span>
            </button>
          )}

          {/* Color Chooser */}
          <div className="flex items-center gap-1 pl-1.5 border-l border-[var(--border-default)] ml-0.5">
            {COLOR_PALETTE.map((c) => (
              <button
                key={c}
                onClick={() => setSelectedColor(c)}
                style={{ backgroundColor: c }}
                className={`w-3.5 h-3.5 rounded-full transition-transform cursor-pointer border border-[var(--border-default)] ${
                  selectedColor === c ? 'scale-125 ring-2 ring-[var(--accent)]' : 'opacity-70 hover:opacity-100'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Right: Line Darkness & Super-Resolution Enhancer, Upload, Calibration, Zoom & Export */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* (4) 도면 검은색 선 진하게 / 해상도 선명화 보정 버튼 */}
          <button
            onClick={() => setShowLineEnhancer((prev) => !prev)}
            title="흐릿한 저해상도 PNG 도면의 해상도를 2배 업스케일 복원하거나 검은색 선을 더 진하고 선명하게 조절합니다"
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border type-caption font-semibold tabular-nums transition-all cursor-pointer ${
              showLineEnhancer || currentLineEnh.enabled
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-accent/50 shadow-xs'
                : 'bg-[var(--surface-subtle)] hover:bg-[var(--surface-canvas)] border-[var(--border-default)] text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
            }`}
          >
            <Sliders className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>
              선명도·해상도 보정{currentLineEnh.enabled ? ` (${currentLineEnh.darkness}%)` : ''}
            </span>
          </button>

          {/* 도면 업로드/교체 버튼 */}
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploadingImage}
            title={
              sheet.filePath
                ? `현재 저장 경로: ${sheet.filePath}\n클릭하여 신규 도면 이미지 등록 및 교체`
                : '신규 도면 이미지 등록 및 교체'
            }
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border type-caption font-medium transition-all cursor-pointer ${
              isUploadingImage
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-accent/40 cursor-wait'
                : 'bg-[var(--surface-subtle)] hover:bg-[var(--surface-canvas)] border-[var(--border-default)] text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
            }`}
          >
            {isUploadingImage ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />
                <span>저장 중...</span>
              </>
            ) : (
              <>
                <Upload className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>도면 교체</span>
              </>
            )}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.svg"
            onChange={handleImageUpload}
            className="hidden"
          />

          {/* Calibration Modal Trigger */}
          <button
            onClick={() => setCalibrationTargetSheet(sheet)}
            title="2점 기준점 절대좌표 보정"
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--surface-subtle)] hover:bg-[var(--surface-canvas)] border border-[var(--border-default)] text-[var(--fg-secondary)] hover:text-[var(--fg-primary)] type-caption font-medium transition-all cursor-pointer"
          >
            <Compass className="w-3.5 h-3.5 text-[var(--status-warning-fg)]" />
            <span>좌표 보정</span>
          </button>

          {/* Zoom Controls */}
          <div className="flex items-center gap-1 bg-[var(--surface-subtle)] rounded-lg border border-[var(--border-default)] px-1 py-0.5 text-[var(--fg-secondary)]">
            <button
              onClick={() => {
                const prevScale = viewportRef.current.scale;
                const prevPan = viewportRef.current.pan;
                const next = Math.max(0.05, prevScale * 0.8);
                setScale(next);
                emitViewportDelta(prevScale, prevPan, next, prevPan);
              }}
              title="축소"
              className="p-1 hover:text-[var(--fg-primary)] cursor-pointer"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <span className="type-caption font-mono tabular-nums min-w-8 text-center text-[var(--fg-primary)] font-medium">
              {Math.round(scale * 100)}%
            </span>
            <button
              onClick={() => {
                const prevScale = viewportRef.current.scale;
                const prevPan = viewportRef.current.pan;
                const next = Math.min(10, prevScale * 1.25);
                setScale(next);
                emitViewportDelta(prevScale, prevPan, next, prevPan);
              }}
              title="확대"
              className="p-1 hover:text-[var(--fg-primary)] cursor-pointer"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
            <button
              onClick={() => handleFitToScreen()}
              title="화면 맞춤"
              className="p-1 hover:text-[var(--fg-primary)] ml-0.5 cursor-pointer"
            >
              <Maximize2 className="w-3 h-3" />
            </button>
          </div>

          {/* Export High-Res PNG */}
          <button
            onClick={handleExportPNG}
            disabled={isExportingImage}
            title="마크업이 합성된 고해상도 PNG 이미지 저장"
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--fg-primary)] type-caption font-medium transition-all border border-accent/40 shadow-xs cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isExportingImage ? '저장 중...' : '이미지 저장'}</span>
          </button>

          {/* Export Excel (.xlsx) */}
          <button
            onClick={handleExportExcel}
            disabled={isExportingExcel}
            title="검토 의견 목록 실무용 엑셀(.xlsx) 파일 추출"
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--status-success-fg)] hover:opacity-90 text-[var(--fg-primary)] type-caption font-medium transition-all border border-[var(--status-success-border)] shadow-xs cursor-pointer disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{isExportingExcel ? '생성 중...' : 'Excel 내보내기'}</span>
          </button>
        </div>
      </div>

      {/* (4) Floating Popover: 도면 해상도 향상(초해상도 업스케일 & 샤프닝) 및 검은선 진하게 / 굵기 / 색상 보정 패널 */}
      {showLineEnhancer && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="absolute top-12 right-4 z-40 w-88 bg-[var(--surface-default)] border border-[var(--border-default)] rounded-2xl shadow-2xl p-3.5 type-caption text-[var(--fg-primary)] backdrop-blur-md animate-fade-slide-up flex flex-col gap-3 max-h-[82vh] overflow-y-auto"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-default)] pb-2">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[var(--accent)]" />
              <span className="font-bold text-[var(--fg-primary)]">도면 해상도 향상 & 검은선 진하게 보정</span>
            </div>
            <button
              onClick={() => setShowLineEnhancer(false)}
              className="p-1 rounded hover:bg-[var(--surface-subtle)] text-[var(--fg-muted)] hover:text-[var(--fg-primary)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 0. 저해상도 PNG 도면 2x 초해상도 업스케일 & 샤프닝 복원 섹션 */}
          <div className="flex flex-col gap-2 p-2.5 rounded-xl bg-[var(--accent-soft)] border border-accent/40">
            <div className="flex items-center justify-between">
              <span className="type-caption font-bold text-[var(--accent)] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
                저해상도 도면(PNG) 해상도 향상
              </span>
              <span className="font-mono type-caption tabular-nums text-[var(--fg-secondary)] bg-[var(--surface-default)] px-1.5 py-0.5 rounded border border-[var(--border-default)]">
                현재 {sheet.width}×{sheet.height}px
              </span>
            </div>
            <p className="type-caption text-[var(--fg-secondary)] leading-relaxed">
              흐릿하게 보이는 저화질 도면 이미지를 고화질 바이큐빅 보간 및 언샤프 마스크(Unsharp Mask) 엣지 복원으로 선명도를 높입니다.
            </p>

            {/* 실시간 엣지 샤프닝 단계 */}
            <div className="flex flex-col gap-1">
              <span className="type-caption font-semibold text-[var(--fg-secondary)]">실시간 텍스트·세선 초점 선명화 (Edge Sharpening)</span>
              <div className="grid grid-cols-4 gap-1">
                {[
                  { lv: 0, label: '꺼짐' },
                  { lv: 1, label: '1단계 선명' },
                  { lv: 2, label: '2단계 고선명' },
                  { lv: 3, label: '3단계 초선명' },
                ].map((item) => (
                  <button
                    key={item.lv}
                    onClick={() =>
                      handleUpdateLineEnhancement({
                        enabled:
                          item.lv > 0 ||
                          currentLineEnh.darkness > 0 ||
                          currentLineEnh.thickness > 0,
                        sharpness: item.lv,
                        darkness:
                          item.lv > 0 && currentLineEnh.darkness === 0
                            ? 45
                            : currentLineEnh.darkness,
                        bgMode: currentLineEnh.bgMode === 'auto' ? 'white' : currentLineEnh.bgMode,
                      })
                    }
                    className={`py-1 rounded-lg border type-caption font-semibold cursor-pointer transition-all ${
                      (currentLineEnh.sharpness || 0) === item.lv &&
                      (item.lv === 0 ? !currentLineEnh.sharpness : currentLineEnh.enabled)
                        ? 'bg-[var(--accent)] text-[var(--fg-primary)] border-[var(--accent)] shadow-xs'
                        : 'bg-[var(--surface-default)] text-[var(--fg-muted)] border-[var(--border-default)] hover:text-[var(--fg-primary)]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 실제 픽셀 해상도 2배 초해상도 업스케일 변환 버튼 */}
            <button
              type="button"
              disabled={isUpscalingImage}
              onClick={handleSuperResolutionUpscale}
              className="mt-1 w-full py-2 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[var(--fg-primary)] font-bold type-caption tabular-nums flex items-center justify-center gap-1.5 shadow-md cursor-pointer transition-all"
            >
              {isUpscalingImage ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>2배 초해상도 업스케일링 처리 중...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>2x 초해상도 업스케일 복원 ({sheet.width * 2}×{sheet.height * 2}px)</span>
                </>
              )}
            </button>
          </div>

          {/* 1. 원클릭 프리셋 */}
          <div className="flex flex-col gap-1.5">
            <span className="type-caption font-semibold text-[var(--fg-secondary)]">원클릭 선명도 프리셋 (흰배경+검은선 최적화)</span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() =>
                  handleUpdateLineEnhancement({
                    enabled: false,
                    darkness: 0,
                    thickness: 0,
                    sharpness: 0,
                    lineColor: '#000000',
                    bgMode: 'auto',
                  })
                }
                className={`py-1.5 px-2 rounded-lg border type-caption font-semibold cursor-pointer transition-all ${
                  !currentLineEnh.enabled
                    ? 'bg-[var(--accent)] text-[var(--fg-primary)] border-[var(--accent)]'
                    : 'bg-[var(--surface-subtle)] text-[var(--fg-muted)] border-[var(--border-default)] hover:text-[var(--fg-primary)]'
                }`}
              >
                원본 (보정 끔)
              </button>
              <button
                onClick={() =>
                  handleUpdateLineEnhancement({
                    enabled: true,
                    darkness: 55,
                    thickness: 1,
                    sharpness: 1,
                    lineColor: currentLineEnh.lineColor || '#000000',
                    bgMode: 'white',
                  })
                }
                className={`py-1.5 px-2 rounded-lg border type-caption font-semibold tabular-nums cursor-pointer transition-all ${
                  currentLineEnh.enabled && currentLineEnh.darkness === 55 && currentLineEnh.thickness === 1
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent)]'
                    : 'bg-[var(--surface-subtle)] text-[var(--fg-secondary)] border-[var(--border-default)] hover:border-accent/40'
                }`}
              >
                선명하게 (55% + 샤프닝)
              </button>
              <button
                onClick={() =>
                  handleUpdateLineEnhancement({
                    enabled: true,
                    darkness: 80,
                    thickness: 1,
                    sharpness: 2,
                    lineColor: currentLineEnh.lineColor || '#000000',
                    bgMode: 'white',
                  })
                }
                className={`py-1.5 px-2 rounded-lg border type-caption font-semibold tabular-nums cursor-pointer transition-all ${
                  currentLineEnh.enabled && currentLineEnh.darkness === 80 && currentLineEnh.thickness === 1
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent)]'
                    : 'bg-[var(--surface-subtle)] text-[var(--fg-secondary)] border-[var(--border-default)] hover:border-accent/40'
                }`}
              >
                매우 진하게 (80% + 고선명)
              </button>
              <button
                onClick={() =>
                  handleUpdateLineEnhancement({
                    enabled: true,
                    darkness: 100,
                    thickness: 2,
                    sharpness: 2,
                    lineColor: currentLineEnh.lineColor || '#000000',
                    bgMode: 'white',
                  })
                }
                className={`py-1.5 px-2 rounded-lg border type-caption font-semibold tabular-nums cursor-pointer transition-all ${
                  currentLineEnh.enabled && currentLineEnh.darkness === 100 && currentLineEnh.thickness === 2
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent)]'
                    : 'bg-[var(--surface-subtle)] text-[var(--fg-secondary)] border-[var(--border-default)] hover:border-accent/40'
                }`}
              >
                초고대비 + 굵은선 (100%)
              </button>
            </div>
          </div>

          {/* 2. 검은선 진하기(농도) 슬라이더 */}
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="type-caption font-semibold text-[var(--fg-secondary)]">검은색 선 진하기 (농도 증폭)</span>
              <span className="font-mono tabular-nums text-[var(--accent)] font-bold">{currentLineEnh.darkness}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={currentLineEnh.darkness}
              onChange={(e) => {
                const val = Number(e.target.value);
                handleUpdateLineEnhancement({
                  enabled: val > 0 || currentLineEnh.thickness > 0 || (currentLineEnh.sharpness || 0) > 0,
                  darkness: val,
                  bgMode: currentLineEnh.bgMode === 'auto' ? 'white' : currentLineEnh.bgMode,
                });
              }}
              className="w-full accent-[var(--accent)] cursor-pointer"
            />
            <div className="flex justify-between type-caption tabular-nums text-[var(--fg-muted)]">
              <span>0% (원본)</span>
              <span>50% (진하게)</span>
              <span>100% (최대 블랙)</span>
            </div>
          </div>

          {/* 3. 가는 선 굵기 보강 (Morphology Dilation) */}
          <div className="flex flex-col gap-1.5">
            <span className="type-caption font-semibold text-[var(--fg-secondary)]">가는 선 굵기 보강 (축소 시 선 끊김 방지)</span>
            <div className="grid grid-cols-4 gap-1">
              {[
                { lv: 0, label: '원본' },
                { lv: 1, label: '+1 세선' },
                { lv: 2, label: '+2 중간' },
                { lv: 3, label: '+3 굵게' },
              ].map((item) => (
                <button
                  key={item.lv}
                  onClick={() =>
                    handleUpdateLineEnhancement({
                      enabled: item.lv > 0 || currentLineEnh.darkness > 0 || (currentLineEnh.sharpness || 0) > 0,
                      thickness: item.lv,
                      darkness: item.lv > 0 && currentLineEnh.darkness === 0 ? 50 : currentLineEnh.darkness,
                      bgMode: currentLineEnh.bgMode === 'auto' ? 'white' : currentLineEnh.bgMode,
                    })
                  }
                  className={`py-1 rounded-lg border type-caption font-semibold cursor-pointer transition-all ${
                    currentLineEnh.thickness === item.lv && currentLineEnh.enabled
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent)]'
                      : 'bg-[var(--surface-subtle)] text-[var(--fg-muted)] border-[var(--border-default)] hover:text-[var(--fg-primary)]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* 4. 도면 선 색상 변경 */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="type-caption font-semibold text-[var(--fg-secondary)]">도면 선 색상 지정</span>
              <label className="flex items-center gap-1 type-caption text-[var(--accent)] cursor-pointer">
                <span>직접 선택</span>
                <input
                  type="color"
                  value={currentLineEnh.lineColor || '#000000'}
                  onChange={(e) =>
                    handleUpdateLineEnhancement({
                      enabled: true,
                      darkness: Math.max(40, currentLineEnh.darkness),
                      lineColor: e.target.value,
                      bgMode: currentLineEnh.bgMode === 'auto' ? 'white' : currentLineEnh.bgMode,
                    })
                  }
                  className="w-4 h-4 rounded border-0 cursor-pointer bg-transparent"
                />
              </label>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {LINE_COLOR_PRESETS.map((preset) => {
                const isSel = (currentLineEnh.lineColor || '#000000').toLowerCase() === preset.value.toLowerCase();
                return (
                  <button
                    key={preset.value}
                    onClick={() =>
                      handleUpdateLineEnhancement({
                        enabled: true,
                        darkness: Math.max(50, currentLineEnh.darkness),
                        lineColor: preset.value,
                        bgMode: currentLineEnh.bgMode === 'auto' ? 'white' : currentLineEnh.bgMode,
                      })
                    }
                    className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border type-caption font-semibold cursor-pointer transition-all ${
                      isSel && currentLineEnh.enabled
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent)]'
                        : 'bg-[var(--surface-subtle)] text-[var(--fg-secondary)] border-[var(--border-default)] hover:border-accent/40'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-[var(--border-default)] shrink-0"
                      style={{ backgroundColor: preset.value }}
                    />
                    <span className="truncate">{preset.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5. 도면 배경 표시 모드 */}
          <div className="flex flex-col gap-1.5 pt-1 border-t border-[var(--border-default)]">
            <span className="type-caption font-semibold text-[var(--fg-secondary)]">도면 배경 모드</span>
            <div className="grid grid-cols-3 gap-1">
              {[
                { mode: 'white' as const, label: '흰색 배경(원본)' },
                { mode: 'dark-cad' as const, label: '다크 반전(CAD)' },
                { mode: 'auto' as const, label: '테마 자동' },
              ].map((b) => (
                <button
                  key={b.mode}
                  onClick={() =>
                    handleUpdateLineEnhancement({
                      bgMode: b.mode,
                    })
                  }
                  className={`py-1 px-1.5 rounded-lg border type-caption font-semibold cursor-pointer transition-all ${
                    currentLineEnh.bgMode === b.mode
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent)]'
                      : 'bg-[var(--surface-subtle)] text-[var(--fg-muted)] border-[var(--border-default)] hover:text-[var(--fg-primary)]'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 2. Main Interactive Drawing Stage */}
      <div
        ref={containerRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onContextMenu={handleContextMenu}
        style={{ contain: 'layout style paint' }}
        className={`flex-1 relative overflow-hidden ${
          !useDarkCadInvert ? 'bg-[var(--surface-subtle)]' : 'bg-[rgba(15,23,42,0.65)]'
        } ${
          tool === 'hand' || isPanning ? 'cursor-grab active:cursor-grabbing' : tool === 'note' ? 'cursor-crosshair' : tool === 'measure' ? 'cursor-crosshair' : 'cursor-default'
        }`}
      >
        {/* Helper Banner for Measure Tool */}
        {tool === 'measure' && !activeMeasure && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 z-30 bg-[var(--status-warning-fg)] text-[var(--fg-primary)] font-bold px-4 py-1.5 rounded-full shadow-lg flex items-center gap-2 type-caption backdrop-blur-xs animate-fade-slide-up">
            <Ruler className="w-4 h-4" />
            <span>
              {measurePt1
                ? '첫 번째 지점 지정됨 → 측정할 두 번째 지점을 클릭하세요'
                : '치수 측정 모드: 도면에서 측정할 첫 번째 지점을 클릭하세요'}
            </span>
            <button
              onClick={() => {
                setMeasurePt1(null);
                setMeasureHover(null);
                setTool('select');
              }}
              className="ml-2 hover:bg-[rgba(15,23,42,0.20)] rounded-full px-1.5 py-0.5 type-caption"
            >
              ✕ 취소
            </button>
          </div>
        )}

        {/* Transformed Stage */}
        <div
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${scale})`,
            transformOrigin: '0 0',
            width: sheet.width,
            height: sheet.height,
            willChange: isPanning ? 'transform' : 'auto',
            backfaceVisibility: 'hidden',
          }}
          className="absolute top-0 left-0 shadow-2xl transition-none"
        >
          {/* Base Drawing Image with Real-Time SVG Line Darkness/Thickness/Sharpening Filter or Standard Theme Filter */}
          <img
            src={canvasImageUrl || sheet.imageUrl || sheet.previewUrl}
            alt={sheet.title}
            width={sheet.width}
            height={sheet.height}
            onError={handleCanvasImageError}
            onLoad={(e) => {
              const nw = e.currentTarget.naturalWidth;
              const nh = e.currentTarget.naturalHeight;
              try {
                const { scaleKey } = getViewportStorageKeys(sheet.id);
                const saved = localStorage.getItem(scaleKey);
                if (!saved) {
                  handleFitToScreen(nw, nh);
                }
              } catch {
                handleFitToScreen(nw, nh);
              }
            }}
            decoding="async"
            style={{
              imageRendering: 'auto',
              filter: isLineEnhActive
                ? `url(#${filterId})`
                : useDarkCadInvert
                ? 'invert(1) hue-rotate(180deg) contrast(1.06)'
                : 'none',
              backgroundColor: '#ffffff',
            }}
            className="pointer-events-none select-none block max-w-none w-full h-full"
            draggable={false}
          />

          {/* SVG Overlay Layer for Vector Annotations & Handles */}
          <svg
            width={sheet.width}
            height={sheet.height}
            className="absolute inset-0 pointer-events-auto"
            style={{ width: sheet.width, height: sheet.height }}
          >
            {/* Render Annotations */}
            {currentSheetAnnotations.map((anno) => {
              const { x, y } = worldToImage(
                anno.worldCoord.x,
                anno.worldCoord.y,
                sheet.calibration,
                sheet.width,
                sheet.height
              );
              const w = worldSizeToImage(anno.worldCoord.width || 0, sheet.calibration, sheet.width);
              const h = worldSizeToImage(anno.worldCoord.height || 0, sheet.calibration, sheet.width);
              const isSelected = selectedAnnoId === anno.id;

              return (
                <g
                  key={anno.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedAnnoId(anno.id);
                  }}
                  onDoubleClick={(e) => {
                    if (anno.type === 'text' || anno.type === 'dimension') {
                      e.stopPropagation();
                      openEditTextModal(anno);
                    }
                  }}
                  onMouseDown={(e) => {
                    if (tool === 'select') {
                      e.stopPropagation();
                      setSelectedAnnoId(anno.id);
                      setIsDraggingShape(true);
                      const coords = getEventImageCoords(e);
                      setShapeDragStart(coords);
                      setInitialShapeCoord({ ...anno.worldCoord });
                    }
                  }}
                  className="cursor-pointer"
                >
                  {/* Rectangle */}
                  {anno.type === 'rect' && (
                    <rect
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      stroke={anno.style.strokeColor}
                      strokeWidth={anno.style.strokeWidth / scale}
                      fill={anno.style.fillColor || 'transparent'}
                      fillOpacity={anno.style.opacity || 0}
                    />
                  )}

                  {/* Circle */}
                  {anno.type === 'circle' && (
                    <ellipse
                      cx={x + w / 2}
                      cy={y + h / 2}
                      rx={Math.abs(w / 2)}
                      ry={Math.abs(h / 2)}
                      stroke={anno.style.strokeColor}
                      strokeWidth={anno.style.strokeWidth / scale}
                      fill={anno.style.fillColor || 'transparent'}
                      fillOpacity={anno.style.opacity || 0}
                    />
                  )}

                  {/* Arrow: 360도 자유 회전 및 신축 지원 */}
                  {anno.type === 'arrow' && (() => {
                    let startX = x;
                    let startY = y;
                    let endX = x + w;
                    let endY = y + h;

                    if (anno.worldCoord.points && anno.worldCoord.points.length >= 2) {
                      const p1 = worldToImage(anno.worldCoord.points[0].x, anno.worldCoord.points[0].y, sheet.calibration, sheet.width, sheet.height);
                      const p2 = worldToImage(anno.worldCoord.points[1].x, anno.worldCoord.points[1].y, sheet.calibration, sheet.width, sheet.height);
                      startX = p1.x;
                      startY = p1.y;
                      endX = p2.x;
                      endY = p2.y;
                    }

                    const angle = Math.atan2(endY - startY, endX - startX);
                    const headLen = 18 / scale;

                    const h1X = endX - headLen * Math.cos(angle - Math.PI / 6);
                    const h1Y = endY - headLen * Math.sin(angle - Math.PI / 6);
                    const h2X = endX - headLen * Math.cos(angle + Math.PI / 6);
                    const h2Y = endY - headLen * Math.sin(angle + Math.PI / 6);

                    return (
                      <g>
                        {/* 화살표 본체 선분 */}
                        <line
                          x1={startX}
                          y1={startY}
                          x2={endX}
                          y2={endY}
                          stroke={anno.style.strokeColor}
                          strokeWidth={anno.style.strokeWidth / scale}
                        />
                        {/* 화살표 머리 (삼각형) */}
                        <polygon
                          points={`${endX},${endY} ${h1X},${h1Y} ${h2X},${h2Y}`}
                          fill={anno.style.strokeColor}
                        />

                        {/* 선택 시 화살표 회전/길이 조작 핸들 */}
                        {isSelected && (
                          <g>
                            {/* 꼬리 핸들 */}
                            <circle
                              cx={startX}
                              cy={startY}
                              r={8 / scale}
                              fill="#3b82f6"
                              stroke="#ffffff"
                              strokeWidth={2 / scale}
                              className="cursor-move"
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                setActiveHandle('tail');
                                setShapeDragStart(getEventImageCoords(e));
                                setInitialShapeCoord({ ...anno.worldCoord });
                              }}
                            />
                            {/* 머리(회전) 핸들 */}
                            <circle
                              cx={endX}
                              cy={endY}
                              r={9 / scale}
                              fill="#ef4444"
                              stroke="#ffffff"
                              strokeWidth={2.5 / scale}
                              className="cursor-crosshair animate-pulse"
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                setActiveHandle('head');
                                setShapeDragStart(getEventImageCoords(e));
                                setInitialShapeCoord({ ...anno.worldCoord });
                              }}
                            />
                          </g>
                        )}
                      </g>
                    );
                  })()}

                  {/* Revision Cloud */}
                  {anno.type === 'cloud' && (
                    <rect
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      rx={16 / scale}
                      stroke={anno.style.strokeColor}
                      strokeWidth={anno.style.strokeWidth / scale}
                      strokeDasharray={`${8 / scale} ${4 / scale}`}
                      fill={anno.style.fillColor || 'transparent'}
                      fillOpacity={anno.style.opacity || 0}
                    />
                  )}

                  {/* Text Label (더블클릭 시 텍스트 편집 모달 오픈) */}
                  {anno.type === 'text' && (
                    <g>
                      {isSelected && (
                        <rect
                          x={x - 6 / scale}
                          y={y - ((anno.style.fontSize || 20) + 4) / scale}
                          width={((anno.textLabel?.length || 4) * (anno.style.fontSize || 20) * 0.7 + 16) / scale}
                          height={((anno.style.fontSize || 20) + 12) / scale}
                          rx={4 / scale}
                          fill="rgba(56, 189, 248, 0.12)"
                          stroke="#38bdf8"
                          strokeWidth={1.5 / scale}
                          strokeDasharray={`${4 / scale} ${2 / scale}`}
                        />
                      )}
                      <text
                        x={x}
                        y={y}
                        fill={anno.style.strokeColor}
                        fontSize={(anno.style.fontSize || 20) / scale}
                        fontWeight="bold"
                      >
                        {anno.textLabel}
                      </text>
                    </g>
                  )}

                  {/* Dimension Annotation Line */}
                  {anno.type === 'dimension' && (
                    <g>
                      {(() => {
                        const p1 = anno.worldCoord.points?.[0]
                          ? worldToImage(anno.worldCoord.points[0].x, anno.worldCoord.points[0].y, sheet.calibration, sheet.width, sheet.height)
                          : { x, y };
                        const p2 = anno.worldCoord.points?.[1]
                          ? worldToImage(anno.worldCoord.points[1].x, anno.worldCoord.points[1].y, sheet.calibration, sheet.width, sheet.height)
                          : { x: x + w, y: y + h };
                        const midX = (p1.x + p2.x) / 2;
                        const midY = (p1.y + p2.y) / 2;
                        const lengthMm = anno.dimensionData?.measuredLengthMm;
                        const label = anno.textLabel || (lengthMm ? `${lengthMm.toLocaleString()} mm` : '치수선');

                        return (
                          <g>
                            {/* Main dimension line */}
                            <line
                              x1={p1.x}
                              y1={p1.y}
                              x2={p2.x}
                              y2={p2.y}
                              stroke={isSelected ? '#38bdf8' : anno.style.strokeColor || '#fbbf24'}
                              strokeWidth={(anno.style.strokeWidth || 2) / scale}
                            />
                            {/* Terminal Dots / Ticks */}
                            <circle cx={p1.x} cy={p1.y} r={4.5 / scale} fill={anno.style.strokeColor || '#fbbf24'} />
                            <circle cx={p2.x} cy={p2.y} r={4.5 / scale} fill={anno.style.strokeColor || '#fbbf24'} />
                            {/* Dimension Text Badge */}
                            <g transform={`translate(${midX}, ${midY}) scale(${1 / scale})`}>
                              <rect
                                x="-55"
                                y="-12"
                                width="110"
                                height="22"
                                rx="4"
                                fill="rgba(15, 23, 42, 0.95)"
                                stroke={isSelected ? '#38bdf8' : anno.style.strokeColor || '#fbbf24'}
                                strokeWidth="1.5"
                              />
                              <text
                                x="0"
                                y="3"
                                textAnchor="middle"
                                fill={isSelected ? '#38bdf8' : '#fbbf24'}
                                fontSize="10"
                                fontWeight="bold"
                              >
                                {label}
                              </text>
                            </g>
                          </g>
                        );
                      })()}
                    </g>
                  )}

                  {/* Smart Note Pin Marker */}
                  {anno.type === 'note' && (() => {
                    // 기준 줌 40%(0.40) 기준 폰트 및 표시 사이즈 계산
                    // 0.40 이상일 때는 화면에 적절한 크기 유지, 0.40 미만으로 축소 시 비례하여 작아짐
                    const baseRefScale = 0.40;
                    const effectiveScale = Math.min(scale, baseRefScale);
                    const noteSizeFactor = 1 / effectiveScale;
                    const showNoteLabel = scale >= 0.25; // 25% 미만 축소 시 글자는 숨기고 표시(핀)만 유지

                    return (
                      <g
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setEditingNote(anno);
                        }}
                      >
                        {/* Concentric Selection Focus Ring (CAD Style, strictly centered at (x, y)) */}
                        {isSelected && (
                          <g className="pointer-events-none">
                            <circle
                              cx={x}
                              cy={y}
                              r={26 * noteSizeFactor}
                              fill="rgba(56, 189, 248, 0.2)"
                              stroke="#38bdf8"
                              strokeWidth={2 * noteSizeFactor}
                            />
                            <circle
                              cx={x}
                              cy={y}
                              r={32 * noteSizeFactor}
                              fill="none"
                              stroke="#38bdf8"
                              strokeWidth={1.5 * noteSizeFactor}
                              strokeDasharray={`${4 * noteSizeFactor} ${4 * noteSizeFactor}`}
                              opacity={0.8}
                            />
                          </g>
                        )}

                        {/* Main Pin */}
                        <circle
                          cx={x}
                          cy={y}
                          r={16 * noteSizeFactor}
                          fill={
                            anno.noteData?.status === 'RESOLVED'
                              ? '#10b981'
                              : anno.noteData?.status === 'IN_PROGRESS'
                              ? '#f59e0b'
                              : '#ef4444'
                          }
                          stroke="#ffffff"
                          strokeWidth={2.5 * noteSizeFactor}
                        />
                        <text
                          x={x}
                          y={y}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill="#ffffff"
                          fontSize={12 * noteSizeFactor}
                          fontWeight="bold"
                        >
                          N
                        </text>

                        {/* Label Card (표시 25% 이상에서만 텍스트 라벨 노출) */}
                        {showNoteLabel && anno.noteData && (
                          <g>
                            <rect
                              x={x + 20 * noteSizeFactor}
                              y={y - 14 * noteSizeFactor}
                              width={(anno.noteData.title.length * 10 + 90) * noteSizeFactor}
                              height={28 * noteSizeFactor}
                              rx={6 * noteSizeFactor}
                              fill="rgba(15, 23, 42, 0.9)"
                              stroke={isSelected ? '#38bdf8' : '#475569'}
                              strokeWidth={1.5 * noteSizeFactor}
                            />
                            <text
                              x={x + 28 * noteSizeFactor}
                              y={y}
                              dominantBaseline="central"
                              fill="#f8fafc"
                              fontSize={12 * noteSizeFactor}
                              fontWeight="bold"
                            >
                              [{anno.noteData.author.name}] {anno.noteData.title || '(무제 검토)'}
                            </text>
                          </g>
                        )}
                      </g>
                    );
                  })()}

                  {/* Selection Bounding Box & Resize Handles for Box/Circle */}
                  {isSelected && anno.type !== 'note' && anno.type !== 'arrow' && anno.type !== 'text' && (
                    <g>
                      <rect
                        x={x - 4 / scale}
                        y={y - 4 / scale}
                        width={w + 8 / scale}
                        height={h + 8 / scale}
                        fill="none"
                        stroke="#38bdf8"
                        strokeWidth={1.5 / scale}
                        strokeDasharray={`${4 / scale} ${3 / scale}`}
                      />
                      {/* Resize Handle: SE */}
                      <circle
                        cx={x + w + 4 / scale}
                        cy={y + h + 4 / scale}
                        r={7 / scale}
                        fill="#38bdf8"
                        stroke="#ffffff"
                        strokeWidth={1.5 / scale}
                        className="cursor-nwse-resize"
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          setActiveHandle('se');
                          setShapeDragStart(getEventImageCoords(e));
                          setInitialShapeCoord({ ...anno.worldCoord });
                        }}
                      />
                    </g>
                  )}
                </g>
              );
            })}

            {/* Drawing Preview Overlay */}
            {isDrawing && drawStart && currentDraw && (
              <g>
                {tool === 'arrow' ? (
                  <line
                    x1={drawStart.x}
                    y1={drawStart.y}
                    x2={currentDraw.x}
                    y2={currentDraw.y}
                    stroke={selectedColor}
                    strokeWidth={strokeWidth / scale}
                  />
                ) : tool === 'measure' ? (
                  (() => {
                    const mStats = calculateMeasuredDistance(drawStart, currentDraw, sheet.calibration, sheet.width, sheet.height);
                    const midX = (drawStart.x + currentDraw.x) / 2;
                    const midY = (drawStart.y + currentDraw.y) / 2;
                    return (
                      <g className="pointer-events-none">
                        <line
                          x1={drawStart.x}
                          y1={drawStart.y}
                          x2={currentDraw.x}
                          y2={currentDraw.y}
                          stroke="#f59e0b"
                          strokeWidth={2.5 / scale}
                          strokeDasharray={`${6 / scale} ${3 / scale}`}
                        />
                        <circle cx={drawStart.x} cy={drawStart.y} r={5 / scale} fill="#f59e0b" stroke="#ffffff" strokeWidth={1.5 / scale} />
                        <circle cx={currentDraw.x} cy={currentDraw.y} r={5 / scale} fill="#f59e0b" stroke="#ffffff" strokeWidth={1.5 / scale} />
                        <g transform={`translate(${midX}, ${midY - 14 / scale}) scale(${1 / scale})`}>
                          <rect x="-65" y="-12" width="130" height="24" rx="5" fill="#0f172a" stroke="#f59e0b" strokeWidth="1.5" />
                          <text x="0" y="4" textAnchor="middle" fill="#fbbf24" fontSize="11" fontWeight="bold">
                            {Math.round(mStats.worldDistMm).toLocaleString()} mm ({Math.round(mStats.pixelDist)} px)
                          </text>
                        </g>
                      </g>
                    );
                  })()
                ) : (
                  <rect
                    x={Math.min(drawStart.x, currentDraw.x)}
                    y={Math.min(drawStart.y, currentDraw.y)}
                    width={Math.abs(currentDraw.x - drawStart.x)}
                    height={Math.abs(currentDraw.y - drawStart.y)}
                    stroke={selectedColor}
                    strokeWidth={strokeWidth / scale}
                    fill={selectedColor}
                    fillOpacity={0.15}
                    strokeDasharray={`${6 / scale} ${3 / scale}`}
                  />
                )}
              </g>
            )}

            {/* Live Guide for 2-Point Click Measurement */}
            {tool === 'measure' && measurePt1 && measureHover && (
              <g className="pointer-events-none">
                {(() => {
                  const pxDist = Math.hypot(measureHover.x - measurePt1.x, measureHover.y - measurePt1.y);
                  const m = calculateMeasuredDistance(measurePt1, measureHover, sheet.calibration, sheet.width, sheet.height);
                  const midX = (measurePt1.x + measureHover.x) / 2;
                  const midY = (measurePt1.y + measureHover.y) / 2;
                  return (
                    <g>
                      <line
                        x1={measurePt1.x}
                        y1={measurePt1.y}
                        x2={measureHover.x}
                        y2={measureHover.y}
                        stroke="#f59e0b"
                        strokeWidth={2.5 / scale}
                        strokeDasharray={`${6 / scale} ${3 / scale}`}
                      />
                      <circle cx={measurePt1.x} cy={measurePt1.y} r={6 / scale} fill="#f59e0b" stroke="#ffffff" strokeWidth={2 / scale} />
                      <circle cx={measureHover.x} cy={measureHover.y} r={6 / scale} fill="#38bdf8" stroke="#ffffff" strokeWidth={2 / scale} />
                      <g transform={`translate(${midX}, ${midY - 14 / scale}) scale(${1 / scale})`}>
                        <rect x="-90" y="-12" width="180" height="24" rx="5" fill="#0f172a" stroke="#f59e0b" strokeWidth="1.5" />
                        <text x="0" y="4" textAnchor="middle" fill="#fbbf24" fontSize="11" fontWeight="bold">
                          {Math.round(pxDist)} px ({Math.round(m.worldDistMm).toLocaleString()} mm)
                        </text>
                      </g>
                    </g>
                  );
                })()}
              </g>
            )}

            {/* Active Measure Permanent Preview until dismissed */}
            {activeMeasure && (
              <g className="pointer-events-none">
                {(() => {
                  const mStats = calculateMeasuredDistance(activeMeasure.start, activeMeasure.end, sheet.calibration, sheet.width, sheet.height);
                  const midX = (activeMeasure.start.x + activeMeasure.end.x) / 2;
                  const midY = (activeMeasure.start.y + activeMeasure.end.y) / 2;
                  return (
                    <g>
                      <line
                        x1={activeMeasure.start.x}
                        y1={activeMeasure.start.y}
                        x2={activeMeasure.end.x}
                        y2={activeMeasure.end.y}
                        stroke="#f59e0b"
                        strokeWidth={2.5 / scale}
                      />
                      <circle cx={activeMeasure.start.x} cy={activeMeasure.start.y} r={5 / scale} fill="#f59e0b" stroke="#ffffff" strokeWidth={1.5 / scale} />
                      <circle cx={activeMeasure.end.x} cy={activeMeasure.end.y} r={5 / scale} fill="#f59e0b" stroke="#ffffff" strokeWidth={1.5 / scale} />
                      <g transform={`translate(${midX}, ${midY - 14 / scale}) scale(${1 / scale})`}>
                        <rect x="-65" y="-12" width="130" height="24" rx="5" fill="#0f172a" stroke="#f59e0b" strokeWidth="1.5" />
                        <text x="0" y="4" textAnchor="middle" fill="#fbbf24" fontSize="11" fontWeight="bold">
                          {Math.round(mStats.worldDistMm).toLocaleString()} mm ({Math.round(mStats.pixelDist)} px)
                        </text>
                      </g>
                    </g>
                  );
                })()}
              </g>
            )}
          </svg>
        </div>

        {/* Floating Real-time Measurement Result & Scale Calibration Bar */}
        {activeMeasure && (
          <div
            onMouseDown={(e) => e.stopPropagation()}
            onMouseMove={(e) => e.stopPropagation()}
            onMouseUp={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-6 left-1/2 -translate-x-1/2 bg-[var(--surface-default)] border-2 border-[var(--status-warning-fg)] rounded-2xl shadow-2xl p-4 z-30 flex flex-col gap-3 min-w-[420px] backdrop-blur-md animate-fade-slide-up type-caption"
          >
            {(() => {
              const mStats = calculateMeasuredDistance(activeMeasure.start, activeMeasure.end, sheet.calibration, sheet.width, sheet.height);
              return (
                <>
                  <div className="flex items-center justify-between border-b border-[var(--border-default)] pb-2">
                    <div className="flex items-center gap-2">
                      <span className="p-1 rounded-md bg-[var(--status-warning-soft-bg)] text-[var(--status-warning-fg)]">
                        <Ruler className="w-4 h-4" />
                      </span>
                      <span className="font-bold type-control text-[var(--fg-primary)]">도면 실측 치수 측정 결과</span>
                    </div>
                    <button
                      onClick={() => {
                        setActiveMeasure(null);
                        setIsCalibratingByMeasure(false);
                      }}
                      className="text-[var(--fg-muted)] hover:text-[var(--fg-primary)] p-1 rounded cursor-pointer"
                      title="닫기"
                    >
                      ✕
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 bg-[var(--surface-subtle)] p-2.5 rounded-xl border border-[var(--border-default)]">
                    <div>
                      <span className="type-caption text-[var(--fg-muted)]">실제 선체 거리 (World)</span>
                      <div className="font-mono type-section-title font-bold tabular-nums text-[var(--status-warning-fg)] mt-0.5">
                        {Math.round(mStats.worldDistMm).toLocaleString()} mm
                        <span className="type-caption text-[var(--fg-secondary)] ml-1.5 font-normal">
                          ({(mStats.worldDistMm / 1000).toFixed(2)} m)
                        </span>
                      </div>
                    </div>
                    <div>
                      <span className="type-caption text-[var(--fg-muted)]">도면 픽셀 거리 (Pixel)</span>
                      <div className="font-mono type-control font-semibold tabular-nums text-[var(--fg-primary)] mt-1">
                        {Math.round(mStats.pixelDist)} px
                        <span className="type-caption text-[var(--fg-muted)] ml-1 font-normal">
                          (ΔX: {Math.round(mStats.deltaXPx)}, ΔY: {Math.round(mStats.deltaYPx)})
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Inline Calibration Mode Toggle */}
                  {isCalibratingByMeasure ? (
                    <div className="bg-[var(--status-warning-soft-bg)] border border-[var(--status-warning-border)] p-3 rounded-xl flex flex-col gap-2">
                      <div className="type-caption text-[var(--status-warning-fg)] font-semibold">
                        이 구간의 실제 선체 치수를 입력하세요:
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          value={measureCalibInput}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setMeasureCalibInput(e.target.value)}
                          className="flex-1 bg-[var(--surface-default)] border border-[var(--status-warning-border)] rounded-lg px-3 py-1.5 type-caption text-[var(--fg-primary)] font-mono tabular-nums"
                          placeholder="실제 mm (예: 15000)"
                          autoFocus
                        />
                        <span className="type-caption text-[var(--status-warning-fg)] font-bold">mm</span>
                        <button
                          onClick={handleCalibrateFromMeasure}
                          className="px-3 py-1.5 bg-[var(--status-warning-fg)] hover:opacity-90 text-[var(--fg-primary)] rounded-lg font-bold type-caption cursor-pointer shadow-sm transition-all"
                          title="입력한 실제 치수를 바탕으로 도면 배율(스케일)을 할당합니다"
                        >
                          배율 할당 (적용)
                        </button>
                        <button
                          onClick={handleSaveMeasureAsAnnotation}
                          className="px-2.5 py-1.5 bg-[var(--surface-default)] hover:bg-[var(--surface-subtle)] text-[var(--fg-primary)] border border-[var(--border-default)] rounded-lg font-medium type-caption cursor-pointer shadow-sm"
                          title="이 구간을 도면 상의 영구 치수선으로 저장합니다"
                        >
                          치수선 저장
                        </button>
                        <button
                          onClick={() => {
                            setActiveMeasure(null);
                            setIsCalibratingByMeasure(false);
                          }}
                          className="px-2.5 py-1.5 border border-[var(--border-default)] rounded-lg text-[var(--fg-secondary)] hover:bg-[var(--surface-default)] type-caption cursor-pointer"
                        >
                          닫기
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        onClick={() => setIsCalibratingByMeasure(true)}
                        className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[var(--status-warning-fg)] hover:opacity-90 text-[var(--fg-primary)] font-bold type-caption cursor-pointer shadow-md transition-all"
                      >
                        <Compass className="w-3.5 h-3.5" />
                        <span>이 치수로 도면 배율 설정</span>
                      </button>
                      <button
                        onClick={handleSaveMeasureAsAnnotation}
                        className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--fg-primary)] font-bold type-caption cursor-pointer shadow-md transition-all"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>도면에 치수선 영구 저장</span>
                      </button>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        )}

        {/* 3. Floating Context Menu (도면 우클릭 메뉴) */}
        {contextMenu && contextMenu.visible && (
          <div
            style={{ top: contextMenu.y, left: contextMenu.x }}
            className="fixed z-50 bg-[var(--surface-default)] border border-[var(--border-default)] rounded-xl p-1.5 shadow-2xl flex flex-col gap-1 min-w-[210px] type-caption backdrop-blur-md animate-fade-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-2.5 py-1 type-caption font-bold text-[var(--accent)] border-b border-[var(--border-default)] flex items-center justify-between">
              <span>도면 빠른 마크업 메뉴</span>
              <span className="font-mono tabular-nums text-[var(--fg-muted)] type-caption">
                {Math.round(contextMenu.imgX)}, {Math.round(contextMenu.imgY)} px
              </span>
            </div>

            <button
              onClick={() => {
                createNoteAt(contextMenu.imgX, contextMenu.imgY);
                setContextMenu(null);
              }}
              className="flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-[var(--accent-soft)] text-[var(--fg-primary)] font-semibold text-left transition-colors cursor-pointer"
            >
              <MessageSquarePlus className="w-4 h-4 text-[var(--status-danger-fg)]" />
              <span>여기에 스마트 검토의견 추가</span>
            </button>

            <div className="h-[1px] bg-[var(--border-default)] my-0.5" />

            <button
              onClick={() => {
                setTool('arrow');
                setContextMenu(null);
              }}
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--surface-subtle)] text-[var(--fg-primary)] text-left transition-colors cursor-pointer"
            >
              <ArrowUpRight className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>지시선 / 화살표 그리기</span>
            </button>
            <button
              onClick={() => {
                setTool('rect');
                setContextMenu(null);
              }}
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--surface-subtle)] text-[var(--fg-primary)] text-left transition-colors cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>직사각형 박스 그리기</span>
            </button>
            <button
              onClick={() => {
                setTool('circle');
                setContextMenu(null);
              }}
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--surface-subtle)] text-[var(--fg-primary)] text-left transition-colors cursor-pointer"
            >
              <Circle className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>원 / 타원 그리기</span>
            </button>
            <button
              onClick={() => {
                setTool('cloud');
                setContextMenu(null);
              }}
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--surface-subtle)] text-[var(--fg-primary)] text-left transition-colors cursor-pointer"
            >
              <Cloud className="w-3.5 h-3.5 text-[var(--status-warning-fg)]" />
              <span>개정 구름선(Cloud) 그리기</span>
            </button>
            <button
              onClick={() => {
                createTextAt(contextMenu.imgX, contextMenu.imgY);
                setContextMenu(null);
              }}
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--surface-subtle)] text-[var(--fg-primary)] text-left transition-colors cursor-pointer"
            >
              <Type className="w-3.5 h-3.5 text-[var(--status-success-fg)]" />
              <span>텍스트 라벨 기입</span>
            </button>

            {selectedAnnoObj && (selectedAnnoObj.type === 'text' || selectedAnnoObj.type === 'dimension') && (
              <button
                onClick={() => {
                  openEditTextModal(selectedAnnoObj);
                  setContextMenu(null);
                }}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--status-success-soft-bg)] text-[var(--status-success-fg)] font-semibold text-left transition-colors cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>선택된 텍스트 내용/크기 편집</span>
              </button>
            )}

            <div className="h-[1px] bg-[var(--border-default)] my-0.5" />

            <button
              onClick={() => {
                setShowLineEnhancer(true);
                setContextMenu(null);
              }}
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--surface-subtle)] text-[var(--accent)] text-left transition-colors cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>검은선 진하게 / 색상 조절</span>
            </button>
            <button
              onClick={() => {
                handleFitToScreen();
                setContextMenu(null);
              }}
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--surface-subtle)] text-[var(--fg-primary)] text-left transition-colors cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
              <span>화면 맞춤 (Fit)</span>
            </button>
            <button
              onClick={() => {
                setCalibrationTargetSheet(sheet);
                setContextMenu(null);
              }}
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--surface-subtle)] text-[var(--fg-primary)] text-left transition-colors cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5 text-[var(--status-warning-fg)]" />
              <span>2-Point 캘리브레이션 열기</span>
            </button>

            {selectedAnnoId && (
              <button
                onClick={() => {
                  onUpdateAnnotations(annotations.filter((a) => a.id !== selectedAnnoId));
                  setSelectedAnnoId(null);
                  setContextMenu(null);
                }}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--status-danger-soft-bg)] text-[var(--status-danger-fg)] text-left transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>선택된 마크업 삭제</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* 4. Modals */}
      {/* 도면 내 텍스트 라벨 생성 / 편집 모달 */}
      {textModalState && (
        <div
          className="fixed inset-0 z-50 bg-[rgba(15,23,42,0.60)] backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setTextModalState(null)}
        >
          <div
            className="w-full max-w-md bg-[var(--surface-default)] border border-[var(--border-default)] rounded-2xl shadow-2xl p-4 type-caption text-[var(--fg-primary)] flex flex-col gap-3 animate-fade-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border-default)] pb-2.5">
              <div className="flex items-center gap-2">
                <Type className="w-4 h-4 text-[var(--accent)]" />
                <h3 className="font-bold type-control text-[var(--fg-primary)]">
                  {textModalState.mode === 'create' ? '도면 텍스트 라벨 추가' : '도면 텍스트 라벨 편집'}
                </h3>
              </div>
              <button
                onClick={() => setTextModalState(null)}
                className="p-1 rounded hover:bg-[var(--surface-subtle)] text-[var(--fg-muted)] hover:text-[var(--fg-primary)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="type-caption font-semibold text-[var(--fg-secondary)]">표시할 텍스트 내용</label>
              <input
                type="text"
                value={textModalState.text}
                onChange={(e) => setTextModalState({ ...textModalState, text: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSaveTextModal();
                  } else if (e.key === 'Escape') {
                    setTextModalState(null);
                  }
                }}
                placeholder="도면에 표시할 텍스트를 입력하세요..."
                autoFocus
                className="w-full bg-[var(--surface-subtle)] border border-[var(--border-default)] rounded-xl px-3 py-2 type-control text-[var(--fg-primary)] focus:outline-hidden focus:border-[var(--accent)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="type-caption font-semibold tabular-nums text-[var(--fg-secondary)]">
                  글자 크기 ({textModalState.fontSize}px)
                </label>
                <div className="flex items-center gap-1 flex-wrap">
                  {[14, 18, 22, 28, 36, 48].map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setTextModalState({ ...textModalState, fontSize: sz })}
                      className={`px-2 py-1 rounded-lg border type-caption font-mono tabular-nums cursor-pointer ${
                        textModalState.fontSize === sz
                          ? 'bg-[var(--accent)] text-[var(--fg-primary)] border-[var(--accent)] font-bold'
                          : 'bg-[var(--surface-subtle)] text-[var(--fg-secondary)] border-[var(--border-default)] hover:bg-[var(--surface-canvas)]'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="type-caption font-semibold text-[var(--fg-secondary)]">글자 색상</label>
                <div className="flex items-center gap-1.5 flex-wrap pt-1">
                  {[...COLOR_PALETTE, '#000000', '#1d4ed8'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setTextModalState({ ...textModalState, color: c })}
                      style={{ backgroundColor: c }}
                      className={`w-5 h-5 rounded-full border border-[var(--border-default)] cursor-pointer transition-transform ${
                        textModalState.color === c ? 'scale-125 ring-2 ring-[var(--accent)]' : 'opacity-80 hover:opacity-100'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-default)]">
              <button
                type="button"
                onClick={() => setTextModalState(null)}
                className="px-3 py-1.5 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-canvas)] border border-[var(--border-default)] text-[var(--fg-secondary)] font-semibold cursor-pointer"
              >
                취소
              </button>
              <button
                type="button"
                onClick={handleSaveTextModal}
                className="px-4 py-1.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--fg-primary)] font-bold cursor-pointer shadow-md"
              >
                적용 (저장)
              </button>
            </div>
          </div>
        </div>
      )}

      {editingNote && (
        <GANoteModal
          annotation={editingNote}
          layouts={layouts}
          activeLayoutId={activeLayoutId}
          currentUser={currentUser}
          onSave={(savedNote) => {
            const exists = annotations.some((a) => a.id === savedNote.id);
            if (exists) {
              onUpdateAnnotations(annotations.map((a) => (a.id === savedNote.id ? savedNote : a)));
            } else {
              onUpdateAnnotations([...annotations, savedNote]);
            }
            setEditingNote(null);
            setSelectedAnnoId(savedNote.id);
          }}
          onDelete={(id) => {
            onUpdateAnnotations(annotations.filter((a) => a.id !== id));
            setEditingNote(null);
            setSelectedAnnoId(null);
          }}
          onClose={() => setEditingNote(null)}
        />
      )}

      {calibrationTargetSheet && (
        <CalibrationModal
          sheet={calibrationTargetSheet}
          dbPath={dbPath}
          onUpdateSheet={(updated) => {
            onUpdateSheet(updated);
            setCalibrationTargetSheet(updated);
          }}
          onSave={(newCalib) => {
            const finalSheet: GASheet = {
              ...calibrationTargetSheet,
              calibration: newCalib,
            };
            onUpdateSheet(finalSheet);
            setCalibrationTargetSheet(null);
          }}
          onClose={() => setCalibrationTargetSheet(null)}
        />
      )}
    </div>
  );
}
