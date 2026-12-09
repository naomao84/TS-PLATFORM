/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Requirement, Column } from "../../types";

export interface ShipProjectItem {
  id: string;
  title: string;
  isBaseline?: boolean;
  customColumns: Record<string, any>;
}

export interface ShipSpecItem {
  id: string;
  label: string;
  isRatioMode?: boolean;
  ratioBaseProjectId?: string;
  decimalPlaces?: number;
  formula?: string | any[];
  unit?: string;
}

export interface SpecRatioOption {
  id: string; // e.g. "NONE", "CUSTOM", or "${projId}__${specId}"
  projId?: string;
  projTitle?: string;
  specId?: string;
  specLabel?: string;
  ratio: number;
  ratioStr: string;
  displayLabel: string;
  isCustom?: boolean;
  isNone?: boolean;
}

// Comma-cleansed numeric parser
export const parseCleanNumber = (val: any): number => {
  if (val === undefined || val === null || val === "") return NaN;
  if (typeof val === "number") return isNaN(val) ? NaN : val;
  const cleaned = String(val).replace(/,/g, "").trim();
  const match = cleaned.match(/-?\d+(?:\.\d+)?/);
  return match ? parseFloat(match[0]) : NaN;
};

// Compute single spec value for a project (formula or direct column)
export const computeShipSpecValue = (
  proj: Requirement | ShipProjectItem,
  spec: Column | ShipSpecItem
): { rawValue: string; numericValue: number } => {
  if (!proj || !spec) return { rawValue: "", numericValue: NaN };

  if (spec.formula) {
    try {
      const tokens = typeof spec.formula === "string" ? JSON.parse(spec.formula) : spec.formula;
      if (Array.isArray(tokens) && tokens.length > 0) {
        let expr = "";
        for (let i = 0; i < tokens.length; i++) {
          const t = tokens[i];
          if (!t) break;
          if (i % 2 === 0) {
            let v = NaN;
            if (proj.customColumns?.[t] !== undefined) {
              v = parseCleanNumber(proj.customColumns[t]);
            } else {
              v = parseCleanNumber(t);
            }
            if (isNaN(v)) v = 0;
            expr += v;
          } else {
            if (!tokens[i + 1]) break;
            if (["+", "-", "*", "/"].includes(t)) {
              expr += t;
            } else {
              break;
            }
          }
        }
        if (expr) {
          const result = new Function("return " + expr)();
          if (isFinite(result) && !isNaN(result)) {
            const dp = typeof spec.decimalPlaces === "number" ? spec.decimalPlaces : 2;
            const num = Number(result);
            return { rawValue: num.toFixed(dp), numericValue: num };
          }
        }
      }
    } catch {
      // fallback
    }
  }

  const raw = proj.customColumns?.[spec.id] ?? "";
  const num = parseCleanNumber(raw);
  return { rawValue: String(raw), numericValue: num };
};

// Retrieve projects from tabDataMap.ship_info
export const getShipInfoProjects = (tabDataMap?: Record<string, any>): Requirement[] => {
  const shipInfoTab = tabDataMap?.["ship_info"];
  if (!shipInfoTab || !Array.isArray(shipInfoTab.requirements)) return [];
  return shipInfoTab.requirements;
};

// Retrieve spec columns from tabDataMap.ship_info
export const getShipInfoSpecs = (tabDataMap?: Record<string, any>): Column[] => {
  const shipInfoTab = tabDataMap?.["ship_info"];
  if (!shipInfoTab || !Array.isArray(shipInfoTab.columns)) return [];
  // Exclude non-spec metadata columns like 'id', 'custom_index'
  return shipInfoTab.columns.filter(
    (c: Column) => c.id !== "id" && c.id !== "custom_index" && !c.id.startsWith("_")
  );
};

// Compute ratio of target project against base project for a specific spec
export const computeShipSpecRatio = (
  targetProj: Requirement | ShipProjectItem,
  spec: Column | ShipSpecItem,
  allProjects: Requirement[],
  customBaseProjId?: string
): {
  ratio: number;
  ratioStr: string;
  baseProj?: Requirement;
  currVal: number;
  baseVal: number;
} => {
  const baseProjId =
    customBaseProjId ||
    spec.ratioBaseProjectId ||
    allProjects[0]?.id;

  const baseProj = allProjects.find((p) => p.id === baseProjId) || allProjects[0];

  const currCalc = computeShipSpecValue(targetProj, spec);
  const baseCalc = baseProj ? computeShipSpecValue(baseProj, spec) : { rawValue: "", numericValue: NaN };

  const currVal = currCalc.numericValue;
  const baseVal = baseCalc.numericValue;

  if (targetProj.id === baseProj?.id) {
    return { ratio: 1.0, ratioStr: "1.00", baseProj, currVal, baseVal };
  }

  if (!isNaN(currVal) && !isNaN(baseVal) && baseVal !== 0) {
    const rawRatio = currVal / baseVal;
    const rounded = Math.round(rawRatio * 100) / 100;
    return {
      ratio: rounded,
      ratioStr: rounded.toFixed(2),
      baseProj,
      currVal,
      baseVal,
    };
  }

  return { ratio: 1.0, ratioStr: "1.00", baseProj, currVal: isNaN(currVal) ? 0 : currVal, baseVal: isNaN(baseVal) ? 0 : baseVal };
};
