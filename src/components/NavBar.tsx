/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from "react";
import { ToggleLeft, ToggleRight, Server, 
  Menu,
  Bell,
  HelpCircle,
  Settings,
  User,
  LogOut,
  Lock,
  CheckCircle,
  Edit2,
  Minus,
  Maximize2,
  X,
  Sun,
  Moon,
} from "lucide-react";

import { Assignee } from "../types";

interface NavBarProps {
  translationQueueCount?: number;
  isAutoTranslate: boolean;
  setIsAutoTranslate: (val: boolean) => void;
  ollamaStatus: 'checking' | 'online' | 'offline' | 'web';
  activeUserCount?: number;
  currentUser?: Assignee;
  onActiveUsersClick?: () => void;
  appName?: string;
  onAppNameChange?: (name: string) => void;
  onOpenLockManager?: () => void;
  isSidebarOpen?: boolean;
  onToggleSidebar?: () => void;
  syncStatus?: 'synced' | 'saving' | 'offline_local' | 'conflict';
  dbPath?: string;
  onOpenSaveReceipt?: () => void;
  hasUnsavedServerChanges?: boolean;
  onOpenServerSaveDebugger?: () => void;
  onForceSaveQuick?: () => void;
}

export default function NavBar({
  appName = "Technical sales management",
  onAppNameChange,
  onOpenLockManager,
  activeUserCount = 1,
  currentUser,
  onActiveUsersClick,
  isAutoTranslate = false,
  setIsAutoTranslate = () => {},
  ollamaStatus = "web",
  translationQueueCount = 0,
  isSidebarOpen = true,
  onToggleSidebar,
  syncStatus = "synced",
  dbPath = "",
  onOpenSaveReceipt,
  hasUnsavedServerChanges = false,
  onOpenServerSaveDebugger,
  onForceSaveQuick,
}: NavBarProps) {
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [tempTitle, setTempTitle] = useState(appName);
  const [isLightMode, setIsLightMode] = useState(false);
  const titleInputRef = useRef<HTMLInputElement>(null);

  const toggleProfile = () => setShowProfileMenu((prev) => !prev);
  const toggleTheme = () => setIsLightMode((prev) => !prev);

  useEffect(() => {
    if (isLightMode) {
      document.documentElement.classList.add("light-theme");
    } else {
      document.documentElement.classList.remove("light-theme");
    }
  }, [isLightMode]);

  // Sync tempTitle with appName when not editing
  useEffect(() => {
    if (!isEditingTitle) setTempTitle(appName);
  }, [appName, isEditingTitle]);

  useEffect(() => {
    if (isEditingTitle && titleInputRef.current) {
      titleInputRef.current.focus();
    }
  }, [isEditingTitle]);

  const handleTitleSubmit = () => {
    setIsEditingTitle(false);
    if (tempTitle.trim() && onAppNameChange) {
      onAppNameChange(tempTitle.trim());
    } else {
      setTempTitle(appName); // revert on empty
    }
  };

  const handleTitleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleTitleSubmit();
    if (e.key === "Escape") {
      setIsEditingTitle(false);
      setTempTitle(appName);
    }
  };

  const handleWindowControl = async (
    action: "minimize" | "maximize" | "close",
  ) => {
    // @ts-ignore
    if (window.__TAURI_INTERNALS__ || window.__TAURI_IPC__) {
      try {
        // @ts-ignore
        const { invoke } = await import("@tauri-apps/api/core");
        if (action === "close") {
          await invoke("exit_app");
          return;
        }
        if (action === "maximize") {
          try {
            await invoke("toggle_window_maximize_work_area");
            return;
          } catch {
            // Fallback to @tauri-apps/api/window if custom command fails
          }
        }

        // @ts-ignore
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        const appWindow = getCurrentWindow();
        if (action === "minimize") {
          await appWindow.minimize();
        } else if (action === "maximize") {
          await appWindow.setFullscreen(false);
          await appWindow.toggleMaximize();
        }
      } catch (e) {
        console.error("Window control error:", e);
      }
    } else if (action === "maximize") {
      // Browser fallback: toggle document fullscreen if double-clicked in browser
      try {
        if (!document.fullscreenElement) {
          await document.documentElement.requestFullscreen?.();
        } else {
          await document.exitFullscreen?.();
        }
      } catch {}
    }
  };

  const handleTopBarDoubleClick = (e: React.MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    // 버튼, 입력창, 드롭다운 등 인터랙티브 요소 위에서 더블클릭한 경우는 무시
    if (
      target.closest("button") ||
      target.closest("input") ||
      target.closest("select") ||
      target.closest("textarea") ||
      target.closest("a") ||
      target.closest('[role="button"]')
    ) {
      return;
    }
    e.preventDefault();
    handleWindowControl("maximize");
  };

  return (
    <header
      id="top-navbar"
      onDoubleClick={handleTopBarDoubleClick}
      title="빈 영역 더블클릭 시 화면 최대화 / 일부 축소 전환 (작업표시줄 유지)"
      className="bg-brand-surface border-b border-brand-outline-variant flex justify-between items-center h-13 pr-4 pl-3 shrink-0 z-[99] select-none"
      style={{ WebkitAppRegion: "drag" } as any} // Allow window dragging on navbar
    >
      {/* Left: Sidebar Toggle, App Title & Live NAS Verification Badge */}
      <div
        className="flex items-center gap-2.5 min-w-0"
        style={{ WebkitAppRegion: "no-drag" } as any}
      >
        <button
          onClick={onToggleSidebar}
          className="p-1.5 rounded-lg hover:bg-brand-surface-high text-brand-on-surface-variant hover:text-brand-on-surface transition-colors cursor-pointer"
          title={isSidebarOpen ? "좌측 메뉴 사이드바 접기 (화면 넓게 쓰기)" : "좌측 메뉴 사이드바 펼치기"}
        >
          <Menu className="w-5 h-5" />
        </button>
        {isEditingTitle ? (
          <input
            ref={titleInputRef}
            type="text"
            value={tempTitle}
            onChange={(e) => setTempTitle(e.target.value)}
            onBlur={handleTitleSubmit}
            onKeyDown={handleTitleKeyDown}
            className="text-sm font-bold text-brand-on-surface bg-brand-surface-high border border-brand-primary rounded px-2 py-0.5 focus:outline-none focus:ring-1 focus:ring-brand-primary min-w-[180px]"
          />
        ) : (
          <h2
            className="text-sm sm:text-base font-bold text-brand-on-surface tracking-tight cursor-pointer hover:bg-brand-surface-high rounded py-0.5 px-1.5 transition-colors flex items-center gap-1.5 group truncate"
            onClick={() => setIsEditingTitle(true)}
            title="클릭하여 시스템 타이틀 수정"
          >
            <span className="truncate">{appName}</span>
            <Edit2 className="w-3.5 h-3.5 text-brand-on-surface-variant opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
          </h2>
        )}

        <div className="h-4 w-px bg-brand-outline-variant/60 mx-0.5 hidden md:block" />

        {/* 실시간 서버(NAS) 연결 및 델타 동기화 상태 배지 */}
        <button
          type="button"
          className={`hidden md:inline-flex focus:outline-none focus:ring-2 focus:ring-brand-primary items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border cursor-pointer transition-colors shadow-2xs shrink-0 ${
            hasUnsavedServerChanges
              ? "bg-rose-600 text-white border-rose-400 hover:bg-rose-500 animate-pulse shadow-md shadow-rose-950/60"
              : syncStatus === "synced"
              ? "bg-brand-success-container/30 text-brand-success border-brand-success/40 hover:bg-brand-success-container/50"
              : syncStatus === "saving"
              ? "bg-amber-500/20 text-amber-400 border-amber-500/40 hover:bg-amber-500/30"
              : syncStatus === "conflict"
              ? "bg-orange-500/20 text-orange-400 border-orange-500/40 hover:bg-orange-500/30"
              : "bg-rose-500/20 text-rose-400 border-rose-500/40 hover:bg-rose-500/30"
          }`}
          onClick={(e) => {
            e.stopPropagation();
            if (hasUnsavedServerChanges && onOpenServerSaveDebugger) {
              onOpenServerSaveDebugger();
            } else if (onOpenSaveReceipt) {
              onOpenSaveReceipt();
            } else {
              onActiveUsersClick?.();
            }
          }}
          title={`저장 경로: ${dbPath || "기본 데이터베이스"}\n클릭하여 서버 저장 검증소 또는 디버그 콘솔 열기`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              hasUnsavedServerChanges
                ? "bg-white animate-ping"
                : syncStatus === "synced"
                ? "bg-brand-success animate-pulse"
                : syncStatus === "saving"
                ? "bg-amber-400 animate-spin"
                : syncStatus === "conflict"
                ? "bg-orange-400 animate-pulse"
                : "bg-rose-400"
            }`}
          ></span>
          {hasUnsavedServerChanges
            ? "🚨 경고: 서버.JSON 미저장! (클릭하여 강제저장)"
            : syncStatus === "synced"
            ? `🟢 NAS 실물 검증됨 (${activeUserCount}명 접속)`
            : syncStatus === "saving"
            ? "🟡 NAS 델타 기록·검증 중..."
            : syncStatus === "conflict"
            ? "🟠 셀 충돌 감지 (자동 병합)"
            : "⚠️ 서버 미저장 (재시도 대기)"}
        </button>

        {/* 서버 저장 디버그 및 수동 강제 저장 직통 버튼 */}
        {onOpenServerSaveDebugger && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenServerSaveDebugger();
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer transition-all shrink-0 ${
              hasUnsavedServerChanges
                ? "bg-amber-500 text-slate-950 border-amber-300 hover:bg-amber-400 shadow-sm"
                : "bg-brand-surface-high text-brand-on-surface hover:bg-brand-primary/15 border-brand-outline-variant hover:border-brand-primary/50"
            }`}
            title="서버(JSON) 저장 상태 7단계 정밀 진단 및 수동 강제 저장(Force Save) 콘솔 열기"
          >
            <span>🛠️ 서버저장 디버그 · 강제저장</span>
          </button>
        )}
      </div>

      {/* Right: Functional Clusters */}
      <div
        className="flex items-center gap-2.5 text-brand-on-surface-variant relative shrink-0"
        style={{ WebkitAppRegion: "no-drag" } as any}
      >
        {/* [Cluster 1: 협업 작업자 & 셀 잠금 관리] */}
        <div className="hidden sm:flex items-center gap-1.5 border-r border-brand-outline-variant/60 pr-2.5">
          {currentUser && (
            <button
              type="button"
              onClick={onActiveUsersClick}
              className="flex items-center gap-1.5 text-xs font-semibold text-brand-primary px-2.5 py-1 rounded-full bg-brand-primary/10 hover:bg-brand-primary/20 border border-brand-primary/25 transition-colors cursor-pointer"
              title="클릭하여 현재 동시 접속 중인 사용자 목록 확인"
            >
              <User className="w-3.5 h-3.5" />
              <span>{currentUser.name}</span>
            </button>
          )}
          <button
            onClick={onOpenLockManager}
            className="h-7 px-2 rounded-lg bg-brand-surface-high border border-brand-outline-variant hover:border-brand-primary hover:text-brand-on-surface transition-all duration-200 flex items-center justify-center gap-1 text-xs font-medium text-brand-on-surface-variant cursor-pointer"
            title="다중 사용자 셀 잠금(Item Lock) 현황 확인 및 강제 잠금 해제 관리자"
          >
            <Lock className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden lg:inline">잠금관리</span>
          </button>
        </div>

        {/* [Cluster 2: 로컬 AI / 자동 번역 상태] */}
        <div className="flex items-center gap-2 border-r border-brand-outline-variant/60 pr-2.5 py-0.5">
          <div
            className="flex items-center gap-1 text-[11px] font-medium px-1.5 py-0.5 rounded bg-brand-surface-high/60 border border-brand-outline-variant/50"
            title={ollamaStatus === "online" ? "로컬 LLM(Ollama/LM Studio) 서버 연결됨" : "로컬 LLM 서버 오프라인 (AI 키워드/번역 사용 시 연결 필요)"}
          >
            <Server className="w-3 h-3 text-brand-on-surface-variant" />
            {ollamaStatus === "online" ? (
              <span className="text-brand-success flex items-center gap-1 font-mono font-bold">
                <span className="w-1.5 h-1.5 rounded-full bg-brand-success" />
                LLM ON
              </span>
            ) : (
              <span className="text-brand-on-surface-variant flex items-center gap-1 font-mono">
                <span className="w-1.5 h-1.5 rounded-full bg-zinc-500" />
                LLM OFF
              </span>
            )}
          </div>
          <button
            onClick={() => {
              if (ollamaStatus !== "online") {
                alert("로컬 LLM(LM Studio 등)이 구축된 사용자만 자동 번역 기능을 사용할 수 있습니다. 현재 로컬 모델이 연결되어 있지 않아 작업이 제한됩니다.");
                return;
              }
              setIsAutoTranslate(!isAutoTranslate);
            }}
            disabled={ollamaStatus !== "online"}
            className={`flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-lg border transition-colors ${
              isAutoTranslate
                ? "bg-brand-primary/20 text-brand-primary border-brand-primary/40"
                : "bg-brand-surface-high text-brand-on-surface-variant border-brand-outline-variant hover:bg-brand-surface-highest"
            } ${ollamaStatus !== "online" ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
            title={ollamaStatus !== "online" ? "로컬 LLM이 연결되지 않아 자동 번역을 사용할 수 없습니다." : "자동 번역 모드 (켜짐 상태일 때 셀 편집 후 번역 자동 실행)"}
          >
            {isAutoTranslate ? <ToggleRight className="w-3.5 h-3.5" /> : <ToggleLeft className="w-3.5 h-3.5" />}
            <span className="hidden xl:inline">
              {isAutoTranslate ? (translationQueueCount > 0 ? `번역 대기 ${translationQueueCount}건` : "자동번역 켜짐") : "자동번역"}
            </span>
          </button>
        </div>

        {/* [Cluster 3: 테마 전환 & 프로필] */}
        <button
          onClick={toggleTheme}
          className="w-7 h-7 rounded-lg bg-brand-surface-high border border-brand-outline-variant hover:border-brand-primary transition-all duration-200 flex items-center justify-center text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer"
          title={isLightMode ? "다크 모드로 전환 (어두운 화면)" : "라이트 모드로 전환 (밝은 화면)"}
        >
          {isLightMode ? (
            <Moon className="w-3.5 h-3.5" />
          ) : (
            <Sun className="w-3.5 h-3.5" />
          )}
        </button>

        {/* Manager Avatar Dropdown */}
        <div className="relative pr-2 border-r border-brand-outline-variant/60">
          <div
            id="avatar-trigger"
            onClick={toggleProfile}
            className="w-7 h-7 rounded-full bg-brand-surface-high border border-brand-outline-variant cursor-pointer hover:border-brand-primary transition-all duration-200 flex items-center justify-center text-brand-on-surface-variant"
            title="관리자 계정 정보"
          >
            <User className="w-4 h-4" />
          </div>

          {/* Profile Menu Dropdown */}
          {showProfileMenu && (
            <div className="absolute right-0 mt-2 w-48 bg-brand-surface-high border border-brand-outline-variant rounded-xl shadow-xl py-2 z-50 animate-fade-slide-up">
              <div className="px-4 py-2 border-b border-brand-outline-variant">
                <p className="text-xs font-semibold text-brand-on-surface">
                  종합관리자
                </p>
                <p className="text-[10px] text-brand-on-surface-variant truncate">
                  naomao84@gmail.com
                </p>
              </div>
              <button className="w-full text-left px-4 py-2 hover:bg-brand-surface text-xs text-brand-on-surface flex items-center gap-2 cursor-pointer transition-colors border-t border-brand-outline-variant mt-1.5 pt-2">
                <LogOut className="w-4 h-4 opacity-75" /> 로그아웃
              </button>
            </div>
          )}
        </div>

        {/* Window Controls (Tauri only rendering is ideal, but we'll show them) */}
        <div className="flex items-center">
          <button
            onClick={() => handleWindowControl("minimize")}
            className="w-9 h-9 flex items-center justify-center hover:bg-brand-surface-high text-brand-on-surface-variant hover:text-brand-on-surface transition-colors cursor-pointer"
            title="최소화"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            onClick={() => handleWindowControl("maximize")}
            className="w-9 h-9 flex items-center justify-center hover:bg-brand-surface-high text-brand-on-surface-variant hover:text-brand-on-surface transition-colors cursor-pointer"
            title="최대화/복원"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
          <button
            onClick={() => handleWindowControl("close")}
            className="w-9 h-9 flex items-center justify-center hover:bg-brand-error hover:text-white text-brand-on-surface-variant transition-colors cursor-pointer"
            title="닫기"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
