import React, { useState, useEffect } from 'react';
import DraggableModal from './DraggableModal';
import { Column, Requirement, KeywordExtractionProgress } from '../types';
import {
  Sparkles,
  Play,
  StopCircle,
  RefreshCw,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Plus,
  Trash2,
  Save,
  Clock,
  Check,
  AlertCircle,
  Hourglass,
  Layers,
  Search,
  Sliders,
  Activity,
  Minus,
} from 'lucide-react';

export const DEFAULT_KEYWORD_EXTRACTION_PROMPT = `You are a Systems Engineering (SE) expert and Senior Systems Engineer.
Conduct a 'System Function and Constraint Analysis' based on the [Requirements] and output strictly in **Korean(한국어)**.

[Instructions]
1. Exception (No Output): If input is <= 20 chars, abort immediately and **output absolutely nothing**.
2. Preserve Critical Specs: Quantitative values, units, Levels, Classes, and certifications MUST be preserved. Do not omit them.
3. Compress into Noun Phrases: Do NOT copy long sentences. Aggressively remove unnecessary predicates (e.g., "must include", "should be equipped with"), particles, and filler words. Combine the [Critical Spec + Core Object/Function] into a short, concise, and impactful 'Noun Phrase'.
   * ❌ BAD (Too long/Sentence): 인증된 Level1 및 Class 1 & VI 통합 함상 항공 시설을 갖추어야 함
   * ❌ BAD (Abstract/Missing Spec): 통합 함상 항공 시설
   * ⭕ GOOD (Preserved Spec + Compressed Noun Phrase): Level1/Class 1&VI 통합 함상항공시설
4. Strict & Flexible Selection (1-3): Dynamically extract 1 to 3 keywords. NEVER force exactly 3.

[Output Format] (⚠️Apply ONLY if > 20 chars)
⚠️(WARNING: DO NOT list horizontally. MUST use vertical bullet points (-) ONLY)
- [Compressed Noun Phrase preserving specs]
... (Output dynamically based on selected count, max 3)

[Requirements]
(Insert text to analyze here)`;

interface KeywordExtractionModalProps {
  isOpen: boolean;
  onClose: () => void;
  sourceColId: string | null;
  columns: Column[];
  requirements: Requirement[];
  selectedIds?: string[];
  isTauriApp: boolean;
  onSaveConfig: (sourceColId: string, targetColId: string, prompt: string, onlyEmpty: boolean, concurrency?: number) => void;
  onRemoveConfig: (sourceColId: string) => void;
  onAddNewColumn?: (label: string) => string;
  onExecute: (params: {
    sourceColId: string;
    targetColId: string;
    prompt: string;
    scope: 'onlyEmpty' | 'selected' | 'all';
    concurrency: number;
  }) => Promise<void>;
  isExtracting: boolean;
  extractionProgress: KeywordExtractionProgress;
  onCancelExtraction: () => void;
}

export default function KeywordExtractionModal({
  isOpen,
  onClose,
  sourceColId,
  columns,
  requirements,
  selectedIds = [],
  isTauriApp,
  onSaveConfig,
  onRemoveConfig,
  onAddNewColumn,
  onExecute,
  isExtracting,
  extractionProgress,
  onCancelExtraction,
}: KeywordExtractionModalProps) {
  const sourceCol = columns.find((c) => c.id === sourceColId);
  const [activeTab, setActiveTab] = useState<'config' | 'status'>('config');
  const [targetColId, setTargetColId] = useState<string>('');
  const [prompt, setPrompt] = useState<string>(DEFAULT_KEYWORD_EXTRACTION_PROMPT);
  const [scope, setScope] = useState<'onlyEmpty' | 'selected' | 'all'>('onlyEmpty');
  const [concurrency, setConcurrency] = useState<number>(4);
  const [isPromptExpanded, setIsPromptExpanded] = useState<boolean>(false);
  const [newColName, setNewColName] = useState<string>('핵심 키워드');
  const [showNewColInput, setShowNewColInput] = useState<boolean>(false);

  // Status view filter states
  const [statusFilter, setStatusFilter] = useState<'all' | 'processing' | 'pending' | 'done' | 'error'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  useEffect(() => {
    if (isOpen && sourceColId) {
      const col = columns.find((c) => c.id === sourceColId);
      if (col?.keywordConfig) {
        setTargetColId(col.keywordConfig.targetColId || '');
        setPrompt(col.keywordConfig.prompt || DEFAULT_KEYWORD_EXTRACTION_PROMPT);
        if (col.keywordConfig.onlyEmpty !== undefined) {
          setScope(col.keywordConfig.onlyEmpty ? 'onlyEmpty' : 'all');
        }
        if (col.keywordConfig.concurrency !== undefined) {
          setConcurrency(col.keywordConfig.concurrency);
        } else {
          setConcurrency(4);
        }
      } else {
        const candidate = columns.find(
          (c) =>
            c.id !== sourceColId &&
            c.type !== 'button' &&
            (c.label.includes('키워드') || c.id.includes('keyword'))
        );
        if (candidate) {
          setTargetColId(candidate.id);
        } else {
          setTargetColId('');
        }
        setPrompt(DEFAULT_KEYWORD_EXTRACTION_PROMPT);
        setScope('onlyEmpty');
        setConcurrency(4);
      }

      // If already extracting when modal opens, switch to status tab
      if (isExtracting || (extractionProgress.total > 0 && extractionProgress.current > 0)) {
        setActiveTab('status');
      } else {
        setActiveTab('config');
      }
    }
  }, [isOpen, sourceColId, columns]);

  // When extraction starts, switch to status tab
  useEffect(() => {
    if (isExtracting) {
      setActiveTab('status');
    }
  }, [isExtracting]);

  if (!isOpen || !sourceColId) return null;

  // Calculate row counts based on current targetColId and scope
  const validSourceRows = requirements.filter((r) => {
    const text = sourceColId === 'title' ? r.title : r.customColumns?.[sourceColId];
    return text && typeof text === 'string' && text.trim().length > 0;
  });

  const emptyTargetRows = validSourceRows.filter((r) => {
    if (!targetColId) return true;
    const targetVal = targetColId === 'title' ? r.title : r.customColumns?.[targetColId];
    return !targetVal || (typeof targetVal === 'string' && targetVal.trim().length === 0);
  });

  const selectedTargetRows = validSourceRows.filter((r) => selectedIds.includes(r.id));

  const handleCreateNewColumn = () => {
    if (!newColName.trim() || !onAddNewColumn) return;
    const newId = onAddNewColumn(newColName.trim());
    setTargetColId(newId);
    setShowNewColInput(false);
  };

  const handleStartExtraction = async () => {
    if (!targetColId) {
      alert('결과를 도출할 대상 열을 선택해 주세요.');
      return;
    }
    if (!isTauriApp) {
      alert('로컬 데스크톱(Tauri) 환경에서만 로컬 LLM 키워드 도출이 지원됩니다.');
      return;
    }
    // Save configuration automatically
    onSaveConfig(sourceColId, targetColId, prompt, scope === 'onlyEmpty', concurrency);

    // Close modal immediately so user can work on spreadsheet while it runs in background
    onClose();

    // Trigger background execution
    onExecute({
      sourceColId,
      targetColId,
      prompt,
      scope,
      concurrency,
    });
  };

  const handleSaveOnly = () => {
    if (!targetColId) {
      alert('결과를 도출할 대상 열을 선택해 주세요.');
      return;
    }
    onSaveConfig(sourceColId, targetColId, prompt, scope === 'onlyEmpty', concurrency);
    onClose();
  };

  const formatSeconds = (sec: number = 0) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Filtered task items for status view
  const filteredItems = (extractionProgress.items || []).filter((item) => {
    if (statusFilter !== 'all' && item.status !== statusFilter) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchTitle = item.title.toLowerCase().includes(q);
      const matchId = item.id.toLowerCase().includes(q);
      const matchResult = (item.result || '').toLowerCase().includes(q);
      return matchTitle || matchId || matchResult;
    }
    return true;
  });

  return (
    <DraggableModal
      isOpen={isOpen}
      onClose={onClose}
      title="AI 핵심 키워드 도출"
      icon={<Sparkles className="w-4 h-4 text-brand-primary" />}
      className="w-[620px] max-w-[94vw] max-h-[80vh] flex flex-col shadow-2xl rounded-xl overflow-hidden border border-brand-outline-variant bg-brand-surface"
      contentClassName="p-0 flex-1 flex flex-col overflow-hidden min-h-0"
    >
      {/* Top Tab Strip - Compact */}
      <div className="flex items-center justify-between px-4 pt-2 border-b border-brand-outline-variant bg-brand-surface-low shrink-0">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('config')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-t-lg transition-all flex items-center gap-1.5 cursor-pointer border-b-2 ${
              activeTab === 'config'
                ? 'border-brand-primary text-brand-primary bg-brand-surface'
                : 'border-transparent text-brand-on-surface-variant hover:text-brand-on-surface'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>도출 설정</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('status')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-t-lg transition-all flex items-center gap-1.5 cursor-pointer border-b-2 ${
              activeTab === 'status'
                ? 'border-brand-primary text-brand-primary bg-brand-surface'
                : 'border-transparent text-brand-on-surface-variant hover:text-brand-on-surface'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>작업현황</span>
            {isExtracting ? (
              <span className="flex items-center gap-1 ml-1 px-1.5 py-0.2 rounded-full bg-brand-primary text-white text-[10px] font-mono animate-pulse">
                <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                {extractionProgress.activeCount}건 ({extractionProgress.percentage}%)
              </span>
            ) : extractionProgress.total > 0 ? (
              <span className="ml-1 px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-mono">
                {extractionProgress.doneCount}/{extractionProgress.total}
              </span>
            ) : null}
          </button>
        </div>

        <div className="text-[11px] text-brand-on-surface-variant flex items-center gap-1 pb-1">
          <span className="text-[10px]">기준:</span>
          <span className="px-1.5 py-0.5 bg-brand-surface-high border border-brand-outline-variant rounded text-[11px] font-semibold text-brand-on-surface truncate max-w-[130px]">
            {sourceCol?.label || sourceColId}
          </span>
        </div>
      </div>

      {/* Main Tab Content Area - Compact Scrollable */}
      <div className="flex-1 overflow-y-auto p-4 min-h-0 custom-scrollbar">
        {activeTab === 'config' ? (
          <div className="flex flex-col gap-3.5">
            {/* Guide Text */}
            <div className="text-xs text-brand-on-surface-variant leading-relaxed bg-brand-surface-high/70 p-2.5 rounded-lg border border-brand-outline-variant">
              선택한 <strong className="text-brand-on-surface">[{sourceCol?.label || sourceColId}]</strong> 열의 요구조건을 로컬 LLM이 심층 분석하여 설계 맥락이 담긴 복합 핵심 기술 키워드를 추출합니다.
            </div>

            {/* Source & Target Columns */}
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-semibold text-brand-on-surface">분석 원본 열</label>
                <div className="px-2.5 py-1.5 border border-brand-outline rounded-lg bg-brand-surface-low text-xs font-medium text-brand-on-surface flex items-center justify-between">
                  <span className="font-semibold truncate">{sourceCol?.label || sourceColId}</span>
                  <span className="text-[10px] text-brand-on-surface-variant font-mono">({sourceColId})</span>
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold text-brand-on-surface">
                    결과 대상 열
                  </label>
                  {onAddNewColumn && !showNewColInput && (
                    <button
                      type="button"
                      onClick={() => setShowNewColInput(true)}
                      className="text-[10px] text-brand-primary hover:underline flex items-center gap-0.5 cursor-pointer font-medium"
                    >
                      <Plus className="w-3 h-3" /> 새 열
                    </button>
                  )}
                </div>

                {showNewColInput ? (
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={newColName}
                      onChange={(e) => setNewColName(e.target.value)}
                      placeholder="새 열 이름 (예: 핵심 키워드)"
                      className="flex-1 px-2 py-1.5 border border-brand-primary rounded-lg bg-brand-surface-high text-xs text-brand-on-surface focus:outline-none"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={handleCreateNewColumn}
                      className="px-2 py-1.5 bg-brand-primary text-white rounded-lg text-xs font-medium hover:bg-brand-primary/90"
                    >
                      생성
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowNewColInput(false)}
                      className="px-1.5 py-1.5 bg-brand-surface-highest text-brand-on-surface rounded-lg text-xs"
                    >
                      취소
                    </button>
                  </div>
                ) : (
                  <select
                    className="w-full px-2.5 py-1.5 border border-brand-outline rounded-lg bg-brand-surface-high focus:outline-none focus:ring-1 focus:ring-brand-primary text-xs font-medium text-brand-on-surface cursor-pointer"
                    value={targetColId}
                    onChange={(e) => setTargetColId(e.target.value)}
                    disabled={isExtracting}
                  >
                    <option value="">-- 대상 열 선택 --</option>
                    {columns
                      .filter((c) => c.id !== sourceColId && c.type !== 'button')
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label} ({c.id})
                        </option>
                      ))}
                  </select>
                )}
              </div>
            </div>

            {/* Concurrency Setting */}
            <div className="flex flex-col gap-2 p-3 rounded-lg bg-brand-surface border border-brand-outline-variant">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-brand-primary" />
                  <label className="text-xs font-semibold text-brand-on-surface">
                    LLM 동시 작업 건수 (기본 4개, 순차 투입)
                  </label>
                </div>
                <div className="flex items-center gap-1 bg-brand-surface-high border border-brand-outline-variant px-1.5 py-0.5 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setConcurrency((prev) => Math.max(1, prev - 1))}
                    disabled={isExtracting || concurrency <= 1}
                    className="p-1 text-brand-on-surface-variant hover:text-brand-on-surface disabled:opacity-40 cursor-pointer"
                    title="1 감소"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="font-mono text-xs font-bold text-brand-primary px-1.5 min-w-[2.2rem] text-center">
                    {concurrency}개
                  </span>
                  <button
                    type="button"
                    onClick={() => setConcurrency((prev) => Math.min(8, prev + 1))}
                    disabled={isExtracting || concurrency >= 8}
                    className="p-1 text-brand-on-surface-variant hover:text-brand-on-surface disabled:opacity-40 cursor-pointer"
                    title="1 증가"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {[1, 2, 4, 6, 8].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setConcurrency(num)}
                    disabled={isExtracting}
                    className={`px-2 py-0.5 rounded text-[11px] font-mono transition-colors cursor-pointer ${
                      concurrency === num
                        ? 'bg-brand-primary text-white font-bold'
                        : 'bg-brand-surface-high text-brand-on-surface-variant hover:text-brand-on-surface border border-brand-outline-variant'
                    }`}
                  >
                    {num}개 {num === 4 ? '(권장)' : ''}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-brand-on-surface-variant leading-tight">
                최대 {concurrency}개 작업을 동시 진행하며, 완료되는 즉시 다음 행을 순차적으로 투입합니다.
              </p>
            </div>

            {/* Scope Selection */}
            <div className="flex flex-col gap-1.5 p-3 rounded-lg bg-brand-surface border border-brand-outline-variant">
              <label className="text-xs font-semibold text-brand-on-surface">분석 대상 행 범위</label>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <label
                  className={`flex flex-col p-2 rounded-lg border cursor-pointer select-none transition-all ${
                    scope === 'onlyEmpty'
                      ? 'border-brand-primary bg-brand-primary/5 text-brand-on-surface'
                      : 'border-brand-outline-variant bg-brand-surface-high text-brand-on-surface-variant hover:bg-brand-surface-highest'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-semibold text-[11px]">
                    <input
                      type="radio"
                      name="scope"
                      value="onlyEmpty"
                      checked={scope === 'onlyEmpty'}
                      onChange={() => setScope('onlyEmpty')}
                      disabled={isExtracting}
                      className="text-brand-primary"
                    />
                    <span>비어 있는 행</span>
                  </div>
                  <div className="text-[10px] mt-1 pl-4 text-brand-on-surface-variant">
                    <strong className="text-brand-primary font-mono">{emptyTargetRows.length}개</strong> (권장)
                  </div>
                </label>

                <label
                  className={`flex flex-col p-2 rounded-lg border cursor-pointer select-none transition-all ${
                    scope === 'selected'
                      ? 'border-brand-primary bg-brand-primary/5 text-brand-on-surface'
                      : 'border-brand-outline-variant bg-brand-surface-high text-brand-on-surface-variant hover:bg-brand-surface-highest'
                  } ${selectedIds.length === 0 ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  <div className="flex items-center gap-1.5 font-semibold text-[11px]">
                    <input
                      type="radio"
                      name="scope"
                      value="selected"
                      checked={scope === 'selected'}
                      onChange={() => setScope('selected')}
                      disabled={isExtracting || selectedIds.length === 0}
                      className="text-brand-primary"
                    />
                    <span>선택된 행만</span>
                  </div>
                  <div className="text-[10px] mt-1 pl-4 text-brand-on-surface-variant">
                    <strong className="text-brand-primary font-mono">{selectedTargetRows.length}개</strong>
                  </div>
                </label>

                <label
                  className={`flex flex-col p-2 rounded-lg border cursor-pointer select-none transition-all ${
                    scope === 'all'
                      ? 'border-brand-primary bg-brand-primary/5 text-brand-on-surface'
                      : 'border-brand-outline-variant bg-brand-surface-high text-brand-on-surface-variant hover:bg-brand-surface-highest'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-semibold text-[11px]">
                    <input
                      type="radio"
                      name="scope"
                      value="all"
                      checked={scope === 'all'}
                      onChange={() => setScope('all')}
                      disabled={isExtracting}
                      className="text-brand-primary"
                    />
                    <span>전체 행</span>
                  </div>
                  <div className="text-[10px] mt-1 pl-4 text-brand-on-surface-variant">
                    <strong className="text-brand-primary font-mono">{validSourceRows.length}개</strong>
                  </div>
                </label>
              </div>
            </div>

            {/* Prompt Section - Collapsible */}
            <div className="flex flex-col gap-1.5 border border-brand-outline-variant rounded-lg p-3 bg-brand-surface-high/50">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setIsPromptExpanded(!isPromptExpanded)}
                  className="flex items-center gap-1.5 text-xs font-semibold text-brand-on-surface cursor-pointer hover:text-brand-primary"
                >
                  <Sparkles className="w-3.5 h-3.5 text-brand-primary" />
                  <span>시스템 프롬프트 {isPromptExpanded ? '접기' : '보기'}</span>
                  {isPromptExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
                <button
                  type="button"
                  onClick={() => setPrompt(DEFAULT_KEYWORD_EXTRACTION_PROMPT)}
                  className="text-[10px] text-brand-on-surface-variant hover:text-brand-primary flex items-center gap-1 cursor-pointer font-medium"
                >
                  <RefreshCw className="w-2.5 h-2.5" /> 기본값
                </button>
              </div>

              {isPromptExpanded && (
                <textarea
                  className="w-full mt-1.5 px-3 py-2 border border-brand-outline rounded-lg bg-brand-surface-low text-[11px] font-mono text-brand-on-surface focus:outline-none focus:ring-1 focus:ring-brand-primary h-36 resize-y leading-relaxed"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  disabled={isExtracting}
                />
              )}
            </div>
          </div>
        ) : (
          /* Tab 2: 작업현황 */
          <div className="flex flex-col gap-3">
            {/* KPI Cards - Compact 3x2 Grid */}
            <div className="grid grid-cols-3 gap-2">
              <div className="p-2.5 rounded-lg bg-brand-surface-high border border-brand-outline-variant flex flex-col">
                <span className="text-[10px] text-brand-on-surface-variant">총 분석 대상</span>
                <span className="text-base font-mono font-bold text-brand-on-surface">
                  {extractionProgress.total}건
                </span>
              </div>

              <div className="p-2.5 rounded-lg bg-brand-primary/10 border border-brand-primary/30 flex flex-col">
                <span className="text-[10px] text-brand-primary flex items-center gap-1 font-medium">
                  <RefreshCw className={`w-2.5 h-2.5 ${isExtracting ? 'animate-spin' : ''}`} /> 진행 중
                </span>
                <span className="text-base font-mono font-bold text-brand-primary">
                  {extractionProgress.activeCount}건
                </span>
              </div>

              <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex flex-col">
                <span className="text-[10px] text-emerald-400 flex items-center gap-1 font-medium">
                  <CheckCircle2 className="w-2.5 h-2.5" /> 완료
                </span>
                <span className="text-base font-mono font-bold text-emerald-400">
                  {extractionProgress.doneCount}건
                </span>
              </div>

              <div className="p-2.5 rounded-lg bg-brand-surface-high border border-brand-outline-variant flex flex-col">
                <span className="text-[10px] text-amber-400 flex items-center gap-1">
                  <Hourglass className="w-2.5 h-2.5" /> 대기 중
                </span>
                <span className="text-base font-mono font-bold text-amber-300">
                  {extractionProgress.pendingCount}건
                </span>
              </div>

              <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 flex flex-col">
                <span className="text-[10px] text-red-400 flex items-center gap-1">
                  <AlertCircle className="w-2.5 h-2.5" /> 실패
                </span>
                <span className="text-base font-mono font-bold text-red-400">
                  {extractionProgress.errorCount}건
                </span>
              </div>

              <div className="p-2.5 rounded-lg bg-brand-surface-high border border-brand-outline-variant flex flex-col">
                <span className="text-[10px] text-brand-on-surface-variant flex items-center gap-1">
                  <Clock className="w-2.5 h-2.5" /> 소요 시간
                </span>
                <span className="text-base font-mono font-bold text-brand-on-surface">
                  {formatSeconds(extractionProgress.elapsedSeconds)}
                </span>
              </div>
            </div>

            {/* Overall Progress Bar */}
            <div className="flex flex-col gap-1.5 p-3 rounded-lg bg-brand-surface border border-brand-outline-variant">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-brand-on-surface text-[11px] flex items-center gap-1.5">
                  {isExtracting ? (
                    <>
                      <RefreshCw className="w-3 h-3 animate-spin text-brand-primary" />
                      동시 {concurrency}개 슬롯 순차 분석 중...
                    </>
                  ) : extractionProgress.doneCount === extractionProgress.total && extractionProgress.total > 0 ? (
                    <>
                      <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                      전체 작업 완료
                    </>
                  ) : (
                    '작업 상태 요약'
                  )}
                </span>
                <div className="flex items-center gap-2 font-mono text-xs">
                  <span className="text-brand-on-surface-variant text-[11px]">
                    {extractionProgress.current} / {extractionProgress.total}건
                  </span>
                  <span className="font-bold text-brand-primary">
                    {extractionProgress.percentage}%
                  </span>
                </div>
              </div>

              <div className="w-full bg-brand-surface-highest h-2.5 rounded-full overflow-hidden p-0.5 border border-brand-outline-variant">
                <div
                  className="bg-brand-primary h-full transition-all duration-300 rounded-full"
                  style={{ width: `${extractionProgress.percentage}%` }}
                />
              </div>
            </div>

            {/* Filter Pills & Search */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <div className="flex items-center gap-1 overflow-x-auto">
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                    statusFilter === 'all'
                      ? 'bg-brand-on-surface text-brand-surface'
                      : 'bg-brand-surface-high text-brand-on-surface-variant border border-brand-outline-variant'
                  }`}
                >
                  전체 ({extractionProgress.items?.length || 0})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('processing')}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                    statusFilter === 'processing'
                      ? 'bg-brand-primary text-white'
                      : 'bg-brand-surface-high text-brand-on-surface-variant border border-brand-outline-variant'
                  }`}
                >
                  진행 ({extractionProgress.activeCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('done')}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                    statusFilter === 'done'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-brand-surface-high text-brand-on-surface-variant border border-brand-outline-variant'
                  }`}
                >
                  완료 ({extractionProgress.doneCount})
                </button>
                {extractionProgress.errorCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setStatusFilter('error')}
                    className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                      statusFilter === 'error'
                        ? 'bg-red-600 text-white'
                        : 'bg-brand-surface-high text-red-400 border border-red-500/30'
                    }`}
                  >
                    실패 ({extractionProgress.errorCount})
                  </button>
                )}
              </div>

              <div className="relative w-40 shrink-0">
                <Search className="w-3 h-3 absolute left-2.5 top-1/2 -translate-y-1/2 text-brand-on-surface-variant pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="내용/ID 검색..."
                  className="w-full pl-7 pr-2 py-1 bg-brand-surface-high border border-brand-outline-variant rounded text-[11px] text-brand-on-surface focus:outline-none"
                />
              </div>
            </div>

            {/* Task Items List */}
            <div className="border border-brand-outline-variant rounded-lg overflow-hidden bg-brand-surface-low">
              {filteredItems.length === 0 ? (
                <div className="p-8 text-center flex flex-col items-center justify-center gap-2 text-brand-on-surface-variant">
                  <Activity className="w-6 h-6 opacity-40 text-brand-primary" />
                  <div className="text-[11px]">
                    {extractionProgress.total === 0
                      ? '작업을 시작하면 실시간 작업 현황이 여기에 표시됩니다.'
                      : '해당 조건의 요구조건이 없습니다.'}
                  </div>
                </div>
              ) : (
                <div className="max-h-[220px] overflow-y-auto divide-y divide-brand-outline-variant/60 custom-scrollbar">
                  {filteredItems.map((item, idx) => (
                    <div
                      key={item.id}
                      className={`p-2 text-xs flex items-start justify-between gap-2 transition-colors ${
                        item.status === 'processing'
                          ? 'bg-brand-primary/10'
                          : item.status === 'error'
                          ? 'bg-red-500/5'
                          : 'hover:bg-brand-surface-high/50'
                      }`}
                    >
                      <div className="flex items-start gap-2 min-w-0 flex-1">
                        <span className="font-mono text-[10px] text-brand-on-surface-variant w-5 pt-0.5 shrink-0 text-right">
                          #{idx + 1}
                        </span>
                        <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[9px] px-1 py-0.2 rounded bg-brand-surface-highest text-brand-on-surface font-semibold shrink-0">
                              {item.id}
                            </span>
                            <span className="font-medium text-brand-on-surface truncate text-[11px]" title={item.title}>
                              {item.title}
                            </span>
                          </div>
                          {item.status === 'done' && item.result && (
                            <div className="mt-0.5 p-1.5 rounded bg-brand-surface border border-brand-outline-variant/70 text-[10px] font-mono text-brand-on-surface whitespace-pre-line leading-tight">
                              {item.result}
                            </div>
                          )}
                          {item.status === 'error' && item.error && (
                            <div className="mt-0.5 p-1 rounded bg-red-500/10 text-[10px] text-red-400">
                              오류: {item.error}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-0.5 shrink-0 pt-0.5">
                        {item.status === 'pending' && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] bg-brand-surface-highest text-brand-on-surface-variant">
                            <Hourglass className="w-2.5 h-2.5 text-amber-400" /> 대기
                          </span>
                        )}
                        {item.status === 'processing' && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] font-bold bg-brand-primary text-white animate-pulse">
                            <RefreshCw className="w-2.5 h-2.5 animate-spin" /> 분석 중
                          </span>
                        )}
                        {item.status === 'done' && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] font-medium bg-emerald-500/20 text-emerald-300">
                            <Check className="w-2.5 h-2.5 text-emerald-400" /> 완료
                          </span>
                        )}
                        {item.status === 'error' && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] font-medium bg-red-500/20 text-red-300">
                            <AlertCircle className="w-2.5 h-2.5 text-red-400" /> 실패
                          </span>
                        )}
                        {item.durationMs !== undefined && item.durationMs > 0 && (
                          <span className="text-[9px] font-mono text-brand-on-surface-variant">
                            {(item.durationMs / 1000).toFixed(1)}s
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Footer - Compact */}
      <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-t border-brand-outline-variant bg-brand-surface-low shrink-0">
        <div>
          {sourceCol?.keywordConfig && (
            <button
              type="button"
              onClick={() => {
                onRemoveConfig(sourceColId);
                onClose();
              }}
              disabled={isExtracting}
              className="px-2.5 py-1.5 rounded-lg text-red-400 hover:text-red-300 hover:bg-red-950/40 border border-red-800/60 text-[11px] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-40"
            >
              <Trash2 className="w-3 h-3" /> 해제
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg text-brand-on-surface-variant hover:bg-brand-surface-high border border-brand-outline-variant text-xs font-medium cursor-pointer"
          >
            닫기
          </button>

          <button
            type="button"
            onClick={handleSaveOnly}
            disabled={isExtracting || !targetColId}
            className="px-3 py-1.5 rounded-lg bg-brand-surface-high hover:bg-brand-surface-highest text-brand-on-surface border border-brand-outline-variant text-xs font-medium flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3 h-3" /> 설정 저장
          </button>

          {isExtracting ? (
            <button
              type="button"
              onClick={onCancelExtraction}
              className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold flex items-center gap-1 shadow-sm cursor-pointer"
            >
              <StopCircle className="w-3.5 h-3.5" /> 분석 중단
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStartExtraction}
              disabled={!targetColId}
              className="px-3.5 py-1.5 rounded-lg bg-brand-primary hover:bg-brand-primary/90 text-white font-bold text-xs flex items-center gap-1 shadow-sm cursor-pointer disabled:opacity-50"
              title="작업을 시작하고 모달을 닫아 백그라운드에서 실행합니다"
            >
              <Sparkles className="w-3.5 h-3.5" /> 키워드 일괄 도출 시작
            </button>
          )}
        </div>
      </div>
    </DraggableModal>
  );
}
