import React, { useState, useMemo, useEffect } from "react";
import { Filter, X, Check, Search, RotateCcw, ArrowUpDown, DollarSign, Layers, CheckSquare, Square, Hash, AlertCircle } from "lucide-react";
import { Column, Requirement } from "../types";
import { resolveColumnValue } from "./Spreadsheet";

export interface ColumnFilterModalProps {
  isOpen: boolean;
  onClose: () => void;
  column: Column;
  columns: Column[];
  requirements: Requirement[];
  currentFilter: string;
  onApplyFilter: (filterStr: string) => void;
  tabDataMap?: any;
  tabs?: any[];
  exchangeRates?: any;
  coords?: { top: number; left: number } | null;
}

export default function ColumnFilterModal({
  isOpen,
  onClose,
  column,
  columns,
  requirements,
  currentFilter,
  onApplyFilter,
  tabDataMap,
  tabs,
  exchangeRates,
  coords,
}: ColumnFilterModalProps) {
  if (!isOpen || !column) return null;

  const isNumericCol =
    column.type === "number" ||
    column.type === "currency_usd" ||
    column.type === "inflation_pv" ||
    column.type === "inflation_pv_bulk" ||
    column.type === "partial_quote_sum" ||
    column.type === "formula" ||
    Boolean((column as any).isFormula) ||
    Boolean(column.formula) ||
    column.id.startsWith("amount_") ||
    column.id === "quote_amount" ||
    column.id === "converted_amount" ||
    column.id === "base_price" ||
    column.id === "quote_price" ||
    column.id.startsWith("swbs_") ||
    column.id.startsWith("ratio_") ||
    column.showCurrency ||
    Boolean(column.currencyUnit && column.currencyUnit !== "NONE");

  // Parse current filter state
  const initialParsed = useMemo(() => {
    if (!currentFilter || currentFilter.trim() === "") {
      return {
        tab: isNumericCol ? "condition" : "condition",
        mode: isNumericCol ? "number" : "text",
        numOp: "gte",
        numVal: "",
        numVal2: "",
        textOp: "contains",
        textVal: "",
        selectedValues: [] as string[],
      };
    }

    if (currentFilter.startsWith("{") && currentFilter.endsWith("}")) {
      try {
        const obj = JSON.parse(currentFilter);
        return {
          tab: obj.mode === "checklist" ? "checklist" : "condition",
          mode: obj.mode === "checklist" ? (isNumericCol ? "number" : "text") : (obj.mode || (isNumericCol ? "number" : "text")),
          numOp: obj.numOp || "gte",
          numVal: obj.numVal !== undefined ? String(obj.numVal) : "",
          numVal2: obj.numVal2 !== undefined ? String(obj.numVal2) : "",
          textOp: obj.textOp || "contains",
          textVal: obj.textVal || "",
          selectedValues: Array.isArray(obj.selectedValues) ? obj.selectedValues : [],
        };
      } catch (_) {}
    }

    const trimmed = currentFilter.trim();
    if (trimmed.startsWith(">=")) {
      return {
        tab: "condition",
        mode: "number",
        numOp: "gte",
        numVal: trimmed.slice(2).trim(),
        numVal2: "",
        textOp: "contains",
        textVal: "",
        selectedValues: [],
      };
    }
    if (trimmed.startsWith(">")) {
      return {
        tab: "condition",
        mode: "number",
        numOp: "gt",
        numVal: trimmed.slice(1).trim(),
        numVal2: "",
        textOp: "contains",
        textVal: "",
        selectedValues: [],
      };
    }
    if (trimmed.startsWith("<=")) {
      return {
        tab: "condition",
        mode: "number",
        numOp: "lte",
        numVal: trimmed.slice(2).trim(),
        numVal2: "",
        textOp: "contains",
        textVal: "",
        selectedValues: [],
      };
    }
    if (trimmed.startsWith("<")) {
      return {
        tab: "condition",
        mode: "number",
        numOp: "lt",
        numVal: trimmed.slice(1).trim(),
        numVal2: "",
        textOp: "contains",
        textVal: "",
        selectedValues: [],
      };
    }
    if (trimmed.startsWith("==") || trimmed.startsWith("=")) {
      const v = trimmed.replace(/^==?/, "").trim();
      return {
        tab: "condition",
        mode: isNumericCol ? "number" : "text",
        numOp: "eq",
        numVal: v,
        numVal2: "",
        textOp: "exact",
        textVal: v,
        selectedValues: [],
      };
    }
    if (trimmed.startsWith("!")) {
      return {
        tab: "condition",
        mode: "text",
        numOp: "gte",
        numVal: "",
        numVal2: "",
        textOp: "not_contains",
        textVal: trimmed.slice(1).trim(),
        selectedValues: [],
      };
    }

    if (isNumericCol && trimmed === "0") {
      return {
        tab: "condition",
        mode: "number",
        numOp: "eq",
        numVal: "0",
        numVal2: "",
        textOp: "contains",
        textVal: "",
        selectedValues: [],
      };
    }

    return {
      tab: "condition",
      mode: isNumericCol ? "number" : "text",
      numOp: "gte",
      numVal: isNumericCol && !isNaN(Number(trimmed.replace(/,/g, ""))) ? trimmed : "",
      numVal2: "",
      textOp: "contains",
      textVal: trimmed,
      selectedValues: [],
    };
  }, [currentFilter, isNumericCol]);

  const [activeTab, setActiveTab] = useState<"condition" | "checklist">(initialParsed.tab as any);
  const [filterMode, setFilterMode] = useState<"number" | "text">(initialParsed.mode as any);
  const [numOp, setNumOp] = useState<string>(initialParsed.numOp);
  const [numVal, setNumVal] = useState<string>(initialParsed.numVal);
  const [numVal2, setNumVal2] = useState<string>(initialParsed.numVal2);
  const [textOp, setTextOp] = useState<string>(initialParsed.textOp);
  const [textVal, setTextVal] = useState<string>(initialParsed.textVal);
  const [checklistSearch, setChecklistSearch] = useState<string>("");

  // Extract all distinct values and their occurrences in this column
  const distinctValues = useMemo(() => {
    const valueMap = new Map<string, number>();

    requirements.forEach((req) => {
      let val: any = "";
      if (column.id === "id") val = req.id;
      else if (column.id === "title") val = req.title;
      else if (column.id === "priority") val = req.priority;
      else if (column.id === "status") {
        const st = req.status || "TODO";
        val = st === "TODO" ? "대기중" : st === "IN_PROGRESS" ? "진행중" : st === "DONE" ? "완료" : st;
      }
      else if (column.id === "dueDate") val = req.dueDate;
      else if (column.id === "assignees") val = req.assignees?.map((a) => a.name).join(", ");
      else if (column.isCustom) {
        val = req.customColumns?.[column.id];
        if (val === undefined || val === null || val === "" || column.type === "formula" || column.type === "currency_usd" || column.type === "inflation_pv" || column.type === "inflation_pv_bulk" || column.type === "data_ref" || column.type === "ship_info_data" || column.type === "lookup" || column.type === "partial_quote_sum" || (column as any).isFormula) {
          try {
            val = resolveColumnValue(req, column.id, columns, tabDataMap, tabs, exchangeRates);
          } catch (_) {}
        }
      } else {
        val = (req as any)[column.id];
        if (val === undefined || val === null || val === "") {
          try {
            val = resolveColumnValue(req, column.id, columns, tabDataMap, tabs, exchangeRates);
          } catch (_) {}
        }
      }

      const strVal = val !== undefined && val !== null ? String(val).trim() : "(비어있음)";
      const displayStr = strVal === "" ? "(비어있음)" : strVal;
      valueMap.set(displayStr, (valueMap.get(displayStr) || 0) + 1);
    });

    return Array.from(valueMap.entries()).map(([value, count]) => ({
      value,
      count,
    })).sort((a, b) => b.count - a.count);
  }, [requirements, column, columns, tabDataMap, tabs, exchangeRates]);

  const [selectedValues, setSelectedValues] = useState<string[]>(() => {
    if (initialParsed.selectedValues && initialParsed.selectedValues.length > 0) {
      return initialParsed.selectedValues;
    }
    return distinctValues.map((d) => d.value);
  });

  const filteredDistinctValues = useMemo(() => {
    if (!checklistSearch.trim()) return distinctValues;
    const q = checklistSearch.toLowerCase().trim();
    return distinctValues.filter((d) => d.value.toLowerCase().includes(q));
  }, [distinctValues, checklistSearch]);

  const handleSelectAllValues = () => {
    setSelectedValues(distinctValues.map((d) => d.value));
  };

  const handleClearAllValues = () => {
    setSelectedValues([]);
  };

  const handleToggleValue = (val: string) => {
    setSelectedValues((prev) =>
      prev.includes(val) ? prev.filter((v) => v !== val) : [...prev, val]
    );
  };

  // Construct final filter rule string
  const handleApply = () => {
    if (activeTab === "checklist") {
      if (selectedValues.length === distinctValues.length) {
        // All selected = no filter
        onApplyFilter("");
      } else if (selectedValues.length === 0) {
        // None selected
        onApplyFilter(JSON.stringify({ mode: "checklist", selectedValues: [] }));
      } else {
        onApplyFilter(JSON.stringify({ mode: "checklist", selectedValues }));
      }
      onClose();
      return;
    }

    if (filterMode === "number") {
      if (numOp === "empty") {
        onApplyFilter(JSON.stringify({ mode: "number", numOp: "empty" }));
        onClose();
        return;
      }
      if (numOp === "not_empty") {
        onApplyFilter(JSON.stringify({ mode: "number", numOp: "not_empty" }));
        onClose();
        return;
      }
      if (numVal.trim() === "") {
        onApplyFilter("");
        onClose();
        return;
      }
      const clean1 = numVal.replace(/,/g, "").trim();
      const clean2 = numVal2.replace(/,/g, "").trim();
      const n1 = Number(clean1);
      const n2 = Number(clean2);

      if (numOp === "gte") {
        onApplyFilter(`>= ${clean1}`);
      } else if (numOp === "gt") {
        onApplyFilter(`> ${clean1}`);
      } else if (numOp === "lte") {
        onApplyFilter(`<= ${clean1}`);
      } else if (numOp === "lt") {
        onApplyFilter(`< ${clean1}`);
      } else if (numOp === "eq") {
        onApplyFilter(`= ${clean1}`);
      } else if (numOp === "neq") {
        onApplyFilter(JSON.stringify({ mode: "number", numOp: "neq", numVal: n1 }));
      } else if (numOp === "between") {
        onApplyFilter(JSON.stringify({ mode: "number", numOp: "between", numVal: n1, numVal2: isNaN(n2) ? n1 : n2 }));
      }
      onClose();
      return;
    }

    // Text Mode
    if (textOp === "empty") {
      onApplyFilter(JSON.stringify({ mode: "text", textOp: "empty" }));
      onClose();
      return;
    }
    if (textOp === "not_empty") {
      onApplyFilter(JSON.stringify({ mode: "text", textOp: "not_empty" }));
      onClose();
      return;
    }
    if (textVal.trim() === "") {
      onApplyFilter("");
      onClose();
      return;
    }
    if (textOp === "exact") {
      onApplyFilter(`= ${textVal.trim()}`);
    } else if (textOp === "not_contains") {
      onApplyFilter(`!${textVal.trim()}`);
    } else if (textOp === "starts_with") {
      onApplyFilter(JSON.stringify({ mode: "text", textOp: "starts_with", textVal: textVal.trim() }));
    } else if (textOp === "ends_with") {
      onApplyFilter(JSON.stringify({ mode: "text", textOp: "ends_with", textVal: textVal.trim() }));
    } else {
      onApplyFilter(textVal.trim());
    }
    onClose();
  };

  const handleClear = () => {
    onApplyFilter("");
    onClose();
  };

  // Preview match count
  const matchCount = useMemo(() => {
    if (activeTab === "checklist") {
      return requirements.filter((req) => {
        let val: any = "";
        if (column.id === "id") val = req.id;
        else if (column.id === "title") val = req.title;
        else if (column.id === "priority") val = req.priority;
        else if (column.id === "status") {
          const st = req.status || "TODO";
          val = st === "TODO" ? "대기중" : st === "IN_PROGRESS" ? "진행중" : st === "DONE" ? "완료" : st;
        }
        else if (column.id === "dueDate") val = req.dueDate;
        else if (column.id === "assignees") val = req.assignees?.map((a) => a.name).join(", ");
        else if (column.isCustom) {
          val = req.customColumns?.[column.id];
          if (val === undefined || val === null || val === "" || column.type === "formula" || column.type === "currency_usd" || column.type === "inflation_pv" || column.type === "inflation_pv_bulk" || column.type === "data_ref" || column.type === "ship_info_data" || column.type === "lookup" || column.type === "partial_quote_sum" || (column as any).isFormula) {
            try {
              val = resolveColumnValue(req, column.id, columns, tabDataMap, tabs, exchangeRates);
            } catch (_) {}
          }
        } else {
          val = (req as any)[column.id];
          if (val === undefined || val === null || val === "") {
            try {
              val = resolveColumnValue(req, column.id, columns, tabDataMap, tabs, exchangeRates);
            } catch (_) {}
          }
        }
        const strVal = val !== undefined && val !== null ? String(val).trim() : "(비어있음)";
        const displayStr = strVal === "" ? "(비어있음)" : strVal;
        return selectedValues.includes(displayStr);
      }).length;
    }

    if (filterMode === "number") {
      const clean1 = numVal.replace(/,/g, "").trim();
      const clean2 = numVal2.replace(/,/g, "").trim();
      const n1 = Number(clean1);
      const n2 = Number(clean2);
      if (numOp !== "empty" && numOp !== "not_empty" && (clean1 === "" || isNaN(n1))) {
        return requirements.length;
      }
      return requirements.filter((req) => {
        let val: any = "";
        if (column.isCustom) {
          val = req.customColumns?.[column.id];
          if (val === undefined || val === null || val === "" || column.type === "formula" || column.type === "currency_usd" || column.type === "inflation_pv" || column.type === "inflation_pv_bulk" || column.type === "data_ref" || column.type === "ship_info_data" || column.type === "lookup" || column.type === "partial_quote_sum" || (column as any).isFormula) {
            try {
              val = resolveColumnValue(req, column.id, columns, tabDataMap, tabs, exchangeRates);
            } catch (_) {}
          }
        } else {
          val = (req as any)[column.id];
          if (val === undefined || val === null || val === "") {
            try {
              val = resolveColumnValue(req, column.id, columns, tabDataMap, tabs, exchangeRates);
            } catch (_) {}
          }
        }
        const strVal = val !== undefined && val !== null ? String(val).trim() : "";
        if (numOp === "empty") return strVal === "" || strVal === "-";
        if (numOp === "not_empty") return strVal !== "" && strVal !== "-";
        const cNum = Number(strVal.replace(/[$,₩€¥£\s]/g, "").replace(/(원|달러|USD|KRW)/gi, "").replace(/,/g, ""));
        if (isNaN(cNum)) return false;
        if (numOp === "gte") return cNum >= n1;
        if (numOp === "gt") return cNum > n1;
        if (numOp === "lte") return cNum <= n1;
        if (numOp === "lt") return cNum < n1;
        if (numOp === "eq") return cNum === n1;
        if (numOp === "neq") return cNum !== n1;
        if (numOp === "between") return cNum >= Math.min(n1, n2) && cNum <= Math.max(n1, n2);
        return true;
      }).length;
    }

    if (textVal.trim() === "" && textOp !== "empty" && textOp !== "not_empty") {
      return requirements.length;
    }
    const q = textVal.toLowerCase().trim();
    return requirements.filter((req) => {
      let val: any = "";
      if (column.id === "id") val = req.id;
      else if (column.id === "title") val = req.title;
      else if (column.id === "priority") val = req.priority;
      else if (column.id === "status") {
        const st = req.status || "TODO";
        val = st === "TODO" ? "대기중" : st === "IN_PROGRESS" ? "진행중" : st === "DONE" ? "완료" : st;
      }
      else if (column.id === "dueDate") val = req.dueDate;
      else if (column.id === "assignees") val = req.assignees?.map((a) => a.name).join(", ");
      else if (column.isCustom) {
        val = req.customColumns?.[column.id];
        if (val === undefined || val === null || val === "" || column.type === "formula" || column.type === "currency_usd" || column.type === "inflation_pv" || column.type === "inflation_pv_bulk" || column.type === "data_ref" || column.type === "ship_info_data" || column.type === "lookup" || column.type === "partial_quote_sum" || (column as any).isFormula) {
          try {
            val = resolveColumnValue(req, column.id, columns, tabDataMap, tabs, exchangeRates);
          } catch (_) {}
        }
      } else {
        val = (req as any)[column.id];
        if (val === undefined || val === null || val === "") {
          try {
            val = resolveColumnValue(req, column.id, columns, tabDataMap, tabs, exchangeRates);
          } catch (_) {}
        }
      }
      const str = val !== undefined && val !== null ? String(val).toLowerCase().trim() : "";
      if (textOp === "empty") return str === "" || str === "-";
      if (textOp === "not_empty") return str !== "" && str !== "-";
      if (textOp === "exact") return str === q;
      if (textOp === "not_contains") return !str.includes(q);
      if (textOp === "starts_with") return str.startsWith(q);
      if (textOp === "ends_with") return str.endsWith(q);
      return str.includes(q);
    }).length;
  }, [activeTab, filterMode, numOp, numVal, numVal2, textOp, textVal, selectedValues, requirements, column, columns, tabDataMap, tabs, exchangeRates]);

  const modalLeft = coords ? Math.max(10, Math.min(coords.left, (typeof window !== "undefined" ? window.innerWidth : 1200) - 380)) : 100;
  const modalTop = coords ? Math.max(10, Math.min(coords.top, (typeof window !== "undefined" ? window.innerHeight : 800) - 520)) : 100;

  return (
    <>
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-[1px] z-[2147483646]"
        onClick={onClose}
        onContextMenu={(e) => {
          e.preventDefault();
          onClose();
        }}
      />
      <div
        style={{
          top: modalTop,
          left: modalLeft,
          position: "fixed",
          zIndex: 2147483647,
        }}
        className="w-[370px] bg-brand-surface border border-brand-outline-variant/90 rounded-2xl shadow-2xl p-4 animate-fade-slide-up flex flex-col gap-3 text-brand-on-surface select-none"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-2.5 border-b border-brand-outline-variant/60">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-brand-primary/15 text-brand-primary flex items-center justify-center shrink-0">
              <Filter className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-sm text-brand-on-surface truncate">
                  {column.label || column.id}
                </span>
                <span className="text-[10px] px-1.5 py-0.2 rounded font-mono bg-brand-surface-high border border-brand-outline-variant text-brand-on-surface-variant shrink-0">
                  {isNumericCol ? "숫자/금액" : "텍스트"}
                </span>
              </div>
              <p className="text-[11px] text-brand-on-surface-variant truncate">
                열 전용 데이터 필터링 조건 설정
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-brand-surface-high text-brand-on-surface-variant hover:text-brand-on-surface transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex bg-brand-surface-lowest p-1 rounded-xl border border-brand-outline-variant/60 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab("condition")}
            className={`flex-1 py-1.5 rounded-lg font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === "condition"
                ? "bg-brand-primary text-white shadow-xs"
                : "text-brand-on-surface-variant hover:text-brand-on-surface"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            조건별 필터
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("checklist")}
            className={`flex-1 py-1.5 rounded-lg font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === "checklist"
                ? "bg-brand-primary text-white shadow-xs"
                : "text-brand-on-surface-variant hover:text-brand-on-surface"
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5" />
            값 목록 선택 ({selectedValues.length}/{distinctValues.length})
          </button>
        </div>

        {/* Tab 1: Condition Filter */}
        {activeTab === "condition" && (
          <div className="space-y-3">
            {/* Filter Mode Toggle if applicable */}
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-brand-on-surface-variant">
                필터 조건 모드
              </span>
              <div className="flex items-center gap-1 bg-brand-surface-high p-0.5 rounded-lg border border-brand-outline-variant/50 text-[11px]">
                <button
                  type="button"
                  onClick={() => setFilterMode("number")}
                  className={`px-2 py-0.5 rounded font-medium transition-colors ${
                    filterMode === "number"
                      ? "bg-brand-primary text-white font-bold"
                      : "text-brand-on-surface-variant hover:text-brand-on-surface"
                  }`}
                >
                  수치/금액 비교
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode("text")}
                  className={`px-2 py-0.5 rounded font-medium transition-colors ${
                    filterMode === "text"
                      ? "bg-brand-primary text-white font-bold"
                      : "text-brand-on-surface-variant hover:text-brand-on-surface"
                  }`}
                >
                  텍스트 조건
                </button>
              </div>
            </div>

            {/* Numeric Condition Form */}
            {filterMode === "number" && (
              <div className="space-y-2.5 bg-brand-surface-high/50 p-3 rounded-xl border border-brand-outline-variant/60">
                <div>
                  <label className="block text-[11px] font-semibold text-brand-on-surface-variant mb-1">
                    비교 연산자
                  </label>
                  <select
                    value={numOp}
                    onChange={(e) => setNumOp(e.target.value)}
                    className="w-full bg-brand-surface border border-brand-outline-variant rounded-lg px-2.5 py-1.5 text-xs text-brand-on-surface focus:outline-none focus:ring-1 focus:ring-brand-primary font-medium cursor-pointer"
                  >
                    <option value="gte">≥ 이상 (특정 금액/수치 이상)</option>
                    <option value="gt">&gt; 초과 (특정 금액/수치 초과)</option>
                    <option value="lte">≤ 이하 (특정 금액/수치 이하)</option>
                    <option value="lt">&lt; 미만 (특정 금액/수치 미만)</option>
                    <option value="eq">= 일치 (정확히 일치 - 0원 포함)</option>
                    <option value="neq">≠ 불일치</option>
                    <option value="between">범위 (Min ~ Max)</option>
                    <option value="empty">빈값만 (미입력/-)</option>
                    <option value="not_empty">빈값 제외 (값이 있는 항목만)</option>
                  </select>
                </div>

                {numOp !== "empty" && numOp !== "not_empty" && (
                  <div>
                    <label className="block text-[11px] font-semibold text-brand-on-surface-variant mb-1">
                      {numOp === "between" ? "최소값 (Min)" : "기준 값"}
                    </label>
                    <input
                      type="text"
                      value={numVal}
                      onChange={(e) => setNumVal(e.target.value)}
                      placeholder={numOp === "eq" ? "0 (정확히 0원만 검색)" : "예: 10000000 (쉼표 자동 처리)"}
                      autoFocus
                      className="w-full bg-brand-surface border border-brand-outline-variant rounded-lg px-2.5 py-1.5 text-xs text-brand-on-surface font-mono focus:outline-none focus:ring-1 focus:ring-brand-primary"
                    />
                  </div>
                )}

                {numOp === "between" && (
                  <div>
                    <label className="block text-[11px] font-semibold text-brand-on-surface-variant mb-1">
                      최대값 (Max)
                    </label>
                    <input
                      type="text"
                      value={numVal2}
                      onChange={(e) => setNumVal2(e.target.value)}
                      placeholder="예: 50000000"
                      className="w-full bg-brand-surface border border-brand-outline-variant rounded-lg px-2.5 py-1.5 text-xs text-brand-on-surface font-mono focus:outline-none focus:ring-1 focus:ring-brand-primary"
                    />
                  </div>
                )}

                {/* Quick numeric buttons */}
                <div className="pt-1.5 border-t border-brand-outline-variant/40">
                  <span className="block text-[10px] font-semibold text-brand-on-surface-variant mb-1">
                    ⚡ 빠른 조건 바로가기
                  </span>
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setNumOp("eq");
                        setNumVal("0");
                      }}
                      className="px-2 py-1 rounded bg-brand-surface hover:bg-brand-surface-highest text-[10px] font-mono text-amber-400 border border-amber-500/30 font-bold transition-colors cursor-pointer"
                      title="값이 0인 항목만 정확히 추출 (0원/0만)"
                    >
                      = 0 (0원 전용)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNumOp("gt");
                        setNumVal("0");
                      }}
                      className="px-2 py-1 rounded bg-brand-surface hover:bg-brand-surface-highest text-[10px] font-mono text-emerald-400 border border-emerald-500/30 font-bold transition-colors cursor-pointer"
                      title="0 초과인 항목만 추출"
                    >
                      &gt; 0 (0 초과)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNumOp("gte");
                        setNumVal("100000000");
                      }}
                      className="px-2 py-1 rounded bg-brand-surface hover:bg-brand-surface-highest text-[10px] font-mono text-blue-400 border border-blue-500/30 font-bold transition-colors cursor-pointer"
                      title="1억 이상 항목 추출"
                    >
                      ≥ 1억
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNumOp("gte");
                        setNumVal("10000000");
                      }}
                      className="px-2 py-1 rounded bg-brand-surface hover:bg-brand-surface-highest text-[10px] font-mono text-indigo-400 border border-indigo-500/30 font-bold transition-colors cursor-pointer"
                      title="1,000만 이상 항목 추출"
                    >
                      ≥ 1,000만
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Text Condition Form */}
            {filterMode === "text" && (
              <div className="space-y-2.5 bg-brand-surface-high/50 p-3 rounded-xl border border-brand-outline-variant/60">
                <div>
                  <label className="block text-[11px] font-semibold text-brand-on-surface-variant mb-1">
                    텍스트 조건
                  </label>
                  <select
                    value={textOp}
                    onChange={(e) => setTextOp(e.target.value)}
                    className="w-full bg-brand-surface border border-brand-outline-variant rounded-lg px-2.5 py-1.5 text-xs text-brand-on-surface focus:outline-none focus:ring-1 focus:ring-brand-primary font-medium cursor-pointer"
                  >
                    <option value="contains">포함 (단어 포함)</option>
                    <option value="exact">정확히 일치 (전체 텍스트 일치)</option>
                    <option value="not_contains">제외 (! 단어 미포함)</option>
                    <option value="starts_with">시작 문자</option>
                    <option value="ends_with">끝 문자</option>
                    <option value="empty">빈값만 (미입력)</option>
                    <option value="not_empty">빈값 제외 (내용 있는 항목만)</option>
                  </select>
                </div>

                {textOp !== "empty" && textOp !== "not_empty" && (
                  <div>
                    <label className="block text-[11px] font-semibold text-brand-on-surface-variant mb-1">
                      검색어
                    </label>
                    <input
                      type="text"
                      value={textVal}
                      onChange={(e) => setTextVal(e.target.value)}
                      placeholder="검색할 문자열 입력..."
                      autoFocus
                      className="w-full bg-brand-surface border border-brand-outline-variant rounded-lg px-2.5 py-1.5 text-xs text-brand-on-surface focus:outline-none focus:ring-1 focus:ring-brand-primary"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Value Checklist */}
        {activeTab === "checklist" && (
          <div className="space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-brand-outline-variant absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={checklistSearch}
                onChange={(e) => setChecklistSearch(e.target.value)}
                placeholder="값 검색..."
                className="w-full pl-8 pr-2.5 py-1.5 bg-brand-surface-lowest border border-brand-outline-variant rounded-lg text-xs text-brand-on-surface focus:outline-none focus:ring-1 focus:ring-brand-primary"
              />
            </div>

            <div className="flex items-center justify-between text-[11px] px-1 text-brand-on-surface-variant">
              <button
                type="button"
                onClick={handleSelectAllValues}
                className="hover:text-brand-primary hover:underline cursor-pointer font-medium"
              >
                전체 선택
              </button>
              <span>|</span>
              <button
                type="button"
                onClick={handleClearAllValues}
                className="hover:text-brand-error hover:underline cursor-pointer font-medium"
              >
                전체 해제
              </button>
              <span>|</span>
              <span className="font-mono text-brand-primary font-bold">
                {selectedValues.length} / {distinctValues.length}개 선택됨
              </span>
            </div>

            {/* Checklist items list */}
            <div className="max-h-48 overflow-y-auto custom-scrollbar border border-brand-outline-variant/60 rounded-xl p-1 bg-brand-surface-high/30 space-y-0.5">
              {filteredDistinctValues.length === 0 ? (
                <div className="py-6 text-center text-xs text-brand-on-surface-variant italic">
                  일치하는 값이 없습니다.
                </div>
              ) : (
                filteredDistinctValues.map((item) => {
                  const isChecked = selectedValues.includes(item.value);
                  return (
                    <div
                      key={item.value}
                      onClick={() => handleToggleValue(item.value)}
                      className={`flex items-center justify-between px-2 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                        isChecked
                          ? "bg-brand-primary/10 text-brand-on-surface font-medium"
                          : "hover:bg-brand-surface-high text-brand-on-surface-variant"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 pr-2">
                        <div
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                            isChecked
                              ? "bg-brand-primary border-brand-primary text-white"
                              : "border-brand-outline-variant bg-brand-surface"
                          }`}
                        >
                          {isChecked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                        </div>
                        <span className="truncate">{item.value}</span>
                      </div>
                      <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-brand-surface border border-brand-outline-variant/50 text-brand-on-surface-variant shrink-0">
                        {item.count}건
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Status Match Bar */}
        <div className="flex items-center justify-between px-3 py-2 bg-brand-surface-lowest rounded-xl border border-brand-outline-variant/60 text-xs">
          <span className="text-brand-on-surface-variant flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block animate-pulse" />
            예상 일치 행수:
          </span>
          <span className="font-mono font-bold text-brand-on-surface text-sm">
            <strong className="text-emerald-400">{matchCount}</strong> / {requirements.length}건
            <span className="text-[10px] text-brand-on-surface-variant font-normal ml-1">
              ({requirements.length > 0 ? Math.round((matchCount / requirements.length) * 100) : 0}%)
            </span>
          </span>
        </div>

        {/* Actions Footer */}
        <div className="flex items-center justify-between pt-2 border-t border-brand-outline-variant/60">
          <button
            type="button"
            onClick={handleClear}
            className="flex items-center gap-1 px-3 py-1.5 text-xs text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high rounded-lg transition-colors cursor-pointer border border-brand-outline-variant/60"
            title="이 열의 모든 필터 제거"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            필터 해제
          </button>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs rounded-lg border border-brand-outline-variant hover:bg-brand-surface-high text-brand-on-surface-variant transition-colors cursor-pointer"
            >
              취소
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="px-4 py-1.5 text-xs rounded-lg bg-brand-primary text-white font-bold hover:bg-brand-primary/90 transition-colors shadow-sm cursor-pointer flex items-center gap-1"
            >
              <Check className="w-3.5 h-3.5" />
              필터 적용
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
