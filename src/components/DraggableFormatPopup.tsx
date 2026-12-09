import React, { useEffect } from "react";
import {
  X,
  Bold,
  Link2,
  RotateCcw,
  Check,
  Sparkles,
  Highlighter,
} from "lucide-react";
import {
  applyQuickFormat,
  SEMANTIC_HIGHLIGHT_WHITELIST,
  toggleMark,
  setFormatValue,
} from "../lib/richText";
import { SemanticHighlightTone } from "../types";
import { Button } from "../shared/ui";

const TONE_ORDER: SemanticHighlightTone[] = [
  "danger",
  "info",
  "success",
  "warning",
  "neutral",
];

export default function DraggableFormatPopup({
  formatTarget,
  setFormatTarget,
  formatPopupPos,
  setFormatPopupPos,
  formatSelection,
  setFormatSelection,
  formatRuns,
  setFormatRuns,
  handleFormatMouseDown,
  applyFormatMark,
  saveFormatRuns,
  renderRich,
}: any) {
  useEffect(() => {
    if (!formatTarget) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.altKey &&
        (e.key === "1" || e.key === "2" || e.key === "3" || e.key === "0")
      ) {
        e.preventDefault();
        e.stopPropagation();

        if (e.key === "0") {
          if (
            formatSelection &&
            formatSelection.start < formatSelection.end
          ) {
            setFormatRuns((prev: any) =>
              setFormatValue(
                prev,
                formatTarget.text,
                formatSelection.start,
                formatSelection.end,
                "highlight",
                undefined
              )
            );
          } else {
            setFormatRuns([]);
          }
          return;
        }

        const tone: SemanticHighlightTone =
          e.key === "1" ? "danger" : e.key === "2" ? "info" : "success";

        setFormatRuns((prev: any) =>
          applyQuickFormat(
            prev,
            formatTarget.text,
            formatSelection?.start,
            formatSelection?.end,
            { highlight: tone, bold: true }
          )
        );
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [formatTarget, formatSelection, setFormatRuns]);

  if (!formatTarget) return null;

  const hasValidSelection =
    formatSelection && formatSelection.start < formatSelection.end;

  const handleApplyTone = (tone: SemanticHighlightTone) => {
    setFormatRuns((prev: any) =>
      applyQuickFormat(
        prev,
        formatTarget.text,
        formatSelection?.start,
        formatSelection?.end,
        { highlight: tone, bold: true }
      )
    );
  };

  const handleToggleBold = () => {
    if (hasValidSelection) {
      applyFormatMark("bold");
    } else if (formatTarget.text) {
      setFormatRuns((prev: any) =>
        toggleMark(prev, formatTarget.text, 0, formatTarget.text.length, "bold")
      );
    }
  };

  const handleToggleLinkUnderline = () => {
    if (hasValidSelection) {
      applyFormatMark("underline");
    } else if (formatTarget.text) {
      setFormatRuns((prev: any) =>
        toggleMark(
          prev,
          formatTarget.text,
          0,
          formatTarget.text.length,
          "underline"
        )
      );
    }
  };

  const handleClearHighlight = () => {
    if (hasValidSelection) {
      setFormatRuns((prev: any) =>
        setFormatValue(
          prev,
          formatTarget.text,
          formatSelection.start,
          formatSelection.end,
          "highlight",
          undefined
        )
      );
    } else {
      setFormatRuns([]);
    }
  };

  return (
    <div
      data-ui-v2="draggable-format-popup"
      className="fixed z-50 bg-[var(--sys-surface-default)] border border-[var(--sys-border-strong)] rounded-lg w-[440px] overflow-hidden animate-fade-in text-[var(--sys-fg-primary)]"
      style={{
        left: formatPopupPos.x,
        top: formatPopupPos.y,
        boxShadow: "var(--elevation-2)",
      }}
    >
      {/* Header (44px standard) */}
      <div
        className="h-[44px] px-4 bg-[var(--sys-surface-subtle)] border-b border-[var(--sys-border-default)] flex items-center justify-between cursor-move select-none"
        onMouseDown={handleFormatMouseDown}
      >
        <div className="flex items-center gap-2">
          <Highlighter className="w-4 h-4 text-[var(--sys-accent)]" />
          <h4 className="type-section-title">표준 텍스트 서식 (Whitelist)</h4>
        </div>
        <button
          type="button"
          onClick={() => setFormatTarget(null)}
          className="p-1 rounded-md text-[var(--sys-fg-muted)] hover:text-[var(--sys-fg-primary)] hover:bg-[var(--sys-surface-default)] transition-colors cursor-pointer"
          aria-label="닫기"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 flex flex-col gap-3">
        {/* 1. 5 Predefined Semantic Soft Highlights */}
        <div className="p-3 bg-[var(--sys-surface-subtle)] border border-[var(--sys-border-default)] rounded-md flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="type-label text-[var(--sys-fg-secondary)] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[var(--sys-accent)]" />
              시맨틱 소프트 하이라이트 (5종)
            </span>
            <span className="type-caption text-[var(--sys-fg-muted)]">
              {hasValidSelection ? "선택 구간 적용" : "셀 전체 적용"}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {TONE_ORDER.map((tone) => {
              const spec = SEMANTIC_HIGHLIGHT_WHITELIST[tone];
              return (
                <button
                  key={tone}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleApplyTone(tone);
                  }}
                  style={{
                    backgroundColor: spec.bgVar,
                    color: spec.fgVar,
                    borderColor: spec.borderVar,
                  }}
                  className="px-2.5 py-1.5 rounded border text-xs font-semibold flex items-center justify-between gap-1.5 hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <span className="truncate">{spec.label}</span>
                  {spec.shortcut && (
                    <kbd className="px-1 py-0.5 text-xs font-mono rounded bg-[rgba(15,23,42,0.10)] shrink-0">
                      {spec.shortcut}
                    </kbd>
                  )}
                </button>
              );
            })}

            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleClearHighlight();
              }}
              className="px-2.5 py-1.5 rounded border border-[var(--sys-border-default)] bg-[var(--sys-surface-default)] text-[var(--sys-fg-secondary)] hover:text-[var(--sys-fg-primary)] text-xs font-medium flex items-center justify-between gap-1.5 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-1">
                <RotateCcw className="w-3 h-3" />
                하이라이트 해제
              </span>
              <kbd className="px-1 py-0.5 text-xs font-mono rounded bg-[var(--sys-surface-subtle)] text-[var(--sys-fg-muted)]">
                Alt+0
              </kbd>
            </button>
          </div>
        </div>

        {/* 2. Allowed Typography Marks: Bold (700) & Link-Only Underline */}
        <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[var(--sys-surface-subtle)] border border-[var(--sys-border-default)] rounded-md">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleToggleBold();
              }}
              className="h-[28px] px-2.5 rounded border border-[var(--sys-border-default)] bg-[var(--sys-surface-default)] hover:bg-[var(--sys-surface-raised)] text-[var(--sys-fg-primary)] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
              title="굵게 (Font Weight 700)"
            >
              <Bold className="w-3.5 h-3.5" />
              <span>굵게 (700)</span>
            </button>

            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleToggleLinkUnderline();
              }}
              className="h-[28px] px-2.5 rounded border border-[var(--sys-border-default)] bg-[var(--sys-surface-default)] hover:bg-[var(--sys-surface-raised)] text-[var(--sys-accent)] text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
              title="링크 전용 밑줄 (URL/참조 링크 표시)"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span className="underline underline-offset-2">링크 밑줄</span>
            </button>
          </div>

          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              setFormatRuns([]);
            }}
            className="h-[28px] px-2.5 rounded border border-[var(--sys-border-default)] bg-[var(--sys-surface-default)] hover:text-[var(--status-danger-fg)] text-[var(--sys-fg-secondary)] text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer"
            title="모든 서식 초기화"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>전체 초기화</span>
          </button>
        </div>

        {/* 3. Text Selection Area */}
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <label className="type-caption text-[var(--sys-fg-secondary)]">
              구간 드래그 선택 (미선택 시 셀 전체에 적용)
            </label>
            {hasValidSelection ? (
              <span className="type-caption font-semibold text-[var(--sys-accent)]">
                선택됨: &ldquo;
                {formatTarget.text.slice(
                  formatSelection.start,
                  formatSelection.end
                )}
                &rdquo;
              </span>
            ) : (
              <span className="type-caption text-[var(--sys-fg-muted)]">
                전체 텍스트 대상
              </span>
            )}
          </div>
          <textarea
            readOnly
            value={formatTarget.text}
            className="w-full h-20 p-2.5 bg-[var(--sys-surface-subtle)] border border-[var(--sys-border-default)] rounded-md type-body text-[var(--sys-fg-primary)] focus:outline-none focus:border-[var(--sys-accent)] resize-none selection:bg-[var(--sys-accent-soft)] selection:text-[var(--sys-accent)] cursor-text"
            onSelect={(e) => {
              const target = e.target as HTMLTextAreaElement;
              setFormatSelection({
                start: target.selectionStart,
                end: target.selectionEnd,
              });
            }}
          />
        </div>

        {/* 4. Live Preview */}
        <div className="flex flex-col gap-1">
          <label className="type-caption text-[var(--sys-fg-secondary)]">
            서식 적용 미리보기
          </label>
          <div className="w-full min-h-[48px] max-h-24 overflow-y-auto p-2.5 bg-[var(--sys-surface-default)] border border-[var(--sys-border-default)] rounded-md type-body leading-relaxed whitespace-pre-wrap break-words">
            {renderRich(formatTarget.text, formatRuns)}
          </div>
        </div>

        {/* 5. Footer Buttons: [취소(secondary)] [적용(primary)] */}
        <div className="flex justify-end gap-2 pt-2 border-t border-[var(--sys-border-default)]">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setFormatTarget(null)}
          >
            취소
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Check className="w-3.5 h-3.5" />}
            onClick={saveFormatRuns}
          >
            서식 적용
          </Button>
        </div>
      </div>
    </div>
  );
}
