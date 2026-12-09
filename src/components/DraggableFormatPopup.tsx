import React, { useState, useRef, useEffect } from 'react';
import { X, Sparkles } from 'lucide-react';
import { createPortal } from 'react-dom';
import { applyQuickFormat } from '../lib/richText';

export default function DraggableFormatPopup({
  formatTarget,
  setFormatTarget,
  formatSelection,
  setFormatSelection,
  formatRuns,
  setFormatRuns,
  renderRich,
  toggleMark,
  setFormatValue,
  originalSetRequirements
}: any) {
  const popupWidth = Math.min(900, typeof window !== "undefined" ? window.innerWidth - 40 : 900);
  const popupHeight = Math.min(500, typeof window !== "undefined" ? window.innerHeight - 40 : 500);

  const [pos, setPos] = useState(() => {
    const maxX = typeof window !== "undefined" ? Math.max(20, window.innerWidth - popupWidth - 20) : 100;
    const maxY = typeof window !== "undefined" ? Math.max(20, window.innerHeight - popupHeight - 20) : 100;
    return {
      x: Math.max(20, Math.min(formatTarget?.x || 100, maxX)),
      y: Math.max(20, Math.min(formatTarget?.y || 100, maxY)),
    };
  });
  const [isDragging, setIsDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0 });
  const posStart = useRef({ x: 0, y: 0 });
  const lastKeyRef = useRef<{ key: string; time: number } | null>(null);

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    setIsDragging(true);
    dragStart.current = { x: e.clientX, y: e.clientY };
    posStart.current = { x: pos.x, y: pos.y };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging) return;
    setPos({
      x: posStart.current.x + (e.clientX - dragStart.current.x),
      y: posStart.current.y + (e.clientY - dragStart.current.y),
    });
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    setIsDragging(false);
    (e.target as HTMLElement).releasePointerCapture(e.pointerId);
  };

  const handlePresetApply = (color: string, key: string) => {
    const now = Date.now();
    const isDouble = lastKeyRef.current && lastKeyRef.current.key === key && (now - lastKeyRef.current.time < 400);
    if (isDouble) {
      lastKeyRef.current = null;
      setFormatRuns((prev: any) => applyQuickFormat(prev, formatTarget.text, formatSelection?.start, formatSelection?.end, { color, bold: true, underline: true }));
    } else {
      lastKeyRef.current = { key, time: now };
      setFormatRuns((prev: any) => applyQuickFormat(prev, formatTarget.text, formatSelection?.start, formatSelection?.end, { color, bold: true, underline: false }));
    }
  };

  // Keyboard shortcut inside popup: Alt+1, Alt+2, Alt+3 (double tap for underline)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || e.repeat) return;
      let color = '';
      let key = '';
      if (e.key === '1' || e.code === 'Digit1') { color = '#f43f5e'; key = '1'; }
      else if (e.key === '2' || e.code === 'Digit2') { color = '#3b82f6'; key = '2'; }
      else if (e.key === '3' || e.code === 'Digit3') { color = '#10b981'; key = '3'; }

      if (color) {
        e.preventDefault();
        e.stopPropagation();
        handlePresetApply(color, key);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [formatTarget, formatSelection, setFormatRuns]);

  if (!formatTarget) return null;

  return createPortal(
    <div
      style={{
        top: Math.max(10, Math.min(pos.y, typeof window !== "undefined" ? window.innerHeight - 80 : pos.y)),
        left: Math.max(10, Math.min(pos.x, typeof window !== "undefined" ? window.innerWidth - 100 : pos.x)),
        position: "fixed",
        resize: "both",
        overflow: "hidden",
        width: `${popupWidth}px`,
        height: `${popupHeight}px`,
        maxWidth: "calc(100vw - 20px)",
        maxHeight: "calc(100vh - 20px)",
        minWidth: "480px",
        minHeight: "320px",
      }}
      className="bg-brand-surface-high border-2 border-brand-outline rounded-xl shadow-2xl z-[99999] animate-fade-slide-up flex flex-col text-xs font-semibold text-brand-on-surface"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div 
        className="flex items-center justify-between p-2 border-b border-brand-outline-variant cursor-move select-none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <span className="text-brand-on-surface font-semibold text-[11px] pointer-events-none">텍스트 서식</span>
        <button onPointerDown={e => e.stopPropagation()} onClick={() => setFormatTarget(null)} className="p-1 hover:bg-brand-surface rounded text-brand-on-surface-variant cursor-pointer"><X className="w-3.5 h-3.5" /></button>
      </div>
      <div className="p-2 flex gap-1.5 border-b border-brand-outline-variant items-center flex-shrink-0 flex-wrap">
        {/* Quick Format Presets */}
        <div className="flex items-center gap-1 bg-brand-surface-lowest px-1.5 py-1 rounded border border-brand-outline">
          <span className="text-[10px] text-brand-on-surface-variant font-normal mr-0.5">빠른 서식:</span>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            className="px-2 py-0.5 rounded bg-brand-error/15 hover:bg-brand-error/25 text-brand-error border border-brand-error/30 text-[11px] font-bold cursor-pointer transition-all flex items-center gap-1 active:scale-95"
            title="Red + Bold (Alt+1 / 연속2회: 밑줄)"
            onClick={() => handlePresetApply('#f43f5e', '1')}
          >
            <span className="w-2 h-2 rounded-full bg-[#f43f5e]"></span>
            빨강 <span className="text-[9px] opacity-70 font-normal">Alt+1</span>
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            className="px-2 py-0.5 rounded bg-blue-500/15 hover:bg-blue-500/25 text-blue-400 border border-blue-500/30 text-[11px] font-bold cursor-pointer transition-all flex items-center gap-1 active:scale-95"
            title="Blue + Bold (Alt+2 / 연속2회: 밑줄)"
            onClick={() => handlePresetApply('#3b82f6', '2')}
          >
            <span className="w-2 h-2 rounded-full bg-[#3b82f6]"></span>
            파랑 <span className="text-[9px] opacity-70 font-normal">Alt+2</span>
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            className="px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30 text-[11px] font-bold cursor-pointer transition-all flex items-center gap-1 active:scale-95"
            title="Green + Bold (Alt+3 / 연속2회: 밑줄)"
            onClick={() => handlePresetApply('#10b981', '3')}
          >
            <span className="w-2 h-2 rounded-full bg-[#10b981]"></span>
            초록 <span className="text-[9px] opacity-70 font-normal">Alt+3</span>
          </button>
        </div>

        <div className="w-[1px] h-4 bg-brand-outline-variant mx-0.5 self-center" />

        <button
          onMouseDown={(e) => e.preventDefault()}
          className="w-6 h-6 flex items-center justify-center hover:bg-brand-surface rounded border border-transparent font-bold cursor-pointer"
          title="굵게"
          onClick={() => {
            if (formatSelection && formatSelection.start < formatSelection.end) {
              setFormatRuns(toggleMark(formatRuns, formatTarget.text, formatSelection.start, formatSelection.end, "bold"));
            }
          }}
        >B</button>
        <button
          onMouseDown={(e) => e.preventDefault()}
          className="w-6 h-6 flex items-center justify-center hover:bg-brand-surface rounded border border-transparent underline font-medium cursor-pointer"
          title="밑줄"
          onClick={() => {
            if (formatSelection && formatSelection.start < formatSelection.end) {
              setFormatRuns(toggleMark(formatRuns, formatTarget.text, formatSelection.start, formatSelection.end, "underline"));
            }
          }}
        >U</button>
        <button
          onMouseDown={(e) => e.preventDefault()}
          className="w-6 h-6 flex items-center justify-center hover:bg-brand-surface rounded border border-transparent line-through font-medium cursor-pointer"
          title="취소선"
          onClick={() => {
            if (formatSelection && formatSelection.start < formatSelection.end) {
              setFormatRuns(toggleMark(formatRuns, formatTarget.text, formatSelection.start, formatSelection.end, "strike"));
            }
          }}
        >S</button>
        <div className="w-[1px] h-4 bg-brand-outline-variant mx-1 self-center" />
        
        <div className="flex items-center gap-1 bg-brand-surface-lowest px-1.5 py-1 rounded border border-brand-outline">
          {['#f43f5e', '#f97316', '#eab308', '#10b981', '#3b82f6', '#8b5cf6'].map(presetColor => (
            <button
              key={presetColor}
              onMouseDown={(e) => e.preventDefault()}
              className="w-4 h-4 rounded-full border border-brand-outline shadow-sm cursor-pointer hover:scale-110 transition-transform"
              style={{ backgroundColor: presetColor }}
              title={presetColor}
              onClick={() => {
                if (formatSelection && formatSelection.start < formatSelection.end) {
                  setFormatRuns(setFormatValue(formatRuns, formatTarget.text, formatSelection.start, formatSelection.end, "color", presetColor));
                }
              }}
            />
          ))}
          <div className="w-[1px] h-3 bg-brand-outline-variant mx-0.5 self-center" />
          <input
            type="color"
            onMouseDown={(e) => e.preventDefault()}
            className="w-5 h-5 cursor-pointer rounded p-0 border-0"
            title="글자 색상"
            onChange={(e) => {
              if (formatSelection && formatSelection.start < formatSelection.end) {
                setFormatRuns(setFormatValue(formatRuns, formatTarget.text, formatSelection.start, formatSelection.end, "color", e.target.value));
              }
            }}
          />
        </div>
        <div className="w-[1px] h-4 bg-brand-outline-variant mx-1 self-center" />
        
        <input
          type="number"
          placeholder="크기"
          onMouseDown={(e) => e.preventDefault()}
          className="w-14 h-6 text-[11px] px-1 bg-brand-surface-lowest border border-brand-outline rounded"
          onChange={(e) => {
            if (formatSelection && formatSelection.start < formatSelection.end) {
              const size = e.target.value ? parseInt(e.target.value) : undefined;
              setFormatRuns(setFormatValue(formatRuns, formatTarget.text, formatSelection.start, formatSelection.end, "size", size));
            }
          }}
        />
      </div>
      
      <div className="p-2 flex gap-4 flex-1 min-h-0">
        <div className="flex-1 flex flex-col min-h-0">
          <div className="text-[10px] text-brand-on-surface-variant mb-1 flex-shrink-0">드래그하여 구간 선택:</div>
          <textarea
            value={formatTarget.text}
            readOnly
            className="w-full flex-1 p-2 bg-brand-surface-lowest border border-brand-outline-variant rounded font-medium text-[13px] resize-none focus:outline-none selection:bg-brand-primary selection:text-white"
            onSelect={(e) => {
              const target = e.target as HTMLTextAreaElement;
              setFormatSelection({ start: target.selectionStart, end: target.selectionEnd });
            }}
            onMouseUp={(e) => {
              const target = e.target as HTMLTextAreaElement;
              setFormatSelection({ start: target.selectionStart, end: target.selectionEnd });
            }}
          />
        </div>
        <div className="flex-1 flex flex-col min-h-0">
          <div className="text-[10px] text-brand-on-surface-variant mb-1 flex-shrink-0">미리보기:</div>
          <div className="w-full flex-1 p-2 bg-brand-surface-lowest border border-brand-outline-variant rounded text-[13px] whitespace-pre-wrap break-words overflow-y-auto">
            {renderRich(formatTarget.text, formatRuns) || <span className="opacity-0">-</span>}
          </div>
        </div>
      </div>
      <div className="p-2 border-t border-brand-outline-variant flex justify-end gap-2 bg-brand-surface-high rounded-b-lg flex-shrink-0">
        <button
          className="px-4 py-1.5 bg-brand-surface border border-brand-outline-variant hover:bg-brand-error/10 text-brand-error rounded transition-colors cursor-pointer mr-auto"
          onClick={() => {
            setFormatRuns([]);
            setFormatSelection(null);
          }}
        >
          서식 초기화
        </button>
        <button
          className="px-4 py-1.5 bg-brand-surface border border-brand-outline-variant hover:bg-brand-surface-high rounded text-brand-on-surface transition-colors cursor-pointer"
          onClick={() => setFormatTarget(null)}
        >
          취소
        </button>
        <button
          className="px-4 py-1.5 bg-brand-primary hover:bg-brand-primary/90 text-white rounded transition-colors cursor-pointer"
          onClick={() => {
            originalSetRequirements((prev: any) => prev.map((r: any) => r.id === formatTarget.rowId ? {
              ...r,
              richText: {
                ...(r.richText || {}),
                [formatTarget.colId]: formatRuns
              }
            } : r));
            setFormatTarget(null);
          }}
        >
          적용
        </button>
      </div>
    </div>,
    document.body
  );
}
