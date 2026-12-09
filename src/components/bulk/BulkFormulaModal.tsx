/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { X, Plus, Trash2, Check, Calculator, Layers, ArrowRight, HelpCircle } from "lucide-react";
import { BULK_FIELDS } from "./bulkData";
import { Requirement } from "../../types";
import { resolveColumnValue } from "../Spreadsheet";

export interface FormulaTerm {
  op: "+" | "-";
  tabId: string;
  amountColId?: string;
}

interface BulkFormulaModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetRow: Requirement | null;
  allRows?: Requirement[];
  onSelectTargetRow?: (row: Requirement) => void;
  subTabs: Record<string, { requirements: Requirement[]; columns: any[] }>;
  targetAmountCols?: { id: string; label: string }[];
  initialTargetAmountColId?: string;
  onApplyFormula: (
    rowId: string,
    calculatedData: {
      amount: number;
      converted_amount: number;
      swbsSums: Record<string, number>;
      sourceMode: "single" | "multi";
      sourceTabId?: string;
      sourceAmountColId?: string;
      sourceTerms?: FormulaTerm[];
      remarks?: string;
    },
    targetAmountColId?: string
  ) => void;
  onResetFormulaOverride?: (rowId: string, targetAmountColId: string) => void;
  onApplyColumnLinkage?: (targetColId: string, sourceColId: string, sourceColLabel?: string) => void;
}

const parseNum = (v: any): number => {
  if (typeof v === "number") return isNaN(v) || !isFinite(v) ? 0 : v;
  if (v === undefined || v === null || v === "" || v === "-") return 0;
  const str = String(v).trim();
  if (!str || str === "-" || str.startsWith("=") || str.startsWith("Error")) return 0;
  const clean = str
    .replace(/[$,₩￦€¥£\s]/g, "")
    .replace(/^(W|KRW|USD|EUR|JPY|GBP)/i, "")
    .replace(/(원|달러|USD|KRW|EUR|JPY|GBP)/gi, "")
    .replace(/,/g, "")
    .trim();
  if (/^[-+]?[0-9]+(\.[0-9]+)?([eE][-+]?[0-9]+)?$/.test(clean)) {
    const n = parseFloat(clean);
    return isNaN(n) || !isFinite(n) ? 0 : n;
  }
  const cleaned = str.replace(/[^0-9.-]/g, "").trim();
  const n = parseFloat(cleaned);
  return isNaN(n) || !isFinite(n) ? 0 : n;
};

export default function BulkFormulaModal({
  isOpen,
  onClose,
  targetRow,
  allRows = [],
  onSelectTargetRow,
  subTabs,
  targetAmountCols = [],
  initialTargetAmountColId = "amount_1",
  onApplyFormula,
  onResetFormulaOverride,
  onApplyColumnLinkage,
}: BulkFormulaModalProps) {
  if (!isOpen || !targetRow) return null;

  const [selectedTargetColId, setSelectedTargetColId] = useState<string>(initialTargetAmountColId || "amount_1");

  // 1. Initial State setup from targetRow
  const initialMode = (targetRow.customColumns?.source_tab_mode as "single" | "multi") || "single";
  const initialSingleTab =
    targetRow.customColumns?.source_tab_id ||
    BULK_FIELDS.find((f) => f.name === targetRow.customColumns?.field || f.name === targetRow.title)?.id ||
    "hull";
  const initialSingleAmountCol = targetRow.customColumns?.source_amount_col_id || "quote_amount";

  let initialTerms: FormulaTerm[] = [];
  try {
    if (targetRow.customColumns?.source_terms) {
      initialTerms = JSON.parse(targetRow.customColumns.source_terms);
    }
  } catch (e) {}

  if (!Array.isArray(initialTerms) || initialTerms.length === 0) {
    initialTerms = [{ op: "+", tabId: initialSingleTab, amountColId: initialSingleAmountCol }];
  }

  const [mode, setMode] = useState<"single" | "multi">(initialMode);
  const [singleTabId, setSingleTabId] = useState<string>(initialSingleTab);
  const [singleAmountColId, setSingleAmountColId] = useState<string>(initialSingleAmountCol);
  const [terms, setTerms] = useState<FormulaTerm[]>(initialTerms);

  // Sync state when targetRow or selectedTargetColId changes
  useEffect(() => {
    if (!targetRow) return;
    const override = targetRow.customColumns?.source_overrides?.[selectedTargetColId];
    if (override) {
      setMode(override.mode || "single");
      setSingleTabId(override.sourceTabId || "hull");
      setSingleAmountColId(override.sourceAmountColId || "quote_amount");
      if (Array.isArray(override.sourceTerms) && override.sourceTerms.length > 0) {
        setTerms(override.sourceTerms);
      }
      return;
    }

    const newMode = (targetRow.customColumns?.source_tab_mode as "single" | "multi") || "single";
    const newSingleTab =
      targetRow.customColumns?.source_tab_id ||
      BULK_FIELDS.find((f) => f.name === targetRow.customColumns?.field || f.name === targetRow.title)?.id ||
      "hull";
    const newSingleAmountCol = targetRow.customColumns?.source_amount_col_id || "quote_amount";

    let newTerms: FormulaTerm[] = [];
    try {
      if (targetRow.customColumns?.source_terms) {
        newTerms = JSON.parse(targetRow.customColumns.source_terms);
      }
    } catch (e) {}
    if (!Array.isArray(newTerms) || newTerms.length === 0) {
      newTerms = [{ op: "+", tabId: newSingleTab, amountColId: newSingleAmountCol }];
    }

    setMode(newMode);
    setSingleTabId(newSingleTab);
    setSingleAmountColId(newSingleAmountCol);
    setTerms(newTerms);
  }, [targetRow, selectedTargetColId]);

  // Helper to resolve cell value from a requirement
  const getRequirementColumnValue = (r: any, targetColId: string, cols: any[] = []): number => {
    if (!r || !targetColId) return 0;

    const colObj = cols.find((c: any) => c && (c.id === targetColId || c.label === targetColId));
    if (!colObj && (targetColId === "converted_amount" || targetColId === "금액(재료비)")) {
      const mQty = parseNum(r.customColumns?.material_qty ?? r.customColumns?.["물량(재료비)"] ?? r.customColumns?.quantity ?? r.customColumns?.["물량"]);
      const qPrice = parseNum(r.customColumns?.quote_price ?? r.customColumns?.["견적 단가"] ?? r.customColumns?.["견적단가"] ?? r.customColumns?.base_price ?? r.customColumns?.["기준단가"]);
      const res = mQty * qPrice;
      if (res > 0) return res;
    }

    const enrichedMap: Record<string, any> = {};
    if (subTabs) {
      Object.keys(subTabs).forEach((subId) => {
        enrichedMap[`bulk_${subId}`] = subTabs[subId];
      });
    }

    if (colObj) {
      const actualColId = colObj.id;
      const isCalcCol =
        colObj.type === "formula" ||
        colObj.type === "inflation_pv" ||
        colObj.type === "inflation_pv_bulk" ||
        colObj.type === "partial_quote_sum" ||
        colObj.type === "currency_usd" ||
        colObj.type === "lookup" ||
        colObj.type === "data_ref" ||
        colObj.type === "rollup" ||
        colObj.type === "ship_info_data" ||
        colObj.type === "wbs" ||
        colObj.type === "linked" ||
        Boolean(colObj.formula && String(colObj.formula).trim() !== "");

      const rawCell =
        colObj.isCustom !== false
          ? (r.customColumns?.[actualColId] ?? (colObj.label ? r.customColumns?.[colObj.label] : undefined))
          : ((r as any)[actualColId] ?? r.customColumns?.[actualColId]);
      const isCellFormula = typeof rawCell === "string" && rawCell.trim().startsWith("=");

      if (isCalcCol || isCellFormula) {
        try {
          const resolved = resolveColumnValue(r, actualColId, cols, enrichedMap, [], {});
          return parseNum(resolved);
        } catch (e) {
          return 0;
        }
      }

      let rawVal = rawCell;
      if (rawVal === undefined || rawVal === null || rawVal === "") {
        try {
          rawVal = resolveColumnValue(r, actualColId, cols, enrichedMap, [], {});
        } catch (e) {}
      }
      return parseNum(rawVal);
    }

    const rawVal = r.customColumns?.[targetColId] ?? (r as any)[targetColId];
    if (rawVal && typeof rawVal === "string" && rawVal.trim().startsWith("=")) {
      try {
        const resolved = resolveColumnValue(r, targetColId, cols, enrichedMap, [], {});
        return parseNum(resolved);
      } catch (e) {
        return 0;
      }
    }

    return parseNum(rawVal);
  };

  // Helper to compute subtab totals based on selected amount column
  const getSubTabSummary = (tabId: string, amountColId: string = "quote_amount") => {
    const tab = subTabs[tabId];
    if (!tab || !Array.isArray(tab.requirements)) {
      return {
        amount: 0,
        converted: 0,
        swbs: { swbs_100: 0, swbs_200: 0, swbs_300: 0, swbs_400: 0, swbs_500: 0, swbs_600: 0, swbs_700: 0 },
        count: 0,
      };
    }

    const tabCols = tab.columns && tab.columns.length > 0 ? tab.columns : [];
    let amount = 0;
    let converted = 0;
    const swbs: Record<string, number> = {
      swbs_100: 0,
      swbs_200: 0,
      swbs_300: 0,
      swbs_400: 0,
      swbs_500: 0,
      swbs_600: 0,
      swbs_700: 0,
    };

    tab.requirements.forEach((r) => {
      const amt = getRequirementColumnValue(r, amountColId, tabCols);
      const mQty = parseNum(r.customColumns?.material_qty ?? r.customColumns?.["물량(재료비)"] ?? r.customColumns?.quantity ?? r.customColumns?.["물량"]);
      const qPrice = parseNum(r.customColumns?.quote_price ?? r.customColumns?.["견적 단가"] ?? r.customColumns?.["견적단가"] ?? r.customColumns?.base_price ?? r.customColumns?.["기준단가"]);
      const conv = mQty * qPrice;
      const swbsCode = String(r.customColumns?.swbs_code || r.customColumns?.swbs || r.customColumns?.["swbs code"] || "");

      amount += amt;
      converted += conv;

      if (swbsCode.startsWith("1")) swbs.swbs_100 += amt;
      else if (swbsCode.startsWith("2")) swbs.swbs_200 += amt;
      else if (swbsCode.startsWith("3")) swbs.swbs_300 += amt;
      else if (swbsCode.startsWith("4")) swbs.swbs_400 += amt;
      else if (swbsCode.startsWith("5")) swbs.swbs_500 += amt;
      else if (swbsCode.startsWith("6")) swbs.swbs_600 += amt;
      else if (swbsCode.startsWith("7")) swbs.swbs_700 += amt;
    });

    return { amount, converted, swbs, count: tab.requirements.length };
  };

  // Get available amount column options for a given subTab (shows all available columns)
  const getSubTabAmountColumns = (tabId: string) => {
    const rawCols = subTabs[tabId]?.columns;
    const baseCols = rawCols && rawCols.length > 0 ? rawCols : [];
    const reqs = subTabs[tabId]?.requirements || [];

    // Collect columns from columns definition
    const colMap = new Map<string, { id: string; label: string; rawLabel: string }>();

    // Standard columns always present
    colMap.set("quote_amount", { id: "quote_amount", label: "견적금액(1) (기본)", rawLabel: "견적금액(1)" });
    colMap.set("converted_amount", { id: "converted_amount", label: "금액(재료비)", rawLabel: "금액(재료비)" });
    colMap.set("base_price", { id: "base_price", label: "기준단가", rawLabel: "기준단가" });
    colMap.set("quote_price", { id: "quote_price", label: "견적 단가", rawLabel: "견적 단가" });
    colMap.set("quantity", { id: "quantity", label: "물량", rawLabel: "물량" });
    colMap.set("material_qty", { id: "material_qty", label: "물량(재료비)", rawLabel: "물량(재료비)" });

    // Add all defined columns
    baseCols.forEach((c: any) => {
      if (c && c.id && !["checkbox", "checkbox_multi", "button", "status"].includes(c.type)) {
        colMap.set(c.id, {
          id: c.id,
          label: `${c.label || c.id} ${c.id === "quote_amount" ? "(기본 견적금액)" : c.type === "number" ? "(숫자)" : c.isCustom ? "(커스텀)" : ""}`,
          rawLabel: c.label || c.id,
        });
      }
    });

    // Also scan requirements for any custom columns not in column list
    reqs.forEach((r: any) => {
      if (r && r.customColumns) {
        Object.keys(r.customColumns).forEach((k) => {
          if (!colMap.has(k) && !["swbs_code", "source_terms", "source_tab_mode", "source_tab_id", "source_amount_col_id"].includes(k)) {
            colMap.set(k, {
              id: k,
              label: `${k} (커스텀 열)`,
              rawLabel: k,
            });
          }
        });
      }
    });

    return Array.from(colMap.values());
  };

  // Compute preview result
  let previewAmount = 0;
  let previewConverted = 0;
  const previewSwbs: Record<string, number> = {
    swbs_100: 0,
    swbs_200: 0,
    swbs_300: 0,
    swbs_400: 0,
    swbs_500: 0,
    swbs_600: 0,
    swbs_700: 0,
  };

  if (mode === "single") {
    const sum = getSubTabSummary(singleTabId, singleAmountColId);
    previewAmount = sum.amount;
    previewConverted = sum.converted;
    Object.keys(previewSwbs).forEach((k) => {
      previewSwbs[k] = sum.swbs[k];
    });
  } else {
    terms.forEach((t) => {
      const sum = getSubTabSummary(t.tabId, t.amountColId || "quote_amount");
      const sign = t.op === "+" ? 1 : -1;
      previewAmount += sign * sum.amount;
      previewConverted += sign * sum.converted;
      Object.keys(previewSwbs).forEach((k) => {
        previewSwbs[k] += sign * sum.swbs[k];
      });
    });
  }

  const handleAddTerm = () => {
    setTerms((prev) => [...prev, { op: "+", tabId: "hull", amountColId: "quote_amount" }]);
  };

  const handleRemoveTerm = (index: number) => {
    if (terms.length <= 1) return;
    setTerms((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleTermChange = (index: number, field: keyof FormulaTerm, value: string) => {
    setTerms((prev) =>
      prev.map((t, idx) => (idx === index ? { ...t, [field]: value } : t))
    );
  };

  const handleSave = () => {
    let remarks = "";
    if (mode === "single") {
      const fName = BULK_FIELDS.find((f) => f.id === singleTabId)?.name || singleTabId;
      const colLabel =
        getSubTabAmountColumns(singleTabId).find((c) => c.id === singleAmountColId)?.rawLabel || singleAmountColId;
      remarks = `${fName} [${colLabel}] 연동`;
    } else {
      const formulaStr = terms
        .map((t, i) => {
          const fName = BULK_FIELDS.find((f) => f.id === t.tabId)?.name || t.tabId;
          const colLabel =
            getSubTabAmountColumns(t.tabId).find((c) => c.id === t.amountColId)?.rawLabel || "";
          const termLabel = colLabel && t.amountColId !== "quote_amount" ? `${fName}(${colLabel})` : fName;
          return i === 0 && t.op === "+" ? termLabel : `${t.op} ${termLabel}`;
        })
        .join(" ");
      remarks = `수식 연동: ${formulaStr}`;
    }

    onApplyFormula(
      targetRow.id,
      {
        amount: Math.round(previewAmount),
        converted_amount: Math.round(previewConverted),
        swbsSums: previewSwbs,
        sourceMode: mode,
        sourceTabId: mode === "single" ? singleTabId : undefined,
        sourceAmountColId: mode === "single" ? singleAmountColId : undefined,
        sourceTerms: mode === "multi" ? terms : undefined,
        remarks,
      },
      selectedTargetColId
    );
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-fade-slide-up">
      <div className="bg-brand-surface border border-brand-outline-variant rounded-2xl shadow-2xl max-w-2xl w-full flex flex-col overflow-hidden text-brand-on-surface">
        {/* Header */}
        <div className="px-5 py-4 border-b border-brand-outline-variant flex items-center justify-between bg-brand-surface-high">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-violet-500/15 text-violet-400 flex items-center justify-center border border-violet-500/30">
              <Calculator className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-brand-on-surface flex items-center gap-2">
                <span>분석 시트 금액열 세부탭 연동 및 수식 설정</span>
              </h3>
              <p className="text-xs text-brand-on-surface-variant">
                세부탭 및 견적금액 필드를 드롭박스로 선택하거나, 여러 세부탭의 합계를(+/-)로 합산 연동합니다.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 flex flex-col gap-4 overflow-y-auto max-h-[75vh] custom-scrollbar">
          {/* Target Row (Field) Selector */}
          {allRows.length > 0 && onSelectTargetRow && (
            <div className="flex items-center justify-between p-3 bg-brand-surface-high/60 rounded-xl border border-brand-outline-variant">
              <label className="text-xs font-bold text-brand-on-surface flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-brand-primary" />
                <span>대상 분석 행(분야) 선택:</span>
              </label>
              <select
                value={targetRow.id}
                onChange={(e) => {
                  const selected = allRows.find((r) => r.id === e.target.value);
                  if (selected) onSelectTargetRow(selected);
                }}
                className="px-3 py-1.5 bg-brand-surface text-xs font-bold text-brand-on-surface border border-brand-outline-variant rounded-lg focus:outline-none focus:border-brand-primary cursor-pointer"
              >
                {allRows.map((r, idx) => (
                  <option key={r.id} value={r.id}>
                    {idx + 1}. {r.customColumns?.field || r.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Target Amount Column Selector (견적금액(1), 견적금액(2)...) */}
          {targetAmountCols && targetAmountCols.length > 0 && (
            <div className="flex items-center justify-between p-3 bg-brand-surface-high/60 rounded-xl border border-brand-outline-variant">
              <label className="text-xs font-bold text-brand-on-surface flex items-center gap-1.5">
                <Calculator className="w-3.5 h-3.5 text-violet-400" />
                <span>설정 대상 견적금액 열:</span>
              </label>
              <div className="flex items-center gap-2">
                <select
                  value={selectedTargetColId}
                  onChange={(e) => setSelectedTargetColId(e.target.value)}
                  className="px-3 py-1.5 bg-brand-surface text-xs font-bold text-brand-on-surface border border-brand-outline-variant rounded-lg focus:outline-none focus:border-violet-500 cursor-pointer"
                >
                  {targetAmountCols.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
                {targetRow.customColumns?.source_overrides?.[selectedTargetColId] && onResetFormulaOverride && (
                  <button
                    type="button"
                    onClick={() => {
                      onResetFormulaOverride(targetRow.id, selectedTargetColId);
                      onClose();
                    }}
                    className="px-2.5 py-1 text-xs text-amber-400 hover:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 rounded-lg transition-colors cursor-pointer"
                    title="수동 수식을 삭제하고 세부탭 열 명칭 기반 자동 매핑으로 복원합니다"
                  >
                    자동 매핑으로 복원
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Mode Switcher */}
          <div className="flex items-center p-1 bg-brand-surface-lowest rounded-xl border border-brand-outline-variant">
            <button
              type="button"
              onClick={() => setMode("single")}
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                mode === "single"
                  ? "bg-brand-primary text-white shadow-sm"
                  : "text-brand-on-surface-variant hover:text-brand-on-surface"
              }`}
            >
              <span>단일 세부탭 연동</span>
            </button>
            <button
              type="button"
              onClick={() => setMode("multi")}
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                mode === "multi"
                  ? "bg-violet-600 text-white shadow-sm"
                  : "text-brand-on-surface-variant hover:text-brand-on-surface"
              }`}
            >
              <Calculator className="w-3.5 h-3.5" />
              <span>여러 세부탭 합산 수식 (+ / -)</span>
            </button>
          </div>

          {/* Mode: Single */}
          {mode === "single" && (
            <div className="bg-brand-surface-high/50 p-4 rounded-xl border border-brand-outline-variant flex flex-col gap-3.5">
              <div>
                <label className="text-xs font-bold text-brand-on-surface flex items-center gap-1.5 mb-1.5">
                  <Layers className="w-3.5 h-3.5 text-brand-primary" />
                  <span>1. 연동할 세부탭 선택 (14개 세부 분야)</span>
                </label>
                <select
                  value={singleTabId}
                  onChange={(e) => setSingleTabId(e.target.value)}
                  className="w-full px-3 py-2 bg-brand-surface text-xs font-semibold border border-brand-outline-variant rounded-lg text-brand-on-surface focus:outline-none focus:border-brand-primary cursor-pointer"
                >
                  {BULK_FIELDS.map((f, idx) => {
                    const s = getSubTabSummary(f.id, singleAmountColId);
                    return (
                      <option key={f.id} value={f.id}>
                        {idx + 1}. {f.name} (품목 {s.count}개, ₩{s.amount.toLocaleString()}원)
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-brand-on-surface flex items-center gap-1.5 mb-1.5">
                  <Calculator className="w-3.5 h-3.5 text-emerald-400" />
                  <span>2. 가져올 견적금액 항목(열) 선택</span>
                </label>
                <select
                  value={singleAmountColId}
                  onChange={(e) => setSingleAmountColId(e.target.value)}
                  className="w-full px-3 py-2 bg-brand-surface text-xs font-semibold border border-brand-outline-variant rounded-lg text-brand-on-surface focus:outline-none focus:border-brand-primary cursor-pointer"
                >
                  {getSubTabAmountColumns(singleTabId).map((col) => (
                    <option key={col.id} value={col.id}>
                      {col.label}
                    </option>
                  ))}
                </select>
              </div>

              <p className="text-[11px] text-brand-on-surface-variant flex items-center gap-1">
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                선택한 세부탭의 해당 금액 합계 및 SWBS 코드가 실시간 연동 집계됩니다.
              </p>
            </div>
          )}

          {/* Mode: Multi Formula */}
          {mode === "multi" && (
            <div className="bg-brand-surface-high/50 p-4 rounded-xl border border-brand-outline-variant flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-violet-400 flex items-center gap-1.5">
                  <Calculator className="w-3.5 h-3.5" />
                  <span>세부탭 수식 구성 (각 항별 덧셈 / 뺄셈)</span>
                </label>
                <button
                  type="button"
                  onClick={handleAddTerm}
                  className="px-2.5 py-1 bg-violet-600/20 hover:bg-violet-600/30 text-violet-400 border border-violet-500/30 rounded-lg text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>항 추가</span>
                </button>
              </div>

              {/* Terms List */}
              <div className="flex flex-col gap-2">
                {terms.map((term, idx) => {
                  const sum = getSubTabSummary(term.tabId, term.amountColId || "quote_amount");
                  const amountCols = getSubTabAmountColumns(term.tabId);
                  return (
                    <div
                      key={idx}
                      className="flex flex-wrap items-center gap-2 p-2 bg-brand-surface rounded-lg border border-brand-outline-variant"
                    >
                      {/* Operator (+ or -) */}
                      <select
                        value={term.op}
                        onChange={(e) => handleTermChange(idx, "op", e.target.value)}
                        className={`w-14 px-2 py-1.5 bg-brand-surface-high border rounded text-xs font-bold font-mono text-center cursor-pointer ${
                          term.op === "+" ? "text-emerald-400 border-emerald-500/30" : "text-rose-400 border-rose-500/30"
                        }`}
                      >
                        <option value="+">+</option>
                        <option value="-">-</option>
                      </select>

                      {/* Sub-Tab Dropdown */}
                      <select
                        value={term.tabId}
                        onChange={(e) => handleTermChange(idx, "tabId", e.target.value)}
                        className="flex-1 min-w-[140px] px-3 py-1.5 bg-brand-surface-high border border-brand-outline-variant rounded text-xs font-medium text-brand-on-surface focus:outline-none focus:border-violet-500 cursor-pointer"
                      >
                        {BULK_FIELDS.map((f, fIdx) => (
                          <option key={f.id} value={f.id}>
                            {fIdx + 1}. {f.name}
                          </option>
                        ))}
                      </select>

                      {/* Amount Column Dropdown */}
                      <select
                        value={term.amountColId || "quote_amount"}
                        onChange={(e) => handleTermChange(idx, "amountColId", e.target.value)}
                        className="w-36 px-2 py-1.5 bg-brand-surface-high border border-brand-outline-variant rounded text-xs font-medium text-brand-on-surface focus:outline-none focus:border-violet-500 cursor-pointer"
                      >
                        {amountCols.map((col) => (
                          <option key={col.id} value={col.id}>
                            {col.label.replace(" (기본)", "")}
                          </option>
                        ))}
                      </select>

                      {/* Sub-Tab Value */}
                      <span className="text-xs font-sans font-semibold text-brand-on-surface-variant px-1 whitespace-nowrap min-w-[90px] text-right">
                        {term.op}₩{sum.amount.toLocaleString()}
                      </span>

                      {/* Remove Term Button */}
                      <button
                        type="button"
                        onClick={() => handleRemoveTerm(idx)}
                        disabled={terms.length <= 1}
                        className="p-1 rounded text-brand-on-surface-variant hover:text-brand-error disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Formula String Preview */}
              <div className="p-2.5 bg-violet-500/10 border border-violet-500/20 rounded-lg text-xs font-mono text-violet-300">
                수식:{" "}
                {terms
                  .map((t, i) => {
                    const fName = BULK_FIELDS.find((f) => f.id === t.tabId)?.name || t.tabId;
                    return i === 0 && t.op === "+" ? fName : ` ${t.op} ${fName}`;
                  })
                  .join("")}
              </div>
            </div>
          )}

          {/* Real-time Calculation Result Preview */}
          <div className="p-4 bg-brand-surface-lowest rounded-xl border border-brand-outline-variant flex flex-col gap-2.5">
            <div className="text-xs font-bold text-brand-on-surface-variant">연산 결과 실시간 미리보기</div>
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-semibold text-brand-on-surface">견적금액 합계:</span>
              <span className={`text-lg font-extrabold font-sans ${previewAmount < 0 ? "text-rose-400" : "text-emerald-400"}`}>
                ₩{previewAmount.toLocaleString()}원
              </span>
            </div>

            {/* SWBS (100) ~ (700) Breakdown */}
            <div className="pt-2 border-t border-brand-outline-variant/60 flex flex-col gap-1.5">
              <span className="text-[11px] font-bold text-brand-on-surface-variant">SWBS 항목별 합산금액:</span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-xs font-sans">
                {Object.entries(previewSwbs).map(([k, val]) => (
                  <div key={k} className="px-2 py-1 bg-brand-surface rounded border border-brand-outline-variant flex justify-between">
                    <span className="text-brand-on-surface-variant text-[11px]">{k.toUpperCase()}</span>
                    <span className="font-semibold text-brand-on-surface">₩{val.toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-brand-outline-variant bg-brand-surface-high flex items-center justify-between gap-2">
          <div>
            {mode === "single" && onApplyColumnLinkage && (
              <button
                type="button"
                onClick={() => {
                  const colObj = getSubTabAmountColumns(singleTabId).find((c) => c.id === singleAmountColId);
                  onApplyColumnLinkage(selectedTargetColId, singleAmountColId, colObj?.rawLabel || singleAmountColId);
                  onClose();
                }}
                className="px-3 py-2 text-xs font-bold bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/40 rounded-lg shadow-sm flex items-center gap-1.5 cursor-pointer transition-all"
                title="선택한 항목을 14개 모든 분야에 각각 해당 분야 세부탭 데이터로 일괄 연동합니다"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>14개 분야별 각각 연동 적용</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface rounded-lg transition-colors cursor-pointer"
            >
              취소
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-2 text-xs font-bold bg-brand-primary text-white hover:bg-brand-primary/90 rounded-lg shadow-sm flex items-center gap-1.5 cursor-pointer transition-all"
            >
              <Check className="w-3.5 h-3.5" />
              <span>수식 적용 및 실시간 반영</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
