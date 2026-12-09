import React, { useState, useEffect } from "react";
import { Languages, Trash2, Check } from "lucide-react";
import { Column } from "../types";
import { SideDrawer, Button, Select, Badge } from "../shared/ui";

export interface TranslationConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  sourceColId: string | null;
  columns: Column[];
  onSave: (
    sourceColId: string,
    targetColId: string,
    direction: "ENG>KOR" | "KOR>ENG",
    prompt?: string
  ) => void;
  onRemove?: (sourceColId: string) => void;
}

/**
 * Tier 3 (SideDrawer 전환, Non-Modal 옵션 지원):
 * 배경 스프레드시트 열 구성을 확인하며 번역 원문/번역문 열 매핑을 설정할 수 있도록
 * modal={false} SideDrawer로 전환합니다.
 */
export default function TranslationConfigModal({
  isOpen,
  onClose,
  sourceColId,
  columns,
  onSave,
  onRemove,
}: TranslationConfigModalProps) {
  const sourceCol = columns.find((c) => c.id === sourceColId);
  const existingCfg = (sourceCol as any)?.translationConfig;

  const [targetColId, setTargetColId] = useState<string>("");
  const [direction, setDirection] = useState<"ENG>KOR" | "KOR>ENG">("ENG>KOR");
  const [prompt, setPrompt] = useState<string>("");

  useEffect(() => {
    if (!isOpen || !sourceColId) return;
    const candidateCols = columns.filter((c) => c.id !== sourceColId);
    setTargetColId(
      existingCfg?.targetColId || candidateCols[0]?.id || sourceColId
    );
    setDirection(existingCfg?.direction || "ENG>KOR");
    setPrompt(existingCfg?.prompt || "");
  }, [isOpen, sourceColId, existingCfg, columns]);

  if (!isOpen || !sourceColId) return null;

  const candidateCols = columns.filter((c) => c.id !== sourceColId);

  const handleSave = () => {
    if (!targetColId) return;
    onSave(sourceColId, targetColId, direction, prompt.trim() || undefined);
    onClose();
  };

  const handleRemove = () => {
    if (onRemove) {
      onRemove(sourceColId);
    }
    onClose();
  };

  return (
    <SideDrawer
      isOpen={isOpen}
      onClose={onClose}
      modal={false}
      width={440}
      title={
        <div className="flex items-center gap-2 min-w-0">
          <Languages className="w-4 h-4 text-[var(--sys-accent)] shrink-0" />
          <span className="truncate">자동 번역 열 연동 설정</span>
          {sourceCol && <Badge tone="accent">{sourceCol.label}</Badge>}
        </div>
      }
      footer={
        <div className="w-full flex items-center justify-between gap-2">
          <div>
            {existingCfg && onRemove && (
              <Button
                variant="danger"
                size="sm"
                leftIcon={<Trash2 className="w-3.5 h-3.5" />}
                onClick={handleRemove}
              >
                연동 해제
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={onClose}>
              취소
            </Button>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Check className="w-3.5 h-3.5" />}
              onClick={handleSave}
            >
              설정 저장
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="type-caption text-[var(--sys-fg-secondary)] leading-relaxed">
          원문 열(<strong>{sourceCol?.label || sourceColId}</strong>)의 텍스트를 번역하여 자동으로 기록할 대상 열과 번역 방향을 지정합니다.
        </p>

        <div className="space-y-1.5">
          <label className="type-label text-[var(--sys-fg-secondary)] block">
            번역 결과 저장 대상 열
          </label>
          <Select
            value={targetColId}
            onChange={(e) => setTargetColId(e.target.value)}
          >
            {candidateCols.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <label className="type-label text-[var(--sys-fg-secondary)] block">
            번역 방향
          </label>
          <Select
            value={direction}
            onChange={(e) =>
              setDirection(e.target.value as "ENG>KOR" | "KOR>ENG")
            }
          >
            <option value="ENG>KOR">영문 → 국문 (ENG &gt; KOR)</option>
            <option value="KOR>ENG">국문 → 영문 (KOR &gt; ENG)</option>
          </Select>
        </div>

        <div className="space-y-1.5">
          <label className="type-label text-[var(--sys-fg-secondary)] block">
            전문 용어 / 번역 지침 (선택사항)
          </label>
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="예: 조선·해양 설계 표준 용어를 유지하고 약어(M/E, G/E, SWBS)는 원문 그대로 표기..."
            className="w-full px-3 py-2 rounded-md bg-[var(--sys-surface-default)] border border-[var(--sys-border-default)] text-sm text-[var(--sys-fg-primary)] focus:border-[var(--sys-accent)] focus:outline-none leading-relaxed resize-none"
          />
        </div>
      </div>
    </SideDrawer>
  );
}
