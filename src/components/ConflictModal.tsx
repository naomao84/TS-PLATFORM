import React, { useState } from "react";
import { AlertTriangle, Check } from "lucide-react";
import { ConfirmDialog, Badge, Button } from "../shared/ui";

export interface ConflictItem {
  id?: string;
  tabName?: string;
  tabId?: string;
  reqId: string;
  reqTitle?: string;
  field?: string;
  fieldLabel: string;
  mine?: any;
  theirs?: any;
  localVal?: any;
  serverVal?: any;
  rawMine?: any;
  rawTheirs?: any;
}

interface ConflictModalProps {
  isOpen?: boolean;
  conflicts?: ConflictItem[];
  onResolve: (
    strategy: "mine" | "theirs" | "merge",
    choices?: Record<number, "local" | "server">
  ) => void;
  onCancel: () => void;
}

/**
 * Tier 2 (ConfirmDialog 래핑):
 * 다중 사용자 오프라인 동시 편집 충돌 해결 모달 (Optimistic Lock VERSION_CONFLICT 대응)
 * 헤더·본문·푸터([취소(secondary)] [핵심동작(primary)] 최우측 1개) 순서를 통일하고,
 * 모든 필드(커스텀 컬럼 포함) 병합 선택 로직을 100% 보존합니다.
 */
export default function ConflictModal({
  isOpen = true,
  conflicts = [],
  onResolve,
  onCancel,
}: ConflictModalProps) {
  const [selections, setSelections] = useState<
    Record<number, "local" | "server">
  >({});

  if (!isOpen) return null;

  const handleSelect = (idx: number, choice: "local" | "server") => {
    setSelections((prev) => ({ ...prev, [idx]: choice }));
  };

  const handleSelectAll = (choice: "local" | "server") => {
    const next: Record<number, "local" | "server"> = {};
    conflicts.forEach((_, idx) => {
      next[idx] = choice;
    });
    setSelections(next);
  };

  const allSelected =
    conflicts.length === 0 ||
    conflicts.every((_, idx) => Boolean(selections[idx]));

  const handleConfirm = () => {
    if (conflicts.length === 0) {
      onResolve("mine");
      return;
    }
    if (allSelected) {
      onResolve("merge", selections);
    }
  };

  const formatVal = (val: any) => {
    if (val === undefined || val === null || val === "") return "(비어있음)";
    if (typeof val === "object") return JSON.stringify(val, null, 2);
    return String(val);
  };

  return (
    <ConfirmDialog
      isOpen={isOpen}
      size="lg"
      tone="primary"
      title={
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-[var(--status-warning-fg)] shrink-0" />
          <span>데이터 동시 편집 충돌 감지 (Optimistic Lock)</span>
          <Badge tone="warning">{conflicts.length}건</Badge>
        </div>
      }
      description="공유 폴더에서 다른 사용자가 동시에 같은 항목을 수정했습니다. 반영할 데이터 버전을 항목별로 선택해 주세요."
      cancelLabel="취소"
      confirmLabel="선택 항목 병합 및 적용하기"
      confirmDisabled={!allSelected}
      footerLeft={
        <div className="flex items-center gap-2 flex-wrap">
          <span className="type-caption text-[var(--sys-fg-secondary)]">
            선택됨:{" "}
            <strong className="type-mono text-[var(--sys-fg-primary)]">
              {Object.keys(selections).length} / {conflicts.length}
            </strong>
          </span>
          {conflicts.length > 0 && (
            <>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => handleSelectAll("local")}
              >
                전체 내 수정본 선택
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => handleSelectAll("server")}
              >
                전체 서버 최신본 선택
              </Button>
            </>
          )}
        </div>
      }
      onCancel={onCancel}
      onConfirm={handleConfirm}
    >
      <div className="space-y-3">
        {conflicts.map((c, idx) => {
          const localDisplay = c.mine !== undefined ? c.mine : c.localVal;
          const serverDisplay = c.theirs !== undefined ? c.theirs : c.serverVal;
          return (
            <div
              key={c.id || `${c.reqId}_${c.fieldLabel}_${idx}`}
              className="rounded-lg border border-[var(--sys-border-default)] bg-[var(--sys-surface-subtle)] p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[var(--sys-border-default)] pb-2">
                <div className="flex items-center gap-2 min-w-0">
                  {c.tabName && <Badge tone="neutral">{c.tabName}</Badge>}
                  <Badge tone="accent">{c.reqId}</Badge>
                  {c.reqTitle && (
                    <span className="font-semibold text-[var(--sys-fg-primary)] truncate">
                      {c.reqTitle}
                    </span>
                  )}
                </div>
                <Badge tone="neutral">충돌 항목: {c.fieldLabel}</Badge>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {/* Local Option */}
                <div
                  onClick={() => handleSelect(idx, "local")}
                  className={`p-3 rounded-md border cursor-pointer transition-all relative ${
                    selections[idx] === "local"
                      ? "bg-[var(--sys-accent-soft)] border-[var(--sys-accent)]"
                      : "bg-[var(--sys-surface-default)] border-[var(--sys-border-default)] hover:border-[var(--sys-border-strong)]"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="type-label text-[var(--sys-accent)]">
                      나의 로컬 수정본 (덮어쓰기)
                    </span>
                    {selections[idx] === "local" && (
                      <div className="w-4 h-4 rounded-full bg-[var(--sys-accent)] text-[var(--sys-fg-on-accent)] flex items-center justify-center">
                        <Check className="w-3 h-3" />
                      </div>
                    )}
                  </div>
                  <pre className="type-mono text-xs text-[var(--sys-fg-primary)] whitespace-pre-wrap break-words font-sans bg-[var(--sys-surface-subtle)] p-2 rounded border border-[var(--sys-border-default)] max-h-36 overflow-y-auto">
                    {formatVal(localDisplay)}
                  </pre>
                </div>

                {/* Server Option */}
                <div
                  onClick={() => handleSelect(idx, "server")}
                  className={`p-3 rounded-md border cursor-pointer transition-all relative ${
                    selections[idx] === "server"
                      ? "bg-[var(--status-success-soft-bg)] border-[var(--status-success-fg)]"
                      : "bg-[var(--sys-surface-default)] border-[var(--sys-border-default)] hover:border-[var(--sys-border-strong)]"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="type-label text-[var(--status-success-fg)]">
                      공유 폴더 최신본 (타인 데이터 유지)
                    </span>
                    {selections[idx] === "server" && (
                      <div className="w-4 h-4 rounded-full bg-[var(--status-success-fg)] text-[var(--fg-primary)] flex items-center justify-center">
                        <Check className="w-3 h-3" />
                      </div>
                    )}
                  </div>
                  <pre className="type-mono text-xs text-[var(--sys-fg-primary)] whitespace-pre-wrap break-words font-sans bg-[var(--sys-surface-subtle)] p-2 rounded border border-[var(--sys-border-default)] max-h-36 overflow-y-auto">
                    {formatVal(serverDisplay)}
                  </pre>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </ConfirmDialog>
  );
}
