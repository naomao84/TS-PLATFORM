/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { X, FileSpreadsheet, ArrowRight, Check, AlertCircle, Clipboard, RefreshCw } from "lucide-react";
import { Column, Requirement } from "../../types";

interface BulkExcelPasteModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetSubTabName: string;
  onApplyPastedData: (columns: Column[], requirements: Requirement[]) => void;
  currentColumns: Column[];
}

export default function BulkExcelPasteModal({
  isOpen,
  onClose,
  targetSubTabName,
  onApplyPastedData,
  currentColumns,
}: BulkExcelPasteModalProps) {
  const [rawText, setRawText] = useState("");
  const [detectedHeaders, setDetectedHeaders] = useState<string[]>([]);
  const [parsedRows, setParsedRows] = useState<string[][]>([]);
  const [parseError, setParseError] = useState<string | null>(null);

  // Clear or auto-read clipboard on open
  useEffect(() => {
    if (isOpen) {
      setParseError(null);
      // Attempt clipboard read if possible
      if (navigator.clipboard?.readText) {
        navigator.clipboard
          .readText()
          .then((text) => {
            if (text && (text.includes("\t") || text.includes(","))) {
              setRawText(text);
              analyzeText(text);
            }
          })
          .catch(() => {});
      }
    } else {
      setRawText("");
      setDetectedHeaders([]);
      setParsedRows([]);
    }
  }, [isOpen]);

  const analyzeText = (text: string) => {
    if (!text.trim()) {
      setDetectedHeaders([]);
      setParsedRows([]);
      setParseError(null);
      return;
    }

    try {
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);

      if (lines.length === 0) {
        setParseError("유효한 데이터가 없습니다.");
        return;
      }

      // Check delimiter: tab (Excel TSV) or comma (CSV)
      const firstLine = lines[0];
      const delimiter = firstLine.includes("\t") ? "\t" : ",";

      const headers = firstLine
        .split(delimiter)
        .map((h) => h.trim().replace(/^["']|["']$/g, ""))
        .filter((h) => h.length > 0);

      if (headers.length === 0) {
        setParseError("첫 행에서 제목열(Header)을 추출할 수 없습니다.");
        return;
      }

      const rows: string[][] = [];
      for (let i = 1; i < lines.length; i++) {
        const cells = lines[i]
          .split(delimiter)
          .map((c) => c.trim().replace(/^["']|["']$/g, ""));
        rows.push(cells);
      }

      setDetectedHeaders(headers);
      setParsedRows(rows);
      setParseError(null);
    } catch (e: any) {
      setParseError("엑셀 데이터 파싱 중 오류가 발생했습니다: " + String(e));
    }
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setRawText(val);
    analyzeText(val);
  };

  const handleApply = () => {
    if (detectedHeaders.length === 0) {
      alert("적용할 제목열이 감지되지 않았습니다.");
      return;
    }

    // 1. Build new Column definitions from pasted headers (with strict semantic type detection)
    const newColumns: Column[] = [
      { id: "id", label: "Req.ID", width: 90 },
      ...detectedHeaders.map((header, idx) => {
        const cleanHeader = header.replace(/\s+/g, "").toLowerCase();
        // Safe ID generation
        const safeId = `col_${idx + 1}_${encodeURIComponent(header).replace(/%/g, "_").slice(0, 15)}`;

        const isDateCol =
          cleanHeader.includes("기준일") ||
          cleanHeader.includes("발주시점") ||
          cleanHeader.includes("일자") ||
          cleanHeader.includes("날짜") ||
          cleanHeader.includes("date");

        const isNonNumericTextCol =
          cleanHeader === "단위" ||
          cleanHeader.startsWith("단위(") ||
          cleanHeader.startsWith("단위[") ||
          cleanHeader === "단위재료비" ||
          cleanHeader === "재료비단위" ||
          cleanHeader.endsWith("단위") ||
          cleanHeader.includes("화폐") ||
          cleanHeader.includes("통화") ||
          cleanHeader.includes("근거") ||
          cleanHeader.includes("비고") ||
          cleanHeader.includes("품명") ||
          cleanHeader.includes("규격") ||
          cleanHeader.includes("코드") ||
          cleanHeader.includes("code") ||
          cleanHeader.includes("일련번호") ||
          cleanHeader.includes("serial");

        const nonEmptyVals = parsedRows
          .map((r) => String(r[idx] ?? "").trim())
          .filter((v) => v !== "" && v !== "-" && v !== "—");

        const numericCount = nonEmptyVals.filter((val) => {
          if (/^\d{4}[-./]\d{1,2}/.test(val)) return false;
          const stripped = val.replace(/[₩$€£¥원,\s%]/g, "");
          return stripped !== "" && !isNaN(Number(stripped));
        }).length;

        const isMostlyNumeric =
          !isDateCol &&
          !isNonNumericTextCol &&
          nonEmptyVals.length > 0 &&
          numericCount / nonEmptyVals.length >= 0.7;

        const colType = isDateCol ? "date" : isMostlyNumeric ? "number" : "text";

        return {
          id: safeId,
          label: header,
          isCustom: true,
          width: Math.max(120, header.length * 15 + 30),
          type: colType as any,
        };
      }),
    ];

    // 2. Build Requirements from parsed rows
    const prefix = targetSubTabName.slice(0, 3).toUpperCase();
    const newRequirements: Requirement[] = parsedRows.map((row, rIdx) => {
      const customCols: Record<string, string> = {};
      newColumns.slice(1).forEach((col, cIdx) => {
        customCols[col.id] = row[cIdx] || "";
      });

      return {
        id: `REQ-${prefix}-${String(rIdx + 1).padStart(3, "0")}`,
        title: row[0] || `${targetSubTabName} 항목 ${rIdx + 1}`,
        priority: "MEDIUM",
        assignees: [],
        dueDate: new Date().toISOString().split("T")[0],
        status: "TODO",
        customColumns: customCols,
      };
    });

    onApplyPastedData(newColumns, newRequirements);
    onClose();
  };

  if (!isOpen) return null;

  const modalMarkup = (
    <div className="fixed inset-0 z-[999999] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-fade-slide-up">
      <div className="bg-brand-surface border border-brand-outline-variant rounded-xl shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-brand-outline-variant flex items-center justify-between bg-brand-surface-low">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-400">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-brand-on-surface font-sans">
                엑셀 데이터 붙여넣기 (제목열 포함)
              </h2>
              <p className="text-xs text-brand-on-surface-variant font-sans mt-0.5">
                대상 시트: <span className="text-brand-primary font-semibold">[{targetSubTabName}]</span> | 복사한 엑셀 첫 행의 제목열을 기준으로 시트 컬럼과 데이터를 전면 재구성합니다.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high transition-all duration-200 active:scale-95 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 text-sm font-sans">
          {/* Paste Input Area */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-brand-on-surface flex items-center gap-1.5 font-sans">
                <Clipboard className="w-4 h-4 text-brand-primary" />
                엑셀에서 복사(Ctrl+C)한 텍스트 붙여넣기 (Ctrl+V)
              </label>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const text = await navigator.clipboard.readText();
                    setRawText(text);
                    analyzeText(text);
                  } catch (e) {
                    alert("클립보드 접근 권한이 필요합니다. 아래 입력창에 직접 Ctrl+V 해주세요.");
                  }
                }}
                className="text-xs text-brand-primary hover:underline flex items-center gap-1.5 font-medium cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                클립보드에서 가져오기
              </button>
            </div>
            <textarea
              value={rawText}
              onChange={handleTextChange}
              placeholder="엑셀에서 제목열(헤더)을 포함하여 셀 영역을 복사(Ctrl+C)한 후 이곳에 붙여넣으세요..."
              rows={5}
              className="w-full bg-brand-surface-lowest p-3 rounded-lg border border-brand-outline-variant text-brand-on-surface font-mono text-xs focus:border-brand-primary outline-none resize-y transition-colors"
            />
          </div>

          {parseError && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-lg text-rose-400 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{parseError}</span>
            </div>
          )}

          {/* Preview: Detected Headers */}
          {detectedHeaders.length > 0 && (
            <div className="space-y-3 bg-brand-surface-low p-4 rounded-xl border border-brand-outline-variant">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-brand-primary font-sans">
                  감지된 제목열 ({detectedHeaders.length}개 컬럼)
                </h4>
                <span className="text-xs text-brand-on-surface-variant font-sans">
                  데이터 행: <span className="font-semibold font-mono text-brand-on-surface">{parsedRows.length}개</span>
                </span>
              </div>

              {/* Column badges */}
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-1">
                {detectedHeaders.map((header, idx) => (
                  <span
                    key={idx}
                    className="px-2.5 py-1 rounded-md bg-brand-surface-high border border-brand-outline-variant text-xs text-brand-on-surface font-medium font-sans"
                  >
                    <span className="text-brand-primary font-mono text-xs mr-1 font-bold">
                      #{idx + 1}
                    </span>
                    {header}
                  </span>
                ))}
              </div>

              {/* Data Table Preview */}
              {parsedRows.length > 0 && (
                <div className="mt-3">
                  <span className="text-xs text-brand-on-surface-variant block mb-1.5 font-medium font-sans">
                    데이터 미리보기 (상위 최대 3행)
                  </span>
                  <div className="overflow-x-auto border border-brand-outline-variant rounded-lg max-h-36">
                    <table className="w-full text-xs text-left border-collapse font-sans">
                      <thead>
                        <tr className="bg-brand-surface-lowest text-brand-on-surface border-b border-brand-outline-variant">
                          {detectedHeaders.map((h, i) => (
                            <th key={i} className="px-3 py-1.5 font-semibold truncate border-r border-brand-outline-variant/60">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {parsedRows.slice(0, 3).map((row, rIdx) => (
                          <tr key={rIdx} className="border-b border-brand-outline-variant/30 hover:bg-brand-surface-lowest/60">
                            {detectedHeaders.map((_, cIdx) => (
                              <td key={cIdx} className="px-3 py-1 truncate text-brand-on-surface-variant border-r border-brand-outline-variant/30">
                                {row[cIdx] || "-"}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-brand-outline-variant bg-brand-surface-low flex items-center justify-between font-sans">
          <span className="text-xs text-brand-on-surface-variant">
            * 적용 시 기존 컬럼이 엑셀 제목열로 대체되고 행 데이터가 채워집니다.
          </span>
          <div className="flex items-center gap-2.5">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-brand-surface-high border border-brand-outline-variant text-xs font-medium text-brand-on-surface hover:bg-brand-surface-highest transition-all duration-200 active:scale-95 cursor-pointer font-sans"
            >
              취소
            </button>
            <button
              onClick={handleApply}
              disabled={detectedHeaders.length === 0}
              className="px-5 py-2 rounded-lg bg-brand-primary hover:bg-brand-primary/90 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold text-brand-on-primary flex items-center gap-1.5 transition-all duration-200 active:scale-95 shadow-xs cursor-pointer font-sans"
            >
              <Check className="w-4 h-4" />
              시트 제목열 및 데이터 재구성 적용
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined"
    ? createPortal(modalMarkup, document.body)
    : modalMarkup;
}
