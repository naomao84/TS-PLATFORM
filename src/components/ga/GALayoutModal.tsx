/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
      <div className="bg-slate-900 border border-slate-750 rounded-2xl shadow-2xl w-full max-w-2xl flex flex-col overflow-hidden text-slate-100 animate-fade-slide-up max-h-[90vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-850">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-slate-100">
                G/A 도면 분야별 LAYOUT 관리
              </h3>
              <p className="text-xs text-slate-400">
                선장, 선체, 기관, 전기 등 분야별 담당자 작업 내용을 분리하여 독립적으로 검토할 수 있습니다.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Content */}
        <div className="p-6 flex-1 overflow-y-auto flex flex-col gap-6">
          {/* Top Actions: Add Layout button & Reset */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                onClick={startCreate}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>새 LAYOUT 추가</span>
              </button>
              <button
                onClick={handleResetDefaults}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-750 border border-slate-700 text-slate-300 text-xs font-medium transition-all cursor-pointer"
                title="기본 5대 전문 분야 레이아웃으로 복원"
              >
                <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
                <span>기본값 복원</span>
              </button>
            </div>
            <span className="text-xs text-slate-400 font-mono">
              총 {layouts.length}개 레이아웃
            </span>
          </div>

          {/* Form (Create / Edit) */}
          {(isCreating || editingLayout) && (
            <form
              onSubmit={handleSaveForm}
              className="p-4 rounded-xl border border-indigo-500/40 bg-indigo-950/20 flex flex-col gap-3 animate-fade-slide-up"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-indigo-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  {isCreating ? '신규 LAYOUT 등록' : `LAYOUT 편집: ${editingLayout?.name}`}
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setIsCreating(false);
                    setEditingLayout(null);
                  }}
                  className="text-slate-400 hover:text-slate-200 text-xs cursor-pointer"
                >
                  닫기
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">
                    LAYOUT 명칭 <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="예: 선장 (Outfitting) LAYOUT"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 focus:outline-hidden focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">
                    매칭 부서 / 분야 키워드 (쉼표 구분)
                  </label>
                  <input
                    type="text"
                    placeholder="예: 선장, 의장, 선체의장, Outfitting"
                    value={formDepartments}
                    onChange={(e) => setFormDepartments(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 focus:outline-hidden focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="text-xs">
                <label className="block text-slate-300 font-semibold mb-1">
                  설명 / 검토 목적
                </label>
                <input
                  type="text"
                  placeholder="예: 선체의장 및 데크 기기 배치 검토 내용만 표시"
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 focus:outline-hidden focus:border-indigo-500"
                />
              </div>

              {/* Color picker */}
              <div className="text-xs">
                <label className="block text-slate-300 font-semibold mb-1">
                  테마 색상
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => setFormColor(preset.value)}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] transition-all cursor-pointer ${
                        formColor === preset.value
                          ? 'border-white bg-slate-800 text-white ring-1 ring-white/50'
                          : 'border-slate-750 bg-slate-900/60 text-slate-300 hover:border-slate-600'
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

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setIsCreating(false);
                    setEditingLayout(null);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 text-xs font-semibold cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md transition-all cursor-pointer"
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
                      ? 'border-indigo-500 bg-indigo-950/30 ring-1 ring-indigo-500 shadow-md'
                      : 'border-slate-800 bg-slate-850 hover:border-slate-700 hover:bg-slate-800/80'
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
                        <h4 className="font-bold text-sm text-slate-100 truncate">
                          {layout.name}
                        </h4>
                        {isActive && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500 text-white">
                            현재 선택됨
                          </span>
                        )}
                        {layout.isDefault && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-800 border border-slate-700 text-slate-400 font-mono">
                            기본
                          </span>
                        )}
                      </div>
                      {layout.description && (
                        <p className="text-xs text-slate-400 truncate mt-0.5">
                          {layout.description}
                        </p>
                      )}
                      {layout.departments && layout.departments.length > 0 && (
                        <div className="flex items-center gap-1 mt-1 flex-wrap">
                          <span className="text-[10px] text-slate-400">적용 분야:</span>
                          {layout.departments.map((dept) => (
                            <span
                              key={dept}
                              className="px-1.5 py-0.2 rounded bg-slate-800 border border-slate-750 text-slate-300 text-[10px]"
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
                      className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-slate-300"
                      title="해당 레이아웃에 표시되는 마크업/노트 건수"
                    >
                      {count}건
                    </span>

                    <button
                      onClick={() => onSelectLayout(layout.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        isActive
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700'
                      }`}
                    >
                      {isActive ? '적용 중' : '선택'}
                    </button>

                    {layout.id !== 'all' && (
                      <>
                        <button
                          onClick={() => startEdit(layout)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 cursor-pointer"
                          title="레이아웃 속성 수정"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteLayout(layout.id)}
                          className="p-1.5 rounded-lg text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 cursor-pointer"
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

        {/* Modal Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-800 bg-slate-850">
          <div className="text-xs text-slate-400">
            상단 대시보드 드롭다운에서 언제든지 빠르게 레이아웃을 전환할 수 있습니다.
          </div>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-750 border border-slate-700 text-slate-200 text-xs font-semibold cursor-pointer transition-all"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
