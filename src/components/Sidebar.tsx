import React, { useState, useEffect, useRef } from 'react';
import {
  BarChart3,
  Clock,
  Settings,
  HelpCircle,
  Bell,
  Shield,
  User,
  Compass,
  Table,
  Calendar,
  PieChart,
  Boxes,
  Package,
  DollarSign,
  Scale,
  Ship,
  Contact,
  Anchor,
  PhoneCall,
  Users,
  Edit2,
  ChevronDown,
  ChevronRight,
  MessageSquarePlus,
  FileText,
  Save,
  FolderOpen,
  Download,
} from 'lucide-react';
import type { TabItem } from '../App';

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  BarChart3,
  Clock,
  Settings,
  HelpCircle,
  Bell,
  Shield,
  User,
  Compass,
  Table,
  Calendar,
  PieChart,
  Boxes,
  Package,
  DollarSign,
  Scale,
  Ship,
  Contact,
  Anchor,
  PhoneCall,
  Users,
};

export interface SidebarProps {
  currentTab: string;
  tabs: TabItem[];
  onTabChange: (tabId: string) => void;
  onTabRename: (tabId: string, newLabel: string) => void;
  onExportHtml: () => void;
  isExportingHtml?: boolean;
  onTauriSave?: () => void;
  onTauriOpen?: () => void;
  isCollapsed?: boolean;
}

export default function Sidebar({
  currentTab,
  tabs,
  onTabChange,
  onTabRename,
  onExportHtml,
  isExportingHtml = false,
  onTauriSave,
  onTauriOpen,
  isCollapsed = false,
}: SidebarProps) {
  const [editingTabId, setEditingTabId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const editInputRef = useRef<HTMLInputElement>(null);

  const [openGroups, setOpenGroups] = useState<{
    ship_price_analysis: boolean;
    outfitting: boolean;
  }>(() => {
    try {
      const saved = localStorage.getItem('sidebar_accordion_groups_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          ship_price_analysis: parsed.ship_price_analysis !== false,
          outfitting: parsed.outfitting !== false,
        };
      }
    } catch {}
    return { ship_price_analysis: true, outfitting: true };
  });

  const toggleGroup = (groupKey: 'ship_price_analysis' | 'outfitting') => {
    setOpenGroups((prev) => {
      const next = { ...prev, [groupKey]: !prev[groupKey] };
      try {
        localStorage.setItem('sidebar_accordion_groups_v1', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  useEffect(() => {
    if (editingTabId && editInputRef.current) {
      editInputRef.current.focus();
    }
  }, [editingTabId]);

  const handleStartEdit = (e: React.MouseEvent, tab: TabItem) => {
    e.stopPropagation();
    setEditingTabId(tab.id);
    setEditLabel(tab.sidebarLabel);
  };

  const handleSaveEdit = () => {
    if (editingTabId && editLabel.trim()) {
      onTabRename(editingTabId, editLabel.trim());
    }
    setEditingTabId(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') handleSaveEdit();
    if (e.key === 'Escape') setEditingTabId(null);
  };

  const shipPriceTabs = tabs.filter(
    (t) => t.groupId !== 'outfitting' && t.id !== 'outfitting_contacts'
  );
  const outfittingTabs = tabs.filter(
    (t) => t.groupId === 'outfitting' || t.id === 'outfitting_contacts'
  );

  const isShipPriceActive =
    currentTab === 'pdf_split' || shipPriceTabs.some((t) => t.id === currentTab);
  const isOutfittingActive = outfittingTabs.some((t) => t.id === currentTab);

  const renderTabRow = (tab: TabItem, index: number) => {
    const IconComp = ICON_MAP[tab.iconName || 'BarChart3'] || BarChart3;
    const isActive = currentTab === tab.id;
    const isEditing = editingTabId === tab.id;

    return (
      <div
        key={`${tab.id}-${index}`}
        id={`sidebar-item-${tab.id}`}
        onClick={() => {
          if (!isEditing) onTabChange(tab.id);
        }}
        title={tab.sidebarLabel}
        className={`group relative w-full flex items-center ${
          isCollapsed
            ? 'justify-center px-0 py-2'
            : 'justify-between pl-3 pr-2 py-1.5'
        } text-left rounded-[4px] transition-colors duration-120 cursor-pointer border ${
          isActive
            ? 'bg-[var(--sys-accent-soft)] text-[var(--sys-accent)] border-[color-mix(in_oklch,var(--sys-accent)_28%,var(--sys-border-default))] font-semibold'
            : 'text-[var(--sys-fg-secondary)] border-transparent hover:bg-[var(--sys-surface-subtle)] hover:text-[var(--sys-fg-primary)]'
        }`}
      >
        {isActive && (
          <span className="absolute left-0 top-1 bottom-1 w-[3px] rounded-r-full bg-[var(--sys-accent)]" />
        )}

        <div
          className={`flex items-center ${
            isCollapsed ? 'justify-center' : 'gap-2.5 flex-1 min-w-0'
          }`}
        >
          <IconComp
            className={`w-4 h-4 shrink-0 ${
              isActive
                ? 'text-[var(--sys-accent)]'
                : 'text-[var(--sys-fg-secondary)] group-hover:text-[var(--sys-fg-primary)]'
            }`}
          />

          {!isCollapsed &&
            (isEditing ? (
              <input
                ref={editInputRef}
                type="text"
                value={editLabel}
                onChange={(e) => setEditLabel(e.target.value)}
                onBlur={handleSaveEdit}
                onKeyDown={handleKeyDown}
                onClick={(e) => e.stopPropagation()}
                className="flex-1 bg-[var(--sys-surface-default)] text-[var(--sys-fg-primary)] text-xs px-1.5 py-0.5 rounded-[4px] outline-none border border-[var(--sys-accent)] min-w-0"
              />
            ) : (
              <span className="type-control truncate">{tab.sidebarLabel}</span>
            ))}
        </div>

        {!isCollapsed && !isEditing && (
          <button
            type="button"
            onClick={(e) => handleStartEdit(e, tab)}
            title="이름 변경"
            className={`shrink-0 ml-1 p-1 rounded-[4px] opacity-0 group-hover:opacity-100 hover:bg-[var(--sys-surface-default)] text-[var(--sys-fg-muted)] hover:text-[var(--sys-fg-primary)] transition-opacity ${
              isActive ? 'opacity-100' : ''
            }`}
          >
            <Edit2 className="w-3 h-3" />
          </button>
        )}
      </div>
    );
  };

  return (
    <aside
      id="sidebar-container"
      data-ui-v2="sidebar"
      className="h-full w-full bg-[var(--sys-surface-default)] text-[var(--sys-fg-secondary)] flex flex-col border-r border-[var(--sys-border-default)] select-none overflow-hidden"
    >
      {/* Top Brand Header (48px aligned with NavBar) */}
      <div
        className={`h-[48px] shrink-0 border-b border-[var(--sys-border-default)] flex items-center ${
          isCollapsed ? 'justify-center px-0' : 'px-3 gap-2.5'
        }`}
      >
        <div className="w-7 h-7 rounded-[4px] bg-[var(--sys-accent)] flex items-center justify-center text-[var(--fg-primary)] font-bold text-xs shrink-0">
          TS
        </div>
        {!isCollapsed && (
          <div className="min-w-0">
            <h1 className="type-control font-bold text-[var(--sys-fg-primary)] leading-tight truncate">
              TS PLATFORM
            </h1>
            <p className="text-xs text-[var(--sys-fg-muted)] leading-tight truncate">
              Technical Sales Workbench
            </p>
          </div>
        )}
      </div>

      {/* Scrollable Navigation Groups */}
      <nav className="flex-1 px-2 py-2.5 space-y-2.5 overflow-y-auto custom-scrollbar">
        {/* Group 1: 선가분석 */}
        <div className="rounded-[6px] border border-[var(--sys-border-default)] bg-[var(--sys-surface-subtle)] overflow-hidden">
          {!isCollapsed && (
            <button
              type="button"
              onClick={() => toggleGroup('ship_price_analysis')}
              title="선가분석 하위 탭 전체 펼치기/접기"
              className={`w-full flex items-center justify-between px-2.5 py-2 text-left transition-colors cursor-pointer ${
                isShipPriceActive
                  ? 'bg-accent-soft text-[var(--sys-fg-primary)]'
                  : 'hover:bg-[var(--sys-surface-subtle)] text-[var(--sys-fg-secondary)]'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <BarChart3
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isShipPriceActive
                      ? 'text-[var(--sys-accent)]'
                      : 'text-[var(--sys-fg-secondary)]'
                  }`}
                />
                <span className="type-caption text-[var(--sys-fg-primary)] truncate">
                  선가분석
                </span>
                <span className="num-cell text-xs text-[var(--sys-fg-muted)]">
                  · {shipPriceTabs.length + 1}
                </span>
              </div>
              {openGroups.ship_price_analysis ? (
                <ChevronDown className="w-3.5 h-3.5 text-[var(--sys-fg-muted)] shrink-0" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-[var(--sys-fg-muted)] shrink-0" />
              )}
            </button>
          )}

          {(openGroups.ship_price_analysis || isCollapsed) && (
            <div
              className={`p-1 space-y-0.5 ${
                !isCollapsed ? 'border-t border-[var(--sys-border-default)]' : ''
              }`}
            >
              {shipPriceTabs.map((tab, idx) => renderTabRow(tab, idx))}

              {/* PDF 문서 번역 */}
              <button
                type="button"
                onClick={() => onTabChange('pdf_split')}
                title="PDF 문서 번역"
                className={`group relative w-full flex items-center ${
                  isCollapsed
                    ? 'justify-center px-0 py-2'
                    : 'gap-2.5 pl-3 pr-2 py-1.5'
                } text-left rounded-[4px] transition-colors duration-120 cursor-pointer border ${
                  currentTab === 'pdf_split'
                    ? 'bg-[var(--sys-accent-soft)] text-[var(--sys-accent)] border-[color-mix(in_oklch,var(--sys-accent)_28%,var(--sys-border-default))] font-semibold'
                    : 'text-[var(--sys-fg-secondary)] border-transparent hover:bg-[var(--sys-surface-subtle)] hover:text-[var(--sys-fg-primary)]'
                }`}
              >
                {currentTab === 'pdf_split' && (
                  <span className="absolute left-0 top-1 bottom-1 w-[3px] rounded-r-full bg-[var(--sys-accent)]" />
                )}
                <FileText
                  className={`w-4 h-4 shrink-0 ${
                    currentTab === 'pdf_split'
                      ? 'text-[var(--sys-accent)]'
                      : 'text-[var(--sys-fg-secondary)] group-hover:text-[var(--sys-fg-primary)]'
                  }`}
                />
                {!isCollapsed && (
                  <span className="type-control truncate">PDF 문서 번역</span>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Group 2: 선장 */}
        <div className="rounded-[6px] border border-[var(--sys-border-default)] bg-[var(--sys-surface-subtle)] overflow-hidden">
          {!isCollapsed && (
            <button
              type="button"
              onClick={() => toggleGroup('outfitting')}
              title="선장 하위 탭 전체 펼치기/접기"
              className={`w-full flex items-center justify-between px-2.5 py-2 text-left transition-colors cursor-pointer ${
                isOutfittingActive
                  ? 'bg-accent-soft text-[var(--sys-fg-primary)]'
                  : 'hover:bg-[var(--sys-surface-subtle)] text-[var(--sys-fg-secondary)]'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Anchor
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isOutfittingActive
                      ? 'text-[var(--sys-accent)]'
                      : 'text-[var(--sys-fg-secondary)]'
                  }`}
                />
                <span className="type-caption text-[var(--sys-fg-primary)] truncate">
                  선장
                </span>
                <span className="num-cell text-xs text-[var(--sys-fg-muted)]">
                  · {outfittingTabs.length}
                </span>
              </div>
              {openGroups.outfitting ? (
                <ChevronDown className="w-3.5 h-3.5 text-[var(--sys-fg-muted)] shrink-0" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-[var(--sys-fg-muted)] shrink-0" />
              )}
            </button>
          )}

          {(openGroups.outfitting || isCollapsed) && (
            <div
              className={`p-1 space-y-0.5 ${
                !isCollapsed ? 'border-t border-[var(--sys-border-default)]' : ''
              }`}
            >
              {outfittingTabs.map((tab, idx) => renderTabRow(tab, idx))}
            </div>
          )}
        </div>

        {/* Group 3: 게시판 (요청) */}
        <div className="pt-1 border-t border-[var(--sys-border-default)]">
          <button
            type="button"
            onClick={() => onTabChange('board_menu')}
            title="게시판 (요청)"
            className={`group relative w-full flex items-center ${
              isCollapsed ? 'justify-center px-0 py-2' : 'gap-2.5 px-3 py-1.5'
            } text-left rounded-[4px] transition-colors duration-120 cursor-pointer border ${
              currentTab === 'board_menu'
                ? 'bg-[var(--sys-accent-soft)] text-[var(--sys-accent)] border-[color-mix(in_oklch,var(--sys-accent)_28%,var(--sys-border-default))] font-semibold'
                : 'text-[var(--sys-fg-secondary)] border-transparent hover:bg-[var(--sys-surface-subtle)] hover:text-[var(--sys-fg-primary)]'
            }`}
          >
            {currentTab === 'board_menu' && (
              <span className="absolute left-0 top-1 bottom-1 w-[3px] rounded-r-full bg-[var(--sys-accent)]" />
            )}
            <MessageSquarePlus
              className={`w-4 h-4 shrink-0 ${
                currentTab === 'board_menu'
                  ? 'text-[var(--sys-accent)]'
                  : 'text-[var(--sys-fg-secondary)] group-hover:text-[var(--sys-fg-primary)]'
              }`}
            />
            {!isCollapsed && (
              <span className="type-control truncate">게시판 (요청)</span>
            )}
          </button>
        </div>
      </nav>

      {/* Bottom Footer: System Settings & File I/O Controls */}
      <div className="p-2 mt-auto border-t border-[var(--sys-border-default)] bg-[var(--sys-surface-subtle)] space-y-1.5">
        {/* 환경 설정 */}
        <button
          type="button"
          onClick={() => onTabChange('settings_menu')}
          title="시스템 및 서버 데이터 경로 설정"
          className={`w-full h-[30px] flex items-center ${
            isCollapsed ? 'justify-center px-0' : 'justify-start gap-2 px-2.5'
          } rounded-[4px] type-control transition-colors cursor-pointer border ${
            currentTab === 'settings_menu'
              ? 'bg-[var(--sys-accent-soft)] text-[var(--sys-accent)] border-[color-mix(in_oklch,var(--sys-accent)_28%,var(--sys-border-default))] font-semibold'
              : 'bg-[var(--sys-surface-default)] text-[var(--sys-fg-primary)] border-[var(--sys-border-default)] hover:border-[var(--sys-border-strong)]'
          }`}
        >
          <Settings className="w-3.5 h-3.5 shrink-0" />
          {!isCollapsed && <span className="truncate">환경 설정</span>}
        </button>

        {/* 로컬 저장 / 파일 열기 */}
        <div className={isCollapsed ? 'flex flex-col gap-1' : 'grid grid-cols-2 gap-1'}>
          <button
            type="button"
            onClick={() => {
              // @ts-ignore
              if (window.__TAURI_INTERNALS__ || window.__TAURI_IPC__ || window.__TAURI__) {
                onTauriSave?.();
              } else {
                alert('이 기능은 데스크톱 앱(Tauri) 환경에서만 작동합니다. 웹 브라우저에서는 사용할 수 없습니다.');
              }
            }}
            title="로컬 PC에 데이터 저장 (Tauri Dialog)"
            className="h-[28px] px-2 rounded-[4px] bg-[var(--sys-surface-default)] border border-[var(--sys-border-default)] hover:border-[var(--sys-border-strong)] text-[var(--sys-fg-primary)] type-control flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 text-[var(--sys-fg-secondary)] shrink-0" />
            {!isCollapsed && <span className="truncate">로컬 저장</span>}
          </button>

          <button
            type="button"
            onClick={() => {
              // @ts-ignore
              if (window.__TAURI_INTERNALS__ || window.__TAURI_IPC__ || window.__TAURI__) {
                onTauriOpen?.();
              } else {
                alert('이 기능은 데스크톱 앱(Tauri) 환경에서만 작동합니다. 웹 브라우저에서는 사용할 수 없습니다.');
              }
            }}
            title="로컬 PC에서 데이터 불러오기 (Tauri Dialog)"
            className="h-[28px] px-2 rounded-[4px] bg-[var(--sys-surface-default)] border border-[var(--sys-border-default)] hover:border-[var(--sys-border-strong)] text-[var(--sys-fg-primary)] type-control flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-[var(--sys-fg-secondary)] shrink-0" />
            {!isCollapsed && <span className="truncate">파일 열기</span>}
          </button>
        </div>

        {/* 단일 HTML 내보내기 */}
        <button
          type="button"
          onClick={onExportHtml}
          disabled={isExportingHtml}
          title="현재 데이터를 단일 HTML로 내보내기"
          className="w-full h-[28px] px-2 rounded-[4px] bg-[var(--sys-surface-default)] border border-[var(--sys-border-default)] hover:border-[var(--sys-border-strong)] text-[var(--sys-fg-secondary)] hover:text-[var(--sys-fg-primary)] type-control flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isExportingHtml ? (
            <div className="w-3.5 h-3.5 border-2 border-[var(--sys-border-strong)] border-t-[var(--sys-accent)] rounded-full animate-spin shrink-0" />
          ) : (
            <Download className="w-3.5 h-3.5 shrink-0" />
          )}
          {!isCollapsed && (
            <span className="truncate">
              {isExportingHtml ? '내보내는 중...' : 'HTML 내보내기'}
            </span>
          )}
        </button>
      </div>
    </aside>
  );
}
