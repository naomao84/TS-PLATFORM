/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from "react";
import {
  BarChart3,
  Clock,
  Settings,
  HelpCircle,
  Bell,
  Shield,
  User,
  Edit2,
  Check,
  X,
  ClipboardList,
  Compass,
  Table,
  Calendar,
  PieChart,
  Boxes,
  Package,
  DollarSign,
  Scale,
  Ship,
  ChevronDown,
  ChevronRight,
  Contact,
  Anchor,
  PhoneCall,
  Users,
} from "lucide-react";
import { TabItem } from "../App";

interface SidebarProps {
  currentTab: string;
  tabs: TabItem[];
  onTabChange: (tabId: string) => void;
  onTabRename: (tabId: string, newLabel: string) => void;
  onExportHtml?: () => void;
  isExportingHtml?: boolean;
  onTauriSave?: () => void;
  onTauriOpen?: () => void;
}

const IconMap: Record<string, any> = {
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

export default function Sidebar({
  currentTab,
  tabs,
  onTabChange,
  onTabRename,
  onExportHtml,
  isExportingHtml,
  onTauriSave,
  onTauriOpen,
}: SidebarProps) {
  const [editingTabId, setEditingTabId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState("");
  const editInputRef = useRef<HTMLInputElement>(null);

  const [openGroups, setOpenGroups] = useState<{
    ship_price_analysis: boolean;
    outfitting: boolean;
  }>(() => {
    try {
      const saved = localStorage.getItem("sidebar_accordion_groups_v1");
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          ship_price_analysis: parsed.ship_price_analysis !== false,
          outfitting: parsed.outfitting !== false,
        };
      }
    } catch {}
    return {
      ship_price_analysis: true,
      outfitting: true,
    };
  });

  const toggleGroup = (groupKey: "ship_price_analysis" | "outfitting") => {
    setOpenGroups((prev) => {
      const next = { ...prev, [groupKey]: !prev[groupKey] };
      try {
        localStorage.setItem("sidebar_accordion_groups_v1", JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  useEffect(() => {
    if (editingTabId && editInputRef.current) {
      editInputRef.current.focus();
    }
  }, [editingTabId]);

  const handleEditClick = (e: React.MouseEvent, tab: TabItem) => {
    e.stopPropagation();
    setEditingTabId(tab.id);
    setEditingLabel(tab.sidebarLabel);
  };

  const handleEditSubmit = () => {
    if (editingTabId && editingLabel.trim()) {
      onTabRename(editingTabId, editingLabel.trim());
    }
    setEditingTabId(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleEditSubmit();
    if (e.key === "Escape") setEditingTabId(null);
  };

  const shipPriceTabs = tabs.filter(
    (t) => t.groupId !== "outfitting" && t.id !== "outfitting_contacts"
  );
  const outfittingTabs = tabs.filter(
    (t) => t.groupId === "outfitting" || t.id === "outfitting_contacts"
  );

  const isShipPriceActive =
    currentTab === "pdf_split" || shipPriceTabs.some((t) => t.id === currentTab);
  const isOutfittingActive = outfittingTabs.some((t) => t.id === currentTab);

  const renderTabItem = (item: TabItem, idx: number) => {
    const IconComponent = IconMap[item.iconName || "BarChart3"] || BarChart3;
    const isActive = currentTab === item.id;
    const isEditing = editingTabId === item.id;

    return (
      <div
        key={`${item.id}-${idx}`}
        id={`sidebar-item-${item.id}`}
        onClick={() => {
          if (!isEditing) onTabChange(item.id);
        }}
        className={`group w-full flex items-center justify-between pl-4 pr-2.5 py-2 text-left rounded-lg transition-all duration-150 cursor-pointer border ${
          isActive
            ? "bg-brand-surface-high text-brand-on-surface border-brand-primary/60 font-semibold shadow-2xs"
            : "text-brand-on-surface-variant border-transparent hover:bg-brand-surface hover:text-brand-on-surface"
        }`}
      >
        <div className="flex items-center gap-2.5 flex-1 min-w-0">
          <IconComponent
            className={`w-[16px] h-[16px] shrink-0 ${
              isActive
                ? "text-brand-primary"
                : "text-brand-on-surface-variant opacity-75"
            }`}
          />
          {isEditing ? (
            <input
              ref={editInputRef}
              value={editingLabel}
              onChange={(e) => setEditingLabel(e.target.value)}
              onBlur={handleEditSubmit}
              onKeyDown={handleKeyDown}
              onClick={(e) => e.stopPropagation()}
              className="hidden lg:block flex-1 bg-brand-surface-lowest text-brand-on-surface text-[12.5px] px-1.5 py-0.5 rounded outline-none border border-brand-primary min-w-0"
            />
          ) : (
            <span className="hidden lg:block text-[12.5px] truncate">
              {item.sidebarLabel}
            </span>
          )}
        </div>

        {!isEditing && (
          <button
            onClick={(e) => handleEditClick(e, item)}
            className={`hidden lg:block shrink-0 ml-1.5 p-1 rounded-md opacity-0 group-hover:opacity-100 hover:bg-brand-surface-highest transition-opacity ${
              isActive ? "opacity-100 text-brand-on-surface" : ""
            }`}
            title="이름 변경"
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
      className="h-full w-full bg-brand-surface-low text-brand-on-surface-variant flex flex-col border-r border-brand-outline-variant"
    >
      {/* Platform Branding */}
      <div className="px-3 lg:px-5 py-5 mb-2 flex flex-col items-center lg:items-start gap-2 border-b border-brand-outline-variant">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded bg-brand-primary flex items-center justify-center text-brand-on-primary font-bold shrink-0">
            TS
          </div>
          <div className="hidden lg:block">
            <h1 className="text-[14px] text-brand-on-surface font-semibold leading-tight truncate max-w-[140px]">
              TS PLATFORM WORKSPACE
            </h1>
            <p className="text-[10px] text-brand-on-surface-variant truncate max-w-[140px]">
              technical sales management
            </p>
          </div>
        </div>
      </div>

      {/* Navigation Links with Collapsible Main Groups */}
      <nav className="flex-1 px-2.5 space-y-2 overflow-y-auto py-1">
        {/* 1. 메인 그룹: 선가분석 */}
        <div className="rounded-xl border border-brand-outline-variant/60 bg-brand-surface-lowest/40 overflow-hidden">
          <button
            type="button"
            onClick={() => toggleGroup("ship_price_analysis")}
            className={`w-full flex items-center justify-between px-3 py-2.5 text-left transition-colors cursor-pointer ${
              isShipPriceActive
                ? "bg-brand-primary/10 text-brand-on-surface"
                : "hover:bg-brand-surface text-brand-on-surface-variant"
            }`}
            title="선가분석 하위 탭 전체 펼치기/접기"
          >
            <div className="flex items-center gap-2 min-w-0">
              <BarChart3
                className={`w-4 h-4 shrink-0 ${
                  isShipPriceActive ? "text-brand-primary" : "text-brand-on-surface-variant"
                }`}
              />
              <span className="hidden lg:inline text-[13px] font-bold tracking-tight text-brand-on-surface truncate">
                선가분석
              </span>
              <span className="hidden lg:inline text-[11px] font-mono tabular-nums text-brand-on-surface-variant/70">
                · {shipPriceTabs.length + 1}
              </span>
            </div>
            <div className="flex items-center shrink-0">
              {openGroups.ship_price_analysis ? (
                <ChevronDown className="w-4 h-4 text-brand-on-surface-variant" />
              ) : (
                <ChevronRight className="w-4 h-4 text-brand-on-surface-variant" />
              )}
            </div>
          </button>

          {openGroups.ship_price_analysis && (
            <div className="px-1.5 pb-2 pt-1 space-y-0.5 border-t border-brand-outline-variant/40">
              {shipPriceTabs.map((item, idx) => renderTabItem(item, idx))}

              {/* PDF Split Tab inside 선가분석 group */}
              <button
                type="button"
                onClick={() => onTabChange("pdf_split")}
                className={`group w-full flex items-center gap-2.5 pl-4 pr-2.5 py-2 text-left rounded-lg transition-all duration-150 cursor-pointer border ${
                  currentTab === "pdf_split"
                    ? "bg-brand-surface-high text-brand-on-surface border-brand-primary/60 font-semibold shadow-2xs"
                    : "text-brand-on-surface-variant border-transparent hover:bg-brand-surface hover:text-brand-on-surface"
                }`}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={`shrink-0 ${
                    currentTab === "pdf_split"
                      ? "text-brand-primary"
                      : "text-brand-on-surface-variant opacity-75"
                  }`}
                >
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                  <polyline points="14 2 14 8 20 8"></polyline>
                  <line x1="16" y1="13" x2="8" y2="13"></line>
                  <line x1="16" y1="17" x2="8" y2="17"></line>
                  <polyline points="10 9 9 9 8 9"></polyline>
                </svg>
                <span className="hidden lg:block text-[12.5px] truncate">
                  PDF 문서 번역
                </span>
              </button>
            </div>
          )}
        </div>

        {/* 2. 신규 메인 그룹: 선장 */}
        <div className="rounded-xl border border-brand-outline-variant/60 bg-brand-surface-lowest/40 overflow-hidden">
          <button
            type="button"
            onClick={() => toggleGroup("outfitting")}
            className={`w-full flex items-center justify-between px-3 py-2.5 text-left transition-colors cursor-pointer ${
              isOutfittingActive
                ? "bg-brand-primary/10 text-brand-on-surface"
                : "hover:bg-brand-surface text-brand-on-surface-variant"
            }`}
            title="선장 하위 탭 전체 펼치기/접기"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Anchor
                className={`w-4 h-4 shrink-0 ${
                  isOutfittingActive ? "text-brand-primary" : "text-brand-on-surface-variant"
                }`}
              />
              <span className="hidden lg:inline text-[13px] font-bold tracking-tight text-brand-on-surface truncate">
                선장
              </span>
              <span className="hidden lg:inline text-[11px] font-mono tabular-nums text-brand-on-surface-variant/70">
                · {outfittingTabs.length}
              </span>
            </div>
            <div className="flex items-center shrink-0">
              {openGroups.outfitting ? (
                <ChevronDown className="w-4 h-4 text-brand-on-surface-variant" />
              ) : (
                <ChevronRight className="w-4 h-4 text-brand-on-surface-variant" />
              )}
            </div>
          </button>

          {openGroups.outfitting && (
            <div className="px-1.5 pb-2 pt-1 space-y-0.5 border-t border-brand-outline-variant/40">
              {outfittingTabs.map((item, idx) => renderTabItem(item, idx))}
            </div>
          )}
        </div>

        {/* 공통 메뉴: 게시판 (요청) */}
        <div className="pt-1 border-t border-brand-outline-variant/40">
          <button
            type="button"
            onClick={() => onTabChange("board_menu")}
            className={`group w-full flex items-center gap-2.5 px-3 py-2 text-left rounded-lg transition-all duration-150 cursor-pointer border ${
              currentTab === "board_menu"
                ? "bg-brand-surface-high text-brand-on-surface border-brand-primary/60 font-semibold"
                : "text-brand-on-surface-variant border-transparent hover:bg-brand-surface hover:text-brand-on-surface"
            }`}
          >
            <ClipboardList
              className={`w-[17px] h-[17px] shrink-0 ${
                currentTab === "board_menu"
                  ? "text-brand-primary"
                  : "text-brand-on-surface-variant opacity-75"
              }`}
            />
            <span className="hidden lg:block text-[13px] truncate">
              게시판 (요청)
            </span>
          </button>
        </div>
      </nav>

      {/* Sidebar Footer */}
      <div className="px-4 py-4 mt-auto border-t border-brand-outline-variant bg-brand-surface-lowest space-y-2">
        <div className="flex items-center gap-2 mb-3">
          <div className="relative">
            <div className="w-8 h-8 rounded-full border border-brand-outline-variant shrink-0 bg-brand-surface flex items-center justify-center text-brand-on-surface-variant">
              <User className="w-5 h-5" />
            </div>
            <span className="absolute bottom-0 right-0 w-2 h-2 rounded-full bg-brand-success ring-1 ring-brand-surface-lowest"></span>
          </div>
          <div className="hidden lg:block overflow-hidden flex-1">
            <span className="block text-xs font-medium text-brand-on-surface truncate">
              Manager
            </span>
            <span className="block text-[10px] text-brand-on-surface-variant truncate opacity-70">
              Administrator
            </span>
          </div>
        </div>

        {/* Settings Tab (Fixed to Footer) */}
        <button
          onClick={() => onTabChange("settings_menu")}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-brand-surface text-brand-on-surface text-xs font-semibold rounded-lg transition-colors cursor-pointer border border-brand-outline-variant hover:bg-brand-primary hover:text-brand-on-primary group"
          title="환경 설정"
        >
          <Settings className="w-[14px] h-[14px] shrink-0" />
          <span className="hidden lg:inline">환경 설정</span>
        </button>

        {/* Native Data Actions - Always visible, but handles fallback if clicked on web */}
        <div className="pt-2 border-t border-brand-outline-variant space-y-2">
          <button
            onClick={() => {
              // @ts-ignore
              if (window.__TAURI_INTERNALS__ || window.__TAURI_IPC__ || window.__TAURI__) {
                if (onTauriSave) onTauriSave();
              } else {
                alert("이 기능은 데스크톱 앱(Tauri) 환경에서만 작동합니다. 웹 브라우저에서는 사용할 수 없습니다.");
              }
            }}
            className="w-full flex items-center justify-center lg:justify-start gap-2 px-3 py-2 bg-brand-surface text-brand-on-surface text-xs font-semibold rounded-lg transition-colors cursor-pointer border border-brand-outline-variant hover:bg-brand-primary hover:text-brand-on-primary group"
            title="로컬 PC에 데이터 저장 (Tauri Dialog)"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="shrink-0"
            >
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path>
              <polyline points="17 21 17 13 7 13 7 21"></polyline>
              <polyline points="7 3 7 8 15 8"></polyline>
            </svg>
            <span className="hidden lg:inline">로컬 저장 (Save)</span>
          </button>
          <button
            onClick={() => {
              // @ts-ignore
              if (window.__TAURI_INTERNALS__ || window.__TAURI_IPC__ || window.__TAURI__) {
                if (onTauriOpen) onTauriOpen();
              } else {
                alert("이 기능은 데스크톱 앱(Tauri) 환경에서만 작동합니다. 웹 브라우저에서는 사용할 수 없습니다.");
              }
            }}
            className="w-full flex items-center justify-center lg:justify-start gap-2 px-3 py-2 bg-brand-surface text-brand-on-surface text-xs font-semibold rounded-lg transition-colors cursor-pointer border border-brand-outline-variant hover:bg-brand-primary hover:text-brand-on-primary group"
            title="로컬 PC에서 데이터 불러오기 (Tauri Dialog)"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="shrink-0"
            >
              <path d="M3 15v4c0 1.1.9 2 2 2h14a2 2 0 0 0 2-2v-4M17 8l-5-5-5 5M12 3v12" />
            </svg>
            <span className="hidden lg:inline">파일 열기 (Open)</span>
          </button>
        </div>

        <button
          onClick={onExportHtml}
          disabled={isExportingHtml}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-brand-surface-high hover:bg-brand-primary hover:text-brand-on-primary text-brand-on-surface-variant text-xs font-semibold rounded-lg transition-colors cursor-pointer border border-brand-outline-variant group disabled:opacity-50 disabled:cursor-not-allowed"
          title="현재 데이터를 단일 HTML로 내보내기"
        >
          {isExportingHtml ? (
            <div className="w-3.5 h-3.5 border-2 border-brand-on-surface-variant/30 border-t-brand-primary rounded-full animate-spin shrink-0" />
          ) : (
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="opacity-70 group-hover:opacity-100 shrink-0"
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
          )}
          <span className="hidden lg:inline">
            {isExportingHtml ? "내보내는 중..." : "HTML 내보내기"}
          </span>
        </button>
      </div>
    </aside>
  );
}
