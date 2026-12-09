import React from "react";

export type UIDensity = "compact" | "comfortable";

export interface PageShellProps {
  /** Left sidebar element */
  sidebar?: React.ReactNode;
  /** Whether sidebar is expanded (220px) or collapsed (56px) */
  isSidebarOpen?: boolean;
  /** Custom header override (when provided, replaces built-in 48px header) */
  customHeader?: React.ReactNode;
  /** Built-in 48px Header: Page title */
  pageTitle?: React.ReactNode;
  /** Built-in 48px Header: Unified Status Pill Group */
  statusPillGroup?: React.ReactNode;
  /** Built-in 48px Header: Up to 2 primary actions */
  primaryActions?: React.ReactNode;
  /** Optional 40px Sub-Toolbar: Search, Filters, and Density toggle */
  toolbarLeft?: React.ReactNode;
  toolbarRight?: React.ReactNode;
  showDensityToggle?: boolean;
  density?: UIDensity;
  onDensityChange?: (density: UIDensity) => void;
  /** Main Workspace content */
  children: React.ReactNode;
  className?: string;
  workspaceClassName?: string;
}

export const PageShell: React.FC<PageShellProps> = ({
  sidebar,
  isSidebarOpen = true,
  customHeader,
  pageTitle,
  statusPillGroup,
  primaryActions,
  toolbarLeft,
  toolbarRight,
  showDensityToggle = false,
  density = "compact",
  onDensityChange,
  children,
  className = "",
  workspaceClassName = "",
}) => {
  const hasToolbar = Boolean(toolbarLeft || toolbarRight || showDensityToggle);

  return (
    <div
      data-ui-v2="page-shell"
      className={[
        "flex h-screen w-screen overflow-hidden bg-[var(--sys-surface-canvas)] text-[var(--sys-fg-primary)] font-sans",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {/* 1. Sidebar Slot: 220px expanded / 56px collapsed */}
      {sidebar && (
        <div
          data-ui-v2="page-shell-sidebar"
          className={[
            "shrink-0 h-full transition-[width] duration-200 ease-out relative z-20 overflow-hidden",
            isSidebarOpen ? "w-[220px]" : "w-[56px]",
          ].join(" ")}
        >
          {sidebar}
        </div>
      )}

      {/* 2. Main Stage Column */}
      <div className="flex-1 flex flex-col h-full min-w-0 overflow-hidden relative">
        {/* 2-A. Unified Header (48px) */}
        {customHeader ? (
          customHeader
        ) : (
          <header
            data-ui-v2="page-shell-header"
            className="h-[48px] shrink-0 px-4 bg-[var(--sys-surface-default)] border-b border-[var(--sys-border-default)] flex items-center justify-between gap-4 select-none"
          >
            <div className="flex items-center gap-3 min-w-0">
              {pageTitle && (
                <div className="type-page-title truncate">{pageTitle}</div>
              )}
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              {statusPillGroup && (
                <div className="flex items-center gap-1.5">{statusPillGroup}</div>
              )}
              {primaryActions && (
                <div className="flex items-center gap-2">{primaryActions}</div>
              )}
            </div>
          </header>
        )}

        {/* 2-B. Sub-Toolbar (40px: Search · Filters · Density Toggle) */}
        {hasToolbar && (
          <div
            data-ui-v2="page-shell-toolbar"
            className="h-[40px] shrink-0 px-4 bg-[var(--sys-surface-subtle)] border-b border-[var(--sys-border-default)] flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              {toolbarLeft}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {toolbarRight}
              {showDensityToggle && onDensityChange && (
                <div
                  role="group"
                  aria-label="테이블 표시 밀도 전환"
                  className="inline-flex items-center p-0.5 rounded-md bg-[var(--sys-surface-default)] border border-[var(--sys-border-default)]"
                >
                  <button
                    type="button"
                    onClick={() => onDensityChange("compact")}
                    className={[
                      "px-2 py-0.5 rounded text-xs font-medium transition-colors cursor-pointer",
                      density === "compact"
                        ? "bg-[var(--sys-accent-soft)] text-[var(--sys-accent)]"
                        : "text-[var(--sys-fg-muted)] hover:text-[var(--sys-fg-primary)]",
                    ].join(" ")}
                  >
                    고밀도
                  </button>
                  <button
                    type="button"
                    onClick={() => onDensityChange("comfortable")}
                    className={[
                      "px-2 py-0.5 rounded text-xs font-medium transition-colors cursor-pointer",
                      density === "comfortable"
                        ? "bg-[var(--sys-accent-soft)] text-[var(--sys-accent)]"
                        : "text-[var(--sys-fg-muted)] hover:text-[var(--sys-fg-primary)]",
                    ].join(" ")}
                  >
                    여유
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 2-C. Workspace Viewport */}
        <main
          data-ui-v2="page-shell-workspace"
          className={[
            "flex-1 min-w-0 flex flex-col overflow-y-auto p-4",
            workspaceClassName,
          ]
            .filter(Boolean)
            .join(" ")}
        >
          {children}
        </main>
      </div>
    </div>
  );
};

export default PageShell;
