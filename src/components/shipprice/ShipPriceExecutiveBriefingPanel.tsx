/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  FileText,
  Layers,
  Plus,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import {
  AmountUnitScale,
  BriefingCardCategory,
  RowNoteData,
  ShipPriceBriefingCard,
  ShipPriceCostItem,
  ShipPriceProject,
} from "./shipPriceTypes";
import { evaluateProjectCosts, formatShipPriceValue } from "./shipPriceCalc";

type EvaluatedProjectCosts = ReturnType<typeof evaluateProjectCosts>;

interface ShipPriceExecutiveBriefingPanelProps {
  projects: ShipPriceProject[];
  costItems: ShipPriceCostItem[];
  evaluatedMap: Record<string, EvaluatedProjectCosts>;
  rowNotes: Record<string, RowNoteData>;
  briefingCards: ShipPriceBriefingCard[];
  comparisonTargetProjectId: string;
  unitScale: AmountUnitScale;
  isNormalizedExchangeRate: boolean;
  simulatedExchangeRate: number;
  onSelectComparisonProject: (projectId: string) => void;
  onUpdateBriefingCards: (nextCards: ShipPriceBriefingCard[]) => void;
  showToast?: (
    title: string,
    message?: string,
    type?: "success" | "error" | "info" | "warning"
  ) => void;
}

const CATEGORY_META: Record<
  BriefingCardCategory,
  {
    label: string;
    badgeTone: string;
    borderTone: string;
  }
> = {
  equip_add: {
    label: "장비 추가",
    badgeTone: "bg-brand-surface-high text-brand-on-surface border-brand-outline-variant",
    borderTone: "border-brand-outline-variant",
  },
  spec_change: {
    label: "사양 변경",
    badgeTone: "bg-brand-surface-high text-brand-on-surface border-brand-outline-variant",
    borderTone: "border-brand-outline-variant",
  },
  qty_price: {
    label: "물량·단가 변동",
    badgeTone: "bg-brand-surface-high text-brand-on-surface border-brand-outline-variant",
    borderTone: "border-brand-outline-variant",
  },
  cost_saving: {
    label: "원가 절감",
    badgeTone: "bg-brand-surface-high text-brand-on-surface border-brand-outline-variant",
    borderTone: "border-brand-outline-variant",
  },
};

export default function ShipPriceExecutiveBriefingPanel({
  projects,
  costItems,
  evaluatedMap,
  rowNotes,
  briefingCards,
  comparisonTargetProjectId,
  unitScale,
  isNormalizedExchangeRate,
  simulatedExchangeRate,
  onSelectComparisonProject,
  onUpdateBriefingCards,
  showToast,
}: ShipPriceExecutiveBriefingPanelProps) {
  const [isExpanded, setIsExpanded] = useState<boolean>(true);
  const [activeCategoryFilter, setActiveCategoryFilter] = useState<
    "ALL" | BriefingCardCategory
  >("ALL");
  const [isAddingCard, setIsAddingCard] = useState<boolean>(false);

  // 신규 브리핑 카드 입력 폼 상태
  const [newCategory, setNewCategory] =
    useState<BriefingCardCategory>("equip_add");
  const [newTitle, setNewTitle] = useState<string>("");
  const [newDesc, setNewDesc] = useState<string>("");
  const [newImpactInput, setNewImpactInput] = useState<string>("");
  const [newRelatedItemId, setNewRelatedItemId] = useState<string>("mat_equip");

  const baseProject = useMemo(
    () => projects.find((p) => p.isBaseProject) || projects[0],
    [projects]
  );

  const compareProject = useMemo(() => {
    const found = projects.find((p) => p.id === comparisonTargetProjectId);
    if (found && found.id !== baseProject?.id) return found;
    return projects.find((p) => p.id !== baseProject?.id) || projects[0];
  }, [projects, comparisonTargetProjectId, baseProject]);

  const scaleDivisor =
    unitScale === "M_USD" ? 1_000_000 : unitScale === "K_USD" ? 1_000 : 1;
  const scaleLabel =
    unitScale === "M_USD" ? "M$" : unitScale === "K_USD" ? "K$" : "$";

  // USD -> 억 원 변환 헬퍼 (본함 환율 기준)
  const formatKrwEok = (usdVal: number, fxRate?: number) => {
    const fx = fxRate && fxRate > 0 ? fxRate : baseProject?.exchangeRate || 1380;
    const eok = (usdVal * fx) / 100_000_000;
    const sign = eok > 0 ? "+" : "";
    return `${sign}${eok.toFixed(1)}억 원`;
  };

  // =========================================================================
  // 3인 전문가(PPT · 정보전달 · 설득) 교차 분석 수치 계산
  // =========================================================================
  const analysis = useMemo(() => {
    if (!baseProject || !compareProject) return null;
    const evBase = evaluatedMap[baseProject.id];
    const evComp = evaluatedMap[compareProject.id];

    const getVal = (ev: EvaluatedProjectCosts | undefined, id: string) =>
      (isNormalizedExchangeRate
        ? ev?.cells?.[id]?.simulatedUsdValue
        : ev?.cells?.[id]?.baseUsdValue) ?? 0;

    // 본함(Base) 대비 비교 대상(Compare) 차이: 본함 - 비교대상 (본함이 왜 증감했는지 설명)
    const baseTotalUsd = getVal(evBase, "total_cost");
    const compTotalUsd = getVal(evComp, "total_cost");
    const totalDiffUsd = baseTotalUsd - compTotalUsd;
    const totalDiffPct =
      Math.abs(compTotalUsd) > 0.001
        ? (totalDiffUsd / Math.abs(compTotalUsd)) * 100
        : 0;

    const baseContractUsd = getVal(evBase, "contract_price");
    const compContractUsd = getVal(evComp, "contract_price");
    const contractDiffUsd = baseContractUsd - compContractUsd;

    const equipDiffUsd =
      getVal(evBase, "mat_equip") - getVal(evComp, "mat_equip");
    const bulkSteelDiffUsd =
      getVal(evBase, "mat_bulk") +
      getVal(evBase, "mat_steel") +
      getVal(evBase, "mat_sub_freight") -
      (getVal(evComp, "mat_bulk") +
        getVal(evComp, "mat_steel") +
        getVal(evComp, "mat_sub_freight"));
    const laborDiffUsd =
      getVal(evBase, "labor_group") - getVal(evComp, "labor_group");
    const expDiffUsd =
      getVal(evBase, "exp_group") - getVal(evComp, "exp_group");

    // 외자 비율 기반 환율 변동 영향 추산:
    // 각 비목의 외자 비율(100 - krwSharePercent)에 대해 프로젝트 간 환율 차이(baseFx vs compFx)가 미치는 영향
    const baseFx = baseProject.exchangeRate || 1380;
    const compFx = compareProject.exchangeRate || 1380;
    let foreignFxImpactUsd = 0;
    costItems
      .filter((ci) => ci.kind === "amount_input" || ci.kind === "input")
      .forEach((ci) => {
        const domPct =
          baseProject.cells?.[ci.id]?.krwSharePercent ??
          ci.defaultKrwSharePercent ??
          30;
        const foreignRatio = Math.max(0, Math.min(100, 100 - domPct)) / 100;
        const compItemUsd = evComp?.cells?.[ci.id]?.baseUsdValue ?? 0;
        if (compFx > 0) {
          foreignFxImpactUsd +=
            compItemUsd * foreignRatio * ((baseFx - compFx) / compFx);
        }
      });

    // 시트 내 노트 산출내역(추가금액/미반영금액/기타금액) 및 셀 증감사유 자동 수집
    const extractedNoteSignals: {
      id: string;
      itemLabel: string;
      categoryLabel: string;
      title: string;
      amountUsd: number;
      remark?: string;
    }[] = [];

    costItems.forEach((ci) => {
      const rn = rowNotes[ci.id];
      if (!rn) return;
      const pushEntries = (
        entries: typeof rn.additionalItems,
        catName: string
      ) => {
        (entries || []).forEach((ent) => {
          if (!ent.title && !ent.amountUsd) return;
          extractedNoteSignals.push({
            id: `${ci.id}-${ent.id}`,
            itemLabel: ci.label,
            categoryLabel: catName,
            title: ent.title || `${ci.label} ${catName}`,
            amountUsd: Number(ent.amountUsd) || 0,
            remark: ent.remark,
          });
        });
      };
      pushEntries(
        rn.additionalItems,
        rn.categoryLabels?.additional || "추가금액"
      );
      pushEntries(
        rn.unreflectedItems,
        rn.categoryLabels?.unreflected || "미반영금액"
      );
      pushEntries(rn.otherItems, rn.categoryLabels?.other || "기타금액");
    });

    // 셀 증감 사유(reason) 수집
    const cellReasonSignals: {
      itemId: string;
      itemLabel: string;
      diffUsd: number;
      reason: string;
      foreignPct: number;
    }[] = [];

    costItems
      .filter((ci) => ci.unit === "USD" && ci.id !== "profit_loss")
      .forEach((ci) => {
        const diff = getVal(evBase, ci.id) - getVal(evComp, ci.id);
        const rBase = baseProject.cells?.[ci.id]?.reason?.trim();
        const rComp = compareProject.cells?.[ci.id]?.reason?.trim();
        const noteTxt = rowNotes[ci.id]?.noteText?.trim();
        const domPct =
          baseProject.cells?.[ci.id]?.krwSharePercent ??
          ci.defaultKrwSharePercent ??
          30;
        if (rBase || rComp || noteTxt || Math.abs(diff) >= 100_000) {
          cellReasonSignals.push({
            itemId: ci.id,
            itemLabel: ci.label,
            diffUsd: diff,
            reason:
              rBase ||
              noteTxt ||
              rComp ||
              (diff >= 0
                ? `${compareProject.name} 대비 ${ci.label} 증가`
                : `${compareProject.name} 대비 ${ci.label} 절감`),
            foreignPct: Math.max(0, Math.min(100, 100 - domPct)),
          });
        }
      });

    cellReasonSignals.sort((a, b) => Math.abs(b.diffUsd) - Math.abs(a.diffUsd));

    // 사용자 브리핑 카드 합산액 (장비 추가 + 사양 변경)
    const specEquipCardsSumUsd = briefingCards
      .filter(
        (c) =>
          (!c.targetProjectId || c.targetProjectId === compareProject.id) &&
          (c.category === "equip_add" || c.category === "spec_change")
      )
      .reduce((acc, c) => acc + (Number(c.impactUsd) || 0), 0);

    const noteAddSumUsd = extractedNoteSignals.reduce(
      (acc, s) => acc + s.amountUsd,
      0
    );

    // 장비 추가·사양 변경 총 설명액 (브리핑 카드가 있으면 브리핑 카드 + 노트산출액, 없으면 장비비 차이)
    const specAndEquipJustifiedUsd =
      specEquipCardsSumUsd !== 0 || noteAddSumUsd !== 0
        ? specEquipCardsSumUsd + noteAddSumUsd
        : equipDiffUsd;

    // 사양·장비 추가분 및 외자 환율 영향을 차감한 실질 건조원가 차이
    const netOperationalDiffUsd =
      totalDiffUsd - specAndEquipJustifiedUsd - foreignFxImpactUsd;

    return {
      baseTotalUsd,
      compTotalUsd,
      totalDiffUsd,
      totalDiffPct,
      baseContractUsd,
      compContractUsd,
      contractDiffUsd,
      equipDiffUsd,
      bulkSteelDiffUsd,
      laborDiffUsd,
      expDiffUsd,
      foreignFxImpactUsd,
      specAndEquipJustifiedUsd,
      netOperationalDiffUsd,
      extractedNoteSignals,
      cellReasonSignals: cellReasonSignals.slice(0, 6),
    };
  }, [
    baseProject,
    compareProject,
    evaluatedMap,
    isNormalizedExchangeRate,
    costItems,
    rowNotes,
    briefingCards,
  ]);

  const visibleBriefingCards = useMemo(() => {
    return briefingCards.filter((c) => {
      if (
        c.targetProjectId &&
        compareProject &&
        c.targetProjectId !== compareProject.id
      ) {
        return false;
      }
      if (
        activeCategoryFilter !== "ALL" &&
        c.category !== activeCategoryFilter
      ) {
        return false;
      }
      return true;
    });
  }, [briefingCards, compareProject, activeCategoryFilter]);

  // 시트의 주요 차이 항목에서 장비 추가·사양 변경 브리핑 카드 자동 생성
  const handleAutoPopulateFromSheet = () => {
    if (!analysis || !compareProject) return;
    const generated: ShipPriceBriefingCard[] = [];

    if (Math.abs(analysis.equipDiffUsd) > 0) {
      const equipNote =
        baseProject?.cells?.["mat_equip"]?.reason ||
        rowNotes["mat_equip"]?.noteText ||
        `${compareProject.name} 대비 주요 탑재 장비 추가 및 시스템 사양 변경 반영`;
      generated.push({
        id: `bc_${Date.now()}_equip`,
        category: "equip_add",
        title: "주요 탑재 장비 추가 및 사양 고도화",
        description: equipNote,
        impactUsd: analysis.equipDiffUsd,
        relatedItemId: "mat_equip",
        targetProjectId: compareProject.id,
      });
    }

    if (Math.abs(analysis.bulkSteelDiffUsd) > 0) {
      const bulkNote =
        baseProject?.cells?.["mat_bulk"]?.reason ||
        rowNotes["mat_bulk"]?.noteText ||
        "선체·의장 벌크재 및 강재 사양/물량 변동 반영";
      generated.push({
        id: `bc_${Date.now()}_bulk`,
        category: "spec_change",
        title: "벌크재·강재 사양 변경 및 물량 차이",
        description: bulkNote,
        impactUsd: analysis.bulkSteelDiffUsd,
        relatedItemId: "mat_bulk",
        targetProjectId: compareProject.id,
      });
    }

    if (Math.abs(analysis.laborDiffUsd) > 0) {
      generated.push({
        id: `bc_${Date.now()}_labor`,
        category: analysis.laborDiffUsd < 0 ? "cost_saving" : "qty_price",
        title:
          analysis.laborDiffUsd < 0
            ? "반복 건조 숙련도 향상에 따른 생산공수 절감"
            : "투입 공수(M/H) 및 연도별 생산 연동비 단가 변동",
        description:
          baseProject?.cells?.["labor_group"]?.reason ||
          `${compareProject.name} 대비 생산공수 및 임률(연동비) 차이 반영`,
        impactUsd: analysis.laborDiffUsd,
        relatedItemId: "labor_group",
        targetProjectId: compareProject.id,
      });
    }

    analysis.extractedNoteSignals.forEach((sig, idx) => {
      generated.push({
        id: `bc_${Date.now()}_note_${idx}`,
        category: sig.categoryLabel.includes("추가")
          ? "equip_add"
          : "spec_change",
        title: `[${sig.itemLabel}] ${sig.title}`,
        description:
          sig.remark || `${sig.categoryLabel} 산출 팝업 연동 항목`,
        impactUsd: sig.amountUsd,
        targetProjectId: compareProject.id,
      });
    });

    if (generated.length === 0) {
      showToast?.(
        "자동 추출 안내",
        "추출할 유의미한 금액 차이가 없습니다. [+ 장비·사양변경 추가] 버튼으로 직접 카드를 등록하세요.",
        "info"
      );
      return;
    }

    onUpdateBriefingCards([...briefingCards, ...generated]);
    showToast?.(
      "장비·사양 변경 브리핑 자동 구성 완료",
      `${compareProject.name} 대비 주요 차이 및 노트 내역 ${generated.length}건이 브리핑 보드에 등록되었습니다.`,
      "success"
    );
  };

  const handleAddCardSubmit = () => {
    if (!newTitle.trim()) {
      showToast?.("입력 확인", "장비 추가 또는 사양 변경 제목을 입력해주세요.", "warning");
      return;
    }
    const rawNum = Number(String(newImpactInput).replace(/,/g, "")) || 0;
    const impactUsd = rawNum * scaleDivisor;

    const card: ShipPriceBriefingCard = {
      id: `bc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      category: newCategory,
      title: newTitle.trim(),
      description: newDesc.trim(),
      impactUsd,
      relatedItemId: newRelatedItemId,
      targetProjectId: compareProject?.id,
    };

    onUpdateBriefingCards([...briefingCards, card]);
    setNewTitle("");
    setNewDesc("");
    setNewImpactInput("");
    setIsAddingCard(false);
    showToast?.(
      "브리핑 카드 등록 완료",
      `'${card.title}' 항목이 상단 선가 비교 브리핑 보드에 추가되었습니다.`,
      "success"
    );
  };

  const handleDeleteCard = (cardId: string) => {
    onUpdateBriefingCards(briefingCards.filter((c) => c.id !== cardId));
  };

  const handleCopyExecutiveSummary = async () => {
    if (!analysis || !baseProject || !compareProject) return;
    const fmt = (v: number) => formatShipPriceValue(v, "USD", unitScale);
    const lines: string[] = [
      `■ [선가 비교 분석 핵심 브리핑] ${baseProject.name} vs ${compareProject.name}`,
      `1. 총괄 선가 비교 (단위: ${scaleLabel}, 적용환율: ${baseProject.name} ${baseProject.exchangeRate}원/$ vs ${compareProject.name} ${compareProject.exchangeRate}원/$)`,
      `   - 총원가: ${baseProject.name} ${fmt(analysis.baseTotalUsd)} vs ${compareProject.name} ${fmt(analysis.compTotalUsd)} (차이: ${analysis.totalDiffUsd >= 0 ? "+" : ""}${fmt(analysis.totalDiffUsd)} / ${formatKrwEok(analysis.totalDiffUsd)}, ${analysis.totalDiffPct >= 0 ? "+" : ""}${analysis.totalDiffPct.toFixed(1)}%)`,
      `   - 계약금액(추정): ${baseProject.name} ${fmt(analysis.baseContractUsd)} vs ${compareProject.name} ${fmt(analysis.compContractUsd)} (차이: ${analysis.contractDiffUsd >= 0 ? "+" : ""}${fmt(analysis.contractDiffUsd)})`,
      ``,
      `2. 요인별 선가 변동 분해 (설득 논리 브리지)`,
      `   ① 장비 추가 및 사양 변경 요인: ${analysis.specAndEquipJustifiedUsd >= 0 ? "+" : ""}${fmt(analysis.specAndEquipJustifiedUsd)} (${formatKrwEok(analysis.specAndEquipJustifiedUsd)})`,
      `   ② 외자 비율 환율 변동 영향: ${analysis.foreignFxImpactUsd >= 0 ? "+" : ""}${fmt(analysis.foreignFxImpactUsd)} (${formatKrwEok(analysis.foreignFxImpactUsd)})`,
      `   ③ 사양·환율 보정 후 실질 건조원가 차이: ${analysis.netOperationalDiffUsd >= 0 ? "+" : ""}${fmt(analysis.netOperationalDiffUsd)} (${formatKrwEok(analysis.netOperationalDiffUsd)})`,
      ``,
      `3. 주요 장비 추가 및 사양 변경 내역`,
    ];

    if (visibleBriefingCards.length > 0) {
      visibleBriefingCards.forEach((c, idx) => {
        const catLabel = CATEGORY_META[c.category]?.label || "변경";
        lines.push(
          `   (${idx + 1}) [${catLabel}] ${c.title}: ${c.impactUsd >= 0 ? "+" : ""}${fmt(c.impactUsd)} (${formatKrwEok(c.impactUsd)}) — ${c.description || "-"}`
        );
      });
    } else {
      analysis.cellReasonSignals.forEach((s, idx) => {
        lines.push(
          `   (${idx + 1}) [${s.itemLabel}] ${s.diffUsd >= 0 ? "+" : ""}${fmt(s.diffUsd)} (외자 ${s.foreignPct}%): ${s.reason}`
        );
      });
    }

    const text = lines.join("\r\n");
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    showToast?.(
      "선가 비교 브리핑 요약문 복사 완료",
      "발표 자료(PPT)나 보고서에 바로 붙여넣을 수 있도록 클립보드에 복사되었습니다.",
      "success"
    );
  };

  if (!baseProject || !compareProject || !analysis) return null;

  const fmtUsd = (val: number) => formatShipPriceValue(val, "USD", unitScale);
  const fmtSignedUsd = (val: number) =>
    `${val > 0 ? "+" : ""}${formatShipPriceValue(val, "USD", unitScale)}`;

  return (
    <div
      data-ui-v2="ship-price-executive-briefing"
      className="bg-[var(--surface-default)] border border-[var(--border-default)] rounded-xl overflow-hidden shadow-sm"
    >
      {/* 상단 접이식(Collapsible) 헤더 바 */}
      <div className="px-5 py-3.5 bg-brand-surface-high/70 border-b border-brand-outline flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3.5">
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="flex items-center gap-2.5 text-left cursor-pointer group"
          >
            <div className="p-2 rounded-lg bg-brand-surface-highest text-brand-on-surface border border-brand-outline-variant transition-colors">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-base font-bold text-brand-on-surface">
                  선가 비교 Executive 브리핑 & 장비·사양 변경 스토리보드
                </span>
                <span className="px-2 py-0.5 rounded bg-brand-surface border border-brand-outline-variant text-xs font-bold text-brand-on-surface-variant">
                  단축키 W
                </span>
              </div>
            </div>
            {isExpanded ? (
              <ChevronUp className="w-4 h-4 text-brand-on-surface-variant" />
            ) : (
              <ChevronDown className="w-4 h-4 text-brand-on-surface-variant" />
            )}
          </button>

          <div className="h-5 w-[1px] bg-brand-outline-variant hidden sm:block" />

          {/* 비교 대상 프로젝트 선택기 */}
          <div className="flex items-center gap-2 bg-brand-surface px-3.5 py-1.5 rounded-lg border border-brand-outline-variant text-sm">
            <span className="text-brand-on-surface-variant font-medium">
              기준(본함):
            </span>
            <span className="font-bold text-brand-on-surface">{baseProject.name}</span>
            <span className="text-brand-on-surface-variant">vs 비교선:</span>
            <select
              value={compareProject.id}
              onChange={(e) => {
                onSelectComparisonProject(e.target.value);
                setIsExpanded(true);
              }}
              className="bg-brand-surface-high border border-brand-outline rounded px-2.5 py-1 text-sm font-bold text-brand-on-surface outline-none cursor-pointer"
            >
              {projects
                .filter((p) => p.id !== baseProject.id)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.targetYear}년 · {p.exchangeRate}원/$)
                  </option>
                ))}
              {projects.length === 1 && (
                <option value={baseProject.id}>{baseProject.name}</option>
              )}
            </select>
          </div>
        </div>

        {/* 우측 액션 버튼 */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleAutoPopulateFromSheet}
            className="px-3 py-1.5 rounded-lg bg-brand-surface hover:bg-brand-surface-highest border border-brand-outline-variant text-sm font-semibold text-brand-on-surface flex items-center gap-1.5 cursor-pointer transition-colors"
            title="시트의 장비·벌크·노무비 차이 및 노트 산출내역을 기반으로 브리핑 카드를 자동 생성합니다"
          >
            <Sparkles className="w-4 h-4 text-brand-on-surface-variant" />
            <span>시트 차이 자동 추출</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsExpanded(true);
              setIsAddingCard((prev) => !prev);
            }}
            className="px-3 py-1.5 rounded-lg bg-brand-surface-highest hover:bg-brand-surface border border-brand-outline-variant text-sm font-bold text-brand-on-surface flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>장비·사양변경 등록</span>
          </button>

          <button
            type="button"
            onClick={handleCopyExecutiveSummary}
            className="px-3 py-1.5 rounded-lg bg-brand-surface hover:bg-brand-surface-highest border border-brand-outline-variant text-sm font-semibold text-brand-on-surface flex items-center gap-1.5 cursor-pointer transition-colors"
            title="PPT 장표 및 보고서용 핵심 브리핑 요약문을 클립보드에 복사합니다"
          >
            <ClipboardCopy className="w-4 h-4 text-brand-on-surface-variant" />
            <span>요약 복사</span>
          </button>

          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="px-3 py-1.5 rounded-lg bg-brand-surface hover:bg-brand-surface-highest border border-brand-outline-variant text-sm font-medium text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer"
          >
            {isExpanded ? "접기 ▲" : "펼치기 ▼"}
          </button>
        </div>
      </div>

      {/* 본문: 3인 전문가 통합 브리핑 보드 */}
      {isExpanded && (
        <div className="p-5 space-y-4 bg-brand-surface">
          {/* 1줄 Governor Headline (단정하고 대비가 높은 단일 톤 타이포그래피) */}
          <div className="px-4 py-3.5 rounded-xl bg-brand-surface-low border border-brand-outline flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <FileText className="w-5 h-5 text-brand-on-surface-variant shrink-0" />
              <p className="type-section-title text-brand-on-surface leading-relaxed">
                <strong className="font-bold text-brand-on-surface">{compareProject.name}</strong>{" "}
                대비 <strong className="font-bold text-brand-on-surface">{baseProject.name}</strong>의
                총원가 차이는{" "}
                <strong className="font-bold text-brand-on-surface underline decoration-brand-outline-variant underline-offset-4 tabular-nums">
                  {fmtSignedUsd(analysis.totalDiffUsd)} ({scaleLabel}) ·{" "}
                  {formatKrwEok(analysis.totalDiffUsd)} (
                  {analysis.totalDiffPct >= 0 ? "+" : ""}
                  {analysis.totalDiffPct.toFixed(1)}%)
                </strong>
                이며, 핵심 요인은{" "}
                <strong className="font-bold text-brand-on-surface">
                  장비·사양 변경({fmtSignedUsd(analysis.specAndEquipJustifiedUsd)} {scaleLabel})
                </strong>{" "}
                및{" "}
                <strong className="font-bold text-brand-on-surface">
                  외자 환율 영향({fmtSignedUsd(analysis.foreignFxImpactUsd)} {scaleLabel})
                </strong>
                입니다.
              </p>
            </div>
            <div className="text-sm font-medium text-brand-on-surface-variant tabular-nums shrink-0">
              단위: {scaleLabel}{" "}
              {isNormalizedExchangeRate
                ? `(@${simulatedExchangeRate}원/$ 동일환율)`
                : `(본함 ${baseProject.exchangeRate}원/$ vs 비교선 ${compareProject.exchangeRate}원/$)`}
            </div>
          </div>

          {/* 신규 장비추가·사양변경 카드 등록 폼 */}
          {isAddingCard && (
            <div className="p-4 rounded-xl bg-brand-surface-low border border-brand-outline-variant space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-brand-on-surface">
                  신규 장비 추가 · 사양 변경 항목 등록
                </span>
                <button
                  type="button"
                  onClick={() => setIsAddingCard(false)}
                  className="text-sm text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer"
                >
                  닫기 ✕
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                <div className="md:col-span-2">
                  <select
                    value={newCategory}
                    onChange={(e) =>
                      setNewCategory(e.target.value as BriefingCardCategory)
                    }
                    className="w-full bg-brand-surface border border-brand-outline-variant rounded-lg px-3 py-2 text-sm font-semibold text-brand-on-surface outline-none"
                  >
                    <option value="equip_add">장비 추가</option>
                    <option value="spec_change">사양 변경</option>
                    <option value="qty_price">물량·단가 변동</option>
                    <option value="cost_saving">원가 절감</option>
                  </select>
                </div>
                <div className="md:col-span-2">
                  <select
                    value={newRelatedItemId}
                    onChange={(e) => setNewRelatedItemId(e.target.value)}
                    className="w-full bg-brand-surface border border-brand-outline-variant rounded-lg px-3 py-2 text-sm text-brand-on-surface outline-none"
                  >
                    {costItems
                      .filter((ci) => ci.unit === "USD")
                      .map((ci) => (
                        <option key={ci.id} value={ci.id}>
                          관련비목: {ci.label}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="md:col-span-3">
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="변경 항목명 (예: 방어체계 장비 추가)"
                    className="w-full bg-brand-surface border border-brand-outline-variant rounded-lg px-3 py-2 text-sm text-brand-on-surface outline-none focus:border-brand-primary"
                  />
                </div>
                <div className="md:col-span-2">
                  <div className="flex items-center bg-brand-surface border border-brand-outline-variant rounded-lg px-3 py-2">
                    <input
                      type="number"
                      step="any"
                      value={newImpactInput}
                      onChange={(e) => setNewImpactInput(e.target.value)}
                      placeholder={`금액 (${scaleLabel})`}
                      className="w-full bg-transparent text-sm font-mono tabular-nums text-right text-brand-on-surface outline-none"
                    />
                    <span className="text-xs text-brand-on-surface-variant ml-1.5 shrink-0">
                      {scaleLabel}
                    </span>
                  </div>
                </div>
                <div className="md:col-span-3 flex items-center gap-2">
                  <input
                    type="text"
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    placeholder="상세 사양 변경 및 근거"
                    className="flex-1 bg-brand-surface border border-brand-outline-variant rounded-lg px-3 py-2 text-sm text-brand-on-surface outline-none focus:border-brand-primary"
                  />
                  <button
                    type="button"
                    onClick={handleAddCardSubmit}
                    className="px-4 py-2 rounded-lg bg-brand-primary hover:bg-brand-primary-container text-accent-on font-bold text-sm shrink-0 cursor-pointer transition-colors"
                  >
                    등록
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 3단 그리드: [1. 요인별 분해] | [2. 장비·사양 스토리보드] | [3. 비목별 주요 증감] */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            {/* Column 1 (4칸): 요인별 선가 차이 분해 */}
            <div className="xl:col-span-4 rounded-xl bg-brand-surface-low border border-brand-outline p-4 flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center justify-between border-b border-brand-outline pb-2.5 mb-3">
                  <span className="type-section-title font-bold text-brand-on-surface">
                    01. 선가 차이 요인별 분해
                  </span>
                  <span className="text-xs font-medium text-brand-on-surface-variant">
                    요인 분석
                  </span>
                </div>

                <div className="space-y-2.5 text-sm">
                  {/* Step 1 */}
                  <div className="p-3 rounded-lg bg-brand-surface border border-brand-outline flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-brand-on-surface text-sm">
                        ① 명목 총원가 차이
                      </div>
                      <div className="text-xs text-brand-on-surface-variant tabular-nums mt-0.5">
                        {fmtUsd(analysis.baseTotalUsd)} vs {fmtUsd(analysis.compTotalUsd)} ({scaleLabel})
                      </div>
                    </div>
                    <div className="text-right tabular-nums shrink-0">
                      <div className="text-base font-bold text-brand-on-surface">
                        {fmtSignedUsd(analysis.totalDiffUsd)} {scaleLabel}
                      </div>
                      <div className="text-xs text-brand-on-surface-variant">
                        {formatKrwEok(analysis.totalDiffUsd)}
                      </div>
                    </div>
                  </div>

                  {/* Step 2 */}
                  <div className="p-3 rounded-lg bg-brand-surface border border-brand-outline flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-brand-on-surface text-sm">
                        ② 장비 추가 · 사양 변경 요인
                      </div>
                      <div className="text-xs text-brand-on-surface-variant mt-0.5">
                        탑재 장비·스펙 변경 및 노트 산출분
                      </div>
                    </div>
                    <div className="text-right tabular-nums shrink-0">
                      <div className="text-base font-bold text-brand-on-surface">
                        {fmtSignedUsd(analysis.specAndEquipJustifiedUsd)} {scaleLabel}
                      </div>
                      <div className="text-xs text-brand-on-surface-variant">
                        {formatKrwEok(analysis.specAndEquipJustifiedUsd)}
                      </div>
                    </div>
                  </div>

                  {/* Step 3 */}
                  <div className="p-3 rounded-lg bg-brand-surface border border-brand-outline flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-brand-on-surface text-sm">
                        ③ 외자 비율 환율 변동 영향
                      </div>
                      <div className="text-xs text-brand-on-surface-variant mt-0.5">
                        외자 비중 × 환율차({baseProject.exchangeRate - compareProject.exchangeRate >= 0 ? `+${baseProject.exchangeRate - compareProject.exchangeRate}` : baseProject.exchangeRate - compareProject.exchangeRate}원/$)
                      </div>
                    </div>
                    <div className="text-right tabular-nums shrink-0">
                      <div className="text-base font-bold text-brand-on-surface">
                        {fmtSignedUsd(analysis.foreignFxImpactUsd)} {scaleLabel}
                      </div>
                      <div className="text-xs text-brand-on-surface-variant">
                        {formatKrwEok(analysis.foreignFxImpactUsd)}
                      </div>
                    </div>
                  </div>

                  {/* Step 4: 결론 */}
                  <div className="p-3.5 rounded-lg bg-brand-surface-high border border-brand-outline-variant flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-brand-on-surface text-sm">
                        ④ 보정 후 실질 건조원가 차이
                      </div>
                      <div className="text-xs text-brand-on-surface-variant mt-0.5">
                        명목 차이 ① - (장비·사양 ② + 환율 ③)
                      </div>
                    </div>
                    <div className="text-right tabular-nums shrink-0">
                      <div className="text-base font-bold text-brand-on-surface">
                        {fmtSignedUsd(analysis.netOperationalDiffUsd)} {scaleLabel}
                      </div>
                      <div className="text-xs text-brand-on-surface-variant">
                        {formatKrwEok(analysis.netOperationalDiffUsd)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-2.5 border-t border-brand-outline text-xs text-brand-on-surface-variant leading-relaxed">
                장비·사양 변경분과 환율 영향을 분리한 실질 건조원가 차이는{" "}
                <strong className="text-brand-on-surface font-bold tabular-nums">
                  {fmtSignedUsd(analysis.netOperationalDiffUsd)} {scaleLabel}
                </strong>{" "}
                수준입니다.
              </div>
            </div>

            {/* Column 2 (5칸): 주요 장비 추가 · 사양 변경 스토리보드 */}
            <div className="xl:col-span-5 rounded-xl bg-brand-surface-low border border-brand-outline p-4 flex flex-col justify-between space-y-3">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-outline pb-2.5 mb-3">
                  <span className="type-section-title font-bold text-brand-on-surface">
                    02. 주요 장비 추가 · 사양 변경 내역
                  </span>
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: "ALL", label: "전체" },
                        { id: "equip_add", label: "장비추가" },
                        { id: "spec_change", label: "사양변경" },
                        { id: "qty_price", label: "물량·단가" },
                        { id: "cost_saving", label: "원가절감" },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveCategoryFilter(tab.id)}
                        className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer transition-colors ${
                          activeCategoryFilter === tab.id
                            ? "bg-brand-surface-highest text-brand-on-surface border border-brand-outline-variant font-bold"
                            : "bg-brand-surface border border-brand-outline text-brand-on-surface-variant hover:text-brand-on-surface"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 사용자 등록 카드 + 시트 노트(추가/미반영) 통합 리스트 */}
                <div className="space-y-2.5 max-h-[290px] overflow-y-auto pr-1">
                  {visibleBriefingCards.map((card) => {
                    const meta =
                      CATEGORY_META[card.category] || CATEGORY_META.equip_add;
                    const relatedItem = costItems.find(
                      (ci) => ci.id === card.relatedItemId
                    );
                    return (
                      <div
                        key={card.id}
                        className={`p-3 rounded-lg bg-brand-surface border ${meta.borderTone} flex items-start justify-between gap-3`}
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded border text-xs font-bold ${meta.badgeTone}`}
                            >
                              {meta.label}
                            </span>
                            {relatedItem && (
                              <span className="text-xs font-medium text-brand-on-surface-variant">
                                [{relatedItem.label}]
                              </span>
                            )}
                            <span className="text-sm font-bold text-brand-on-surface truncate">
                              {card.title}
                            </span>
                          </div>
                          {card.description && (
                            <p className="text-xs text-brand-on-surface-variant leading-relaxed">
                              {card.description}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right tabular-nums">
                            <div className="text-sm font-bold text-brand-on-surface">
                              {fmtSignedUsd(card.impactUsd)} {scaleLabel}
                            </div>
                            <div className="text-xs text-brand-on-surface-variant">
                              {formatKrwEok(card.impactUsd)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteCard(card.id)}
                            className="p-1 rounded hover:bg-brand-surface-high text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer"
                            title="이 브리핑 카드 삭제"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {/* 시트 내 노트 산출내역(추가금액/미반영금액/기타금액) 자동 표시 */}
                  {activeCategoryFilter === "ALL" &&
                    analysis.extractedNoteSignals.map((sig) => (
                      <div
                        key={sig.id}
                        className="p-3 rounded-lg bg-brand-surface border border-brand-outline flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-brand-surface-high border border-brand-outline-variant text-xs font-bold text-brand-on-surface">
                              노트 · {sig.categoryLabel}
                            </span>
                            <span className="text-xs font-medium text-brand-on-surface-variant">
                              [{sig.itemLabel}]
                            </span>
                            <span className="text-sm font-bold text-brand-on-surface truncate">
                              {sig.title}
                            </span>
                          </div>
                          {sig.remark && (
                            <p className="text-xs text-brand-on-surface-variant mt-1">
                              {sig.remark}
                            </p>
                          )}
                        </div>
                        <div className="text-right tabular-nums shrink-0">
                          <div className="text-sm font-bold text-brand-on-surface">
                            {fmtSignedUsd(sig.amountUsd)} {scaleLabel}
                          </div>
                          <div className="text-xs text-brand-on-surface-variant">
                            {formatKrwEok(sig.amountUsd)}
                          </div>
                        </div>
                      </div>
                    ))}

                  {visibleBriefingCards.length === 0 &&
                    analysis.extractedNoteSignals.length === 0 && (
                      <div className="py-8 px-4 text-center rounded-lg bg-brand-surface border border-dashed border-brand-outline-variant space-y-2">
                        <p className="text-sm text-brand-on-surface font-semibold">
                          등록된 장비 추가 · 사양 변경 내역이 없습니다.
                        </p>
                        <p className="text-xs text-brand-on-surface-variant">
                          상단 [시트 차이 자동 추출] 또는 [장비·사양변경 등록] 버튼을 이용해 추가하세요.
                        </p>
                      </div>
                    )}
                </div>
              </div>

              <div className="pt-2.5 border-t border-brand-outline flex items-center justify-between text-xs text-brand-on-surface-variant">
                <span>장비 추가 및 사양 변경 핵심 항목 요약</span>
                <span className="tabular-nums font-bold text-brand-on-surface">
                  총 {visibleBriefingCards.length + analysis.extractedNoteSignals.length}건
                </span>
              </div>
            </div>

            {/* Column 3 (3칸): 비목별 주요 증감 & 외자 비율 요약 */}
            <div className="xl:col-span-3 rounded-xl bg-brand-surface-low border border-brand-outline p-4 flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center justify-between border-b border-brand-outline pb-2.5 mb-3">
                  <span className="type-section-title font-bold text-brand-on-surface">
                    03. 비목별 주요 증감
                  </span>
                  <span className="text-xs font-medium text-brand-on-surface-variant">
                    외자 비중 포함
                  </span>
                </div>

                <div className="space-y-2.5 max-h-[290px] overflow-y-auto pr-1">
                  {analysis.cellReasonSignals.map((sig) => (
                    <div
                      key={sig.itemId}
                      className="p-3 rounded-lg bg-brand-surface border border-brand-outline space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {sig.diffUsd >= 0 ? (
                            <TrendingUp className="w-4 h-4 text-brand-on-surface-variant shrink-0" />
                          ) : (
                            <TrendingDown className="w-4 h-4 text-brand-on-surface-variant shrink-0" />
                          )}
                          <span className="text-sm font-bold text-brand-on-surface truncate">
                            {sig.itemLabel}
                          </span>
                          <span className="text-xs text-brand-on-surface-variant tabular-nums shrink-0">
                            (외자 {sig.foreignPct}%)
                          </span>
                        </div>
                        <span className="text-sm font-bold text-brand-on-surface tabular-nums shrink-0">
                          {fmtSignedUsd(sig.diffUsd)} {scaleLabel}
                        </span>
                      </div>
                      <p className="text-xs text-brand-on-surface-variant line-clamp-2 leading-relaxed">
                        {sig.reason}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-2.5 border-t border-brand-outline text-xs text-brand-on-surface-variant">
                시트 셀 우클릭 시 증감 사유와 내·외자 비율을 편집할 수 있습니다.
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
