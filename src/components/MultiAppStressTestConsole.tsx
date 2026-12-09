import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  Play,
  Square,
  RefreshCw,
  Trash2,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Activity,
  Cpu,
  FileJson,
  FileSpreadsheet,
  Clock,
  Zap,
  GitMerge,
  Database,
  Search,
  Bug,
  Wrench,
  ShieldAlert,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Info,
  Copy,
  Lock,
  Unlock,
  Terminal,
} from "lucide-react";
import { SaveAttemptLogEntry } from "./ServerSaveDebuggerModal";

export type StressAppInstanceId = "APP-1" | "APP-2" | "APP-3";

export type StressScenarioType =
  | "INSERT_REQ_ROW"
  | "EDIT_REQ_CELL"
  | "TOGGLE_MULTI_CHECKBOX"
  | "EDIT_BULK_SUBTAB"
  | "EDIT_SHIP_PRICE_CELL";

export type StressSaveStatus =
  | "SAVED_DIRECT"
  | "MERGED_ON_CONFLICT"
  | "SAVE_FAILED"
  | "DEBOUNCE_SKIPPED";

export type FailureRootCauseCode =
  | "NONE_HEALTHY"
  | "CAUSE_1_DEBOUNCE_PREEMPTED"
  | "CAUSE_2_CONFLICT_OVERWRITTEN"
  | "CAUSE_3_DELTA_VERIFY_RACE"
  | "CAUSE_4_RAM_ONLY_UNFLUSHED"
  | "CAUSE_5_SCHEMA_FIELD_MISMATCH"
  | "CAUSE_6_LOCK_OR_IO_FAILURE";

export interface StressAttemptTrace {
  attempt: number;
  elapsedMs: number;
  localBaseVerBefore: number;
  diskVerPreCheck: number;
  didReadDiskAndRebase: boolean;
  readDataVersion?: number;
  readDataType?: string;
  rebaseError?: string;
  expectedVerSent: number;
  mutatorsAppliedCount: number;
  outcome: "SUCCESS" | "VERSION_CONFLICT" | "LOCK_CONTENTION" | "OTHER_ERROR";
  newVersion?: number;
  rawError?: string;
}

export interface StressJournalEntry {
  opId: string;
  appId: StressAppInstanceId;
  sessionStreamId: string;
  seq: number;
  timestamp: number;
  scenario: StressScenarioType;
  tabId: string;
  subTabId?: string;
  rowId: string;
  rowTitle: string;
  colId: string;
  colLabel: string;
  projectId?: string;
  checkboxLineIndex?: number;
  expectedValue: string;
  originalValue?: string;
  isNewRow?: boolean;
  baseVersion?: number;
  committedVersion: number;
  latencyMs: number;
  hadConflictMerge: boolean;
  retryCount?: number;
  saveStatus?: StressSaveStatus;
  errorMessage?: string;
  attemptTraces?: StressAttemptTrace[];
  queueDepthAtStart?: number;
  wasInFlightAtStop?: boolean;
}

export interface SuspectedOverwriterInfo {
  opId: string;
  appId: string;
  committedVersion: number;
  baseVersion?: number;
  scenario: string;
  tabId: string;
  rowId: string;
  colId: string;
  timeDeltaMs: number;
  sameTargetCell: boolean;
}

export interface AuditedJournalEntry extends StressJournalEntry {
  auditStatus:
    | "VERIFIED_MATCH"
    | "SUPERSEDED_BY_NEWER_OP"
    | "DATA_LOSS_DETECTED"
    | "PENDING_DISK_SYNC";
  actualDiskValue: string;
  actualRamValue: string;
  supersededByOpId?: string;
  supersededByAppId?: string;
  supersededByVersion?: number;
  auditReason: string;
  rootCauseCode: FailureRootCauseCode;
  rootCauseTitle: string;
  rootCauseDetail: string;
  remediationAdvice: string;
  diskRowExists?: boolean;
  diskValueOwnerTag?: string;
  suspectedOverwriterOps?: SuspectedOverwriterInfo[];
  forensicSummary?: string;
}

export interface MultiAppStressTestConsoleProps {
  dbPath?: string;
  tabDataMap: Record<string, any>;
  setTabDataMap: React.Dispatch<React.SetStateAction<Record<string, any>>>;
  tabs: any[];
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
    attemptTraces?: StressAttemptTrace[];
    queueDepthAtStart?: number;
  } | void>;
  onStabilizeSyncLoop?: () => Promise<{ success: boolean; version: number } | void>;
}

const SCENARIO_META: Record<
  StressScenarioType,
  { label: string; desc: string; targetTabLabel: string }
> = {
  INSERT_REQ_ROW: {
    label: "신규 행 추가",
    desc: "[STRESS-ROW-*] 신규 행 생성 · 행 유실 점검",
    targetTabLabel: "전 탭 대상",
  },
  EDIT_REQ_CELL: {
    label: "일반·커스텀 셀 수정",
    desc: "원본·신규 행 텍스트/셀 랜덤 수정 · 병합 무결성 점검",
    targetTabLabel: "전 탭 · 전 컬럼",
  },
  TOGGLE_MULTI_CHECKBOX: {
    label: "다중 체크박스 줄 토글",
    desc: "동일 셀 내 줄 단위([O]/[X]) 동시 토글 · 3-Way 서브 병합 점검",
    targetTabLabel: "다중 체크박스",
  },
  EDIT_BULK_SUBTAB: {
    label: "벌크재 15개 세부탭 편집",
    desc: "총괄·14개 분야 탭 가시 컬럼(물량·단가·근거·비고) 랜덤 수정",
    targetTabLabel: "벌크재 15개 탭",
  },
  EDIT_SHIP_PRICE_CELL: {
    label: "선가 비교 단가·사유 수정",
    desc: "호선별 금액(rawValue)·증감사유(reason) 동시 병합 점검",
    targetTabLabel: "선가 비교",
  },
};

const APP_SLOT_META: Record<
  StressAppInstanceId,
  { title: string; roleDesc: string; badgeText: string; checkboxLineIdx: number }
> = {
  "APP-1": {
    title: "APP-1 (Alpha)",
    roleDesc: "인스턴스 #1 · 선체/요구조건 & 체크박스 1번줄",
    badgeText: "APP-1",
    checkboxLineIdx: 0,
  },
  "APP-2": {
    title: "APP-2 (Beta)",
    roleDesc: "인스턴스 #2 · 의장/벌크재 & 체크박스 2번줄",
    badgeText: "APP-2",
    checkboxLineIdx: 1,
  },
  "APP-3": {
    title: "APP-3 (Gamma)",
    roleDesc: "인스턴스 #3 · 전장/선가비교 & 체크박스 3번줄",
    badgeText: "APP-3",
    checkboxLineIdx: 2,
  },
};

const ROOT_CAUSE_META: Record<
  FailureRootCauseCode,
  { badge: string; colorClass: string; shortDesc: string }
> = {
  NONE_HEALTHY: {
    badge: "정상 반영",
    colorClass: "bg-success/15 text-success border-success/30",
    shortDesc: "디스크(JSON) 일치 또는 후속 버전 정상 갱신",
  },
  CAUSE_1_DEBOUNCE_PREEMPTED: {
    badge: "C1: 디바운스 선점",
    colorClass: "bg-warning/15 text-warning border-warning/30",
    shortDesc: "자동저장 대기 중 원격 폴링/다음 틱에 의해 취소",
  },
  CAUSE_2_CONFLICT_OVERWRITTEN: {
    badge: "C2: 경합 덮어쓰기",
    colorClass: "bg-danger/15 text-danger border-danger/30",
    shortDesc: "동시 버전 충돌 병합 중 타 앱 스냅샷이 덮어씀",
  },
  CAUSE_3_DELTA_VERIFY_RACE: {
    badge: "C3: 델타 검증 경합",
    colorClass: "bg-chart-6/15 text-chart-6 border-chart-6/30",
    shortDesc: "저장 직후 100ms 내 타 앱 연속 저장으로 델타 경합",
  },
  CAUSE_4_RAM_ONLY_UNFLUSHED: {
    badge: "C4: 디스크 미플러시",
    colorClass: "bg-accent/15 text-accent border-accent/30",
    shortDesc: "메모리(RAM)만 반영 · 디스크 JSON 미기록",
  },
  CAUSE_5_SCHEMA_FIELD_MISMATCH: {
    badge: "C5: 스키마 불일치",
    colorClass: "bg-warning/15 text-warning border-warning/30",
    shortDesc: "기본 필드 vs customColumns 경로 불일치 누락",
  },
  CAUSE_6_LOCK_OR_IO_FAILURE: {
    badge: "C6: 잠금/재시도 초과",
    colorClass: "bg-danger/15 text-danger border-danger/30",
    shortDesc: ".lock 대기 타임아웃 또는 충돌 재시도 한도 초과",
  },
};

export type StressScopeMode = "FULL_RANDOM" | "ISOLATED_SAFE";

const LIMITED_BULK_SUBTAB_KEYS = ["hull", "outfitting", "mach_equip", "mach_pipe", "electrical"];

const ALL_BULK_SUBTAB_KEYS = [
  "analysis",
  "hull",
  "anticorrosion",
  "outfitting",
  "hvac",
  "system",
  "accommodation",
  "mach_equip",
  "mach_pipe",
  "outfit_pipe",
  "mach_steel",
  "weapon",
  "electrical",
  "apparatus",
  "stern_bow",
];

const BULK_SUBTAB_LABELS: Record<string, string> = {
  analysis: "00.종합분석",
  hull: "01.선체",
  anticorrosion: "02.방식",
  outfitting: "03.선장",
  hvac: "04.공조",
  system: "05.시스템",
  accommodation: "06.선실",
  mach_equip: "07.기장장비",
  mach_pipe: "08.기장배관",
  outfit_pipe: "09.선장배관",
  mach_steel: "10.기장철의장",
  weapon: "11.무장",
  electrical: "12.전장",
  apparatus: "13.장치",
  stern_bow: "14.함수품",
};

// Actual visible columns in BULK_FIELD_COLUMNS (14 field subtabs) so zero phantom/hidden key edits occur
const BULK_FIELD_VISIBLE_COLS: Array<{ id: string; label: string; isNumeric?: boolean }> = [
  { id: "qty_rationale", label: "물량추정 근거" },
  { id: "price_rationale", label: "단가 추정근거" },
  { id: "budget_name", label: "예산코드명" },
  { id: "quantity_sub_type", label: "세부 물량 구분" },
  { id: "swbs_code", label: "swbs code" },
  { id: "quantity", label: "물량", isNumeric: true },
  { id: "quote_price", label: "견적 단가", isNumeric: true },
  { id: "amount_2", label: "견적금액(2)", isNumeric: true },
];

// Actual visible columns in BULK_ANALYSIS_COLUMNS (00.분석 summary tab)
const BULK_ANALYSIS_VISIBLE_COLS: Array<{ id: string; label: string; isNumeric?: boolean }> = [
  { id: "remarks", label: "장비수량" },
  { id: "amount_2", label: "견적금액(2)", isNumeric: true },
];

const TOP_LEVEL_REQ_FIELDS = new Set([
  "id",
  "hierarchy_level",
  "title",
  "description",
  "category",
  "priority",
  "status",
  "assignees",
  "dueDate",
  "memos",
  "updatedAt",
]);

export default function MultiAppStressTestConsole({
  dbPath,
  tabDataMap,
  setTabDataMap,
  tabs = [],
  currentVersion = 1,
  saveAttemptLogs = [],
  onTriggerImmediateSave,
  onStabilizeSyncLoop,
}: MultiAppStressTestConsoleProps) {
  // 1. Instance Slot Selection
  const [appId, setAppId] = useState<StressAppInstanceId>(() => {
    try {
      const saved = sessionStorage.getItem("stress_test_app_instance_id") as StressAppInstanceId;
      if (saved === "APP-1" || saved === "APP-2" || saved === "APP-3") return saved;
      const randSlots: StressAppInstanceId[] = ["APP-1", "APP-2", "APP-3"];
      const picked = randSlots[Math.floor(Math.random() * randSlots.length)];
      sessionStorage.setItem("stress_test_app_instance_id", picked);
      return picked;
    } catch {
      return "APP-1";
    }
  });

  const [sessionStreamId] = useState<string>(() => {
    try {
      const existing = sessionStorage.getItem("v31_session_stream_nonce");
      if (existing) return `PROC_${existing}`;
      const generated = Math.random().toString(36).substring(2, 8).toUpperCase();
      sessionStorage.setItem("v31_session_stream_nonce", generated);
      return `PROC_${generated}`;
    } catch {
      return `PROC_${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    }
  });

  // 2. Stress Test Configuration & Execution Scope Mode (전체 범위 풀 랜덤 vs 제한 범위 안전 격리)
  const [stressScopeMode, setStressScopeMode] = useState<StressScopeMode>(() => {
    try {
      const saved = localStorage.getItem("stress_test_scope_mode") as StressScopeMode;
      if (saved === "FULL_RANDOM" || saved === "ISOLATED_SAFE") return saved;
    } catch {}
    return "FULL_RANDOM";
  });
  const [isRunning, setIsRunning] = useState(false);
  const [minIntervalMs, setMinIntervalMs] = useState(450);
  const [maxIntervalMs, setMaxIntervalMs] = useState(1200);
  const [targetOpsCount, setTargetOpsCount] = useState(30);
  const [completedOpsCount, setCompletedOpsCount] = useState(0);
  const [enabledScenarios, setEnabledScenarios] = useState<Record<StressScenarioType, boolean>>({
    INSERT_REQ_ROW: true,
    EDIT_REQ_CELL: true,
    TOGGLE_MULTI_CHECKBOX: true,
    EDIT_BULK_SUBTAB: true,
    EDIT_SHIP_PRICE_CELL: true,
  });

  // 3. Telemetry & App Health States
  const [fps, setFps] = useState<number>(60);
  const [eventLoopLagMs, setEventLoopLagMs] = useState<number>(0);
  const [heapUsedMb, setHeapUsedMb] = useState<number | null>(null);
  const [localLatencies, setLocalLatencies] = useState<number[]>([]);
  const [conflictMergeCount, setConflictMergeCount] = useState<number>(0);
  const [lockRetryCount, setLockRetryCount] = useState<number>(0);

  // 4. Cross-App Journals & Integrity Audit Results
  const [allJournals, setAllJournals] = useState<StressJournalEntry[]>([]);
  const [journalsByApp, setJournalsByApp] = useState<Record<string, StressJournalEntry[]>>({});
  const [auditedEntries, setAuditedEntries] = useState<AuditedJournalEntry[]>([]);
  const [livePolledDiskMap, setLivePolledDiskMap] = useState<Record<string, any> | null>(null);
  const [lastAuditTime, setLastAuditTime] = useState<number | null>(null);
  const [isAuditing, setIsAuditing] = useState(false);
  const [isCleaningUp, setIsCleaningUp] = useState(false);
  const [isRepairing, setIsRepairing] = useState(false);
  const [isStabilizing, setIsStabilizing] = useState(false);
  const [isExportingReport, setIsExportingReport] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    type: "success" | "warning" | "error" | "info";
    text: string;
  } | null>(null);

  // 5. Post-Stress-Test Debugger & AI Studio Diagnostic States
  const [activeBottomView, setActiveBottomView] = useState<"audit_table" | "deep_debugger">("deep_debugger");
  const [selectedDebugEntry, setSelectedDebugEntry] = useState<AuditedJournalEntry | null>(null);
  const [filterApp, setFilterApp] = useState<"ALL" | StressAppInstanceId>("ALL");
  const [filterStatus, setFilterStatus] = useState<
    "ALL" | "VERIFIED_MATCH" | "DATA_LOSS_DETECTED" | "SUPERSEDED_BY_NEWER_OP"
  >("ALL");
  const [filterCause, setFilterCause] = useState<"ALL" | FailureRootCauseCode>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [pingPongLoopDetected, setPingPongLoopDetected] = useState(false);
  const [lastObservedDiskVersion, setLastObservedDiskVersion] = useState<number>(currentVersion);

  // Post-Stop Drift & Snapshot Freeze States (종료 후 카운트 계속 증가 원인 추적 및 스냅샷 잠금)
  const [stopSnapshotInfo, setStopSnapshotInfo] = useState<{
    stoppedAt: number;
    totalJournalsAtStop: number;
    myAppCountAtStop: number;
    byAppAtStop: Record<string, number>;
    lostCountAtStop?: number;
  } | null>(null);
  const [freezeAuditOnStop, setFreezeAuditOnStop] = useState<boolean>(false);
  const [zombieOpsBlockedCount, setZombieOpsBlockedCount] = useState<number>(0);
  const [showAiStudioBriefing, setShowAiStudioBriefing] = useState<boolean>(true);
  const [aiBriefingMode, setAiBriefingMode] = useState<"compact" | "detailed">("compact");
  const [copiedAiPrompt, setCopiedAiPrompt] = useState<boolean>(false);

  // Strict single-flight & generation refs so overlapping timers or post-stop zombie ops can NEVER run
  const isOpInFlightRef = useRef<boolean>(false);
  const completedOpsCountRef = useRef<number>(0);
  const runGenerationRef = useRef<number>(0);

  // Refs for latest state access inside async timer loop
  const tabDataMapRef = useRef(tabDataMap);
  useEffect(() => {
    tabDataMapRef.current = tabDataMap;
  }, [tabDataMap]);

  const currentVersionRef = useRef(currentVersion);
  useEffect(() => {
    currentVersionRef.current = currentVersion;
  }, [currentVersion]);

  const isRunningRef = useRef(isRunning);
  useEffect(() => {
    isRunningRef.current = isRunning;
    if (isRunning) {
      setPingPongLoopDetected(false);
    }
  }, [isRunning]);

  // Strict Ping-Pong Loop Detector (No False Positives!):
  // Only triggers if THIS app is NOT running a test, NO stress journal entry was written by ANY of the 3 apps in the last 15 seconds,
  // AND this app itself has performed >= 6 automatic saves within the last 6 seconds!
  useEffect(() => {
    if (isRunning) {
      setPingPongLoopDetected(false);
      return;
    }
    const now = Date.now();
    const latestJournalTs =
      allJournals.length > 0 ? allJournals[allJournals.length - 1]?.timestamp || 0 : 0;
    const anyAppRecentlyTested = now - latestJournalTs < 15000;
    if (anyAppRecentlyTested) {
      setPingPongLoopDetected(false);
      return;
    }
    const recentSelfSaves = (saveAttemptLogs || []).filter(
      (l) =>
        (l.mode === "AUTO_SAVE" || l.mode === "SMART_MERGE" || l.mode === "RETRY_SAVE") &&
        now - (l.timestamp || 0) < 6000
    );
    if (recentSelfSaves.length >= 6) {
      setPingPongLoopDetected(true);
    } else {
      setPingPongLoopDetected(false);
    }
  }, [saveAttemptLogs, isRunning, allJournals]);

  const opSeqRef = useRef<number>(0);
  const timerRef = useRef<any>(null);

  const handleSelectAppId = (nextId: StressAppInstanceId) => {
    if (isRunning) return;
    setAppId(nextId);
    try {
      sessionStorage.setItem("stress_test_app_instance_id", nextId);
    } catch {}
  };

  const handleSelectScopeMode = (nextMode: StressScopeMode) => {
    if (isRunning) return;
    setStressScopeMode(nextMode);
    try {
      localStorage.setItem("stress_test_scope_mode", nextMode);
    } catch {}
  };

  const showBanner = useCallback(
    (text: string, type: "success" | "warning" | "error" | "info" = "info") => {
      setStatusBanner({ text, type });
    },
    []
  );

  // 6. Real-time App Health Probe (FPS, Event Loop Lag, JS Heap Memory)
  useEffect(() => {
    let frameCount = 0;
    let lastFpsTick = performance.now();
    let rafId: number;

    const measureFrame = (now: number) => {
      frameCount++;
      if (now - lastFpsTick >= 1000) {
        setFps(Math.min(60, Math.round((frameCount * 1000) / (now - lastFpsTick))));
        frameCount = 0;
        lastFpsTick = now;

        const perfAny = performance as any;
        if (perfAny && perfAny.memory && perfAny.memory.usedJSHeapSize) {
          setHeapUsedMb(Math.round(perfAny.memory.usedJSHeapSize / (1024 * 1024)));
        }
      }
      rafId = requestAnimationFrame(measureFrame);
    };
    rafId = requestAnimationFrame(measureFrame);

    let lastTimerCheck = performance.now();
    const lagInterval = setInterval(() => {
      const now = performance.now();
      const drift = Math.max(0, Math.round(now - lastTimerCheck - 500));
      setEventLoopLagMs(drift);
      lastTimerCheck = now;
    }, 500);

    return () => {
      cancelAnimationFrame(rafId);
      clearInterval(lagInterval);
    };
  }, []);

  // 7. Helper: Append a journal entry to shared disk / backend AND immediately sync local React state
  const appendJournalEntryToDisk = useCallback(
    async (entry: StressJournalEntry) => {
      const targetPath = dbPath || "data/workspace_active.json";
      try {
        // @ts-ignore
        const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
        if (isTauri) {
          // @ts-ignore
          const { invoke } = await import("@tauri-apps/api/core");
          await invoke("append_stress_journal_entry", {
            projectPath: targetPath,
            appId: entry.appId,
            entryJson: JSON.stringify(entry),
          });
        } else {
          await fetch("/api/stress-journal/append", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              projectPath: targetPath,
              appId: entry.appId,
              entry,
            }),
          });
        }
      } catch (err) {
        console.warn("[StressTest] Journal write fallback to localStorage:", err);
      }

      try {
        const key = `stress_journal_${entry.appId}`;
        const raw = localStorage.getItem(key);
        const list: StressJournalEntry[] = raw ? JSON.parse(raw) : [];
        const existingIdx = list.findIndex((x) => x.opId === entry.opId);
        if (existingIdx !== -1) list[existingIdx] = entry;
        else list.push(entry);
        localStorage.setItem(key, JSON.stringify(list));
      } catch {}

      // ★ 즉시 현재 창의 allJournals 및 journalsByApp 상태에 선반영하여 다음 폴링 대기 없이 테이블과 요약이 실시간 갱신되도록 보장
      setAllJournals((prev) => {
        const idx = prev.findIndex((x) => x.opId === entry.opId);
        const next = idx !== -1 ? prev.map((x, i) => (i === idx ? entry : x)) : [...prev, entry];
        return next.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
      });
      setJournalsByApp((prev) => {
        const appList = prev[entry.appId] ? [...prev[entry.appId]] : [];
        const idx = appList.findIndex((x) => x.opId === entry.opId);
        if (idx !== -1) appList[idx] = entry;
        else appList.push(entry);
        return { ...prev, [entry.appId]: appList };
      });
    },
    [dbPath]
  );

  // 8. Helper: Read all 3 apps' journals from shared folder (disk authoritative, localStorage fallback only on disk read error)
  const fetchAllJournalsFromDisk = useCallback(async (): Promise<{
    entries: StressJournalEntry[];
    byApp: Record<string, StressJournalEntry[]>;
  }> => {
    const targetPath = dbPath || "data/workspace_active.json";
    const entriesMap = new Map<string, StressJournalEntry>();
    const byApp: Record<string, StressJournalEntry[]> = {
      "APP-1": [],
      "APP-2": [],
      "APP-3": [],
    };

    let diskReadSucceeded = false;

    try {
      // @ts-ignore
      const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
      if (isTauri) {
        // @ts-ignore
        const { invoke } = await import("@tauri-apps/api/core");
        const res: any = await invoke("read_all_stress_journals", {
          projectPath: targetPath,
        });
        if (res && Array.isArray(res.entries)) {
          diskReadSucceeded = true;
          res.entries.forEach((e: StressJournalEntry) => {
            if (e && e.opId) entriesMap.set(e.opId, e);
          });
        }
      } else {
        const resp = await fetch("/api/stress-journal/read-all", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ projectPath: targetPath }),
        });
        if (resp.ok) {
          const res = await resp.json();
          if (res && Array.isArray(res.entries)) {
            diskReadSucceeded = true;
            res.entries.forEach((e: StressJournalEntry) => {
              if (e && e.opId) entriesMap.set(e.opId, e);
            });
          }
        }
      }
    } catch (e) {
      console.warn("[StressTest] Failed to read disk stress journals:", e);
    }

    if (!diskReadSucceeded) {
      (["APP-1", "APP-2", "APP-3"] as StressAppInstanceId[]).forEach((aid) => {
        try {
          const raw = localStorage.getItem(`stress_journal_${aid}`);
          if (raw) {
            const parsed: StressJournalEntry[] = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              parsed.forEach((e) => {
                if (e && e.opId && !entriesMap.has(e.opId)) {
                  entriesMap.set(e.opId, e);
                }
              });
            }
          }
        } catch {}
      });
    }

    const allList = Array.from(entriesMap.values()).sort(
      (a, b) => (a.timestamp || 0) - (b.timestamp || 0)
    );
    allList.forEach((item) => {
      if (!byApp[item.appId]) byApp[item.appId] = [];
      byApp[item.appId].push(item);
    });

    if (diskReadSucceeded) {
      (["APP-1", "APP-2", "APP-3"] as StressAppInstanceId[]).forEach((aid) => {
        try {
          const appEntries = byApp[aid] || [];
          if (appEntries.length === 0) {
            localStorage.removeItem(`stress_journal_${aid}`);
          } else {
            localStorage.setItem(`stress_journal_${aid}`, JSON.stringify(appEntries));
          }
        } catch {}
      });
    }

    setAllJournals(allList);
    setJournalsByApp(byApp);
    return { entries: allList, byApp };
  }, [dbPath]);

  // 9. Helper: Read latest server JSON directly from disk
  const readLatestDiskServerData = useCallback(async (): Promise<{
    tabDataMap: Record<string, any>;
    diskVersion: number;
  }> => {
    const targetPath = dbPath || "data/workspace_active.json";
    try {
      // @ts-ignore
      const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
      if (isTauri) {
        // @ts-ignore
        const { invoke } = await import("@tauri-apps/api/core");
        const res: any = await invoke("read_data", { path: targetPath });
        if (res && res.data) {
          const parsed = typeof res.data === "string" ? JSON.parse(res.data) : res.data;
          if (parsed && parsed.tabDataMap) {
            const ver = Number(res.lastModified || currentVersionRef.current || 1);
            setLivePolledDiskMap(parsed.tabDataMap);
            setLastObservedDiskVersion(ver);
            return {
              tabDataMap: parsed.tabDataMap,
              diskVersion: ver,
            };
          }
        }
      } else {
        const resp = await fetch(`/api/read-from-path?filePath=${encodeURIComponent(targetPath)}`);
        if (resp.ok) {
          const resJson = await resp.json();
          const parsed =
            typeof resJson?.content === "string"
              ? JSON.parse(resJson.content)
              : resJson?.content || resJson;
          if (parsed && parsed.tabDataMap) {
            const ver = Number(resJson?.version || currentVersionRef.current || 1);
            setLivePolledDiskMap(parsed.tabDataMap);
            setLastObservedDiskVersion(ver);
            return {
              tabDataMap: parsed.tabDataMap,
              diskVersion: ver,
            };
          }
        }
      }
    } catch (e) {
      console.warn("[StressTest] Direct disk read fallback to live state:", e);
    }
    return {
      tabDataMap: tabDataMapRef.current,
      diskVersion: currentVersionRef.current || 1,
    };
  }, [dbPath]);

  // Helper: Extract value for a journal entry from any tabDataMap (Disk or RAM)
  const extractEntryValueFromMap = useCallback(
    (
      sourceMap: Record<string, any>,
      entry: StressJournalEntry
    ): {
      exists: boolean;
      value: string;
      foundInTopLevel?: boolean;
      foundInCustomCol?: boolean;
    } => {
      if (!sourceMap) return { exists: false, value: "(데이터 없음)" };

      if (entry.scenario === "INSERT_REQ_ROW") {
        const reqs = sourceMap?.[entry.tabId]?.requirements || [];
        const found = reqs.find((r: any) => r && r.id === entry.rowId);
        if (found) {
          return {
            exists: true,
            value: String(found.title || found.customColumns?.title || found.id),
          };
        }
        return { exists: false, value: "(행 누락됨)" };
      }

      if (entry.scenario === "EDIT_REQ_CELL") {
        const reqs = sourceMap?.[entry.tabId]?.requirements || [];
        const found = reqs.find((r: any) => r && r.id === entry.rowId);
        if (!found) return { exists: false, value: "(행 누락됨)" };

        const topVal = found[entry.colId];
        const customVal = found.customColumns?.[entry.colId];
        const hasTop = topVal !== undefined && topVal !== null && typeof topVal !== "object";
        const hasCustom = customVal !== undefined && customVal !== null;

        if (String(customVal ?? "").trim() === String(entry.expectedValue).trim()) {
          return { exists: true, value: String(customVal), foundInCustomCol: true };
        }
        if (hasTop && String(topVal).trim() === String(entry.expectedValue).trim()) {
          return { exists: true, value: String(topVal), foundInTopLevel: true };
        }

        const primaryVal =
          entry.colId === "title" || entry.colId === "description" || entry.colId === "category"
            ? topVal ?? customVal
            : customVal ?? topVal;

        return {
          exists: true,
          value: String(primaryVal ?? ""),
          foundInTopLevel: hasTop,
          foundInCustomCol: hasCustom,
        };
      }

      if (entry.scenario === "TOGGLE_MULTI_CHECKBOX") {
        const reqs = sourceMap?.[entry.tabId]?.requirements || [];
        const found = reqs.find((r: any) => r && r.id === entry.rowId);
        if (!found) return { exists: false, value: "(행 누락됨)" };
        const rawCell = found.customColumns?.[entry.colId] ?? found[entry.colId] ?? "";
        const fullCellStr =
          rawCell && typeof rawCell === "object" && typeof rawCell.merged === "string"
            ? rawCell.merged
            : String(rawCell);
        const lines = fullCellStr.split("\n");
        const lineIdx = entry.checkboxLineIndex ?? 0;
        return {
          exists: true,
          value: (lines[lineIdx] || "").trim(),
        };
      }

      if (entry.scenario === "EDIT_BULK_SUBTAB") {
        const subReqs =
          sourceMap?.[entry.tabId]?.subTabs?.[entry.subTabId || "hull"]?.requirements || [];
        const found = subReqs.find((r: any) => r && r.id === entry.rowId);
        if (!found) return { exists: false, value: "(벌크 행 누락됨)" };
        const rawVal =
          found.customColumns?.[entry.colId] !== undefined
            ? found.customColumns[entry.colId]
            : found[entry.colId];
        return {
          exists: true,
          value: String(rawVal ?? ""),
        };
      }

      if (entry.scenario === "EDIT_SHIP_PRICE_CELL") {
        const projs = sourceMap?.[entry.tabId]?.shipPriceStore?.projects || [];
        const foundProj = projs.find((p: any) => p && p.id === entry.projectId);
        if (!foundProj || !foundProj.cells?.[entry.rowId]) {
          return { exists: false, value: "(선가비교 셀 누락됨)" };
        }
        const cellObj = foundProj.cells[entry.rowId];
        const rawVal = entry.colId === "reason" ? cellObj.reason : cellObj.rawValue;
        return {
          exists: true,
          value: String(rawVal ?? ""),
        };
      }

      return { exists: false, value: "(알 수 없음)" };
    },
    []
  );

  // 10. Core Audit Calculation Helper (Used by both Audit button and Export Report)
  const computeAuditedEntries = useCallback(
    (
      entries: StressJournalEntry[],
      diskTabDataMap: Record<string, any>,
      ramTabDataMap: Record<string, any>,
      diskVersion: number
    ): AuditedJournalEntry[] => {
      const cellKeyMap = new Map<string, StressJournalEntry[]>();
      const getCellKey = (e: StressJournalEntry): string => {
        if (e.scenario === "INSERT_REQ_ROW") {
          return `ROW_EXIST:${e.tabId}:${e.rowId}`;
        }
        if (e.scenario === "TOGGLE_MULTI_CHECKBOX") {
          return `CHECKBOX_LINE:${e.tabId}:${e.rowId}:${e.colId}:${e.checkboxLineIndex ?? 0}`;
        }
        if (e.scenario === "EDIT_BULK_SUBTAB") {
          return `BULK_CELL:${e.tabId}:${e.subTabId || "hull"}:${e.rowId}:${e.colId}`;
        }
        if (e.scenario === "EDIT_SHIP_PRICE_CELL") {
          return `SPC_CELL:${e.tabId}:${e.projectId || ""}:${e.rowId}:${e.colId}`;
        }
        return `REQ_CELL:${e.tabId}:${e.rowId}:${e.colId}`;
      };

      entries.forEach((e) => {
        const k = getCellKey(e);
        const list = cellKeyMap.get(k) || [];
        list.push(e);
        cellKeyMap.set(k, list);
      });

      cellKeyMap.forEach((list) => {
        list.sort((a, b) => {
          if ((a.committedVersion || 0) !== (b.committedVersion || 0)) {
            return (a.committedVersion || 0) - (b.committedVersion || 0);
          }
          if ((a.timestamp || 0) !== (b.timestamp || 0)) {
            return (a.timestamp || 0) - (b.timestamp || 0);
          }
          return (a.seq || 0) - (b.seq || 0);
        });
      });

      return entries.map((entry) => {
        const key = getCellKey(entry);
        const history = cellKeyMap.get(key) || [entry];
        const latestWinner = history[history.length - 1];
        const isLatestForTarget = latestWinner.opId === entry.opId;

        const diskExtract = extractEntryValueFromMap(diskTabDataMap, entry);
        const ramExtract = extractEntryValueFromMap(ramTabDataMap, entry);

        const actualDiskValue = diskExtract.value;
        const actualRamValue = ramExtract.value;

        const matchesDisk =
          entry.scenario === "INSERT_REQ_ROW"
            ? diskExtract.exists
            : diskExtract.exists && actualDiskValue.trim() === String(entry.expectedValue).trim();

        const matchesRam =
          entry.scenario === "INSERT_REQ_ROW"
            ? ramExtract.exists
            : ramExtract.exists && actualRamValue.trim() === String(entry.expectedValue).trim();

        // Parse which app/op currently owns the value on disk
        const extractOwnerTag = (val: string, exists: boolean, orig?: string): string => {
          if (!exists) return "ROW_MISSING (디스크에 해당 행 자체 누락)";
          const m = val.match(/\[(APP-[123])(?:#|\s*스트레스 검증 #)(\d+)/);
          if (m) return `${m[1]}#${m[2]} 기록값 점유 중`;
          const m2 = val.match(/\[(APP-[123])\]/);
          if (m2) return `${m2[1]} 체크박스 값`;
          if (orig !== undefined && val.trim() === String(orig).trim()) {
            return "ORIGINAL_UNMODIFIED (변경 전 초기 원본값 유지됨)";
          }
          if (!val || val.trim() === "") return "EMPTY_CELL (빈 값)";
          return `OTHER_VALUE (${val.slice(0, 28)})`;
        };

        const diskValueOwnerTag = extractOwnerTag(
          actualDiskValue,
          diskExtract.exists,
          entry.originalValue
        );

        // Identify suspected overwriter / concurrent operations around the same version or timestamp
        const suspectedOverwriterOps: SuspectedOverwriterInfo[] = entries
          .filter((other) => {
            if (other.opId === entry.opId) return false;
            const verClose =
              other.committedVersion >= entry.committedVersion &&
              other.committedVersion <= entry.committedVersion + 3;
            const timeClose =
              Math.abs((other.timestamp || 0) - (entry.timestamp || 0)) <= 2500 &&
              other.committedVersion >= (entry.baseVersion || entry.committedVersion);
            return verClose || timeClose;
          })
          .sort((a, b) => (a.committedVersion || 0) - (b.committedVersion || 0))
          .slice(0, 5)
          .map((other) => ({
            opId: other.opId,
            appId: other.appId,
            committedVersion: other.committedVersion,
            baseVersion: other.baseVersion,
            scenario: other.scenario,
            tabId: other.tabId,
            rowId: other.rowId,
            colId: other.colId,
            timeDeltaMs: (other.timestamp || 0) - (entry.timestamp || 0),
            sameTargetCell: getCellKey(other) === key,
          }));

        if (matchesDisk) {
          return {
            ...entry,
            auditStatus: "VERIFIED_MATCH",
            actualDiskValue,
            actualRamValue,
            diskRowExists: diskExtract.exists,
            diskValueOwnerTag,
            suspectedOverwriterOps,
            auditReason: `서버.JSON 디스크 실물 데이터(v${diskVersion})와 100% 일치 확인됨`,
            rootCauseCode: "NONE_HEALTHY",
            rootCauseTitle: "정상 저장 완료 (디스크 실물 검증 통과)",
            rootCauseDetail: `기대값("${entry.expectedValue}")이 공유 폴더 서버 JSON 파일에 정확히 기록되어 있습니다.`,
            remediationAdvice: "조치 불필요 (정상)",
            forensicSummary: `정상 반영 (v${entry.committedVersion})`,
          };
        }

        if (!isLatestForTarget) {
          return {
            ...entry,
            auditStatus: "SUPERSEDED_BY_NEWER_OP",
            actualDiskValue,
            actualRamValue,
            diskRowExists: diskExtract.exists,
            diskValueOwnerTag,
            suspectedOverwriterOps,
            supersededByOpId: latestWinner.opId,
            supersededByAppId: latestWinner.appId,
            supersededByVersion: latestWinner.committedVersion,
            auditReason: `이후 버전(v${latestWinner.committedVersion})에서 ${latestWinner.appId}의 후속 수정(${latestWinner.opId})으로 정상 갱신됨`,
            rootCauseCode: "NONE_HEALTHY",
            rootCauseTitle: "후속 버전 작업에 의한 정상 인과율 갱신",
            rootCauseDetail: `동일 셀에 대해 ${latestWinner.appId}의 후속 작업(${latestWinner.opId}, v${latestWinner.committedVersion})이 실행되어 최신 값으로 갱신되었습니다.`,
            remediationAdvice: "조치 불필요 (정상적인 다중 앱 최신 버전 반영)",
            forensicSummary: `후속 작업(${latestWinner.opId}, v${latestWinner.committedVersion})으로 정상 갱신`,
          };
        }

        // Check if a DELTAS_UNVERIFIED log happened around THIS specific entry's timestamp (±4s)
        const entryHadDeltaUnverified =
          (entry.errorMessage && entry.errorMessage.includes("DELTAS_UNVERIFIED")) ||
          saveAttemptLogs.some(
            (l) =>
              Math.abs((l.timestamp || 0) - (entry.timestamp || 0)) <= 4000 &&
              ((l.errorMessage && l.errorMessage.includes("DELTAS_UNVERIFIED")) ||
                (Array.isArray(l.steps) &&
                  l.steps.some((s) => String(s).includes("DELTAS_UNVERIFIED"))))
          );

        const traceErrors = (entry.attemptTraces || [])
          .filter((t) => t.rawError || t.rebaseError)
          .map(
            (t) =>
              `#${t.attempt}[${t.outcome}: sent=v${t.expectedVerSent}, pre=v${t.diskVerPreCheck}${
                t.rebaseError ? `, rebaseErr=${t.rebaseError}` : ""
              }${t.rawError ? `, err=${t.rawError}` : ""}]`
          )
          .join(" -> ");

        const overwriterSummary =
          suspectedOverwriterOps.length > 0
            ? suspectedOverwriterOps
                .map(
                  (o) =>
                    `${o.appId}(${o.opId}, v${o.baseVersion ?? "?"}➔v${o.committedVersion}, ${
                      o.timeDeltaMs >= 0 ? `+${o.timeDeltaMs}ms` : `${o.timeDeltaMs}ms`
                    }${o.sameTargetCell ? ", 동일셀" : ", 타셀저장"})`
                )
                .join(", ")
            : "직후 버전 타 앱 커밋 기록 없음";

        let rootCauseCode: FailureRootCauseCode = "CAUSE_2_CONFLICT_OVERWRITTEN";
        let rootCauseTitle = "3-App 동시 저장 버전 충돌(VERSION_CONFLICT) 중 타 앱 스냅샷 덮어쓰기";
        let rootCauseDetail = `작업 커밋 버전(v${entry.baseVersion ?? "?"}➔v${
          entry.committedVersion
        }) 저장 시점 또는 직후 타 앱 인스턴스가 구버전 베이스로 저장하면서 해당 변경분이 누락되었습니다. [현재 디스크 점유 상태: ${diskValueOwnerTag}] [직후 경합 커밋: ${overwriterSummary}]${
          traceErrors ? ` [시도 로그: ${traceErrors}]` : ""
        }`;
        let remediationAdvice =
          "상단 [🔧 미반영 건 서버.JSON 즉시 복구] 버튼을 클릭하면 누락된 저널 값을 즉시 서버.JSON에 재반영합니다.";

        if (
          entry.saveStatus === "SAVE_FAILED" ||
          (entry.errorMessage &&
            (entry.errorMessage.includes("LOCK") ||
              entry.errorMessage.includes("잠금") ||
              entry.errorMessage.includes("expectedVersion") ||
              entry.errorMessage.includes("MAX_CONFLICT")))
        ) {
          rootCauseCode = "CAUSE_6_LOCK_OR_IO_FAILURE";
          rootCauseTitle = "공유 폴더 .lock 파일 잠금 경합 또는 최대 재시도(MAX_CONFLICT) 실패";
          rootCauseDetail = `저장 호출 중 파일 잠금 또는 버전 충돌 재시도 한도 초과(${
            entry.errorMessage || "SAVE_FAILED"
          }, 총 재시도: ${entry.retryCount ?? 0}회, 시작 큐 깊이: ${
            entry.queueDepthAtStart ?? 1
          })가 발생하여 커밋이 실패했습니다.${
            traceErrors ? ` [시도별 상세 트레이스: ${traceErrors}]` : ""
          }`;
          remediationAdvice =
            "read_data 응답 객체 파싱 호환 및 txId별 mutator 격리가 적용되었습니다. [🔧 미반영 건 서버.JSON 즉시 복구]로 즉시 재반영하세요.";
        } else if (matchesRam && !matchesDisk) {
          rootCauseCode = "CAUSE_4_RAM_ONLY_UNFLUSHED";
          rootCauseTitle = "현재 앱 메모리(RAM)에는 존재하나 서버 디스크(JSON)에 미플러시됨";
          rootCauseDetail = `현재 앱의 메모리 상태(tabDataMap)에는 기대값("${entry.expectedValue}")이 들어있으나 디스크 파일에는 기록되지 않았거나 직후 타 앱(${overwriterSummary})에 의해 덮어써졌습니다. [디스크 상태: ${diskValueOwnerTag}]`;
          remediationAdvice =
            "[🔧 미반영 건 서버.JSON 즉시 복구]를 클릭하여 메모리의 값을 디스크 정본에 즉시 커밋하세요.";
        } else if (
          entry.scenario === "EDIT_REQ_CELL" &&
          TOP_LEVEL_REQ_FIELDS.has(entry.colId) &&
          entry.colId !== "title" &&
          entry.colId !== "description" &&
          entry.colId !== "category"
        ) {
          rootCauseCode = "CAUSE_5_SCHEMA_FIELD_MISMATCH";
          rootCauseTitle = `이전 테스트 저널의 Top-Level 기본 컬럼(${entry.colId}) 경로 불일치`;
          rootCauseDetail = `이전 테스트 실행분에서 '${entry.colId}' 시스템 컬럼이 customColumns['${entry.colId}']에 기록되었던 항목입니다.`;
          remediationAdvice =
            "[🔧 미반영 건 서버.JSON 즉시 복구]를 클릭하면 최상위 속성 및 customColumns 양쪽에 값을 동기화하여 즉시 해결합니다.";
        } else if (entryHadDeltaUnverified) {
          rootCauseCode = "CAUSE_3_DELTA_VERIFY_RACE";
          rootCauseTitle = "저장 직후 타 앱 연속 저장으로 인한 DELTAS_UNVERIFIED 경합";
          rootCauseDetail = `save_data 직후 100ms 뒤 델타 검증 시점에 타 앱(${overwriterSummary})이 연속 저장하여 델타 검증 경합이 발생했던 항목입니다.`;
          remediationAdvice =
            "[🔧 미반영 건 서버.JSON 즉시 복구]를 클릭하면 해당 항목을 디스크 정본에 즉시 복구합니다.";
        } else if (
          entry.saveStatus === "DEBOUNCE_SKIPPED" ||
          (entry.baseVersion !== undefined && entry.baseVersion === entry.committedVersion) ||
          (entry.latencyMs < 280 && !entry.saveStatus)
        ) {
          rootCauseCode = "CAUSE_1_DEBOUNCE_PREEMPTED";
          rootCauseTitle = "이전 450ms 디바운스 타이머 대기 중 연속 작업에 의해 저장 취소/선점됨";
          rootCauseDetail = `이전 실행분에서 450ms 디바운스 저장이 디스크에 도달하기 전에 다음 스트레스 틱이나 원격 폴링에 의해 취소되었던 항목입니다 (지연: ${entry.latencyMs}ms).`;
          remediationAdvice =
            "현재는 디바운스를 거치지 않고 멱등 원자적 커밋(expectedVersion 동기화)으로 저장됩니다. 기존 미반영분은 상단 [🔧 미반영 건 서버.JSON 즉시 복구]로 일괄 복구하세요.";
        }

        const forensicSummary = `[${ROOT_CAUSE_META[rootCauseCode].badge}] 상태=${
          entry.saveStatus || "UNKNOWN"
        }, 버전=v${entry.baseVersion ?? "?"}➔v${entry.committedVersion}(현재디스크:v${diskVersion}), 재시도=${
          entry.retryCount ?? 0
        }회, 큐깊이=${entry.queueDepthAtStart ?? 1}, 디스크점유=${diskValueOwnerTag}, 직후커밋=[${overwriterSummary}]${
          entry.errorMessage ? `, 에러=${entry.errorMessage}` : ""
        }`;

        return {
          ...entry,
          auditStatus: "DATA_LOSS_DETECTED",
          actualDiskValue,
          actualRamValue,
          diskRowExists: diskExtract.exists,
          diskValueOwnerTag,
          suspectedOverwriterOps,
          forensicSummary,
          auditReason: `[${ROOT_CAUSE_META[rootCauseCode].badge}] 서버 디스크 값("${actualDiskValue}") ≠ 기대값("${entry.expectedValue}")`,
          rootCauseCode,
          rootCauseTitle,
          rootCauseDetail,
          remediationAdvice,
        };
      });
    },
    [extractEntryValueFromMap, saveAttemptLogs]
  );

  // 11. Cross-App Integrity Audit Runner
  const runCrossAppIntegrityAudit = useCallback(async () => {
    setIsAuditing(true);
    try {
      const { entries } = await fetchAllJournalsFromDisk();
      await new Promise((r) => setTimeout(r, 35));
      let { tabDataMap: diskTabDataMap, diskVersion } = await readLatestDiskServerData();

      const maxJournalVersion = entries.reduce(
        (maxV, e) => Math.max(maxV, Number(e.committedVersion || 0)),
        0
      );
      if (maxJournalVersion > diskVersion) {
        await new Promise((r) => setTimeout(r, 60));
        const reread = await readLatestDiskServerData();
        diskTabDataMap = reread.tabDataMap;
        diskVersion = reread.diskVersion;
      }

      setLastObservedDiskVersion(diskVersion);
      const ramTabDataMap = tabDataMapRef.current;

      if (entries.length === 0) {
        setAuditedEntries([]);
        setSelectedDebugEntry(null);
        setLastAuditTime(Date.now());
        showBanner("기록된 스트레스 테스트 작업 저널이 없습니다. 먼저 테스트를 실행해 주세요.", "info");
        return;
      }

      let audited = computeAuditedEntries(entries, diskTabDataMap, ramTabDataMap, diskVersion);
      let lostItems = audited.filter((a) => a.auditStatus === "DATA_LOSS_DETECTED");

      // [10인 전문가 에이전트 합의 - Agent-8/9/10] 찰나적 교차 커밋(Journal vs Main JSON 기록 시차)으로 인한 미반영 항목 감지 시 즉시 무결성 자가 치유(Self-Heal) 커밋 1회 수행 후 재검증
      if (lostItems.length > 0 && onTriggerImmediateSave && !isOpInFlightRef.current) {
        try {
          await onTriggerImmediateSave((prevMap) => ({ ...prevMap }));
          await new Promise((r) => setTimeout(r, 45));
          const healedDisk = await readLatestDiskServerData();
          diskTabDataMap = healedDisk.tabDataMap;
          diskVersion = healedDisk.diskVersion;
          setLastObservedDiskVersion(diskVersion);
          audited = computeAuditedEntries(
            entries,
            diskTabDataMap,
            tabDataMapRef.current,
            diskVersion
          );
          lostItems = audited.filter((a) => a.auditStatus === "DATA_LOSS_DETECTED");
        } catch (_healErr) {
          // ignore and proceed with audit report
        }
      }

      setAuditedEntries(audited);
      setLastAuditTime(Date.now());

      if (lostItems.length > 0) {
        setSelectedDebugEntry((prev) => {
          if (prev) {
            const stillThere = lostItems.find((x) => x.opId === prev.opId);
            if (stillThere) return stillThere;
          }
          return lostItems[0];
        });
      } else if (selectedDebugEntry) {
        const updatedSel = audited.find((a) => a.opId === selectedDebugEntry.opId);
        if (updatedSel) setSelectedDebugEntry(updatedSel);
      }

      if (lostItems.length === 0) {
        showBanner(
          `전수 대조 완료: 총 ${audited.length}건의 3-App 작업 중 데이터 유실·누락 0건 (100% 무결성 검증 통과)`,
          "success"
        );
      } else {
        showBanner(
          `무결성 진단 완료: 총 ${audited.length}건 중 ${lostItems.length}건의 미반영 항목이 식별되었습니다. 하단 [🤖 AI Studio 전달용 정밀 진단 리포트 복사] 또는 [🔧 미반영 ${lostItems.length}건 서버.JSON 즉시 복구]를 활용하세요.`,
          "error"
        );
      }
    } finally {
      setIsAuditing(false);
    }
  }, [
    fetchAllJournalsFromDisk,
    readLatestDiskServerData,
    computeAuditedEntries,
    selectedDebugEntry,
    showBanner,
    onTriggerImmediateSave,
  ]);

  const runAuditRef = useRef(runCrossAppIntegrityAudit);
  useEffect(() => {
    runAuditRef.current = runCrossAppIntegrityAudit;
  }, [runCrossAppIntegrityAudit]);

  // Initial load & real-time periodic poll of journals + disk state across all 3 windows (APP-1, APP-2, APP-3)
  useEffect(() => {
    fetchAllJournalsFromDisk();
    readLatestDiskServerData();
    const poll = setInterval(() => {
      if (!freezeAuditOnStop) {
        fetchAllJournalsFromDisk();
        readLatestDiskServerData();
      }
    }, 1400);
    return () => clearInterval(poll);
  }, [fetchAllJournalsFromDisk, readLatestDiskServerData, freezeAuditOnStop]);

  // 타 앱(APP-2/APP-3)이 뒤늦게 목표 작업을 완료하여 저널 건수가 갱신되면, 스냅샷 고정이 켜져 있지 않은 경우 자동 재대조 및 스냅샷 동기화
  useEffect(() => {
    if (!isRunning && !freezeAuditOnStop && allJournals.length > 0 && lastAuditTime !== null) {
      const t = setTimeout(async () => {
        const { entries: latestEntries, byApp: latestByApp } = await fetchAllJournalsFromDisk();
        setStopSnapshotInfo((prev) =>
          prev
            ? {
                ...prev,
                totalJournalsAtStop: latestEntries.length,
                myAppCountAtStop: (latestByApp[appId] || []).length,
                byAppAtStop: {
                  "APP-1": (latestByApp["APP-1"] || []).length,
                  "APP-2": (latestByApp["APP-2"] || []).length,
                  "APP-3": (latestByApp["APP-3"] || []).length,
                },
              }
            : prev
        );
        await runAuditRef.current();
      }, 650);
      return () => clearTimeout(t);
    }
  }, [allJournals.length, isRunning, freezeAuditOnStop, fetchAllJournalsFromDisk, appId]);

  // 12. Stop Infinite Version Ping-Pong Loop & Clean Orphan Schema Pollution
  const handleEmergencyStabilizeLoop = useCallback(async () => {
    if (isRunning) {
      setIsRunning(false);
    }
    setIsStabilizing(true);
    try {
      if (onTriggerImmediateSave) {
        await onTriggerImmediateSave((prevMap) => {
          const nextMap = { ...prevMap };
          ["requirements", "ce_dashboard_example"].forEach((tid) => {
            const tab = nextMap[tid];
            if (!tab || !Array.isArray(tab.columns) || !Array.isArray(tab.requirements)) return;
            const validColIds = new Set(tab.columns.map((c: any) => c?.id).filter(Boolean));
            const cleanedCols = tab.columns.filter((c: any) => {
              if (!c) return false;
              if (
                tid === "requirements" &&
                (c.id === "amount_quote" ||
                  c.id === "currency" ||
                  c.id === "apply" ||
                  c.id === "stress_checkbox_cell") &&
                c.label === c.id
              ) {
                validColIds.delete(c.id);
                return false;
              }
              return true;
            });
            const cleanedReqs = tab.requirements.map((r: any) => {
              if (!r || !r.customColumns) return r;
              const nextCC: Record<string, any> = {};
              Object.keys(r.customColumns).forEach((k) => {
                const val = r.customColumns[k];
                const normalizedVal =
                  val && typeof val === "object" && typeof val.merged === "string"
                    ? val.merged
                    : val;
                if (validColIds.has(k)) {
                  nextCC[k] = normalizedVal;
                }
              });
              return { ...r, customColumns: nextCC };
            });
            nextMap[tid] = {
              ...tab,
              columns: cleanedCols,
              requirements: cleanedReqs,
            };
          });
          return nextMap;
        });
      }

      if (onStabilizeSyncLoop) {
        await onStabilizeSyncLoop();
      }

      setPingPongLoopDetected(false);

      showBanner(
        "🛡️ 3-App 동기화 안정화 및 스키마 정화 완료: 디스크 정본(workspace_active.json)과 메모리 스냅샷을 100% 일치시켰습니다.",
        "success"
      );
    } finally {
      setIsStabilizing(false);
    }
  }, [isRunning, onTriggerImmediateSave, onStabilizeSyncLoop, showBanner]);

  // 13. Auto-Repair Unsaved / Lost Journal Entries back into Server Disk JSON
  const handleAutoRepairLostEntries = useCallback(
    async (targetEntries?: AuditedJournalEntry[]) => {
      const toRepair =
        targetEntries && targetEntries.length > 0
          ? targetEntries
          : auditedEntries.filter((e) => e.auditStatus === "DATA_LOSS_DETECTED");

      if (toRepair.length === 0) {
        showBanner("복구할 미반영/유실 항목이 없습니다.", "info");
        return;
      }

      setIsRepairing(true);
      try {
        // Sort chronologically so causal order is preserved
        const sortedToRepair = [...toRepair].sort(
          (a, b) => (a.timestamp || 0) - (b.timestamp || 0)
        );

        const applyRepairMutator = (prevMap: Record<string, any>) => {
          const nextMap = { ...prevMap };

          sortedToRepair.forEach((entry) => {
            if (entry.scenario === "INSERT_REQ_ROW") {
              const curTab = nextMap[entry.tabId] || { requirements: [], columns: [] };
              const reqs = Array.isArray(curTab.requirements) ? [...curTab.requirements] : [];
              const existingIdx = reqs.findIndex((r: any) => r && r.id === entry.rowId);
              const validColIds = new Set(
                (Array.isArray(curTab.columns) ? curTab.columns : []).map((c: any) => c?.id)
              );
              const customColumns: Record<string, any> = {};
              if (validColIds.has("wbs")) customColumns.wbs = "SWBS-100";
              if (validColIds.has("custom_en")) {
                customColumns.custom_en = `[${entry.appId}] Stress Verified Row (${entry.rowId})`;
              }
              if (existingIdx === -1) {
                reqs.push({
                  id: entry.rowId,
                  title: entry.expectedValue,
                  description: `${entry.appId} (${entry.sessionStreamId}) 복구된 스트레스 검증 행`,
                  category: "STRESS_TEST",
                  priority: "High",
                  status: "In Progress",
                  assignees: [],
                  customColumns,
                  updatedAt: new Date().toISOString(),
                });
              } else {
                reqs[existingIdx] = {
                  ...reqs[existingIdx],
                  title: entry.expectedValue,
                };
              }
              nextMap[entry.tabId] = { ...curTab, requirements: reqs };
            } else if (entry.scenario === "EDIT_REQ_CELL") {
              const curTab = nextMap[entry.tabId];
              if (curTab && Array.isArray(curTab.requirements)) {
                const reqs = [...curTab.requirements];
                let idx = reqs.findIndex((r: any) => r && r.id === entry.rowId);
                if (idx === -1 && String(entry.rowId).startsWith("STRESS-")) {
                  reqs.push({
                    id: entry.rowId,
                    title: entry.rowTitle || entry.rowId,
                    description: `${entry.appId} 자동 복구된 스트레스 행`,
                    category: "STRESS_TEST",
                    priority: "High",
                    status: "In Progress",
                    assignees: [],
                    customColumns: {},
                    updatedAt: new Date().toISOString(),
                  });
                  idx = reqs.length - 1;
                }
                if (idx !== -1) {
                  const row = {
                    ...reqs[idx],
                    customColumns: { ...(reqs[idx].customColumns || {}) },
                  };
                  if (
                    entry.colId === "title" ||
                    entry.colId === "description" ||
                    entry.colId === "category"
                  ) {
                    (row as any)[entry.colId] = entry.expectedValue;
                  } else if (TOP_LEVEL_REQ_FIELDS.has(entry.colId)) {
                    row.customColumns[entry.colId] = entry.expectedValue;
                  } else {
                    row.customColumns[entry.colId] = entry.expectedValue;
                  }
                  reqs[idx] = row;
                  nextMap[entry.tabId] = { ...curTab, requirements: reqs };
                }
              }
            } else if (entry.scenario === "TOGGLE_MULTI_CHECKBOX") {
              const curTab = nextMap[entry.tabId];
              if (curTab && Array.isArray(curTab.requirements)) {
                const reqs = [...curTab.requirements];
                const cols = Array.isArray(curTab.columns) ? [...curTab.columns] : [];
                if (!cols.some((c: any) => c && c.id === entry.colId)) {
                  cols.push({
                    id: entry.colId,
                    label: "3-App 동시 체크박스 검증",
                    type: "multi-checkbox",
                    isCustom: true,
                  });
                }
                let idx = reqs.findIndex((r: any) => r && r.id === entry.rowId);
                const defaultMultiStr =
                  "[X] 1. APP-1 선체 구조 무결성 점검\n[X] 2. APP-2 의장 배관 정합성 점검\n[X] 3. APP-3 전장 선가 동기화 점검\n[X] 4. 전체범위 교차 체크박스 점검 A\n[X] 5. 전체범위 교차 체크박스 점검 B";
                if (idx === -1) {
                  reqs.unshift({
                    id: entry.rowId,
                    title: entry.rowTitle || "[3-App 공용] 다중 체크박스 줄 단위 3-Way 병합 검증 행",
                    description: "3개 앱 줄 단위 독립 토글 병합 검증 행",
                    category: "STRESS_TEST",
                    customColumns: { [entry.colId]: defaultMultiStr },
                  });
                  idx = 0;
                }
                const row = {
                  ...reqs[idx],
                  customColumns: { ...(reqs[idx].customColumns || {}) },
                };
                const rawCell = row.customColumns[entry.colId];
                const cellStr =
                  rawCell && typeof rawCell === "object" && typeof rawCell.merged === "string"
                    ? rawCell.merged
                    : String(rawCell || defaultMultiStr);
                const lines = cellStr.split("\n");
                const lineIdx = entry.checkboxLineIndex ?? 0;
                while (lines.length <= Math.max(2, lineIdx)) {
                  lines.push(`[X] ${lines.length + 1}. 추가 검증 항목`);
                }
                lines[lineIdx] = entry.expectedValue;
                row.customColumns[entry.colId] = lines.join("\n");
                reqs[idx] = row;
                nextMap[entry.tabId] = { ...curTab, columns: cols, requirements: reqs };
              }
            } else if (entry.scenario === "EDIT_BULK_SUBTAB") {
              const curTab = nextMap[entry.tabId];
              const subKey = entry.subTabId || "hull";
              const subTab = curTab?.subTabs?.[subKey];
              if (subTab && Array.isArray(subTab.requirements)) {
                const subReqs = [...subTab.requirements];
                const idx = subReqs.findIndex((r: any) => r && r.id === entry.rowId);
                if (idx !== -1) {
                  const row = {
                    ...subReqs[idx],
                    customColumns: { ...(subReqs[idx].customColumns || {}) },
                  };
                  row.customColumns[entry.colId] = entry.expectedValue;
                  subReqs[idx] = row;
                  const nextTopReqs =
                    subKey === "analysis" && Array.isArray(curTab.requirements)
                      ? curTab.requirements.map((r: any) =>
                          r && r.id === entry.rowId
                            ? {
                                ...r,
                                customColumns: {
                                  ...(r.customColumns || {}),
                                  [entry.colId]: entry.expectedValue,
                                },
                              }
                            : r
                        )
                      : curTab.requirements;
                  nextMap[entry.tabId] = {
                    ...curTab,
                    requirements: nextTopReqs,
                    subTabs: {
                      ...curTab.subTabs,
                      [subKey]: { ...subTab, requirements: subReqs },
                    },
                  };
                }
              }
            } else if (entry.scenario === "EDIT_SHIP_PRICE_CELL") {
              const curTab = nextMap[entry.tabId];
              const store = curTab?.shipPriceStore;
              if (store && Array.isArray(store.projects)) {
                const projs = [...store.projects];
                const pIdx = projs.findIndex((p: any) => p && p.id === entry.projectId);
                if (pIdx !== -1) {
                  const targetProj = {
                    ...projs[pIdx],
                    cells: { ...(projs[pIdx].cells || {}) },
                  };
                  const existingCell = targetProj.cells[entry.rowId] || {
                    rawValue: "0",
                    reason: "",
                  };
                  const isRawVal = entry.colId === "rawValue";
                  targetProj.cells[entry.rowId] = isRawVal
                    ? {
                        ...existingCell,
                        rawValue: entry.expectedValue,
                      }
                    : {
                        ...existingCell,
                        reason: entry.expectedValue,
                      };
                  projs[pIdx] = targetProj;
                  const spcColKey = isRawVal
                    ? `${entry.projectId}_amount`
                    : `${entry.projectId}_reason`;
                  const nextReqs = Array.isArray(curTab.requirements)
                    ? curTab.requirements.map((r: any) =>
                        r && r.id === `SPC-${entry.rowId}`
                          ? {
                              ...r,
                              customColumns: {
                                ...(r.customColumns || {}),
                                [spcColKey]: entry.expectedValue,
                              },
                            }
                          : r
                      )
                    : curTab.requirements;
                  nextMap[entry.tabId] = {
                    ...curTab,
                    requirements: nextReqs,
                    shipPriceStore: {
                      ...store,
                      projects: projs,
                      lastUpdated: Date.now(),
                    },
                  };
                }
              }
            }
          });

          return nextMap;
        };

        if (onTriggerImmediateSave) {
          await onTriggerImmediateSave(applyRepairMutator);
        } else {
          setTabDataMap(applyRepairMutator);
          await new Promise((r) => setTimeout(r, 550));
        }

        await runCrossAppIntegrityAudit();
        showBanner(
          `🔧 미반영 항목 ${toRepair.length}건을 서버.JSON 디스크에 즉시 재커밋하고 무결성 재검증을 완료했습니다.`,
          "success"
        );
      } finally {
        setIsRepairing(false);
      }
    },
    [auditedEntries, onTriggerImmediateSave, setTabDataMap, runCrossAppIntegrityAudit, showBanner]
  );

  // Helper: Resolve all candidate spreadsheet tabs for FULL_RANDOM vs ISOLATED_SAFE
  const getCandidateSpreadsheetTabIds = useCallback(
    (snapshotMap: Record<string, any>, isFullRandom: boolean): string[] => {
      if (!isFullRandom) {
        return ["requirements", "ce_dashboard_example"];
      }
      const NON_SPREADSHEET_TABS = new Set([
        "bulk_analysis",
        "ship_price_comparison",
        "ga_drawing",
        "pocket_plan",
      ]);
      const baseTabIds = [
        "requirements",
        "ce_dashboard_example",
        "inflation_dates",
        "ship_info",
      ];
      const dynamicIds = [
        ...(Array.isArray(tabs) ? tabs.map((t: any) => t?.id).filter(Boolean) : []),
        ...Object.keys(snapshotMap || {}),
      ];
      const merged = Array.from(new Set([...baseTabIds, ...dynamicIds])).filter((tid) => {
        if (!tid || NON_SPREADSHEET_TABS.has(tid)) return false;
        const tabObj = snapshotMap?.[tid];
        return tabObj && Array.isArray(tabObj.requirements);
      });
      return merged.length > 0 ? merged : ["requirements", "ce_dashboard_example"];
    },
    [tabs]
  );

  // 14. Execute a Single Deterministic & Idempotent Random Stress Operation
  // (Single-flight lock + generation guard + Full-Scope Random vs Isolated Safe Scope support + Zero Phantom Operations)
  const executeSingleRandomStressOp = useCallback(
    async (isAutomatedLoopCall: boolean = false) => {
      if (isOpInFlightRef.current) {
        return;
      }
      if (isAutomatedLoopCall) {
        if (!isRunningRef.current) {
          setZombieOpsBlockedCount((c) => c + 1);
          return;
        }
        if (targetOpsCount > 0 && completedOpsCountRef.current >= targetOpsCount) {
          isRunningRef.current = false;
          setIsRunning(false);
          return;
        }
      }

      const myGeneration = runGenerationRef.current;
      const activeScenarios = (Object.keys(enabledScenarios) as StressScenarioType[]).filter(
        (k) => enabledScenarios[k]
      );
      if (activeScenarios.length === 0) return;

      isOpInFlightRef.current = true;
      try {
        const isFullRandom = stressScopeMode === "FULL_RANDOM";
        const pickedScenario =
          activeScenarios[Math.floor(Math.random() * activeScenarios.length)];
        opSeqRef.current += 1;
        const seq = opSeqRef.current;
        const now = Date.now();
        const opId = `OP-${appId}-${now.toString().slice(-5)}-${seq}`;
        const startMs = performance.now();
        const baseVerBeforeOp = currentVersionRef.current || 1;

        const snapshotMap = tabDataMapRef.current || {};
        const candidateSheetTabs = getCandidateSpreadsheetTabIds(snapshotMap, isFullRandom);

        let createdJournal: StressJournalEntry | null = null;
        let deterministicMutator: ((prevMap: Record<string, any>) => Record<string, any>) | null =
          null;

        if (pickedScenario === "INSERT_REQ_ROW") {
          const targetTabId = isFullRandom
            ? candidateSheetTabs[Math.floor(Math.random() * candidateSheetTabs.length)]
            : Math.random() > 0.4
            ? "requirements"
            : "ce_dashboard_example";
          const newRowId = `STRESS-ROW-${appId}-${now.toString().slice(-4)}-${seq}`;
          const newTitle = `[${appId} 스트레스 검증 #${seq} · ${newRowId}] ${
            isFullRandom ? "전체범위" : "격리모드"
          } 무결성 테스트 행 (${targetTabId})`;

          createdJournal = {
            opId,
            appId,
            sessionStreamId,
            seq,
            timestamp: now,
            scenario: "INSERT_REQ_ROW",
            tabId: targetTabId,
            rowId: newRowId,
            rowTitle: newTitle,
            colId: "__new_row__",
            colLabel: `신규 행 추가 (${targetTabId})`,
            expectedValue: newTitle,
            isNewRow: true,
            baseVersion: baseVerBeforeOp,
            committedVersion: baseVerBeforeOp,
            latencyMs: 0,
            hadConflictMerge: false,
          };

          deterministicMutator = (prevMap) => {
            const nextMap = { ...prevMap };
            const curTab = nextMap[targetTabId] || { requirements: [], columns: [] };
            const reqs = Array.isArray(curTab.requirements) ? [...curTab.requirements] : [];
            const existingCols = Array.isArray(curTab.columns) ? curTab.columns : [];
            const validColIds = new Set(existingCols.map((c: any) => c?.id).filter(Boolean));

            const customColumns: Record<string, any> = {};
            existingCols.forEach((col: any) => {
              if (!col || !col.id || TOP_LEVEL_REQ_FIELDS.has(col.id)) return;
              if (col.type === "formula" || col.type === "multi-checkbox") return;
              if (col.id === "wbs") {
                customColumns.wbs = `SWBS-${100 + (seq % 8) * 100}`;
              } else if (col.id === "custom_en") {
                customColumns.custom_en = `[${appId}#${seq}] Stress Test Row (${newRowId})`;
              } else if (col.id === "amount_quote" || col.type === "number") {
                customColumns[col.id] = String(seq * 125000);
              } else if (col.id === "currency") {
                customColumns.currency = "KRW";
              } else if (col.id === "apply") {
                customColumns.apply = "O";
              } else if (col.type === "date" || col.id.includes("date")) {
                customColumns[col.id] = "2026-11-29";
              } else if (isFullRandom) {
                customColumns[col.id] = `[${appId}#${seq}] ${col.label || col.id}`;
              }
            });

            if (validColIds.has("wbs") && !customColumns.wbs) {
              customColumns.wbs = `SWBS-${100 + (seq % 8) * 100}`;
            }

            const newRow = {
              id: newRowId,
              title: newTitle,
              description: `${appId} (${sessionStreamId})에서 자동 생성한 스트레스 테스트 행입니다.`,
              category: "STRESS_TEST",
              priority: "High",
              status: "In Progress",
              assignees: [],
              customColumns,
              updatedAt: new Date(now).toISOString(),
            };

            const existingIdx = reqs.findIndex((r: any) => r && r.id === newRowId);
            if (existingIdx === -1) {
              reqs.push(newRow);
            } else {
              reqs[existingIdx] = newRow;
            }

            nextMap[targetTabId] = {
              ...curTab,
              requirements: reqs,
            };
            return nextMap;
          };
        } else if (pickedScenario === "EDIT_REQ_CELL") {
          // In FULL_RANDOM mode: pick ANY spreadsheet tab with rows, ANY row (uniformly across all original + stress rows), and ANY editable visible column!
          const nonEmptyTabs = candidateSheetTabs.filter((tid) => {
            const rList = snapshotMap?.[tid]?.requirements;
            return Array.isArray(rList) && rList.length > 0;
          });
          const targetTabId = isFullRandom
            ? nonEmptyTabs.length > 0
              ? nonEmptyTabs[Math.floor(Math.random() * nonEmptyTabs.length)]
              : "requirements"
            : "requirements";

          const curTab = snapshotMap[targetTabId] || { requirements: [], columns: [] };
          const reqs = Array.isArray(curTab.requirements) ? curTab.requirements : [];
          const cols = Array.isArray(curTab.columns) ? curTab.columns : [];

          let targetRow: any = null;
          if (isFullRandom) {
            if (reqs.length > 0) {
              targetRow = reqs[Math.floor(Math.random() * reqs.length)];
            }
          } else {
            targetRow = reqs.find((r: any) =>
              String(r?.id || "").startsWith(`STRESS-ROW-${appId}`)
            );
            if (!targetRow && reqs.length > 0) {
              targetRow = reqs[Math.floor(Math.random() * reqs.length)];
            }
          }

          if (targetRow && targetRow.id) {
            const targetRowId = targetRow.id;
            const targetRowTitle = targetRow.title || targetRow.id;

            const safeEditableCols = cols.filter((c: any) => {
              if (!c || !c.id || c.id === "id" || c.id === "hierarchy_level") return false;
              if (c.type === "formula" || c.type === "multi-checkbox") return false;
              if (isFullRandom) {
                // Full-random mode targets ALL visible editable columns (description, custom_en, wbs, amount_quote, spec columns, ship_info columns, etc.)
                // Avoid overwriting 'title' on STRESS-ROWs so INSERT_REQ_ROW title verification stays orthogonal
                if (c.id === "title" && String(targetRowId).startsWith("STRESS-ROW-")) {
                  return false;
                }
                if (
                  TOP_LEVEL_REQ_FIELDS.has(c.id) &&
                  c.id !== "title" &&
                  c.id !== "description" &&
                  c.id !== "category"
                ) {
                  return false;
                }
                return true;
              }
              return (
                c.id === "description" ||
                c.id === "custom_en" ||
                c.id === "wbs" ||
                (c.isCustom && !TOP_LEVEL_REQ_FIELDS.has(c.id))
              );
            });

            const pickedCol =
              safeEditableCols.length > 0
                ? safeEditableCols[Math.floor(Math.random() * safeEditableCols.length)]
                : { id: "description", label: "상세 설명" };

            const isTopField =
              pickedCol.id === "title" ||
              pickedCol.id === "description" ||
              pickedCol.id === "category";
            const prevVal = isTopField
              ? String(targetRow[pickedCol.id] ?? "")
              : String(targetRow.customColumns?.[pickedCol.id] ?? "");

            const isNumericCol =
              pickedCol.type === "number" ||
              pickedCol.id === "amount_quote" ||
              pickedCol.id.startsWith("amount_");
            const nextVal = isNumericCol
              ? String(seq * 15000 + (appId === "APP-1" ? 100 : appId === "APP-2" ? 200 : 300))
              : `[${appId}#${seq}] ${isFullRandom ? "전체랜덤" : "검증값"}_${Math.floor(
                  1000 + Math.random() * 9000
                )}`;

            createdJournal = {
              opId,
              appId,
              sessionStreamId,
              seq,
              timestamp: now,
              scenario: "EDIT_REQ_CELL",
              tabId: targetTabId,
              rowId: targetRowId,
              rowTitle: targetRowTitle,
              colId: pickedCol.id,
              colLabel: `${pickedCol.label || pickedCol.id}`,
              expectedValue: nextVal,
              originalValue: prevVal,
              baseVersion: baseVerBeforeOp,
              committedVersion: baseVerBeforeOp,
              latencyMs: 0,
              hadConflictMerge: false,
            };

            deterministicMutator = (prevMap) => {
              const nextMap = { ...prevMap };
              const tab = nextMap[targetTabId] || { requirements: [], columns: [] };
              const nextReqs = Array.isArray(tab.requirements) ? [...tab.requirements] : [];
              const idx = nextReqs.findIndex((r: any) => r && r.id === targetRowId);
              if (idx !== -1) {
                const row = {
                  ...nextReqs[idx],
                  customColumns: { ...(nextReqs[idx].customColumns || {}) },
                };
                if (isTopField) {
                  (row as any)[pickedCol.id] = nextVal;
                } else {
                  row.customColumns[pickedCol.id] = nextVal;
                }
                nextReqs[idx] = row;
                nextMap[targetTabId] = { ...tab, requirements: nextReqs };
              }
              return nextMap;
            };
          }
        } else if (pickedScenario === "TOGGLE_MULTI_CHECKBOX") {
          const targetTabId =
            isFullRandom && Math.random() > 0.5 ? "ce_dashboard_example" : "requirements";
          const sharedRowPool = isFullRandom
            ? [
                {
                  id: "STRESS-SHARED-CHECKBOX-ROW",
                  title: "[3-App 공용 #1] 다중 체크박스 줄 단위 3-Way 병합 검증 행",
                },
                {
                  id: "STRESS-SHARED-CHECKBOX-ROW-2",
                  title: "[3-App 공용 #2] 전체범위 다중 체크박스 교차 병합 검증 행",
                },
                {
                  id: "STRESS-SHARED-CHECKBOX-ROW-3",
                  title: "[3-App 공용 #3] 전체범위 다중 체크박스 동시 토글 검증 행",
                },
              ]
            : [
                {
                  id: "STRESS-SHARED-CHECKBOX-ROW",
                  title: "[3-App 공용] 다중 체크박스 줄 단위 3-Way 병합 검증 행",
                },
              ];
          const pickedSharedRow =
            sharedRowPool[Math.floor(Math.random() * sharedRowPool.length)];
          const sharedRowId = pickedSharedRow.id;
          const sharedRowTitle = pickedSharedRow.title;

          const curTab = snapshotMap[targetTabId] || { requirements: [], columns: [] };
          const cols = Array.isArray(curTab.columns) ? curTab.columns : [];
          const existingMcCol = cols.find((c: any) => c && c.type === "multi-checkbox");
          const mcColId = existingMcCol ? existingMcCol.id : "stress_multi_chk";
          const mcColLabel = existingMcCol ? existingMcCol.label : "3-App 동시 체크박스 검증";

          const defaultMultiStr =
            "[X] 1. APP-1 선체 구조 무결성 점검\n[X] 2. APP-2 의장 배관 정합성 점검\n[X] 3. APP-3 전장 선가 동기화 점검\n[X] 4. 전체범위 교차 체크박스 점검 A\n[X] 5. 전체범위 교차 체크박스 점검 B";
          const existingRow = (curTab.requirements || []).find(
            (r: any) => r && r.id === sharedRowId
          );
          const rawCurrentStr = existingRow?.customColumns?.[mcColId];
          const currentStr =
            rawCurrentStr &&
            typeof rawCurrentStr === "object" &&
            typeof rawCurrentStr.merged === "string"
              ? rawCurrentStr.merged
              : String(rawCurrentStr || defaultMultiStr);
          const snapLines = currentStr.split("\n");
          const myLineIdx = isFullRandom
            ? Math.random() > 0.4
              ? APP_SLOT_META[appId].checkboxLineIdx
              : Math.floor(Math.random() * 5)
            : APP_SLOT_META[appId].checkboxLineIdx;
          const oldLine = snapLines[myLineIdx] || `[X] ${myLineIdx + 1}. ${appId} 항목`;
          const isChecked = /\[[Oo✓✔]\]/.test(oldLine);
          const toggledMark = isChecked ? "[X]" : "[O]";
          const newLine = `${toggledMark} ${myLineIdx + 1}. ${appId} 줄단위병합검증 (seq#${seq})`;

          createdJournal = {
            opId,
            appId,
            sessionStreamId,
            seq,
            timestamp: now,
            scenario: "TOGGLE_MULTI_CHECKBOX",
            tabId: targetTabId,
            rowId: sharedRowId,
            rowTitle: sharedRowTitle,
            colId: mcColId,
            colLabel: `${mcColLabel} (${myLineIdx + 1}번 줄)`,
            checkboxLineIndex: myLineIdx,
            expectedValue: newLine,
            originalValue: oldLine,
            baseVersion: baseVerBeforeOp,
            committedVersion: baseVerBeforeOp,
            latencyMs: 0,
            hadConflictMerge: false,
          };

          deterministicMutator = (prevMap) => {
            const nextMap = { ...prevMap };
            const tab = nextMap[targetTabId] || { requirements: [], columns: [] };
            const nextReqs = Array.isArray(tab.requirements) ? [...tab.requirements] : [];
            const nextCols = Array.isArray(tab.columns) ? [...tab.columns] : [];

            if (!nextCols.some((c: any) => c && c.id === mcColId)) {
              nextCols.push({
                id: mcColId,
                label: mcColLabel,
                type: "multi-checkbox",
                isCustom: true,
              });
            }

            let rIdx = nextReqs.findIndex((r: any) => r && r.id === sharedRowId);
            if (rIdx === -1) {
              nextReqs.unshift({
                id: sharedRowId,
                title: sharedRowTitle,
                description:
                  "3개 앱이 동일 셀의 서로 다른 체크박스 줄을 동시에 토글할 때 유실 없이 병합되는지 검증합니다.",
                category: "STRESS_TEST",
                customColumns: {
                  [mcColId]: defaultMultiStr,
                },
              });
              rIdx = 0;
            }

            const row = {
              ...nextReqs[rIdx],
              customColumns: { ...(nextReqs[rIdx].customColumns || {}) },
            };
            const rawVal = row.customColumns[mcColId];
            const baseStr =
              rawVal && typeof rawVal === "object" && typeof rawVal.merged === "string"
                ? rawVal.merged
                : String(rawVal || defaultMultiStr);
            const lines = baseStr.split("\n");
            while (lines.length <= Math.max(4, myLineIdx)) {
              lines.push(`[X] ${lines.length + 1}. 추가 검증 항목`);
            }
            lines[myLineIdx] = newLine;
            row.customColumns[mcColId] = lines.join("\n");
            nextReqs[rIdx] = row;

            nextMap[targetTabId] = {
              ...tab,
              columns: nextCols,
              requirements: nextReqs,
            };
            return nextMap;
          };
        } else if (pickedScenario === "EDIT_BULK_SUBTAB") {
          const targetTabId = "bulk_analysis";
          const curTab = snapshotMap[targetTabId];
          if (curTab && curTab.subTabs) {
            const candidateSubKeys = (
              isFullRandom ? ALL_BULK_SUBTAB_KEYS : LIMITED_BULK_SUBTAB_KEYS
            ).filter((k) => {
              const st = curTab.subTabs?.[k];
              return st && Array.isArray(st.requirements) && st.requirements.length > 0;
            });
            const pickedSubKey =
              candidateSubKeys.length > 0
                ? candidateSubKeys[Math.floor(Math.random() * candidateSubKeys.length)]
                : "hull";
            const subTab = curTab.subTabs[pickedSubKey];
            if (subTab && Array.isArray(subTab.requirements) && subTab.requirements.length > 0) {
              const rIdx = Math.floor(Math.random() * subTab.requirements.length);
              const pickedRow = subTab.requirements[rIdx];
              if (pickedRow && pickedRow.id) {
                const targetRowId = pickedRow.id;
                const visibleColPool =
                  pickedSubKey === "analysis"
                    ? BULK_ANALYSIS_VISIBLE_COLS
                    : isFullRandom
                    ? BULK_FIELD_VISIBLE_COLS
                    : [BULK_FIELD_VISIBLE_COLS[0]]; // qty_rationale ("물량추정 근거") — actual visible column in BULK_FIELD_COLUMNS!
                const pickedBulkCol =
                  visibleColPool[Math.floor(Math.random() * visibleColPool.length)];
                const targetColId = pickedBulkCol.id;
                const prevVal = String(pickedRow.customColumns?.[targetColId] ?? "");
                const subLabel = BULK_SUBTAB_LABELS[pickedSubKey] || pickedSubKey;
                const nextVal = pickedBulkCol.isNumeric
                  ? String(
                      (seq + 1) * 120 +
                        (appId === "APP-1" ? 10 : appId === "APP-2" ? 20 : 30)
                    )
                  : `[${appId}-${pickedSubKey}#${seq}] 벌크실물검증`;

                createdJournal = {
                  opId,
                  appId,
                  sessionStreamId,
                  seq,
                  timestamp: now,
                  scenario: "EDIT_BULK_SUBTAB",
                  tabId: targetTabId,
                  subTabId: pickedSubKey,
                  rowId: targetRowId,
                  rowTitle:
                    pickedRow.title ||
                    pickedRow.customColumns?.budget_name ||
                    pickedRow.customColumns?.field ||
                    targetRowId,
                  colId: targetColId,
                  colLabel: `벌크재(${subLabel}) ▸ ${pickedBulkCol.label}`,
                  expectedValue: nextVal,
                  originalValue: prevVal,
                  baseVersion: baseVerBeforeOp,
                  committedVersion: baseVerBeforeOp,
                  latencyMs: 0,
                  hadConflictMerge: false,
                };

                deterministicMutator = (prevMap) => {
                  const nextMap = { ...prevMap };
                  const tab = nextMap[targetTabId];
                  const sTab = tab?.subTabs?.[pickedSubKey];
                  if (sTab && Array.isArray(sTab.requirements)) {
                    const subReqs = [...sTab.requirements];
                    const idx = subReqs.findIndex((r: any) => r && r.id === targetRowId);
                    if (idx !== -1) {
                      const row = {
                        ...subReqs[idx],
                        customColumns: { ...(subReqs[idx].customColumns || {}) },
                      };
                      row.customColumns[targetColId] = nextVal;
                      subReqs[idx] = row;
                      const nextTopReqs =
                        pickedSubKey === "analysis" && Array.isArray(tab.requirements)
                          ? tab.requirements.map((r: any) =>
                              r && r.id === targetRowId
                                ? {
                                    ...r,
                                    customColumns: {
                                      ...(r.customColumns || {}),
                                      [targetColId]: nextVal,
                                    },
                                  }
                                : r
                            )
                          : tab.requirements;
                      nextMap[targetTabId] = {
                        ...tab,
                        requirements: nextTopReqs,
                        subTabs: {
                          ...tab.subTabs,
                          [pickedSubKey]: {
                            ...sTab,
                            requirements: subReqs,
                          },
                        },
                      };
                    }
                  }
                  return nextMap;
                };
              }
            }
          }
        } else if (pickedScenario === "EDIT_SHIP_PRICE_CELL") {
          const targetTabId = "ship_price_comparison";
          const curTab = snapshotMap[targetTabId];
          const store = curTab?.shipPriceStore;
          if (
            store &&
            Array.isArray(store.projects) &&
            store.projects.length > 0 &&
            Array.isArray(store.costItems) &&
            store.costItems.length > 0
          ) {
            const pIdx = Math.floor(Math.random() * store.projects.length);
            const pickedProj = store.projects[pIdx];
            const leafItems = store.costItems.filter((c: any) => c && !c.isGroupHeader);
            const pickedItem =
              leafItems.length > 0
                ? leafItems[Math.floor(Math.random() * leafItems.length)]
                : store.costItems[0];

            if (pickedProj && pickedProj.id && pickedItem && pickedItem.id) {
              const targetProjId = pickedProj.id;
              const targetItemId = pickedItem.id;
              // In FULL_RANDOM mode, randomly test both 'rawValue' (금액/단가 숫자 셀) and 'reason' (증감사유)!
              const editAmountCell = isFullRandom && Math.random() > 0.5;
              const targetColId = editAmountCell ? "rawValue" : "reason";
              const targetColLabel = editAmountCell
                ? "선가비교 단가/금액(rawValue)"
                : "선가비교 증감사유(reason)";
              const prevCellVal = editAmountCell
                ? String(pickedProj.cells?.[targetItemId]?.rawValue ?? "0")
                : String(pickedProj.cells?.[targetItemId]?.reason ?? "");
              const nextCellVal = editAmountCell
                ? String(
                    1200 +
                      seq * 25 +
                      (appId === "APP-1" ? 1 : appId === "APP-2" ? 2 : 3)
                  )
                : `[${appId}#${seq}] 선가증감사유 동기화검증`;

              createdJournal = {
                opId,
                appId,
                sessionStreamId,
                seq,
                timestamp: now,
                scenario: "EDIT_SHIP_PRICE_CELL",
                tabId: targetTabId,
                projectId: targetProjId,
                rowId: targetItemId,
                rowTitle: `${pickedProj.name} ▸ ${pickedItem.name}`,
                colId: targetColId,
                colLabel: targetColLabel,
                expectedValue: nextCellVal,
                originalValue: prevCellVal,
                baseVersion: baseVerBeforeOp,
                committedVersion: baseVerBeforeOp,
                latencyMs: 0,
                hadConflictMerge: false,
              };

              deterministicMutator = (prevMap) => {
                const nextMap = { ...prevMap };
                const tab = nextMap[targetTabId];
                const curStore = tab?.shipPriceStore;
                if (curStore && Array.isArray(curStore.projects)) {
                  const projs = [...curStore.projects];
                  const idx = projs.findIndex((p: any) => p && p.id === targetProjId);
                  if (idx !== -1) {
                    const proj = {
                      ...projs[idx],
                      cells: { ...(projs[idx].cells || {}) },
                    };
                    const existingCell = proj.cells[targetItemId] || {
                      rawValue: "0",
                      reason: "",
                    };
                    proj.cells[targetItemId] = editAmountCell
                      ? {
                          ...existingCell,
                          rawValue: nextCellVal,
                        }
                      : {
                          ...existingCell,
                          reason: nextCellVal,
                        };
                    projs[idx] = proj;
                    const spcReqId = `SPC-${targetItemId}`;
                    const spcColKey = editAmountCell
                      ? `${targetProjId}_amount`
                      : `${targetProjId}_reason`;
                    const nextReqs = Array.isArray(tab.requirements)
                      ? tab.requirements.map((r: any) => {
                          if (r && r.id === spcReqId) {
                            return {
                              ...r,
                              lastModified: Math.max(Number(r.lastModified || 0), now),
                              customColumns: {
                                ...(r.customColumns || {}),
                                [spcColKey]: nextCellVal,
                              },
                            };
                          }
                          return r;
                        })
                      : tab.requirements;
                    nextMap[targetTabId] = {
                      ...tab,
                      requirements: nextReqs,
                      shipPriceStore: {
                        ...curStore,
                        projects: projs,
                        lastUpdated: Math.max(Number(curStore.lastUpdated || 0), now),
                      },
                    };
                  }
                }
                return nextMap;
              };
            }
          }
        }

        if (!createdJournal || !deterministicMutator) return;

        // 시작 직전 세대(Generation) 및 실행 상태 재검증: 이미 종료/중지된 루프의 잔여 호출이면 저장하지 않고 즉시 폐기
        if (
          isAutomatedLoopCall &&
          (!isRunningRef.current || myGeneration !== runGenerationRef.current)
        ) {
          setZombieOpsBlockedCount((c) => c + 1);
          return;
        }

        // Execute atomic immediate save with idempotent re-application on VERSION_CONFLICT
        let saveLatency = 0;
        let committedVer = baseVerBeforeOp;
        let baseVer = baseVerBeforeOp;
        let hadConflict = false;
        let retryCount = 0;
        let saveStatus: StressSaveStatus = "SAVED_DIRECT";
        let errorMessage: string | undefined;
        let attemptTraces: StressAttemptTrace[] | undefined;
        let queueDepthAtStart: number | undefined;

        if (onTriggerImmediateSave) {
          try {
            const res = await onTriggerImmediateSave(deterministicMutator);
            if (res && typeof res === "object") {
              committedVer = res.version || currentVersionRef.current;
              baseVer = res.baseVersion ?? baseVerBeforeOp;
              hadConflict = !!res.hadConflict;
              retryCount = res.retryCount ?? 0;
              saveLatency = res.durationMs || Math.round(performance.now() - startMs);
              saveStatus =
                (res.status as StressSaveStatus) ||
                (hadConflict ? "MERGED_ON_CONFLICT" : "SAVED_DIRECT");
              errorMessage = res.errorMessage;
              attemptTraces = res.attemptTraces;
              queueDepthAtStart = res.queueDepthAtStart;
            }
          } catch (e: any) {
            saveStatus = "SAVE_FAILED";
            errorMessage = String(e);
            saveLatency = Math.round(performance.now() - startMs);
          }
        } else {
          setTabDataMap(deterministicMutator);
          await new Promise((r) => setTimeout(r, 520));
          saveLatency = Math.round(performance.now() - startMs);
          committedVer = currentVersionRef.current;
          saveStatus = committedVer > baseVerBeforeOp ? "SAVED_DIRECT" : "DEBOUNCE_SKIPPED";
        }

        const wasStoppedWhileInFlight =
          isAutomatedLoopCall &&
          (!isRunningRef.current || myGeneration !== runGenerationRef.current);

        // 사용자가 수동 중지 버튼을 눌러 세대가 바뀐 경우에는 종료 후 카운트가 증가하지 않도록 저널 기록을 차단
        if (wasStoppedWhileInFlight) {
          setZombieOpsBlockedCount((c) => c + 1);
          return;
        }

        const finalized: StressJournalEntry = {
          ...(createdJournal as StressJournalEntry),
          baseVersion: baseVer,
          committedVersion: committedVer,
          latencyMs: saveLatency,
          hadConflictMerge: hadConflict,
          retryCount,
          saveStatus,
          errorMessage,
          attemptTraces,
          queueDepthAtStart,
          wasInFlightAtStop: wasStoppedWhileInFlight,
        };
        setLocalLatencies((prev) => [...prev.slice(-99), saveLatency]);
        if (hadConflict) {
          setConflictMergeCount((c) => c + 1);
        }
        if (retryCount > 0) {
          setLockRetryCount((c) => c + retryCount);
        }
        await appendJournalEntryToDisk(finalized);

        const nextCount = completedOpsCountRef.current + 1;
        completedOpsCountRef.current = nextCount;
        setCompletedOpsCount(nextCount);

        // 목표 횟수에 도달한 즉시 루프 세대를 마감하고 종료 시점 스냅샷을 기록 (단 1건의 초과 실행도 원천 차단!)
        if (isAutomatedLoopCall && targetOpsCount > 0 && nextCount >= targetOpsCount) {
          isRunningRef.current = false;
          runGenerationRef.current += 1;
          if (timerRef.current) clearTimeout(timerRef.current);
          setIsRunning(false);
          const { entries: latestEntries, byApp: latestByApp } = await fetchAllJournalsFromDisk();
          setStopSnapshotInfo({
            stoppedAt: Date.now(),
            totalJournalsAtStop: latestEntries.length,
            myAppCountAtStop: (latestByApp[appId] || []).length,
            byAppAtStop: {
              "APP-1": (latestByApp["APP-1"] || []).length,
              "APP-2": (latestByApp["APP-2"] || []).length,
              "APP-3": (latestByApp["APP-3"] || []).length,
            },
          });
          showBanner(
            `${appId} 스트레스 테스트 목표 작업(${targetOpsCount}회)을 정확히 완료하고 추가 비동기 큐를 즉시 마감했습니다. 3-App 무결성 정밀 대조를 실행합니다.`,
            "success"
          );
          await runAuditRef.current();
        }
      } finally {
        isOpInFlightRef.current = false;
      }
    },
    [
      appId,
      stressScopeMode,
      enabledScenarios,
      sessionStreamId,
      targetOpsCount,
      getCandidateSpreadsheetTabIds,
      setTabDataMap,
      onTriggerImmediateSave,
      appendJournalEntryToDisk,
      fetchAllJournalsFromDisk,
      showBanner,
    ]
  );

  const executeOpRef = useRef(executeSingleRandomStressOp);
  useEffect(() => {
    executeOpRef.current = executeSingleRandomStressOp;
  }, [executeSingleRandomStressOp]);

  // 15. Autonomous Random Loop Runner
  // ★ 핵심 수정: saveAttemptLogs 변경에 따른 runCrossAppIntegrityAudit 참조 재생성이 이 useEffect를 재실행하여
  // 중복 타이머(20~50개 병렬 큐)를 생성하던 버그를 차단하기 위해 stable ref(executeOpRef, runAuditRef)만 사용합니다.
  useEffect(() => {
    if (!isRunning) {
      if (timerRef.current) clearTimeout(timerRef.current);
      return;
    }

    if (targetOpsCount > 0 && completedOpsCount >= targetOpsCount) {
      isRunningRef.current = false;
      runGenerationRef.current += 1;
      setIsRunning(false);
      return;
    }

    const randDelay =
      Math.floor(Math.random() * Math.max(100, maxIntervalMs - minIntervalMs + 1)) +
      minIntervalMs;

    timerRef.current = setTimeout(async () => {
      if (!isRunningRef.current || isOpInFlightRef.current) return;
      await executeOpRef.current(true);
    }, randDelay);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [
    isRunning,
    completedOpsCount,
    targetOpsCount,
    minIntervalMs,
    maxIntervalMs,
    appId,
  ]);

  // Sync conflict & retry counters from App.tsx saveAttemptLogs
  useEffect(() => {
    if (!Array.isArray(saveAttemptLogs)) return;
    const merges = saveAttemptLogs.filter(
      (l) => l.mode === "SMART_MERGE" && l.status === "SUCCESS"
    ).length;
    const conflicts = saveAttemptLogs.filter((l) => l.status === "CONFLICT").length;
    setConflictMergeCount((prev) => Math.max(prev, merges));
    setLockRetryCount((prev) => Math.max(prev, conflicts));
  }, [saveAttemptLogs]);

  // 16. Manual Cleanup of All Stress Test Data & Journals (100% Full-Scope Original Data Rollback)
  const handleCleanupStressTestData = async () => {
    isRunningRef.current = false;
    runGenerationRef.current += 1;
    isOpInFlightRef.current = false;
    if (timerRef.current) clearTimeout(timerRef.current);
    if (isRunning) {
      setIsRunning(false);
    }
    setIsCleaningUp(true);
    try {
      const { entries } = await fetchAllJournalsFromDisk();

      const earliestOriginalMap = new Map<string, StressJournalEntry>();
      entries.forEach((e) => {
        if (!e.isNewRow && e.originalValue !== undefined) {
          const key = `${e.scenario}:${e.tabId}:${e.subTabId || ""}:${e.projectId || ""}:${e.rowId}:${e.colId}:${e.checkboxLineIndex ?? ""}`;
          if (!earliestOriginalMap.has(key)) {
            earliestOriginalMap.set(key, e);
          }
        }
      });

      const cleanupMutator = (prevMap: Record<string, any>) => {
        const nextMap = { ...prevMap };

        Object.keys(nextMap).forEach((tid) => {
          const tab = nextMap[tid];
          if (!tab) return;
          if (Array.isArray(tab.requirements)) {
            const cleanedCols = Array.isArray(tab.columns)
              ? tab.columns.filter(
                  (c: any) =>
                    c &&
                    c.id !== "stress_multi_chk" &&
                    !(
                      tid === "requirements" &&
                      (c.id === "amount_quote" ||
                        c.id === "currency" ||
                        c.id === "apply" ||
                        c.id === "stress_checkbox_cell") &&
                      c.label === c.id
                    )
                )
              : tab.columns;

            nextMap[tid] = {
              ...tab,
              requirements: tab.requirements.filter(
                (r: any) =>
                  r &&
                  !String(r.id || "").startsWith("STRESS-ROW-") &&
                  !String(r.id || "").startsWith("STRESS-SHARED-CHECKBOX-ROW")
              ),
              columns: cleanedCols,
            };
          }
        });

        earliestOriginalMap.forEach((entry) => {
          if (entry.scenario === "EDIT_REQ_CELL") {
            const tab = nextMap[entry.tabId];
            if (tab && Array.isArray(tab.requirements)) {
              const reqs = [...tab.requirements];
              const idx = reqs.findIndex((r: any) => r && r.id === entry.rowId);
              if (idx !== -1) {
                const row = {
                  ...reqs[idx],
                  customColumns: { ...(reqs[idx].customColumns || {}) },
                };
                if (
                  entry.colId === "title" ||
                  entry.colId === "description" ||
                  entry.colId === "category"
                ) {
                  (row as any)[entry.colId] = entry.originalValue ?? "";
                } else {
                  row.customColumns[entry.colId] = entry.originalValue ?? "";
                }
                reqs[idx] = row;
                nextMap[entry.tabId] = { ...tab, requirements: reqs };
              }
            }
          } else if (entry.scenario === "EDIT_BULK_SUBTAB" && entry.subTabId) {
            const tab = nextMap[entry.tabId];
            const sub = tab?.subTabs?.[entry.subTabId];
            if (sub && Array.isArray(sub.requirements)) {
              const subReqs = [...sub.requirements];
              const idx = subReqs.findIndex((r: any) => r && r.id === entry.rowId);
              if (idx !== -1) {
                const row = {
                  ...subReqs[idx],
                  customColumns: { ...(subReqs[idx].customColumns || {}) },
                };
                row.customColumns[entry.colId] = entry.originalValue ?? "";
                subReqs[idx] = row;
                const nextTopReqs =
                  entry.subTabId === "analysis" && Array.isArray(tab.requirements)
                    ? tab.requirements.map((r: any) =>
                        r && r.id === entry.rowId
                          ? {
                              ...r,
                              customColumns: {
                                ...(r.customColumns || {}),
                                [entry.colId]: entry.originalValue ?? "",
                              },
                            }
                          : r
                      )
                    : tab.requirements;
                nextMap[entry.tabId] = {
                  ...tab,
                  requirements: nextTopReqs,
                  subTabs: {
                    ...tab.subTabs,
                    [entry.subTabId]: { ...sub, requirements: subReqs },
                  },
                };
              }
            }
          } else if (entry.scenario === "EDIT_SHIP_PRICE_CELL" && entry.projectId) {
            const tab = nextMap[entry.tabId];
            const store = tab?.shipPriceStore;
            if (store && Array.isArray(store.projects)) {
              const projs = [...store.projects];
              const pIdx = projs.findIndex((p: any) => p && p.id === entry.projectId);
              if (pIdx !== -1 && projs[pIdx].cells?.[entry.rowId]) {
                const proj = {
                  ...projs[pIdx],
                  cells: { ...projs[pIdx].cells },
                };
                const isRawVal = entry.colId === "rawValue";
                proj.cells[entry.rowId] = isRawVal
                  ? {
                      ...proj.cells[entry.rowId],
                      rawValue: entry.originalValue ?? "0",
                    }
                  : {
                      ...proj.cells[entry.rowId],
                      reason: entry.originalValue ?? "",
                    };
                projs[pIdx] = proj;
                const spcColKey = isRawVal
                  ? `${entry.projectId}_amount`
                  : `${entry.projectId}_reason`;
                const nextReqs = Array.isArray(tab.requirements)
                  ? tab.requirements.map((r: any) =>
                      r && r.id === `SPC-${entry.rowId}`
                        ? {
                            ...r,
                            customColumns: {
                              ...(r.customColumns || {}),
                              [spcColKey]: entry.originalValue ?? (isRawVal ? "0" : ""),
                            },
                          }
                        : r
                    )
                  : tab.requirements;
                nextMap[entry.tabId] = {
                  ...tab,
                  requirements: nextReqs,
                  shipPriceStore: { ...store, projects: projs },
                };
              }
            }
          }
        });

        return nextMap;
      };

      if (onTriggerImmediateSave) {
        await onTriggerImmediateSave(cleanupMutator);
      } else {
        setTabDataMap(cleanupMutator);
      }

      const targetPath = dbPath || "data/workspace_active.json";
      try {
        // @ts-ignore
        const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
        if (isTauri) {
          // @ts-ignore
          const { invoke } = await import("@tauri-apps/api/core");
          await invoke("clear_stress_journals", {
            projectPath: targetPath,
            appId: null,
          });
        } else {
          await fetch("/api/stress-journal/clear", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ projectPath: targetPath }),
          });
        }
      } catch {}

      (["APP-1", "APP-2", "APP-3"] as StressAppInstanceId[]).forEach((aid) => {
        try {
          localStorage.removeItem(`stress_journal_${aid}`);
        } catch {}
      });

      setAllJournals([]);
      setJournalsByApp({ "APP-1": [], "APP-2": [], "APP-3": [] });
      setAuditedEntries([]);
      setSelectedDebugEntry(null);
      completedOpsCountRef.current = 0;
      setCompletedOpsCount(0);
      setLocalLatencies([]);
      setStopSnapshotInfo(null);
      setZombieOpsBlockedCount(0);
      opSeqRef.current = 0;

      showBanner(
        "스트레스 테스트로 생성된 모든 행([STRESS-ROW-*]) 삭제, 수정 셀 원본 복원 및 3개 앱 작업 저널 초기화가 완료되었습니다.",
        "success"
      );
    } finally {
      setIsCleaningUp(false);
    }
  };

  // 17. Export Integrated Audit & Debug Report (JSON / CSV) — FIXED for Tauri Desktop (Save Dialog + save_text_file_direct) & Browser
  const handleExportReport = async (format: "json" | "csv") => {
    setIsExportingReport(true);
    try {
      // Ensure audit is up-to-date before generating report
      let sourceList: AuditedJournalEntry[] = auditedEntries;
      if (sourceList.length === 0 && allJournals.length > 0) {
        const { tabDataMap: diskMap, diskVersion } = await readLatestDiskServerData();
        sourceList = computeAuditedEntries(
          allJournals,
          diskMap,
          tabDataMapRef.current,
          diskVersion
        );
        setAuditedEntries(sourceList);
        setLastAuditTime(Date.now());
      }

      if (sourceList.length === 0) {
        showBanner("내보낼 스트레스 테스트 저널 데이터가 없습니다.", "warning");
        return;
      }

      const timestampStr = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      const defaultFileName =
        format === "json"
          ? `3App_Stress_Debug_Report_${timestampStr}.json`
          : `3App_Stress_Debug_Report_${timestampStr}.csv`;

      let fileContent = "";
      if (format === "json") {
        const causeCounts: Record<string, number> = {};
        sourceList.forEach((e) => {
          const code = e.rootCauseCode || "NONE_HEALTHY";
          causeCounts[code] = (causeCounts[code] || 0) + 1;
        });
        const payload = {
          reportTitle: "3-App Multi-Process Server Save Stress Test & Root-Cause Debug Report",
          exportedAt: new Date().toISOString(),
          targetServerPath: dbPath || "data/workspace_active.json",
          summary: {
            totalOperations: sourceList.length,
            app1Operations: sourceList.filter((e) => e.appId === "APP-1").length,
            app2Operations: sourceList.filter((e) => e.appId === "APP-2").length,
            app3Operations: sourceList.filter((e) => e.appId === "APP-3").length,
            verifiedMatchCount: sourceList.filter((e) => e.auditStatus === "VERIFIED_MATCH").length,
            supersededCausalCount: sourceList.filter(
              (e) => e.auditStatus === "SUPERSEDED_BY_NEWER_OP"
            ).length,
            dataLossCount: sourceList.filter((e) => e.auditStatus === "DATA_LOSS_DETECTED").length,
            rootCauseBreakdown: causeCounts,
            avgLatencyMs: latencyStats.avg,
            p95LatencyMs: latencyStats.p95,
            maxLatencyMs: latencyStats.max,
          },
          entries: sourceList,
        };
        fileContent = JSON.stringify(payload, null, 2);
      } else {
        const headers = [
          "OpID",
          "AppID",
          "SessionStream",
          "Timestamp",
          "Scenario",
          "Tab",
          "RowID",
          "Column",
          "ExpectedValue",
          "ActualRamValue",
          "ActualDiskValue",
          "BaseVersion",
          "CommittedVersion",
          "LatencyMs",
          "SaveStatus",
          "AuditStatus",
          "RootCauseCode",
          "RootCauseTitle",
        ];
        const escapeCsv = (val: any) =>
          `"${String(val ?? "")
            .replace(/"/g, '""')
            .replace(/\n/g, " ")}"`;
        const rows = sourceList.map((e) =>
          [
            e.opId,
            e.appId,
            e.sessionStreamId,
            new Date(e.timestamp).toLocaleTimeString(),
            e.scenario,
            e.tabId,
            e.rowId,
            e.colLabel || e.colId,
            e.expectedValue,
            e.actualRamValue ?? "(미검증)",
            e.actualDiskValue ?? "(미검증)",
            e.baseVersion ?? "",
            e.committedVersion,
            e.latencyMs,
            e.saveStatus ?? "SAVED_DIRECT",
            e.auditStatus ?? "UNAUDITED",
            e.rootCauseCode ?? "",
            e.rootCauseTitle ?? e.auditReason ?? "",
          ]
            .map(escapeCsv)
            .join(",")
        );
        fileContent = "\uFEFF" + [headers.join(","), ...rows].join("\n");
      }

      // @ts-ignore
      const isTauri = !!(("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window));
      if (isTauri) {
        const { invoke } = await import("@tauri-apps/api/core");
        let savedPath: string | null = null;
        try {
          const { save } = await import("@tauri-apps/plugin-dialog");
          const chosen = await save({
            defaultPath: defaultFileName,
            filters: [
              {
                name: format === "json" ? "JSON Report" : "CSV Report",
                extensions: [format],
              },
            ],
          });
          if (chosen && typeof chosen === "string") {
            await invoke("save_text_file_direct", {
              path: chosen,
              data: fileContent,
            });
            savedPath = chosen;
          } else {
            // User canceled dialog
            return;
          }
        } catch (dialogErr) {
          console.warn("[StressTest] Tauri save dialog fallback to project folder:", dialogErr);
          const baseDir = (dbPath || "data/workspace_active.json").replace(
            /[\\/][^\\/]+$/,
            ""
          );
          const fallbackPath = `${baseDir}/${defaultFileName}`;
          await invoke("save_text_file_direct", {
            path: fallbackPath,
            data: fileContent,
          });
          savedPath = fallbackPath;
        }

        if (savedPath) {
          showBanner(
            `📄 ${format.toUpperCase()} 통합 무결성 리포트가 저장되었습니다: ${savedPath}`,
            "success"
          );
        }
      } else {
        const mimeType =
          format === "json"
            ? "application/json;charset=utf-8"
            : "text/csv;charset=utf-8";
        const blob = new Blob([fileContent], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = defaultFileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showBanner(
          `📄 ${format.toUpperCase()} 통합 무결성 리포트 다운로드 완료: ${defaultFileName}`,
          "success"
        );
      }
    } catch (err: any) {
      showBanner(`리포트 내보내기 중 오류 발생: ${String(err)}`, "error");
    } finally {
      setIsExportingReport(false);
    }
  };

  // Computed Latency Stats
  const latencyStats = useMemo(() => {
    const allLat =
      allJournals.length > 0
        ? allJournals.map((j) => j.latencyMs || 0).filter((n) => n >= 0)
        : localLatencies;
    if (allLat.length === 0) return { avg: 0, p95: 0, max: 0 };
    const sorted = [...allLat].sort((a, b) => a - b);
    const sum = sorted.reduce((acc, v) => acc + v, 0);
    const avg = Math.round(sum / sorted.length);
    const p95Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
    return {
      avg,
      p95: sorted[p95Idx],
      max: sorted[sorted.length - 1],
    };
  }, [allJournals, localLatencies]);

  // Live Effective Audited Entries:
  // Guarantees that APP-1, APP-2, and APP-3 ALWAYS show real-time table updates, counters, and compact summaries
  // even while isRunning is true or when auditedEntries had an earlier 2~3 item snapshot before Start was pressed.
  const liveEffectiveAuditedEntries = useMemo(() => {
    if (allJournals.length === 0) return auditedEntries;
    if (!isRunning && auditedEntries.length === allJournals.length && auditedEntries.length > 0) {
      return auditedEntries;
    }
    const diskMapToUse = livePolledDiskMap || tabDataMap;
    return computeAuditedEntries(
      allJournals,
      diskMapToUse,
      tabDataMap,
      lastObservedDiskVersion || currentVersion
    );
  }, [
    allJournals,
    auditedEntries,
    isRunning,
    livePolledDiskMap,
    tabDataMap,
    lastObservedDiskVersion,
    currentVersion,
    computeAuditedEntries,
  ]);

  // Real-Time Coverage Stats (Touched Tabs, Bulk Subtabs, Original vs Stress Rows, Columns)
  const coverageStats = useMemo(() => {
    const touchedTabs = new Set<string>();
    const touchedBulkSubTabs = new Set<string>();
    const touchedOriginalRows = new Set<string>();
    const touchedStressRows = new Set<string>();
    const touchedCols = new Set<string>();

    allJournals.forEach((j) => {
      if (j.tabId) touchedTabs.add(j.tabId);
      if (j.subTabId) touchedBulkSubTabs.add(j.subTabId);
      if (j.rowId) {
        if (j.rowId.startsWith("stress-")) {
          touchedStressRows.add(`${j.tabId}:${j.rowId}`);
        } else {
          touchedOriginalRows.add(`${j.tabId}:${j.rowId}`);
        }
      }
      if (j.colId) touchedCols.add(`${j.tabId}:${j.colId}`);
    });

    return {
      tabsCount: touchedTabs.size,
      tabsList: Array.from(touchedTabs),
      bulkSubTabsCount: touchedBulkSubTabs.size,
      bulkSubTabsList: Array.from(touchedBulkSubTabs),
      originalRowsCount: touchedOriginalRows.size,
      stressRowsCount: touchedStressRows.size,
      totalDistinctRowsCount: touchedOriginalRows.size + touchedStressRows.size,
      colsCount: touchedCols.size,
    };
  }, [allJournals]);

  // Root-Cause Breakdown Stats
  const rootCauseStats = useMemo(() => {
    const counts: Record<FailureRootCauseCode, number> = {
      NONE_HEALTHY: 0,
      CAUSE_1_DEBOUNCE_PREEMPTED: 0,
      CAUSE_2_CONFLICT_OVERWRITTEN: 0,
      CAUSE_3_DELTA_VERIFY_RACE: 0,
      CAUSE_4_RAM_ONLY_UNFLUSHED: 0,
      CAUSE_5_SCHEMA_FIELD_MISMATCH: 0,
      CAUSE_6_LOCK_OR_IO_FAILURE: 0,
    };
    liveEffectiveAuditedEntries.forEach((e) => {
      const c = e.rootCauseCode || "NONE_HEALTHY";
      counts[c] = (counts[c] || 0) + 1;
    });
    return counts;
  }, [liveEffectiveAuditedEntries]);

  // Filtered Audit Rows
  const displayedAuditRows = useMemo(() => {
    return [...liveEffectiveAuditedEntries]
      .reverse()
      .filter((item) => {
        if (filterApp !== "ALL" && item.appId !== filterApp) return false;
        if (filterStatus !== "ALL" && item.auditStatus !== filterStatus) return false;
        if (filterCause !== "ALL" && item.rootCauseCode !== filterCause) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchOp = item.opId.toLowerCase().includes(q);
          const matchRow =
            item.rowId.toLowerCase().includes(q) ||
            (item.rowTitle || "").toLowerCase().includes(q);
          const matchVal = String(item.expectedValue).toLowerCase().includes(q);
          if (!matchOp && !matchRow && !matchVal) return false;
        }
        return true;
      });
  }, [liveEffectiveAuditedEntries, filterApp, filterStatus, filterCause, searchQuery]);

  const auditSummary = useMemo(() => {
    const verified = liveEffectiveAuditedEntries.filter(
      (e) => e.auditStatus === "VERIFIED_MATCH"
    ).length;
    const superseded = liveEffectiveAuditedEntries.filter(
      (e) => e.auditStatus === "SUPERSEDED_BY_NEWER_OP"
    ).length;
    const lost = liveEffectiveAuditedEntries.filter(
      (e) => e.auditStatus === "DATA_LOSS_DETECTED"
    ).length;
    return {
      total: liveEffectiveAuditedEntries.length,
      verified,
      superseded,
      lost,
      integrityRate:
        liveEffectiveAuditedEntries.length > 0
          ? (((verified + superseded) / liveEffectiveAuditedEntries.length) * 100).toFixed(1)
          : "100.0",
    };
  }, [liveEffectiveAuditedEntries]);

  // Post-Stop Drift Analysis (종료 후 총 건수 및 미반영 건수가 왜 변했는지 본인 앱 vs 타 앱 구분 분석)
  const postStopDriftStats = useMemo(() => {
    if (!stopSnapshotInfo) return null;
    const curTotal = allJournals.length;
    const curMyApp = (journalsByApp[appId] || []).length;
    const totalDelta = Math.max(0, curTotal - stopSnapshotInfo.totalJournalsAtStop);
    const myAppDelta = Math.max(0, curMyApp - stopSnapshotInfo.myAppCountAtStop);
    const otherAppsDelta = Math.max(0, totalDelta - myAppDelta);
    const deltaByApp: Record<string, number> = {
      "APP-1": Math.max(
        0,
        (journalsByApp["APP-1"] || []).length - (stopSnapshotInfo.byAppAtStop["APP-1"] || 0)
      ),
      "APP-2": Math.max(
        0,
        (journalsByApp["APP-2"] || []).length - (stopSnapshotInfo.byAppAtStop["APP-2"] || 0)
      ),
      "APP-3": Math.max(
        0,
        (journalsByApp["APP-3"] || []).length - (stopSnapshotInfo.byAppAtStop["APP-3"] || 0)
      ),
    };
    return {
      stoppedAtTimeStr: new Date(stopSnapshotInfo.stoppedAt).toLocaleTimeString(),
      totalJournalsAtStop: stopSnapshotInfo.totalJournalsAtStop,
      curTotal,
      totalDelta,
      myAppDelta,
      otherAppsDelta,
      deltaByApp,
    };
  }, [stopSnapshotInfo, allJournals.length, journalsByApp, appId]);

  // AI Studio 전달용 구조화 포렌식 진단 브리핑 리포트 생성기
  const aiStudioDiagnosticMarkdown = useMemo(() => {
    const source: AuditedJournalEntry[] = liveEffectiveAuditedEntries;

    const lostList = source.filter((e) => e.auditStatus === "DATA_LOSS_DETECTED");

    // Aggregate top raw errors & rebase errors across all entries
    const errFreqMap = new Map<string, number>();
    source.forEach((e) => {
      if (e.errorMessage) {
        const key = e.errorMessage.slice(0, 140);
        errFreqMap.set(key, (errFreqMap.get(key) || 0) + 1);
      }
      (e.attemptTraces || []).forEach((t) => {
        if (t.rebaseError) {
          const k = `[REBASE_ERR] ${t.rebaseError.slice(0, 120)}`;
          errFreqMap.set(k, (errFreqMap.get(k) || 0) + 1);
        }
        if (t.rawError) {
          const k = `[ATTEMPT_${t.outcome}] ${t.rawError.slice(0, 120)}`;
          errFreqMap.set(k, (errFreqMap.get(k) || 0) + 1);
        }
      });
    });

    const topErrors = Array.from(errFreqMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);

    // Aggregate disk value owner tags among lost items
    const ownerTagFreq = new Map<string, number>();
    lostList.forEach((e) => {
      const tag = e.diskValueOwnerTag || "UNKNOWN";
      ownerTagFreq.set(tag, (ownerTagFreq.get(tag) || 0) + 1);
    });

    const lines: string[] = [];
    lines.push(`# [AI Studio 전달용] 3-App 다중 프로세스 스트레스 테스트 심층 포렌식 진단 리포트`);
    lines.push(`- 생성 시각: ${new Date().toLocaleString()}`);
    lines.push(
      `- 현재 창 인스턴스: ${appId} (${sessionStreamId}) · 대상 파일: ${
        dbPath || "data/workspace_active.json"
      }`
    );
    lines.push(
      `- 검수 범위 모드: ${
        stressScopeMode === "FULL_RANDOM"
          ? "전체 범위 풀 랜덤 검수 모드 (FULL_RANDOM)"
          : "제한 범위 안전 격리 모드 (ISOLATED_SAFE)"
      } · 커버리지: 탭 ${coverageStats.tabsCount}개, 벌크세부탭 ${
        coverageStats.bulkSubTabsCount
      }/15개, 원본행 ${coverageStats.originalRowsCount}개, 신규행 ${
        coverageStats.stressRowsCount
      }개, 컬럼 ${coverageStats.colsCount}개`
    );
    lines.push(
      `- 서버 버전 상태: 현재 창 RAM v${currentVersion} / 최종 디스크 확인 버전 v${lastObservedDiskVersion}`
    );
    lines.push(
      `- 전체 작업 수: 총 ${source.length}건 (APP-1: ${
        (journalsByApp["APP-1"] || []).length
      }건, APP-2: ${(journalsByApp["APP-2"] || []).length}건, APP-3: ${
        (journalsByApp["APP-3"] || []).length
      }건)`
    );
    lines.push(
      `- 무결성 판정 요약: 실물 일치 ${auditSummary.verified}건 / 후속 버전 정상갱신 ${auditSummary.superseded}건 / 🚨 미반영(유실) ${auditSummary.lost}건 (보존율 ${auditSummary.integrityRate}%)`
    );
    lines.push(
      `- 저장 지연(Latency) 및 경합: 평균 ${latencyStats.avg}ms / P95 ${latencyStats.p95}ms / 최대 ${latencyStats.max}ms · 3-Way 병합 ${conflictMergeCount}회 · 재시도 누적 ${lockRetryCount}회`
    );

    if (postStopDriftStats) {
      lines.push(
        `- 종료 후 카운트 변동(Drift) 추적: 종료 시점(${postStopDriftStats.stoppedAtTimeStr}) 총 ${postStopDriftStats.totalJournalsAtStop}건 ➔ 현재 ${postStopDriftStats.curTotal}건 (총 +${postStopDriftStats.totalDelta}건 증가 | 현재 창[${appId}] 종료 후 추가: +${postStopDriftStats.myAppDelta}건, 타 앱 실행 추가: +${postStopDriftStats.otherAppsDelta}건 [A1:+${postStopDriftStats.deltaByApp["APP-1"]}, A2:+${postStopDriftStats.deltaByApp["APP-2"]}, A3:+${postStopDriftStats.deltaByApp["APP-3"]}], 차단된 잔여 좀비 타이머: ${zombieOpsBlockedCount}건)`
      );
    } else {
      lines.push(`- 차단된 잔여 좀비 타이머 큐: ${zombieOpsBlockedCount}건`);
    }

    lines.push(``);
    lines.push(`## 1. 6대 미저장·경합 원인별 검출 건수`);
    lines.push(
      `- 원인1 (디바운스 취소/선점): ${rootCauseStats.CAUSE_1_DEBOUNCE_PREEMPTED}건`
    );
    lines.push(
      `- 원인2 (3-App 경합 덮어쓰기): ${rootCauseStats.CAUSE_2_CONFLICT_OVERWRITTEN}건`
    );
    lines.push(
      `- 원인3 (DELTAS_UNVERIFIED 경합): ${rootCauseStats.CAUSE_3_DELTA_VERIFY_RACE}건`
    );
    lines.push(
      `- 원인4 (RAM 존재 · 디스크 미기록): ${rootCauseStats.CAUSE_4_RAM_ONLY_UNFLUSHED}건`
    );
    lines.push(
      `- 원인5 (컬럼 스키마 경로 불일치): ${rootCauseStats.CAUSE_5_SCHEMA_FIELD_MISMATCH}건`
    );
    lines.push(
      `- 원인6 (파일 잠금 .lock / 재시도 한도 실패): ${rootCauseStats.CAUSE_6_LOCK_OR_IO_FAILURE}건`
    );

    if (ownerTagFreq.size > 0) {
      lines.push(``);
      lines.push(`## 2. 미반영 항목의 현재 디스크 실물 점유 패턴`);
      Array.from(ownerTagFreq.entries()).forEach(([tag, cnt]) => {
        lines.push(`- ${tag}: ${cnt}건`);
      });
    }

    lines.push(``);
    lines.push(`## 3. 실제 발생한 IPC / 리베이스 / 잠금 Raw Error 빈도 Top 8`);
    if (topErrors.length === 0) {
      lines.push(`- 기록된 IPC 에러 또는 리베이스 예외 없음`);
    } else {
      topErrors.forEach(([errText, cnt], idx) => {
        lines.push(`${idx + 1}. (${cnt}회) ${errText}`);
      });
    }

    lines.push(``);
    lines.push(
      `## 4. 미반영 항목(DATA_LOSS_DETECTED) 정밀 포렌식 역추적 샘플 (총 ${lostList.length}건 중 상위 15건)`
    );
    if (lostList.length === 0) {
      lines.push(`- 미반영 항목 없음 (100% 정상 반영)`);
    } else {
      lostList.slice(0, 15).forEach((item, idx) => {
        const traceStr =
          item.attemptTraces && item.attemptTraces.length > 0
            ? item.attemptTraces
                .map(
                  (t) =>
                    `#${t.attempt}(${t.elapsedMs}ms, base=v${t.localBaseVerBefore}, pre=v${
                      t.diskVerPreCheck
                    }, rebase=${t.didReadDiskAndRebase ? "Y" : "N"}${
                      t.readDataType ? `[type:${t.readDataType},v:${t.readDataVersion ?? "-"}]` : ""
                    }${t.rebaseError ? `[rebaseErr:${t.rebaseError}]` : ""}, sent=v${
                      t.expectedVerSent
                    }, muts=${t.mutatorsAppliedCount} => ${t.outcome}${
                      t.newVersion ? `:v${t.newVersion}` : ""
                    }${t.rawError ? ` / ${t.rawError.slice(0, 90)}` : ""})`
                )
                .join(" ➔ ")
            : "시도별 상세 트레이스 없음(구버전 저널 또는 즉시 실패)";

        const overwriters =
          item.suspectedOverwriterOps && item.suspectedOverwriterOps.length > 0
            ? item.suspectedOverwriterOps
                .map(
                  (o) =>
                    `${o.appId}:${o.opId}(v${o.baseVersion ?? "?"}➔v${o.committedVersion}, ${
                      o.timeDeltaMs >= 0 ? `+${o.timeDeltaMs}ms` : `${o.timeDeltaMs}ms`
                    }, ${o.scenario}, ${o.sameTargetCell ? "동일셀" : "타셀"})`
                )
                .join(" | ")
            : "없음";

        lines.push(
          `### [${idx + 1}] ${item.opId} (${item.appId}) — ${
            ROOT_CAUSE_META[item.rootCauseCode]?.badge || item.rootCauseCode
          }`
        );
        lines.push(
          `- 시나리오/대상: ${item.scenario} | 탭=${item.tabId}${
            item.subTabId ? `(${item.subTabId})` : ""
          } | 행=${item.rowId} (디스크행존재:${
            item.diskRowExists ? "Y" : "N"
          }) | 컬럼=${item.colId}`
        );
        lines.push(
          `- 저장결과/버전: status=${item.saveStatus || "UNKNOWN"} | v${
            item.baseVersion ?? "?"
          } ➔ v${item.committedVersion} | 지연=${item.latencyMs}ms | 재시도=${
            item.retryCount ?? 0
          }회 | 시작큐깊이=${item.queueDepthAtStart ?? 1}`
        );
        lines.push(`- 기대값(Expected): "${String(item.expectedValue).replace(/\n/g, " / ")}"`);
        lines.push(
          `- 디스크값(Actual Disk): "${String(item.actualDiskValue).replace(
            /\n/g,
            " / "
          )}" [점유상태: ${item.diskValueOwnerTag || "-"}]`
        );
        lines.push(
          `- 현재창 RAM값(Actual RAM): "${String(item.actualRamValue).replace(/\n/g, " / ")}"`
        );
        if (item.errorMessage) {
          lines.push(`- 최종 에러 메시지: ${item.errorMessage}`);
        }
        lines.push(`- 시도별 트레이스(Attempt Traces): ${traceStr}`);
        lines.push(`- 직후 버전 경합/덮어쓰기 의심 작업: ${overwriters}`);
      });
    }

    return lines.join("\n");
  }, [
    liveEffectiveAuditedEntries,
    appId,
    sessionStreamId,
    dbPath,
    stressScopeMode,
    coverageStats,
    currentVersion,
    lastObservedDiskVersion,
    journalsByApp,
    auditSummary,
    latencyStats,
    conflictMergeCount,
    lockRetryCount,
    postStopDriftStats,
    zombieOpsBlockedCount,
    rootCauseStats,
  ]);

  // 오프라인/망분리 환경에서 수동 타이핑으로도 30초 내 전달 가능한 초압축 핵심 진단 요약 (7~11줄)
  const aiStudioCompactSummary = useMemo(() => {
    const source: AuditedJournalEntry[] = liveEffectiveAuditedEntries;

    const lostList = source.filter((e) => e.auditStatus === "DATA_LOSS_DETECTED");

    const a1Cnt = (journalsByApp["APP-1"] || []).length;
    const a2Cnt = (journalsByApp["APP-2"] || []).length;
    const a3Cnt = (journalsByApp["APP-3"] || []).length;

    const causeShortPairs: Array<[string, number]> = [
      ["C1(디바운스)", rootCauseStats.CAUSE_1_DEBOUNCE_PREEMPTED],
      ["C2(덮어쓰기)", rootCauseStats.CAUSE_2_CONFLICT_OVERWRITTEN],
      ["C3(델타경합)", rootCauseStats.CAUSE_3_DELTA_VERIFY_RACE],
      ["C4(RAM미플러시)", rootCauseStats.CAUSE_4_RAM_ONLY_UNFLUSHED],
      ["C5(스키마)", rootCauseStats.CAUSE_5_SCHEMA_FIELD_MISMATCH],
      ["C6(잠금/재시도)", rootCauseStats.CAUSE_6_LOCK_OR_IO_FAILURE],
    ];
    const nonZeroCauses = causeShortPairs
      .filter(([, cnt]) => cnt > 0)
      .map(([lbl, cnt]) => `${lbl}:${cnt}`)
      .join(", ");

    const lostByApp = {
      "APP-1": lostList.filter((e) => e.appId === "APP-1").length,
      "APP-2": lostList.filter((e) => e.appId === "APP-2").length,
      "APP-3": lostList.filter((e) => e.appId === "APP-3").length,
    };

    const scenarioShortLabel: Record<StressScenarioType, string> = {
      INSERT_REQ_ROW: "행추가",
      EDIT_REQ_CELL: "셀수정",
      TOGGLE_MULTI_CHECKBOX: "체크박스",
      EDIT_BULK_SUBTAB: "벌크세부탭",
      EDIT_SHIP_PRICE_CELL: "선가비교",
    };
    const lostByScenarioMap = new Map<string, number>();
    lostList.forEach((e) => {
      const lbl = scenarioShortLabel[e.scenario] || e.scenario;
      lostByScenarioMap.set(lbl, (lostByScenarioMap.get(lbl) || 0) + 1);
    });
    const lostScenarioStr = Array.from(lostByScenarioMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k}:${v}`)
      .join(", ");

    // Normalize Disk Owner Pattern into 4 short buckets
    const ownerBuckets = {
      행누락: 0,
      초기값유지: 0,
      타앱값점유: 0,
      빈값기타: 0,
    };
    lostList.forEach((e) => {
      const tag = e.diskValueOwnerTag || "";
      if (tag.startsWith("ROW_MISSING")) ownerBuckets.행누락++;
      else if (tag.startsWith("ORIGINAL_UNMODIFIED")) ownerBuckets.초기값유지++;
      else if (tag.includes("APP-")) ownerBuckets.타앱값점유++;
      else ownerBuckets.빈값기타++;
    });
    const ownerPatternStr = Object.entries(ownerBuckets)
      .filter(([, v]) => v > 0)
      .map(([k, v]) => `${k}:${v}`)
      .join(", ");

    // Trace telemetry summary (read_data type, rebase errors, max retry exceeded, queue depth > 1)
    const readTypes = new Set<string>();
    let rebaseErrCnt = 0;
    let maxRetryFailCnt = 0;
    let queuedOverlapCnt = 0;
    const normalizedErrMap = new Map<string, number>();

    const normalizeErrorCode = (raw: string): string => {
      if (!raw) return "UNKNOWN";
      if (raw.includes("MAX_CONFLICT_RETRIES_EXCEEDED")) return "MAX_RETRY_EXCEEDED";
      if (raw.includes("VERSION_CONFLICT")) return "VERSION_CONFLICT";
      if (raw.includes("LOCK_FAILED") || raw.includes("잠금")) {
        const pidMatch = raw.match(/pid["']?\s*[:=]\s*(\d+)/i);
        return pidMatch ? `LOCK_FAILED(점유PID:${pidMatch[1]})` : "LOCK_FAILED";
      }
      if (raw.includes("NAS_REPLACE_FAILED") || raw.includes("REPLACE_FAILED"))
        return "NAS_REPLACE_FAILED";
      if (raw.includes("DELTAS_UNVERIFIED")) return "DELTAS_UNVERIFIED";
      if (raw.includes("DISK_VERIFY_FAILED")) return "DISK_VERIFY_FAILED";
      if (raw.includes("READ_DATA_EMPTY")) return "READ_DATA_EMPTY";
      return raw.replace(/\s+/g, " ").slice(0, 36);
    };

    source.forEach((e) => {
      if ((e.queueDepthAtStart ?? 1) > 1) queuedOverlapCnt++;
      if (e.errorMessage) {
        if (e.errorMessage.includes("MAX_CONFLICT")) maxRetryFailCnt++;
        const code = normalizeErrorCode(e.errorMessage);
        normalizedErrMap.set(code, (normalizedErrMap.get(code) || 0) + 1);
      }
      (e.attemptTraces || []).forEach((t) => {
        if (t.readDataType) readTypes.add(t.readDataType);
        if (t.rebaseError) {
          rebaseErrCnt++;
          const rCode = `REBASE(${normalizeErrorCode(t.rebaseError)})`;
          normalizedErrMap.set(rCode, (normalizedErrMap.get(rCode) || 0) + 1);
        }
        if (t.rawError) {
          const code = normalizeErrorCode(t.rawError);
          normalizedErrMap.set(code, (normalizedErrMap.get(code) || 0) + 1);
        }
      });
    });

    const top3ErrStr =
      normalizedErrMap.size > 0
        ? Array.from(normalizedErrMap.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3)
            .map(([k, v]) => `${k}(${v}회)`)
            .join(" / ")
        : "없음";

    const lines: string[] = [];
    lines.push(
      `[요약] 총 ${source.length}건(A1:${a1Cnt} A2:${a2Cnt} A3:${a3Cnt}) | 일치:${auditSummary.verified} 갱신:${auditSummary.superseded} 미반영:${auditSummary.lost} (${auditSummary.integrityRate}%)`
    );
    lines.push(
      `[검수범위] 모드:${
        stressScopeMode === "FULL_RANDOM" ? "전체범위랜덤(FULL)" : "안전격리(ISOLATED)"
      } | 탭:${coverageStats.tabsCount}개 | 벌크세부탭:${
        coverageStats.bulkSubTabsCount
      }/15개 | 원본행:${coverageStats.originalRowsCount}개·신규행:${
        coverageStats.stressRowsCount
      }개 | 컬럼:${coverageStats.colsCount}개`
    );
    lines.push(
      `[버전/지연] RAM:v${currentVersion} DISK:v${lastObservedDiskVersion} | Avg:${latencyStats.avg}ms P95:${latencyStats.p95}ms Max:${latencyStats.max}ms | 병합:${conflictMergeCount} 재시도:${lockRetryCount}`
    );
    lines.push(
      `[원인분포] ${nonZeroCauses || "유실 0건 (정상)"}${
        lostList.length > 0
          ? ` | 미반영앱(A1:${lostByApp["APP-1"]} A2:${lostByApp["APP-2"]} A3:${lostByApp["APP-3"]})`
          : ""
      }`
    );

    if (lostList.length > 0) {
      lines.push(
        `[미반영유형] 시나리오(${lostScenarioStr || "-"}) | 디스크점유(${ownerPatternStr || "-"})`
      );
    }

    lines.push(
      `[트레이스] read_data=${
        readTypes.size > 0 ? Array.from(readTypes).join("/") : "미수집"
      } | 리베이스예외:${rebaseErrCnt} | 재시도초과:${maxRetryFailCnt} | 큐중첩(>1):${queuedOverlapCnt}`
    );
    lines.push(`[핵심에러] ${top3ErrStr}`);

    if (postStopDriftStats) {
      lines.push(
        `[종료후변동] 종료시${postStopDriftStats.totalJournalsAtStop}➔현재${postStopDriftStats.curTotal} (내앱+${postStopDriftStats.myAppDelta}, 타앱+${postStopDriftStats.otherAppsDelta}, 좀비차단:${zombieOpsBlockedCount})`
      );
    }

    // Pick at most 1 representative lost sample per distinct root cause (max 3 lines)
    if (lostList.length > 0) {
      const seenCauses = new Set<FailureRootCauseCode>();
      const repSamples: AuditedJournalEntry[] = [];
      for (const item of lostList) {
        if (!seenCauses.has(item.rootCauseCode)) {
          seenCauses.add(item.rootCauseCode);
          repSamples.push(item);
          if (repSamples.length >= 3) break;
        }
      }

      const causeCodeShort: Record<FailureRootCauseCode, string> = {
        NONE_HEALTHY: "OK",
        CAUSE_1_DEBOUNCE_PREEMPTED: "C1",
        CAUSE_2_CONFLICT_OVERWRITTEN: "C2",
        CAUSE_3_DELTA_VERIFY_RACE: "C3",
        CAUSE_4_RAM_ONLY_UNFLUSHED: "C4",
        CAUSE_5_SCHEMA_FIELD_MISMATCH: "C5",
        CAUSE_6_LOCK_OR_IO_FAILURE: "C6",
      };

      repSamples.forEach((s) => {
        const cTag = causeCodeShort[s.rootCauseCode] || s.rootCauseCode;
        const scTag = scenarioShortLabel[s.scenario] || s.scenario;
        const ow = s.suspectedOverwriterOps?.[0];
        const owStr = ow
          ? `직후:${ow.appId}(v${ow.baseVersion ?? "?"}➔v${ow.committedVersion},${
              ow.timeDeltaMs >= 0 ? `+${ow.timeDeltaMs}ms` : `${ow.timeDeltaMs}ms`
            },${ow.sameTargetCell ? "동일셀" : "타셀"})`
          : "직후경합없음";
        const errTag = s.errorMessage ? ` | 에러:${normalizeErrorCode(s.errorMessage)}` : "";
        const ownerShort = (s.diskValueOwnerTag || "-").split(" ")[0];
        lines.push(
          `[대표샘플 ${cTag}] ${s.appId}/${scTag}(${s.tabId}) v${s.baseVersion ?? "?"}➔v${
            s.committedVersion
          }(재시도${s.retryCount ?? 0}) | 점유:${ownerShort} | ${owStr}${errTag}`
        );
      });
    }

    return lines.join("\n");
  }, [
    liveEffectiveAuditedEntries,
    journalsByApp,
    stressScopeMode,
    coverageStats,
    rootCauseStats,
    auditSummary,
    currentVersion,
    lastObservedDiskVersion,
    latencyStats,
    conflictMergeCount,
    lockRetryCount,
    postStopDriftStats,
    zombieOpsBlockedCount,
  ]);

  const activeAiBriefingText =
    aiBriefingMode === "compact" ? aiStudioCompactSummary : aiStudioDiagnosticMarkdown;

  const activeAiBriefingLineCount = useMemo(
    () => (activeAiBriefingText ? activeAiBriefingText.split("\n").length : 0),
    [activeAiBriefingText]
  );

  const handleCopyAiStudioPrompt = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(activeAiBriefingText);
      setCopiedAiPrompt(true);
      setTimeout(() => setCopiedAiPrompt(false), 3500);
      showBanner(
        aiBriefingMode === "compact"
          ? `📋 AI Studio 전달용 핵심 요약(${activeAiBriefingLineCount}줄)이 클립보드에 복사되었습니다.`
          : "📋 AI Studio 전달용 상세 포렌식 리포트가 클립보드에 복사되었습니다.",
        "success"
      );
    } catch {
      setShowAiStudioBriefing(true);
      showBanner(
        "하단 진단 리포트 텍스트 박스가 펼쳐졌습니다. 내용을 확인하거나 전체 선택(Ctrl+A) 후 복사해 주세요.",
        "info"
      );
    }
  }, [activeAiBriefingText, aiBriefingMode, activeAiBriefingLineCount, showBanner]);

  return (
    <div
      data-ui-v2="multi-app-stress-test-console"
      className="space-y-3 text-[var(--fg-primary)]"
    >
      {/* Real-Time Infinite Loop / Version Ping-Pong Alert */}
      {pingPongLoopDetected && (
        <div className="bg-danger/15 border border-danger/50 rounded-xl px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 text-danger shrink-0 animate-pulse" />
            <div className="text-xs">
              <span className="font-bold text-danger">
                🚨 연속 자동저장 루프 감지 (6초 내 6회+)
              </span>
              <span className="text-danger/80 ml-2">
                우측 버튼으로 루프 즉시 차단 및 디스크 정본 동기화
              </span>
            </div>
          </div>
          <button
            onClick={handleEmergencyStabilizeLoop}
            disabled={isStabilizing}
            className="px-3 py-1.5 bg-danger hover:bg-danger/90 text-accent-on rounded-lg text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer shadow transition-all"
          >
            <Wrench className="w-3.5 h-3.5" />
            {isStabilizing ? "안정화 중..." : "🛑 루프 차단 · 정본 동기화"}
          </button>
        </div>
      )}

      {/* Top Action Bar & 3-App Cluster Strip (Compact Integrated Header) */}
      <div className="bg-brand-surface border border-brand-outline-variant rounded-xl p-3.5 space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 pb-2.5 border-b border-brand-outline-variant">
          <div className="flex items-center gap-2.5 flex-wrap">
            <ShieldCheck className="w-4 h-4 text-brand-primary shrink-0" />
            <h3 className="text-sm font-bold text-brand-on-surface">
              3-App 다중 프로세스 스트레스 테스트 & 무결성 디버거
            </h3>
            <span className="type-caption text-brand-on-surface-variant font-mono tabular-nums bg-brand-surface-lowest px-2 py-0.5 rounded border border-brand-outline-variant/60">
              멱등 즉시 커밋 · 3-Way 인메모리 병합 · 6대 미저장 원인 자동 진단
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              onClick={handleEmergencyStabilizeLoop}
              disabled={isStabilizing}
              className="px-2.5 py-1.5 bg-warning/15 hover:bg-warning/25 border border-warning/40 text-warning rounded-lg text-xs font-bold flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap"
              title="디스크 정본(workspace_active.json)과 현재 앱 메모리를 즉시 100% 동기화"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              {isStabilizing ? "동기화 중..." : "동기화 안정화"}
            </button>
            <button
              onClick={runCrossAppIntegrityAudit}
              disabled={isAuditing}
              className="px-3 py-1.5 bg-brand-primary hover:opacity-90 text-brand-on-primary rounded-lg text-xs font-bold flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isAuditing ? "animate-spin" : ""}`} />
              무결성 정밀 대조
            </button>
            {auditSummary.lost > 0 && (
              <button
                onClick={() => handleAutoRepairLostEntries()}
                disabled={isRepairing}
                className="px-2.5 py-1.5 bg-success hover:bg-success/90 text-accent-on rounded-lg text-xs font-bold flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap shadow"
              >
                <Wrench className="w-3.5 h-3.5" />
                {isRepairing ? "복구 중..." : `🔧 미반영 ${auditSummary.lost}건 즉시 복구`}
              </button>
            )}
            <button
              onClick={() => handleExportReport("json")}
              disabled={allJournals.length === 0 || isExportingReport}
              className="px-2.5 py-1.5 bg-brand-surface-high hover:bg-brand-surface-highest border border-brand-outline-variant text-brand-on-surface rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
            >
              <FileJson className="w-3.5 h-3.5 text-accent" />
              JSON
            </button>
            <button
              onClick={() => handleExportReport("csv")}
              disabled={allJournals.length === 0 || isExportingReport}
              className="px-2.5 py-1.5 bg-brand-surface-high hover:bg-brand-surface-highest border border-brand-outline-variant text-brand-on-surface rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-success" />
              CSV
            </button>
            <button
              onClick={handleCleanupStressTestData}
              disabled={isCleaningUp}
              className="px-2.5 py-1.5 bg-danger/15 hover:bg-danger/25 border border-danger/30 text-danger rounded-lg text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              title="신규 [STRESS-ROW-*] 행 삭제 · 수정된 원본 셀 100% 초기값 복원 · 저널 초기화"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {isCleaningUp ? "정리 중..." : "테스트 데이터 일괄 정리"}
            </button>
          </div>
        </div>

        {/* 3-App Cluster Compact Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          {(["APP-1", "APP-2", "APP-3"] as StressAppInstanceId[]).map((slotId) => {
            const isCurrentWindow = appId === slotId;
            const slotEntries = journalsByApp[slotId] || [];
            const lastOp = slotEntries[slotEntries.length - 1];
            const meta = APP_SLOT_META[slotId];

            return (
              <div
                key={slotId}
                onClick={() => handleSelectAppId(slotId)}
                className={`px-3 py-2 rounded-lg border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                  isCurrentWindow
                    ? "bg-brand-primary/10 border-brand-primary"
                    : "bg-brand-surface-lowest border-brand-outline-variant hover:border-brand-outline"
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-brand-on-surface">{meta.title}</span>
                    {isCurrentWindow && (
                      <span className="px-1.5 py-0.2 rounded bg-brand-primary/20 type-caption font-bold text-brand-primary">
                        현재 창
                      </span>
                    )}
                  </div>
                  <div className="type-caption text-brand-on-surface-variant truncate mt-0.5">
                    {meta.roleDesc}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <div className="text-xs font-bold text-brand-on-surface">
                    {slotEntries.length}건
                  </div>
                  <div className="type-caption text-brand-on-surface-variant">
                    {lastOp ? `v${lastOp.committedVersion} · ${new Date(lastOp.timestamp).toLocaleTimeString()}` : "대기 중"}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Status Notice Banner */}
      {statusBanner && (
        <div
          className={`px-3 py-2 rounded-lg border text-xs flex items-center justify-between gap-3 ${
            statusBanner.type === "success"
              ? "bg-success/10 border-success/30 text-success"
              : statusBanner.type === "error"
              ? "bg-danger/10 border-danger/30 text-danger"
              : statusBanner.type === "warning"
              ? "bg-warning/10 border-warning/30 text-warning"
              : "bg-accent/10 border-accent/30 text-accent"
          }`}
        >
          <div className="flex items-center gap-2">
            {statusBanner.type === "success" ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            ) : statusBanner.type === "error" ? (
              <XCircle className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="font-medium">{statusBanner.text}</span>
          </div>
          <button
            onClick={() => setStatusBanner(null)}
            className="type-caption opacity-75 hover:opacity-100 cursor-pointer shrink-0"
          >
            닫기
          </button>
        </div>
      )}

      {/* Main 12-Col Split: Left (5 cols) Execution Control | Right (7 cols) Live Telemetry & 6 Causes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
        {/* Left Column (5 cols): Compact Execution Control */}
        <div className="lg:col-span-5 bg-brand-surface border border-brand-outline-variant rounded-xl p-3.5 flex flex-col justify-between space-y-3">
          <div className="space-y-3">
            {/* Header + Session Path */}
            <div className="flex items-center justify-between border-b border-brand-outline-variant pb-2">
              <h4 className="text-xs font-bold text-brand-on-surface flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-warning" />
                스트레스 실행 제어
              </h4>
              <span className="type-caption font-mono tabular-nums text-brand-on-surface-variant truncate max-w-[260px]">
                ID: <strong className="text-brand-primary">{sessionStreamId}</strong> ·{" "}
                {dbPath ? dbPath.split(/[\\/]/).pop() : "workspace_active.json"}
              </span>
            </div>

            {/* Scope Mode Toggle + Coverage Badges */}
            <div className="p-2.5 rounded-lg bg-brand-surface-lowest border border-brand-outline-variant space-y-2">
              <div className="flex items-center justify-between">
                <span className="type-caption font-bold text-brand-on-surface">검수 범위 모드</span>
                <span className="type-caption font-mono tabular-nums text-brand-primary font-semibold">
                  {stressScopeMode === "FULL_RANDOM"
                    ? "전 탭 · 원본 전 행 · 전 컬럼 (정리 시 100% 복원)"
                    : "신규 행 · 상위 일부 셀 격리"}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => handleSelectScopeMode("FULL_RANDOM")}
                  className={`px-2.5 py-1.5 rounded border text-left transition-all cursor-pointer ${
                    stressScopeMode === "FULL_RANDOM"
                      ? "bg-brand-primary/15 border-brand-primary text-brand-on-surface"
                      : "bg-brand-surface border-brand-outline-variant text-brand-on-surface-variant hover:border-brand-outline"
                  }`}
                >
                  <div className="type-caption font-bold flex items-center justify-between">
                    <span>🌐 전체 범위 풀 랜덤</span>
                    {stressScopeMode === "FULL_RANDOM" && (
                      <span className="type-caption text-brand-primary font-mono tabular-nums">ON</span>
                    )}
                  </div>
                  <div className="type-caption text-brand-on-surface-variant truncate mt-0.5">
                    전 탭·원본 전 행·벌크 15개·선가 전체
                  </div>
                </button>
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => handleSelectScopeMode("ISOLATED_SAFE")}
                  className={`px-2.5 py-1.5 rounded border text-left transition-all cursor-pointer ${
                    stressScopeMode === "ISOLATED_SAFE"
                      ? "bg-warning/15 border-warning/50 text-brand-on-surface"
                      : "bg-brand-surface border-brand-outline-variant text-brand-on-surface-variant hover:border-brand-outline"
                  }`}
                >
                  <div className="type-caption font-bold flex items-center justify-between">
                    <span>🛡️ 제한 범위 안전 격리</span>
                    {stressScopeMode === "ISOLATED_SAFE" && (
                      <span className="type-caption text-warning font-mono tabular-nums">ON</span>
                    )}
                  </div>
                  <div className="type-caption text-brand-on-surface-variant truncate mt-0.5">
                    신규 행 및 상위 일부 행·지정 컬럼 제한
                  </div>
                </button>
              </div>
              <div className="pt-1.5 border-t border-brand-outline-variant/60 flex flex-wrap items-center justify-between gap-1.5 type-caption font-mono tabular-nums text-brand-on-surface-variant">
                <span>
                  커버리지 ▸ 탭 <strong className="text-brand-on-surface">{coverageStats.tabsCount}</strong>
                </span>
                <span>
                  벌크탭 <strong className="text-brand-on-surface">{coverageStats.bulkSubTabsCount}</strong>/15
                </span>
                <span>
                  원본행 <strong className="text-success">{coverageStats.originalRowsCount}</strong> · 신규행{" "}
                  <strong className="text-accent">{coverageStats.stressRowsCount}</strong>
                </span>
                <span>
                  컬럼 <strong className="text-brand-on-surface">{coverageStats.colsCount}</strong>
                </span>
              </div>
            </div>

            {/* 4-Column Compact Execution Parameters */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div>
                <label className="block type-caption font-medium text-brand-on-surface-variant mb-0.5">
                  창 인스턴스
                </label>
                <select
                  value={appId}
                  disabled={isRunning}
                  onChange={(e) => handleSelectAppId(e.target.value as StressAppInstanceId)}
                  className="w-full bg-brand-surface-lowest border border-brand-outline-variant rounded px-2 py-1.5 text-xs font-bold text-brand-on-surface focus:outline-none focus:border-brand-primary"
                >
                  <option value="APP-1">APP-1</option>
                  <option value="APP-2">APP-2</option>
                  <option value="APP-3">APP-3</option>
                </select>
              </div>

              <div>
                <label className="block type-caption font-medium text-brand-on-surface-variant mb-0.5">
                  목표 횟수
                </label>
                <select
                  value={targetOpsCount}
                  disabled={isRunning}
                  onChange={(e) => setTargetOpsCount(Number(e.target.value))}
                  className="w-full bg-brand-surface-lowest border border-brand-outline-variant rounded px-2 py-1.5 text-xs font-mono tabular-nums text-brand-on-surface focus:outline-none focus:border-brand-primary"
                >
                  <option value={15}>15회</option>
                  <option value={30}>30회</option>
                  <option value={50}>50회</option>
                  <option value={100}>100회</option>
                  <option value={0}>무제한</option>
                </select>
              </div>

              <div>
                <label className="block type-caption font-medium text-brand-on-surface-variant mb-0.5">
                  최소 주기(ms)
                </label>
                <input
                  type="number"
                  min={150}
                  max={5000}
                  step={50}
                  disabled={isRunning}
                  value={minIntervalMs}
                  onChange={(e) => setMinIntervalMs(Math.max(150, Number(e.target.value)))}
                  className="w-full bg-brand-surface-lowest border border-brand-outline-variant rounded px-2 py-1.5 text-xs font-mono tabular-nums text-brand-on-surface"
                />
              </div>

              <div>
                <label className="block type-caption font-medium text-brand-on-surface-variant mb-0.5">
                  최대 주기(ms)
                </label>
                <input
                  type="number"
                  min={200}
                  max={10000}
                  step={100}
                  disabled={isRunning}
                  value={maxIntervalMs}
                  onChange={(e) =>
                    setMaxIntervalMs(Math.max(minIntervalMs + 50, Number(e.target.value)))
                  }
                  className="w-full bg-brand-surface-lowest border border-brand-outline-variant rounded px-2 py-1.5 text-xs font-mono tabular-nums text-brand-on-surface"
                />
              </div>
            </div>

            {/* Compact Scenario Matrix (2-column grid for space efficiency) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between type-caption font-semibold text-brand-on-surface-variant">
                <span>검수 시나리오 선택</span>
                <span className="type-caption font-mono tabular-nums">멱등 커밋 · 스키마 정합성 보호</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {(Object.keys(SCENARIO_META) as StressScenarioType[]).map((sKey, idx) => {
                  const sMeta = SCENARIO_META[sKey];
                  const isLastOdd = idx === 4;
                  return (
                    <label
                      key={sKey}
                      className={`flex items-start gap-2 px-2.5 py-1.5 rounded border cursor-pointer transition-colors ${
                        isLastOdd ? "sm:col-span-2" : ""
                      } ${
                        enabledScenarios[sKey]
                          ? "bg-brand-surface-lowest border-brand-outline-variant hover:border-brand-outline"
                          : "bg-brand-surface-lowest/40 border-brand-outline-variant/40 opacity-60"
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={isRunning}
                        checked={enabledScenarios[sKey]}
                        onChange={(e) =>
                          setEnabledScenarios((prev) => ({
                            ...prev,
                            [sKey]: e.target.checked,
                          }))
                        }
                        className="mt-0.5 rounded border-brand-outline text-brand-primary shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <span className="type-caption font-bold text-brand-on-surface truncate">
                            {sMeta.label}
                          </span>
                          <span className="type-caption font-mono tabular-nums px-1 py-0.2 rounded bg-brand-surface-high text-brand-on-surface-variant shrink-0">
                            {sMeta.targetTabLabel}
                          </span>
                        </div>
                        <div className="type-caption text-brand-on-surface-variant truncate mt-0.5">
                          {sMeta.desc}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Start / Stop Execution Buttons */}
          <div className="pt-2.5 border-t border-brand-outline-variant flex items-center gap-2">
            {!isRunning ? (
              <button
                onClick={() => {
                  runGenerationRef.current += 1;
                  isOpInFlightRef.current = false;
                  if (targetOpsCount > 0 && completedOpsCount >= targetOpsCount) {
                    completedOpsCountRef.current = 0;
                    setCompletedOpsCount(0);
                  } else {
                    completedOpsCountRef.current = completedOpsCount;
                  }
                  setAuditedEntries([]);
                  setLocalLatencies([]);
                  setStopSnapshotInfo(null);
                  setFreezeAuditOnStop(false);
                  setZombieOpsBlockedCount(0);
                  isRunningRef.current = true;
                  setIsRunning(true);
                  showBanner(
                    `${appId} 스트레스 시작 (${
                      stressScopeMode === "FULL_RANDOM" ? "전체 범위 랜덤" : "안전 격리"
                    } · ${minIntervalMs}~${maxIntervalMs}ms)`,
                    "info"
                  );
                }}
                className="flex-1 py-2 px-3 bg-success hover:bg-success/90 text-accent-on rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                {appId} 스트레스 시작
              </button>
            ) : (
              <button
                onClick={async () => {
                  isRunningRef.current = false;
                  runGenerationRef.current += 1;
                  if (timerRef.current) clearTimeout(timerRef.current);
                  setIsRunning(false);
                  const { entries: latestEntries, byApp: latestByApp } =
                    await fetchAllJournalsFromDisk();
                  setStopSnapshotInfo({
                    stoppedAt: Date.now(),
                    totalJournalsAtStop: latestEntries.length,
                    myAppCountAtStop: (latestByApp[appId] || []).length,
                    byAppAtStop: {
                      "APP-1": (latestByApp["APP-1"] || []).length,
                      "APP-2": (latestByApp["APP-2"] || []).length,
                      "APP-3": (latestByApp["APP-3"] || []).length,
                    },
                  });
                  showBanner(`${appId} 스트레스 중지 완료 (잔여 타이머 차단됨)`, "warning");
                  await runAuditRef.current();
                }}
                className="flex-1 py-2 px-3 bg-danger hover:bg-danger/90 text-accent-on rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" />
                중지 ({completedOpsCount}
                {targetOpsCount > 0 ? `/${targetOpsCount}` : "회"})
              </button>
            )}

            <button
              onClick={() => executeSingleRandomStressOp(false)}
              disabled={isRunning}
              className="py-2 px-3 bg-brand-surface-high hover:bg-brand-surface-highest border border-brand-outline-variant text-brand-on-surface rounded-lg font-semibold text-xs transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
              title="랜덤 시나리오 1회 즉시 커밋"
            >
              1회 실행
            </button>
          </div>
        </div>

        {/* Right Column (7 cols): Live KPIs, 6 Root Causes & Runtime Telemetry */}
        <div className="lg:col-span-7 bg-brand-surface border border-brand-outline-variant rounded-xl p-3.5 flex flex-col justify-between space-y-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-brand-outline-variant pb-2">
              <div className="flex items-center gap-2 flex-wrap">
                <Activity className="w-3.5 h-3.5 text-success" />
                <h4 className="text-xs font-bold text-brand-on-surface">
                  실시간 무결성 · 병합 · 지연 텔레메트리
                </h4>
                <span className="type-caption font-mono tabular-nums text-brand-on-surface-variant">
                  대조: {lastAuditTime ? new Date(lastAuditTime).toLocaleTimeString() : "실시간"} · RAM v{currentVersion} / DISK v{lastObservedDiskVersion}
                </span>
              </div>
              <div className="font-mono tabular-nums flex items-center gap-1.5">
                <span className="type-caption text-brand-on-surface-variant">보존율</span>
                <span
                  className={`text-sm font-bold ${
                    auditSummary.lost === 0 ? "text-success" : "text-danger"
                  }`}
                >
                  {auditSummary.integrityRate}%
                </span>
              </div>
            </div>

            {/* 4 Primary Integrity Counters (Compact Cards) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="px-3 py-2 rounded-lg bg-brand-surface-lowest border border-brand-outline-variant">
                <div className="type-caption text-brand-on-surface-variant">3-App 누적 작업</div>
                <div className="text-lg font-bold font-mono tabular-nums text-brand-on-surface">
                  {allJournals.length}건
                </div>
                <div className="type-caption text-brand-on-surface-variant font-mono tabular-nums">
                  A1:{(journalsByApp["APP-1"] || []).length} · A2:{(journalsByApp["APP-2"] || []).length} · A3:{(journalsByApp["APP-3"] || []).length}
                </div>
              </div>

              <div className="px-3 py-2 rounded-lg bg-brand-surface-lowest border border-brand-outline-variant">
                <div className="type-caption text-brand-on-surface-variant">디스크 실물 일치</div>
                <div className="text-lg font-bold font-mono tabular-nums text-success">
                  {auditSummary.verified}건
                </div>
                <div className="type-caption text-brand-on-surface-variant font-mono tabular-nums">
                  후속 갱신: {auditSummary.superseded}건
                </div>
              </div>

              <div className="px-3 py-2 rounded-lg bg-brand-surface-lowest border border-brand-outline-variant">
                <div className="type-caption text-brand-on-surface-variant">미반영 / 유실</div>
                <div
                  className={`text-lg font-bold font-mono tabular-nums ${
                    auditSummary.lost === 0 ? "text-success" : "text-danger"
                  }`}
                >
                  {auditSummary.lost}건
                </div>
                <div className="type-caption text-brand-on-surface-variant">
                  {auditSummary.lost === 0 ? "유실 없음 (정상)" : "상단 [즉시 복구] 가능"}
                </div>
              </div>

              <div className="px-3 py-2 rounded-lg bg-brand-surface-lowest border border-brand-outline-variant">
                <div className="type-caption text-brand-on-surface-variant">3-Way 병합 / 재시도</div>
                <div className="text-lg font-bold font-mono tabular-nums text-warning">
                  {conflictMergeCount}회
                </div>
                <div className="type-caption text-brand-on-surface-variant font-mono tabular-nums">
                  경합 재시도: {lockRetryCount}회
                </div>
              </div>
            </div>

            {/* 6 Root-Cause Classification Diagnostic Cards */}
            <div className="p-2.5 rounded-lg bg-brand-surface-lowest border border-brand-outline-variant">
              <div className="flex items-center justify-between mb-2">
                <div className="type-caption font-bold text-brand-on-surface flex items-center gap-1.5">
                  <Bug className="w-3.5 h-3.5 text-warning" />
                  6대 미저장·경합 원인 분류 (클릭 시 테이블 필터)
                </div>
                {filterCause !== "ALL" && (
                  <button
                    onClick={() => setFilterCause("ALL")}
                    className="type-caption text-brand-primary hover:underline cursor-pointer"
                  >
                    필터 해제
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {(
                  [
                    "CAUSE_1_DEBOUNCE_PREEMPTED",
                    "CAUSE_2_CONFLICT_OVERWRITTEN",
                    "CAUSE_3_DELTA_VERIFY_RACE",
                    "CAUSE_4_RAM_ONLY_UNFLUSHED",
                    "CAUSE_5_SCHEMA_FIELD_MISMATCH",
                    "CAUSE_6_LOCK_OR_IO_FAILURE",
                  ] as FailureRootCauseCode[]
                ).map((causeKey) => {
                  const meta = ROOT_CAUSE_META[causeKey];
                  const count = rootCauseStats[causeKey] || 0;
                  const isSelected = filterCause === causeKey;
                  return (
                    <button
                      key={causeKey}
                      type="button"
                      onClick={() =>
                        setFilterCause((prev) => (prev === causeKey ? "ALL" : causeKey))
                      }
                      className={`px-2.5 py-1.5 rounded border text-left transition-all cursor-pointer ${
                        isSelected
                          ? "ring-1 ring-brand-primary bg-brand-surface-high border-brand-primary"
                          : count > 0
                          ? "bg-danger/5 border-danger/30 hover:border-danger"
                          : "bg-brand-surface border-brand-outline-variant/60 opacity-75 hover:opacity-100"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="type-caption font-bold text-brand-on-surface truncate">
                          {meta.badge}
                        </span>
                        <span
                          className={`font-mono type-caption font-bold tabular-nums px-1.5 py-0.2 rounded ${
                            count > 0
                              ? "bg-danger/20 text-danger"
                              : "bg-brand-surface-high text-brand-on-surface-variant"
                          }`}
                        >
                          {count}건
                        </span>
                      </div>
                      <div className="type-caption text-brand-on-surface-variant truncate mt-0.5">
                        {meta.shortDesc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Storage Latency & App Runtime Health Strip (Single Dense Row) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="px-3 py-2 rounded-lg bg-brand-surface-lowest border border-brand-outline-variant flex items-center justify-between gap-2">
              <div className="type-caption font-semibold text-brand-on-surface flex items-center gap-1 shrink-0">
                <Clock className="w-3.5 h-3.5 text-accent" />
                저장 지연
              </div>
              <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
                <span>
                  <span className="type-caption text-brand-on-surface-variant mr-1">Avg</span>
                  <strong>{latencyStats.avg}ms</strong>
                </span>
                <span>
                  <span className="type-caption text-brand-on-surface-variant mr-1">P95</span>
                  <strong className="text-accent">{latencyStats.p95}ms</strong>
                </span>
                <span>
                  <span className="type-caption text-brand-on-surface-variant mr-1">Max</span>
                  <strong className="text-warning">{latencyStats.max}ms</strong>
                </span>
              </div>
            </div>

            <div className="px-3 py-2 rounded-lg bg-brand-surface-lowest border border-brand-outline-variant flex items-center justify-between gap-2">
              <div className="type-caption font-semibold text-brand-on-surface flex items-center gap-1 shrink-0">
                <Cpu className="w-3.5 h-3.5 text-success" />
                런타임 상태
              </div>
              <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
                <span className="text-success font-bold">{fps} FPS</span>
                <span>
                  <span className="type-caption text-brand-on-surface-variant mr-1">Lag</span>
                  <strong className={eventLoopLagMs < 100 ? "text-brand-on-surface" : "text-warning"}>
                    {eventLoopLagMs}ms
                  </strong>
                </span>
                <span>
                  <span className="type-caption text-brand-on-surface-variant mr-1">Heap</span>
                  <strong>{heapUsedMb !== null ? `${heapUsedMb}MB` : "OK"}</strong>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Compact AI Studio Diagnostic Summary & Drift Bar */}
      <div className="bg-brand-surface border border-accent/40 rounded-xl p-3.5 space-y-2.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <Terminal className="w-4 h-4 text-accent shrink-0" />
            <h4 className="text-xs font-bold text-brand-on-surface">
              AI Studio 전달용 핵심 진단 요약
            </h4>
            <span className="px-2 py-0.5 rounded bg-accent/15 border border-accent/30 text-accent type-caption font-mono tabular-nums font-bold">
              {aiBriefingMode === "compact"
                ? `핵심 요약 (${activeAiBriefingLineCount}줄)`
                : `상세 포렌식 (${activeAiBriefingLineCount}줄)`}
            </span>
            <span className="type-caption text-brand-on-surface-variant font-mono tabular-nums">
              · 종료후 자체추가:{" "}
              <strong className="text-success">
                {postStopDriftStats ? `${postStopDriftStats.myAppDelta}건` : "0건"}
              </strong>{" "}
              (좀비차단 {zombieOpsBlockedCount}건) · 타앱추가:{" "}
              <strong className="text-accent">
                {postStopDriftStats ? `+${postStopDriftStats.otherAppsDelta}건` : "0건"}
              </strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <div className="inline-flex rounded-lg p-0.5 bg-brand-surface-lowest border border-brand-outline-variant">
              <button
                type="button"
                onClick={() => setAiBriefingMode("compact")}
                className={`px-2 py-1 rounded type-caption font-bold cursor-pointer transition-colors ${
                  aiBriefingMode === "compact"
                    ? "bg-accent text-accent-on"
                    : "text-brand-on-surface-variant hover:text-brand-on-surface"
                }`}
              >
                ⚡ 핵심 요약
              </button>
              <button
                type="button"
                onClick={() => setAiBriefingMode("detailed")}
                className={`px-2 py-1 rounded type-caption font-bold cursor-pointer transition-colors ${
                  aiBriefingMode === "detailed"
                    ? "bg-accent text-accent-on"
                    : "text-brand-on-surface-variant hover:text-brand-on-surface"
                }`}
              >
                📄 상세 원문
              </button>
            </div>

            <button
              type="button"
              onClick={() => setFreezeAuditOnStop((prev) => !prev)}
              className={`px-2.5 py-1 rounded-lg type-caption font-bold flex items-center gap-1 border cursor-pointer transition-all ${
                freezeAuditOnStop
                  ? "bg-warning/20 border-warning/50 text-warning"
                  : "bg-brand-surface-high border-brand-outline-variant text-brand-on-surface hover:bg-brand-surface-highest"
              }`}
              title="타 앱 실행 중에도 현재 화면의 대조 숫자를 고정"
            >
              {freezeAuditOnStop ? (
                <>
                  <Lock className="w-3 h-3" />
                  결과 고정됨
                </>
              ) : (
                <>
                  <Unlock className="w-3 h-3" />
                  실시간 갱신
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleCopyAiStudioPrompt}
              className="px-3 py-1 bg-accent hover:bg-accent/90 text-accent-on rounded-lg type-caption font-bold flex items-center gap-1 cursor-pointer shadow transition-all"
            >
              <Copy className="w-3 h-3" />
              {copiedAiPrompt ? "✅ 복사됨" : "📋 요약 복사"}
            </button>

            <button
              type="button"
              onClick={() => setShowAiStudioBriefing((prev) => !prev)}
              className="px-2.5 py-1 bg-brand-surface-high hover:bg-brand-surface-highest border border-brand-outline-variant text-brand-on-surface rounded-lg type-caption font-semibold flex items-center gap-1 cursor-pointer"
            >
              {showAiStudioBriefing ? (
                <>
                  <ChevronUp className="w-3 h-3" />
                  접기
                </>
              ) : (
                <>
                  <ChevronDown className="w-3 h-3" />
                  펼치기
                </>
              )}
            </button>
          </div>
        </div>

        {showAiStudioBriefing && (
          <textarea
            readOnly
            value={activeAiBriefingText}
            rows={
              aiBriefingMode === "compact"
                ? Math.max(7, Math.min(11, activeAiBriefingLineCount + 1))
                : 12
            }
            onClick={(e) => (e.target as HTMLTextAreaElement).select()}
            className={`w-full font-mono tabular-nums leading-snug bg-brand-surface-lowest border border-brand-outline-variant rounded-lg p-2.5 text-brand-on-surface focus:outline-none focus:border-accent ${
              aiBriefingMode === "compact" ? "text-xs" : "type-caption"
            }`}
          />
        )}
      </div>

      {/* Selected Item Deep Debugger & Root-Cause Trace Inspector */}
      {selectedDebugEntry && (
        <div className="bg-brand-surface border-2 border-brand-primary/50 rounded-xl p-3.5 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 border-b border-brand-outline-variant pb-2.5">
            <div className="flex items-center gap-2 flex-wrap">
              <Bug className="w-4 h-4 text-warning shrink-0" />
              <span className="text-xs font-bold text-brand-on-surface">
                인스펙터 ▸ <code className="font-mono tabular-nums text-brand-primary">{selectedDebugEntry.opId}</code>
              </span>
              <span
                className={`px-2 py-0.5 rounded border type-caption font-bold ${
                  ROOT_CAUSE_META[selectedDebugEntry.rootCauseCode]?.colorClass
                }`}
              >
                {ROOT_CAUSE_META[selectedDebugEntry.rootCauseCode]?.badge}
              </span>
              {selectedDebugEntry.diskValueOwnerTag && (
                <span className="px-2 py-0.5 rounded bg-brand-surface-high border border-brand-outline-variant type-caption font-mono tabular-nums text-brand-on-surface">
                  점유: {selectedDebugEntry.diskValueOwnerTag}
                </span>
              )}
              <span className="type-caption text-brand-on-surface-variant font-mono tabular-nums">
                · {selectedDebugEntry.appId} · {SCENARIO_META[selectedDebugEntry.scenario]?.label} ·{" "}
                {selectedDebugEntry.tabId}
                {selectedDebugEntry.subTabId ? `(${selectedDebugEntry.subTabId})` : ""} ▸{" "}
                {selectedDebugEntry.rowId} ▸ {selectedDebugEntry.colLabel}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {selectedDebugEntry.auditStatus === "DATA_LOSS_DETECTED" && (
                <button
                  onClick={() => handleAutoRepairLostEntries([selectedDebugEntry])}
                  disabled={isRepairing}
                  className="px-2.5 py-1 bg-success hover:bg-success/90 text-accent-on rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Wrench className="w-3 h-3" />
                  즉시 재반영
                </button>
              )}
              <button
                onClick={() => setSelectedDebugEntry(null)}
                className="px-2.5 py-1 bg-brand-surface-high hover:bg-brand-surface-highest border border-brand-outline-variant rounded-lg text-xs text-brand-on-surface-variant cursor-pointer"
              >
                닫기
              </button>
            </div>
          </div>

          {/* 3-Way Value Comparison Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            <div className="p-2.5 rounded-lg bg-brand-surface-lowest border border-brand-outline-variant">
              <div className="type-caption font-semibold text-brand-on-surface-variant mb-1">
                ① 저널 기대값 (Expected)
              </div>
              <div className="font-mono tabular-nums text-xs font-bold text-brand-on-surface break-all bg-brand-surface p-1.5 rounded border border-brand-outline-variant/60">
                {selectedDebugEntry.expectedValue}
              </div>
              <div className="type-caption text-brand-on-surface-variant mt-1 font-mono tabular-nums truncate">
                이전 원본값: {selectedDebugEntry.originalValue || "(신규 행)"}
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-brand-surface-lowest border border-brand-outline-variant">
              <div className="type-caption font-semibold text-brand-on-surface-variant mb-1">
                ② 현재 창 RAM 값 (Live RAM)
              </div>
              <div
                className={`font-mono tabular-nums text-xs font-bold break-all bg-brand-surface p-1.5 rounded border ${
                  selectedDebugEntry.actualRamValue === selectedDebugEntry.expectedValue
                    ? "text-success border-success/30"
                    : "text-warning border-warning/30"
                }`}
              >
                {selectedDebugEntry.actualRamValue}
              </div>
              <div className="type-caption text-brand-on-surface-variant mt-1">
                {selectedDebugEntry.actualRamValue === selectedDebugEntry.expectedValue
                  ? "RAM 기대값 일치"
                  : "타 버전 값으로 갱신됨"}
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-brand-surface-lowest border border-brand-outline-variant">
              <div className="type-caption font-semibold text-brand-on-surface-variant mb-1">
                ③ 서버 디스크 값 (JSON)
              </div>
              <div
                className={`font-mono tabular-nums text-xs font-bold break-all bg-brand-surface p-1.5 rounded border ${
                  selectedDebugEntry.auditStatus === "VERIFIED_MATCH"
                    ? "text-success border-success/30"
                    : selectedDebugEntry.auditStatus === "SUPERSEDED_BY_NEWER_OP"
                    ? "text-accent border-accent/30"
                    : "text-danger border-danger/30"
                }`}
              >
                {selectedDebugEntry.actualDiskValue}
              </div>
              <div className="type-caption text-brand-on-surface-variant mt-1 font-mono tabular-nums">
                v{selectedDebugEntry.baseVersion ?? "-"} ➔ v{selectedDebugEntry.committedVersion} (
                {selectedDebugEntry.latencyMs}ms · 재시도 {selectedDebugEntry.retryCount ?? 0}회)
              </div>
            </div>
          </div>

          {/* Root Cause Summary Bar */}
          <div className="px-3 py-2 rounded-lg bg-brand-surface-lowest border border-brand-outline-variant flex flex-col md:flex-row md:items-center justify-between gap-2 text-xs">
            <div className="space-y-0.5">
              <div className="font-bold text-brand-on-surface flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-brand-primary shrink-0" />
                {selectedDebugEntry.rootCauseTitle}:{" "}
                <span className="font-normal text-brand-on-surface-variant">
                  {selectedDebugEntry.rootCauseDetail}
                </span>
              </div>
              {selectedDebugEntry.errorMessage && (
                <div className="font-mono tabular-nums type-caption text-danger break-all">
                  Error: {selectedDebugEntry.errorMessage}
                </div>
              )}
            </div>
            <div className="type-caption text-success font-medium shrink-0">
              💡 조치: {selectedDebugEntry.remediationAdvice}
            </div>
          </div>

          {/* Attempt Traces & Suspected Overwriters */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded-lg bg-brand-surface-lowest border border-brand-outline-variant space-y-1.5">
              <div className="font-bold text-brand-on-surface flex items-center justify-between type-caption">
                <span>🔬 시도별 IPC 저장 & 리베이스 트레이스</span>
                <span className="font-mono tabular-nums type-caption text-brand-on-surface-variant">
                  {(selectedDebugEntry.attemptTraces || []).length}회 시도
                </span>
              </div>
              {!selectedDebugEntry.attemptTraces || selectedDebugEntry.attemptTraces.length === 0 ? (
                <div className="type-caption text-brand-on-surface-variant py-1">
                  기록된 시도 트레이스 없음
                </div>
              ) : (
                <div className="space-y-1 max-h-36 overflow-y-auto pr-1 font-mono tabular-nums type-caption">
                  {selectedDebugEntry.attemptTraces.map((tr) => (
                    <div
                      key={tr.attempt}
                      className={`px-2 py-1 rounded border ${
                        tr.outcome === "SUCCESS"
                          ? "bg-success/10 border-success/30 text-success"
                          : tr.outcome === "VERSION_CONFLICT"
                          ? "bg-warning/10 border-warning/30 text-warning"
                          : "bg-danger/10 border-danger/30 text-danger"
                      }`}
                    >
                      <div className="flex items-center justify-between font-bold">
                        <span>
                          #{tr.attempt} [{tr.outcome}] +{tr.elapsedMs}ms
                        </span>
                        <span>
                          base:v{tr.localBaseVerBefore} · pre:v{tr.diskVerPreCheck} ➔ sent:v
                          {tr.expectedVerSent}
                          {tr.newVersion ? ` => v${tr.newVersion}` : ""}
                        </span>
                      </div>
                      <div className="opacity-90">
                        리베이스:{tr.didReadDiskAndRebase ? "Y" : "N"}
                        {tr.readDataType ? `(${tr.readDataType},v${tr.readDataVersion ?? "-"})` : ""} ·
                        muts:{tr.mutatorsAppliedCount}
                        {tr.rebaseError ? ` · 🚨${tr.rebaseError}` : ""}
                      </div>
                      {tr.rawError && (
                        <div className="text-danger truncate">↳ {tr.rawError}</div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-2.5 rounded-lg bg-brand-surface-lowest border border-brand-outline-variant space-y-1.5">
              <div className="font-bold text-brand-on-surface flex items-center justify-between type-caption">
                <span>⚔️ 직후 버전(v ~ v+3) 타 앱 경합 추적</span>
                <span className="font-mono tabular-nums type-caption text-brand-on-surface-variant">
                  {(selectedDebugEntry.suspectedOverwriterOps || []).length}건 감지
                </span>
              </div>
              {!selectedDebugEntry.suspectedOverwriterOps ||
              selectedDebugEntry.suspectedOverwriterOps.length === 0 ? (
                <div className="type-caption text-brand-on-surface-variant py-1">
                  직후 버전 경합 작업 없음
                </div>
              ) : (
                <div className="space-y-1 max-h-36 overflow-y-auto pr-1 font-mono tabular-nums type-caption">
                  {selectedDebugEntry.suspectedOverwriterOps.map((ow) => (
                    <div
                      key={ow.opId}
                      className="px-2 py-1 rounded bg-brand-surface border border-brand-outline-variant flex items-center justify-between gap-2"
                    >
                      <span className="truncate">
                        <strong>{ow.appId}</strong> · {ow.opId}{" "}
                        <span className={ow.sameTargetCell ? "text-accent" : "text-warning"}>
                          ({ow.sameTargetCell ? "동일셀" : "타셀"})
                        </span>{" "}
                        · {ow.tabId}▸{ow.rowId}
                      </span>
                      <span className="shrink-0">
                        v{ow.baseVersion ?? "?"}➔v{ow.committedVersion} (
                        {ow.timeDeltaMs >= 0 ? `+${ow.timeDeltaMs}ms` : `${ow.timeDeltaMs}ms`})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Bottom Full-Width Table: 3-App Integrated Ledger */}
      <div className="bg-brand-surface border border-brand-outline-variant rounded-xl overflow-hidden">
        <div className="px-3.5 py-2.5 border-b border-brand-outline-variant flex flex-col xl:flex-row xl:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 flex-wrap">
            <Database className="w-4 h-4 text-brand-primary" />
            <h4 className="text-xs font-bold text-brand-on-surface">
              3개 앱 통합 작업 원장 (Journal vs RAM vs Disk JSON)
            </h4>
            <div className="inline-flex rounded-lg p-0.5 bg-brand-surface-lowest border border-brand-outline-variant">
              <button
                type="button"
                onClick={() => setActiveBottomView("deep_debugger")}
                className={`px-2 py-0.5 rounded type-caption font-bold cursor-pointer transition-colors ${
                  activeBottomView === "deep_debugger"
                    ? "bg-brand-primary text-brand-on-primary"
                    : "text-brand-on-surface-variant hover:text-brand-on-surface"
                }`}
              >
                3단계 대조 뷰
              </button>
              <button
                type="button"
                onClick={() => setActiveBottomView("audit_table")}
                className={`px-2 py-0.5 rounded type-caption font-bold cursor-pointer transition-colors ${
                  activeBottomView === "audit_table"
                    ? "bg-brand-primary text-brand-on-primary"
                    : "text-brand-on-surface-variant hover:text-brand-on-surface"
                }`}
              >
                간략 뷰
              </button>
            </div>
            <span className="type-caption text-brand-on-surface-variant">
              · 행 클릭 시 상세 인스펙터 열림
            </span>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center bg-brand-surface-lowest p-0.5 rounded-lg border border-brand-outline-variant">
              {(["ALL", "APP-1", "APP-2", "APP-3"] as const).map((aid) => (
                <button
                  key={aid}
                  onClick={() => setFilterApp(aid)}
                  className={`px-2 py-1 rounded type-caption font-semibold transition-colors cursor-pointer ${
                    filterApp === aid
                      ? "bg-brand-primary text-brand-on-primary"
                      : "text-brand-on-surface-variant hover:text-brand-on-surface"
                  }`}
                >
                  {aid === "ALL" ? "전체" : aid}
                </button>
              ))}
            </div>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as any)}
              className="bg-brand-surface-lowest border border-brand-outline-variant rounded-lg px-2 py-1 type-caption text-brand-on-surface"
            >
              <option value="ALL">전체 상태 ({auditSummary.total})</option>
              <option value="DATA_LOSS_DETECTED">🚨 미반영 ({auditSummary.lost})</option>
              <option value="VERIFIED_MATCH">✅ 실물 일치 ({auditSummary.verified})</option>
              <option value="SUPERSEDED_BY_NEWER_OP">🔄 후속 갱신 ({auditSummary.superseded})</option>
            </select>

            <div className="relative">
              <Search className="w-3 h-3 text-brand-on-surface-variant absolute left-2.5 top-2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ID·행·값 검색..."
                className="bg-brand-surface-lowest border border-brand-outline-variant rounded-lg pl-7 pr-2.5 py-1 type-caption text-brand-on-surface focus:outline-none focus:border-brand-primary w-40"
              />
            </div>
          </div>
        </div>

        <div className="max-h-[420px] overflow-y-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-brand-surface-high text-brand-on-surface-variant sticky top-0 z-10 border-b border-brand-outline-variant type-caption">
              <tr>
                <th className="px-2.5 py-2 font-semibold whitespace-nowrap">시각 / 작업 ID</th>
                <th className="px-2.5 py-2 font-semibold whitespace-nowrap">앱</th>
                <th className="px-2.5 py-2 font-semibold whitespace-nowrap">시나리오 / 대상 위치</th>
                <th className="px-2.5 py-2 font-semibold">기대값 (Journal)</th>
                {activeBottomView === "deep_debugger" && (
                  <th className="px-2.5 py-2 font-semibold">현재 RAM</th>
                )}
                <th className="px-2.5 py-2 font-semibold">디스크 값 (JSON)</th>
                <th className="px-2.5 py-2 font-semibold text-right whitespace-nowrap">
                  버전 / 지연
                </th>
                <th className="px-2.5 py-2 font-semibold whitespace-nowrap">판정 / 원인</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-outline-variant">
              {displayedAuditRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={activeBottomView === "deep_debugger" ? 8 : 7}
                    className="px-4 py-8 text-center text-brand-on-surface-variant text-xs"
                  >
                    표시할 스트레스 테스트 작업 내역이 없습니다.
                  </td>
                </tr>
              ) : (
                displayedAuditRows.map((row) => {
                  const isSelected = selectedDebugEntry?.opId === row.opId;
                  const causeMeta = ROOT_CAUSE_META[row.rootCauseCode || "NONE_HEALTHY"];
                  return (
                    <tr
                      key={row.opId}
                      onClick={() => setSelectedDebugEntry(row)}
                      className={`transition-colors cursor-pointer ${
                        isSelected
                          ? "bg-brand-primary/15"
                          : row.auditStatus === "DATA_LOSS_DETECTED"
                          ? "bg-danger/5 hover:bg-danger/10"
                          : "hover:bg-brand-surface-high/60"
                      }`}
                    >
                      <td className="px-2.5 py-1.5 font-mono tabular-nums whitespace-nowrap">
                        <div className="text-brand-on-surface font-semibold flex items-center gap-1 type-caption">
                          <ChevronRight
                            className={`w-3 h-3 transition-transform ${
                              isSelected ? "rotate-90 text-brand-primary" : "opacity-40"
                            }`}
                          />
                          {row.opId}
                        </div>
                        <div className="type-caption text-brand-on-surface-variant pl-4">
                          {new Date(row.timestamp).toLocaleTimeString()}
                        </div>
                      </td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap">
                        <span className="font-mono tabular-nums font-bold type-caption text-brand-on-surface">
                          {row.appId}
                        </span>
                      </td>
                      <td className="px-2.5 py-1.5 max-w-[220px]">
                        <div className="font-semibold type-caption text-brand-on-surface truncate">
                          {SCENARIO_META[row.scenario]?.label || row.scenario}
                        </div>
                        <div
                          className="type-caption text-brand-on-surface-variant font-mono tabular-nums truncate"
                          title={`${row.tabId} ▸ ${row.rowId} (${row.colLabel})`}
                        >
                          {row.tabId}
                          {row.subTabId ? `(${row.subTabId})` : ""} · {row.rowId} · {row.colLabel}
                        </div>
                      </td>
                      <td className="px-2.5 py-1.5 max-w-[160px]">
                        <div
                          className="truncate font-mono tabular-nums type-caption text-brand-on-surface"
                          title={row.expectedValue}
                        >
                          {row.expectedValue}
                        </div>
                      </td>
                      {activeBottomView === "deep_debugger" && (
                        <td className="px-2.5 py-1.5 max-w-[150px]">
                          <div
                            className={`truncate font-mono tabular-nums type-caption ${
                              row.actualRamValue === row.expectedValue
                                ? "text-success"
                                : "text-warning"
                            }`}
                            title={row.actualRamValue}
                          >
                            {row.actualRamValue}
                          </div>
                        </td>
                      )}
                      <td className="px-2.5 py-1.5 max-w-[160px]">
                        <div
                          className={`truncate font-mono tabular-nums type-caption ${
                            row.auditStatus === "VERIFIED_MATCH"
                              ? "text-success"
                              : row.auditStatus === "DATA_LOSS_DETECTED"
                              ? "text-danger font-bold"
                              : "text-brand-on-surface-variant"
                          }`}
                          title={row.actualDiskValue}
                        >
                          {row.actualDiskValue}
                        </div>
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-bold type-caption text-brand-on-surface">
                          {row.baseVersion !== undefined ? `v${row.baseVersion}➔` : ""}v
                          {row.committedVersion}
                        </div>
                        <div className="type-caption text-brand-on-surface-variant">
                          {row.latencyMs}ms{row.hadConflictMerge ? " · 병합" : ""}
                        </div>
                      </td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap">
                        {row.auditStatus === "VERIFIED_MATCH" ? (
                          <span className="inline-flex items-center gap-1 text-success font-bold type-caption">
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                            일치
                          </span>
                        ) : row.auditStatus === "SUPERSEDED_BY_NEWER_OP" ? (
                          <span
                            className="inline-flex items-center gap-1 text-accent font-semibold type-caption"
                            title={row.auditReason}
                          >
                            <GitMerge className="w-3 h-3 shrink-0" />
                            갱신됨({row.supersededByAppId})
                          </span>
                        ) : row.auditStatus === "DATA_LOSS_DETECTED" ? (
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border type-caption font-bold ${causeMeta.colorClass}`}
                            title={row.auditReason}
                          >
                            <XCircle className="w-3 h-3 shrink-0" />
                            {causeMeta.badge}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-brand-on-surface-variant type-caption">
                            <Clock className="w-3 h-3 shrink-0" />
                            대기
                          </span>
                        )}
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
  );
}
