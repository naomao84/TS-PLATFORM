import React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Badge } from '../shared/ui';

export interface ToastItem {
  id: string;
  title?: string;
  desc?: string;
  message?: string;
  type?: 'success' | 'error' | 'warning' | 'info';
}

export interface ToastContainerProps {
  toasts: ToastItem[];
  onClose?: (id: string) => void;
  onRemove?: (id: string) => void;
}

export default function ToastContainer({
  toasts,
  onClose,
  onRemove,
}: ToastContainerProps) {
  if (!toasts || toasts.length === 0 || typeof document === 'undefined') return null;

  const handleDismiss = (id: string) => {
    if (onClose) onClose(id);
    else if (onRemove) onRemove(id);
  };

  const getToneMeta = (type?: ToastItem['type']) => {
    switch (type) {
      case 'success':
        return {
          tone: 'success' as const,
          badgeLabel: '완료',
          borderClass: 'border-l-[3px] border-l-[var(--status-success-fg)]',
        };
      case 'error':
        return {
          tone: 'danger' as const,
          badgeLabel: '오류',
          borderClass: 'border-l-[3px] border-l-[var(--status-danger-fg)]',
        };
      case 'warning':
        return {
          tone: 'warning' as const,
          badgeLabel: '주의',
          borderClass: 'border-l-[3px] border-l-[var(--status-warning-fg)]',
        };
      default:
        return {
          tone: 'accent' as const,
          badgeLabel: '알림',
          borderClass: 'border-l-[3px] border-l-[var(--sys-accent)]',
        };
    }
  };

  return createPortal(
    <div
      data-ui-v2="toast-container"
      className="fixed bottom-4 right-4 z-[9998] flex flex-col gap-2 pointer-events-none"
    >
      {toasts.map((toast, idx) => {
        const meta = getToneMeta(toast.type);
        const primaryText = toast.title || toast.message || '';
        return (
          <div
            key={toast.id ? `${toast.id}-${idx}` : `toast-${idx}`}
            style={{ boxShadow: 'var(--elevation-2)' }}
            className={`pointer-events-auto min-w-[300px] max-w-sm bg-[var(--sys-surface-default)] border border-[var(--sys-border-strong)] rounded-[6px] px-3.5 py-3 flex justify-between items-start gap-3 animate-fade-slide-up ${meta.borderClass}`}
          >
            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex items-center gap-2">
                <Badge tone={meta.tone} withDot className="shrink-0">
                  {meta.badgeLabel}
                </Badge>
                <span className="type-control font-semibold text-[var(--sys-fg-primary)] truncate">
                  {primaryText}
                </span>
              </div>
              {toast.desc && (
                <span className="type-caption text-[var(--sys-fg-secondary)] leading-relaxed break-words">
                  {toast.desc}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => handleDismiss(toast.id)}
              aria-label="알림 닫기"
              className="p-1 rounded-[4px] text-[var(--sys-fg-muted)] hover:text-[var(--sys-fg-primary)] hover:bg-[var(--sys-surface-subtle)] transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>,
    document.body
  );
}
