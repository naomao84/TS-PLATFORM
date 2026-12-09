/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Link2,
  Unlink,
  Check,
  PieChart,
  Boxes,
  DollarSign,
  Plus,
  Trash2,
  Settings2,
} from "lucide-react";
import {
  ExternalLinkConfig,
  ShipPriceCostItem,
  ShipPriceProject,
} from "./shipPriceTypes";
import {
  getBulkAnalysisColumnSums,
  getCEDashboardColumnSums,
} from "./shipPriceData";

interface ExternalLinkModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetItem: ShipPriceCostItem | null;
  baseProject: ShipPriceProject;
  projects?: ShipPriceProject[];
  tabDataMap: Record<string, any>;
  quoteExchangeRates?: any;
  unitScale?: "USD" | "K_USD" | "M_USD";
  onSaveExternalLink: (
    itemId: string,
    linkConfig: ExternalLinkConfig,
    fallbackUsdValue?: number,
    targetProjectId?: string
  ) => void;
}

export default function ExternalLinkModal({
  isOpen,
  onClose,
  targetItem,
  baseProject,
  projects,
  tabDataMap,
  quoteExchangeRates,
  unitScale = "USD",
  onSaveExternalLink,
}: ExternalLinkModalProps) {
  const projectList = useMemo(
    () => (Array.isArray(projects) && projects.length > 0 ? projects : [baseProject]),
    [projects, baseProject]
  );

  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    baseProject?.id || projectList[0]?.id || "proj_base"
  );

  useEffect(() => {
    if (isOpen && baseProject?.id) {
      setSelectedProjectId(baseProject.id);
    }
  }, [isOpen, baseProject?.id]);

  const activeProject = useMemo(
    () =>
      projectList.find((p) => p.id === selectedProjectId) ||
      baseProject ||
      projectList[0],
    [projectList, selectedProjectId, baseProject]
  );

  const existingCell = targetItem
    ? activeProject?.cells?.[targetItem.id]
    : undefined;
  const existingLink = existingCell?.externalLink;

  const defaultSourceType: "ce_dashboard" | "bulk_analysis" =
    existingLink?.sourceType ||
    (targetItem?.allowExternalLink === "bulk_analysis"
      ? "bulk_analysis"
      : "ce_dashboard");

  const [sourceType, setSourceType] = useState<"ce_dashboard" | "bulk_analysis">(
    defaultSourceType
  );
  const isCETarget = sourceType === "ce_dashboard";

  const [enabled, setEnabled] = useState<boolean>(
    existingLink ? Boolean(existingLink.enabled && !existingCell?.isManualOverride) : true
  );
  const [onlyAppliedItems, setOnlyAppliedItems] = useState<boolean>(
    existingLink?.onlyAppliedItems ?? true
  );
  const [sourceCurrencyMode, setSourceCurrencyMode] = useState<"USD" | "KRW_TO_USD">(
    existingLink?.sourceCurrencyMode ?? (isCETarget ? "USD" : "KRW_TO_USD")
  );
  const [scaleDivisor, setScaleDivisor] = useState<number>(
    existingLink?.scaleDivisor ?? 1
  );
  const [selectedColId, setSelectedColId] = useState<string>(
    existingLink?.sourceColumnId || (isCETarget ? "amount_quote" : "amount_1")
  );

  const unitScaleDiv =
    unitScale === "M_USD" ? 1_000_000 : unitScale === "K_USD" ? 1_000 : 1;
  const unitScaleLabel =
    unitScale === "M_USD"
      ? "백만불(M$)"
      : unitScale === "K_USD"
      ? "천불(K$)"
      : "달러($)";

  const [manualInputMode, setManualInputMode] = useState<"TABLE_UNIT" | "USD" | "KRW">(
    "TABLE_UNIT"
  );
  const [manualAmountStr, setManualAmountStr] = useState<string>("0");

  // 모달이 열리거나 대상 항목(장비/벌크) 및 선택 프로젝트의 저장된 연동 설정이 변경될 때 상태 동기화
  useEffect(() => {
    if (!isOpen || !targetItem || !activeProject) return;
    const cellObj = activeProject.cells?.[targetItem.id];
    const savedLink = cellObj?.externalLink;
    const resolvedSourceType: "ce_dashboard" | "bulk_analysis" =
      savedLink?.sourceType ||
      (targetItem.allowExternalLink === "bulk_analysis"
        ? "bulk_analysis"
        : "ce_dashboard");
    const isCE = resolvedSourceType === "ce_dashboard";
    setSourceType(resolvedSourceType);

    const currentRawUsd = Number(cellObj?.rawValue) || 0;
    const scaledVal =
      unitScaleDiv > 1
        ? Number((currentRawUsd / unitScaleDiv).toFixed(4))
        : Math.round(currentRawUsd);
    setManualInputMode("TABLE_UNIT");
    setManualAmountStr(String(scaledVal));

    if (savedLink) {
      setEnabled(Boolean(savedLink.enabled && !cellObj?.isManualOverride));
      setOnlyAppliedItems(savedLink.onlyAppliedItems ?? true);
      setSourceCurrencyMode(
        savedLink.sourceCurrencyMode ?? (isCE ? "USD" : "KRW_TO_USD")
      );
      setScaleDivisor(savedLink.scaleDivisor ?? 1);
      setSelectedColId(
        savedLink.sourceColumnId || (isCE ? "amount_quote" : "amount_1")
      );
    } else {
      setEnabled(true);
      setOnlyAppliedItems(true);
      setSourceCurrencyMode(isCE ? "USD" : "KRW_TO_USD");
      setScaleDivisor(1);
      setSelectedColId(isCE ? "amount_quote" : "amount_1");
    }
  }, [isOpen, targetItem, activeProject, unitScaleDiv]);

  const ceColumns = useMemo(() => {
    if (!isOpen) return [];
    return getCEDashboardColumnSums(tabDataMap, quoteExchangeRates, onlyAppliedItems);
  }, [isOpen, tabDataMap, quoteExchangeRates, onlyAppliedItems]);

  const bulkColumns = useMemo(() => {
    if (!isOpen) return [];
    return getBulkAnalysisColumnSums(tabDataMap, quoteExchangeRates);
  }, [isOpen, tabDataMap, quoteExchangeRates]);

  // 저장된 sourceColumnLabel과 일치하는 열이 있으면 자동 매칭 보정
  useEffect(() => {
    if (!isOpen || !targetItem || !activeProject) return;
    const list = isCETarget ? ceColumns : bulkColumns;
    if (list.length === 0) return;
    const savedLink = activeProject.cells?.[targetItem.id]?.externalLink;
    const exactMatch = list.find((c: any) => c.colId === selectedColId);
    if (!exactMatch && savedLink?.sourceColumnLabel && savedLink?.sourceType === sourceType) {
      const labelMatch = list.find(
        (c: any) => c.label === savedLink.sourceColumnLabel
      );
      if (labelMatch) {
        setSelectedColId(labelMatch.colId);
        return;
      }
    }
    if (!exactMatch && list[0]) {
      setSelectedColId(list[0].colId);
    }
  }, [isOpen, targetItem, isCETarget, sourceType, ceColumns, bulkColumns, activeProject, selectedColId]);

  if (!isOpen || !targetItem || !activeProject) return null;

  const columnList = isCETarget ? ceColumns : bulkColumns;
  const activeCol =
    columnList.find((c) => c.colId === selectedColId) || columnList[0];
  const ceExchangeRate = Number(
    quoteExchangeRates?.USD_KRW ||
      quoteExchangeRates?.USD ||
      quoteExchangeRates?.KRW ||
      (tabDataMap?.bulk_analysis as any)?.metrics?.usdKrw ||
      (tabDataMap?.bulk_analysis as any)?.bulkStore?.metrics?.usdKrw ||
      0
  );
  const isCeFxSyncedProj = Boolean(
    activeProject.isBaseProject ||
      activeProject.syncCeExchangeRate ||
      activeProject.id === "proj_base" ||
      activeProject.name?.trim() === "본함"
  );
  const appliedFx =
    isCeFxSyncedProj && ceExchangeRate > 0
      ? ceExchangeRate
      : activeProject.exchangeRate > 0
      ? activeProject.exchangeRate
      : ceExchangeRate > 0
      ? ceExchangeRate
      : 1380;

  const computeConvertedUsd = (rawSum: number) => {
    let val = rawSum;
    if (sourceCurrencyMode === "KRW_TO_USD") {
      val = val / appliedFx;
    }
    if (scaleDivisor > 0) {
      val = val / scaleDivisor;
    }
    return val;
  };

  // 수기 입력값 파싱 및 USD 환산 계산
  const parsedManualNumeric = useMemo(() => {
    const cleaned = String(manualAmountStr || "")
      .replace(/,/g, "")
      .trim();
    if (!cleaned) return 0;
    const num = Number(cleaned);
    if (Number.isFinite(num)) return num;
    return 0;
  }, [manualAmountStr]);

  const computedManualUsd = useMemo(() => {
    if (manualInputMode === "KRW") {
      return appliedFx > 0 ? parsedManualNumeric / appliedFx : 0;
    }
    if (manualInputMode === "USD") {
      return parsedManualNumeric;
    }
    return parsedManualNumeric * unitScaleDiv;
  }, [parsedManualNumeric, manualInputMode, appliedFx, unitScaleDiv]);

  const handleConfirm = () => {
    const chosenCol =
      columnList.find((c) => c.colId === selectedColId) || activeCol;
    const newConfig: ExternalLinkConfig = {
      enabled,
      sourceType: isCETarget ? "ce_dashboard" : "bulk_analysis",
      sourceTabId: isCETarget ? "ce_dashboard_example" : "bulk_analysis",
      sourceColumnId: chosenCol?.colId || selectedColId,
      sourceColumnLabel: chosenCol?.label || selectedColId,
      onlyAppliedItems,
      sourceCurrencyMode,
      scaleDivisor: scaleDivisor > 0 ? scaleDivisor : 1,
    };

    // 수기 입력(!enabled) 선택 시 4번 CE 대시보드 열 합계가 아닌 수기 입력창의 금액을 적용
    const targetUsdValue = enabled
      ? chosenCol && chosenCol.sum > 0
        ? computeConvertedUsd(chosenCol.sum)
        : undefined
      : computedManualUsd;

    onSaveExternalLink(
      targetItem.id,
      newConfig,
      targetUsdValue,
      activeProject.id
    );
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 font-sans">
      <div className="bg-brand-surface border border-brand-outline rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden text-brand-on-surface flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-brand-surface-low border-b border-brand-outline">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/35 flex items-center justify-center text-sky-300">
              {isCETarget ? (
                <PieChart className="w-5 h-5" />
              ) : (
                <Boxes className="w-5 h-5" />
              )}
            </div>
            <div>
              <h2 className="text-lg font-bold text-brand-on-surface tracking-tight">
                [{activeProject.name}] {targetItem.label} ·{" "}
                {isCETarget ? "CE 대시보드 연동" : "벌크재 분석 연동"}
              </h2>
              <p className="text-sm text-brand-on-surface-variant mt-0.5">
                1번째 프로젝트뿐만 아니라 모든 비교 프로젝트에서 CE 대시보드 또는 벌크재 분석 열 데이터를 연동할 수 있습니다.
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

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-4 text-sm">
          {/* 연동 대상 프로젝트 선택 (모든 프로젝트 지원) */}
          <div className="p-3.5 rounded-xl bg-brand-surface-low border border-brand-outline space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-brand-on-surface">
                1. 연동할 대상 프로젝트 선택 (모든 프로젝트 CE/벌크 연동 지원)
              </span>
              <span className="text-xs text-brand-on-surface-variant">
                선택된 프로젝트: <strong className="text-sky-300">{activeProject.name}</strong> (적용환율 ₩{appliedFx.toLocaleString()}/$)
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {projectList.map((proj, idx) => {
                const isActiveProj = proj.id === activeProject.id;
                const projLink = proj.cells?.[targetItem.id]?.externalLink;
                const isProjLinked = Boolean(
                  projLink?.enabled && !proj.cells?.[targetItem.id]?.isManualOverride
                );
                return (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => setSelectedProjectId(proj.id)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                      isActiveProj
                        ? "bg-sky-500/20 border-sky-400 text-sky-200 shadow-xs"
                        : "bg-brand-surface hover:bg-brand-surface-high border-brand-outline text-brand-on-surface-variant hover:text-brand-on-surface"
                    }`}
                  >
                    <span>
                      {idx + 1}. {proj.name}
                    </span>
                    {isProjLinked && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px]">
                        {projLink?.sourceColumnLabel || "연동중"}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 데이터 원본 탭 선택 (CE 대시보드 vs 벌크재 분석) & 연동 방식 선택 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-brand-surface-high/60 border border-brand-outline flex flex-col justify-between gap-2">
              <div className="text-xs font-bold text-brand-on-surface">
                2. 가져올 원본 탭 선택
              </div>
              <div className="flex items-center gap-1.5 bg-brand-surface-low p-1 rounded-xl border border-brand-outline">
                <button
                  type="button"
                  onClick={() => {
                    setSourceType("ce_dashboard");
                    setSourceCurrencyMode("USD");
                    if (ceColumns[0]) setSelectedColId(ceColumns[0].colId);
                  }}
                  className={`flex-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    isCETarget
                      ? "bg-sky-600 text-white shadow-xs"
                      : "text-brand-on-surface-variant hover:text-brand-on-surface"
                  }`}
                >
                  <PieChart className="w-3.5 h-3.5" />
                  <span>CE 대시보드</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSourceType("bulk_analysis");
                    setSourceCurrencyMode("KRW_TO_USD");
                    if (bulkColumns[0]) setSelectedColId(bulkColumns[0].colId);
                  }}
                  className={`flex-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    !isCETarget
                      ? "bg-indigo-600 text-white shadow-xs"
                      : "text-brand-on-surface-variant hover:text-brand-on-surface"
                  }`}
                >
                  <Boxes className="w-3.5 h-3.5" />
                  <span>벌크재 분석</span>
                </button>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-brand-surface-high/60 border border-brand-outline flex flex-col justify-between gap-2">
              <div className="text-xs font-bold text-brand-on-surface">
                3. 연동 방식 선택
              </div>
              <div className="flex items-center gap-1.5 bg-brand-surface-low p-1 rounded-xl border border-brand-outline">
                <button
                  type="button"
                  onClick={() => setEnabled(true)}
                  className={`flex-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    enabled
                      ? "bg-brand-primary text-white shadow-xs"
                      : "text-brand-on-surface-variant hover:text-brand-on-surface"
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>실시간 연동</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEnabled(false)}
                  className={`flex-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    !enabled
                      ? "bg-amber-600 text-white shadow-xs"
                      : "text-brand-on-surface-variant hover:text-brand-on-surface"
                  }`}
                >
                  <Unlink className="w-3.5 h-3.5" />
                  <span>수기 입력</span>
                </button>
              </div>
            </div>
          </div>

          {enabled ? (
            <>
              {/* Filter & Currency Conversion Options */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {isCETarget && (
                  <div className="p-3.5 rounded-xl bg-brand-surface-low border border-brand-outline flex flex-col justify-between gap-2">
                    <span className="text-sm font-bold text-brand-on-surface">
                      합산 대상 기준
                    </span>
                    <label className="flex items-center gap-2 text-sm text-brand-on-surface-variant cursor-pointer">
                      <input
                        type="checkbox"
                        checked={onlyAppliedItems}
                        onChange={(e) => setOnlyAppliedItems(e.target.checked)}
                        className="w-4 h-4 rounded border-brand-outline text-brand-primary"
                      />
                      <span>'적용(✓)' 체크된 항목만 합산</span>
                    </label>
                  </div>
                )}

                <div className={`p-3.5 rounded-xl bg-brand-surface-low border border-brand-outline flex flex-col justify-between gap-2 ${!isCETarget ? "sm:col-span-2" : ""}`}>
                  <span className="text-sm font-bold text-brand-on-surface flex items-center gap-1.5">
                    <DollarSign className="w-4 h-4 text-sky-400" />
                    통화 및 환율 적용 ([{activeProject.name}] 적용환율: 1$ = ₩{appliedFx.toLocaleString()})
                  </span>
                  <select
                    value={sourceCurrencyMode}
                    onChange={(e) =>
                      setSourceCurrencyMode(e.target.value as "USD" | "KRW_TO_USD")
                    }
                    className="w-full bg-brand-surface border border-brand-outline rounded-lg px-3 py-2 text-sm font-medium text-brand-on-surface outline-none"
                  >
                    <option value="USD">달러(USD) 열 — 환율 변환 없이 그대로 반영</option>
                    <option value="KRW_TO_USD">
                      원화(KRW) 열 — [{activeProject.name}] 적용 환율(₩{appliedFx.toLocaleString()})로 나누어 달러($) 환산
                    </option>
                  </select>
                </div>
              </div>

              {/* Column Selection List */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-sm font-bold text-brand-on-surface">
                    4. 연동할 {isCETarget ? "CE 대시보드" : "벌크재 분석"} 금액 열 선택
                  </span>
                  <span className="text-xs font-medium text-brand-on-surface-variant">
                    총 {columnList.length}개 열
                  </span>
                </div>

                <div className="border border-brand-outline rounded-xl overflow-hidden max-h-60 overflow-y-auto divide-y divide-brand-outline">
                  {columnList.map((col: any) => {
                    const isSelected = selectedColId === col.colId;
                    const isSavedCol =
                      existingLink?.enabled &&
                      existingLink?.sourceType === sourceType &&
                      (existingLink?.sourceColumnId === col.colId ||
                        existingLink?.sourceColumnLabel === col.label);
                    const convertedUsd = computeConvertedUsd(col.sum);
                    return (
                      <div
                        key={col.colId}
                        onClick={() => {
                          setSelectedColId(col.colId);
                          if ((col as any).currencyUnit === "KRW") {
                            setSourceCurrencyMode("KRW_TO_USD");
                          } else if ((col as any).currencyUnit === "USD") {
                            setSourceCurrencyMode("USD");
                          }
                        }}
                        className={`flex items-center justify-between px-4 py-3 cursor-pointer transition-colors ${
                          isSelected
                            ? "bg-sky-500/15 text-brand-on-surface"
                            : "hover:bg-brand-surface-high/60 text-brand-on-surface-variant"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                              isSelected
                                ? "border-sky-400 bg-sky-500 text-white"
                                : "border-brand-outline"
                            }`}
                          >
                            {isSelected && <Check className="w-3.5 h-3.5" />}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-brand-on-surface truncate">
                                {col.label}
                              </span>
                              {isSavedCol && (
                                <span className="px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-300 border border-sky-500/40 text-xs font-semibold shrink-0">
                                  현재 연동됨
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-brand-on-surface-variant mt-0.5 tabular-nums">
                              집계 행: {col.rowCount}건
                              {sourceCurrencyMode === "KRW_TO_USD"
                                ? ` · 환율 1$ = ₩${appliedFx.toLocaleString()} 적용`
                                : " · USD 직접 반영"}
                            </div>
                          </div>
                        </div>

                        <div className="text-right tabular-nums shrink-0 ml-3">
                          <div className="text-sm font-bold text-sky-300">
                            {col.sum > 0
                              ? `$${Math.round(convertedUsd).toLocaleString()}`
                              : "데이터 0"}
                          </div>
                          {col.sum > 0 && sourceCurrencyMode === "KRW_TO_USD" && (
                            <div className="text-xs text-brand-on-surface-variant mt-0.5">
                              원본: ₩{Math.round(col.sum).toLocaleString()}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            /* 수기 입력 선택 시: 4. 연동할 CE 대시보드 금액 열 선택 대신 수기 입력창 표시 */
            <div className="p-4 rounded-xl bg-brand-surface-low border border-amber-500/40 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-brand-on-surface flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs">
                    수기 모드
                  </span>
                  <span>
                    4. [{activeProject.name}] {targetItem.label} 수기 금액 입력
                  </span>
                </span>
                <span className="text-xs text-brand-on-surface-variant">
                  외부 탭(CE 대시보드 / 벌크재 분석) 연동을 해제하고 직접 금액을 입력합니다.
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-xs font-semibold text-brand-on-surface-variant mb-1.5">
                    입력 단위 선택
                  </label>
                  <select
                    value={manualInputMode}
                    onChange={(e) => {
                      const nextMode = e.target.value as "TABLE_UNIT" | "USD" | "KRW";
                      const curUsd = computedManualUsd;
                      setManualInputMode(nextMode);
                      if (nextMode === "KRW") {
                        setManualAmountStr(String(Math.round(curUsd * appliedFx)));
                      } else if (nextMode === "USD") {
                        setManualAmountStr(String(Math.round(curUsd)));
                      } else {
                        const scaled =
                          unitScaleDiv > 1
                            ? Number((curUsd / unitScaleDiv).toFixed(4))
                            : Math.round(curUsd);
                        setManualAmountStr(String(scaled));
                      }
                    }}
                    className="w-full bg-brand-surface border border-brand-outline rounded-lg px-3 py-2 text-sm font-medium text-brand-on-surface outline-none"
                  >
                    <option value="TABLE_UNIT">
                      현재 표 단위 ({unitScaleLabel})
                    </option>
                    <option value="USD">달러 ($ USD 원단위)</option>
                    <option value="KRW">
                      원화 (₩ KRW · 환율 ₩{appliedFx.toLocaleString()}/$ 적용)
                    </option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-brand-on-surface-variant mb-1.5">
                    수기 입력 금액 (직접 숫자 입력)
                  </label>
                  <div className="relative flex items-center">
                    <input
                      type="text"
                      autoFocus
                      value={manualAmountStr}
                      onChange={(e) => setManualAmountStr(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleConfirm();
                        }
                      }}
                      placeholder="수기 금액을 입력하세요"
                      className="w-full bg-brand-surface border-2 border-amber-500/60 focus:border-amber-400 rounded-lg px-3.5 py-2 text-base font-bold font-mono tabular-nums text-brand-on-surface outline-none text-right pr-20"
                    />
                    <span className="absolute right-3 text-xs font-semibold text-amber-300 pointer-events-none">
                      {manualInputMode === "KRW"
                        ? "원 (KRW)"
                        : manualInputMode === "USD"
                        ? "USD ($)"
                        : unitScaleLabel}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-brand-outline text-xs">
                <span className="text-brand-on-surface-variant">
                  ※ 수기 입력 저장 시 CE 대시보드 열의 금액을 가져오지 않고 위 입력값이 그대로 반영됩니다.
                </span>
                <div className="font-mono tabular-nums font-bold text-amber-300">
                  반영 금액: ${Math.round(computedManualUsd).toLocaleString()} USD
                  {unitScaleDiv > 1 && (
                    <span className="text-brand-on-surface-variant font-normal ml-1.5">
                      ({(computedManualUsd / unitScaleDiv).toLocaleString(undefined, { maximumFractionDigits: 2 })} {unitScaleLabel})
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-brand-surface-low border-t border-brand-outline flex items-center justify-between gap-3">
          <div className="text-xs text-brand-on-surface-variant truncate">
            {enabled ? (
              activeCol ? (
                <span>
                  대상: <strong className="text-sky-300">[{activeProject.name}]</strong> · 열:{" "}
                  <strong className="text-brand-on-surface">[{activeCol.label}]</strong>
                  {sourceCurrencyMode === "KRW_TO_USD"
                    ? ` (환율 ₩${appliedFx.toLocaleString()}/$ 적용)`
                    : " (USD 직접 연동)"}
                </span>
              ) : null
            ) : (
              <span>
                대상: <strong className="text-amber-300">[{activeProject.name}]</strong> ·{" "}
                <strong className="text-brand-on-surface">수기 입력 모드</strong> ($
                {Math.round(computedManualUsd).toLocaleString()} USD)
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-brand-outline text-sm font-semibold text-brand-on-surface-variant hover:text-brand-on-surface transition-colors cursor-pointer"
            >
              취소
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className={`px-5 py-2 rounded-lg text-white text-sm font-semibold transition-colors cursor-pointer ${
                enabled
                  ? "bg-brand-primary hover:bg-brand-primary-container"
                  : "bg-amber-600 hover:bg-amber-500"
              }`}
            >
              {enabled
                ? `[${activeProject.name}] 연동 저장`
                : `[${activeProject.name}] 수기 입력 저장`}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

/**
 * 원가 비교 항목 및 그룹 합산 산출식 편집 모달
 */
interface CostFormulaEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  costItems: ShipPriceCostItem[];
  onUpdateCostItems: (newItems: ShipPriceCostItem[]) => void;
  onResetDefaultItems: () => void;
}

export function CostFormulaEditorModal({
  isOpen,
  onClose,
  costItems,
  onUpdateCostItems,
  onResetDefaultItems,
}: CostFormulaEditorModalProps) {
  const [newItemLabel, setNewItemLabel] = useState("");
  const [newItemParentGroup, setNewItemParentGroup] = useState<
    "mat_group" | "exp_group"
  >("mat_group");
  const [newItemKrwShare, setNewItemKrwShare] = useState<number>(50);

  if (!isOpen) return null;

  const handleLabelChange = (id: string, newLabel: string) => {
    onUpdateCostItems(
      costItems.map((item) => (item.id === id ? { ...item, label: newLabel } : item))
    );
  };

  const handleKrwShareChange = (id: string, krwShare: number) => {
    const clamped = Math.max(0, Math.min(100, krwShare));
    onUpdateCostItems(
      costItems.map((item) =>
        item.id === id ? { ...item, defaultKrwSharePercent: clamped } : item
      )
    );
  };

  const handleDefaultContractRatioChange = (id: string, ratio: number) => {
    const clamped = Math.max(0, Math.min(100, ratio));
    onUpdateCostItems(
      costItems.map((item) =>
        item.id === id
          ? {
              ...item,
              defaultContractRatioPercent: clamped,
              description: `계약금액(추정) × ${clamped}% 자동 산출 (비율/수식 편집 가능)`,
            }
          : item
      )
    );
  };

  const handleAddCustomSubItem = () => {
    const trimmed = newItemLabel.trim();
    if (!trimmed) return;
    const newId = `custom_${Date.now().toString(36)}`;
    const parentGroup = costItems.find((i) => i.id === newItemParentGroup);
    const siblings = costItems.filter((i) => i.parentId === newItemParentGroup);
    const nextCode =
      newItemParentGroup === "mat_group"
        ? `1.${siblings.length + 1}`
        : `3.${siblings.length + 1}`;

    const newItem: ShipPriceCostItem = {
      id: newId,
      code: nextCode,
      label: trimmed,
      category: newItemParentGroup === "mat_group" ? "material" : "expense",
      parentId: newItemParentGroup,
      depth: 1,
      kind: "amount_input",
      unit: "USD",
      defaultKrwSharePercent: newItemKrwShare,
      description: "사용자 추가 원가 비교 항목",
      isCustom: true,
    };

    const updated: ShipPriceCostItem[] = [];
    let inserted = false;

    for (let i = 0; i < costItems.length; i++) {
      const cur = costItems[i];
      if (cur.id === newItemParentGroup) {
        updated.push({
          ...cur,
          formulaChildrenIds: [
            ...(cur.formulaChildrenIds || []),
            newId,
          ],
        });
      } else {
        updated.push(cur);
      }

      const next = costItems[i + 1];
      if (
        !inserted &&
        (cur.parentId === newItemParentGroup ||
          cur.id === newItemParentGroup ||
          (parentGroup && cur.parentId === "exp_design_group")) &&
        (!next ||
          (next.parentId !== newItemParentGroup &&
            next.parentId !== "exp_design_group"))
      ) {
        updated.push(newItem);
        inserted = true;
      }
    }

    if (!inserted) updated.push(newItem);
    onUpdateCostItems(updated);
    setNewItemLabel("");
  };

  const handleDeleteCustomItem = (id: string) => {
    const filtered = costItems
      .filter((i) => i.id !== id)
      .map((i) =>
        i.formulaChildrenIds
          ? {
              ...i,
              formulaChildrenIds: i.formulaChildrenIds.filter((cid) => cid !== id),
            }
          : i
      );
    onUpdateCostItems(filtered);
  };

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 font-sans">
      <div className="bg-brand-surface border border-brand-outline rounded-xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden text-brand-on-surface">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-brand-surface-low border-b border-brand-outline">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-brand-primary/15 border border-brand-primary/30 flex items-center justify-center text-brand-primary">
              <Settings2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-brand-on-surface">
                원가 비교 항목 및 그룹 합산 산출식 편집
              </h2>
              <p className="text-sm text-brand-on-surface-variant">
                항목명, 그룹 자동 합산 규칙, 계약금액 대비 비율(중개수수료·보증수리비), 그리고 환율 시뮬레이션용 내자/외자 비율(합계 100%)을 설정합니다.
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

        {/* Easy-to-Understand Explanation Banner for '내자/외자 비율(%)' */}
        <div className="px-6 py-4 bg-sky-950/35 border-b border-sky-500/30 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-bold text-sky-300 flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-xs">
                핵심 안내
              </span>
              <span>'내자/외자 비율 (합계 100%)'과 환율 변동 연동 원리</span>
            </div>
            <span className="text-xs text-sky-200/90 font-medium">
              ※ 환율 변동 시뮬레이션 실행 시, 설정된 [외자 비율(%)]만큼만 환율 변동 영향이 연동됩니다.
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs leading-relaxed">
            <div className="p-3 rounded-lg bg-brand-surface/80 border border-brand-outline">
              <div className="font-bold text-brand-on-surface mb-1">
                1. 내자 vs 외자 구성 구조
              </div>
              <p className="text-brand-on-surface-variant">
                장비·자재 비용은 국산 조달분인 <strong className="text-emerald-300">내자(%)</strong>와 해외 수입분인 <strong className="text-sky-300">외자(%)</strong>로 구성되며 두 비율의 합은 항상 <strong className="text-brand-on-surface">100%</strong>입니다.
              </p>
            </div>
            <div className="p-3 rounded-lg bg-brand-surface/80 border border-brand-outline">
              <div className="font-bold text-brand-on-surface mb-1">
                2. 외자 비율만큼만 환율 연동
              </div>
              <p className="text-brand-on-surface-variant">
                환율이 변동될 때 내자 비중은 환율 영향을 받지 않고 고정되며, <strong className="text-sky-300">외자(외화) 비율(%)에 해당하는 금액만 환율 변동폭에 비례하여 연동</strong>됩니다.
              </p>
            </div>
            <div className="p-3 rounded-lg bg-brand-surface/80 border border-brand-outline">
              <div className="font-bold text-brand-on-surface mb-1">
                3. 실무 설정 예시
              </div>
              <ul className="text-brand-on-surface-variant space-y-0.5">
                <li>• <strong className="text-sky-300">장비비 (예: 내자 25% / 외자 75%)</strong>: 외자 75% 물량만 환율 변동 영향 반영</li>
                <li>• <strong className="text-amber-300">강재·벌크 (예: 내자 60~70% / 외자 30~40%)</strong>: 외자 30~40%만 환율 연동</li>
                <li>• <strong className="text-emerald-300">내자 100% / 외자 0%</strong>: 순수 국내 조달 항목 (환율 변동 영향 없음)</li>
              </ul>
            </div>
          </div>
        </div>

        {/* Add Custom Item Bar */}
        <div className="px-6 py-3.5 bg-brand-surface-high/50 border-b border-brand-outline flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-brand-on-surface">
              신규 세부 비교항목 추가:
            </span>
            <select
              value={newItemParentGroup}
              onChange={(e) =>
                setNewItemParentGroup(e.target.value as "mat_group" | "exp_group")
              }
              className="bg-brand-surface border border-brand-outline rounded-lg px-3 py-1.5 text-sm text-brand-on-surface outline-none"
            >
              <option value="mat_group">재료비 그룹 하위 항목으로 추가</option>
              <option value="exp_group">경비 그룹 하위 항목으로 추가</option>
            </select>
            <input
              type="text"
              placeholder="예: 특수 의장품, 시운전 유류비 등"
              value={newItemLabel}
              onChange={(e) => setNewItemLabel(e.target.value)}
              className="bg-brand-surface border border-brand-outline rounded-lg px-3 py-1.5 text-sm text-brand-on-surface outline-none w-56"
            />
            <div className="flex items-center gap-1.5 bg-brand-surface border border-brand-outline rounded-lg px-2.5 py-1.5">
              <span className="text-xs text-emerald-300 font-medium">
                내자 {newItemKrwShare}%
              </span>
              <span className="text-xs text-brand-on-surface-variant">/</span>
              <span className="text-xs text-sky-300 font-medium">
                외자 {Math.max(0, 100 - newItemKrwShare)}%
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.max(0, 100 - newItemKrwShare)}
                onChange={(e) =>
                  setNewItemKrwShare(100 - (Number(e.target.value) || 0))
                }
                className="w-20 accent-sky-400 cursor-pointer"
                title="외자 비율(%) 조절 슬라이더"
              />
            </div>
            <button
              type="button"
              onClick={handleAddCustomSubItem}
              className="px-3.5 py-1.5 bg-brand-primary text-white rounded-lg text-sm font-semibold hover:bg-brand-primary-container transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>항목 추가 (그룹 자동 합산)</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onResetDefaultItems}
            className="px-3 py-1.5 rounded-lg border border-brand-outline text-sm text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high transition-colors cursor-pointer"
          >
            기본 항목 구조로 초기화
          </button>
        </div>

        {/* Item List */}
        <div className="flex-1 overflow-y-auto p-6">
          <div className="border border-brand-outline rounded-lg overflow-hidden">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-brand-surface-low border-b border-brand-outline text-brand-on-surface-variant">
                  <th className="py-2.5 px-3 font-semibold w-20">코드</th>
                  <th className="py-2.5 px-3 font-semibold">비교 항목명 (수정 가능)</th>
                  <th className="py-2.5 px-3 font-semibold w-28">단위</th>
                  <th className="py-2.5 px-3 font-semibold">산출 방식 / 그룹 합산 및 계약금액 비율 규칙</th>
                  <th className="py-2.5 px-3 font-semibold text-right w-64">
                    <div>내자 / 외자 비율 (합계 100%)</div>
                    <div className="text-[11px] font-normal text-sky-300">외자 비율만큼 환율 변동 연동</div>
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-center w-16">관리</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-outline">
                {costItems.map((item) => {
                  const isGroupHeader = item.depth === 0;
                  const hasContractRatio =
                    item.id === "exp_warranty" ||
                    item.id === "exp_brokerage" ||
                    typeof item.defaultContractRatioPercent === "number";
                  const domesticPct = Math.max(
                    0,
                    Math.min(100, Math.round(item.defaultKrwSharePercent ?? 30))
                  );
                  const foreignPct = 100 - domesticPct;

                  return (
                    <tr
                      key={item.id}
                      className={
                        isGroupHeader
                          ? "bg-brand-surface-high/60 font-semibold"
                          : "hover:bg-brand-surface-high/30"
                      }
                    >
                      <td className="py-2.5 px-3 font-mono tabular-nums text-brand-on-surface-variant">
                        {item.code}
                      </td>
                      <td className="py-2.5 px-3">
                        <div
                          className="flex items-center gap-1.5"
                          style={{ paddingLeft: `${item.depth * 16}px` }}
                        >
                          <input
                            type="text"
                            value={item.label}
                            onChange={(e) => handleLabelChange(item.id, e.target.value)}
                            className="bg-brand-surface-low border border-brand-outline rounded px-2.5 py-1 text-sm text-brand-on-surface w-48"
                          />
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs text-brand-on-surface-variant">
                        {item.unit === "USD"
                          ? "금액 (USD)"
                          : item.unit === "MH"
                          ? "공수 (M/H)"
                          : "단가 (USD/MH)"}
                      </td>
                      <td className="py-2.5 px-3 text-brand-on-surface-variant">
                        <div className="flex flex-wrap items-center gap-2">
                          <span>{item.description}</span>
                          {hasContractRatio && (
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-500/35 text-amber-200 text-xs">
                              <span className="font-semibold">계약금액(추정) 대비 기본 비율:</span>
                              <input
                                type="number"
                                step={0.01}
                                min={0}
                                max={100}
                                value={
                                  item.defaultContractRatioPercent ??
                                  (item.id === "exp_warranty" ? 0.4805 : 2.0)
                                }
                                onChange={(e) =>
                                  handleDefaultContractRatioChange(
                                    item.id,
                                    parseFloat(e.target.value) || 0
                                  )
                                }
                                className="w-16 text-right font-mono tabular-nums font-bold bg-brand-surface border border-amber-400/50 rounded px-1.5 py-0.5 text-amber-100 outline-none"
                              />
                              <span>%</span>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {item.unit !== "MH" ? (
                          <div className="flex flex-col gap-1 items-end">
                            <div className="flex items-center justify-between w-full text-xs tabular-nums">
                              <span className="text-emerald-300 font-semibold">
                                내자 {domesticPct}%
                              </span>
                              <span className="text-sky-300 font-bold">
                                외자 {foreignPct}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={5}
                              value={foreignPct}
                              onChange={(e) => {
                                const nextForeign = Math.max(
                                  0,
                                  Math.min(100, Number(e.target.value) || 0)
                                );
                                handleKrwShareChange(item.id, 100 - nextForeign);
                              }}
                              className="w-full accent-sky-400 cursor-pointer h-1.5"
                              title={`내자 ${domesticPct}% / 외자 ${foreignPct}% (외자 ${foreignPct}%만큼 환율 변동 연동)`}
                            />
                          </div>
                        ) : (
                          <span className="text-brand-on-surface-variant">-</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {item.isCustom && (
                          <button
                            type="button"
                            onClick={() => handleDeleteCustomItem(item.id)}
                            className="p-1.5 text-brand-on-surface-variant hover:text-brand-error rounded transition-colors cursor-pointer"
                            title="커스텀 항목 삭제"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-brand-surface-low border-t border-brand-outline flex items-center justify-between gap-3">
          <div className="text-xs text-brand-on-surface-variant">
            💡 각 금액 셀에서는 <code className="text-sky-300 font-mono">=1200+350</code>, <code className="text-sky-300 font-mono">=[계약금액]*2%</code>, <code className="text-sky-300 font-mono">=[재료비]*1.05</code> 같은 간단한 수식도 직접 입력할 수 있습니다.
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-lg bg-brand-primary text-white text-sm font-semibold hover:bg-brand-primary-container transition-colors cursor-pointer"
          >
            완료 및 닫기
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
