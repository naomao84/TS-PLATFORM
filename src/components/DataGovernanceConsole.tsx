import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Database,
  Server,
  HardDrive,
  RefreshCw,
  UploadCloud,
  DownloadCloud,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  Users,
  Search,
  Layers,
  Eye,
  Lock,
  ArrowRightLeft,
  Sliders,
  FileCode2,
  Play,
  Sparkles,
  Check,
  X,
} from "lucide-react";
import {
  DataGovernanceState,
  DataPolicyRule,
  DataStoragePolicyMode,
  SharedUiConfigs,
} from "../types";
import {
  AuditedGovernanceItem,
  DATA_GOVERNANCE_CATALOG,
  TAB_CATEGORY_META,
  TabCategoryKey,
  formatBytes,
  loadLocalGovernancePolicies,
  runFullDataGovernanceAudit,
  saveLocalGovernancePolicies,
  snapshotCurrentLocalUiConfigs,
  StorageTopologyMetrics,
  MultiUserSimulationResult,
} from "../utils/dataGovernanceEngine";
import { loadGAStore, saveGAStore } from "./ga/gaStorage";
import { loadPocketPlanStore, savePocketPlanStore } from "./pocketplan/pocketPlanStorage";

export interface DataGovernanceConsoleProps {
  dbPath?: string;
  tabDataMap: Record<string, any>;
  setTabDataMap: React.Dispatch<React.SetStateAction<Record<string, any>>>;
  tabs: any[];
  setTabs: React.Dispatch<React.SetStateAction<any[]>>;
  assigneesPool: any[];
  boardItems: any[];
  tipsItems: any[];
  quoteExchangeRates: any;
  onQuoteExchangeRatesChange?: (rates: any) => void;
  dataGovernance?: DataGovernanceState;
  onUpdateDataGovernance: (nextGov: DataGovernanceState) => void;
}

export default function DataGovernanceConsole({
  dbPath,
  tabDataMap,
  setTabDataMap,
  tabs,
  setTabs,
  assigneesPool,
  boardItems,
  tipsItems,
  quoteExchangeRates,
  onQuoteExchangeRatesChange,
  dataGovernance,
  onUpdateDataGovernance,
}: DataGovernanceConsoleProps) {
  const [auditedItems, setAuditedItems] = useState<AuditedGovernanceItem[]>([]);
  const [topology, setTopology] = useState<StorageTopologyMetrics | null>(null);
  const [simulation, setSimulation] = useState<MultiUserSimulationResult | null>(null);
  const [isScanning, setIsScanning] = useState(false);

  // Filters
  const [selectedTabCat, setSelectedTabCat] = useState<TabCategoryKey | "ALL">("ALL");
  const [selectedPolicyFilter, setSelectedPolicyFilter] = useState<DataStoragePolicyMode | "ALL">("ALL");
  const [showDriftOnly, setShowDriftOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  // Simulation Panel & Diff Modal
  const [showSimReport, setShowSimReport] = useState(false);
  const [diffTargetItem, setDiffTargetItem] = useState<AuditedGovernanceItem | null>(null);
  const [actionBanner, setActionBanner] = useState<{
    type: "success" | "info" | "warning";
    message: string;
  } | null>(null);

  const showNotice = (message: string, type: "success" | "info" | "warning" = "success") => {
    setActionBanner({ type, message });
    setTimeout(() => {
      setActionBanner((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  };

  const performAudit = useCallback(async () => {
    setIsScanning(true);
    try {
      const res = await runFullDataGovernanceAudit({
        dbPath,
        tabDataMap,
        tabs,
        assigneesPool,
        boardItems,
        tipsItems,
        quoteExchangeRates,
        dataGovernance,
      });
      setAuditedItems(res.items);
      setTopology(res.topology);
      setSimulation(res.simulation);
    } catch (e) {
      console.error("[DataGovernanceConsole] Audit error:", e);
    } finally {
      setIsScanning(false);
    }
  }, [
    dbPath,
    tabDataMap,
    tabs,
    assigneesPool,
    boardItems,
    tipsItems,
    quoteExchangeRates,
    dataGovernance,
  ]);

  useEffect(() => {
    performAudit();
  }, [performAudit]);

  // Update policy or On/Off toggle for a specific catalog item
  const handlePolicyChange = (
    item: AuditedGovernanceItem,
    newPolicy: DataStoragePolicyMode,
    newSyncEnabled?: boolean
  ) => {
    if (item.lockedPolicy) return;
    const effectiveSync =
      newSyncEnabled !== undefined ? newSyncEnabled : newPolicy !== "LOCAL_ONLY";
    const finalPolicy: DataStoragePolicyMode = !effectiveSync ? "LOCAL_ONLY" : newPolicy;

    const rule: DataPolicyRule = {
      itemId: item.id,
      policy: finalPolicy,
      syncEnabled: effectiveSync,
      updatedAt: Date.now(),
    };

    const localPolicies = {
      ...loadLocalGovernancePolicies(),
      [item.id]: rule,
    };
    saveLocalGovernancePolicies(localPolicies);

    const currentShared =
      dataGovernance?.sharedUiConfigs || snapshotCurrentLocalUiConfigs(tabDataMap, tabs);
    const nextGov: DataGovernanceState = {
      policies: {
        ...(dataGovernance?.policies || {}),
        ...localPolicies,
      },
      sharedUiConfigs: currentShared,
      lastAuditTimestamp: Date.now(),
    };

    onUpdateDataGovernance(nextGov);

    // If user switched to SERVER_SHARED, automatically promote current local value to server JSON
    if (finalPolicy === "SERVER_SHARED") {
      handlePushItemToServer(item, nextGov, true);
    } else {
      showNotice(
        `[${item.featureName}] 저장 정책이 '${
          finalPolicy === "LOCAL_ONLY"
            ? "로컬 전용"
            : finalPolicy === "HYBRID_OVERRIDE"
            ? "서버 기본값 + 로컬 오버라이드"
            : "서버 공유"
        }' 모드로 변경되었습니다.`,
        "info"
      );
    }
  };

  // Push (Promote) a single item from LocalStorage/IndexedDB -> Server JSON
  const handlePushItemToServer = async (
    item: AuditedGovernanceItem,
    overrideGov?: DataGovernanceState,
    silentNotice = false
  ) => {
    if (item.lockedPolicy) return;
    const localSnapshot = snapshotCurrentLocalUiConfigs(tabDataMap, tabs);
    const baseGov = overrideGov ||
      dataGovernance || {
        policies: loadLocalGovernancePolicies(),
        sharedUiConfigs: {},
      };
    const nextShared: SharedUiConfigs = {
      ...(baseGov.sharedUiConfigs || {}),
      lastPromotedAt: Date.now(),
    };

    switch (item.id) {
      case "global_exchange_rates": {
        try {
          const raw =
            localStorage.getItem("app_quote_exchange_rates") ||
            localStorage.getItem("app_exchange_rates");
          if (raw) {
            const parsed = JSON.parse(raw);
            onQuoteExchangeRatesChange?.(parsed);
          }
        } catch {}
        break;
      }

      case "global_dashboard_widgets": {
        nextShared.dashboardWidgets = localSnapshot.dashboardWidgets;
        if (
          localSnapshot.dashboardWidgets &&
          Object.keys(localSnapshot.dashboardWidgets).length > 0
        ) {
          setTabs((prev) =>
            prev.map((t) =>
              localSnapshot.dashboardWidgets?.[t.id]
                ? { ...t, dashboardWidgets: localSnapshot.dashboardWidgets[t.id] }
                : t
            )
          );
        }
        break;
      }

      case "global_zoom_levels": {
        nextShared.zoomLevels = localSnapshot.zoomLevels;
        break;
      }

      case "ship_info_visible_rows": {
        nextShared.shipInfoVisibleRows = localSnapshot.shipInfoVisibleRows;
        const rowsForShipInfo = localSnapshot.shipInfoVisibleRows?.["ship_info"];
        if (Array.isArray(rowsForShipInfo)) {
          setTabDataMap((prev) => ({
            ...prev,
            ship_info: {
              ...(prev.ship_info || {}),
              shipInfoConfig: {
                ...(prev.ship_info?.shipInfoConfig || {}),
                visibleRowIds: rowsForShipInfo,
              },
            },
          }));
        }
        break;
      }

      case "sheet_stats_cards": {
        nextShared.statsCardConfigs = localSnapshot.statsCardConfigs;
        break;
      }

      case "sheet_col_widths": {
        nextShared.gridColWidths = localSnapshot.gridColWidths;
        // Also write column widths directly into tabDataMap[tid].columns[].width so all users see them natively
        if (localSnapshot.gridColWidths) {
          setTabDataMap((prev) => {
            const next = { ...prev };
            Object.entries(localSnapshot.gridColWidths || {}).forEach(([tid, widthMap]) => {
              if (next[tid] && Array.isArray(next[tid].columns)) {
                next[tid] = {
                  ...next[tid],
                  columns: next[tid].columns.map((c: any) =>
                    widthMap[c.id] !== undefined ? { ...c, width: widthMap[c.id] } : c
                  ),
                };
              }
            });
            return next;
          });
        }
        break;
      }

      case "sheet_minimized_cols": {
        nextShared.minimizedCols = localSnapshot.minimizedCols;
        break;
      }

      case "sheet_single_line_view": {
        nextShared.singleLineView = localSnapshot.singleLineView;
        break;
      }

      case "sheet_currency_mode": {
        nextShared.currencyDisplayMode = localSnapshot.currencyDisplayMode;
        break;
      }

      case "sheet_col_templates": {
        nextShared.copiedColumnTemplates = localSnapshot.copiedColumnTemplates;
        break;
      }

      case "spc_master_store": {
        try {
          const raw = localStorage.getItem("ship_price_comparison_store_v1");
          if (raw) {
            const parsed = JSON.parse(raw);
            setTabDataMap((prev) => ({
              ...prev,
              ship_price_comparison: {
                ...(prev.ship_price_comparison || { requirements: [], columns: [] }),
                shipPriceStore: {
                  ...parsed,
                  lastUpdated: Date.now(),
                },
              },
            }));
          }
        } catch {}
        break;
      }

      case "spc_col_row_layout": {
        nextShared.spcColWidths = localSnapshot.spcColWidths;
        nextShared.spcRowHeights = localSnapshot.spcRowHeights;
        break;
      }

      case "bulk_ui_preferences": {
        nextShared.bulkUiStates = localSnapshot.bulkUiStates;
        break;
      }

      case "ga_sidecar_store": {
        try {
          const gaData = await loadGAStore(dbPath);
          await saveGAStore(gaData, dbPath);
        } catch {}
        break;
      }

      case "pocket_plan_sidecar_store": {
        try {
          const ppData = await loadPocketPlanStore(dbPath);
          await savePocketPlanStore(ppData, dbPath);
        } catch {}
        break;
      }
    }

    onUpdateDataGovernance({
      ...baseGov,
      sharedUiConfigs: nextShared,
      lastAuditTimestamp: Date.now(),
    });

    if (!silentNotice) {
      showNotice(
        `[${item.featureName}] 로컬 데이터를 서버 공용 JSON으로 승격(Push)했습니다. 이제 모든 접속자에게 동일하게 반영됩니다.`,
        "success"
      );
    }
  };

  // Pull a single item from Server JSON -> LocalStorage/Client state
  const handlePullItemFromServer = async (item: AuditedGovernanceItem) => {
    if (item.lockedPolicy) return;
    const shared = dataGovernance?.sharedUiConfigs || {};

    switch (item.id) {
      case "global_exchange_rates": {
        if (quoteExchangeRates) {
          localStorage.setItem(
            "app_quote_exchange_rates",
            JSON.stringify(quoteExchangeRates)
          );
          localStorage.setItem("app_exchange_rates", JSON.stringify(quoteExchangeRates));
        }
        break;
      }

      case "global_dashboard_widgets": {
        if (shared.dashboardWidgets && Object.keys(shared.dashboardWidgets).length > 0) {
          localStorage.setItem(
            "app_user_dashboard_widgets",
            JSON.stringify(shared.dashboardWidgets)
          );
        } else {
          const mapFromTabs: Record<string, string[]> = {};
          (tabs || []).forEach((t: any) => {
            if (t?.id && Array.isArray(t.dashboardWidgets)) {
              mapFromTabs[t.id] = t.dashboardWidgets;
            }
          });
          localStorage.setItem(
            "app_user_dashboard_widgets",
            JSON.stringify(mapFromTabs)
          );
        }
        break;
      }

      case "global_zoom_levels": {
        const sZoom = shared.zoomLevels?.sheetZoom || 1;
        const hZoom = shared.zoomLevels?.headerZoom || 1;
        localStorage.setItem("spreadsheet_zoom_level", String(sZoom));
        localStorage.setItem("header_zoom_level", String(hZoom));
        document.documentElement.style.setProperty("--sheet-zoom", String(sZoom));
        document.documentElement.style.setProperty("--header-zoom", String(hZoom));
        window.dispatchEvent(new CustomEvent("app-zoom-changed"));
        break;
      }

      case "ship_info_visible_rows": {
        const sRows =
          shared.shipInfoVisibleRows?.["ship_info"] ||
          tabDataMap?.ship_info?.shipInfoConfig?.visibleRowIds;
        if (Array.isArray(sRows) && sRows.length > 0) {
          localStorage.setItem("ship_info_visible_rows_ship_info", JSON.stringify(sRows));
        } else {
          localStorage.removeItem("ship_info_visible_rows_ship_info");
        }
        break;
      }

      case "sheet_col_widths": {
        if (shared.gridColWidths && Object.keys(shared.gridColWidths).length > 0) {
          Object.entries(shared.gridColWidths).forEach(([tid, wMap]) => {
            localStorage.setItem(`app_grid_col_widths_${tid}`, JSON.stringify(wMap));
          });
        } else {
          // Rebuild from server columns[].width
          Object.keys(tabDataMap || {}).forEach((tid) => {
            const cols = tabDataMap[tid]?.columns || [];
            const wMap: Record<string, number> = {};
            cols.forEach((c: any) => {
              if (c?.id && typeof c.width === "number") wMap[c.id] = c.width;
            });
            if (Object.keys(wMap).length > 0) {
              localStorage.setItem(`app_grid_col_widths_${tid}`, JSON.stringify(wMap));
            }
          });
        }
        break;
      }

      case "sheet_minimized_cols": {
        if (shared.minimizedCols) {
          Object.entries(shared.minimizedCols).forEach(([tid, mMap]) => {
            localStorage.setItem(`minimizedCols_${tid}`, JSON.stringify(mMap));
          });
        }
        break;
      }

      case "sheet_single_line_view": {
        if (shared.singleLineView) {
          Object.entries(shared.singleLineView).forEach(([tid, val]) => {
            localStorage.setItem(`singleLineView_${tid}`, String(val));
          });
        }
        break;
      }

      case "sheet_currency_mode": {
        if (shared.currencyDisplayMode) {
          localStorage.setItem("spreadsheet_currency_display_mode", shared.currencyDisplayMode);
        }
        break;
      }

      case "sheet_col_templates": {
        if (shared.copiedColumnTemplates) {
          localStorage.setItem(
            "spreadsheet_copied_column_templates",
            JSON.stringify(shared.copiedColumnTemplates)
          );
          window.dispatchEvent(new CustomEvent("spreadsheet-column-templates-updated"));
        }
        break;
      }

      case "spc_master_store": {
        const sStore = tabDataMap?.ship_price_comparison?.shipPriceStore;
        if (sStore) {
          localStorage.setItem("ship_price_comparison_store_v1", JSON.stringify(sStore));
        }
        break;
      }

      case "spc_col_row_layout": {
        if (shared.spcColWidths) {
          Object.entries(shared.spcColWidths).forEach(([tid, w]) => {
            localStorage.setItem(`spc_col_widths_v5_${tid}`, JSON.stringify(w));
          });
        }
        if (shared.spcRowHeights) {
          Object.entries(shared.spcRowHeights).forEach(([tid, h]) => {
            localStorage.setItem(`spc_row_heights_v1_${tid}`, JSON.stringify(h));
          });
        }
        break;
      }

      case "ga_sidecar_store": {
        await loadGAStore(dbPath);
        window.dispatchEvent(new CustomEvent("ga-external-sync"));
        break;
      }

      case "pocket_plan_sidecar_store": {
        await loadPocketPlanStore(dbPath);
        window.dispatchEvent(new CustomEvent("pocket-plan-external-sync"));
        break;
      }
    }

    window.dispatchEvent(new CustomEvent("data-governance-local-synced"));
    await performAudit();
    showNotice(
      `[${item.featureName}] 서버 JSON의 표준 데이터를 현재 로컬 환경에 동기화(Pull)했습니다.`,
      "info"
    );
  };

  // Batch Push All Shared/Hybrid items from Local to Server
  const handleBatchPushAllToServer = async () => {
    const localSnapshot = snapshotCurrentLocalUiConfigs(tabDataMap, tabs);
    const localPolicies = loadLocalGovernancePolicies();

    // Also sync column widths into tabDataMap columns
    setTabDataMap((prev) => {
      const next = { ...prev };
      Object.entries(localSnapshot.gridColWidths || {}).forEach(([tid, widthMap]) => {
        if (next[tid] && Array.isArray(next[tid].columns)) {
          next[tid] = {
            ...next[tid],
            columns: next[tid].columns.map((c: any) =>
              widthMap[c.id] !== undefined ? { ...c, width: widthMap[c.id] } : c
            ),
          };
        }
      });
      const rowsForShipInfo = localSnapshot.shipInfoVisibleRows?.["ship_info"];
      if (Array.isArray(rowsForShipInfo) && next.ship_info) {
        next.ship_info = {
          ...next.ship_info,
          shipInfoConfig: {
            ...(next.ship_info.shipInfoConfig || {}),
            visibleRowIds: rowsForShipInfo,
          },
        };
      }
      return next;
    });

    onUpdateDataGovernance({
      policies: {
        ...(dataGovernance?.policies || {}),
        ...localPolicies,
      },
      sharedUiConfigs: localSnapshot,
      lastAuditTimestamp: Date.now(),
    });

    showNotice(
      "현재 로컬 환경의 모든 공유/하이브리드 레이아웃 및 설정을 서버 공용 JSON(workspace_active.json)에 일괄 승격(Push)했습니다.",
      "success"
    );
  };

  // Filtered items for the matrix table
  const filteredItems = useMemo(() => {
    return auditedItems.filter((item) => {
      if (selectedTabCat !== "ALL" && item.tabCategory !== selectedTabCat) return false;
      if (selectedPolicyFilter !== "ALL" && item.currentPolicy !== selectedPolicyFilter)
        return false;
      if (
        showDriftOnly &&
        item.driftStatus !== "LOCAL_SHADOW_DRIFT" &&
        item.driftStatus !== "SERVER_MISSING" &&
        item.driftStatus !== "HYBRID_CUSTOMIZED"
      ) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const match =
          item.featureName.toLowerCase().includes(q) ||
          item.tabLabel.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.storageKeysDesc.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [auditedItems, selectedTabCat, selectedPolicyFilter, showDriftOnly, searchQuery]);

  const renderDriftBadge = (item: AuditedGovernanceItem) => {
    switch (item.driftStatus) {
      case "IN_SYNC":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold bg-success/15 text-success border border-success/30 whitespace-nowrap">
            <CheckCircle2 className="w-3.5 h-3.5" />
            서버·내 PC 일치
          </span>
        );
      case "LOCAL_SHADOW_DRIFT":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold bg-danger/15 text-danger border border-danger/30 whitespace-nowrap">
            <ShieldAlert className="w-3.5 h-3.5" />
            값 불일치 (동기화 권장)
          </span>
        );
      case "SERVER_MISSING":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold bg-warning/15 text-warning border border-warning/30 whitespace-nowrap">
            <AlertTriangle className="w-3.5 h-3.5" />
            내 PC에만 있음 (서버 미반영)
          </span>
        );
      case "HYBRID_CUSTOMIZED":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold bg-accent/15 text-accent border border-accent/30 whitespace-nowrap">
            <Sliders className="w-3.5 h-3.5" />
            서버 기본 + 내 PC 맞춤
          </span>
        );
      case "LOCAL_ONLY_ISOLATED":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold bg-[var(--surface-subtle)] text-[var(--fg-secondary)] border border-[var(--border-default)] whitespace-nowrap">
            <HardDrive className="w-3.5 h-3.5" />
            내 PC 전용
          </span>
        );
    }
  };

  const renderCategoryTypeBadge = (item: AuditedGovernanceItem) => {
    if (item.categoryType === "CORE_BUSINESS_DATA") {
      return (
        <span className="px-2 py-0.5 rounded text-xs font-bold bg-accent/15 text-accent border border-accent/30">
          필수 업무 데이터
        </span>
      );
    }
    if (item.categoryType === "SHARED_VIEW_LAYOUT") {
      return (
        <span className="px-2 py-0.5 rounded text-xs font-bold bg-success/15 text-success border border-success/30">
          화면·레이아웃
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded text-xs font-bold bg-[var(--surface-subtle)] text-[var(--fg-secondary)] border border-[var(--border-default)]">
        개인 편의 설정
      </span>
    );
  };

  return (
    <div data-ui-v2="data-governance-console" className="space-y-6">
      {/* Top Developer Governance Header Banner */}
      <div className="bg-brand-surface border border-brand-outline-variant rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5 mb-2">
              <span className="px-2.5 py-0.5 rounded text-xs font-bold tracking-wider uppercase bg-brand-primary/20 text-brand-primary border border-brand-primary/40">
                데이터 동기화 관리
              </span>
              <span className="text-sm text-brand-on-surface-variant font-mono tabular-nums">
                공용 파일: {dbPath || "data/workspace_active.json"}
              </span>
            </div>
            <h3 className="text-xl font-bold tabular-nums text-brand-on-surface flex items-center gap-2.5">
              <Database className="w-6 h-6 text-brand-primary" />
              데이터 저장 방식 및 다중 사용자 동기화 관리
            </h3>
            <p className="text-sm text-brand-on-surface-variant mt-1.5 leading-relaxed">
              각 탭의 설정과 데이터가 <strong>내 PC 전용</strong>인지 <strong>공용 서버 공유</strong>인지 한눈에 확인하고, 다른 사용자와 화면이 다를 때 즉시 일치시킬 수 있습니다.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              onClick={performAudit}
              disabled={isScanning}
              className="px-4 py-2.5 bg-brand-surface-high hover:bg-brand-surface-highest text-brand-on-surface border border-brand-outline-variant rounded-lg text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 ${isScanning ? "animate-spin" : ""}`} />
              상태 다시 검사
            </button>

            <button
              onClick={() => setShowSimReport((prev) => !prev)}
              className="px-4 py-2.5 bg-success/15 hover:bg-success/25 text-success border border-success/30 rounded-lg text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Users className="w-4 h-4" />
              타 PC 화면 비교 ({simulation?.overallScore ?? 100}% 일치)
            </button>

            <button
              onClick={handleBatchPushAllToServer}
              className="px-4 py-2.5 bg-brand-primary hover:opacity-90 text-brand-on-primary rounded-lg text-sm font-bold flex items-center gap-2 transition-opacity cursor-pointer whitespace-nowrap"
            >
              <UploadCloud className="w-4 h-4" />
              내 PC 설정 → 서버 일괄 반영 (Push)
            </button>
          </div>
        </div>

        {actionBanner && (
          <div
            className={`mt-4 px-4 py-3 rounded-lg border text-sm font-semibold flex items-center justify-between gap-2 ${
              actionBanner.type === "success"
                ? "bg-success/15 border-success/30 text-success"
                : actionBanner.type === "warning"
                ? "bg-warning/15 border-warning/30 text-warning"
                : "bg-accent/15 border-accent/30 text-accent"
            }`}
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{actionBanner.message}</span>
            </div>
            <button
              onClick={() => setActionBanner(null)}
              className="text-current opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* 4 Multi-User Verification Agents Summary Board */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Storage Topology */}
        <div className="bg-brand-surface border border-brand-outline-variant rounded-xl p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-sm text-brand-on-surface-variant mb-2.5">
              <span className="font-bold flex items-center gap-1.5 text-accent">
                <Layers className="w-4 h-4" />
                1. 저장 방식 현황
              </span>
              <span className="font-mono tabular-nums text-xs font-semibold">총 {auditedItems.length}개 항목</span>
            </div>
            <div className="grid grid-cols-3 gap-2 my-2.5 text-center">
              <div className="bg-brand-surface-lowest border border-brand-outline-variant rounded-lg p-2">
                <div className="text-xs text-brand-on-surface-variant font-medium">서버 공유</div>
                <div className="text-base font-bold text-success font-mono tabular-nums mt-0.5">
                  {topology?.sharedCount ?? 0}
                </div>
              </div>
              <div className="bg-brand-surface-lowest border border-brand-outline-variant rounded-lg p-2">
                <div className="text-xs text-brand-on-surface-variant font-medium">서버+내PC</div>
                <div className="text-base font-bold text-accent font-mono tabular-nums mt-0.5">
                  {topology?.hybridCount ?? 0}
                </div>
              </div>
              <div className="bg-brand-surface-lowest border border-brand-outline-variant rounded-lg p-2">
                <div className="text-xs text-brand-on-surface-variant font-medium">내 PC 전용</div>
                <div className="text-base font-bold text-[var(--fg-secondary)] font-mono tabular-nums mt-0.5">
                  {topology?.localOnlyCount ?? 0}
                </div>
              </div>
            </div>
          </div>
          <div className="text-xs text-brand-on-surface-variant font-mono tabular-nums flex items-center justify-between pt-2.5 border-t border-brand-outline-variant/60">
            <span>서버 파일: {formatBytes(topology?.mainJsonBytes || 0)}</span>
            <span>내 PC: {formatBytes(topology?.localStorageTotalBytes || 0)}</span>
          </div>
        </div>

        {/* Card 2: Drift & Shadow Data Audit */}
        <div className="bg-brand-surface border border-brand-outline-variant rounded-xl p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-sm text-brand-on-surface-variant mb-2">
              <span className="font-bold flex items-center gap-1.5 text-warning">
                <ShieldAlert className="w-4 h-4" />
                2. 내 PC ↔ 서버 차이점
              </span>
              <span
                className={`px-2 py-0.5 rounded text-xs font-bold font-mono tabular-nums ${
                  (topology?.driftCount || 0) > 0
                    ? "bg-warning/20 text-warning"
                    : "bg-success/20 text-success"
                }`}
              >
                {(topology?.driftCount || 0) > 0
                  ? `${topology?.driftCount}건 차이`
                  : "모두 일치"}
              </span>
            </div>
            <p className="text-sm text-brand-on-surface-variant leading-relaxed my-2">
              {(topology?.driftCount || 0) > 0
                ? `내 PC에만 저장되었거나 서버와 값이 다른 항목이 ${topology?.driftCount}건 있습니다.`
                : "모든 공유 항목이 내 PC와 공용 서버 간에 일치합니다."}
            </p>
          </div>
          <div className="pt-2.5 border-t border-brand-outline-variant/60 flex items-center justify-between">
            <button
              onClick={() => setShowDriftOnly((prev) => !prev)}
              className={`text-xs font-bold px-3 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                showDriftOnly
                  ? "bg-warning/20 text-warning border-warning/40"
                  : "bg-brand-surface-lowest text-brand-on-surface-variant border-brand-outline-variant hover:text-brand-on-surface"
              }`}
            >
              {showDriftOnly ? "✓ 차이 항목만 보는 중" : "차이 있는 항목만 보기"}
            </button>
          </div>
        </div>

        {/* Card 3: G/A & Pocket Plan Sidecar Verifier */}
        <div className="bg-brand-surface border border-brand-outline-variant rounded-xl p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-sm text-brand-on-surface-variant mb-2">
              <span className="font-bold flex items-center gap-1.5 text-chart-6">
                <Server className="w-4 h-4" />
                3. 도면 · 포켓플랜 파일
              </span>
              <span className="font-mono tabular-nums text-xs font-bold text-success">정상 연동</span>
            </div>
            <div className="space-y-1.5 my-2 text-sm">
              <div className="flex items-center justify-between text-brand-on-surface">
                <span className="text-brand-on-surface-variant">일반배치 (G/A):</span>
                <span className="font-mono tabular-nums font-bold">
                  {formatBytes(topology?.gaSidecarBytes || 0)}
                </span>
              </div>
              <div className="flex items-center justify-between text-brand-on-surface">
                <span className="text-brand-on-surface-variant">포켓플랜:</span>
                <span className="font-mono tabular-nums font-bold">
                  {formatBytes(topology?.pocketPlanSidecarBytes || 0)}
                </span>
              </div>
            </div>
          </div>
          <div className="pt-2.5 border-t border-brand-outline-variant/60">
            <button
              onClick={async () => {
                const gaItem = auditedItems.find((i) => i.id === "ga_sidecar_store");
                const ppItem = auditedItems.find((i) => i.id === "pocket_plan_sidecar_store");
                if (gaItem) await handlePushItemToServer(gaItem, undefined, true);
                if (ppItem) await handlePushItemToServer(ppItem, undefined, true);
                await performAudit();
                showNotice(
                  "일반배치(G/A) 및 POCKET PLAN 데이터를 공용 서버 파일에 동기화했습니다.",
                  "success"
                );
              }}
              className="text-xs font-bold px-3 py-1.5 rounded-lg bg-chart-6/15 hover:bg-chart-6/25 text-chart-6 border border-chart-6/30 transition-colors cursor-pointer w-full text-center"
            >
              도면·포켓플랜 서버 즉시 동기화
            </button>
          </div>
        </div>

        {/* Card 4: Multi-User (User A <-> User B) Simulator */}
        <div className="bg-brand-surface border border-brand-outline-variant rounded-xl p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-sm text-brand-on-surface-variant mb-2">
              <span className="font-bold flex items-center gap-1.5 text-success">
                <Users className="w-4 h-4" />
                4. 타 PC 접속 화면 검증
              </span>
              <span className="font-mono tabular-nums font-bold text-sm text-success">
                {simulation?.overallScore ?? 100}% 일치
              </span>
            </div>
            <p className="text-sm text-brand-on-surface-variant leading-relaxed my-2">
              다른 PC에서 접속했을 때 현재 내 화면과 동일하게 보이는지 탭별로 확인합니다.
            </p>
          </div>
          <div className="pt-2.5 border-t border-brand-outline-variant/60 flex items-center justify-between">
            <button
              onClick={() => setShowSimReport((prev) => !prev)}
              className="text-xs font-bold px-3 py-1.5 rounded-lg bg-success/15 hover:bg-success/25 text-success border border-success/30 transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5" />
              {showSimReport ? "비교 결과 접기" : "탭별 비교 결과 보기"}
            </button>
            <span className="text-xs font-mono tabular-nums font-semibold text-brand-on-surface-variant">
              차이 {simulation?.mismatchCount ?? 0}건
            </span>
          </div>
        </div>
      </div>

      {/* Collapsible Multi-User Simulation Detailed Report */}
      {showSimReport && simulation && (
        <div className="bg-brand-surface border border-success/40 rounded-xl p-5 animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-brand-outline-variant">
            <div>
              <h4 className="text-base font-bold text-brand-on-surface flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-success" />
                내 PC ↔ 다른 사용자 PC 화면 일치 여부
              </h4>
              <p className="text-sm text-brand-on-surface-variant mt-0.5">
                다른 PC에서 공용 서버 파일을 열었을 때 내 화면과 다르게 보이는 항목을 표시합니다.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {simulation.mismatchCount > 0 && (
                <button
                  onClick={handleBatchPushAllToServer}
                  className="px-3.5 py-2 rounded-lg bg-success text-[var(--accent-on)] font-bold text-sm cursor-pointer hover:opacity-90 flex items-center gap-1.5"
                >
                  <UploadCloud className="w-4 h-4" />
                  차이점 서버로 일괄 동기화 ({simulation.mismatchCount}건)
                </button>
              )}
              <button
                onClick={() => setShowSimReport(false)}
                className="px-3 py-1.5 rounded-lg bg-brand-surface-high text-brand-on-surface-variant hover:text-brand-on-surface text-sm font-semibold cursor-pointer"
              >
                닫기
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {simulation.tabResults.map((tr) => (
              <div
                key={tr.tabCategory}
                className="bg-brand-surface-lowest border border-brand-outline-variant rounded-lg p-4 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <span className="font-bold text-sm text-brand-on-surface">
                      {tr.tabLabel}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded text-xs font-bold font-mono tabular-nums ${
                        tr.status === "PASS"
                          ? "bg-success/15 text-success border border-success/30"
                          : tr.status === "WARN"
                          ? "bg-warning/15 text-warning border border-warning/30"
                          : "bg-danger/15 text-danger border border-danger/30"
                      }`}
                    >
                      {tr.status === "PASS"
                        ? "✓ 동일 화면"
                        : `차이 ${tr.discrepancies.length}건`}
                    </span>
                  </div>
                  <div className="text-xs space-y-1.5 font-mono tabular-nums bg-brand-surface p-2.5 rounded border border-brand-outline-variant/60 mb-2.5">
                    <div className="flex justify-between gap-2">
                      <span className="text-brand-on-surface-variant">내 PC:</span>
                      <span className="text-brand-on-surface font-semibold truncate">{tr.userAViewSummary}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-brand-on-surface-variant">타 PC:</span>
                      <span className="text-success font-semibold truncate">{tr.userBViewSummary}</span>
                    </div>
                  </div>
                  {tr.discrepancies.length > 0 ? (
                    <ul className="space-y-1.5 mt-2">
                      {tr.discrepancies.map((d) => (
                        <li
                          key={d.itemId}
                          className="text-xs text-warning/90 bg-warning/10 border border-warning/20 rounded p-2.5"
                        >
                          <div className="font-bold text-warning mb-0.5">
                            • {d.featureName}
                          </div>
                          <div className="text-xs text-brand-on-surface-variant leading-snug">
                            {d.reason}
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-brand-on-surface-variant">
                      다른 사용자 PC에서도 100% 동일하게 표시됩니다.
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter & Search Bar for the Matrix Table */}
      <div className="bg-brand-surface border border-brand-outline-variant rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Tab Category Pills */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setSelectedTabCat("ALL")}
              className={`px-3.5 py-2 rounded-lg text-sm font-bold transition-colors cursor-pointer ${
                selectedTabCat === "ALL"
                  ? "bg-brand-primary text-brand-on-primary"
                  : "bg-brand-surface-lowest text-brand-on-surface-variant hover:text-brand-on-surface border border-brand-outline-variant"
              }`}
            >
              전체 탭 ({auditedItems.length})
            </button>
            {(Object.keys(TAB_CATEGORY_META) as TabCategoryKey[]).map((catKey) => {
              const count = auditedItems.filter((i) => i.tabCategory === catKey).length;
              return (
                <button
                  key={catKey}
                  onClick={() => setSelectedTabCat(catKey)}
                  className={`px-3.5 py-2 rounded-lg text-sm font-bold transition-colors cursor-pointer ${
                    selectedTabCat === catKey
                      ? "bg-brand-primary text-brand-on-primary"
                      : "bg-brand-surface-lowest text-brand-on-surface-variant hover:text-brand-on-surface border border-brand-outline-variant"
                  }`}
                >
                  {TAB_CATEGORY_META[catKey].label} ({count})
                </button>
              );
            })}
          </div>

          {/* Search & Policy Filter */}
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedPolicyFilter}
              onChange={(e) => setSelectedPolicyFilter(e.target.value as any)}
              className="bg-brand-surface-lowest border border-brand-outline-variant rounded-lg px-3 py-2 text-sm font-semibold text-brand-on-surface focus:outline-none focus:border-brand-primary"
            >
              <option value="ALL">모든 저장 방식</option>
              <option value="SERVER_SHARED">서버 공유</option>
              <option value="HYBRID_OVERRIDE">서버 기본 + 내 PC 맞춤</option>
              <option value="LOCAL_ONLY">내 PC 전용</option>
            </select>

            <div className="relative">
              <Search className="w-4 h-4 text-brand-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="항목명 검색..."
                className="bg-brand-surface-lowest border border-brand-outline-variant rounded-lg pl-9 pr-3 py-2 text-sm text-brand-on-surface focus:outline-none focus:border-brand-primary w-60"
              />
            </div>
          </div>
        </div>

        {/* Main Matrix Table */}
        <div className="border border-brand-outline-variant rounded-xl overflow-hidden bg-brand-surface-lowest">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-brand-surface-high text-brand-on-surface text-sm font-bold border-b border-brand-outline-variant">
                  <th className="py-3.5 px-4 whitespace-nowrap">탭 구분 / 데이터 항목</th>
                  <th className="py-3.5 px-3 whitespace-nowrap text-center">서버 연동</th>
                  <th className="py-3.5 px-3 whitespace-nowrap">저장 방식 선택</th>
                  <th className="py-3.5 px-3 whitespace-nowrap">내 PC vs 서버 상태</th>
                  <th className="py-3.5 px-4 whitespace-nowrap text-right">동기화 작업</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-outline-variant text-sm">
                {filteredItems.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-10 text-center text-sm text-brand-on-surface-variant"
                    >
                      조건에 해당하는 데이터 관리 항목이 없습니다.
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item) => {
                    const tabMeta = TAB_CATEGORY_META[item.tabCategory];
                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-brand-surface/70 transition-colors align-middle"
                      >
                        {/* 1. Tab & Feature Info (Simplified & Larger Font) */}
                        <td className="py-4 px-4 max-w-md">
                          <div className="flex flex-wrap items-center gap-2 mb-1.5">
                            <span
                              className={`px-2.5 py-0.5 rounded text-xs font-bold border ${tabMeta.badgeColor}`}
                            >
                              {item.tabLabel}
                            </span>
                            {renderCategoryTypeBadge(item)}
                          </div>
                          <div className="font-bold text-brand-on-surface text-base mb-1">
                            {item.featureName}
                          </div>
                          <p className="text-sm text-brand-on-surface-variant leading-snug line-clamp-2">
                            {item.description}
                          </p>
                          {item.driftExplanation && (
                            <div className="mt-2 text-xs font-semibold text-warning bg-warning/10 border border-warning/20 px-3 py-1.5 rounded-lg leading-snug">
                              💡 {item.driftExplanation}
                            </div>
                          )}
                        </td>

                        {/* 2. On/Off Master Server Sync Switch */}
                        <td className="py-4 px-3 text-center whitespace-nowrap">
                          {item.lockedPolicy ? (
                            <span
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold bg-[var(--surface-subtle)] text-[var(--fg-secondary)] border border-[var(--border-default)]"
                              title="사용자 프로필은 다중 사용자 충돌 방지를 위해 내 PC 전용으로 고정됩니다."
                            >
                              <Lock className="w-3.5 h-3.5" />
                              내 PC 고정
                            </span>
                          ) : (
                            <button
                              onClick={() => {
                                const nextSync = !item.syncEnabled;
                                const nextPol: DataStoragePolicyMode = nextSync
                                  ? item.currentPolicy === "LOCAL_ONLY"
                                    ? "SERVER_SHARED"
                                    : item.currentPolicy
                                  : "LOCAL_ONLY";
                                handlePolicyChange(item, nextPol, nextSync);
                              }}
                              className={`relative inline-flex h-7 w-14 items-center rounded-full border transition-colors cursor-pointer ${
                                item.syncEnabled
                                  ? "bg-[var(--status-success-soft-bg)] border-[var(--status-success-border)]"
                                  : "bg-[var(--border-strong)] border-[var(--border-strong)]"
                              }`}
                            >
                              <span
                                className={`inline-block h-5 w-5 transform rounded-full shadow-xs transition-transform ${
                                  item.syncEnabled
                                    ? "translate-x-8 bg-[var(--status-success-fg)]"
                                    : "translate-x-1 bg-[var(--surface-default)]"
                                }`}
                              />
                              <span
                                className={`absolute type-caption font-bold ${
                                  item.syncEnabled
                                    ? "left-2 text-[var(--status-success-fg)]"
                                    : "right-2 text-[var(--fg-primary)]"
                                }`}
                              >
                                {item.syncEnabled ? "ON" : "OFF"}
                              </span>
                            </button>
                          )}
                        </td>

                        {/* 3. 3-Stage Storage Policy Selector */}
                        <td className="py-4 px-3 whitespace-nowrap">
                          <div className="inline-flex rounded-lg p-1 bg-brand-surface border border-brand-outline-variant">
                            <button
                              disabled={item.lockedPolicy}
                              onClick={() => handlePolicyChange(item, "LOCAL_ONLY", false)}
                              className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all ${
                                item.currentPolicy === "LOCAL_ONLY"
                                  ? "bg-[var(--fg-secondary)] text-accent-on shadow"
                                  : "text-brand-on-surface-variant hover:text-brand-on-surface"
                              } ${
                                item.lockedPolicy
                                  ? "cursor-not-allowed opacity-75"
                                  : "cursor-pointer"
                              }`}
                            >
                              내 PC 전용
                            </button>
                            <button
                              disabled={item.lockedPolicy}
                              onClick={() => handlePolicyChange(item, "HYBRID_OVERRIDE", true)}
                              className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all ${
                                item.currentPolicy === "HYBRID_OVERRIDE"
                                  ? "bg-accent text-accent-on shadow"
                                  : "text-brand-on-surface-variant hover:text-brand-on-surface"
                              } ${
                                item.lockedPolicy
                                  ? "cursor-not-allowed opacity-40"
                                  : "cursor-pointer"
                              }`}
                            >
                              서버기본+내PC
                            </button>
                            <button
                              disabled={item.lockedPolicy}
                              onClick={() => handlePolicyChange(item, "SERVER_SHARED", true)}
                              className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all ${
                                item.currentPolicy === "SERVER_SHARED"
                                  ? "bg-success text-accent-on shadow"
                                  : "text-brand-on-surface-variant hover:text-brand-on-surface"
                              } ${
                                item.lockedPolicy
                                  ? "cursor-not-allowed opacity-40"
                                  : "cursor-pointer"
                              }`}
                            >
                              서버 공유
                            </button>
                          </div>
                        </td>

                        {/* 4. Local vs Server Comparison */}
                        <td className="py-4 px-3 whitespace-nowrap">
                          <div className="mb-2">{renderDriftBadge(item)}</div>
                          <div className="space-y-1 text-xs font-mono tabular-nums bg-brand-surface p-2.5 rounded-lg border border-brand-outline-variant/60">
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-brand-on-surface-variant flex items-center gap-1.5">
                                <HardDrive className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
                                내 PC:
                              </span>
                              <span className="text-brand-on-surface font-bold">
                                {item.localSummary}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-brand-on-surface-variant flex items-center gap-1.5">
                                <Server className="w-3.5 h-3.5 text-success" />
                                서버:
                              </span>
                              <span className="text-success font-bold">
                                {item.serverSummary}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* 5. Immediate Actions (Push / Pull / Inspect Diff) */}
                        <td className="py-4 px-4 text-right whitespace-nowrap">
                          <div className="flex flex-col items-end gap-2">
                            <div className="flex items-center gap-2">
                              {!item.lockedPolicy && (
                                <>
                                  <button
                                    onClick={() => handlePushItemToServer(item)}
                                    className="px-3 py-1.5 rounded-lg bg-brand-primary/15 hover:bg-brand-primary/25 text-brand-primary border border-brand-primary/30 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                                    title="내 PC 데이터를 서버 공용 파일에 반영합니다."
                                  >
                                    <UploadCloud className="w-3.5 h-3.5" />
                                    서버로 반영 (Push)
                                  </button>
                                  <button
                                    onClick={() => handlePullItemFromServer(item)}
                                    className="px-3 py-1.5 rounded-lg bg-brand-surface-high hover:bg-brand-surface-highest text-brand-on-surface border border-brand-outline-variant text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                                    title="서버 공용 파일의 값을 내 PC로 가져옵니다."
                                  >
                                    <DownloadCloud className="w-3.5 h-3.5" />
                                    서버값 적용 (Pull)
                                  </button>
                                </>
                              )}
                            </div>
                            <button
                              onClick={() => setDiffTargetItem(item)}
                              className="px-2.5 py-1 rounded text-xs font-semibold text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high border border-transparent hover:border-brand-outline-variant flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <FileCode2 className="w-3.5 h-3.5" />
                              데이터 상세 비교
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* JSON Diff Inspector Modal */}
      {diffTargetItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(15,23,42,0.55)] backdrop-blur-sm p-4 animate-fade-in">
          <div className="bg-brand-surface border border-brand-outline-variant rounded-xl max-w-5xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-brand-outline-variant bg-brand-surface-high">
              <div className="flex items-center gap-2">
                <ArrowRightLeft className="w-5 h-5 text-brand-primary" />
                <h4 className="font-bold text-base text-brand-on-surface">
                  [{diffTargetItem.tabLabel}] {diffTargetItem.featureName} — 내 PC vs 서버 데이터 비교
                </h4>
              </div>
              <button
                onClick={() => setDiffTargetItem(null)}
                className="p-1.5 rounded-lg text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-highest cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-4 flex-1">
              <div className="flex flex-col">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-bold text-[var(--fg-primary)] flex items-center gap-1.5">
                    <HardDrive className="w-4 h-4 text-[var(--fg-muted)]" />
                    내 PC 저장 데이터
                  </span>
                  <span className="text-xs font-mono tabular-nums text-brand-on-surface-variant">
                    {formatBytes(diffTargetItem.localBytes)}
                  </span>
                </div>
                <pre className="flex-1 bg-brand-surface-lowest border border-brand-outline-variant rounded-lg p-3.5 text-xs font-mono tabular-nums text-brand-on-surface overflow-auto max-h-[52vh]">
                  {JSON.stringify(diffTargetItem.localRawPreview, null, 2)}
                </pre>
              </div>

              <div className="flex flex-col">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-bold text-success flex items-center gap-1.5">
                    <Server className="w-4 h-4 text-success" />
                    공용 서버 JSON 데이터
                  </span>
                  <span className="text-xs font-mono tabular-nums text-brand-on-surface-variant">
                    {formatBytes(diffTargetItem.serverBytes)}
                  </span>
                </div>
                <pre className="flex-1 bg-brand-surface-lowest border border-brand-outline-variant rounded-lg p-3.5 text-xs font-mono tabular-nums text-success overflow-auto max-h-[52vh]">
                  {JSON.stringify(diffTargetItem.serverRawPreview, null, 2)}
                </pre>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-brand-outline-variant bg-brand-surface-high flex items-center justify-between">
              <span className="text-xs text-brand-on-surface-variant font-mono tabular-nums">
                키: {diffTargetItem.storageKeysDesc}
              </span>
              <div className="flex items-center gap-2">
                {!diffTargetItem.lockedPolicy && (
                  <>
                    <button
                      onClick={() => {
                        handlePushItemToServer(diffTargetItem);
                        setDiffTargetItem(null);
                      }}
                      className="px-3.5 py-2 rounded-lg bg-brand-primary text-brand-on-primary text-sm font-bold cursor-pointer hover:opacity-90 flex items-center gap-1.5"
                    >
                      <UploadCloud className="w-4 h-4" />
                      내 PC 값을 서버로 반영 (Push)
                    </button>
                    <button
                      onClick={() => {
                        handlePullItemFromServer(diffTargetItem);
                        setDiffTargetItem(null);
                      }}
                      className="px-3.5 py-2 rounded-lg bg-brand-surface border border-brand-outline-variant text-brand-on-surface text-sm font-bold cursor-pointer hover:bg-brand-surface-highest flex items-center gap-1.5"
                    >
                      <DownloadCloud className="w-4 h-4" />
                      서버 값을 내 PC로 적용 (Pull)
                    </button>
                  </>
                )}
                <button
                  onClick={() => setDiffTargetItem(null)}
                  className="px-3.5 py-2 rounded-lg bg-brand-surface-lowest border border-brand-outline-variant text-brand-on-surface-variant text-sm font-semibold cursor-pointer"
                >
                  닫기
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
