/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from "react";
import {
  X,
  Percent,
  Check,
  Ship,
  Layers,
  Sparkles,
  ArrowRight,
  Filter,
  SlidersHorizontal,
  RotateCcw,
  CheckCircle2,
  Star,
  Search,
} from "lucide-react";
import { Requirement, Column } from "../../types";
import {
  getShipInfoProjects,
  getShipInfoSpecs,
  computeShipSpecRatio,
  computeShipSpecValue,
} from "./bulkRatioHelper";

interface BulkSpecRatioModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetRows: Requirement[];
  allSelectedIds?: string[];
  tabDataMap: Record<string, any>;
  onApplyRatio: (
    result: {
      specRatioName: string;
      specRatioVal: number;
      projId?: string;
      projName?: string;
      specId?: string;
      specLabel?: string;
    },
    targetRowIds: string[]
  ) => void;
}

export default function BulkSpecRatioModal({
  isOpen,
  onClose,
  targetRows,
  allSelectedIds = [],
  tabDataMap,
  onApplyRatio,
}: BulkSpecRatioModalProps) {
  if (!isOpen) return null;

  const shipProjects = useMemo(() => getShipInfoProjects(tabDataMap), [tabDataMap]);
  const shipSpecs = useMemo(() => getShipInfoSpecs(tabDataMap), [tabDataMap]);

  // Initial values from the primary target row
  const primaryRow = targetRows[0];
  const initialRatioName = primaryRow?.customColumns?.spec_ratio_name || "";
  const initialRatioVal = Number(primaryRow?.customColumns?.spec_ratio_val) || 1.0;
  const initialProjId = primaryRow?.customColumns?.spec_ratio_proj_id || shipProjects[0]?.id || "";
  const initialSpecId = primaryRow?.customColumns?.spec_ratio_col_id || "";

  // Active Mode: 'ship_info' | 'custom'
  const [activeMode, setActiveMode] = useState<"ship_info" | "custom">("ship_info");

  // Custom base project for comparison (비교 기준 프로젝트)
  const defaultBaseProjId = useMemo(() => {
    const configBase = tabDataMap?.["ship_info"]?.shipInfoConfig?.baselineProjectId || tabDataMap?.["ship_info"]?.baselineProjectId;
    if (configBase && shipProjects.some(p => p.id === configBase)) return configBase;
    return shipProjects[1]?.id || shipProjects[0]?.id || "";
  }, [tabDataMap, shipProjects]);

  // Selected project for spec ratio (평가 대상 프로젝트 - 기준 프로젝트와 비교할 프로젝트)
  const defaultSelectedProjId = useMemo(() => {
    if (initialProjId && shipProjects.some(p => p.id === initialProjId)) return initialProjId;
    // 기준 프로젝트가 아닌 첫 번째 프로젝트 선택 (예: 2번 프로젝트가 기준이면 1번 프로젝트)
    const target = shipProjects.find(p => p.id !== defaultBaseProjId);
    return target?.id || shipProjects[0]?.id || "";
  }, [initialProjId, shipProjects, defaultBaseProjId]);

  const [selectedProjId, setSelectedProjId] = useState<string>(defaultSelectedProjId);
  const [customBaseProjId, setCustomBaseProjId] = useState<string>(defaultBaseProjId);
  const [selectedSpecId, setSelectedSpecId] = useState<string>(initialSpecId);

  // Filter mode for specs: 'all' | 'ratio_only' (기본: 제원비 적용 항목만 표시)
  const [specFilterMode, setSpecFilterMode] = useState<"all" | "ratio_only">("ratio_only");

  // Custom manual input values
  const [customRatioInput, setCustomRatioInput] = useState<string>(String(initialRatioVal || 1.0));
  const [customLabelInput, setCustomLabelInput] = useState<string>(initialRatioName || "직접 입력");

  // Search filter for specs
  const [specSearchTerm, setSpecSearchTerm] = useState<string>("");

  // Determine effective target row IDs (if selection mode is active or targetRows > 1 or allSelectedIds has items)
  const isBatchMode = targetRows.length > 1 || allSelectedIds.length > 0;
  const [applyToAllSelected, setApplyToAllSelected] = useState<boolean>(true);

  const effectiveRowIds = useMemo(() => {
    if (allSelectedIds.length > 0 && applyToAllSelected) {
      return Array.from(new Set([...targetRows.map((r) => r.id), ...allSelectedIds]));
    }
    if (targetRows.length > 0) {
      return targetRows.map((r) => r.id);
    }
    return allSelectedIds;
  }, [applyToAllSelected, allSelectedIds, targetRows]);

  const selectedProj = useMemo(() => {
    return shipProjects.find((p) => p.id === selectedProjId) || shipProjects[0];
  }, [shipProjects, selectedProjId]);

  const baseProj = useMemo(() => {
    return shipProjects.find((p) => p.id === customBaseProjId) || shipProjects[0];
  }, [shipProjects, customBaseProjId]);

  // Filtered spec list with computed ratio
  const specListWithRatios = useMemo(() => {
    if (!selectedProj || shipSpecs.length === 0) return [];

    return shipSpecs.map((spec) => {
      const calc = computeShipSpecRatio(selectedProj, spec, shipProjects, customBaseProjId);
      const isRatioConfigured = !!spec.isRatioMode;
      return {
        spec,
        ratio: calc.ratio,
        ratioStr: calc.ratioStr,
        baseProjTitle: calc.baseProj?.title || baseProj?.title || "기준선",
        currVal: calc.currVal,
        baseVal: calc.baseVal,
        isRatioConfigured,
      };
    });
  }, [selectedProj, shipSpecs, shipProjects, customBaseProjId, baseProj]);

  const filteredSpecs = useMemo(() => {
    let list = specListWithRatios;
    if (specFilterMode === "ratio_only") {
      list = list.filter((item) => item.isRatioConfigured);
    }
    if (!specSearchTerm.trim()) return list;
    const term = specSearchTerm.toLowerCase();
    return list.filter(
      (item) =>
        item.spec.label.toLowerCase().includes(term) ||
        item.spec.id.toLowerCase().includes(term) ||
        (item.spec.description && item.spec.description.toLowerCase().includes(term))
    );
  }, [specListWithRatios, specFilterMode, specSearchTerm]);

  // Handle Quick None / Reset to 1.0
  const handleSelectNone = () => {
    onApplyRatio(
      {
        specRatioName: "미적용",
        specRatioVal: 1.0,
      },
      effectiveRowIds
    );
    onClose();
  };

  // Handle Apply
  const handleApply = () => {
    if (activeMode === "custom") {
      const parsed = parseFloat(customRatioInput.replace(/,/g, "").trim());
      const safeRatio = isNaN(parsed) || parsed <= 0 ? 1.0 : parsed;
      onApplyRatio(
        {
          specRatioName: customLabelInput.trim() || `사용자 지정(×${safeRatio})`,
          specRatioVal: safeRatio,
        },
        effectiveRowIds
      );
      onClose();
      return;
    }

    // ship_info mode
    if (!selectedSpecId) {
      handleSelectNone();
      return;
    }

    const matched = specListWithRatios.find((item) => item.spec.id === selectedSpecId);
    if (!matched) {
      handleSelectNone();
      return;
    }

    const baseTitle = (baseProj?.title || "기준 프로젝트").replace(/\r?\n+/g, " ").trim();
    const sLabel = (matched.spec.label || "").replace(/\r?\n+/g, " ").trim();
    // 첫번째 줄: 프로젝트 정보, 두번째 줄: 제목열 형상의 텍스트 (형상 텍스트가 분리되어 있더라도 1줄로 표현)
    const displayName = `${baseTitle}\n${sLabel}`;

    onApplyRatio(
      {
        specRatioName: displayName,
        specRatioVal: Number(matched.ratio.toFixed(2)),
        projId: selectedProj?.id,
        projName: selectedProj?.title,
        specId: matched.spec.id,
        specLabel: sLabel,
      },
      effectiveRowIds
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs animate-fade-in">
      <div
        className="bg-brand-surface border border-brand-outline-variant rounded-2xl shadow-2xl w-full max-w-3xl flex flex-col max-h-[92vh] overflow-hidden animate-scale-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-brand-outline-variant/60 bg-brand-surface-high/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shrink-0">
              <Percent className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-brand-on-surface">적용 제원비 설정</h3>
                {isBatchMode && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    {effectiveRowIds.length}개 행 일괄 적용
                  </span>
                )}
              </div>
              <p className="text-xs text-brand-on-surface-variant truncate max-w-lg">
                {isBatchMode
                  ? `선택된 ${effectiveRowIds.length}개 행의 제원비(구분)와 제원비율을 일괄 설정합니다.`
                  : `대상 행: [${primaryRow?.id || ""}] ${primaryRow?.title || primaryRow?.customColumns?.quantity_sub_type || "선택 항목"}`}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Selection */}
        <div className="flex border-b border-brand-outline-variant px-6 pt-3 gap-4 bg-brand-surface-low/40 shrink-0">
          <button
            onClick={() => setActiveMode("ship_info")}
            className={`pb-2.5 text-xs font-bold transition-all relative flex items-center gap-1.5 cursor-pointer ${
              activeMode === "ship_info"
                ? "text-indigo-400 border-b-2 border-indigo-500 font-extrabold"
                : "text-brand-on-surface-variant hover:text-brand-on-surface"
            }`}
          >
            <Ship className="w-3.5 h-3.5" />
            호선기본정보 제원비 연동
          </button>
          <button
            onClick={() => setActiveMode("custom")}
            className={`pb-2.5 text-xs font-bold transition-all relative flex items-center gap-1.5 cursor-pointer ${
              activeMode === "custom"
                ? "text-indigo-400 border-b-2 border-indigo-500 font-extrabold"
                : "text-brand-on-surface-variant hover:text-brand-on-surface"
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            직접 수치 입력
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4 custom-scrollbar min-h-[340px]">
          {activeMode === "ship_info" ? (
            <>
              {shipProjects.length === 0 ? (
                <div className="p-8 text-center bg-brand-surface-high/30 rounded-xl border border-brand-outline-variant/60">
                  <Ship className="w-10 h-10 text-brand-on-surface-variant mx-auto mb-2 opacity-50" />
                  <p className="text-sm font-semibold text-brand-on-surface">호선기본정보에 등록된 프로젝트가 없습니다.</p>
                  <p className="text-xs text-brand-on-surface-variant mt-1">
                    '호선기본정보' 탭에서 프로젝트와 제원 항목을 먼저 등록하시거나, 상단의 '직접 수치 입력' 탭을 이용해 주세요.
                  </p>
                </div>
              ) : (
                <>
                  {/* Step 1: Project Selector */}
                  <div className="space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                      <label className="text-xs font-bold text-brand-on-surface flex items-center gap-1.5">
                        <span className="w-4 h-4 rounded-full bg-indigo-500/20 text-indigo-400 text-[10px] flex items-center justify-center font-bold">1</span>
                        호선기본정보 대상 프로젝트 선택:
                      </label>
                      <div className="flex items-center gap-1.5 text-[11px] text-brand-on-surface-variant">
                        <span>비교 기준 호선:</span>
                        <select
                          value={customBaseProjId}
                          onChange={(e) => setCustomBaseProjId(e.target.value)}
                          className="px-2 py-0.5 text-[11px] bg-brand-surface-high border border-brand-outline-variant rounded-md text-brand-on-surface focus:outline-none focus:border-indigo-500"
                        >
                          {shipProjects.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.title} (기준)
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                      {shipProjects.map((p) => {
                        const isSelected = p.id === selectedProjId;
                        const isBase = p.id === customBaseProjId;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setSelectedProjId(p.id)}
                            className={`p-2.5 rounded-xl border text-left transition-all flex flex-col justify-between cursor-pointer ${
                              isSelected
                                ? "bg-indigo-600/20 border-indigo-500 text-brand-on-surface shadow-xs ring-1 ring-indigo-500/50"
                                : "bg-brand-surface-high/40 hover:bg-brand-surface-high border-brand-outline-variant text-brand-on-surface"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-1">
                              <span className="font-bold text-xs truncate">{p.title}</span>
                              {isSelected && <Check className="w-3.5 h-3.5 text-indigo-400 shrink-0" />}
                            </div>
                            <div className="flex items-center justify-between mt-1 text-[10px] text-brand-on-surface-variant">
                              <span>ID: {p.id}</span>
                              {isBase && (
                                <span className="px-1.5 py-0.2 rounded bg-indigo-500/15 text-indigo-300 font-semibold border border-indigo-500/20">
                                  기준호선
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Step 2: Spec (제원) Selector */}
                  <div className="space-y-2 pt-2 border-t border-brand-outline-variant/50">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <label className="text-xs font-bold text-brand-on-surface flex items-center gap-1.5">
                          <span className="w-4 h-4 rounded-full bg-indigo-500/20 text-indigo-400 text-[10px] flex items-center justify-center font-bold">2</span>
                          적용할 제원 항목(Spec) 선택:
                        </label>
                        <div className="flex items-center gap-1 bg-brand-surface-high p-0.5 rounded-lg border border-brand-outline-variant">
                          <button
                            type="button"
                            onClick={() => setSpecFilterMode("all")}
                            className={`px-2 py-0.5 text-[11px] rounded-md transition-colors ${
                              specFilterMode === "all"
                                ? "bg-indigo-600 text-white font-bold"
                                : "text-brand-on-surface-variant hover:text-brand-on-surface"
                            }`}
                          >
                            전체 항목
                          </button>
                          <button
                            type="button"
                            onClick={() => setSpecFilterMode("ratio_only")}
                            className={`px-2 py-0.5 text-[11px] rounded-md transition-colors flex items-center gap-1 ${
                              specFilterMode === "ratio_only"
                                ? "bg-indigo-600 text-white font-bold"
                                : "text-brand-on-surface-variant hover:text-brand-on-surface"
                            }`}
                          >
                            <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
                            제원비 구현 항목
                          </button>
                        </div>
                      </div>

                      <div className="relative w-full sm:w-48">
                        <Search className="w-3.5 h-3.5 text-brand-on-surface-variant absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={specSearchTerm}
                          onChange={(e) => setSpecSearchTerm(e.target.value)}
                          placeholder="제원 항목 검색..."
                          className="w-full pl-8 pr-2.5 py-1 text-xs bg-brand-surface-high border border-brand-outline-variant rounded-lg text-brand-on-surface focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto custom-scrollbar p-0.5">
                      {filteredSpecs.length === 0 ? (
                        <div className="col-span-2 p-6 text-center text-xs text-brand-on-surface-variant bg-brand-surface-high/20 rounded-xl border border-dashed border-brand-outline-variant">
                          일치하는 제원 항목이 없습니다.
                        </div>
                      ) : (
                        filteredSpecs.map(({ spec, ratio, ratioStr, currVal, baseVal, baseProjTitle, isRatioConfigured }) => {
                          const isSelected = spec.id === selectedSpecId;
                          const isHigher = ratio > 1.0;
                          const isLower = ratio < 1.0;
                          return (
                            <div
                              key={spec.id}
                              onClick={() => setSelectedSpecId(spec.id)}
                              className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                                isSelected
                                  ? "bg-indigo-600/20 border-indigo-500 text-brand-on-surface shadow-xs ring-1 ring-indigo-500/50"
                                  : "bg-brand-surface-high/30 hover:bg-brand-surface-high/60 border-brand-outline-variant/70 text-brand-on-surface"
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-bold text-xs truncate">{spec.label}</span>
                                  {isRatioConfigured && (
                                    <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 flex items-center gap-0.5 shrink-0" title="호선기본정보 제원비 분석 활성 항목">
                                      <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                                      제원비
                                    </span>
                                  )}
                                  {spec.description && (
                                    <span className="text-[10px] text-brand-on-surface-variant truncate">
                                      ({spec.description})
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-brand-on-surface-variant mt-0.5 flex items-center gap-1 truncate">
                                  <span>{currVal !== 0 && !isNaN(currVal) ? currVal : "-"}</span>
                                  <span className="opacity-50">/</span>
                                  <span className="opacity-80" title={`기준(${baseProjTitle}): ${baseVal}`}>
                                    기준: {baseVal !== 0 && !isNaN(baseVal) ? baseVal : "-"}
                                  </span>
                                </div>
                              </div>
                              <div className="text-right shrink-0 flex flex-col items-end gap-0.5">
                                <span
                                  className={`text-xs font-bold px-2 py-0.5 rounded-md border ${
                                    isHigher
                                      ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                                      : isLower
                                      ? "bg-rose-500/15 text-rose-400 border-rose-500/30"
                                      : "bg-indigo-500/15 text-indigo-300 border-indigo-500/30"
                                  }`}
                                >
                                  ×{ratioStr}
                                </span>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </>
              )}
            </>
          ) : (
            /* Custom Manual Ratio Input */
            <div className="space-y-4 py-2">
              <div className="p-4 bg-brand-surface-high/30 rounded-xl border border-brand-outline-variant/60 space-y-3">
                <div>
                  <label className="text-xs font-bold text-brand-on-surface block mb-1">
                    제원비율 (배수 입력) *
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.001"
                      min="0.01"
                      value={customRatioInput}
                      onChange={(e) => setCustomRatioInput(e.target.value)}
                      placeholder="예: 1.125"
                      className="w-full px-3 py-2 text-sm bg-brand-surface border border-brand-outline-variant rounded-lg text-brand-on-surface font-bold focus:outline-none focus:border-indigo-500"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-brand-on-surface-variant">
                      배 (×)
                    </span>
                  </div>
                  <p className="text-[11px] text-brand-on-surface-variant mt-1">
                    * 기준금액이나 물량에 곱해질 실수 배수를 입력합니다. (예: 1.15 = 15% 증가, 0.9 = 10% 감소)
                  </p>
                </div>

                <div>
                  <label className="text-xs font-bold text-brand-on-surface block mb-1">
                    제원비 명칭/구분 라벨
                  </label>
                  <input
                    type="text"
                    value={customLabelInput}
                    onChange={(e) => setCustomLabelInput(e.target.value)}
                    placeholder="예: 특수 구조 제원비 (수동)"
                    className="w-full px-3 py-2 text-sm bg-brand-surface border border-brand-outline-variant rounded-lg text-brand-on-surface focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Quick None Option */}
          <div className="pt-2 border-t border-brand-outline-variant/40 flex items-center justify-between">
            <span className="text-xs text-brand-on-surface-variant">
              제원비를 적용하지 않으려면 1.0(미적용)으로 설정할 수 있습니다:
            </span>
            <button
              type="button"
              onClick={handleSelectNone}
              className="px-3 py-1.5 rounded-lg border border-brand-outline-variant bg-brand-surface-high hover:bg-brand-surface text-brand-on-surface text-xs font-bold transition-colors flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              미적용 (1.000)으로 설정
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-brand-outline-variant/60 bg-brand-surface-high/50 flex flex-col sm:flex-row items-center justify-between gap-3">
          {/* Target Summary & Batch Toggle */}
          <div className="flex items-center gap-3 w-full sm:w-auto">
            {isBatchMode && (
              <label className="flex items-center gap-2 text-xs font-bold text-indigo-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={applyToAllSelected}
                  onChange={(e) => setApplyToAllSelected(e.target.checked)}
                  className="rounded border-brand-outline text-indigo-600 focus:ring-indigo-500"
                />
                선택된 {effectiveRowIds.length}개 행에 일괄 적용
              </label>
            )}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-bold text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high transition-colors cursor-pointer"
            >
              취소
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="px-5 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-md transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              적용하기
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
