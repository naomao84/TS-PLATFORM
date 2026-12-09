/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  FileText,
  Bold,
  Italic,
  Strikethrough,
  Highlighter,
  List,
  ListOrdered,
  CheckSquare,
  Heading1,
  Heading2,
  Heading3,
  Columns,
  Maximize2,
  Minimize2,
  ChevronDown,
  ChevronUp,
  Check,
  ZoomIn,
  ZoomOut,
  Layers,
  Sparkles,
  Copy,
  Scissors,
  Clipboard,
  X,
} from "lucide-react";
import ReactMarkdown from "react-markdown";

interface BulkNotesSectionProps {
  currentSubTabId: string;
  currentSubTabName: string;
  notes: {
    common: string;
    [subTabId: string]: string;
  };
  onUpdateNotes: (updatedNotes: { common: string; [subTabId: string]: string }) => void;
}

export default function BulkNotesSection({
  currentSubTabId,
  currentSubTabName,
  notes,
  onUpdateNotes,
}: BulkNotesSectionProps) {
  // Layout mode: 'dual' (2열 나란히: 현재 시트 + 전체 공통) | 'subtab' (현재 시트 단독) | 'common' (전체 공통 단독)
  const [layoutMode, setLayoutMode] = useState<"dual" | "subtab" | "common">("dual");
  const [isExpanded, setIsExpanded] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [fontSize, setFontSize] = useState<number>(14);
  const [saveIndicator, setSaveIndicator] = useState(false);

  // 우클릭 서식 메뉴 상태
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    target: "subtab" | "common";
  } | null>(null);

  const subtabTextareaRef = useRef<HTMLTextAreaElement>(null);
  const commonTextareaRef = useRef<HTMLTextAreaElement>(null);

  const subtabContent = notes[currentSubTabId] || "";
  const commonContent = notes.common || "";

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (contextMenu) {
        const target = e.target as HTMLElement;
        if (!target.closest(".note-context-menu")) {
          setContextMenu(null);
        }
      }
    };
    window.addEventListener("mousedown", handleOutsideClick);
    return () => window.removeEventListener("mousedown", handleOutsideClick);
  }, [contextMenu]);

  const handleSubtabContentChange = (newVal: string) => {
    onUpdateNotes({ ...notes, [currentSubTabId]: newVal });
    setSaveIndicator(true);
    setTimeout(() => setSaveIndicator(false), 1000);
  };

  const handleCommonContentChange = (newVal: string) => {
    onUpdateNotes({ ...notes, common: newVal });
    setSaveIndicator(true);
    setTimeout(() => setSaveIndicator(false), 1000);
  };

  // Helper to insert markdown formatting into active textarea
  const applyFormat = (target: "subtab" | "common", prefix: string, suffix: string = "") => {
    const el = target === "subtab" ? subtabTextareaRef.current : commonTextareaRef.current;
    if (!el) return;

    const start = el.selectionStart;
    const end = el.selectionEnd;
    const currentText = target === "subtab" ? subtabContent : commonContent;
    const selectedText = currentText.substring(start, end) || "텍스트";
    const replacement = `${prefix}${selectedText}${suffix}`;
    const nextContent = currentText.substring(0, start) + replacement + currentText.substring(end);

    if (target === "subtab") {
      handleSubtabContentChange(nextContent);
    } else {
      handleCommonContentChange(nextContent);
    }

    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + prefix.length, start + prefix.length + selectedText.length);
    }, 0);
    setContextMenu(null);
  };

  // 우클릭 핸들러
  const handleTextareaContextMenu = (e: React.MouseEvent, target: "subtab" | "common") => {
    e.preventDefault();
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      target,
    });
  };

  // If collapsed, render minimal compact bar
  if (isCollapsed) {
    return (
      <div
        data-ui-v2="bulk-notes-section"
        className="bg-[var(--surface-default)] border border-[var(--border-default)] rounded-xl shadow-sm px-4 py-2 flex items-center justify-between shrink-0 transition-all"
      >
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-brand-on-surface">
            <FileText className="w-4 h-4 text-brand-primary" />
            <span>벌크재 분석 특이사항 및 노트 (Notes)</span>
          </div>

          <span className="text-xs bg-brand-surface-high px-2 py-0.5 rounded border border-brand-outline-variant/60 text-brand-on-surface-variant font-medium">
            {layoutMode === "dual"
              ? `2열 분할: [${currentSubTabName}] + [전체 공통]`
              : layoutMode === "subtab"
              ? `현재 시트: ${currentSubTabName}`
              : "전체 공통 노트"}
          </span>

          <span className="text-xs text-brand-on-surface-variant/60 italic truncate max-w-[300px]">
            {subtabContent.trim() || commonContent.trim()
              ? (subtabContent.trim() || commonContent.trim()).substring(0, 45) + "..."
              : "작성된 노트 없음"}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setIsCollapsed(false)}
          className="px-3 py-1 bg-brand-primary/10 hover:bg-brand-primary/20 text-brand-primary border border-brand-primary/30 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
        >
          <ChevronUp className="w-4 h-4" />
          <span>노트 펼치기</span>
        </button>
      </div>
    );
  }

  return (
    <div
      data-ui-v2="bulk-notes-section"
      className={`bg-[var(--surface-default)] border border-[var(--border-default)] rounded-xl shadow-sm transition-all duration-300 flex flex-col shrink-0 ${
        isExpanded ? "h-[540px]" : "h-[280px]"
      }`}
    >
      {/* Top Header & Clean Mode Controls (No cluttered inline format buttons; formatting is in right-click popup) */}
      <div className="px-4 py-2 border-b border-brand-outline-variant/60 flex items-center justify-between bg-brand-surface-high/60 shrink-0 flex-wrap gap-2">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-brand-on-surface">
            <FileText className="w-4 h-4 text-brand-primary" />
            <span>벌크재 분석 특이사항 및 노트</span>
          </div>

          {/* 2열 최적화 / 단독 뷰 전환 토글 (넓은 가로 여백 낭비 완벽 해소) */}
          <div className="flex items-center bg-brand-surface-lowest p-0.5 rounded-lg border border-brand-outline/60 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setLayoutMode("dual")}
              className={`px-2.5 py-1 rounded transition-all cursor-pointer flex items-center gap-1.5 ${
                layoutMode === "dual"
                  ? "bg-brand-primary text-brand-on-primary shadow-xs font-bold"
                  : "text-brand-on-surface-variant hover:text-brand-on-surface"
              }`}
              title="가로 너비를 최적화하여 현재 분야 노트와 전체 공통 노트를 2열로 나란히 표시합니다"
            >
              <Columns className="w-3.5 h-3.5" />
              <span>2열 최적화 뷰 (추천)</span>
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode("subtab")}
              className={`px-2.5 py-1 rounded transition-all cursor-pointer ${
                layoutMode === "subtab"
                  ? "bg-brand-primary text-brand-on-primary shadow-xs font-bold"
                  : "text-brand-on-surface-variant hover:text-brand-on-surface"
              }`}
            >
              현재 시트 ({currentSubTabName})
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode("common")}
              className={`px-2.5 py-1 rounded transition-all cursor-pointer ${
                layoutMode === "common"
                  ? "bg-brand-primary text-brand-on-primary shadow-xs font-bold"
                  : "text-brand-on-surface-variant hover:text-brand-on-surface"
              }`}
            >
              전체 공통
            </button>
          </div>

          <span className="type-caption text-brand-on-surface-variant/70 hidden md:inline">
            (노트 본문 우클릭 시 글자 서식 메뉴 표시)
          </span>

          {saveIndicator && (
            <span className="text-xs text-success font-medium flex items-center gap-1 animate-fade-slide-up">
              <Check className="w-3.5 h-3.5" /> 자동저장됨
            </span>
          )}
        </div>

        {/* View Controls & Font Size */}
        <div className="flex items-center gap-2">
          {/* 폰트 크기 조절 컨트롤 */}
          <div className="flex items-center gap-1 bg-brand-surface-lowest px-2 py-0.5 rounded-lg border border-brand-outline/60 text-brand-on-surface-variant">
            <span className="type-caption font-bold text-[var(--fg-muted)] mr-1">크기:</span>
            <button
              type="button"
              onClick={() => setFontSize((prev) => Math.max(11, prev - 1))}
              className="p-0.5 hover:text-brand-on-surface hover:bg-brand-surface-highest rounded cursor-pointer"
              title="글자 크기 축소"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-xs font-bold text-brand-primary min-w-[28px] text-center">
              {fontSize}pt
            </span>
            <button
              type="button"
              onClick={() => setFontSize((prev) => Math.min(24, prev + 1))}
              className="p-0.5 hover:text-brand-on-surface hover:bg-brand-surface-highest rounded cursor-pointer"
              title="글자 크기 확대"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 넓게 보기 토글 */}
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="p-1.5 text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-highest rounded-lg transition-colors cursor-pointer"
            title={isExpanded ? "표준 높이로 축소" : "상세 넓게 보기 (확장)"}
          >
            {isExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          {/* 접기/최소화 */}
          <button
            type="button"
            onClick={() => setIsCollapsed(true)}
            className="p-1.5 text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-highest rounded-lg transition-colors cursor-pointer"
            title="노트 영역 접기/최소화"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Editor & Notes Multi-Column Area (Optimized for wide screen) */}
      <div className="flex-1 min-h-0 flex overflow-hidden p-2.5 gap-2.5 bg-brand-surface-low">
        {/* Left Column: 현재 시트 특이사항 (Shown in dual or subtab mode) */}
        {(layoutMode === "dual" || layoutMode === "subtab") && (
          <div
            className={`flex flex-col bg-brand-surface rounded-xl border border-brand-outline-variant/80 shadow-xs overflow-hidden ${
              layoutMode === "dual" ? "w-1/2" : "w-full"
            }`}
          >
            <div className="px-3 py-1.5 bg-brand-surface-high border-b border-brand-outline-variant/60 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-1.5 text-xs font-bold text-brand-on-surface">
                <span className="w-2 h-2 rounded-full bg-brand-primary shrink-0" />
                <span>[{currentSubTabName}] 분야 전용 특이사항</span>
              </div>
              <span className="type-caption text-brand-on-surface-variant">우클릭: 서식 메뉴</span>
            </div>

            <textarea
              ref={subtabTextareaRef}
              value={subtabContent}
              onChange={(e) => handleSubtabContentChange(e.target.value)}
              onContextMenu={(e) => handleTextareaContextMenu(e, "subtab")}
              placeholder={`[${currentSubTabName}] 세부 분야에 대한 견적 조건, 공급사 특이사항, 물량 추정 근거, 일정 등을 작성하세요... (마우스 우클릭 시 서식 지정)`}
              style={{ fontSize: `${fontSize}px`, lineHeight: "1.6" }}
              className="flex-1 w-full p-3 bg-brand-surface-lowest text-brand-on-surface font-sans outline-none resize-none placeholder:text-brand-on-surface-variant/40 selection:bg-brand-primary/30"
            />
          </div>
        )}

        {/* Right Column: 전체 공통 특이사항 (Shown in dual or common mode) */}
        {(layoutMode === "dual" || layoutMode === "common") && (
          <div
            className={`flex flex-col bg-brand-surface rounded-xl border border-brand-outline-variant/80 shadow-xs overflow-hidden ${
              layoutMode === "dual" ? "w-1/2" : "w-full"
            }`}
          >
            <div className="px-3 py-1.5 bg-brand-surface-high border-b border-brand-outline-variant/60 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-1.5 text-xs font-bold text-chart-6">
                <span className="w-2 h-2 rounded-full bg-chart-6 shrink-0" />
                <span>벌크재 전체 공통 프로젝트 특이사항 및 총평</span>
              </div>
              <span className="type-caption text-brand-on-surface-variant">우클릭: 서식 메뉴</span>
            </div>

            <textarea
              ref={commonTextareaRef}
              value={commonContent}
              onChange={(e) => handleCommonContentChange(e.target.value)}
              onContextMenu={(e) => handleTextareaContextMenu(e, "common")}
              placeholder="14개 분야 통합 전체 프로젝트 회의록, 계약 전제조건, 환율/물가 인덱스 적용 기준, 공통 검토사항을 작성하세요... (마우스 우클릭 시 서식 지정)"
              style={{ fontSize: `${fontSize}px`, lineHeight: "1.6" }}
              className="flex-1 w-full p-3 bg-brand-surface-lowest text-brand-on-surface font-sans outline-none resize-none placeholder:text-brand-on-surface-variant/40 selection:bg-brand-primary/30"
            />
          </div>
        )}
      </div>

      {/* 우클릭 플로팅 서식 컨텍스트 메뉴 (스프레드시트 서식 수정과 동일한 세련된 모달 구조) */}
      {contextMenu &&
        createPortal(
          <div
            data-ui-v2="bulk-notes-portal"
            className="note-context-menu fixed z-[9999999] bg-[var(--surface-default)] border border-[var(--border-strong)] shadow-2xl rounded-xl p-2 flex flex-col text-xs text-[var(--fg-primary)] w-[260px] animate-in fade-in zoom-in duration-100"
            style={{
              top: Math.min(contextMenu.y, window.innerHeight - 340),
              left: Math.min(contextMenu.x, window.innerWidth - 280),
            }}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="px-2 py-1 border-b border-brand-outline-variant/60 flex items-center justify-between font-bold text-brand-primary mb-1">
              <span className="flex items-center gap-1.5">
                <Sparkles size={14} />
                <span>텍스트 서식 수정</span>
              </span>
              <button
                type="button"
                onClick={() => setContextMenu(null)}
                className="p-0.5 text-brand-on-surface-variant hover:text-[var(--fg-primary)] rounded"
              >
                <X size={14} />
              </button>
            </div>

            {/* Quick Text Styles */}
            <div className="grid grid-cols-4 gap-1 p-1 bg-brand-surface-high/50 rounded-lg mb-1.5">
              <button
                type="button"
                onClick={() => applyFormat(contextMenu.target, "**", "**")}
                className="flex flex-col items-center justify-center p-1.5 hover:bg-brand-primary/20 hover:text-brand-primary rounded font-bold cursor-pointer"
                title="굵게 (Bold)"
              >
                <Bold size={15} />
                <span className="type-caption mt-0.5">굵게</span>
              </button>
              <button
                type="button"
                onClick={() => applyFormat(contextMenu.target, "*", "*")}
                className="flex flex-col items-center justify-center p-1.5 hover:bg-brand-primary/20 hover:text-brand-primary rounded cursor-pointer"
                title="기울임 (Italic)"
              >
                <Italic size={15} />
                <span className="type-caption mt-0.5">기울임</span>
              </button>
              <button
                type="button"
                onClick={() => applyFormat(contextMenu.target, "~~", "~~")}
                className="flex flex-col items-center justify-center p-1.5 hover:bg-brand-primary/20 hover:text-brand-primary rounded cursor-pointer"
                title="취소선"
              >
                <Strikethrough size={15} />
                <span className="type-caption mt-0.5">취소선</span>
              </button>
              <button
                type="button"
                onClick={() => applyFormat(contextMenu.target, "==", "==")}
                className="flex flex-col items-center justify-center p-1.5 hover:bg-warning/20 hover:text-warning rounded cursor-pointer"
                title="형광펜 (하이라이트)"
              >
                <Highlighter size={15} />
                <span className="type-caption mt-0.5">형광펜</span>
              </button>
            </div>

            {/* Headings */}
            <div className="space-y-0.5 mb-1.5 border-b border-brand-outline-variant/40 pb-1.5">
              <button
                type="button"
                onClick={() => applyFormat(contextMenu.target, "# ")}
                className="w-full text-left px-2.5 py-1 hover:bg-brand-surface-high rounded flex items-center gap-2 cursor-pointer font-bold text-xs"
              >
                <Heading1 size={14} className="text-brand-primary" />
                <span>대제목 (H1)</span>
              </button>
              <button
                type="button"
                onClick={() => applyFormat(contextMenu.target, "## ")}
                className="w-full text-left px-2.5 py-1 hover:bg-brand-surface-high rounded flex items-center gap-2 cursor-pointer font-bold text-xs"
              >
                <Heading2 size={14} className="text-brand-primary" />
                <span>중제목 (H2)</span>
              </button>
              <button
                type="button"
                onClick={() => applyFormat(contextMenu.target, "### ")}
                className="w-full text-left px-2.5 py-1 hover:bg-brand-surface-high rounded flex items-center gap-2 cursor-pointer font-semibold text-xs"
              >
                <Heading3 size={14} className="text-brand-primary" />
                <span>소제목 (H3)</span>
              </button>
            </div>

            {/* Lists & Tasks */}
            <div className="space-y-0.5 mb-1.5 border-b border-brand-outline-variant/40 pb-1.5">
              <button
                type="button"
                onClick={() => applyFormat(contextMenu.target, "- ")}
                className="w-full text-left px-2.5 py-1 hover:bg-brand-surface-high rounded flex items-center gap-2 cursor-pointer"
              >
                <List size={14} className="text-brand-on-surface-variant" />
                <span>글머리 기호 목록</span>
              </button>
              <button
                type="button"
                onClick={() => applyFormat(contextMenu.target, "1. ")}
                className="w-full text-left px-2.5 py-1 hover:bg-brand-surface-high rounded flex items-center gap-2 cursor-pointer"
              >
                <ListOrdered size={14} className="text-brand-on-surface-variant" />
                <span>번호 매기기 목록</span>
              </button>
              <button
                type="button"
                onClick={() => applyFormat(contextMenu.target, "- [ ] ")}
                className="w-full text-left px-2.5 py-1 hover:bg-brand-surface-high rounded flex items-center gap-2 cursor-pointer"
              >
                <CheckSquare size={14} className="text-brand-on-surface-variant" />
                <span>체크박스 할일 (Task)</span>
              </button>
            </div>

            {/* Quick Actions */}
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  const el = contextMenu.target === "subtab" ? subtabTextareaRef.current : commonTextareaRef.current;
                  if (el) {
                    el.select();
                  }
                  setContextMenu(null);
                }}
                className="w-full text-left px-2.5 py-1 hover:bg-brand-surface-high rounded flex items-center gap-2 cursor-pointer text-[var(--fg-secondary)]"
              >
                <Layers size={14} />
                <span>전체 선택 (Ctrl+A)</span>
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
