import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { Button } from "./Button";

export interface ConfirmDialogProps {
  isOpen: boolean;
  title: React.ReactNode;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
  confirmDisabled?: boolean;
  hideCancel?: boolean;
  footerLeft?: React.ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
  children?: React.ReactNode;
}

const SIZE_CLASSES: Record<"sm" | "md" | "lg", string> = {
  sm: "w-[400px]",
  md: "w-[540px]",
  lg: "w-[760px]",
};

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title,
  description,
  confirmLabel = "확인",
  cancelLabel = "취소",
  tone = "primary",
  size = "sm",
  loading = false,
  confirmDisabled = false,
  hideCancel = false,
  footerLeft,
  onConfirm,
  onCancel,
  children,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div
      data-ui-v2="confirm-dialog-backdrop"
      className="fixed inset-0 z-[9995] flex items-center justify-center bg-[rgba(15,23,42,0.45)] p-4"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        data-ui-v2="confirm-dialog"
        onClick={(e) => e.stopPropagation()}
        style={{ boxShadow: "var(--elevation-2)" }}
        className={`${SIZE_CLASSES[size]} max-w-full max-h-[88vh] flex flex-col rounded-lg bg-[var(--sys-surface-default)] border border-[var(--sys-border-strong)] text-[var(--sys-fg-primary)] overflow-hidden animate-fade-slide-up`}
      >
        {/* Header (44px standard) */}
        <div className="h-[44px] px-4 border-b border-[var(--sys-border-default)] bg-[var(--sys-surface-subtle)] flex items-center justify-between gap-2 shrink-0">
          <div className="type-section-title truncate flex items-center gap-2 min-w-0">
            {title}
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 rounded-md text-[var(--sys-fg-muted)] hover:text-[var(--sys-fg-primary)] hover:bg-[var(--sys-surface-default)] transition-colors cursor-pointer shrink-0"
            aria-label="닫기"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body (single scroll area) */}
        <div className="p-4 space-y-3 overflow-y-auto flex-1 min-h-0">
          {description && (
            <div className="type-body text-[var(--sys-fg-secondary)]">
              {description}
            </div>
          )}
          {children}
        </div>

        {/* Footer: strictly [취소(secondary)] [핵심동작(primary/danger)] rightmost 1 primary action */}
        <div className="px-4 py-3 bg-[var(--sys-surface-subtle)] border-t border-[var(--sys-border-default)] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0 flex-1">{footerLeft}</div>
          <div className="flex items-center justify-end gap-2 shrink-0">
            {!hideCancel && (
              <Button variant="secondary" size="sm" onClick={onCancel}>
                {cancelLabel}
              </Button>
            )}
            <Button
              variant={tone === "danger" ? "danger" : "primary"}
              size="sm"
              loading={loading}
              disabled={confirmDisabled}
              onClick={onConfirm}
            >
              {confirmLabel}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ConfirmDialog;
