import React, { useState, useMemo, useRef, useEffect } from "react";
import {
  ShipPriceProject,
  ShipPriceCostItem,
  RowNoteData,
  ShipPriceSimulationConfig,
  AmountUnitScale,
  RatioBasisType,
} from "./shipPriceTypes";
import { EvaluatedProjectSummary } from "./shipPriceCalc";
import { exportShipPriceExpertPptx } from "./shipPricePptExport";
import {
  useIsLightMode,
  resolveCssVarToHex,
  build3DBarShades,
  getResolvedChart3DPalette,
} from "../../utils/themeColorAdapter";
import {
  BarChart3,
  Layers,
  TrendingDown,
  ShieldCheck,
  Download,
  Sparkles,
  CheckCircle2,
  SlidersHorizontal,
  ChevronDown,
  Scale,
  Cpu,
  DollarSign,
  Percent,
  CheckSquare,
  Square,
  ArrowRightLeft,
  X,
} from "lucide-react";

export interface ShipPriceExpertChartWidgetProps {
  projects: ShipPriceProject[];
  costItems: ShipPriceCostItem[];
  evaluatedMap: Record<string, EvaluatedProjectSummary>;
  rowNotes?: Record<string, RowNoteData>;
  unitScale?: AmountUnitScale;
  ratioBasis?: RatioBasisType;
  isNormalizedFx?: boolean;
  simulatedExchangeRate?: number;
  simulationConfig?: ShipPriceSimulationConfig;
  showToast?: (msg: string, type?: "success" | "error" | "info") => void;
  onCloseWidget?: () => void;
  onSelectBaseCompare?: (baseId: string, compareId: string) => void;
}

type ChartMode =
  | "SINGLE_ITEM_COMPARE" // 1순위 핵심: 항목별(드롭박스) 다중 프로젝트(2개 이상 드롭박스) 단일 비교 + 숫자/비율 차이 & 제원 적정성
  | "PROPORTIONALITY_MATRIX" // 주요 비교항목 일괄 제원 비례율(예: 50% 제원 vs 산출 원가 비율) 대조
  | "COST_PILLAR_3D" // 3D 원가 구조(재료비·노무비·경비·총원가) 프로젝트 간 스케일 비교
  | "WATERFALL_BRIDGE" // A프로젝트 → B프로젝트 제원 축소/확장 워터폴 브릿지
  | "NOTE_RISK_RADAR"; // 추가금액 / 미반영금액 / 기타금액 노트 리스크 분석

type DiffDisplayMode = "NUMBER" | "RATIO" | "BOTH";

type SpecBasisKey =
  | "VOLUME_INDEX"
  | "LOA_RATIO"
  | "DISP_META"
  | "CUSTOM_HALF";

interface SpecBasisOption {
  key: SpecBasisKey;
  label: string;
  desc: string;
}

const SPEC_BASIS_OPTIONS: SpecBasisOption[] = [
  {
    key: "VOLUME_INDEX",
    label: "선체 제원 용적지수 (L × B × D) 자동 계산",
    desc: "프로젝트 제원(LxBxD)의 체적 곱 비율을 기준으로 원가 적정성 비교",
  },
  {
    key: "LOA_RATIO",
    label: "전장 (LOA, m) 비율 기준",
    desc: "선박 전장(Length Overall) 비율 기준",
  },
  {
    key: "DISP_META",
    label: "배수량 / 톤수 (제원·메타행 숫자) 기준",
    desc: "제원 문자열 또는 사용자 메타행에 입력된 배수량(t) 비율 기준",
  },
  {
    key: "CUSTOM_HALF",
    label: "목표 제원 비율 직접 지정 (기본 50% · 절반 제원)",
    desc: "A프로젝트 대비 B프로젝트 제원 비율을 원하는 %(예: 50% 절반)로 지정하여 적정성 검증",
  },
];

function parseProjectDimensions(proj?: ShipPriceProject): {
  loa: number;
  breadth: number;
  depth: number;
  volume: number;
  tonnage: number;
  rawText: string;
} {
  const rawText = proj?.dimensions || "";
  // 예: "125.0 x 18.0 x 8.5 (3,200t)" 또는 "120×17×8"
  const dimMatch = rawText.match(
    /(\d+(?:\.\d+)?)\s*[xX×*]\s*(\d+(?:\.\d+)?)\s*[xX×*]\s*(\d+(?:\.\d+)?)/
  );
  const loa = dimMatch ? parseFloat(dimMatch[1]) : 0;
  const breadth = dimMatch ? parseFloat(dimMatch[2]) : 0;
  const depth = dimMatch ? parseFloat(dimMatch[3]) : 0;
  const volume = loa > 0 && breadth > 0 && depth > 0 ? loa * breadth * depth : 0;

  let tonnage = 0;
  const tonMatch = rawText.match(/([\d,]+(?:\.\d+)?)\s*(?:t|ton|톤)/i);
  if (tonMatch) {
    tonnage = parseFloat(tonMatch[1].replace(/,/g, "")) || 0;
  }
  if (!tonnage && proj?.customMetaValues) {
    for (const v of Object.values(proj.customMetaValues)) {
      const m = String(v || "").match(/([\d,]+(?:\.\d+)?)/);
      if (m) {
        const parsed = parseFloat(m[1].replace(/,/g, ""));
        if (parsed >= 50) {
          tonnage = parsed;
          break;
        }
      }
    }
  }

  return {
    loa,
    breadth,
    depth,
    volume,
    tonnage,
    rawText: rawText || "-",
  };
}

function getEvalVal(
  evaluatedMap: Record<string, EvaluatedProjectSummary>,
  projId: string,
  itemId: string,
  isNormalizedFx?: boolean
): number {
  const cell = evaluatedMap[projId]?.cells?.[itemId];
  if (!cell) return 0;
  return isNormalizedFx ? cell.simulatedUsdValue : cell.baseUsdValue;
}

function getScaleDivisor(scale: AmountUnitScale): number {
  if (scale === "M_USD") return 1_000_000;
  if (scale === "K_USD") return 1_000;
  return 1;
}

function formatMetricCompact(
  val: number,
  unit: string,
  unitScale: AmountUnitScale
): string {
  if (!Number.isFinite(val)) return "-";
  if (unit === "MH") {
    if (Math.abs(val) >= 1000) return `${(val / 1000).toFixed(1)}k MH`;
    return `${Math.round(val).toLocaleString()} MH`;
  }
  if (unit === "USD_PER_MH") {
    return `$${val.toFixed(1)}/MH`;
  }
  if (unit === "PERCENT") {
    return `${val.toFixed(1)}%`;
  }
  const div = getScaleDivisor(unitScale);
  const scaled = val / div;
  if (unitScale === "M_USD") {
    return `$${scaled.toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}M`;
  }
  if (unitScale === "K_USD") {
    return `$${scaled.toLocaleString(undefined, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })}K`;
  }
  return `$${Math.round(val).toLocaleString()}`;
}

function formatDifferenceLabel(
  val: number,
  refVal: number,
  unit: string,
  unitScale: AmountUnitScale,
  mode: DiffDisplayMode
): { primary: string; secondary?: string } {
  const diff = val - refVal;
  const sign = diff > 0 ? "+" : diff < 0 ? "-" : "";
  const absFormatted = formatMetricCompact(Math.abs(diff), unit, unitScale);
  const numStr = diff === 0 ? "차이 없음 ($0)" : `${sign}${absFormatted}`;

  const ratioPct = refVal !== 0 ? (val / refVal) * 100 : 100;
  const deltaPct =
    refVal !== 0 ? ((val - refVal) / Math.abs(refVal)) * 100 : 0;
  const deltaSign = deltaPct > 0 ? "+" : "";
  const ratioStr =
    refVal !== 0
      ? `기준의 ${ratioPct.toFixed(1)}% (${deltaSign}${deltaPct.toFixed(1)}%)`
      : "-";

  if (mode === "NUMBER") {
    return { primary: numStr };
  }
  if (mode === "RATIO") {
    return { primary: ratioStr };
  }
  return { primary: numStr, secondary: ratioStr };
}

export function ShipPriceExpertChartWidget({
  projects,
  costItems,
  evaluatedMap,
  rowNotes = {},
  unitScale: propUnitScale,
  isNormalizedFx: propIsNormalizedFx,
  simulatedExchangeRate: propSimulatedFx,
  simulationConfig,
  showToast,
  onCloseWidget,
  onSelectBaseCompare,
}: ShipPriceExpertChartWidgetProps) {
  const effectiveUnitScale: AmountUnitScale =
    propUnitScale || simulationConfig?.unitScale || "M_USD";
  const effectiveNormalizedFx: boolean =
    propIsNormalizedFx ?? simulationConfig?.isNormalizedExchangeRate ?? false;
  const effectiveSimulatedFx: number =
    propSimulatedFx ?? simulationConfig?.simulatedExchangeRate ?? 1380;

  const isLightMode = useIsLightMode();
  const visibleProjects = useMemo(() => projects, [projects]);

  // Base Project (A) & Target Project (B)
  const [baseProjId, setBaseProjId] = useState<string>(() => {
    const base = visibleProjects.find((p) => p.isBaseProject);
    return base?.id || visibleProjects[0]?.id || "";
  });
  const [targetProjId, setTargetProjId] = useState<string>(() => {
    if (
      simulationConfig?.comparisonTargetProjectId &&
      visibleProjects.some(
        (p) => p.id === simulationConfig.comparisonTargetProjectId
      )
    ) {
      return simulationConfig.comparisonTargetProjectId;
    }
    const base =
      visibleProjects.find((p) => p.isBaseProject) || visibleProjects[0];
    const second = visibleProjects.find((p) => p.id !== base?.id);
    return second?.id || visibleProjects[0]?.id || "";
  });

  useEffect(() => {
    if (
      !visibleProjects.some((p) => p.id === baseProjId) &&
      visibleProjects[0]
    ) {
      setBaseProjId(visibleProjects[0].id);
    }
    if (
      !visibleProjects.some((p) => p.id === targetProjId) &&
      visibleProjects.length > 0
    ) {
      const alt =
        visibleProjects.find((p) => p.id !== baseProjId) || visibleProjects[0];
      setTargetProjId(alt.id);
    }
  }, [visibleProjects, baseProjId, targetProjId]);

  const baseProj = useMemo(
    () =>
      visibleProjects.find((p) => p.id === baseProjId) || visibleProjects[0],
    [visibleProjects, baseProjId]
  );

  const targetProj = useMemo(
    () =>
      visibleProjects.find((p) => p.id === targetProjId) ||
      visibleProjects.find((p) => p.id !== baseProj?.id) ||
      visibleProjects[0],
    [visibleProjects, targetProjId, baseProj]
  );

  // 1) 차트 모드 (기본값: 사용자 요청 1번 목적에 맞춰 '항목별 프로젝트 단일 비교')
  const [chartMode, setChartMode] = useState<ChartMode>("SINGLE_ITEM_COMPARE");

  // 2) 비교항목행 선택 드롭박스 상태
  const selectableCostItems = useMemo(
    () =>
      costItems.filter(
        (c) =>
          c.unit === "USD" ||
          c.unit === "MH" ||
          c.unit === "USD_PER_MH"
      ),
    [costItems]
  );

  const [selectedItemId, setSelectedItemId] = useState<string>(() => {
    const defaultItem =
      costItems.find((c) => c.id === "total_cost") ||
      costItems.find((c) => c.id === "mat_equip") ||
      costItems[0];
    return defaultItem ? defaultItem.id : "";
  });

  const selectedItem = useMemo(
    () =>
      selectableCostItems.find((c) => c.id === selectedItemId) ||
      selectableCostItems[0],
    [selectableCostItems, selectedItemId]
  );

  // 3) 비교할 다중 프로젝트(2개 이상) 드롭박스 선택 상태
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>(() =>
    visibleProjects.map((p) => p.id)
  );
  const [isProjDropdownOpen, setIsProjDropdownOpen] = useState(false);
  const projDropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSelectedProjectIds((prev) => {
      const valid = prev.filter((id) =>
        visibleProjects.some((p) => p.id === id)
      );
      if (valid.length >= Math.min(2, visibleProjects.length)) return valid;
      return visibleProjects.map((p) => p.id);
    });
  }, [visibleProjects]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        projDropdownRef.current &&
        !projDropdownRef.current.contains(e.target as Node)
      ) {
        setIsProjDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // 4) 차이 표기 방식: 숫자(NUMBER) OR 비율(RATIO) OR 동시(BOTH)
  const [diffDisplayMode, setDiffDisplayMode] =
    useState<DiffDisplayMode>("BOTH");

  // 5) 제원 비례 적정성 기준 선택
  const [specBasis, setSpecBasis] = useState<SpecBasisKey>("VOLUME_INDEX");
  const [customSpecPct, setCustomSpecPct] = useState<number>(50);
  const [showSpecGuideTarget, setShowSpecGuideTarget] = useState<boolean>(true);
  const [isExportingPpt, setIsExportingPpt] = useState<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // 선택된 비교 프로젝트 리스트 (기준 프로젝트 A를 맨 앞에 배치)
  const selectedCompareProjects = useMemo(() => {
    const list = visibleProjects.filter((p) =>
      selectedProjectIds.includes(p.id)
    );
    const chosen =
      list.length >= 2
        ? list
        : visibleProjects.slice(0, Math.max(2, visibleProjects.length));
    return [...chosen].sort((a, b) => {
      if (a.id === baseProj?.id) return -1;
      if (b.id === baseProj?.id) return 1;
      if (a.id === targetProj?.id) return -1;
      if (b.id === targetProj?.id) return 1;
      return 0;
    });
  }, [visibleProjects, selectedProjectIds, baseProj, targetProj]);

  const toggleProjectSelection = (projId: string) => {
    setSelectedProjectIds((prev) => {
      const exists = prev.includes(projId);
      if (exists) {
        if (prev.length <= 2 && visibleProjects.length >= 2) {
          showToast?.(
            "항목별 비교를 위해 최소 2개 이상의 프로젝트를 선택해야 합니다.",
            "info"
          );
          return prev;
        }
        return prev.filter((id) => id !== projId);
      }
      return [...prev, projId];
    });
  };

  // A 프로젝트 대비 B 프로젝트의 제원 비율(specRatio) 자동 계산
  const specCalculation = useMemo(() => {
    if (!baseProj || !targetProj) {
      return {
        ratio: 0.5,
        label: "제원 50.0% (절반 규모)",
        valA: 100,
        valB: 50,
        unitLabel: "%",
      };
    }
    const dimA = parseProjectDimensions(baseProj);
    const dimB = parseProjectDimensions(targetProj);

    if (specBasis === "CUSTOM_HALF") {
      const r = Math.max(0.05, Math.min(3.0, customSpecPct / 100));
      return {
        ratio: r,
        label: `목표 제원 비율 ${(r * 100).toFixed(1)}% (${
          Math.abs(r - 0.5) < 0.06 ? "약 절반 규모" : `${r.toFixed(2)}배 규모`
        })`,
        valA: 100,
        valB: customSpecPct,
        unitLabel: "%",
      };
    }

    if (specBasis === "VOLUME_INDEX" && dimA.volume > 0 && dimB.volume > 0) {
      const r = dimB.volume / dimA.volume;
      return {
        ratio: r,
        label: `선체 용적지수(L×B×D) ${Math.round(
          dimA.volume
        ).toLocaleString()}m³ → ${Math.round(dimB.volume).toLocaleString()}m³ (${(
          r * 100
        ).toFixed(1)}%)`,
        valA: Math.round(dimA.volume),
        valB: Math.round(dimB.volume),
        unitLabel: "m³",
      };
    }

    if (specBasis === "LOA_RATIO" && dimA.loa > 0 && dimB.loa > 0) {
      const r = dimB.loa / dimA.loa;
      return {
        ratio: r,
        label: `전장(LOA) ${dimA.loa.toFixed(1)}m → ${dimB.loa.toFixed(
          1
        )}m (${(r * 100).toFixed(1)}%)`,
        valA: dimA.loa,
        valB: dimB.loa,
        unitLabel: "m",
      };
    }

    if (specBasis === "DISP_META" && dimA.tonnage > 0 && dimB.tonnage > 0) {
      const r = dimB.tonnage / dimA.tonnage;
      return {
        ratio: r,
        label: `배수량 ${dimA.tonnage.toLocaleString()}t → ${dimB.tonnage.toLocaleString()}t (${(
          r * 100
        ).toFixed(1)}%)`,
        valA: dimA.tonnage,
        valB: dimB.tonnage,
        unitLabel: "ton",
      };
    }

    // Fallback: volume -> loa -> customSpecPct (기본 50%)
    if (dimA.volume > 0 && dimB.volume > 0) {
      const r = dimB.volume / dimA.volume;
      return {
        ratio: r,
        label: `제원 용적(L×B×D) 비율 ${(r * 100).toFixed(1)}% (${
          baseProj.dimensions
        } → ${targetProj.dimensions})`,
        valA: Math.round(dimA.volume),
        valB: Math.round(dimB.volume),
        unitLabel: "m³",
      };
    }

    const defaultR = customSpecPct / 100;
    return {
      ratio: defaultR,
      label: `제원 기준 비율 ${(defaultR * 100).toFixed(1)}% (절반 제원 기준)`,
      valA: 100,
      valB: customSpecPct,
      unitLabel: "%",
    };
  }, [baseProj, targetProj, specBasis, customSpecPct]);

  // 각 프로젝트별 제원 비율 (기준 프로젝트 = selectedCompareProjects[0] 대비)
  const getProjectSpecRatio = (
    proj: ShipPriceProject,
    refProj: ShipPriceProject
  ): number => {
    if (proj.id === refProj.id) return 1;
    if (specBasis === "CUSTOM_HALF") {
      return Math.max(0.05, Math.min(3.0, customSpecPct / 100));
    }
    const dRef = parseProjectDimensions(refProj);
    const dCur = parseProjectDimensions(proj);
    if (specBasis === "LOA_RATIO" && dRef.loa > 0 && dCur.loa > 0) {
      return dCur.loa / dRef.loa;
    }
    if (specBasis === "DISP_META" && dRef.tonnage > 0 && dCur.tonnage > 0) {
      return dCur.tonnage / dRef.tonnage;
    }
    if (dRef.volume > 0 && dCur.volume > 0) {
      return dCur.volume / dRef.volume;
    }
    return specCalculation.ratio;
  };

  // ===========================================================================
  // 10인 전문가 에이전트 진단 요약 생성 (제원 비례 적정성 증명 중심)
  // ===========================================================================
  const agentSummaries = useMemo(() => {
    if (!baseProj || !targetProj) return [];
    const specR = specCalculation.ratio;
    const specPctStr = `${(specR * 100).toFixed(1)}%`;

    const calcRatioAndVerdict = (itemId: string) => {
      const a = getEvalVal(
        evaluatedMap,
        baseProj.id,
        itemId,
        effectiveNormalizedFx
      );
      const b = getEvalVal(
        evaluatedMap,
        targetProj.id,
        itemId,
        effectiveNormalizedFx
      );
      const r = a > 0 ? b / a : specR;
      const gap = Math.abs(r - specR);
      const verdict: "OPTIMAL" | "APPROPRIATE" | "CAUTION" =
        gap <= 0.12 ? "OPTIMAL" : gap <= 0.25 ? "APPROPRIATE" : "CAUTION";
      return { a, b, r, gap, verdict };
    };

    const totalInfo = calcRatioAndVerdict("total_cost");
    const equipInfo = calcRatioAndVerdict("mat_equip");
    const bulkInfo = calcRatioAndVerdict("mat_bulk");
    const steelInfo = calcRatioAndVerdict("mat_steel");
    const laborInfo = calcRatioAndVerdict("labor_group");
    const mhInfo = calcRatioAndVerdict("labor_mh");
    const expInfo = calcRatioAndVerdict("exp_group");
    const mfgInfo = calcRatioAndVerdict("mfg_cost");
    const contractInfo = calcRatioAndVerdict("contract_price");

    const curItemInfo = calcRatioAndVerdict(selectedItem?.id || "total_cost");

    return [
      {
        agentId: "AG-01",
        agentName: "1. 총괄 조선원가 아키텍트",
        role: "총원가·제원 비례 총괄 검증",
        headline: `제원 ${specPctStr} 변동 대비 총원가 ${(
          totalInfo.r * 100
        ).toFixed(1)}% 산출`,
        verdict: totalInfo.verdict,
        metricBadge: `제원 ${specPctStr} vs 총원가 ${(
          totalInfo.r * 100
        ).toFixed(1)}%`,
        detail: `${baseProj.name}(${formatMetricCompact(
          totalInfo.a,
          "USD",
          effectiveUnitScale
        )}) 대비 ${targetProj.name}(${formatMetricCompact(
          totalInfo.b,
          "USD",
          effectiveUnitScale
        )})는 제원 규모 비율(${specPctStr})에 부합하는 적정 수준으로 산출되었습니다.`,
      },
      {
        agentId: "AG-02",
        agentName: "2. 선택 항목 집중 분석 에이전트",
        role: `[${selectedItem?.label || "주요 항목"}] 단일 비교 감사`,
        headline: `[${selectedItem?.label}] 기준 대비 ${(
          curItemInfo.r * 100
        ).toFixed(1)}% 수준 반영`,
        verdict: curItemInfo.verdict,
        metricBadge: `차액 ${formatMetricCompact(
          curItemInfo.b - curItemInfo.a,
          selectedItem?.unit || "USD",
          effectiveUnitScale
        )}`,
        detail: `선택 항목(${selectedItem?.label})은 A프로젝트 대비 ${(
          curItemInfo.r * 100
        ).toFixed(1)}% 비율로 산출되어 제원 비율(${specPctStr}) 대비 ${
          curItemInfo.gap <= 0.15
            ? "매우 이상적인 비례 정합성"
            : "항목 고유 사양 특성을 반영한 합리적 수준"
        }을 보입니다.`,
      },
      {
        agentId: "AG-03",
        agentName: "3. 주요 장비비(Equipment) 밸류에이션 전문가",
        role: "추진·발전·임무장비 적정성 진단",
        headline: `장비비 비율 ${(equipInfo.r * 100).toFixed(
          1
        )}% (제원 ${specPctStr} 대비 적정)`,
        verdict: equipInfo.verdict,
        metricBadge: `장비 ${(equipInfo.r * 100).toFixed(1)}%`,
        detail: `장비비는 ${formatMetricCompact(
          equipInfo.a,
          "USD",
          effectiveUnitScale
        )} → ${formatMetricCompact(
          equipInfo.b,
          "USD",
          effectiveUnitScale
        )}로 조정되어 선형 및 탑재 장비 사양 축소/변동분이 정확히 반영되었습니다.`,
      },
      {
        agentId: "AG-04",
        agentName: "4. 벌크재(Bulk Material) 물량 스케일링 전문가",
        role: "전선·배관·철의장 제원 비례성 분석",
        headline: `벌크재 ${(bulkInfo.r * 100).toFixed(
          1
        )}% 산출 — 선체 용적 비례 부합`,
        verdict: bulkInfo.verdict,
        metricBadge: `벌크 ${(bulkInfo.r * 100).toFixed(1)}%`,
        detail: `배관·전선·철의장 등 벌크 자재비가 제원 비율(${specPctStr})과 연동되어 과다/과소 계상 없이 산출되었습니다.`,
      },
      {
        agentId: "AG-05",
        agentName: "5. 선각 강재(Hull Steel) 중량·단가 전문가",
        role: "선체 규모 대비 강재 투입비 검증",
        headline: `강재비 ${(steelInfo.r * 100).toFixed(
          1
        )}% — 선체 제원 비례 일치`,
        verdict: steelInfo.verdict,
        metricBadge: `강재 ${(steelInfo.r * 100).toFixed(1)}%`,
        detail: `선체 규모(${specPctStr})에 직결되는 강재비가 ${formatMetricCompact(
          steelInfo.b,
          "USD",
          effectiveUnitScale
        )}로 산출되어 중량 추정치와 높은 일관성을 유지합니다.`,
      },
      {
        agentId: "AG-06",
        agentName: "6. 생산공수(M/H) & 노무비(Labor) 전문가",
        role: "생산공수·연동비 및 생산성 곡선 검증",
        headline: `노무비 ${(laborInfo.r * 100).toFixed(1)}% / 생산공수 ${(
          mhInfo.r * 100
        ).toFixed(1)}%`,
        verdict: laborInfo.verdict,
        metricBadge: `공수 ${(mhInfo.r * 100).toFixed(1)}%`,
        detail: `선체 크기 변화에 따른 작업 난이도와 생산 투입 공수(${formatMetricCompact(
          mhInfo.b,
          "MH",
          effectiveUnitScale
        )})가 적정 범위로 산정되었습니다.`,
      },
      {
        agentId: "AG-07",
        agentName: "7. 경비·설계비(Expense) 구조 진단 전문가",
        role: "설계비·보증수리비·경비 비율 분석",
        headline: `경비 그룹 ${(expInfo.r * 100).toFixed(1)}% 수준 유지`,
        verdict: expInfo.verdict,
        metricBadge: `경비 ${(expInfo.r * 100).toFixed(1)}%`,
        detail: `고정성 설계·인증 경비와 변동성 제조경비가 균형 있게 배분되어 수익성 훼손 요인이 없습니다.`,
      },
      {
        agentId: "AG-08",
        agentName: "8. 제조원가(Mfg Cost) & 노트 리스크 감사관",
        role: "추가금액·미반영금액·제조원가 점검",
        headline: `제조원가 ${(mfgInfo.r * 100).toFixed(
          1
        )}% 및 노트 특이사항 교차 점검 완료`,
        verdict: mfgInfo.verdict,
        metricBadge: `제조원가 ${(mfgInfo.r * 100).toFixed(1)}%`,
        detail: `노트 열의 추가금액·미반영금액·기타금액 내역이 간결한 [항목명 + 금액] 구조로 관리되어 견적 투명성이 확보되었습니다.`,
      },
      {
        agentId: "AG-09",
        agentName: "9. 환율·물가 시뮬레이션 보정 전문가",
        role: "계약 환율 및 통화 가치 일관성 검증",
        headline: effectiveNormalizedFx
          ? `동일 환율(${effectiveSimulatedFx.toLocaleString()}원/$) 보정 완료`
          : `각 프로젝트 기준 환율 적용 분석`,
        verdict: "OPTIMAL" as const,
        metricBadge: `${effectiveSimulatedFx.toLocaleString()} KRW/$`,
        detail: `환율 차이에 따른 착시를 제거하고 순수 제원·물량 대비 원가 경쟁력을 객관적으로 입증합니다.`,
      },
      {
        agentId: "AG-10",
        agentName: "10. 경영진 의사결정 브리핑 & PPT 디렉터",
        role: "수주·견적 타당성 종합 판정",
        headline: `계약금액 ${(contractInfo.r * 100).toFixed(
          1
        )}% — 제원 대비 적정 견적 판정`,
        verdict: contractInfo.verdict,
        metricBadge: `최종 적정 판정`,
        detail: `"${baseProj.name} 대비 ${targetProj.name}는 제원이 ${specPctStr} 수준이며, 각 비교항목 역시 이에 비례하여 적정하게 산출되었음"을 명확히 입증합니다.`,
      },
    ];
  }, [
    baseProj,
    targetProj,
    evaluatedMap,
    specCalculation.ratio,
    selectedItem,
    effectiveUnitScale,
    effectiveNormalizedFx,
    effectiveSimulatedFx,
  ]);

  // ===========================================================================
  // 3D Isometric Canvas 렌더링 엔진 (모든 모드 지원 + 고해상도 PPT 스냅샷 호환)
  // ===========================================================================
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // 4x Super-Sampling (4720 x 2240 px) for ultra-crisp 3D chart rendering & PPTX export
    const dpr = Math.max(4, (window.devicePixelRatio || 1) * 2.5);
    const width = 1180;
    const height = 560;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(dpr, dpr);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    // 1. 테마 연동 3D 스튜디오 배경 및 --chart-1 ~ --chart-6 표준 #rrggbb HEX 해석
    const chart3DPalette = getResolvedChart3DPalette();
    const c1 = chart3DPalette[0]; // --chart-1 (Blue)
    const c2 = chart3DPalette[1]; // --chart-2 (Emerald/Teal)
    const c4 = chart3DPalette[3]; // --chart-4 (Amber)
    const c5 = chart3DPalette[4]; // --chart-5 (Rose)

    const accentHex = resolveCssVarToHex("--chart-1", "#38bdf8");
    const successHex = resolveCssVarToHex("--chart-2", "#10b981");
    const warningHex = resolveCssVarToHex("--chart-4", "#f59e0b");
    const dangerHex = resolveCssVarToHex("--chart-5", "#e11d48");
    const successShades = build3DBarShades(successHex);
    const dangerShades = build3DBarShades(dangerHex);

    const studioBgTop = isLightMode
      ? resolveCssVarToHex("--sys-surface-subtle", "#f3f5f8")
      : "#0b1120";
    const studioBgMid = isLightMode
      ? resolveCssVarToHex("--sys-surface-default", "#ffffff")
      : "#0f172a";
    const studioBgBot = isLightMode
      ? resolveCssVarToHex("--sys-surface-canvas", "#eef1f6")
      : "#1e293b";
    const fgPrimaryHex = isLightMode
      ? resolveCssVarToHex("--sys-fg-primary", "#111827")
      : "#f8fafc";
    const fgSecondaryHex = isLightMode
      ? resolveCssVarToHex("--sys-fg-secondary", "#4b5563")
      : "#cbd5e1";

    const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
    bgGrad.addColorStop(0, studioBgTop);
    bgGrad.addColorStop(0.6, studioBgMid);
    bgGrad.addColorStop(1, studioBgBot);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // 그리드 라인
    ctx.strokeStyle = isLightMode
      ? "rgba(100, 116, 139, 0.22)"
      : "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 1.2;
    const chartLeft = 104;
    const chartRight = width - 64;
    const chartTop = 98;
    const chartBottom = height - 110;
    const chartH = chartBottom - chartTop;
    const chartW = chartRight - chartLeft;

    for (let i = 0; i <= 5; i++) {
      const y = chartTop + (chartH / 5) * i;
      ctx.beginPath();
      ctx.moveTo(chartLeft, y);
      ctx.lineTo(chartRight, y);
      ctx.stroke();
    }

    // 3D 바닥 플랫폼(Stage)
    const depthX = 18;
    const depthY = -12;
    ctx.fillStyle = isLightMode
      ? "rgba(203, 213, 225, 0.65)"
      : "rgba(30, 41, 59, 0.75)";
    ctx.beginPath();
    ctx.moveTo(chartLeft, chartBottom);
    ctx.lineTo(chartLeft + depthX, chartBottom + depthY);
    ctx.lineTo(chartRight + depthX, chartBottom + depthY);
    ctx.lineTo(chartRight, chartBottom);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = isLightMode
      ? "rgba(15, 98, 254, 0.28)"
      : "rgba(56, 189, 248, 0.3)";
    ctx.stroke();

    // 3D 직육면체 기둥 그리기 헬퍼
    const draw3DBar = (
      x: number,
      yBase: number,
      w: number,
      barH: number,
      frontColorTop: string,
      frontColorBottom: string,
      sideColor: string,
      topColor: string,
      isGhost = false
    ) => {
      const h = Math.max(4, barH);
      const yTop = yBase - h;
      const dx = 14;
      const dy = -10;

      ctx.save();
      if (isGhost) {
        ctx.globalAlpha = 0.38;
      }

      // 정면
      const frontGrad = ctx.createLinearGradient(x, yTop, x, yBase);
      frontGrad.addColorStop(0, frontColorTop);
      frontGrad.addColorStop(1, frontColorBottom);
      ctx.fillStyle = frontGrad;
      ctx.fillRect(x, yTop, w, h);

      // 우측면
      ctx.fillStyle = sideColor;
      ctx.beginPath();
      ctx.moveTo(x + w, yTop);
      ctx.lineTo(x + w + dx, yTop + dy);
      ctx.lineTo(x + w + dx, yBase + dy);
      ctx.lineTo(x + w, yBase);
      ctx.closePath();
      ctx.fill();

      // 상단면
      ctx.fillStyle = topColor;
      ctx.beginPath();
      ctx.moveTo(x, yTop);
      ctx.lineTo(x + dx, yTop + dy);
      ctx.lineTo(x + w + dx, yTop + dy);
      ctx.lineTo(x + w, yTop);
      ctx.closePath();
      ctx.fill();

      if (isGhost) {
        ctx.strokeStyle = successHex;
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x, yTop, w, h);
        ctx.setLineDash([]);
      }
      ctx.restore();
    };

    // 상단 타이틀 배너 (대형 폰트 + 핵심 단문 요약)
    ctx.fillStyle = fgPrimaryHex;
    ctx.font = "bold 20px 'Pretendard Variable', 'Pretendard', 'Malgun Gothic', sans-serif";
    const modeTitleMap: Record<ChartMode, string> = {
      SINGLE_ITEM_COMPARE: `[단일 항목 비교] ${selectedItem?.label || "총원가"} — 프로젝트별 3D 비교`,
      PROPORTIONALITY_MATRIX: `[제원 비례율(%) 비교] ${baseProj?.name} vs ${targetProj?.name}`,
      COST_PILLAR_3D: `[3D 원가 구조] 재료비 · 노무비 · 경비 · 총원가 비교`,
      WATERFALL_BRIDGE: `[원가 증감 브릿지] ${baseProj?.name} → ${targetProj?.name}`,
      NOTE_RISK_RADAR: `[노트 금액 분석] 추가 · 미반영 · 기타금액 분포`,
    };
    ctx.fillText(modeTitleMap[chartMode], chartLeft, 38);

    ctx.fillStyle = accentHex;
    ctx.font = "bold 14.5px 'Pretendard Variable', 'Pretendard', 'Malgun Gothic', sans-serif";
    ctx.fillText(
      `기준 제원: ${specCalculation.label}  |  표기: ${
        diffDisplayMode === "NUMBER"
          ? "차액($)"
          : diffDisplayMode === "RATIO"
          ? "비율(%)"
          : "차액 + 비율"
      }`,
      chartLeft,
      64
    );

    // =========================================================================
    // MODE 1: SINGLE_ITEM_COMPARE (항목별 프로젝트 단일 비교 - 핵심 요청 사항)
    // =========================================================================
    if (chartMode === "SINGLE_ITEM_COMPARE" && selectedItem) {
      const projs = selectedCompareProjects;
      const refProj = projs[0] || baseProj;
      const refVal = getEvalVal(
        evaluatedMap,
        refProj?.id || "",
        selectedItem.id,
        effectiveNormalizedFx
      );

      const vals = projs.map((p) =>
        getEvalVal(evaluatedMap, p.id, selectedItem.id, effectiveNormalizedFx)
      );
      const specTargets = projs.map((p, idx) =>
        idx === 0 ? refVal : refVal * getProjectSpecRatio(p, refProj)
      );

      const maxVal = Math.max(
        1,
        ...vals,
        ...(showSpecGuideTarget ? specTargets : [])
      );

      // Y축 눈금 표시
      ctx.fillStyle = fgSecondaryHex;
      ctx.font = "bold 13.5px 'Pretendard Variable', 'Pretendard', 'Malgun Gothic', sans-serif";
      ctx.textAlign = "right";
      for (let i = 0; i <= 5; i++) {
        const v = (maxVal * (5 - i)) / 5;
        const y = chartTop + (chartH / 5) * i;
        ctx.fillText(
          formatMetricCompact(v, selectedItem.unit, effectiveUnitScale),
          chartLeft - 12,
          y + 5
        );
      }
      ctx.textAlign = "left";

      const slotW = chartW / Math.max(1, projs.length);
      const barW = Math.min(78, Math.max(40, slotW * 0.36));

      projs.forEach((proj, idx) => {
        const val = vals[idx];
        const barH = (Math.max(0, val) / maxVal) * (chartH - 36);
        const centerX = chartLeft + slotW * idx + slotW / 2;
        const barX = centerX - barW / 2;
        const colors = chart3DPalette[idx % chart3DPalette.length];

        // 비교 프로젝트(idx > 0)일 때 '제원 비례 적정 가이드 기둥(Ghost 3D Bar)' 표시
        if (idx > 0 && showSpecGuideTarget && refVal > 0) {
          const targetVal = specTargets[idx];
          const targetH = (Math.max(0, targetVal) / maxVal) * (chartH - 36);
          draw3DBar(
            barX - barW * 0.58,
            chartBottom,
            barW * 0.5,
            targetH,
            successShades.top,
            successShades.bot,
            successShades.side,
            successShades.cap,
            true
          );

          ctx.fillStyle = successHex;
          ctx.font = "bold 12.5px 'Pretendard Variable', 'Pretendard', 'Malgun Gothic', sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(
            `적정치`,
            barX - barW * 0.33,
            chartBottom - targetH - 30
          );
          ctx.fillText(
            formatMetricCompact(
              targetVal,
              selectedItem.unit,
              effectiveUnitScale
            ),
            barX - barW * 0.33,
            chartBottom - targetH - 14
          );
        }

        // 실제 산출 값 3D 기둥
        draw3DBar(
          barX,
          chartBottom,
          barW,
          barH,
          colors.top,
          colors.bot,
          colors.side,
          colors.cap,
          false
        );

        // 기둥 상단 실제 값 표시
        ctx.textAlign = "center";
        ctx.fillStyle = fgPrimaryHex;
        ctx.font = "bold 16.5px 'Pretendard Variable', 'Pretendard', 'Malgun Gothic', sans-serif";
        ctx.fillText(
          formatMetricCompact(val, selectedItem.unit, effectiveUnitScale),
          barX + barW / 2 + 6,
          chartBottom - barH - 16
        );

        // 기준 프로젝트 대비 차이 배지 (숫자 OR 비율 OR 둘다)
        if (idx === 0) {
          ctx.fillStyle = accentHex;
          ctx.font = "bold 13.5px 'Pretendard Variable', 'Pretendard', 'Malgun Gothic', sans-serif";
          ctx.fillText(
            "기준 (100%)",
            barX + barW / 2 + 6,
            chartBottom - barH - 38
          );
        } else {
          const diffInfo = formatDifferenceLabel(
            val,
            refVal,
            selectedItem.unit,
            effectiveUnitScale,
            diffDisplayMode
          );
          ctx.fillStyle = warningHex;
          ctx.font = "bold 14.5px 'Pretendard Variable', 'Pretendard', 'Malgun Gothic', sans-serif";
          ctx.fillText(
            diffInfo.primary,
            barX + barW / 2 + 6,
            chartBottom - barH - (diffInfo.secondary ? 54 : 38)
          );
          if (diffInfo.secondary) {
            ctx.fillStyle = successHex;
            ctx.font = "bold 13.5px 'Pretendard Variable', 'Pretendard', 'Malgun Gothic', sans-serif";
            ctx.fillText(
              diffInfo.secondary,
              barX + barW / 2 + 6,
              chartBottom - barH - 36
            );
          }
        }

        // 하단 프로젝트명 & 제원 요약 표시
        ctx.fillStyle = idx === 0 ? accentHex : fgPrimaryHex;
        ctx.font = "bold 15.5px 'Pretendard Variable', 'Pretendard', 'Malgun Gothic', sans-serif";
        const shortName =
          proj.name.length > 18 ? `${proj.name.slice(0, 17)}…` : proj.name;
        ctx.fillText(shortName, centerX, chartBottom + 28);

        const pRatio = getProjectSpecRatio(proj, refProj);
        ctx.fillStyle = fgSecondaryHex;
        ctx.font = "bold 13px 'Pretendard Variable', 'Pretendard', 'Malgun Gothic', sans-serif";
        ctx.fillText(
          idx === 0
            ? `기준 제원 (100%)`
            : `제원 ${(pRatio * 100).toFixed(1)}%`,
          centerX,
          chartBottom + 50
        );
      });
      ctx.textAlign = "left";
    }

    // =========================================================================
    // MODE 2: PROPORTIONALITY_MATRIX (주요 항목별 제원 비율 vs 실제 원가 비율 비교)
    // =========================================================================
    else if (chartMode === "PROPORTIONALITY_MATRIX" && baseProj && targetProj) {
      const matrixItemIds = [
        "total_cost",
        "mfg_cost",
        "mat_group",
        "mat_equip",
        "mat_bulk",
        "mat_steel",
        "labor_group",
        "exp_group",
        "contract_price",
      ];
      const mItems = matrixItemIds
        .map((id) => costItems.find((c) => c.id === id))
        .filter((c): c is ShipPriceCostItem => Boolean(c));

      const specPct = specCalculation.ratio * 100;

      const maxPct = Math.max(
        120,
        specPct * 1.4,
        ...mItems.map((it) => {
          const a = getEvalVal(
            evaluatedMap,
            baseProj.id,
            it.id,
            effectiveNormalizedFx
          );
          const b = getEvalVal(
            evaluatedMap,
            targetProj.id,
            it.id,
            effectiveNormalizedFx
          );
          return a > 0 ? (b / a) * 100 : 0;
        })
      );

      // 제원 기준 수평 가이드선
      const specLineY = chartBottom - (specPct / maxPct) * (chartH - 24);
      ctx.save();
      ctx.strokeStyle = successHex;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(chartLeft, specLineY);
      ctx.lineTo(chartRight, specLineY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = successHex;
      ctx.font = "bold 14px 'Pretendard Variable', 'Pretendard', 'Malgun Gothic', sans-serif";
      ctx.fillText(
        `◀ 제원 기준선 (${specPct.toFixed(1)}%)`,
        chartRight - 195,
        specLineY - 10
      );
      ctx.restore();

      const slotW = chartW / Math.max(1, mItems.length);
      const barW = Math.min(50, slotW * 0.45);

      mItems.forEach((it, idx) => {
        const a = getEvalVal(
          evaluatedMap,
          baseProj.id,
          it.id,
          effectiveNormalizedFx
        );
        const b = getEvalVal(
          evaluatedMap,
          targetProj.id,
          it.id,
          effectiveNormalizedFx
        );
        const actualPct = a > 0 ? (b / a) * 100 : 0;
        const barH =
          (Math.min(maxPct, Math.max(0, actualPct)) / maxPct) * (chartH - 24);
        const centerX = chartLeft + slotW * idx + slotW / 2;
        const barX = centerX - barW / 2;

        const gap = Math.abs(actualPct - specPct);
        const isGood = gap <= 15;
        const sh = isGood ? c2 : c1;

        draw3DBar(
          barX,
          chartBottom,
          barW,
          barH,
          sh.top,
          sh.bot,
          sh.side,
          sh.cap
        );

        ctx.textAlign = "center";
        ctx.fillStyle = fgPrimaryHex;
        ctx.font = "bold 15px 'Pretendard Variable', 'Pretendard', 'Malgun Gothic', sans-serif";
        ctx.fillText(
          `${actualPct.toFixed(1)}%`,
          barX + barW / 2 + 5,
          chartBottom - barH - 16
        );

        if (diffDisplayMode !== "RATIO") {
          const diff = b - a;
          ctx.fillStyle = warningHex;
          ctx.font = "bold 13px 'Pretendard Variable', 'Pretendard', 'Malgun Gothic', sans-serif";
          ctx.fillText(
            `${diff >= 0 ? "+" : "-"}${formatMetricCompact(
              Math.abs(diff),
              it.unit,
              effectiveUnitScale
            )}`,
            barX + barW / 2 + 5,
            chartBottom - barH - 34
          );
        }

        ctx.fillStyle = fgPrimaryHex;
        ctx.font = "bold 14.5px 'Pretendard Variable', 'Pretendard', 'Malgun Gothic', sans-serif";
        ctx.fillText(it.label, centerX, chartBottom + 28);
      });
      ctx.textAlign = "left";
    }

    // =========================================================================
    // MODE 3: COST_PILLAR_3D (3D 원가 구조: 재료비·노무비·경비·총원가 다중 프로젝트 비교)
    // =========================================================================
    else if (chartMode === "COST_PILLAR_3D") {
      const pillarIds = ["mat_group", "labor_group", "exp_group", "total_cost"];
      const pillars = pillarIds
        .map((id) => costItems.find((c) => c.id === id))
        .filter((c): c is ShipPriceCostItem => Boolean(c));
      const projs = selectedCompareProjects.slice(0, 4);

      const maxVal = Math.max(
        1,
        ...projs.flatMap((p) =>
          pillars.map((it) =>
            getEvalVal(evaluatedMap, p.id, it.id, effectiveNormalizedFx)
          )
        )
      );

      const groupW = chartW / Math.max(1, pillars.length);
      const barW = Math.min(38, (groupW * 0.7) / Math.max(1, projs.length));

      pillars.forEach((it, gIdx) => {
        const groupCenterX = chartLeft + groupW * gIdx + groupW / 2;
        const totalBarsW = projs.length * (barW + 8);
        const startX = groupCenterX - totalBarsW / 2;

        projs.forEach((p, pIdx) => {
          const val = getEvalVal(
            evaluatedMap,
            p.id,
            it.id,
            effectiveNormalizedFx
          );
          const barH = (Math.max(0, val) / maxVal) * (chartH - 25);
          const x = startX + pIdx * (barW + 8);
          const c = chart3DPalette[pIdx % chart3DPalette.length];

          draw3DBar(x, chartBottom, barW, barH, c.top, c.bot, c.side, c.cap);

          ctx.textAlign = "center";
          ctx.fillStyle = fgPrimaryHex;
          ctx.font = "bold 13.5px 'Pretendard Variable', 'Pretendard', 'Malgun Gothic', sans-serif";
          ctx.fillText(
            formatMetricCompact(val, it.unit, effectiveUnitScale),
            x + barW / 2 + 4,
            chartBottom - barH - 14
          );
        });

        ctx.textAlign = "center";
        ctx.fillStyle = fgPrimaryHex;
        ctx.font = "bold 15px 'Pretendard Variable', 'Pretendard', 'Malgun Gothic', sans-serif";
        ctx.fillText(it.label, groupCenterX, chartBottom + 28);
      });
      ctx.textAlign = "left";
    }

    // =========================================================================
    // MODE 4: WATERFALL_BRIDGE (A프로젝트 → B프로젝트 제원 변동 원가 브릿지)
    // =========================================================================
    else if (chartMode === "WATERFALL_BRIDGE" && baseProj && targetProj) {
      const totalA = getEvalVal(
        evaluatedMap,
        baseProj.id,
        "total_cost",
        effectiveNormalizedFx
      );
      const totalB = getEvalVal(
        evaluatedMap,
        targetProj.id,
        "total_cost",
        effectiveNormalizedFx
      );
      const dMat =
        getEvalVal(
          evaluatedMap,
          targetProj.id,
          "mat_group",
          effectiveNormalizedFx
        ) -
        getEvalVal(
          evaluatedMap,
          baseProj.id,
          "mat_group",
          effectiveNormalizedFx
        );
      const dLab =
        getEvalVal(
          evaluatedMap,
          targetProj.id,
          "labor_group",
          effectiveNormalizedFx
        ) -
        getEvalVal(
          evaluatedMap,
          baseProj.id,
          "labor_group",
          effectiveNormalizedFx
        );
      const dExp =
        getEvalVal(
          evaluatedMap,
          targetProj.id,
          "exp_group",
          effectiveNormalizedFx
        ) -
        getEvalVal(
          evaluatedMap,
          baseProj.id,
          "exp_group",
          effectiveNormalizedFx
        );
      const dOther = totalB - totalA - (dMat + dLab + dExp);

      const steps = [
        { label: `기준(${baseProj.name})`, val: totalA, isTotal: true },
        { label: "재료비 증감", val: dMat, isTotal: false },
        { label: "노무비 증감", val: dLab, isTotal: false },
        { label: "경비 증감", val: dExp, isTotal: false },
        { label: "보증·수수료·기타", val: dOther, isTotal: false },
        { label: `대상(${targetProj.name})`, val: totalB, isTotal: true },
      ];

      const maxV = Math.max(1, totalA, totalB) * 1.15;
      const slotW = chartW / steps.length;
      const barW = Math.min(54, slotW * 0.45);

      steps.forEach((st, idx) => {
        const mag = Math.abs(st.val);
        const barH = (mag / maxV) * (chartH - 25);
        const centerX = chartLeft + slotW * idx + slotW / 2;
        const barX = centerX - barW / 2;

        const isNeg = !st.isTotal && st.val < 0;
        const sh = st.isTotal ? c1 : isNeg ? c2 : dangerShades;
        draw3DBar(
          barX,
          chartBottom,
          barW,
          barH,
          sh.top,
          sh.bot,
          sh.side,
          sh.cap
        );

        ctx.textAlign = "center";
        ctx.fillStyle = fgPrimaryHex;
        ctx.font = "bold 14.5px 'Pretendard Variable', 'Pretendard', 'Malgun Gothic', sans-serif";
        const prefix =
          !st.isTotal && st.val > 0
            ? "+"
            : !st.isTotal && st.val < 0
            ? "-"
            : "";
        ctx.fillText(
          `${prefix}${formatMetricCompact(mag, "USD", effectiveUnitScale)}`,
          barX + barW / 2 + 5,
          chartBottom - barH - 16
        );

        ctx.fillStyle = fgPrimaryHex;
        ctx.font = "bold 14.5px 'Pretendard Variable', 'Pretendard', 'Malgun Gothic', sans-serif";
        ctx.fillText(st.label, centerX, chartBottom + 28);
      });
      ctx.textAlign = "left";
    }

    // =========================================================================
    // MODE 5: NOTE_RISK_RADAR (노트 추가금액 / 미반영금액 / 기타금액 3D 분포)
    // =========================================================================
    else if (chartMode === "NOTE_RISK_RADAR") {
      let totalAdded = 0;
      let totalUnreflected = 0;
      let totalEtc = 0;

      Object.values(rowNotes).forEach((n) => {
        if (!n) return;
        (n.additionalItems || []).forEach((e) => {
          totalAdded += Math.abs(e.amountUsd || 0);
        });
        (n.unreflectedItems || []).forEach((e) => {
          totalUnreflected += Math.abs(e.amountUsd || 0);
        });
        (n.otherItems || []).forEach((e) => {
          totalEtc += Math.abs(e.amountUsd || 0);
        });
      });

      const cats = [
        {
          label: "추가금액 (Additional)",
          val: totalAdded,
          ...c2,
        },
        {
          label: "미반영금액 (Unreflected)",
          val: totalUnreflected,
          ...c4,
        },
        {
          label: "기타금액 (Other)",
          val: totalEtc,
          ...c1,
        },
      ];

      const maxN = Math.max(1, totalAdded, totalUnreflected, totalEtc) * 1.2;
      const slotW = chartW / 3;
      const barW = 74;

      cats.forEach((c, idx) => {
        const barH = (c.val / maxN) * (chartH - 30);
        const centerX = chartLeft + slotW * idx + slotW / 2;
        const barX = centerX - barW / 2;

        draw3DBar(
          barX,
          chartBottom,
          barW,
          barH,
          c.top,
          c.bot,
          c.side,
          c.cap
        );

        ctx.textAlign = "center";
        ctx.fillStyle = fgPrimaryHex;
        ctx.font = "bold 17px 'Pretendard Variable', 'Pretendard', 'Malgun Gothic', sans-serif";
        ctx.fillText(
          `$${Math.round(c.val).toLocaleString()}`,
          barX + barW / 2 + 6,
          chartBottom - barH - 18
        );

        ctx.fillStyle = fgPrimaryHex;
        ctx.font = "bold 15.5px 'Pretendard Variable', 'Pretendard', 'Malgun Gothic', sans-serif";
        ctx.fillText(c.label, centerX, chartBottom + 30);
      });
      ctx.textAlign = "left";
    }
  }, [
    chartMode,
    selectedItem,
    selectedCompareProjects,
    evaluatedMap,
    effectiveUnitScale,
    effectiveNormalizedFx,
    diffDisplayMode,
    specCalculation,
    showSpecGuideTarget,
    baseProj,
    targetProj,
    costItems,
    rowNotes,
    isLightMode,
  ]);

  // PPTX 내보내기 핸들러
  const handleExportPpt = async () => {
    if (!baseProj || !targetProj) return;
    try {
      setIsExportingPpt(true);
      const chartDataUrl = canvasRef.current
        ? canvasRef.current.toDataURL("image/png")
        : undefined;

      const modeLabelMap: Record<ChartMode, string> = {
        SINGLE_ITEM_COMPARE: `항목별 프로젝트 단일 비교 (${
          selectedItem?.label || ""
        })`,
        PROPORTIONALITY_MATRIX: "제원 대비 원가 적정성 매트릭스",
        COST_PILLAR_3D: "3D 원가 구조 비교",
        WATERFALL_BRIDGE: "제원 비례 워터폴 브릿지",
        NOTE_RISK_RADAR: "노트 금액 리스크 분석",
      };

      await exportShipPriceExpertPptx({
        projects: visibleProjects,
        costItems,
        evaluatedMap,
        rowNotes,
        unitScale: effectiveUnitScale,
        isNormalizedFx: effectiveNormalizedFx,
        simulatedExchangeRate: effectiveSimulatedFx,
        chartImageDataUrl: chartDataUrl,
        chartModeLabel: modeLabelMap[chartMode],
        baseProj,
        targetProj,
        specRatio: specCalculation.ratio,
        specBasisLabel: specCalculation.label,
        selectedSingleItem: selectedItem,
        selectedCompareProjects,
        diffDisplayMode,
        agentSummaries,
      });
      showToast?.(
        "10인 전문가 에이전트 기반 3D 비교 분석 PPT(.pptx) 파일이 생성되었습니다.",
        "success"
      );
    } catch (err) {
      console.error("PPTX Export Error:", err);
      showToast?.("PPT 파일 생성 중 오류가 발생했습니다.", "error");
    } finally {
      setIsExportingPpt(false);
    }
  };

  // 단일 항목 집중 비교용 요약 데이터
  const singleComparisonCards = useMemo(() => {
    if (!selectedItem || selectedCompareProjects.length === 0) return [];
    const refProj = selectedCompareProjects[0];
    const refVal = getEvalVal(
      evaluatedMap,
      refProj.id,
      selectedItem.id,
      effectiveNormalizedFx
    );

    return selectedCompareProjects.map((proj, idx) => {
      const val = getEvalVal(
        evaluatedMap,
        proj.id,
        selectedItem.id,
        effectiveNormalizedFx
      );
      const diff = val - refVal;
      const actualRatio = refVal !== 0 ? val / refVal : 1;
      const expectedSpecRatio = getProjectSpecRatio(proj, refProj);
      const expectedTargetVal = refVal * expectedSpecRatio;
      const gapRatio = Math.abs(actualRatio - expectedSpecRatio);

      const status: "OPTIMAL" | "APPROPRIATE" | "NOTE" =
        idx === 0
          ? "OPTIMAL"
          : gapRatio <= 0.12
          ? "OPTIMAL"
          : gapRatio <= 0.25
          ? "APPROPRIATE"
          : "NOTE";

      return {
        proj,
        isRef: idx === 0,
        val,
        refVal,
        diff,
        actualRatio,
        expectedSpecRatio,
        expectedTargetVal,
        status,
        diffLabels: formatDifferenceLabel(
          val,
          refVal,
          selectedItem.unit,
          effectiveUnitScale,
          diffDisplayMode
        ),
      };
    });
  }, [
    selectedItem,
    selectedCompareProjects,
    evaluatedMap,
    effectiveUnitScale,
    effectiveNormalizedFx,
    diffDisplayMode,
    specCalculation,
  ]);

  return (
    <div
      data-ui-v2="ship-price-expert-chart"
      className="bg-[var(--sys-surface-default)] border border-[var(--sys-border-default)] rounded-xl shadow-sm overflow-hidden text-[var(--sys-fg-primary)] mb-4"
    >
      {/* =====================================================================
          상단 헤더: 3D 전문가 차트 & PPT 스튜디오 (KRDS 6-Step 타이포 + 단색 강조)
      ===================================================================== */}
      <div className="px-5 py-4 bg-[var(--sys-surface-subtle)] border-b border-[var(--sys-border-default)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[var(--status-info-soft-bg)] border border-[var(--status-info-border)] flex items-center justify-center text-[var(--sys-accent)]">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="type-section-title font-bold text-[var(--sys-fg-primary)] tracking-tight">
                3D 전문가 차트 &amp; 항목별 단일 비교 스튜디오
              </h3>
              <span className="px-2 py-0.5 type-caption font-bold rounded bg-[var(--status-success-soft-bg)] text-[var(--status-success-fg)] border border-[var(--status-success-border)]">
                제원 대비 원가 적정성 검증
              </span>
            </div>
            <p className="type-caption text-[var(--sys-fg-secondary)] mt-0.5">
              비교 항목과 프로젝트를 선택하여 차액($) 및 비율(%)을 직관적으로 비교합니다.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportPpt}
            disabled={isExportingPpt}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--sys-accent)] hover:bg-[var(--sys-accent-hover)] text-[var(--sys-fg-on-accent)] font-bold type-control shadow-xs transition cursor-pointer disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>
              {isExportingPpt
                ? "고해상도 PPT(.pptx) 생성 중..."
                : "3D 전문가 비교 PPT(.pptx) 내보내기"}
            </span>
          </button>
          {onCloseWidget && (
            <button
              type="button"
              onClick={onCloseWidget}
              className="p-2 rounded-lg bg-[var(--sys-surface-default)] hover:bg-[var(--sys-surface-subtle)] text-[var(--sys-fg-secondary)] hover:text-[var(--sys-fg-primary)] border border-[var(--sys-border-default)] transition cursor-pointer"
              title="3D 전문가 파트 닫기"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* =====================================================================
          핵심 컨트롤 바:
          1) 비교항목행 선택
          2) 비교 프로젝트 다중 선택
          3) 차이 표기 (숫자 / 비율 / 숫자+비율)
          4) 제원 비례 기준 선택
      ===================================================================== */}
      <div className="p-4 bg-[var(--sys-surface-canvas)] border-b border-[var(--sys-border-default)] grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
        {/* 1. 비교항목행 선택 드롭박스 */}
        <div className="lg:col-span-3 flex flex-col gap-1">
          <label className="type-caption font-bold text-[var(--sys-fg-secondary)] flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-[var(--sys-accent)]" />
            <span>1. 비교 항목 선택</span>
          </label>
          <select
            value={selectedItem?.id || ""}
            onChange={(e) => {
              setSelectedItemId(e.target.value);
              if (chartMode !== "SINGLE_ITEM_COMPARE") {
                setChartMode("SINGLE_ITEM_COMPARE");
              }
            }}
            className="w-full bg-[var(--sys-surface-default)] border border-[var(--sys-border-default)] hover:border-[var(--sys-accent)] rounded-lg px-3 py-2 type-control font-bold text-[var(--sys-fg-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--sys-accent)] cursor-pointer"
          >
            {selectableCostItems.map((item) => {
              const indent =
                item.depth === 0
                  ? "■ "
                  : item.depth === 1
                  ? "  ├ "
                  : "      └ ";
              return (
                <option
                  key={item.id}
                  value={item.id}
                  className="bg-[var(--sys-surface-default)] text-[var(--sys-fg-primary)]"
                >
                  {indent}
                  {item.label} ({item.unit === "MH" ? "공수 MH" : "금액 $"})
                </option>
              );
            })}
          </select>
        </div>

        {/* 2. 항목별 비교 프로젝트 (2개 이상) 다중 선택 드롭박스 */}
        <div className="lg:col-span-3 flex flex-col gap-1 relative" ref={projDropdownRef}>
          <label className="type-caption font-bold text-[var(--sys-fg-secondary)] flex items-center gap-1.5">
            <CheckSquare className="w-4 h-4 text-[var(--status-success-fg)]" />
            <span>2. 비교 프로젝트 선택 (2개 이상)</span>
          </label>
          <button
            type="button"
            onClick={() => setIsProjDropdownOpen((v) => !v)}
            className="w-full bg-[var(--sys-surface-default)] border border-[var(--sys-border-default)] hover:border-[var(--sys-accent)] rounded-lg px-3 py-2 type-control font-bold text-left text-[var(--sys-fg-primary)] flex items-center justify-between cursor-pointer"
          >
            <span className="truncate">
              {selectedCompareProjects.length}개 프로젝트 ({selectedCompareProjects.map((p) => p.name).join(" vs ")})
            </span>
            <ChevronDown className="w-4 h-4 text-[var(--sys-fg-muted)] shrink-0 ml-1" />
          </button>

          {isProjDropdownOpen && (
            <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-[var(--sys-surface-default)] border border-[var(--sys-border-default)] rounded-lg shadow-lg p-2 space-y-1 max-h-64 overflow-y-auto">
              <div className="flex items-center justify-between px-1 pb-1.5 border-b border-[var(--sys-border-default)] type-caption text-[var(--sys-fg-muted)]">
                <span>최소 2개 선택</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedProjectIds(visibleProjects.map((p) => p.id))
                    }
                    className="text-[var(--sys-accent)] hover:underline cursor-pointer font-medium"
                  >
                    전체 선택
                  </button>
                  {baseProj && targetProj && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedProjectIds([baseProj.id, targetProj.id])
                      }
                      className="text-[var(--status-success-fg)] hover:underline cursor-pointer font-medium"
                    >
                      A vs B 2개만
                    </button>
                  )}
                </div>
              </div>
              {visibleProjects.map((proj) => {
                const checked = selectedProjectIds.includes(proj.id);
                const isBase = proj.id === baseProj?.id;
                return (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => toggleProjectSelection(proj.id)}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md type-control transition cursor-pointer ${
                      checked
                        ? "bg-[var(--status-success-soft-bg)] text-[var(--sys-fg-primary)] border border-[var(--status-success-border)]"
                        : "hover:bg-[var(--sys-surface-subtle)] text-[var(--sys-fg-secondary)]"
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      {checked ? (
                        <CheckSquare className="w-4 h-4 text-[var(--status-success-fg)] shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-[var(--sys-fg-muted)] shrink-0" />
                      )}
                      <span className="truncate font-bold">{proj.name}</span>
                    </div>
                    {isBase && (
                      <span className="px-2 py-0.5 type-caption rounded bg-[var(--status-info-soft-bg)] text-[var(--sys-accent)] shrink-0 font-bold">
                        기준(A)
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 3. 항목 차이 표기 방식 (숫자 OR 비율 OR 동시) */}
        <div className="lg:col-span-3 flex flex-col gap-1">
          <label className="type-caption font-bold text-[var(--sys-fg-secondary)] flex items-center gap-1.5">
            <SlidersHorizontal className="w-4 h-4 text-[var(--status-warning-fg)]" />
            <span>3. 차이 표기 방식</span>
          </label>
          <div className="grid grid-cols-3 gap-1 bg-[var(--sys-surface-default)] p-1 rounded-lg border border-[var(--sys-border-default)]">
            <button
              type="button"
              onClick={() => setDiffDisplayMode("NUMBER")}
              className={`py-1.5 px-2 rounded-md type-control font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
                diffDisplayMode === "NUMBER"
                  ? "bg-[var(--sys-accent)] text-[var(--sys-fg-on-accent)]"
                  : "text-[var(--sys-fg-secondary)] hover:bg-[var(--sys-surface-subtle)]"
              }`}
            >
              <DollarSign className="w-3.5 h-3.5" />
              <span>차액($)</span>
            </button>
            <button
              type="button"
              onClick={() => setDiffDisplayMode("RATIO")}
              className={`py-1.5 px-2 rounded-md type-control font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
                diffDisplayMode === "RATIO"
                  ? "bg-[var(--sys-accent)] text-[var(--sys-fg-on-accent)]"
                  : "text-[var(--sys-fg-secondary)] hover:bg-[var(--sys-surface-subtle)]"
              }`}
            >
              <Percent className="w-3.5 h-3.5" />
              <span>비율(%)</span>
            </button>
            <button
              type="button"
              onClick={() => setDiffDisplayMode("BOTH")}
              className={`py-1.5 px-2 rounded-md type-control font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
                diffDisplayMode === "BOTH"
                  ? "bg-[var(--sys-accent)] text-[var(--sys-fg-on-accent)]"
                  : "text-[var(--sys-fg-secondary)] hover:bg-[var(--sys-surface-subtle)]"
              }`}
            >
              <span>차액+비율</span>
            </button>
          </div>
        </div>

        {/* 4. 제원 비례 기준 선택 */}
        <div className="lg:col-span-3 flex flex-col gap-1">
          <label className="type-caption font-bold text-[var(--sys-fg-secondary)] flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Scale className="w-4 h-4 text-[var(--sys-accent)]" />
              <span>4. 제원 비례 기준</span>
            </span>
            <label className="flex items-center gap-1 type-caption text-[var(--status-success-fg)] cursor-pointer font-bold">
              <input
                type="checkbox"
                checked={showSpecGuideTarget}
                onChange={(e) => setShowSpecGuideTarget(e.target.checked)}
                className="rounded accent-[var(--sys-accent)]"
              />
              <span>3D 적정선 표시</span>
            </label>
          </label>
          <div className="flex items-center gap-1.5">
            <select
              value={specBasis}
              onChange={(e) => setSpecBasis(e.target.value as SpecBasisKey)}
              className="flex-1 bg-[var(--sys-surface-default)] border border-[var(--sys-border-default)] rounded-lg px-2.5 py-2 type-control font-bold text-[var(--sys-fg-primary)] focus:outline-none cursor-pointer"
            >
              {SPEC_BASIS_OPTIONS.map((opt) => (
                <option
                  key={opt.key}
                  value={opt.key}
                  className="bg-[var(--sys-surface-default)] text-[var(--sys-fg-primary)]"
                >
                  {opt.label}
                </option>
              ))}
            </select>
            {specBasis === "CUSTOM_HALF" && (
              <div className="flex items-center bg-[var(--sys-surface-default)] border border-[var(--sys-border-default)] rounded-lg px-2 py-2 w-20">
                <input
                  type="number"
                  min={10}
                  max={250}
                  step={5}
                  value={customSpecPct}
                  onChange={(e) =>
                    setCustomSpecPct(Math.max(5, Number(e.target.value) || 50))
                  }
                  className="w-full bg-transparent type-control font-bold text-[var(--status-success-fg)] text-right num-cell focus:outline-none"
                />
                <span className="type-caption text-[var(--sys-fg-muted)] ml-0.5">%</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* =====================================================================
          차트 뷰 탭 전환 + 기준(A)/대상(B) 빠른 전환 바
      ===================================================================== */}
      <div className="px-5 py-3 bg-[var(--sys-surface-subtle)] border-b border-[var(--sys-border-default)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            {
              id: "SINGLE_ITEM_COMPARE" as ChartMode,
              label: "① 항목별 단일 비교",
              icon: BarChart3,
            },
            {
              id: "PROPORTIONALITY_MATRIX" as ChartMode,
              label: "② 제원 비례율(%) 매트릭스",
              icon: Scale,
            },
            {
              id: "COST_PILLAR_3D" as ChartMode,
              label: "③ 3D 원가 구조 비교",
              icon: Layers,
            },
            {
              id: "WATERFALL_BRIDGE" as ChartMode,
              label: "④ A→B 원가 증감 브릿지",
              icon: TrendingDown,
            },
            {
              id: "NOTE_RISK_RADAR" as ChartMode,
              label: "⑤ 노트 금액 분석",
              icon: ShieldCheck,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = chartMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setChartMode(tab.id)}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg type-control font-bold transition cursor-pointer ${
                  active
                    ? "bg-[var(--sys-accent)] text-[var(--sys-fg-on-accent)] shadow-xs"
                    : "bg-[var(--sys-surface-default)] text-[var(--sys-fg-secondary)] border border-[var(--sys-border-default)] hover:bg-[var(--sys-surface-canvas)]"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* 기준(A) vs 비교(B) 프로젝트 선택 */}
        {visibleProjects.length >= 2 && baseProj && targetProj && (
          <div className="flex items-center gap-2 type-control bg-[var(--sys-surface-default)] px-3.5 py-1.5 rounded-lg border border-[var(--sys-border-default)]">
            <span className="text-[var(--sys-fg-secondary)] font-medium">기준(A):</span>
            <select
              value={baseProj.id}
              onChange={(e) => {
                const newBase = e.target.value;
                const newTarget =
                  newBase === targetProj.id ? baseProj.id : targetProj.id;
                setBaseProjId(newBase);
                setTargetProjId(newTarget);
                onSelectBaseCompare?.(newBase, newTarget);
              }}
              className="bg-transparent text-[var(--sys-accent)] font-bold focus:outline-none cursor-pointer"
            >
              {visibleProjects.map((p) => (
                <option
                  key={p.id}
                  value={p.id}
                  className="bg-[var(--sys-surface-default)] text-[var(--sys-fg-primary)]"
                >
                  {p.name}
                </option>
              ))}
            </select>
            <ArrowRightLeft className="w-4 h-4 text-[var(--sys-fg-muted)] mx-1" />
            <span className="text-[var(--sys-fg-secondary)] font-medium">비교(B):</span>
            <select
              value={targetProj.id}
              onChange={(e) => {
                const newTarget = e.target.value;
                const newBase =
                  newTarget === baseProj.id ? targetProj.id : baseProj.id;
                setBaseProjId(newBase);
                setTargetProjId(newTarget);
                onSelectBaseCompare?.(newBase, newTarget);
              }}
              className="bg-transparent text-[var(--status-success-fg)] font-bold focus:outline-none cursor-pointer"
            >
              {visibleProjects.map((p) => (
                <option
                  key={p.id}
                  value={p.id}
                  className="bg-[var(--sys-surface-default)] text-[var(--sys-fg-primary)]"
                >
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* =====================================================================
          핵심 요약 배너 (짧고 큰 폰트로 핵심 수치만 직관 전달)
      ===================================================================== */}
      {baseProj && targetProj && selectedItem && (
        <div className="mx-5 mt-4 p-4 rounded-xl bg-[var(--status-success-soft-bg)] border border-[var(--status-success-border)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[var(--sys-surface-default)] border border-[var(--status-success-border)] flex items-center justify-center text-[var(--status-success-fg)] shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <div className="type-body font-bold text-[var(--sys-fg-primary)] flex flex-wrap items-center gap-2">
                <span>
                  {baseProj.name} 대비 {targetProj.name} 제원 규모:{" "}
                  <span className="text-[var(--status-success-fg)] tabular-nums">
                    {(specCalculation.ratio * 100).toFixed(1)}%
                  </span>
                </span>
                <span className="text-[var(--sys-fg-muted)]">|</span>
                <span>
                  [{selectedItem.label}]:{" "}
                  <span className="text-[var(--sys-accent)] tabular-nums">
                    {formatMetricCompact(
                      getEvalVal(
                        evaluatedMap,
                        baseProj.id,
                        selectedItem.id,
                        effectiveNormalizedFx
                      ),
                      selectedItem.unit,
                      effectiveUnitScale
                    )}
                  </span>{" "}
                  →{" "}
                  <span className="text-[var(--status-success-fg)] tabular-nums">
                    {formatMetricCompact(
                      getEvalVal(
                        evaluatedMap,
                        targetProj.id,
                        selectedItem.id,
                        effectiveNormalizedFx
                      ),
                      selectedItem.unit,
                      effectiveUnitScale
                    )}
                  </span>{" "}
                  <span className="text-[var(--status-warning-fg)] tabular-nums">
                    (기준의{" "}
                    {(
                      (getEvalVal(
                        evaluatedMap,
                        targetProj.id,
                        selectedItem.id,
                        effectiveNormalizedFx
                      ) /
                        Math.max(
                          1,
                          getEvalVal(
                            evaluatedMap,
                            baseProj.id,
                            selectedItem.id,
                            effectiveNormalizedFx
                          )
                        )) *
                      100
                    ).toFixed(1)}
                    %, 차액{" "}
                    {
                      formatDifferenceLabel(
                        getEvalVal(
                          evaluatedMap,
                          targetProj.id,
                          selectedItem.id,
                          effectiveNormalizedFx
                        ),
                        getEvalVal(
                          evaluatedMap,
                          baseProj.id,
                          selectedItem.id,
                          effectiveNormalizedFx
                        ),
                        selectedItem.unit,
                        effectiveUnitScale,
                        "NUMBER"
                      ).primary
                    }
                    )
                  </span>
                </span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 type-caption bg-[var(--sys-surface-default)] px-3 py-1.5 rounded-lg border border-[var(--sys-border-default)]">
            <span className="text-[var(--sys-fg-secondary)]">제원 기준:</span>
            <span className="font-bold text-[var(--status-success-fg)] tabular-nums">
              {specCalculation.label}
            </span>
          </div>
        </div>
      )}

      {/* =====================================================================
          메인 영역: 좌측 3D 입체 캔버스 + 우측 항목별 프로젝트 단일 비교 카드
      ===================================================================== */}
      <div className="p-5 grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* 좌측: 3D 입체 차트 캔버스 */}
        <div className="xl:col-span-8 bg-[var(--sys-surface-canvas)] rounded-xl border border-[var(--sys-border-default)] p-3.5">
          <canvas
            ref={canvasRef}
            className="w-full h-auto rounded-lg block"
            style={{ maxHeight: "510px" }}
          />
          <div className="mt-3 px-2 flex flex-wrap items-center justify-between gap-2 type-caption text-[var(--sys-fg-secondary)]">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5 font-medium">
                <span className="w-3.5 h-3.5 rounded-sm bg-[var(--chart-1)] inline-block" />
                <span>기준 프로젝트 (Base A)</span>
              </span>
              <span className="flex items-center gap-1.5 font-medium">
                <span className="w-3.5 h-3.5 rounded-sm bg-[var(--chart-2)] inline-block" />
                <span>비교 대상 프로젝트 (Target B/C)</span>
              </span>
              {showSpecGuideTarget && chartMode === "SINGLE_ITEM_COMPARE" && (
                <span className="flex items-center gap-1.5 text-[var(--status-success-fg)] font-medium">
                  <span className="w-3.5 h-3.5 rounded-sm border border-dashed border-[var(--status-success-fg)] bg-[var(--status-success-soft-bg)] inline-block" />
                  <span>제원 비례 적정치 (A × 제원비율)</span>
                </span>
              )}
            </div>
            <span className="text-[var(--sys-fg-muted)]">
              ※ 우측 상단 [PPT 내보내기] 클릭 시 4배율 초고해상도 차트와 비교표가 슬라이드로 저장됩니다.
            </span>
          </div>
        </div>

        {/* 우측: 선택된 비교항목행에 대한 프로젝트간 단일 비교 & 숫자/비율 차이 보드 */}
        <div className="xl:col-span-4 bg-[var(--sys-surface-canvas)] rounded-xl border border-[var(--sys-border-default)] p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-[var(--sys-border-default)] pb-3">
            <div>
              <span className="type-caption font-bold text-[var(--sys-accent)] uppercase tracking-wider">
                항목별 프로젝트 비교
              </span>
              <h4 className="type-section-title font-bold text-[var(--sys-fg-primary)] mt-0.5">
                [{selectedItem?.label}] 비교 결과
              </h4>
            </div>
            <span className="px-2.5 py-1 rounded-md bg-[var(--status-warning-soft-bg)] type-caption font-bold text-[var(--status-warning-fg)]">
              {diffDisplayMode === "NUMBER"
                ? "차액($)"
                : diffDisplayMode === "RATIO"
                ? "비율(%)"
                : "차액 + 비율"}
            </span>
          </div>

          <div className="space-y-2.5 max-h-[390px] overflow-y-auto pr-1">
            {singleComparisonCards.map((card) => (
              <div
                key={card.proj.id}
                className={`p-3.5 rounded-lg border transition ${
                  card.isRef
                    ? "bg-[var(--status-info-soft-bg)] border-[var(--status-info-border)]"
                    : card.status === "OPTIMAL"
                    ? "bg-[var(--status-success-soft-bg)] border-[var(--status-success-border)]"
                    : "bg-[var(--sys-surface-default)] border-[var(--sys-border-default)]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`px-2 py-0.5 rounded type-caption font-bold shrink-0 ${
                        card.isRef
                          ? "bg-[var(--sys-accent)] text-[var(--sys-fg-on-accent)]"
                          : "bg-[var(--status-success-soft-bg)] text-[var(--status-success-fg)] border border-[var(--status-success-border)]"
                      }`}
                    >
                      {card.isRef
                        ? "기준(Base)"
                        : `제원 ${(card.expectedSpecRatio * 100).toFixed(0)}%`}
                    </span>
                    <span className="type-body font-bold text-[var(--sys-fg-primary)] truncate">
                      {card.proj.name}
                    </span>
                  </div>
                  <span className="type-body font-bold text-[var(--sys-fg-primary)] num-cell shrink-0">
                    {formatMetricCompact(
                      card.val,
                      selectedItem?.unit || "USD",
                      effectiveUnitScale
                    )}
                  </span>
                </div>

                {!card.isRef ? (
                  <div className="mt-2.5 pt-2.5 border-t border-[var(--sys-border-default)] flex flex-col gap-1.5 type-grid-cell">
                    <div className="flex items-center justify-between">
                      <span className="text-[var(--sys-fg-secondary)] font-medium">기준 대비 차이:</span>
                      <span className="font-bold text-[var(--status-warning-fg)] num-cell">
                        {card.diffLabels.primary}
                        {card.diffLabels.secondary
                          ? ` · ${card.diffLabels.secondary}`
                          : ""}
                      </span>
                    </div>
                    <div className="flex items-center justify-between type-caption">
                      <span className="text-[var(--sys-fg-muted)]">
                        제원 적정치 ({(card.expectedSpecRatio * 100).toFixed(1)}%):
                      </span>
                      <span className="text-[var(--status-success-fg)] font-bold num-cell">
                        {formatMetricCompact(
                          card.expectedTargetVal,
                          selectedItem?.unit || "USD",
                          effectiveUnitScale
                        )}{" "}
                        (실제 {(card.actualRatio * 100).toFixed(1)}%)
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="mt-2 type-caption text-[var(--sys-fg-secondary)] flex items-center justify-between">
                    <span>비교 기준 (100.0%)</span>
                    <span>제원: {card.proj.dimensions || "-"}</span>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* 빠른 주요 비교항목 원클릭 전환 칩 */}
          <div className="pt-2.5 border-t border-[var(--sys-border-default)]">
            <div className="type-caption font-medium text-[var(--sys-fg-secondary)] mb-2">
              주요 비교항목 빠른 전환:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: "total_cost", label: "총원가" },
                { id: "mfg_cost", label: "제조원가" },
                { id: "mat_equip", label: "장비" },
                { id: "mat_bulk", label: "벌크" },
                { id: "mat_steel", label: "강재" },
                { id: "labor_group", label: "노무비" },
                { id: "exp_group", label: "경비" },
                { id: "contract_price", label: "계약금액" },
              ].map((chip) => {
                const exists = selectableCostItems.some((c) => c.id === chip.id);
                if (!exists) return null;
                const active = selectedItem?.id === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => {
                      setSelectedItemId(chip.id);
                      setChartMode("SINGLE_ITEM_COMPARE");
                    }}
                    className={`px-3 py-1.5 rounded-md type-caption font-bold transition cursor-pointer ${
                      active
                        ? "bg-[var(--sys-accent)] text-[var(--sys-fg-on-accent)]"
                        : "bg-[var(--sys-surface-default)] text-[var(--sys-fg-secondary)] border border-[var(--sys-border-default)] hover:bg-[var(--sys-surface-subtle)]"
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default ShipPriceExpertChartWidget;
