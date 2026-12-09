import React, { useState } from 'react';
import DraggableModal from './DraggableModal';
import { Column } from '../types';

interface TranslationConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  sourceColId: string | null;
  columns: Column[];
  onSave: (sourceColId: string, targetColId: string, direction: 'ENG>KOR' | 'KOR>ENG', prompt?: string) => void;
  onRemove: (sourceColId: string) => void;
}

export default function TranslationConfigModal({
  isOpen,
  onClose,
  sourceColId,
  columns,
  onSave,
  onRemove
}: TranslationConfigModalProps) {
  const sourceCol = columns.find(c => c.id === sourceColId);
  const [targetColId, setTargetColId] = useState<string>(sourceCol?.translationConfig?.targetColId || '');
  const [direction, setDirection] = useState<'ENG>KOR' | 'KOR>ENG'>(sourceCol?.translationConfig?.direction || 'KOR>ENG');
  const [prompt, setPrompt] = useState<string>(
    sourceCol?.translationConfig?.prompt ||
      "1. [영문으로 번역하고, 다른 수식어는 제외한 번역한 문장만 제시하며 아래 프롬프트를 적용]\n2. 역할: 당신은 전문적인 고객 소통 전문가이자 번역가입니다.\n3. 작업: 사용자가 한국어 문장이나 아이디어를 입력하면, 이를 고객에게 묻는 정중하고 자연스러운 영어 질문으로 변환하는 것이 당신의 임무입니다.\n4. 지시사항:\n입력된 한국어에 담긴 핵심 의도와 궁금증을 정확히 분석하세요.\n해당 궁금증을 고객에게 명확하고 전문적으로 묻는 영어 질문을 작성하세요.사용자가 뉘앙스를 확인할 수 있도록 영어 질문을 먼저 제시하고, 그 아래에 해당 영어 질문의 한국어 번역을 제공하세요.\n5. 출력 형식:\n[영어 질문] (예: Could you please clarify...)\n[한글 번역] (예: ...에 대해 명확히 설명해 주실 수 있나요?)"
  );

  // Update state when modal opens
  React.useEffect(() => {
    if (isOpen && sourceColId) {
      const col = columns.find(c => c.id === sourceColId);
      setTargetColId(col?.translationConfig?.targetColId || '');
      setDirection(col?.translationConfig?.direction || 'KOR>ENG');
      setPrompt(
        col?.translationConfig?.prompt ||
          "1. [영문으로 번역하고, 다른 수식어는 제외한 번역한 문장만 제시하며 아래 프롬프트를 적용]\n2. 역할: 당신은 전문적인 고객 소통 전문가이자 번역가입니다.\n3. 작업: 사용자가 한국어 문장이나 아이디어를 입력하면, 이를 고객에게 묻는 정중하고 자연스러운 영어 질문으로 변환하는 것이 당신의 임무입니다.\n4. 지시사항:\n입력된 한국어에 담긴 핵심 의도와 궁금증을 정확히 분석하세요.\n해당 궁금증을 고객에게 명확하고 전문적으로 묻는 영어 질문을 작성하세요.사용자가 뉘앙스를 확인할 수 있도록 영어 질문을 먼저 제시하고, 그 아래에 해당 영어 질문의 한국어 번역을 제공하세요.\n5. 출력 형식:\n[영어 질문] (예: Could you please clarify...)\n[한글 번역] (예: ...에 대해 명확히 설명해 주실 수 있나요?)"
      );
    }
  }, [isOpen, sourceColId, columns]);

  if (!isOpen || !sourceColId) return null;

  return (
    <DraggableModal isOpen={isOpen} onClose={onClose} title="자동 번역 설정" >
      <div className="p-4 flex flex-col gap-4 text-sm w-[500px]">
        <p className="text-brand-on-surface-variant mb-2">
          선택한 열(<strong>{sourceCol?.label}</strong>)의 텍스트가 변경될 때, 지정된 방향으로 자동 번역하여 대상 열에 반환합니다.
        </p>
        
        <div className="flex flex-col gap-1.5">
          <label className="font-semibold text-brand-on-surface">요청 프롬프트 (System Prompt)</label>
          <textarea 
            className="w-full px-3 py-2 border border-brand-outline rounded bg-brand-surface-high focus:outline-none focus:ring-1 focus:ring-brand-primary h-32 resize-y text-xs"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="LLM에게 전달할 시스템 프롬프트를 입력하세요."
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="font-semibold text-brand-on-surface">번역 방향</label>
          <select 
            className="w-full px-3 py-2 border border-brand-outline rounded bg-brand-surface-high focus:outline-none focus:ring-1 focus:ring-brand-primary"
            value={direction}
            onChange={(e) => setDirection(e.target.value as 'ENG>KOR' | 'KOR>ENG')}
          >
            <option value="KOR>ENG">한국어 ➔ 영어 (KOR {'>'} ENG)</option>
            <option value="ENG>KOR">영어 ➔ 한국어 (ENG {'>'} KOR)</option>
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="font-semibold text-brand-on-surface">결과를 출력할 대상 열</label>
          <select 
            className="w-full px-3 py-2 border border-brand-outline rounded bg-brand-surface-high focus:outline-none focus:ring-1 focus:ring-brand-primary"
            value={targetColId}
            onChange={(e) => setTargetColId(e.target.value)}
          >
            <option value="">-- 열 선택 --</option>
            {columns.filter(c => c.id !== sourceColId && c.type !== 'button').map(c => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-end gap-2 mt-4 pt-4 border-t border-brand-outline-variant">
          {sourceCol?.translationConfig && (
             <button
              onClick={() => {
                onRemove(sourceColId);
                onClose();
              }}
              className="px-3 py-1.5 rounded text-red-600 hover:bg-red-50 border border-red-200 mr-auto"
             >
               설정 제거
             </button>
          )}
          <button 
            onClick={onClose}
            className="px-3 py-1.5 rounded hover:bg-brand-surface border border-brand-outline"
          >
            취소
          </button>
          <button 
            onClick={() => {
              if (!targetColId) {
                alert("대상 열을 선택해주세요.");
                return;
              }
              onSave(sourceColId, targetColId, direction, prompt);
              onClose();
            }}
            className="px-3 py-1.5 rounded bg-brand-primary text-white hover:bg-brand-primary/90"
          >
            저장
          </button>
        </div>
      </div>
    </DraggableModal>
  );
}
