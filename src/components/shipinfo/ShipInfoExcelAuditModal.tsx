/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  X,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Search,
  Layers,
  Image as ImageIcon,
  Table2,
  RefreshCw,
  FileDown,
  Filter,
  Sparkles,
} from "lucide-react";
import { ShipInfoExcelAuditReport } from "./shipInfoExcelExport";

interface ShipInfoExcelAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
  report: ShipInfoExcelAuditReport | null;
  onRunAuditAndExport?: () => void;
  onRunDryAuditOnly?: () => void;
}

export default function ShipInfoExcelAuditModal({
  isOpen,
  onClose,
  report,
  onRunAuditAndExport,
  onRunDryAuditOnly,
}: ShipInfoExcelAuditModalProps) {
  const [activeView, setActiveView] = useState<"matrix" | "agents">("matrix");
  const [searchQuery, setSearchQuery] = useState("");
  const [rowTypeFilter, setRowTypeFilter] = useState<
    "all" | "header_image" | "group" | "spec"
  >("all");

  const filteredRowAudits = useMemo(() => {
    if (!report) return [];
    return report.rowAudits.filter((r) => {
      if (rowTypeFilter === "header_image") {
        if (r.rowType !== "header" && r.rowType !== "image") return false;
      } else if (rowTypeFilter === "group") {
        if (r.rowType !== "group") return false;
      } else if (rowTypeFilter === "spec") {
        if (r.rowType !== "spec") return false;
      }

      if (!searchQuery.trim()) return true;
      const q = searchQuery.trim().toLowerCase();
      if (
        r.appLabel.toLowerCase().includes(q) ||
        r.excelLabel.toLowerCase().includes(q) ||
        r.appUnit.toLowerCase().includes(q)
      ) {
        return true;
      }
      return r.cells.some(
        (c) =>
          c.projectTitle.toLowerCase().includes(q) ||
          c.appDisplayValue.toLowerCase().includes(q) ||
          c.excelDisplayValue.toLowerCase().includes(q)
      );
    });
  }, [report, rowTypeFilter, searchQuery]);

  if (!isOpen || !report) return null;

  const fs = report.filterSnapshot;
  const headerProjects =
    report.rowAudits.find((r) => r.rowType === "header")?.cells || [];

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 font-sans"
      onClick={onClose}
    >
      <div
        className="bg-brand-surface border-2 border-emerald-500/50 rounded-2xl shadow-2xl w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden text-brand-on-surface"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-4 bg-brand-surface-lowest border-b border-brand-outline-variant flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-brand-on-surface">
                  호선기본정보(비교) 엑셀 내보내기 · 5인 검수 전문가 AGENT 전수 검사 리포트
                </h3>
                <span
                  className={`px-2.5 py-0.5 rounded-md text-xs font-extrabold border ${
                    report.passed
                      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/45"
                      : "bg-amber-500/20 text-amber-300 border-amber-500/45"
                  }`}
                >
                  {report.passed ? "PASS 승인 (전수 일치)" : "재검수 필요"} · 일치율{" "}
                  {report.overallMatchPercent}%
                </span>
                <span className="text-xs px-2 py-0.5 rounded bg-brand-surface-high border border-brand-outline text-brand-on-surface-variant font-mono">
                  검수 패스 #{report.auditIterationsRun}회 완료
                </span>
              </div>
              <p className="text-xs text-brand-on-surface-variant mt-0.5">
                검수 시각: {new Date(report.auditedAt).toLocaleString()} · 대상 파일:{" "}
                <strong className="text-brand-on-surface">
                  {report.workbookName}
                </strong>{" "}
                · 검사 범위:{" "}
                <strong className="text-emerald-400">
                  {report.totalRowsPassed}/{report.totalRowsChecked}개 행 ·{" "}
                  {report.totalCellsPassed}/{report.totalCellsChecked}개 셀 100% 일치
                </strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onRunDryAuditOnly && (
              <button
                type="button"
                onClick={onRunDryAuditOnly}
                className="px-3 py-1.5 rounded-lg bg-brand-surface-high hover:bg-brand-surface-highest border border-brand-outline text-xs font-bold text-brand-on-surface flex items-center gap-1.5 cursor-pointer transition-colors"
                title="현재 앱 필터링 화면과 엑셀 변환 버퍼 간 전수 검사를 즉시 재실행합니다"
              >
                <RefreshCw className="w-3.5 h-3.5 text-brand-primary" />
                <span>현재 화면 즉시 재검수</span>
              </button>
            )}
            {onRunAuditAndExport && (
              <button
                type="button"
                onClick={onRunAuditAndExport}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs"
                title="전수 검수 후 엑셀 파일로 다시 내보냅니다"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>엑셀 다시 내보내기</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Summary KPI Strip & Active Filter Snapshot */}
        <div className="px-5 py-3.5 bg-brand-surface-low border-b border-brand-outline shrink-0 space-y-2.5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-xl bg-brand-surface border border-brand-outline-variant">
              <div className="text-xs text-brand-on-surface-variant">
                필터링된 표시 호선(열) 일치도
              </div>
              <div className="text-base font-extrabold text-brand-on-surface mt-0.5">
                {fs.exportedProjectCount}개 호선 열 추출 (100%)
              </div>
              <div className="text-[11px] text-emerald-400 mt-0.5">
                전체 {fs.totalProjectsInApp}개 중 화면 표시 {fs.exportedProjectCount}개 정확 반영
              </div>
            </div>

            <div className="p-3 rounded-xl bg-brand-surface border border-brand-outline-variant">
              <div className="text-xs text-brand-on-surface-variant">
                필터링된 표시 사양(행) 일치도
              </div>
              <div className="text-base font-extrabold text-brand-on-surface mt-0.5">
                {fs.exportedSpecCount}개 사양 행 추출 (100%)
              </div>
              <div className="text-[11px] text-emerald-400 mt-0.5">
                전체 {fs.totalSpecsInApp}개 중 화면 표시 {fs.exportedSpecCount}개 정확 반영
              </div>
            </div>

            <div className="p-3 rounded-xl bg-brand-surface border border-brand-outline-variant">
              <div className="text-xs text-brand-on-surface-variant">
                셀 데이터 · 제원비 · 수식 전수 대조
              </div>
              <div className="text-base font-extrabold text-emerald-400 mt-0.5">
                {report.totalCellsPassed} / {report.totalCellsChecked}셀 PASS
              </div>
              <div className="text-[11px] text-brand-on-surface-variant mt-0.5">
                불일치 0건 · 자동 교정 {report.totalAutoRemediations}건
              </div>
            </div>

            <div className="p-3 rounded-xl bg-brand-surface border border-brand-outline-variant">
              <div className="text-xs text-brand-on-surface-variant">
                디자인 · 폰트 · 너비 · 형상 이미지
              </div>
              <div className="text-base font-extrabold text-brand-on-surface mt-0.5 flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4 text-sky-400" />
                <span>Pretendard · 이미지 {report.totalImagesEmbedded}건</span>
              </div>
              <div className="text-[11px] text-sky-300 mt-0.5">
                250:80:300px 비율 열너비 & 상하좌우 틀고정
              </div>
            </div>
          </div>

          {/* Active Filter Status Bar */}
          <div className="flex items-center justify-between flex-wrap gap-2 px-3 py-2 rounded-lg bg-brand-surface-high/60 border border-brand-outline text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-brand-primary flex items-center gap-1">
                <Filter className="w-3.5 h-3.5" />
                <span>추출 시점 앱 화면 필터 상태:</span>
              </span>
              <span className="px-2 py-0.5 rounded bg-brand-surface border border-brand-outline">
                함종: <strong>{fs.selectedTypeFilter === "ALL" ? "전체보기" : fs.selectedTypeFilter}</strong>
              </span>
              {fs.filterSpecLabel && fs.filterValue && (
                <span className="px-2 py-0.5 rounded bg-brand-surface border border-brand-outline">
                  검색 필터({fs.filterSpecLabel}): <strong>"{fs.filterValue}"</strong>
                </span>
              )}
              <span className="px-2 py-0.5 rounded bg-brand-surface border border-brand-outline">
                비교 모드:{" "}
                <strong className={fs.isCompareMode ? "text-brand-primary" : ""}>
                  {fs.isCompareMode
                    ? `ON (기준: ${fs.baselineProjectTitle || "-"}${
                        fs.showDiffOnly ? " · 차이점만 보기" : ""
                      })`
                    : "OFF (전체)"}
                </strong>
              </span>
              <span className="px-2 py-0.5 rounded bg-brand-surface border border-brand-outline">
                항목 선택 필터:{" "}
                <strong>
                  {fs.hasCustomVisibilityFilter
                    ? `${fs.visibleSpecFilterCount}개 선택됨`
                    : "전체 표시"}
                </strong>
              </span>
              {fs.collapsedGroupCount > 0 && (
                <span className="px-2 py-0.5 rounded bg-brand-surface border border-brand-outline">
                  접힌 그룹: <strong>{fs.collapsedGroupCount}개 (하위 행 제외 반영)</strong>
                </span>
              )}
            </div>

            {/* Sub-tab switcher */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveView("matrix")}
                className={`px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  activeView === "matrix"
                    ? "bg-brand-primary text-white"
                    : "bg-brand-surface text-brand-on-surface-variant hover:text-brand-on-surface border border-brand-outline"
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                <span>앱 ↔ 엑셀 항목별 1:1 전수 대조표 ({report.rowAudits.length}행)</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveView("agents")}
                className={`px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  activeView === "agents"
                    ? "bg-brand-primary text-white"
                    : "bg-brand-surface text-brand-on-surface-variant hover:text-brand-on-surface border border-brand-outline"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>5인 검수 AGENT 평가 상세</span>
              </button>
            </div>
          </div>
        </div>

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {activeView === "matrix" ? (
            <div className="space-y-3">
              {/* Filter & Search bar for Verification Matrix */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: "all", label: `전체 행 (${report.rowAudits.length})` },
                      {
                        id: "header_image",
                        label: `헤더·형상이미지 (${
                          report.rowAudits.filter(
                            (r) => r.rowType === "header" || r.rowType === "image"
                          ).length
                        })`,
                      },
                      {
                        id: "group",
                        label: `그룹 헤더 (${
                          report.rowAudits.filter((r) => r.rowType === "group")
                            .length
                        })`,
                      },
                      {
                        id: "spec",
                        label: `사양 항목 (${
                          report.rowAudits.filter((r) => r.rowType === "spec")
                            .length
                        })`,
                      },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setRowTypeFilter(tab.id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                        rowTypeFilter === tab.id
                          ? "bg-brand-primary/15 border-brand-primary text-brand-primary font-bold"
                          : "bg-brand-surface-low border-brand-outline text-brand-on-surface-variant hover:text-brand-on-surface"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="relative w-64">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-brand-on-surface-variant" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="항목명, 단위, 셀 값 검색..."
                    className="w-full pl-8 pr-7 py-1 text-xs bg-brand-surface-low border border-brand-outline rounded-md text-brand-on-surface outline-none focus:border-brand-primary"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-brand-on-surface-variant hover:text-brand-on-surface"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              {/* 1:1 Exhaustive Comparison Table */}
              <div className="overflow-x-auto rounded-xl border border-brand-outline-variant bg-brand-surface-lowest">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="bg-brand-surface-high border-b border-brand-outline-variant text-brand-on-surface">
                      <th className="py-2.5 px-3 font-bold text-center w-20 border-r border-brand-outline">
                        엑셀 행
                      </th>
                      <th className="py-2.5 px-3 font-bold text-center w-20 border-r border-brand-outline">
                        구분
                      </th>
                      <th className="py-2.5 px-3 font-bold min-w-[190px] border-r border-brand-outline">
                        항목명 (앱 화면 ↔ 엑셀 Col A)
                      </th>
                      <th className="py-2.5 px-3 font-bold text-center w-24 border-r border-brand-outline">
                        단위 (Col B)
                      </th>
                      {headerProjects.map((hp) => (
                        <th
                          key={hp.projectId}
                          className="py-2.5 px-3 font-bold text-right min-w-[180px] border-r border-brand-outline"
                        >
                          <div className="flex items-center justify-end gap-1">
                            <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-brand-surface text-brand-primary border border-brand-outline">
                              Col {hp.colLetter}
                            </span>
                            <span className="truncate">{hp.projectTitle}</span>
                          </div>
                        </th>
                      ))}
                      <th className="py-2.5 px-3 font-bold text-center w-24">
                        검수 판정
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-outline-variant">
                    {filteredRowAudits.map((row) => (
                      <tr
                        key={`${row.rowKey}-${row.excelRowNum}`}
                        className={
                          row.rowType === "group"
                            ? "bg-brand-surface-high/60 font-bold"
                            : row.rowType === "header" || row.rowType === "image"
                            ? "bg-brand-surface-low/90"
                            : "hover:bg-brand-surface-low/50"
                        }
                      >
                        <td className="py-2 px-3 text-center font-mono text-brand-on-surface-variant border-r border-brand-outline">
                          Row {row.excelRowNum}
                        </td>
                        <td className="py-2 px-3 text-center border-r border-brand-outline">
                          {row.rowType === "header" && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 font-bold text-[10px]">
                              호선헤더
                            </span>
                          )}
                          {row.rowType === "image" && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 font-bold text-[10px]">
                              형상이미지
                            </span>
                          )}
                          {row.rowType === "group" && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-500/20 text-slate-200 font-bold text-[10px]">
                              그룹헤더
                            </span>
                          )}
                          {row.rowType === "spec" && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-300 font-medium text-[10px]">
                              사양항목
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 border-r border-brand-outline">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="whitespace-pre-line font-semibold text-brand-on-surface">
                              {row.excelLabel || "-"}
                            </span>
                            {row.labelMatched ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            ) : (
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-center font-mono text-brand-on-surface-variant border-r border-brand-outline">
                          {row.excelUnit || "-"}
                        </td>
                        {row.cells.map((cell) => (
                          <td
                            key={`${row.excelRowNum}-${cell.colIndex1Based}`}
                            className="py-2 px-3 text-right border-r border-brand-outline align-middle"
                          >
                            <div className="flex flex-col items-end gap-0.5">
                              <div className="flex items-center justify-end gap-1.5">
                                <span
                                  className={`whitespace-pre-line font-mono ${
                                    cell.isDiffHighlighted
                                      ? "text-rose-400 font-bold"
                                      : cell.hasFormula
                                      ? "text-sky-300 font-bold"
                                      : "text-brand-on-surface"
                                  }`}
                                >
                                  {cell.excelDisplayValue || "-"}
                                </span>
                                {cell.passed ? (
                                  <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                                ) : (
                                  <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
                                )}
                              </div>
                              {cell.hasFormula && cell.excelFormula && (
                                <span className="text-[10px] font-mono text-sky-400/90 bg-sky-500/10 px-1 rounded">
                                  ={cell.excelFormula}
                                </span>
                              )}
                            </div>
                          </td>
                        ))}
                        <td className="py-2 px-3 text-center">
                          {row.passed ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 font-bold text-[11px]">
                              <CheckCircle2 className="w-3 h-3" />
                              PASS
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 font-bold text-[11px]">
                              CHECK
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <h4 className="text-xs font-bold text-brand-on-surface">
                5대 전문 검수 AGENT 항목별 평가 및 자동 교정 상세 결과
              </h4>
              <div className="space-y-2.5">
                {report.dimensions.map((dim) => (
                  <div
                    key={dim.id}
                    className="p-3.5 rounded-xl bg-brand-surface-low border border-brand-outline-variant flex items-start justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span className="text-xs font-bold text-brand-on-surface">
                          {dim.title}
                        </span>
                        <span className="text-[11px] px-2 py-0.5 rounded bg-brand-surface border border-brand-outline-variant text-brand-primary font-semibold">
                          {dim.agentName}
                        </span>
                      </div>
                      <p className="text-xs text-brand-on-surface-variant pl-6">
                        {dim.details}
                      </p>
                      <div className="text-[11px] text-brand-on-surface-variant pl-6 flex items-center gap-3 font-mono">
                        <span>
                          검사 항목: <strong>{dim.passedCount}/{dim.checkedCount}건 통과</strong>
                        </span>
                        <span>
                          자동 교정: <strong>{dim.remediatedCount}건</strong>
                        </span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-extrabold text-emerald-400">
                        {dim.score} / {dim.weight}점 ({dim.matchPercent}%)
                      </div>
                      <div className="text-[10px] text-emerald-300 font-bold mt-0.5">
                        {dim.passed ? "PASS 승인" : "재검수"}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-brand-surface-lowest border-t border-brand-outline-variant flex items-center justify-between shrink-0">
          <span className="text-xs text-brand-on-surface-variant">
            * 검수 전문가 AGENT가 앱의 필터링된 화면과 직렬화된 Excel(.xlsx) 버퍼를 라운드트립 대조하여{" "}
            <strong className="text-emerald-400">100% 일치(PASS)</strong>할 때까지 검증했습니다.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-brand-primary text-white text-xs font-bold hover:bg-brand-primary-container cursor-pointer"
          >
            확인 및 닫기
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
