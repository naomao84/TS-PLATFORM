/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import {
  Check,
  Tag,
  MapPin,
  Layers,
  User,
  Trash2,
} from "lucide-react";
import { GAAnnotation, GALayout, DEFAULT_GA_LAYOUTS } from "./gaTypes";
import { SideDrawer, Button, Input, Select, Badge } from "../../shared/ui";

export interface GANoteModalProps {
  annotation: GAAnnotation;
  layouts?: GALayout[];
  activeLayoutId?: string;
  currentUser: { id: string; name: string; department?: string };
  onSave: (savedNote: GAAnnotation) => void;
  onDelete?: (id: string) => void;
  onClose: () => void;
}

const CATEGORIES = ["선장", "선체", "기관", "전기", "선주/선급", "기타"];

const STATUS_OPTIONS: {
  value: "OPEN" | "IN_PROGRESS" | "RESOLVED";
  label: string;
  color: string;
}[] = [
  { value: "OPEN", label: "검토 대기 (OPEN)", color: "#ef4444" },
  { value: "IN_PROGRESS", label: "조치 진행중", color: "#f59e0b" },
  { value: "RESOLVED", label: "조치 완료", color: "#10b981" },
];

const PRIORITY_OPTIONS: {
  value: "HIGH" | "MEDIUM" | "LOW";
  label: string;
}[] = [
  { value: "HIGH", label: "높음 (HIGH)" },
  { value: "MEDIUM", label: "보통 (MEDIUM)" },
  { value: "LOW", label: "낮음 (LOW)" },
];

const PRESET_COLORS = [
  "#ef4444",
  "#f97316",
  "#f59e0b",
  "#10b981",
  "#06b6d4",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
];

/**
 * Tier 3 (SideDrawer 전환, Non-Modal 옵션 지원):
 * 배경 GA 도면을 보면서 마커 속성·좌표·노트를 편집할 수 있도록
 * modal={false} SideDrawer로 전환합니다.
 */
export default function GANoteModal({
  annotation,
  layouts = DEFAULT_GA_LAYOUTS,
  activeLayoutId,
  currentUser,
  onSave,
  onDelete,
  onClose,
}: GANoteModalProps) {
  const existingNote = annotation.noteData;
  const [title, setTitle] = useState(
    existingNote?.title || annotation.textLabel || ""
  );
  const [content, setContent] = useState(existingNote?.content || "");
  const [status, setStatus] = useState<"OPEN" | "IN_PROGRESS" | "RESOLVED">(
    existingNote?.status || "OPEN"
  );
  const [priority, setPriority] = useState<"HIGH" | "MEDIUM" | "LOW">(
    existingNote?.priority || "MEDIUM"
  );
  const [category, setCategory] = useState<string>(
    annotation.category || currentUser.department || "선장"
  );
  const [layoutId, setLayoutId] = useState<string>(
    annotation.layoutId ||
      (activeLayoutId && activeLayoutId !== "all"
        ? activeLayoutId
        : "layout-outfitting")
  );
  const [strokeColor, setStrokeColor] = useState<string>(
    annotation.style?.strokeColor || "#f59e0b"
  );
  const [authorName, setAuthorName] = useState<string>(
    existingNote?.author?.name || currentUser.name || "설계담당자"
  );
  const [authorDept, setAuthorDept] = useState<string>(
    existingNote?.author?.department || currentUser.department || "선장설계"
  );

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanTitle = title.trim() || "도면 검토 마커";
    const now = new Date().toISOString();

    const updated: GAAnnotation = {
      ...annotation,
      layoutId,
      category,
      textLabel: cleanTitle,
      style: {
        ...annotation.style,
        strokeColor,
      },
      noteData: {
        title: cleanTitle,
        content: content.trim(),
        status,
        priority,
        author: existingNote?.author || {
          id: currentUser.id,
          name: authorName.trim() || currentUser.name,
          department: authorDept.trim() || currentUser.department || "설계",
        },
        createdAt: existingNote?.createdAt || now,
        updatedAt: now,
        lastEditedBy: {
          id: currentUser.id,
          name: authorName.trim() || currentUser.name,
          department: authorDept.trim() || currentUser.department || "설계",
        },
      },
    };
    onSave(updated);
  };

  return (
    <SideDrawer
      isOpen={true}
      onClose={onClose}
      modal={false}
      width={460}
      title={
        <div className="flex items-center gap-2">
          <span
            className="w-3.5 h-3.5 rounded-full shrink-0"
            style={{ backgroundColor: strokeColor }}
          />
          <span>GA 도면 마커 및 기술 노트 편집</span>
        </div>
      }
      footer={
        <div className="w-full flex items-center justify-between gap-2">
          <div>
            {onDelete && (
              <Button
                variant="danger"
                size="sm"
                leftIcon={<Trash2 className="w-3.5 h-3.5" />}
                onClick={() => onDelete(annotation.id)}
              >
                삭제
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
              onClick={() => handleSubmit()}
            >
              변경사항 저장
            </Button>
          </div>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Coordinate Info Badge */}
        <div className="p-2.5 rounded-md bg-[var(--sys-surface-subtle)] border border-[var(--sys-border-default)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 type-mono text-xs text-[var(--sys-fg-secondary)]">
            <MapPin className="w-3.5 h-3.5 text-[var(--sys-accent)] shrink-0" />
            <span>
              절대좌표 X:{" "}
              <strong className="text-[var(--sys-fg-primary)]">
                {Math.round(annotation.worldCoord?.x || 0).toLocaleString()}
              </strong>
            </span>
            <span>·</span>
            <span>
              Y:{" "}
              <strong className="text-[var(--sys-fg-primary)]">
                {Math.round(annotation.worldCoord?.y || 0).toLocaleString()}
              </strong>
            </span>
          </div>
          <Badge tone="neutral">{annotation.type.toUpperCase()}</Badge>
        </div>

        {/* Title */}
        <div className="space-y-1.5">
          <label className="type-label text-[var(--sys-fg-secondary)] block">
            마커 / 노트 제목 *
          </label>
          <Input
            type="text"
            required
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="예: 주기관(M/E) 정비 공간 간섭 검토"
          />
        </div>

        {/* Layout & Category */}
        <div className="grid grid-cols-1 gap-3">
          <div className="space-y-1.5">
            <label className="type-label text-[var(--sys-fg-secondary)] flex items-center gap-1">
              <Layers className="w-3.5 h-3.5 text-[var(--sys-fg-muted)]" />
              <span>소속 레이아웃 (LAYOUT)</span>
            </label>
            <Select
              value={layoutId}
              onChange={(e) => setLayoutId(e.target.value)}
            >
              {layouts
                .filter((l) => l.id !== "all")
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <label className="type-label text-[var(--sys-fg-secondary)] block">
              담당 분야 분류
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {CATEGORIES.map((cat) => (
                <button
                  type="button"
                  key={cat}
                  onClick={() => setCategory(cat)}
                  className={`px-2 py-1.5 rounded-md text-xs font-medium border transition-all cursor-pointer ${
                    category === cat
                      ? "bg-[var(--sys-accent-soft)] border-[var(--sys-accent)] text-[var(--sys-accent)] font-bold"
                      : "bg-[var(--sys-surface-subtle)] border-[var(--sys-border-default)] text-[var(--sys-fg-secondary)] hover:text-[var(--sys-fg-primary)]"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Status & Priority */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1.5">
            <label className="type-label text-[var(--sys-fg-secondary)] flex items-center gap-1">
              <Tag className="w-3.5 h-3.5 text-[var(--sys-fg-muted)]" />
              <span>진행 상태</span>
            </label>
            <Select
              value={status}
              onChange={(e) =>
                setStatus(
                  e.target.value as "OPEN" | "IN_PROGRESS" | "RESOLVED"
                )
              }
            >
              {STATUS_OPTIONS.map((st) => (
                <option key={st.value} value={st.value}>
                  {st.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <label className="type-label text-[var(--sys-fg-secondary)] block">
              중요도 (Priority)
            </label>
            <Select
              value={priority}
              onChange={(e) =>
                setPriority(e.target.value as "HIGH" | "MEDIUM" | "LOW")
              }
            >
              {PRIORITY_OPTIONS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {/* Author & Department */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1.5">
            <label className="type-label text-[var(--sys-fg-secondary)] flex items-center gap-1">
              <User className="w-3.5 h-3.5 text-[var(--sys-fg-muted)]" />
              <span>작성자</span>
            </label>
            <Input
              type="text"
              value={authorName}
              onChange={(e) => setAuthorName(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <label className="type-label text-[var(--sys-fg-secondary)] block">
              소속 부서
            </label>
            <Input
              type="text"
              value={authorDept}
              onChange={(e) => setAuthorDept(e.target.value)}
            />
          </div>
        </div>

        {/* Color Picker */}
        <div className="space-y-1.5">
          <label className="type-label text-[var(--sys-fg-secondary)] block">
            마커 강조 색상
          </label>
          <div className="flex items-center gap-2 flex-wrap">
            {PRESET_COLORS.map((c) => (
              <button
                type="button"
                key={c}
                onClick={() => setStrokeColor(c)}
                className={`w-6 h-6 rounded-full transition-transform cursor-pointer ${
                  strokeColor === c
                    ? "scale-110 ring-2 ring-[var(--sys-fg-primary)] ring-offset-2 ring-offset-[var(--sys-surface-default)]"
                    : "opacity-75 hover:opacity-100"
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </div>

        {/* Content */}
        <div className="space-y-1.5">
          <label className="type-label text-[var(--sys-fg-secondary)] block">
            상세 특기사항 / 기술 검토 메모
          </label>
          <textarea
            rows={4}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="도면 해당 위치의 설계 주의사항, 장비 배치 요건, 간섭 사항 등을 상세히 기록하세요..."
            className="w-full px-3 py-2 rounded-md bg-[var(--sys-surface-default)] border border-[var(--sys-border-default)] text-sm text-[var(--sys-fg-primary)] focus:border-[var(--sys-accent)] focus:outline-none leading-relaxed resize-none"
          />
        </div>
      </form>
    </SideDrawer>
  );
}
