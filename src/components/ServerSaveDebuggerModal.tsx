import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Zap,
  Unlock,
  Clock,
  Copy,
  Check,
  X,
  Server,
  Lock,
  ChevronDown,
  ChevronUp,
  HelpCircle,
} from "lucide-react";

export interface SaveAttemptLogEntry {
  id: string;
  timestamp: number;
  mode: "AUTO_SAVE" | "RETRY_SAVE" | "SMART_MERGE" | "FORCE_SAVE" | "MANUAL_SAVE";
  status: "SUCCESS" | "FAILED" | "CONFLICT" | "FORCE_SUCCESS";
  targetPath: string;
  payloadBytes: number;
  expectedVersion: number;
  newVersion?: number;
  durationMs: number;
  errorMessage?: string;
  steps?: string[];
}

export interface ServerSaveDiagnosticReport {
  timestamp: number;
  targetPath: string;
  machineName: string;
  pid: number;
  verdict: "HEALTHY" | "WARNING_CONFLICT_OR_LOCKED" | "CRITICAL_BLOCKED";
  writeProbe: {
    parentExists: boolean;
    writeOk: boolean;
    renameOk: boolean;
    error: string;
  };
  mainFile: {
    exists: boolean;
    sizeBytes: number;
    clientPayloadBytes: number;
    sizeDiffBytes: number;
    mtimeMs: number;
    isReadOnly: boolean;
    isValidJson: boolean;
    jsonError: string;
    diskTabCount: number;
    diskRowCount: number;
  };
  versionStatus: {
    versionFileExists: boolean;
    serverVersion: number;
    clientVersion: number;
    state: string;
  };
  lockStatus: {
    lockExists: boolean;
    lockPath: string;
    ownerMachine: string;
    ownerPid: number;
    ageSeconds: number;
    rawContent: string;
  };
  backupStatus: {
    bakExists: boolean;
    bakSizeBytes: number;
    safeguardExists: boolean;
    safeguardSizeBytes: number;
    hadLegacyRollbackRisk: boolean;
  };
  rootCauses: string[];
  recommendations: string[];
}

interface ServerSaveDebuggerModalProps {
  isOpen: boolean;
  onClose: () => void;
  dbPath: string;
  clientVersion: number;
  currentPayloadBytes: number;
  currentTotalRowCount: number;
  hasUnsavedServerChanges: boolean;
  unsavedSince: number | null;
  lastSaveErrorDetails: {
    code: string;
    message: string;
    timestamp: number;
    retryCount: number;
    expectedVersion: number;
    payloadBytes: number;
  } | null;
  saveAttemptLogs: SaveAttemptLogEntry[];
  onClearLogs: () => void;
  onForceSaveToServer: () => Promise<{
    success: boolean;
    newVersion?: number;
    diskVerifiedBytes?: number;
    steps?: string[];
    error?: string;
  }>;
  onForceClearLock: () => Promise<boolean>;
  onRetryNormalSave: () => Promise<void>;
}

export default function ServerSaveDebuggerModal({
  isOpen,
  onClose,
  dbPath,
  clientVersion,
  currentPayloadBytes,
  currentTotalRowCount,
  hasUnsavedServerChanges,
  unsavedSince,
  lastSaveErrorDetails,
  saveAttemptLogs,
  onClearLogs,
  onForceSaveToServer,
  onForceClearLock,
  onRetryNormalSave,
}: ServerSaveDebuggerModalProps) {
  const [diagReport, setDiagReport] = useState<ServerSaveDiagnosticReport | null>(null);
  const [isDiagnosing, setIsDiagnosing] = useState(false);
  const [isForceSaving, setIsForceSaving] = useState(false);
  const [isClearingLock, setIsClearingLock] = useState(false);
  const [forceSaveResult, setForceSaveResult] = useState<{
    success: boolean;
    newVersion?: number;
    diskVerifiedBytes?: number;
    steps?: string[];
    error?: string;
  } | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);
  const [showAdvancedDetails, setShowAdvancedDetails] = useState(false);

  const runDiagnostics = useCallback(async () => {
    setIsDiagnosing(true);
    try {
      // @ts-ignore
      const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
      const targetPath = dbPath || "data/workspace_active.json";

      if (isTauri) {
        const { invoke } = await import("@tauri-apps/api/core");
        const report = await invoke<ServerSaveDiagnosticReport>("diagnose_server_save_state", {
          path: targetPath,
          clientVersion: clientVersion || 0,
          clientPayloadBytes: currentPayloadBytes || 0,
        });
        setDiagReport(report);
      } else {
        const resp = await fetch("/api/diagnose-save-state", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            filePath: targetPath,
            clientVersion: clientVersion || 0,
            clientPayloadBytes: currentPayloadBytes || 0,
          }),
        });
        if (resp.ok) {
          const data = await resp.json();
          setDiagReport(data);
        }
      }
    } catch (e: any) {
      console.error("Failed to run server save diagnostics:", e);
    } finally {
      setIsDiagnosing(false);
    }
  }, [dbPath, clientVersion, currentPayloadBytes]);

  useEffect(() => {
    if (isOpen) {
      setForceSaveResult(null);
      runDiagnostics();
    }
  }, [isOpen, runDiagnostics]);

  // 쉬운 한글 원인 및 해결 방법 요약 생성
  const easyExplanation = useMemo(() => {
    if (!hasUnsavedServerChanges && (!diagReport || diagReport.verdict === "HEALTHY")) {
      return {
        statusTitle: "모든 데이터가 서버(공유 폴더)에 정상 저장되어 있습니다",
        statusDesc: "현재 화면에서 작업하신 내용과 서버 파일의 버전이 일치하며, 아무런 문제가 없습니다.",
        problemReason: "현재 발생한 저장 문제가 없습니다.",
        solutionGuide: "안심하고 작업을 계속 진행하셔도 됩니다.",
        tone: "healthy" as const,
      };
    }

    const errCode = lastSaveErrorDetails?.code || "";
    const errMsg = lastSaveErrorDetails?.message || "";
    const isVersionMismatch =
      errCode === "VERSION_CONFLICT" ||
      errMsg.includes("VERSION_CONFLICT") ||
      diagReport?.versionStatus?.state === "VERSION_CONFLICT_RISK";
    const isLocked =
      errCode === "LOCK_FAILED" ||
      errMsg.includes("LOCK") ||
      Boolean(diagReport?.lockStatus?.lockExists);
    const isPermissionError =
      diagReport && (!diagReport.writeProbe.writeOk || diagReport.mainFile.isReadOnly);

    if (isPermissionError) {
      return {
        statusTitle: "공유 폴더 쓰기 권한 또는 읽기 전용 속성 확인이 필요합니다",
        statusDesc: "서버 폴더에 파일을 기록할 수 없거나, 파일이 '읽기 전용'으로 잠겨 있습니다.",
        problemReason: !diagReport?.writeProbe.parentExists
          ? "공유 폴더 경로에 연결할 수 없습니다 (네트워크 드라이브 연결 끊김)."
          : diagReport?.mainFile.isReadOnly
          ? "서버 데이터 파일(.json)에 '읽기 전용' 속성이 설정되어 있습니다."
          : "공유 폴더에 파일을 쓸 수 있는 권한이 부족합니다.",
        solutionGuide:
          "오른쪽의 [지금 즉시 서버에 저장하기] 버튼을 누르면 읽기 전용 속성을 자동 해제하고 강제 저장을 시도합니다.",
        tone: "critical" as const,
      };
    }

    if (isLocked) {
      return {
        statusTitle: "다른 PC가 저장 중이거나 이전 잠금 파일(.lock)이 남아 있습니다",
        statusDesc: "동시 저장 충돌을 막기 위한 잠금 파일 때문에 자동 저장이 잠시 대기 중입니다.",
        problemReason: diagReport?.lockStatus?.ownerMachine
          ? `'${diagReport.lockStatus.ownerMachine}' PC에서 ${diagReport.lockStatus.ageSeconds}초 전에 만든 잠금 파일이 남아 있습니다.`
          : "공유 폴더에 이전 저장 시점의 잠금 파일(.lock)이 남아 있어 저장이 대기되었습니다.",
        solutionGuide:
          "오른쪽의 [지금 즉시 서버에 저장하기] 버튼을 누르면 오래된 잠금 파일을 자동으로 치우고 내 화면의 데이터를 즉시 저장합니다.",
        tone: "warning" as const,
      };
    }

    if (isVersionMismatch) {
      const myVer = clientVersion || lastSaveErrorDetails?.expectedVersion || 0;
      const srvVer = diagReport?.versionStatus?.serverVersion || myVer + 1;
      return {
        statusTitle: "서버 파일의 버전 번호가 내 화면 기준보다 먼저 올라갔습니다",
        statusDesc: `내 화면 기준 버전은 v${myVer}이고, 서버 파일 버전은 v${srvVer}입니다.`,
        problemReason:
          "스프레드시트를 편집하는 도중 다른 작업자의 저장이 먼저 반영되었거나, 연속 입력 중 이전 저장과 버전 번호 차이가 발생했습니다.",
        solutionGuide:
          "오른쪽의 [지금 즉시 서버에 저장하기] 버튼을 한 번 누르면 버전 번호 차이를 무시하고 현재 내 화면의 최신 데이터로 서버 파일을 즉시 업데이트합니다.",
        tone: "warning" as const,
      };
    }

    return {
      statusTitle: "현재 화면의 수정 내용이 아직 서버 파일에 반영되지 않았습니다",
      statusDesc: "일시적인 네트워크 지연 또는 버전 차이로 인해 자동 저장이 대기 중입니다.",
      problemReason: errMsg
        ? `최근 저장 지연 사유: ${errMsg.replace(/VERSION_CONFLICT/g, "버전 번호 차이")}`
        : "공유 폴더 응답 지연으로 인해 아직 서버 파일에 기록되지 않았습니다.",
      solutionGuide:
        "오른쪽의 [지금 즉시 서버에 저장하기] 버튼을 누르면 현재 화면 데이터가 즉시 서버에 저장됩니다.",
      tone: "warning" as const,
    };
  }, [hasUnsavedServerChanges, diagReport, lastSaveErrorDetails, clientVersion]);

  // 중복된 연속 자동재시도/스마트병합 로그를 깔끔하게 정리하여 보여주기
  const cleanLogs = useMemo(() => {
    const result: Array<SaveAttemptLogEntry & { repeatCount: number }> = [];
    for (const log of saveAttemptLogs) {
      const prev = result[result.length - 1];
      if (
        prev &&
        prev.mode === log.mode &&
        prev.status === log.status &&
        prev.expectedVersion === log.expectedVersion &&
        prev.newVersion === log.newVersion
      ) {
        prev.repeatCount += 1;
      } else {
        result.push({ ...log, repeatCount: 1 });
      }
    }
    return result;
  }, [saveAttemptLogs]);

  if (!isOpen) return null;

  const handleForceSaveClick = async () => {
    setIsForceSaving(true);
    setForceSaveResult(null);
    try {
      const res = await onForceSaveToServer();
      setForceSaveResult(res);
      await runDiagnostics();
    } finally {
      setIsForceSaving(false);
    }
  };

  const handleClearLockClick = async () => {
    setIsClearingLock(true);
    try {
      await onForceClearLock();
      await runDiagnostics();
    } finally {
      setIsClearingLock(false);
    }
  };

  const handleCopyReport = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      dbPath,
      clientVersion,
      hasUnsavedServerChanges,
      lastSaveErrorDetails,
      diagReport,
      recentSaveAttemptLogs: saveAttemptLogs.slice(0, 20),
    };
    navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
    setCopiedReport(true);
    setTimeout(() => setCopiedReport(false), 2000);
  };

  const getFriendlyModeLabel = (mode: SaveAttemptLogEntry["mode"]) => {
    switch (mode) {
      case "AUTO_SAVE":
        return "자동 저장";
      case "RETRY_SAVE":
        return "자동 재시도";
      case "SMART_MERGE":
        return "자동 병합 저장";
      case "FORCE_SAVE":
        return "즉시 강제 저장";
      case "MANUAL_SAVE":
        return "수동 저장";
      default:
        return mode;
    }
  };

  const getFriendlyStatusBadge = (status: SaveAttemptLogEntry["status"]) => {
    switch (status) {
      case "SUCCESS":
        return (
          <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
            저장 성공
          </span>
        );
      case "FORCE_SUCCESS":
        return (
          <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-sky-500/20 text-sky-300 border border-sky-500/40">
            강제 저장 완료
          </span>
        );
      case "CONFLICT":
        return (
          <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
            버전 차이 감지 (자동 병합 전환)
          </span>
        );
      case "FAILED":
        return (
          <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40">
            저장 실패
          </span>
        );
    }
  };

  const getFriendlyErrorMessage = (err?: string) => {
    if (!err) return "";
    if (err.includes("VERSION_CONFLICT")) {
      return "서버 버전이 내 화면 버전보다 높아서 자동 병합을 진행했습니다.";
    }
    if (err.includes("LOCK")) {
      return "다른 PC가 저장 중이거나 잠금 파일(.lock)이 남아 있어 대기했습니다.";
    }
    return err;
  };

  const serverVer = diagReport?.versionStatus?.serverVersion ?? clientVersion;
  const isVersionMatched = !hasUnsavedServerChanges && serverVer === clientVersion;
  const isFolderConnected = diagReport ? diagReport.writeProbe.parentExists && diagReport.writeProbe.writeOk : true;
  const isLockFree = diagReport ? !diagReport.lockStatus.lockExists : true;

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden text-slate-100">
        {/* 상단 헤더 */}
        <div className="px-6 py-4 bg-slate-800/90 border-b border-slate-700 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center border ${
                easyExplanation.tone === "healthy"
                  ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-400"
                  : easyExplanation.tone === "critical"
                  ? "bg-rose-500/20 border-rose-500/40 text-rose-400"
                  : "bg-amber-500/20 border-amber-500/40 text-amber-300"
              }`}
            >
              {easyExplanation.tone === "healthy" ? (
                <CheckCircle2 className="w-6 h-6" />
              ) : (
                <AlertTriangle className="w-6 h-6" />
              )}
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">저장 상태 쉬운 진단 및 해결</h2>
              <p className="text-xs text-slate-400 truncate max-w-md">
                저장 파일 위치: <span className="font-mono text-slate-300">{dbPath || "data/workspace_active.json"}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={runDiagnostics}
              disabled={isDiagnosing}
              className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isDiagnosing ? "animate-spin" : ""}`} />
              상태 새로고침
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 본문 */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* 1. 현재 상태 한눈에 보기 & 원클릭 해결 카드 */}
          <div
            className={`p-5 rounded-2xl border flex flex-col md:flex-row items-start md:items-center justify-between gap-4 ${
              easyExplanation.tone === "healthy"
                ? "bg-emerald-950/35 border-emerald-500/40"
                : easyExplanation.tone === "critical"
                ? "bg-rose-950/40 border-rose-500/50"
                : "bg-amber-950/35 border-amber-500/40"
            }`}
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                    easyExplanation.tone === "healthy"
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                      : "bg-amber-500/20 text-amber-200 border border-amber-400/30"
                  }`}
                >
                  {easyExplanation.tone === "healthy" ? "정상 저장됨" : "조치 가능"}
                </span>
                {unsavedSince && (
                  <span className="text-xs text-slate-300">
                    ({Math.max(1, Math.floor((Date.now() - unsavedSince) / 1000))}초 전부터 대기 중)
                  </span>
                )}
              </div>
              <h3 className="text-base sm:text-lg font-extrabold text-white">
                {easyExplanation.statusTitle}
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {easyExplanation.statusDesc}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row md:flex-col gap-2 shrink-0 w-full md:w-auto">
              <button
                onClick={handleForceSaveClick}
                disabled={isForceSaving}
                className="px-5 py-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-sm shadow-lg flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50"
              >
                <Zap className={`w-4 h-4 ${isForceSaving ? "animate-bounce" : ""}`} />
                {isForceSaving ? "서버에 즉시 저장 중..." : "⚡ 지금 즉시 서버에 저장하기"}
              </button>
              {diagReport?.lockStatus?.lockExists && (
                <button
                  onClick={handleClearLockClick}
                  disabled={isClearingLock}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  {isClearingLock ? "잠금 해제 중..." : "잠금 파일(.lock) 해제"}
                </button>
              )}
            </div>
          </div>

          {/* 강제 저장 완료 알림 */}
          {forceSaveResult && (
            <div
              className={`p-4 rounded-xl border flex items-center gap-3 ${
                forceSaveResult.success
                  ? "bg-emerald-950/50 border-emerald-500/50 text-emerald-200"
                  : "bg-rose-950/50 border-rose-500/50 text-rose-200"
              }`}
            >
              {forceSaveResult.success ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              ) : (
                <XCircle className="w-5 h-5 text-rose-400 shrink-0" />
              )}
              <div className="text-xs sm:text-sm">
                <div className="font-bold">
                  {forceSaveResult.success
                    ? `✅ 서버 파일에 즉시 저장 및 검증이 완료되었습니다! (새 버전: v${forceSaveResult.newVersion})`
                    : `❌ 강제 저장 실패: ${forceSaveResult.error}`}
                </div>
                {forceSaveResult.success && (
                  <div className="text-xs text-emerald-300/80 mt-0.5">
                    이제 모든 데이터가 최신 상태로 안전하게 반영되었습니다. 창을 닫으셔도 됩니다.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 2. 무엇이 문제인가요? (직관적인 한글 설명) */}
          <div className="bg-slate-800/70 border border-slate-700 rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-sky-300">
              <HelpCircle className="w-4 h-4" />
              <span>무엇이 문제인가요? (원인 및 해결 방법)</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs sm:text-sm">
              <div className="bg-slate-900/70 border border-slate-700/80 rounded-lg p-3.5">
                <div className="text-xs font-bold text-slate-400 mb-1">📌 원인 설명</div>
                <div className="text-slate-200 leading-relaxed">{easyExplanation.problemReason}</div>
              </div>
              <div className="bg-slate-900/70 border border-slate-700/80 rounded-lg p-3.5">
                <div className="text-xs font-bold text-sky-400 mb-1">💡 해결 방법</div>
                <div className="text-slate-200 leading-relaxed">{easyExplanation.solutionGuide}</div>
              </div>
            </div>
          </div>

          {/* 3. 핵심 상태 3가지 요약 카드 */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* ① 공유 폴더 연결 상태 */}
            <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-4">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-bold text-slate-400 flex items-center gap-1.5">
                  <Server className="w-3.5 h-3.5 text-sky-400" />
                  1. 공유 폴더 연결
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                    isFolderConnected
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "bg-rose-500/20 text-rose-300"
                  }`}
                >
                  {isFolderConnected ? "정상" : "점검 필요"}
                </span>
              </div>
              <div className="text-sm font-bold text-white">
                {isFolderConnected ? "읽기/쓰기 정상 작동" : "폴더 권한 또는 연결 확인"}
              </div>
              <div className="text-xs text-slate-400 mt-1">
                {diagReport?.mainFile?.isReadOnly
                  ? "파일이 읽기 전용으로 설정됨"
                  : "서버 파일에 정상 접근 가능"}
              </div>
            </div>

            {/* ② 버전 일치 여부 */}
            <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-4">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-bold text-slate-400 flex items-center gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
                  2. 버전 일치 여부
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                    isVersionMatched
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "bg-amber-500/20 text-amber-300"
                  }`}
                >
                  {isVersionMatched ? "일치함" : "버전 차이"}
                </span>
              </div>
              <div className="text-sm font-bold text-white">
                내 화면 v{clientVersion} / 서버 v{serverVer}
              </div>
              <div className="text-xs text-slate-400 mt-1">
                {isVersionMatched
                  ? "내 화면과 서버 버전이 같습니다"
                  : "[지금 즉시 서버에 저장하기]로 맞춤"}
              </div>
            </div>

            {/* ③ 다른 PC 잠금 상태 */}
            <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-4">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-bold text-slate-400 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-purple-400" />
                  3. 파일 잠금(.lock)
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                    isLockFree
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "bg-amber-500/20 text-amber-300"
                  }`}
                >
                  {isLockFree ? "잠금 없음" : "잠금 있음"}
                </span>
              </div>
              <div className="text-sm font-bold text-white">
                {isLockFree
                  ? "자유롭게 저장 가능"
                  : `${diagReport?.lockStatus?.ownerMachine || "다른 PC"} (${diagReport?.lockStatus?.ageSeconds || 0}초 경과)`}
              </div>
              <div className="text-xs text-slate-400 mt-1">
                {isLockFree ? "다른 PC의 저장 잠금이 없습니다" : "즉시 저장 시 자동 해제됩니다"}
              </div>
            </div>
          </div>

          {/* 4. 최근 저장 기록 (간편 보기) */}
          <div className="bg-slate-800/50 border border-slate-700 rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-slate-800 border-b border-slate-700 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-slate-400" />
                <span className="text-xs sm:text-sm font-bold text-white">
                  최근 저장 처리 기록 ({cleanLogs.length}건)
                </span>
              </div>
              <div className="flex items-center gap-2">
                {saveAttemptLogs.length > 0 && (
                  <button
                    onClick={onClearLogs}
                    className="px-2.5 py-1 rounded bg-slate-700 hover:bg-slate-600 text-xs text-slate-300 cursor-pointer"
                  >
                    기록 비우기
                  </button>
                )}
              </div>
            </div>

            {cleanLogs.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                최근 기록된 저장 이력이 없습니다.
              </div>
            ) : (
              <div className="divide-y divide-slate-700/60 max-h-56 overflow-y-auto">
                {cleanLogs.slice(0, 15).map((log) => (
                  <div
                    key={log.id}
                    className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:bg-slate-800/40"
                  >
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="text-slate-400 font-mono">
                        {new Date(log.timestamp).toLocaleTimeString()}
                      </span>
                      <span className="font-bold text-slate-200">
                        {getFriendlyModeLabel(log.mode)}
                      </span>
                      {getFriendlyStatusBadge(log.status)}
                      {log.repeatCount > 1 && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-700 text-slate-300 text-[11px]">
                          {log.repeatCount}회 병합됨
                        </span>
                      )}
                    </div>
                    <div className="text-slate-300 flex items-center gap-2">
                      <span>
                        버전: v{log.expectedVersion}
                        {log.newVersion ? ` → v${log.newVersion}` : ""}
                      </span>
                      {log.errorMessage && (
                        <span className="text-amber-300/90 truncate max-w-xs">
                          ({getFriendlyErrorMessage(log.errorMessage)})
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 5. 전문가용 상세 기술 정보 (접기/펼치기) */}
          <div className="border border-slate-700/80 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAdvancedDetails((prev) => !prev)}
              className="w-full px-4 py-2.5 bg-slate-800/40 hover:bg-slate-800/70 flex items-center justify-between text-xs text-slate-400 cursor-pointer"
            >
              <span>전문가용 상세 기술 정보 (파일 크기, PID, 리포트 복사)</span>
              {showAdvancedDetails ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>
            {showAdvancedDetails && (
              <div className="p-4 bg-slate-900/80 space-y-3 text-xs text-slate-300 border-t border-slate-700/80">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="p-2.5 rounded bg-slate-800/70">
                    <div className="text-slate-400">내 화면 데이터 크기</div>
                    <div className="font-mono font-bold mt-0.5">
                      {(currentPayloadBytes / 1024).toFixed(1)} KB ({currentTotalRowCount}행)
                    </div>
                  </div>
                  <div className="p-2.5 rounded bg-slate-800/70">
                    <div className="text-slate-400">서버 파일 크기</div>
                    <div className="font-mono font-bold mt-0.5">
                      {diagReport
                        ? `${(diagReport.mainFile.sizeBytes / 1024).toFixed(1)} KB (${diagReport.mainFile.diskRowCount}행)`
                        : "-"}
                    </div>
                  </div>
                  <div className="p-2.5 rounded bg-slate-800/70">
                    <div className="text-slate-400">내 PC 이름 / PID</div>
                    <div className="font-mono font-bold mt-0.5">
                      {diagReport ? `${diagReport.machineName} (#${diagReport.pid})` : "-"}
                    </div>
                  </div>
                  <div className="p-2.5 rounded bg-slate-800/70">
                    <div className="text-slate-400">백업 파일(.bak)</div>
                    <div className="font-mono font-bold mt-0.5">
                      {diagReport?.backupStatus?.bakExists ? "정상 존재" : "없음"}
                    </div>
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    onClick={handleCopyReport}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedReport ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedReport ? "진단 리포트 복사됨" : "진단 리포트 JSON 복사"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 하단 닫기 바 */}
        <div className="px-6 py-3.5 bg-slate-800/90 border-t border-slate-700 flex items-center justify-between">
          <button
            onClick={onRetryNormalSave}
            className="px-3.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs font-semibold cursor-pointer"
          >
            🔄 일반 자동저장 다시 시도
          </button>
          <button
            onClick={onClose}
            className="px-5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs sm:text-sm font-bold cursor-pointer"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
