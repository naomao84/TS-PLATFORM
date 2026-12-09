/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { X, GripHorizontal } from "lucide-react";

export interface DraggableModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: React.ReactNode;
  icon?: React.ReactNode;
  children: React.ReactNode;
  width?: string;
  className?: string;
  contentClassName?: string;
  initialPos?: { x: number; y: number };
  defaultPos?: { x: number; y: number };
}

export default function DraggableModal({
  isOpen,
  onClose,
  title,
  icon,
  children,
  width = "w-[480px]",
  className = "",
  contentClassName = "",
  initialPos,
  defaultPos,
}: DraggableModalProps) {
  const [pos, setPos] = useState(defaultPos || initialPos || { x: 100, y: 100 });
  const [isDragging, setIsDragging] = useState(false);

  if (!isOpen) return null;

  const handleMouseDown = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;

    setIsDragging(true);
    const startX = e.clientX - pos.x;
    const startY = e.clientY - pos.y;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const nextX = Math.max(
        12,
        Math.min(
          moveEvent.clientX - startX,
          (typeof window !== "undefined" ? window.innerWidth : 1200) - 320
        )
      );
      const nextY = Math.max(
        12,
        Math.min(
          moveEvent.clientY - startY,
          (typeof window !== "undefined" ? window.innerHeight : 800) - 120
        )
      );
      setPos({ x: nextX, y: nextY });
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
  };

  return (
    <div
      data-ui-v2="draggable-modal"
      style={{
        left: `${pos.x}px`,
        top: `${pos.y}px`,
        boxShadow: "var(--elevation-2)",
      }}
      className={`fixed z-[110] bg-[var(--sys-surface-default)] border border-[var(--sys-border-strong)] rounded-lg flex flex-col overflow-hidden text-[var(--sys-fg-primary)] ${width} max-h-[85vh] ${className} ${
        isDragging ? "opacity-95 select-none" : ""
      }`}
    >
      {/* Header (44px standard, .type-section-title) */}
      <div
        onMouseDown={handleMouseDown}
        className="h-[44px] px-4 border-b border-[var(--sys-border-default)] bg-[var(--sys-surface-subtle)] flex items-center justify-between gap-2 cursor-move select-none shrink-0"
      >
        <div className="flex items-center gap-2 min-w-0">
          <GripHorizontal className="w-4 h-4 text-[var(--sys-fg-muted)] shrink-0" />
          {icon && <span className="shrink-0 flex items-center">{icon}</span>}
          <div className="type-section-title truncate flex items-center gap-2 min-w-0">
            {title}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-md text-[var(--sys-fg-muted)] hover:text-[var(--sys-fg-primary)] hover:bg-[var(--sys-surface-default)] transition-colors cursor-pointer shrink-0"
          aria-label="닫기"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body (single scroll area) */}
      <div className={`p-4 overflow-y-auto flex-1 min-h-0 ${contentClassName}`}>
        {children}
      </div>
    </div>
  );
}
