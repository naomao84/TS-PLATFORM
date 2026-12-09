/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { SideDrawer, Button } from '../../shared/ui';
import {
  X,
  Plus,
  Trash2,
  Edit2,
  Check,
  Layers,
  Sparkles,
  RotateCcw,
  Palette,
  ShieldAlert,
} from 'lucide-react';
import { GALayout, DEFAULT_GA_LAYOUTS, GAAnnotation } from './gaTypes';

interface GALayoutModalProps {
  layouts: GALayout[];
  activeLayoutId: string;
  annotations: GAAnnotation[];
  onSelectLayout: (layoutId: string) => void;
  onUpdateLayouts: (newLayouts: GALayout[]) => void;
  onClose: () => void;
}

const COLOR_PRESETS = [
  { label: 'Indigo', value: '#6366f1' },
  { label: 'Purple (선장)', value: '#8b5cf6' },
  { label: 'Sky (선체)', value: '#38bdf8' },
  { label: 'Emerald (기관)', value: '#10b981' },
  { label: 'Amber (전기)', value: '#f59e0b' },
  { label: 'Pink (선주/선급)', value: '#ec4899' },
  { label: 'Rose', value: '#f43f5e' },
  { label: 'Cyan', value: '#06b6d4' },
  { label: 'Teal', value: '#14b8a6' },
  { label: 'Slate', value: '#64748b' },
];

export default function GALayoutModal({
  layouts,
  activeLayoutId,
  annotations,
  onSelectLayout,
  onUpdateLayouts,
  onClose,
}: GALayoutModalProps) {
  const [editingLayout, setEditingLayout] = useState<GALayout | null>(null);
  const [isCreating, setIsCreating] = useState<boolean>(false);

  // Form states
  const [formName, setFormName] = useState<string>('');
  const [formDesc, setFormDesc] = useState<string>('');
  const [formDepartments, setFormDepartments] = useState<string>('');
  const [formColor, setFormColor] = useState<string>('#8b5cf6');

  const startCreate = () => {
    setIsCreating(true);
    setEditingLayout(null);
    setFormName('');
    setFormDesc('');
    setFormDepartments('');
    setFormColor('#8b5cf6');
  };

  const startEdit = (layout: GALayout) => {
    setIsCreating(false);
    setEditingLayout(layout);
    setFormName(layout.name);
    setFormDesc(layout.description || '');
    setFormDepartments((layout.departments || []).join(', '));
    setFormColor(layout.color || '#6366f1');
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      alert('LAYOUT 명칭을 입력해주세요.');
      return;
    }

    const deptArray = formDepartments
      .split(',')
      .map((d) => d.trim())
      .filter(Boolean);

    if (isCreating) {
      const newLayout: GALayout = {
        id: `layout-${Date.now()}`,
        name: formName.trim(),
        description: formDesc.trim() || undefined,
        departments: deptArray,
        color: formColor,
        isDefault: false,
        createdAt: new Date().toISOString(),
      };
      const updated = [...layouts, newLayout];
      onUpdateLayouts(updated);
      onSelectLayout(newLayout.id);
      setIsCreating(false);
      setEditingLayout(null);
    } else if (editingLayout) {
      const updated = layouts.map((l) =>
        l.id === editingLayout.id
          ? {
              ...l,
              name: formName.trim(),
              description: formDesc.trim() || undefined,
              departments: deptArray,
              color: formColor,
            }
          : l
      );
      onUpdateLayouts(updated);
      setEditingLayout(null);
    }
  };

  const handleDeleteLayout = (layoutId: string) => {
    if (layoutId === 'all') {
      alert('전체 레이아웃(ALL)은 삭제할 수 없습니다.');
      return;
    }
    if (confirm('이 LAYOUT을 삭제하시겠습니까? (기존에 작성된 마크업 데이터는 유지됩니다)')) {
      const updated = layouts.filter((l) => l.id !== layoutId);
      onUpdateLayouts(updated);
      if (activeLayoutId === layoutId) {
        onSelectLayout('all');
      }
      if (editingLayout?.id === layoutId) {
        setEditingLayout(null);
      }
    }
  };

  const handleResetDefaults = () => {
    if (confirm('기본 5대 전문 분야(선장, 선체, 기관, 전기, 선주/선급) LAYOUT 목록으로 초기화하시겠습니까?')) {
      onUpdateLayouts(DEFAULT_GA_LAYOUTS);
      onSelectLayout('all');
      setIsCreating(false);
      setEditingLayout(null);
    }
  };

  return (
    <SideDrawer
      isOpen={true}
      onClose={onClose}
      title="G/A 도면 분야별 LAYOUT 관리"
      subtitle="선장, 선체, 기관, 전기 등 분야별 담당자 작업 내용을 분리하여 독립적으로 검토할 수 있습니다."
      width="600px"
      modal={false}
      footer={
        <div className="flex items-center justify-between gap-2 w-full">
          <div className="text-xs text-[var(--fg-muted)]">
            상단 대시보드 드롭다운에서 언제든지 빠르게 레이아웃을 전환할 수 있습니다.
          </div>
          <Button type="button" variant="primary" size="sm" onClick={onClose}>
            닫기
          </Button>
        </div>
      }
    >
      {/* Modal Content */}
      <div className="p-6 flex flex-col gap-6">
          {/* Top Actions: Add Layout button & Reset */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                onClick={startCreate}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-accent hover:bg-accent-hover text-accent-on text-xs font-semibold shadow-md transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>새 LAYOUT 추가</span>
              </button>
              <button
                onClick={handleResetDefaults}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--surface-default)] hover:bg-[var(--surface-subtle)] border border-[var(--border-default)] text-[var(--fg-secondary)] text-xs font-medium transition-all cursor-pointer"
                title="기본 5대 전문 분야 레이아웃으로 복원"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
                <span>기본값 복원</span>
              </button>
            </div>
            <span className="text-xs text-[var(--fg-muted)] font-mono tabular-nums">
              총 {layouts.length}개 레이아웃
            </span>
          </div>

          {/* Form (Create / Edit) */}
          {(isCreating || editingLayout) && (
            <form
              onSubmit={handleSaveForm}
              className="p-4 rounded-xl border border-accent/40 bg-accent-soft flex flex-col gap-3 animate-fade-slide-up"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-accent flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  {isCreating ? '신규 LAYOUT 등록' : `LAYOUT 편집: ${editingLayout?.name}`}
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setIsCreating(false);
                    setEditingLayout(null);
                  }}
                  className="text-[var(--fg-muted)] hover:text-[var(--fg-primary)] text-xs cursor-pointer"
                >
                  닫기
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-[var(--fg-secondary)] font-semibold mb-1">
                    LAYOUT 명칭 <span className="text-danger">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="예: 선장 (Outfitting) LAYOUT"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    className="w-full bg-[var(--surface-canvas)] border border-[var(--border-default)] rounded-lg px-3 py-1.5 text-[var(--fg-primary)] focus:outline-hidden focus:border-accent/35"
                  />
                </div>

                <div>
                  <label className="block text-[var(--fg-secondary)] font-semibold mb-1">
                    매칭 부서 / 분야 키워드 (쉼표 구분)
                  </label>
                  <input
                    type="text"
                    placeholder="예: 선장, 의장, 선체의장, Outfitting"
                    value={formDepartments}
                    onChange={(e) => setFormDepartments(e.target.value)}
                    className="w-full bg-[var(--surface-canvas)] border border-[var(--border-default)] rounded-lg px-3 py-1.5 text-[var(--fg-primary)] focus:outline-hidden focus:border-accent/35"
                  />
                </div>
              </div>

              <div className="text-xs">
                <label className="block text-[var(--fg-secondary)] font-semibold mb-1">
                  설명 / 검토 목적
                </label>
                <input
                  type="text"
                  placeholder="예: 선체의장 및 데크 기기 배치 검토 내용만 표시"
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  className="w-full bg-[var(--surface-canvas)] border border-[var(--border-default)] rounded-lg px-3 py-1.5 text-[var(--fg-primary)] focus:outline-hidden focus:border-accent/35"
                />
              </div>

              {/* Color picker */}
              <div className="text-xs">
                <label className="block text-[var(--fg-secondary)] font-semibold mb-1">
                  테마 색상
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => setFormColor(preset.value)}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs transition-all cursor-pointer ${
                        formColor === preset.value
                          ? 'border-[var(--border-strong)] bg-[var(--surface-default)] text-[var(--fg-primary)] ring-1 ring-accent'
                          : 'border-[var(--border-default)] bg-[var(--surface-canvas)] text-[var(--fg-secondary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: preset.value }}
                      />
                      <span>{preset.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-default)]">
                <button
                  type="button"
                  onClick={() => {
                    setIsCreating(false);
                    setEditingLayout(null);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-[var(--border-default)] text-[var(--fg-secondary)] hover:bg-[var(--surface-default)] text-xs font-semibold cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-accent-on text-xs font-semibold shadow-md transition-all cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isCreating ? 'LAYOUT 등록' : '저장하기'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Layout List Cards */}
          <div className="grid grid-cols-1 gap-2.5">
            {layouts.map((layout) => {
              const isActive = activeLayoutId === layout.id;
              // Count annotations belonging to this layout
              const count = annotations.filter((a) => {
                if (layout.id === 'all') return true;
                if (a.layoutId === layout.id) return true;
                if (a.category) {
                  const c = a.category.toLowerCase().trim();
                  if (layout.name.toLowerCase().includes(c)) return true;
                  if (layout.departments?.some((d) => c.includes(d.toLowerCase()))) return true;
                }
                const dept = a.noteData?.author?.department;
                if (dept && layout.departments?.some((d) => dept.toLowerCase().includes(d.toLowerCase()))) {
                  return true;
                }
                return false;
              }).length;

              return (
                <div
                  key={layout.id}
                  className={`p-3.5 rounded-xl border transition-all flex items-center justify-between gap-3 ${
                    isActive
                      ? 'border-accent/35 bg-accent-soft ring-1 ring-accent/35 shadow-md'
                      : 'border-[var(--border-default)] bg-[var(--surface-default)] hover:border-[var(--border-default)] hover:bg-[var(--surface-default)]'
                  }`}
                >
                  <div
                    onClick={() => onSelectLayout(layout.id)}
                    className="flex-1 min-w-0 flex items-center gap-3 cursor-pointer"
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0 shadow-xs"
                      style={{ backgroundColor: layout.color || '#6366f1' }}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <h4 className="font-bold text-sm text-[var(--fg-primary)] truncate">
                          {layout.name}
                        </h4>
                        {isActive && (
                          <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-accent text-accent-on">
                            현재 선택됨
                          </span>
                        )}
                        {layout.isDefault && (
                          <span className="px-1.5 py-0.5 rounded text-xs bg-[var(--surface-default)] border border-[var(--border-default)] text-[var(--fg-muted)] font-mono tabular-nums">
                            기본
                          </span>
                        )}
                      </div>
                      {layout.description && (
                        <p className="text-xs text-[var(--fg-muted)] truncate mt-0.5">
                          {layout.description}
                        </p>
                      )}
                      {layout.departments && layout.departments.length > 0 && (
                        <div className="flex items-center gap-1 mt-1 flex-wrap">
                          <span className="text-xs text-[var(--fg-muted)]">적용 분야:</span>
                          {layout.departments.map((dept) => (
                            <span
                              key={dept}
                              className="px-1.5 py-0.2 rounded bg-[var(--surface-default)] border border-[var(--border-default)] text-[var(--fg-secondary)] text-xs"
                            >
                              {dept}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className="px-2 py-1 rounded-lg bg-[var(--surface-canvas)] border border-[var(--border-default)] text-xs font-mono tabular-nums text-[var(--fg-secondary)]"
                      title="해당 레이아웃에 표시되는 마크업/노트 건수"
                    >
                      {count}건
                    </span>

                    <button
                      onClick={() => onSelectLayout(layout.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        isActive
                          ? 'bg-accent text-accent-on shadow-xs'
                          : 'bg-[var(--surface-default)] hover:bg-[var(--surface-subtle)] text-[var(--fg-primary)] border border-[var(--border-default)]'
                      }`}
                    >
                      {isActive ? '적용 중' : '선택'}
                    </button>

                    {layout.id !== 'all' && (
                      <>
                        <button
                          onClick={() => startEdit(layout)}
                          className="p-1.5 rounded-lg text-[var(--fg-muted)] hover:text-[var(--fg-primary)] hover:bg-[var(--surface-default)] cursor-pointer"
                          title="레이아웃 속성 수정"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteLayout(layout.id)}
                          className="p-1.5 rounded-lg text-danger hover:text-danger hover:bg-danger-soft cursor-pointer"
                          title="레이아웃 삭제"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
      </div>
    </SideDrawer>
  );
}
