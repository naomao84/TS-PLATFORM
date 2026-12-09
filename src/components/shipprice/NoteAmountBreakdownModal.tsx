/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Plus,
  Trash2,
  Calculator,
  Check,
  RotateCcw,
  Link2,
  Search,
  Edit2,
} from "lucide-react";
import {
  AmountUnitScale,
  NoteAmountEntry,
  NoteBreakdownCategory,
  RowNoteData,
  ShipPriceCostItem,
} from "./shipPriceTypes";
import {
  formatShipPriceValue,
  getUnitScaleLabel,
  getUnitScaleShort,
} from "./shipPriceCalc";
import {
  evaluateSafeFormulaExpression,
  getCEDashboardItemsForLinking,
} from "./shipPriceData";

interface NoteAmountBreakdownModalProps {
  isOpen: boolean;
  onClose: () => void;
  item: ShipPriceCostItem | null;
  initialCategory: NoteBreakdownCategory;
  rowNote: RowNoteData;
  unitScale: AmountUnitScale;
  tabDataMap?: Record<string, any>;
  quoteExchangeRates?: any;
  projectExchangeRate?: number;
  onSaveRowNote: (itemId: string, nextRowNote: RowNoteData) => void;
}

const DEFAULT_CATEGORY_LABELS: Record<NoteBreakdownCategory, string> = {
  additional: "추가금액",
  unreflected: "미반영금액",
  other: "기타금액",
};

const CATEGORY_META: Record<
  NoteBreakdownCategory,
  {
    defaultLabel: string;
    badgeClass: string;
    accentBorder: string;
    description: string;
  }
> = {
  additional: {
    defaultLabel: "추가금액",
    badgeClass: "bg-indigo-500/15 text-indigo-300 border-indigo-500/40",
    accentBorder: "border-indigo-500",
    description:
      "사양 추가, 옵션 반영 등 기준 원가 외에 별도로 발생할 수 있는 항목들을 입력하거나 CE 대시보드에서 선택 연동하여 합산 산출합니다.",
  },
  unreflected: {
    defaultLabel: "미반영금액",
    badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/40",
    accentBorder: "border-amber-500",
    description:
      "현재 견적 또는 원가 집계에 아직 반영되지 않은 미확정·누락·추후 정산 항목들을 입력하거나 CE 대시보드에서 선택 연동하여 합산 산출합니다.",
  },
  other: {
    defaultLabel: "기타금액",
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
    accentBorder: "border-emerald-500",
    description:
      "예비비, 리스크 버퍼, 대안 사양 비교치 등 기타 참고용 금액 데이터를 여러 건 입력하거나 CE 대시보드에서 선택 연동하여 합산 산출합니다.",
  },
};

export default function NoteAmountBreakdownModal({
  isOpen,
  onClose,
  item,
  initialCategory,
  rowNote,
  unitScale,
  tabDataMap = {},
  quoteExchangeRates,
  projectExchangeRate = 1380,
  onSaveRowNote,
}: NoteAmountBreakdownModalProps) {
  const [activeCat, setActiveCat] =
    useState<NoteBreakdownCategory>(initialCategory);
  const [draftNote, setDraftNote] = useState<RowNoteData>({
    noteText: "",
    additionalItems: [],
    unreflectedItems: [],
    otherItems: [],
    visibleCategories: [],
    categoryLabels: { ...DEFAULT_CATEGORY_LABELS },
  });

  // CE 대시보드 항목 선택 연동 패널 상태
  const [showCePicker, setShowCePicker] = useState<boolean>(false);
  const [ceSearchQuery, setCeSearchQuery] = useState<string>("");
  const [selectedCeColId, setSelectedCeColId] = useState<string>("");
  const [ceCurrencyMode, setCeCurrencyMode] = useState<"USD" | "KRW_TO_USD">(
    "USD"
  );
  const [targetRowIdForCeLink, setTargetRowIdForCeLink] = useState<
    string | null
  >(null);

  // 스케일 배수 (현재 시트 표시 단위 기준 입력 -> USD 원본 저장)
  const scaleMultiplier =
    unitScale === "M_USD" ? 1_000_000 : unitScale === "K_USD" ? 1_000 : 1;
  const scaleShort = getUnitScaleShort(unitScale);
  const scaleLabel = getUnitScaleLabel(unitScale);

  const ceData = useMemo(
    () => getCEDashboardItemsForLinking(tabDataMap, quoteExchangeRates),
    [tabDataMap, quoteExchangeRates]
  );

  useEffect(() => {
    if (ceData.columns.length > 0 && !selectedCeColId) {
      const quoteCol =
        ceData.columns.find(
          (c) => c.id === "amount_quote" || c.label.includes("견적")
        ) || ceData.columns[0];
      setSelectedCeColId(quoteCol.id);
    }
  }, [ceData.columns, selectedCeColId]);

  useEffect(() => {
    if (isOpen && item) {
      setActiveCat(initialCategory);
      setShowCePicker(false);
      setTargetRowIdForCeLink(null);
      const existingVisible = Array.isArray(rowNote?.visibleCategories)
        ? [...rowNote.visibleCategories]
        : [];
      if (!existingVisible.includes(initialCategory)) {
        existingVisible.push(initialCategory);
      }
      setDraftNote({
        noteText: rowNote?.noteText || "",
        fontSize: rowNote?.fontSize,
        additionalItems: JSON.parse(
          JSON.stringify(rowNote?.additionalItems || [])
        ),
        unreflectedItems: JSON.parse(
          JSON.stringify(rowNote?.unreflectedItems || [])
        ),
        otherItems: JSON.parse(JSON.stringify(rowNote?.otherItems || [])),
        visibleCategories: existingVisible,
        categoryLabels: {
          ...DEFAULT_CATEGORY_LABELS,
          ...(rowNote?.categoryLabels || {}),
        },
        collapsedCategories: {
          ...(rowNote?.collapsedCategories || {}),
        },
      });
    }
  }, [isOpen, item, initialCategory, rowNote]);

  const getCategoryLabel = (cat: NoteBreakdownCategory): string => {
    return (
      draftNote.categoryLabels?.[cat]?.trim() ||
      DEFAULT_CATEGORY_LABELS[cat]
    );
  };

  const handleUpdateCategoryLabel = (
    cat: NoteBreakdownCategory,
    newLabel: string
  ) => {
    setDraftNote((prev) => ({
      ...prev,
      categoryLabels: {
        ...(prev.categoryLabels || DEFAULT_CATEGORY_LABELS),
        [cat]: newLabel,
      },
    }));
  };

  const getItemsByCat = (cat: NoteBreakdownCategory): NoteAmountEntry[] => {
    if (cat === "additional") return draftNote.additionalItems;
    if (cat === "unreflected") return draftNote.unreflectedItems;
    return draftNote.otherItems;
  };

  const setItemsForCat = (
    cat: NoteBreakdownCategory,
    updater: (prev: NoteAmountEntry[]) => NoteAmountEntry[]
  ) => {
    setDraftNote((prev) => {
      const nextVis = new Set(prev.visibleCategories || []);
      nextVis.add(cat);
      if (cat === "additional") {
        return {
          ...prev,
          visibleCategories: Array.from(nextVis),
          additionalItems: updater(prev.additionalItems),
        };
      }
      if (cat === "unreflected") {
        return {
          ...prev,
          visibleCategories: Array.from(nextVis),
          unreflectedItems: updater(prev.unreflectedItems),
        };
      }
      return {
        ...prev,
        visibleCategories: Array.from(nextVis),
        otherItems: updater(prev.otherItems),
      };
    });
  };

  const currentItems = getItemsByCat(activeCat);

  const handleAddRow = () => {
    const newEntry: NoteAmountEntry = {
      id: `note_amt_${Date.now().toString(36)}_${Math.random()
        .toString(36)
        .slice(2, 6)}`,
      title: "",
      amountUsd: 0,
      formulaExpr: "",
      remark: "",
    };
    setItemsForCat(activeCat, (prev) => [...prev, newEntry]);
  };

  const handleDeleteRow = (entryId: string) => {
    setItemsForCat(activeCat, (prev) => prev.filter((x) => x.id !== entryId));
  };

  // 엑셀(HTML table / TSV / 줄바꿈 다중 행) 클립보드 파서
  const parseExcelClipboardData = (e: React.ClipboardEvent): string[][] => {
    const html = e.clipboardData?.getData("text/html") || "";
    if (html && /<table/i.test(html)) {
      try {
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, "text/html");
        const trs = doc.querySelectorAll("tr");
        if (trs.length > 0) {
          const parsedRows: string[][] = [];
          trs.forEach((tr) => {
            const tds = tr.querySelectorAll("td, th");
            if (tds.length === 0) return;
            const rowCells: string[] = [];
            tds.forEach((td) => {
              const txt = (td.textContent || "")
                .replace(/\u00a0/g, " ")
                .replace(/\r?\n/g, " ")
                .trim();
              rowCells.push(txt);
            });
            if (rowCells.length > 0) {
              parsedRows.push(rowCells);
            }
          });
          if (parsedRows.length > 0) {
            return parsedRows;
          }
        }
      } catch {}
    }

    const rawText = e.clipboardData?.getData("text/plain") || e.clipboardData?.getData("text") || "";
    if (!rawText) return [];

    // 엑셀 TSV (탭 구분 + 줄바꿈 구분) 파싱
    const normalized = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const rawLines = normalized.split("\n");
    // 마지막 빈 줄 제거 (엑셀 복사 시 항상 끝에 \r\n이 붙음)
    while (rawLines.length > 1 && rawLines[rawLines.length - 1] === "") {
      rawLines.pop();
    }
    return rawLines.map((line) => line.split("\t").map((cell) => cell.trim()));
  };

  // 금액 셀에 엑셀 서식 문자열(예: "$ 1,234.50", "1,200", "(500)") 붙여넣기 시 클린 수식/숫자 변환
  const normalizePastedAmountString = (raw: string): string => {
    const trimmed = (raw || "").trim();
    if (!trimmed) return "";
    if (trimmed.startsWith("=")) {
      return trimmed.replace(/,/g, "");
    }
    // 음수 괄호 표기 (1,234) -> -1234
    const parenMatch = trimmed.match(/^\(([\d,.\s]+)\)$/);
    if (parenMatch) {
      return `-${parenMatch[1].replace(/[,\s]/g, "")}`;
    }
    return trimmed
      .replace(/[$₩€¥,\s]/g, "")
      .replace(/원|달러|USD|KRW/gi, "")
      .trim();
  };

  const applyPastedGridToCategory = (
    startRowIdx: number,
    startField: "title" | "amountInput" | "remark",
    grid: string[][]
  ) => {
    if (grid.length === 0) return;
    const colsOrder: Array<"title" | "amountInput" | "remark"> = [
      "title",
      "amountInput",
      "remark",
    ];
    const startColIdx = colsOrder.indexOf(startField);

    setItemsForCat(activeCat, (prev) => {
      const nextList: NoteAmountEntry[] = [...prev];
      grid.forEach((rowCells, rOffset) => {
        const targetRowIdx = startRowIdx + rOffset;
        while (nextList.length <= targetRowIdx) {
          nextList.push({
            id: `note_amt_${Date.now().toString(36)}_${nextList.length}_${Math.random()
              .toString(36)
              .slice(2, 6)}`,
            title: "",
            amountUsd: 0,
            formulaExpr: "",
            remark: "",
          });
        }

        const currentEntry = { ...nextList[targetRowIdx] };

        rowCells.forEach((cellVal, cOffset) => {
          const targetColIdx = startColIdx + cOffset;
          if (targetColIdx >= colsOrder.length) return;
          const targetField = colsOrder[targetColIdx];

          if (targetField === "title") {
            currentEntry.title = cellVal;
          } else if (targetField === "remark") {
            currentEntry.remark = cellVal;
          } else if (targetField === "amountInput") {
            const cleanAmtExpr = normalizePastedAmountString(cellVal);
            const evaluatedScaled = evaluateSafeFormulaExpression(cleanAmtExpr);
            currentEntry.formulaExpr = cleanAmtExpr;
            currentEntry.amountUsd = evaluatedScaled * scaleMultiplier;
            currentEntry.ceLinkedReqId = undefined;
            currentEntry.ceLinkedColId = undefined;
            currentEntry.ceLinkedColLabel = undefined;
          }
        });

        nextList[targetRowIdx] = currentEntry;
      });
      return nextList;
    });
  };

  const handlePasteEntries = (
    startRowIdx: number,
    startField: "title" | "amountInput" | "remark",
    e: React.ClipboardEvent
  ) => {
    const grid = parseExcelClipboardData(e);
    if (grid.length === 0) return;

    // 다중 행(2행 이상)이거나 다중 열(탭 포함)을 복사해 붙여넣은 경우 각 행/열로 자동 분배
    if (grid.length > 1 || (grid[0] && grid[0].length > 1)) {
      e.preventDefault();
      e.stopPropagation();
      applyPastedGridToCategory(startRowIdx, startField, grid);
      return;
    }

    // 단일 셀이라도 금액 입력란에 콤마/화폐기호가 포함된 엑셀 숫자를 붙여넣은 경우 정제 처리
    if (startField === "amountInput" && grid[0]?.[0] && /[$₩,\s]/.test(grid[0][0])) {
      e.preventDefault();
      e.stopPropagation();
      applyPastedGridToCategory(startRowIdx, "amountInput", grid);
    }
  };

  const handleUpdateEntry = (
    entryId: string,
    field: "title" | "amountInput" | "remark",
    value: string
  ) => {
    setItemsForCat(activeCat, (prev) =>
      prev.map((entry) => {
        if (entry.id !== entryId) return entry;
        if (field === "title") {
          return { ...entry, title: value };
        }
        if (field === "remark") {
          return { ...entry, remark: value };
        }
        // amountInput: '=123+50', '120+80', '(100+50)*2' 등 수식 및 숫자 안전 계산
        const evaluatedScaled = evaluateSafeFormulaExpression(value);
        return {
          ...entry,
          formulaExpr: value,
          amountUsd: evaluatedScaled * scaleMultiplier,
          ceLinkedReqId: undefined,
          ceLinkedColId: undefined,
          ceLinkedColLabel: undefined,
        };
      })
    );
  };

  // CE 대시보드에서 선택한 항목(행)을 현재 카테고리에 추가하거나 특정 행에 연동 반영
  const handleSelectCeRowToLink = (ceRow: {
    reqId: string;
    title: string;
    category: string;
    valuesByCol: Record<string, number>;
  }) => {
    const colObj =
      ceData.columns.find((c) => c.id === selectedCeColId) ||
      ceData.columns[0];
    const colId = colObj?.id || selectedCeColId;
    const colLabel = colObj?.label || colId;
    const rawNum = ceRow.valuesByCol?.[colId] || 0;
    const fx = projectExchangeRate > 0 ? projectExchangeRate : 1380;
    const amountUsd =
      ceCurrencyMode === "KRW_TO_USD" ? rawNum / fx : rawNum;
    const scaledDisplayVal = Number((amountUsd / scaleMultiplier).toFixed(2));

    if (targetRowIdForCeLink) {
      setItemsForCat(activeCat, (prev) =>
        prev.map((entry) => {
          if (entry.id !== targetRowIdForCeLink) return entry;
          return {
            ...entry,
            title: entry.title || ceRow.title,
            amountUsd,
            formulaExpr: String(scaledDisplayVal),
            remark:
              entry.remark ||
              `CE 대시보드 [${ceRow.reqId}] ${colLabel} 연동`,
            ceLinkedReqId: ceRow.reqId,
            ceLinkedColId: colId,
            ceLinkedColLabel: colLabel,
          };
        })
      );
      setTargetRowIdForCeLink(null);
      setShowCePicker(false);
    } else {
      const newEntry: NoteAmountEntry = {
        id: `note_ce_${Date.now().toString(36)}_${Math.random()
          .toString(36)
          .slice(2, 6)}`,
        title: ceRow.title,
        amountUsd,
        formulaExpr: String(scaledDisplayVal),
        remark: `CE 대시보드 [${ceRow.reqId}] ${colLabel} 연동`,
        ceLinkedReqId: ceRow.reqId,
        ceLinkedColId: colId,
        ceLinkedColLabel: colLabel,
      };
      setItemsForCat(activeCat, (prev) => [...prev, newEntry]);
    }
  };

  const filteredCeRows = useMemo(() => {
    const q = ceSearchQuery.trim().toLowerCase();
    if (!q) return ceData.rows;
    // 다중 검색 토큰(공백 분리)을 지원하여 영문, 한글, SWBS 등 어떤 순서로 검색해도 전체 일치
    const tokens = q.split(/\s+/).filter(Boolean);
    return ceData.rows.filter((r: any) => {
      const searchTarget = (
        r.allSearchText ||
        `${r.title} ${r.reqId} ${r.category} ${r.extraDisplayInfo || ""}`
      ).toLowerCase();
      return tokens.every((tok) => searchTarget.includes(tok));
    });
  }, [ceData.rows, ceSearchQuery]);

  const sumsByCategory = useMemo(() => {
    const sumList = (list: NoteAmountEntry[]) =>
      list.reduce((acc, x) => acc + (Number(x.amountUsd) || 0), 0);
    return {
      additional: sumList(draftNote.additionalItems),
      unreflected: sumList(draftNote.unreflectedItems),
      other: sumList(draftNote.otherItems),
    };
  }, [draftNote]);

  if (!isOpen || !item) return null;

  const activeSumUsd = sumsByCategory[activeCat];
  const combinedAllThreeUsd =
    sumsByCategory.additional +
    sumsByCategory.unreflected +
    sumsByCategory.other;

  const handleSave = () => {
    onSaveRowNote(item.id, draftNote);
    onClose();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 font-sans"
      onClick={onClose}
    >
      <div
        className="bg-brand-surface border border-brand-outline-variant rounded-xl shadow-2xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 모달 헤더 */}
        <div className="px-5 py-4 bg-brand-surface-lowest border-b border-brand-outline-variant flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-brand-surface-high border border-brand-outline-variant flex items-center justify-center shrink-0">
              <Calculator className="w-4 h-4 text-brand-primary" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-brand-on-surface truncate">
                [{item.code} {item.label}] 노트 내부 금액 합산 산출기
              </h3>
              <p className="text-xs text-brand-on-surface-variant">
                여러 건의 세부 데이터를 수기/수식(예: =123+50)으로 입력하거나 CE 대시보드 항목을 선택하여 연동합니다 (단위: {scaleLabel})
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

        {/* 상단 카테고리 전환 탭 & 타이틀 직접 편집 + 액션 버튼 */}
        <div className="px-5 pt-3.5 pb-3 bg-brand-surface-low border-b border-brand-outline-variant flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              ["additional", "unreflected", "other"] as NoteBreakdownCategory[]
            ).map((cat) => {
              const isSelected = activeCat === cat;
              const catItems = getItemsByCat(cat);
              const catSum = sumsByCategory[cat];
              const customLabel = getCategoryLabel(cat);

              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCat(cat)}
                  className={`px-3.5 py-2 rounded-lg text-sm font-semibold border transition-all cursor-pointer flex items-center gap-2 ${
                    isSelected
                      ? "bg-brand-surface-highest text-brand-on-surface border-brand-primary shadow-xs"
                      : "bg-brand-surface text-brand-on-surface-variant border-brand-outline-variant hover:text-brand-on-surface hover:bg-brand-surface-high/60"
                  }`}
                >
                  <span>{customLabel}</span>
                  <span className="text-xs px-1.5 py-0.5 rounded bg-brand-surface-lowest text-brand-on-surface tabular-nums">
                    {formatShipPriceValue(catSum, "USD", unitScale)}
                  </span>
                  <span className="text-xs text-brand-on-surface-variant tabular-nums">
                    ({catItems.length}건)
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setTargetRowIdForCeLink(null);
                setShowCePicker((prev) => !prev);
              }}
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                showCePicker
                  ? "bg-brand-primary text-white border-brand-primary"
                  : "bg-brand-surface hover:bg-brand-surface-high text-brand-on-surface border-brand-outline-variant"
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>CE 대시보드 항목 선택 연동</span>
            </button>

            <button
              type="button"
              onClick={handleAddRow}
              className="px-3 py-1.5 rounded-lg bg-brand-primary hover:bg-brand-primary-container text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{getCategoryLabel(activeCat)} 행 추가</span>
            </button>
          </div>
        </div>

        {/* 현재 선택된 카테고리 타이틀 편집 바 */}
        <div className="px-5 py-2.5 bg-brand-surface-lowest/60 border-b border-brand-outline text-xs text-brand-on-surface-variant flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Edit2 className="w-3.5 h-3.5 text-brand-primary shrink-0" />
            <span className="font-medium text-brand-on-surface">
              현재 항목 타이틀 편집:
            </span>
            <input
              type="text"
              value={draftNote.categoryLabels?.[activeCat] ?? DEFAULT_CATEGORY_LABELS[activeCat]}
              onChange={(e) => handleUpdateCategoryLabel(activeCat, e.target.value)}
              placeholder={DEFAULT_CATEGORY_LABELS[activeCat]}
              className="bg-brand-surface border border-brand-outline-variant rounded px-2.5 py-1 text-xs font-semibold text-brand-on-surface outline-none focus:border-brand-primary w-40"
            />
          </div>
          <span className="text-brand-on-surface-variant">
            * 사칙연산 수식(예: =123+50 또는 120+80) 입력 시 자동 합산됩니다
          </span>
        </div>

        {/* CE 대시보드 항목 선택 연동 패널 (펼침 시 표시) */}
        {showCePicker && (
          <div className="px-5 py-3.5 bg-brand-surface-low border-b border-brand-outline-variant flex flex-col gap-3 max-h-64 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Link2 className="w-4 h-4 text-brand-primary" />
                <span className="text-xs font-semibold text-brand-on-surface">
                  CE 대시보드 탭 항목 선택 연동{" "}
                  {targetRowIdForCeLink
                    ? "(선택한 행에 덮어쓰기)"
                    : `([${getCategoryLabel(activeCat)}] 목록에 추가)`}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-brand-on-surface-variant absolute left-2 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="장비명, 영문명, 메이커, SWBS, 규격 등 스프레드시트 전체 검색..."
                    value={ceSearchQuery}
                    onChange={(e) => setCeSearchQuery(e.target.value)}
                    className="bg-brand-surface border border-brand-outline-variant rounded pl-7 pr-2.5 py-1 text-xs text-brand-on-surface outline-none focus:border-brand-primary w-64 md:w-80"
                  />
                </div>

                <select
                  value={selectedCeColId}
                  onChange={(e) => setSelectedCeColId(e.target.value)}
                  className="bg-brand-surface border border-brand-outline-variant rounded px-2 py-1 text-xs text-brand-on-surface outline-none"
                >
                  {ceData.columns.map((c) => (
                    <option key={c.id} value={c.id}>
                      금액 열: {c.label}
                    </option>
                  ))}
                </select>

                <select
                  value={ceCurrencyMode}
                  onChange={(e) =>
                    setCeCurrencyMode(e.target.value as "USD" | "KRW_TO_USD")
                  }
                  className="bg-brand-surface border border-brand-outline-variant rounded px-2 py-1 text-xs text-brand-on-surface outline-none"
                >
                  <option value="USD">원본 달러(USD) 그대로 반영</option>
                  <option value="KRW_TO_USD">
                    원화(KRW) → 프로젝트 환율({projectExchangeRate}원)로 달러 환산
                  </option>
                </select>

                <button
                  type="button"
                  onClick={() => {
                    setShowCePicker(false);
                    setTargetRowIdForCeLink(null);
                  }}
                  className="p-1 text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto border border-brand-outline-variant rounded-lg bg-brand-surface max-h-48 divide-y divide-brand-outline">
              {filteredCeRows.length === 0 ? (
                <div className="py-6 text-center text-xs text-brand-on-surface-variant">
                  {ceSearchQuery ? "검색 조건과 일치하는 항목이 없습니다." : "CE 대시보드 탭에 표시할 항목 데이터가 없습니다."}
                </div>
              ) : (
                filteredCeRows.map((r: any) => {
                  const rawVal = r.valuesByCol?.[selectedCeColId] || 0;
                  const fx = projectExchangeRate > 0 ? projectExchangeRate : 1380;
                  const usdVal =
                    ceCurrencyMode === "KRW_TO_USD" ? rawVal / fx : rawVal;

                  return (
                    <div
                      key={r.reqId}
                      className="px-3 py-2 flex items-center justify-between gap-3 hover:bg-brand-surface-high/40 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span className="px-1.5 py-0.5 rounded bg-brand-surface-low border border-brand-outline text-brand-on-surface-variant tabular-nums shrink-0 font-mono text-[11px]">
                          {r.reqId}
                        </span>
                        <div className="flex flex-col min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 truncate">
                            <span className="font-semibold text-brand-on-surface truncate">
                              {r.title}
                            </span>
                            {!r.isApplied && (
                              <span className="text-[10.5px] text-amber-400 shrink-0">
                                (미적용 항목)
                              </span>
                            )}
                          </div>
                          {r.extraDisplayInfo && (
                            <div className="text-[11px] text-brand-on-surface-variant truncate mt-0.5 opacity-80">
                              {r.extraDisplayInfo}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-semibold text-brand-on-surface tabular-nums">
                          {formatShipPriceValue(usdVal, "USD", unitScale)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleSelectCeRowToLink(r)}
                          className="px-2.5 py-1 rounded bg-brand-primary hover:bg-brand-primary-container text-white text-xs font-medium cursor-pointer"
                        >
                          {targetRowIdForCeLink ? "이 행에 연동" : "+ 선택 추가"}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* 데이터 입력 테이블 */}
        <div
          className="flex-1 overflow-y-auto p-5 outline-none"
          tabIndex={0}
          onPaste={(e) => {
            // 입력창 외부(빈 영역 등)에서 Ctrl+V 시에도 엑셀 다중 행이 즉시 추가되도록 지원
            const tag = (e.target as HTMLElement)?.tagName;
            if (tag === "INPUT" || tag === "TEXTAREA") return;
            const grid = parseExcelClipboardData(e);
            if (grid.length > 0) {
              e.preventDefault();
              applyPastedGridToCategory(currentItems.length, "title", grid);
            }
          }}
        >
          {currentItems.length === 0 ? (
            <div className="border border-dashed border-brand-outline-variant rounded-xl py-10 px-4 text-center flex flex-col items-center justify-center gap-3 bg-brand-surface-low/40">
              <p className="text-sm text-brand-on-surface-variant">
                등록된{" "}
                <strong className="text-brand-on-surface">
                  {getCategoryLabel(activeCat)}
                </strong>{" "}
                산출 내역이 없습니다. (이 창에서{" "}
                <strong className="text-brand-primary">Ctrl+V</strong>를 누르면 엑셀 복사 데이터가 여러 행으로 즉시 붙여넣어집니다)
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleAddRow}
                  className="px-3.5 py-1.5 rounded-lg bg-brand-surface-high hover:bg-brand-primary text-brand-on-surface hover:text-white border border-brand-outline-variant text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>직접 입력 행 추가하기</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTargetRowIdForCeLink(null);
                    setShowCePicker(true);
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-brand-surface hover:bg-brand-surface-high text-brand-on-surface border border-brand-outline-variant text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5 text-brand-primary" />
                  <span>CE 대시보드에서 항목 선택</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="border border-brand-outline-variant rounded-lg overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-brand-surface-lowest border-b border-brand-outline-variant text-xs font-medium text-brand-on-surface-variant">
                    <th className="py-2.5 px-3 w-12 text-center border-r border-brand-outline-variant">
                      No.
                    </th>
                    <th className="py-2.5 px-3 border-r border-brand-outline-variant">
                      항목 / 내역명 (엑셀 다중 행 Ctrl+V 지원)
                    </th>
                    <th className="py-2.5 px-3 w-48 text-right border-r border-brand-outline-variant">
                      금액 ({scaleShort}) / 수식 (엑셀 Ctrl+V 지원)
                    </th>
                    <th className="py-2.5 px-3 w-52 border-r border-brand-outline-variant">
                      비고 / 산출근거
                    </th>
                    <th className="py-2.5 px-2 w-24 text-center">연동 / 삭제</th>
                  </tr>
                </thead>
                <tbody>
                  {currentItems.map((entry, idx) => {
                    const scaledVal = entry.amountUsd / scaleMultiplier;
                    const displayInputVal =
                      entry.formulaExpr !== undefined && entry.formulaExpr !== ""
                        ? entry.formulaExpr
                        : scaledVal === 0
                        ? ""
                        : String(Number(scaledVal.toFixed(2)));

                    return (
                      <tr
                        key={entry.id}
                        className="border-b border-brand-outline bg-brand-surface hover:bg-brand-surface-high/30"
                      >
                        <td className="py-2 px-3 text-center text-xs text-brand-on-surface-variant tabular-nums border-r border-brand-outline-variant">
                          {idx + 1}
                        </td>
                        <td className="py-1.5 px-2.5 border-r border-brand-outline-variant">
                          <div className="flex items-center gap-1.5">
                            {entry.ceLinkedReqId && (
                              <span className="px-1.5 py-0.5 rounded bg-brand-primary/15 text-brand-primary text-[11px] font-semibold shrink-0">
                                CE연동
                              </span>
                            )}
                            <input
                              type="text"
                              placeholder="예: 예비품 추가분 (엑셀 다중 행 붙여넣기 가능)"
                              value={entry.title}
                              onPaste={(e) =>
                                handlePasteEntries(idx, "title", e)
                              }
                              onChange={(e) =>
                                handleUpdateEntry(
                                  entry.id,
                                  "title",
                                  e.target.value
                                )
                              }
                              className="w-full bg-transparent text-sm text-brand-on-surface outline-none focus:bg-brand-surface-lowest px-2 py-1 rounded border border-transparent focus:border-brand-primary"
                            />
                          </div>
                        </td>
                        <td className="py-1.5 px-2.5 border-r border-brand-outline-variant">
                          <div className="flex flex-col items-end">
                            <input
                              type="text"
                              placeholder="0 (또는 =123+50, 엑셀 다중 행 붙여넣기)"
                              value={displayInputVal}
                              onPaste={(e) =>
                                handlePasteEntries(idx, "amountInput", e)
                              }
                              onChange={(e) =>
                                handleUpdateEntry(
                                  entry.id,
                                  "amountInput",
                                  e.target.value
                                )
                              }
                              className="w-full bg-transparent text-sm font-semibold text-right tabular-nums text-brand-on-surface outline-none focus:bg-brand-surface-lowest px-2 py-1 rounded border border-transparent focus:border-brand-primary"
                            />
                            {entry.formulaExpr &&
                              (/[+\-*/]/.test(entry.formulaExpr) ||
                                entry.formulaExpr.trim().startsWith("=")) && (
                                <span className="text-xs text-brand-primary tabular-nums pr-2">
                                  ={" "}
                                  {formatShipPriceValue(
                                    entry.amountUsd,
                                    "USD",
                                    unitScale
                                  )}
                                </span>
                              )}
                          </div>
                        </td>
                        <td className="py-1.5 px-2.5 border-r border-brand-outline-variant">
                          <input
                            type="text"
                            placeholder="산출 근거 메모..."
                            value={entry.remark || ""}
                            onPaste={(e) =>
                              handlePasteEntries(idx, "remark", e)
                            }
                            onChange={(e) =>
                              handleUpdateEntry(
                                entry.id,
                                "remark",
                                e.target.value
                              )
                            }
                            className="w-full bg-transparent text-sm text-brand-on-surface-variant outline-none focus:bg-brand-surface-lowest focus:text-brand-on-surface px-2 py-1 rounded border border-transparent focus:border-brand-primary"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setTargetRowIdForCeLink(entry.id);
                                setShowCePicker(true);
                              }}
                              className="px-1.5 py-1 rounded text-xs text-brand-on-surface-variant hover:text-brand-primary hover:bg-brand-surface-high transition-colors cursor-pointer"
                              title="CE 대시보드 항목에서 선택하여 이 행에 연동"
                            >
                              <Link2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteRow(entry.id)}
                              className="p-1 rounded text-brand-on-surface-variant hover:text-brand-error hover:bg-brand-surface-high transition-colors cursor-pointer"
                              title="행 삭제"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* 하단 합산 요약 및 저장 바 */}
        <div className="px-5 py-3.5 bg-brand-surface-lowest border-t border-brand-outline-variant flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="text-xs text-brand-on-surface-variant">
                현재 [{getCategoryLabel(activeCat)}] 합계 ({currentItems.length}건):
              </span>
              <span className="text-base font-bold text-brand-on-surface tabular-nums">
                {formatShipPriceValue(activeSumUsd, "USD", unitScale)}
              </span>
            </div>

            <div className="h-4 w-[1px] bg-brand-outline-variant hidden sm:block" />

            <div className="flex items-center gap-2 text-xs text-brand-on-surface-variant">
              <span>3개 항목 총합(참고):</span>
              <span className="font-semibold text-brand-on-surface tabular-nums">
                {formatShipPriceValue(combinedAllThreeUsd, "USD", unitScale)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setItemsForCat(activeCat, () => [])}
              className="px-3 py-1.5 rounded-lg bg-brand-surface hover:bg-brand-surface-high border border-brand-outline-variant text-xs font-medium text-brand-on-surface-variant hover:text-brand-on-surface flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>현재 탭 초기화</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg bg-brand-surface hover:bg-brand-surface-high border border-brand-outline-variant text-sm font-medium text-brand-on-surface-variant hover:text-brand-on-surface cursor-pointer"
            >
              취소
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-1.5 rounded-lg bg-brand-primary hover:bg-brand-primary-container text-white text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>합산 결과 반영</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

