/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Plus,
  Copy,
  Ship,
  Calculator,
  Sparkles,
  Check,
  SlidersHorizontal,
  Link2,
  Layers,
} from "lucide-react";
import {
  ChargeRateYearItem,
  ProjectCellData,
  ShipPriceComparisonSheet,
  ShipPriceCostItem,
  ShipPriceProject,
} from "./shipPriceTypes";
import { EvaluatedProjectSummary, formatShipPriceValue } from "./shipPriceCalc";

interface AddProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  projects: ShipPriceProject[];
  costItems: ShipPriceCostItem[];
  chargeRateTable: ChargeRateYearItem[];
  evaluatedMap: Record<string, EvaluatedProjectSummary>;
  tabDataMap: Record<string, any>;
  onCreateProject: (newProject: ShipPriceProject, setAsComparisonTarget: boolean) => void;
  currentSheetName?: string;
  currentSheetProjectIds?: string[];
  sheets?: ShipPriceComparisonSheet[];
  onLinkExistingProjectToSheet?: (projectId: string) => void;
}

function parseLbd(dim: string): { l: number; b: number; d: number; cubic: number } {
  const nums = (dim || "")
    .split(/[xX×*,\s]+/)
    .map((s) => parseFloat(s.trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
  const l = nums[0] || 150;
  const b = nums[1] || 20;
  const d = nums[2] || 11;
  return { l, b, d, cubic: l * b * d };
}

export default function AddProjectModal({
  isOpen,
  onClose,
  projects,
  costItems,
  chargeRateTable,
  evaluatedMap,
  tabDataMap,
  onCreateProject,
  currentSheetName,
  currentSheetProjectIds = [],
  sheets = [],
  onLinkExistingProjectToSheet,
}: AddProjectModalProps) {
  const baseProj = projects.find((p) => p.isBaseProject) || projects[0];

  // 현재 시트에 아직 포함되지 않은 기존 프로젝트 목록 (타 시트에서 연동 가져오기 가능)
  const linkableExistingProjects = useMemo(() => {
    const idSet = new Set(currentSheetProjectIds);
    return projects.filter((p) => !idSet.has(p.id));
  }, [projects, currentSheetProjectIds]);

  const [addTabMode, setAddTabMode] = useState<"link_existing" | "create_new">(
    linkableExistingProjects.length > 0 ? "link_existing" : "create_new"
  );
  const [selectedExistingProjId, setSelectedExistingProjId] = useState<string>(
    linkableExistingProjects[0]?.id || ""
  );

  useEffect(() => {
    if (isOpen) {
      if (linkableExistingProjects.length > 0) {
        setSelectedExistingProjId(linkableExistingProjects[0].id);
      } else {
        setAddTabMode("create_new");
      }
    }
  }, [isOpen, linkableExistingProjects]);

  const [name, setName] = useState<string>(`비교선 ${projects.length}`);
  const [contractBasis, setContractBasis] = useState<string>("2026.11 견적추정");
  const [dimL, setDimL] = useState<string>("154.0");
  const [dimB, setDimB] = useState<string>("20.2");
  const [dimD, setDimD] = useState<string>("11.5");
  const [exchangeRate, setExchangeRate] = useState<number>(1380);
  const [targetYear, setTargetYear] = useState<number>(2026);
  const [initMode, setInitMode] = useState<
    "template_copy" | "cubic_scale" | "empty"
  >("cubic_scale");
  const [templateProjectId, setTemplateProjectId] = useState<string>(
    baseProj?.id || ""
  );
  const [selectedShipInfoId, setSelectedShipInfoId] = useState<string>("");

  // 호선기본정보(ship_info) 탭에서 등록된 호선 목록 조회
  const shipInfoPresets = useMemo(() => {
    const reqs = tabDataMap?.["ship_info"]?.requirements;
    if (!Array.isArray(reqs)) return [];
    return reqs.map((r: any) => {
      const l = r.customColumns?.spec_1 || "130.0";
      const b = r.customColumns?.spec_3 || "16.0";
      const d = r.customColumns?.spec_4 || "9.5";
      const typeStr = r.customColumns?.spec_type || "";
      return {
        id: r.id,
        title: r.title || r.id,
        typeStr,
        l: String(l),
        b: String(b),
        d: String(d),
        dimensions: `${l} x ${b} x ${d}`,
      };
    });
  }, [tabDataMap]);

  if (!isOpen) return null;

  const templateProject =
    projects.find((p) => p.id === templateProjectId) || baseProj;
  const templateLbd = parseLbd(templateProject?.dimensions || "154 x 20.2 x 11.5");
  const currentCubic =
    (parseFloat(dimL) || 0) * (parseFloat(dimB) || 0) * (parseFloat(dimD) || 0);
  const scaleFactor =
    templateLbd.cubic > 0 && currentCubic > 0
      ? currentCubic / templateLbd.cubic
      : 1;

  const handleSelectShipInfoPreset = (presetId: string) => {
    setSelectedShipInfoId(presetId);
    const found = shipInfoPresets.find((p) => p.id === presetId);
    if (found) {
      setName(found.title);
      setDimL(found.l);
      setDimB(found.b);
      setDimD(found.d);
      if (found.typeStr) {
        setContractBasis(`${found.typeStr} 표준 사양 기준`);
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (addTabMode === "link_existing") {
      if (selectedExistingProjId && onLinkExistingProjectToSheet) {
        onLinkExistingProjectToSheet(selectedExistingProjId);
        onClose();
      }
      return;
    }
    const dimensions = `${dimL.trim() || "150.0"} x ${dimB.trim() || "20.0"} x ${
      dimD.trim() || "11.0"
    }`;
    const newCells: Record<string, ProjectCellData> = {};
    const templateEv = templateProject ? evaluatedMap[templateProject.id] : undefined;
    const chargeRow =
      chargeRateTable.find((r) => r.year === targetYear) ||
      chargeRateTable[chargeRateTable.length - 1];

    costItems.forEach((item) => {
      if (initMode === "empty") {
        if (item.kind === "rate_input" && chargeRow) {
          const krw =
            item.allowChargeRatePopup === "design"
              ? chargeRow.designKrwPerMh
              : chargeRow.prodKrwPerMh;
          newCells[item.id] = {
            rawValue: Number((krw / Math.max(1, exchangeRate)).toFixed(2)),
            krwSharePercent: item.defaultKrwSharePercent,
            linkedChargeRateYear: chargeRow.year,
            useProjectExchangeRateForCharge: true,
            reason: `${chargeRow.year}년 표준 연동비 자동 매칭`,
          };
        } else {
          newCells[item.id] = {
            rawValue: 0,
            krwSharePercent: item.defaultKrwSharePercent,
            reason: "",
          };
        }
        return;
      }

      // template_copy 또는 cubic_scale 모드
      const srcCell = templateProject?.cells?.[item.id];
      const baseEvaluatedVal =
        templateEv?.cells?.[item.id]?.baseUsdValue ?? srcCell?.rawValue ?? 0;

      if (item.kind === "rate_input") {
        if (chargeRow) {
          const krw =
            item.allowChargeRatePopup === "design"
              ? chargeRow.designKrwPerMh
              : chargeRow.prodKrwPerMh;
          newCells[item.id] = {
            rawValue: Number((krw / Math.max(1, exchangeRate)).toFixed(2)),
            krwSharePercent: 100,
            linkedChargeRateYear: chargeRow.year,
            useProjectExchangeRateForCharge: true,
            reason: `${chargeRow.year}년 연동비(${krw.toLocaleString()}원) ÷ 적용환율(${exchangeRate.toLocaleString()}원) 자동 적용`,
          };
        } else {
          newCells[item.id] = {
            rawValue: baseEvaluatedVal,
            krwSharePercent: 100,
          };
        }
        return;
      }

      if (
        item.kind === "amount_input" ||
        item.kind === "mh_input"
      ) {
        let nextVal = baseEvaluatedVal;
        let autoReason = srcCell?.reason || "";

        if (initMode === "cubic_scale" && Math.abs(scaleFactor - 1) > 0.005) {
          // 강재, 벌크, 부자재, 생산공수는 용적비 비례, 장비/설계공수는 용적비^0.75 비례 추정
          const expFactor =
            item.id === "mat_steel" || item.id === "mat_bulk" || item.id === "labor_mh"
              ? scaleFactor
              : Math.pow(scaleFactor, 0.75);
          nextVal =
            item.unit === "MH"
              ? Math.round(baseEvaluatedVal * expFactor)
              : Math.round((baseEvaluatedVal * expFactor) / 1000) * 1000;
          autoReason = `${templateProject?.name} 대비 선체 용적비(${(
            scaleFactor * 100
          ).toFixed(1)}%) 비례 추정치`;
        }

        newCells[item.id] = {
          rawValue: nextVal,
          krwSharePercent:
            srcCell?.krwSharePercent ?? item.defaultKrwSharePercent,
          reason: autoReason,
        };
      }
    });

    const newProj: ShipPriceProject = {
      id: `proj_${Date.now().toString(36)}`,
      name: name.trim() || `비교 프로젝트 ${projects.length}`,
      isBaseProject: false,
      contractBasis: contractBasis.trim() || "추정 기준",
      dimensions,
      exchangeRate: exchangeRate > 0 ? exchangeRate : 1380,
      targetYear,
      cells: newCells,
    };

    onCreateProject(newProj, true);
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="bg-brand-surface border border-brand-outline rounded-xl shadow-2xl w-full max-w-2xl overflow-hidden text-brand-on-surface flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-brand-surface-low border-b border-brand-outline">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-brand-primary/15 border border-brand-primary/30 flex items-center justify-center text-brand-primary">
              <Ship className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-brand-on-surface">
                비교 프로젝트 열 추가 ({currentSheetName || "현재 시트"})
              </h2>
              <p className="text-xs text-brand-on-surface-variant">
                기존 시트의 프로젝트를 그대로 연동하여 가져오거나(실시간 데이터 연동), 신규 비교 프로젝트를 생성합니다.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="px-6 pt-4 bg-brand-surface-low/50 border-b border-brand-outline flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAddTabMode("link_existing")}
            className={`px-4 py-2.5 text-xs font-bold rounded-t-lg border-t border-x transition-colors flex items-center gap-1.5 cursor-pointer ${
              addTabMode === "link_existing"
                ? "bg-brand-surface text-brand-primary border-brand-outline -mb-px"
                : "bg-brand-surface-low text-brand-on-surface-variant border-transparent hover:text-brand-on-surface"
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>기존 시트 프로젝트 연동 가져오기 ({linkableExistingProjects.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setAddTabMode("create_new")}
            className={`px-4 py-2.5 text-xs font-bold rounded-t-lg border-t border-x transition-colors flex items-center gap-1.5 cursor-pointer ${
              addTabMode === "create_new"
                ? "bg-brand-surface text-brand-primary border-brand-outline -mb-px"
                : "bg-brand-surface-low text-brand-on-surface-variant border-transparent hover:text-brand-on-surface"
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>신규 비교 프로젝트 생성</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto max-h-[80vh]">
          {addTabMode === "link_existing" ? (
            <div className="space-y-4">
              <div className="p-3.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-xs text-sky-200 space-y-1">
                <div className="font-bold flex items-center gap-1.5 text-sky-300">
                  <Link2 className="w-4 h-4" />
                  <span>시트 간 프로젝트 데이터 실시간 연동 안내</span>
                </div>
                <p className="text-[11px] text-brand-on-surface-variant leading-relaxed">
                  다른 시트(예: A-B 시트)에 등록된 프로젝트를 현재 시트({currentSheetName || "현재 시트"})로 가져오면, 두 시트의 해당 프로젝트 데이터가 <strong>100% 실시간 연동</strong>됩니다. 어느 시트에서 수정하든 동일하게 반영됩니다.
                </p>
              </div>

              {linkableExistingProjects.length === 0 ? (
                <div className="p-6 rounded-xl bg-brand-surface-low border border-brand-outline text-center space-y-3">
                  <Layers className="w-8 h-8 text-brand-on-surface-variant mx-auto opacity-60" />
                  <div className="text-sm font-bold text-brand-on-surface">
                    현재 등록된 모든 프로젝트가 이미 이 시트에 포함되어 있습니다.
                  </div>
                  <p className="text-xs text-brand-on-surface-variant">
                    새로운 비교 대상 프로젝트를 추가하려면 상단의 <strong>[신규 비교 프로젝트 생성]</strong> 탭을 선택해주세요.
                  </p>
                  <button
                    type="button"
                    onClick={() => setAddTabMode("create_new")}
                    className="px-4 py-2 rounded-lg bg-brand-primary text-white text-xs font-semibold hover:bg-brand-primary-container transition-colors cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>신규 비교 프로젝트 생성으로 전환</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <label className="block text-xs font-bold text-brand-on-surface">
                    현재 시트({currentSheetName || "현재 시트"})로 연동하여 가져올 기존 프로젝트 선택:
                  </label>
                  <div className="grid grid-cols-1 gap-2 max-h-72 overflow-y-auto pr-1">
                    {linkableExistingProjects.map((proj) => {
                      const isSelected = selectedExistingProjId === proj.id;
                      const ev = evaluatedMap[proj.id];
                      const totalCostUsd = ev?.cells?.["total_cost"]?.baseUsdValue ?? 0;
                      const contractUsd = ev?.cells?.["contract_price"]?.baseUsdValue ?? 0;
                      const usedInSheets = sheets
                        .filter((sh) => (sh.projectIds || []).includes(proj.id))
                        .map((sh) => sh.name);

                      return (
                        <div
                          key={proj.id}
                          onClick={() => setSelectedExistingProjId(proj.id)}
                          className={`p-3.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between gap-3 ${
                            isSelected
                              ? "bg-brand-primary/15 border-brand-primary shadow-sm"
                              : "bg-brand-surface-low border-brand-outline hover:bg-brand-surface-high/60"
                          }`}
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <div
                              className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                isSelected
                                  ? "bg-brand-primary border-brand-primary text-white"
                                  : "border-brand-outline"
                              }`}
                            >
                              {isSelected && <Check className="w-2.5 h-2.5" />}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-bold text-brand-on-surface">
                                  {proj.name}
                                </span>
                                {proj.isBaseProject && (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-brand-primary text-white">
                                    본함
                                  </span>
                                )}
                                {usedInSheets.length > 0 && (
                                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-brand-surface border border-brand-outline text-brand-on-surface-variant">
                                    사용 시트: {usedInSheets.join(", ")}
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-brand-on-surface-variant mt-1 flex flex-wrap items-center gap-3">
                                <span>제원: {proj.dimensions || "-"}</span>
                                <span>적용환율: {proj.exchangeRate.toLocaleString()}원/$</span>
                                <span>기준연도: {proj.targetYear}년</span>
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0 font-mono text-xs">
                            <div className="text-brand-on-surface-variant text-[10px]">
                              총원가 / 계약금액
                            </div>
                            <div className="font-bold text-brand-on-surface">
                              {formatShipPriceValue(totalCostUsd, "USD", "USD")}
                            </div>
                            {contractUsd > 0 && (
                              <div className="text-[11px] text-sky-400">
                                계약: {formatShipPriceValue(contractUsd, "USD", "USD")}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-brand-outline flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg border border-brand-outline text-xs font-semibold text-brand-on-surface-variant hover:text-brand-on-surface transition-colors cursor-pointer"
                >
                  취소
                </button>
                {linkableExistingProjects.length > 0 && (
                  <button
                    type="submit"
                    disabled={!selectedExistingProjId}
                    className="px-4 py-2 rounded-lg bg-brand-primary text-white text-xs font-semibold hover:bg-brand-primary-container transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Link2 className="w-4 h-4" />
                    <span>선택한 프로젝트 연동 가져오기</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* 1. 호선기본정보 탭 연동 프리셋 */}
              {shipInfoPresets.length > 0 && (
                <div className="p-3.5 rounded-lg bg-brand-surface-low border border-brand-outline space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-brand-on-surface flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-brand-primary" />
                      호선기본정보 탭 프로젝트에서 제원(L×B×D) 자동 불러오기 (선택)
                    </span>
                    <span className="text-[11px] text-brand-on-surface-variant">
                      선택 시 프로젝트명과 L×B×D가 자동 입력됩니다
                    </span>
                  </div>
                  <select
                    value={selectedShipInfoId}
                    onChange={(e) => handleSelectShipInfoPreset(e.target.value)}
                    className="w-full bg-brand-surface border border-brand-outline rounded-lg px-3 py-1.5 text-xs text-brand-on-surface outline-none focus:border-brand-primary"
                  >
                    <option value="">-- 직접 입력 또는 호선기본정보 탭 프로젝트 선택 --</option>
                    {shipInfoPresets.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.title} ({sp.dimensions} m)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* 2. 기본 정보 및 제원 */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-brand-on-surface mb-1">
                    프로젝트명
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="예: 비교선 C (수출형 표준)"
                    className="w-full bg-brand-surface-low border border-brand-outline rounded-lg px-3 py-2 text-xs font-bold text-brand-on-surface outline-none focus:border-brand-primary"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-brand-on-surface mb-1">
                    계약 기준(추정)
                  </label>
                  <input
                    type="text"
                    value={contractBasis}
                    onChange={(e) => setContractBasis(e.target.value)}
                    placeholder="예: 2026.11 입찰기준 (추정)"
                    className="w-full bg-brand-surface-low border border-brand-outline rounded-lg px-3 py-2 text-xs text-brand-on-surface outline-none focus:border-brand-primary"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-1">
                  <label className="block text-xs font-semibold text-brand-on-surface mb-1">
                    적용 환율 (KRW/USD)
                  </label>
                  <div className="flex items-center gap-1.5 bg-brand-surface-low border border-brand-outline rounded-lg px-3 py-1.5">
                    <input
                      type="number"
                      step={5}
                      value={exchangeRate}
                      onChange={(e) => setExchangeRate(Number(e.target.value) || 1380)}
                      className="w-full text-right font-mono tabular-nums text-xs font-bold bg-transparent outline-none text-brand-on-surface"
                    />
                    <span className="text-xs text-brand-on-surface-variant">원/$</span>
                  </div>
                </div>

                <div className="sm:col-span-1">
                  <label className="block text-xs font-semibold text-brand-on-surface mb-1">
                    연동비 기준 연도
                  </label>
                  <select
                    value={targetYear}
                    onChange={(e) => setTargetYear(Number(e.target.value))}
                    className="w-full bg-brand-surface-low border border-brand-outline rounded-lg px-3 py-2 text-xs font-mono font-bold text-brand-on-surface outline-none focus:border-brand-primary"
                  >
                    {chargeRateTable.map((r) => (
                      <option key={r.year} value={r.year}>
                        {r.year}년 (생산 {r.prodKrwPerMh.toLocaleString()}원)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-1">
                  <label className="block text-xs font-semibold text-brand-on-surface mb-1">
                    선체 주요 제원 (L × B × D, m)
                  </label>
                  <div className="grid grid-cols-3 gap-1">
                    <input
                      type="text"
                      value={dimL}
                      onChange={(e) => setDimL(e.target.value)}
                      placeholder="L"
                      className="bg-brand-surface-low border border-brand-outline rounded px-2 py-1.5 text-center font-mono text-xs text-brand-on-surface outline-none focus:border-brand-primary"
                      title="전장 L (m)"
                    />
                    <input
                      type="text"
                      value={dimB}
                      onChange={(e) => setDimB(e.target.value)}
                      placeholder="B"
                      className="bg-brand-surface-low border border-brand-outline rounded px-2 py-1.5 text-center font-mono text-xs text-brand-on-surface outline-none focus:border-brand-primary"
                      title="선폭 B (m)"
                    />
                    <input
                      type="text"
                      value={dimD}
                      onChange={(e) => setDimD(e.target.value)}
                      placeholder="D"
                      className="bg-brand-surface-low border border-brand-outline rounded px-2 py-1.5 text-center font-mono text-xs text-brand-on-surface outline-none focus:border-brand-primary"
                      title="형심 D (m)"
                    />
                  </div>
                </div>
              </div>

              {/* 3. 초기 데이터 산출 방식 선택 */}
              <div className="space-y-2.5">
                <label className="block text-xs font-semibold text-brand-on-surface">
                  원가 비교 항목 초기값 생성 방식
                </label>

                <div className="grid grid-cols-1 gap-2">
                  {(
                    [
                      {
                        id: "cubic_scale",
                        title: "기준 프로젝트 복제 + 선체 용적비(L×B×D) 및 환율/연동비 자동 스케일링 (권장)",
                        desc: `선택한 참조 프로젝트 대비 용적 비율(${(scaleFactor * 100).toFixed(
                          1
                        )}%)로 자재·공수를 자동 보정하고 ${targetYear}년 연동비를 적용합니다.`,
                      },
                      {
                        id: "template_copy",
                        title: "기준 프로젝트 원가 금액 동일 복제 (환율 및 연동비만 신규 적용)",
                        desc: "참조 프로젝트의 원가 수치를 그대로 복사한 뒤 필요한 항목만 수기로 수정합니다.",
                      },
                      {
                        id: "empty",
                        title: "빈 프로젝트로 시작 (모든 금액 0 초기화)",
                        desc: "연도별 연동비(USD/MH)만 기본 연결하고 나머지 금액과 공수를 처음부터 직접 입력합니다.",
                      },
                    ] as const
                  ).map((mode) => (
                    <div
                      key={mode.id}
                      onClick={() => setInitMode(mode.id)}
                      className={`p-3 rounded-lg border cursor-pointer transition-colors flex items-start gap-3 ${
                        initMode === mode.id
                          ? "bg-brand-primary/15 border-brand-primary"
                          : "bg-brand-surface-low border-brand-outline hover:bg-brand-surface-high/50"
                      }`}
                    >
                      <div
                        className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                          initMode === mode.id
                            ? "bg-brand-primary border-brand-primary text-white"
                            : "border-brand-outline"
                        }`}
                      >
                        {initMode === mode.id && <Check className="w-2.5 h-2.5" />}
                      </div>
                      <div className="flex-1">
                        <div className="text-xs font-bold text-brand-on-surface">
                          {mode.title}
                        </div>
                        <div className="text-[11px] text-brand-on-surface-variant mt-0.5">
                          {mode.desc}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {initMode !== "empty" && (
                  <div className="flex items-center justify-between pt-2">
                    <span className="text-xs font-semibold text-brand-on-surface-variant">
                      참조할 기준 프로젝트 선택 (전체 시트 프로젝트):
                    </span>
                    <select
                      value={templateProjectId}
                      onChange={(e) => setTemplateProjectId(e.target.value)}
                      className="bg-brand-surface-low border border-brand-outline rounded-lg px-3 py-1.5 text-xs font-semibold text-brand-on-surface outline-none"
                    >
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.dimensions} m · {p.exchangeRate.toLocaleString()}원/$)
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-brand-outline flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg border border-brand-outline text-xs font-semibold text-brand-on-surface-variant hover:text-brand-on-surface transition-colors cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-brand-primary text-white text-xs font-semibold hover:bg-brand-primary-container transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>신규 비교 프로젝트 열 생성</span>
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>,
    document.body
  );
}
