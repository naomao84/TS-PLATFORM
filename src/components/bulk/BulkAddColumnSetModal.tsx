/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import { X, Plus, Layers, ArrowRight, Check, Sparkles, AlertCircle } from "lucide-react";
import { Column } from "../../types";

interface BulkAddColumnSetModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingAmountCols: Column[];
  onConfirm: (config: {
    nextIdx: number;
    colLabel: string;
    ratioColLabel: string;
    createInSubTabs: boolean;
    copyPreviousValues: boolean;
    prevColIdx: number;
    setAsDiffCompare: boolean;
    diffBaseColId: string;
    diffDirection: "B_MINUS_A" | "A_MINUS_B";
    initMode?: "copy" | "formula" | "empty";
    batchFormula?: string;
  }) => void;
}

export const BulkAddColumnSetModal: React.FC<BulkAddColumnSetModalProps> = ({
  isOpen,
  onClose,
  existingAmountCols,
  onConfirm,
}) => {
  // 계산된 다음 차수 번호
  const detectedNextIdx = React.useMemo(() => {
    let maxIdx = 2;
    existingAmountCols.forEach((c) => {
      const n = parseInt(c.id.replace(/[^\d]/g, ""), 10) || parseInt((c.label || "").replace(/[^\d]/g, ""), 10);
      if (!isNaN(n) && n > maxIdx) maxIdx = n;
    });
    return maxIdx + 1;
  }, [existingAmountCols]);

  const prevIdx = detectedNextIdx - 1;

  const [colIdx, setColIdx] = useState(detectedNextIdx);
  const [colLabel, setColLabel] = useState(`견적금액(${detectedNextIdx})`);
  const [ratioColLabel, setRatioColLabel] = useState(`비율(${detectedNextIdx})`);
  const [createInSubTabs, setCreateInSubTabs] = useState(true);
  const [initMode, setInitMode] = useState<"copy" | "formula" | "empty">("copy");
  const [batchFormula, setBatchFormula] = useState(`[견적금액(${prevIdx})] * [제원비율]`);
  const [setAsDiffCompare, setSetAsDiffCompare] = useState(true);
  const [diffBaseColId, setDiffBaseColId] = useState(existingAmountCols[0]?.id || "amount_1");
  const [diffDirection, setDiffDirection] = useState<"B_MINUS_A" | "A_MINUS_B">("B_MINUS_A");

  useEffect(() => {
    if (isOpen) {
      setColIdx(detectedNextIdx);
      setColLabel(`견적금액(${detectedNextIdx})`);
      setRatioColLabel(`비율(${detectedNextIdx})`);
      setCreateInSubTabs(true);
      setInitMode("copy");
      setBatchFormula(`[견적금액(${detectedNextIdx - 1})] * [제원비율]`);
      setSetAsDiffCompare(true);
      setDiffBaseColId(existingAmountCols[0]?.id || "amount_1");
      setDiffDirection("B_MINUS_A");
    }
  }, [isOpen, detectedNextIdx, existingAmountCols]);

  if (!isOpen) return null;

  const handleIdxChange = (num: number) => {
    const valid = Math.max(3, num);
    setColIdx(valid);
    setColLabel(`견적금액(${valid})`);
    setRatioColLabel(`비율(${valid})`);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm({
      nextIdx: colIdx,
      colLabel: colLabel.trim() || `견적금액(${colIdx})`,
      ratioColLabel: ratioColLabel.trim() || `비율(${colIdx})`,
      createInSubTabs,
      copyPreviousValues: initMode === "copy",
      prevColIdx: prevIdx,
      setAsDiffCompare,
      diffBaseColId,
      diffDirection,
      initMode,
      batchFormula: initMode === "formula" ? batchFormula.trim() : undefined,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="bg-brand-surface border border-brand-outline-variant rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-brand-outline-variant bg-brand-surface-high/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-brand-on-surface">
                신규 견적금액 차수 세트 추가
              </h3>
              <p className="text-[11px] text-brand-on-surface-variant">
                14개 세부 분야 탭과 분석 탭에 새로운 차수 열을 일괄 생성하고 즉시 연동합니다.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-low rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4 text-xs">
          {/* 차수 및 라벨 설정 */}
          <div className="bg-brand-surface-low border border-brand-outline-variant rounded-xl p-3.5 flex flex-col gap-3">
            <span className="font-semibold text-brand-on-surface flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              1. 차수 및 열 이름 지정
            </span>

            <div className="grid grid-cols-3 gap-2.5 items-center">
              <div>
                <label className="text-[11px] text-brand-on-surface-variant font-medium block mb-1">
                  차수 번호
                </label>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={3}
                    max={20}
                    value={colIdx}
                    onChange={(e) => handleIdxChange(parseInt(e.target.value, 10) || 3)}
                    className="w-full bg-brand-surface border border-brand-outline rounded-lg px-2.5 py-1.5 font-bold text-center text-brand-on-surface focus:outline-none focus:border-brand-primary"
                  />
                  <span className="text-brand-on-surface-variant font-medium">차</span>
                </div>
              </div>

              <div>
                <label className="text-[11px] text-brand-on-surface-variant font-medium block mb-1">
                  견적금액 열 제목
                </label>
                <input
                  type="text"
                  value={colLabel}
                  onChange={(e) => setColLabel(e.target.value)}
                  placeholder={`견적금액(${colIdx})`}
                  className="w-full bg-brand-surface border border-brand-outline rounded-lg px-2.5 py-1.5 font-medium text-brand-on-surface focus:outline-none focus:border-brand-primary"
                />
              </div>

              <div>
                <label className="text-[11px] text-brand-on-surface-variant font-medium block mb-1">
                  비율 열 제목
                </label>
                <input
                  type="text"
                  value={ratioColLabel}
                  onChange={(e) => setRatioColLabel(e.target.value)}
                  placeholder={`비율(${colIdx})`}
                  className="w-full bg-brand-surface border border-brand-outline rounded-lg px-2.5 py-1.5 font-medium text-brand-on-surface focus:outline-none focus:border-brand-primary"
                />
              </div>
            </div>
          </div>

          {/* 14개 세부 분야 탭 일괄 생성 옵션 */}
          <div className="bg-brand-surface-low border border-brand-outline-variant rounded-xl p-3.5 flex flex-col gap-2.5">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={createInSubTabs}
                onChange={(e) => setCreateInSubTabs(e.target.checked)}
                className="mt-0.5 rounded border-brand-outline text-brand-primary focus:ring-0 cursor-pointer"
              />
              <div className="flex-1">
                <span className="font-semibold text-brand-on-surface block">
                  2. 14개 세부 분야 탭에 '{colLabel}' 열 일괄 생성 및 초기 구성 (권장)
                </span>
                <span className="text-[11px] text-brand-on-surface-variant block mt-0.5">
                  선체, 방식, 선장, 공조 등 모든 세부탭에 열을 자동 추가하거나 이미 존재하는 수식 열과 자동 연결합니다.
                </span>
              </div>
            </label>

            {createInSubTabs && (
              <div className="ml-6 pl-2.5 border-l border-brand-outline-variant flex flex-col gap-2">
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setInitMode("copy")}
                    className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition-all cursor-pointer ${
                      initMode === "copy"
                        ? "bg-brand-primary text-brand-on-primary border-brand-primary shadow-2xs"
                        : "bg-brand-surface text-brand-on-surface-variant border-brand-outline hover:text-brand-on-surface"
                    }`}
                  >
                    이전 차수 금액 복사
                  </button>
                  <button
                    type="button"
                    onClick={() => setInitMode("formula")}
                    className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition-all cursor-pointer ${
                      initMode === "formula"
                        ? "bg-indigo-600 text-white border-indigo-500 shadow-2xs"
                        : "bg-brand-surface text-brand-on-surface-variant border-brand-outline hover:text-brand-on-surface"
                    }`}
                  >
                    𝑓x 수식 일괄 적용
                  </button>
                  <button
                    type="button"
                    onClick={() => setInitMode("empty")}
                    className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition-all cursor-pointer ${
                      initMode === "empty"
                        ? "bg-brand-primary text-brand-on-primary border-brand-primary shadow-2xs"
                        : "bg-brand-surface text-brand-on-surface-variant border-brand-outline hover:text-brand-on-surface"
                    }`}
                  >
                    빈 열 생성 (직접입력)
                  </button>
                </div>

                {initMode === "copy" && (
                  <p className="text-[11px] text-brand-on-surface-variant">
                    • 14개 세부탭의 <strong>견적금액({prevIdx})</strong> 값을 초기값으로 복사합니다. (이미 수식이 설정된 탭은 기존 수식을 보존합니다)
                  </p>
                )}

                {initMode === "formula" && (
                  <div className="bg-brand-surface border border-indigo-500/40 rounded-lg p-2.5 space-y-2">
                    <label className="text-[11px] font-semibold text-indigo-300 block">
                      14개 세부탭 [{colLabel}] 열에 일괄 적용할 계산 수식 (𝑓x)
                    </label>
                    <input
                      type="text"
                      value={batchFormula}
                      onChange={(e) => setBatchFormula(e.target.value)}
                      placeholder="예: [견적금액(2)] * [제원비율]"
                      className="w-full bg-brand-surface-low border border-brand-outline rounded-lg px-2.5 py-1.5 font-mono text-xs text-brand-on-surface focus:outline-none focus:border-indigo-400"
                    />
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-[10px] text-brand-on-surface-variant mr-1">빠른 공식:</span>
                      {[
                        `[견적금액(${prevIdx})] * [제원비율]`,
                        `[견적금액(1)] * [제원비율]`,
                        `[물량(재료비)] * [견적 단가]`,
                        `[견적금액(${prevIdx})] * 1.03`,
                      ].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setBatchFormula(preset)}
                          className="px-2 py-0.5 rounded bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 font-mono text-[10px] cursor-pointer transition-colors"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {initMode === "empty" && (
                  <p className="text-[11px] text-brand-on-surface-variant">
                    • 14개 세부탭에 빈 숫자 열을 생성하여 엑셀 붙여넣기 또는 수동 입력을 준비합니다.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* 차이 및 증감율 비교 대상 설정 */}
          <div className="bg-brand-surface-low border border-brand-outline-variant rounded-xl p-3.5 flex flex-col gap-2.5">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={setAsDiffCompare}
                onChange={(e) => setSetAsDiffCompare(e.target.checked)}
                className="mt-0.5 rounded border-brand-outline text-brand-primary focus:ring-0 cursor-pointer"
              />
              <div className="flex-1">
                <span className="font-semibold text-brand-on-surface block">
                  견적금액 차이 및 증감율 비교열(B)로 즉시 자동 지정
                </span>
                <span className="text-[11px] text-brand-on-surface-variant block mt-0.5">
                  추가된 '{colLabel}'을 분석 시트의 차이/증감율 비교 대상으로 바로 연결합니다.
                </span>
              </div>
            </label>

            {setAsDiffCompare && (
              <div className="ml-6 grid grid-cols-2 gap-2 mt-1">
                <div>
                  <label className="text-[11px] text-brand-on-surface-variant block mb-1">
                    비교 기준열 (A)
                  </label>
                  <select
                    value={diffBaseColId}
                    onChange={(e) => setDiffBaseColId(e.target.value)}
                    className="w-full bg-brand-surface border border-brand-outline rounded-lg px-2 py-1 text-xs text-brand-on-surface focus:outline-none focus:border-brand-primary"
                  >
                    {existingAmountCols.map((c, cIdx) => (
                      <option key={`modal-base-${c.id}-${cIdx}`} value={c.id}>
                        {c.label || c.id}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] text-brand-on-surface-variant block mb-1">
                    계산 방향
                  </label>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => setDiffDirection("B_MINUS_A")}
                      className={`flex-1 py-1 rounded text-[11px] font-semibold border transition-all ${
                        diffDirection === "B_MINUS_A"
                          ? "bg-brand-primary text-brand-on-primary border-brand-primary"
                          : "bg-brand-surface text-brand-on-surface-variant border-brand-outline"
                      }`}
                    >
                      B - A (증가분)
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiffDirection("A_MINUS_B")}
                      className={`flex-1 py-1 rounded text-[11px] font-semibold border transition-all ${
                        diffDirection === "A_MINUS_B"
                          ? "bg-brand-primary text-brand-on-primary border-brand-primary"
                          : "bg-brand-surface text-brand-on-surface-variant border-brand-outline"
                      }`}
                    >
                      A - B (역비교)
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 작업 요약 프리뷰 배너 */}
          <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-xl p-3 text-emerald-300 flex items-start gap-2">
            <Check className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
            <div className="text-[11px] leading-relaxed">
              <span className="font-bold text-emerald-200">원클릭 작업 결과:</span>
              <ul className="list-disc list-inside mt-0.5 space-y-0.5 text-emerald-300/90">
                {createInSubTabs && <li>14개 세부 분야 탭에 <strong>[{colLabel}]</strong> 열 생성 완료</li>}
                <li>분석 세부탭에 <strong>[{colLabel}]</strong> 및 <strong>[{ratioColLabel}]</strong> 열 추가</li>
                {setAsDiffCompare && (
                  <li>
                    견적금액 차이 및 증감율: <strong>[{colLabel}]</strong> 과{" "}
                    <strong>[{existingAmountCols.find((c) => c.id === diffBaseColId)?.label || diffBaseColId}]</strong>{" "}
                    실시간 비교 연결
                  </li>
                )}
              </ul>
            </div>
          </div>

          {/* Buttons */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-brand-outline-variant">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg border border-brand-outline text-brand-on-surface-variant hover:bg-brand-surface-low transition-colors cursor-pointer font-medium"
            >
              취소
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>차수 세트 추가 및 즉시 연동</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default BulkAddColumnSetModal;
