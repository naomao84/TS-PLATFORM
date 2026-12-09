/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AmountUnitScale,
  ChargeRateYearItem,
  RatioBasisType,
  ShipPriceCostItem,
  ShipPriceProject,
} from "./shipPriceTypes";
import {
  evaluateSafeFormulaExpression,
  getBulkAnalysisColumnSums,
  getCEDashboardColumnSums,
} from "./shipPriceData";
export { getBulkAnalysisColumnSums, getCEDashboardColumnSums };

export interface ExternalLinkResolvedDetail {
  sourceType: "ce_dashboard" | "bulk_analysis";
  sourceTab?: string;
  sourceTabLabel: string;
  sourceColumnId: string;
  sourceColumnLabel: string;
  onlyAppliedItems: boolean;
  sourceCurrencyMode: "USD" | "KRW_TO_USD" | "KRW";
  appliedExchangeRate: number;
  rawSourceSum: number;
  rawColumnSum?: number;
  convertedUsdSum: number;
  convertedUsdValue?: number;
  rowCount?: number;
}

export interface EvaluatedCellResult {
  baseUsdValue: number; // 프로젝트 자체 적용 환율 기준 값 (USD 또는 MH 또는 USD/MH)
  simulatedUsdValue: number; // 동일 환율 보정 시뮬레이션 적용 시 값
  varianceFromFx: number; // 환율 보정에 따른 증감분 (simulatedUsdValue - baseUsdValue)
  ratioPercent: number; // 선택된 기준 모수(총원가/제조원가/계약금액) 대비 비중 (%)
  simulatedRatioPercent: number; // 환율 보정 후 비중 (%)
  isExternalLinked: boolean;
  externalSourceSummary?: string;
  externalLinkDetail?: ExternalLinkResolvedDetail;
  isChargeRateLinked: boolean;
  chargeRateSummary?: string;
  krwEquivalent?: number; // 원화 환산 참고액
  isContractRatioLinked?: boolean; // 계약금액(추정) 대비 비율 자동 산출 적용 여부
  appliedContractRatioPercent?: number; // 적용된 계약금액 대비 비율 (%)
  appliedFormulaExpr?: string; // 셀에 적용된 수식 문자열
}

export interface EvaluatedProjectSummary {
  projectId: string;
  cells: Record<string, EvaluatedCellResult>;
  totalMaterialUsd: number;
  totalLaborUsd: number;
  totalExpenseUsd: number;
  mfgCostUsd: number;
  totalCostUsd: number;
  contractPriceUsd: number;
  profitLossUsd: number;
  profitMarginPercent: number;
  // 환율 보정 시뮬레이션 요약
  simTotalCostUsd: number;
  simProfitLossUsd: number;
  simProfitMarginPercent: number;
  breakEvenExchangeRate: number; // 손익분기(영업이익 = 0) 달성 환율 (KRW/USD)
}

export interface PrecomputedExternalSums {
  ceSumsApplied: ReturnType<typeof getCEDashboardColumnSums>;
  ceSumsAll: ReturnType<typeof getCEDashboardColumnSums>;
  bulkSums: ReturnType<typeof getBulkAnalysisColumnSums>;
}

/**
 * 단일 프로젝트의 모든 비교 항목 값을 계산하고, 지정된 targetExchangeRate(동일 환율 보정 시)에 대한 시뮬레이션 값도 함께 산출합니다.
 */
export function evaluateProjectCosts(
  project: ShipPriceProject,
  costItems: ShipPriceCostItem[],
  chargeRateTable: ChargeRateYearItem[],
  tabDataMap: Record<string, any>,
  quoteExchangeRates: any,
  ratioBasis: RatioBasisType,
  isNormalizedFx: boolean,
  simulatedExchangeRate: number,
  precomputedSums?: PrecomputedExternalSums
): EvaluatedProjectSummary {
  const ceExchangeRate = Number(
    quoteExchangeRates?.USD_KRW ||
      quoteExchangeRates?.USD ||
      quoteExchangeRates?.KRW ||
      tabDataMap?.bulk_analysis?.metrics?.usdKrw ||
      tabDataMap?.bulk_analysis?.bulkStore?.metrics?.usdKrw ||
      0
  );
  const isBaseProject = Boolean(
    project.isBaseProject ||
      project.id === "proj_base" ||
      project.name?.trim() === "본함"
  );
  const projFx =
    isBaseProject && ceExchangeRate > 0
      ? ceExchangeRate
      : project.exchangeRate > 0
      ? project.exchangeRate
      : ceExchangeRate > 0
      ? ceExchangeRate
      : 1380;
  const simFx = isNormalizedFx && simulatedExchangeRate > 0 ? simulatedExchangeRate : projFx;

  // 외부 탭 합계 캐시 (전달받은 캐시가 있으면 재사용하여 입력 시 지연 방지)
  const ceSumsApplied = precomputedSums
    ? precomputedSums.ceSumsApplied
    : getCEDashboardColumnSums(tabDataMap, quoteExchangeRates, true);
  const ceSumsAll = precomputedSums
    ? precomputedSums.ceSumsAll
    : getCEDashboardColumnSums(tabDataMap, quoteExchangeRates, false);
  const bulkSums = precomputedSums
    ? precomputedSums.bulkSums
    : getBulkAnalysisColumnSums(tabDataMap, quoteExchangeRates);

  const baseVals: Record<string, number> = {};
  const simVals: Record<string, number> = {};
  const metaInfo: Record<
    string,
    {
      isExternalLinked: boolean;
      externalSourceSummary?: string;
      externalLinkDetail?: ExternalLinkResolvedDetail;
      isChargeRateLinked: boolean;
      chargeRateSummary?: string;
      krwEquivalent?: number;
      isContractRatioLinked?: boolean;
      appliedContractRatioPercent?: number;
      appliedFormulaExpr?: string;
    }
  > = {};

  // 참조 맵 생성 헬퍼 (셀 수식에서 [계약금액], [재료비], [1.1] 등을 참조할 수 있도록 지원)
  const buildRefMap = (vals: Record<string, number>): Record<string, number> => {
    const map: Record<string, number> = { ...vals };
    costItems.forEach((ci) => {
      const v = vals[ci.id] || 0;
      map[ci.id] = v;
      if (ci.code) map[ci.code] = v;
      if (ci.label) map[ci.label] = v;
    });
    if (vals["contract_price"] !== undefined) {
      map["계약금액"] = vals["contract_price"];
      map["계약금액(추정)"] = vals["contract_price"];
    }
    return map;
  };

  // 0단계: 계약금액(추정) (contract_price) 선행 평가 (보증수리비 0.4805%, 중개수수료 2% 및 수식에서 참조 가능하도록)
  const contractItem = costItems.find((i) => i.id === "contract_price");
  if (contractItem) {
    const cCell = project.cells?.["contract_price"] || { rawValue: 0 };
    const cVal = cCell.formulaExpr
      ? evaluateSafeFormulaExpression(cCell.formulaExpr)
      : Number(cCell.rawValue) || 0;
    baseVals["contract_price"] = cVal;
    simVals["contract_price"] = cVal;
    metaInfo["contract_price"] = {
      isExternalLinked: false,
      isChargeRateLinked: false,
      appliedFormulaExpr: cCell.formulaExpr,
    };
  }

  // 1단계: 입력 항목(amount_input, mh_input, rate_input) 평가
  costItems.forEach((item) => {
    if (item.id === "contract_price") return;
    const cell = project.cells?.[item.id] || { rawValue: 0 };
    metaInfo[item.id] = {
      isExternalLinked: false,
      isChargeRateLinked: false,
    };

    if (item.kind === "mh_input") {
      const mh = cell.formulaExpr
        ? evaluateSafeFormulaExpression(cell.formulaExpr, buildRefMap(baseVals))
        : Number(cell.rawValue) || 0;
      baseVals[item.id] = mh;
      simVals[item.id] = mh;
      metaInfo[item.id].appliedFormulaExpr = cell.formulaExpr;
      return;
    }

    if (item.kind === "rate_input") {
      // 연동비(USD/MH): 연도별 테이블 연동 여부 확인
      const linkedYear = cell.linkedChargeRateYear;
      const chargeRow = linkedYear
        ? chargeRateTable.find((r) => r.year === linkedYear)
        : undefined;

      if (chargeRow) {
        const krwPerMh =
          item.allowChargeRatePopup === "design"
            ? chargeRow.designKrwPerMh
            : chargeRow.prodKrwPerMh;
        const effectiveBaseFx =
          cell.useProjectExchangeRateForCharge !== false
            ? projFx
            : chargeRow.referenceExchangeRate || projFx;

        const baseRateUsd =
          effectiveBaseFx > 0
            ? krwPerMh / effectiveBaseFx
            : Number(cell.rawValue) || 0;
        const simRateUsd = simFx > 0 ? krwPerMh / simFx : baseRateUsd;

        baseVals[item.id] = Number(baseRateUsd.toFixed(2));
        simVals[item.id] = Number(simRateUsd.toFixed(2));
        metaInfo[item.id] = {
          isExternalLinked: false,
          isChargeRateLinked: true,
          chargeRateSummary: `${chargeRow.year}년 (${krwPerMh.toLocaleString()}원/MH)`,
          krwEquivalent: krwPerMh,
        };
      } else {
        const manualRate = cell.formulaExpr
          ? evaluateSafeFormulaExpression(cell.formulaExpr, buildRefMap(baseVals))
          : Number(cell.rawValue) || 0;
        const krwShare =
          (cell.krwSharePercent ?? item.defaultKrwSharePercent ?? 100) / 100;
        const simRate =
          manualRate * (1 - krwShare) +
          manualRate * krwShare * (projFx / simFx);
        baseVals[item.id] = manualRate;
        simVals[item.id] = Number(simRate.toFixed(2));
        metaInfo[item.id].appliedFormulaExpr = cell.formulaExpr;
      }
      return;
    }

    if (item.kind === "amount_input" || item.kind === "input") {
      let baseAmount = Number(cell.rawValue) || 0;
      let isExt = false;
      let extSummary: string | undefined;
      let extDetail: ExternalLinkResolvedDetail | undefined;
      let isContractRatioLinked = false;
      let appliedContractRatioPercent: number | undefined;

      const hasExplicitFormula = Boolean(
        cell.formulaExpr && cell.formulaExpr.trim().length > 0
      );

      // (A) 외부 연동이 활성화된 경우 (단, 수동 오버라이드나 직접 수식이 설정된 경우 수동/수식 우선)
      if (
        cell.externalLink?.enabled &&
        !cell.isManualOverride &&
        !hasExplicitFormula
      ) {
        const ext = cell.externalLink;
        if (ext.sourceType === "ce_dashboard") {
          const list =
            ext.onlyAppliedItems !== false ? ceSumsApplied : ceSumsAll;
          const matched =
            list.find((c) => c.colId === ext.sourceColumnId) ||
            list.find((c) => c.label === ext.sourceColumnLabel) ||
            list[0];
          if (matched) {
            const origSum = matched.sum;
            let rawSum = origSum;
            if (ext.sourceCurrencyMode === "KRW_TO_USD") {
              rawSum = rawSum / projFx;
            }
            if (ext.scaleDivisor && ext.scaleDivisor > 0) {
              rawSum = rawSum / ext.scaleDivisor;
            }
            if (origSum > 0) {
              baseAmount = rawSum;
            }
            isExt = true;
            extSummary = "CE연동중";
            extDetail = {
              sourceType: "ce_dashboard",
              sourceTab: "ce_dashboard",
              sourceTabLabel: "CE 대시보드 탭",
              sourceColumnId: matched.colId,
              sourceColumnLabel: matched.label,
              onlyAppliedItems: ext.onlyAppliedItems !== false,
              sourceCurrencyMode:
                ext.sourceCurrencyMode === "KRW_TO_USD" ? "KRW" : "USD",
              appliedExchangeRate: projFx,
              rawSourceSum: origSum,
              rawColumnSum: origSum,
              convertedUsdSum: baseAmount,
              convertedUsdValue: baseAmount,
              rowCount: matched.rowCount,
            };
          } else {
            isExt = true;
            extSummary = "CE연동중";
            extDetail = {
              sourceType: "ce_dashboard",
              sourceTab: "ce_dashboard",
              sourceTabLabel: "CE 대시보드 탭",
              sourceColumnId: ext.sourceColumnId,
              sourceColumnLabel: ext.sourceColumnLabel || ext.sourceColumnId,
              onlyAppliedItems: ext.onlyAppliedItems !== false,
              sourceCurrencyMode:
                ext.sourceCurrencyMode === "KRW_TO_USD" ? "KRW" : "USD",
              appliedExchangeRate: projFx,
              rawSourceSum: baseAmount,
              rawColumnSum: baseAmount,
              convertedUsdSum: baseAmount,
              convertedUsdValue: baseAmount,
            };
          }
        } else if (ext.sourceType === "bulk_analysis") {
          const matched =
            bulkSums.find((c) => c.colId === ext.sourceColumnId) ||
            bulkSums.find((c) => c.label === ext.sourceColumnLabel) ||
            bulkSums.find((c) => c.isQuoteAmountCol) ||
            bulkSums[0];
          if (matched) {
            const origSum = matched.sum;
            let rawSum = origSum;
            if (ext.sourceCurrencyMode === "KRW_TO_USD") {
              rawSum = rawSum / projFx;
            }
            if (ext.scaleDivisor && ext.scaleDivisor > 0) {
              rawSum = rawSum / ext.scaleDivisor;
            }
            if (origSum > 0) {
              baseAmount = rawSum;
            }
            isExt = true;
            extSummary = "벌크연동중";
            extDetail = {
              sourceType: "bulk_analysis",
              sourceTab: "bulk_analysis",
              sourceTabLabel: "벌크재 분석 탭",
              sourceColumnId: matched.colId,
              sourceColumnLabel: matched.label,
              onlyAppliedItems: true,
              sourceCurrencyMode:
                ext.sourceCurrencyMode === "KRW_TO_USD" ? "KRW" : "USD",
              appliedExchangeRate: projFx,
              rawSourceSum: origSum,
              rawColumnSum: origSum,
              convertedUsdSum: baseAmount,
              convertedUsdValue: baseAmount,
              rowCount: matched.rowCount,
            };
          } else {
            isExt = true;
            extSummary = "벌크연동중";
            extDetail = {
              sourceType: "bulk_analysis",
              sourceTab: "bulk_analysis",
              sourceTabLabel: "벌크재 분석 탭",
              sourceColumnId: ext.sourceColumnId,
              sourceColumnLabel: ext.sourceColumnLabel || ext.sourceColumnId,
              onlyAppliedItems: true,
              sourceCurrencyMode:
                ext.sourceCurrencyMode === "KRW_TO_USD" ? "KRW" : "USD",
              appliedExchangeRate: projFx,
              rawSourceSum: baseAmount,
              rawColumnSum: baseAmount,
              convertedUsdSum: baseAmount,
              convertedUsdValue: baseAmount,
            };
          }
        }
      } else if (hasExplicitFormula && cell.formulaExpr) {
        // (B) 셀에 직접 수식(=1200+300, =[계약금액]*2% 등)이 입력된 경우
        baseAmount = evaluateSafeFormulaExpression(
          cell.formulaExpr,
          buildRefMap(baseVals)
        );
      } else {
        // (C) 요구사항 3: 보증수리비(계약금액에 0.4805%), 중개수수료(계약금액에 2%) 등 계약금액 대비 비율 산출식 자동 적용
        const defaultRatio =
          item.defaultContractRatioPercent ??
          (item.id === "exp_warranty"
            ? 0.4805
            : item.id === "exp_brokerage"
            ? 2.0
            : undefined);
        const effectiveRatio =
          cell.contractRatioPercent !== undefined &&
          cell.contractRatioPercent !== null
            ? cell.contractRatioPercent
            : defaultRatio;

        if (
          effectiveRatio !== undefined &&
          cell.useContractRatioFormula !== false &&
          !cell.isManualOverride
        ) {
          isContractRatioLinked = true;
          appliedContractRatioPercent = effectiveRatio;
          const cPrice = baseVals["contract_price"] || 0;
          if (cPrice > 0) {
            baseAmount = cPrice * (effectiveRatio / 100);
          }
        }
      }

      const domesticPct = Math.max(
        0,
        Math.min(100, cell.krwSharePercent ?? item.defaultKrwSharePercent ?? 30)
      );
      const foreignShare = (100 - domesticPct) / 100;
      const rawSimAmount =
        isContractRatioLinked &&
        appliedContractRatioPercent !== undefined &&
        (simVals["contract_price"] || 0) > 0
          ? (simVals["contract_price"] || 0) *
            (appliedContractRatioPercent / 100)
          : baseAmount * (1 - foreignShare) +
            baseAmount * foreignShare * (projFx > 0 ? simFx / projFx : 1);

      const finalBaseAmount =
        item.unit === "USD" ? Math.round(baseAmount) : baseAmount;
      const finalSimAmount =
        item.unit === "USD" ? Math.round(rawSimAmount) : rawSimAmount;

      baseVals[item.id] = finalBaseAmount;
      simVals[item.id] = finalSimAmount;
      metaInfo[item.id] = {
        isExternalLinked: isExt,
        externalSourceSummary: extSummary,
        externalLinkDetail: extDetail,
        isChargeRateLinked: false,
        isContractRatioLinked,
        appliedContractRatioPercent,
        appliedFormulaExpr: cell.formulaExpr,
      };
    }
  });

  // 2단계: 공수 × 연동비 산출 항목 (labor_calc: 노무비, 설계비) 평가
  costItems
    .filter((i) => i.kind === "labor_calc")
    .forEach((item) => {
      const cell = project.cells?.[item.id];
      const hasFormula = Boolean(cell?.formulaExpr && cell.formulaExpr.trim());
      if (hasFormula || cell?.isManualOverride) {
        const manualVal = hasFormula && cell?.formulaExpr
          ? evaluateSafeFormulaExpression(cell.formulaExpr, buildRefMap(baseVals))
          : Number(cell?.rawValue) || 0;
        const krwShare =
          (cell?.krwSharePercent ?? item.defaultKrwSharePercent ?? 100) / 100;
        baseVals[item.id] = Math.round(manualVal);
        simVals[item.id] = Math.round(
          manualVal * (1 - krwShare) + manualVal * krwShare * (projFx / simFx)
        );
        metaInfo[item.id] = {
          ...(metaInfo[item.id] || { isExternalLinked: false, isChargeRateLinked: false }),
          appliedFormulaExpr: cell?.formulaExpr,
        };
      } else {
        const mhId = item.mhItemId || "";
        const rateId = item.rateItemId || "";
        const mhVal = baseVals[mhId] || 0;
        const baseRateVal = baseVals[rateId] || 0;
        const simRateVal = simVals[rateId] || 0;

        baseVals[item.id] = Math.round(mhVal * baseRateVal);
        simVals[item.id] = Math.round(mhVal * simRateVal);
      }
    });

  // 3단계: 그룹 합산 항목 (group_sum: 재료비, 경비) 평가 함수
  const evaluateGroupSums = () => {
    costItems
      .filter((i) => i.kind === "group_sum")
      .forEach((item) => {
        const cell = project.cells?.[item.id];
        const hasFormula = Boolean(
          cell?.formulaExpr && cell.formulaExpr.trim().length > 0
        );
        // 재료비(mat_group) 및 경비(exp_group)는 명시적인 수식(formulaExpr)이 설정된 경우에만 수식을 우선하고,
        // 그렇지 않으면 항상 하위 항목(장비+벌크+강재+부자재/운임 등)의 정확한 합산을 산출하여 불일치 방지
        if (hasFormula && cell?.formulaExpr) {
          const manualVal = evaluateSafeFormulaExpression(
            cell.formulaExpr,
            buildRefMap(baseVals)
          );
          const manualSimVal = evaluateSafeFormulaExpression(
            cell.formulaExpr,
            buildRefMap(simVals)
          );
          baseVals[item.id] = Math.round(manualVal);
          simVals[item.id] = Math.round(manualSimVal);
          metaInfo[item.id] = {
            ...(metaInfo[item.id] || {
              isExternalLinked: false,
              isChargeRateLinked: false,
            }),
            appliedFormulaExpr: cell?.formulaExpr,
          };
        } else {
          // formulaChildrenIds + parentId가 현재 그룹인 금액 항목 합산
          const defaultMatChildren =
            item.id === "mat_group"
              ? ["mat_equip", "mat_bulk", "mat_steel", "mat_sub_freight"]
              : [];
          const childIds = new Set<string>([
            ...defaultMatChildren,
            ...(item.formulaChildrenIds || []),
          ]);
          if (item.id === "exp_group") {
            childIds.delete("exp_warranty");
            childIds.delete("exp_brokerage");
          }
          costItems.forEach((ci) => {
            if (
              ci.parentId === item.id &&
              ci.unit === "USD" &&
              ci.id !== item.id &&
              !(
                item.id === "exp_group" &&
                (ci.id === "exp_warranty" || ci.id === "exp_brokerage")
              )
            ) {
              childIds.add(ci.id);
            }
          });
          let bSum = 0;
          let sSum = 0;
          childIds.forEach((cid) => {
            bSum += Math.round(baseVals[cid] || 0);
            sSum += Math.round(simVals[cid] || 0);
          });
          baseVals[item.id] = Math.round(bSum);
          simVals[item.id] = Math.round(sSum);
        }
      });
  };

  evaluateGroupSums();

  // 3.5단계: 만약 셀 수식(formulaExpr)이 상위 그룹([재료비], [노무비], [경비])이나 타 항목을 참조하고 있었다면 그룹 평가 후 한 번 더 재평가하여 정합성 보장
  let anyChildFormulaUpdated = false;
  costItems.forEach((item) => {
    if (item.id === "contract_price" || item.kind === "group_sum") return;
    const cell = project.cells?.[item.id];
    if (cell?.formulaExpr && cell.formulaExpr.trim().length > 0) {
      const valB = evaluateSafeFormulaExpression(
        cell.formulaExpr,
        buildRefMap(baseVals)
      );
      const valS = evaluateSafeFormulaExpression(
        cell.formulaExpr,
        buildRefMap(simVals)
      );
      const nextB = item.unit === "USD" ? Math.round(valB) : valB;
      const nextS = item.unit === "USD" ? Math.round(valS) : valS;
      if (baseVals[item.id] !== nextB || simVals[item.id] !== nextS) {
        baseVals[item.id] = nextB;
        simVals[item.id] = nextS;
        anyChildFormulaUpdated = true;
      }
    }
  });

  // 하위 항목 수식이 재평가된 경우 그룹 합산(재료비, 경비)을 즉시 재산출하여 100% 일치 보장
  if (anyChildFormulaUpdated) {
    evaluateGroupSums();
  }

  // 4단계: 상위 요약 항목 (제조원가, 총원가, 손익) 순차 평가
  const mfgItem = costItems.find((i) => i.id === "mfg_cost");
  if (mfgItem) {
    const cell = project.cells?.["mfg_cost"];
    const hasFormula = Boolean(cell?.formulaExpr && cell.formulaExpr.trim());
    if (hasFormula && cell?.formulaExpr) {
      baseVals["mfg_cost"] = Math.round(
        evaluateSafeFormulaExpression(cell.formulaExpr, buildRefMap(baseVals))
      );
      simVals["mfg_cost"] = Math.round(
        evaluateSafeFormulaExpression(cell.formulaExpr, buildRefMap(simVals))
      );
    } else {
      const rawChildren = mfgItem.formulaChildrenIds || [
        "mat_group",
        "labor_group",
        "exp_group",
        "exp_warranty",
        "exp_brokerage",
      ];
      const children = Array.from(
        new Set([...rawChildren, "exp_warranty", "exp_brokerage"])
      );
      baseVals["mfg_cost"] = Math.round(
        children.reduce((acc, cid) => acc + (baseVals[cid] || 0), 0)
      );
      simVals["mfg_cost"] = Math.round(
        children.reduce((acc, cid) => acc + (simVals[cid] || 0), 0)
      );
    }
  }

  const totalCostItem = costItems.find((i) => i.id === "total_cost");
  if (totalCostItem) {
    const cell = project.cells?.["total_cost"];
    const hasFormula = Boolean(cell?.formulaExpr && cell.formulaExpr.trim());
    if (hasFormula && cell?.formulaExpr) {
      baseVals["total_cost"] = Math.round(
        evaluateSafeFormulaExpression(cell.formulaExpr, buildRefMap(baseVals))
      );
      simVals["total_cost"] = Math.round(
        evaluateSafeFormulaExpression(cell.formulaExpr, buildRefMap(simVals))
      );
    } else {
      const children = totalCostItem.formulaChildrenIds || [
        "mfg_cost",
        "fx_interest",
      ];
      baseVals["total_cost"] = Math.round(
        children.reduce((acc, cid) => acc + (baseVals[cid] || 0), 0)
      );
      simVals["total_cost"] = Math.round(
        children.reduce((acc, cid) => acc + (simVals[cid] || 0), 0)
      );
    }
  }

  const contractPriceBase = baseVals["contract_price"] || 0;
  const contractPriceSim = simVals["contract_price"] || 0;
  const totalCostBase = baseVals["total_cost"] || 0;
  const totalCostSim = simVals["total_cost"] || 0;

  const profitCell = project.cells?.["profit_loss"];
  const hasProfitFormula = Boolean(
    profitCell?.formulaExpr && profitCell.formulaExpr.trim()
  );
  if (hasProfitFormula && profitCell?.formulaExpr) {
    baseVals["profit_loss"] = Math.round(
      evaluateSafeFormulaExpression(
        profitCell.formulaExpr,
        buildRefMap(baseVals)
      )
    );
    simVals["profit_loss"] = Math.round(
      evaluateSafeFormulaExpression(
        profitCell.formulaExpr,
        buildRefMap(simVals)
      )
    );
  } else {
    baseVals["profit_loss"] = Math.round(contractPriceBase - totalCostBase);
    simVals["profit_loss"] = Math.round(contractPriceSim - totalCostSim);
  }

  // 5단계: 선택된 비율 산출 기준(분모)에 따른 각 항목별 비율(%) 계산
  const baseDenominator =
    ratioBasis === "mfg_cost"
      ? baseVals["mfg_cost"] || 1
      : ratioBasis === "contract_price"
      ? contractPriceBase || 1
      : totalCostBase || 1;

  const simDenominator =
    ratioBasis === "mfg_cost"
      ? simVals["mfg_cost"] || 1
      : ratioBasis === "contract_price"
      ? contractPriceSim || 1
      : totalCostSim || 1;

  const evaluatedCells: Record<string, EvaluatedCellResult> = {};

  costItems.forEach((item) => {
    const bVal = baseVals[item.id] || 0;
    const sVal = simVals[item.id] || 0;
    const m = metaInfo[item.id] || {
      isExternalLinked: false,
      isChargeRateLinked: false,
    };

    let ratioPercent = 0;
    let simulatedRatioPercent = 0;

    if (item.id === "profit_loss") {
      ratioPercent =
        contractPriceBase > 0 ? (bVal / contractPriceBase) * 100 : 0;
      simulatedRatioPercent =
        contractPriceSim > 0 ? (sVal / contractPriceSim) * 100 : 0;
    } else if (item.unit === "USD") {
      ratioPercent = baseDenominator > 0 ? (bVal / baseDenominator) * 100 : 0;
      simulatedRatioPercent =
        simDenominator > 0 ? (sVal / simDenominator) * 100 : 0;
    }

    evaluatedCells[item.id] = {
      baseUsdValue: bVal,
      simulatedUsdValue: sVal,
      varianceFromFx: sVal - bVal,
      ratioPercent,
      simulatedRatioPercent,
      isExternalLinked: m.isExternalLinked,
      externalSourceSummary: m.externalSourceSummary,
      externalLinkDetail: m.externalLinkDetail,
      isChargeRateLinked: m.isChargeRateLinked,
      chargeRateSummary: m.chargeRateSummary,
      krwEquivalent: m.krwEquivalent,
      isContractRatioLinked: m.isContractRatioLinked,
      appliedContractRatioPercent: m.appliedContractRatioPercent,
      appliedFormulaExpr: m.appliedFormulaExpr,
    };
  });

  // 6단계: 손익분기(BEP: 총원가 == 계약금액) 환율 역산
  let breakEvenExchangeRate = projFx;
  if (contractPriceBase > 0 && totalCostBase > 0) {
    const fxDelta = totalCostSim !== totalCostBase && simFx !== projFx
      ? (totalCostSim - totalCostBase) / (projFx / simFx - 1)
      : totalCostBase * 0.58;
    const krwLinkedUsdAtProjFx = Math.max(1, fxDelta);
    const fixedUsdPortion = totalCostBase - krwLinkedUsdAtProjFx;
    const remainingUsdForKrw = contractPriceBase - fixedUsdPortion;
    if (remainingUsdForKrw > 0) {
      breakEvenExchangeRate = Math.round((krwLinkedUsdAtProjFx * projFx) / remainingUsdForKrw);
    }
  }

  return {
    projectId: project.id,
    cells: evaluatedCells,
    totalMaterialUsd: baseVals["mat_group"] || 0,
    totalLaborUsd: baseVals["labor_group"] || 0,
    totalExpenseUsd: baseVals["exp_group"] || 0,
    mfgCostUsd: baseVals["mfg_cost"] || 0,
    totalCostUsd: totalCostBase,
    contractPriceUsd: contractPriceBase,
    profitLossUsd: baseVals["profit_loss"] || 0,
    profitMarginPercent:
      contractPriceBase > 0 ? ((baseVals["profit_loss"] || 0) / contractPriceBase) * 100 : 0,
    simTotalCostUsd: totalCostSim,
    simProfitLossUsd: simVals["profit_loss"] || 0,
    simProfitMarginPercent:
      contractPriceSim > 0 ? ((simVals["profit_loss"] || 0) / contractPriceSim) * 100 : 0,
    breakEvenExchangeRate,
  };
}

/**
 * 단위 스케일에 맞춘 금액 포맷터 (기본 달러 $ 통화 기호 포함)
 */
export function formatShipPriceValue(
  val: number,
  unit: "USD" | "MH" | "USD_PER_MH",
  unitScale: AmountUnitScale,
  showCurrencySymbol: boolean = true
): string {
  if (!Number.isFinite(val)) return showCurrencySymbol && unit !== "MH" ? "$0" : "0";
  if (unit === "MH") {
    return new Intl.NumberFormat("en-US", {
      maximumFractionDigits: 0,
    }).format(Math.round(val));
  }
  if (unit === "USD_PER_MH") {
    const absStr = new Intl.NumberFormat("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Math.abs(val));
    const sign = val < 0 ? "-" : "";
    return showCurrencySymbol ? `${sign}$${absStr}` : `${sign}${absStr}`;
  }

  // USD 금액일 경우 unitScale 적용 및 기본 달러($) 기호 표시
  const sign = val < 0 ? "-" : "";
  const absVal = Math.abs(val);
  let numStr = "0";

  if (unitScale === "M_USD") {
    numStr = new Intl.NumberFormat("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(absVal / 1_000_000);
  } else if (unitScale === "K_USD") {
    numStr = new Intl.NumberFormat("en-US", {
      maximumFractionDigits: 0,
    }).format(Math.round(absVal / 1_000));
  } else {
    numStr = new Intl.NumberFormat("en-US", {
      maximumFractionDigits: 0,
    }).format(Math.round(absVal));
  }

  return showCurrencySymbol ? `${sign}$${numStr}` : `${sign}${numStr}`;
}

export function getUnitScaleLabel(unitScale: AmountUnitScale): string {
  if (unitScale === "M_USD") return "백만불 ($M)";
  if (unitScale === "K_USD") return "천불 ($K)";
  return "달러 ($)";
}

export function getUnitScaleShort(unitScale: AmountUnitScale): string {
  if (unitScale === "M_USD") return "$M";
  if (unitScale === "K_USD") return "$K";
  return "$";
}

export function formatScaledUsd(
  val: number,
  unitScale: AmountUnitScale,
  showCurrencySymbol: boolean = true
): string {
  return formatShipPriceValue(val, "USD", unitScale, showCurrencySymbol);
}

