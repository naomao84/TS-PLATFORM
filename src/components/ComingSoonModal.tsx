import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { Sparkles, X } from "lucide-react";
import { Badge } from "../shared/ui";

interface ComingSoonModalProps {
  isOpen: boolean;
  onClose: () => void;
  featureName?: string;
}

/**
 * Tier 1 Interaction Adapter:
 * 기존 전체 화면 차단(Blocking Backdrop) 모달을 비차단형(Non-Blocking) 인라인 토스트 배너로 경량화
 */
export default function ComingSoonModal({
  isOpen,
  onClose,
  featureName,
}: ComingSoonModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      onClose();
    }, 3600);
    return () => window.clearTimeout(timer);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div
      data-ui-v2="tier1-coming-soon-toast"
      className="fixed bottom-4 right-4 z-[9998] pointer-events-none flex flex-col items-end"
      role="status"
      aria-live="polite"
    >
      <div
        style={{ boxShadow: "var(--elevation-2)" }}
        className="pointer-events-auto w-[360px] max-w-[calc(100vw-32px)] rounded-lg bg-[var(--sys-surface-default)] border border-[var(--sys-border-strong)] border-l-[3px] border-l-[var(--sys-accent)] p-3.5 text-[var(--sys-fg-primary)] flex items-start gap-3 animate-fade-slide-up"
      >
        <div className="w-7 h-7 rounded-md bg-[var(--sys-accent-soft)] text-[var(--sys-accent)] flex items-center justify-center shrink-0 mt-0.5">
          <Sparkles className="w-4 h-4" />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 mb-1">
            <span className="type-label text-[var(--sys-fg-primary)]">
              기능 준비 중 안내
            </span>
            <Badge tone="accent">Coming Soon</Badge>
          </div>
          {featureName && (
            <p className="type-caption font-semibold text-[var(--sys-accent)] truncate mb-0.5">
              [{featureName}]
            </p>
          )}
          <p className="type-caption text-[var(--sys-fg-secondary)] leading-relaxed">
            해당 기능은 차기 업데이트에서 제공될 예정입니다. 현재 작업은 중단 없이 계속 진행하실 수 있습니다.
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-md text-[var(--sys-fg-muted)] hover:text-[var(--sys-fg-primary)] hover:bg-[var(--sys-surface-subtle)] transition-colors cursor-pointer shrink-0"
          aria-label="알림 닫기"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>,
    document.body
  );
}
