import React, { useState, useEffect } from "react";
import {
  Save,
  FolderSearch,
  Globe,
  FileSpreadsheet,
  Server,
  AlertCircle,
  RefreshCw,
  Activity,
  Monitor,
  Cpu,
  CheckCircle2,
  HelpCircle,
  Copy,
  Check,
  ShieldCheck,
  ExternalLink,
  Database,
  Sliders,
  Zap,
} from "lucide-react";
import { DataGovernanceState } from "../types";
import DataGovernanceConsole from "./DataGovernanceConsole";
import MultiAppStressTestConsole from "./MultiAppStressTestConsole";
import { SaveAttemptLogEntry } from "./ServerSaveDebuggerModal";

interface SettingsPageProps {
  onConfigSaved: () => void;
  llmLogs?: any[];
  dbPath?: string;
  tabDataMap?: Record<string, any>;
  setTabDataMap?: React.Dispatch<React.SetStateAction<Record<string, any>>>;
  tabs?: any[];
  setTabs?: React.Dispatch<React.SetStateAction<any[]>>;
  assigneesPool?: any[];
  boardItems?: any[];
  tipsItems?: any[];
  quoteExchangeRates?: any;
  onQuoteExchangeRatesChange?: (rates: any) => void;
  dataGovernance?: DataGovernanceState;
  onUpdateDataGovernance?: (nextGov: DataGovernanceState) => void;
  currentVersion?: number;
  saveAttemptLogs?: SaveAttemptLogEntry[];
  onTriggerImmediateSave?: (
    mutator?: (prevMap: Record<string, any>) => Record<string, any>
  ) => Promise<{
    version: number;
    baseVersion?: number;
    hadConflict: boolean;
    retryCount?: number;
    durationMs: number;
    status?: string;
    errorMessage?: string;
  } | void>;
  onStabilizeSyncLoop?: () => Promise<{ success: boolean; version: number } | void>;
}

interface WebView2Diagnostic {
  is_windows: boolean;
  has_fixed_runtime_dir: boolean;
  fixed_runtime_path: string;
  expected_fixed_path?: string;
  nested_folder_warning?: boolean;
  nested_folder_name?: string | null;
  env_executable_folder: string | null;
  detected_system_runtime: boolean;
  status?: string;
  message: string;
}

export default function SettingsPage({
  onConfigSaved,
  llmLogs = [],
  dbPath,
  tabDataMap = {},
  setTabDataMap = () => {},
  tabs = [],
  setTabs = () => {},
  assigneesPool = [],
  boardItems = [],
  tipsItems = [],
  quoteExchangeRates,
  onQuoteExchangeRatesChange,
  dataGovernance,
  onUpdateDataGovernance = () => {},
  currentVersion = 1,
  saveAttemptLogs = [],
  onTriggerImmediateSave,
  onStabilizeSyncLoop,
}: SettingsPageProps) {
  const [settingsSection, setSettingsSection] = useState<"general" | "data_governance" | "stress_test">("data_governance");
  const [config, setConfig] = useState<{
    activeDataPath: string;
    serverAddress: string;
    excelExportPath: string;
    cwd?: string;
  }>({
    activeDataPath: "",
    serverAddress: "",
    excelExportPath: "",
    cwd: "",
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [webview2Diag, setWebview2Diag] = useState<WebView2Diagnostic | null>(null);
  const [isCheckingWebview, setIsCheckingWebview] = useState(false);
  const [showWebviewGuide, setShowWebviewGuide] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const checkWebviewEnvironment = async () => {
    setIsCheckingWebview(true);
    try {
      // @ts-ignore
      const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
      if (isTauri) {
        // @ts-ignore
        const { invoke } = await import("@tauri-apps/api/core");
        const res = await invoke("check_webview2_environment") as WebView2Diagnostic;
        setWebview2Diag(res);
      } else {
        setWebview2Diag({
          is_windows: navigator.userAgent.toLowerCase().includes("win"),
          has_fixed_runtime_dir: false,
          fixed_runtime_path: "",
          env_executable_folder: null,
          detected_system_runtime: false,
          message: "현재 브라우저 환경에서 실행 중입니다. (데스크톱 Tauri 앱 실행 시 네이티브 WebView2 진단이 활성화됩니다.)",
        });
      }
    } catch (e: any) {
      console.warn("WebView2 environment check failed", e);
      setWebview2Diag({
        is_windows: navigator.userAgent.toLowerCase().includes("win"),
        has_fixed_runtime_dir: false,
        fixed_runtime_path: "",
        env_executable_folder: null,
        detected_system_runtime: false,
        message: `진단 오류: ${e?.message || e}`,
      });
    } finally {
      setIsCheckingWebview(false);
    }
  };

  const handleCopy = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 2000);
  };

  useEffect(() => {
    checkWebviewEnvironment();
    let cancelled = false;
    (async () => {
      try {
        const savedConfigStr = localStorage.getItem("app_config");
        const localSaved = savedConfigStr ? JSON.parse(savedConfigStr) : {};
        let remoteConfig: any = {};

        // @ts-ignore
        const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
        if (isTauri) {
          try {
            // @ts-ignore
            const { invoke } = await import("@tauri-apps/api/core");
            remoteConfig = (await invoke("get_server_config")) || {};
          } catch {}
        } else {
          try {
            const resp = await fetch("/api/config/server-config", { cache: "no-store" });
            if (resp.ok) {
              remoteConfig = await resp.json();
            }
          } catch {}
        }

        if (!cancelled) {
          const merged = {
            activeDataPath:
              remoteConfig.activeDataPath ||
              dbPath ||
              localSaved.activeDataPath ||
              "data/workspace_active.json",
            serverAddress:
              remoteConfig.serverAddress ||
              localSaved.serverAddress ||
              "http://localhost:3005",
            excelExportPath:
              remoteConfig.excelExportPath ||
              localSaved.excelExportPath ||
              "",
            cwd: remoteConfig.cwd || localSaved.cwd || "",
          };
          setConfig(merged);
          localStorage.setItem("app_config", JSON.stringify(merged));
        }
      } catch (err) {
        console.error("Failed to load local config", err);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dbPath]);

  const handleChange = (field: keyof typeof config, value: string) => {
    setConfig((prev) => ({ ...prev, [field]: value }));
  };

  const handleSave = async () => {
    setIsSaving(true);
    setSaveMessage(null);
    try {
      localStorage.setItem("app_config", JSON.stringify(config));

      // @ts-ignore
      const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
      if (isTauri && config.activeDataPath) {
        try {
          // @ts-ignore
          const { invoke } = await import("@tauri-apps/api/core");
          await invoke("update_server_config", { activePath: config.activeDataPath });
        } catch (err) {
          console.error("Failed to update server_config.json", err);
        }
      } else if (!isTauri) {
        try {
          await fetch("/api/config/server-config", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(config),
          });
        } catch (err) {
          console.error("Failed to update web server-config", err);
        }
      }

      setSaveMessage({
        type: "success",
        text: "설정이 성공적으로 저장되었습니다. 데스크톱 앱일 경우 부분 재시작이 필요할 수 있습니다.",
      });
      onConfigSaved();
    } catch (e: any) {
      setSaveMessage({
        type: "error",
        text: e.message || "저장 중 오류가 발생했습니다.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleBrowse = async (
    field: "activeDataPath" | "excelExportPath",
    isDirectory: boolean = false,
  ) => {
    // Check if in Tauri environment
    // @ts-ignore
    if (window.__TAURI_INTERNALS__ || window.__TAURI_IPC__) {
      try {
        // @ts-ignore
        const { open } = await import("@tauri-apps/plugin-dialog");
        const defaultPath = config.cwd || undefined;

        const selected = await open({
          directory: isDirectory,
          multiple: false,
          defaultPath,
          filters: !isDirectory
            ? [{ name: "JSON Data", extensions: ["json"] }]
            : undefined,
        });

        if (selected && !Array.isArray(selected)) {
          handleChange(field, selected);
        }
      } catch (err) {
        console.error("Tauri dialog error:", err);
        alert("파일 탐색기를 여는 중 오류가 발생했습니다.");
      }
    } else {
      alert(
        "데스크톱 앱(Tauri) 환경에서만 로컬 파일 파일 탐색기를 사용할 수 있습니다. 웹 브라우저 환경에서는 직접 경로를 입력해주세요.",
      );
    }
  };

  if (isLoading) {
    return (
      <div
        data-ui-v2="settings-page"
        className="p-8 text-[var(--fg-secondary)] type-body"
      >
        설정 불러오는 중...
      </div>
    );
  }

  return (
    <div
      data-ui-v2="settings-page"
      className="flex-1 overflow-auto bg-[var(--surface-canvas)]"
    >
      <div
        className={`p-6 md:p-8 mx-auto animate-fade-in ${
          settingsSection === "data_governance" || settingsSection === "stress_test"
            ? "max-w-[1600px]"
            : "max-w-4xl"
        }`}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 pb-4 border-b border-brand-outline-variant">
          <div>
            <h2 className="text-2xl font-bold tabular-nums text-brand-on-surface mb-1 font-title-md">
              환경 설정
            </h2>
            <p className="text-sm text-brand-on-surface-variant">
              다중 사용자 동기화 데이터 경로, 서버 주소, 탭별 데이터 저장소 정책 및 3개 앱 동시 저장 스트레스 테스트를 관리합니다.
            </p>
          </div>

          {/* Independent Feature Mode Switcher */}
          <div className="inline-flex flex-wrap rounded-xl p-1 bg-brand-surface border border-brand-outline-variant shrink-0 gap-1">
            <button
              onClick={() => setSettingsSection("general")}
              className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                settingsSection === "general"
                  ? "bg-brand-primary text-brand-on-primary shadow"
                  : "text-brand-on-surface-variant hover:text-brand-on-surface"
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              시스템 및 경로 설정
            </button>
            <button
              onClick={() => setSettingsSection("data_governance")}
              className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                settingsSection === "data_governance"
                  ? "bg-brand-primary text-brand-on-primary shadow"
                  : "text-brand-on-surface-variant hover:text-brand-on-surface"
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              데이터 관리 및 다중 사용자 검증
            </button>
            <button
              onClick={() => setSettingsSection("stress_test")}
              className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                settingsSection === "stress_test"
                  ? "bg-brand-primary text-brand-on-primary shadow"
                  : "text-brand-on-surface-variant hover:text-brand-on-surface"
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              3-App 실전 스트레스 테스트
            </button>
          </div>
        </div>

        {settingsSection === "stress_test" ? (
          <MultiAppStressTestConsole
            dbPath={dbPath || config.activeDataPath}
            tabDataMap={tabDataMap}
            setTabDataMap={setTabDataMap}
            tabs={tabs}
            currentVersion={currentVersion}
            saveAttemptLogs={saveAttemptLogs}
            onTriggerImmediateSave={onTriggerImmediateSave}
            onStabilizeSyncLoop={onStabilizeSyncLoop}
          />
        ) : settingsSection === "data_governance" ? (
          <DataGovernanceConsole
            dbPath={dbPath || config.activeDataPath}
            tabDataMap={tabDataMap}
            setTabDataMap={setTabDataMap}
            tabs={tabs}
            setTabs={setTabs}
            assigneesPool={assigneesPool}
            boardItems={boardItems}
            tipsItems={tipsItems}
            quoteExchangeRates={quoteExchangeRates}
            onQuoteExchangeRatesChange={onQuoteExchangeRatesChange}
            dataGovernance={dataGovernance}
            onUpdateDataGovernance={onUpdateDataGovernance}
          />
        ) : (
        <>
        <div className="space-y-6">
          {/* Server Data Path */}
          <div className="bg-brand-surface border border-brand-outline-variant p-5 rounded-xl">
            <h3 className="text-sm font-semibold flex items-center gap-2 mb-4">
              <Server className="w-4 h-4 text-brand-primary" />
              서버 데이터 (Data) 저장 경로
            </h3>
            <p className="text-xs text-brand-on-surface-variant mb-3">
              요구조건 목록과 담당자 풀을 동기화할 메인 JSON 파일의 공용 경로를
              지정합니다. 다중 사용자가 같은 파일을 바라보도록 설정하세요.
            </p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={config.activeDataPath}
                onChange={(e) => handleChange("activeDataPath", e.target.value)}
                placeholder="예: C:\SharedData\workspace_active.json"
                className="flex-1 bg-brand-surface-lowest border border-brand-outline-variant px-3 py-2.5 rounded-lg text-sm text-brand-on-surface focus:outline-none focus:border-brand-primary"
              />
              <button
                onClick={() => handleBrowse("activeDataPath", false)}
                className="bg-brand-surface-high border border-brand-outline-variant hover:bg-brand-surface-highest text-brand-on-surface px-4 py-2.5 rounded-lg font-medium text-sm transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <FolderSearch className="w-4 h-4" />
                찾아보기
              </button>
            </div>
            {config.cwd && (
              <p className="type-caption text-brand-on-surface-variant mt-2">
                기본 실행 경로:{" "}
                <code className="bg-brand-surface-lowest px-1 rounded">
                  {config.cwd}
                </code>
              </p>
            )}
          </div>

          {/* Excel Export Path */}
          <div className="bg-brand-surface border border-brand-outline-variant p-5 rounded-xl">
            <h3 className="text-sm font-semibold flex items-center gap-2 mb-4">
              <FileSpreadsheet className="w-4 h-4 text-success" />
              Excel 추출 기본 위치
            </h3>
            <p className="text-xs text-brand-on-surface-variant mb-3">
              시트를 Excel 파일로 내보낼 때 기본적으로 저장될 폴더 경로를
              지정합니다.
            </p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={config.excelExportPath}
                onChange={(e) =>
                  handleChange("excelExportPath", e.target.value)
                }
                placeholder="예: C:\Users\Username\Documents"
                className="flex-1 bg-brand-surface-lowest border border-brand-outline-variant px-3 py-2.5 rounded-lg text-sm text-brand-on-surface focus:outline-none focus:border-success"
              />
              <button
                onClick={() => handleBrowse("excelExportPath", true)}
                className="bg-brand-surface-high border border-brand-outline-variant hover:bg-brand-surface-highest text-brand-on-surface px-4 py-2.5 rounded-lg font-medium text-sm transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <FolderSearch className="w-4 h-4" />
                폴더 선택
              </button>
            </div>
          </div>

          {/* Admin Setup Scaffolding Tool */}
          <div className="bg-brand-surface border border-brand-outline-variant p-5 rounded-xl">
            <h3 className="text-sm font-semibold flex items-center gap-2 mb-4 text-brand-primary">
              <Server className="w-4 h-4" />
              네트워크/NAS 원 클릭 인프라 설치 (Scaffolding Tool)
            </h3>
            <p className="text-xs text-brand-on-surface-variant mb-4">
              빈 공유 폴더에 이 데스크톱 앱을 복사해 두었다면, 이 버튼을 통해
              데이터베이스 거점(locks, changelogs, data 폴더 등)을 일괄 생성하여
              실시간 충돌 방지 시스템을 초기화할 수 있습니다.
            </p>
            <button
              onClick={async () => {
                // @ts-ignore
                if (window.__TAURI_INTERNALS__ || window.__TAURI_IPC__) {
                  const d = new Date();
                  const yy = String(d.getFullYear()).slice(-2);
                  const mm = String(d.getMonth() + 1).padStart(2, "0");
                  const dd = String(d.getDate()).padStart(2, "0");
                  const todayStr = `${yy}${mm}${dd}`;

                  const projectName = prompt(
                    "프로젝트 명칭을 입력하세요\n(입력된 명칭에 따라 data 저장소가 '{명칭}.json'으로 자동 설정됩니다.)",
                    `프로젝트_${todayStr}`,
                  );
                  if (!projectName) {
                    return; // cancelled
                  }

                  try {
                    // @ts-ignore
                    const { invoke } = await import("@tauri-apps/api/core");
                    const res: any = await invoke(
                      "admin_setup_server_environment",
                      { projectName },
                    );
                    console.log("Setup result:", res);

                    setConfig((prev) => ({
                      ...prev,
                      activeDataPath: res.activeDataPath,
                      excelExportPath: res.exportDir,
                    }));
                    setSaveMessage({
                      type: "success",
                      text: `[${projectName}] 인프라가 성공적으로 스캐폴딩 되었습니다.\n생성된 경로들을 동기화하려면 [설정 저장] 버튼을 누르세요.`,
                    });
                  } catch (e: any) {
                    console.error("Setup failed", e);
                    setSaveMessage({
                      type: "error",
                      text: `설치 중 오류가 발생했습니다: ${e.message || e}`,
                    });
                  }
                } else {
                  alert(
                    "데스크톱 앱(Tauri) 환경에서만 사용 가능한 관리자 시스템입니다.",
                  );
                }
              }}
              className="bg-brand-primary/10 hover:bg-brand-primary/20 text-brand-primary border border-brand-primary/30 px-4 py-2.5 rounded-lg font-medium text-sm transition-colors cursor-pointer w-full text-center"
            >
              🚀 네트워크/NAS 원 클릭 인프라 설치
            </button>
          </div>

          {/* WebView2 & Offline Desktop Diagnosis Card */}
          <div className="bg-brand-surface border border-brand-outline-variant p-5 rounded-xl">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h3 className="text-sm font-semibold flex items-center gap-2 text-accent">
                <Monitor className="w-4 h-4" />
                Microsoft Edge WebView2 및 오프라인 환경 진단
              </h3>
              <div className="flex items-center gap-2">
                <button
                  onClick={checkWebviewEnvironment}
                  disabled={isCheckingWebview}
                  className="px-2.5 py-1 text-xs bg-brand-surface-high hover:bg-brand-surface-highest text-brand-on-surface border border-brand-outline-variant rounded-md flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${isCheckingWebview ? "animate-spin" : ""}`} />
                  진단 새로고침
                </button>
                <button
                  onClick={() => setShowWebviewGuide(true)}
                  className="px-2.5 py-1 text-xs bg-accent/15 hover:bg-accent/25 text-accent border border-accent/30 rounded-md flex items-center gap-1.5 transition-colors cursor-pointer font-medium"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  미인식 해결 & Fixed Version 가이드
                </button>
              </div>
            </div>

            <p className="text-xs text-brand-on-surface-variant mb-4">
              인터넷이 차단된 사내 폐쇄망 PC나 일반 사용자(비관리자) PC에서 앱이 실행되지 않는 문제를 방지하기 위해 WebView2 런타임 상태를 점검합니다.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
              <div className="bg-brand-surface-lowest p-3.5 rounded-lg border border-brand-outline-variant">
                <div className="type-caption text-brand-on-surface-variant font-medium mb-1">
                  배포 런타임 상태
                </div>
                <div className="flex items-center gap-2">
                  {webview2Diag?.has_fixed_runtime_dir ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-success/15 text-success border border-success/30">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Fixed Version 정상 배치됨 (오프라인 100% 실행 보장)
                    </span>
                  ) : webview2Diag?.nested_folder_warning ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-warning/15 text-warning border border-warning/30">
                      <AlertCircle className="w-3.5 h-3.5" />
                      2중 폴더 감지 (하위 파일 꺼내기 필요)
                    </span>
                  ) : webview2Diag?.detected_system_runtime ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-accent/15 text-accent border border-accent/30">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      시스템 Evergreen 런타임 사용 중
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-warning/15 text-warning border border-warning/30">
                      <AlertCircle className="w-3.5 h-3.5" />
                      Fixed Version 폴더 미배치 (오프라인 배포 시 필수)
                    </span>
                  )}
                </div>
              </div>

              <div className="bg-brand-surface-lowest p-3.5 rounded-lg border border-brand-outline-variant">
                <div className="type-caption text-brand-on-surface-variant font-medium mb-1">
                  빌드 및 배치 안내
                </div>
                <div className="text-xs text-brand-on-surface">
                  {webview2Diag?.has_fixed_runtime_dir
                    ? "✓ 준비 완료: 'npm run tauri:build:fixed' 실행 시 고정 버전이 번들됩니다."
                    : webview2Diag?.nested_folder_warning
                    ? `⚠️ '${webview2Diag.nested_folder_name}' 내부 파일들을 상위로 꺼내주세요.`
                    : "📁 보관 중인 런타임 폴더를 'src-tauri/WebView2FixedRuntime'에 배치하세요."}
                </div>
              </div>
            </div>

            {webview2Diag?.message && (
              <div className="text-xs bg-brand-surface-high/50 border border-brand-outline-variant p-3 rounded-lg text-brand-on-surface mb-2 flex items-start gap-2">
                <Cpu className="w-4 h-4 text-brand-primary shrink-0 mt-0.5" />
                <div className="flex-1">
                  <div className="font-semibold text-brand-on-surface type-caption mb-0.5">런타임 상태 진단:</div>
                  <div className="text-brand-on-surface-variant leading-relaxed">{webview2Diag.message}</div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 type-caption text-brand-on-surface-variant mt-2 font-mono tabular-nums bg-brand-surface-lowest p-2 rounded border border-brand-outline-variant">
              <span className="truncate">표준 배치 경로: {webview2Diag?.expected_fixed_path || "src-tauri/WebView2FixedRuntime"}</span>
              <button
                onClick={() => handleCopy("path", webview2Diag?.expected_fixed_path || "src-tauri/WebView2FixedRuntime")}
                className="px-2 py-0.5 bg-brand-surface-high hover:bg-brand-surface-highest text-brand-on-surface rounded border border-brand-outline-variant transition-colors cursor-pointer flex items-center gap-1"
              >
                {copiedKey === "path" ? <Check className="w-3 h-3 text-success" /> : <Copy className="w-3 h-3" />}
                경로 복사
              </button>
            </div>
          </div>
        </div>

        {/* WebView2 Fixed Version Deployment Modal */}
        {showWebviewGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(15,23,42,0.55)] backdrop-blur-sm p-4 animate-fade-in">
            <div className="bg-brand-surface border border-brand-outline-variant rounded-xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between px-6 py-4 border-b border-brand-outline-variant bg-brand-surface-high">
                <div className="flex items-center gap-2">
                  <Monitor className="w-5 h-5 text-accent" />
                  <h3 className="text-base font-bold text-brand-on-surface font-title-sm">
                    WebView2 오프라인 Fixed Version 구성 및 선택 빌드 가이드
                  </h3>
                </div>
                <button
                  onClick={() => setShowWebviewGuide(false)}
                  className="text-brand-on-surface-variant hover:text-brand-on-surface p-1 rounded-lg hover:bg-brand-surface-highest transition-colors cursor-pointer text-sm"
                >
                  ✕
                </button>
              </div>

              <div className="p-6 overflow-y-auto space-y-6 text-sm text-brand-on-surface">
                {/* 1. 핵심 질문 답변 요약 */}
                <div className="bg-accent/10 border border-accent/20 p-4 rounded-lg space-y-2">
                  <h4 className="font-bold text-accent text-xs flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    오프라인 개발 환경 핵심 정리
                  </h4>
                  <ul className="text-xs text-accent/90 space-y-1.5 list-disc pl-4 leading-relaxed">
                    <li><strong>CDN 다운로드 불필요:</strong> 이미 보관 중인 Fixed Version 폴더를 바로 활용하므로 외부 인터넷 연결이 일체 필요 없습니다.</li>
                    <li><strong>배치 위치 기준:</strong> <code>src-tauri/tauri.conf.json</code> 기준 상대 경로이므로 <strong><code>src-tauri/WebView2FixedRuntime/</code></strong> 에 폴더를 두시면 됩니다.</li>
                    <li><strong>빌드 모드 선택:</strong> <code>npm run tauri:build:fixed</code> (내장형) vs <code>npm run tauri:build</code> (기본형)으로 명령어를 통해 즉시 선택 빌드할 수 있습니다.</li>
                  </ul>
                </div>

                {/* 2. 폴더 배치 위치 및 2중 폴더 주의사항 */}
                <div className="space-y-2">
                  <h4 className="font-bold text-brand-on-surface flex items-center gap-2 text-xs">
                    <span className="w-5 h-5 rounded-full bg-brand-primary text-brand-on-primary flex items-center justify-center type-caption font-bold">1</span>
                    Fixed Version 폴더는 어디에 배치해야 하나요?
                  </h4>
                  <p className="text-xs text-brand-on-surface-variant leading-relaxed">
                    Tauri 빌더는 <code>src-tauri/</code> 디렉토리를 기준으로 상대 경로를 탐색합니다. 따라서 프로젝트 루트 기준 아래 경로에 파일을 넣으시면 됩니다:
                  </p>
                  <div className="bg-brand-surface-lowest p-3 rounded-lg border border-brand-outline-variant font-mono tabular-nums text-xs">
                    <div className="text-success font-semibold mb-1">📁 올바른 배치 구조:</div>
                    <pre className="text-brand-on-surface-variant leading-relaxed">{`프로젝트루트/
  ├── src-tauri/
  │   ├── WebView2FixedRuntime/
  │   │   ├── msedgewebview2.exe    <- 실행파일이 바로 보여야 함!
  │   │   ├── msedge.dll
  │   │   └── ... (기타 런타임 파일 및 폴더)
  │   └── tauri.conf.json`}</pre>
                  </div>
                  <div className="p-2.5 rounded bg-warning/10 border border-warning/20 type-caption text-warning">
                    ⚠️ <strong>주의 (2중 폴더 방지):</strong> <code>WebView2FixedRuntime/126.0.2592.87/msedgewebview2.exe</code> 처럼 하위 폴더로 한 번 더 감싸져 있으면 Tauri가 런타임을 인식하지 못합니다. 반드시 내부 파일들을 <code>WebView2FixedRuntime/</code> 바로 아래로 꺼내주세요.
                  </div>
                </div>

                {/* 3. 자동 배치 스크립트 (이미 보유한 로컬 폴더 연동) */}
                <div className="space-y-2">
                  <h4 className="font-bold text-brand-on-surface flex items-center gap-2 text-xs">
                    <span className="w-5 h-5 rounded-full bg-brand-primary text-brand-on-primary flex items-center justify-center type-caption font-bold">2</span>
                    보관 중인 로컬 폴더 원클릭 연동 스크립트
                  </h4>
                  <p className="text-xs text-brand-on-surface-variant">
                    터미널에서 보유 중인 폴더 경로를 지정하면, 2중 폴더 여부를 자동 판별하여 표준 위치로 복사해 줍니다:
                  </p>
                  <div className="relative bg-brand-surface-lowest p-3 rounded-lg border border-brand-outline-variant font-mono tabular-nums text-xs text-brand-on-surface">
                    <code>scripts\link_webview2_fixed.bat "D:\보관폴더\126.0.2592.87"</code>
                    <button
                      onClick={() => handleCopy("link_cmd", `scripts\\link_webview2_fixed.bat "D:\\보관폴더\\126.0.2592.87"`)}
                      className="absolute right-2 top-2 p-1.5 rounded bg-brand-surface-high hover:bg-brand-surface-highest text-brand-on-surface-variant hover:text-brand-on-surface transition-colors cursor-pointer"
                      title="복사"
                    >
                      {copiedKey === "link_cmd" ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {/* 4. 평상시 빌드 vs 필요시 폐쇄망 빌드 선택 방법 */}
                <div className="space-y-3">
                  <h4 className="font-bold text-brand-on-surface flex items-center gap-2 text-xs">
                    <span className="w-5 h-5 rounded-full bg-brand-primary text-brand-on-primary flex items-center justify-center type-caption font-bold">3</span>
                    평상시 빌드와 필요시 폐쇄망 빌드 선택 방법
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    {/* 모드 1: 평상시 표준 빌드 */}
                    <div className="bg-brand-surface-lowest p-3.5 rounded-lg border border-accent/30">
                      <div className="font-bold text-accent mb-1 flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                          <Activity className="w-4 h-4" />
                          [모드 1] 평상시 표준 빌드
                        </span>
                        <span className="type-caption px-1.5 py-0.5 rounded bg-accent/20 text-accent">약 30MB / 초고속</span>
                      </div>
                      <p className="text-brand-on-surface-variant type-caption mb-2 leading-relaxed">
                        Fixed Version 미포함. 일상적인 개발 및 일반 Windows PC 배포 시 사용합니다.
                      </p>
                      <div className="relative bg-[var(--surface-subtle)] p-2 rounded border border-[var(--border-default)] font-mono tabular-nums type-caption text-[var(--fg-primary)]">
                        <code>npm run tauri:build</code>
                        <button
                          onClick={() => handleCopy("cmd_std", "npm run tauri:build")}
                          className="absolute right-1.5 top-1.5 p-1 rounded hover:bg-[var(--surface-default)] text-[var(--fg-secondary)]"
                          title="명령어 복사"
                        >
                          {copiedKey === "cmd_std" ? <Check className="w-3 h-3 text-success" /> : <Copy className="w-3 h-3" />}
                        </button>
                      </div>
                    </div>

                    {/* 모드 2: 필요시 폐쇄망 빌드 */}
                    <div className="bg-[var(--surface-subtle)] p-3.5 rounded-lg border border-success/30">
                      <div className="font-bold text-success mb-1 flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4" />
                          [모드 2] 필요시 폐쇄망 빌드
                        </span>
                        <span className="type-caption px-1.5 py-0.5 rounded bg-success/20 text-success tabular-nums">약 200MB / 100% 실행</span>
                      </div>
                      <p className="text-[var(--fg-secondary)] type-caption mb-2 leading-relaxed">
                        Fixed Version 내장. 사내 망분리/비인가 PC 배포 시 무조건 실행을 보장합니다.
                      </p>
                      <div className="relative bg-[var(--surface-subtle)] p-2 rounded border border-[var(--border-default)] font-mono tabular-nums type-caption text-[var(--fg-primary)]">
                        <code>npm run tauri:build:fixed</code>
                        <button
                          onClick={() => handleCopy("cmd_fixed", "npm run tauri:build:fixed")}
                          className="absolute right-1.5 top-1.5 p-1 rounded hover:bg-[var(--surface-default)] text-[var(--fg-secondary)]"
                          title="명령어 복사"
                        >
                          {copiedKey === "cmd_fixed" ? <Check className="w-3 h-3 text-success" /> : <Copy className="w-3 h-3" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* 원클릭 대화형 선택기 안내 */}
                  <div className="p-3 bg-[var(--surface-subtle)] border border-[var(--border-default)] rounded-lg flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-semibold text-[var(--fg-primary)] type-caption">💡 번호로 바로 고르는 대화형 빌드 메뉴:</div>
                      <div className="text-[var(--fg-secondary)] type-caption">탐색기에서 <code>build.bat</code> 더블클릭 또는 아래 명령어 실행</div>
                    </div>
                    <div className="flex items-center gap-1 bg-[var(--surface-default)] px-2.5 py-1 rounded border border-[var(--border-default)] font-mono tabular-nums type-caption text-[var(--fg-primary)]">
                      <code>npm run build:menu</code>
                      <button
                        onClick={() => handleCopy("cmd_menu", "npm run build:menu")}
                        className="p-1 rounded hover:bg-[var(--surface-subtle)] text-[var(--fg-secondary)] cursor-pointer"
                        title="복사"
                      >
                        {copiedKey === "cmd_menu" ? <Check className="w-3 h-3 text-success" /> : <Copy className="w-3 h-3" />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* 5. 현장 팁 */}
                <div className="bg-[var(--surface-subtle)] border border-[var(--border-default)] p-4 rounded-lg space-y-2">
                  <h4 className="font-bold text-xs text-warning flex items-center gap-1.5">
                    <Cpu className="w-4 h-4" />
                    현장 팁: 빌드도 새로 하지 않고 기존 PC에서 바로 실행하고 싶을 때
                  </h4>
                  <p className="text-xs text-[var(--fg-secondary)] leading-relaxed">
                    배포된 실행 파일(`.exe`) 바로 옆에 보관 중인 <code>WebView2FixedRuntime</code> 폴더를 복사해 두고, 아래 내용으로 <code>run.bat</code>를 만들어 실행하면 즉시 실행됩니다:
                  </p>
                  <div className="relative bg-[var(--surface-default)] p-2.5 rounded border border-[var(--border-default)] font-mono tabular-nums text-xs text-warning">
                    <pre className="whitespace-pre overflow-x-auto">{`@echo off
set WEBVIEW2_BROWSER_EXECUTABLE_FOLDER=%~dp0WebView2FixedRuntime
start "" "%~dp0Business Requirements.exe"`}</pre>
                    <button
                      onClick={() => handleCopy("bat_snippet", `@echo off\nset WEBVIEW2_BROWSER_EXECUTABLE_FOLDER=%~dp0WebView2FixedRuntime\nstart "" "%~dp0Business Requirements.exe"`)}
                      className="absolute right-2 top-2 p-1.5 rounded bg-[var(--surface-subtle)] hover:bg-[var(--border-default)] text-[var(--fg-secondary)] hover:text-[var(--fg-primary)] transition-colors cursor-pointer"
                      title="복사"
                    >
                      {copiedKey === "bat_snippet" ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="px-6 py-3 border-t border-brand-outline-variant bg-brand-surface-high flex justify-between items-center text-xs text-brand-on-surface-variant">
                <span>프로젝트 루트의 <strong>WEBVIEW2_OFFLINE_DEPLOYMENT_GUIDE.md</strong>에 모든 상세 가이드가 수록되어 있습니다.</span>
                <button
                  onClick={() => setShowWebviewGuide(false)}
                  className="px-4 py-1.5 bg-brand-primary text-brand-on-primary rounded-lg font-bold transition-colors hover:opacity-90 cursor-pointer"
                >
                  닫기
                </button>
              </div>
            </div>
          </div>
        )}

        
          {/* LLM Performance Logs */}
          <div className="bg-brand-surface border border-brand-outline-variant p-5 rounded-xl">
            <h3 className="text-sm font-semibold flex items-center gap-2 mb-4 text-success">
              <Activity className="w-4 h-4" />
              LLM 번역 성능 모니터링
            </h3>
            <p className="text-xs text-brand-on-surface-variant mb-4">
              번역 작업에 소요된 시간과 토큰 소모량을 확인합니다. (최근 100건)
            </p>
            <div className="bg-brand-surface-lowest rounded-lg border border-brand-outline-variant overflow-hidden">
              <div className="max-h-64 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-brand-surface-high text-brand-on-surface-variant sticky top-0">
                    <tr>
                      <th className="px-3 py-2 font-medium">시간</th>
                      <th className="px-3 py-2 font-medium">백엔드</th>
                      <th className="px-3 py-2 font-medium">모델</th>
                      <th className="px-3 py-2 font-medium">소요 시간(ms)</th>
                      <th className="px-3 py-2 font-medium">프롬프트 토큰</th>
                      <th className="px-3 py-2 font-medium">생성 토큰</th>
                      <th className="px-3 py-2 font-medium">총 토큰</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-outline-variant">
                    {llmLogs.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-3 py-4 text-center text-brand-on-surface-variant">
                          기록된 성능 로그가 없습니다.
                        </td>
                      </tr>
                    ) : (
                      [...llmLogs].reverse().map((log, i) => (
                        <tr key={i} className="hover:bg-brand-surface-high transition-colors text-brand-on-surface">
                          <td className="px-3 py-2">{new Date(log.timestamp).toLocaleTimeString()}</td>
                          <td className="px-3 py-2">{log.backend}</td>
                          <td className="px-3 py-2 max-w-[120px] truncate" title={log.model}>{log.model}</td>
                          <td className="px-3 py-2 font-mono tabular-nums text-success">{log.duration_ms}ms</td>
                          <td className="px-3 py-2 font-mono tabular-nums text-brand-on-surface-variant">{log.prompt_tokens}</td>
                          <td className="px-3 py-2 font-mono tabular-nums text-brand-primary">{log.completion_tokens}</td>
                          <td className="px-3 py-2 font-mono tabular-nums font-bold">{log.total_tokens}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

        {/* Save Controls */}
        <div className="mt-8 flex items-center gap-4">
          <button
            onClick={handleSave}
            disabled={isSaving}
            className={`px-6 py-2.5 bg-brand-primary text-brand-on-primary rounded-lg font-bold text-sm flex items-center gap-2 transition-colors ${
              isSaving
                ? "opacity-70 cursor-not-allowed"
                : "hover:opacity-90 cursor-pointer"
            }`}
          >
            <Save className="w-4 h-4" />
            {isSaving ? "저장 중..." : "설정 저장"}
          </button>

          {saveMessage && (
            <div
              className={`text-sm flex items-center gap-2 ${saveMessage.type === "success" ? "text-brand-success" : "text-brand-error"}`}
            >
              {saveMessage.type === "error" && (
                <AlertCircle className="w-4 h-4" />
              )}
              {saveMessage.text}
            </div>
          )}
        </div>
        </>
        )}
      </div>
    </div>
  );
}
