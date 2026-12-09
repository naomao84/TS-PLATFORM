import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export interface FullWorkspaceOverlayProps {
  isOpen: boolean;
  title: React.ReactNode;
  badge?: React.ReactNode;
  headerActions?: React.ReactNode;
  /** Optional sub-toolbar below header */
  toolbar?: React.ReactNode;
  /** Left fixed-width (240~260px) step / TOC sidebar with border-r and independent scroll */
  sidebar?: React.ReactNode;
  /** Alias for sidebar */
  leftNavSlot?: React.ReactNode;
  /** Sidebar width clamped between 240px and 260px (default 248px) */
  sidebarWidth?: number;
  leftNavWidth?: number;
  /**
   * When true, disables overflow-y-auto and default padding on the main body container
   * so full-bleed interactive canvases (e.g., CalibrationModal) use h-full without wheel-zoom scroll interference.
   */
  noBodyScroll?: boolean;
  /** Fixed bottom 56px action bar (right-aligned primary button convention) */
  footer?: React.ReactNode;
  /** Alias for footer */
  footerSlot?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}

export const FullWorkspaceOverlay: React.FC<FullWorkspaceOverlayProps> = ({
  isOpen,
  title,
  badge,
  headerActions,
  toolbar,
  sidebar,
  leftNavSlot,
  sidebarWidth,
  leftNavWidth,
  noBodyScroll = false,
  footer,
  footerSlot,
  onClose,
  children,
}) => {
  const activeSidebar = sidebar ?? leftNavSlot;
  const activeFooter = footer ?? footerSlot;
  const rawWidth = sidebarWidth ?? leftNavWidth ?? 248;
  const clampedSidebarWidth = Math.min(260, Math.max(240, rawWidth));

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div
      data-ui-v2="full-workspace-overlay-backdrop"
      className="fixed inset-0 z-[9990] flex items-center justify-center bg-[rgba(15,23,42,0.55)] p-6 overflow-hidden"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        data-ui-v2="full-workspace-overlay"
        onClick={(e) => e.stopPropagation()}
        className="w-[calc(100vw-48px)] h-[calc(100vh-48px)] rounded-lg bg-[var(--sys-surface-default)] border border-[var(--sys-border-strong)] text-[var(--sys-fg-primary)] flex flex-col overflow-hidden"
      >
        {/* Fixed Header (48px) */}
        <header className="h-[48px] shrink-0 px-4 bg-[var(--sys-surface-default)] border-b border-[var(--sys-border-default)] flex items-center justify-between gap-4 select-none">
          <div className="flex items-center gap-2.5 min-w-0">
            <h2 className="type-page-title truncate">{title}</h2>
            {badge}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-[var(--sys-fg-muted)] hover:text-[var(--sys-fg-primary)] hover:bg-[var(--sys-surface-subtle)] transition-colors cursor-pointer"
              aria-label="오버레이 닫기"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Optional Fixed Sub-Toolbar (40px) */}
        {toolbar && (
          <div className="h-[40px] shrink-0 px-4 bg-[var(--sys-surface-subtle)] border-b border-[var(--sys-border-default)] flex items-center justify-between gap-3">
            {toolbar}
          </div>
        )}

        {/* Middle Split: Left Step/TOC Sidebar (240~260px, border-r, independent scroll) + Main Body */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {activeSidebar && (
            <aside
              data-ui-v2="full-workspace-overlay-sidebar"
              style={{ width: `${clampedSidebarWidth}px` }}
              className="shrink-0 h-full overflow-y-auto bg-[var(--sys-surface-subtle)] border-r border-[var(--sys-border-default)] p-3"
            >
              {activeSidebar}
            </aside>
          )}
          <div
            data-ui-v2="full-workspace-overlay-body"
            className={
              noBodyScroll
                ? "flex-1 h-full overflow-hidden min-w-0"
                : "flex-1 h-full overflow-y-auto p-4 min-w-0"
            }
          >
            {children}
          </div>
        </div>

        {/* Fixed Bottom 56px Action Bar (Right-aligned primary button layout) */}
        {activeFooter && (
          <footer
            data-ui-v2="full-workspace-overlay-footer"
            className="h-[56px] shrink-0 px-4 bg-[var(--sys-surface-subtle)] border-t border-[var(--sys-border-default)] flex items-center justify-end gap-2.5"
          >
            {activeFooter}
          </footer>
        )}
      </div>
    </div>,
    document.body
  );
};

export default FullWorkspaceOverlay;
