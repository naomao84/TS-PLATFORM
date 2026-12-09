import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  ShieldCheck,
  AlertTriangle,
  X,
  FolderOpen,
  FileCheck2,
  ArrowRight,
  HardDrive,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Clock,
  ChevronRight,
} from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { Badge, Button, SideDrawer } from "../shared/ui";

export interface DeltaReceiptItem {
  opId: string;
  timestamp: number;
  tabId?: string;
  tabLabel?: string;
  reqId?: string;
  reqTitle?: string;
  fieldLabel?: string;
  beforeVal?: string;
  afterVal?: string;
  serverVerified?: boolean;
  mainJsonVerified?: boolean;
  serverVerifiedAt?: number;
}

export interface SaveReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  myDeltas?: DeltaReceiptItem[];
  activeDataPath?: string;
  isAuditing?: boolean;
  onRunAuditCheck?: () => Promise<void> | void;
  receipt?: any;
  history?: any[];
  dbPath?: string;
  onForceSaveNow?: () => void;
}

/**
 * Tier 1 + Tier 3 전환 어댑터:
 * 1차 진입 시 화면을 차단하지 않는 경량 인라인 배너/토스트(Tier 1)를 우측 상단에 표시하고,
 * 사용자가 [상세 영수증 보기]를 클릭했을 때만 Non-Modal SideDrawer(Tier 3)를 오픈합니다.
 */
export const SaveReceiptModal: React.FC<SaveReceiptModalProps> = ({
  isOpen,
  onClose,
  myDeltas = [],
  activeDataPath,
  isAuditing = false,
  onRunAuditCheck,
  dbPath,
  onForceSaveNow,
}) => {
  const [isDetailDrawerOpen, setIsDetailDrawerOpen] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) {
      setIsDetailDrawerOpen(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const targetPath = activeDataPath || dbPath || "data/workspace_active.json";
  const totalCount = myDeltas.length;
  const verifiedCount = myDeltas.filter(
    (d) => d.serverVerified || d.mainJsonVerified
  ).length;
  const allVerified = totalCount === 0 || verifiedCount === totalCount;

  const handleOpenFolder = async () => {
    if (!targetPath) return;
    try {
      await invoke("open_path_in_explorer", { path: targetPath });
    } catch (e) {
      console.warn("탐색기 열기 실패 (웹 미리보기 환경일 수 있음):", e);
    }
  };

  const handleRunVerify = () => {
    if (onRunAuditCheck) {
      onRunAuditCheck();
    } else if (onForceSaveNow) {
      onForceSaveNow();
    }
  };

  // 1단계: 상세 영수증 보기를 누르기 전에는 비차단형 Tier 1 인라인 요약 배너로 렌더링
  if (!isDetailDrawerOpen && typeof document !== "undefined") {
    return createPortal(
      <div
        data-ui-v2="tier1-save-receipt-banner"
        className="fixed top-14 right-4 z-[9998] pointer-events-none flex flex-col items-end"
      >
        <div
          style={{ boxShadow: "var(--elevation-2)" }}
          className={`pointer-events-auto w-[420px] max-w-[calc(100vw-32px)] rounded-lg bg-[var(--sys-surface-default)] border border-[var(--sys-border-strong)] border-l-[3px] ${
            allVerified
              ? "border-l-[var(--status-success-fg)]"
              : "border-l-[var(--status-warning-fg)]"
          } p-3.5 text-[var(--sys-fg-primary)] flex flex-col gap-2.5 animate-fade-slide-up`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {allVerified ? (
                <ShieldCheck className="w-4 h-4 text-[var(--status-success-fg)] shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-[var(--status-warning-fg)] shrink-0" />
              )}
              <span className="type-section-title truncate">
                {allVerified
                  ? "저장 무결성 영수증 확인 완료"
                  : "공유 폴더 대조 검증 대기 항목 있음"}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-md text-[var(--sys-fg-muted)] hover:text-[var(--sys-fg-primary)] hover:bg-[var(--sys-surface-subtle)] transition-colors cursor-pointer shrink-0"
              aria-label="닫기"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="px-2.5 py-2 rounded-md bg-[var(--sys-surface-subtle)] border border-[var(--sys-border-default)] flex items-center justify-between gap-2 type-caption">
            <div className="flex items-center gap-2 min-w-0">
              <Badge tone={allVerified ? "success" : "warning"} withDot>
                {allVerified ? "VERIFIED" : "PENDING"}
              </Badge>
              <span className="type-mono text-[var(--sys-fg-primary)] truncate">
                검증 완료 {verifiedCount} / {totalCount}건
              </span>
            </div>
            <span
              className="type-mono text-[var(--sys-fg-muted)] truncate max-w-[160px]"
              title={targetPath}
            >
              {targetPath}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <Button
              variant="secondary"
              size="sm"
              loading={isAuditing}
              leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
              onClick={handleRunVerify}
            >
              즉시 대조 검증
            </Button>

            <div className="flex items-center gap-1.5">
              <Button variant="ghost" size="sm" onClick={onClose}>
                닫기
              </Button>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<FileCheck2 className="w-3.5 h-3.5" />}
                onClick={() => setIsDetailDrawerOpen(true)}
              >
                상세 영수증 보기
                <ChevronRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        </div>
      </div>,
      document.body
    );
  }

  // 2단계: [상세 영수증 보기] 클릭 시 Non-Modal SideDrawer 오픈
  return (
    <SideDrawer
      isOpen={isOpen && isDetailDrawerOpen}
      onClose={onClose}
      modal={false}
      width={560}
      title={
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[var(--status-success-fg)] shrink-0" />
          <span>실시간 저장 검증소 (델타 영수증 및 디스크 대조)</span>
        </div>
      }
      footer={
        <>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setIsDetailDrawerOpen(false)}
          >
            요약 배너로 축소
          </Button>
          <Button
            variant="secondary"
            size="sm"
            loading={isAuditing}
            leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            onClick={handleRunVerify}
          >
            지금 즉시 재검증
          </Button>
          <Button variant="primary" size="sm" onClick={onClose}>
            확인 및 닫기
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {/* 1. 종합 판정 배너 */}
        <div
          style={{
            backgroundColor: allVerified
              ? "var(--status-success-soft-bg)"
              : "var(--status-warning-soft-bg)",
            borderColor: allVerified
              ? "var(--status-success-border)"
              : "var(--status-warning-border)",
          }}
          className="p-3.5 rounded-lg border flex items-center justify-between gap-3"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Badge tone={allVerified ? "success" : "warning"} withDot>
                {allVerified ? "ALL VERIFIED" : "AUDIT AVAILABLE"}
              </Badge>
              <span className="type-section-title text-[var(--sys-fg-primary)]">
                {allVerified
                  ? "공유 폴더 및 메인 JSON 기록 일치 확인됨"
                  : "일부 변경사항의 디스크 재검증을 실행할 수 있습니다"}
              </span>
            </div>
            <p className="type-caption text-[var(--sys-fg-secondary)]">
              내 세션 편집 영수증: 총 <strong className="type-mono">{totalCount}</strong>건 중{" "}
              <strong className="type-mono">{verifiedCount}</strong>건 서버/디스크 검증 완료
            </p>
          </div>
        </div>

        {/* 2. 실제 물리적 저장 경로 및 파일 탐색기 열기 */}
        <div className="p-3.5 rounded-lg bg-[var(--sys-surface-subtle)] border border-[var(--sys-border-default)] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="type-label text-[var(--sys-fg-secondary)] flex items-center gap-1.5">
              <HardDrive className="w-3.5 h-3.5 text-[var(--sys-accent)]" />
              실제 기록된 물리적 파일 위치 (Windows/공유 폴더)
            </span>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<FolderOpen className="w-3.5 h-3.5" />}
              onClick={handleOpenFolder}
            >
              폴더 열기
            </Button>
          </div>
          <div className="p-2 rounded bg-[var(--sys-surface-default)] border border-[var(--sys-border-default)] type-mono text-xs text-[var(--sys-fg-primary)] break-all select-all">
            {targetPath}
          </div>
        </div>

        {/* 3. 내 세션 델타 저장 영수증 목록 */}
        <div className="rounded-lg border border-[var(--sys-border-default)] overflow-hidden">
          <div className="px-3.5 py-2.5 bg-[var(--sys-surface-subtle)] border-b border-[var(--sys-border-default)] flex items-center justify-between">
            <span className="type-label text-[var(--sys-fg-primary)]">
              내 세션 편집 영수증 내역 ({totalCount}건)
            </span>
            <span className="type-caption text-[var(--sys-fg-muted)]">
              최신순 정렬
            </span>
          </div>
          {totalCount === 0 ? (
            <div className="p-6 type-caption text-[var(--sys-fg-muted)] text-center">
              현재 세션에서 기록된 개별 편집 영수증이 없습니다.
            </div>
          ) : (
            <div className="divide-y divide-[var(--sys-border-default)] bg-[var(--sys-surface-default)]">
              {myDeltas.map((d, idx) => {
                const isVerified = Boolean(
                  d.serverVerified || d.mainJsonVerified
                );
                const timeStr = d.timestamp
                  ? new Date(d.timestamp).toLocaleTimeString("ko-KR")
                  : "-";
                return (
                  <div
                    key={d.opId || idx}
                    className="p-3 text-xs flex flex-col gap-1.5 hover:bg-[var(--sys-surface-subtle)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {isVerified ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--status-success-fg)] shrink-0" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 text-[var(--status-warning-fg)] shrink-0" />
                        )}
                        {d.tabLabel && (
                          <Badge tone="neutral">{d.tabLabel}</Badge>
                        )}
                        <span className="font-semibold text-[var(--sys-fg-primary)] truncate">
                          {d.reqId || d.opId}
                        </span>
                        {d.fieldLabel && (
                          <span className="text-[var(--sys-accent)] font-mono">
                            [{d.fieldLabel}]
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge tone={isVerified ? "success" : "warning"}>
                          {isVerified ? "디스크 검증됨" : "대기"}
                        </Badge>
                        <span className="type-mono text-xs text-[var(--sys-fg-muted)]">
                          {timeStr}
                        </span>
                      </div>
                    </div>

                    {(d.beforeVal !== undefined || d.afterVal !== undefined) && (
                      <div className="flex items-center gap-1.5 font-mono text-xs pl-5">
                        <span className="px-1.5 py-0.5 rounded bg-[var(--status-danger-soft-bg)] text-[var(--status-danger-fg)] line-through max-w-[180px] truncate">
                          {String(d.beforeVal ?? "(비어있음)")}
                        </span>
                        <ArrowRight className="w-3 h-3 text-[var(--sys-fg-muted)] shrink-0" />
                        <span className="px-1.5 py-0.5 rounded bg-[var(--status-success-soft-bg)] text-[var(--status-success-fg)] font-semibold max-w-[220px] truncate">
                          {String(d.afterVal ?? "(비어있음)")}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </SideDrawer>
  );
};

export default SaveReceiptModal;
