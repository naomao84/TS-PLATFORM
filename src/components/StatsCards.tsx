import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  FileText,
  CheckCircle2,
  AlertTriangle,
  GripVertical,
  LayoutGrid,
  Trash2,
  Users,
  PieChart,
} from 'lucide-react';
import { Requirement, Column, CardItem } from '../types';
import { Badge, Card } from '../shared/ui';

export interface DashboardFilterCommand {
  type:
    | 'clear_all'
    | 'status_not_done'
    | 'assignee'
    | 'priority_high'
    | 'priority_medium'
    | 'priority_low'
    | 'custom_column';
  value?: string;
  columnId?: string;
}

export interface StatsCardsProps {
  requirements: Requirement[];
  columns: Column[];
  openComingSoonModal?: (featureName: string) => void;
  onDashboardFilter?: (filter: DashboardFilterCommand) => void;
  configs?: CardItem[];
  onConfigsChange?: (configs: CardItem[]) => void;
}

const DEFAULT_CARDS: CardItem[] = [
  { id: 'card_assignees', config: 'assignees', columns: 4 },
  { id: 'card_status', config: 'status' },
  { id: 'card_compliance', config: 'compliance' },
  { id: 'card_design_impact', config: 'design_impact' },
];

function StatsCardsComponent({
  requirements,
  columns,
  onDashboardFilter,
  configs,
  onConfigsChange,
}: StatsCardsProps) {
  const [cards, setCards] = useState<CardItem[]>(() =>
    configs && configs.length > 0 ? configs : DEFAULT_CARDS
  );

  useEffect(() => {
    if (configs && configs.length > 0) {
      setCards(configs);
    }
  }, [configs]);

  const updateCards = (
    updater: CardItem[] | ((prev: CardItem[]) => CardItem[]),
    skipPropagate = false
  ) => {
    setCards((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      if (onConfigsChange && !skipPropagate) {
        onConfigsChange(next);
      }
      return next;
    });
  };

  const [cardContextMenu, setCardContextMenu] = useState<{
    visible: boolean;
    x: number;
    y: number;
    cardId: string | null;
  }>({ visible: false, x: 0, y: 0, cardId: null });

  const [boardContextMenu, setBoardContextMenu] = useState<{
    visible: boolean;
    x: number;
    y: number;
  }>({ visible: false, x: 0, y: 0 });

  const [editingTitleId, setEditingTitleId] = useState<string | null>(null);
  const [tempTitle, setTempTitle] = useState('');

  const cardMenuRef = useRef<HTMLDivElement>(null);
  const boardMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (cardMenuRef.current && !cardMenuRef.current.contains(e.target as Node)) {
        setCardContextMenu((prev) => ({ ...prev, visible: false }));
      }
      if (boardMenuRef.current && !boardMenuRef.current.contains(e.target as Node)) {
        setBoardContextMenu((prev) => ({ ...prev, visible: false }));
      }
    };
    if (cardContextMenu.visible || boardContextMenu.visible) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [cardContextMenu.visible, boardContextMenu.visible]);

  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const handleDragStart = (e: React.DragEvent<HTMLDivElement>, id: string) => {
    setDraggedId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
    const target = e.currentTarget;
    setTimeout(() => {
      target.style.opacity = '0.4';
    }, 0);
  };

  const handleDragEnd = (e: React.DragEvent<HTMLDivElement>) => {
    e.currentTarget.style.opacity = '1';
    setDraggedId(null);
    setDragOverId(null);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>, id: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (draggedId && id !== draggedId) {
      setDragOverId(id);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>, targetId: string) => {
    e.preventDefault();
    if (!draggedId || draggedId === targetId) return;
    updateCards((prev) => {
      const fromIdx = prev.findIndex((c) => c.id === draggedId);
      const toIdx = prev.findIndex((c) => c.id === targetId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
    setDraggedId(null);
    setDragOverId(null);
  };

  const handleCardContextMenu = (e: React.MouseEvent, cardId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const vh = document.documentElement.clientHeight || window.innerHeight;
    const x = e.clientX > vw - 220 ? vw - 220 : e.clientX;
    const y = e.clientY > vh - 300 ? vh - 300 : e.clientY;
    setCardContextMenu({ visible: true, x, y, cardId });
    setBoardContextMenu((prev) => ({ ...prev, visible: false }));
  };

  const handleMatchRowHeight = () => {
    if (!cardContextMenu.cardId) return;
    const board = document.getElementById('statistics-dashboard');
    const targetEl = document.getElementById(cardContextMenu.cardId);
    if (!board || !targetEl) return;
    const topPos = targetEl.offsetTop;
    const heightVal = targetEl.offsetHeight;
    const rowIds: string[] = [];
    Array.from(board.children).forEach((child) => {
      const el = child as HTMLElement;
      if (el.id && Math.abs(el.offsetTop - topPos) < 20) {
        rowIds.push(el.id);
      }
    });
    updateCards((prev) =>
      prev.map((c) => (rowIds.includes(c.id) ? { ...c, height: heightVal } : c))
    );
    setCardContextMenu((prev) => ({ ...prev, visible: false }));
  };

  const handleAddCard = (configKey: string) => {
    const newCard: CardItem = {
      id: `card_${configKey}_${Date.now()}`,
      config: configKey,
      width: 320,
    };
    updateCards((prev) => [...prev, newCard]);
    setBoardContextMenu((prev) => ({ ...prev, visible: false }));
  };

  const handleDeleteCard = () => {
    if (cardContextMenu.cardId) {
      updateCards((prev) => prev.filter((c) => c.id !== cardContextMenu.cardId));
    }
    setCardContextMenu((prev) => ({ ...prev, visible: false }));
  };

  const handleUpdateActiveCard = (patch: Partial<CardItem>) => {
    if (!cardContextMenu.cardId) return;
    updateCards((prev) =>
      prev.map((c) => (c.id === cardContextMenu.cardId ? { ...c, ...patch } : c))
    );
  };

  const totalCount = requirements.length;
  const isDone = (r: Requirement) => {
    const s = r.status || 'TODO';
    return s === 'DONE' || (s as string) === '검토완료';
  };
  const doneCount = requirements.filter(isDone).length;
  const progressPercent = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
  const highCount = requirements.filter((r) => r.priority === 'HIGH').length;
  const mediumCount = requirements.filter((r) => r.priority === 'MEDIUM').length;
  const lowCount = requirements.filter((r) => r.priority === 'LOW').length;

  const assigneeStats = useMemo(() => {
    const map: Record<string, { total: number; done: number }> = {};
    requirements.forEach((r) => {
      r.assignees?.forEach((a) => {
        if (!map[a.name]) map[a.name] = { total: 0, done: 0 };
        map[a.name].total++;
        if (isDone(r)) map[a.name].done++;
      });
    });
    return Object.entries(map).sort((a, b) => {
      const remA = a[1].total - a[1].done;
      const remB = b[1].total - b[1].done;
      return remB - remA;
    });
  }, [requirements]);

  const aggregatableColumns = columns.filter(
    (c) => !['id', 'title', 'custom_kr', 'custom_en'].includes(c.id)
  );

  const renderEditableTitle = (card: CardItem, defaultLabel: string, isCompactHeader: boolean) => {
    const isEditing = editingTitleId === card.id;
    if (isEditing) {
      return (
        <input
          autoFocus
          value={tempTitle}
          onChange={(e) => setTempTitle(e.target.value)}
          onBlur={() => {
            updateCards((prev) =>
              prev.map((c) => (c.id === card.id ? { ...c, customTitle: tempTitle } : c))
            );
            setEditingTitleId(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
          className="bg-[var(--sys-surface-subtle)] border border-[var(--sys-accent)] rounded-[4px] px-1.5 py-0.5 text-xs font-semibold text-[var(--sys-fg-primary)] outline-none w-full min-w-[60px]"
        />
      );
    }

    return (
      <h3
        onClick={(e) => {
          e.stopPropagation();
          setEditingTitleId(card.id);
          setTempTitle(card.customTitle || defaultLabel);
        }}
        title="클릭하여 제목 변경"
        className={
          isCompactHeader
            ? 'type-caption text-[var(--sys-fg-secondary)] truncate cursor-text hover:text-[var(--sys-fg-primary)] px-1 -ml-1 rounded-[4px] transition-colors'
            : 'type-section-title text-[var(--sys-fg-primary)] truncate cursor-text hover:bg-[var(--sys-surface-subtle)] px-1 -ml-1 rounded-[4px] transition-colors inline-block'
        }
      >
        {card.customTitle || defaultLabel}
      </h3>
    );
  };

  const renderCardBody = (card: CardItem) => {
    const { config, maxRows } = card;
    const isFixedKpi = ['total', 'progress', 'high_risk'].includes(config);

    if (config === 'total') {
      return (
        <div
          className="flex flex-col h-full justify-between cursor-pointer group/clickable"
          onClick={() => onDashboardFilter?.({ type: 'clear_all' })}
          title="클릭하면 모든 필터가 초기화됩니다"
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="w-4 h-4 text-[var(--sys-accent)] shrink-0" />
              {renderEditableTitle(card, '전체 요구조건', isFixedKpi)}
            </div>
            <Badge tone="accent">TOTAL</Badge>
          </div>
          <div className="flex items-baseline justify-between pt-2 border-t border-[var(--sys-border-default)] mt-auto">
            <span className="text-xs text-[var(--sys-fg-muted)]">등록된 전체 안건</span>
            <span className="num-cell text-3xl font-bold tracking-tight leading-none text-[var(--sys-fg-primary)]">
              {totalCount.toLocaleString()}
            </span>
          </div>
        </div>
      );
    }

    if (config === 'progress') {
      return (
        <div
          className="flex flex-col h-full justify-between cursor-pointer group/clickable"
          onClick={() => onDashboardFilter?.({ type: 'status_not_done' })}
          title="클릭하면 진행중인 항목만 필터링됩니다"
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-[var(--status-success-fg)] shrink-0" />
              {renderEditableTitle(card, '검토 진행률', isFixedKpi)}
            </div>
            <Badge tone="success" withDot>
              진행률
            </Badge>
          </div>
          <div className="flex items-baseline justify-between gap-3 pt-2 border-t border-[var(--sys-border-default)] mt-auto">
            <span className="num-cell text-xs text-[var(--sys-fg-secondary)] font-medium">
              {doneCount.toLocaleString()} / {totalCount.toLocaleString()} 완료
            </span>
            <span className="num-cell text-3xl font-bold tracking-tight text-[var(--status-success-fg)] leading-none">
              {progressPercent}%
            </span>
          </div>
        </div>
      );
    }

    if (config === 'high_risk') {
      return (
        <div className="flex flex-col h-full justify-between">
          <div className="flex items-center justify-between gap-2 mb-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-[var(--status-danger-fg)] shrink-0" />
              {renderEditableTitle(card, '위험건수', isFixedKpi)}
            </div>
            <Badge tone={highCount > 0 ? 'danger' : 'neutral'} withDot={highCount > 0}>
              우선순위
            </Badge>
          </div>
          <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-[var(--sys-border-default)] mt-auto w-full">
            <button
              type="button"
              onClick={() => onDashboardFilter?.({ type: 'priority_high' })}
              title="클릭하면 높음 항목만 필터링됩니다"
              className="flex flex-col items-center py-1 rounded-[4px] hover:bg-[var(--sys-surface-subtle)] transition-colors cursor-pointer"
            >
              <span className="text-xs text-[var(--sys-fg-muted)]">높음</span>
              <span
                className={`num-cell text-lg font-bold leading-tight ${
                  highCount > 0 ? 'text-[var(--status-danger-fg)]' : 'text-[var(--sys-fg-muted)]'
                }`}
              >
                {highCount.toLocaleString()}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onDashboardFilter?.({ type: 'priority_medium' })}
              title="클릭하면 중간 항목만 필터링됩니다"
              className="flex flex-col items-center py-1 rounded-[4px] border-x border-[var(--sys-border-default)] hover:bg-[var(--sys-surface-subtle)] transition-colors cursor-pointer"
            >
              <span className="text-xs text-[var(--sys-fg-muted)]">중간</span>
              <span
                className={`num-cell text-lg font-bold leading-tight ${
                  mediumCount > 0 ? 'text-[var(--status-warning-fg)]' : 'text-[var(--sys-fg-muted)]'
                }`}
              >
                {mediumCount.toLocaleString()}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onDashboardFilter?.({ type: 'priority_low' })}
              title="클릭하면 낮음 항목만 필터링됩니다"
              className="flex flex-col items-center py-1 rounded-[4px] hover:bg-[var(--sys-surface-subtle)] transition-colors cursor-pointer"
            >
              <span className="text-xs text-[var(--sys-fg-muted)]">낮음</span>
              <span className="num-cell text-lg font-bold leading-tight text-[var(--sys-fg-secondary)]">
                {lowCount.toLocaleString()}
              </span>
            </button>
          </div>
        </div>
      );
    }

    if (config === 'assignees') {
      const visibleAssignees = maxRows ? assigneeStats.slice(0, maxRows) : assigneeStats;
      const colCount = card.columns || 1;
      return (
        <div className="flex flex-col h-full">
          <div className="flex items-center mb-2.5 justify-between cursor-grab active:cursor-grabbing">
            <div className="flex items-center flex-1 min-w-0">
              <GripVertical className="w-4 h-4 text-[var(--sys-fg-muted)] mr-1 shrink-0" />
              <div className="flex items-center flex-1 min-w-0 gap-2">
                {renderEditableTitle(card, '담당자별 현황', false)}
                <Badge tone="neutral">미완료 건수 기준</Badge>
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-auto bg-[var(--sys-surface-subtle)] border border-[var(--sys-border-default)] rounded-[4px] flex flex-col p-2 custom-scrollbar">
            {visibleAssignees.length === 0 ? (
              <p className="text-xs text-[var(--sys-fg-muted)] italic p-2">
                배정된 항목이 없습니다
              </p>
            ) : (
              <div className="flex flex-row gap-3 flex-wrap overflow-visible items-stretch h-full">
                {Array.from({ length: colCount }).map((_, colIdx) => {
                  const perCol = Math.ceil(visibleAssignees.length / colCount);
                  const slice = visibleAssignees.slice(colIdx * perCol, (colIdx + 1) * perCol);
                  if (slice.length === 0) return null;
                  return (
                    <div
                      key={colIdx}
                      className="flex-1 min-w-[150px] flex flex-col bg-[var(--sys-surface-default)] border border-[var(--sys-border-default)] rounded-[4px] overflow-hidden text-xs h-full"
                    >
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-[var(--sys-surface-subtle)] sticky top-0 z-10 h-7">
                          <tr>
                            <th className="px-2 py-1 border-b border-[var(--sys-border-default)] text-center type-caption text-[var(--sys-fg-secondary)]">
                              담당자
                            </th>
                            <th className="px-2 py-1 border-b border-[var(--sys-border-default)] text-right type-caption text-[var(--sys-fg-secondary)] w-[115px]">
                              진척 (완료/전체)
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {slice.map(([name, { total, done }], rIdx) => {
                            const allDone = total === done;
                            const pct = total > 0 ? Math.round((done / total) * 100) : 0;
                            return (
                              <tr
                                key={rIdx}
                                onClick={() =>
                                  onDashboardFilter?.({ type: 'assignee', value: name })
                                }
                                title="클릭하면 해당 담당자로 필터링됩니다"
                                className="border-b border-[var(--sys-border-default)] hover:bg-[var(--sys-surface-subtle)] cursor-pointer transition-colors group/assignee"
                              >
                                <td
                                  className={`px-2 py-1 truncate max-w-[100px] text-center align-middle font-medium transition-colors ${
                                    allDone
                                      ? 'text-[var(--sys-fg-muted)]'
                                      : 'text-[var(--sys-fg-primary)] group-hover/assignee:text-[var(--sys-accent)]'
                                  }`}
                                >
                                  {name}
                                </td>
                                <td className="px-2 py-1 align-middle text-right text-[var(--sys-fg-secondary)] num-cell">
                                  <div className="flex items-center justify-end gap-2 shrink-0">
                                    <span className="inline-block min-w-[44px] whitespace-nowrap text-right">
                                      <span
                                        className={
                                          allDone
                                            ? 'text-[var(--sys-fg-muted)]'
                                            : 'text-[var(--sys-accent)] font-semibold'
                                        }
                                      >
                                        {done}
                                      </span>{' '}
                                      / {total}
                                    </span>
                                    <span className="inline-block min-w-[34px] text-right font-medium">
                                      {pct}%
                                    </span>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      );
    }

    // Custom column aggregation card
    const targetCol = aggregatableColumns.find((c) => c.id === config);
    if (!targetCol) {
      return (
        <div className="flex flex-col h-full justify-center items-center text-[var(--sys-fg-muted)] text-xs">
          <LayoutGrid className="w-4 h-4 mb-1" />
          <span>데이터 없음</span>
        </div>
      );
    }

    const formatValueLabel = (colId: string, val: string) => {
      if (colId === 'status') {
        if (val === 'TODO') return '대기중';
        if (val === 'IN_PROGRESS') return '검토중';
        if (val === 'DONE') return '검토완료';
      }
      if (colId === 'priority') {
        if (val === 'HIGH') return '높음';
        if (val === 'MEDIUM') return '중간';
        if (val === 'LOW') return '낮음';
      }
      return val;
    };

    const countsMap: Record<string, { total: number; done: number }> = {};
    requirements.forEach((req) => {
      let val: string | undefined;
      if (targetCol.id === 'priority') {
        val = req.priority || 'MEDIUM';
      } else if (targetCol.id === 'status') {
        const s = req.status || 'TODO';
        val =
          s === 'TODO' || (s as string) === '대기중'
            ? 'TODO'
            : s === 'IN_PROGRESS' || (s as string) === '검토중'
              ? 'IN_PROGRESS'
              : s === 'DONE' || (s as string) === '검토완료'
                ? 'DONE'
                : 'TODO';
      } else if (targetCol.id === 'assignees') {
        req.assignees?.forEach((a) => {
          if (!countsMap[a.name]) countsMap[a.name] = { total: 0, done: 0 };
          countsMap[a.name].total++;
          if (isDone(req)) countsMap[a.name].done++;
        });
        return;
      } else if (targetCol.isCustom) {
        const raw = req.customColumns?.[targetCol.id];
        if (raw) {
          String(raw)
            .split(/[\s,/]+/)
            .map((token) => token.trim())
            .filter(Boolean)
            .forEach((token) => {
              const label = formatValueLabel(targetCol.id, token);
              if (!countsMap[label]) countsMap[label] = { total: 0, done: 0 };
              countsMap[label].total++;
              if (isDone(req)) countsMap[label].done++;
            });
        }
        return;
      } else {
        val = (req as any)[targetCol.id];
      }

      if (val) {
        const label = formatValueLabel(targetCol.id, val);
        if (!countsMap[label]) countsMap[label] = { total: 0, done: 0 };
        countsMap[label].total++;
        if (isDone(req)) countsMap[label].done++;
      }
    });

    const sortedEntries = Object.entries(countsMap).sort(
      (a, b) => b[1].total - a[1].total
    );
    const visibleEntries = maxRows ? sortedEntries.slice(0, maxRows) : sortedEntries;
    const sumTotal = sortedEntries.reduce((acc, [, v]) => acc + v.total, 0);
    const colCount = card.columns || 1;

    return (
      <div className="flex flex-col h-full">
        <div className="flex items-center mb-2.5 justify-between cursor-grab active:cursor-grabbing">
          <div className="flex items-center flex-1 min-w-0">
            <GripVertical className="w-4 h-4 text-[var(--sys-fg-muted)] mr-1 shrink-0" />
            <div className="flex items-center flex-1 min-w-0 gap-2">
              {renderEditableTitle(card, targetCol.label, false)}
              <Badge tone="neutral">총 {sumTotal.toLocaleString()}건</Badge>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-[var(--sys-surface-subtle)] border border-[var(--sys-border-default)] rounded-[4px] flex flex-col p-2 custom-scrollbar">
          {visibleEntries.length === 0 ? (
            <p className="text-xs text-[var(--sys-fg-muted)] italic p-2">
              데이터가 없습니다
            </p>
          ) : (
            <div className="flex flex-row gap-3 flex-wrap overflow-visible items-stretch h-full">
              {Array.from({ length: colCount }).map((_, colIdx) => {
                const perCol = Math.ceil(visibleEntries.length / colCount);
                const slice = visibleEntries.slice(colIdx * perCol, (colIdx + 1) * perCol);
                if (slice.length === 0) return null;
                return (
                  <div
                    key={colIdx}
                    className="flex-1 min-w-[150px] flex flex-col bg-[var(--sys-surface-default)] border border-[var(--sys-border-default)] rounded-[4px] overflow-hidden text-xs h-full"
                  >
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-[var(--sys-surface-subtle)] sticky top-0 z-10 h-7">
                        <tr>
                          <th className="px-2 py-1 border-b border-[var(--sys-border-default)] text-center type-caption text-[var(--sys-fg-secondary)]">
                            항목
                          </th>
                          <th className="px-2 py-1 border-b border-[var(--sys-border-default)] text-right type-caption text-[var(--sys-fg-secondary)] w-[115px]">
                            건수
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {slice.map(([itemKey, itemStats], rIdx) => {
                          const total = itemStats.total;
                          const done = itemStats.done;
                          const allDone = total > 0 && total === done;
                          const pct = total > 0 ? Math.round((done / total) * 100) : 0;
                          const label = formatValueLabel(targetCol.id, itemKey);

                          return (
                            <tr
                              key={rIdx}
                              onClick={() =>
                                onDashboardFilter?.({
                                  type: 'custom_column',
                                  columnId: targetCol.id,
                                  value: itemKey,
                                })
                              }
                              title={`클릭하면 '${label || '(비어있음)'}' 항목으로 필터링됩니다`}
                              className="border-b border-[var(--sys-border-default)] hover:bg-[var(--sys-surface-subtle)] cursor-pointer transition-colors group/item"
                            >
                              <td
                                className={`px-2 py-1 truncate max-w-[120px] text-center align-middle font-medium transition-colors ${
                                  allDone
                                    ? 'text-[var(--sys-fg-muted)]'
                                    : 'text-[var(--sys-fg-primary)] group-hover/item:text-[var(--sys-accent)]'
                                }`}
                              >
                                {label || '(비어있음)'}
                              </td>
                              <td className="px-2 py-1 align-middle text-right text-[var(--sys-fg-secondary)] num-cell">
                                {card.linkWithStatus && targetCol.id !== 'status' ? (
                                  <div className="flex items-center justify-end gap-2 shrink-0">
                                    <span className="inline-block min-w-[40px] whitespace-nowrap text-right">
                                      <span
                                        className={
                                          allDone
                                            ? 'text-[var(--sys-fg-muted)]'
                                            : 'text-[var(--sys-accent)] font-semibold'
                                        }
                                      >
                                        {done}
                                      </span>{' '}
                                      / {total}
                                    </span>
                                    <span className="inline-block min-w-[34px] text-right font-medium">
                                      {pct}%
                                    </span>
                                  </div>
                                ) : (
                                  <span className="font-semibold text-[var(--sys-accent)] shrink-0 ml-2">
                                    {total.toLocaleString()}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  };

  const activeMenuCard = cards.find((c) => c.id === cardContextMenu.cardId);

  return (
    <div data-ui-v2="stats-cards">
      {/* Top 3 Fixed KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-3">
        <Card
          padding="comfortable"
          className="border-t-2 border-t-[var(--sys-accent)] select-none"
        >
          {renderCardBody({ id: 'fixed_total', config: 'total' })}
        </Card>
        <Card
          padding="comfortable"
          className="border-t-2 border-t-[var(--status-success-fg)] select-none"
        >
          {renderCardBody({ id: 'fixed_progress', config: 'progress' })}
        </Card>
        <Card
          padding="comfortable"
          className="border-t-2 border-t-[var(--status-danger-fg)] select-none"
        >
          {renderCardBody({ id: 'fixed_high_risk', config: 'high_risk' })}
        </Card>
      </div>

      {/* Customizable Aggregation Cards Board */}
      <div
        id="statistics-dashboard"
        className="flex flex-wrap gap-3 mb-5 min-h-[120px] rounded-[6px] border border-transparent hover:border-[var(--sys-border-default)] transition-colors"
        onContextMenu={(e) => {
          if (e.target === e.currentTarget) {
            e.preventDefault();
            const vw = document.documentElement.clientWidth || window.innerWidth;
            const vh = document.documentElement.clientHeight || window.innerHeight;
            const x = e.clientX > vw - 220 ? vw - 220 : e.clientX;
            const y = e.clientY > vh - 300 ? vh - 300 : e.clientY;
            setBoardContextMenu({ visible: true, x, y });
            setCardContextMenu({ visible: false, x: 0, y: 0, cardId: null });
          }
        }}
      >
        {cards
          .filter((c) => !['total', 'progress', 'high_risk'].includes(c.config))
          .map((card) => (
            <div
              key={card.id}
              id={card.id}
              draggable
              onDragStart={(e) => handleDragStart(e, card.id)}
              onDragEnd={handleDragEnd}
              onDragOver={(e) => handleDragOver(e, card.id)}
              onDrop={(e) => handleDrop(e, card.id)}
              onContextMenu={(e) => handleCardContextMenu(e, card.id)}
              onMouseUp={(e) => {
                const el = e.currentTarget;
                const w = card.width || 320;
                const h = card.height || el.offsetHeight;
                if (
                  Math.abs(w - el.offsetWidth) > 2 ||
                  Math.abs(h - el.offsetHeight) > 2
                ) {
                  updateCards((prev) =>
                    prev.map((c) =>
                      c.id === card.id
                        ? { ...c, width: el.offsetWidth, height: el.offsetHeight }
                        : c
                    )
                  );
                }
              }}
              style={{ width: card.width || 320, height: card.height || 'auto' }}
              title="크기를 조절하려면 우측 하단을 드래그하세요. 옵션은 우클릭, 이동은 드래그하세요."
              className={`group relative bg-[var(--sys-surface-default)] border border-[var(--sys-border-default)] rounded-[6px] p-4 transition-all duration-150 overflow-hidden select-none flex-none [resize:both] ${
                dragOverId === card.id
                  ? 'border-[var(--sys-accent)] ring-1 ring-[var(--sys-accent)]'
                  : ''
              } ${draggedId === card.id ? 'opacity-40' : ''}`}
            >
              <div className="relative z-10 h-full pointer-events-none">
                <div className="pointer-events-auto h-full">
                  {renderCardBody(card)}
                </div>
              </div>
              <div className="absolute bottom-0 right-0 w-4 h-4 cursor-se-resize bg-transparent z-20 pointer-events-none" />
            </div>
          ))}
      </div>

      {/* Card Properties Context Menu */}
      {cardContextMenu.visible &&
        cardContextMenu.cardId &&
        createPortal(
          <div
            ref={cardMenuRef}
            data-ui-v2="stats-context-menu"
            style={{ top: cardContextMenu.y, left: cardContextMenu.x }}
            className="fixed z-[9999] bg-[var(--sys-surface-default)] border border-[var(--sys-border-strong)] rounded-[6px] py-2 min-w-[210px] text-xs font-sans overflow-hidden"
          >
            <div className="px-3 py-1.5 text-[var(--sys-fg-secondary)] font-bold text-xs uppercase tracking-wider border-b border-[var(--sys-border-default)] mb-1">
              카드 속성
            </div>
            <div className="px-3 py-1 text-[var(--sys-fg-muted)] text-xs">
              위젯 종류 변경
            </div>
            <div className="px-3 mb-2 pb-2 border-b border-[var(--sys-border-default)]">
              <select
                value={activeMenuCard?.config || ''}
                onChange={(e) => handleUpdateActiveCard({ config: e.target.value })}
                className="w-full bg-[var(--sys-surface-subtle)] text-[var(--sys-fg-primary)] text-xs px-2 py-1.5 rounded-[4px] border border-[var(--sys-border-default)] focus:outline-none focus:border-[var(--sys-accent)]"
              >
                <option value="assignees">담당자별 현황</option>
                <optgroup label="컬럼 기준 집계">
                  {aggregatableColumns.map((col) => (
                    <option key={col.id} value={col.id}>
                      {col.label}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            {activeMenuCard &&
              !['total', 'progress', 'high_risk'].includes(activeMenuCard.config) && (
                <>
                  <div className="px-3 py-1 text-[var(--sys-fg-muted)] text-xs">
                    표시 행 개수
                  </div>
                  <div className="flex flex-wrap gap-1 px-3 mb-2">
                    {([3, 5, 10, undefined] as const).map((rowLimit, idx) => {
                      const isSelected = activeMenuCard.maxRows === rowLimit;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleUpdateActiveCard({ maxRows: rowLimit })}
                          className={`flex-1 min-w-[36px] py-1 rounded-[4px] text-xs font-semibold transition-colors border ${
                            isSelected
                              ? 'bg-[var(--sys-accent-soft)] text-[var(--sys-accent)] border-[var(--sys-accent)]'
                              : 'bg-[var(--sys-surface-subtle)] text-[var(--sys-fg-secondary)] border-[var(--sys-border-default)] hover:text-[var(--sys-fg-primary)]'
                          }`}
                        >
                          {rowLimit ? `${rowLimit}개` : '전체'}
                        </button>
                      );
                    })}
                  </div>

                  <div className="px-3 py-1 text-[var(--sys-fg-muted)] text-xs border-t border-[var(--sys-border-default)] pt-2">
                    단 구성 (컬럼)
                  </div>
                  <div className="flex flex-wrap gap-1 px-3 mb-2">
                    {[1, 2, 3, 4, 5, 6].map((colNum) => {
                      const isSelected = (activeMenuCard.columns || 1) === colNum;
                      return (
                        <button
                          key={colNum}
                          type="button"
                          onClick={() => handleUpdateActiveCard({ columns: colNum })}
                          className={`flex-1 min-w-[38px] py-1 rounded-[4px] text-xs font-semibold transition-colors border ${
                            isSelected
                              ? 'bg-[var(--sys-accent-soft)] text-[var(--sys-accent)] border-[var(--sys-accent)]'
                              : 'bg-[var(--sys-surface-subtle)] text-[var(--sys-fg-secondary)] border-[var(--sys-border-default)] hover:text-[var(--sys-fg-primary)]'
                          }`}
                        >
                          {colNum}단
                        </button>
                      );
                    })}
                  </div>

                  <div className="px-3 py-1 text-[var(--sys-fg-muted)] text-xs border-t border-[var(--sys-border-default)] pt-2">
                    데이터 집계 방식
                  </div>
                  <label className="flex items-center gap-2 px-3 py-1.5 hover:bg-[var(--sys-surface-subtle)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(activeMenuCard.linkWithStatus)}
                      onChange={(e) =>
                        handleUpdateActiveCard({ linkWithStatus: e.target.checked })
                      }
                      className="rounded border-[var(--sys-border-strong)] accent-[var(--sys-accent)] cursor-pointer"
                    />
                    <span className="text-[var(--sys-fg-primary)] text-xs">
                      상태(진행률) 연계 표시
                    </span>
                  </label>
                </>
              )}

            <div className="border-t border-[var(--sys-border-default)] my-1" />
            <button
              type="button"
              onClick={handleMatchRowHeight}
              className="w-full text-left px-3 py-1.5 hover:bg-[var(--sys-surface-subtle)] text-[var(--sys-fg-primary)] transition-colors flex items-center gap-2"
            >
              <LayoutGrid className="w-3.5 h-3.5 text-[var(--sys-fg-secondary)]" />
              <span>현재 위젯으로 행 높이 맞추기</span>
            </button>
            <button
              type="button"
              onClick={handleDeleteCard}
              className="w-full text-left px-3 py-1.5 hover:bg-[var(--status-danger-soft-bg)] text-[var(--status-danger-fg)] transition-colors flex items-center gap-2"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>이 카드 삭제</span>
            </button>
          </div>,
          document.body
        )}

      {/* Board Add-Widget Context Menu */}
      {boardContextMenu.visible &&
        createPortal(
          <div
            ref={boardMenuRef}
            data-ui-v2="stats-board-menu"
            style={{ top: boardContextMenu.y, left: boardContextMenu.x }}
            className="fixed z-[9999] bg-[var(--sys-surface-default)] border border-[var(--sys-border-strong)] rounded-[6px] py-2 min-w-[230px] text-xs font-sans overflow-hidden"
          >
            <div className="px-3 py-1.5 text-[var(--sys-fg-secondary)] font-bold text-xs uppercase tracking-wider border-b border-[var(--sys-border-default)] mb-1">
              기본 지표 추가
            </div>
            <button
              type="button"
              onClick={() => handleAddCard('assignees')}
              className="w-full text-left px-3 py-1.5 hover:bg-[var(--sys-surface-subtle)] text-[var(--sys-fg-primary)] transition-colors flex items-center gap-2"
            >
              <Users className="w-3.5 h-3.5 text-[var(--sys-accent)]" />
              <span>담당자별 현황</span>
            </button>
            <div className="px-3 py-1.5 text-[var(--sys-fg-secondary)] font-bold text-xs uppercase tracking-wider border-y border-[var(--sys-border-default)] my-1 pt-2">
              컬럼 기준 집계 추가
            </div>
            <div className="max-h-[200px] overflow-y-auto custom-scrollbar">
              {aggregatableColumns.map((col) => (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => handleAddCard(col.id)}
                  className="w-full text-left px-3 py-1.5 hover:bg-[var(--sys-surface-subtle)] text-[var(--sys-fg-primary)] flex items-center gap-2 transition-colors"
                >
                  <PieChart className="w-3 h-3 text-[var(--sys-accent)]" />
                  <span>{col.label}</span>
                </button>
              ))}
              {aggregatableColumns.length === 0 && (
                <div className="px-3 py-2 text-[var(--sys-fg-muted)] text-center text-xs">
                  집계 가능한 열이 없습니다.
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

const StatsCards = React.memo(StatsCardsComponent);
export default StatsCards;
