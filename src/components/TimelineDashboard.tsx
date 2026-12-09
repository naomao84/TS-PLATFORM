import React, { useState, useMemo } from "react";
import { createPortal } from "react-dom";
import { Settings2, Clock, Download, Upload } from "lucide-react";
import { Requirement, Column, TimelineConfig } from "../types";
import TimelineConfigModal from "./TimelineConfigModal";
import type { DashboardFilterCommand } from "./StatsCards";

// Background events data
const BACKGROUND_EVENTS = [
  {
    label: "코로나19",
    start: new Date(2020, 0, 1).getTime(),
    end: new Date(2023, 11, 31).getTime(),
    color: "rgba(239, 68, 68, 0.15)",
    borderColor: "rgba(239, 68, 68, 0.3)",
  },
  {
    label: "우크라이나 전쟁",
    start: new Date(2022, 1, 24).getTime(),
    end: Date.now(),
    color: "rgba(251, 191, 36, 0.15)",
    borderColor: "rgba(251, 191, 36, 0.3)",
  },
  {
    label: "이란 전쟁",
    start: new Date(2026, 0, 1).getTime(),
    end: Date.now(),
    color: "rgba(168, 85, 247, 0.15)",
    borderColor: "rgba(168, 85, 247, 0.3)",
  },
];

interface TimelineDashboardProps {
  requirements: Requirement[];
  columns: Column[];
  config: TimelineConfig | undefined;
  onConfigChange: (config: TimelineConfig) => void;
  onDashboardFilter?: (filter: DashboardFilterCommand | null) => void;
  onImportFullData?: (data: any) => void;
}

export default function TimelineDashboard({
  requirements,
  columns,
  config,
  onConfigChange,
  onDashboardFilter,
  onImportFullData,
}: TimelineDashboardProps) {
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [editingBaseTime, setEditingBaseTime] = useState<number | null>(null);
  const [editValue, setEditValue] = useState("");

  // default config derivation if none provided
  const dateColumns = columns.filter((c) => c.type === "date");
  const textColumns = columns.filter(
    (c) => c.type === "text" || c.id === "title",
  );
  const checkboxColumns = columns.filter((c) => c.type === "checkbox");

  const defaultKlCol =
    dateColumns.find((c) => c.id === "kl_date")?.id || dateColumns[0]?.id || "";
  const defaultBaseCol =
    dateColumns.find((c) => c.id === "quote_date")?.id ||
    dateColumns[0]?.id ||
    "";
  const defaultTitleCol =
    textColumns.find((c) => c.id === "title")?.id || textColumns[0]?.id || "";
  const defaultCheckboxCol =
    checkboxColumns.find((c) => c.id === "show_in_timeline")?.id || 
    (checkboxColumns.length > 0 ? checkboxColumns[0].id : "");

  const currentConfig: TimelineConfig = {
    targetColId: config?.targetColId ?? defaultKlCol,
    baseColId: config?.baseColId ?? defaultBaseCol,
    titleColId: config?.titleColId ?? defaultTitleCol,
    checkboxColId: config?.checkboxColId ?? defaultCheckboxCol,
    manualStartDate: config?.manualStartDate ?? null,
    manualEndDate: config?.manualEndDate ?? null,
    showBaseDate: config?.showBaseDate ?? true,
    showBackgroundEvents: config?.showBackgroundEvents ?? false,
    diffUnit: config?.diffUnit ?? "month",
    extraLabelColId: config?.extraLabelColId ?? null,
    baseDateLabels: config?.baseDateLabels ?? {},
  };

  const {
    targetColId,
    baseColId,
    titleColId,
    checkboxColId,
    manualStartDate,
    manualEndDate,
    showBaseDate,
    showBackgroundEvents,
    diffUnit,
    extraLabelColId,
  } = currentConfig;

  // Data mapping
  const timelineItems = useMemo(() => {
    let filtered = requirements;
    if (checkboxColId) {
      filtered = filtered.filter((req) => {
        const val = req.customColumns?.[checkboxColId];
        return val === "true" || val === "O" || val === "o";
      });
    }

    const items = filtered
      .map((req) => {
        const targetDateStr = req.customColumns?.[targetColId];
        const baseDateStr = req.customColumns?.[baseColId];
        const title =
          titleColId === "title"
            ? req.title
            : req.customColumns?.[titleColId] || "No Title";
        const extraLabel = extraLabelColId
          ? extraLabelColId === "title"
            ? req.title
            : req.customColumns?.[extraLabelColId] || ""
          : "";

        const targetTime = targetDateStr
          ? new Date(targetDateStr).getTime()
          : null;
        const baseTime = baseDateStr ? new Date(baseDateStr).getTime() : null;

        let diffMonths: number | null = null;
        if (targetTime && baseTime) {
          diffMonths = Math.round(
            (targetTime - baseTime) / (1000 * 60 * 60 * 24 * 30.436875),
          );
        }

        return {
          id: req.id,
          title,
          extraLabel,
          targetTime,
          baseTime,
          baseDateStr: baseDateStr || "",
          diffMonths,
          dateStr: targetDateStr || "",
          reqTitle: req.title, // always the raw title for filter
        };
      })
      .filter((item) => item.targetTime !== null);

    return items;
  }, [
    requirements,
    checkboxColId,
    targetColId,
    baseColId,
    titleColId,
    extraLabelColId,
  ]);

  // Unique base dates mapping
  const uniqueBaseDates = useMemo(() => {
    const map = new Map<number, { dateStr: string }>();
    timelineItems.forEach((item) => {
      if (item.baseTime) {
        if (!map.has(item.baseTime)) {
          map.set(item.baseTime, { dateStr: item.baseDateStr });
        }
      }
    });
    return Array.from(map.entries()).map(([time, data]) => ({
      time,
      dateStr: data.dateStr,
    }));
  }, [timelineItems]);

  // Calculate timeline bounds
  const bounds = useMemo(() => {
    if (timelineItems.length === 0 && !manualStartDate && !manualEndDate) {
      const now = Date.now();
      return { start: now - 31536000000, end: now + 31536000000 * 5 };
    }

    let minTime =
      timelineItems.length > 0
        ? Math.min(...timelineItems.map((i) => i.targetTime as number))
        : Date.now();

    // The base reference end: Base Quote Date + 5 years
    const allBaseDates = requirements
      .filter((r) => {
        if (!checkboxColId) return true;
        const val = r.customColumns?.[checkboxColId];
        return val === "true" || val === "O" || val === "o";
      })
      .map((r) => r.customColumns?.[baseColId])
      .filter((d) => !!d)
      .map((d) => new Date(d as string).getTime());

    let maxBaseTime =
      allBaseDates.length > 0 ? Math.max(...allBaseDates) : Date.now();
    let defaultEnd = maxBaseTime + 1000 * 60 * 60 * 24 * 365.25 * 5; // + 5 years

    let start = manualStartDate ? new Date(manualStartDate).getTime() : minTime;
    let end = manualEndDate ? new Date(manualEndDate).getTime() : defaultEnd;

    if (start >= end) {
      end = start + 31536000000;
    }

    // Add padding to start/end so points don't clip to the very edges
    const padding = (end - start) * 0.05;
    start -= padding;
    end += padding;

    return { start, end };
  }, [
    timelineItems,
    requirements,
    baseColId,
    checkboxColId,
    manualStartDate,
    manualEndDate,
  ]);

  // Generate 5-year ticks
  const ticks = useMemo(() => {
    const arr = [];
    const startYear = new Date(bounds.start).getFullYear();
    const endYear = new Date(bounds.end).getFullYear();
    const firstTickYear = Math.ceil(startYear / 5) * 5;

    for (let y = firstTickYear; y <= endYear; y += 5) {
      const t = new Date(y, 0, 1).getTime();
      if (t >= bounds.start && t <= bounds.end) {
        arr.push({ year: y, time: t });
      }
    }
    return arr;
  }, [bounds]);

  // Format diff display
  const formatDiff = (diffMonths: number | null) => {
    if (diffMonths === null) return null;
    if (diffUnit === "year") {
      const years = (diffMonths / 12).toFixed(1);
      return `${Number(years) > 0 ? "+" : ""}${years}y`;
    }
    return `${diffMonths > 0 ? "+" : ""}${diffMonths}`;
  };

  // Handle timeline item click for filtering
  const handleExportConfig = async () => {
    const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
    if (isTauri) {
      try {
        const { save } = await import("@tauri-apps/plugin-dialog");
        const { writeTextFile } = await import("@tauri-apps/plugin-fs");
        const filePath = await save({
          filters: [{ name: 'JSON', extensions: ['json'] }],
          defaultPath: 'timeline_dashboard_config.json',
        });
        if (filePath) {
          await writeTextFile(filePath, JSON.stringify({ type: "Timeline_Dashboard_Export", config: config || {}, requirements, columns }, null, 2));
        }
      } catch (e) {
        console.error(e);
        alert("저장 중 오류가 발생했습니다.");
      }
    } else {
      const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify({ type: "Timeline_Dashboard_Export", config: config || {}, requirements, columns }, null, 2));
      const downloadAnchorNode = document.createElement("a");
      downloadAnchorNode.setAttribute("href", dataStr);
      downloadAnchorNode.setAttribute("download", "timeline_dashboard_config.json");
      document.body.appendChild(downloadAnchorNode);
      downloadAnchorNode.click();
      downloadAnchorNode.remove();
    }
  };

  const handleImportConfig = async () => {
    const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
    if (isTauri) {
      try {
        const { open } = await import("@tauri-apps/plugin-dialog");
        const { readTextFile } = await import("@tauri-apps/plugin-fs");
        const filePath = await open({
          multiple: false,
          filters: [{ name: 'JSON', extensions: ['json'] }],
        });
        if (filePath && typeof filePath === 'string') {
          const content = await readTextFile(filePath);
          const json = JSON.parse(content);
          if (json && typeof json === 'object' && json.type === "Timeline_Dashboard_Export") {
            if (onImportFullData) {
              onImportFullData({
                config: json.config,
                requirements: json.requirements,
                columns: json.columns
              });
            } else if (onConfigChange && json.config) {
              onConfigChange(json.config);
            }
          } else if (json && typeof onConfigChange === "function") {
            onConfigChange(json);
          }
        }
      } catch (err) {
        console.error(err);
        alert("유효하지 않은 JSON 파일입니다.");
      }
    } else {
      document.getElementById("web-import-timeline")?.click();
    }
  };

  const handleImportConfigWeb = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const json = JSON.parse(event.target?.result as string);
        if (json && typeof json === 'object' && json.type === "Timeline_Dashboard_Export") {
            if (onImportFullData) {
              onImportFullData({
                config: json.config,
                requirements: json.requirements,
                columns: json.columns
              });
            } else if (onConfigChange && json.config) {
              onConfigChange(json.config);
            }
          } else if (json && typeof onConfigChange === "function") {
            onConfigChange(json);
          }
      } catch (err) {
        alert("유효하지 않은 JSON 파일입니다.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleItemClick = (reqId: string) => {
    if (onDashboardFilter) {
      onDashboardFilter({
        type: "custom_column",
        columnId: "id",
        value: reqId,
      });
    }
  };

  const totalRange = bounds.end - bounds.start;
  const getLeftPct = (time: number) =>
    ((time - bounds.start) / totalRange) * 100;

  return (
    <div
      data-ui-v2="timeline-dashboard"
      className="bg-[var(--surface-default)] rounded-xl border border-[var(--border-default)] shadow-sm flex flex-col resize-y overflow-hidden min-h-[150px]"
      style={{ height: 280 }} // Default initial height
      onContextMenu={(e) => {
        e.preventDefault();
        setShowConfigModal(true);
      }}
    >
      <div className="flex items-center justify-between p-4 border-b border-[var(--border-default)] shrink-0">
        <div className="flex items-center gap-2">
          <Clock className="w-5 h-5 text-[var(--accent)]" />
          <h2 className="type-section-title text-[var(--fg-primary)]">
            타임라인 대시보드
          </h2>
          <span className="type-caption text-[var(--fg-muted)] ml-2">
            (우클릭하여 설정 변경)
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={handleImportConfig} className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[var(--fg-muted)] hover:text-[var(--fg-primary)] bg-[var(--surface-subtle)] hover:bg-[var(--surface-default)] border border-[var(--border-default)] rounded-md transition-colors">
            <Upload className="w-3.5 h-3.5" />
            불러오기
          </button>
          <input id="web-import-timeline" type="file" accept=".json" className="hidden" onChange={handleImportConfigWeb} />
          <button onClick={handleExportConfig} className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[var(--fg-muted)] hover:text-[var(--fg-primary)] bg-[var(--surface-subtle)] hover:bg-[var(--surface-default)] border border-[var(--border-default)] rounded-md transition-colors">
            <Download className="w-3.5 h-3.5" />
            저장
          </button>
          <button
          onClick={() => setShowConfigModal(true)}
          className="p-1.5 text-[var(--fg-muted)] hover:text-[var(--fg-primary)] hover:bg-[var(--surface-default)] rounded transition-colors"
          title="타임라인 설정"
        >
          <Settings2 className="w-4 h-4" />
        </button>
        </div>
      </div>

      <div className="flex-1 py-6 px-8 relative w-full flex items-center justify-center min-h-[220px]">
        {timelineItems.length === 0 ? (
          <div className="text-[var(--fg-muted)] text-sm italic">
            선택된 데이터가 없습니다. 스프레드시트에서 체크박스를
            활성화해주세요.
          </div>
        ) : (
          <div className="relative w-full flex items-center justify-center">
            {/* The Base Bar */}
            <div className="absolute left-0 right-0 h-2 rounded-full overflow-hidden flex bg-brand-surface-highest border border-brand-outline-variant/30">
              <div
                className="h-full bg-accent/30"
                style={{
                  width: `${Math.max(0, Math.min(100, getLeftPct(Date.now())))}%`,
                }}
              />
            </div>

            {/* Background Events (Gantt Chart Style) */}
            {showBackgroundEvents &&
              BACKGROUND_EVENTS.map((evt, i) => {
                const evtStart = Math.max(evt.start, bounds.start);
                const evtEnd = Math.min(evt.end, bounds.end);
                if (evtStart >= bounds.end || evtEnd <= bounds.start)
                  return null;

                const leftPct = getLeftPct(evtStart);
                const widthPct = getLeftPct(evtEnd) - leftPct;

                const laneIndex = i % 4; // up to 4 lanes
                const laneHeight = 22;
                const gap = 8;
                const topOffset = -100 + laneIndex * (laneHeight + gap); // -100, -70, -40

                return (
                  <div
                    key={`bg-evt-${i}`}
                    className="absolute flex items-center overflow-hidden z-0"
                    style={{
                      left: `${leftPct}%`,
                      width: `${widthPct}%`,
                      top: `calc(50% + ${topOffset}px)`,
                      height: `${laneHeight}px`,
                      background: evt.color,
                      border: `1px solid ${evt.borderColor}`,
                      borderRadius: "4px",
                      pointerEvents: "none",
                    }}
                  >
                    <div className="pl-2 type-caption text-[var(--fg-secondary)] whitespace-nowrap font-bold drop-shadow-md">
                      {evt.label}
                    </div>
                  </div>
                );
              })}

            {/* Difference Box (Base Quote Date to Today) */}
            {showBaseDate &&
              uniqueBaseDates.map(({ time }, dIdx) => {
                const now = Date.now();
                const leftPct = getLeftPct(time);
                const todayLeftPct = getLeftPct(now);

                if (time < now && leftPct < 100 && todayLeftPct > 0) {
                  const renderLeft = Math.max(0, leftPct);
                  const renderRight = Math.min(100, todayLeftPct);
                  const renderWidth = renderRight - renderLeft;

                  if (renderWidth > 0) {
                    const diffYears = (
                      (now - time) /
                      (1000 * 60 * 60 * 24 * 365.25)
                    ).toFixed(1);
                    return (
                      <div
                        key={`diff-box-${time}-${dIdx}`}
                        className="absolute h-8 bg-warning/10 border-y border-warning/20 flex items-center justify-center z-[5] overflow-hidden"
                        style={{
                          left: `${renderLeft}%`,
                          width: `${renderWidth}%`,
                        }}
                      >
                        <span className="type-caption text-warning/70 font-bold whitespace-nowrap px-2 tabular-nums">
                          {diffYears}년 경과
                        </span>
                      </div>
                    );
                  }
                }
                return null;
              })}

            {/* Current Date Marker (Today) */}
            {(() => {
              const now = Date.now();
              const leftPct = getLeftPct(now);
              if (leftPct >= 0 && leftPct <= 100) {
                const todayStr = new Date().toISOString().split("T")[0];
                return (
                  <div
                    key="today-marker"
                    className="absolute w-px bg-success z-[12]"
                    style={{
                      left: `${leftPct}%`,
                      top: "calc(50% - 15px)",
                      height: "30px",
                    }}
                  >
                    <div className="absolute top-full mt-1 left-1/2 -translate-x-1/2 bg-brand-surface text-success type-caption font-bold px-2 py-1 rounded border border-success/30 whitespace-nowrap text-center shadow-lg tabular-nums">
                      오늘
                      <br />
                      {todayStr}
                    </div>
                  </div>
                );
              }
              return null;
            })()}

            {/* Ticks (5-year intervals) */}
            {ticks.map((tick) => {
              const leftPct = getLeftPct(tick.time);
              return (
                <div
                  key={`tick-${tick.year}`}
                  className="absolute w-px bg-brand-outline-variant/50 z-[1]"
                  style={{ left: `${leftPct}%`, height: "20px" }}
                >
                  <div className="absolute top-[24px] left-1/2 -translate-x-1/2 type-caption font-medium text-brand-on-surface-variant tabular-nums">
                    {tick.year}
                  </div>
                </div>
              );
            })}

            {/* Base Date Markers (amber/orange) */}
            {showBaseDate &&
              uniqueBaseDates.map(({ time, dateStr }, bIdx) => {
                const leftPct = getLeftPct(time);
                if (leftPct < 0 || leftPct > 100) return null;

                const isEditing = editingBaseTime === time;
                const targetLabel =
                  columns.find((c) => c.id === targetColId)?.label || "";
                const defaultLabel = `견적일 ${targetLabel} 기준\n(${dateStr})`;
                const currentLabel =
                  currentConfig.baseDateLabels?.[time] || defaultLabel;

                return (
                  <div
                    key={`base-${time}-${bIdx}`}
                    className="absolute flex items-center justify-center group z-[15]"
                    style={{ left: `${leftPct}%` }}
                  >
                    <div className="w-3 h-3 rounded-full bg-warning ring-2 ring-brand-bg z-[5]" />

                    <div className="absolute flex flex-col items-center bottom-full mb-3 z-20">
                      <div className="flex items-center justify-center bg-brand-surface/90 backdrop-blur-sm border border-warning/30 px-3 py-1.5 rounded-md shadow-lg group-hover:border-warning/60 transition-colors min-w-max">
                        {isEditing ? (
                          <textarea
                            autoFocus
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onBlur={() => {
                              setEditingBaseTime(null);
                              onConfigChange({
                                ...currentConfig,
                                baseDateLabels: {
                                  ...(currentConfig.baseDateLabels || {}),
                                  [time]: editValue,
                                },
                              });
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") {
                                setEditingBaseTime(null);
                              }
                            }}
                            className="text-xs font-bold text-warning bg-transparent border-none outline-none w-full text-center resize-none overflow-hidden"
                            rows={2}
                            style={{
                              width: `${Math.max(120, editValue.length * 6)}px`,
                            }}
                          />
                        ) : (
                          <span
                            className="text-xs font-bold text-warning cursor-text hover:text-warning text-center whitespace-pre leading-snug"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditValue(currentLabel);
                              setEditingBaseTime(time);
                            }}
                            title="클릭하여 수정"
                          >
                            {currentLabel}
                          </span>
                        )}
                      </div>
                      <div className="w-px h-2 bg-warning/50 absolute -bottom-2 left-1/2 -translate-x-1/2" />
                    </div>
                  </div>
                );
              })}

            {/* Timeline Items (cyan) */}
            {(() => {
              let lastTopLeft = -999;
              let lastBottomLeft = -999;

              const sortedItems = [...timelineItems].sort(
                (a, b) => (a.targetTime as number) - (b.targetTime as number),
              );

              return sortedItems.map((item, idx) => {
                const leftPct = getLeftPct(item.targetTime as number);

                const overlapThreshold = 14;

                let isTop = true;
                if (leftPct - lastTopLeft < overlapThreshold) {
                  isTop = false;
                }

                if (isTop) {
                  lastTopLeft = leftPct;
                } else {
                  lastBottomLeft = leftPct;
                }

                const yOffset = "30px";

                const displayTitle = item.extraLabel
                  ? `${item.title} (${item.extraLabel})`
                  : item.title;
                const tooltipText = `K/L = ${item.dateStr}`;

                return (
                  <div
                    key={`item-${item.id}-${idx}`}
                    className="absolute flex items-center justify-center group cursor-pointer z-20"
                    style={{ left: `${leftPct}%` }}
                    onClick={() => handleItemClick(item.id)}
                  >
                    <div className="w-3 h-3 rounded-full bg-accent ring-2 ring-brand-bg transition-transform group-hover:scale-125 relative z-10 shadow-lg" />

                    <div
                      className="absolute w-px bg-accent/50"
                      style={{
                        height: yOffset,
                        [isTop ? "bottom" : "top"]: "6px",
                      }}
                    />

                    <div
                      className="absolute flex flex-col items-center"
                      style={{
                        [isTop ? "bottom" : "top"]: `calc(6px + ${yOffset})`,
                      }}
                      title={tooltipText}
                    >
                      <div className="flex flex-col items-center justify-center bg-brand-surface border border-accent/30 px-2.5 py-1.5 rounded-lg shadow-lg group-hover:border-accent group-hover:shadow-accent/20 transition-all">
                        <span className="text-xs font-bold text-[var(--fg-primary)] whitespace-nowrap">
                          {displayTitle}
                        </span>
                        {item.diffMonths !== null && (
                          <span className="type-caption font-bold text-warning mt-0.5 whitespace-nowrap tabular-nums">
                            {formatDiff(item.diffMonths)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="px-4 pb-3 flex items-center gap-4 type-caption text-[var(--fg-muted)]">
        <div className="flex items-center gap-1">
          <div className="w-2 h-2 rounded-full bg-accent" />
          <span>
            {columns.find((c) => c.id === targetColId)?.label || "기준일"}
          </span>
        </div>
        {showBaseDate && (
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 rounded-full bg-warning opacity-70" />
            <span>
              {columns.find((c) => c.id === baseColId)?.label || "본함 견적일"}
            </span>
          </div>
        )}
        {showBackgroundEvents && (
          <div className="flex items-center gap-1">
            <div className="w-3 h-2 rounded-sm bg-danger/10 border border-danger/20" />
            <span>주요 이벤트</span>
          </div>
        )}
      </div>

      {showConfigModal &&
        createPortal(
          <TimelineConfigModal
            currentConfig={currentConfig}
            columns={columns}
            onSave={(cfg) => {
              onConfigChange(cfg);
              setShowConfigModal(false);
            }}
            onClose={() => setShowConfigModal(false)}
          />,
          document.body,
        )}
    </div>
  );
}
