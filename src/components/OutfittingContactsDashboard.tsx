/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useRef, useEffect, useCallback } from "react";
import {
  Filter,
  RotateCcw,
  SlidersHorizontal,
  Check,
  Building2,
  Package,
  ChevronDown,
} from "lucide-react";
import {
  Assignee,
  Column,
  Requirement,
} from "../types";
import Spreadsheet from "./Spreadsheet";

interface OutfittingContactsDashboardProps {
  tabId: string;
  requirements: Requirement[];
  columns: Column[];
  onUpdateData: (payload: {
    requirements?: Requirement[];
    columns?: Column[];
  }) => void;
  dbPath?: string | null;
  currentUser?: { id: string; name: string; color: string } | null;
  activeLocks?: Record<string, any>;
  showToast?: (
    title: string,
    desc: string,
    type?: "success" | "error" | "info"
  ) => void;
  assigneesPool: Assignee[];
  setAssigneesPool: React.Dispatch<React.SetStateAction<Assignee[]>>;
  quoteExchangeRates?: any;
  onQuoteExchangeRatesChange?: (rates: any) => void;
  socket?: any;
  openComingSoonModal?: (featureName: string) => void;
  isAutoTranslate?: boolean;
  ollamaStatus?: "checking" | "online" | "offline" | "web";
  setTranslationQueueCount?: React.Dispatch<React.SetStateAction<number>>;
  tabs?: any[];
  tabDataMap?: Record<string, any>;
  summarySumColId?: string | null;
  onSummarySumColIdChange?: (colId: string | null) => void;
}

const FILTER_COLS_STORAGE_KEY = "outfitting_contacts_active_filter_cols_v2";

// 엑셀 열 알파벳 표기 (A열, B열, C열...)
function getExcelColLetter(index: number): string {
  let n = index;
  let result = "";
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

export default function OutfittingContactsDashboard({
  tabId,
  requirements,
  columns,
  onUpdateData,
  dbPath,
  currentUser,
  activeLocks = {},
  showToast,
  assigneesPool,
  setAssigneesPool,
  quoteExchangeRates,
  onQuoteExchangeRatesChange,
  socket,
  openComingSoonModal,
  isAutoTranslate = false,
  ollamaStatus = "offline",
  setTranslationQueueCount,
  tabs = [],
  tabDataMap = {},
  summarySumColId,
  onSummarySumColIdChange,
}: OutfittingContactsDashboardProps) {
  // 필터 대상 후보 열 (시스템 내부 열 제외)
  const filterableColumns = useMemo(() => {
    return columns.filter(
      (c) =>
        c.id !== "checkbox" &&
        c.id !== "index" &&
        c.id !== "actions" &&
        c.id !== "id" &&
        c.id !== "hierarchy_level"
    );
  }, [columns]);

  // 사용자가 선택한 필터 적용 열 ID 목록 (예: A열 계통, B열 장비명, D열 업체명 등 자유 선택)
  const [activeFilterColIds, setActiveFilterColIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(FILTER_COLS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return ["equip_category", "title", "vendor_name"];
  });

  // 각 필터 열별 선택된 값 (colId -> selectedValue | "ALL")
  const [selectedFilterValues, setSelectedFilterValues] = useState<
    Record<string, string>
  >({});

  // 보기 모드: 전체 / 장비별 업체 보기 / 업체별 장비 보기
  const [quickFocusMode, setQuickFocusMode] = useState<
    "all" | "by_equip" | "by_vendor"
  >("all");

  // 필터 열 선택 팝오버 상태
  const [showFilterColPicker, setShowFilterColPicker] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);

  // 필터 활성화 중에 새로 추가/붙여넣기한 행이 필터 때문에 즉시 사라지지 않도록 추적
  const [recentlyAddedIds, setRecentlyAddedIds] = useState<Set<string>>(
    () => new Set()
  );

  useEffect(() => {
    if (!showFilterColPicker) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setShowFilterColPicker(false);
      }
    };
    window.addEventListener("mousedown", handleClickOutside);
    return () => window.removeEventListener("mousedown", handleClickOutside);
  }, [showFilterColPicker]);

  // 유효한 필터 열만 유지 (열 삭제 시 자동 정리)
  const validActiveFilterCols = useMemo(() => {
    const colMap = new Map(filterableColumns.map((c, idx) => [c.id, { col: c, idx }]));
    const matched = activeFilterColIds
      .map((id) => colMap.get(id))
      .filter((item): item is { col: Column; idx: number } => Boolean(item));
    if (matched.length > 0) return matched;
    return filterableColumns.slice(0, 3).map((col, idx) => ({ col, idx }));
  }, [activeFilterColIds, filterableColumns]);

  const getCellValue = useCallback((req: Requirement, colId: string): string => {
    if (colId === "title") return String(req.title || "").trim();
    if (colId === "id") return String(req.id || "").trim();
    if (colId === "dueDate") return String(req.dueDate || "").trim();
    if (colId === "status") return String(req.status || "").trim();
    if (colId === "priority") return String(req.priority || "").trim();
    return String(req.customColumns?.[colId] ?? "").trim();
  }, []);

  // 각 활성 필터 열의 고유값 및 건수 계산
  const filterColumnOptionsMap = useMemo(() => {
    const result: Record<string, { value: string; count: number }[]> = {};
    validActiveFilterCols.forEach(({ col }) => {
      const counts = new Map<string, number>();
      requirements.forEach((req) => {
        // 다른 필터 열의 조건에 부합하는 행 기준으로 카운트 (연동 필터링)
        const matchesOthers = validActiveFilterCols.every(({ col: otherCol }) => {
          if (otherCol.id === col.id) return true;
          const sel = selectedFilterValues[otherCol.id];
          if (!sel || sel === "ALL") return true;
          const val = getCellValue(req, otherCol.id);
          return val === sel;
        });
        if (!matchesOthers) return;

        const raw = getCellValue(req, col.id);
        if (!raw) return;
        counts.set(raw, (counts.get(raw) || 0) + 1);
      });
      result[col.id] = Array.from(counts.entries())
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => a.value.localeCompare(b.value, "ko"));
    });
    return result;
  }, [validActiveFilterCols, requirements, selectedFilterValues, getCellValue]);

  const toggleFilterColumn = (colId: string) => {
    setActiveFilterColIds((prev) => {
      const exists = prev.includes(colId);
      const next = exists ? prev.filter((id) => id !== colId) : [...prev, colId];
      try {
        localStorage.setItem(FILTER_COLS_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const handleSelectFilterValue = (colId: string, val: string) => {
    setRecentlyAddedIds(new Set());
    setSelectedFilterValues((prev) => ({
      ...prev,
      [colId]: prev[colId] === val ? "ALL" : val,
    }));
  };

  const handleResetAllFilters = () => {
    setRecentlyAddedIds(new Set());
    setSelectedFilterValues({});
    setQuickFocusMode("all");
  };

  const hasActiveFilter = useMemo(() => {
    return Object.values(selectedFilterValues).some((v) => v && v !== "ALL");
  }, [selectedFilterValues]);

  // 필터링 및 장비별/업체별 정렬이 적용된 행 목록
  const displayedRequirements = useMemo(() => {
    let list = requirements;
    if (hasActiveFilter) {
      list = requirements.filter((req) => {
        if (recentlyAddedIds.has(req.id)) return true;
        return validActiveFilterCols.every(({ col }) => {
          const sel = selectedFilterValues[col.id];
          if (!sel || sel === "ALL") return true;
          return getCellValue(req, col.id) === sel;
        });
      });
    }

    if (quickFocusMode === "by_equip") {
      return [...list].sort((a, b) => {
        const catCmp = getCellValue(a, "equip_category").localeCompare(
          getCellValue(b, "equip_category"),
          "ko"
        );
        if (catCmp !== 0) return catCmp;
        const equipCmp = getCellValue(a, "title").localeCompare(
          getCellValue(b, "title"),
          "ko"
        );
        if (equipCmp !== 0) return equipCmp;
        return getCellValue(a, "vendor_name").localeCompare(
          getCellValue(b, "vendor_name"),
          "ko"
        );
      });
    }

    if (quickFocusMode === "by_vendor") {
      return [...list].sort((a, b) => {
        const vendorCmp = getCellValue(a, "vendor_name").localeCompare(
          getCellValue(b, "vendor_name"),
          "ko"
        );
        if (vendorCmp !== 0) return vendorCmp;
        const catCmp = getCellValue(a, "equip_category").localeCompare(
          getCellValue(b, "equip_category"),
          "ko"
        );
        if (catCmp !== 0) return catCmp;
        return getCellValue(a, "title").localeCompare(
          getCellValue(b, "title"),
          "ko"
        );
      });
    }

    return list;
  }, [
    requirements,
    hasActiveFilter,
    recentlyAddedIds,
    validActiveFilterCols,
    selectedFilterValues,
    quickFocusMode,
    getCellValue,
  ]);

  // 장비별 업체 / 업체별 장비 빠른 관계 요약 (선택 시 또는 보기 모드 전환 시 간결하게 표시)
  const relationSummary = useMemo(() => {
    const selectedEquip = selectedFilterValues["title"];
    const selectedVendor = selectedFilterValues["vendor_name"];

    if (selectedEquip && selectedEquip !== "ALL") {
      const vendors = Array.from(
        new Set(
          displayedRequirements
            .map((r) => getCellValue(r, "vendor_name"))
            .filter(Boolean)
        )
      );
      return {
        label: `[${selectedEquip}] 취급 업체 (${vendors.length}곳)`,
        items: vendors,
        targetColId: "vendor_name",
      };
    }

    if (selectedVendor && selectedVendor !== "ALL") {
      const equips = Array.from(
        new Set(
          displayedRequirements
            .flatMap((r) => [
              getCellValue(r, "title"),
              ...getCellValue(r, "vendor_equip_list")
                .split(/[,/\n]+/)
                .map((s) => s.trim()),
            ])
            .filter(Boolean)
        )
      );
      return {
        label: `[${selectedVendor}] 취급 장비 (${equips.length}종)`,
        items: equips,
        targetColId: "title",
      };
    }

    return null;
  }, [selectedFilterValues, displayedRequirements, getCellValue]);

  // Spreadsheet에서 setRequirements 호출 시 필터링 중이어도 전체 데이터를 안전하게 병합/갱신
  const handleSetRequirements: React.Dispatch<
    React.SetStateAction<Requirement[]>
  > = useCallback(
    (updater) => {
      const nextSub =
        typeof updater === "function" ? updater(displayedRequirements) : updater;
      if (!Array.isArray(nextSub)) return;

      if (!hasActiveFilter && quickFocusMode === "all") {
        onUpdateData({ requirements: nextSub });
        return;
      }

      const displayedIdSet = new Set(displayedRequirements.map((r) => r.id));
      const nextSubMap = new Map(nextSub.map((r) => [r.id, r]));

      // 1) 기존 전체 행 중 화면에 표시되던 행이 삭제된 경우 제거, 수정된 경우 반영
      const updatedMaster: Requirement[] = [];
      requirements.forEach((origRow) => {
        if (displayedIdSet.has(origRow.id)) {
          const modified = nextSubMap.get(origRow.id);
          if (modified) {
            updatedMaster.push(modified);
          }
        } else {
          updatedMaster.push(origRow);
        }
      });

      // 2) 새로 추가되거나 엑셀에서 붙여넣기된 행 반영 (현재 활성화된 필터값을 기본 채움)
      const masterIdSet = new Set(updatedMaster.map((r) => r.id));
      const newIds: string[] = [];
      nextSub.forEach((row) => {
        if (!masterIdSet.has(row.id)) {
          const enriched: Requirement = {
            ...row,
            customColumns: { ...(row.customColumns || {}) },
          };
          validActiveFilterCols.forEach(({ col }) => {
            const activeVal = selectedFilterValues[col.id];
            if (activeVal && activeVal !== "ALL") {
              if (col.id === "title" && !enriched.title) {
                enriched.title = activeVal;
              } else if (
                col.id !== "title" &&
                !enriched.customColumns?.[col.id]
              ) {
                enriched.customColumns![col.id] = activeVal;
              }
            }
          });
          updatedMaster.push(enriched);
          newIds.push(enriched.id);
        }
      });

      if (newIds.length > 0) {
        setRecentlyAddedIds((prev) => {
          const next = new Set(prev);
          newIds.forEach((id) => next.add(id));
          return next;
        });
      }

      onUpdateData({ requirements: updatedMaster });
    },
    [
      displayedRequirements,
      hasActiveFilter,
      quickFocusMode,
      requirements,
      validActiveFilterCols,
      selectedFilterValues,
      onUpdateData,
    ]
  );

  const handleSetColumns: React.Dispatch<React.SetStateAction<Column[]>> =
    useCallback(
      (updater) => {
        const nextCols =
          typeof updater === "function" ? updater(columns) : updater;
        if (!Array.isArray(nextCols)) return;
        onUpdateData({ columns: nextCols });
      },
      [columns, onUpdateData]
    );

  return (
    <div
      data-ui-v2="outfitting-contacts-dashboard"
      className="flex flex-col flex-1 min-h-0 gap-3 font-sans text-[var(--fg-primary)] select-none"
    >
      {/* 상단 심플 필터 바 (사용자 지정 열 필터 + 장비별/업체별 보기) */}
      <div className="bg-brand-surface border border-brand-outline-variant/60 rounded-xl px-4 py-3 shadow-xs flex flex-col gap-2.5">
        {/* 1열: 보기 정렬 토글 & 필터 적용 열 선택 */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-brand-outline-variant/40">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-brand-on-surface flex items-center gap-1.5 mr-1">
              <Filter className="w-3.5 h-3.5 text-brand-primary" />
              조회 기준
            </span>

            <button
              type="button"
              onClick={() => setQuickFocusMode("all")}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                quickFocusMode === "all"
                  ? "bg-brand-primary text-accent-on"
                  : "bg-brand-surface-low text-brand-on-surface-variant hover:text-brand-on-surface border border-brand-outline-variant/50"
              }`}
            >
              기본 보기 ({displayedRequirements.length})
            </button>

            <button
              type="button"
              onClick={() => {
                setQuickFocusMode("by_equip");
                if (!activeFilterColIds.includes("title")) {
                  toggleFilterColumn("title");
                }
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                quickFocusMode === "by_equip"
                  ? "bg-brand-primary text-accent-on"
                  : "bg-brand-surface-low text-brand-on-surface-variant hover:text-brand-on-surface border border-brand-outline-variant/50"
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              장비별 업체 보기
            </button>

            <button
              type="button"
              onClick={() => {
                setQuickFocusMode("by_vendor");
                if (!activeFilterColIds.includes("vendor_name")) {
                  toggleFilterColumn("vendor_name");
                }
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                quickFocusMode === "by_vendor"
                  ? "bg-brand-primary text-accent-on"
                  : "bg-brand-surface-low text-brand-on-surface-variant hover:text-brand-on-surface border border-brand-outline-variant/50"
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              업체별 장비 보기
            </button>
          </div>

          <div className="flex items-center gap-2">
            {hasActiveFilter && (
              <button
                type="button"
                onClick={handleResetAllFilters}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold text-warning bg-warning/10 hover:bg-warning/20 border border-warning/30 flex items-center gap-1 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                필터 초기화
              </button>
            )}

            {/* 필터 열 직접 선택 버튼 */}
            <div className="relative" ref={pickerRef}>
              <button
                type="button"
                onClick={() => setShowFilterColPicker((p) => !p)}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-brand-surface-high hover:bg-brand-surface-highest text-brand-on-surface border border-brand-outline-variant flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-brand-primary" />
                <span className="tabular-nums">필터 열 선택 ({validActiveFilterCols.length}개 열)</span>
                <ChevronDown className="w-3.5 h-3.5 text-brand-on-surface-variant" />
              </button>

              {showFilterColPicker && (
                <div className="absolute right-0 mt-1.5 w-64 bg-brand-surface-high border border-brand-outline-variant rounded-xl shadow-2xl p-2 z-50 text-xs">
                  <div className="px-2 py-1 font-bold text-brand-on-surface-variant border-b border-brand-outline-variant/50 mb-1 flex items-center justify-between">
                    <span>필터로 사용할 열 선택</span>
                    <button
                      type="button"
                      onClick={() => {
                        const defaults = ["equip_category", "title", "vendor_name"];
                        setActiveFilterColIds(defaults);
                        try {
                          localStorage.setItem(
                            FILTER_COLS_STORAGE_KEY,
                            JSON.stringify(defaults)
                          );
                        } catch {}
                      }}
                      className="type-caption text-brand-primary hover:underline cursor-pointer font-normal"
                    >
                      기본값
                    </button>
                  </div>
                  <div className="max-h-60 overflow-y-auto custom-scrollbar space-y-0.5 py-0.5">
                    {filterableColumns.map((col, idx) => {
                      const colLetter = getExcelColLetter(idx);
                      const isChecked = activeFilterColIds.includes(col.id);
                      return (
                        <button
                          key={col.id}
                          type="button"
                          onClick={() => toggleFilterColumn(col.id)}
                          className={`w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between transition-colors cursor-pointer ${
                            isChecked
                              ? "bg-brand-primary/15 text-brand-primary font-bold"
                              : "hover:bg-brand-surface text-brand-on-surface"
                          }`}
                        >
                          <span className="truncate">
                            <span className="inline-block w-7 text-brand-on-surface-variant font-semibold">
                              {colLetter}열
                            </span>
                            {col.label}
                          </span>
                          {isChecked && (
                            <Check className="w-3.5 h-3.5 text-brand-primary shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 2열: 사용자가 선택한 각 열(A열, B열 등)별 빠른 필터 칩 & 드롭다운 */}
        <div className="flex flex-col gap-1.5">
          {validActiveFilterCols.map(({ col, idx }) => {
            const colLetter = getExcelColLetter(idx);
            const options = filterColumnOptionsMap[col.id] || [];
            const currentVal = selectedFilterValues[col.id] || "ALL";

            return (
              <div
                key={col.id}
                className="flex flex-wrap items-center gap-1.5 min-h-[28px]"
              >
                <span className="w-28 shrink-0 text-xs font-bold text-brand-on-surface-variant truncate flex items-center gap-1">
                  <span className="px-1.5 py-0.5 rounded bg-brand-surface-high text-brand-on-surface type-caption font-bold">
                    {colLetter}열
                  </span>
                  <span className="truncate" title={col.label}>
                    {col.label}
                  </span>
                </span>

                <button
                  type="button"
                  onClick={() => handleSelectFilterValue(col.id, "ALL")}
                  className={`px-2.5 py-0.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    currentVal === "ALL"
                      ? "bg-brand-primary text-accent-on"
                      : "bg-brand-surface-low text-brand-on-surface-variant hover:text-brand-on-surface border border-brand-outline-variant/40"
                  }`}
                >
                  전체
                </button>

                {options.slice(0, 12).map((opt) => {
                  const active = currentVal === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => handleSelectFilterValue(col.id, opt.value)}
                      className={`px-2.5 py-0.5 rounded-md text-xs font-medium transition-colors cursor-pointer max-w-[220px] truncate ${
                        active
                          ? "bg-brand-primary text-accent-on font-bold"
                          : "bg-brand-surface-low text-brand-on-surface hover:bg-brand-surface-high border border-brand-outline-variant/40"
                      }`}
                      title={`${opt.value} (${opt.count}건)`}
                    >
                      {opt.value}{" "}
                      <span className="opacity-70 type-caption tabular-nums">({opt.count})</span>
                    </button>
                  );
                })}

                {options.length > 12 && (
                  <select
                    value={currentVal}
                    onChange={(e) =>
                      setSelectedFilterValues((prev) => ({
                        ...prev,
                        [col.id]: e.target.value,
                      }))
                    }
                    className="px-2 py-0.5 rounded-md text-xs bg-brand-surface-high border border-brand-outline-variant text-brand-on-surface focus:outline-none focus:ring-1 focus:ring-brand-primary cursor-pointer"
                  >
                    <option value="ALL">전체 선택 ({options.length}개)</option>
                    {options.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.value} ({opt.count})
                      </option>
                    ))}
                  </select>
                )}

                {options.length === 0 && (
                  <span className="text-xs text-brand-on-surface-variant/60">
                    등록된 항목 없음
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* 장비 선택 시 해당 장비 취급 업체 목록 / 업체 선택 시 해당 업체 취급 장비 목록 한 줄 요약 */}
        {relationSummary && relationSummary.items.length > 0 && (
          <div className="pt-2 border-t border-brand-outline-variant/40 flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-brand-primary mr-1">
              {relationSummary.label}:
            </span>
            {relationSummary.items.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() =>
                  handleSelectFilterValue(relationSummary.targetColId, item)
                }
                className="px-2 py-0.5 rounded bg-brand-primary/10 hover:bg-brand-primary/20 text-brand-primary border border-brand-primary/25 text-xs font-semibold cursor-pointer transition-colors"
              >
                {item}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 메인 시트: CE 대시보드와 100% 동일한 표준 Spreadsheet 컴포넌트 */}
      <div className="relative flex-1 min-h-[520px] flex flex-col min-w-0">
        <Spreadsheet
          key={`spreadsheet-${tabId}`}
          activeTabId={tabId}
          requirements={displayedRequirements}
          setRequirements={handleSetRequirements}
          columns={columns}
          setColumns={handleSetColumns}
          assigneesPool={assigneesPool}
          setAssigneesPool={setAssigneesPool}
          dbPath={dbPath || null}
          currentUser={currentUser || null}
          activeLocks={activeLocks}
          socket={socket || null}
          openComingSoonModal={openComingSoonModal || (() => {})}
          showToast={showToast}
          isAutoTranslate={isAutoTranslate}
          ollamaStatus={ollamaStatus}
          onQueueUpdate={setTranslationQueueCount}
          tabs={tabs}
          tabDataMap={tabDataMap}
          quoteExchangeRates={quoteExchangeRates}
          onQuoteExchangeRatesChange={onQuoteExchangeRatesChange}
          summarySumColId={summarySumColId}
          onSummarySumColIdChange={onSummarySumColIdChange}
        />
      </div>
    </div>
  );
}
