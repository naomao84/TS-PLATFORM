import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export interface SideDrawerProps {
  isOpen: boolean;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Width between 420px and 560px (default 480px) */
  width?: number | string;
  /**
   * When false, disables dark backdrop and background click-blocking
   * (pointer-events-none container + pointer-events-auto drawer panel with right-side Elevation 2 shadow),
   * allowing simultaneous manipulation of underlying spreadsheets and GA drawings.
   * Default: true.
   */
  modal?: boolean;
  onClose: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export const SideDrawer: React.FC<SideDrawerProps> = ({
  isOpen,
  title,
  subtitle,
  width = 480,
  modal = true,
  onClose,
  footer,
  children,
}) => {
  const asideRef = useRef<HTMLElement | null>(null);

  const resolvedWidth =
    typeof width === "number"
      ? `${Math.min(560, Math.max(420, width))}px`
      : width;

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (!modal) {
        // Non-Modal(modal={false}) 모드에서는 포커스가 드로어 내부에 있을 때만 ESC로 닫힘
        // (배경 스프레드시트 셀 편집 취소나 GA 도면 객체 선택 해제 ESC와 충돌 방지)
        const activeEl = document.activeElement;
        if (!asideRef.current || !activeEl || !asideRef.current.contains(activeEl)) {
          return;
        }
      }
      onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, modal, onClose]);

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div
      data-ui-v2="side-drawer-container"
      className={[
        "fixed inset-0 z-[9980] flex justify-end",
        modal ? "bg-[rgba(15,23,42,0.40)] pointer-events-auto" : "pointer-events-none",
      ].join(" ")}
      onClick={modal ? onClose : undefined}
    >
      <aside
        ref={asideRef}
        tabIndex={-1}
        role="dialog"
        aria-modal={modal}
        data-ui-v2="side-drawer"
        style={{
          width: resolvedWidth,
          maxWidth: "100vw",
          boxShadow: modal ? undefined : "var(--elevation-2)",
        }}
        onClick={(e) => e.stopPropagation()}
        className="pointer-events-auto h-full bg-[var(--sys-surface-default)] border-l border-[var(--sys-border-strong)] text-[var(--sys-fg-primary)] flex flex-col overflow-hidden outline-none"
      >
        {/* Fixed Top Header (48px) */}
        <div className="h-[48px] shrink-0 px-4 border-b border-[var(--sys-border-default)] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="type-section-title truncate">{title}</h3>
            {subtitle && (
              <p className="type-caption text-[var(--sys-fg-muted)] truncate">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[var(--sys-fg-muted)] hover:text-[var(--sys-fg-primary)] hover:bg-[var(--sys-surface-subtle)] transition-colors cursor-pointer shrink-0"
            aria-label="드로어 닫기"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Single Scroll Body */}
        <div className="flex-1 overflow-y-auto p-4">{children}</div>

        {/* Optional Fixed Footer */}
        {footer && (
          <div className="shrink-0 px-4 py-3 bg-[var(--sys-surface-subtle)] border-t border-[var(--sys-border-default)] flex items-center justify-end gap-2">
            {footer}
          </div>
        )}
      </aside>
    </div>,
    document.body
  );
};

export default SideDrawer;
