/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Plus,
  Trash2,
  Calculator,
  Check,
  TrendingUp,
  RefreshCw,
  DollarSign,
  Wrench,
  PenTool,
} from "lucide-react";
import { ChargeRateYearItem, ShipPriceProject } from "./shipPriceTypes";

interface ChargeRateModalProps {
  isOpen: boolean;
  onClose: () => void;
  chargeRateTable: ChargeRateYearItem[];
  onUpdateChargeRateTable: (newTable: ChargeRateYearItem[]) => void;
  projects: ShipPriceProject[];
  onApplyYearToProject: (
    projectId: string,
    year: number,
    targetType: "prod" | "design" | "both",
    useProjectFx: boolean
  ) => void;
  currentEstimatedExchangeRate: number;
  onChangeEstimatedExchangeRate: (rate: number) => void;
  initialFocusProjectId?: string;
  initialFocusType?: "prod" | "design";
}

export default function ChargeRateModal({
  isOpen,
  onClose,
  chargeRateTable,
  onUpdateChargeRateTable,
  projects,
  onApplyYearToProject,
  currentEstimatedExchangeRate,
  onChangeEstimatedExchangeRate,
  initialFocusProjectId,
  initialFocusType,
}: ChargeRateModalProps) {
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    initialFocusProjectId || projects[0]?.id || "proj_base"
  );
  const [prodAutoEsc, setProdAutoEsc] = useState<number>(3.5);
  const [designAutoEsc, setDesignAutoEsc] = useState<number>(3.5);
  const [focusSection, setFocusSection] = useState<"all" | "prod" | "design">(
    "all"
  );

  useEffect(() => {
    if (!isOpen) return;
    if (initialFocusProjectId) {
      setSelectedProjectId(initialFocusProjectId);
    }
    if (initialFocusType) {
      setFocusSection(initialFocusType);
    } else {
      setFocusSection("all");
    }
  }, [isOpen, initialFocusProjectId, initialFocusType]);

  if (!isOpen) return null;

  const selectedProject =
    projects.find((p) => p.id === selectedProjectId) || projects[0];
  const activeExchangeRate =
    currentEstimatedExchangeRate > 0 ? currentEstimatedExchangeRate : 1380;

  const handleRowChange = (
    index: number,
    field: keyof ChargeRateYearItem,
    value: string | number
  ) => {
    const next = [...chargeRateTable];
    const row = { ...next[index] };
    if (
      field === "note" ||
      field === "prodNote" ||
      field === "designNote"
    ) {
      (row as any)[field] = String(value);
    } else {
      const num = parseFloat(String(value).replace(/,/g, ""));
      (row as any)[field] = Number.isFinite(num) ? num : 0;
    }
    next[index] = row;
    onUpdateChargeRateTable(next);
  };

  const handleAddYearRow = () => {
    const sorted = [...chargeRateTable].sort((a, b) => a.year - b.year);
    const last = sorted[sorted.length - 1];
    const nextYear = last ? last.year + 1 : new Date().getFullYear();
    const pEsc = prodAutoEsc / 100;
    const dEsc = designAutoEsc / 100;
    const nextProd = last
      ? Math.round((last.prodKrwPerMh * (1 + pEsc)) / 100) * 100
      : 83000;
    const nextDesign = last
      ? Math.round((last.designKrwPerMh * (1 + dEsc)) / 100) * 100
      : 95800;

    onUpdateChargeRateTable([
      ...chargeRateTable,
      {
        year: nextYear,
        prodKrwPerMh: nextProd,
        designKrwPerMh: nextDesign,
        referenceExchangeRate: activeExchangeRate,
        escalationRate: prodAutoEsc,
        prodEscalationRate: prodAutoEsc,
        designEscalationRate: designAutoEsc,
        note: `${nextYear}년 추정 단가`,
        prodNote: `생산 상승률(${prodAutoEsc}%) 반영`,
        designNote: `설계 상승률(${designAutoEsc}%) 반영`,
      },
    ]);
  };

  const handleDeleteRow = (year: number) => {
    if (chargeRateTable.length <= 1) return;
    onUpdateChargeRateTable(chargeRateTable.filter((r) => r.year !== year));
  };

  const handleRecalculateProdEscalation = () => {
    const sorted = [...chargeRateTable].sort((a, b) => a.year - b.year);
    if (sorted.length < 2) return;
    const updated: ChargeRateYearItem[] = [sorted[0]];
    for (let i = 1; i < sorted.length; i++) {
      const prev = updated[i - 1];
      const cur = sorted[i];
      const rate = prodAutoEsc / 100;
      updated.push({
        ...cur,
        prodEscalationRate: prodAutoEsc,
        escalationRate: prodAutoEsc,
        prodKrwPerMh: Math.round((prev.prodKrwPerMh * (1 + rate)) / 100) * 100,
      });
    }
    onUpdateChargeRateTable(updated);
  };

  const handleRecalculateDesignEscalation = () => {
    const sorted = [...chargeRateTable].sort((a, b) => a.year - b.year);
    if (sorted.length < 2) return;
    const updated: ChargeRateYearItem[] = [sorted[0]];
    for (let i = 1; i < sorted.length; i++) {
      const prev = updated[i - 1];
      const cur = sorted[i];
      const rate = designAutoEsc / 100;
      updated.push({
        ...cur,
        designEscalationRate: designAutoEsc,
        designKrwPerMh:
          Math.round((prev.designKrwPerMh * (1 + rate)) / 100) * 100,
      });
    }
    onUpdateChargeRateTable(updated);
  };

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 font-sans">
      <div className="bg-brand-surface border border-brand-outline rounded-2xl shadow-2xl w-full max-w-7xl max-h-[92vh] flex flex-col overflow-hidden text-brand-on-surface">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-brand-outline bg-brand-surface-low">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand-primary/15 border border-brand-primary/35 flex items-center justify-center text-brand-primary">
              <Calculator className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-brand-on-surface">
                연도별 연동비 (생산 / 설계 독립 구성) 및 현재 환율 기준 추정
              </h2>
              <p className="text-sm text-brand-on-surface-variant">
                현재 환율(원/$)을 입력하면 연도별 원화 단가(KRW/MH)를 나누어 현재 연동비($/MH)를 즉시 추정하고, 생산연동비와 설계연동비를 각각 독립적으로 관리·적용합니다.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Simplified Top Bar: 1) 현재 환율 입력 (즉시 연동비 추정) + 2) 적용 대상 프로젝트 선택 */}
        <div className="px-6 py-4 bg-brand-surface-high/40 border-b border-brand-outline flex flex-wrap items-center justify-between gap-4">
          {/* Step 1: 현재 환율 입력 */}
          <div className="flex flex-wrap items-center gap-3 bg-brand-surface border border-sky-500/40 rounded-xl px-4 py-2.5 shadow-sm">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-sky-500/15 text-sky-300 flex items-center justify-center font-bold text-xs">
                1
              </div>
              <div>
                <div className="text-xs font-bold text-sky-300">
                  현재 환율 입력 (연동비 즉시 추정)
                </div>
                <div className="text-[11px] text-brand-on-surface-variant">
                  원화단가(₩/MH) ÷ 입력환율 = 추정 연동비($/MH)
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 bg-brand-surface-low border border-sky-400/50 rounded-lg px-3 py-1.5">
              <DollarSign className="w-4 h-4 text-sky-400" />
              <span className="text-xs text-brand-on-surface-variant">1$ =</span>
              <input
                type="number"
                step={5}
                min={500}
                value={currentEstimatedExchangeRate}
                onChange={(e) =>
                  onChangeEstimatedExchangeRate(
                    Math.max(500, Number(e.target.value) || 1380)
                  )
                }
                className="w-20 text-right text-base font-mono tabular-nums font-bold bg-transparent outline-none text-sky-300"
              />
              <span className="text-xs font-semibold text-brand-on-surface">원</span>
            </div>

            <div className="flex items-center gap-1">
              {[1300, 1350, 1380, 1400, 1450].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChangeEstimatedExchangeRate(preset)}
                  className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded-lg border transition-colors cursor-pointer ${
                    currentEstimatedExchangeRate === preset
                      ? "bg-sky-500 text-white border-sky-400 font-bold"
                      : "bg-brand-surface-low text-brand-on-surface-variant border-brand-outline hover:text-brand-on-surface"
                  }`}
                >
                  {preset.toLocaleString()}
                </button>
              ))}
              {selectedProject && (
                <button
                  type="button"
                  onClick={() =>
                    onChangeEstimatedExchangeRate(selectedProject.exchangeRate)
                  }
                  className="px-2.5 py-1 text-xs rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 transition-colors cursor-pointer font-medium"
                  title="선택된 프로젝트의 적용 환율을 현재 환율 입력란에 가져옵니다"
                >
                  프로젝트 환율({selectedProject.exchangeRate.toLocaleString()}원) 불러오기
                </button>
              )}
            </div>
          </div>

          {/* Step 2: 적용할 프로젝트 및 보기 모드 */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 bg-brand-surface border border-brand-outline rounded-xl px-4 py-2.5">
              <div className="w-6 h-6 rounded-lg bg-brand-primary/20 text-brand-primary flex items-center justify-center font-bold text-xs">
                2
              </div>
              <span className="text-xs font-bold text-brand-on-surface">
                반영할 대상 프로젝트:
              </span>
              <select
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                className="bg-brand-surface-low border border-brand-outline rounded-lg px-3 py-1.5 text-sm font-semibold text-brand-on-surface outline-none"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (시트환율: ₩{p.exchangeRate.toLocaleString()}/$)
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center bg-brand-surface border border-brand-outline rounded-xl p-1">
              {(
                [
                  { id: "all", label: "생산 + 설계 나란히 보기" },
                  { id: "prod", label: "생산 연동비만" },
                  { id: "design", label: "설계 연동비만" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFocusSection(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    focusSection === tab.id
                      ? "bg-brand-primary text-white"
                      : "text-brand-on-surface-variant hover:text-brand-on-surface"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleAddYearRow}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-brand-primary text-white rounded-xl text-sm font-semibold hover:bg-brand-primary-container transition-colors cursor-pointer shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>연도 추가</span>
            </button>
          </div>
        </div>

        {/* Main Content: Two Independent Panels (생산 연동비 / 설계 연동비) */}
        <div className="flex-1 overflow-auto p-6">
          <div
            className={`grid gap-6 ${
              focusSection === "all"
                ? "grid-cols-1 xl:grid-cols-2"
                : "grid-cols-1 max-w-4xl mx-auto"
            }`}
          >
            {/* ==================== 1. 생산 연동비 독립 패널 ==================== */}
            {(focusSection === "all" || focusSection === "prod") && (
              <div className="border border-sky-500/35 rounded-xl bg-brand-surface flex flex-col overflow-hidden shadow-md">
                <div className="px-4 py-3 bg-sky-950/40 border-b border-sky-500/30 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-sky-300">
                      <Wrench className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-sky-200">
                        생산 연동비 마스터 (노무비 &gt; 연동비)
                      </h3>
                      <p className="text-xs text-sky-300/80">
                        현재 환율(₩{activeExchangeRate.toLocaleString()}/$) 기준 생산 연동비($/MH) 자동 추정
                      </p>
                    </div>
                  </div>

                  {/* 생산 연동비 독립 상승률 추정 */}
                  <div className="flex items-center gap-1.5 bg-brand-surface-low border border-sky-500/30 rounded-lg px-2.5 py-1">
                    <TrendingUp className="w-3.5 h-3.5 text-sky-400" />
                    <span className="text-xs text-brand-on-surface-variant">
                      생산 상승률:
                    </span>
                    <input
                      type="number"
                      step={0.1}
                      value={prodAutoEsc}
                      onChange={(e) =>
                        setProdAutoEsc(Number(e.target.value) || 0)
                      }
                      className="w-12 text-right text-xs font-mono tabular-nums font-bold bg-transparent outline-none text-sky-300 border-b border-sky-400/40"
                    />
                    <span className="text-xs text-brand-on-surface-variant">%</span>
                    <button
                      type="button"
                      onClick={handleRecalculateProdEscalation}
                      className="ml-1 px-2 py-0.5 bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 rounded text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>초년도 기준 추정</span>
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="bg-brand-surface-low border-b border-brand-outline text-xs text-brand-on-surface-variant">
                        <th className="py-2.5 px-3 font-semibold text-center w-20">
                          연도
                        </th>
                        <th className="py-2.5 px-3 font-semibold text-right">
                          생산 원화단가 (₩/MH)
                        </th>
                        <th className="py-2.5 px-3 font-semibold text-right w-20">
                          상승률(%)
                        </th>
                        <th className="py-2.5 px-3 font-semibold text-right bg-sky-500/10 text-sky-300">
                          <div>현재 추정 생산연동비</div>
                          <div className="text-[11px] font-normal">
                            (@₩{activeExchangeRate.toLocaleString()} → $/MH)
                          </div>
                        </th>
                        <th className="py-2.5 px-3 font-semibold">생산 비고</th>
                        <th className="py-2.5 px-3 font-semibold text-center w-32">
                          생산연동비 적용
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-brand-outline">
                      {chargeRateTable.map((row, idx) => {
                        const estProdUsd =
                          activeExchangeRate > 0
                            ? row.prodKrwPerMh / activeExchangeRate
                            : 0;
                        const isProdLinked =
                          selectedProject?.cells?.["labor_rate"]
                            ?.linkedChargeRateYear === row.year;
                        const prodEsc =
                          row.prodEscalationRate ?? row.escalationRate ?? 0;
                        const prodNote = row.prodNote ?? row.note ?? "";

                        return (
                          <tr
                            key={`prod_${row.year}`}
                            className={`hover:bg-brand-surface-high/40 transition-colors ${
                              isProdLinked ? "bg-sky-500/15" : ""
                            }`}
                          >
                            <td className="py-2 px-2.5 text-center">
                              <input
                                type="number"
                                value={row.year}
                                onChange={(e) =>
                                  handleRowChange(idx, "year", e.target.value)
                                }
                                className="w-16 text-center text-sm font-mono tabular-nums font-bold bg-brand-surface-low border border-brand-outline rounded px-1.5 py-1 text-brand-on-surface"
                              />
                            </td>
                            <td className="py-2 px-2.5 text-right">
                              <input
                                type="number"
                                step={500}
                                value={row.prodKrwPerMh}
                                onChange={(e) =>
                                  handleRowChange(
                                    idx,
                                    "prodKrwPerMh",
                                    e.target.value
                                  )
                                }
                                className="w-28 text-right text-sm font-mono tabular-nums bg-brand-surface-low border border-brand-outline rounded px-2 py-1 text-brand-on-surface"
                              />
                            </td>
                            <td className="py-2 px-2.5 text-right">
                              <input
                                type="number"
                                step={0.1}
                                value={prodEsc}
                                onChange={(e) =>
                                  handleRowChange(
                                    idx,
                                    "prodEscalationRate",
                                    e.target.value
                                  )
                                }
                                className="w-14 text-right text-xs font-mono tabular-nums bg-brand-surface-low border border-brand-outline rounded px-1.5 py-1 text-brand-on-surface"
                              />
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-sky-300 bg-sky-500/10 text-base">
                              ${estProdUsd.toFixed(2)}
                              <span className="text-xs font-normal text-brand-on-surface-variant ml-0.5">
                                /MH
                              </span>
                            </td>
                            <td className="py-2 px-2.5">
                              <input
                                type="text"
                                value={prodNote}
                                onChange={(e) =>
                                  handleRowChange(
                                    idx,
                                    "prodNote",
                                    e.target.value
                                  )
                                }
                                placeholder="생산 산출근거"
                                className="w-full bg-brand-surface-low border border-brand-outline rounded px-2 py-1 text-xs text-brand-on-surface"
                              />
                            </td>
                            <td className="py-2 px-2.5 text-center">
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onApplyYearToProject(
                                      selectedProjectId,
                                      row.year,
                                      "prod",
                                      false
                                    )
                                  }
                                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                                    isProdLinked
                                      ? "bg-sky-500 text-white shadow-sm"
                                      : "bg-brand-surface-high text-brand-on-surface hover:bg-sky-500 hover:text-white border border-brand-outline"
                                  }`}
                                  title="현재 환율로 추정된 생산 연동비를 시트에 즉시 반영합니다"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>
                                    {isProdLinked ? "적용됨" : "생산 적용"}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRow(row.year)}
                                  className="p-1 text-brand-on-surface-variant hover:text-brand-error rounded transition-colors cursor-pointer"
                                  title="해당 연도 삭제"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ==================== 2. 설계 연동비 독립 패널 ==================== */}
            {(focusSection === "all" || focusSection === "design") && (
              <div className="border border-emerald-500/35 rounded-xl bg-brand-surface flex flex-col overflow-hidden shadow-md">
                <div className="px-4 py-3 bg-emerald-950/40 border-b border-emerald-500/30 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300">
                      <PenTool className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-emerald-200">
                        설계 연동비 마스터 (경비 &gt; 설계비 &gt; 연동비)
                      </h3>
                      <p className="text-xs text-emerald-300/80">
                        현재 환율(₩{activeExchangeRate.toLocaleString()}/$) 기준 설계 연동비($/MH) 자동 추정
                      </p>
                    </div>
                  </div>

                  {/* 설계 연동비 독립 상승률 추정 */}
                  <div className="flex items-center gap-1.5 bg-brand-surface-low border border-emerald-500/30 rounded-lg px-2.5 py-1">
                    <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-xs text-brand-on-surface-variant">
                      설계 상승률:
                    </span>
                    <input
                      type="number"
                      step={0.1}
                      value={designAutoEsc}
                      onChange={(e) =>
                        setDesignAutoEsc(Number(e.target.value) || 0)
                      }
                      className="w-12 text-right text-xs font-mono tabular-nums font-bold bg-transparent outline-none text-emerald-300 border-b border-emerald-400/40"
                    />
                    <span className="text-xs text-brand-on-surface-variant">%</span>
                    <button
                      type="button"
                      onClick={handleRecalculateDesignEscalation}
                      className="ml-1 px-2 py-0.5 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 rounded text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>초년도 기준 추정</span>
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="bg-brand-surface-low border-b border-brand-outline text-xs text-brand-on-surface-variant">
                        <th className="py-2.5 px-3 font-semibold text-center w-20">
                          연도
                        </th>
                        <th className="py-2.5 px-3 font-semibold text-right">
                          설계 원화단가 (₩/MH)
                        </th>
                        <th className="py-2.5 px-3 font-semibold text-right w-20">
                          상승률(%)
                        </th>
                        <th className="py-2.5 px-3 font-semibold text-right bg-emerald-500/10 text-emerald-300">
                          <div>현재 추정 설계연동비</div>
                          <div className="text-[11px] font-normal">
                            (@₩{activeExchangeRate.toLocaleString()} → $/MH)
                          </div>
                        </th>
                        <th className="py-2.5 px-3 font-semibold">설계 비고</th>
                        <th className="py-2.5 px-3 font-semibold text-center w-32">
                          설계연동비 적용
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-brand-outline">
                      {chargeRateTable.map((row, idx) => {
                        const estDesignUsd =
                          activeExchangeRate > 0
                            ? row.designKrwPerMh / activeExchangeRate
                            : 0;
                        const isDesignLinked =
                          selectedProject?.cells?.["exp_design_rate"]
                            ?.linkedChargeRateYear === row.year;
                        const designEsc =
                          row.designEscalationRate ?? row.escalationRate ?? 0;
                        const designNote = row.designNote ?? row.note ?? "";

                        return (
                          <tr
                            key={`design_${row.year}`}
                            className={`hover:bg-brand-surface-high/40 transition-colors ${
                              isDesignLinked ? "bg-emerald-500/15" : ""
                            }`}
                          >
                            <td className="py-2 px-2.5 text-center">
                              <input
                                type="number"
                                value={row.year}
                                onChange={(e) =>
                                  handleRowChange(idx, "year", e.target.value)
                                }
                                className="w-16 text-center text-sm font-mono tabular-nums font-bold bg-brand-surface-low border border-brand-outline rounded px-1.5 py-1 text-brand-on-surface"
                              />
                            </td>
                            <td className="py-2 px-2.5 text-right">
                              <input
                                type="number"
                                step={500}
                                value={row.designKrwPerMh}
                                onChange={(e) =>
                                  handleRowChange(
                                    idx,
                                    "designKrwPerMh",
                                    e.target.value
                                  )
                                }
                                className="w-28 text-right text-sm font-mono tabular-nums bg-brand-surface-low border border-brand-outline rounded px-2 py-1 text-brand-on-surface"
                              />
                            </td>
                            <td className="py-2 px-2.5 text-right">
                              <input
                                type="number"
                                step={0.1}
                                value={designEsc}
                                onChange={(e) =>
                                  handleRowChange(
                                    idx,
                                    "designEscalationRate",
                                    e.target.value
                                  )
                                }
                                className="w-14 text-right text-xs font-mono tabular-nums bg-brand-surface-low border border-brand-outline rounded px-1.5 py-1 text-brand-on-surface"
                              />
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-emerald-300 bg-emerald-500/10 text-base">
                              ${estDesignUsd.toFixed(2)}
                              <span className="text-xs font-normal text-brand-on-surface-variant ml-0.5">
                                /MH
                              </span>
                            </td>
                            <td className="py-2 px-2.5">
                              <input
                                type="text"
                                value={designNote}
                                onChange={(e) =>
                                  handleRowChange(
                                    idx,
                                    "designNote",
                                    e.target.value
                                  )
                                }
                                placeholder="설계 산출근거"
                                className="w-full bg-brand-surface-low border border-brand-outline rounded px-2 py-1 text-xs text-brand-on-surface"
                              />
                            </td>
                            <td className="py-2 px-2.5 text-center">
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onApplyYearToProject(
                                      selectedProjectId,
                                      row.year,
                                      "design",
                                      false
                                    )
                                  }
                                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                                    isDesignLinked
                                      ? "bg-emerald-500 text-white shadow-sm"
                                      : "bg-brand-surface-high text-brand-on-surface hover:bg-emerald-500 hover:text-white border border-brand-outline"
                                  }`}
                                  title="현재 환율로 추정된 설계 연동비를 시트에 즉시 반영합니다"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>
                                    {isDesignLinked ? "적용됨" : "설계 적용"}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRow(row.year)}
                                  className="p-1 text-brand-on-surface-variant hover:text-brand-error rounded transition-colors cursor-pointer"
                                  title="해당 연도 삭제"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-brand-surface-low border-t border-brand-outline flex items-center justify-between gap-3">
          <div className="text-xs text-brand-on-surface-variant">
            💡 상단에 <strong>현재 환율(원/$)</strong>을 입력하면 생산·설계 각각의 <strong>현재 추정 연동비($/MH)</strong>가 실시간으로 계산되며, <strong>[생산 적용]</strong> 또는 <strong>[설계 적용]</strong> 버튼으로 독립 반영할 수 있습니다.
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-brand-primary text-white rounded-xl text-sm font-semibold hover:bg-brand-primary-container transition-colors cursor-pointer"
          >
            확인 및 닫기
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
