/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  X,
  Check,
  Crosshair,
  HelpCircle,
  Compass,
  RefreshCw,
  AlertTriangle,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Move,
  Search,
  Upload,
  Ruler,
} from 'lucide-react';
import { GACalibration, GASheet, ReferencePoint, CalibrationMode } from './gaTypes';
import { getGAImageBlobFromIndexedDB } from './gaIndexedDB';
import {
  getDrawingImageUrlCandidates,
  setSessionDrawingBlobUrl,
  getSheetVersionSignature,
  resolveDrawingImageUrl,
  uploadGAImage,
} from './gaStorage';
import { getSafeImageDimensions } from './gaImageHelper';

interface CalibrationModalProps {
  sheet: GASheet;
  dbPath?: string;
  onSave: (newCalib: GACalibration) => void;
  onUpdateSheet?: (sheet: GASheet) => void;
  onClose: () => void;
}

export default function CalibrationModal({ sheet, dbPath, onSave, onUpdateSheet, onClose }: CalibrationModalProps) {
  const [calibMode, setCalibMode] = useState<CalibrationMode>(sheet.calibration?.mode || '3-point');
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [pt1, setPt1] = useState<ReferencePoint>(sheet.calibration?.pt1 || {
    label: 'A.P. & Baseline (Fr.0)',
    imgX: 0,
    imgY: 0,
    worldX: 0,
    worldY: 0,
  });
  const [pt2, setPt2] = useState<ReferencePoint>(sheet.calibration?.pt2 || {
    label: 'F.P. & Baseline (Fr.120)',
    imgX: 0,
    imgY: 0,
    worldX: 180000,
    worldY: 0,
  });
  const [pt3, setPt3] = useState<ReferencePoint>(sheet.calibration?.pt3 || {
    label: 'A.P. & Upper Deck (높이 기준)',
    imgX: 0,
    imgY: 0,
    worldX: 0,
    worldY: 26000,
  });
  const [pt4, setPt4] = useState<ReferencePoint>(sheet.calibration?.pt4 || {
    label: 'F.P. & Upper Deck (보조 높이)',
    imgX: 0,
    imgY: 0,
    worldX: 180000,
    worldY: 26000,
  });

  // 줌 & 팬 상태
  const [scale, setScale] = useState<number>(0.3);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 20, y: 20 });
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [panStart, setPanStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // 마우스 커서 위치 (돋보기 HUD 및 가이드 십자선용)
  const [cursorPos, setCursorPos] = useState<{ imgX: number; imgY: number; clientX: number; clientY: number } | null>(null);
  const [showMagnifier, setShowMagnifier] = useState<boolean>(true);

  // 도면 로딩 상태 및 실제 표시 이미지 URL (무손실 원본 + 고속 뷰포트 듀얼 레이어)
  const [displayImageUrl, setDisplayImageUrl] = useState<string>(sheet.imageUrl);
  const [previewImageUrl, setPreviewImageUrl] = useState<string>(sheet.previewUrl || '');
  const [candidates, setCandidates] = useState<string[]>([]);
  const [candidateIdx, setCandidateIdx] = useState<number>(0);
  const [isImageLoaded, setIsImageLoaded] = useState<boolean>(false);
  const [isLoadingImage, setIsLoadingImage] = useState<boolean>(true);
  const [imageError, setImageError] = useState<string | null>(null);

  // 실제 이미지 렌더링 치수 (헤더/메타 치수 또는 naturalWidth)
  const [imgDim, setImgDim] = useState<{ width: number; height: number }>({
    width: sheet.width || 3600,
    height: sheet.height || 1400,
  });

  // 2-Point 라인 지정 후 즉시 실제 치수 입력 다이얼로그 상태
  const [showQuickInputDialog, setShowQuickInputDialog] = useState<boolean>(false);
  const [quickRealMmInput, setQuickRealMmInput] = useState<string>(
    sheet.calibration?.pt2?.worldX ? String(sheet.calibration.pt2.worldX) : '285000'
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const hasAutoFittedRef = useRef<boolean>(false);
  const handleFitRef = useRef<() => void>(() => {});

  // sheet props 변경 시 기준점 및 치수 동기화
  useEffect(() => {
    if (sheet.calibration?.pt1) setPt1(sheet.calibration.pt1);
    if (sheet.calibration?.pt2) {
      setPt2(sheet.calibration.pt2);
      if (sheet.calibration.pt2.worldX > 0) {
        setQuickRealMmInput(String(sheet.calibration.pt2.worldX));
      }
    }
    if (sheet.calibration?.pt3) setPt3(sheet.calibration.pt3);
    if (sheet.calibration?.pt4) setPt4(sheet.calibration.pt4);
    if (sheet.calibration?.mode) setCalibMode(sheet.calibration.mode);
    if (sheet.width && sheet.height) {
      setImgDim({ width: sheet.width, height: sheet.height });
    }
  }, [sheet.id, sheet.width, sheet.height, sheet.calibration]);

  // 다단계 도면 이미지 URL 후보군 설정 및 로드
  useEffect(() => {
    let isCancelled = false;
    const initialCandidates = getDrawingImageUrlCandidates(sheet, dbPath);
    setCandidates(initialCandidates);
    setCandidateIdx(0);

    const targetUrl = initialCandidates.length > 0 ? initialCandidates[0] : (sheet.imageUrl || sheet.sharedDataUrl || '');
    if (targetUrl && targetUrl !== displayImageUrl) {
      setIsLoadingImage(true);
      setImageError(null);
      setIsImageLoaded(false);
      if (!isCancelled) {
        setDisplayImageUrl(targetUrl);
      }
    } else if (targetUrl) {
      setIsLoadingImage(false);
      setIsImageLoaded(true);
    }

    resolveDrawingImageUrl(sheet, dbPath).then((resolved) => {
      if (!isCancelled && resolved && resolved !== targetUrl) {
        setDisplayImageUrl(resolved);
      }
    });

    return () => {
      isCancelled = true;
    };
  }, [sheet.id, sheet.imageUrl, sheet.sharedDataUrl, sheet.filePath, sheet.fileName, sheet.uploadedAt, dbPath]);

  // 화면 맞춤 (Fit to screen)
  const handleFit = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const containerW = container.clientWidth;
    const containerH = container.clientHeight;

    const imgW = imgDim.width || 3600;
    const imgH = imgDim.height || 1400;

    if (containerW > 50 && containerH > 50 && imgW > 0 && imgH > 0) {
      const availW = containerW - 40;
      const availH = containerH - 40;

      const scaleW = availW / imgW;
      const scaleH = availH / imgH;
      const fitScale = Math.max(0.01, Math.min(scaleW, scaleH, 1.2));

      const fitPanX = (containerW - imgW * fitScale) / 2;
      const fitPanY = (containerH - imgH * fitScale) / 2;

      setScale(fitScale);
      setPan({ x: fitPanX, y: fitPanY });
    }
  }, [imgDim.width, imgDim.height]);

  useEffect(() => {
    handleFitRef.current = handleFit;
  }, [handleFit]);

  // 대용량(15MB+) 도면 이미지 로딩 상태 자동 감지 및 행(Hang) 방지 안전 타이머
  useEffect(() => {
    if (!displayImageUrl) return;

    const checkLoaded = () => {
      const img = imgRef.current;
      if (img && (img.complete || img.naturalWidth > 0)) {
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          setImgDim({ width: img.naturalWidth, height: img.naturalHeight });
        }
        setIsImageLoaded(true);
        setIsLoadingImage(false);
        setImageError(null);
        if (!hasAutoFittedRef.current) {
          setTimeout(() => handleFitRef.current(), 30);
          hasAutoFittedRef.current = true;
        }
        return true;
      }
      return false;
    };

    if (checkLoaded()) return;

    const pollInterval = setInterval(() => {
      if (checkLoaded()) {
        clearInterval(pollInterval);
      }
    }, 80);

    // 20MB 이상 대용량 이미지도 브라우저 디코딩 완료 시점까지 충분히 폴링 (최대 10초)
    const timeout = setTimeout(() => {
      clearInterval(pollInterval);
      const img = imgRef.current;
      if (img && img.naturalWidth > 0) {
        setImgDim({ width: img.naturalWidth, height: img.naturalHeight });
      }
      setIsLoadingImage(false);
      setIsImageLoaded(true);
      if (!hasAutoFittedRef.current) {
        setTimeout(() => handleFitRef.current(), 30);
        hasAutoFittedRef.current = true;
      }
    }, 10000);

    return () => {
      clearInterval(pollInterval);
      clearTimeout(timeout);
    };
  }, [displayImageUrl]);

  // 컨테이너 크기 변경 감지 (ResizeObserver) - 모달 애니메이션 완료 후 정확한 화면 맞춤 보장
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 50 && entry.contentRect.height > 50) {
          if (!hasAutoFittedRef.current) {
            handleFit();
            hasAutoFittedRef.current = true;
          }
        }
      }
    });

    ro.observe(container);
    return () => ro.disconnect();
  }, [handleFit]);

  // 이미지 로드 완료 핸들러
  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    const naturalW = img.naturalWidth || 3600;
    const naturalH = img.naturalHeight || 1400;

    setImgDim({ width: naturalW, height: naturalH });
    setIsImageLoaded(true);
    setIsLoadingImage(false);
    setImageError(null);

    // 최초 로드 시 화면 맞춤 실행
    const container = containerRef.current;
    if (container && container.clientWidth > 50) {
      const availW = container.clientWidth - 40;
      const availH = container.clientHeight - 40;
      const fitScale = Math.max(0.01, Math.min(availW / naturalW, availH / naturalH, 1.2));
      const fitPanX = (container.clientWidth - naturalW * fitScale) / 2;
      const fitPanY = (container.clientHeight - naturalH * fitScale) / 2;
      setScale(fitScale);
      setPan({ x: fitPanX, y: fitPanY });
      hasAutoFittedRef.current = true;
    }
  };

  // 다단계 장애 극복 이미지 로드 실패 핸들러
  const handleImageError = async () => {
    console.warn(`[Calibration] Image failed to load with candidate ${candidateIdx}:`, displayImageUrl);
    const nextIdx = candidateIdx + 1;
    if (nextIdx < candidates.length) {
      setCandidateIdx(nextIdx);
      setDisplayImageUrl(candidates[nextIdx]);
      return;
    }

    // 1. IndexedDB Blob 심층 복원 시도
    try {
      const blob = await getGAImageBlobFromIndexedDB(sheet.id);
      if (blob) {
        const blobUrl = URL.createObjectURL(blob);
        setSessionDrawingBlobUrl(sheet.id, blobUrl);
        setDisplayImageUrl(blobUrl);
        return;
      }
    } catch (e) {
      console.warn('[Calibration] IndexedDB recovery fallback warning:', e);
    }

    // 2. Tauri 네이티브 파일 direct read 시도
    const isTauriEnv = typeof window !== 'undefined' && ('__TAURI_INTERNALS__' in window || '__TAURI__' in window);
    if (isTauriEnv && (sheet.filePath || sheet.fileName)) {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const targetPath = sheet.filePath || `data/drawings/${sheet.fileName}`;
        const bytes: any = await invoke('read_file_direct', { path: targetPath });
        if (bytes && bytes.length > 0) {
          const blob = new Blob([new Uint8Array(bytes)], { type: 'image/png' });
          const blobUrl = URL.createObjectURL(blob);
          setSessionDrawingBlobUrl(sheet.id, blobUrl);
          setDisplayImageUrl(blobUrl);
          return;
        }
      } catch (e) {
        console.warn('[Calibration] Tauri native read fallback warning:', e);
      }
    }

    // 3. 서버 정적 경로 파일명 직접 fallback 시도
    const rawName = sheet.filePath ? sheet.filePath.split(/[/\\]/).pop() : sheet.fileName;
    if (rawName && displayImageUrl !== `/api/drawings/${rawName}`) {
      setDisplayImageUrl(`/api/drawings/${rawName}`);
      return;
    }

    setIsLoadingImage(false);
    setImageError('도면 이미지를 불러올 수 없습니다. 원본 파일이 손상되었거나 경로가 변경되었습니다.');
  };

  // 재시도 핸들러
  const handleRetryImage = () => {
    setIsLoadingImage(true);
    setImageError(null);
    const initialCandidates = getDrawingImageUrlCandidates(sheet);
    setCandidates(initialCandidates);
    setCandidateIdx(0);
    if (initialCandidates.length > 0) {
      setDisplayImageUrl(initialCandidates[0]);
    } else if (sheet.imageUrl) {
      setDisplayImageUrl(sheet.imageUrl);
    }
  };

  // 모달 내부 도면 파일 즉시 다시 선택 핸들러 (15MB 무손실 원본 + GPU 안전 뷰포트 듀얼 레이어 동시 생성)
  const handleFileReUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setIsLoadingImage(true);
      setImageError(null);
      const localBlob = URL.createObjectURL(file);
      setSessionDrawingBlobUrl(sheet.id, localBlob, dbPath);

      const dim = await getSafeImageDimensions(file);
      if (dim.width && dim.height) {
        setImgDim({ width: dim.width, height: dim.height });
      }

      if (dim.previewUrl) {
        setPreviewImageUrl(dim.previewUrl);
      }
      setDisplayImageUrl(localBlob);

      const saveRes = await uploadGAImage(sheet.id, file, dbPath);
      const newUploadedAt = new Date().toISOString();
      sheet.imageUrl = saveRes.imageUrl || localBlob;
      sheet.previewUrl = dim.previewUrl || saveRes.sharedDataUrl || undefined;
      sheet.sharedDataUrl = saveRes.sharedDataUrl || (dim.previewUrl?.startsWith('data:') ? dim.previewUrl : undefined);
      sheet.filePath = saveRes.filePath;
      sheet.fileName = saveRes.fileName;
      sheet.fileSize = saveRes.fileSize;
      sheet.uploadedAt = newUploadedAt;
      sheet.width = dim.width;
      sheet.height = dim.height;

      setSessionDrawingBlobUrl(
        sheet.id,
        sheet.imageUrl,
        dbPath,
        getSheetVersionSignature(sheet)
      );

      if (onUpdateSheet) {
        onUpdateSheet({ ...sheet });
      }
    } catch (err: any) {
      setImageError(`도면 교체 실패: ${err?.message || '알 수 없는 오류'}`);
    }
  };

  // 마우스 휠 줌 (커서 위치 중심 확대/축소)
  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const zoomFactor = e.deltaY < 0 ? 1.2 : 0.833;
    const newScale = Math.max(0.05, Math.min(scale * zoomFactor, 10.0));

    const newPanX = mouseX - (mouseX - pan.x) * (newScale / scale);
    const newPanY = mouseY - (mouseY - pan.y) * (newScale / scale);

    setScale(newScale);
    setPan({ x: newPanX, y: newPanY });
  };

  // 마우스 이동 핸들러
  const handleMouseMove = (e: React.MouseEvent) => {
    if (isPanning) {
      setPan({
        x: pan.x + (e.clientX - panStart.x),
        y: pan.y + (e.clientY - panStart.y),
      });
      setPanStart({ x: e.clientX, y: e.clientY });
      return;
    }

    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const currentImgX = Math.round((mouseX - pan.x) / scale);
    const currentImgY = Math.round((mouseY - pan.y) / scale);

    if (currentImgX >= 0 && currentImgX <= imgDim.width && currentImgY >= 0 && currentImgY <= imgDim.height) {
      setCursorPos({
        imgX: currentImgX,
        imgY: currentImgY,
        clientX: e.clientX,
        clientY: e.clientY,
      });
    } else {
      setCursorPos(null);
    }
  };

  // 마우스 다운 핸들러 (우클릭, 휠클릭, Alt키 패닝)
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button === 1 || e.button === 2 || e.altKey || e.buttons === 4) {
      e.preventDefault();
      setIsPanning(true);
      setPanStart({ x: e.clientX, y: e.clientY });
    }
  };

  const handleMouseUp = () => {
    setIsPanning(false);
  };

  // 도면 좌클릭 시 정밀 포인트 지정
  const handleStageClick = (e: React.MouseEvent) => {
    if (isPanning) return;
    if (e.button !== 0) return;

    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const clickedImgX = Math.round((mouseX - pan.x) / scale);
    const clickedImgY = Math.round((mouseY - pan.y) / scale);

    // 도면 범위 내부인지 확인
    if (clickedImgX < 0 || clickedImgX > imgDim.width || clickedImgY < 0 || clickedImgY > imgDim.height) {
      return;
    }

    if (step === 1) {
      setPt1((prev) => ({ ...prev, imgX: clickedImgX, imgY: clickedImgY }));
      setStep(2); // 자동으로 다음 스텝으로 전환하여 작업 속도 극대화
    } else if (step === 2) {
      setPt2((prev) => ({ ...prev, imgX: clickedImgX, imgY: clickedImgY }));
      if (calibMode === '3-point' || calibMode === '4-point') {
        setStep(3);
      } else {
        // 2-Point 모드: 두 번째 점을 클릭하자마자 바로 실제 치수 입력 팝업 다이얼로그 오픈!
        setShowQuickInputDialog(true);
      }
    } else if (step === 3) {
      setPt3((prev) => ({ ...prev, imgX: clickedImgX, imgY: clickedImgY }));
      if (calibMode === '4-point') {
        setStep(4);
      }
    } else if (step === 4) {
      setPt4((prev) => ({ ...prev, imgX: clickedImgX, imgY: clickedImgY }));
    }
  };

  // 2-Point 빠른 치수 입력 다이얼로그에서 배율 적용 및 저장
  const handleQuickApply = () => {
    const realMm = parseFloat(quickRealMmInput);
    if (isNaN(realMm) || realMm <= 0) {
      alert('유효한 실제 치수(mm)를 입력해주세요. (예: 285000)');
      return;
    }

    const deltaXPx = Math.hypot(pt2.imgX - pt1.imgX, pt2.imgY - pt1.imgY);
    if (deltaXPx <= 0) {
      alert('두 점의 위치가 동일합니다. 도면에서 서로 다른 두 점을 클릭해주세요.');
      return;
    }

    const newScale = deltaXPx / realMm;
    const updatedPt1: ReferencePoint = {
      ...pt1,
      worldX: 0,
      worldY: 0,
    };
    const updatedPt2: ReferencePoint = {
      ...pt2,
      worldX: realMm,
      worldY: 0,
    };

    setPt1(updatedPt1);
    setPt2(updatedPt2);
    setShowQuickInputDialog(false);

    onSave({
      isCalibrated: true,
      mode: '2-point',
      pt1: updatedPt1,
      pt2: updatedPt2,
      scaleX: newScale,
      scaleY: newScale,
    });
    onClose();
  };

  // 최종 캘리브레이션 적용
  const handleApply = () => {
    const deltaX = Math.abs(pt2.worldX - pt1.worldX);
    const deltaXPx = Math.hypot(pt2.imgX - pt1.imgX, pt2.imgY - pt1.imgY);
    const scaleX = deltaX > 0 && deltaXPx > 0 ? deltaXPx / deltaX : 1;
    let scaleY = scaleX;

    if ((calibMode === '3-point' || calibMode === '4-point') && pt3 && pt3.imgX > 0) {
      const deltaYWorld = Math.abs(pt3.worldY - pt1.worldY) || Math.hypot(pt3.worldX - pt1.worldX, pt3.worldY - pt1.worldY);
      const deltaYPx = Math.hypot(pt3.imgX - pt1.imgX, pt3.imgY - pt1.imgY);
      if (deltaYWorld > 0 && deltaYPx > 0) {
        scaleY = deltaYPx / deltaYWorld;
      }
    }

    onSave({
      isCalibrated: true,
      mode: calibMode,
      pt1,
      pt2,
      pt3: (calibMode === '3-point' || calibMode === '4-point') ? pt3 : undefined,
      pt4: calibMode === '4-point' ? pt4 : undefined,
      scaleX,
      scaleY,
    });
    onClose();
  };

  const currentW = imgDim.width;
  const currentH = imgDim.height;

  // L_bp 가로 및 높이 실제 거리 계산
  const deltaX = Math.abs(pt2.worldX - pt1.worldX);
  const deltaXPx = Math.hypot(pt2.imgX - pt1.imgX, pt2.imgY - pt1.imgY);
  const mmPerPixelX = deltaXPx > 0 ? (deltaX / deltaXPx).toFixed(2) : '-';

  const deltaY = Math.abs(pt3.worldY - pt1.worldY) || 26000;
  const deltaYPx = Math.hypot(pt3.imgX - pt1.imgX, pt3.imgY - pt1.imgY);
  const mmPerPixelY = deltaYPx > 0 ? (deltaY / deltaYPx).toFixed(2) : mmPerPixelX;

  const aspectRatio = (deltaXPx > 0 && deltaYPx > 0)
    ? ((deltaX / deltaXPx) / (deltaY / deltaYPx)).toFixed(3)
    : '1.000';

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-xs select-none">
      <div className="bg-brand-surface-high border border-brand-outline rounded-2xl w-full max-w-6xl h-[88vh] flex flex-col shadow-2xl overflow-hidden animate-fade-slide-up">
        {/* Header */}
        <div className="px-6 py-4 border-b border-brand-outline flex items-center justify-between bg-brand-surface shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-brand-primary/10 text-brand-primary">
              <Compass className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-brand-on-surface flex items-center gap-2">
                <span>절대좌표 2-Point 정밀 캘리브레이션 (Alignment Wizard)</span>
                <span className="text-xs px-2.5 py-0.5 rounded bg-brand-primary/20 text-brand-primary font-bold">
                  {step === 1 ? 'Step 1: 선미 A.P.(Fr.0) 지정' : 'Step 2: 선수 F.P.(Fr.120) 지정'}
                </span>
              </h3>
              <p className="text-xs text-brand-on-surface-variant">
                마우스 휠로 확대하고, 도면의 프레임 교차점을 클릭하여 선박 절대좌표계를 정밀 정렬합니다.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-outline/20 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body: Split Layout (Viewer Stage + Configuration Panel) */}
        <div className="flex-1 flex min-h-0 bg-brand-surface">
          {/* Left: Interactive Calibration Stage */}
          <div
            ref={containerRef}
            className="flex-1 relative bg-[#070b14] overflow-hidden flex items-center justify-center select-none"
            onWheel={handleWheel}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onContextMenu={(e) => e.preventDefault()}
          >
            {/* Loading Indicator (Non-blocking pill so image renders immediately) */}
            {isLoadingImage && (
              <div className="absolute top-4 left-1/2 -translate-x-1/2 flex items-center gap-2.5 bg-slate-900/90 border border-brand-primary/50 text-white text-xs px-4 py-2 rounded-full shadow-2xl z-30 pointer-events-none backdrop-blur-md animate-fade-slide-up">
                <RefreshCw className="w-4 h-4 text-brand-primary animate-spin" />
                <span className="font-semibold text-white">도면 이미지 로딩 중... (고해상도 렌더링 준비)</span>
              </div>
            )}

            {/* Error Message */}
            {imageError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#070b14]/90 z-30 p-6 text-center">
                <AlertTriangle className="w-10 h-10 text-amber-500 mb-3" />
                <h4 className="text-white font-bold text-sm mb-1">도면 이미지 표시 실패</h4>
                <p className="text-slate-400 text-xs max-w-md mb-4">{imageError}</p>
                <div className="flex items-center gap-2.5 flex-wrap justify-center">
                  <button
                    onClick={handleRetryImage}
                    className="flex items-center gap-1.5 px-4 py-2 bg-brand-primary text-white text-xs font-bold rounded-lg hover:brightness-110 shadow-sm cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    다시 시도
                  </button>
                  <label className="flex items-center gap-1.5 px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold rounded-lg cursor-pointer shadow-sm transition-colors">
                    <Upload className="w-3.5 h-3.5" />
                    <span>도면 파일 다시 선택</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileReUpload}
                      className="hidden"
                    />
                  </label>
                  <button
                    onClick={onClose}
                    className="px-4 py-2 bg-slate-800 text-slate-300 hover:text-white text-xs font-bold rounded-lg transition-colors cursor-pointer"
                  >
                    닫기
                  </button>
                </div>
              </div>
            )}

            {/* Transformed Stage Container */}
            <div
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${scale})`,
                transformOrigin: '0 0',
                width: currentW,
                height: currentH,
                willChange: 'transform',
                backfaceVisibility: 'hidden',
              }}
              className="absolute top-0 left-0 transition-none cursor-crosshair shadow-2xl"
              onClick={handleStageClick}
            >
              {/* Base Drawing Image - Always visible, 20MB+ 대용량 원본 우선 고해상도 렌더링 */}
              <img
                ref={imgRef}
                src={displayImageUrl || previewImageUrl || sheet.imageUrl}
                alt={sheet.title}
                onLoad={handleImageLoad}
                onError={handleImageError}
                decoding="async"
                className="pointer-events-none select-none block max-w-none w-full h-full"
                style={{
                  width: currentW,
                  height: currentH,
                  imageRendering: 'auto',
                }}
                draggable={false}
              />

              {/* SVG Overlay for Crosshairs, Calibration Points, and Baseline */}
              <svg
                width={currentW}
                height={currentH}
                className="absolute inset-0 pointer-events-none"
                style={{ width: currentW, height: currentH }}
              >
                {/* Real-time Dynamic Rubber-band Guide Line when picking Pt 2 */}
                {step === 2 && pt1.imgX > 0 && cursorPos && (
                  <g>
                    <line
                      x1={pt1.imgX}
                      y1={pt1.imgY}
                      x2={cursorPos.imgX}
                      y2={cursorPos.imgY}
                      stroke="#f59e0b"
                      strokeWidth={2 / scale}
                      strokeDasharray={`${6 / scale},${4 / scale}`}
                    />
                    <g
                      transform={`translate(${(pt1.imgX + cursorPos.imgX) / 2}, ${(pt1.imgY + cursorPos.imgY) / 2 - 14 / scale}) scale(${1 / scale})`}
                    >
                      <rect x="-65" y="-12" width="130" height="22" rx="4" fill="#0f172a" stroke="#f59e0b" strokeWidth="1.5" />
                      <text x="0" y="3" textAnchor="middle" fill="#fcd34d" fontSize="10" fontWeight="bold">
                        {Math.round(Math.hypot(cursorPos.imgX - pt1.imgX, cursorPos.imgY - pt1.imgY))} px (클릭하여 완료)
                      </text>
                    </g>
                  </g>
                )}
                {/* Pt 1 (A.P., Fr.0) Marker */}
                {pt1.imgX > 0 && (
                  <g>
                    {/* Glowing outer circle */}
                    <circle
                      cx={pt1.imgX}
                      cy={pt1.imgY}
                      r={18 / scale}
                      fill="rgba(245, 158, 11, 0.2)"
                      stroke="#f59e0b"
                      strokeWidth={2 / scale}
                    />
                    {/* Crosshair lines */}
                    <line
                      x1={pt1.imgX - 35 / scale}
                      y1={pt1.imgY}
                      x2={pt1.imgX + 35 / scale}
                      y2={pt1.imgY}
                      stroke="#f59e0b"
                      strokeWidth={1.5 / scale}
                    />
                    <line
                      x1={pt1.imgX}
                      y1={pt1.imgY - 35 / scale}
                      x2={pt1.imgX}
                      y2={pt1.imgY + 35 / scale}
                      stroke="#f59e0b"
                      strokeWidth={1.5 / scale}
                    />
                    <circle cx={pt1.imgX} cy={pt1.imgY} r={3.5 / scale} fill="#f59e0b" />
                    {/* Label Badge */}
                    <g transform={`translate(${pt1.imgX + 10 / scale}, ${pt1.imgY - 14 / scale}) scale(${1 / scale})`}>
                      <rect x="0" y="-18" width="140" height="24" rx="4" fill="#0f172a" stroke="#f59e0b" strokeWidth="1.5" />
                      <text x="8" y="-2" fill="#fbbf24" fontSize="11" fontWeight="bold">
                        [Pt 1] {pt1.label || 'A.P.'} ({pt1.imgX}, {pt1.imgY})
                      </text>
                    </g>
                  </g>
                )}

                {/* Pt 2 (F.P., Fr.120) Marker */}
                {pt2.imgX > 0 && (
                  <g>
                    {/* Glowing outer circle */}
                    <circle
                      cx={pt2.imgX}
                      cy={pt2.imgY}
                      r={18 / scale}
                      fill="rgba(14, 165, 233, 0.2)"
                      stroke="#0ea5e9"
                      strokeWidth={2 / scale}
                    />
                    {/* Crosshair lines */}
                    <line
                      x1={pt2.imgX - 35 / scale}
                      y1={pt2.imgY}
                      x2={pt2.imgX + 35 / scale}
                      y2={pt2.imgY}
                      stroke="#0ea5e9"
                      strokeWidth={1.5 / scale}
                    />
                    <line
                      x1={pt2.imgX}
                      y1={pt2.imgY - 35 / scale}
                      x2={pt2.imgX}
                      y2={pt2.imgY + 35 / scale}
                      stroke="#0ea5e9"
                      strokeWidth={1.5 / scale}
                    />
                    <circle cx={pt2.imgX} cy={pt2.imgY} r={3.5 / scale} fill="#0ea5e9" />
                    {/* Label Badge */}
                    <g transform={`translate(${pt2.imgX + 10 / scale}, ${pt2.imgY - 14 / scale}) scale(${1 / scale})`}>
                      <rect x="0" y="-18" width="140" height="24" rx="4" fill="#0f172a" stroke="#0ea5e9" strokeWidth="1.5" />
                      <text x="8" y="-2" fill="#38bdf8" fontSize="11" fontWeight="bold">
                        [Pt 2] {pt2.label || 'F.P.'} ({pt2.imgX}, {pt2.imgY})
                      </text>
                    </g>
                  </g>
                )}

                {/* Pt 3 (높이 기준: A.P. & Upper Deck) Marker */}
                {(calibMode === '3-point' || calibMode === '4-point') && pt3.imgX > 0 && (
                  <g>
                    <circle
                      cx={pt3.imgX}
                      cy={pt3.imgY}
                      r={18 / scale}
                      fill="rgba(168, 85, 247, 0.2)"
                      stroke="#a855f7"
                      strokeWidth={2 / scale}
                    />
                    <line
                      x1={pt3.imgX - 35 / scale}
                      y1={pt3.imgY}
                      x2={pt3.imgX + 35 / scale}
                      y2={pt3.imgY}
                      stroke="#a855f7"
                      strokeWidth={1.5 / scale}
                    />
                    <line
                      x1={pt3.imgX}
                      y1={pt3.imgY - 35 / scale}
                      x2={pt3.imgX}
                      y2={pt3.imgY + 35 / scale}
                      stroke="#a855f7"
                      strokeWidth={1.5 / scale}
                    />
                    <circle cx={pt3.imgX} cy={pt3.imgY} r={3.5 / scale} fill="#a855f7" />
                    <g transform={`translate(${pt3.imgX + 10 / scale}, ${pt3.imgY - 14 / scale}) scale(${1 / scale})`}>
                      <rect x="0" y="-18" width="150" height="24" rx="4" fill="#0f172a" stroke="#a855f7" strokeWidth="1.5" />
                      <text x="8" y="-2" fill="#c084fc" fontSize="11" fontWeight="bold">
                        [Pt 3] {pt3.label || '높이'} ({pt3.imgX}, {pt3.imgY})
                      </text>
                    </g>
                  </g>
                )}

                {/* Pt 4 (보조 높이: F.P. & Upper Deck) Marker */}
                {calibMode === '4-point' && pt4.imgX > 0 && (
                  <g>
                    <circle
                      cx={pt4.imgX}
                      cy={pt4.imgY}
                      r={18 / scale}
                      fill="rgba(244, 63, 94, 0.2)"
                      stroke="#f43f5e"
                      strokeWidth={2 / scale}
                    />
                    <line
                      x1={pt4.imgX - 35 / scale}
                      y1={pt4.imgY}
                      x2={pt4.imgX + 35 / scale}
                      y2={pt4.imgY}
                      stroke="#f43f5e"
                      strokeWidth={1.5 / scale}
                    />
                    <line
                      x1={pt4.imgX}
                      y1={pt4.imgY - 35 / scale}
                      x2={pt4.imgX}
                      y2={pt4.imgY + 35 / scale}
                      stroke="#f43f5e"
                      strokeWidth={1.5 / scale}
                    />
                    <circle cx={pt4.imgX} cy={pt4.imgY} r={3.5 / scale} fill="#f43f5e" />
                    <g transform={`translate(${pt4.imgX + 10 / scale}, ${pt4.imgY - 14 / scale}) scale(${1 / scale})`}>
                      <rect x="0" y="-18" width="150" height="24" rx="4" fill="#0f172a" stroke="#f43f5e" strokeWidth="1.5" />
                      <text x="8" y="-2" fill="#fb7185" fontSize="11" fontWeight="bold">
                        [Pt 4] {pt4.label || '우상단'} ({pt4.imgX}, {pt4.imgY})
                      </text>
                    </g>
                  </g>
                )}

                {/* Connecting Baseline between Pt 1 and Pt 2 (가로 기준선) */}
                {pt1.imgX > 0 && pt2.imgX > 0 && (
                  <g>
                    <line
                      x1={pt1.imgX}
                      y1={pt1.imgY}
                      x2={pt2.imgX}
                      y2={pt2.imgY}
                      stroke="#38bdf8"
                      strokeWidth={2 / scale}
                      strokeDasharray={`${8 / scale},${5 / scale}`}
                    />
                    {/* Middle Dimension Marker */}
                    <g
                      transform={`translate(${(pt1.imgX + pt2.imgX) / 2}, ${(pt1.imgY + pt2.imgY) / 2 - 12 / scale}) scale(${1 / scale})`}
                    >
                      <rect x="-65" y="-14" width="130" height="20" rx="4" fill="#0f172a" stroke="#38bdf8" strokeWidth="1" />
                      <text x="0" y="0" textAnchor="middle" fill="#38bdf8" fontSize="10" fontWeight="bold">
                        가로 L_bp: {(deltaX / 1000).toFixed(1)} m ({Math.round(deltaXPx)} px)
                      </text>
                    </g>
                  </g>
                )}

                {/* Connecting Height Line between Pt 1 and Pt 3 (세로 높이 기준선) */}
                {(calibMode === '3-point' || calibMode === '4-point') && pt1.imgX > 0 && pt3.imgX > 0 && (
                  <g>
                    <line
                      x1={pt1.imgX}
                      y1={pt1.imgY}
                      x2={pt3.imgX}
                      y2={pt3.imgY}
                      stroke="#a855f7"
                      strokeWidth={2 / scale}
                      strokeDasharray={`${8 / scale},${5 / scale}`}
                    />
                    <g
                      transform={`translate(${(pt1.imgX + pt3.imgX) / 2 - 20 / scale}, ${(pt1.imgY + pt3.imgY) / 2}) scale(${1 / scale})`}
                    >
                      <rect x="-60" y="-10" width="120" height="20" rx="4" fill="#0f172a" stroke="#a855f7" strokeWidth="1" />
                      <text x="0" y="4" textAnchor="middle" fill="#c084fc" fontSize="10" fontWeight="bold">
                        높이: {(deltaY / 1000).toFixed(1)} m ({Math.round(deltaYPx)} px)
                      </text>
                    </g>
                  </g>
                )}

                {/* Active Cursor Crosshair Guidance */}
                {cursorPos && (
                  <g>
                    <line
                      x1={cursorPos.imgX - 25 / scale}
                      y1={cursorPos.imgY}
                      x2={cursorPos.imgX + 25 / scale}
                      y2={cursorPos.imgY}
                      stroke={step === 1 ? '#f59e0b' : '#0ea5e9'}
                      strokeWidth={1 / scale}
                    />
                    <line
                      x1={cursorPos.imgX}
                      y1={cursorPos.imgY - 25 / scale}
                      x2={cursorPos.imgX}
                      y2={cursorPos.imgY + 25 / scale}
                      stroke={step === 1 ? '#f59e0b' : '#0ea5e9'}
                      strokeWidth={1 / scale}
                    />
                  </g>
                )}
              </svg>
            </div>

            {/* Top Toolbar overlay inside viewport */}
            <div className="absolute top-3 left-3 flex items-center gap-1.5 bg-brand-surface/90 backdrop-blur-md px-2.5 py-1.5 rounded-xl border border-brand-outline shadow-lg z-10 text-xs">
              <button
                onClick={() => setScale((s) => Math.min(s * 1.3, 10.0))}
                className="p-1.5 rounded hover:bg-brand-surface-high text-brand-on-surface cursor-pointer"
                title="확대 (Zoom In)"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                onClick={() => setScale((s) => Math.max(s * 0.77, 0.05))}
                className="p-1.5 rounded hover:bg-brand-surface-high text-brand-on-surface cursor-pointer"
                title="축소 (Zoom Out)"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                onClick={() => setScale(1.0)}
                className="px-2 py-1 rounded hover:bg-brand-surface-high text-brand-on-surface font-mono font-semibold cursor-pointer"
                title="100% 원본 크기"
              >
                1:1
              </button>
              <button
                onClick={handleFit}
                className="p-1.5 rounded hover:bg-brand-surface-high text-brand-on-surface cursor-pointer"
                title="화면 맞춤 (Fit to screen)"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
              <div className="w-[1px] h-4 bg-brand-outline mx-1" />
              <span className="text-[11px] font-mono text-brand-primary font-semibold">
                {Math.round(scale * 100)}%
              </span>
              {previewImageUrl && (
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold border transition-colors ${
                  scale >= 1.0 
                    ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40' 
                    : 'bg-sky-500/20 text-sky-400 border-sky-500/40'
                }`}>
                  {scale >= 1.0 ? '★ 무손실 원본 렌더링 (100% 화질)' : '고속 뷰포트 레이어'}
                </span>
              )}
              <div className="w-[1px] h-4 bg-brand-outline mx-1" />
              <span className="text-[11px] text-brand-on-surface-variant flex items-center gap-1">
                <Move className="w-3 h-3" /> 우클릭 또는 휠 드래그로 화면 이동
              </span>
            </div>

            {/* Realtime Magnifier HUD (3.5x Zoom Loupe) */}
            {cursorPos && showMagnifier && (
              <div className="absolute bottom-4 left-4 bg-slate-900/95 border-2 border-brand-primary p-2.5 rounded-2xl shadow-2xl flex flex-col gap-1.5 pointer-events-none z-20">
                <div className="flex items-center justify-between text-[11px] text-brand-on-surface-variant">
                  <span className="font-semibold text-brand-primary flex items-center gap-1">
                    <Search className="w-3 h-3" /> 정밀 타겟 돋보기 (3.5x)
                  </span>
                  <span className="font-mono text-white text-[10px]">
                    X: {cursorPos.imgX}px | Y: {cursorPos.imgY}px
                  </span>
                </div>
                <div className="relative w-36 h-36 rounded-xl overflow-hidden border border-brand-outline/80 bg-black flex items-center justify-center">
                  <div
                    className="absolute w-full h-full"
                    style={{
                      backgroundImage: `url(${displayImageUrl})`,
                      backgroundPosition: `-${cursorPos.imgX * 3.5 - 72}px -${cursorPos.imgY * 3.5 - 72}px`,
                      backgroundSize: `${currentW * 3.5}px ${currentH * 3.5}px`,
                      backgroundRepeat: 'no-repeat',
                    }}
                  />
                  {/* 중앙 정밀 십자선 (Red Target) */}
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div className="w-full h-[1px] bg-red-500 shadow-xs" />
                    <div className="h-full w-[1px] bg-red-500 shadow-xs absolute" />
                    <div className="w-4 h-4 rounded-full border border-red-500/80 absolute" />
                  </div>
                </div>
                <span className="text-[10px] text-center text-slate-400">
                  클릭 시 십자선 중심 픽셀이 기준점으로 지정됩니다
                </span>
              </div>
            )}
          </div>

          {/* Right: Steps & Coordinate Configuration Panel */}
          <div className="w-96 border-l border-brand-outline bg-brand-surface-high p-5 flex flex-col justify-between shrink-0 overflow-y-auto">
            <div className="flex flex-col gap-4">
              {/* 1. Mode Selector */}
              <div className="flex flex-col gap-1.5 bg-brand-surface p-2.5 rounded-xl border border-brand-outline">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-brand-on-surface">캘리브레이션 방식</span>
                  <span className="text-[10px] text-brand-primary font-semibold">
                    {calibMode === '3-point' ? '가로+높이 직교 보정 (권장)' : calibMode === '2-point' ? '가로 기준 균일 배율' : '4점 바운딩 보정'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1 mt-1 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setCalibMode('2-point');
                      if (step > 2) setStep(1);
                    }}
                    className={`py-1.5 rounded-lg font-bold transition-all cursor-pointer text-center ${
                      calibMode === '2-point'
                        ? 'bg-brand-primary text-white shadow-xs'
                        : 'text-brand-on-surface-variant hover:text-brand-on-surface bg-brand-surface-high'
                    }`}
                  >
                    2-Point
                  </button>
                  <button
                    type="button"
                    onClick={() => setCalibMode('3-point')}
                    className={`py-1.5 rounded-lg font-bold transition-all cursor-pointer text-center ${
                      calibMode === '3-point'
                        ? 'bg-brand-primary text-white shadow-xs'
                        : 'text-brand-on-surface-variant hover:text-brand-on-surface bg-brand-surface-high'
                    }`}
                    title="너비와 높이를 독립적으로 보정 (비등방 왜곡 제거)"
                  >
                    3-Point ⭐
                  </button>
                  <button
                    type="button"
                    onClick={() => setCalibMode('4-point')}
                    className={`py-1.5 rounded-lg font-bold transition-all cursor-pointer text-center ${
                      calibMode === '4-point'
                        ? 'bg-brand-primary text-white shadow-xs'
                        : 'text-brand-on-surface-variant hover:text-brand-on-surface bg-brand-surface-high'
                    }`}
                  >
                    4-Point
                  </button>
                </div>
              </div>

              {/* 2-Point 라인 실측 치수 즉시 입력 가이드 & 버튼 */}
              {calibMode === '2-point' && (
                <div className="bg-amber-500/10 border border-amber-500/40 p-3 rounded-xl flex flex-col gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                    <Ruler className="w-4 h-4" />
                    <span>라인 2점 클릭 캘리브레이션</span>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-tight">
                    도면에서 라인의 시작점(Pt 1)과 끝점(Pt 2)을 클릭하면 실제 치수(mm) 입력창이 자동으로 열립니다.
                  </p>
                  {pt1.imgX > 0 && pt2.imgX > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowQuickInputDialog(true)}
                      className="mt-1 flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer shadow-sm transition-all"
                    >
                      <Ruler className="w-3.5 h-3.5" />
                      <span>현재 라인 실측 치수(mm) 입력하기</span>
                    </button>
                  )}
                </div>
              )}

              {/* 2. Step Navigation Tabs */}
              <div className="flex items-center gap-1 bg-brand-surface p-1 rounded-xl border border-brand-outline">
                <button
                  onClick={() => setStep(1)}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 ${
                    step === 1
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-brand-on-surface-variant hover:text-brand-on-surface'
                  }`}
                >
                  <Crosshair className="w-3 h-3" />
                  <span>Pt 1 (원점)</span>
                </button>
                <button
                  onClick={() => setStep(2)}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 ${
                    step === 2
                      ? 'bg-sky-500 text-slate-950 shadow-sm'
                      : 'text-brand-on-surface-variant hover:text-brand-on-surface'
                  }`}
                >
                  <Crosshair className="w-3 h-3" />
                  <span>Pt 2 (길이)</span>
                </button>
                {(calibMode === '3-point' || calibMode === '4-point') && (
                  <button
                    onClick={() => setStep(3)}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 ${
                      step === 3
                        ? 'bg-purple-500 text-white shadow-sm'
                        : 'text-brand-on-surface-variant hover:text-brand-on-surface'
                    }`}
                  >
                    <Crosshair className="w-3 h-3" />
                    <span>Pt 3 (높이)</span>
                  </button>
                )}
                {calibMode === '4-point' && (
                  <button
                    onClick={() => setStep(4)}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 ${
                      step === 4
                        ? 'bg-rose-500 text-white shadow-sm'
                        : 'text-brand-on-surface-variant hover:text-brand-on-surface'
                    }`}
                  >
                    <Crosshair className="w-3 h-3" />
                    <span>Pt 4</span>
                  </button>
                )}
              </div>

              {/* Step 1 Settings Box */}
              <div
                className={`p-3.5 rounded-xl border transition-all ${
                  step === 1
                    ? 'border-amber-500/60 bg-amber-500/5 shadow-xs'
                    : 'border-brand-outline/60 bg-brand-surface opacity-80'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                    <h4 className="font-bold text-xs text-brand-on-surface">Pt 1: 원점 기준점 (A.P. & BL)</h4>
                  </div>
                  {pt1.imgX > 0 && (
                    <span className="text-[10px] font-mono text-amber-400 font-semibold">
                      ({pt1.imgX}, {pt1.imgY}) px
                    </span>
                  )}
                </div>

                <div className="flex flex-col gap-2 text-xs">
                  <div>
                    <label className="text-[10px] text-brand-on-surface-variant font-medium">위치 레이블</label>
                    <input
                      type="text"
                      value={pt1.label}
                      onChange={(e) => setPt1({ ...pt1, label: e.target.value })}
                      className="mt-0.5 w-full bg-brand-surface-high border border-brand-outline rounded-lg px-2.5 py-1 text-xs text-brand-on-surface"
                      placeholder="A.P. & Baseline (Fr.0)"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] text-brand-on-surface-variant font-medium">선박 월드 X (mm)</label>
                      <input
                        type="number"
                        value={pt1.worldX}
                        onChange={(e) => setPt1({ ...pt1, worldX: Number(e.target.value) })}
                        className="mt-0.5 w-full bg-brand-surface-high border border-brand-outline rounded-lg px-2.5 py-1 text-xs text-brand-on-surface font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-brand-on-surface-variant font-medium">선박 월드 Y (BL mm)</label>
                      <input
                        type="number"
                        value={pt1.worldY}
                        onChange={(e) => setPt1({ ...pt1, worldY: Number(e.target.value) })}
                        className="mt-0.5 w-full bg-brand-surface-high border border-brand-outline rounded-lg px-2.5 py-1 text-xs text-brand-on-surface font-mono"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Step 2 Settings Box */}
              <div
                className={`p-3.5 rounded-xl border transition-all ${
                  step === 2
                    ? 'border-sky-500/60 bg-sky-500/5 shadow-xs'
                    : 'border-brand-outline/60 bg-brand-surface opacity-80'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-sky-500" />
                    <h4 className="font-bold text-xs text-brand-on-surface">Pt 2: 가로 길이 기준점 (F.P. & BL)</h4>
                  </div>
                  {pt2.imgX > 0 && (
                    <span className="text-[10px] font-mono text-sky-400 font-semibold">
                      ({pt2.imgX}, {pt2.imgY}) px
                    </span>
                  )}
                </div>

                <div className="flex flex-col gap-2 text-xs">
                  <div>
                    <label className="text-[10px] text-brand-on-surface-variant font-medium">위치 레이블</label>
                    <input
                      type="text"
                      value={pt2.label}
                      onChange={(e) => setPt2({ ...pt2, label: e.target.value })}
                      className="mt-0.5 w-full bg-brand-surface-high border border-brand-outline rounded-lg px-2.5 py-1 text-xs text-brand-on-surface"
                      placeholder="F.P. & Baseline (Fr.120)"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] text-brand-on-surface-variant font-medium">선박 월드 X (L_bp mm)</label>
                      <input
                        type="number"
                        value={pt2.worldX}
                        onChange={(e) => setPt2({ ...pt2, worldX: Number(e.target.value) })}
                        className="mt-0.5 w-full bg-brand-surface-high border border-brand-outline rounded-lg px-2.5 py-1 text-xs text-brand-on-surface font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-brand-on-surface-variant font-medium">선박 월드 Y (BL mm)</label>
                      <input
                        type="number"
                        value={pt2.worldY}
                        onChange={(e) => setPt2({ ...pt2, worldY: Number(e.target.value) })}
                        className="mt-0.5 w-full bg-brand-surface-high border border-brand-outline rounded-lg px-2.5 py-1 text-xs text-brand-on-surface font-mono"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Step 3 Settings Box (3-Point or 4-Point) */}
              {(calibMode === '3-point' || calibMode === '4-point') && (
                <div
                  className={`p-3.5 rounded-xl border transition-all ${
                    step === 3
                      ? 'border-purple-500/60 bg-purple-500/5 shadow-xs'
                      : 'border-brand-outline/60 bg-brand-surface opacity-80'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-purple-500" />
                      <h4 className="font-bold text-xs text-brand-on-surface">Pt 3: 높이 기준점 (Upper Deck)</h4>
                    </div>
                    {pt3.imgX > 0 && (
                      <span className="text-[10px] font-mono text-purple-400 font-semibold">
                        ({pt3.imgX}, {pt3.imgY}) px
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col gap-2 text-xs">
                    <div>
                      <label className="text-[10px] text-brand-on-surface-variant font-medium">위치 레이블</label>
                      <input
                        type="text"
                        value={pt3.label}
                        onChange={(e) => setPt3({ ...pt3, label: e.target.value })}
                        className="mt-0.5 w-full bg-brand-surface-high border border-brand-outline rounded-lg px-2.5 py-1 text-xs text-brand-on-surface"
                        placeholder="A.P. & Upper Deck (높이)"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] text-brand-on-surface-variant font-medium">선박 월드 X (mm)</label>
                        <input
                          type="number"
                          value={pt3.worldX}
                          onChange={(e) => setPt3({ ...pt3, worldX: Number(e.target.value) })}
                          className="mt-0.5 w-full bg-brand-surface-high border border-brand-outline rounded-lg px-2.5 py-1 text-xs text-brand-on-surface font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-brand-on-surface-variant font-medium">선박 월드 Y (높이 mm)</label>
                        <input
                          type="number"
                          value={pt3.worldY}
                          onChange={(e) => setPt3({ ...pt3, worldY: Number(e.target.value) })}
                          className="mt-0.5 w-full bg-brand-surface-high border border-brand-outline rounded-lg px-2.5 py-1 text-xs text-brand-on-surface font-mono"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Step 4 Settings Box (4-Point only) */}
              {calibMode === '4-point' && (
                <div
                  className={`p-3.5 rounded-xl border transition-all ${
                    step === 4
                      ? 'border-rose-500/60 bg-rose-500/5 shadow-xs'
                      : 'border-brand-outline/60 bg-brand-surface opacity-80'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                      <h4 className="font-bold text-xs text-brand-on-surface">Pt 4: 우상단 보조점 (F.P. & Deck)</h4>
                    </div>
                    {pt4.imgX > 0 && (
                      <span className="text-[10px] font-mono text-rose-400 font-semibold">
                        ({pt4.imgX}, {pt4.imgY}) px
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col gap-2 text-xs">
                    <div>
                      <label className="text-[10px] text-brand-on-surface-variant font-medium">위치 레이블</label>
                      <input
                        type="text"
                        value={pt4.label}
                        onChange={(e) => setPt4({ ...pt4, label: e.target.value })}
                        className="mt-0.5 w-full bg-brand-surface-high border border-brand-outline rounded-lg px-2.5 py-1 text-xs text-brand-on-surface"
                        placeholder="F.P. & Upper Deck"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] text-brand-on-surface-variant font-medium">선박 월드 X (mm)</label>
                        <input
                          type="number"
                          value={pt4.worldX}
                          onChange={(e) => setPt4({ ...pt4, worldX: Number(e.target.value) })}
                          className="mt-0.5 w-full bg-brand-surface-high border border-brand-outline rounded-lg px-2.5 py-1 text-xs text-brand-on-surface font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-brand-on-surface-variant font-medium">선박 월드 Y (mm)</label>
                        <input
                          type="number"
                          value={pt4.worldY}
                          onChange={(e) => setPt4({ ...pt4, worldY: Number(e.target.value) })}
                          className="mt-0.5 w-full bg-brand-surface-high border border-brand-outline rounded-lg px-2.5 py-1 text-xs text-brand-on-surface font-mono"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Calibration Math Verification Info */}
              <div className="p-3.5 rounded-xl bg-brand-surface border border-brand-outline text-xs text-brand-on-surface-variant flex flex-col gap-2">
                <div className="flex items-center gap-1.5 font-bold text-brand-on-surface">
                  <HelpCircle className="w-3.5 h-3.5 text-brand-primary" />
                  <span>
                    {calibMode === '3-point'
                      ? '3점(L자형) 가로/높이 독립 캘리브레이션'
                      : calibMode === '4-point'
                      ? '4점 직교 박스 캘리브레이션'
                      : '2점 기본 캘리브레이션'}
                  </span>
                </div>
                <p className="leading-relaxed text-[11px]">
                  {calibMode === '3-point' || calibMode === '4-point'
                    ? '가로(길이)와 세로(높이) 방향의 스케일을 각각 독립 산출하여 종횡비 스캔 왜곡을 완벽 보정합니다.'
                    : '가로 기준점 2개를 통해 도면 전체를 균일 비율로 캘리브레이션합니다.'}
                </p>
                <div className="mt-1 pt-1.5 border-t border-brand-outline text-[11px] flex flex-col gap-1 font-mono">
                  <div className="flex justify-between">
                    <span className="text-brand-on-surface-variant">가로 배율 (Length):</span>
                    <span className="text-brand-primary font-bold">{mmPerPixelX} mm/px</span>
                  </div>
                  {(calibMode === '3-point' || calibMode === '4-point') && (
                    <>
                      <div className="flex justify-between">
                        <span className="text-brand-on-surface-variant">세로 배율 (Height):</span>
                        <span className="text-purple-400 font-bold">{mmPerPixelY} mm/px</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-brand-on-surface-variant">종횡비 왜곡율:</span>
                        <span className={`font-bold ${aspectRatio === '1.000' ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {aspectRatio} {aspectRatio === '1.000' ? '(정방형)' : '(비등방 보정됨)'}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Bottom Buttons */}
            <div className="pt-4 border-t border-brand-outline flex items-center justify-end gap-2.5">
              <button
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-brand-outline text-brand-on-surface text-xs font-semibold hover:bg-brand-surface transition-colors cursor-pointer"
              >
                취소
              </button>
              <button
                onClick={handleApply}
                disabled={pt1.imgX === 0 || pt2.imgX === 0}
                className={`flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer ${
                  pt1.imgX > 0 && pt2.imgX > 0
                    ? 'bg-brand-primary text-white hover:brightness-110'
                    : 'bg-brand-outline text-brand-on-surface-variant opacity-50 cursor-not-allowed'
                }`}
              >
                <Check className="w-4 h-4" />
                <span>캘리브레이션 적용 및 저장</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 2-Point 빠른 치수 입력 모달 팝업 다이얼로그 */}
      {showQuickInputDialog && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 animate-fade-in select-auto">
          <div className="bg-slate-900 border-2 border-brand-primary rounded-2xl shadow-2xl p-6 w-full max-w-md flex flex-col gap-4">
            <div className="flex items-center justify-between pb-2 border-b border-brand-outline">
              <div className="flex items-center gap-2">
                <Ruler className="w-5 h-5 text-brand-primary" />
                <h3 className="font-bold text-base text-white">기준선(라인) 실제 치수 입력</h3>
              </div>
              <button
                onClick={() => setShowQuickInputDialog(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-slate-300 leading-relaxed flex flex-col gap-1.5">
              <p>
                도면에서 지정한 기준선(두 점)의 픽셀 거리는{' '}
                <strong className="text-amber-400 font-mono text-sm">
                  {Math.round(Math.hypot(pt2.imgX - pt1.imgX, pt2.imgY - pt1.imgY))} px
                </strong>
                입니다.
              </p>
              <p className="text-slate-400">
                이 구간의 실제 선박 치수(L_bp, 프레임 길이 등)를 밀리미터(mm) 단위로 입력하세요:
              </p>
            </div>

            <div className="flex items-center gap-2 bg-slate-950 p-2 rounded-xl border border-brand-primary/50 focus-within:border-brand-primary">
              <input
                type="number"
                value={quickRealMmInput}
                onChange={(e) => setQuickRealMmInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleQuickApply();
                }}
                className="flex-1 bg-transparent px-2 py-1 text-white font-mono text-base font-bold outline-hidden"
                placeholder="예: 285000"
                autoFocus
              />
              <span className="text-xs font-bold text-amber-300 px-2 py-1 bg-amber-500/10 rounded-lg">mm</span>
            </div>

            <div className="text-[11px] text-slate-400 flex items-center justify-between font-mono bg-slate-950/60 p-2.5 rounded-lg">
              <span>예상 도면 축척(Scale):</span>
              <span className="text-emerald-400 font-bold">
                {parseFloat(quickRealMmInput) > 0
                  ? `${(Math.hypot(pt2.imgX - pt1.imgX, pt2.imgY - pt1.imgY) / parseFloat(quickRealMmInput)).toFixed(6)} px/mm`
                  : '-'}
              </span>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-brand-outline">
              <button
                type="button"
                onClick={() => {
                  setShowQuickInputDialog(false);
                  setStep(1);
                }}
                className="px-3.5 py-2 rounded-xl border border-brand-outline text-slate-300 text-xs hover:bg-slate-800 transition-colors cursor-pointer"
              >
                기준점 다시 찍기
              </button>
              <button
                type="button"
                onClick={handleQuickApply}
                className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-brand-primary hover:bg-brand-primary/90 text-white font-bold text-xs shadow-lg transition-all cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>배율 적용 및 완료</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
