import React from "react";
import { Lock, Unlock, ShieldAlert } from "lucide-react";
import { ConfirmDialog, Badge } from "../shared/ui";

interface LockInfo {
  user_id?: string;
  userId?: string;
  user_name?: string;
  userName?: string;
  timestamp?: number;
}

interface LockManagerModalProps {
  isOpen?: boolean;
  onClose: () => void;
  activeLocks: Record<string, LockInfo>;
  onForceUnlock: (itemId: string, userId: string) => void | Promise<void>;
  onForceUnlockAll?: () => void;
}

/**
 * Tier 2 (ConfirmDialog 래핑, 400px):
 * 잠금 상태 관리 및 강제 해제 모달
 * 헤더·본문·푸터([취소(secondary)] [핵심동작(danger)] 최우측 1개) 버튼 순서를 강제 통일합니다.
 */
export default function LockManagerModal({
  isOpen = true,
  onClose,
  activeLocks,
  onForceUnlock,
  onForceUnlockAll,
}: LockManagerModalProps) {
  if (!isOpen) return null;

  const lockEntries = Object.entries(activeLocks || {});

  const handleUnlockAll = async () => {
    if (onForceUnlockAll) {
      onForceUnlockAll();
      return;
    }
    for (const [itemId, info] of lockEntries) {
      await onForceUnlock(itemId, info.userId || info.user_id || "");
    }
  };

  return (
    <ConfirmDialog
      isOpen={isOpen}
      size="sm"
      tone="danger"
      title={
        <div className="flex items-center gap-2">
          <Lock className="w-4 h-4 text-[var(--status-warning-fg)] shrink-0" />
          <span>셀 잠금 상태 관리</span>
          <Badge tone={lockEntries.length > 0 ? "warning" : "neutral"}>
            {lockEntries.length}건
          </Badge>
        </div>
      }
      cancelLabel="취소"
      confirmLabel="전체 잠금 강제 해제"
      confirmDisabled={lockEntries.length === 0}
      onCancel={onClose}
      onConfirm={handleUnlockAll}
    >
      <div className="space-y-3">
        <div
          style={{
            backgroundColor: "var(--status-warning-soft-bg)",
            borderColor: "var(--status-warning-border)",
            color: "var(--status-warning-fg)",
          }}
          className="p-2.5 rounded-md border flex items-start gap-2 type-caption leading-relaxed"
        >
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <p>
            비정상 종료 등으로 인해 셀 잠금이 해제되지 않고 남아있는 경우, 아래 목록에서 개별 또는 전체 잠금을 강제로 해제할 수 있습니다.
          </p>
        </div>

        <div className="max-h-[260px] overflow-y-auto space-y-1.5">
          {lockEntries.length === 0 ? (
            <div className="text-center py-6 type-caption text-[var(--sys-fg-muted)]">
              현재 잠겨있는 항목(셀)이 없습니다.
            </div>
          ) : (
            lockEntries.map(([itemId, info]) => {
              const rawTs = info.timestamp || 0;
              const date = new Date(rawTs > 1e12 ? rawTs : rawTs * 1000);
              const timeStr = rawTs ? date.toLocaleTimeString() : "-";
              const displayUser = info.userName || info.user_name || "사용자";
              const targetUserId = info.userId || info.user_id || "";
              return (
                <div
                  key={itemId}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-md bg-[var(--sys-surface-subtle)] border border-[var(--sys-border-default)]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="type-mono font-semibold text-xs text-[var(--sys-accent)] truncate">
                        {itemId}
                      </span>
                      <Badge tone="neutral">{displayUser}</Badge>
                    </div>
                    <div className="type-caption text-[var(--sys-fg-muted)] mt-0.5">
                      잠금 시작: {timeStr}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onForceUnlock(itemId, targetUserId)}
                    style={{
                      backgroundColor: "var(--status-danger-soft-bg)",
                      color: "var(--status-danger-fg)",
                      borderColor: "var(--status-danger-border)",
                    }}
                    className="h-[26px] px-2.5 rounded border text-xs font-semibold flex items-center gap-1 hover:opacity-90 transition-opacity shrink-0 cursor-pointer"
                  >
                    <Unlock className="w-3 h-3" />
                    <span>해제</span>
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </ConfirmDialog>
  );
}
