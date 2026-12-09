import React, { useState, useEffect } from "react";
import { Users, Edit2, Circle, Folder, RefreshCw } from "lucide-react";
import { ConfirmDialog, Badge, Input } from "../shared/ui";

interface UserSession {
  user_id?: string;
  userId?: string;
  id?: string;
  user_name?: string;
  userName?: string;
  name?: string;
  last_active?: number;
  lastActive?: number;
}

interface ActiveUsersModalProps {
  isOpen?: boolean;
  onClose: () => void;
  activeUsers: UserSession[] | Record<string, UserSession>;
  currentUser?: { id: string; name: string; department?: string };
  activeUserCount?: number;
  currentUserId?: string;
  currentUserName?: string;
  onUpdateUserName?: (newName: string) => void;
  dbPath?: string;
  onSelectFolder?: () => void;
  onResetFolder?: () => void;
}

/**
 * Tier 2 (ConfirmDialog 래핑, 400px):
 * 현재 접속 중인 사용자 및 내 이름/공유 폴더 설정 모달
 * 헤더·본문·푸터([취소(secondary)] [확인(primary)] 최우측 1개) 버튼 순서를 강제 통일합니다.
 */
export default function ActiveUsersModal({
  isOpen = true,
  onClose,
  activeUsers,
  currentUser,
  activeUserCount,
  currentUserId,
  currentUserName,
  onUpdateUserName,
  dbPath,
  onSelectFolder,
  onResetFolder,
}: ActiveUsersModalProps) {
  const resolvedMyId = currentUser?.id || currentUserId || "";
  const resolvedMyName = currentUser?.name || currentUserName || "설계자";
  const [nameInput, setNameInput] = useState(resolvedMyName);

  useEffect(() => {
    if (isOpen) {
      setNameInput(resolvedMyName);
    }
  }, [isOpen, resolvedMyName]);

  if (!isOpen) return null;

  const userEntries: UserSession[] = Array.isArray(activeUsers)
    ? activeUsers
    : Object.values(activeUsers || {});

  const sortedUsers = [...userEntries].sort(
    (a, b) =>
      (b.last_active || b.lastActive || 0) -
      (a.last_active || a.lastActive || 0)
  );

  const displayCount =
    activeUserCount !== undefined ? activeUserCount : sortedUsers.length;

  const handleConfirm = () => {
    if (
      onUpdateUserName &&
      nameInput.trim() &&
      nameInput.trim() !== resolvedMyName
    ) {
      onUpdateUserName(nameInput.trim());
    }
    onClose();
  };

  return (
    <ConfirmDialog
      isOpen={isOpen}
      size="sm"
      tone="primary"
      title={
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-[var(--status-success-fg)] shrink-0" />
          <span>접속 사용자 및 프로필</span>
          <Badge tone="success" withDot>
            {displayCount}명
          </Badge>
        </div>
      }
      cancelLabel="취소"
      confirmLabel="확인"
      onCancel={onClose}
      onConfirm={handleConfirm}
    >
      <div className="space-y-3.5">
        {/* 내 프로필 정보 */}
        <div className="p-3 rounded-md bg-[var(--sys-surface-subtle)] border border-[var(--sys-border-default)] space-y-2">
          <div className="flex items-center justify-between">
            <span className="type-label text-[var(--sys-fg-secondary)]">
              내 표시 이름 (편집/잠금 식별자)
            </span>
            <Edit2 className="w-3.5 h-3.5 text-[var(--sys-fg-muted)]" />
          </div>
          {onUpdateUserName ? (
            <Input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleConfirm();
              }}
              placeholder="이름 입력..."
            />
          ) : (
            <div className="px-2.5 py-1.5 rounded bg-[var(--sys-surface-default)] border border-[var(--sys-border-default)] text-xs font-semibold text-[var(--sys-fg-primary)]">
              {resolvedMyName}
            </div>
          )}
        </div>

        {/* 공유 폴더 경로 */}
        {dbPath && (
          <div className="p-3 rounded-md bg-[var(--sys-surface-subtle)] border border-[var(--sys-border-default)] space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="type-label text-[var(--sys-fg-secondary)]">
                데이터베이스 공유 폴더
              </span>
              {onSelectFolder && (
                <div className="flex items-center gap-1.5">
                  {onResetFolder && (
                    <button
                      type="button"
                      onClick={onResetFolder}
                      className="h-[24px] px-2 rounded border border-[var(--sys-border-default)] bg-[var(--sys-surface-default)] text-[var(--sys-fg-secondary)] hover:text-[var(--sys-fg-primary)] text-xs flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>초기화</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onSelectFolder}
                    className="h-[24px] px-2.5 rounded bg-[var(--sys-accent-soft)] text-[var(--sys-accent)] border border-[var(--sys-accent)] text-xs font-semibold flex items-center gap-1 hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    <Folder className="w-3 h-3" />
                    <span>폴더 변경</span>
                  </button>
                </div>
              )}
            </div>
            <div
              className="type-mono text-xs text-[var(--sys-fg-secondary)] bg-[var(--sys-surface-default)] p-2 rounded border border-[var(--sys-border-default)] truncate"
              title={dbPath}
            >
              {dbPath}
            </div>
          </div>
        )}

        {/* 접속자 목록 */}
        <div className="space-y-1.5">
          <div className="type-label text-[var(--sys-fg-secondary)]">
            실시간 접속자 목록 ({displayCount}명)
          </div>
          <div className="max-h-[200px] overflow-y-auto space-y-1.5">
            {sortedUsers.length === 0 ? (
              <div className="text-center py-4 type-caption text-[var(--sys-fg-muted)]">
                접속 중인 사용자가 없습니다.
              </div>
            ) : (
              sortedUsers.map((user, idx) => {
                const uid = user.user_id || user.userId || user.id || String(idx);
                const uname =
                  user.user_name || user.userName || user.name || "사용자";
                const isMe = Boolean(resolvedMyId && uid === resolvedMyId);
                return (
                  <div
                    key={uid}
                    className={`flex items-center justify-between p-2.5 rounded-md border ${
                      isMe
                        ? "bg-[var(--sys-accent-soft)] border-[var(--sys-accent)]"
                        : "bg-[var(--sys-surface-subtle)] border-[var(--sys-border-default)]"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="relative shrink-0">
                        <div className="w-7 h-7 rounded-full bg-[var(--sys-surface-default)] border border-[var(--sys-border-strong)] flex items-center justify-center font-bold text-xs text-[var(--sys-fg-primary)]">
                          {uname.charAt(0)}
                        </div>
                        <Circle className="w-2.5 h-2.5 fill-[var(--status-success-fg)] text-[var(--status-success-fg)] absolute -bottom-0.5 -right-0.5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-[var(--sys-fg-primary)] truncate">
                            {uname}
                          </span>
                          {isMe && <Badge tone="accent">나</Badge>}
                        </div>
                        <div className="type-caption text-[var(--sys-fg-muted)]">
                          온라인
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </ConfirmDialog>
  );
}
