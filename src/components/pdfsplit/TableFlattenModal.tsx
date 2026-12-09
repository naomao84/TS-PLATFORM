import React, { useState, useMemo } from 'react';
import { X, Table, Check, Layers, Sliders, Eye, RefreshCw, Sparkles, AlertCircle } from 'lucide-react';
import { Requirement, TableRowMeta } from './types';

interface TableFlattenModalProps {
  item: any;
  isOpen: boolean;
  onClose: () => void;
  onFlatten: (master: any, children: any[]) => void;
}

export function calculateColWidthRatios(tableData: string[][]): number[] {
  if (!tableData || tableData.length === 0) return [];
  const numCols = Math.max(...tableData.map(r => r.length));
  if (numCols === 0) return [];
  const colLens = new Array(numCols).fill(0);
  for (const row of tableData) {
    if (!Array.isArray(row)) continue;
    for (let idx = 0; idx < numCols; idx++) {
      const cellText = row[idx] ? String(row[idx]).trim() : '';
      colLens[idx] = Math.max(colLens[idx], cellText.length);
    }
  }
  const total = colLens.reduce((a, b) => a + b, 0) || 1;
  const ratios = colLens.map(l => Math.max(15, Math.round((l / total) * 100)));
  const sum = ratios.reduce((a, b) => a + b, 0);
  const diff = 100 - sum;
  if (ratios.length > 0) {
    ratios[0] = Math.max(5, ratios[0] + diff);
  }
  return ratios;
}

export default function TableFlattenModal({
  item,
  isOpen,
  onClose,
  onFlatten,
}: TableFlattenModalProps) {
  const rawTable = item.tableData || [];
  const translatedTable = item.translatedTableData;

  const initialHeaders = useMemo(() => {
    if (rawTable.length > 0) {
      return rawTable[0].map((h, i) => (h ? String(h).trim() : `열 ${i + 1}`));
    }
    return [];
  }, [rawTable]);

  const [headerRowIdx, setHeaderRowIdx] = useState<number>(0);
  const [masterSn, setMasterSn] = useState<string>(item.serialNumber || item.customColumns?.serial_number || '4.2');
  const [masterTitle, setMasterTitle] = useState<string>(
    item.tableSummary || item.title || item.text || '표 세부항목'
  );
  const [useTranslation, setUseTranslation] = useState<boolean>(!!translatedTable);

  const [colRatios, setColRatios] = useState<number[]>(() => {
    if (item.colWidthRatios && item.colWidthRatios.length === (rawTable[0]?.length || 0)) {
      return [...item.colWidthRatios];
    }
    return calculateColWidthRatios(rawTable);
  });

  if (!isOpen) return null;

  const currentTable = useTranslation && translatedTable && translatedTable.length > 0
    ? translatedTable
    : rawTable;

  const effectiveHeaders: string[] = currentTable[headerRowIdx]
    ? currentTable[headerRowIdx].map((h, i) => (h ? String(h).trim() : `열 ${i + 1}`))
    : initialHeaders;

  const dataRows = currentTable.slice(headerRowIdx + 1);
  const rawDataRows = rawTable.slice(headerRowIdx + 1);

  const handleRatioChange = (colIdx: number, val: number) => {
    const clamped = Math.max(5, Math.min(80, val));
    const next = [...colRatios];
    next[colIdx] = clamped;
    // Normalize remainder across others
    const otherIndices = next.map((_, i) => i).filter(i => i !== colIdx);
    const remainder = 100 - clamped;
    const currentOtherSum = otherIndices.reduce((sum, i) => sum + next[i], 0) || 1;
    otherIndices.forEach(i => {
      next[i] = Math.max(5, Math.round((next[i] / currentOtherSum) * remainder));
    });
    // Fix rounding variance on last column
    const total = next.reduce((a, b) => a + b, 0);
    const diff = 100 - total;
    if (otherIndices.length > 0) {
      next[otherIndices[0]] += diff;
    }
    setColRatios(next);
  };

  const handleEqualize = () => {
    const n = effectiveHeaders.length || 1;
    const base = Math.floor(100 / n);
    const rem = 100 - base * n;
    const next = new Array(n).fill(base);
    if (next.length > 0) next[0] += rem;
    setColRatios(next);
  };

  const handleAutoFit = () => {
    setColRatios(calculateColWidthRatios(currentTable));
  };

  const handleExecute = () => {
    const masterReq: any = {
      ...item,
      title: masterTitle,
      serialNumber: masterSn,
      text: masterTitle,
      translatedText: masterTitle,
      headingLevel: item.headingLevel || 1,
      contentType: 'table',
      tableData: item.tableData,
      translatedTableData: item.translatedTableData,
      tableSummary: masterTitle,
      colWidthRatios: colRatios,
    };

    const childReqs: any[] = dataRows.map((rowCells, rIdx) => {
      const childSn = masterSn ? `${masterSn}.${rIdx + 1}` : `${rIdx + 1}`;
      const rawRowCells = rawDataRows[rIdx] || rowCells;
      const cells = rowCells.map(c => String(c ?? '').trim());
      const rawCells = rawRowCells.map(c => String(c ?? '').trim());

      const meta: TableRowMeta = {
        headers: effectiveHeaders,
        cells,
        colWidthRatios: colRatios,
        rawCells,
      };

      const displayText = cells.filter(Boolean).join(' | ');

      return {
        id: `${item.id}_c${rIdx + 1}`,
        reqId: `REQ-${Date.now().toString().slice(-4)}-${rIdx + 1}`,
        parentId: item.id,
        parentTableId: item.id,
        serialNumber: childSn,
        title: displayText,
        text: displayText,
        translatedText: displayText,
        headingLevel: ((item as any).headingLevel || 1) + 1,
        indent: { title: 1, custom_en: 1 },
        isTableFlattened: true,
        contentType: 'text',
        tableRowMeta: meta,
        status: (item as any).status || 'TODO',
        priority: (item as any).priority || 'MEDIUM',
        assignee: item.assignee || '',
        assignees: (item as any).assignees || [],
        dueDate: (item as any).dueDate || new Date().toISOString().split('T')[0],
        wbsGroup: item.wbsGroup || (item as any).customColumns?.wbs || '000그룹',
        pageNumber: item.pageNumber,
        customColumns: {
          ...((item as any).customColumns || {}),
          serial_number: childSn,
          custom_en: rawCells.join(' | '),
          wbs: item.wbsGroup || (item as any).customColumns?.wbs || '000그룹',
        },
      };
    });

    onFlatten(masterReq, childReqs);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-[rgba(15,23,42,0.60)] backdrop-blur-xs p-4">
      <div className="bg-brand-surface border border-brand-outline-variant rounded-xl shadow-2xl flex flex-col max-w-4xl w-full max-h-[92vh] overflow-hidden animate-fade-slide-up">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-brand-outline-variant/40 bg-brand-surface-high/30 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] border border-accent/20">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-brand-on-surface flex items-center gap-2">
                표 단문화 마법사 (Table Flattening)
                <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] border border-accent/25">
                  인라인 미니 그리드 생성
                </span>
              </h3>
              <p className="text-xs text-brand-on-surface-variant mt-0.5">
                표의 행들을 개별 관리 가능한 조항 행(Lv.2)으로 분해하여 수직선이 칼같이 정렬되는 인라인 그리드로 변환합니다.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto custom-scrollbar flex-1 flex flex-col gap-5 text-xs text-brand-on-surface">
          {/* Controls Bar */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-3 bg-brand-surface-low rounded-lg border border-brand-outline-variant/40">
            <div>
              <label className="block type-caption font-semibold text-brand-on-surface-variant mb-1">
                마스터 표 Serial No.
              </label>
              <input
                type="text"
                value={masterSn}
                onChange={e => setMasterSn(e.target.value)}
                placeholder="예: 4.2"
                className="w-full px-2.5 py-1.5 bg-brand-surface border border-brand-outline rounded text-brand-on-surface text-xs focus:outline-none focus:border-brand-primary"
              />
            </div>
            <div>
              <label className="block type-caption font-semibold text-brand-on-surface-variant mb-1">
                마스터 표 제목 (요약문)
              </label>
              <input
                type="text"
                value={masterTitle}
                onChange={e => setMasterTitle(e.target.value)}
                placeholder="예: 비상발전기 계통 요건 (3개 세부항목)"
                className="w-full px-2.5 py-1.5 bg-brand-surface border border-brand-outline rounded text-brand-on-surface text-xs focus:outline-none focus:border-brand-primary"
              />
            </div>
            <div>
              <label className="block type-caption font-semibold text-brand-on-surface-variant mb-1">
                단문화 대상 언어
              </label>
              <div className="flex items-center gap-2 mt-1">
                <button
                  type="button"
                  onClick={() => setUseTranslation(false)}
                  className={`flex-1 py-1 px-2 rounded border text-xs font-medium cursor-pointer transition-colors ${
                    !useTranslation
                      ? 'bg-brand-primary text-accent-on border-brand-primary'
                      : 'bg-brand-surface text-brand-on-surface-variant border-brand-outline hover:bg-brand-surface-high'
                  }`}
                >
                  원문 (영문)
                </button>
                <button
                  type="button"
                  disabled={!translatedTable}
                  onClick={() => setUseTranslation(true)}
                  className={`flex-1 py-1 px-2 rounded border text-xs font-medium cursor-pointer transition-colors ${
                    useTranslation
                      ? 'bg-[var(--accent)] text-[var(--accent-on)] border-[var(--accent)]'
                      : 'bg-brand-surface text-brand-on-surface-variant border-brand-outline hover:bg-brand-surface-high disabled:opacity-40 disabled:cursor-not-allowed'
                  }`}
                  title={!translatedTable ? '먼저 [표 번역]을 수행하세요' : ''}
                >
                  번역문 (한국어)
                </button>
              </div>
            </div>
          </div>

          {/* Column Width Ratios Tuner */}
          <div className="p-3 bg-brand-surface-low rounded-lg border border-brand-outline-variant/40 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[var(--accent)]" />
                <span className="font-semibold text-xs text-brand-on-surface">
                  열 너비 비율(%) 설정 ({colRatios.length}열)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleAutoFit}
                  className="px-2 py-1 bg-brand-surface hover:bg-brand-surface-high rounded border border-brand-outline type-caption text-brand-on-surface-variant hover:text-brand-on-surface transition-colors cursor-pointer"
                >
                  텍스트량 자동 계산
                </button>
                <button
                  type="button"
                  onClick={handleEqualize}
                  className="px-2 py-1 bg-brand-surface hover:bg-brand-surface-high rounded border border-brand-outline type-caption text-brand-on-surface-variant hover:text-brand-on-surface transition-colors cursor-pointer"
                >
                  균등 분할
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
              {effectiveHeaders.map((header, cIdx) => (
                <div
                  key={cIdx}
                  className="flex flex-col gap-1 p-2 rounded bg-brand-surface border border-brand-outline/60"
                >
                  <div className="flex items-center justify-between type-caption">
                    <span className="font-semibold text-brand-on-surface truncate" title={header}>
                      {header}
                    </span>
                    <span className="font-mono text-[var(--accent)] font-bold tabular-nums">
                      {colRatios[cIdx] || 0}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={80}
                    value={colRatios[cIdx] || 20}
                    onChange={e => handleRatioChange(cIdx, parseInt(e.target.value, 10))}
                    className="w-full accent-[var(--accent)] cursor-pointer h-1.5 bg-brand-surface-highest rounded-lg"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Live Preview */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-brand-on-surface-variant">
              <Eye className="w-4 h-4 text-[var(--status-success-fg)]" />
              <span>스프레드시트 렌더링 미리보기 (방안 1: 인라인 미니 그리드)</span>
            </div>

            <div className="border border-brand-outline-variant/60 rounded-lg overflow-hidden bg-brand-surface-lowest p-3 flex flex-col gap-2.5">
              {/* Mock Master Row (Lv.1) */}
              <div className="flex items-center gap-2 p-2 bg-brand-surface rounded border border-brand-outline/40">
                <span className="font-mono font-bold text-[var(--accent)] text-xs tabular-nums shrink-0">
                  {masterSn}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[var(--accent)] text-[var(--accent-on)] font-bold type-caption shrink-0">
                  [표]
                </span>
                <span className="font-bold text-brand-on-surface text-xs flex-1 truncate">
                  {masterTitle}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-brand-primary/10 text-brand-primary type-caption border border-brand-primary/20 shrink-0">
                  표 보기
                </span>
              </div>

              {/* Mock Child Rows with Subheader */}
              <div className="pl-4 flex flex-col gap-1 border-l-2 border-accent/30">
                {/* 1. Subheader Bar */}
                <div
                  className="grid gap-2 px-2.5 py-1.5 bg-brand-surface-highest/80 text-brand-on-surface-variant font-bold rounded type-caption border border-brand-outline/60 shadow-xs"
                  style={{
                    gridTemplateColumns: colRatios.map(r => `${r}fr`).join(' '),
                  }}
                >
                  {effectiveHeaders.map((head, hIdx) => (
                    <div key={hIdx} className="truncate tracking-tight">
                      {head}
                    </div>
                  ))}
                </div>

                {/* 2. Child Rows List */}
                {dataRows.slice(0, 4).map((row, rIdx) => (
                  <div key={rIdx} className="flex items-start gap-2 group">
                    <span className="font-mono text-[var(--fg-muted)] type-caption tabular-nums shrink-0 pt-1">
                      {masterSn}.{rIdx + 1}
                    </span>
                    <span className="px-1 py-0.2 rounded bg-[var(--accent)] text-[var(--accent-on)] type-caption tabular-nums font-bold shrink-0 mt-1">
                      [표-{rIdx + 1}]
                    </span>
                    <div
                      className="grid gap-2 px-2.5 py-1.5 items-start bg-brand-surface/60 hover:bg-brand-surface-high/60 rounded border border-brand-outline/40 transition-colors flex-1"
                      style={{
                        gridTemplateColumns: colRatios.map(r => `${r}fr`).join(' '),
                      }}
                    >
                      {row.map((cellText, cIdx) => (
                        <div
                          key={cIdx}
                          className="break-words leading-relaxed text-brand-on-surface type-caption"
                        >
                          {String(cellText ?? '-') || '-'}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}

                {dataRows.length > 4 && (
                  <div className="text-center type-caption text-brand-on-surface-variant/70 py-1">
                    ... 외 {dataRows.length - 4}개 자식 행 생성 예정 ...
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-brand-outline-variant/40 bg-brand-surface-high/30 shrink-0">
          <div className="text-xs text-brand-on-surface-variant tabular-nums">
            마스터 1개 행 + 자식 행 <span className="font-bold text-brand-primary">{dataRows.length}개</span>가 생성됩니다.
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-brand-surface hover:bg-brand-surface-high border border-brand-outline rounded-lg text-brand-on-surface text-xs font-medium transition-colors cursor-pointer"
            >
              취소
            </button>
            <button
              type="button"
              onClick={handleExecute}
              className="flex items-center gap-1.5 px-4 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-on)] rounded-lg text-xs font-semibold shadow-sm transition-colors cursor-pointer"
            >
              <Check className="w-4 h-4" />
              단문화 실행 (인라인 미니 그리드 분해)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
