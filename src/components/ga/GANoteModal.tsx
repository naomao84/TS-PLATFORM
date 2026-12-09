/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { X, Check, Trash2, User, Clock, Building, Tag, AlertCircle, ShieldAlert, Layers } from 'lucide-react';
import { GAAnnotation, GALayout, DEFAULT_GA_LAYOUTS } from './gaTypes';

interface GANoteModalProps {
  annotation: GAAnnotation;
  layouts?: GALayout[];
  activeLayoutId?: string;
  currentUser: {
    id: string;
    name: string;
    department?: string;
  };
  onSave: (updated: GAAnnotation) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

export default function GANoteModal({
  annotation,
  layouts = DEFAULT_GA_LAYOUTS,
  activeLayoutId,
  currentUser,
  onSave,
  onDelete,
  onClose,
}: GANoteModalProps) {
  const isNew = !annotation.noteData?.title;

  const [title, setTitle] = useState(annotation.noteData?.title || '');
  const [content, setContent] = useState(annotation.noteData?.content || '');
  const [status, setStatus] = useState<'OPEN' | 'IN_PROGRESS' | 'RESOLVED'>(
    annotation.noteData?.status || 'OPEN'
  );
  const [priority, setPriority] = useState<'HIGH' | 'MEDIUM' | 'LOW'>(
    annotation.noteData?.priority || 'MEDIUM'
  );
  const [layoutId, setLayoutId] = useState<string>(
    annotation.layoutId || activeLayoutId || 'layout-hull'
  );
  const [category, setCategory] = useState<string>(
    annotation.category || '선체'
  );

  const author = annotation.noteData?.author || {
    id: currentUser.id || 'user-unknown',
    name: currentUser.name || '검토자',
    department: currentUser.department || '설계팀',
  };

  const createdAt = annotation.noteData?.createdAt || new Date().toISOString();

  const handleSave = () => {
    if (!title.trim()) {
      alert('검토 제목을 입력해주세요.');
      return;
    }

    const selectedLayout = layouts.find((l) => l.id === layoutId);

    const updated: GAAnnotation = {
      ...annotation,
      layoutId,
      category: category || selectedLayout?.name.split(' ')[0] || '일반',
      noteData: {
        title: title.trim(),
        content: content.trim(),
        status,
        priority,
        author,
        createdAt,
        updatedAt: new Date().toISOString(),
        lastEditedBy: {
          id: currentUser.id || 'user-editor',
          name: currentUser.name || '수정자',
          department: currentUser.department || '설계팀',
        },
      },
    };

    onSave(updated);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
      <div className="bg-brand-surface border border-brand-outline-variant rounded-xl shadow-2xl w-full max-w-lg flex flex-col overflow-hidden text-brand-on-surface animate-fade-slide-up">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-brand-outline bg-brand-surface-high">
          <div className="flex items-center gap-2.5">
            <span
              className={`w-3 h-3 rounded-full ${
                status === 'RESOLVED'
                  ? 'bg-emerald-500'
                  : status === 'IN_PROGRESS'
                  ? 'bg-amber-500'
                  : 'bg-rose-500'
              }`}
            />
            <h3 className="font-bold text-base text-brand-on-surface">
              {isNew ? '새 도면 검토 노트 작성' : '도면 검토 노트 상세'}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-brand-surface-highest text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* User Stamp Imprint (불변 각인) */}
        <div className="px-5 py-3 bg-brand-surface-low border-b border-brand-outline text-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1.5 font-semibold text-brand-primary">
                <User className="w-3.5 h-3.5" />
                {author.name}
              </span>
              <span className="flex items-center gap-1 text-brand-on-surface-variant">
                <Building className="w-3.5 h-3.5" />
                {author.department}
              </span>
            </div>
            <span className="flex items-center gap-1 text-brand-on-surface-variant font-mono text-[11px]">
              <Clock className="w-3.5 h-3.5" />
              {new Date(createdAt).toLocaleString('ko-KR')}
            </span>
          </div>

          <div className="mt-2 flex items-center justify-between text-[11px] text-brand-on-surface-variant bg-brand-surface/60 px-2.5 py-1 rounded border border-brand-outline/50">
            <span>자유 협업 정책: 타 사용자도 검토 내용 수정 및 완료 처리가 가능합니다.</span>
            {annotation.noteData?.lastEditedBy && (
              <span className="text-amber-400">
                최종 수정: {annotation.noteData.lastEditedBy.name}
              </span>
            )}
          </div>
        </div>

        {/* Body Fields */}
        <div className="p-5 flex flex-col gap-4 text-xs">
          {/* Status & Priority */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-brand-on-surface-variant font-semibold mb-1">
                진행 상태
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as any)}
                className="w-full bg-brand-surface-high border border-brand-outline rounded-lg px-3 py-2 text-brand-on-surface font-semibold focus:outline-hidden focus:border-brand-primary cursor-pointer"
              >
                <option value="OPEN">🔴 조치 필요 (OPEN)</option>
                <option value="IN_PROGRESS">🟡 검토/수정 중 (IN_PROGRESS)</option>
                <option value="RESOLVED">🟢 조치 완료 (RESOLVED)</option>
              </select>
            </div>
            <div>
              <label className="block text-brand-on-surface-variant font-semibold mb-1">
                중요도
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as any)}
                className="w-full bg-brand-surface-high border border-brand-outline rounded-lg px-3 py-2 text-brand-on-surface font-semibold focus:outline-hidden focus:border-brand-primary cursor-pointer"
              >
                <option value="HIGH">🚨 상 (HIGH)</option>
                <option value="MEDIUM">⚖️ 중 (MEDIUM)</option>
                <option value="LOW">💡 하 (LOW)</option>
              </select>
            </div>
          </div>

          {/* 소속 분야 / LAYOUT 선택 */}
          <div>
            <label className="block text-brand-on-surface-variant font-semibold mb-1 flex items-center justify-between">
              <span className="flex items-center gap-1">
                <Layers className="w-3.5 h-3.5 text-brand-primary" />
                소속 분야 (LAYOUT)
              </span>
              <span className="text-[11px] text-brand-on-surface-variant">
                분야별 담당자만 조망하도록 지정
              </span>
            </label>
            <select
              value={layoutId}
              onChange={(e) => {
                const lid = e.target.value;
                setLayoutId(lid);
                const l = layouts.find((item) => item.id === lid);
                if (l) {
                  setCategory(l.name.split(' ')[0] || '일반');
                }
              }}
              className="w-full bg-brand-surface-high border border-brand-outline rounded-lg px-3 py-2 text-brand-on-surface font-semibold focus:outline-hidden focus:border-brand-primary cursor-pointer"
            >
              {layouts.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>

          {/* Title */}
          <div>
            <label className="block text-brand-on-surface-variant font-semibold mb-1">
              검토 제목
            </label>
            <input
              type="text"
              placeholder="예: No.3 카고탱크 매니폴드 간섭 재검토 요청"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-brand-surface-high border border-brand-outline rounded-lg px-3 py-2 text-brand-on-surface text-sm focus:outline-hidden focus:border-brand-primary"
            />
          </div>

          {/* Content */}
          <div>
            <label className="block text-brand-on-surface-variant font-semibold mb-1">
              상세 검토 내용 및 지시사항
            </label>
            <textarea
              rows={5}
              placeholder="도면의 특정 위치에 대한 설계 변경 요청, 배관 간섭 문제, 선급 룰 확인 사항 등을 상세히 기재하세요."
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="w-full bg-brand-surface-high border border-brand-outline rounded-lg p-3 text-brand-on-surface text-xs focus:outline-hidden focus:border-brand-primary resize-none"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-4 border-t border-brand-outline bg-brand-surface-high">
          {!isNew ? (
            <button
              onClick={() => {
                if (confirm('이 검토 노트를 삭제하시겠습니까?')) {
                  onDelete(annotation.id);
                  onClose();
                }
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-rose-400 hover:bg-rose-500/10 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              삭제
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-brand-outline text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface text-xs font-semibold cursor-pointer"
            >
              취소
            </button>
            <button
              onClick={handleSave}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-primary text-white hover:bg-brand-primary-container text-xs font-semibold shadow-md transition-colors cursor-pointer"
            >
              <Check className="w-4 h-4" />
              {isNew ? '노트 생성' : '변경사항 저장'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
