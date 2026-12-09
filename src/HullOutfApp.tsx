/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback } from "react";
import OutfittingContactsDashboard from "./components/OutfittingContactsDashboard";
import {
  INITIAL_OUTFITTING_COLUMNS,
  INITIAL_OUTFITTING_REQUIREMENTS,
  LEGACY_SAMPLE_OUTFITTING_IDS,
} from "./components/outfitting/outfittingContactsData";
import { INITIAL_ASSIGNEES } from "./data";
import { Assignee, Column, Requirement } from "./types";
import ToastContainer from "./components/ToastContainer";
import ComingSoonModal from "./components/ComingSoonModal";
import { syncDocumentTheme } from "./utils/themeColorAdapter";
import { syncDocumentDensity, useDocumentDensity } from "./shared/ui";

function isBogusContainerPath(p?: string | null): boolean {
  if (!p || typeof p !== "string") return false;
  const lower = p.trim().toLowerCase();
  if (lower.includes("/app/applet") || lower.includes("\\app\\applet")) return true;
  if (
    lower.endsWith("ga_drawing.json") ||
    lower.endsWith("ga_data.json") ||
    lower.endsWith("pocket_plan.json") ||
    lower.endsWith("pocket_plan_data.json") ||
    lower.endsWith("_ga.json") ||
    lower.endsWith("_pocket_plan.json") ||
    lower.endsWith("server_config.json")
  ) {
    return true;
  }
  return false;
}

function getInitialOfflineData(): any {
  return null;
}

export default function HullOutfApp() {
  const isEmbedded =
    typeof window !== "undefined" &&
    Boolean(window.parent && window.parent !== window);

  const initialOffline = getInitialOfflineData();

  const [tabId, setTabId] = useState<string>("outfitting_contacts");
  const [dbPath, setDbPath] = useState<string | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlDb = params.get("dbPath");
      if (urlDb && !isBogusContainerPath(urlDb)) return urlDb;
      const customDb = localStorage.getItem("custom_db_path");
      if (customDb && !isBogusContainerPath(customDb)) return customDb;
      const appCfgStr = localStorage.getItem("app_config");
      if (appCfgStr) {
        const appCfg = JSON.parse(appCfgStr);
        if (appCfg?.activeDataPath && !isBogusContainerPath(appCfg.activeDataPath)) {
          return appCfg.activeDataPath;
        }
      }
      return "data/workspace_active.json";
    } catch {
      return "data/workspace_active.json";
    }
  });

  const [theme, setTheme] = useState<string>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlTheme = params.get("theme");
      if (urlTheme) return urlTheme;
      return localStorage.getItem("app_theme") || "dark";
    } catch {
      return "dark";
    }
  });

  const [requirements, setRequirements] = useState<Requirement[]>(() => {
    const raw =
      initialOffline?.tabDataMap?.outfitting_contacts?.requirements ||
      INITIAL_OUTFITTING_REQUIREMENTS;
    return Array.isArray(raw)
      ? raw.filter((r: any) => r && !LEGACY_SAMPLE_OUTFITTING_IDS.has(r.id))
      : [];
  });

  const [columns, setColumns] = useState<Column[]>(() => {
    const raw = initialOffline?.tabDataMap?.outfitting_contacts?.columns;
    const hasLegacySampleCols =
      Array.isArray(raw) &&
      raw.some(
        (c: any) =>
          c?.id?.startsWith("prj_8150_") ||
          c?.id?.startsWith("prj_8162_") ||
          c?.id?.startsWith("prj_8175_")
      );
    return Array.isArray(raw) && raw.length > 0 && !hasLegacySampleCols
      ? raw
      : INITIAL_OUTFITTING_COLUMNS;
  });

  const [summarySumColId, setSummarySumColId] = useState<string | null>(() => {
    return (
      initialOffline?.tabDataMap?.outfitting_contacts?.summarySumColId || null
    );
  });

  const [assigneesPool, setAssigneesPool] = useState<Assignee[]>(() => {
    return Array.isArray(initialOffline?.assigneesPool) &&
      initialOffline.assigneesPool.length > 0
      ? initialOffline.assigneesPool
      : INITIAL_ASSIGNEES;
  });

  const [tabs, setTabs] = useState<any[]>(() => {
    return Array.isArray(initialOffline?.tabs) ? initialOffline.tabs : [];
  });

  const [tabDataMap, setTabDataMap] = useState<Record<string, any>>(() => {
    return initialOffline?.tabDataMap || {};
  });

  const [currentUser, setCurrentUser] = useState<{
    id: string;
    name: string;
    color: string;
  } | null>(() => {
    try {
      const savedName = localStorage.getItem("app_user_name");
      const savedId = localStorage.getItem("app_user_id") || "USR-LOCAL";
      if (savedName) {
        return { id: savedId, name: savedName, color: "#3b82f6" };
      }
    } catch {}
    return { id: "USR-LOCAL", name: "사용자", color: "#3b82f6" };
  });

  const [activeLocks, setActiveLocks] = useState<Record<string, any>>({});
  const [quoteExchangeRates, setQuoteExchangeRates] = useState<any>(() => {
    return (
      initialOffline?.quoteExchangeRates || {
        USD: 1340,
        EUR: 1.16,
        JPY: 159,
        GBP: 1.3,
        CNY: 7.2,
      }
    );
  });
  const [isAutoTranslate, setIsAutoTranslate] = useState<boolean>(false);
  const [ollamaStatus, setOllamaStatus] = useState<
    "checking" | "online" | "offline" | "web"
  >("offline");

  const [toasts, setToasts] = useState<
    {
      id: string;
      title: string;
      desc?: string;
      type?: "success" | "error" | "info";
    }[]
  >([]);
  const [comingSoonModal, setComingSoonModal] = useState({
    isOpen: false,
    featureName: "",
  });

  const lastLocalEditTimeRef = useRef<number>(0);
  const standaloneVersionRef = useRef<number>(0);
  const standaloneRootRef = useRef<Record<string, any>>({});

  const showToast = useCallback(
    (
      title: string,
      desc: string,
      type: "success" | "error" | "info" = "info"
    ) => {
      if (isEmbedded) {
        try {
          window.parent.postMessage(
            {
              type: "HULLOUTF_TOAST",
              title,
              desc,
              toastType: type,
            },
            "*"
          );
          return;
        } catch {}
      }
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, title, desc, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
    },
    [isEmbedded]
  );

  useDocumentDensity();

  // 테마 동기화 (Dual-Sync: data-theme + .light-theme)
  useEffect(() => {
    syncDocumentTheme(theme === "light" ? "light" : "dark");
  }, [theme]);

  // 단독 실행 모드(Standalone)일 때 로컬 서버 또는 Tauri에서 데이터 로드
  useEffect(() => {
    if (isEmbedded) return;

    let cancelled = false;
    (async () => {
      try {
        // @ts-ignore
        const isTauri = Boolean(window.__TAURI_INTERNALS__ || window.__TAURI_IPC__);
        if (isTauri) {
          const { invoke } = await import("@tauri-apps/api/core");
          let targetPath = !isBogusContainerPath(dbPath) ? dbPath : null;
          try {
            const srvCfg: any = await invoke("get_server_config");
            if (srvCfg?.activeDataPath && !isBogusContainerPath(srvCfg.activeDataPath)) {
              targetPath = srvCfg.activeDataPath;
              if (!cancelled) setDbPath(targetPath);
            }
          } catch {}
          if (!targetPath || isBogusContainerPath(targetPath)) {
            targetPath = await invoke<string>("get_or_init_default_data_path");
            if (!cancelled && targetPath) setDbPath(targetPath);
          }
          if (targetPath) {
            const res: any = await invoke("read_data", { path: targetPath });
            if (!cancelled && res?.data) {
              standaloneVersionRef.current = Number(res.lastModified || res.version || 1);
              const parsed =
                typeof res.data === "string" ? JSON.parse(res.data) : res.data;
              if (parsed && typeof parsed === "object") {
                standaloneRootRef.current = parsed;
              }
              const oc = parsed?.tabDataMap?.outfitting_contacts;
              if (oc) {
                if (Array.isArray(oc.requirements)) {
                  setRequirements(
                    oc.requirements.filter(
                      (r: any) => r && !LEGACY_SAMPLE_OUTFITTING_IDS.has(r.id)
                    )
                  );
                }
                if (Array.isArray(oc.columns) && oc.columns.length > 0) {
                  setColumns(oc.columns);
                }
                if (oc.summarySumColId !== undefined) {
                  setSummarySumColId(oc.summarySumColId);
                }
              }
              if (parsed?.tabDataMap) setTabDataMap(parsed.tabDataMap);
              if (Array.isArray(parsed?.tabs)) setTabs(parsed.tabs);
              if (Array.isArray(parsed?.assigneesPool))
                setAssigneesPool(parsed.assigneesPool);
              if (parsed?.quoteExchangeRates)
                setQuoteExchangeRates(parsed.quoteExchangeRates);
            }
          }
        } else {
          let targetPath =
            dbPath && !isBogusContainerPath(dbPath)
              ? dbPath
              : "data/workspace_active.json";
          try {
            const cfgRes = await fetch("/api/config/server-config", { cache: "no-store" });
            if (cfgRes.ok) {
              const cfgJson = await cfgRes.json();
              if (cfgJson?.activeDataPath && !isBogusContainerPath(cfgJson.activeDataPath)) {
                targetPath = cfgJson.activeDataPath;
                if (!cancelled && targetPath !== dbPath) setDbPath(targetPath);
              }
            }
          } catch {}
          const res = await fetch("/api/load-from-path", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              filePath: targetPath,
            }),
          });
          if (res.ok) {
            const json = await res.json();
            const parsed = json?.data || json;
            if (!cancelled && parsed && typeof parsed === "object") {
              standaloneRootRef.current = parsed;
              standaloneVersionRef.current = Number(parsed._serverVersion || 1);
              const oc = parsed?.tabDataMap?.outfitting_contacts;
              if (oc) {
                if (Array.isArray(oc.requirements)) {
                  setRequirements(
                    oc.requirements.filter(
                      (r: any) => r && !LEGACY_SAMPLE_OUTFITTING_IDS.has(r.id)
                    )
                  );
                }
                if (Array.isArray(oc.columns) && oc.columns.length > 0) {
                  setColumns(oc.columns);
                }
                if (oc.summarySumColId !== undefined) {
                  setSummarySumColId(oc.summarySumColId);
                }
              }
              if (parsed?.tabDataMap) setTabDataMap(parsed.tabDataMap);
              if (Array.isArray(parsed?.tabs)) setTabs(parsed.tabs);
              if (Array.isArray(parsed?.assigneesPool))
                setAssigneesPool(parsed.assigneesPool);
              if (parsed?.quoteExchangeRates)
                setQuoteExchangeRates(parsed.quoteExchangeRates);
            }
          }
        }
      } catch (e) {
        console.warn("Standalone HullOutf load fallback:", e);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isEmbedded]);

  // 부모 프레임(index.html)과의 postMessage 동기화
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== "object") return;

      switch (data.type) {
        case "INIT_HULLOUTF_STATE":
        case "SYNC_HULLOUTF_STATE": {
          if (data.theme) {
            const nextTheme = data.theme === "light" ? "light" : "dark";
            syncDocumentTheme(nextTheme);
            setTheme(nextTheme);
          }
          if (data.density === "compact" || data.density === "comfortable") {
            syncDocumentDensity(data.density);
          }
          if (data.dbPath !== undefined) setDbPath(data.dbPath);
          if (data.tabId) setTabId(data.tabId);
          if (data.currentUser) setCurrentUser(data.currentUser);
          if (data.activeLocks) setActiveLocks(data.activeLocks);
          if (data.quoteExchangeRates)
            setQuoteExchangeRates(data.quoteExchangeRates);
          if (data.isAutoTranslate !== undefined)
            setIsAutoTranslate(Boolean(data.isAutoTranslate));
          if (data.ollamaStatus) setOllamaStatus(data.ollamaStatus);
          if (Array.isArray(data.assigneesPool))
            setAssigneesPool(data.assigneesPool);
          if (Array.isArray(data.tabs)) setTabs(data.tabs);
          if (data.tabDataMap) setTabDataMap(data.tabDataMap);

          // 로컬 편집 직후(1.2초 이내)에는 에코 방지를 위해 강제 동기화가 아니면 데이터 덮어쓰기 생략
          const isRecentLocalEdit =
            Date.now() - lastLocalEditTimeRef.current < 1200;
          if (
            data.tabData &&
            (data.type === "INIT_HULLOUTF_STATE" ||
              data.forceSync ||
              !isRecentLocalEdit)
          ) {
            if (Array.isArray(data.tabData.requirements)) {
              setRequirements(
                data.tabData.requirements.filter(
                  (r: any) => r && !LEGACY_SAMPLE_OUTFITTING_IDS.has(r.id)
                )
              );
            }
            if (
              Array.isArray(data.tabData.columns) &&
              data.tabData.columns.length > 0
            ) {
              setColumns(data.tabData.columns);
            }
            if (data.tabData.summarySumColId !== undefined) {
              setSummarySumColId(data.tabData.summarySumColId);
            }
          }
          break;
        }

        case "THEME_CHANGE":
          if (data.theme) {
            const nextTheme = data.theme === "light" ? "light" : "dark";
            syncDocumentTheme(nextTheme);
            setTheme(nextTheme);
          }
          if (data.density === "compact" || data.density === "comfortable") {
            syncDocumentDensity(data.density);
          }
          break;

        case "DENSITY_CHANGE":
          if (data.density === "compact" || data.density === "comfortable") {
            syncDocumentDensity(data.density);
          }
          break;

        case "DB_PATH_CHANGE":
          if (data.dbPath !== undefined) setDbPath(data.dbPath);
          break;

        case "HULLOUTF_LOCKS_CHANGE":
          if (data.activeLocks) setActiveLocks(data.activeLocks);
          break;

        case "SHEET_ZOOM_CHANGE":
          if (typeof data.zoom === "number") {
            window.dispatchEvent(
              new CustomEvent("sheet-zoom-change", {
                detail: { zoom: data.zoom },
              })
            );
          }
          break;

        default:
          break;
      }
    };

    window.addEventListener("message", handleMessage);

    if (isEmbedded) {
      try {
        window.parent.postMessage({ type: "HULLOUTF_READY" }, "*");
      } catch (e) {
        console.error("Failed to notify parent window from hulloutf.html", e);
      }
    }

    return () => {
      window.removeEventListener("message", handleMessage);
    };
  }, [isEmbedded]);

  // 데이터 변경 시 로컬 상태 반영 + 부모 창(또는 단독 저장)으로 전파
  const handleUpdateData = useCallback(
    (payload: { requirements?: Requirement[]; columns?: Column[] }) => {
      lastLocalEditTimeRef.current = Date.now();

      if (payload.requirements !== undefined) {
        setRequirements(payload.requirements);
      }
      if (payload.columns !== undefined) {
        setColumns(payload.columns);
      }

      setTabDataMap((prev) => {
        const cur = prev[tabId] || {
          requirements,
          columns,
        };
        const updatedTab = {
          ...cur,
          ...(payload.requirements !== undefined
            ? { requirements: payload.requirements }
            : {}),
          ...(payload.columns !== undefined
            ? { columns: payload.columns }
            : {}),
        };
        const nextMap = { ...prev, [tabId]: updatedTab };

        if (isEmbedded) {
          try {
            window.parent.postMessage(
              {
                type: "HULLOUTF_UPDATE_DATA",
                tabId,
                payload,
              },
              "*"
            );
          } catch {}
        } else {
          // 단독 실행(Standalone) 시 서버 또는 Tauri 파일에 직접 저장 (기존 전체 루트 JSON 필드 보존)
          (async () => {
            try {
              const fullState = {
                ...standaloneRootRef.current,
                tabDataMap: nextMap,
                tabs,
                assigneesPool,
                quoteExchangeRates,
              };
              standaloneRootRef.current = fullState;
              // @ts-ignore
              const isTauri = Boolean(
                (window as any).__TAURI_INTERNALS__ ||
                  (window as any).__TAURI_IPC__
              );
              if (isTauri && dbPath) {
                const { invoke } = await import("@tauri-apps/api/core");
                try {
                  const newVer = await invoke("save_data", {
                    path: dbPath,
                    data: JSON.stringify(fullState),
                    expectedVersion: standaloneVersionRef.current || 0,
                  });
                  standaloneVersionRef.current = Number(newVer || 0);
                } catch (saveErr: any) {
                  const errMsg = typeof saveErr === "string" ? saveErr : saveErr?.message || "";
                  if (errMsg.includes("VERSION_CONFLICT")) {
                    const newVer = await invoke("save_data", {
                      path: dbPath,
                      data: JSON.stringify(fullState),
                      expectedVersion: 0,
                    });
                    standaloneVersionRef.current = Number(newVer || 0);
                  } else {
                    throw saveErr;
                  }
                }
              } else {
                const res = await fetch("/api/save-to-path", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    filePath: dbPath || "data/workspace_active.json",
                    content: fullState,
                    expectedVersion: standaloneVersionRef.current || 0,
                  }),
                });
                if (res.status === 409) {
                  const retryRes = await fetch("/api/save-to-path", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      filePath: dbPath || "data/workspace_active.json",
                      content: fullState,
                      expectedVersion: 0,
                    }),
                  });
                  if (retryRes.ok) {
                    const retryJson = await retryRes.json();
                    if (retryJson?.newVersion) {
                      standaloneVersionRef.current = Number(retryJson.newVersion);
                    }
                  }
                } else if (res.ok) {
                  const resJson = await res.json();
                  if (resJson?.newVersion) {
                    standaloneVersionRef.current = Number(resJson.newVersion);
                  }
                }
              }
            } catch (err) {
              console.warn("Standalone save failed:", err);
            }
          })();
        }

        return nextMap;
      });
    },
    [
      tabId,
      requirements,
      columns,
      isEmbedded,
      tabs,
      assigneesPool,
      quoteExchangeRates,
      dbPath,
    ]
  );

  const handleSummarySumColIdChange = useCallback(
    (colId: string | null) => {
      lastLocalEditTimeRef.current = Date.now();
      setSummarySumColId(colId);
      if (isEmbedded) {
        try {
          window.parent.postMessage(
            {
              type: "HULLOUTF_UPDATE_DATA",
              tabId,
              payload: { summarySumColId: colId },
            },
            "*"
          );
        } catch {}
      }
    },
    [isEmbedded, tabId]
  );

  return (
    <div className="w-screen h-screen overflow-hidden bg-[var(--sys-surface-canvas)] text-[var(--sys-fg-primary)] flex flex-col font-sans">
      <div className="flex-1 overflow-auto p-1 flex flex-col min-h-0">
        <OutfittingContactsDashboard
          tabId={tabId}
          requirements={requirements}
          columns={columns}
          onUpdateData={handleUpdateData}
          dbPath={dbPath}
          currentUser={currentUser}
          activeLocks={activeLocks}
          showToast={showToast}
          assigneesPool={assigneesPool}
          setAssigneesPool={(updater) => {
            setAssigneesPool((prev) => {
              const next =
                typeof updater === "function" ? updater(prev) : updater;
              if (isEmbedded) {
                try {
                  window.parent.postMessage(
                    {
                      type: "HULLOUTF_UPDATE_ASSIGNEES",
                      assigneesPool: next,
                    },
                    "*"
                  );
                } catch {}
              }
              return next;
            });
          }}
          quoteExchangeRates={quoteExchangeRates}
          onQuoteExchangeRatesChange={(rates) => {
            setQuoteExchangeRates(rates);
            if (isEmbedded) {
              try {
                window.parent.postMessage(
                  {
                    type: "HULLOUTF_UPDATE_RATES",
                    quoteExchangeRates: rates,
                  },
                  "*"
                );
              } catch {}
            }
          }}
          openComingSoonModal={(featureName) =>
            setComingSoonModal({ isOpen: true, featureName })
          }
          isAutoTranslate={isAutoTranslate}
          ollamaStatus={ollamaStatus}
          tabs={tabs}
          tabDataMap={tabDataMap}
          summarySumColId={summarySumColId}
          onSummarySumColIdChange={handleSummarySumColIdChange}
        />
      </div>

      {!isEmbedded && (
        <ToastContainer
          toasts={toasts}
          onClose={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
      )}
      <ComingSoonModal
        isOpen={comingSoonModal.isOpen}
        onClose={() => setComingSoonModal({ isOpen: false, featureName: "" })}
        featureName={comingSoonModal.featureName}
      />
    </div>
  );
}
