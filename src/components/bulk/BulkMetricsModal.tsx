/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Coins,
  Calendar,
  Percent,
  Check,
  ExternalLink,
  Table,
  Link2,
  HelpCircle,
} from "lucide-react";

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
import { BulkMetrics } from "./bulkTypes";
import ShipInflationIndexModal, { ShipInflationRateItem } from "./ShipInflationIndexModal";
import { DEFAULT_SHIP_INFLATION_RATES } from "./bulkData";

interface BulkMetricsModalProps {
  isOpen: boolean;
  onClose: () => void;
  metrics: BulkMetrics;
  onSaveMetrics: (newMetrics: BulkMetrics) => void;
  quoteExchangeRates?: any;
  onQuoteExchangeRatesChange?: (newRates: any) => void;
  shipInflationQuoteDate?: string; // 호선일정 탭 '본함 견적일 기준'
  currentSubTabName: string;
  isSummaryTab: boolean;
}

export default function BulkMetricsModal({
  isOpen,
  onClose,
  metrics,
  onSaveMetrics,
  quoteExchangeRates,
  onQuoteExchangeRatesChange,
  shipInflationQuoteDate = "2030-06-01",
  currentSubTabName,
  isSummaryTab,
}: BulkMetricsModalProps) {
  const [draft, setDraft] = useState<BulkMetrics>({ ...metrics });
  const [isIndexModalOpen, setIsIndexModalOpen] = useState(false);
  const [showExplanation, setShowExplanation] = useState(false);

  // Initialize draft when modal opens
  useEffect(() => {
    if (isOpen) {
      // Sync exchange rates from quoteExchangeRates if available
      const syncedRates = {
        usdKrw: quoteExchangeRates?.USD_KRW || metrics.usdKrw || 1340,
        usdEur: quoteExchangeRates?.USD_EUR || metrics.usdEur || 1.16,
        usdJpy: quoteExchangeRates?.USD_JPY || metrics.usdJpy || 159,
        usdGbp: quoteExchangeRates?.USD_GBP || metrics.usdGbp || 1.30,
      };

      // Determine target date and year from shipInflationQuoteDate (호선일정 본함 견적일 기준)
      const linkedDate = metrics.targetDate || shipInflationQuoteDate || "2030-06-01";
      const parsedYear = new Date(linkedDate).getFullYear();
      const targetYear = !isNaN(parsedYear) && parsedYear > 1900 ? parsedYear : 2030;

      setDraft({
        ...metrics,
        ...syncedRates,
        inflationRate: metrics.inflationRate || 3.0,
        targetDate: linkedDate,
        targetYear: targetYear,
        inflationRatesList:
          metrics.inflationRatesList && metrics.inflationRatesList.length > 0
            ? metrics.inflationRatesList
            : [...DEFAULT_SHIP_INFLATION_RATES],
      });
    }
  }, [isOpen, metrics, quoteExchangeRates, shipInflationQuoteDate]);

  if (!isOpen) return null;

  const handleSave = () => {
    onSaveMetrics(draft);

    // Sync to shared quoteExchangeRates in CE대시보드
    if (onQuoteExchangeRatesChange) {
      onQuoteExchangeRatesChange({
        ...quoteExchangeRates,
        USD_KRW: draft.usdKrw,
        KRW: draft.usdKrw,
        USD: draft.usdKrw,
        USD_EUR: draft.usdEur,
        USD_JPY: draft.usdJpy,
        USD_GBP: draft.usdGbp,
      });
    }

    onClose();
  };

  const yearsDiff = Math.max(0, draft.targetYear - draft.baseYear);
  const multiplierNumber = Math.pow(1 + draft.inflationRate / 100, yearsDiff);
  const compoundInflationRate = ((multiplierNumber - 1) * 100).toFixed(2);
  const escalationFactor = multiplierNumber.toFixed(4);

  const modalMarkup = (
    <>
      <div className="fixed inset-0 z-[999999] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-fade-slide-up">
        <div
          className="bg-brand-surface border border-brand-outline-variant rounded-xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-6 py-4 border-b border-brand-outline-variant flex items-center justify-between bg-brand-surface-low">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-brand-primary/10 border border-brand-primary/20 text-brand-primary">
                <TrendingUp className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-brand-on-surface font-sans">
                  벌크재 프로젝트 지표 (Metrics & Index)
                </h2>
                <p className="text-xs text-brand-on-surface-variant font-sans mt-0.5">
                  호선일정(본함 견적일) 및 CE대시보드(견적환율)와 연동된 기준 지표를 설정합니다.
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high transition-all duration-200 active:scale-95 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="p-6 overflow-y-auto space-y-6 text-sm font-sans">
            {/* 1. 발주 시점(예상) 및 기준 시점 (호선일정 연동) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-brand-on-surface-variant font-sans flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-brand-primary" />
                  발주 시점(예상) 및 기준 시점
                </h3>
                <span className="text-[11px] px-2.5 py-0.5 rounded-md bg-brand-surface-high border border-brand-outline-variant text-brand-on-surface-variant font-medium font-sans flex items-center gap-1.5">
                  <Link2 className="w-3 h-3 text-brand-primary" />
                  호선일정 '본함 견적일 기준' 연동
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* 발주 시점(예상) - 호선일정 탭 연동 데이터 (회색 폰트 표시) */}
                <div className="bg-brand-surface-low p-4 rounded-xl border border-brand-outline-variant relative">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-brand-on-surface font-sans flex items-center gap-1">
                      <span>발주 시점(예상)</span>
                      <span className="text-[11px] text-brand-on-surface-variant font-mono">(연동값)</span>
                    </label>
                    <span className="text-xs text-brand-on-surface-variant font-mono">
                      목표 연도: <strong className="text-brand-on-surface font-semibold">{draft.targetYear}년</strong>
                    </span>
                  </div>

                  {/* 연동 데이터: 회색 폰트(text-brand-on-surface-variant) 적용 */}
                  <input
                    type="date"
                    value={draft.targetDate || shipInflationQuoteDate || "2030-06-01"}
                    onChange={(e) => {
                      const newDate = e.target.value;
                      const parsed = new Date(newDate).getFullYear();
                      setDraft({
                        ...draft,
                        targetDate: newDate,
                        targetYear: !isNaN(parsed) && parsed > 1900 ? parsed : draft.targetYear,
                      });
                    }}
                    className="w-full bg-brand-surface-lowest px-3 py-2 rounded-lg border border-brand-outline-variant text-brand-on-surface-variant font-mono font-medium text-xs focus:border-brand-primary outline-none transition-all"
                  />
                  <div className="mt-2 flex items-center justify-between text-xs text-brand-on-surface-variant">
                    <span>호선일정 본함 견적일:</span>
                    <span className="text-brand-on-surface-variant font-mono font-medium">
                      {shipInflationQuoteDate || "2030-06-01"}
                    </span>
                  </div>
                </div>

                {/* 기준 시점 (Base Year) */}
                <div className="bg-brand-surface-low p-4 rounded-xl border border-brand-outline-variant">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-brand-on-surface font-sans">
                      기준 연도 (Base Year)
                    </label>
                  </div>
                  <input
                    type="number"
                    value={draft.baseYear}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        baseYear: parseInt(e.target.value) || 2024,
                      })
                    }
                    className="w-full bg-brand-surface-lowest px-3 py-2 rounded-lg border border-brand-outline-variant text-brand-on-surface font-mono font-semibold text-xs focus:border-brand-primary outline-none transition-all"
                  />
                  <div className="mt-2 flex items-center justify-between text-xs text-brand-on-surface-variant">
                    <span>견적 시점 차이:</span>
                    <span className="text-brand-on-surface font-mono font-medium">
                      {yearsDiff}개년 ({draft.baseYear}년 → {draft.targetYear}년)
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* 2. 연간 물가상승률 및 단가 보정 승수(Escalation Factor) 설명 */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-brand-on-surface-variant font-sans flex items-center gap-1.5">
                  <Percent className="w-3.5 h-3.5 text-amber-400" />
                  연간 물가상승률 (Inflation Rate)
                </h3>
                <button
                  type="button"
                  onClick={() => setIsIndexModalOpen(true)}
                  className="text-xs text-amber-400 hover:text-amber-300 font-sans font-medium flex items-center gap-1.5 bg-amber-500/10 hover:bg-amber-500/20 px-2.5 py-1 rounded-md border border-amber-500/25 transition-all duration-200 active:scale-95 cursor-pointer"
                  title="제목열(물가상승 현가화) 호선별 연간 물가지수 목록 조회 및 엑셀 연동"
                >
                  <Table className="w-3.5 h-3.5" />
                  <span>호선별 연간 물가지수 보기 (팝업)</span>
                </button>
              </div>

              <div className="bg-brand-surface-low p-4 rounded-xl border border-brand-outline-variant flex flex-col sm:flex-row items-center justify-between gap-4">
                {/* 편집 가능한 연간 물가상승률 (강조 색상) */}
                <div className="w-full sm:w-1/2">
                  <label className="block text-xs text-brand-on-surface font-sans mb-1.5 font-medium">
                    연간 물가상승률 (기본: 3.0%)
                  </label>
                  <div
                    className="relative cursor-pointer group"
                    onClick={() => setIsIndexModalOpen(true)}
                    title="클릭하여 호선별 연간 물가지수 팝업을 열 수 있습니다"
                  >
                    <input
                      type="number"
                      step="0.1"
                      value={draft.inflationRate}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          inflationRate: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-full bg-brand-surface-lowest px-3 py-2 rounded-lg border border-brand-outline-variant text-amber-400 font-mono font-bold text-sm focus:border-amber-400 outline-none group-hover:border-brand-outline transition-colors"
                    />
                    <span className="absolute right-8 top-2.5 text-xs text-brand-on-surface-variant font-mono">
                      %/년
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsIndexModalOpen(true);
                      }}
                      className="absolute right-2 top-2.5 p-0.5 text-brand-on-surface-variant hover:text-amber-400 rounded transition-colors"
                      title="호선별 연간 물가지수 팝업 열기"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <span className="text-[11px] text-brand-on-surface-variant mt-1.5 block font-sans">
                    * 위 입력창을 클릭하여 분야/호선별 연간 물가지수를 조회·적용할 수 있습니다.
                  </span>
                </div>

                {/* 누적 물가상승률 및 단가 보정 승수 안내 카드 */}
                <div className="w-full sm:w-1/2 bg-brand-surface-lowest p-3.5 rounded-lg border border-brand-outline-variant text-xs space-y-2">
                  <div className="flex justify-between items-center text-brand-on-surface-variant font-sans">
                    <span>연간 인플레이션율:</span>
                    <span className="font-mono font-semibold text-brand-on-surface">
                      +{draft.inflationRate}% / 년
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-brand-on-surface-variant font-sans">
                    <span className="flex items-center gap-1">
                      <span>{yearsDiff}개년 누적 물가상승률:</span>
                      <button
                        type="button"
                        onClick={() => setShowExplanation(!showExplanation)}
                        className="text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer"
                        title="물가보정 승수 계산식 보기"
                      >
                        <HelpCircle className="w-3 h-3" />
                      </button>
                    </span>
                    <strong className="text-amber-400 font-mono font-bold text-xs">
                      +{compoundInflationRate}%
                    </strong>
                  </div>
                  <div className="flex justify-between items-center text-brand-on-surface-variant text-[11px] pt-1.5 border-t border-brand-outline-variant/60 font-sans">
                    <span>단가 보정 승수(Escalation):</span>
                    <span className="text-brand-on-surface font-mono font-semibold">
                      ×{escalationFactor}배
                    </span>
                  </div>

                  {showExplanation && (
                    <div className="p-2.5 mt-1.5 rounded-lg bg-brand-surface border border-brand-outline-variant text-[11px] text-brand-on-surface-variant leading-relaxed animate-fade-slide-up font-sans">
                      <strong className="text-brand-on-surface">* 물가보정 승수(Escalation Factor)란?</strong>
                      <br />
                      과거 기준단가를 {yearsDiff}개년 후 미래 발주시점 단가로 인상 변환하는 복리 배수입니다.
                      <br />
                      <span className="font-mono">수식: (1 + {draft.inflationRate / 100})^{yearsDiff} = {escalationFactor}배 (원가 대비 +{compoundInflationRate}% 인상)</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* 3. 환율 정보 (CE 대시보드 '견적환율' 연동 - 연동 데이터 회색 폰트 스타일 적용) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-brand-on-surface-variant font-sans flex items-center gap-1.5">
                  <Coins className="w-3.5 h-3.5 text-emerald-400" />
                  견적환율 (CE대시보드 연동)
                </h3>
                <span className="text-[11px] px-2.5 py-0.5 rounded-md bg-brand-surface-high border border-brand-outline-variant text-brand-on-surface-variant font-medium font-sans flex items-center gap-1.5">
                  <Link2 className="w-3 h-3 text-emerald-400" />
                  CE대시보드 견적환율 실시간 동기화
                </span>
              </div>

              {/* 연동 환율 정보 그리드 */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-brand-surface-low p-3 rounded-xl border border-brand-outline-variant">
                  <span className="text-xs text-brand-on-surface font-sans block font-medium">
                    USD / KRW (₩)
                  </span>
                  <input
                    type="number"
                    value={draft.usdKrw}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        usdKrw: parseFloat(e.target.value) || 1340,
                      })
                    }
                    className="w-full bg-brand-surface-lowest px-2.5 py-1.5 mt-1.5 rounded-lg border border-brand-outline-variant text-brand-on-surface-variant font-mono text-xs font-semibold focus:border-brand-primary outline-none transition-all"
                  />
                  <span className="text-[11px] text-brand-on-surface-variant font-mono mt-1 block">
                    $1 = ₩{draft.usdKrw.toLocaleString()}
                  </span>
                </div>

                <div className="bg-brand-surface-low p-3 rounded-xl border border-brand-outline-variant">
                  <span className="text-xs text-brand-on-surface font-sans block font-medium">
                    USD / EUR (€)
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    value={draft.usdEur}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        usdEur: parseFloat(e.target.value) || 1.16,
                      })
                    }
                    className="w-full bg-brand-surface-lowest px-2.5 py-1.5 mt-1.5 rounded-lg border border-brand-outline-variant text-brand-on-surface-variant font-mono text-xs font-semibold focus:border-brand-primary outline-none transition-all"
                  />
                  <span className="text-[11px] text-brand-on-surface-variant font-mono mt-1 block">
                    1 EUR = ${draft.usdEur}
                  </span>
                </div>

                <div className="bg-brand-surface-low p-3 rounded-xl border border-brand-outline-variant">
                  <span className="text-xs text-brand-on-surface font-sans block font-medium">
                    USD / JPY (¥)
                  </span>
                  <input
                    type="number"
                    value={draft.usdJpy}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        usdJpy: parseFloat(e.target.value) || 159,
                      })
                    }
                    className="w-full bg-brand-surface-lowest px-2.5 py-1.5 mt-1.5 rounded-lg border border-brand-outline-variant text-brand-on-surface-variant font-mono text-xs font-semibold focus:border-brand-primary outline-none transition-all"
                  />
                  <span className="text-[11px] text-brand-on-surface-variant font-mono mt-1 block">
                    $1 = ¥{draft.usdJpy}
                  </span>
                </div>

                <div className="bg-brand-surface-low p-3 rounded-xl border border-brand-outline-variant">
                  <span className="text-xs text-brand-on-surface font-sans block font-medium">
                    USD / GBP (£)
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    value={draft.usdGbp}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        usdGbp: parseFloat(e.target.value) || 1.3,
                      })
                    }
                    className="w-full bg-brand-surface-lowest px-2.5 py-1.5 mt-1.5 rounded-lg border border-brand-outline-variant text-brand-on-surface-variant font-mono text-xs font-semibold focus:border-brand-primary outline-none transition-all"
                  />
                  <span className="text-[11px] text-brand-on-surface-variant font-mono mt-1 block">
                    1 GBP = ${draft.usdGbp}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="px-6 py-4 border-t border-brand-outline-variant bg-brand-surface-low flex items-center justify-between font-sans">
            <span className="text-xs text-brand-on-surface-variant">
              * 연동 데이터(회색)는 호선일정 및 CE대시보드와 유기적으로 동기화됩니다.
            </span>
            <div className="flex items-center gap-2.5">
              <button
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-brand-surface-high border border-brand-outline-variant text-xs font-medium text-brand-on-surface hover:bg-brand-surface-highest transition-all duration-200 active:scale-95 cursor-pointer font-sans"
              >
                취소
              </button>
              <button
                onClick={handleSave}
                className="px-4 py-2 rounded-lg bg-brand-primary hover:bg-brand-primary/90 text-xs font-semibold text-brand-on-primary flex items-center gap-1.5 transition-all duration-200 active:scale-95 shadow-xs cursor-pointer font-sans"
              >
                <Check className="w-3.5 h-3.5" />
                지표 저장 및 연동
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 호선별 연간 물가지수 서브 팝업 */}
      <ShipInflationIndexModal
        isOpen={isIndexModalOpen}
        onClose={() => setIsIndexModalOpen(false)}
        rates={draft.inflationRatesList || DEFAULT_SHIP_INFLATION_RATES}
        onSaveRates={(updatedRates: ShipInflationRateItem[]) => {
          setDraft((prev) => ({
            ...prev,
            inflationRatesList: updatedRates,
          }));
        }}
        onSelectRate={(selectedRate: number) => {
          setDraft((prev) => ({
            ...prev,
            inflationRate: selectedRate,
          }));
        }}
      />
    </>
  );

  return typeof document !== "undefined"
    ? createPortal(modalMarkup, document.body)
    : modalMarkup;
}
