import React, { useState, useEffect, useRef } from 'react';
import {
  Menu,
  Edit2,
  User,
  Lock,
  Cpu,
  Languages,
  Sun,
  Moon,
  Minus,
  Square,
  X,
} from 'lucide-react';
import { Badge, Button, useDocumentDensity } from '../shared/ui';
import { isDocumentLightMode, syncDocumentTheme } from '../utils/themeColorAdapter';

export interface NavBarProps {
  appName?: string;
  onAppNameChange?: (newName: string) => void;
  onOpenLockManager?: () => void;
  activeUserCount?: number;
  currentUser?: { id: string; name: string; color: string } | null;
  onActiveUsersClick?: () => void;
  isAutoTranslate?: boolean;
  setIsAutoTranslate?: (val: boolean) => void;
  ollamaStatus?: 'checking' | 'online' | 'offline' | 'web';
  translationQueueCount?: number;
  isSidebarOpen?: boolean;
  onToggleSidebar?: () => void;
  syncStatus?: 'synced' | 'saving' | 'error' | 'conflict' | 'offline_local';
  dbPath?: string;
  onOpenSaveReceipt?: () => void;
  hasUnsavedServerChanges?: boolean;
  onOpenServerSaveDebugger?: () => void;
  onForceSaveQuick?: () => void;
}

export default function NavBar({
  appName = 'Technical sales management',
  onAppNameChange,
  onOpenLockManager,
  activeUserCount = 1,
  currentUser,
  onActiveUsersClick,
  isAutoTranslate = false,
  setIsAutoTranslate = () => {},
  ollamaStatus = 'web',
  translationQueueCount = 0,
  isSidebarOpen = true,
  onToggleSidebar,
  syncStatus = 'synced',
  dbPath = '',
  onOpenSaveReceipt,
  hasUnsavedServerChanges = false,
  onOpenServerSaveDebugger,
}: NavBarProps) {
  const [isEditingName, setIsEditingName] = useState(false);
  const [tempAppName, setTempAppName] = useState(appName);
  const [isLightMode, setIsLightMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('app_theme');
      if (saved === 'light' || saved === 'dark') return saved === 'light';
    } catch {}
    return isDocumentLightMode();
  });
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [density, setDensity] = useDocumentDensity();

  useEffect(() => {
    const targetTheme = isLightMode ? 'light' : 'dark';
    syncDocumentTheme(targetTheme);
    try {
      localStorage.setItem('app_theme', targetTheme);
      window.dispatchEvent(
        new CustomEvent('app-theme-change', { detail: { theme: targetTheme } })
      );
    } catch {}
  }, [isLightMode]);

  useEffect(() => {
    if (!isEditingName) {
      setTempAppName(appName);
    }
  }, [appName, isEditingName]);

  useEffect(() => {
    if (isEditingName && nameInputRef.current) {
      nameInputRef.current.focus();
    }
  }, [isEditingName]);

  const handleNameSave = () => {
    setIsEditingName(false);
    if (tempAppName.trim() && onAppNameChange) {
      onAppNameChange(tempAppName.trim());
    } else {
      setTempAppName(appName);
    }
  };

  const handleNameKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') handleNameSave();
    if (e.key === 'Escape') {
      setIsEditingName(false);
      setTempAppName(appName);
    }
  };

  const handleWindowControl = async (action: 'minimize' | 'maximize' | 'close') => {
    // @ts-ignore
    if (window.__TAURI_INTERNALS__ || window.__TAURI_IPC__) {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        if (action === 'close') {
          await invoke('exit_app');
          return;
        }
        if (action === 'maximize') {
          try {
            await invoke('toggle_window_maximize_work_area');
            return;
          } catch {}
        }
        const { getCurrentWindow } = await import('@tauri-apps/api/window');
        const appWindow = getCurrentWindow();
        if (action === 'minimize') {
          await appWindow.minimize();
        } else if (action === 'maximize') {
          await appWindow.setFullscreen(false);
          await appWindow.toggleMaximize();
        }
      } catch (err) {
        console.error('Window control error:', err);
      }
    } else if (action === 'maximize') {
      try {
        if (document.fullscreenElement) {
          await document.exitFullscreen?.();
        } else {
          await document.documentElement.requestFullscreen?.();
        }
      } catch {}
    }
  };

  const handleHeaderDoubleClick = (e: React.MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;
    if (
      target &&
      (target.closest('button') ||
        target.closest('input') ||
        target.closest('select') ||
        target.closest('textarea') ||
        target.closest('a') ||
        target.closest('[role="button"]'))
    ) {
      return;
    }
    e.preventDefault();
    handleWindowControl('maximize');
  };

  const getSyncBadgeMeta = () => {
    if (hasUnsavedServerChanges) {
      return {
        tone: 'danger' as const,
        label: `서버 미저장 (강제저장 클릭)`,
      };
    }
    if (syncStatus === 'synced') {
      return {
        tone: 'success' as const,
        label: `NAS 동기화됨 (${activeUserCount}명)`,
      };
    }
    if (syncStatus === 'saving') {
      return {
        tone: 'warning' as const,
        label: 'NAS 델타 기록 중...',
      };
    }
    if (syncStatus === 'conflict') {
      return {
        tone: 'warning' as const,
        label: '셀 충돌 감지 (자동 병합)',
      };
    }
    return {
      tone: 'danger' as const,
      label: '서버 미저장 (재시도 대기)',
    };
  };

  const syncMeta = getSyncBadgeMeta();

  return (
    <header
      id="top-navbar"
      data-ui-v2="navbar"
      onDoubleClick={handleHeaderDoubleClick}
      title="빈 영역 더블클릭 시 화면 최대화 / 일부 축소 전환 (작업표시줄 유지)"
      className="h-[48px] px-3 bg-[var(--sys-surface-default)] border-b border-[var(--sys-border-default)] flex justify-between items-center shrink-0 z-[99] select-none"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      {/* Left: Sidebar Toggle + App Title */}
      <div
        className="flex items-center gap-2 min-w-0"
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      >
        <Button
          variant="ghost"
          size="sm"
          onClick={onToggleSidebar}
          title={
            isSidebarOpen
              ? '좌측 메뉴 사이드바 접기 (56px 아이콘 모드)'
              : '좌측 메뉴 사이드바 펼치기 (220px)'
          }
          className="!px-1.5"
        >
          <Menu className="w-4 h-4" />
        </Button>

        {isEditingName ? (
          <input
            ref={nameInputRef}
            type="text"
            value={tempAppName}
            onChange={(e) => setTempAppName(e.target.value)}
            onBlur={handleNameSave}
            onKeyDown={handleNameKeyDown}
            className="h-[28px] px-2 rounded-[4px] bg-[var(--sys-surface-subtle)] border border-[var(--sys-accent)] text-[var(--sys-fg-primary)] type-section-title focus:outline-none min-w-[200px]"
          />
        ) : (
          <h2
            onClick={() => setIsEditingName(true)}
            title="클릭하여 시스템 타이틀 수정"
            className="type-page-title text-[var(--sys-fg-primary)] cursor-pointer hover:bg-[var(--sys-surface-subtle)] rounded-[4px] py-0.5 px-1.5 transition-colors flex items-center gap-1.5 group truncate"
          >
            <span className="truncate">{appName}</span>
            <Edit2 className="w-3.5 h-3.5 text-[var(--sys-fg-muted)] opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
          </h2>
        )}
      </div>

      {/* Right: Unified Status Pill Group + Density/Theme Controls + Window Controls */}
      <div
        className="flex items-center gap-2 text-[var(--sys-fg-secondary)] relative shrink-0"
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      >
        {/* Consolidated Status Pill Container */}
        <div className="hidden md:flex items-center gap-1.5 px-2 py-1 rounded-[6px] bg-[var(--sys-surface-subtle)] border border-[var(--sys-border-default)]">
          {/* 1. NAS / Server Sync Status Pill */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (hasUnsavedServerChanges && onOpenServerSaveDebugger) {
                onOpenServerSaveDebugger();
              } else if (onOpenSaveReceipt) {
                onOpenSaveReceipt();
              } else if (onActiveUsersClick) {
                onActiveUsersClick();
              }
            }}
            title={`저장 경로: ${dbPath || '기본 데이터베이스'}\n클릭하여 서버 저장 검증소 또는 디버그 콘솔 열기`}
            className="inline-flex items-center rounded-[4px] focus-visible:outline-2 focus-visible:outline-[var(--sys-accent)] cursor-pointer"
          >
            <Badge
              tone={syncMeta.tone}
              withDot
              className={hasUnsavedServerChanges ? 'animate-pulse' : ''}
            >
              {syncMeta.label}
            </Badge>
          </button>

          {/* Server Save Debugger Quick Trigger */}
          {onOpenServerSaveDebugger && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenServerSaveDebugger();
              }}
              title="서버(JSON) 저장 상태 7단계 정밀 진단 및 수동 강제 저장(Force Save) 콘솔 열기"
              className="inline-flex items-center rounded-[4px] focus-visible:outline-2 focus-visible:outline-[var(--sys-accent)] cursor-pointer"
            >
              <Badge
                tone={hasUnsavedServerChanges ? 'warning' : 'neutral'}
                className="hover:border-[var(--sys-border-strong)]"
              >
                저장 진단
              </Badge>
            </button>
          )}

          <span className="w-[1px] h-3.5 bg-[var(--sys-border-default)] mx-0.5" />

          {/* 2. Active User Pill */}
          {currentUser && (
            <button
              type="button"
              onClick={onActiveUsersClick}
              title="클릭하여 현재 동시 접속 중인 사용자 목록 확인"
              className="inline-flex items-center rounded-[4px] focus-visible:outline-2 focus-visible:outline-[var(--sys-accent)] cursor-pointer"
            >
              <Badge tone="accent" className="hover:border-[var(--sys-border-strong)]">
                <User className="w-3 h-3 mr-0.5" />
                <span>{currentUser.name}</span>
                <span className="num-cell opacity-80 ml-0.5">({activeUserCount})</span>
              </Badge>
            </button>
          )}

          {/* 3. Item Lock Manager Pill */}
          <button
            type="button"
            onClick={onOpenLockManager}
            title="다중 사용자 셀 잠금(Item Lock) 현황 확인 및 강제 잠금 해제 관리자"
            className="inline-flex items-center rounded-[4px] focus-visible:outline-2 focus-visible:outline-[var(--sys-accent)] cursor-pointer"
          >
            <Badge tone="neutral" className="hover:border-[var(--sys-border-strong)]">
              <Lock className="w-3 h-3 mr-0.5 text-[var(--status-warning-fg)]" />
              <span className="hidden lg:inline">잠금관리</span>
            </Badge>
          </button>

          <span className="w-[1px] h-3.5 bg-[var(--sys-border-default)] mx-0.5" />

          {/* 4. Local LLM Status Pill */}
          <Badge
            tone={ollamaStatus === 'online' ? 'success' : 'neutral'}
            withDot
            title={
              ollamaStatus === 'online'
                ? '로컬 LLM(Ollama/LM Studio) 서버 연결됨'
                : '로컬 LLM 서버 오프라인 (AI 키워드/번역 사용 시 연결 필요)'
            }
          >
            <Cpu className="w-3 h-3 mr-0.5" />
            <span className="font-mono">
              {ollamaStatus === 'online' ? 'LLM ON' : 'LLM OFF'}
            </span>
          </Badge>

          {/* 5. Auto-Translate Toggle Pill */}
          <button
            type="button"
            onClick={() => {
              if (ollamaStatus !== 'online') {
                alert(
                  '로컬 LLM(LM Studio 등)이 구축된 사용자만 자동 번역 기능을 사용할 수 있습니다. 현재 로컬 모델이 연결되어 있지 않아 작업이 제한됩니다.'
                );
                return;
              }
              setIsAutoTranslate(!isAutoTranslate);
            }}
            disabled={ollamaStatus !== 'online'}
            title={
              ollamaStatus !== 'online'
                ? '로컬 LLM이 연결되지 않아 자동 번역을 사용할 수 없습니다.'
                : '자동 번역 모드 (켜짐 상태일 때 셀 편집 후 번역 자동 실행)'
            }
            className={`inline-flex items-center rounded-[4px] ${
              ollamaStatus !== 'online'
                ? 'opacity-45 cursor-not-allowed'
                : 'cursor-pointer'
            }`}
          >
            <Badge tone={isAutoTranslate ? 'accent' : 'neutral'}>
              <Languages className="w-3 h-3 mr-0.5" />
              <span className="hidden xl:inline">
                {isAutoTranslate
                  ? translationQueueCount > 0
                    ? `번역 대기 ${translationQueueCount}건`
                    : '자동번역 ON'
                  : '자동번역'}
              </span>
            </Badge>
          </button>
        </div>

        {/* Density Toggle (Compact 30px / Comfortable 38px) */}
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            setDensity(density === 'compact' ? 'comfortable' : 'compact')
          }
          title={
            density === 'compact'
              ? '현재: 고밀도(Compact 30px) — 클릭하여 표준 밀도(38px)로 전환'
              : '현재: 표준 밀도(Comfortable 38px) — 클릭하여 고밀도(30px)로 전환'
          }
          className="!px-2"
        >
          <span className="text-xs font-semibold">
            {density === 'compact' ? '고밀도' : '표준'}
          </span>
        </Button>

        {/* Theme Toggle (Light Workbench / Dark Slate) */}
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setIsLightMode((prev) => !prev)}
          title={
            isLightMode
              ? '다크 슬레이트 테마로 전환 (어두운 화면)'
              : '라이트 워크벤치 테마로 전환 (밝은 화면)'
          }
          className="!px-2"
        >
          {isLightMode ? (
            <Sun className="w-3.5 h-3.5 text-[var(--status-warning-fg)]" />
          ) : (
            <Moon className="w-3.5 h-3.5 text-[var(--sys-accent)]" />
          )}
        </Button>

        {/* Window Controls (Minimize / Maximize / Close) */}
        <div className="flex items-center pl-1 border-l border-[var(--sys-border-default)]">
          <button
            type="button"
            onClick={() => handleWindowControl('minimize')}
            className="w-7 h-7 rounded-[4px] flex items-center justify-center hover:bg-[var(--sys-surface-subtle)] text-[var(--sys-fg-secondary)] hover:text-[var(--sys-fg-primary)] transition-colors cursor-pointer"
            title="최소화"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleWindowControl('maximize')}
            className="w-7 h-7 rounded-[4px] flex items-center justify-center hover:bg-[var(--sys-surface-subtle)] text-[var(--sys-fg-secondary)] hover:text-[var(--sys-fg-primary)] transition-colors cursor-pointer"
            title="최대화/복원"
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => handleWindowControl('close')}
            className="w-7 h-7 rounded-[4px] flex items-center justify-center hover:bg-[var(--status-danger-fg)] hover:text-[var(--fg-primary)] text-[var(--sys-fg-secondary)] transition-colors cursor-pointer"
            title="닫기"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
}
