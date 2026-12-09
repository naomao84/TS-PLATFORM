/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { X, Plus, Trash2, Check, Clipboard, AlertCircle } from "lucide-react";

const TrendingUp = (props: React.SVGProps<SVGSVGElement> & { className?: string }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={props.className}
    {...props}
  >
    <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
    <polyline points="16 7 22 7 22 13" />
  </svg>
);

export interface ShipInflationRateItem {
  word: string;     // 기준호선 또는 검색단어
  rate: number;     // INF/년 (%)
  baseShip?: string;// 호선명
  note?: string;    // 비고
}

interface ShipInflationIndexModalProps {
  isOpen: boolean;
  onClose: () => void;
  rates: ShipInflationRateItem[];
  onSaveRates: (rates: ShipInflationRateItem[]) => void;
  onSelectRate?: (rate: number, item: ShipInflationRateItem) => void;
}

export default function ShipInflationIndexModal({
  isOpen,
  onClose,
  rates,
  onSaveRates,
  onSelectRate,
}: ShipInflationIndexModalProps) {
  const [list, setList] = useState<ShipInflationRateItem[]>([]);
  const [pasteInfo, setPasteInfo] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setList(rates && rates.length > 0 ? [...rates] : []);
      setPasteInfo(null);
    }
  }, [isOpen, rates]);

  if (!isOpen) return null;

  const handleAddRow = () => {
    setList([
      ...list,
      { word: "", rate: 3.0, baseShip: "", note: "" },
    ]);
  };

  const handleDeleteRow = (index: number) => {
    setList(list.filter((_, i) => i !== index));
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const pasteData = e.clipboardData.getData("text");
    if (!pasteData) return;
    const rows = pasteData
      .split(/\r?\n/)
      .map((r) => r.trim())
      .filter(Boolean);

    const newRates: ShipInflationRateItem[] = [];
    for (const row of rows) {
      const cols = row.split("\t");
      if (cols.length >= 2) {
        const word = cols[0] || "";
        let rateStr = cols[1] || "0";
        if (rateStr.includes("%")) rateStr = rateStr.replace("%", "");
        let rate = parseFloat(rateStr.replace(/[^0-9.-]+/g, ""));
        if (isNaN(rate)) rate = 3.0;
        const baseShip = cols[2] || "";
        const note = cols[3] || "";
        newRates.push({ word, rate, baseShip, note });
      }
    }

    if (newRates.length > 0) {
      e.preventDefault();
      setList((prev) => [...prev, ...newRates]);
      setPasteInfo(`엑셀에서 ${newRates.length}개 물가지수 데이터가 추가되었습니다.`);
      setTimeout(() => setPasteInfo(null), 3000);
    }
  };

  const handleSave = () => {
    onSaveRates(list);
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-fade-slide-up">
      <div
        className="bg-brand-surface border-2 border-brand-outline-variant rounded-xl shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-3.5 border-b border-brand-outline-variant flex items-center justify-between bg-brand-surface-high">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-amber-500/20 text-amber-400">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-brand-on-surface flex items-center gap-2">
                <span>호선별 연간 물가지수 (기준: 100)</span>
                <span className="text-[11px] font-normal px-2 py-0.5 rounded bg-brand-primary/15 text-brand-primary border border-brand-primary/30">
                  물가상승 현가화 연동
                </span>
              </h2>
              <p className="text-xs text-brand-on-surface-variant">
                분야/호선별 연간 인플레이션 상승률(INF/년 %)을 관리하며, 행을 클릭하여 벌크재 지표로 즉시 적용할 수 있습니다.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-highest transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Notice & Paste info */}
        <div className="px-6 py-2 bg-brand-surface-lowest border-b border-brand-outline-variant/60 flex items-center justify-between text-xs text-brand-on-surface-variant">
          <div className="flex items-center gap-1.5">
            <Clipboard className="w-3.5 h-3.5 text-brand-primary" />
            <span>엑셀에서 <strong>[기준호선, INF/년, 호선명, 비고]</strong> 열을 복사(Ctrl+C)하여 표 안에서 붙여넣기(Ctrl+V)할 수 있습니다.</span>
          </div>
          {pasteInfo && (
            <span className="text-emerald-400 font-semibold flex items-center gap-1">
              <Check className="w-3.5 h-3.5" />
              {pasteInfo}
            </span>
          )}
        </div>

        {/* Table Area */}
        <div
          className="p-6 overflow-y-auto flex-1 space-y-2"
          onPaste={handlePaste}
          tabIndex={0}
        >
          <div className="border border-brand-outline-variant rounded-lg overflow-hidden bg-brand-surface text-xs">
            <div className="grid grid-cols-[2fr_1.4fr_2fr_2.5fr_100px] gap-2 bg-brand-surface-high p-2.5 border-b border-brand-outline font-bold text-brand-on-surface text-xs">
              <div className="px-1 truncate">기준호선 (또는 분야)</div>
              <div className="px-1 truncate text-center">INF/년 (%)</div>
              <div className="px-1 truncate">호선명</div>
              <div className="px-1 truncate">비고</div>
              <div className="text-center">선택 / 관리</div>
            </div>

            <div className="max-h-[360px] overflow-y-auto p-1.5 space-y-1.5 custom-scrollbar">
              {list.length === 0 && (
                <div className="text-center py-8 text-xs text-brand-on-surface-variant/70 italic">
                  등록된 호선별 물가지수가 없습니다. 아래 [항목 추가]를 누르거나 엑셀에서 복사해 붙여넣으세요.
                </div>
              )}
              {list.map((rateObj, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-[2fr_1.4fr_2fr_2.5fr_100px] gap-2 items-center p-1 rounded hover:bg-brand-surface-high/40 transition-colors border border-transparent hover:border-brand-outline/40"
                >
                  <input
                    type="text"
                    placeholder="예: 선체, H1001"
                    value={rateObj.word}
                    onChange={(e) => {
                      const next = [...list];
                      next[idx].word = e.target.value;
                      setList(next);
                    }}
                    className="w-full px-2 py-1 bg-brand-surface-lowest border border-brand-outline rounded text-brand-on-surface font-medium focus:border-brand-primary outline-none"
                  />
                  <div className="relative">
                    <input
                      type="number"
                      step="0.1"
                      placeholder="3.0"
                      value={rateObj.rate}
                      onChange={(e) => {
                        const next = [...list];
                        next[idx].rate = parseFloat(e.target.value) || 0;
                        setList(next);
                      }}
                      className="w-full px-2 py-1 bg-brand-surface-lowest border border-brand-outline rounded text-amber-400 font-mono font-bold text-center focus:border-brand-primary outline-none"
                    />
                    <span className="absolute right-2 top-1 text-[11px] text-brand-on-surface-variant">%</span>
                  </div>
                  <input
                    type="text"
                    placeholder="호선명"
                    value={rateObj.baseShip || ""}
                    onChange={(e) => {
                      const next = [...list];
                      next[idx].baseShip = e.target.value;
                      setList(next);
                    }}
                    className="w-full px-2 py-1 bg-brand-surface-lowest border border-brand-outline rounded text-brand-on-surface focus:border-brand-primary outline-none"
                  />
                  <input
                    type="text"
                    placeholder="비고"
                    value={rateObj.note || ""}
                    onChange={(e) => {
                      const next = [...list];
                      next[idx].note = e.target.value;
                      setList(next);
                    }}
                    className="w-full px-2 py-1 bg-brand-surface-lowest border border-brand-outline rounded text-brand-on-surface-variant focus:border-brand-primary outline-none"
                  />
                  <div className="flex items-center gap-1 justify-end">
                    {onSelectRate && (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectRate(rateObj.rate, rateObj);
                          onSaveRates(list);
                          onClose();
                        }}
                        className="px-2 py-1 bg-brand-primary/20 hover:bg-brand-primary/30 text-brand-primary border border-brand-primary/30 rounded text-[11px] font-bold transition-colors cursor-pointer"
                        title="이 물가상승률을 벌크재 지표로 바로 적용"
                      >
                        적용
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteRow(idx)}
                      className="p-1 text-brand-on-surface-variant hover:text-rose-400 hover:bg-rose-500/10 rounded transition-colors cursor-pointer"
                      title="삭제"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="p-2 border-t border-brand-outline bg-brand-surface-high flex items-center justify-between">
              <button
                type="button"
                onClick={handleAddRow}
                className="px-3 py-1 bg-brand-surface border border-brand-outline hover:bg-brand-surface-highest text-brand-on-surface rounded text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-brand-primary" />
                항목 추가
              </button>
              <span className="text-[11px] text-brand-on-surface-variant">
                총 {list.length}개의 호선별 물가지수 등록됨
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-brand-outline-variant bg-brand-surface-high flex items-center justify-end gap-2.5">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-brand-surface border border-brand-outline text-xs font-medium text-brand-on-surface hover:bg-brand-surface-highest transition-colors cursor-pointer"
          >
            닫기
          </button>
          <button
            onClick={handleSave}
            className="px-5 py-2 rounded-lg bg-brand-primary hover:bg-brand-primary/90 text-xs font-bold text-brand-on-primary flex items-center gap-1.5 transition-colors shadow-sm cursor-pointer"
          >
            <Check className="w-4 h-4" />
            물가지수 목록 저장
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
